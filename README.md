<p align="center">
  <img src="assets/helios-icon.png" alt="Helios Icon" width="160" style="border-radius: 28px;" />
</p>

<h1 align="center">Helios</h1>

<p align="center">
  <strong>Morning automation for healthy GitHub cadence — daily dev logs, trending tech digests &amp; auto-merged PRs.</strong>
</p>

<p align="center">
  <a href="https://github.com/shubhransh-gupta/helios/releases/latest"><img src="https://img.shields.io/github/v/release/shubhransh-gupta/helios?style=flat-square&color=f59e0b" alt="Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-38bdf8?style=flat-square" alt="MIT License" /></a>
  <a href="action.yml"><img src="https://img.shields.io/badge/GitHub_Action-ready-22c55e?style=flat-square" alt="GitHub Action" /></a>
</p>

Helios helps you maintain consistent, *meaningful* GitHub activity by automating daily dev logs, fetching trending tech news &amp; repositories, and opening auto-merging Pull Requests. No fake commits — just a structured habit recruiters and engineers can actually respect.

```
  ☀️  Rise. Log. Ship.
```

## Why Helios?

GitHub streaks matter, but empty README tweaks don't. Helios creates a **daily dev log** with real structure — what you focused on, what you learned, links worth saving — and commits it automatically each morning.

Recruiters see activity. You have something to talk about in interviews.

## Quick start

### Option A: Fork & Go (Zero local setup)

Want Helios running on your GitHub right away without cloning anything?

1. **Fork** this repository on GitHub.
2. Open your fork's **Settings → Actions → General → Workflow permissions**:
   - Select **Read and write permissions**
   - Check **Allow GitHub Actions to create and approve pull requests**
   - Click **Save**
3. *(Optional)* Edit `.github/workflows/helios-pr.yml` to set your preferred `topics` (e.g. `ios,swift,ai`, `rust,webassembly`, or leave empty for general front-page tech) and cron timezone.
4. Go to **Actions → Helios Daily PR → Run workflow** to trigger your first PR immediately!

Every day, your fork will automatically fetch trending tech news & repositories, open a Pull Request, and merge it into your default branch.

### Option B: Clone and use in any repository

#### 1. Clone and install

```bash
git clone https://github.com/<your-username>/helios.git
cd helios
npm install
npm link   # puts `helios` on your PATH
```

When cloned from your fork, `helios init --pr` automatically detects your fork's `owner/repo` and configures `.github/workflows/helios-pr.yml` to point to it (or pass `--repo <owner/repo>`).

`npm install -g github:shubhransh-gupta/helios` does **not** work: npm omits `devDependencies` for global installs from a git URL, so the TypeScript compiler is missing when the build step runs. Clone and `npm link` instead. Installing into a project (`npm install github:shubhransh-gupta/helios`) works fine, which is what the GitHub Action does.

### 2. Initialize in your dev-log repo

Create a dedicated repo (e.g. `dev-log` or `daily-ship`) and run:

```bash
git init
helios init
```

This creates:
- `helios.config.yaml` — your settings
- `logs/` — where daily entries live
- `.github/workflows/helios-daily.yml` — scheduled GitHub Action

### 3. Run manually

```bash
npm run helios -- run
```

Creates today's log file (e.g. `logs/2026-08-12.md`) and commits if new.

### 4. Log throughout the day

```bash
npm run helios -- log "Fixed auth bug in side project"
npm run helios -- log "Read about Rust ownership model"
```

### 5. Automate with GitHub Actions

Push to GitHub. You can use either:

- **One-command workflow download** (add Helios PR + Auto-Merge to any existing repo):

  ```bash
  mkdir -p .github/workflows
  curl -fsSL https://raw.githubusercontent.com/shubhransh-gupta/helios/main/templates/helios-pr.yml -o .github/workflows/helios-pr.yml
  ```

- **PR + Auto-Merge Workflow (Recommended)** — Creates a daily Pull Request populated with trending tech news & repositories, and automatically merges it:

  ```yaml
  name: Helios Daily PR
  on:
    schedule:
      - cron: "30 1 * * *"
    workflow_dispatch:

  permissions:
    contents: write
    pull-requests: write

  jobs:
    helios-pr:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v4
        - uses: shubhransh-gupta/helios@v1
          with:
            topics: "ios,swift,ai"
            auto_merge: "true"
  ```

  > Enable **Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests** in your repository so `GITHUB_TOKEN` can open and merge PRs.

- **Direct-commit Workflow** — The default `.github/workflows/helios-daily.yml` runs daily and commits your morning log directly to `main`.

Or scaffold the PR workflow directly with:

```bash
helios init --pr
```

## CLI reference

| Command | Description |
|---------|-------------|
| `helios init [--pr]` | Set up config, logs dir, and GitHub Action (`--pr` for auto-merging PR workflow) |
| `helios run [--digest]` | Morning routine — create today's log, optionally fetch trending tech news, commit |
| `helios digest [--write]` | Fetch trending tech stories & GitHub repos (`--topics`, `--max-items`, `--write`) |
| `helios log <msg>` | Append a note to today's log and commit |
| `helios status` | Show today's log status and git state |

## Configuration

Edit `helios.config.yaml`:

```yaml
logs_dir: logs
commit_message: "chore(helios): daily log {date}"
branch: main
auto_push: false

# logs -> commit only the logs directory (default)
# all  -> commit the whole repo
stage: logs

pre_hooks:
  - npm test

post_hooks:
  - npm run format
```

### Commit identity

**Leave `author` unset.** Helios then uses your system git config, so your identity lives in `~/.gitconfig` and never enters a file you commit.

To get contribution credit without publishing your real address, point git at your GitHub noreply address:

```bash
git config --global user.email "<id>+<username>@users.noreply.github.com"
```

Find yours under [Settings → Emails](https://github.com/settings/emails), and tick **Keep my email address private** while you are there. The address is linked to your account, so commits still count on your contribution graph — they just do not expose a real inbox.

In GitHub Actions there is no git config to inherit, so the workflow derives the repository owner's noreply address from the API at runtime and configures git with it. Scheduled commits are therefore attributed to you and count on your graph, without any identity being written into the workflow file.

Only set `author` in the config when a repo needs a different identity than your git config. Anything you write there is committed and public.

> `helios.config.yaml` is committed to your repo. Never put a token, API key, or password in it — Helios never needs one. The GitHub Action uses the built-in `GITHUB_TOKEN`, and local runs reuse your existing git credentials.

### `stage` matters

By default Helios stages **only your logs directory**. Anything else you have in progress stays uncommitted, so a scheduled morning run can never sweep half-finished work into a commit.

Set `stage: all` only if your hooks change files you want committed too (a formatter, for example).

## Example log output

```markdown
# 2026-08-12 — Daily Dev Log

> Generated by Helios ☀️

## Focus

- Fixed auth bug in side project _(2:30:00 PM)_

## Learned

<!-- One thing you learned or explored -->

## Links

<!-- PRs, articles, repos worth bookmarking -->
```

## Local wake-up automation (macOS)

Add to crontab (`crontab -e`):

```cron
0 7 * * * cd ~/code/dev-log && /usr/local/bin/helios run && git push
```

Or use a launchd plist for more reliable scheduling.

## Philosophy

Helios is **not** a streak faker. It won't commit whitespace changes or bump invisible counters. Every commit creates or updates a real dev log entry you can point to.

Build the habit. Ship the log. Let the graph follow.

## License

MIT © 2026 Shubhransh Gupta

## Contributing

PRs welcome! See [CONTRIBUTING.md](CONTRIBUTING.md).
