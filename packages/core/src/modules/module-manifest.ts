/**
 * Provides safe operations for managing installed modules in a project manifest.
 */

import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";

import { getManifestPath, readManifest } from "../manifest/manifest.js";
import { MODULE_ID_PATTERN } from "./types.js";

import type { FrontForgeKitManifest } from "../manifest/types.js";
import type { ModuleRegistrationResult } from "./types.js";

/**
 * Registers a module in an initialized project manifest.
 *
 * The manifest is written to a temporary file and atomically replaced to avoid
 * leaving partially written JSON if the process is interrupted.
 */
export async function registerManifestModule(
  rootPath: string,
  moduleId: string,
): Promise<ModuleRegistrationResult> {
  if (!MODULE_ID_PATTERN.test(moduleId)) {
    throw new Error(`Invalid module identifier "${moduleId}".`);
  }

  const manifest = await readManifest(rootPath);

  if (!manifest) {
    throw new Error(
      'FrontForgeKit is not initialized in this project. Run "ffk init" first.',
    );
  }

  if (manifest.modules.includes(moduleId)) {
    return "already-installed";
  }

  const updatedManifest: FrontForgeKitManifest = {
    ...manifest,
    modules: [...manifest.modules, moduleId],
  };

  await writeManifestAtomically(getManifestPath(rootPath), updatedManifest);

  return "added";
}

/**
 * Removes a module identifier from the project manifest.
 *
 * This operation only updates FrontForgeKit metadata. It does not uninstall
 * dependencies or reverse changes made by a module installer.
 */
export async function unregisterManifestModule(
  rootPath: string,
  moduleId: string,
): Promise<boolean> {
  if (!MODULE_ID_PATTERN.test(moduleId)) {
    throw new Error(`Invalid module identifier "${moduleId}".`);
  }

  const manifest = await readManifest(rootPath);

  if (!manifest) {
    throw new Error(
      'FrontForgeKit is not initialized in this project. Run "ffk init" first.',
    );
  }

  if (!manifest.modules.includes(moduleId)) {
    return false;
  }

  const updatedManifest: FrontForgeKitManifest = {
    ...manifest,
    modules: manifest.modules.filter((installedId) => installedId !== moduleId),
  };

  await writeManifestAtomically(getManifestPath(rootPath), updatedManifest);

  return true;
}

/**
 * Replaces a manifest using a temporary file in the same directory.
 */
async function writeManifestAtomically(
  manifestPath: string,
  manifest: FrontForgeKitManifest,
): Promise<void> {
  const temporaryPath = `${manifestPath}.${randomUUID()}.tmp`;
  const content = `${JSON.stringify(manifest, null, 2)}\n`;

  try {
    await writeFile(temporaryPath, content, {
      encoding: "utf8",
      flag: "wx",
    });

    await rename(temporaryPath, manifestPath);
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => undefined);

    throw new Error("Failed to update the FrontForgeKit manifest.", {
      cause: error,
    });
  }
}
