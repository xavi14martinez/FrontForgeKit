/**
 * Provides module lookup, compatibility checks and installation detection.
 */

import type { FrontForgeKitManifest, ProjectInfo } from "@frontforgekit/core";

import type { ModuleDefinition } from "./types.js";

/**
 * Describes whether a module can be installed in the detected project.
 */
export interface ModuleCompatibility {
  compatible: boolean;
  reason?: string;
}

/**
 * Checks whether a module supports the detected project configuration.
 */
export function checkModuleCompatibility(
  module: ModuleDefinition,
  project: ProjectInfo,
): ModuleCompatibility {
  if (
    project.framework === "unknown" ||
    !module.frameworks.includes(project.framework)
  ) {
    return {
      compatible: false,
      reason: `The "${module.name}" module does not support the "${project.framework}" framework.`,
    };
  }

  if (
    project.packageManager === "unknown" ||
    !module.packageManagers.includes(project.packageManager)
  ) {
    return {
      compatible: false,
      reason: `The "${module.name}" module does not support the "${project.packageManager}" package manager.`,
    };
  }

  if (module.requiresTypeScript && !project.hasTypeScript) {
    return {
      compatible: false,
      reason: `The "${module.name}" module requires TypeScript.`,
    };
  }

  return { compatible: true };
}

/**
 * Returns modules that are compatible and not already registered.
 */
export function getAvailableModules(
  project: ProjectInfo,
  manifest: FrontForgeKitManifest,
  registry: readonly ModuleDefinition[],
): ModuleDefinition[] {
  return registry.filter((module) => {
    if (manifest.modules.includes(module.id)) {
      return false;
    }

    return checkModuleCompatibility(module, project).compatible;
  });
}

/**
 * Returns registered modules that are present in the project manifest.
 */
export function getInstalledModules(
  manifest: FrontForgeKitManifest,
  registry: readonly ModuleDefinition[],
): ModuleDefinition[] {
  return registry.filter((module) => manifest.modules.includes(module.id));
}

/**
 * Returns module identifiers in the manifest that are not in the registry.
 */
export function getUnknownInstalledModuleIds(
  manifest: FrontForgeKitManifest,
  registry: readonly ModuleDefinition[],
): string[] {
  const knownIds = new Set(registry.map((module) => module.id));

  return manifest.modules.filter((moduleId) => !knownIds.has(moduleId));
}

/**
 * Finds a module by its unique identifier.
 */
export function findModule(
  moduleId: string,
  registry: readonly ModuleDefinition[],
): ModuleDefinition | undefined {
  return registry.find((module) => module.id === moduleId);
}
