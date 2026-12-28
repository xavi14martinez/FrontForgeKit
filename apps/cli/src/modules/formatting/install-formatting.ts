/**
 * Installs Prettier and configures consistent code formatting for React
 * and Angular projects.
 *
 * Existing formatter configurations, package scripts, dependencies and
 * ignore rules are preserved.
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
  DEFAULT_PRETTIER_CONFIGURATION,
  FORMATTING_PACKAGE_SCRIPTS,
  PRETTIER_CONFIGURATION_FILES,
  PRETTIER_IGNORE_ENTRIES,
  PRETTIER_IGNORE_FILE,
  PRETTIER_PACKAGE_NAME,
  PRETTIER_VERSION,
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
 * Checks whether Prettier is declared in any dependency section.
 */
function hasPrettierDependency(packageJson: JsonObject): boolean {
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
      dependencies[PRETTIER_PACKAGE_NAME] !== undefined
    );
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
 * Validates the framework supported by the Formatting module.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Formatting module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the package manager supported by the Formatting module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Formatting module.`,
    );
  }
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
 * Finds an existing Prettier configuration.
 *
 * The package.json "prettier" property is also recognized as configuration.
 */
async function hasExistingPrettierConfiguration(
  rootPath: string,
  packageJson: JsonObject,
): Promise<boolean> {
  if (packageJson.prettier !== undefined) {
    return true;
  }

  for (const filename of PRETTIER_CONFIGURATION_FILES) {
    if (await fileExists(path.join(rootPath, filename))) {
      return true;
    }
  }

  return false;
}

/**
 * Creates the default Prettier configuration without overwriting existing files.
 */
async function createPrettierConfigurationIfMissing(
  rootPath: string,
  packageJson: JsonObject,
): Promise<void> {
  if (await hasExistingPrettierConfiguration(rootPath, packageJson)) {
    return;
  }

  const configurationPath = path.join(rootPath, ".prettierrc.json");
  const content = `${JSON.stringify(DEFAULT_PRETTIER_CONFIGURATION, null, 2)}\n`;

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
 * Creates or extends .prettierignore without duplicating existing entries.
 */
async function ensurePrettierIgnore(rootPath: string): Promise<void> {
  const ignorePath = path.join(rootPath, PRETTIER_IGNORE_FILE);

  if (!(await fileExists(ignorePath))) {
    const content = `${PRETTIER_IGNORE_ENTRIES.join("\n")}\n`;

    try {
      await writeFile(ignorePath, content, {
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
  const existingEntries = new Set(
    content.split(/\r?\n/).map((entry) => entry.trim()),
  );

  const missingEntries = PRETTIER_IGNORE_ENTRIES.filter(
    (entry) => !existingEntries.has(entry),
  );

  if (missingEntries.length === 0) {
    return;
  }

  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const separator =
    content.length > 0 && !content.endsWith("\n") ? newline : "";

  await appendFile(
    ignorePath,
    `${separator}${missingEntries.join(newline)}${newline}`,
    "utf8",
  );
}

/**
 * Installs the pinned Prettier dependency using the selected package manager.
 */
async function installPrettier(context: ModuleInstallContext): Promise<void> {
  const dependency = `${PRETTIER_PACKAGE_NAME}@${PRETTIER_VERSION}`;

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
 * Installs consistent code formatting for an existing React or Angular project.
 *
 * Existing Prettier configuration and package scripts are preserved.
 * Default ignore entries are added without removing project-specific rules.
 */
export async function installFormattingModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedFramework(context.project.framework);
  assertSupportedPackageManager(context.packageManager);

  // Validate the package manifest before installing dependencies or creating files.
  const { packageJson } = await readPackageManifest(rootPath);

  if (!hasPrettierDependency(packageJson)) {
    await installPrettier(context);
  }

  await createPrettierConfigurationIfMissing(rootPath, packageJson);
  await ensurePrettierIgnore(rootPath);
  await ensurePackageScripts(rootPath, FORMATTING_PACKAGE_SCRIPTS);
}
