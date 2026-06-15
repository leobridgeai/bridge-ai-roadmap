# Daily roadmap automation

Turns the daily standup Slack channel into a self-updating **Now / Next / Later**
roadmap, with no app to maintain. Once a day a GitHub Action:

1. reads the latest messages from the standup channel,
2. asks Claude to fold them into the roadmap (move cards, update notes, add new
   cards, archive finished ones),
3. rewrites a single **pinned** "Roadmap" message in the channel — the live board,
4. posts a short "what changed today" summary, and
5. commits the updated `roadmap-state.json` back to the repo.

The pinned message is the board; the standup conversation is the source of truth.
"Removing" a card **archives** it — it leaves the board but stays in
`roadmap-state.json` under `archived`, so it is always recoverable.

## One-time setup

### 1. Create a Slack app + bot token

- Create an app at <https://api.slack.com/apps> → **From scratch**.
- **OAuth & Permissions → Bot Token Scopes**, add:
  - `channels:history` (or `groups:history` for a private channel) — read standup messages
  - `chat:write` — post and update the board
  - `pins:write` — pin the board message
- Install the app to the workspace and copy the **Bot User OAuth Token** (`xoxb-…`).
- Invite the bot into the standup channel: `/invite @your-app`.

### 2. Find the channel ID

In Slack, open the channel → channel name → **About** → the ID at the bottom
(`C0XXXXXXX`), or copy the link (`…/archives/C0XXXXXXX`).

### 3. Add GitHub repository secrets

Repo **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `SLACK_BOT_TOKEN` | the `xoxb-…` token |
| `SLACK_CHANNEL_ID` | the `C0XXXXXXX` channel ID |
| `ANTHROPIC_API_KEY` | an Anthropic API key |

### 4. Schedule

The Action runs daily at **09:15 UTC** (`.github/workflows/daily-roadmap.yml`).
Change the `cron:` line to a few minutes after your standup. You can also trigger
it manually from the repo's **Actions** tab (**Run workflow**) to test.

## Running locally

```bash
npm ci
SLACK_BOT_TOKEN=xoxb-... \
SLACK_CHANNEL_ID=C0XXXXXXX \
ANTHROPIC_API_KEY=sk-ant-... \
LOOKBACK_HOURS=24 \
node automation/daily-roadmap.mjs
```

## Dry run (preview without posting)

Set `DRY_RUN=1` to see the changes Claude proposes — the board, the change list,
and what it would archive — printed to the console. Nothing is posted to Slack and
the state file is **not** modified. Good for sanity-checking before going live.

```bash
SLACK_BOT_TOKEN=xoxb-... SLACK_CHANNEL_ID=C0XXXXXXX ANTHROPIC_API_KEY=sk-ant-... \
DRY_RUN=1 node automation/daily-roadmap.mjs
```

From GitHub: **Actions → Daily roadmap → Run workflow**, then tick **Dry run**.
(It still reads the channel, so the Slack token and channel ID are required even
in dry run.)

## Recovering an archived card

Archived cards live in `roadmap-state.json` under `archived`. To bring one back,
move its entry into the relevant bucket under `roadmap` (and remove the
`reason` / `archived_on` fields), then commit. The next run renders it on the board.
