export interface TrendingStory {
  title: string;
  url: string;
  source: "Hacker News" | "Dev.to" | "GitHub";
  meta?: string;
}

export interface TrendingDigest {
  stories: TrendingStory[];
  repos: TrendingStory[];
  fetchedAt: string;
  topics: string[];
}

interface HnHit {
  objectID?: string;
  title?: string;
  url?: string;
  points?: number;
  num_comments?: number;
}

interface DevToArticle {
  title?: string;
  url?: string;
  positive_reactions_count?: number;
  tag_list?: string[];
}

interface GitHubRepo {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  stargazers_count?: number;
  language?: string | null;
}

const FETCH_TIMEOUT_MS = 8000;

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "helios-cli",
        Accept: "application/json",
        ...headers,
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchHackerNews(topics: string[], limit: number): Promise<TrendingStory[]> {
  const results: TrendingStory[] = [];
  const seen = new Set<string>();

  const queries =
    topics.length > 0
      ? topics.slice(0, 3).map((t) => `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(t)}&tags=story&numericFilters=points%3E15&hitsPerPage=${limit}`)
      : [`https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${limit}`];

  const responses = await Promise.all(
    queries.map((url) => fetchJson<{ hits?: HnHit[] }>(url)),
  );

  for (const data of responses) {
    for (const hit of data?.hits ?? []) {
      if (!hit.title) continue;
      const url = hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : "");
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const parts: string[] = [];
      if (typeof hit.points === "number") parts.push(`${hit.points} pts`);
      if (typeof hit.num_comments === "number") parts.push(`${hit.num_comments} comments`);
      results.push({
        title: hit.title.trim(),
        url,
        source: "Hacker News",
        meta: parts.join(", "),
      });
    }
  }

  return results.slice(0, limit);
}

async function fetchDevTo(topics: string[], limit: number): Promise<TrendingStory[]> {
  const tag = topics.length > 0 ? `&tag=${encodeURIComponent(topics[0].toLowerCase())}` : "";
  const url = `https://dev.to/api/articles?top=1&per_page=${limit}${tag}`;
  const articles = await fetchJson<DevToArticle[]>(url);
  if (!Array.isArray(articles)) return [];

  return articles
    .filter((a): a is DevToArticle & { title: string; url: string } => Boolean(a.title && a.url))
    .slice(0, limit)
    .map((a) => ({
      title: a.title.trim(),
      url: a.url,
      source: "Dev.to" as const,
      meta: typeof a.positive_reactions_count === "number" ? `${a.positive_reactions_count} reactions` : undefined,
    }));
}

async function fetchTrendingRepos(topics: string[], limit: number): Promise<TrendingStory[]> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const topicFilter = topics.length > 0 ? ` ${topics.slice(0, 2).join(" OR ")}` : "";
  const q = encodeURIComponent(`created:>${since}${topicFilter}`);
  const url = `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${limit}`;

  const headers: Record<string, string> = {};
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const data = await fetchJson<{ items?: GitHubRepo[] }>(url, headers);
  if (!data?.items) return [];

  return data.items
    .filter((r): r is GitHubRepo & { full_name: string; html_url: string } => Boolean(r.full_name && r.html_url))
    .slice(0, limit)
    .map((r) => {
      const desc = r.description ? ` — ${r.description.trim()}` : "";
      const metaParts: string[] = [];
      if (r.language) metaParts.push(r.language);
      if (typeof r.stargazers_count === "number") metaParts.push(`★ ${r.stargazers_count}`);
      return {
        title: `${r.full_name}${desc}`,
        url: r.html_url,
        source: "GitHub" as const,
        meta: metaParts.join(" · "),
      };
    });
}

export async function fetchTrendingDigest(
  topics: string[] = [],
  maxItems = 5,
): Promise<TrendingDigest> {
  const normalizedTopics = topics.map((t) => t.trim()).filter(Boolean);
  const perSource = Math.max(2, Math.ceil(maxItems / 2));

  const [hn, devto, repos] = await Promise.all([
    fetchHackerNews(normalizedTopics, perSource),
    fetchDevTo(normalizedTopics, perSource),
    fetchTrendingRepos(normalizedTopics, Math.min(maxItems, 4)),
  ]);

  const seenUrls = new Set<string>();
  const stories: TrendingStory[] = [];
  for (const item of [...hn, ...devto]) {
    if (seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    stories.push(item);
    if (stories.length >= maxItems) break;
  }

  return {
    stories,
    repos,
    fetchedAt: new Date().toISOString(),
    topics: normalizedTopics,
  };
}
