import type { PackageJson, ProjectFramework } from "./types.js";

/**
 * Identifies the frontend framework from declared dependencies.
 */
export function detectFramework(packageJson: PackageJson): ProjectFramework {
  const dependencies = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };

  const hasAngular = "@angular/core" in dependencies;
  const hasReact = "react" in dependencies;

  if (hasAngular && hasReact) {
    return "unknown";
  }

  if (hasAngular) {
    return "angular";
  }

  if (hasReact) {
    return "react";
  }

  return "unknown";
}
