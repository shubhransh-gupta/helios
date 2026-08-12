import { access, readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadConfig,
  writeDefaultConfig,
  formatCommitMessage,
  stagePathspec,
} from "../lib/config.js";
import {
  isGitRepo,
  hasChanges,
  commitPaths,
  push,
  runShell,
  getCurrentBranch,
} from "../lib/git.js";
import { createTodayLog, appendToTodayLog } from "../lib/log.js";

function info(msg: string): void {
  console.log(`☀️  ${msg}`);
}

function warn(msg: string): void {
  console.warn(`⚠️  ${msg}`);
}

export async function initCommand(cwd: string): Promise<void> {
  if (!(await isGitRepo(cwd))) {
    throw new Error("Not a git repository. Run `git init` first.");
  }

  const configPath = join(cwd, "helios.config.yaml");
  try {
    await access(configPath);
    warn("helios.config.yaml already exists — skipping.");
  } catch {
    await writeDefaultConfig(cwd);
    info("Created helios.config.yaml");
  }

  const config = await loadConfig(cwd);
  const logsDir = join(cwd, config.logs_dir);
  await mkdir(logsDir, { recursive: true });

  const gitkeep = join(logsDir, ".gitkeep");
  try {
    await access(gitkeep);
  } catch {
    await writeFile(gitkeep, "", "utf-8");
  }

  await ensureGitignore(cwd);

  const workflowDir = join(cwd, ".github", "workflows");
  await mkdir(workflowDir, { recursive: true });
  const workflowSrc = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../templates/helios-daily.yml",
  );
  const workflowDest = join(workflowDir, "helios-daily.yml");
  try {
    await access(workflowDest);
    warn(".github/workflows/helios-daily.yml already exists — skipping.");
  } catch {
    const workflow = await readFile(workflowSrc, "utf-8");
    await writeFile(workflowDest, workflow, "utf-8");
    info("Added .github/workflows/helios-daily.yml");
  }

  info("Helios initialized! Edit helios.config.yaml, then run `helios run`.");
  info(
    "Commit the setup first: git add .gitignore helios.config.yaml .github logs && git commit -m 'chore: set up Helios'",
  );
}

const GITIGNORE_ENTRIES = ["node_modules/", "dist/", ".DS_Store"];

async function ensureGitignore(cwd: string): Promise<void> {
  const gitignorePath = join(cwd, ".gitignore");

  let existing = "";
  try {
    existing = await readFile(gitignorePath, "utf-8");
  } catch {
    // No .gitignore yet; one will be created below.
  }

  const present = new Set(existing.split("\n").map((line) => line.trim()));
  const missing = GITIGNORE_ENTRIES.filter((entry) => !present.has(entry));

  if (missing.length === 0) {
    return;
  }

  const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  await writeFile(
    gitignorePath,
    `${existing}${prefix}${missing.join("\n")}\n`,
    "utf-8",
  );
  info(`Added to .gitignore: ${missing.join(", ")}`);
}

export async function runCommand(cwd: string): Promise<void> {
  const config = await loadConfig(cwd);

  if (!(await isGitRepo(cwd))) {
    throw new Error("Not a git repository.");
  }

  const branch = await getCurrentBranch(cwd);
  if (branch && branch !== config.branch) {
    warn(`On branch '${branch}', config expects '${config.branch}'.`);
  } else if (!branch) {
    info("No commits yet — this will be the initial commit.");
  }

  if (config.pre_hooks?.length) {
    for (const hook of config.pre_hooks) {
      info(`Running pre-hook: ${hook}`);
      await runShell(hook, cwd);
    }
  }

  const { path, created } = await createTodayLog(cwd, config);

  if (created) {
    info(`Created today's log: ${path}`);
  } else {
    info(`Today's log already exists: ${path}`);
  }

  if (config.post_hooks?.length) {
    for (const hook of config.post_hooks) {
      info(`Running post-hook: ${hook}`);
      await runShell(hook, cwd);
    }
  }

  const pathspec = stagePathspec(config);

  if (!(await hasChanges(cwd, pathspec))) {
    info("No changes to commit. You're all caught up!");
    return;
  }

  const date = new Date().toISOString().slice(0, 10);
  const message = formatCommitMessage(config.commit_message, date);
  const committed = await commitPaths(cwd, pathspec, message, config.author);

  if (committed) {
    info(`Committed: ${message}`);
    if (config.auto_push) {
      await push(cwd, config.branch);
      info(`Pushed to origin/${config.branch}`);
    }
  }
}

export async function logCommand(cwd: string, message: string): Promise<void> {
  const config = await loadConfig(cwd);
  const path = await appendToTodayLog(cwd, config, message);
  info(`Updated: ${path}`);

  const date = new Date().toISOString().slice(0, 10);
  const commitMsg = formatCommitMessage(config.commit_message, date);
  const committed = await commitPaths(
    cwd,
    stagePathspec(config),
    commitMsg,
    config.author,
  );

  if (committed) {
    info(`Committed: ${commitMsg}`);

    if (config.auto_push) {
      await push(cwd, config.branch);
      info(`Pushed to origin/${config.branch}`);
    }
  }
}

export async function statusCommand(cwd: string): Promise<void> {
  const config = await loadConfig(cwd);
  const date = new Date().toISOString().slice(0, 10);
  const logPath = join(cwd, config.logs_dir, `${date}.md`);

  info(`Date:     ${date}`);
  info(`Logs dir: ${config.logs_dir}`);
  info(`Branch:   ${config.branch}`);
  info(`Stages:   ${config.stage === "all" ? "whole repo" : config.logs_dir}`);

  try {
    await access(logPath);
    info(`Today's log: ✅ ${logPath}`);
  } catch {
    info(`Today's log: ❌ not created yet`);
  }

  const pending = await hasChanges(cwd, stagePathspec(config));
  info(`Pending for Helios: ${pending ? "yes" : "nothing to commit"}`);
}
