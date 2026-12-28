/**
 * Installs the official SonarScanner for npm and configures source analysis.
 *
 * The installer preserves existing project configuration, package scripts,
 * dependencies and Git ignore rules.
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
import { execa } from "execa";

import {
  MINIMUM_NODE_VERSION,
  SONAR_CONFIGURATION_FILE,
  SONAR_GITIGNORE_ENTRY,
  SONAR_SCANNER_PACKAGE_NAME,
  SONAR_SCANNER_VERSION,
} from "./constants.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;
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
 * Validates the Node.js runtime required by SonarScanner for npm.
 */
function assertNodeCompatibility(): void {
  const currentVersion = process.versions.node;

  if (!isVersionAtLeast(currentVersion, MINIMUM_NODE_VERSION)) {
    throw new Error(
      `SonarScanner for npm requires Node.js ${MINIMUM_NODE_VERSION} or newer. The current version is ${currentVersion}.`,
    );
  }
}

/**
 * Validates the package manager supported by the module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the SonarQube module.`,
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
 * Creates a valid SonarQube project key from an npm package name.
 */
function createProjectKey(packageName: string): string {
  const normalized = packageName
    .replace(/^@/, "")
    .replace(/[^A-Za-z0-9_.:-]/g, "_");

  if (!normalized) {
    throw new Error(
      "A valid package name is required to generate the SonarQube project key.",
    );
  }

  return normalized;
}

/**
 * Creates the default SonarQube configuration for frontend projects.
 */
function createSonarConfiguration(packageName: string): string {
  const projectKey = createProjectKey(packageName);

  return [
    "# SonarQube configuration generated by FrontForgeKit.",
    "# Customize the project identifiers before running the first analysis.",
    "",
    `sonar.projectKey=${projectKey}`,
    `sonar.projectName=${packageName}`,
    "sonar.sourceEncoding=UTF-8",
    "",
    "# Source and test files.",
    "sonar.sources=src",
    "sonar.tests=src",
    "sonar.test.inclusions=**/*.spec.ts,**/*.spec.tsx,**/*.test.ts,**/*.test.tsx",
    "",
    "# Exclude generated files and test files from source analysis.",
    "sonar.exclusions=**/node_modules/**,**/dist/**,**/coverage/**,**/.angular/**,**/*.spec.ts,**/*.spec.tsx,**/*.test.ts,**/*.test.tsx",
    "",
    "# Optional JavaScript and TypeScript coverage report.",
    "# Generate an LCOV report before enabling this property.",
    "# sonar.javascript.lcov.reportPaths=coverage/lcov.info",
    "",
    "# SonarQube Cloud requires your organization key.",
    "# sonar.organization=your-organization-key",
    "",
    "# Set SONAR_HOST_URL to your SonarQube Server URL when not using SonarQube Cloud.",
    "",
  ].join("\n");
}

/**
 * Creates a file only when it does not already exist.
 */
async function createFileIfMissing(
  filePath: string,
  content: string,
): Promise<void> {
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
      return;
    }

    throw error;
  }
}

/**
 * Installs the official SonarScanner dependency using the selected package manager.
 */
async function installSonarScanner(
  context: ModuleInstallContext,
): Promise<void> {
  const dependency = `${SONAR_SCANNER_PACKAGE_NAME}@${SONAR_SCANNER_VERSION}`;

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
 * Adds the scanner working directory to .gitignore without duplicating entries.
 */
async function ensureGitignoreEntry(rootPath: string): Promise<void> {
  const gitignorePath = path.join(rootPath, ".gitignore");

  if (!(await fileExists(gitignorePath))) {
    await createFileIfMissing(gitignorePath, `${SONAR_GITIGNORE_ENTRY}\n`);

    return;
  }

  const content = await readFile(gitignorePath, "utf8");
  const entries = content.split(/\r?\n/).map((entry) => entry.trim());

  if (entries.includes(SONAR_GITIGNORE_ENTRY)) {
    return;
  }

  const separator = content.length > 0 && !content.endsWith("\n") ? "\n" : "";

  await appendFile(
    gitignorePath,
    `${separator}${SONAR_GITIGNORE_ENTRY}\n`,
    "utf8",
  );
}

/**
 * Installs SonarQube analysis for an existing React or Angular project.
 *
 * Existing SonarQube configuration, package scripts, dependencies and Git
 * ignore rules are preserved. Authentication is provided through environment
 * variables and is never written to project files.
 */
export async function installSonarQubeModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedPackageManager(context.packageManager);
  assertNodeCompatibility();

  if (
    context.project.framework !== "react" &&
    context.project.framework !== "angular"
  ) {
    throw new Error(
      `The SonarQube module does not support the "${context.project.framework}" framework.`,
    );
  }

  // Validate the project manifest before installing dependencies or creating files.
  const { packageJson } = await readPackageManifest(rootPath);

  const packageName =
    typeof packageJson.name === "string" && packageJson.name.trim()
      ? packageJson.name.trim()
      : context.project.packageName;

  if (typeof packageName !== "string" || packageName.trim().length === 0) {
    throw new Error("A valid package name is required to configure SonarQube.");
  }

  createProjectKey(packageName);

  if (!hasDependency(packageJson, SONAR_SCANNER_PACKAGE_NAME)) {
    await installSonarScanner(context);
  }

  await createFileIfMissing(
    path.join(rootPath, SONAR_CONFIGURATION_FILE),
    createSonarConfiguration(packageName),
  );

  await ensurePackageScripts(rootPath, {
    sonar: "sonar-scanner-npm",
  });

  await ensureGitignoreEntry(rootPath);
}
