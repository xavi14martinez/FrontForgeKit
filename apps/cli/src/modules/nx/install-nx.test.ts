/**
 * Tests for installing Nx without overwriting existing project configuration.
 */

import { confirm } from "@clack/prompts";
import { execa } from "execa";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NX_GITIGNORE_ENTRIES, NX_VERSION } from "./constants.js";
import { installNxModule } from "./install-nx.js";

import type { ModuleInstallContext } from "../types.js";
import type { ProjectInfo } from "@frontforgekit/core";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

vi.mock("@clack/prompts", () => ({
  confirm: vi.fn(),
}));

describe("installNxModule", () => {
  let temporaryDirectory: string | undefined;
  let context: ModuleInstallContext;

  async function createProject(
    packageJson: Record<string, unknown> = {
      name: "example",
      scripts: {
        build: "vite build",
        test: "vitest run",
      },
    },
    typescriptVersion = "6.0.2",
  ): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-nx-install-"),
    );

    const dependencies = packageJson.devDependencies;

    const devDependencies = {
      typescript: "^6.0.2",
      ...(typeof dependencies === "object" &&
      dependencies !== null &&
      !Array.isArray(dependencies)
        ? dependencies
        : {}),
    };

    await writeFile(
      path.join(temporaryDirectory, "package.json"),
      `${JSON.stringify(
        {
          ...packageJson,
          devDependencies,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    const typescriptDirectory = path.join(
      temporaryDirectory,
      "node_modules",
      "typescript",
    );

    await mkdir(typescriptDirectory, { recursive: true });

    await writeFile(
      path.join(typescriptDirectory, "package.json"),
      JSON.stringify({
        name: "typescript",
        version: typescriptVersion,
      }),
      "utf8",
    );

    const project: ProjectInfo = {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "example",
      framework: "react",
      packageManager: "pnpm",
      hasTypeScript: true,
    };

    context = {
      project,
      packageManager: "pnpm",
    };

    return temporaryDirectory;
  }

  async function readPackageJson(): Promise<Record<string, unknown>> {
    if (!temporaryDirectory) {
      throw new Error("The test project has not been initialized.");
    }

    return JSON.parse(
      await readFile(path.join(temporaryDirectory, "package.json"), "utf8"),
    ) as Record<string, unknown>;
  }

  async function readNxConfiguration(): Promise<Record<string, unknown>> {
    if (!temporaryDirectory) {
      throw new Error("The test project has not been initialized.");
    }

    return JSON.parse(
      await readFile(path.join(temporaryDirectory, "nx.json"), "utf8"),
    ) as Record<string, unknown>;
  }

  beforeEach(() => {
    vi.mocked(execa).mockResolvedValue({} as never);
    vi.mocked(confirm).mockResolvedValue(true);
  });

  afterEach(async () => {
    vi.clearAllMocks();

    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("installs Nx and enables the default build cache", async () => {
    const directory = await createProject();

    await writeFile(
      path.join(directory, ".gitignore"),
      "node_modules\ndist\n",
      "utf8",
    );

    await installNxModule(context);

    expect(confirm).toHaveBeenCalledOnce();

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", "--allow-build=nx", `nx@${NX_VERSION}`],
      { cwd: directory },
    );

    const packageJson = await readPackageJson();

    expect(packageJson.nx).toEqual({});
    expect(packageJson.scripts).toEqual({
      build: "vite build",
      test: "vitest run",
    });

    const nxConfiguration = await readNxConfiguration();

    expect(nxConfiguration).toEqual({
      $schema: "./node_modules/nx/schemas/nx-schema.json",
      targetDefaults: {
        build: {
          cache: true,
        },
      },
    });

    const gitignore = await readFile(
      path.join(directory, ".gitignore"),
      "utf8",
    );

    for (const entry of NX_GITIGNORE_ENTRIES) {
      expect(gitignore).toContain(entry);
    }
  });

  it("uses npm without requesting pnpm build-script permission", async () => {
    const directory = await createProject();

    context = {
      ...context,
      packageManager: "npm",
    };

    await installNxModule(context);

    expect(confirm).not.toHaveBeenCalled();

    expect(execa).toHaveBeenCalledWith(
      "npm",
      ["install", "--save-dev", `nx@${NX_VERSION}`],
      { cwd: directory },
    );
  });

  it("does not install Nx when pnpm build-script permission is denied", async () => {
    await createProject();

    vi.mocked(confirm).mockResolvedValue(false);

    await expect(installNxModule(context)).rejects.toThrow(
      "permission to run its installation scripts was not granted",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects incompatible TypeScript before requesting permission", async () => {
    await createProject(undefined, "7.1.2");

    await expect(installNxModule(context)).rejects.toThrow(
      "does not support the installed TypeScript version 7.1.2",
    );

    expect(confirm).not.toHaveBeenCalled();
    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.nx).toBeUndefined();
  });

  it("does not reinstall an existing Nx dependency", async () => {
    await createProject({
      name: "example",
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    await installNxModule(context);

    expect(execa).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();

    const packageJson = await readPackageJson();

    expect(packageJson.nx).toEqual({});

    const nxConfiguration = await readNxConfiguration();

    expect(nxConfiguration.targetDefaults).toEqual({
      build: {
        cache: true,
      },
    });
  });

  it("preserves existing Nx configuration while enabling build caching", async () => {
    const directory = await createProject({
      name: "example",
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify(
        {
          $schema: "./node_modules/nx/schemas/nx-schema.json",
          defaultBase: "main",
          namedInputs: {
            sharedGlobals: ["{workspaceRoot}/tsconfig.base.json"],
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    await installNxModule(context);

    const nxConfiguration = await readNxConfiguration();

    expect(nxConfiguration).toEqual({
      $schema: "./node_modules/nx/schemas/nx-schema.json",
      defaultBase: "main",
      namedInputs: {
        sharedGlobals: ["{workspaceRoot}/tsconfig.base.json"],
      },
      targetDefaults: {
        build: {
          cache: true,
        },
      },
    });
  });

  it("preserves existing build target defaults while enabling caching", async () => {
    const directory = await createProject({
      name: "example",
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify(
        {
          targetDefaults: {
            build: {
              dependsOn: ["^build"],
              inputs: ["production", "^production"],
            },
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    await installNxModule(context);

    const nxConfiguration = await readNxConfiguration();

    expect(nxConfiguration.targetDefaults).toEqual({
      build: {
        dependsOn: ["^build"],
        inputs: ["production", "^production"],
        cache: true,
      },
    });
  });

  it("preserves an explicitly disabled build cache", async () => {
    const directory = await createProject({
      name: "example",
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    const originalConfiguration = {
      targetDefaults: {
        build: {
          cache: false,
          dependsOn: ["^build"],
        },
      },
    };

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify(originalConfiguration, null, 2),
      "utf8",
    );

    await installNxModule(context);

    const nxConfiguration = await readNxConfiguration();

    expect(nxConfiguration).toEqual(originalConfiguration);
  });

  it("preserves other target defaults while adding build caching", async () => {
    const directory = await createProject({
      name: "example",
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify(
        {
          targetDefaults: {
            test: {
              cache: true,
              inputs: ["default"],
            },
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    await installNxModule(context);

    const nxConfiguration = await readNxConfiguration();

    expect(nxConfiguration.targetDefaults).toEqual({
      test: {
        cache: true,
        inputs: ["default"],
      },
      build: {
        cache: true,
      },
    });
  });

  it("rejects invalid target defaults before installing dependencies", async () => {
    const directory = await createProject();

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify({
        targetDefaults: [],
      }),
      "utf8",
    );

    await expect(installNxModule(context)).rejects.toThrow(
      '"targetDefaults" property',
    );

    expect(execa).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("rejects invalid build target defaults before installing dependencies", async () => {
    const directory = await createProject();

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify({
        targetDefaults: {
          build: "invalid",
        },
      }),
      "utf8",
    );

    await expect(installNxModule(context)).rejects.toThrow(
      '"targetDefaults.build" property',
    );

    expect(execa).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("rejects a non-boolean build cache setting", async () => {
    const directory = await createProject();

    await writeFile(
      path.join(directory, "nx.json"),
      JSON.stringify({
        targetDefaults: {
          build: {
            cache: "enabled",
          },
        },
      }),
      "utf8",
    );

    await expect(installNxModule(context)).rejects.toThrow(
      '"targetDefaults.build.cache" property',
    );

    expect(execa).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("preserves an existing package.json Nx configuration", async () => {
    await createProject({
      name: "example",
      nx: {
        defaultBase: "develop",
        useDaemonProcess: false,
      },
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    await installNxModule(context);

    const packageJson = await readPackageJson();

    expect(packageJson.nx).toEqual({
      defaultBase: "develop",
      useDaemonProcess: false,
    });
  });

  it("does not create a .gitignore file when one does not exist", async () => {
    const directory = await createProject();

    await installNxModule(context);

    await expect(
      readFile(path.join(directory, ".gitignore"), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("does not duplicate existing Nx ignore entries", async () => {
    const directory = await createProject({
      name: "example",
      devDependencies: {
        nx: "^24.2.1",
      },
    });

    await writeFile(
      path.join(directory, ".gitignore"),
      `${NX_GITIGNORE_ENTRIES.join("\n")}\n`,
      "utf8",
    );

    await installNxModule(context);

    const gitignore = await readFile(
      path.join(directory, ".gitignore"),
      "utf8",
    );

    for (const entry of NX_GITIGNORE_ENTRIES) {
      expect(
        gitignore.split(/\r?\n/).filter((line) => line === entry),
      ).toHaveLength(1);
    }
  });

  it("rejects malformed nx.json before installing dependencies", async () => {
    const directory = await createProject();

    await writeFile(path.join(directory, "nx.json"), "{ invalid json", "utf8");

    await expect(installNxModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("rejects an unsupported package manager", async () => {
    await createProject();

    context = {
      ...context,
      packageManager: "unknown" as ModuleInstallContext["packageManager"],
    };

    await expect(installNxModule(context)).rejects.toThrow(
      'The "unknown" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object nx property before installing dependencies", async () => {
    await createProject({
      name: "example",
      nx: "invalid",
    });

    await expect(installNxModule(context)).rejects.toThrow(
      'The "nx" property in package.json must be a JSON object.',
    );

    expect(execa).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("does not create configuration when dependency installation fails", async () => {
    const directory = await createProject();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Package installation failed."),
    );

    await expect(installNxModule(context)).rejects.toThrow(
      "Package installation failed",
    );

    await expect(
      readFile(path.join(directory, "nx.json"), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });

    const packageJson = await readPackageJson();

    expect(packageJson.nx).toBeUndefined();
  });
});
