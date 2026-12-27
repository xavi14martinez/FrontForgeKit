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
