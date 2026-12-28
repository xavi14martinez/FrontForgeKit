/**
 * Tests GitHub Actions CI workflow generation.
 */

import { execa } from "execa";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CI_WORKFLOW_DIRECTORY,
  CI_WORKFLOW_FILENAME,
  MINIMUM_NODE_VERSION,
} from "./constants.js";
import { installCIModule } from "./install-ci.js";

import type { ModuleInstallContext } from "../types.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

describe("installCIModule", () => {
  let temporaryDirectory: string | undefined;

  /**
   * Creates a minimal project with a lockfile and build script.
   */
  async function createProject(
    options: {
      framework?: "react" | "angular";
      packageManager?: "pnpm" | "npm";
      packageJson?: Record<string, unknown>;
      existingWorkflow?: string;
      lockfile?: boolean;
    } = {},
  ): Promise<ModuleInstallContext> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-ci-"),
    );

    const packageManager = options.packageManager ?? "pnpm";

    const packageJson = options.packageJson ?? {
      name: "ci-validation",
      version: "1.0.0",
      packageManager: packageManager === "pnpm" ? "pnpm@12.30.1" : "npm@11.0.0",
      scripts: {
        build: "vite build",
        lint: "eslint .",
        typecheck: "tsc --noEmit",
        test: "vitest",
        "test:run": "vitest run",
      },
    };

    await writeFile(
      path.join(temporaryDirectory, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    if (options.lockfile !== false) {
      const lockfile =
        packageManager === "pnpm" ? "pnpm-lock.yaml" : "package-lock.json";

      await writeFile(path.join(temporaryDirectory, lockfile), "", "utf8");
    }

    if (options.existingWorkflow !== undefined) {
      const workflowDirectory = path.join(
        temporaryDirectory,
        CI_WORKFLOW_DIRECTORY,
      );

      await mkdir(workflowDirectory, { recursive: true });

      await writeFile(
        path.join(workflowDirectory, CI_WORKFLOW_FILENAME),
        options.existingWorkflow,
        "utf8",
      );
    }

    return {
      project: {
        rootPath: temporaryDirectory,
        packageJsonPath: path.join(temporaryDirectory, "package.json"),
        packageName: "ci-validation",
        framework: options.framework ?? "react",
        packageManager,
        hasTypeScript: true,
      },
      packageManager,
    };
  }

  /**
   * Reads the generated CI workflow.
   */
  async function readWorkflow(): Promise<string> {
    if (!temporaryDirectory) {
      throw new Error("The test project has not been initialized.");
    }

    return readFile(
      path.join(
        temporaryDirectory,
        CI_WORKFLOW_DIRECTORY,
        CI_WORKFLOW_FILENAME,
      ),
      "utf8",
    );
  }

  beforeEach(() => {
    vi.mocked(execa).mockResolvedValue({
      stdout: "12.30.1",
    } as never);
  });

  afterEach(async () => {
    vi.clearAllMocks();

    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("generates the default pnpm workflow", async () => {
    const context = await createProject();

    await installCIModule(context);

    const workflow = await readWorkflow();

    expect(workflow).toContain("name: CI");
    expect(workflow).toContain("push:");
    expect(workflow).toContain("pull_request:");
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("actions/checkout@v6");
    expect(workflow).toContain("actions/setup-node@v7");
    expect(workflow).toContain("pnpm/action-setup@v6.1.1");
    expect(workflow).toContain(`node-version: "${MINIMUM_NODE_VERSION}"`);
    expect(workflow).toContain('version: "12.30.1"');
    expect(workflow).toContain("pnpm install --frozen-lockfile");
    expect(workflow).toContain("pnpm run --if-present lint");
    expect(workflow).toContain("pnpm run --if-present typecheck");
    expect(workflow).toContain("pnpm run test:run");
    expect(workflow).toContain("pnpm run --if-present test");
    expect(workflow).toContain("pnpm run build");
    expect(workflow).toContain("contents: read");
    expect(workflow).toContain("cancel-in-progress: true");

    expect(execa).not.toHaveBeenCalled();
  });

  it("uses the locally installed pnpm version when packageManager is missing", async () => {
    const context = await createProject({
      packageJson: {
        name: "ci-validation",
        scripts: {
          build: "vite build",
        },
      },
    });

    await installCIModule(context);

    expect(execa).toHaveBeenCalledWith("pnpm", ["--version"], {
      cwd: context.project.rootPath,
    });

    const workflow = await readWorkflow();

    expect(workflow).toContain('version: "12.30.1"');
  });

  it("rejects an invalid locally installed pnpm version", async () => {
    const context = await createProject({
      packageJson: {
        name: "ci-validation",
        scripts: {
          build: "vite build",
        },
      },
    });

    vi.mocked(execa).mockResolvedValueOnce({
      stdout: "latest",
    } as never);

    await expect(installCIModule(context)).rejects.toThrow(
      "Unable to determine a valid pnpm version",
    );
  });

  it("uses npm and npm ci for npm projects", async () => {
    const context = await createProject({ packageManager: "npm" });

    await installCIModule(context);

    const workflow = await readWorkflow();

    expect(workflow).toContain("cache: npm");
    expect(workflow).toContain("npm ci");
    expect(workflow).toContain("npm run lint --if-present");
    expect(workflow).toContain("npm run typecheck --if-present");
    expect(workflow).toContain("npm run test:run");
    expect(workflow).toContain("npm run test --if-present");
    expect(workflow).toContain("npm run build");
    expect(workflow).not.toContain("pnpm/action-setup");
    expect(workflow).not.toContain("pnpm install");
    expect(execa).not.toHaveBeenCalled();
  });

  it("supports Angular projects", async () => {
    const context = await createProject({ framework: "angular" });

    await installCIModule(context);

    const workflow = await readWorkflow();

    expect(workflow).toContain("pnpm install --frozen-lockfile");
    expect(workflow).toContain("pnpm run build");
  });

  it("supports projects without optional quality scripts", async () => {
    const context = await createProject({
      packageJson: {
        name: "ci-validation",
        scripts: {
          build: "vite build",
        },
        packageManager: "pnpm@12.30.1",
      },
    });

    await installCIModule(context);

    const workflow = await readWorkflow();

    expect(workflow).toContain("pnpm run --if-present lint");
    expect(workflow).toContain("pnpm run --if-present typecheck");
    expect(workflow).toContain("pnpm run --if-present test");
    expect(workflow).toContain("pnpm run build");
  });

  it("requires a build script", async () => {
    const context = await createProject({
      packageJson: {
        name: "ci-validation",
        scripts: {
          lint: "eslint .",
        },
        packageManager: "pnpm@12.30.1",
      },
    });

    await expect(installCIModule(context)).rejects.toThrow(
      'requires a "build" script',
    );

    await expect(readWorkflow()).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("requires a pnpm lockfile", async () => {
    const context = await createProject({ lockfile: false });

    await expect(installCIModule(context)).rejects.toThrow(
      'requires "pnpm-lock.yaml"',
    );

    await expect(readWorkflow()).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("requires an npm lockfile", async () => {
    const context = await createProject({
      packageManager: "npm",
      lockfile: false,
    });

    await expect(installCIModule(context)).rejects.toThrow(
      'requires "package-lock.json"',
    );
  });

  it("does not overwrite an existing workflow", async () => {
    const existingWorkflow = "name: Existing CI\n";
    const context = await createProject({ existingWorkflow });

    await installCIModule(context);

    expect(await readWorkflow()).toBe(existingWorkflow);
    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects malformed package manifests", async () => {
    const context = await createProject();

    await writeFile(
      path.join(context.project.rootPath, "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installCIModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    await expect(readWorkflow()).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createProject();

    context.project.framework = "unknown" as never;

    await expect(installCIModule(context)).rejects.toThrow(
      'does not support the "unknown" framework',
    );
  });

  it("rejects unsupported package managers", async () => {
    const context = await createProject();

    context.packageManager = "yarn" as never;

    await expect(installCIModule(context)).rejects.toThrow(
      '"yarn" package manager is not supported',
    );
  });

  it("creates the workflow directory when it does not exist", async () => {
    const context = await createProject();

    await installCIModule(context);

    expect(await readWorkflow()).toContain("name: CI");
  });
});
