/**
 * Installs framework-native unit testing support without replacing existing
 * project configuration.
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
import process from "node:process";
import { execa } from "execa";

import {
  ANGULAR_CONFIGURATION_FILE,
  MINIMUM_NODE_VERSION,
  MINIMUM_VITE_VERSION,
  REACT_TEST_SETUP_FILE,
  REACT_VITEST_CONFIGURATION_FILE,
  TESTING_DEPENDENCIES,
  VITE_CONFIGURATION_FILES,
  VITEST_CONFIGURATION_FILES,
} from "./constants.js";

import type { ModuleInstallContext } from "../types.js";

type JsonObject = Record<string, unknown>;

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
 * Reads and validates a JSON object from disk.
 */
async function readJsonObject(filePath: string): Promise<JsonObject> {
  const content = await readFile(filePath, "utf8");

  return parseJsonObject(content, filePath);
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

  const scripts = isRecord(packageJson.scripts) ? packageJson.scripts : {};

  return { content, packageJson, scripts };
}

/**
 * Adds missing package scripts while preserving every existing script.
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
 * Checks whether a package is declared in any dependency section.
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
 * Reads the version of an installed package.
 */
async function readInstalledPackageVersion(
  rootPath: string,
  packageName: string,
): Promise<string> {
  const packagePath = path.join(
    rootPath,
    "node_modules",
    packageName,
    "package.json",
  );

  const packageJson = await readJsonObject(packagePath);

  if (typeof packageJson.version !== "string") {
    throw new Error(
      `The installed "${packageName}" package does not declare a valid version.`,
    );
  }

  return packageJson.version;
}

/**
 * Validates the runtime and Vite requirements before installing Vitest.
 */
async function assertReactTestingCompatibility(
  rootPath: string,
): Promise<void> {
  const nodeVersion = process.versions.node;

  if (!isVersionAtLeast(nodeVersion, MINIMUM_NODE_VERSION)) {
    throw new Error(
      `Vitest requires Node.js ${MINIMUM_NODE_VERSION} or newer. The current version is ${nodeVersion}.`,
    );
  }

  const viteVersion = await readInstalledPackageVersion(rootPath, "vite");

  if (!isVersionAtLeast(viteVersion, MINIMUM_VITE_VERSION)) {
    throw new Error(
      `Vitest 5 requires Vite ${MINIMUM_VITE_VERSION} or newer. The installed version is ${viteVersion}.`,
    );
  }
}

/**
 * Resolves the React testing dependencies that are not already declared.
 */
function getMissingReactDependencies(packageJson: JsonObject): string[] {
  return Object.entries(TESTING_DEPENDENCIES)
    .filter(([packageName]) => !hasDependency(packageJson, packageName))
    .map(([packageName, version]) => `${packageName}@${version}`);
}

/**
 * Installs missing React testing dependencies using the selected package manager.
 */
