import { access, constants } from "node:fs/promises";
import path from "node:path";

import type { PackageManager, PackageJson } from "./types.js";

const LOCKFILES: Record<string, PackageManager> = {
  "pnpm-lock.yaml": "pnpm",
  "package-lock.json": "npm",
  "yarn.lock": "yarn",
  "bun.lock": "bun",
  "bun.lockb": "bun",
};

/**
 * Detects the package manager from package.json metadata or lockfiles.
 *
 * Explicit package.json metadata takes precedence over lockfiles.
 */
export async function detectPackageManager(
  rootPath: string,
  packageJson?: PackageJson,
): Promise<PackageManager> {
  const declaredManager = packageJson?.packageManager;

  if (declaredManager) {
    const manager = declaredManager.split("@")[0];

    if (manager && isPackageManager(manager)) {
      return manager;
    }
  }

  for (const [lockfile, manager] of Object.entries(LOCKFILES)) {
    if (await fileExists(path.join(rootPath, lockfile))) {
      return manager;
    }
  }

  return "unknown";
}

function isPackageManager(value: string): value is PackageManager {
  return ["pnpm", "npm", "yarn", "bun"].includes(value);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}
