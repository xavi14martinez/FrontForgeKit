import { detectProject, initializeManifest } from "@frontforgekit/core";
import { Command } from "commander";
import process from "node:process";

/**
 * Registers the project initialization command.
 */
export function registerInitCommand(program: Command): void {
  program
    .command("init")
    .description("Initialize FrontForgeKit in the current project")
    .action(async () => {
      try {
        const project = await detectProject({
          rootPath: process.cwd(),
        });

        const manifest = await initializeManifest(project);

        console.log("\nFrontForgeKit initialized successfully.\n");
        console.log(`Project: ${project.packageName ?? "Unnamed project"}`);
        console.log(`Framework: ${manifest.project.framework}`);
        console.log(`Package manager: ${manifest.project.packageManager}`);
        console.log(`Modules: ${manifest.modules.length}\n`);
      } catch (error) {
        reportError(error);
      }
    });
}

function reportError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nFrontForgeKit: ${message}\n`);
  process.exitCode = 1;
}
