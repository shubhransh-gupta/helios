#!/usr/bin/env node

import { Command } from "commander";
import {
  initCommand,
  runCommand,
  logCommand,
  statusCommand,
  digestCommand,
} from "./commands/index.js";

const program = new Command();

program
  .name("helios")
  .description("☀️  Morning automation for healthy GitHub cadence")
  .version("1.0.1");

program
  .command("init")
  .description("Initialize Helios in the current git repo")
  .option("--pr", "Scaffold the PR-based auto-merge workflow instead of direct-push")
  .option("--repo <owner/repo>", "GitHub repo slug for the Helios Action (auto-detected from fork if cloned)")
  .action(async (opts: { pr?: boolean; repo?: string }) => {
    try {
      await initCommand(process.cwd(), { pr: opts.pr, repo: opts.repo });
    } catch (error) {
      console.error(`❌ ${(error as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("run")
  .description("Morning routine — create today's log and commit if changed")
  .option("--digest", "Fetch trending tech news and add it to today's log")
  .option("--topics <topics>", "Comma-separated topics for the tech digest (e.g. ios,swift,ai)")
  .option("--max-items <n>", "Maximum number of trending stories to include", (v) => parseInt(v, 10))
  .option("--branch <name>", "Create/switch to this branch before committing")
  .option("--pr-summary-out <file>", "Write formatted digest summary to a file (for PR bodies)")
  .action(
    async (opts: {
      digest?: boolean;
      topics?: string;
      maxItems?: number;
      branch?: string;
      prSummaryOut?: string;
    }) => {
      try {
        await runCommand(process.cwd(), {
          digest: opts.digest,
          topics: opts.topics
            ? opts.topics
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
          maxItems: Number.isFinite(opts.maxItems) ? opts.maxItems : undefined,
          branch: opts.branch,
          prSummaryOut: opts.prSummaryOut,
        });
      } catch (error) {
        console.error(`❌ ${(error as Error).message}`);
        process.exit(1);
      }
    },
  );

program
  .command("digest")
  .description("Fetch trending tech stories & repositories")
  .option("--topics <topics>", "Comma-separated topics (e.g. ios,swift,ai)")
  .option("--max-items <n>", "Maximum number of trending stories", (v) => parseInt(v, 10))
  .option("--write", "Write the digest into today's log file")
  .action(async (opts: { topics?: string; maxItems?: number; write?: boolean }) => {
    try {
      await digestCommand(process.cwd(), {
        topics: opts.topics
          ? opts.topics
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
        maxItems: Number.isFinite(opts.maxItems) ? opts.maxItems : undefined,
        write: opts.write,
      });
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
