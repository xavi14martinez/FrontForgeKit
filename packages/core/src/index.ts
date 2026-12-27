/**
 * Public API for FrontForgeKit core utilities.
 */

export { diagnoseProject } from "./diagnostics/diagnose-project.js";

export type {
  Diagnostic,
  DiagnosticSeverity,
} from "./diagnostics/diagnose-project.js";

export {
  getManifestPath,
  initializeManifest,
  readManifest,
  MANIFEST_FILENAME,
} from "./manifest/manifest.js";

export type { FrontForgeKitManifest } from "./manifest/types.js";

export {
  registerManifestModule,
  unregisterManifestModule,
} from "./modules/module-manifest.js";

export type { ModuleRegistrationResult } from "./modules/types.js";

export {
  getModuleIdError,
  hasDuplicateModules,
  isValidModuleId,
} from "./modules/module-validation.js";

export { detectFramework } from "./project/detect-framework.js";
export { detectPackageManager } from "./project/detect-package-manager.js";
export { detectProject } from "./project/detect-project.js";

export type {
  PackageJson,
  PackageManager,
  ProjectDetectionOptions,
  ProjectFramework,
  ProjectInfo,
} from "./project/types.js";
