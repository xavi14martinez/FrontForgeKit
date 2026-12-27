import type { PackageManager, ProjectFramework } from "../project/types.js";

export interface FrontForgeKitManifest {
  schemaVersion: 1;
  project: {
    framework: ProjectFramework;
    packageManager: PackageManager;
  };
  modules: string[];
}
