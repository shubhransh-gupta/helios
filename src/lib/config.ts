import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export interface LogSection {
  name: string;
  prompt: string;
}

export interface HeliosConfig {
  logs_dir: string;
  commit_message: string;
  branch: string;
  auto_push: boolean;
  author?: {
    name: string;
    email: string;
  };
  pre_hooks?: string[];
  post_hooks?: string[];
  log_template?: {
    title: string;
    sections: LogSection[];
  };
}

const DEFAULT_CONFIG: HeliosConfig = {
  logs_dir: "logs",
  commit_message: "chore(helios): daily log {date}",
  branch: "main",
  auto_push: false,
};

const CONFIG_FILENAME = "helios.config.yaml";

export function getConfigPath(cwd: string): string {
  return join(cwd, CONFIG_FILENAME);
}

export async function loadConfig(cwd: string): Promise<HeliosConfig> {
  const configPath = getConfigPath(cwd);

  try {
    await access(configPath);
  } catch {
    throw new Error(
      `No ${CONFIG_FILENAME} found. Run \`helios init\` first.`,
    );
  }

  const raw = await readFile(configPath, "utf-8");
  const parsed = parse(raw) as Partial<HeliosConfig>;

  return { ...DEFAULT_CONFIG, ...parsed };
}

export async function writeDefaultConfig(cwd: string): Promise<void> {
  const examplePath = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../helios.config.example.yaml",
  );
  const target = getConfigPath(cwd);
  const content = await readFile(examplePath, "utf-8");
  await writeFile(target, content, "utf-8");
}

export function resolveRepoRoot(cwd: string): string {
  return resolve(cwd);
}

export function formatCommitMessage(template: string, date: string): string {
  return template.replaceAll("{date}", date);
}

export async function ensureLogsDir(
  repoRoot: string,
  logsDir: string,
): Promise<string> {
  const fullPath = join(repoRoot, logsDir);
  await mkdir(fullPath, { recursive: true });
  return fullPath;
}
