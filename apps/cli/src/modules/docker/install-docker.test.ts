/**
 * Tests Docker module generation for React and Angular projects.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { ModuleInstallContext } from "../types.js";
import {
  DOCKER_FILES,
  DOCKER_NGINX_IMAGE,
  DOCKER_PACKAGE_SCRIPTS,
  DOCKER_PNPM_VERSION,
} from "./constants.js";

import { installDockerModule } from "./install-docker.js";

/**
 * Creates a temporary project with the selected package manager lockfile.
 */
async function createProject(
  framework: "react" | "angular" = "react",
  packageManager: "pnpm" | "npm" = "pnpm",
): Promise<ModuleInstallContext> {
  const rootPath = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-docker-"),
  );

  const packageName = "docker-test-project";

  await writeFile(
    path.join(rootPath, "package.json"),
    JSON.stringify(
      {
        name: packageName,
        version: "1.0.0",
        private: true,
        scripts: { build: framework === "react" ? "vite build" : "ng build" },
        devDependencies: {},
      },
      null,
      2,
    ),
    "utf8",
  );

  await writeFile(
    path.join(
      rootPath,
      packageManager === "pnpm" ? "pnpm-lock.yaml" : "package-lock.json",
    ),
    packageManager === "pnpm"
      ? "lockfileVersion: '9.0'\n"
      : JSON.stringify({ name: packageName, lockfileVersion: 3 }),
    "utf8",
  );

  if (framework === "angular") {
    await writeFile(
      path.join(rootPath, "angular.json"),
      JSON.stringify({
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
      }),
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
async function readPackageJson(rootPath: string): Promise<{
  scripts: Record<string, string>;
}> {
  return JSON.parse(await readProjectFile(rootPath, "package.json")) as {
    scripts: Record<string, string>;
  };
}

describe("installDockerModule", () => {
  const projectDirectories: string[] = [];

  afterEach(async () => {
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
    return context;
  }

  it("generates all Docker files for a React pnpm project", async () => {
    const context = await createTrackedProject();

    await installDockerModule(context);

    for (const filename of DOCKER_FILES) {
      await expect(
        readProjectFile(context.project.rootPath, filename),
      ).resolves.toBeTruthy();
    }
  });

  it("generates all Docker files for an Angular pnpm project", async () => {
    const context = await createTrackedProject("angular");

    await installDockerModule(context);

    for (const filename of DOCKER_FILES) {
      await expect(
        readProjectFile(context.project.rootPath, filename),
      ).resolves.toBeTruthy();
    }
  });

  it("uses the default Angular application output directory", async () => {
    const context = await createTrackedProject("angular");

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain('"/app/dist/docker-test-project/browser/"');
  });

  it("supports an Angular application builder with a string outputPath", async () => {
    const context = await createTrackedProject("angular");
    const configurationPath = path.join(
      context.project.rootPath,
      "angular.json",
    );

    await writeFile(
      configurationPath,
      JSON.stringify({
        projects: {
          "docker-test-project": {
            architect: {
              build: {
                builder: "@angular/build:application",
                options: { outputPath: "dist/custom-app" },
              },
            },
          },
        },
      }),
    );

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain('"/app/dist/custom-app/browser/"');
  });

  it("supports an Angular application builder with an outputPath object", async () => {
    const context = await createTrackedProject("angular");
    const configurationPath = path.join(
      context.project.rootPath,
      "angular.json",
    );

    await writeFile(
      configurationPath,
      JSON.stringify({
        projects: {
          "docker-test-project": {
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
      }),
    );

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain('"/app/dist/custom-app/public/"');
  });

  it("uses the base directory when Angular browser output is empty", async () => {
    const context = await createTrackedProject("angular");
    const configurationPath = path.join(
      context.project.rootPath,
      "angular.json",
    );

    await writeFile(
      configurationPath,
      JSON.stringify({
        projects: {
          "docker-test-project": {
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
      }),
    );

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain('"/app/dist/custom-app/"');
  });

  it("generates npm-specific dependency installation instructions", async () => {
    const context = await createTrackedProject("react", "npm");

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain("npm ci --cache /root/.npm");
    expect(dockerfile).not.toContain("pnpm install");
  });

  it("pins pnpm in the Docker build stage", async () => {
    const context = await createTrackedProject();

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain(`pnpm@${DOCKER_PNPM_VERSION}`);
    expect(dockerfile).toContain("pnpm install --frozen-lockfile");
  });

  it("uses a multi-stage build and an unprivileged production image", async () => {
    const context = await createTrackedProject();

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain("AS dependencies");
    expect(dockerfile).toContain("AS development");
    expect(dockerfile).toContain("AS build");
    expect(dockerfile).toContain(`FROM ${DOCKER_NGINX_IMAGE} AS production`);
  });

  it("generates an SPA-compatible Nginx configuration", async () => {
    const context = await createTrackedProject();

    await installDockerModule(context);

    const nginx = await readProjectFile(
      context.project.rootPath,
      "docker/nginx.conf",
    );

    expect(nginx).toContain("try_files $uri $uri/ /index.html;");
    expect(nginx).toContain("listen 8080;");
    expect(nginx).toContain("Cache-Control");
  });

  it("generates separate production and development Compose files", async () => {
    const context = await createTrackedProject();

    await installDockerModule(context);

    const production = await readProjectFile(
      context.project.rootPath,
      "compose.yaml",
    );
    const development = await readProjectFile(
      context.project.rootPath,
      "compose.dev.yaml",
    );

    expect(production).toContain("target: production");
    expect(production).toContain("8080:8080");
    expect(development).toContain("target: development");
    expect(development).toContain("5173:5173");
    expect(development).toContain("vite");
  });

  it("generates the Angular development Compose command", async () => {
    const context = await createTrackedProject("angular");

    await installDockerModule(context);

    const development = await readProjectFile(
      context.project.rootPath,
      "compose.dev.yaml",
    );

    expect(development).toContain("4200:4200");
    expect(development).toContain("ng");
    expect(development).toContain("serve");
  });

  it("excludes secrets and generated directories from the build context", async () => {
    const context = await createTrackedProject();

    await installDockerModule(context);

    const dockerignore = await readProjectFile(
      context.project.rootPath,
      ".dockerignore",
    );

    expect(dockerignore).toContain(".env");
    expect(dockerignore).toContain("!.env.example");
    expect(dockerignore).toContain("node_modules");
    expect(dockerignore).toContain("android");
    expect(dockerignore).toContain("ios");
  });

  it("adds Docker scripts without removing existing scripts", async () => {
    const context = await createTrackedProject();
    const packagePath = context.project.packageJsonPath;

    await writeFile(
      packagePath,
      JSON.stringify({
        name: "docker-test-project",
        scripts: {
          build: "vite build",
          "docker:up": "custom-command",
        },
      }),
    );

    await installDockerModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    expect(packageJson.scripts.build).toBe("vite build");
    expect(packageJson.scripts["docker:up"]).toBe("custom-command");

    for (const [name, command] of Object.entries(DOCKER_PACKAGE_SCRIPTS)) {
      if (name !== "docker:up") {
        expect(packageJson.scripts[name]).toBe(command);
      }
    }
  });

  it("does not overwrite an existing Dockerfile", async () => {
    const context = await createTrackedProject();
    const dockerfilePath = path.join(context.project.rootPath, "Dockerfile");

    await writeFile(dockerfilePath, "FROM scratch\n");

    await expect(installDockerModule(context)).rejects.toThrow(
      'The project already contains "Dockerfile".',
    );

    await expect(readFile(dockerfilePath, "utf8")).resolves.toBe(
      "FROM scratch\n",
    );
  });

  it("does not overwrite an existing Compose file", async () => {
    const context = await createTrackedProject();
    const composePath = path.join(context.project.rootPath, "compose.yaml");

    await writeFile(composePath, "services: {}\n");

    await expect(installDockerModule(context)).rejects.toThrow(
      'The project already contains "compose.yaml".',
    );
  });

  it("requires a lockfile for reproducible pnpm builds", async () => {
    const context = await createTrackedProject();

    await rm(path.join(context.project.rootPath, "pnpm-lock.yaml"));

    await expect(installDockerModule(context)).rejects.toThrow(
      'requires "pnpm-lock.yaml"',
    );
  });

  it("requires a lockfile for reproducible npm builds", async () => {
    const context = await createTrackedProject("react", "npm");

    await rm(path.join(context.project.rootPath, "package-lock.json"));

    await expect(installDockerModule(context)).rejects.toThrow(
      'requires "package-lock.json"',
    );
  });

  it("rejects unsupported Angular builders", async () => {
    const context = await createTrackedProject("angular");
    const configurationPath = path.join(
      context.project.rootPath,
      "angular.json",
    );

    await writeFile(
      configurationPath,
      JSON.stringify({
        projects: {
          "docker-test-project": {
            architect: {
              build: {
                builder: "custom:builder",
                options: {},
              },
            },
          },
        },
      }),
    );

    await expect(installDockerModule(context)).rejects.toThrow(
      "is not supported by the Docker module",
    );
  });

  it("rejects an Angular output directory outside the project", async () => {
    const context = await createTrackedProject("angular");
    const configurationPath = path.join(
      context.project.rootPath,
      "angular.json",
    );

    await writeFile(
      configurationPath,
      JSON.stringify({
        projects: {
          "docker-test-project": {
            architect: {
              build: {
                builder: "@angular/build:application",
                options: { outputPath: "../outside" },
              },
            },
          },
        },
      }),
    );

    await expect(installDockerModule(context)).rejects.toThrow(
      "must stay inside the project directory",
    );
  });

  it("preserves pnpm workspace configuration during Docker dependency installation", async () => {
    const context = await createTrackedProject();
    const workspacePath = path.join(
      context.project.rootPath,
      "pnpm-workspace.yaml",
    );

    await writeFile(
      workspacePath,
      ["packages:", "  - '.'", "", "allowBuilds:", "  esbuild: true", ""].join(
        "\n",
      ),
    );

    await installDockerModule(context);

    const dockerfile = await readProjectFile(
      context.project.rootPath,
      "Dockerfile",
    );

    expect(dockerfile).toContain(
      "--mount=type=bind,source=.,target=/tmp/build-context,ro",
    );
    expect(dockerfile).toContain(
      "cp /tmp/build-context/pnpm-workspace.yaml ./",
    );
    expect(dockerfile).toContain("pnpm install --frozen-lockfile");
  });
});
