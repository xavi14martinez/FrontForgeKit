/**
 * Defines the contract implemented by every FrontForgeKit module.
 */

import type {
  PackageManager,
  ProjectFramework,
  ProjectInfo,
} from "@frontforgekit/core";

/**
 * Provides the context required by a module installer.
 */
export interface ModuleInstallContext {
  project: ProjectInfo;
  packageManager: PackageManager;
}

/**
 * Describes a module available in the FrontForgeKit registry.
 */
export interface ModuleDefinition {
  id: string;
  name: string;
  description: string;
  frameworks: readonly ProjectFramework[];
  packageManagers: readonly PackageManager[];
  requiresTypeScript: boolean;
  install: (context: ModuleInstallContext) => Promise<void>;
}
