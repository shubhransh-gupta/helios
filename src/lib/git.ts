import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export interface GitResult {
  stdout: string;
  stderr: string;
}

export async function runGit(
  args: string[],
  cwd: string,
): Promise<GitResult> {
  try {
    const { stdout, stderr } = await exec("git", args, { cwd });
    return { stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (error) {
    const err = error as { stderr?: string; message?: string };
    throw new Error(err.stderr ?? err.message ?? "Git command failed");
  }
}

export async function hasChanges(
  cwd: string,
  pathspec: string[] = [],
): Promise<boolean> {
  const args = ["status", "--porcelain"];
  if (pathspec.length > 0) {
    args.push("--", ...pathspec);
  }
  const { stdout } = await runGit(args, cwd);
  return stdout.length > 0;
}

export async function getCurrentBranch(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await runGit(
      ["rev-parse", "--abbrev-ref", "HEAD"],
      cwd,
    );
    return stdout;
  } catch {
    return null;
  }
}

/**
 * Commits only the given pathspec so unrelated work in progress is never
 * swept into a Helios commit.
 */
export async function commitPaths(
  cwd: string,
  pathspec: string[],
  message: string,
  author?: { name: string; email: string },
): Promise<boolean> {
  if (!(await hasChanges(cwd, pathspec))) {
    return false;
  }

  await runGit(["add", "--", ...pathspec], cwd);

  if (!(await hasStagedChanges(cwd))) {
    return false;
  }

  const commitArgs = ["commit", "-m", message];
  if (author) {
    commitArgs.push("--author", `${author.name} <${author.email}>`);
  }

  await runGit(commitArgs, cwd);
  return true;
}

async function hasStagedChanges(cwd: string): Promise<boolean> {
  const { stdout } = await runGit(
    ["diff", "--cached", "--name-only"],
    cwd,
  );
  return stdout.length > 0;
}

export async function push(cwd: string, branch: string): Promise<void> {
  await runGit(["push", "origin", branch], cwd);
}

export async function createOrCheckoutBranch(
  cwd: string,
  branchName: string,
): Promise<void> {
  try {
    await runGit(["checkout", "-b", branchName], cwd);
  } catch {
    await runGit(["checkout", branchName], cwd);
  }
}

export async function pushBranch(cwd: string, branchName: string): Promise<void> {
  await runGit(["push", "-u", "origin", branchName], cwd);
}

export async function isGitRepo(cwd: string): Promise<boolean> {
  try {
    await runGit(["rev-parse", "--git-dir"], cwd);
    return true;
  } catch {
    return false;
  }
}

export async function runShell(command: string, cwd: string): Promise<void> {
  const { exec: execShell } = await import("node:child_process");
  const run = promisify(execShell);
  await run(command, { cwd, shell: "/bin/bash" });
}
