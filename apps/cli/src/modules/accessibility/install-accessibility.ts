/**
 * Installs automated accessibility auditing with axe-core and Playwright.
 *
 * The installer extends an existing Playwright setup without replacing
 * existing configuration, tests, dependencies or package scripts.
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
import { execa } from "execa";

import {
  ACCESSIBILITY_TEST_FILE,
  ACCESSIBILITY_TEST_TAG,
  AXE_PLAYWRIGHT_PACKAGE_NAME,
  AXE_PLAYWRIGHT_VERSION,
  PLAYWRIGHT_CONFIGURATION_FILES,
  PLAYWRIGHT_PACKAGE_NAME,
  WCAG_TAGS,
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
 * Validates that the project already has a working Playwright installation.
 */
async function assertPlaywrightIsConfigured(
  rootPath: string,
  packageJson: JsonObject,
): Promise<void> {
  if (!hasDependency(packageJson, PLAYWRIGHT_PACKAGE_NAME)) {
    throw new Error(
      'The Accessibility module requires "@playwright/test". Run "ffk add e2e" first.',
    );
  }

  const configuration = await findPlaywrightConfiguration(rootPath);

  if (!configuration) {
    throw new Error(
      "No Playwright configuration was found. Run the E2E module before adding Accessibility.",
    );
  }
}

/**
 * Installs the pinned axe-core integration using the selected package manager.
 */
async function installAxeDependency(
  context: ModuleInstallContext,
): Promise<void> {
  const dependency = `${AXE_PLAYWRIGHT_PACKAGE_NAME}@${AXE_PLAYWRIGHT_VERSION}`;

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
      `The "${packageManager}" package manager is not supported by the Accessibility module.`,
    );
  }
}

/**
 * Generates the default axe-core accessibility audit.
 *
 * The audit targets WCAG 2.0, 2.1 and 2.2 at conformance levels A and AA.
 */
function createAccessibilityTest(): string {
  const tags = JSON.stringify(WCAG_TAGS);

  return [
    'import AxeBuilder from "@axe-core/playwright";',
    'import { expect, test } from "@playwright/test";',
    "",
    "/**",
    " * Runs an automated accessibility audit against the application page.",
    " */",
    `test("${ACCESSIBILITY_TEST_TAG} application complies with configured WCAG rules", async ({ page }) => {`,
    '  await page.goto("/");',
    "",
    "  const accessibilityResults = await new AxeBuilder({ page })",
    `    .withTags(${tags})`,
    "    .analyze();",
    "",
    "  expect(",
    "    accessibilityResults.violations,",
    "    accessibilityResults.violations.map((violation) => {",
    "      const affectedNodes = violation.nodes",
    '        .map((node) => node.target.join(", "))',
    '        .join("\\n");',
    "",
    "      return [",
    '        `[${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help}`,',
    "        violation.helpUrl,",
    "        affectedNodes,",
    '      ].join("\\n");',
    '    }).join("\\n\\n"),',
    "  ).toEqual([]);",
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
 * Installs accessibility auditing for an existing Playwright project.
 *
 * The module requires the E2E module to be installed first. It does not
 * download browser binaries or replace the existing Playwright configuration.
 */
export async function installAccessibilityModule(
  context: ModuleInstallContext,
): Promise<void> {
  const rootPath = path.resolve(context.project.rootPath);

  assertSupportedPackageManager(context.packageManager);

  // Validate the project before installing dependencies or creating files.
  const { packageJson } = await readPackageManifest(rootPath);

  await assertPlaywrightIsConfigured(rootPath, packageJson);

  if (!hasDependency(packageJson, AXE_PLAYWRIGHT_PACKAGE_NAME)) {
    await installAxeDependency(context);
  }

  await createFileIfMissing(
    path.join(rootPath, ACCESSIBILITY_TEST_FILE),
    createAccessibilityTest(),
  );

  await ensurePackageScripts(rootPath, {
    a11y: `playwright test --grep "${ACCESSIBILITY_TEST_TAG}"`,
    "a11y:headed": `playwright test --grep "${ACCESSIBILITY_TEST_TAG}" --headed`,
  });
}
