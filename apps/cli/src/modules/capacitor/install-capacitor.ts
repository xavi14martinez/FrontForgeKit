/**
 * Installs Capacitor in an existing React or Angular project.
 *
 * The installer preserves existing project configuration, dependencies
 * and scripts. Native platform projects are generated only for platforms
 * explicitly selected by the user.
 */

import { randomUUID } from "node:crypto";
import { access, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { multiselect, text } from "@clack/prompts";
import { execa } from "execa";

import {
  CAPACITOR_ANDROID_PACKAGE_NAME,
  CAPACITOR_CLI_PACKAGE_NAME,
  CAPACITOR_CONFIGURATION_FILE,
  CAPACITOR_CORE_PACKAGE_NAME,
  CAPACITOR_IOS_PACKAGE_NAME,
  CAPACITOR_PACKAGE_SCRIPTS,
  CAPACITOR_PLATFORMS,
  CAPACITOR_VERSION,
  MINIMUM_NODE_VERSION,
} from "./constants.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;
type SupportedFramework = "react" | "angular";
type SupportedPackageManager = "pnpm" | "npm";
type SupportedPlatform = (typeof CAPACITOR_PLATFORMS)[number];

interface PackageManifest {
  content: string;
  packageJson: JsonObject;
  scripts: JsonObject;
}

interface AngularBuildConfiguration {
  webDir: string;
  indexPath: string;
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
 * Compares two stable semantic versions.
 */
function isVersionAtLeast(version: string, minimum: string): boolean {
  const versionMatch = version.match(/^(\d+)\.(\d+)\.(\d+)$/);
  const minimumMatch = minimum.match(/^(\d+)\.(\d+)\.(\d+)$/);

  if (!versionMatch || !minimumMatch) {
    return false;
  }

  const current = versionMatch.slice(1).map(Number);
  const required = minimumMatch.slice(1).map(Number);

  for (let index = 0; index < 3; index += 1) {
    const currentPart = current[index] ?? 0;
    const requiredPart = required[index] ?? 0;

    if (currentPart > requiredPart) {
      return true;
    }

    if (currentPart < requiredPart) {
      return false;
    }
  }

  return true;
}

/**
 * Validates the Node.js runtime required by Capacitor.
 */
function assertNodeCompatibility(): void {
  const currentVersion = process.versions.node;

  if (!isVersionAtLeast(currentVersion, MINIMUM_NODE_VERSION)) {
    throw new Error(
      `Capacitor ${CAPACITOR_VERSION} requires Node.js ${MINIMUM_NODE_VERSION} or newer. The current version is ${currentVersion}.`,
    );
  }
}

/**
 * Validates the framework supported by the Capacitor module.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Capacitor module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the package manager supported by the Capacitor module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Capacitor module.`,
    );
  }
}

/**
 * Reads and validates the root package manifest.
 */
async function readPackageManifest(rootPath: string): Promise<PackageManifest> {
  const packageJsonPath = path.join(rootPath, "package.json");
  const content = await readFile(packageJsonPath, "utf8");
  const packageJson = parseJsonObject(content, packageJsonPath);

  if (typeof packageJson.name !== "string" || packageJson.name.length === 0) {
    throw new Error('The "name" property in package.json must be a string.');
  }

  if (packageJson.scripts !== undefined && !isRecord(packageJson.scripts)) {
    throw new Error(
      'The "scripts" property in package.json must be an object.',
    );
  }

  const scripts = isRecord(packageJson.scripts) ? packageJson.scripts : {};

  if (typeof scripts.build !== "string") {
    throw new Error(
      'The Capacitor module requires a "build" script in package.json.',
    );
  }

  return { content, packageJson, scripts };
}

/**
 * Checks whether a dependency is declared in any dependency section.
 */
function getDependencyVersion(
  packageJson: JsonObject,
  packageName: string,
): string | undefined {
  const sections = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  for (const section of sections) {
    const dependencies = packageJson[section];

    if (isRecord(dependencies)) {
      const version = dependencies[packageName];

      if (typeof version === "string") {
        return version;
      }
    }
  }

  return undefined;
}

/**
 * Rejects existing Capacitor dependencies from another major version.
 */
function assertCompatibleCapacitorDependencies(packageJson: JsonObject): void {
  const packages = [
    CAPACITOR_CORE_PACKAGE_NAME,
    CAPACITOR_CLI_PACKAGE_NAME,
    CAPACITOR_ANDROID_PACKAGE_NAME,
    CAPACITOR_IOS_PACKAGE_NAME,
  ];

  for (const packageName of packages) {
    const version = getDependencyVersion(packageJson, packageName);

    if (version === undefined) {
      continue;
    }

    const majorVersion = version.match(/^[~^]?(\d+)\./)?.[1];

    if (majorVersion !== "9") {
      throw new Error(
        `The existing "${packageName}" dependency uses "${version}". The Capacitor module requires version ${CAPACITOR_VERSION}. Upgrade or remove the existing Capacitor dependency before continuing.`,
      );
    }
  }
}

/**
 * Determines whether a resolved path stays inside the project directory.
 */
function resolveProjectPath(rootPath: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) {
    throw new Error(
      "The Capacitor web directory must be relative to the project.",
    );
  }

  const resolvedPath = path.resolve(rootPath, relativePath);
  const relative = path.relative(rootPath, resolvedPath);

  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(
      "The Capacitor web directory must stay inside the project directory.",
    );
  }

  return resolvedPath;
}

