/**
 * Installs the official Snyk CLI and configures security analysis scripts.
 *
 * The installer preserves existing project dependencies and package scripts.
 * Authentication credentials are never written to project files.
 */

import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { execa } from "execa";

import {
  SNYK_PACKAGE_NAME,
  SNYK_PACKAGE_SCRIPTS,
  SNYK_VERSION,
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

  const scripts = isRecord(packageJson.scripts) ? packageJson.scripts : {};

  return { content, packageJson, scripts };
}

/**
 * Checks whether a dependency is declared in any dependency section.
 */
function hasDependency(packageJson: JsonObject, packageName: string): boolean {
  const sections = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  return sections.some((section) => {
    const dependencies = packageJson[section];

    return isRecord(dependencies) && dependencies[packageName] !== undefined;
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
 * Validates the framework supported by the Snyk module.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Snyk module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the package manager supported by the Snyk module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Snyk module.`,
    );
  }
}

/**
 * Installs the pinned Snyk CLI dependency using the selected package manager.
 */
async function installSnykDependency(
  context: ModuleInstallContext,
): Promise<void> {
  const dependency = `${SNYK_PACKAGE_NAME}@${SNYK_VERSION}`;

  if (context.packageManager === "pnpm") {
    await execa(
      "pnpm",
      ["add", "--save-dev", "--allow-build=snyk", dependency],
      {
        cwd: context.project.rootPath,
      },
    );

    return;
  }

  await execa("npm", ["install", "--save-dev", dependency], {
    cwd: context.project.rootPath,
  });
}

/**
 * Installs Snyk CLI support for an existing React or Angular project.
 *
 * Existing dependencies and package scripts are preserved. Authentication is
 * managed by the Snyk CLI or through the SNYK_TOKEN environment variable.
 */
export async function installSnykModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedPackageManager(context.packageManager);
  assertSupportedFramework(context.project.framework);

  // Validate the project manifest before installing dependencies.
  const { packageJson } = await readPackageManifest(rootPath);

  if (!hasDependency(packageJson, SNYK_PACKAGE_NAME)) {
    await installSnykDependency(context);
  }

  await ensurePackageScripts(rootPath, SNYK_PACKAGE_SCRIPTS);
}
