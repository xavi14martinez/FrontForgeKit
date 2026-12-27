/**
 * Provides creation, reading and validation of FrontForgeKit project manifests.
 */

import { access, constants, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  hasDuplicateModules,
  isValidModuleId,
} from "../modules/module-validation.js";

import type { ProjectInfo } from "../project/types.js";
import type { FrontForgeKitManifest } from "./types.js";

/**
 * Defines the filename used to store FrontForgeKit project metadata.
 */
export const MANIFEST_FILENAME = ".frontforgekit.json";

/**
 * Resolves the FrontForgeKit manifest path for a project.
 */
export function getManifestPath(rootPath: string): string {
  return path.join(path.resolve(rootPath), MANIFEST_FILENAME);
}

/**
 * Reads and validates an existing FrontForgeKit manifest.
 */
export async function readManifest(
  rootPath: string,
): Promise<FrontForgeKitManifest | null> {
  const manifestPath = getManifestPath(rootPath);

  if (!(await fileExists(manifestPath))) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("The FrontForgeKit manifest contains invalid JSON.", {
        cause: error,
      });
    }

    throw error;
  }

  if (!isManifest(parsed)) {
    throw new Error("The FrontForgeKit manifest has an unsupported structure.");
  }

  return parsed;
}

/**
 * Creates the initial manifest without overwriting an existing one.
 */
export async function initializeManifest(
  project: ProjectInfo,
): Promise<FrontForgeKitManifest> {
  const manifestPath = getManifestPath(project.rootPath);
  const existingManifest = await readManifest(project.rootPath);

  if (existingManifest) {
    throw new Error("FrontForgeKit is already initialized in this project.");
  }

  const manifest: FrontForgeKitManifest = {
    schemaVersion: 1,
    project: {
      framework: project.framework,
      packageManager: project.packageManager,
    },
    modules: [],
  };

  try {
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, {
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
      throw new Error(
        "A FrontForgeKit manifest already exists in this project.",
        { cause: error },
      );
    }

    throw error;
  }

  return manifest;
}

/**
 * Validates the structure and supported values of a parsed manifest.
 */
function isManifest(value: unknown): value is FrontForgeKitManifest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  const project = candidate.project;

  if (
    candidate.schemaVersion !== 1 ||
    !Array.isArray(candidate.modules) ||
    !candidate.modules.every(
      (module) => typeof module === "string" && isValidModuleId(module),
    ) ||
    hasDuplicateModules(candidate.modules) ||
    typeof project !== "object" ||
    project === null ||
    Array.isArray(project)
  ) {
    return false;
  }

  const projectData = project as Record<string, unknown>;

  return (
    isFramework(projectData.framework) &&
    isPackageManager(projectData.packageManager)
  );
}

/**
 * Checks whether a framework value is supported by the manifest schema.
 */
function isFramework(value: unknown): boolean {
  return ["react", "angular", "unknown"].includes(String(value));
}

/**
 * Checks whether a package manager value is supported by the manifest schema.
 */
function isPackageManager(value: unknown): boolean {
  return ["pnpm", "npm", "yarn", "bun", "unknown"].includes(String(value));
}

/**
 * Checks whether a filesystem path exists.
 */
async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}
