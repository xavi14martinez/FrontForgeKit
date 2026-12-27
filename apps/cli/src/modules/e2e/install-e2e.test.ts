/**
 * Tests for installing Playwright end-to-end testing support.
 */

import { execa } from "execa";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_PLAYWRIGHT_CONFIGURATION,
  E2E_EXAMPLE_TEST_FILE,
  PLAYWRIGHT_PACKAGE_NAME,
  PLAYWRIGHT_VERSION,
} from "./constants.js";
import { installE2EModule } from "./install-e2e.js";

import type { ModuleInstallContext } from "../types.js";
import type { ProjectInfo } from "@frontforgekit/core";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

describe("installE2EModule", () => {
  let temporaryDirectory: string | undefined;
  let context: ModuleInstallContext;

  /**
   * Creates a React project with the minimum dependencies required by E2E.
   */
  async function createReactProject(options?: {
    packageJson?: Record<string, unknown>;
    packageManager?: "pnpm" | "npm";
  }): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-e2e-react-"),
    );

    const packageJson = {
      name: "example",
      type: "module",
      scripts: {
        build: "vite build",
      },
      dependencies: {
        react: "^19.0.0",
        "react-dom": "^19.0.0",
        vite: "^8.0.0",
      },
      devDependencies: {},
      ...options?.packageJson,
    };

    await writeFile(
      path.join(temporaryDirectory, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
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
   * Creates an Angular CLI project with its workspace configuration.
   */
  async function createAngularProject(options?: {
    packageJson?: Record<string, unknown>;
    packageManager?: "pnpm" | "npm";
  }): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-e2e-angular-"),
    );

    const packageJson = {
      name: "example",
      scripts: {
        build: "ng build",
      },
      devDependencies: {
        "@angular/cli": "^22.0.0",
      },
      ...options?.packageJson,
    };

    const angularConfiguration = {
      version: 1,
      projects: {
        example: {
          projectType: "application",
          targets: {
            build: {
              builder: "@angular/build:application",
            },
          },
        },
      },
    };

    await writeFile(
      path.join(temporaryDirectory, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    await writeFile(
      path.join(temporaryDirectory, "angular.json"),
      `${JSON.stringify(angularConfiguration, null, 2)}\n`,
      "utf8",
    );

    context = {
      project: {
        rootPath: temporaryDirectory,
        packageJsonPath: path.join(temporaryDirectory, "package.json"),
        packageName: "example",
        framework: "angular",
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

  it("installs Playwright and creates React E2E configuration", async () => {
    const directory = await createReactProject();

    await installE2EModule(context);

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", `${PLAYWRIGHT_PACKAGE_NAME}@${PLAYWRIGHT_VERSION}`],
      { cwd: directory },
    );

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "vite build",
      e2e: "playwright test",
      "e2e:ui": "playwright test --ui",
      "e2e:headed": "playwright test --headed",
      "e2e:report": "playwright show-report",
      "e2e:install": "playwright install chromium",
    });

    const configuration = await readProjectFile(
      DEFAULT_PLAYWRIGHT_CONFIGURATION,
    );

    expect(configuration).toContain("import { defineConfig, devices }");
    expect(configuration).toContain('testDir: "./e2e"');
    expect(configuration).toContain('name: "chromium"');
    expect(configuration).toContain('baseURL: "http://127.0.0.1:4173"');
    expect(configuration).toContain("reuseExistingServer: !process.env.CI");
    expect(configuration).toContain("pnpm exec vite");
    expect(configuration).toContain("--strictPort");

    const exampleTest = await readProjectFile(E2E_EXAMPLE_TEST_FILE);

    expect(exampleTest).toContain("import { expect, test }");
    expect(exampleTest).toContain(
      'test("application is available in a browser"',
    );
    expect(exampleTest).toContain('page.goto("/")');
  });

  it("uses npm to install Playwright when npm is selected", async () => {
    const directory = await createReactProject({
      packageManager: "npm",
    });

    await installE2EModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      [
        "install",
        "--save-dev",
        `${PLAYWRIGHT_PACKAGE_NAME}@${PLAYWRIGHT_VERSION}`,
      ],
      { cwd: directory },
    );

    const configuration = await readProjectFile(
      DEFAULT_PLAYWRIGHT_CONFIGURATION,
    );

    expect(configuration).toContain("npm exec -- vite");
  });

  it("preserves existing package scripts", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {
          build: "vite build",
          e2e: "custom-e2e-command",
          lint: "eslint .",
        },
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          vite: "^8.0.0",
        },
        devDependencies: {},
      },
    });

    await installE2EModule(context);

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "vite build",
      e2e: "custom-e2e-command",
      lint: "eslint .",
      "e2e:ui": "playwright test --ui",
      "e2e:headed": "playwright test --headed",
      "e2e:report": "playwright show-report",
      "e2e:install": "playwright install chromium",
    });
  });

  it("does not reinstall Playwright when it is already declared", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {},
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          vite: "^8.0.0",
        },
        devDependencies: {
          [PLAYWRIGHT_PACKAGE_NAME]: `^${PLAYWRIGHT_VERSION}`,
        },
      },
    });

    await installE2EModule(context);

    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toMatchObject({
      e2e: "playwright test",
      "e2e:ui": "playwright test --ui",
    });
  });

  it("does not overwrite an existing Playwright configuration", async () => {
    const directory = await createReactProject();

    const originalConfiguration = [
      'import { defineConfig } from "@playwright/test";',
      "",
      "export default defineConfig({",
      "  testDir: './custom-tests',",
      "});",
      "",
    ].join("\n");

    await writeFile(
      path.join(directory, "playwright.config.ts"),
      originalConfiguration,
      "utf8",
    );

    await installE2EModule(context);

    expect(await readProjectFile("playwright.config.ts")).toBe(
      originalConfiguration,
    );
  });

  it("recognizes alternative Playwright configuration extensions", async () => {
    const directory = await createReactProject();

    const originalConfiguration = "export default {};\n";

    await writeFile(
      path.join(directory, "playwright.config.mts"),
      originalConfiguration,
      "utf8",
    );

    await installE2EModule(context);

    expect(await readProjectFile("playwright.config.mts")).toBe(
      originalConfiguration,
    );

    await expect(
      readProjectFile(DEFAULT_PLAYWRIGHT_CONFIGURATION),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("does not overwrite an existing example test", async () => {
    const directory = await createReactProject();

    const testPath = path.join(directory, E2E_EXAMPLE_TEST_FILE);
    const originalContent = 'import { test } from "@playwright/test";\n';

    await mkdir(path.dirname(testPath), { recursive: true });
    await writeFile(testPath, originalContent, "utf8");

    await installE2EModule(context);

    expect(await readProjectFile(E2E_EXAMPLE_TEST_FILE)).toBe(originalContent);
  });

  it("creates the Angular configuration with the Angular development server", async () => {
    const directory = await createAngularProject();

    await installE2EModule(context);

    const configuration = await readProjectFile(
      DEFAULT_PLAYWRIGHT_CONFIGURATION,
    );

    expect(configuration).toContain('baseURL: "http://127.0.0.1:4200"');
    expect(configuration).toContain("pnpm exec ng");
    expect(configuration).toContain("serve");
    expect(configuration).toContain("--port");
    expect(configuration).toContain("4200");

    const angularConfiguration = await readProjectFile("angular.json");

    expect(JSON.parse(angularConfiguration)).toMatchObject({
      version: 1,
      projects: {
        example: {
          projectType: "application",
        },
      },
    });

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", `${PLAYWRIGHT_PACKAGE_NAME}@${PLAYWRIGHT_VERSION}`],
      { cwd: directory },
    );
  });

  it("uses npm commands for the Angular development server", async () => {
    await createAngularProject({
      packageManager: "npm",
    });

    await installE2EModule(context);

    const configuration = await readProjectFile(
      DEFAULT_PLAYWRIGHT_CONFIGURATION,
    );

    expect(configuration).toContain("npm exec -- ng");
  });

  it("preserves existing Angular scripts", async () => {
    await createAngularProject({
      packageJson: {
        name: "example",
        scripts: {
          build: "ng build",
          e2e: "custom-e2e",
        },
        devDependencies: {
          "@angular/cli": "^22.0.0",
        },
      },
    });

    await installE2EModule(context);

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "ng build",
      e2e: "custom-e2e",
      "e2e:ui": "playwright test --ui",
      "e2e:headed": "playwright test --headed",
      "e2e:report": "playwright show-report",
      "e2e:install": "playwright install chromium",
    });
  });

  it("rejects React projects without Vite", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {},
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
        },
        devDependencies: {},
      },
    });

    await expect(installE2EModule(context)).rejects.toThrow(
      "requires Vite to be declared",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects Angular projects without angular.json", async () => {
    const directory = await createAngularProject();

    await rm(path.join(directory, "angular.json"));

    await expect(installE2EModule(context)).rejects.toThrow(
      "No angular.json file was found",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects Angular projects without the Angular CLI dependency", async () => {
    await createAngularProject({
      packageJson: {
        name: "example",
        scripts: {},
        dependencies: {},
        devDependencies: {},
      },
    });

    await expect(installE2EModule(context)).rejects.toThrow(
      'requires "@angular/cli"',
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

    await expect(installE2EModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object package manifest", async () => {
    const directory = await createReactProject();

    await writeFile(path.join(directory, "package.json"), "[]", "utf8");

    await expect(installE2EModule(context)).rejects.toThrow(
      "must contain a JSON object",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects malformed angular.json before installing dependencies", async () => {
    const directory = await createAngularProject();

    await writeFile(
      path.join(directory, "angular.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installE2EModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects an Angular workspace without a projects object", async () => {
    const directory = await createAngularProject();

    await writeFile(
      path.join(directory, "angular.json"),
      JSON.stringify({ version: 1, projects: [] }),
      "utf8",
    );

    await expect(installE2EModule(context)).rejects.toThrow(
      'must contain a valid "projects" object',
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
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          vite: "^8.0.0",
        },
      }),
      "utf8",
    );

    await expect(installE2EModule(context)).rejects.toThrow(
      '"scripts" property in package.json must be an object',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not generate configuration when dependency installation fails", async () => {
    const directory = await createReactProject();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Dependency installation failed."),
    );

    await expect(installE2EModule(context)).rejects.toThrow(
      "Dependency installation failed",
    );

    await expect(
      readFile(path.join(directory, DEFAULT_PLAYWRIGHT_CONFIGURATION), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });

    await expect(
      readFile(path.join(directory, E2E_EXAMPLE_TEST_FILE), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects unsupported package managers", async () => {
    await createReactProject();

    context = {
      ...context,
      packageManager: "unknown" as ModuleInstallContext["packageManager"],
    };

    await expect(installE2EModule(context)).rejects.toThrow(
      'The "unknown" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported frameworks", async () => {
    await createReactProject();

    context = {
      ...context,
      project: {
        ...context.project,
        framework: "unknown" as ProjectInfo["framework"],
      },
    };

    await expect(installE2EModule(context)).rejects.toThrow(
      'does not support the "unknown" framework',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not duplicate scripts when executed more than once", async () => {
    await createReactProject();

    await installE2EModule(context);

    // Simulate the dependency being added by the package manager.
    const packageJson = await readPackageJson();
    const devDependencies = packageJson.devDependencies as Record<
      string,
      string
    >;

    devDependencies[PLAYWRIGHT_PACKAGE_NAME] = `^${PLAYWRIGHT_VERSION}`;

    await writeFile(
      path.join(temporaryDirectory!, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    await installE2EModule(context);

    const updatedPackageJson = await readPackageJson();

    expect(updatedPackageJson.scripts).toEqual({
      build: "vite build",
      e2e: "playwright test",
      "e2e:ui": "playwright test --ui",
      "e2e:headed": "playwright test --headed",
      "e2e:report": "playwright show-report",
      "e2e:install": "playwright install chromium",
    });

    expect(execa).toHaveBeenCalledTimes(1);
  });
});
