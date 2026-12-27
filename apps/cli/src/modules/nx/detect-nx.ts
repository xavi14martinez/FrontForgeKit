/**
 * Detects existing Nx dependencies and workspace configuration.
 */

import { access, readFile } from "node:fs/promises";
import path from "node:path";

import { NX_CONFIGURATION_FILENAME, NX_PACKAGE_NAME } from "./constants.js";

/**
 * Describes the Nx-related files and dependencies found in a project.
 */
export interface NxInstallation {
  hasNxDependency: boolean;
  hasNxConfiguration: boolean;
  isNxInstalled: boolean;
}

/**
 * Checks whether a parsed JSON value is a non-null object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks whether Nx is declared in any supported dependency section.
 */
function hasNxDependency(packageJson: Record<string, unknown>): boolean {
  const dependencySections = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  return dependencySections.some((section) => {
    const dependencies = packageJson[section];

    return (
      isRecord(dependencies) &&
      typeof dependencies[NX_PACKAGE_NAME] === "string"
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
 * Detects Nx in the project rooted at the supplied directory.
 */
export async function detectNxInstallation(
  rootPath: string,
): Promise<NxInstallation> {
  const packageJsonPath = path.join(path.resolve(rootPath), "package.json");
  const packageJsonContent = await readFile(packageJsonPath, "utf8");
  const parsedPackageJson: unknown = JSON.parse(packageJsonContent);

  if (!isRecord(parsedPackageJson)) {
    throw new Error("The project package.json must contain a JSON object.");
  }

  const hasDependency = hasNxDependency(parsedPackageJson);
  const hasConfiguration = await fileExists(
    path.join(rootPath, NX_CONFIGURATION_FILENAME),
  );

  return {
    hasNxDependency: hasDependency,
    hasNxConfiguration: hasConfiguration,
    isNxInstalled: hasDependency || hasConfiguration,
  };
}
