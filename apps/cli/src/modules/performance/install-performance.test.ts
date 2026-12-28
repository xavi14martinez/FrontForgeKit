/**
 * Tests Lighthouse CI installation and performance configuration
 * for React and Angular projects.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execa } from "execa";

import type { ModuleInstallContext } from "../types.js";

import {
  LIGHTHOUSE_CI_PACKAGE_NAME,
  LIGHTHOUSE_CI_VERSION,
  LIGHTHOUSE_CONFIGURATION_FILE,
  LIGHTHOUSE_GITIGNORE_ENTRY,
  LIGHTHOUSE_MINIMUM_PERFORMANCE_SCORE,
  LIGHTHOUSE_NUMBER_OF_RUNS,
  LIGHTHOUSE_REPORT_DIRECTORY,
  PERFORMANCE_PACKAGE_SCRIPTS,
} from "./constants.js";

import { installPerformanceModule } from "./install-performance.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

const temporaryDirectories: string[] = [];

/**
 * Creates a temporary React or Angular project for installer tests.
 */
async function createProject(
  options: {
    framework?: "react" | "angular";
    packageManager?: "pnpm" | "npm";
    packageJson?: Record<string, unknown>;
    angularConfiguration?: Record<string, unknown>;
    gitIgnore?: string;
    lighthouseConfiguration?: string;
  } = {},
): Promise<ModuleInstallContext> {
  const rootPath = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-performance-"),
  );

  temporaryDirectories.push(rootPath);

  const framework = options.framework ?? "react";
  const packageManager = options.packageManager ?? "pnpm";
  const packageName = "performance-test-project";

  const packageJson = options.packageJson ?? {
    name: packageName,
    version: "1.0.0",
    scripts: {
      build: framework === "react" ? "vite build" : "ng build",
    },
    devDependencies: {},
  };

  await writeFile(
    path.join(rootPath, "package.json"),
    `${JSON.stringify(packageJson, null, 2)}\n`,
    "utf8",
  );

  if (framework === "angular") {
    const angularConfiguration = options.angularConfiguration ?? {
      projects: {
        [packageName]: {
          projectType: "application",
          architect: {
            build: {
              builder: "@angular/build:application",
              options: {},
            },
          },
        },
      },
    };

    await writeFile(
      path.join(rootPath, "angular.json"),
      `${JSON.stringify(angularConfiguration, null, 2)}\n`,
      "utf8",
    );
  }

  if (options.gitIgnore !== undefined) {
    await writeFile(
      path.join(rootPath, ".gitignore"),
      options.gitIgnore,
      "utf8",
    );
  }

  if (options.lighthouseConfiguration !== undefined) {
    await writeFile(
      path.join(rootPath, ".lighthouserc.yaml"),
      options.lighthouseConfiguration,
      "utf8",
    );
  }

  return {
    project: {
      rootPath,
      packageJsonPath: path.join(rootPath, "package.json"),
      packageName,
      framework,
      packageManager,
      hasTypeScript: true,
    },
    packageManager,
  };
}

/**
 * Reads a generated project file.
 */
async function readProjectFile(
  rootPath: string,
  filename: string,
): Promise<string> {
  return readFile(path.join(rootPath, filename), "utf8");
}

/**
 * Reads the generated package manifest.
 */
async function readPackageJson(
  rootPath: string,
): Promise<Record<string, unknown>> {
  return JSON.parse(await readProjectFile(rootPath, "package.json")) as Record<
    string,
    unknown
  >;
}

/**
 * Adds the simulated package-manager dependency update to a test project.
 */
async function simulateInstalledDependency(
  context: ModuleInstallContext,
): Promise<void> {
  const packageJson = await readPackageJson(context.project.rootPath);
  const devDependencies =
    typeof packageJson.devDependencies === "object" &&
    packageJson.devDependencies !== null
      ? (packageJson.devDependencies as Record<string, string>)
      : {};

  devDependencies[LIGHTHOUSE_CI_PACKAGE_NAME] = `^${LIGHTHOUSE_CI_VERSION}`;
  packageJson.devDependencies = devDependencies;

  await writeFile(
    context.project.packageJsonPath,
    `${JSON.stringify(packageJson, null, 2)}\n`,
    "utf8",
  );
}

beforeEach(() => {
  vi.mocked(execa).mockResolvedValue({} as never);
});

