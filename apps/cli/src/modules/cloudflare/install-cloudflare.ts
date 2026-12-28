/**
 * Configures an existing React or Angular project for Cloudflare Workers.
 *
 * The official Cloudflare CLI handles framework-specific configuration.
 * Existing project configuration and package scripts are preserved.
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
import process from "node:process";
import { confirm } from "@clack/prompts";
import { execa } from "execa";

import {
  CLOUDFLARE_CLI_PACKAGE_NAME,
  CLOUDFLARE_CLI_VERSION,
  CLOUDFLARE_CONFIGURATION_FILE,
  CLOUDFLARE_GITIGNORE_ENTRY,
  CLOUDFLARE_VITE_PLUGIN_PACKAGE_NAME,
  CLOUDFLARE_VITE_PLUGIN_VERSION,
  MINIMUM_NODE_VERSION,
  WRANGLER_CONFIGURATION_FILES,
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
 * Validates the Node.js runtime required by the Cloudflare CLI.
 */
function assertNodeCompatibility(): void {
  const currentVersion = process.versions.node;

  if (!isVersionAtLeast(currentVersion, MINIMUM_NODE_VERSION)) {
    throw new Error(
      `The Cloudflare CLI requires Node.js ${MINIMUM_NODE_VERSION} or newer. The current version is ${currentVersion}.`,
    );
  }
}

/**
 * Validates the framework supported by the Cloudflare module.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The Cloudflare module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the package manager supported by the Cloudflare module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the Cloudflare module.`,
    );
  }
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
 * Rejects existing Cloudflare or Wrangler configurations.
 *
 * The installer deliberately does not migrate or replace an existing
 * deployment configuration.
 */
async function assertNoExistingConfiguration(rootPath: string): Promise<void> {
  const cloudflareConfigurationPath = path.join(
    rootPath,
    CLOUDFLARE_CONFIGURATION_FILE,
  );

  if (await fileExists(cloudflareConfigurationPath)) {
    throw new Error(
      `The project already contains "${CLOUDFLARE_CONFIGURATION_FILE}". FrontForgeKit will not overwrite an existing Cloudflare configuration.`,
    );
  }

  for (const filename of WRANGLER_CONFIGURATION_FILES) {
    if (await fileExists(path.join(rootPath, filename))) {
      throw new Error(
        `The project already uses "${filename}". FrontForgeKit will not migrate or overwrite an existing Wrangler configuration. Migrate deliberately with "cf migrate" if required.`,
      );
    }
  }
}

/**
 * Requests explicit permission to configure the project with Cloudflare.
 */
async function requestCloudflareSetupPermission(): Promise<void> {
  const approval = await confirm({
    message:
      "Allow the official Cloudflare CLI to configure this project? It may update vite.config.ts, package.json and .gitignore, and create cloudflare.config.ts.",
  });

  if (typeof approval !== "boolean") {
    throw new Error("Cloudflare configuration was cancelled.");
  }

  if (!approval) {
    throw new Error(
      "Cloudflare configuration was cancelled because permission was not granted.",
    );
  }
}

/**
 * Installs missing Cloudflare dependencies using the selected package manager.
 */
async function installCloudflareDependencies(
  context: ModuleInstallContext,
  packageJson: JsonObject,
): Promise<void> {
  const dependencies: string[] = [];

  if (!hasDependency(packageJson, CLOUDFLARE_CLI_PACKAGE_NAME)) {
    dependencies.push(
      `${CLOUDFLARE_CLI_PACKAGE_NAME}@${CLOUDFLARE_CLI_VERSION}`,
    );
  }

  if (
    context.project.framework === "react" &&
    !hasDependency(packageJson, CLOUDFLARE_VITE_PLUGIN_PACKAGE_NAME)
  ) {
    dependencies.push(
      `${CLOUDFLARE_VITE_PLUGIN_PACKAGE_NAME}@${CLOUDFLARE_VITE_PLUGIN_VERSION}`,
    );
  }

  if (dependencies.length === 0) {
    return;
  }

  if (context.packageManager === "pnpm") {
    await execa(
      "pnpm",
      ["add", "--save-dev", "--allow-build=workerd", ...dependencies],
      {
        cwd: context.project.rootPath,
      },
    );

    return;
  }

  await execa("npm", ["install", "--save-dev", ...dependencies], {
    cwd: context.project.rootPath,
  });
}

