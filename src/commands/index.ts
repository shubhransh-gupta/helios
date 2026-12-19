import { access, readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadConfig,
  writeDefaultConfig,
  formatCommitMessage,
  appendCoAuthors,
  formatCoAuthorTrailers,
  stagePathspec,
} from "../lib/config.js";
import {
  isGitRepo,
  hasChanges,
  commitPaths,
  push,
  pushBranch,
  createOrCheckoutBranch,
  runShell,
  getCurrentBranch,
} from "../lib/git.js";
import {
  createTodayLog,
  appendToTodayLog,
  populateDigest,
  formatDigestSummary,
  todayDate,
} from "../lib/log.js";
import { fetchTrendingDigest } from "../lib/trending.js";

function info(msg: string): void {
  console.log(`☀️  ${msg}`);
}

function warn(msg: string): void {
  console.warn(`⚠️  ${msg}`);
}

export interface InitOptions {
  pr?: boolean;
  repo?: string;
}

const DEFAULT_HELIOS_REPO = "shubhransh-gupta/helios";

function parseGitHubOwnerRepo(remoteUrl: string): string | null {
  const match = remoteUrl.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/i);
  return match ? match[1] : null;
}

async function resolveHeliosRepo(explicitRepo?: string): Promise<string> {
  if (explicitRepo) return explicitRepo;
  const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
  try {
    const { runGit } = await import("../lib/git.js");
    const { stdout } = await runGit(["remote", "get-url", "origin"], packageRoot);
    return parseGitHubOwnerRepo(stdout) ?? DEFAULT_HELIOS_REPO;
  } catch {
    return DEFAULT_HELIOS_REPO;
  }
}

export async function initCommand(
  cwd: string,
  options: InitOptions = {},
): Promise<void> {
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
  const templateName = options.pr ? "helios-pr.yml" : "helios-daily.yml";
  const workflowSrc = join(
    dirname(fileURLToPath(import.meta.url)),
    `../../templates/${templateName}`,
  );
  const workflowDest = join(workflowDir, templateName);
  try {
    await access(workflowDest);
    warn(`.github/workflows/${templateName} already exists — skipping.`);
  } catch {
    const heliosRepo = await resolveHeliosRepo(options.repo);
    const rawWorkflow = await readFile(workflowSrc, "utf-8");
    const workflow = rawWorkflow.replaceAll(DEFAULT_HELIOS_REPO, heliosRepo);
    await writeFile(workflowDest, workflow, "utf-8");
    info(`Added .github/workflows/${templateName} (using ${heliosRepo})`);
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

export interface RunOptions {
  digest?: boolean;
  topics?: string[];
  maxItems?: number;
  branch?: string;
  prSummaryOut?: string;
}

export async function runCommand(
  cwd: string,
  options: RunOptions = {},
): Promise<void> {
  const config = await loadConfig(cwd);

  if (!(await isGitRepo(cwd))) {
    throw new Error("Not a git repository.");
  }

  if (options.branch) {
    await createOrCheckoutBranch(cwd, options.branch);
    info(`Switched to branch '${options.branch}'`);
  }

  const branch = await getCurrentBranch(cwd);
  if (!options.branch && branch && branch !== config.branch) {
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

  const shouldDigest = options.digest ?? config.digest?.enabled ?? false;
  if (shouldDigest) {
    const topics = options.topics ?? config.digest?.topics ?? [];
    const maxItems = options.maxItems ?? config.digest?.max_items ?? 5;
    info(
      `Fetching trending tech digest${topics.length > 0 ? ` (${topics.join(", ")})` : ""}...`,
    );
    const digest = await fetchTrendingDigest(topics, maxItems);
    const { updated } = await populateDigest(cwd, config, digest);
    if (updated) {
      info(
        `Added ${digest.stories.length} stories and ${digest.repos.length} repos to today's log.`,
      );
    } else {
      info("Digest already present or no items fetched.");
    }
    if (options.prSummaryOut) {
      const summary = formatDigestSummary(digest) || "Daily tech log update.";
      const trailers = formatCoAuthorTrailers(config.co_authors);
      const body = trailers ? `${summary}\n\n${trailers}\n` : summary;
      await writeFile(options.prSummaryOut, body, "utf-8");
    }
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

  const message = formatCommitMessage(config.commit_message, todayDate());
  const fullMessage = appendCoAuthors(message, config.co_authors);
  const committed = await commitPaths(cwd, pathspec, fullMessage, config.author);

  if (committed) {
    info(`Committed: ${message}`);
    const targetBranch = options.branch ?? config.branch;
    if (config.auto_push) {
      if (options.branch) {
        await pushBranch(cwd, targetBranch);
      } else {
        await push(cwd, targetBranch);
      }
      info(`Pushed to origin/${targetBranch}`);
    }
  }
}

export interface DigestOptions {
  topics?: string[];
  maxItems?: number;
  write?: boolean;
}

export async function digestCommand(
  cwd: string,
  options: DigestOptions = {},
): Promise<void> {
  const topics = options.topics ?? [];
  const maxItems = options.maxItems ?? 5;
  info(
    `Fetching trending tech digest${topics.length > 0 ? ` (${topics.join(", ")})` : ""}...`,
  );
  const digest = await fetchTrendingDigest(topics, maxItems);
  const summary = formatDigestSummary(digest);

  if (!summary) {
    warn("No trending items could be fetched right now.");
    return;
  }

  if (options.write) {
    const config = await loadConfig(cwd);
    const { path, updated } = await populateDigest(cwd, config, digest);
    if (updated) {
      info(`Updated ${path} with trending tech digest.`);
    } else {
      info(`Digest already present in ${path}.`);
    }
  } else {
    console.log(`\n${summary}\n`);
  }
}

export async function logCommand(cwd: string, message: string): Promise<void> {
  const config = await loadConfig(cwd);
  const path = await appendToTodayLog(cwd, config, message);
  info(`Updated: ${path}`);

  const commitMsg = formatCommitMessage(config.commit_message, todayDate());
  const fullCommitMsg = appendCoAuthors(commitMsg, config.co_authors);
  const committed = await commitPaths(
    cwd,
    stagePathspec(config),
    fullCommitMsg,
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
  const date = todayDate();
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
