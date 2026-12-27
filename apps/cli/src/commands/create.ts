/**
 * Implements the interactive and non-interactive project creation workflow.
 */

import {
  cancel,
  intro,
  isCancel,
  log,
  outro,
  select,
  text,
} from "@clack/prompts";
import { detectProject, initializeManifest } from "@frontforgekit/core";
import { execa } from "execa";
import { lstat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { Command } from "commander";

import {
  createScaffoldPlan,
  getProjectNameError,
} from "../generators/scaffold.js";

import type {
  ScaffoldFramework,
  ScaffoldPackageManager,
} from "../generators/scaffold.js";

/**
 * Defines the options accepted by the create command.
 */
interface CreateCommandOptions {
  framework?: string;
  packageManager?: string;
}

/**
 * Registers the project creation command.
 */
export function registerCreateCommand(program: Command): void {
  program
    .command("create")
    .description("Create a new frontend project")
    .argument("[project-name]", "Name of the project to create")
    .option("-f, --framework <framework>", "Framework: react or angular")
    .option("-p, --package-manager <manager>", "Package manager: pnpm or npm")
    .action(
      async (
        projectName: string | undefined,
        options: CreateCommandOptions,
      ) => {
        try {
          await runCreateWorkflow(projectName, options);
        } catch (error) {
          reportError(error);
        }
      },
    );
}

/**
 * Runs the complete interactive or non-interactive creation workflow.
 */
async function runCreateWorkflow(
  suppliedProjectName: string | undefined,
  options: CreateCommandOptions,
): Promise<void> {
  intro("FrontForgeKit · Create project");

  const projectName = suppliedProjectName ?? (await promptForProjectName());

  if (projectName === null) {
    return;
  }

  const projectNameError = getProjectNameError(projectName);

  if (projectNameError) {
    throw new Error(projectNameError);
  }

  const framework = await resolveFramework(options.framework);

  if (framework === null) {
    return;
  }

  const packageManager = await resolvePackageManager(options.packageManager);

  if (packageManager === null) {
    return;
  }

  const workingDirectory = process.cwd();
  const targetPath = path.resolve(workingDirectory, projectName);

  await ensureTargetDoesNotExist(targetPath);

  const plan = createScaffoldPlan(framework, projectName, packageManager);

  for (const step of plan) {
    log.step(step.label);

    const commandDirectory =
      step.workingDirectory === "project" ? targetPath : workingDirectory;

    await execa(step.executable, step.args, {
      cwd: commandDirectory,
      stdio: "inherit",
    });
  }

  log.step("Inspecting the generated project...");

  const project = await detectProject({
    rootPath: targetPath,
  });

  if (project.framework !== framework) {
    throw new Error(
      `The generated project framework does not match the requested framework. Expected "${framework}", received "${project.framework}".`,
    );
  }

  await initializeManifest(project);

  outro(`Project "${projectName}" created successfully.`);

  console.log("");
  console.log(`  cd ${projectName}`);
  console.log(
    `  ${packageManager} run ${framework === "react" ? "dev" : "start"}`,
  );
  console.log("");
}

/**
 * Prompts for a project name when one was not supplied as an argument.
 */
async function promptForProjectName(): Promise<string | null> {
  const answer = await text({
    message: "What is the name of your project?",
    placeholder: "my-awesome-app",
    validate: (value) => {
      if (value === undefined) {
        return "Project name is required.";
      }

      return getProjectNameError(value);
    },
  });

  if (isCancel(answer)) {
    cancel("Project creation cancelled.");
    return null;
  }

  return answer;
}

/**
 * Resolves the selected framework or asks the user to choose one.
 */
async function resolveFramework(
  suppliedFramework: string | undefined,
): Promise<ScaffoldFramework | null> {
  if (suppliedFramework !== undefined) {
    if (suppliedFramework === "react" || suppliedFramework === "angular") {
      return suppliedFramework;
    }

    throw new Error(
      `Unsupported framework "${suppliedFramework}". Choose "react" or "angular".`,
    );
  }

  const answer = await select({
    message: "Which frontend framework do you want to use?",
    options: [
      {
        value: "react",
        label: "React",
        hint: "Vite + TypeScript",
      },
      {
        value: "angular",
        label: "Angular",
        hint: "Angular CLI + TypeScript",
      },
    ],
  });

  if (isCancel(answer)) {
    cancel("Project creation cancelled.");
    return null;
  }

  return answer;
}

/**
 * Resolves the selected package manager or asks the user to choose one.
 */
async function resolvePackageManager(
  suppliedPackageManager: string | undefined,
): Promise<ScaffoldPackageManager | null> {
  if (suppliedPackageManager !== undefined) {
    if (suppliedPackageManager === "pnpm" || suppliedPackageManager === "npm") {
      return suppliedPackageManager;
    }

    throw new Error(
      `Unsupported package manager "${suppliedPackageManager}". Choose "pnpm" or "npm".`,
    );
  }

  const answer = await select({
    message: "Which package manager do you want to use?",
    options: [
      {
        value: "pnpm",
        label: "pnpm",
        hint: "Recommended",
      },
      {
        value: "npm",
        label: "npm",
      },
    ],
  });

  if (isCancel(answer)) {
    cancel("Project creation cancelled.");
    return null;
  }

  return answer;
}

/**
 * Prevents scaffolding tools from overwriting an existing directory.
 */
async function ensureTargetDoesNotExist(targetPath: string): Promise<void> {
  try {
    await lstat(targetPath);

    throw new Error(
      `The destination "${targetPath}" already exists. Choose another project name.`,
    );
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return;
    }

    throw error;
  }
}

/**
 * Checks whether an unknown error is a Node.js filesystem error.
 */
function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

/**
 * Reports command failures without hiding the original error.
 */
function reportError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nFrontForgeKit: ${message}\n`);
  process.exitCode = 1;
}