/**
 * Runs the official Cloudflare project initializer.
 */
async function initializeCloudflareProject(
  context: ModuleInstallContext,
): Promise<void> {
  if (context.packageManager === "pnpm") {
    await execa("pnpm", ["exec", "cf", "init", "."], {
      cwd: context.project.rootPath,
      stdio: "inherit",
    });

    return;
  }

  await execa("npm", ["exec", "--", "cf", "init", "."], {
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
 * Adds the Cloudflare deployment script and ESM package type when needed.
 *
 * Projects with an explicitly configured module type are left unchanged
 * to avoid changing their existing Node.js module semantics.
 */
async function ensurePackageConfiguration(rootPath: string): Promise<void> {
  const { content, packageJson, scripts } = await readPackageManifest(rootPath);
  let hasChanges = false;

  if (packageJson.type === undefined) {
    packageJson.type = "module";
    hasChanges = true;
  } else if (typeof packageJson.type !== "string") {
    throw new Error('The "type" property in package.json must be a string.');
  }

  if (scripts.deploy === undefined) {
    scripts.deploy = "cf deploy";
    packageJson.scripts = scripts;
    hasChanges = true;
  } else if (typeof scripts.deploy !== "string") {
    throw new Error('The existing "deploy" package script must be a string.');
  }

  if (!hasChanges) {
    return;
  }

  await writeJsonAtomically(
    path.join(rootPath, "package.json"),
    packageJson,
    detectIndentation(content),
  );
}

/**
 * Adds the Cloudflare build directory to .gitignore without duplicating entries.
 */
async function ensureCloudflareGitignoreEntry(rootPath: string): Promise<void> {
  const gitignorePath = path.join(rootPath, ".gitignore");

  if (!(await fileExists(gitignorePath))) {
    try {
      await writeFile(gitignorePath, `${CLOUDFLARE_GITIGNORE_ENTRY}\n`, {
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
        await ensureCloudflareGitignoreEntry(rootPath);
        return;
      }

      throw error;
    }
  }

  const content = await readFile(gitignorePath, "utf8");
  const entries = content.split(/\r?\n/).map((entry) => entry.trim());

  if (entries.includes(CLOUDFLARE_GITIGNORE_ENTRY)) {
    return;
  }

  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const separator =
    content.length > 0 && !content.endsWith("\n") && !content.endsWith("\r")
      ? newline
      : "";

  await appendFile(
    gitignorePath,
    `${separator}${CLOUDFLARE_GITIGNORE_ENTRY}${newline}`,
    "utf8",
  );
}

/**
 * Installs Cloudflare Workers support for an existing frontend project.
 *
 * Authentication is intentionally left to the user. No API tokens or
 * credentials are generated, requested or written to project files.
 */
export async function installCloudflareModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedPackageManager(context.packageManager);
  assertSupportedFramework(context.project.framework);
  assertNodeCompatibility();

  await assertNoExistingConfiguration(rootPath);

  const { packageJson } = await readPackageManifest(rootPath);

  await requestCloudflareSetupPermission();

  await installCloudflareDependencies(context, packageJson);
  await initializeCloudflareProject(context);

  const configurationPath = path.join(rootPath, CLOUDFLARE_CONFIGURATION_FILE);

  if (!(await fileExists(configurationPath))) {
    throw new Error(
      `Cloudflare initialization completed without creating "${CLOUDFLARE_CONFIGURATION_FILE}". Review the Cloudflare CLI output before continuing.`,
    );
  }

  await ensurePackageConfiguration(rootPath);
  await ensureCloudflareGitignoreEntry(rootPath);
}
