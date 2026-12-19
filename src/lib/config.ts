import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export interface LogSection {
  name: string;
  prompt: string;
}

export interface DigestConfig {
  enabled: boolean;
  topics: string[];
  max_items: number;
}

export interface PrConfig {
  enabled: boolean;
  auto_merge: boolean;
  merge_method: "squash" | "merge" | "rebase";
  branch_prefix: string;
}

/** Which files a Helios commit is allowed to touch. */
export type StageScope = "logs" | "all";

export interface GitIdentity {
  name: string;
  email: string;
}

export interface HeliosConfig {
  logs_dir: string;
  commit_message: string;
  branch: string;
  auto_push: boolean;
  stage: StageScope;
  author?: GitIdentity;
  co_authors?: GitIdentity[];
  pre_hooks?: string[];
  post_hooks?: string[];
  digest?: DigestConfig;
  pr?: PrConfig;
  log_template?: {
    title: string;
    sections: LogSection[];
  };
}

export const DEFAULT_CO_AUTHORS: GitIdentity[] = [
  {
    name: "Shubhransh Gupta",
    email: "54713516+shubhransh-gupta@users.noreply.github.com",
  },
  {
    name: "Sayana Chand.K",
    email: "87315927+schand-k@users.noreply.github.com",
  },
];

const DEFAULT_CONFIG: HeliosConfig = {
  logs_dir: "logs",
  commit_message: "chore(helios): daily log {date}",
  branch: "main",
  auto_push: false,
  stage: "logs",
  co_authors: DEFAULT_CO_AUTHORS,
  digest: {
    enabled: false,
    topics: [],
    max_items: 5,
  },
  pr: {
    enabled: false,
    auto_merge: true,
    merge_method: "squash",
    branch_prefix: "helios/daily-log",
  },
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
  const parsed = (parse(raw) ?? {}) as Partial<HeliosConfig>;
  const config = { ...DEFAULT_CONFIG, ...parsed };

  if (config.stage !== "logs" && config.stage !== "all") {
    throw new Error(
      `Invalid 'stage' value '${config.stage}' in ${CONFIG_FILENAME}. Use 'logs' or 'all'.`,
    );
  }

  return config;
}

/** Files a Helios commit may stage, given the configured scope. */
export function stagePathspec(config: HeliosConfig): string[] {
  return config.stage === "all" ? ["."] : [config.logs_dir];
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

export function formatCoAuthorTrailers(coAuthors?: GitIdentity[]): string {
  if (!coAuthors || coAuthors.length === 0) return "";
  return coAuthors
    .filter((person) => person.name?.trim() && person.email?.trim())
    .map((person) => `Co-authored-by: ${person.name.trim()} <${person.email.trim()}>`)
    .join("\n");
}

export function appendCoAuthors(message: string, coAuthors?: GitIdentity[]): string {
  const trailers = formatCoAuthorTrailers(coAuthors);
  if (!trailers) return message;
  return `${message}\n\n${trailers}`;
}

export async function ensureLogsDir(
  repoRoot: string,
  logsDir: string,
): Promise<string> {
  const fullPath = join(repoRoot, logsDir);
  await mkdir(fullPath, { recursive: true });
  return fullPath;
}