async function installReactDependencies(
  context: ModuleInstallContext,
  dependencies: string[],
): Promise<void> {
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
 * Finds an existing Vitest configuration without changing it.
 */
async function findVitestConfiguration(
  rootPath: string,
): Promise<string | undefined> {
  for (const filename of VITEST_CONFIGURATION_FILES) {
    const filePath = path.join(rootPath, filename);

    if (await fileExists(filePath)) {
      return filePath;
    }
  }

  return undefined;
}

/**
 * Finds an existing Vite configuration to reuse in the Vitest configuration.
 */
async function findViteConfiguration(
  rootPath: string,
): Promise<string | undefined> {
  for (const filename of VITE_CONFIGURATION_FILES) {
    const filePath = path.join(rootPath, filename);

    if (await fileExists(filePath)) {
      return filename;
    }
  }

  return undefined;
}

/**
 * Creates the default React Vitest configuration when none exists.
 */
async function createReactVitestConfiguration(rootPath: string): Promise<void> {
  const existingConfiguration = await findVitestConfiguration(rootPath);

  if (existingConfiguration) {
    return;
  }

  const viteConfiguration = await findViteConfiguration(rootPath);
  const setupPath = path.join(rootPath, REACT_TEST_SETUP_FILE);
  const configurationPath = path.join(
    rootPath,
    REACT_VITEST_CONFIGURATION_FILE,
  );

  await mkdir(path.dirname(setupPath), { recursive: true });

  const setupContent = 'import "@testing-library/jest-dom/vitest";\n';

  try {
    await writeFile(setupPath, setupContent, {
      encoding: "utf8",
      flag: "wx",
    });
  } catch (error) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("code" in error) ||
      error.code !== "EEXIST"
    ) {
      throw error;
    }
  }

  const viteImport = viteConfiguration
    ? `import viteConfig from "./${viteConfiguration}";\n`
    : "";

  const configurationContent = [
    'import { defineConfig, mergeConfig } from "vitest/config";',
    viteImport.trimEnd(),
    "",
    "const testingConfiguration = defineConfig({",
    "  test: {",
    '    environment: "jsdom",',
    "    setupFiles: [",
    `      "./${REACT_TEST_SETUP_FILE}",`,
    "    ],",
    '    include: ["src/**/*.{test,spec}.{ts,tsx}"],',
    "  },",
    "});",
    "",
    viteConfiguration
      ? "export default mergeConfig(viteConfig, testingConfiguration);"
      : "export default testingConfiguration;",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");

  try {
    await writeFile(configurationPath, configurationContent, {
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
 * Installs React unit testing support using Vitest and Testing Library.
 */
async function installReactTesting(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);
  const packageJsonPath = path.join(rootPath, "package.json");
  const packageJson = await readJsonObject(packageJsonPath);

  if (
    !hasDependency(packageJson, "react") ||
    !hasDependency(packageJson, "react-dom")
  ) {
    throw new Error(
      "React Testing Library requires both react and react-dom to be declared in package.json.",
    );
  }

  await assertReactTestingCompatibility(rootPath);

  const dependencies = getMissingReactDependencies(packageJson);

  await installReactDependencies(context, dependencies);
  await createReactVitestConfiguration(rootPath);

  await ensurePackageScripts(rootPath, {
    test: "vitest",
    "test:run": "vitest run",
    "test:watch": "vitest",
  });
}

/**
 * Checks whether an Angular workspace contains a configured test target.
 */
function hasAngularTestTarget(configuration: JsonObject): boolean {
  const projects = configuration.projects;

  if (!isRecord(projects)) {
    return false;
  }

  return Object.values(projects).some((project) => {
    if (!isRecord(project)) {
      return false;
    }

    const targets = isRecord(project.targets)
      ? project.targets
      : project.architect;

    if (!isRecord(targets) || !isRecord(targets.test)) {
      return false;
    }

    return (
      typeof targets.test.builder === "string" ||
      typeof targets.test.executor === "string"
    );
  });
}

/**
 * Installs Angular CLI-native testing support without replacing its test runner.
 */
async function installAngularTesting(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);
  const configurationPath = path.join(rootPath, ANGULAR_CONFIGURATION_FILE);

  if (!(await fileExists(configurationPath))) {
    throw new Error(
      "No angular.json file was found. FrontForgeKit requires an Angular CLI workspace to configure Angular testing.",
    );
  }

  const configuration = await readJsonObject(configurationPath);

  if (!hasAngularTestTarget(configuration)) {
    throw new Error(
      [
        "No Angular test target was found in angular.json.",
        "FrontForgeKit will not create or replace Angular test builders automatically.",
        'Configure the official Angular CLI testing target before running "ffk add testing" again.',
      ].join("\n"),
    );
  }

  await ensurePackageScripts(rootPath, {
    test: "ng test",
    "test:run": "ng test --watch=false",
    "test:coverage": "ng test --watch=false --coverage",
  });
}

/**
 * Validates the package manager supported by the testing module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is "pnpm" | "npm" {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the testing module.`,
    );
  }
}

/**
 * Installs the testing module for the detected frontend framework.
 *
 * React receives a standalone Vitest setup. Angular delegates to its native
 * CLI test target and preserves the runner already configured by the project.
 */
export async function installTestingModule(
  context: ModuleInstallContext,
): Promise<void> {
  assertSupportedPackageManager(context.packageManager);

  if (context.project.framework === "react") {
    await installReactTesting(context);
    return;
  }

  if (context.project.framework === "angular") {
    await installAngularTesting(context);
    return;
  }

  throw new Error(
    `The testing module does not support the "${context.project.framework}" framework.`,
  );
}
