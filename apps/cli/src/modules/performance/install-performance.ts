/**
 * Installs Lighthouse CI and configures production performance audits
 * for React and Angular projects.
 *
 * Existing Lighthouse configuration, package scripts, dependencies and
 * Git ignore entries are preserved.
 */

import { randomUUID } from "node:crypto";
import {
  access,
  appendFile,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { execa } from "execa";

import {
  LIGHTHOUSE_CI_PACKAGE_NAME,
  LIGHTHOUSE_CI_VERSION,
  LIGHTHOUSE_CONFIGURATION_FILE,
  LIGHTHOUSE_CONFIGURATION_FILES,
  LIGHTHOUSE_GITIGNORE_ENTRY,
  LIGHTHOUSE_MINIMUM_PERFORMANCE_SCORE,
  LIGHTHOUSE_NUMBER_OF_RUNS,
  LIGHTHOUSE_REPORT_DIRECTORY,
  PERFORMANCE_PACKAGE_SCRIPTS,
} from "./constants.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;
type SupportedFramework = "react" | "angular";
type SupportedPackageManager = "pnpm" | "npm";

interface PerformanceConfiguration {
  staticDirectory: string;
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
 * Validates the selected frontend framework.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Performance module does not support the "${framework}" framework.`,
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
      `The "${packageManager}" package manager is not supported by the Performance module.`,
    );
  }
}

/**
 * Reads and validates the root package manifest.
 */
async function readPackageManifest(rootPath: string): Promise<{
  content: string;
  packageJson: JsonObject;
  scripts: JsonObject;
}> {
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
 * Checks whether Lighthouse CI is declared in any dependency section.
 */
function hasLighthouseDependency(packageJson: JsonObject): boolean {
  const sections = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  return sections.some((section) => {
    const dependencies = packageJson[section];

    return (
      isRecord(dependencies) &&
      dependencies[LIGHTHOUSE_CI_PACKAGE_NAME] !== undefined
    );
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
 * Resolves the Angular application name from its workspace configuration.
 */
function resolveAngularProjectName(
  configuration: JsonObject,
  packageName: string | null,
): string {
  const projects = configuration.projects;

  if (!isRecord(projects)) {
    throw new Error(
      'The "projects" property in angular.json must be an object.',
    );
  }

  const defaultProject = configuration.defaultProject;

  if (
    typeof defaultProject === "string" &&
    isRecord(projects[defaultProject])
  ) {
    return defaultProject;
  }

  if (packageName !== null && isRecord(projects[packageName])) {
    return packageName;
  }

  const projectNames = Object.keys(projects);

  if (projectNames.length === 1) {
    return projectNames[0] ?? "";
  }

  throw new Error(
    "Unable to determine the Angular application project. Set defaultProject in angular.json or use a workspace with a single application.",
  );
}

/**
 * Resolves the browser output directory for an Angular build target.
 *
 * Supports the application and browser builders, including the modern
 * object-based outputPath configuration.
 */
function resolveAngularOutputDirectory(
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
      `The Angular builder "${builder || "unknown"}" is not supported by the Performance module.`,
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
 * Prevents absolute paths and paths that escape the project directory.
 */
function assertSafeStaticDirectory(staticDirectory: string): void {
  const normalized = path.normalize(staticDirectory);

  if (
    path.isAbsolute(staticDirectory) ||
    normalized === ".." ||
    normalized.startsWith(`..${path.sep}`)
  ) {
    throw new Error(
      "The performance build output directory must stay inside the project directory.",
    );
  }
}

/**
 * Resolves the production output directory for the selected framework.
 */
async function resolvePerformanceConfiguration(
  context: ModuleInstallContext,
): Promise<PerformanceConfiguration> {
  if (context.project.framework === "react") {
    return {
      staticDirectory: "dist",
    };
  }

  const configurationPath = path.join(context.project.rootPath, "angular.json");
  const content = await readFile(configurationPath, "utf8");
  const configuration = parseJsonObject(content, configurationPath);
  const projectName = resolveAngularProjectName(
    configuration,
    context.project.packageName,
  );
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
  const staticDirectory = resolveAngularOutputDirectory(
    options.outputPath,
    builder,
    projectName,
  );

  return { staticDirectory };
}

/**
 * Installs the pinned Lighthouse CI CLI dependency.
 */
async function installLighthouseCI(
  context: ModuleInstallContext,
): Promise<void> {
  const dependency = `${LIGHTHOUSE_CI_PACKAGE_NAME}@${LIGHTHOUSE_CI_VERSION}`;

  if (context.packageManager === "pnpm") {
    await execa("pnpm", ["add", "--save-dev", dependency], {
      cwd: context.project.rootPath,
    });

    return;
  }

  await execa("npm", ["install", "--save-dev", dependency], {
    cwd: context.project.rootPath,
  });
}

/**
 * Detects whether the project already contains a Lighthouse configuration.
 */
async function hasExistingLighthouseConfiguration(
  rootPath: string,
): Promise<boolean> {
  for (const filename of LIGHTHOUSE_CONFIGURATION_FILES) {
    if (await fileExists(path.join(rootPath, filename))) {
      return true;
    }
  }

  return false;
}

/**
 * Generates the default Lighthouse CI configuration.
 *
 * Reports are stored locally. No public upload service or authentication
 * token is required by the generated configuration.
 */
function createLighthouseConfiguration(staticDirectory: string): JsonObject {
  return {
    ci: {
      collect: {
        staticDistDir: staticDirectory,
        isSinglePageApplication: true,
        numberOfRuns: LIGHTHOUSE_NUMBER_OF_RUNS,
        settings: {
          onlyCategories: ["performance"],
        },
      },
      assert: {
        assertions: {
          "categories:performance": [
            "warn",
            {
              minScore: LIGHTHOUSE_MINIMUM_PERFORMANCE_SCORE,
            },
          ],
        },
      },
      upload: {
        target: "filesystem",
        outputDir: LIGHTHOUSE_REPORT_DIRECTORY,
      },
    },
  };
}

/**
 * Creates the default Lighthouse configuration without overwriting
 * an existing project configuration.
 */
async function createLighthouseConfigurationIfMissing(
  rootPath: string,
  staticDirectory: string,
): Promise<void> {
  if (await hasExistingLighthouseConfiguration(rootPath)) {
    return;
  }

  const configurationPath = path.join(rootPath, LIGHTHOUSE_CONFIGURATION_FILE);
  const content = `${JSON.stringify(
    createLighthouseConfiguration(staticDirectory),
    null,
    2,
  )}\n`;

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
      return;
    }

    throw error;
  }
}

/**
 * Adds the Lighthouse report directory to .gitignore without removing
 * existing project-specific entries.
 */
async function ensureGitIgnore(rootPath: string): Promise<void> {
  const ignorePath = path.join(rootPath, ".gitignore");

  if (!(await fileExists(ignorePath))) {
    try {
      await writeFile(ignorePath, `${LIGHTHOUSE_GITIGNORE_ENTRY}\n`, {
        encoding: "utf8",
        flag: "wx",
      });

      return;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "EEXIST"
      ) {
        return;
      }

      throw error;
    }
  }

  const content = await readFile(ignorePath, "utf8");
  const entries = new Set(content.split(/\r?\n/).map((entry) => entry.trim()));

  if (entries.has(LIGHTHOUSE_GITIGNORE_ENTRY)) {
    return;
  }

  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const separator =
    content.length > 0 && !content.endsWith("\n") ? newline : "";

  await appendFile(
    ignorePath,
    `${separator}${LIGHTHOUSE_GITIGNORE_ENTRY}${newline}`,
    "utf8",
  );
}

/**
 * Adds missing package scripts while preserving existing commands.
 */
async function ensurePackageScripts(
  rootPath: string,
  additions: Record<string, string>,
): Promise<void> {
  const { content, packageJson, scripts } = await readPackageManifest(rootPath);
  let changed = false;

  for (const [name, command] of Object.entries(additions)) {
    if (scripts[name] === undefined) {
      scripts[name] = command;
      changed = true;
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
 * Installs Lighthouse CI performance auditing for a React or Angular project.
 *
 * Existing Lighthouse configuration and package scripts are preserved.
 * Reports are generated locally and excluded from version control.
 */
export async function installPerformanceModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedFramework(context.project.framework);
  assertSupportedPackageManager(context.packageManager);

  // Validate the package manifest before changing project files.
  const { packageJson, scripts } = await readPackageManifest(rootPath);

  if (scripts.build === undefined || typeof scripts.build !== "string") {
    throw new Error(
      'The Performance module requires a "build" script in package.json.',
    );
  }

  // Resolve and validate the production output before installing dependencies.
  const configuration = await resolvePerformanceConfiguration(context);

  assertSafeStaticDirectory(configuration.staticDirectory);

  if (!hasLighthouseDependency(packageJson)) {
    await installLighthouseCI(context);
  }

  await createLighthouseConfigurationIfMissing(
    rootPath,
    configuration.staticDirectory,
  );

  await ensureGitIgnore(rootPath);
  await ensurePackageScripts(rootPath, PERFORMANCE_PACKAGE_SCRIPTS);
}
