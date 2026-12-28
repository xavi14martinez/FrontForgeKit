/**
 * Tests Prettier installation and project formatting configuration.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execa } from "execa";

import {
  DEFAULT_PRETTIER_CONFIGURATION,
  FORMATTING_PACKAGE_SCRIPTS,
  PRETTIER_IGNORE_ENTRIES,
  PRETTIER_PACKAGE_NAME,
  PRETTIER_VERSION,
} from "./constants.js";
import { installFormattingModule } from "./install-formatting.js";

import type { ModuleInstallContext } from "../types.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

let temporaryDirectory: string | undefined;

/**
 * Creates a minimal React or Angular project for installer tests.
 */
async function createProject(
  options: {
    packageJson?: Record<string, unknown>;
    prettierConfiguration?: string;
    prettierIgnore?: string;
    framework?: "react" | "angular";
    packageManager?: "pnpm" | "npm";
  } = {},
): Promise<ModuleInstallContext> {
  temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-formatting-"),
  );

  const packageJson = options.packageJson ?? {
    name: "formatting-validation",
    version: "1.0.0",
    scripts: {
      build: "vite build",
    },
    devDependencies: {
      vite: "^8.0.0",
    },
  };

  await writeFile(
    path.join(temporaryDirectory, "package.json"),
    `${JSON.stringify(packageJson, null, 2)}\n`,
    "utf8",
  );

  if (options.prettierConfiguration !== undefined) {
    await writeFile(
      path.join(temporaryDirectory, ".prettierrc.json"),
      options.prettierConfiguration,
      "utf8",
    );
  }

  if (options.prettierIgnore !== undefined) {
    await writeFile(
      path.join(temporaryDirectory, ".prettierignore"),
      options.prettierIgnore,
      "utf8",
    );
  }

  const packageManager = options.packageManager ?? "pnpm";

  return {
    project: {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "formatting-validation",
      framework: options.framework ?? "react",
      packageManager,
      hasTypeScript: true,
    },
    packageManager,
  };
}

/**
 * Reads the generated package manifest.
 */
async function readProjectJson(): Promise<Record<string, unknown>> {
  if (!temporaryDirectory) {
    throw new Error("The temporary project has not been created.");
  }

  return JSON.parse(
    await readFile(path.join(temporaryDirectory, "package.json"), "utf8"),
  ) as Record<string, unknown>;
}

/**
 * Reads a generated project file.
 */
async function readProjectFile(filename: string): Promise<string> {
  if (!temporaryDirectory) {
    throw new Error("The temporary project has not been created.");
  }

  return readFile(path.join(temporaryDirectory, filename), "utf8");
}

beforeEach(() => {
  vi.mocked(execa).mockResolvedValue({} as never);
});

afterEach(async () => {
  vi.clearAllMocks();

  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
    temporaryDirectory = undefined;
  }
});

