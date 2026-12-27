export type ProjectFramework = "react" | "angular" | "unknown";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun" | "unknown";

export interface ProjectInfo {
  rootPath: string;
  packageJsonPath: string;
  packageName: string | null;
  framework: ProjectFramework;
  packageManager: PackageManager;
  hasTypeScript: boolean;
}

export interface PackageJson {
  name?: string;
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export interface ProjectDetectionOptions {
  rootPath: string;
}
