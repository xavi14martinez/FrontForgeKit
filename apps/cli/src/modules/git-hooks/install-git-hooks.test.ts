/**
 * Tests Git Hooks installation for React and Angular projects.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { execa } from "execa";

import type { ModuleInstallContext } from "../types.js";
import {
  DEFAULT_LINT_STAGED_CONFIGURATION,
  HUSKY_VERSION,
  LINT_STAGED_CONFIGURATION_FILE,
  LINT_STAGED_PACKAGE_NAME,
  LINT_STAGED_VERSION,
  PRE_COMMIT_HOOK,
  getHuskySetupCommand,
  getPreCommitCommand,
} from "./constants.js";

import { installGitHooksModule } from "./install-git-hooks.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

/**
 * Creates a temporary project with a package manifest.
 */
async function createProject(
  framework: "react" | "angular" = "react",
  packageManager: "pnpm" | "npm" = "pnpm",
): Promise<ModuleInstallContext> {
  const rootPath = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-git-hooks-"),
  );

  const packageName = "git-hooks-test-project";

  await writeFile(
    path.join(rootPath, "package.json"),
    JSON.stringify(
      {
        name: packageName,
        version: "1.0.0",
        private: true,
        scripts: {
          build: framework === "react" ? "vite build" : "ng build",
        },
        devDependencies: {},
      },
      null,
      2,
    ),
    "utf8",
  );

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

