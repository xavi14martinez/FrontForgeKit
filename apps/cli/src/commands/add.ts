/**
 * Implements the module discovery and installation command.
 */

import { cancel, isCancel, log, select } from "@clack/prompts";
import {
  detectProject,
  readManifest,
  registerManifestModule,
} from "@frontforgekit/core";
import { Command } from "commander";
import process from "node:process";

import {
  checkModuleCompatibility,
  findModule,
  getAvailableModules,
} from "../modules/detection.js";
import { MODULE_REGISTRY } from "../modules/registry.js";

import type { ModuleDefinition } from "../modules/types.js";

/**
 * Defines the options accepted by the add command.
 */
interface AddCommandOptions {
  list?: boolean;
}

/**
 * Registers the module installation command.
 */
export function registerAddCommand(program: Command): void {
  program
    .command("add")
    .description("Add a module to the current project")
    .argument("[module-id]", "Identifier of the module to install")
    .option("-l, --list", "List available modules")
    .action(
      async (moduleId: string | undefined, options: AddCommandOptions) => {
        try {
          await runAddWorkflow(moduleId, options);
        } catch (error) {
          reportError(error);
        }
      },
    );
}

/**
 * Runs module discovery, compatibility checks and installation.
 */
async function runAddWorkflow(
  suppliedModuleId: string | undefined,
  options: AddCommandOptions,
): Promise<void> {
  if (options.list) {
    displayModuleRegistry();
    return;
  }

  const project = await detectProject({
    rootPath: process.cwd(),
  });

  const manifest = await readManifest(project.rootPath);

  if (!manifest) {
    throw new Error(
      'FrontForgeKit is not initialized in this project. Run "ffk init" first.',
    );
  }

  const module = await resolveModule(
    suppliedModuleId,
    project,
    manifest.modules,
  );

  if (!module) {
    return;
  }

  const compatibility = checkModuleCompatibility(module, project);

  if (!compatibility.compatible) {
    throw new Error(compatibility.reason ?? "The module is not compatible.");
  }

  if (manifest.modules.includes(module.id)) {
    throw new Error(`The "${module.id}" module is already installed.`);
  }

  log.step(`Installing ${module.name}...`);

  await module.install({
    project,
    packageManager: project.packageManager,
  });

  await registerManifestModule(project.rootPath, module.id);

  log.success(`${module.name} has been added successfully.`);
}

/**
 * Resolves a requested module or prompts the user to select one.
 */
async function resolveModule(
  suppliedModuleId: string | undefined,
  project: Awaited<ReturnType<typeof detectProject>>,
  installedModuleIds: readonly string[],
): Promise<ModuleDefinition | null> {
  if (suppliedModuleId !== undefined) {
    const module = findModule(suppliedModuleId, MODULE_REGISTRY);

    if (!module) {
      throw new Error(
        `Unknown module "${suppliedModuleId}". Run "ffk add --list" to see available modules.`,
      );
    }

    if (installedModuleIds.includes(module.id)) {
      throw new Error(`The "${module.id}" module is already installed.`);
    }

    const compatibility = checkModuleCompatibility(module, project);

    if (!compatibility.compatible) {
      throw new Error(compatibility.reason ?? "The module is not compatible.");
    }

    return module;
  }

  const availableModules = getAvailableModules(
    project,
    {
      schemaVersion: 1,
      project: {
        framework: project.framework,
        packageManager: project.packageManager,
      },
      modules: [...installedModuleIds],
    },
    MODULE_REGISTRY,
  );

  if (availableModules.length === 0) {
    log.info("No compatible modules are currently available.");
    return null;
  }

  const answer = await select({
    message: "Which module do you want to add?",
    options: availableModules.map((module) => ({
      value: module.id,
      label: module.name,
      hint: module.description,
    })),
  });

  if (isCancel(answer)) {
    cancel("Module installation cancelled.");
    return null;
  }

  return findModule(answer, availableModules) ?? null;
}

/**
 * Displays the registered modules and their descriptions.
 */
function displayModuleRegistry(): void {
  console.log("\nFrontForgeKit modules\n");

  if (MODULE_REGISTRY.length === 0) {
    console.log("No modules have been released yet.\n");
    return;
  }

  for (const module of MODULE_REGISTRY) {
    console.log(`  ${module.id} — ${module.name}`);
    console.log(`    ${module.description}`);
    console.log(`    Frameworks: ${module.frameworks.join(", ")}`);
    console.log("");
  }
}

/**
 * Reports command failures without hiding the original error.
 */
function reportError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nFrontForgeKit: ${message}\n`);
  process.exitCode = 1;
}
