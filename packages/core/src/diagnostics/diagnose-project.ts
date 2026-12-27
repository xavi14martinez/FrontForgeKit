import type { ProjectInfo } from "../project/types.js";

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface Diagnostic {
  severity: DiagnosticSeverity;
  message: string;
}

/**
 * Evaluates whether a detected project has the foundations expected
 * by FrontForgeKit.
 */
export function diagnoseProject(project: ProjectInfo): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  if (project.framework === "unknown") {
    diagnostics.push({
      severity: "warning",
      message: "The frontend framework could not be identified.",
    });
  }

  if (project.packageManager === "unknown") {
    diagnostics.push({
      severity: "warning",
      message: "The package manager could not be identified.",
    });
  }

  if (!project.hasTypeScript) {
    diagnostics.push({
      severity: "info",
      message: "No root tsconfig.json file was detected.",
    });
  }

  if (diagnostics.length === 0) {
    diagnostics.push({
      severity: "info",
      message: "No project foundation issues were detected.",
    });
  }

  return diagnostics;
}
