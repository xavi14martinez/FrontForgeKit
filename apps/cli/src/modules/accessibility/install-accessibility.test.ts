/**
 * Tests for installing automated accessibility auditing.
 */

import { execa } from "execa";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ACCESSIBILITY_TEST_FILE,
  ACCESSIBILITY_TEST_TAG,
  AXE_PLAYWRIGHT_PACKAGE_NAME,
  AXE_PLAYWRIGHT_VERSION,
  PLAYWRIGHT_PACKAGE_NAME,
} from "./constants.js";
import { installAccessibilityModule } from "./install-accessibility.js";

import type { ModuleInstallContext } from "../types.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

describe("installAccessibilityModule", () => {
  let temporaryDirectory: string | undefined;
  let context: ModuleInstallContext;

  /**
   * Creates a React project with an existing Playwright installation.
   */
  async function createReactProject(options?: {
    packageJson?: Record<string, unknown>;
    packageManager?: "pnpm" | "npm";
    configuration?: string;
  }): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-accessibility-"),
    );

    const packageJson = {
      name: "example",
      type: "module",
      scripts: {
        build: "vite build",
        e2e: "playwright test",
      },
      dependencies: {
        react: "^19.0.0",
        "react-dom": "^19.0.0",
        vite: "^8.0.0",
      },
      devDependencies: {
        [PLAYWRIGHT_PACKAGE_NAME]: "^1.66.1",
      },
      ...options?.packageJson,
    };

    await writeFile(
      path.join(temporaryDirectory, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    await writeFile(
      path.join(
        temporaryDirectory,
        options?.configuration ?? "playwright.config.ts",
      ),
      'import { defineConfig } from "@playwright/test";\nexport default defineConfig({});\n',
      "utf8",
    );

    context = {
      project: {
        rootPath: temporaryDirectory,
        packageJsonPath: path.join(temporaryDirectory, "package.json"),
        packageName: "example",
        framework: "react",
        packageManager: options?.packageManager ?? "pnpm",
        hasTypeScript: true,
      },
      packageManager: options?.packageManager ?? "pnpm",
    };

    return temporaryDirectory;
  }

  /**
   * Reads and parses the generated package manifest.
   */
  async function readPackageJson(): Promise<Record<string, unknown>> {
    if (!temporaryDirectory) {
      throw new Error("The test project has not been initialized.");
    }

    return JSON.parse(
      await readFile(path.join(temporaryDirectory, "package.json"), "utf8"),
    ) as Record<string, unknown>;
  }

  /**
   * Reads a generated file relative to the temporary project root.
   */
  async function readProjectFile(filePath: string): Promise<string> {
    if (!temporaryDirectory) {
      throw new Error("The test project has not been initialized.");
    }

    return readFile(path.join(temporaryDirectory, filePath), "utf8");
  }

  beforeEach(() => {
    vi.mocked(execa).mockResolvedValue({} as never);
  });

  afterEach(async () => {
    vi.clearAllMocks();

    if (temporaryDirectory) {
      await rm(temporaryDirectory, {
        recursive: true,
        force: true,
      });

      temporaryDirectory = undefined;
    }
  });

  it("installs axe-core and generates a WCAG accessibility test", async () => {
    const directory = await createReactProject();

    await installAccessibilityModule(context);

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      [
        "add",
        "--save-dev",
        `${AXE_PLAYWRIGHT_PACKAGE_NAME}@${AXE_PLAYWRIGHT_VERSION}`,
      ],
      { cwd: directory },
    );

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "vite build",
      e2e: "playwright test",
      a11y: `playwright test --grep "${ACCESSIBILITY_TEST_TAG}"`,
      "a11y:headed": `playwright test --grep "${ACCESSIBILITY_TEST_TAG}" --headed`,
    });

    const testFile = await readProjectFile(ACCESSIBILITY_TEST_FILE);

    expect(testFile).toContain(
      'import AxeBuilder from "@axe-core/playwright";',
    );
    expect(testFile).toContain(
      'import { expect, test } from "@playwright/test";',
    );
    expect(testFile).toContain(".withTags(");
    expect(testFile).toContain('"wcag2a"');
    expect(testFile).toContain('"wcag21aa"');
    expect(testFile).toContain('"wcag22aa"');
    expect(testFile).toContain("accessibilityResults.violations");
    expect(testFile).toContain(ACCESSIBILITY_TEST_TAG);
  });

  it("uses npm when npm is the selected package manager", async () => {
    const directory = await createReactProject({
      packageManager: "npm",
    });

    await installAccessibilityModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      [
        "install",
        "--save-dev",
        `${AXE_PLAYWRIGHT_PACKAGE_NAME}@${AXE_PLAYWRIGHT_VERSION}`,
      ],
      { cwd: directory },
    );
  });

  it("preserves existing package scripts", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        type: "module",
        scripts: {
          build: "vite build",
          e2e: "custom-e2e",
          a11y: "custom-a11y",
          lint: "eslint .",
        },
        dependencies: {},
        devDependencies: {
          [PLAYWRIGHT_PACKAGE_NAME]: "^1.66.1",
        },
      },
    });

    await installAccessibilityModule(context);

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "vite build",
      e2e: "custom-e2e",
      a11y: "custom-a11y",
      lint: "eslint .",
      "a11y:headed": `playwright test --grep "${ACCESSIBILITY_TEST_TAG}" --headed`,
    });
  });

  it("does not reinstall axe-core when it is already declared", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {},
        dependencies: {
          [AXE_PLAYWRIGHT_PACKAGE_NAME]: `^${AXE_PLAYWRIGHT_VERSION}`,
        },
        devDependencies: {
          [PLAYWRIGHT_PACKAGE_NAME]: "^1.66.1",
        },
      },
    });

    await installAccessibilityModule(context);

    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toMatchObject({
      a11y: `playwright test --grep "${ACCESSIBILITY_TEST_TAG}"`,
      "a11y:headed": `playwright test --grep "${ACCESSIBILITY_TEST_TAG}" --headed`,
    });
  });

  it("does not overwrite an existing accessibility test", async () => {
    const directory = await createReactProject();
    const testPath = path.join(directory, ACCESSIBILITY_TEST_FILE);
    const originalContent = 'import { test } from "@playwright/test";\n';

    await mkdir(path.dirname(testPath), { recursive: true });
    await writeFile(testPath, originalContent, "utf8");

    await installAccessibilityModule(context);

    expect(await readProjectFile(ACCESSIBILITY_TEST_FILE)).toBe(
      originalContent,
    );
  });

  it("accepts alternative Playwright configuration extensions", async () => {
    await createReactProject({
      configuration: "playwright.config.mts",
    });

    await installAccessibilityModule(context);

    await expect(readProjectFile(ACCESSIBILITY_TEST_FILE)).resolves.toContain(
      "AxeBuilder",
    );
  });

  it("rejects projects without the Playwright dependency", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {},
        dependencies: {},
        devDependencies: {},
      },
    });

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      'requires "@playwright/test"',
    );

    expect(execa).not.toHaveBeenCalled();

    await expect(
      readProjectFile(ACCESSIBILITY_TEST_FILE),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects projects without a Playwright configuration", async () => {
    const directory = await createReactProject();

    await rm(path.join(directory, "playwright.config.ts"));

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      "No Playwright configuration was found",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects malformed package.json before installing dependencies", async () => {
    const directory = await createReactProject();

    await writeFile(
      path.join(directory, "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object package manifest", async () => {
    const directory = await createReactProject();

    await writeFile(path.join(directory, "package.json"), "[]", "utf8");

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      "must contain a JSON object",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object scripts property", async () => {
    const directory = await createReactProject();

    await writeFile(
      path.join(directory, "package.json"),
      JSON.stringify({
        name: "example",
        scripts: [],
        devDependencies: {
          [PLAYWRIGHT_PACKAGE_NAME]: "^1.66.1",
        },
      }),
      "utf8",
    );

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      '"scripts" property in package.json must be an object',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not generate files when dependency installation fails", async () => {
    const directory = await createReactProject();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Dependency installation failed."),
    );

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      "Dependency installation failed",
    );

    await expect(
      readFile(path.join(directory, ACCESSIBILITY_TEST_FILE), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects unsupported package managers", async () => {
    await createReactProject();

    context = {
      ...context,
      packageManager: "unknown" as ModuleInstallContext["packageManager"],
    };

    await expect(installAccessibilityModule(context)).rejects.toThrow(
      'The "unknown" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not duplicate scripts when executed more than once", async () => {
    await createReactProject();

    await installAccessibilityModule(context);

    const packageJson = await readPackageJson();
    const devDependencies = packageJson.devDependencies as Record<
      string,
      string
    >;

    devDependencies[AXE_PLAYWRIGHT_PACKAGE_NAME] = `^${AXE_PLAYWRIGHT_VERSION}`;

    await writeFile(
      path.join(temporaryDirectory!, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    await installAccessibilityModule(context);

    const updatedPackageJson = await readPackageJson();

    expect(updatedPackageJson.scripts).toMatchObject({
      a11y: `playwright test --grep "${ACCESSIBILITY_TEST_TAG}"`,
      "a11y:headed": `playwright test --grep "${ACCESSIBILITY_TEST_TAG}" --headed`,
    });

    expect(execa).toHaveBeenCalledTimes(1);
  });
});
