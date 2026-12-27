/**
 * Defines the official scaffolding commands supported by FrontForgeKit.
 */

export type ScaffoldFramework = "react" | "angular";

export type ScaffoldPackageManager = "pnpm" | "npm";

export type ScaffoldWorkingDirectory = "parent" | "project";

/**
 * Represents one external command in the scaffolding workflow.
 */
export interface ScaffoldCommand {
  label: string;
  executable: string;
  args: string[];
  workingDirectory: ScaffoldWorkingDirectory;
}

/**
 * Validates project names against a conservative npm-compatible convention.
 */
export function isValidProjectName(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/**
 * Returns a human-readable validation error for an invalid project name.
 */
export function getProjectNameError(value: string): string | undefined {
  if (!value.trim()) {
    return "Project name is required.";
  }

  if (!isValidProjectName(value)) {
    return "Use lowercase letters, numbers and hyphens. The name must start and end with a letter or number.";
  }

  return undefined;
}

/**
 * Builds the official scaffolding and dependency installation commands.
 *
 * The official tools are resolved through their stable latest distribution tags.
 * Commands are executed without shell interpolation.
 */
export function createScaffoldPlan(
  framework: ScaffoldFramework,
  projectName: string,
  packageManager: ScaffoldPackageManager,
): ScaffoldCommand[] {
  const runner = packageManager === "pnpm" ? "pnpm" : "npx";
  const runnerArgs = packageManager === "pnpm" ? ["dlx"] : ["--yes"];

  const installCommand: ScaffoldCommand = {
    label: `Installing dependencies with ${packageManager}...`,
    executable: packageManager,
    args: ["install"],
    workingDirectory: "project",
  };

  if (framework === "react") {
    return [
      {
        label: "Creating the React + Vite + TypeScript project...",
        executable: runner,
        args: [
          ...runnerArgs,
          "create-vite@latest",
          projectName,
          "--template",
          "react-ts",
          "--no-interactive",
          "--no-immediate",
        ],
        workingDirectory: "parent",
      },
      installCommand,
    ];
  }

  return [
    {
      label: "Creating the Angular + TypeScript project...",
      executable: runner,
      args: [
        ...runnerArgs,
        "@angular/cli@latest",
        "new",
        projectName,
        "--defaults",
        "--skip-git",
        "--skip-install",
        "--package-manager",
        packageManager,
      ],
      workingDirectory: "parent",
    },
    installCommand,
  ];
}
