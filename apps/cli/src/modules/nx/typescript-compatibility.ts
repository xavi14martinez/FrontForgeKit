/**
 * Validates the installed TypeScript version against the Nx peer dependency
 * requirements.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

interface PackageJson {
  version?: unknown;
}

/**
 * Reads and validates the installed TypeScript package version.
 */
export async function readTypeScriptVersion(rootPath: string): Promise<string> {
  const packageJsonPath = path.join(
    rootPath,
    "node_modules",
    "typescript",
    "package.json",
  );

  let content: string;

  try {
    content = await readFile(packageJsonPath, "utf8");
  } catch (error) {
    throw new Error(
      "TypeScript must be installed before adding Nx. Install the project dependencies and try again.",
      { cause: error },
    );
  }

  let packageJson: PackageJson;

  try {
    packageJson = JSON.parse(content) as PackageJson;
  } catch (error) {
    throw new Error(
      `The installed TypeScript package contains invalid JSON: "${packageJsonPath}".`,
      { cause: error },
    );
  }

  if (typeof packageJson.version !== "string") {
    throw new Error(
      "The installed TypeScript package does not declare a valid version.",
    );
  }

  return packageJson.version;
}

/**
 * Determines whether a stable TypeScript version satisfies Nx 24.2.1.
 *
 * Supported ranges:
 * - ^5.9.0
 * - ^6.0.0
 */
export function isNxTypeScriptVersionSupported(version: string): boolean {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)$/);

  if (!match) {
    return false;
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);

  return (major === 5 && minor >= 9) || major === 6;
}

/**
 * Ensures that the installed TypeScript version satisfies Nx requirements.
 */
export async function assertNxTypeScriptCompatibility(
  rootPath: string,
): Promise<void> {
  const version = await readTypeScriptVersion(rootPath);

  if (!isNxTypeScriptVersionSupported(version)) {
    throw new Error(
      [
        `Nx 24.2.1 does not support the installed TypeScript version ${version}.`,
        "Supported TypeScript versions are ^5.9.0 and ^6.0.0.",
        "Update TypeScript to a compatible version before installing Nx.",
        "FrontForgeKit will not modify your TypeScript dependencies automatically.",
      ].join("\n"),
    );
  }
}
