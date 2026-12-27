import { diagnoseProject, detectProject } from "@frontforgekit/core";
import { Command } from "commander";
import process from "node:process";

/**
 * Registers the project diagnostics command.
 */
export function registerDoctorCommand(program: Command): void {
  program
    .command("doctor")
    .description("Inspect the current frontend project")
    .action(async () => {
      try {
        const project = await detectProject({
          rootPath: process.cwd(),
        });

        const diagnostics = diagnoseProject(project);

        console.log("\nFrontForgeKit project diagnostics\n");
        console.log(`Project: ${project.packageName ?? "Unnamed project"}`);
        console.log(`Framework: ${project.framework}`);
        console.log(`Package manager: ${project.packageManager}`);
        console.log(
          `TypeScript: ${project.hasTypeScript ? "detected" : "not detected"}`,
        );

        console.log("\nDiagnostics:");

        for (const diagnostic of diagnostics) {
          const label = diagnostic.severity.toUpperCase();
          console.log(`  [${label}] ${diagnostic.message}`);
        }

        console.log();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        console.error(`\nFrontForgeKit: ${message}\n`);
        process.exitCode = 1;
      }
    });
}
