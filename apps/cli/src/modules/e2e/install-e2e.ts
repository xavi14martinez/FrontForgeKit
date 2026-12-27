/**
 * Installs Playwright end-to-end testing support without replacing existing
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
  ANGULAR_E2E_SERVER,
  DEFAULT_PLAYWRIGHT_CONFIGURATION,
  E2E_EXAMPLE_TEST_FILE,
  MINIMUM_NODE_VERSION,
  PLAYWRIGHT_CONFIGURATION_FILES,
  PLAYWRIGHT_PACKAGE_NAME,
  PLAYWRIGHT_VERSION,
  REACT_E2E_SERVER,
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
 * Reads and validates a JSON object from disk.
 */
async function readJsonObject(filePath: string): Promise<JsonObject> {
  return parseJsonObject(await readFile(filePath, "utf8"), filePath);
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
 * Validates the minimum Node.js runtime required by Playwright.
 */
function assertNodeCompatibility(): void {
  const currentVersion = process.versions.node;

  if (!isVersionAtLeast(currentVersion, MINIMUM_NODE_VERSION)) {
    throw new Error(
      `Playwright requires Node.js ${MINIMUM_NODE_VERSION} or newer. The current version is ${currentVersion}.`,
    );
  }
}

/**
 * Resolves the supported framework and validates its project configuration.
 */
async function resolveSupportedFramework(
  context: ModuleInstallContext,
  packageJson: JsonObject,
): Promise<SupportedFramework> {
  const framework = context.project.framework;

  if (framework === "react") {
    if (
      !hasDependency(packageJson, "react") ||
      !hasDependency(packageJson, "react-dom")
    ) {
      throw new Error(
        "The React E2E module requires both react and react-dom to be declared in package.json.",
      );
    }

    if (!hasDependency(packageJson, "vite")) {
      throw new Error(
        "The React E2E module requires Vite to be declared in package.json.",
      );
    }

    return "react";
  }

  if (framework === "angular") {
    const angularConfigurationPath = path.join(
      context.project.rootPath,
      "angular.json",
    );

    if (!(await fileExists(angularConfigurationPath))) {
      throw new Error(
        "No angular.json file was found. The E2E module requires an Angular CLI workspace.",
      );
    }

    const angularConfiguration = await readJsonObject(angularConfigurationPath);

    if (!isRecord(angularConfiguration.projects)) {
      throw new Error(
        `The file "${angularConfigurationPath}" must contain a valid "projects" object.`,
      );
    }

    if (!hasDependency(packageJson, "@angular/cli")) {
      throw new Error(
        'The Angular E2E module requires "@angular/cli" to be declared in package.json.',
      );
    }

    return "angular";
  }

  throw new Error(
    `The E2E module does not support the "${framework}" framework.`,
  );
}

/**
 * Resolves the development server command for the selected framework.
 */
function getDevelopmentServer(
  framework: SupportedFramework,
  packageManager: SupportedPackageManager,
): { command: string; url: string } {
  const server = framework === "react" ? REACT_E2E_SERVER : ANGULAR_E2E_SERVER;

  const executable = framework === "react" ? "vite" : "ng";
  const argumentsList =
    framework === "react"
      ? ["--host", server.host, "--port", String(server.port), "--strictPort"]
      : ["serve", "--host", server.host, "--port", String(server.port)];

  const commandPrefix = packageManager === "pnpm" ? "pnpm exec" : "npm exec --";

  return {
    command: `${commandPrefix} ${executable} ${argumentsList.join(" ")}`,
    url: server.url,
  };
}

/**
 * Creates the default Playwright configuration for the detected framework.
 */
function createPlaywrightConfiguration(
  framework: SupportedFramework,
  packageManager: SupportedPackageManager,
): string {
  const server = getDevelopmentServer(framework, packageManager);

  return [
    'import { defineConfig, devices } from "@playwright/test";',
    'import process from "node:process";',
    "",
    "export default defineConfig({",
    '  testDir: "./e2e",',
    "  fullyParallel: true,",
    "  forbidOnly: Boolean(process.env.CI),",
    "  retries: process.env.CI ? 2 : 0,",
    '  reporter: "html",',
    "  use: {",
    `    baseURL: "${server.url}",`,
    '    trace: "on-first-retry",',
    '    screenshot: "only-on-failure",',
    "  },",
    "  projects: [",
    "    {",
    '      name: "chromium",',
    '      use: { ...devices["Desktop Chrome"] },',
    "    },",
    "  ],",
    "  webServer: {",
    `    command: "${server.command}",`,
    `    url: "${server.url}",`,
    "    reuseExistingServer: !process.env.CI,",
    "    timeout: 120_000,",
    "  },",
    "});",
    "",
  ].join("\n");
}

/**
 * Creates a smoke test that verifies the application is available.
 */
function createExampleTest(): string {
  return [
    'import { expect, test } from "@playwright/test";',
    "",
    "/**",
    " * Verifies that the application responds successfully in a real browser.",
    " */",
    'test("application is available in a browser", async ({ page }) => {',
    '  const response = await page.goto("/");',
    "",
    "  expect(response?.ok()).toBe(true);",
    '  await expect(page.locator("body")).toBeVisible();',
    "});",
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
  await mkdir(path.dirname(filePath), { recursive: true });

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
 * Finds an existing Playwright configuration without replacing it.
 */
async function findPlaywrightConfiguration(
  rootPath: string,
): Promise<string | undefined> {
  for (const filename of PLAYWRIGHT_CONFIGURATION_FILES) {
    const filePath = path.join(rootPath, filename);

    if (await fileExists(filePath)) {
      return filePath;
    }
  }

  return undefined;
}

/**
 * Installs the pinned Playwright dependency using the selected package manager.
 */
async function installPlaywrightDependency(
  context: ModuleInstallContext,
): Promise<void> {
  const dependency = `${PLAYWRIGHT_PACKAGE_NAME}@${PLAYWRIGHT_VERSION}`;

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
 * Validates the selected package manager.
 */
function assertSupportedPackageManager(
  packageManager: string,
): asserts packageManager is SupportedPackageManager {
  if (packageManager !== "pnpm" && packageManager !== "npm") {
    throw new Error(
      `The "${packageManager}" package manager is not supported by the E2E module.`,
    );
  }
}

/**
 * Installs Playwright and configures browser-based end-to-end testing.
 *
 * Existing Playwright configuration, example tests, dependencies and package
 * scripts are preserved. Browser binaries are installed only when the user
 * explicitly runs the generated e2e:install script.
 */
export async function installE2EModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedPackageManager(context.packageManager);
  assertNodeCompatibility();

  // Validate all existing project configuration before running installations.
  const { packageJson } = await readPackageManifest(rootPath);
  const framework = await resolveSupportedFramework(context, packageJson);
  const existingConfiguration = await findPlaywrightConfiguration(rootPath);

  if (!hasDependency(packageJson, PLAYWRIGHT_PACKAGE_NAME)) {
    await installPlaywrightDependency(context);
  }

  if (!existingConfiguration) {
    await createFileIfMissing(
      path.join(rootPath, DEFAULT_PLAYWRIGHT_CONFIGURATION),
      createPlaywrightConfiguration(framework, context.packageManager),
    );
  }

  await createFileIfMissing(
    path.join(rootPath, E2E_EXAMPLE_TEST_FILE),
    createExampleTest(),
  );

  await ensurePackageScripts(rootPath, {
    e2e: "playwright test",
    "e2e:ui": "playwright test --ui",
    "e2e:headed": "playwright test --headed",
    "e2e:report": "playwright show-report",
    "e2e:install": "playwright install chromium",
  });
}
