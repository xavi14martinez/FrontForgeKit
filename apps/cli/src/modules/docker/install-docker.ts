/**
 * Generates production and development Docker configuration for React
 * and Angular applications without overwriting existing project files.
 */

import { randomUUID } from "node:crypto";
import {
  access,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import {
  DOCKER_FILES,
  DOCKER_NGINX_IMAGE,
  DOCKER_NODE_VERSION,
  DOCKER_PACKAGE_SCRIPTS,
  DOCKER_PNPM_VERSION,
  DOCKER_PRODUCTION_PORT,
} from "./constants.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;
type SupportedFramework = "react" | "angular";
type SupportedPackageManager = "pnpm" | "npm";

interface DockerProjectConfiguration {
  webDirectory: string;
  developmentPort: number;
  developmentCommand: string[];
  packageManagerCommand: string;
}

/**
 * Checks whether a value is a non-null JSON object.
 */
function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses a JSON object and identifies the file containing invalid data.
 */
function parseJsonObject(content: string, filePath: string): JsonObject {
  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new Error(`The file "${filePath}" contains invalid JSON.`, {
      cause: error,
    });
  }

  if (!isRecord(parsed)) {
    throw new Error(`The file "${filePath}" must contain a JSON object.`);
  }

  return parsed;
}

/**
 * Checks whether a filesystem path exists.
 */
async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return false;
    }

    throw error;
  }
}

/**
 * Reads the package manifest and validates its scripts section.
 */
async function readPackageManifest(
  rootPath: string,
): Promise<{ content: string; packageJson: JsonObject; scripts: JsonObject }> {
  const packageJsonPath = path.join(rootPath, "package.json");
  const content = await readFile(packageJsonPath, "utf8");
  const packageJson = parseJsonObject(content, packageJsonPath);

  if (packageJson.scripts !== undefined && !isRecord(packageJson.scripts)) {
    throw new Error(
      'The "scripts" property in package.json must be an object.',
    );
  }

  return {
    content,
    packageJson,
    scripts: isRecord(packageJson.scripts) ? packageJson.scripts : {},
  };
}

/**
 * Determines the indentation used by an existing JSON document.
 */