afterEach(async () => {
  vi.clearAllMocks();

  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("installPerformanceModule", () => {
  it("installs Lighthouse CI and generates the React configuration", async () => {
    const context = await createProject();

    await installPerformanceModule(context);

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      [
        "add",
        "--save-dev",
        `${LIGHTHOUSE_CI_PACKAGE_NAME}@${LIGHTHOUSE_CI_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LIGHTHOUSE_CONFIGURATION_FILE,
      ),
    ) as {
      ci: {
        collect: Record<string, unknown>;
        assert: {
          assertions: Record<string, [string, { minScore: number }]>;
        };
        upload: Record<string, unknown>;
      };
    };

    expect(configuration.ci.collect).toEqual({
      staticDistDir: "dist",
      isSinglePageApplication: true,
      numberOfRuns: LIGHTHOUSE_NUMBER_OF_RUNS,
      settings: {
        onlyCategories: ["performance"],
      },
    });

    expect(
      configuration.ci.assert.assertions["categories:performance"],
    ).toEqual(["warn", { minScore: LIGHTHOUSE_MINIMUM_PERFORMANCE_SCORE }]);

    expect(configuration.ci.upload).toEqual({
      target: "filesystem",
      outputDir: LIGHTHOUSE_REPORT_DIRECTORY,
    });
  });

  it("generates the default Angular application output directory", async () => {
    const context = await createProject({ framework: "angular" });

    await installPerformanceModule(context);

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LIGHTHOUSE_CONFIGURATION_FILE,
      ),
    ) as {
      ci: {
        collect: {
          staticDistDir: string;
        };
      };
    };

    expect(configuration.ci.collect.staticDistDir).toBe(
      path.join("dist", "performance-test-project", "browser"),
    );
  });

  it("supports an Angular application builder with a string outputPath", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            architect: {
              build: {
                builder: "@angular/build:application",
                options: {
                  outputPath: "dist/custom-app",
                },
              },
            },
          },
        },
      },
    });

    await installPerformanceModule(context);

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LIGHTHOUSE_CONFIGURATION_FILE,
      ),
    ) as {
      ci: {
        collect: {
          staticDistDir: string;
        };
      };
    };

    expect(configuration.ci.collect.staticDistDir).toBe(
      path.join("dist", "custom-app", "browser"),
    );
  });

  it("supports an Angular application builder with an outputPath object", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            targets: {
              build: {
                builder: "@angular/build:application",
                options: {
                  outputPath: {
                    base: "dist/custom-app",
                    browser: "public",
                  },
                },
              },
            },
          },
        },
      },
    });

    await installPerformanceModule(context);

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LIGHTHOUSE_CONFIGURATION_FILE,
      ),
    ) as {
      ci: {
        collect: {
          staticDistDir: string;
        };
      };
    };

    expect(configuration.ci.collect.staticDistDir).toBe(
      path.join("dist", "custom-app", "public"),
    );
  });

  it("uses the base directory when Angular browser output is empty", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            targets: {
              build: {
                builder: "@angular/build:application",
                options: {
                  outputPath: {
                    base: "dist/custom-app",
                    browser: "",
                  },
                },
              },
            },
          },
        },
      },
    });

    await installPerformanceModule(context);

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LIGHTHOUSE_CONFIGURATION_FILE,
      ),
    ) as {
      ci: {
        collect: {
          staticDistDir: string;
        };
      };
    };

    expect(configuration.ci.collect.staticDistDir).toBe(
      path.join("dist", "custom-app"),
    );
  });

  it("supports the Angular browser builder", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            architect: {
              build: {
                builder: "@angular-devkit/build-angular:browser",
                options: {
                  outputPath: "dist/browser-app",
                },
              },
            },
          },
        },
      },
    });

    await installPerformanceModule(context);

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LIGHTHOUSE_CONFIGURATION_FILE,
      ),
    ) as {
      ci: {
        collect: {
          staticDistDir: string;
        };
      };
    };

    expect(configuration.ci.collect.staticDistDir).toBe("dist/browser-app");
  });

  it("uses npm when npm is the selected package manager", async () => {
    const context = await createProject({ packageManager: "npm" });

    await installPerformanceModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      [
        "install",
        "--save-dev",
        `${LIGHTHOUSE_CI_PACKAGE_NAME}@${LIGHTHOUSE_CI_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );
  });

  it("does not install Lighthouse CI when it is already declared", async () => {
    const context = await createProject({
      packageJson: {
        name: "performance-test-project",
        scripts: { build: "vite build" },
        devDependencies: {
          [LIGHTHOUSE_CI_PACKAGE_NAME]: `^${LIGHTHOUSE_CI_VERSION}`,
        },
      },
    });

    await installPerformanceModule(context);

    expect(execa).not.toHaveBeenCalled();
  });

  it("preserves an existing Lighthouse configuration", async () => {
    const existingConfiguration = [
      "ci:",
      "  collect:",
      "    numberOfRuns: 5",
      "",
    ].join("\n");

    const context = await createProject({
      lighthouseConfiguration: existingConfiguration,
    });

    await installPerformanceModule(context);

    await expect(
      readProjectFile(context.project.rootPath, ".lighthouserc.yaml"),
    ).resolves.toBe(existingConfiguration);

    await expect(
      readProjectFile(context.project.rootPath, LIGHTHOUSE_CONFIGURATION_FILE),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("preserves existing package scripts", async () => {
    const context = await createProject({
      packageJson: {
        name: "performance-test-project",
        scripts: {
          build: "vite build",
          performance: "custom-performance-command",
        },
        devDependencies: {},
      },
    });

    await installPerformanceModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);
    const scripts = packageJson.scripts as Record<string, string>;

    expect(scripts.performance).toBe("custom-performance-command");
    expect(scripts["performance:check"]).toBe(
      PERFORMANCE_PACKAGE_SCRIPTS["performance:check"],
    );
    expect(scripts["performance:open"]).toBe(
      PERFORMANCE_PACKAGE_SCRIPTS["performance:open"],
    );
  });

  it("adds the Lighthouse report directory to an existing Git ignore file", async () => {
    const context = await createProject({
      gitIgnore: "node_modules\ndist\n",
    });

    await installPerformanceModule(context);

    const ignore = await readProjectFile(
      context.project.rootPath,
      ".gitignore",
    );

    expect(ignore).toContain("node_modules");
    expect(ignore).toContain("dist");
    expect(ignore.split(/\r?\n/)).toContain(LIGHTHOUSE_GITIGNORE_ENTRY);
  });

  it("does not duplicate the Lighthouse Git ignore entry", async () => {
    const context = await createProject({
      gitIgnore: `node_modules\n${LIGHTHOUSE_GITIGNORE_ENTRY}\n`,
    });

    await installPerformanceModule(context);

    const ignore = await readProjectFile(
      context.project.rootPath,
      ".gitignore",
    );

    expect(
      ignore
        .split(/\r?\n/)
        .filter((entry) => entry === LIGHTHOUSE_GITIGNORE_ENTRY),
    ).toHaveLength(1);
  });

  it("rejects projects without a build script before installing dependencies", async () => {
    const context = await createProject({
      packageJson: {
        name: "performance-test-project",
        scripts: {
          dev: "vite",
        },
        devDependencies: {},
      },
    });

    await expect(installPerformanceModule(context)).rejects.toThrow(
      'requires a "build" script',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported Angular builders before installing dependencies", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            architect: {
              build: {
                builder: "custom:builder",
                options: {},
              },
            },
          },
        },
      },
    });

    await expect(installPerformanceModule(context)).rejects.toThrow(
      "is not supported by the Performance module",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects Angular output directories outside the project", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            architect: {
              build: {
                builder: "@angular/build:application",
                options: {
                  outputPath: "../outside",
                },
              },
            },
          },
        },
      },
    });

    await expect(installPerformanceModule(context)).rejects.toThrow(
      "must stay inside the project directory",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects an Angular workspace without a build target", async () => {
    const context = await createProject({
      framework: "angular",
      angularConfiguration: {
        projects: {
          "performance-test-project": {
            architect: {},
          },
        },
      },
    });

    await expect(installPerformanceModule(context)).rejects.toThrow(
      "does not define a build target",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createProject();

    context.project.framework = "vue" as never;

    await expect(installPerformanceModule(context)).rejects.toThrow(
      'does not support the "vue" framework',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported package managers", async () => {
    const context = await createProject();

    context.packageManager = "yarn" as never;

    await expect(installPerformanceModule(context)).rejects.toThrow(
      '"yarn" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("is idempotent when installed more than once", async () => {
    const context = await createProject();

    await installPerformanceModule(context);
    await simulateInstalledDependency(context);
    await installPerformanceModule(context);

    expect(execa).toHaveBeenCalledOnce();

    const ignore = await readProjectFile(
      context.project.rootPath,
      ".gitignore",
    );

    expect(
      ignore
        .split(/\r?\n/)
        .filter((entry) => entry === LIGHTHOUSE_GITIGNORE_ENTRY),
    ).toHaveLength(1);
  });
});
