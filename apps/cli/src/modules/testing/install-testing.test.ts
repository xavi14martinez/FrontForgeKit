/**
 * Tests for installing framework-native testing support.
 */

import { execa } from "execa";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  REACT_TEST_SETUP_FILE,
  REACT_VITEST_CONFIGURATION_FILE,
  TESTING_DEPENDENCIES,
} from "./constants.js";
import { installTestingModule } from "./install-testing.js";

import type { ModuleInstallContext } from "../types.js";
import type { ProjectInfo } from "@frontforgekit/core";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

describe("installTestingModule", () => {
  let temporaryDirectory: string | undefined;
  let context: ModuleInstallContext;

  /**
   * Creates a React project with the minimum dependencies required by the
   * testing module.
   */
  async function createReactProject(options?: {
    packageJson?: Record<string, unknown>;
    viteVersion?: string;
    packageManager?: "pnpm" | "npm";
    viteConfiguration?: boolean;
  }): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-testing-react-"),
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

    const viteDirectory = path.join(temporaryDirectory, "node_modules", "vite");

    await mkdir(viteDirectory, { recursive: true });

    await writeFile(
      path.join(viteDirectory, "package.json"),
      JSON.stringify({
        name: "vite",
        version: options?.viteVersion ?? "8.0.0",
      }),
      "utf8",
    );

    if (options?.viteConfiguration) {
      await writeFile(
        path.join(temporaryDirectory, "vite.config.ts"),
        'import { defineConfig } from "vite";\n\nexport default defineConfig({});\n',
        "utf8",
      );
    }

    const project: ProjectInfo = {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "example",
      framework: "react",
      packageManager: options?.packageManager ?? "pnpm",
      hasTypeScript: true,
    };

    context = {
      project,
      packageManager: options?.packageManager ?? "pnpm",
    };

    return temporaryDirectory;
  }

  /**
   * Creates an Angular CLI project with a configured native test target.
   */
  async function createAngularProject(options?: {
    packageManager?: "pnpm" | "npm";
    angularConfiguration?: Record<string, unknown>;
    packageJson?: Record<string, unknown>;
  }): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-testing-angular-"),
    );

    const packageJson = {
      name: "example",
      scripts: {
        build: "ng build",
      },
      devDependencies: {
        "@angular/cli": "^21.0.0",
      },
      ...options?.packageJson,
    };

    const angularConfiguration = options?.angularConfiguration ?? {
      version: 1,
      projects: {
        example: {
          projectType: "application",
          targets: {
            test: {
              builder: "@angular/build:unit-test",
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

    const project: ProjectInfo = {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "example",
      framework: "angular",
      packageManager: options?.packageManager ?? "pnpm",
      hasTypeScript: true,
    };

    context = {
      project,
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

  it("installs React testing dependencies and creates Vitest configuration", async () => {
    const directory = await createReactProject();

    await installTestingModule(context);

    const dependencies = Object.entries(TESTING_DEPENDENCIES).map(
      ([name, version]) => `${name}@${version}`,
    );

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", ...dependencies],
      { cwd: directory },
    );

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "vite build",
      test: "vitest",
      "test:run": "vitest run",
      "test:watch": "vitest",
    });

    const configuration = await readProjectFile(
      REACT_VITEST_CONFIGURATION_FILE,
    );

    expect(configuration).toContain('from "vitest/config"');
    expect(configuration).toContain('environment: "jsdom"');
    expect(configuration).toContain("./src/test/setup.ts");

    const setup = await readProjectFile(REACT_TEST_SETUP_FILE);

    expect(setup).toContain("@testing-library/jest-dom/vitest");
  });

  it("uses npm when npm is the selected package manager", async () => {
    const directory = await createReactProject({
      packageManager: "npm",
    });

    await installTestingModule(context);

    const dependencies = Object.entries(TESTING_DEPENDENCIES).map(
      ([name, version]) => `${name}@${version}`,
    );

    expect(execa).toHaveBeenCalledWith(
      "npm",
      ["install", "--save-dev", ...dependencies],
      { cwd: directory },
    );
  });

  it("preserves existing package scripts", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {
          build: "vite build",
          test: "custom-test-command",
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

    await installTestingModule(context);

    const packageJson = await readPackageJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts).toEqual({
      build: "vite build",
      test: "custom-test-command",
      lint: "eslint .",
      "test:run": "vitest run",
      "test:watch": "vitest",
    });
  });

  it("does not reinstall dependencies already declared in the manifest", async () => {
    const existingDependencies = Object.fromEntries(
      Object.entries(TESTING_DEPENDENCIES).map(([name, version]) => [
        name,
        version,
      ]),
    );

    await createReactProject({
      packageJson: {
        name: "example",
        scripts: {},
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          vite: "^8.0.0",
        },
        devDependencies: existingDependencies,
      },
    });

    await installTestingModule(context);

    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      test: "vitest",
      "test:run": "vitest run",
      "test:watch": "vitest",
    });
  });

  it("does not overwrite an existing Vitest configuration", async () => {
    const directory = await createReactProject();

    const originalConfiguration = [
      'import { defineConfig } from "vitest/config";',
      "",
      "export default defineConfig({",
      "  test: {",
      '    environment: "happy-dom",',
      "  },",
      "});",
      "",
    ].join("\n");

    await writeFile(
      path.join(directory, "vitest.config.ts"),
      originalConfiguration,
      "utf8",
    );

    await installTestingModule(context);

    expect(await readProjectFile("vitest.config.ts")).toBe(
      originalConfiguration,
    );

    await expect(
      readProjectFile(REACT_VITEST_CONFIGURATION_FILE),
    ).resolves.toContain('environment: "happy-dom"');
  });

  it("reuses the existing Vite configuration", async () => {
    await createReactProject({
      viteConfiguration: true,
    });

    await installTestingModule(context);

    const configuration = await readProjectFile(
      REACT_VITEST_CONFIGURATION_FILE,
    );

    expect(configuration).toContain(
      'import viteConfig from "./vite.config.ts";',
    );
    expect(configuration).toContain(
      "mergeConfig(viteConfig, testingConfiguration)",
    );
    expect(configuration).toContain(
      'import viteConfig from "./vite.config.ts";',
    );
  });

  it("does not overwrite an existing testing setup file", async () => {
    const directory = await createReactProject();

    const setupPath = path.join(directory, REACT_TEST_SETUP_FILE);
    const originalContent = 'import "./custom-setup";\n';

    await mkdir(path.dirname(setupPath), { recursive: true });
    await writeFile(setupPath, originalContent, "utf8");

    await installTestingModule(context);

    expect(await readProjectFile(REACT_TEST_SETUP_FILE)).toBe(originalContent);
  });

  it("rejects React projects without react-dom", async () => {
    await createReactProject({
      packageJson: {
        name: "example",
        dependencies: {
          react: "^19.0.0",
          vite: "^8.0.0",
        },
        devDependencies: {},
      },
    });

    await expect(installTestingModule(context)).rejects.toThrow(
      "requires both react and react-dom",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported Vite versions before installing dependencies", async () => {
    await createReactProject({
      viteVersion: "5.4.0",
    });

    await expect(installTestingModule(context)).rejects.toThrow(
      "requires Vite 6.4.0 or newer",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects malformed installed Vite package metadata", async () => {
    const directory = await createReactProject();

    await writeFile(
      path.join(directory, "node_modules", "vite", "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installTestingModule(context)).rejects.toThrow(
      "contains invalid JSON",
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

    await expect(installTestingModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not create configuration when dependency installation fails", async () => {
    const directory = await createReactProject();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Dependency installation failed."),
    );

    await expect(installTestingModule(context)).rejects.toThrow(
      "Dependency installation failed",
    );

    await expect(
      readFile(path.join(directory, REACT_VITEST_CONFIGURATION_FILE), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("preserves Angular native test configuration", async () => {
    await createAngularProject();

    const originalConfiguration = await readProjectFile("angular.json");

    await installTestingModule(context);

    expect(await readProjectFile("angular.json")).toBe(originalConfiguration);

    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "ng build",
      test: "ng test",
      "test:run": "ng test --watch=false",
      "test:coverage": "ng test --watch=false --coverage",
    });
  });

  it("supports Angular architect test targets", async () => {
    await createAngularProject({
      angularConfiguration: {
        version: 1,
        projects: {
          example: {
            architect: {
              test: {
                builder: "@angular-devkit/build-angular:karma",
              },
            },
          },
        },
      },
    });

    await installTestingModule(context);

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toMatchObject({
      test: "ng test",
      "test:run": "ng test --watch=false",
    });
  });

  it("preserves existing Angular test scripts", async () => {
    await createAngularProject({
      packageJson: {
        name: "example",
        scripts: {
          test: "ng test --configuration development",
          build: "ng build",
        },
        devDependencies: {
          "@angular/cli": "^21.0.0",
        },
      },
    });

    await installTestingModule(context);

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      test: "ng test --configuration development",
      build: "ng build",
      "test:run": "ng test --watch=false",
      "test:coverage": "ng test --watch=false --coverage",
    });
  });

  it("rejects Angular projects without a test target", async () => {
    await createAngularProject({
      angularConfiguration: {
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
      },
    });

    await expect(installTestingModule(context)).rejects.toThrow(
      "No Angular test target was found",
    );

    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "ng build",
    });
  });

  it("rejects malformed angular.json before changing package scripts", async () => {
    const directory = await createAngularProject();

    await writeFile(
      path.join(directory, "angular.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installTestingModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "ng build",
    });
  });

  it("rejects Angular projects without angular.json", async () => {
    const directory = await createAngularProject();

    await rm(path.join(directory, "angular.json"));

    await expect(installTestingModule(context)).rejects.toThrow(
      "No angular.json file was found",
    );

    const packageJson = await readPackageJson();

    expect(packageJson.scripts).toEqual({
      build: "ng build",
    });
  });

  it("rejects unsupported package managers", async () => {
    await createReactProject();

    context = {
      ...context,
      packageManager: "unknown" as ModuleInstallContext["packageManager"],
    };

    await expect(installTestingModule(context)).rejects.toThrow(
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

    await expect(installTestingModule(context)).rejects.toThrow(
      'The testing module does not support the "unknown" framework',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not duplicate scripts when executed more than once", async () => {
    await createReactProject();

    await installTestingModule(context);
    await installTestingModule(context);

    const packageJson = await readPackageJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts).toEqual({
      build: "vite build",
      test: "vitest",
      "test:run": "vitest run",
      "test:watch": "vitest",
    });

    expect(
      Object.keys(scripts).filter((script) => script === "test"),
    ).toHaveLength(1);
  });
});