function detectIndentation(content: string): string {
  const match = content.match(/^( +|\t+)(?=")/m);

  return match?.[0] ?? "  ";
}

/**
 * Atomically writes a JSON object without leaving partial files behind.
 */
async function writeJsonAtomically(
  filePath: string,
  value: JsonObject,
  indentation: string,
): Promise<void> {
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;

  try {
    await writeFile(
      temporaryPath,
      `${JSON.stringify(value, null, indentation)}\n`,
      {
        encoding: "utf8",
        flag: "wx",
      },
    );

    await rename(temporaryPath, filePath);
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);

    throw new Error(`Failed to update "${filePath}".`, {
      cause: error,
    });
  }
}

/**
 * Validates the selected framework.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Docker module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the selected package manager.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Docker module.`,
    );
  }
}

/**
 * Validates that the project contains the lockfile required for
 * reproducible Docker dependency installation.
 */
async function assertLockfileExists(
  rootPath: string,
  packageManager: SupportedPackageManager,
): Promise<void> {
  const lockfile =
    packageManager === "pnpm" ? "pnpm-lock.yaml" : "package-lock.json";

  if (!(await fileExists(path.join(rootPath, lockfile)))) {
    throw new Error(
      `The Docker module requires "${lockfile}" to perform reproducible dependency installation. Generate the lockfile with "${packageManager} install" and try again.`,
    );
  }
}

/**
 * Resolves the Angular application output directory.
 *
 * Supports the application and browser builders, including the modern
 * object-based outputPath configuration.
 */
function resolveAngularWebDirectory(
  outputPath: unknown,
  builder: string,
  projectName: string,
): string {
  const isApplicationBuilder =
    builder.endsWith(":application") ||
    builder === "@angular/build:application";

  const isBrowserBuilder = builder.endsWith(":browser");

  if (!isApplicationBuilder && !isBrowserBuilder) {
    throw new Error(
      `The Angular builder "${builder || "unknown"}" is not supported by the Docker module.`,
    );
  }

  if (outputPath === undefined) {
    if (isApplicationBuilder) {
      return path.join("dist", projectName, "browser");
    }

    throw new Error(
      `The Angular browser builder "${builder}" must define a string outputPath.`,
    );
  }

  if (typeof outputPath === "string") {
    if (outputPath.length === 0) {
      throw new Error("The Angular build target outputPath must not be empty.");
    }

    if (!isApplicationBuilder) {
      return outputPath;
    }

    return outputPath.endsWith("/browser") ||
      outputPath.endsWith(`${path.sep}browser`)
      ? outputPath
      : path.join(outputPath, "browser");
  }

  if (!isRecord(outputPath)) {
    throw new Error(
      "The Angular build target must define a supported outputPath.",
    );
  }

  const base =
    typeof outputPath.base === "string" && outputPath.base.length > 0
      ? outputPath.base
      : isApplicationBuilder
        ? path.join("dist", projectName)
        : undefined;

  if (base === undefined) {
    throw new Error(
      "The Angular outputPath object must define a string base property.",
    );
  }

  if (typeof outputPath.browser === "string") {
    return outputPath.browser.length > 0
      ? path.join(base, outputPath.browser)
      : base;
  }

  return isApplicationBuilder ? path.join(base, "browser") : base;
}

/**
 * Resolves the Angular project name from its workspace configuration.
 */
function resolveAngularProjectName(
  configuration: JsonObject,
  packageName: string,
): string {
  const projects = configuration.projects;

  if (!isRecord(projects)) {
    throw new Error(
      'The "projects" property in angular.json must be an object.',
    );
  }

  const projectNames = Object.keys(projects);
  const defaultProject = configuration.defaultProject;

  if (
    typeof defaultProject === "string" &&
    isRecord(projects[defaultProject])
  ) {
    return defaultProject;
  }

  if (isRecord(projects[packageName])) {
    return packageName;
  }

  if (projectNames.length === 1) {
    return projectNames[0] ?? "";
  }

  throw new Error(
    "Unable to determine the Angular application project. Set defaultProject in angular.json or use a workspace with a single application.",
  );
}

/**
 * Resolves the Angular build output directory from angular.json.
 */
async function resolveAngularWebDirectoryFromWorkspace(
  rootPath: string,
  packageName: string,
): Promise<string> {
  const configurationPath = path.join(rootPath, "angular.json");
  const content = await readFile(configurationPath, "utf8");
  const configuration = parseJsonObject(content, configurationPath);
  const projectName = resolveAngularProjectName(configuration, packageName);
  const projects = configuration.projects;

  if (!isRecord(projects)) {
    throw new Error(
      'The "projects" property in angular.json must be an object.',
    );
  }

  const project = projects[projectName];

  if (!isRecord(project)) {
    throw new Error(`The Angular project "${projectName}" is invalid.`);
  }

  const targets = isRecord(project.targets)
    ? project.targets
    : project.architect;

  if (!isRecord(targets) || !isRecord(targets.build)) {
    throw new Error(
      `The Angular project "${projectName}" does not define a build target.`,
    );
  }

  const buildTarget = targets.build;
  const builder =
    typeof buildTarget.builder === "string"
      ? buildTarget.builder
      : typeof buildTarget.executor === "string"
        ? buildTarget.executor
        : "";

  const options = isRecord(buildTarget.options) ? buildTarget.options : {};

  return resolveAngularWebDirectory(options.outputPath, builder, projectName);
}

/**
 * Prevents absolute paths and paths that escape the project directory.
 */
function assertSafeWebDirectory(webDirectory: string): void {
  const normalized = path.normalize(webDirectory);

  if (
    path.isAbsolute(webDirectory) ||
    normalized === ".." ||
    normalized.startsWith(`..${path.sep}`)
  ) {
    throw new Error(
      "The Docker build output directory must stay inside the project directory.",
    );
  }
}

/**
 * Creates the framework-specific Docker build and development configuration.
 */
async function resolveDockerProjectConfiguration(
  context: ModuleInstallContext,
  packageName: string,
): Promise<DockerProjectConfiguration> {
  if (context.project.framework === "react") {
    return {
      webDirectory: "dist",
      developmentPort: 5173,
      developmentCommand:
        context.packageManager === "pnpm"
          ? ["pnpm", "exec", "vite", "--host", "0.0.0.0"]
          : ["npm", "exec", "--", "vite", "--host", "0.0.0.0"],
      packageManagerCommand: context.packageManager === "pnpm" ? "pnpm" : "npm",
    };
  }

  const webDirectory = await resolveAngularWebDirectoryFromWorkspace(
    context.project.rootPath,
    packageName,
  );

  return {
    webDirectory,
    developmentPort: 4200,
    developmentCommand:
      context.packageManager === "pnpm"
        ? ["pnpm", "exec", "ng", "serve", "--host", "0.0.0.0"]
        : ["npm", "exec", "--", "ng", "serve", "--host", "0.0.0.0"],
    packageManagerCommand: context.packageManager === "pnpm" ? "pnpm" : "npm",
  };
}

/**
 * Generates the dependency installation stage for the selected package manager.
 *
 * The pnpm workspace configuration is copied conditionally through a
 * BuildKit bind mount. This preserves project-level pnpm settings such as
 * allowed dependency build scripts without requiring a workspace file
 * in standalone projects.
 */
function createDependencyStage(
  packageManager: SupportedPackageManager,
): string[] {
  if (packageManager === "pnpm") {
    return [
      `RUN npm install --global pnpm@${DOCKER_PNPM_VERSION}`,
      "COPY package.json pnpm-lock.yaml ./",
      [
        "RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store",
        "--mount=type=bind,source=.,target=/tmp/build-context,ro",
        "if [ -f /tmp/build-context/pnpm-workspace.yaml ]; then",
        "cp /tmp/build-context/pnpm-workspace.yaml ./;",
        "fi && pnpm install --frozen-lockfile",
      ].join(" "),
    ];
  }

  return [
    "COPY package.json package-lock.json ./",
    "RUN --mount=type=cache,target=/root/.npm npm ci --cache /root/.npm",
  ];
}

/**
 * Generates a multi-stage Dockerfile with a dedicated development target
 * and a minimal, unprivileged production runtime.
 */
function createDockerfile(
  packageManager: SupportedPackageManager,
  webDirectory: string,
): string {
  const installCommands = createDependencyStage(packageManager);
  const buildCommand =
    packageManager === "pnpm" ? "pnpm run build" : "npm run build";

  const webDirectorySource = JSON.stringify(`/app/${webDirectory}/`);
  const webDirectoryTarget = JSON.stringify("/usr/share/nginx/html/");

  return [
    "# syntax=docker/dockerfile:1",
    "",
    `FROM node:${DOCKER_NODE_VERSION}-alpine AS base`,
    "WORKDIR /app",
    "",
    "FROM base AS dependencies",
    ...installCommands,
    "",
    "FROM dependencies AS development",
    "COPY . .",
    "EXPOSE 5173 4200",
    "",
    "FROM dependencies AS build",
    "COPY . .",
    `RUN ${buildCommand}`,
    "",
    `FROM ${DOCKER_NGINX_IMAGE} AS production`,
    "COPY docker/nginx.conf /etc/nginx/conf.d/default.conf",
    `COPY --from=build [${webDirectorySource}, ${webDirectoryTarget}]`,
    `EXPOSE ${DOCKER_PRODUCTION_PORT}`,
    "",
  ].join("\n");
}

/**
 * Generates the Nginx configuration for static single-page applications.
 */
function createNginxConfiguration(): string {
  return [
    "server {",
    `    listen ${DOCKER_PRODUCTION_PORT};`,
    "    server_name _;",
    "",
    "    root /usr/share/nginx/html;",
    "    index index.html;",
    "",
    "    location / {",
    "        try_files $uri $uri/ /index.html;",
    "    }",
    "",
    "    location = /index.html {",
    '        add_header Cache-Control "no-cache";',
    "    }",
    "",
    "    location ~* \\.(?:css|js|png|jpg|jpeg|gif|svg|ico|woff2?)$ {",
    '        add_header Cache-Control "public, max-age=31536000, immutable";',
    "        try_files $uri =404;",
    "    }",
    "}",
    "",
  ].join("\n");
}

/**
 * Generates the production Docker Compose configuration.
 */
function createProductionComposeFile(): string {
  return [
    "services:",
    "  app:",
    "    image: frontforgekit-app:local",
    "    build:",
    "      context: .",
    "      target: production",
    "    ports:",
    `      - "${DOCKER_PRODUCTION_PORT}:${DOCKER_PRODUCTION_PORT}"`,
    "    restart: unless-stopped",
    "",
  ].join("\n");
}

/**
 * Generates the development Docker Compose configuration.
 */
function createDevelopmentComposeFile(
  configuration: DockerProjectConfiguration,
): string {
  const command = JSON.stringify(configuration.developmentCommand);

  return [
    "services:",
    "  app:",
    "    build:",
    "      context: .",
    "      target: development",
    `    command: ${command}`,
    "    ports:",
    `      - "${configuration.developmentPort}:${configuration.developmentPort}"`,
    "    volumes:",
    "      - .:/app",
    "      - /app/node_modules",
    "    init: true",
    "",
  ].join("\n");
}

/**
 * Generates a Docker ignore file that excludes local dependencies,
 * build output, native projects, Git metadata and local environment files.
 */
function createDockerIgnoreFile(): string {
  return [
    ".git",
    ".github",
    ".idea",
    ".vscode",
    "node_modules",
    "dist",
    "coverage",
    "playwright-report",
    "test-results",
    ".angular",
    ".cloudflare",
    "android",
    "ios",
    "*.log",
    ".DS_Store",
    ".env",
    ".env.*",
    "!.env.example",
    "Dockerfile*",
    "compose*.yaml",
    "",
  ].join("\n");
}

/**
 * Checks every generated path before writing any configuration.
 */
async function assertNoExistingDockerFiles(rootPath: string): Promise<void> {
  for (const filename of DOCKER_FILES) {
    if (await fileExists(path.join(rootPath, filename))) {
      throw new Error(
        `The project already contains "${filename}". FrontForgeKit will not overwrite existing Docker configuration.`,
      );
    }
  }
}

/**
 * Creates a new file without replacing an existing file.
 */
async function createNewFile(
  rootPath: string,
  filename: string,
  content: string,
): Promise<void> {
  const filePath = path.join(rootPath, filename);

  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await writeFile(filePath, content, {
      encoding: "utf8",
      flag: "wx",
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "EEXIST"
    ) {
      throw new Error(
        `The file "${filename}" already exists. FrontForgeKit will not overwrite it.`,
      );
    }

    throw error;
  }
}

/**
 * Adds Docker scripts without replacing existing package commands.
 */
async function ensurePackageScripts(rootPath: string): Promise<void> {
  const { content, packageJson, scripts } = await readPackageManifest(rootPath);
  let changed = false;

  for (const [name, command] of Object.entries(DOCKER_PACKAGE_SCRIPTS)) {
    if (scripts[name] === undefined) {
      scripts[name] = command;
      changed = true;
    } else if (typeof scripts[name] !== "string") {
      throw new Error(
        `The existing "${name}" package script must be a string.`,
      );
    }
  }

  if (!changed) {
    return;
  }

  packageJson.scripts = scripts;

  await writeJsonAtomically(
    path.join(rootPath, "package.json"),
    packageJson,
    detectIndentation(content),
  );
}

/**
 * Installs Docker configuration for an existing React or Angular project.
 *
 * Existing Docker files are never overwritten. Package scripts that already
 * exist are preserved, and lockfiles are required for reproducible builds.
 */
export async function installDockerModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedFramework(context.project.framework);
  assertSupportedPackageManager(context.packageManager);

  const { packageJson } = await readPackageManifest(rootPath);

  if (typeof packageJson.name !== "string" || packageJson.name.length === 0) {
    throw new Error(
      'The "name" property in package.json must be a non-empty string.',
    );
  }

  await assertLockfileExists(rootPath, context.packageManager);
  await assertNoExistingDockerFiles(rootPath);

  const configuration = await resolveDockerProjectConfiguration(
    context,
    packageJson.name,
  );

  assertSafeWebDirectory(configuration.webDirectory);

  const dockerfile = createDockerfile(
    context.packageManager,
    configuration.webDirectory,
  );

  const files: Record<(typeof DOCKER_FILES)[number], string> = {
    Dockerfile: dockerfile,
    ".dockerignore": createDockerIgnoreFile(),
    "compose.yaml": createProductionComposeFile(),
    "compose.dev.yaml": createDevelopmentComposeFile(configuration),
    "docker/nginx.conf": createNginxConfiguration(),
  };

  for (const filename of DOCKER_FILES) {
    await createNewFile(rootPath, filename, files[filename]);
  }

  await ensurePackageScripts(rootPath);
}
