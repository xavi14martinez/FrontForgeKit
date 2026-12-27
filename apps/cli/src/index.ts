#!/usr/bin/env node

import { Command } from "commander";

import { registerDoctorCommand } from "./commands/doctor.js";
import { registerInitCommand } from "./commands/init.js";

const program = new Command();

program
  .name("ffk")
  .description("A modular toolkit for production-ready frontend projects.")
  .version("0.1.0");

registerInitCommand(program);
registerDoctorCommand(program);

program.parseAsync(process.argv).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nFrontForgeKit: ${message}\n`);
  process.exitCode = 1;
});
