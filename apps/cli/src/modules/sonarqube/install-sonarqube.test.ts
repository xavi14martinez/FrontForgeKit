/**
 * Tests SonarQube module installation and project configuration.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execa } from "execa";

import { installSonarQubeModule } from "./install-sonarqube.js";

import type { ModuleInstallContext } from "../types.js";

vi.mock("execa", () => ({
  execa: vi.fn(),
}));

let temporaryDirectory: string | undefined;

/**
 * Creates a minimal React project for installer tests.
 */
async function createProject(
  options: {
    packageJson?: Record<string, unknown>;
    gitignore?: string;
    sonarConfiguration?: string;
    framework?: "react" | "angular";
    packageManager?: "pnpm" | "npm";
  } = {},
): Promise<ModuleInstallContext> {
  temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-sonarqube-"),
  );

  const packageJson = options.packageJson ?? {
    name: "sonarqube-validation",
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

  if (options.gitignore !== undefined) {
    await writeFile(
      path.join(temporaryDirectory, ".gitignore"),
      options.gitignore,
      "utf8",
    );
  }

  if (options.sonarConfiguration !== undefined) {
    await writeFile(
      path.join(temporaryDirectory, "sonar-project.properties"),
      options.sonarConfiguration,
      "utf8",
    );
  }

  return {
    project: {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "sonarqube-validation",
      framework: options.framework ?? "react",
      packageManager: options.packageManager ?? "pnpm",
      hasTypeScript: true,
    },
    packageManager: options.packageManager ?? "pnpm",
  };
}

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

describe("installSonarQubeModule", () => {
  it("installs the scanner and generates the default configuration", async () => {
    const context = await createProject();

    await installSonarQubeModule(context);

    expect(execa).toHaveBeenCalledWith(
      "pnpm",
      ["add", "--save-dev", "@sonar/scan@5.1.0"],
      { cwd: context.project.rootPath },
    );

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts.sonar).toBe("sonar-scanner-npm");

    const configuration = await readFile(
      path.join(context.project.rootPath, "sonar-project.properties"),
      "utf8",
    );

    expect(configuration).toContain("sonar.projectKey=sonarqube-validation");
    expect(configuration).toContain("sonar.sources=src");
    expect(configuration).toContain("sonar.tests=src");
    expect(configuration).toContain("sonar.organization=your-organization-key");

    const gitignore = await readFile(
      path.join(context.project.rootPath, ".gitignore"),
      "utf8",
    );

    expect(gitignore).toContain("/.scannerwork");
  });

  it("uses npm when npm is the selected package manager", async () => {
    const context = await createProject({ packageManager: "npm" });

    await installSonarQubeModule(context);

    expect(execa).toHaveBeenCalledWith(
      "npm",
      ["install", "--save-dev", "@sonar/scan@5.1.0"],
      { cwd: context.project.rootPath },
    );
  });

  it("supports Angular projects", async () => {
    const context = await createProject({ framework: "angular" });

    await installSonarQubeModule(context);

    const configuration = await readFile(
      path.join(context.project.rootPath, "sonar-project.properties"),
      "utf8",
    );

    expect(configuration).toContain("sonar.projectKey=sonarqube-validation");
  });

  it("preserves existing package scripts", async () => {
    const context = await createProject({
      packageJson: {
        name: "sonarqube-validation",
        scripts: {
          build: "vite build",
          sonar: "custom-sonar-command",
        },
      },
    });

    await installSonarQubeModule(context);

    const packageJson = await readProjectJson();
    const scripts = packageJson.scripts as Record<string, unknown>;

    expect(scripts.sonar).toBe("custom-sonar-command");
    expect(scripts.build).toBe("vite build");
  });

  it("does not reinstall an already declared scanner dependency", async () => {
    const context = await createProject({
      packageJson: {
        name: "sonarqube-validation",
        devDependencies: {
          "@sonar/scan": "^5.1.0",
        },
      },
    });

    await installSonarQubeModule(context);

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not overwrite an existing SonarQube configuration", async () => {
    const context = await createProject({
      sonarConfiguration: "sonar.projectKey=existing-project\n",
    });

    await installSonarQubeModule(context);

    const configuration = await readFile(
      path.join(context.project.rootPath, "sonar-project.properties"),
      "utf8",
    );

    expect(configuration).toBe("sonar.projectKey=existing-project\n");
  });

  it("preserves existing Git ignore entries", async () => {
    const context = await createProject({
      gitignore: "node_modules\ndist\n",
    });

    await installSonarQubeModule(context);

    const gitignore = await readFile(
      path.join(context.project.rootPath, ".gitignore"),
      "utf8",
    );

    expect(gitignore).toContain("node_modules");
    expect(gitignore).toContain("dist");
    expect(gitignore).toContain("/.scannerwork");
  });

  it("does not duplicate the scanner Git ignore entry", async () => {
    const context = await createProject({
      gitignore: "node_modules\n/.scannerwork\n",
    });

    await installSonarQubeModule(context);

    const gitignore = await readFile(
      path.join(context.project.rootPath, ".gitignore"),
      "utf8",
    );

    expect(gitignore.match(/\/\.scannerwork/g)).toHaveLength(1);
  });

  it("creates a Git ignore file when it does not exist", async () => {
    const context = await createProject();

    await installSonarQubeModule(context);

    const gitignore = await readFile(
      path.join(context.project.rootPath, ".gitignore"),
      "utf8",
    );

    expect(gitignore).toBe("/.scannerwork\n");
  });

  it("normalizes scoped package names into valid project keys", async () => {
    const context = await createProject({
      packageJson: {
        name: "@example/my-frontend-app",
      },
    });

    await installSonarQubeModule(context);

    const configuration = await readFile(
      path.join(context.project.rootPath, "sonar-project.properties"),
      "utf8",
    );

    expect(configuration).toContain("sonar.projectKey=example_my-frontend-app");
  });

  it("rejects malformed package manifests before installing dependencies", async () => {
    const context = await createProject();

    await writeFile(
      path.join(context.project.rootPath, "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(installSonarQubeModule(context)).rejects.toThrow(
      "contains invalid JSON",
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects a non-object scripts property", async () => {
    const context = await createProject({
      packageJson: {
        name: "sonarqube-validation",
        scripts: [],
      },
    });

    await expect(installSonarQubeModule(context)).rejects.toThrow(
      '"scripts" property in package.json must be an object',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createProject();

    context.project.framework = "unknown" as never;

    await expect(installSonarQubeModule(context)).rejects.toThrow(
      'does not support the "unknown" framework',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("rejects unsupported package managers", async () => {
    const context = await createProject();

    context.packageManager = "yarn" as never;

    await expect(installSonarQubeModule(context)).rejects.toThrow(
      '"yarn" package manager is not supported',
    );

    expect(execa).not.toHaveBeenCalled();
  });

  it("does not create configuration files when scanner installation fails", async () => {
    const context = await createProject();

    vi.mocked(execa).mockRejectedValueOnce(
      new Error("Scanner installation failed"),
    );

    await expect(installSonarQubeModule(context)).rejects.toThrow(
      "Scanner installation failed",
    );

    await expect(
      readFile(
        path.join(context.project.rootPath, "sonar-project.properties"),
        "utf8",
      ),
    ).rejects.toMatchObject({ code: "ENOENT" });

    await expect(
      readFile(path.join(context.project.rootPath, ".gitignore"), "utf8"),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});
