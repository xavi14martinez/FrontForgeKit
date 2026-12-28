/**
 * Tests Snyk module installation and project configuration.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execa } from "execa";

import { installSnykModule } from "./install-snyk.js";

import type { ModuleInstallContext } from "../types.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

let temporaryDirectory: string | undefined;

/**
 * Creates a minimal frontend project for installer tests.
 */
async function createProject(
  options: {
    packageJson?: Record<string, unknown>;
    framework?: "react" | "angular";
    packageManager?: "pnpm" | "npm";
  } = {},
): Promise<ModuleInstallContext> {
  temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-snyk-"),
  );

  const packageJson = options.packageJson ?? {
    name: "snyk-validation",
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

  return {
    project: {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "snyk-validation",
      framework: options.framework ?? "react",
      packageManager: options.packageManager ?? "pnpm",
      hasTypeScript: true,
    },
    packageManager: options.packageManager ?? "pnpm",
  };
}

/**
 * Reads the temporary project's package manifest.
 */
async function readProjectJson(): Promise<Record<string, unknown>> {
  if (!temporaryDirectory) {
    throw new Error("The temporary project has not been created.");
  }

  return JSON.parse(
    await readFile(path.join(temporaryDirectory, "package.json"), "utf8"),
  ) as Record<string, unknown>;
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

describe("installSnykModule", () => {
  it("installs the Snyk CLI and adds the default security scripts", async () => {
    const context = await createProject();

    await installSnykModule(context);

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", "--allow-build=snyk", "snyk@1.1310.0"],
      { cwd: context.project.rootPath },
    );

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts).toEqual({
      build: "vite build",
      "snyk:auth": "snyk auth",
      "snyk:test": "snyk test --all-projects",
      "snyk:code": "snyk code test",
      "snyk:monitor": "snyk monitor --all-projects",
    });
  });

  it("uses npm when npm is the selected package manager", async () => {
    const context = await createProject({ packageManager: "npm" });

    await installSnykModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      ["install", "--save-dev", "snyk@1.1310.0"],
      { cwd: context.project.rootPath },
    );
  });

  it("supports Angular projects", async () => {
    const context = await createProject({ framework: "angular" });

    await installSnykModule(context);

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts["snyk:test"]).toBe("snyk test --all-projects");
    expect(scripts["snyk:code"]).toBe("snyk code test");
  });

  it("preserves existing package scripts", async () => {
    const context = await createProject({
      packageJson: {
        name: "snyk-validation",
        scripts: {
          build: "vite build",
          test: "vitest run",
          "snyk:test": "custom-security-command",
        },
      },
    });

    await installSnykModule(context);

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts.build).toBe("vite build");
    expect(scripts.test).toBe("vitest run");
    expect(scripts["snyk:test"]).toBe("custom-security-command");
    expect(scripts["snyk:code"]).toBe("snyk code test");
  });

  it("does not reinstall an already declared Snyk dependency", async () => {
    const context = await createProject({
      packageJson: {
        name: "snyk-validation",
        devDependencies: {
          snyk: "^1.1310.0",
        },
      },
    });

    await installSnykModule(context);

    expect(execa).not.toHaveBeenCalled();

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts["snyk:test"]).toBe("snyk test --all-projects");
  });

  it("detects Snyk in optional dependencies", async () => {
    const context = await createProject({
      packageJson: {
        name: "snyk-validation",
        optionalDependencies: {
          snyk: "^1.1310.0",
        },
      },
    });

    await installSnykModule(context);

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not overwrite existing scripts when installation is repeated", async () => {
    const context = await createProject();

    await installSnykModule(context);

    // Simulate the package manager adding Snyk to devDependencies.
    const installedPackageJson = await readProjectJson();
    const devDependencies = installedPackageJson.devDependencies as Record<
      string,
      unknown
    >;

    devDependencies.snyk = "1.1310.0";

    await writeFile(
      path.join(context.project.rootPath, "package.json"),
      `${JSON.stringify(installedPackageJson, null, 2)}\n`,
      "utf8",
    );

    const firstPackageJson = await readProjectJson();

    await installSnykModule(context);

    const secondPackageJson = await readProjectJson();

    expect(secondPackageJson).toEqual(firstPackageJson);
    expect(execa).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed package manifests before installing dependencies", async () => {
    const context = await createProject();

    await writeFile(
      path.join(context.project.rootPath, "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installSnykModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object scripts property", async () => {
    const context = await createProject({
      packageJson: {
        name: "snyk-validation",
        scripts: [],
      },
    });

    await expect(installSnykModule(context)).rejects.toThrow(
      '"scripts" property in package.json must be an object',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createProject();

    context.project.framework = "unknown" as never;

    await expect(installSnykModule(context)).rejects.toThrow(
      'does not support the "unknown" framework',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported package managers", async () => {
    const context = await createProject();

    context.packageManager = "yarn" as never;

    await expect(installSnykModule(context)).rejects.toThrow(
      '"yarn" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not modify the package manifest when dependency installation fails", async () => {
    const context = await createProject();
    const originalPackageJson = await readProjectJson();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Snyk installation failed"),
    );

    await expect(installSnykModule(context)).rejects.toThrow(
      "Snyk installation failed",
    );

    expect(await readProjectJson()).toEqual(originalPackageJson);
  });
});
