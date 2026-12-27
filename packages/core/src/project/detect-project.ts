import { access, constants, readFile } from "node:fs/promises";
import path from "node:path";

import { detectFramework } from "./detect-framework.js";
import { detectPackageManager } from "./detect-package-manager.js";
import type {
  PackageJson,
  ProjectInfo,
  ProjectDetectionOptions,
} from "./types.js";

/**
 * Detects the frontend project located at the supplied directory.
 *
 * The function only reads project files and never modifies them.
 */
export async function detectProject(
  options: ProjectDetectionOptions,
): Promise<ProjectInfo> {
  const rootPath = path.resolve(options.rootPath);
  const packageJsonPath = path.join(rootPath, "package.json");

  if (!(await fileExists(packageJsonPath))) {
    throw new Error(
      `No package.json found in "${rootPath}". Run this command inside a frontend project.`,
    );
  }

  const packageJson = await readPackageJson(packageJsonPath);

  const [packageManager, hasTypeScript] = await Promise.all([
    detectPackageManager(rootPath, packageJson),
    fileExists(path.join(rootPath, "tsconfig.json")),
  ]);

  return {
    rootPath,
    packageJsonPath,
    packageName: packageJson.name ?? null,
    framework: detectFramework(packageJson),
    packageManager,
    hasTypeScript,
  };
}

async function readPackageJson(filePath: string): Promise<PackageJson> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);

    if (!isPackageJson(parsed)) {
      throw new Error("The package.json file has an invalid structure.");
    }

    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("The package.json file contains invalid JSON.", {
        cause: error,
      });
    }

    throw error;
  }
}

function isPackageJson(value: unknown): value is PackageJson {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}
