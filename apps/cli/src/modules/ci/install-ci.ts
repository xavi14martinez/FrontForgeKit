/**
 * Generates a GitHub Actions CI workflow for React and Angular projects.
 *
 * Existing workflows, package scripts and project dependencies are preserved.
 */

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { execa } from "execa";

import {
  CHECKOUT_ACTION_VERSION,
  CI_WORKFLOW_DIRECTORY,
  CI_WORKFLOW_FILENAME,
  MINIMUM_NODE_VERSION,
  PNPM_SETUP_ACTION_VERSION,
  SETUP_NODE_ACTION_VERSION,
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
async function readPackageManifest(rootPath: string): Promise<JsonObject> {
  const packageJsonPath = path.join(rootPath, "package.json");
  const content = await readFile(packageJsonPath, "utf8");

  return parseJsonObject(content, packageJsonPath);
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
 * Validates the framework supported by the CI module.
 */
function assertSupportedFramework(
  framework: string,
): asserts framework is SupportedFramework {
  if (framework !== "react" && framework !== "angular") {
    throw new Error(
      `The CI module does not support the "${framework}" framework.`,
    );
  }
}

/**
 * Validates the package manager supported by the CI module.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the CI module.`,
    );
  }
}

/**
 * Resolves the exact pnpm version declared by the project.
 *
 * Projects without packageManager metadata use the locally installed version.
 */
async function resolvePnpmVersion(
  rootPath: string,
  packageJson: JsonObject,
): Promise<string> {
  const declaredPackageManager = packageJson.packageManager;

  if (typeof declaredPackageManager === "string") {
    const match = declaredPackageManager.match(
      /^pnpm@(\d+\.\d+\.\d+)(?:\+.*)?$/,
    );

    if (match?.[1]) {
      return match[1];
    }
  }

  const result = await execa("pnpm", ["--version"], {
    cwd: rootPath,
  });

  const version = result.stdout.trim();

  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(
      `Unable to determine a valid pnpm version. Received "${version}".`,
    );
  }

  return version;
}

/**
 * Validates that the project contains the lockfile required for frozen installs.
 */
async function assertLockfile(
  rootPath: string,
  packageManager: SupportedPackageManager,
): Promise<void> {
  const lockfile =
    packageManager === "pnpm" ? "pnpm-lock.yaml" : "package-lock.json";

  if (!(await fileExists(path.join(rootPath, lockfile)))) {
    throw new Error(
      `The CI module requires "${lockfile}". Generate and commit the ${packageManager} lockfile before adding CI.`,
    );
  }
}

/**
 * Validates that the project has a build script.
 */
function assertBuildScript(packageJson: JsonObject): void {
  const scripts = packageJson.scripts;

  if (!isRecord(scripts) || typeof scripts.build !== "string") {
    throw new Error('The CI module requires a "build" script in package.json.');
  }
}

/**
 * Creates the command used to run optional package scripts.
 *
 * pnpm requires --if-present before the script name.
 * npm accepts --if-present after the script name.
 */
function createOptionalScriptCommand(
  packageManager: SupportedPackageManager,
  script: string,
): string {
  return packageManager === "pnpm"
    ? `pnpm run --if-present ${script}`
    : `npm run ${script} --if-present`;
}

/**
 * Creates the test command, preferring a non-watch test script when available.
 */
function createTestCommand(packageManager: SupportedPackageManager): string {
  const runCommand = packageManager === "pnpm" ? "pnpm run" : "npm run";
  const fallbackCommand =
    packageManager === "pnpm"
      ? "pnpm run --if-present test"
      : "npm run test --if-present";

  return [
    `if node -e "const scripts = JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).scripts ?? {}; process.exit(scripts['test:run'] ? 0 : 1)"; then`,
    `  ${runCommand} test:run`,
    "else",
    `  ${fallbackCommand}`,
    "fi",
  ].join("\n");
}

/**
 * Creates the GitHub Actions workflow for the selected package manager.
 */
function createWorkflow(
  packageManager: SupportedPackageManager,
  pnpmVersion?: string,
): string {
  const setupPackageManager =
    packageManager === "pnpm"
      ? [
          "      - name: Setup pnpm",
          `        uses: pnpm/action-setup@${PNPM_SETUP_ACTION_VERSION}`,
          "        with:",
          `          version: "${pnpmVersion ?? ""}"`,
        ]
      : [];

  const cache = packageManager === "pnpm" ? "pnpm" : "npm";
  const installCommand =
    packageManager === "pnpm" ? "pnpm install --frozen-lockfile" : "npm ci";
  const buildCommand =
    packageManager === "pnpm" ? "pnpm run build" : "npm run build";

  return [
    "name: CI",
    "",
    "on:",
    "  push:",
    "  pull_request:",
    "  workflow_dispatch:",
    "",
    "permissions:",
    "  contents: read",
    "",
    "concurrency:",
    "  group: ci-${{ github.workflow }}-${{ github.ref }}",
    "  cancel-in-progress: true",
    "",
    "jobs:",
    "  quality:",
    "    name: Quality checks",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - name: Checkout",
    `        uses: actions/checkout@${CHECKOUT_ACTION_VERSION}`,
    ...setupPackageManager,
    "      - name: Setup Node.js",
    `        uses: actions/setup-node@${SETUP_NODE_ACTION_VERSION}`,
    "        with:",
    `          node-version: "${MINIMUM_NODE_VERSION}"`,
    `          cache: ${cache}`,
    "",
    "      - name: Install dependencies",
    `        run: ${installCommand}`,
    "",
    "      - name: Lint",
    `        run: ${createOptionalScriptCommand(packageManager, "lint")}`,
    "",
    "      - name: Typecheck",
    `        run: ${createOptionalScriptCommand(packageManager, "typecheck")}`,
    "",
    "      - name: Run tests",
    "        run: |",
    ...createTestCommand(packageManager)
      .split("\n")
      .map((line) => `          ${line}`),
    "",
    "      - name: Build",
    `        run: ${buildCommand}`,
    "",
  ].join("\n");
}

/**
 * Creates a workflow file without overwriting an existing file.
 */
async function createWorkflowIfMissing(
  rootPath: string,
  content: string,
): Promise<boolean> {
  const workflowDirectory = path.join(rootPath, CI_WORKFLOW_DIRECTORY);
  const workflowPath = path.join(workflowDirectory, CI_WORKFLOW_FILENAME);

  await mkdir(workflowDirectory, { recursive: true });

  try {
    await writeFile(workflowPath, content, {
      encoding: "utf8",
      flag: "wx",
    });

    return true;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "EEXIST"
    ) {
      return false;
    }

    throw error;
  }
}

/**
 * Installs GitHub Actions CI for an existing React or Angular project.
 *
 * The generated workflow uses frozen dependency installation, runs available
 * quality scripts and requires a build script. Existing workflows are never
 * overwritten.
 */
export async function installCIModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedFramework(context.project.framework);
  assertSupportedPackageManager(context.packageManager);

  const workflowPath = path.join(
    rootPath,
    CI_WORKFLOW_DIRECTORY,
    CI_WORKFLOW_FILENAME,
  );

  // Preserve existing CI configuration without inspecting or replacing it.
  if (await fileExists(workflowPath)) {
    return;
  }

  const packageJson = await readPackageManifest(rootPath);

  assertBuildScript(packageJson);
  await assertLockfile(rootPath, context.packageManager);

  const pnpmVersion =
    context.packageManager === "pnpm"
      ? await resolvePnpmVersion(rootPath, packageJson)
      : undefined;

  const workflow = createWorkflow(context.packageManager, pnpmVersion);

  await createWorkflowIfMissing(rootPath, workflow);
}