/**
 * Resolves the default Angular application output directory.
 *
 * Angular's application builder uses "dist/<project-name>" as its default
 * output base and places browser assets in the "browser" subdirectory.
 */
function getDefaultAngularWebDirectory(projectName: string): string {
  return path.join("dist", projectName, "browser");
}

/**
 * Resolves the browser output directory from an Angular outputPath value.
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
      `The Angular builder "${builder || "unknown"}" is not supported for automatic Capacitor web directory detection.`,
    );
  }

  if (outputPath === undefined) {
    if (isApplicationBuilder) {
      return getDefaultAngularWebDirectory(projectName);
    }

    throw new Error(
      `The Angular browser builder "${builder}" must define a string outputPath.`,
    );
  }

  if (typeof outputPath === "string") {
    if (outputPath.length === 0) {
      throw new Error("The Angular build target outputPath must not be empty.");
    }

    if (isApplicationBuilder) {
      return outputPath.endsWith(`${path.sep}browser`) ||
        outputPath.endsWith("/browser")
        ? outputPath
        : path.join(outputPath, "browser");
    }

    return outputPath;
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

  if (isApplicationBuilder) {
    return path.join(base, "browser");
  }

  return base;
}

/**
 * Resolves the Angular build output and source index configuration.
 */
async function resolveAngularBuildConfiguration(
  rootPath: string,
  packageName: string,
): Promise<AngularBuildConfiguration> {
  const angularConfigPath = path.join(rootPath, "angular.json");
  const content = await readFile(angularConfigPath, "utf8");
  const angularConfig = parseJsonObject(content, angularConfigPath);
  const projects = angularConfig.projects;

  if (!isRecord(projects)) {
    throw new Error(
      'The "projects" property in angular.json must be an object.',
    );
  }

  const projectNames = Object.keys(projects);
  const defaultProject = angularConfig.defaultProject;

  const projectName =
    typeof defaultProject === "string" && isRecord(projects[defaultProject])
      ? defaultProject
      : isRecord(projects[packageName])
        ? packageName
        : projectNames.length === 1
          ? projectNames[0]
          : undefined;

  if (projectName === undefined) {
    throw new Error(
      "Unable to determine the Angular application project. Set defaultProject in angular.json or use a workspace with a single application.",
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

  const webDir = resolveAngularWebDirectory(
    options.outputPath,
    builder,
    projectName,
  );

  const indexOption = options.index;
  const indexPath =
    typeof indexOption === "string"
      ? indexOption
      : isRecord(indexOption) && typeof indexOption.input === "string"
        ? indexOption.input
        : "src/index.html";

  return { webDir, indexPath };
}

/**
 * Resolves the web directory and source HTML entry point for the framework.
 */
async function resolveWebConfiguration(
  rootPath: string,
  framework: SupportedFramework,
  packageName: string,
): Promise<{ webDir: string; indexPath: string }> {
  if (framework === "react") {
    return {
      webDir: "dist",
      indexPath: "index.html",
    };
  }

  return resolveAngularBuildConfiguration(rootPath, packageName);
}

/**
 * Validates the source HTML entry point required by Capacitor.
 */
async function assertHtmlEntryPoint(
  rootPath: string,
  indexPath: string,
): Promise<void> {
  const filePath = path.resolve(rootPath, indexPath);

  if (!(await fileExists(filePath))) {
    throw new Error(
      `The HTML entry point "${indexPath}" does not exist. Capacitor requires an index.html file with a head element.`,
    );
  }

  const content = await readFile(filePath, "utf8");

  if (!/<head(?:\s|>)/i.test(content)) {
    throw new Error(
      `The HTML entry point "${indexPath}" must contain a head element for Capacitor plugins to work.`,
    );
  }
}

/**
 * Creates a default application identifier from the package name.
 */
function createDefaultAppId(packageName: string): string {
  const unscopedName = packageName.split("/").at(-1) ?? packageName;
  const slug = unscopedName.toLowerCase().replace(/[^a-z0-9]/g, "") || "app";

  return `com.frontforgekit.${slug}`;
}

/**
 * Creates a readable application name from the package name.
 */
function createAppName(packageName: string): string {
  const unscopedName = packageName.split("/").at(-1) ?? packageName;

  return unscopedName
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

/**
 * Validates an Android and iOS compatible application identifier.
 */
function isValidAppId(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(value);
}

/**
 * Requests the native platforms the user wants to generate.
 */
async function requestPlatforms(): Promise<SupportedPlatform[]> {
  const selection = await multiselect({
    message: "Which native platforms should be added?",
    options: [
      { value: "android", label: "Android" },
      { value: "ios", label: "iOS" },
    ],
    initialValues: ["android", "ios"],
    required: true,
  });

  if (typeof selection === "symbol") {
    throw new Error("Capacitor setup was cancelled.");
  }

  if (
    !Array.isArray(selection) ||
    selection.length === 0 ||
    selection.some((platform) => platform !== "android" && platform !== "ios")
  ) {
    throw new Error("Select at least one supported Capacitor platform.");
  }

  return selection as SupportedPlatform[];
}

/**
 * Requests and validates the application identifier.
 */
async function requestAppId(packageName: string): Promise<string> {
  const defaultAppId = createDefaultAppId(packageName);

  const result = await text({
    message: "Enter the unique application identifier (bundle ID).",
    placeholder: defaultAppId,
    defaultValue: defaultAppId,
    validate(value) {
      if (typeof value !== "string" || !isValidAppId(value)) {
        return "Use a reverse-domain identifier, for example com.example.myapp.";
      }

      return undefined;
    },
  });

  if (typeof result !== "string") {
    throw new Error("Capacitor setup was cancelled.");
  }

  const appId = result.trim();

  if (!isValidAppId(appId)) {
    throw new Error(
      `The application identifier "${appId}" is invalid. Use a reverse-domain identifier such as com.example.myapp.`,
    );
  }

  return appId;
}

/**
 * Rejects existing Capacitor configuration and selected native directories.
 */
async function assertNoExistingConfiguration(
  rootPath: string,
  platforms: readonly SupportedPlatform[],
): Promise<void> {
  const configurationPath = path.join(rootPath, CAPACITOR_CONFIGURATION_FILE);

  if (await fileExists(configurationPath)) {
    throw new Error(
      `The project already contains "${CAPACITOR_CONFIGURATION_FILE}". FrontForgeKit will not overwrite an existing Capacitor configuration.`,
    );
  }

  for (const platform of platforms) {
    if (await fileExists(path.join(rootPath, platform))) {
      throw new Error(
        `The project already contains the "${platform}" directory. FrontForgeKit will not overwrite an existing native project.`,
      );
    }
  }
}

/**
 * Installs missing Capacitor runtime and native platform dependencies.
 */
async function installCapacitorDependencies(
  context: ModuleInstallContext,
  packageJson: JsonObject,
  platforms: readonly SupportedPlatform[],
): Promise<void> {
  const runtimePackages = [
    CAPACITOR_CORE_PACKAGE_NAME,
    ...(platforms.includes("android") ? [CAPACITOR_ANDROID_PACKAGE_NAME] : []),
    ...(platforms.includes("ios") ? [CAPACITOR_IOS_PACKAGE_NAME] : []),
  ];

  const missingRuntimePackages = runtimePackages
    .filter(
      (packageName) =>
        getDependencyVersion(packageJson, packageName) === undefined,
    )
    .map((packageName) => `${packageName}@${CAPACITOR_VERSION}`);

  const missingCli =
    getDependencyVersion(packageJson, CAPACITOR_CLI_PACKAGE_NAME) === undefined;

  if (context.packageManager === "pnpm") {
    if (missingRuntimePackages.length > 0) {
      await execa("pnpm", ["add", ...missingRuntimePackages], {
        cwd: context.project.rootPath,
      });
    }

    if (missingCli) {
      await execa(
        "pnpm",
        [
          "add",
          "--save-dev",
          `${CAPACITOR_CLI_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
        ],
        { cwd: context.project.rootPath },
      );
    }

    return;
  }

  if (missingRuntimePackages.length > 0) {
    await execa("npm", ["install", ...missingRuntimePackages], {
      cwd: context.project.rootPath,
    });
  }

  if (missingCli) {
    await execa(
      "npm",
      [
        "install",
        "--save-dev",
        `${CAPACITOR_CLI_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );
  }
}

/**
 * Generates a TypeScript Capacitor configuration file.
 */
function createCapacitorConfiguration(
  appId: string,
  appName: string,
  webDir: string,
): string {
  return [
    'import type { CapacitorConfig } from "@capacitor/cli";',
    "",
    "const config: CapacitorConfig = {",
    `  appId: ${JSON.stringify(appId)},`,
    `  appName: ${JSON.stringify(appName)},`,
    `  webDir: ${JSON.stringify(webDir)},`,
    "};",
    "",
    "export default config;",
    "",
  ].join("\n");
}

/**
 * Creates a configuration file without overwriting an existing file.
 */
async function createConfiguration(
  rootPath: string,
  content: string,
): Promise<void> {
  const configurationPath = path.join(rootPath, CAPACITOR_CONFIGURATION_FILE);

  try {
    await writeFile(configurationPath, content, {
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
        `The project already contains "${CAPACITOR_CONFIGURATION_FILE}". FrontForgeKit will not overwrite it.`,
      );
    }

    throw error;
  }
}

/**
 * Adds a native platform using the locally installed Capacitor CLI.
 */
async function addNativePlatform(
  context: ModuleInstallContext,
  platform: SupportedPlatform,
): Promise<void> {
  if (context.packageManager === "pnpm") {
    await execa("pnpm", ["exec", "cap", "add", platform], {
      cwd: context.project.rootPath,
      stdio: "inherit",
    });

    return;
  }

  await execa("npm", ["exec", "--", "cap", "add", platform], {
    cwd: context.project.rootPath,
    stdio: "inherit",
  });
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
 * Adds Capacitor package scripts without replacing existing commands.
 */
async function ensurePackageScripts(
  rootPath: string,
  platforms: readonly SupportedPlatform[],
): Promise<void> {
  const { content, packageJson, scripts } = await readPackageManifest(rootPath);

  const additions: Record<string, string> = {
    "cap:sync": CAPACITOR_PACKAGE_SCRIPTS["cap:sync"],
    "cap:doctor": CAPACITOR_PACKAGE_SCRIPTS["cap:doctor"],
  };

  for (const platform of platforms) {
    additions[`cap:open:${platform}`] =
      CAPACITOR_PACKAGE_SCRIPTS[`cap:open:${platform}`];

    additions[`cap:run:${platform}`] =
      CAPACITOR_PACKAGE_SCRIPTS[`cap:run:${platform}`];
  }

  let changed = false;

  for (const [name, command] of Object.entries(additions)) {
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
 * Installs Capacitor support for an existing React or Angular project.
 *
 * The application identifier and native platform selection are requested
 * before any project files or dependencies are changed.
 */
export async function installCapacitorModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedPackageManager(context.packageManager);
  assertSupportedFramework(context.project.framework);
  assertNodeCompatibility();

  const { packageJson } = await readPackageManifest(rootPath);

  assertCompatibleCapacitorDependencies(packageJson);

  const packageName = packageJson.name as string;
  const platforms = await requestPlatforms();
  const appId = await requestAppId(packageName);
  const appName = createAppName(packageName);

  await assertNoExistingConfiguration(rootPath, platforms);

  const { webDir, indexPath } = await resolveWebConfiguration(
    rootPath,
    context.project.framework,
    packageName,
  );

  resolveProjectPath(rootPath, webDir);
  await assertHtmlEntryPoint(rootPath, indexPath);

  await installCapacitorDependencies(context, packageJson, platforms);

  await createConfiguration(
    rootPath,
    createCapacitorConfiguration(appId, appName, webDir),
  );

  for (const platform of platforms) {
    await addNativePlatform(context, platform);
  }

  await ensurePackageScripts(rootPath, platforms);
}