describe("installGitHooksModule", () => {
  const projectDirectories: string[] = [];

  afterEach(async () => {
    vi.resetAllMocks();

    await Promise.all(
      projectDirectories
        .splice(0)
        .map((directory) => rm(directory, { recursive: true, force: true })),
    );
  });

  async function createTrackedProject(
    framework: "react" | "angular" = "react",
    packageManager: "pnpm" | "npm" = "pnpm",
  ): Promise<ModuleInstallContext> {
    const context = await createProject(framework, packageManager);

    projectDirectories.push(context.project.rootPath);

    vi.mocked(execa).mockResolvedValue({
      stdout: context.project.rootPath,
    } as never);

    return context;
  }

  it("installs Husky and lint-staged in a React pnpm project", async () => {
    const context = await createTrackedProject();

    await installGitHooksModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    const scripts = packageJson.scripts as Record<string, string>;
    const dependencies = packageJson.devDependencies as Record<string, string>;

    expect(scripts.prepare).toBe("husky");
    expect(dependencies).toBeDefined();

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      [
        "add",
        "--save-dev",
        `husky@${HUSKY_VERSION}`,
        `lint-staged@${LINT_STAGED_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );
  });

  it("creates the default lint-staged configuration", async () => {
    const context = await createTrackedProject();

    await installGitHooksModule(context);

    const configuration = JSON.parse(
      await readProjectFile(
        context.project.rootPath,
        LINT_STAGED_CONFIGURATION_FILE,
      ),
    ) as Record<string, unknown>;

    expect(configuration).toEqual(DEFAULT_LINT_STAGED_CONFIGURATION);
  });

  it("creates a pre-commit hook that runs lint-staged", async () => {
    const context = await createTrackedProject();

    await installGitHooksModule(context);

    const hook = await readProjectFile(
      context.project.rootPath,
      path.join(".husky", PRE_COMMIT_HOOK),
    );

    expect(hook).toBe(`${getPreCommitCommand("pnpm")}\n`);
  });

  it("activates Husky after configuring the hook", async () => {
    const context = await createTrackedProject();

    await installGitHooksModule(context);

    const setup = getHuskySetupCommand("pnpm");

    expect(execa).toHaveBeenCalledWith(setup.command, setup.args, {
      cwd: context.project.rootPath,
    });
  });

  it("supports Angular projects", async () => {
    const context = await createTrackedProject("angular");

    await installGitHooksModule(context);

    await expect(
      readProjectFile(
        context.project.rootPath,
        path.join(".husky", PRE_COMMIT_HOOK),
      ),
    ).resolves.toContain("lint-staged");
  });

  it("supports npm projects", async () => {
    const context = await createTrackedProject("react", "npm");

    await installGitHooksModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      [
        "install",
        "--save-dev",
        `husky@${HUSKY_VERSION}`,
        `lint-staged@${LINT_STAGED_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );

    const hook = await readProjectFile(
      context.project.rootPath,
      path.join(".husky", PRE_COMMIT_HOOK),
    );

    expect(hook).toBe(`${getPreCommitCommand("npm")}\n`);
  });

  it("preserves an existing prepare script", async () => {
    const context = await createTrackedProject();

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: {
          prepare: "node ./scripts/prepare.js",
        },
        devDependencies: {},
      }),
    );

    await installGitHooksModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    const scripts = packageJson.scripts as Record<string, string>;

    expect(scripts.prepare).toBe("node ./scripts/prepare.js && husky");
  });

  it("does not duplicate Husky in an existing prepare script", async () => {
    const context = await createTrackedProject();

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: {
          prepare: "husky",
        },
        devDependencies: {
          husky: HUSKY_VERSION,
          [LINT_STAGED_PACKAGE_NAME]: LINT_STAGED_VERSION,
        },
      }),
    );

    await installGitHooksModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    const scripts = packageJson.scripts as Record<string, string>;

    expect(scripts.prepare).toBe("husky");
    expect(execa).toHaveBeenCalledTimes(2);
  });

  it("preserves an existing pre-commit hook", async () => {
    const context = await createTrackedProject();
    const hooksDirectory = path.join(context.project.rootPath, ".husky");
    const hookPath = path.join(hooksDirectory, PRE_COMMIT_HOOK);

    await mkdir(hooksDirectory, { recursive: true });

    await writeFile(hookPath, "echo custom pre-commit validation\n", {
      encoding: "utf8",
    });

    await installGitHooksModule(context);

    const hook = await readFile(hookPath, "utf8");

    expect(hook).toContain("echo custom pre-commit validation");
    expect(hook).toContain(getPreCommitCommand("pnpm"));
  });

  it("does not duplicate an existing lint-staged hook command", async () => {
    const context = await createTrackedProject();
    const hooksDirectory = path.join(context.project.rootPath, ".husky");

    await mkdir(hooksDirectory, { recursive: true });

    await writeFile(
      path.join(context.project.rootPath, "package.json"),
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: { prepare: "husky" },
        devDependencies: {
          husky: HUSKY_VERSION,
          [LINT_STAGED_PACKAGE_NAME]: LINT_STAGED_VERSION,
        },
      }),
    );

    await writeFile(
      path.join(context.project.rootPath, LINT_STAGED_CONFIGURATION_FILE),
      JSON.stringify(DEFAULT_LINT_STAGED_CONFIGURATION),
    );

    await writeFile(
      path.join(hooksDirectory, PRE_COMMIT_HOOK),
      `${getPreCommitCommand("pnpm")}\n`,
    );

    await installGitHooksModule(context);

    const hook = await readProjectFile(
      context.project.rootPath,
      path.join(".husky", PRE_COMMIT_HOOK),
    );

    expect(hook.split(getPreCommitCommand("pnpm")).length - 1).toBe(1);
  });

  it("preserves an existing lint-staged configuration file", async () => {
    const context = await createTrackedProject();
    const customConfiguration = {
      "*.ts": "custom-check-command",
    };

    await writeFile(
      path.join(context.project.rootPath, ".lintstagedrc.json"),
      JSON.stringify(customConfiguration),
    );

    await installGitHooksModule(context);

    const configuration = JSON.parse(
      await readProjectFile(context.project.rootPath, ".lintstagedrc.json"),
    ) as Record<string, unknown>;

    expect(configuration).toEqual(customConfiguration);
  });

  it("preserves lint-staged configuration in package.json", async () => {
    const context = await createTrackedProject();
    const customConfiguration = {
      "*.ts": "custom-check-command",
    };

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: {},
        "lint-staged": customConfiguration,
        devDependencies: {},
      }),
    );

    await installGitHooksModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    expect(packageJson["lint-staged"]).toEqual(customConfiguration);

    await expect(
      readProjectFile(context.project.rootPath, LINT_STAGED_CONFIGURATION_FILE),
    ).rejects.toThrow();
  });

  it("does not reinstall dependencies that are already declared", async () => {
    const context = await createTrackedProject();

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: {},
        devDependencies: {
          husky: HUSKY_VERSION,
          [LINT_STAGED_PACKAGE_NAME]: LINT_STAGED_VERSION,
        },
      }),
    );

    await installGitHooksModule(context);

    expect(execa).not.toHaveBeenCalledWith(
      "pnpm",
      expect.arrayContaining(["add"]),
      expect.anything(),
    );
  });

  it("rejects projects without an initialized Git repository", async () => {
    const context = await createTrackedProject();

    vi.mocked(execa).mockRejectedValue(new Error("not a git repository"));

    await expect(installGitHooksModule(context)).rejects.toThrow(
      "requires an initialized Git repository",
    );
  });

  it("rejects projects nested inside another Git repository", async () => {
    const context = await createTrackedProject();

    vi.mocked(execa).mockResolvedValue({
      stdout: path.dirname(context.project.rootPath),
    } as never);

    await expect(installGitHooksModule(context)).rejects.toThrow(
      "must be installed at the root",
    );
  });

  it("rejects invalid prepare script values", async () => {
    const context = await createTrackedProject();

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: {
          prepare: ["invalid"],
        },
      }),
    );

    await expect(installGitHooksModule(context)).rejects.toThrow(
      'The "prepare" script in package.json must be a string.',
    );
  });

  it("rejects invalid scripts objects", async () => {
    const context = await createTrackedProject();

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        scripts: "invalid",
      }),
    );

    await expect(installGitHooksModule(context)).rejects.toThrow(
      'The "scripts" property in package.json must be an object.',
    );
  });

  it("rejects invalid lint-staged configuration in package.json", async () => {
    const context = await createTrackedProject();

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify({
        name: "git-hooks-test-project",
        "lint-staged": "invalid",
      }),
    );

    await expect(installGitHooksModule(context)).rejects.toThrow(
      'The "lint-staged" property in package.json must be an object.',
    );
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createTrackedProject();

    context.project.framework = "unknown" as never;

    await expect(installGitHooksModule(context)).rejects.toThrow(
      'does not support the "unknown" framework',
    );
  });

  it("rejects unsupported package managers", async () => {
    const context = await createTrackedProject();

    context.packageManager = "yarn" as never;

    await expect(installGitHooksModule(context)).rejects.toThrow(
      'The "yarn" package manager is not supported',
    );
  });
});
