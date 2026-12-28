/**
 * FrontForgeKit command-line application entry point.
 *
 * All available commands are registered here to keep the CLI composition
 * separate from individual command implementations.
 */

import { Command } from "commander";

import { registerAddCommand } from "./commands/add.js";
import { registerCreateCommand } from "./commands/create.js";
import { registerDoctorCommand } from "./commands/doctor.js";
import { registerInitCommand } from "./commands/init.js";

/**
 * Receives the package version injected by the production build.
 */
declare const __FRONTFORGEKIT_VERSION__: string;

/**
 * Creates and configures the root Commander application.
 */
function createProgram(): Command {
  const program = new Command();

  program
    .name("ffk")
    .description("A modular toolkit for production-ready frontend projects.")
    .version(__FRONTFORGEKIT_VERSION__);

  registerCreateCommand(program);
  registerInitCommand(program);
  registerDoctorCommand(program);
  registerAddCommand(program);

  return program;
}

/**
 * Starts the CLI and handles unexpected command execution failures.
 */
async function main(): Promise<void> {
  const program = createProgram();

  await program.parseAsync(process.argv);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nFrontForgeKit: ${message}\n`);
  process.exitCode = 1;
});
