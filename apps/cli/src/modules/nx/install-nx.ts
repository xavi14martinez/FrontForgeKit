/**
 * Installs Nx in an existing project without replacing user configuration.
 */

import { randomUUID } from "node:crypto";
import { access, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { confirm } from "@clack/prompts";
import { execa } from "execa";

import {
  NX_CONFIGURATION_FILENAME,
  NX_GITIGNORE_ENTRIES,
  NX_PACKAGE_NAME,
  NX_VERSION,
} from "./constants.js";

import { assertNxTypeScriptCompatibility } from "./typescript-compatibility.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;

/**
 * Checks whether a value is a non-null JSON object.
 */
function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses a JSON object and reports which file contains invalid data.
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
 * Reads an existing JSON file and validates its top-level structure.
 */
async function readJsonObject(filePath: string): Promise<JsonObject> {
  const content = await readFile(filePath, "utf8");

  return parseJsonObject(content, filePath);
}

/**
 * Writes a JSON object using an atomic replacement in the same directory.
 */
async function writeJsonAtomically(
  filePath: string,
  value: JsonObject,
  indentation: string,
): Promise<void> {
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  const content = `${JSON.stringify(value, null, indentation)}\n`;

  try {
    await writeFile(temporaryPath, content, {
      encoding: "utf8",
      flag: "wx",
    });

    await rename(temporaryPath, filePath);
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);

    throw new Error(`Failed to update "${filePath}".`, {
      cause: error,
    });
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
 * Validates the target defaults used by the Nx cache configuration.
 *
 * Existing target settings are preserved. Invalid structures are rejected
 * instead of being silently replaced.
 */
function assertNxCacheConfiguration(
  configuration: JsonObject,
  configurationPath: string,
): void {
  const targetDefaults = configuration.targetDefaults;

  if (targetDefaults === undefined) {
    return;
  }

  if (!isRecord(targetDefaults)) {
    throw new Error(
      `The "targetDefaults" property in "${configurationPath}" must be a JSON object.`,
    );
  }

  const buildTarget = targetDefaults.build;

  if (buildTarget === undefined) {
    return;
  }

  if (!isRecord(buildTarget)) {
    throw new Error(
      `The "targetDefaults.build" property in "${configurationPath}" must be a JSON object.`,
    );
  }

  if (
    buildTarget.cache !== undefined &&
    typeof buildTarget.cache !== "boolean"
  ) {
    throw new Error(
      `The "targetDefaults.build.cache" property in "${configurationPath}" must be a boolean.`,
    );
  }
}

/**
 * Reads and validates the existing Nx configuration, if present.
 */
async function readNxConfiguration(
  rootPath: string,
): Promise<JsonObject | undefined> {
  const configurationPath = path.join(rootPath, NX_CONFIGURATION_FILENAME);

  if (!(await fileExists(configurationPath))) {
    return undefined;
  }

  const configuration = await readJsonObject(configurationPath);

  assertNxCacheConfiguration(configuration, configurationPath);

  return configuration;
}

/**
 * Requests explicit permission to execute Nx lifecycle scripts.
 */
async function requestNxBuildPermission(): Promise<void> {
  const approval = await confirm({
    message:
      "Allow Nx to run its installation scripts? pnpm will remember this permission for Nx only.",
  });

  if (typeof approval !== "boolean") {
    throw new Error("Nx installation was cancelled.");
  }

  if (!approval) {
    throw new Error(
      "Nx installation was cancelled because permission to run its installation scripts was not granted.",
    );
  }
}

/**
 * Installs the pinned Nx version using the selected package manager.
 */
async function installNxDependency(
  context: ModuleInstallContext,
): Promise<void> {
  const packageName = `${NX_PACKAGE_NAME}@${NX_VERSION}`;

  if (context.packageManager === "pnpm") {
    await requestNxBuildPermission();

    await execa(
      "pnpm",
      ["add", "--save-dev", "--allow-build=nx", packageName],
      {
        cwd: context.project.rootPath,
      },
    );

    return;
  }

  if (context.packageManager === "npm") {
    await execa("npm", ["install", "--save-dev", packageName], {
      cwd: context.project.rootPath,
    });

    return;
  }

  throw new Error(
    `The "${context.packageManager}" package manager is not supported by the Nx module.`,
  );
}

/**
 * Ensures the root package.json contains the Nx configuration property.
 */
async function ensurePackageNxConfiguration(
  packageJsonPath: string,
): Promise<void> {
  const content = await readFile(packageJsonPath, "utf8");
  const packageJson = parseJsonObject(content, packageJsonPath);

  if (packageJson.nx !== undefined) {
    if (!isRecord(packageJson.nx)) {
      throw new Error(
        'The "nx" property in package.json must be a JSON object.',
      );
    }

    return;
  }

  packageJson.nx = {};

  await writeJsonAtomically(
    packageJsonPath,
    packageJson,
    detectIndentation(content),
  );
}

/**
 * Adds the default build cache configuration without replacing user settings.
 */
async function ensureNxConfiguration(rootPath: string): Promise<void> {
  const configurationPath = path.join(rootPath, NX_CONFIGURATION_FILENAME);
  const existingConfiguration = await readNxConfiguration(rootPath);

  if (!existingConfiguration) {
    const configuration: JsonObject = {
      $schema: "./node_modules/nx/schemas/nx-schema.json",
      targetDefaults: {
        build: {
          cache: true,
        },
      },
    };

    try {
      await writeFile(
        configurationPath,
        `${JSON.stringify(configuration, null, 2)}\n`,
        {
          encoding: "utf8",
          flag: "wx",
        },
      );

      return;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "EEXIST"
      ) {
        await ensureNxConfiguration(rootPath);
        return;
      }

      throw error;
    }
  }

  const targetDefaults = isRecord(existingConfiguration.targetDefaults)
    ? existingConfiguration.targetDefaults
    : {};

  const buildTarget = isRecord(targetDefaults.build)
    ? targetDefaults.build
    : {};

  if (typeof buildTarget.cache === "boolean") {
    return;
  }

  buildTarget.cache = true;
  targetDefaults.build = buildTarget;
  existingConfiguration.targetDefaults = targetDefaults;

  const originalContent = await readFile(configurationPath, "utf8");

  await writeJsonAtomically(
    configurationPath,
    existingConfiguration,
    detectIndentation(originalContent),
  );
}

/**
 * Adds Nx cache directories to an existing .gitignore file.
 */
async function updateGitignore(rootPath: string): Promise<void> {
  const gitignorePath = path.join(rootPath, ".gitignore");

  if (!(await fileExists(gitignorePath))) {
    return;
  }

  const content = await readFile(gitignorePath, "utf8");
  const existingEntries = new Set(
    content.split(/\r?\n/).map((entry) => entry.trim()),
  );

  const missingEntries = NX_GITIGNORE_ENTRIES.filter(
    (entry) => !existingEntries.has(entry),
  );

  if (missingEntries.length === 0) {
    return;
  }

  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const separator =
    content.length === 0 || content.endsWith("\n") || content.endsWith("\r")
      ? ""
      : newline;

  const updatedContent = [
    content,
    separator,
    missingEntries.join(newline),
    newline,
  ].join("");

  await writeFile(gitignorePath, updatedContent, "utf8");
}

/**
 * Validates the package manager before performing installation work.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is "pnpm" | "npm" {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Nx module.`,
    );
  }
}

/**
 * Installs Nx and creates only the configuration that is missing.
 *
 * Existing Nx dependencies, workspace configuration and package scripts
 * are preserved. The build target receives caching by default unless the
 * user has explicitly configured a different boolean value.
 *
 * Re-running the installer completes missing setup steps without duplicating
 * existing entries.
 */
export async function installNxModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);
  const packageJsonPath = path.join(rootPath, "package.json");

  assertSupportedPackageManager(context.packageManager);

  const packageJson = await readJsonObject(packageJsonPath);

  if (packageJson.nx !== undefined && !isRecord(packageJson.nx)) {
    throw new Error('The "nx" property in package.json must be a JSON object.');
  }

  // Validate existing Nx configuration before changing project dependencies.
  await readNxConfiguration(rootPath);

  const dependencySections = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  const hasNxDependency = dependencySections.some((section) => {
    const dependencies = packageJson[section];

    return (
      isRecord(dependencies) &&
      typeof dependencies[NX_PACKAGE_NAME] === "string"
    );
  });

  if (!hasNxDependency) {
    await assertNxTypeScriptCompatibility(rootPath);
    await installNxDependency(context);
  }

  await ensurePackageNxConfiguration(packageJsonPath);
  await ensureNxConfiguration(rootPath);
  await updateGitignore(rootPath);
}