describe("installFormattingModule", () => {
  it("installs Prettier and generates the default configuration", async () => {
    const context = await createProject();

    await installFormattingModule(context);

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", `${PRETTIER_PACKAGE_NAME}@${PRETTIER_VERSION}`],
      { cwd: context.project.rootPath },
    );

    const configuration = JSON.parse(
      await readProjectFile(".prettierrc.json"),
    ) as Record<string, unknown>;

    expect(configuration).toEqual(DEFAULT_PRETTIER_CONFIGURATION);

    const ignore = await readProjectFile(".prettierignore");

    for (const entry of PRETTIER_IGNORE_ENTRIES) {
      expect(ignore.split(/\r?\n/)).toContain(entry);
    }

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts.format).toBe(FORMATTING_PACKAGE_SCRIPTS.format);
    expect(scripts["format:check"]).toBe(
      FORMATTING_PACKAGE_SCRIPTS["format:check"],
    );
  });

  it("uses npm when npm is the selected package manager", async () => {
    const context = await createProject({ packageManager: "npm" });

    await installFormattingModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      ["install", "--save-dev", `${PRETTIER_PACKAGE_NAME}@${PRETTIER_VERSION}`],
      { cwd: context.project.rootPath },
    );
  });

  it("supports Angular projects", async () => {
    const context = await createProject({ framework: "angular" });

    await installFormattingModule(context);

    await expect(readProjectFile(".prettierrc.json")).resolves.toBeTruthy();
    expect(execa).toHaveBeenCalledOnce();
  });

  it("preserves existing package scripts", async () => {
    const context = await createProject({
      packageJson: {
        name: "formatting-validation",
        scripts: {
          build: "vite build",
          format: "custom-format-command",
        },
      },
    });

    await installFormattingModule(context);

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts.build).toBe("vite build");
    expect(scripts.format).toBe("custom-format-command");
    expect(scripts["format:check"]).toBe(
      FORMATTING_PACKAGE_SCRIPTS["format:check"],
    );
  });

  it("does not reinstall an already declared Prettier dependency", async () => {
    const context = await createProject({
      packageJson: {
        name: "formatting-validation",
        devDependencies: {
          prettier: "^3.10.0",
        },
      },
    });

    await installFormattingModule(context);

    expect(execa).not.toHaveBeenCalled();
  });

  it("recognizes Prettier declared in dependencies", async () => {
    const context = await createProject({
      packageJson: {
        name: "formatting-validation",
        dependencies: {
          prettier: "^3.10.0",
        },
      },
    });

    await installFormattingModule(context);

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not overwrite an existing Prettier configuration file", async () => {
    const existingConfiguration = '{ "tabWidth": 4 }\n';
    const context = await createProject({
      prettierConfiguration: existingConfiguration,
    });

    await installFormattingModule(context);

    await expect(readProjectFile(".prettierrc.json")).resolves.toBe(
      existingConfiguration,
    );
  });

  it("recognizes the Prettier configuration in package.json", async () => {
    const context = await createProject({
      packageJson: {
        name: "formatting-validation",
        prettier: {
          tabWidth: 4,
        },
      },
    });

    await installFormattingModule(context);

    await expect(readProjectFile(".prettierrc.json")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("preserves existing Prettier ignore entries", async () => {
    const context = await createProject({
      prettierIgnore: "custom-generated-folder\n",
    });

    await installFormattingModule(context);

    const ignore = await readProjectFile(".prettierignore");

    expect(ignore).toContain("custom-generated-folder");
    expect(ignore).toContain("node_modules");
    expect(ignore).toContain("dist");
  });

  it("does not duplicate existing Prettier ignore entries", async () => {
    const context = await createProject({
      prettierIgnore: "node_modules\ndist\n",
    });

    await installFormattingModule(context);

    const ignore = await readProjectFile(".prettierignore");

    expect(ignore.match(/^node_modules$/gm)).toHaveLength(1);
    expect(ignore.match(/^dist$/gm)).toHaveLength(1);
  });

  it("preserves CRLF line endings in an existing ignore file", async () => {
    const context = await createProject({
      prettierIgnore: "custom-folder\r\n",
    });

    await installFormattingModule(context);

    const ignore = await readProjectFile(".prettierignore");

    expect(ignore).toContain("custom-folder\r\n");
    expect(ignore).toContain("node_modules\r\n");
    expect(ignore).not.toContain("custom-folder\nnode_modules");
  });

  it("is idempotent when installed more than once", async () => {
    const context = await createProject();

    await installFormattingModule(context);

    // Simulate the package manager updating package.json after installation.
    const packageJson = await readProjectJson();
    const devDependencies = packageJson.devDependencies as Record<
      string,
      string
    >;

    devDependencies[PRETTIER_PACKAGE_NAME] = `^${PRETTIER_VERSION}`;

    await writeFile(
      context.project.packageJsonPath,
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    await installFormattingModule(context);

    expect(execa).toHaveBeenCalledOnce();

    const ignore = await readProjectFile(".prettierignore");

    expect(ignore.match(/^node_modules$/gm)).toHaveLength(1);
  });

  it("rejects malformed package manifests before installing dependencies", async () => {
    const context = await createProject();

    await writeFile(context.project.packageJsonPath, "{ invalid json", "utf8");

    await expect(installFormattingModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object scripts property", async () => {
    const context = await createProject({
      packageJson: {
        name: "formatting-validation",
        scripts: [],
      },
    });

    await expect(installFormattingModule(context)).rejects.toThrow(
      '"scripts" property in package.json must be an object',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createProject();

    context.project.framework = "unknown" as never;

    await expect(installFormattingModule(context)).rejects.toThrow(
      'does not support the "unknown" framework',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported package managers", async () => {
    const context = await createProject();

    context.packageManager = "yarn" as never;

    await expect(installFormattingModule(context)).rejects.toThrow(
      '"yarn" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not create configuration files when dependency installation fails", async () => {
    const context = await createProject();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Prettier installation failed"),
    );

    await expect(installFormattingModule(context)).rejects.toThrow(
      "Prettier installation failed",
    );

    await expect(readProjectFile(".prettierrc.json")).rejects.toMatchObject({
      code: "ENOENT",
    });

    await expect(readProjectFile(".prettierignore")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});
