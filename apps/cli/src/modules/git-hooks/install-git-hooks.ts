/**
 * Installs Husky and lint-staged in an existing React or Angular project.
 *
 * Existing Git hooks, lint-staged configuration, package scripts and
 * dependencies are preserved.
 */

import { randomUUID } from "node:crypto";
import {
  access,
  appendFile,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { execa } from "execa";

import {
  DEFAULT_LINT_STAGED_CONFIGURATION,
  HUSKY_DIRECTORY,
  HUSKY_PACKAGE_NAME,
  HUSKY_VERSION,
  LINT_STAGED_CONFIGURATION_FILE,
  LINT_STAGED_CONFIGURATION_FILES,
  LINT_STAGED_PACKAGE_NAME,
  LINT_STAGED_VERSION,
  MINIMUM_NODE_VERSION,
  PRE_COMMIT_HOOK,
  getHuskySetupCommand,
  getPreCommitCommand,
} from "./constants.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;
type SupportedFramework = "react" | "angular";
type SupportedPackageManager = "pnpm" | "npm";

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
 * Detects the indentation used by an existing JSON document.
 */
function detectIndentation(content: string): string {
  const match = content.match(/^( +|\t+)(?=")/m);

  return match?.[0] ?? "  ";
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

  if (
    packageJson["lint-staged"] !== undefined &&
    !isRecord(packageJson["lint-staged"])
  ) {
    throw new Error(
      'The "lint-staged" property in package.json must be an object.',
    );
  }

  return {
    content,
    packageJson,
    scripts: isRecord(packageJson.scripts) ? packageJson.scripts : {},
  };
}

/**
 * Checks whether a dependency is declared in any dependency section.
 */
function hasDependency(
  packageJson: JsonObject,
  dependencyName: string,
): boolean {
  const sections = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  return sections.some((section) => {
    const dependencies = packageJson[section];

    return isRecord(dependencies) && dependencies[dependencyName] !== undefined;
  });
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
 * Validates the installed Node.js version against the lint-staged requirement.
 */
function assertSupportedNodeVersion(): void {
  const current = process.versions.node.split(".").map(Number);

  const minimum = MINIMUM_NODE_VERSION.split(".").map(Number);

  for (let index = 0; index < minimum.length; index += 1) {
    const currentPart = current[index] ?? 0;
    const minimumPart = minimum[index] ?? 0;

    if (currentPart > minimumPart) {
      return;
    }

    if (currentPart < minimumPart) {
      throw new Error(
        `The Git Hooks module requires Node.js ${MINIMUM_NODE_VERSION} or newer. Current version: ${process.versions.node}.`,
      );
    }
  }
}

/**
 * Validates the framework supported by the Git Hooks module.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Git Hooks module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the package manager supported by the Git Hooks module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Git Hooks module.`,
    );
  }
}

/**
 * Verifies that the project root is the root of an initialized Git repository.
 */
async function assertGitRepository(rootPath: string): Promise<void> {
  let repositoryRoot: string;

  try {
    const result = await execa("git", ["rev-parse", "--show-toplevel"], {
      cwd: rootPath,
    });

    repositoryRoot = path.resolve(result.stdout.trim());
  } catch (error) {
    throw new Error(
      'The Git Hooks module requires an initialized Git repository. Run "git init" in the project directory first.',
      { cause: error },
    );
  }

  if (repositoryRoot !== rootPath) {
    throw new Error(
      "The Git Hooks module must be installed at the root of a Git repository.",
    );
  }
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
 * Installs only the missing Husky and lint-staged dependencies.
 */
async function installDependencies(
  context: ModuleInstallContext,
  packageJson: JsonObject,
): Promise<void> {
  const dependencies: string[] = [];

  if (!hasDependency(packageJson, HUSKY_PACKAGE_NAME)) {
    dependencies.push(`${HUSKY_PACKAGE_NAME}@${HUSKY_VERSION}`);
  }

  if (!hasDependency(packageJson, LINT_STAGED_PACKAGE_NAME)) {
    dependencies.push(`${LINT_STAGED_PACKAGE_NAME}@${LINT_STAGED_VERSION}`);
  }

  if (dependencies.length === 0) {
    return;
  }

  if (context.packageManager === "pnpm") {
    await execa("pnpm", ["add", "--save-dev", ...dependencies], {
      cwd: context.project.rootPath,
    });

    return;
  }

  await execa("npm", ["install", "--save-dev", ...dependencies], {
    cwd: context.project.rootPath,
  });
}

/**
 * Ensures the package manifest activates Husky after dependency installation.
 *
 * Existing prepare commands are preserved and extended only when necessary.
 */
async function ensurePrepareScript(rootPath: string): Promise<void> {
  const { content, packageJson, scripts } = await readPackageManifest(rootPath);

  const currentPrepare = scripts.prepare;

  if (currentPrepare !== undefined && typeof currentPrepare !== "string") {
    throw new Error('The "prepare" script in package.json must be a string.');
  }

  const prepareCommand =
    typeof currentPrepare === "string" ? currentPrepare : "";

  if (prepareCommand.includes("husky")) {
    return;
  }

  scripts.prepare = prepareCommand ? `${prepareCommand} && husky` : "husky";

  packageJson.scripts = scripts;

  await writeJsonAtomically(
    path.join(rootPath, "package.json"),
    packageJson,
    detectIndentation(content),
  );
}

/**
 * Detects an existing lint-staged configuration.
 */
async function hasLintStagedConfiguration(
  rootPath: string,
  packageJson: JsonObject,
): Promise<boolean> {
  if (packageJson["lint-staged"] !== undefined) {
    return true;
  }

  for (const filename of LINT_STAGED_CONFIGURATION_FILES) {
    if (await fileExists(path.join(rootPath, filename))) {
      return true;
    }
  }

  return false;
}

/**
 * Creates the default lint-staged configuration without overwriting existing files.
 */
async function createLintStagedConfigurationIfMissing(
  rootPath: string,
  packageJson: JsonObject,
): Promise<void> {
  if (await hasLintStagedConfiguration(rootPath, packageJson)) {
    return;
  }

  const configurationPath = path.join(rootPath, LINT_STAGED_CONFIGURATION_FILE);

  const content = `${JSON.stringify(
    DEFAULT_LINT_STAGED_CONFIGURATION,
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
 * Creates or extends the pre-commit hook without removing existing commands.
 */
async function ensurePreCommitHook(
  rootPath: string,
  packageManager: SupportedPackageManager,
): Promise<void> {
  const hooksDirectory = path.join(rootPath, HUSKY_DIRECTORY);
  const hookPath = path.join(hooksDirectory, PRE_COMMIT_HOOK);
  const command = getPreCommitCommand(packageManager);

  await mkdir(hooksDirectory, { recursive: true });

  if (!(await fileExists(hookPath))) {
    try {
      await writeFile(hookPath, `${command}\n`, {
        encoding: "utf8",
        flag: "wx",
        mode: 0o755,
      });

      return;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "EEXIST"
      ) {
        // Another process created the hook; continue with the existing file.
      } else {
        throw error;
      }
    }
  }

  const content = await readFile(hookPath, "utf8");

  if (
    content.split(/\r?\n/).some((line) => line.trim().includes("lint-staged"))
  ) {
    return;
  }

  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const separator =
    content.length > 0 && !content.endsWith("\n") ? newline : "";

  await appendFile(hookPath, `${separator}${command}${newline}`, "utf8");
}

/**
 * Activates Husky by configuring the repository's Git hooks path.
 */
async function activateHusky(
  rootPath: string,
  packageManager: SupportedPackageManager,
): Promise<void> {
  const setup = getHuskySetupCommand(packageManager);

  await execa(setup.command, setup.args, {
    cwd: rootPath,
  });
}

/**
 * Installs Git hooks for an existing React or Angular project.
 *
 * The generated pre-commit hook runs lint-staged. Its default configuration
 * checks staged changes for whitespace errors without requiring a formatter.
 */
export async function installGitHooksModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedNodeVersion();
  assertSupportedFramework(context.project.framework);
  assertSupportedPackageManager(context.packageManager);

  // Validate all project prerequisites before changing files or dependencies.
  const { packageJson } = await readPackageManifest(rootPath);

  await assertGitRepository(rootPath);

  const currentPrepare = isRecord(packageJson.scripts)
    ? packageJson.scripts.prepare
    : undefined;

  if (currentPrepare !== undefined && typeof currentPrepare !== "string") {
    throw new Error('The "prepare" script in package.json must be a string.');
  }

  await installDependencies(context, packageJson);

  await createLintStagedConfigurationIfMissing(rootPath, packageJson);

  await ensurePreCommitHook(rootPath, context.packageManager);
  await ensurePrepareScript(rootPath);
  await activateHusky(rootPath, context.packageManager);
}
