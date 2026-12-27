import { describe, expect, it } from "vitest";

import { diagnoseProject } from "./diagnose-project.js";

import type { ProjectInfo } from "../project/types.js";

const baseProject: ProjectInfo = {
  rootPath: "/example",
  packageJsonPath: "/example/package.json",
  packageName: "example-app",
  framework: "react",
  packageManager: "pnpm",
  hasTypeScript: true,
};

describe("diagnoseProject", () => {
  it("reports a healthy project", () => {
    expect(diagnoseProject(baseProject)).toEqual([
      {
        severity: "info",
        message: "No project foundation issues were detected.",
      },
    ]);
  });

  it("reports an unidentified framework", () => {
    const diagnostics = diagnoseProject({
      ...baseProject,
      framework: "unknown",
    });

    expect(diagnostics).toContainEqual({
      severity: "warning",
      message: "The frontend framework could not be identified.",
    });
  });

  it("reports an unidentified package manager", () => {
    const diagnostics = diagnoseProject({
      ...baseProject,
      packageManager: "unknown",
    });

    expect(diagnostics).toContainEqual({
      severity: "warning",
      message: "The package manager could not be identified.",
    });
  });

  it("reports missing TypeScript configuration", () => {
    const diagnostics = diagnoseProject({
      ...baseProject,
      hasTypeScript: false,
    });

    expect(diagnostics).toContainEqual({
      severity: "info",
      message: "No root tsconfig.json file was detected.",
    });
  });
});
