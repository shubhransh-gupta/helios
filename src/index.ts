#!/usr/bin/env node

import { Command } from "commander";
import { initCommand, runCommand, logCommand, statusCommand } from "./commands/index.js";

const program = new Command();

program
  .name("helios")
  .description("☀️  Morning automation for healthy GitHub cadence")
  .version("0.1.0");

program
  .command("init")
  .description("Initialize Helios in the current git repo")
  .action(async () => {
    try {
      await initCommand(process.cwd());
    } catch (error) {
      console.error(`❌ ${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("run")
  .description("Morning routine — create today's log and commit if changed")
  .action(async () => {
    try {
      await runCommand(process.cwd());
    } catch (error) {
      console.error(`❌ ${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("log")
  .description("Append a note to today's log and commit")
  .argument("<message>", "What you worked on or learned")
  .action(async (message: string) => {
    try {
      await logCommand(process.cwd(), message);
    } catch (error) {
      console.error(`❌ ${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("status")
  .description("Show today's Helios status")
  .action(async () => {
    try {
      await statusCommand(process.cwd());
    } catch (error) {
      console.error(`❌ ${(error as Error).message}`);
      process.exit(1);
    }
  });

program.parse();
