/**
 * Daily roadmap sync.
 *
 * Reads the most recent messages from the standup Slack channel, asks Claude to
 * fold them into the Now / Next / Later roadmap, then:
 *   1. rewrites a single pinned "Roadmap" message in the channel (the live board), and
 *   2. posts a short "what changed today" summary.
 *
 * The canonical roadmap lives in automation/roadmap-state.json, which the
 * GitHub Action commits back after each run (git history = the audit trail).
 * "Removing" a card means archiving it: it leaves the board but stays in the
 * state file under `archived`, so it is always recoverable.
 *
 * Required env: SLACK_BOT_TOKEN, SLACK_CHANNEL_ID, ANTHROPIC_API_KEY
 * Optional env: LOOKBACK_HOURS (default 24), DRY_RUN (logs the proposed changes
 *               without posting to Slack or saving state)
 */
import { readFile, writeFile } from 'node:fs/promises'
import { WebClient } from '@slack/web-api'
import Anthropic from '@anthropic-ai/sdk'

const SLACK_BOT_TOKEN = required('SLACK_BOT_TOKEN')
const SLACK_CHANNEL_ID = required('SLACK_CHANNEL_ID')
const ANTHROPIC_API_KEY = required('ANTHROPIC_API_KEY')
const LOOKBACK_HOURS = Number(process.env.LOOKBACK_HOURS || '24')
const DRY_RUN = /^(1|true|yes)$/i.test(process.env.DRY_RUN ?? '')
const STATE_PATH = new URL('./roadmap-state.json', import.meta.url)

const slack = new WebClient(SLACK_BOT_TOKEN)
const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY })

function required(name) {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing required env var: ${name}`)
    process.exit(1)
  }
  return value
}

async function loadState() {
  try {
    return JSON.parse(await readFile(STATE_PATH, 'utf8'))
  } catch {
    return { roadmap: { now: [], next: [], later: [] }, archived: [], pinned_ts: null }
  }
}

async function saveState(state) {
  await writeFile(STATE_PATH, JSON.stringify(state, null, 2) + '\n')
}

/** Pull standup messages from the channel within the lookback window. */
async function fetchStandup() {
  const oldest = (Date.now() / 1000 - LOOKBACK_HOURS * 3600).toFixed(6)
  const res = await slack.conversations.history({
    channel: SLACK_CHANNEL_ID,
    oldest,
    limit: 200,
  })
  const messages = (res.messages ?? [])
    // Skip the bot's own posts (the board + the daily summaries) so it never
    // re-ingests its own output.
    .filter(m => !m.bot_id && m.subtype !== 'bot_message' && m.text)
    .reverse() // oldest first, so Claude reads the conversation in order
    .map(m => `- (<@${m.user}>) ${m.text}`)
  return messages.join('\n')
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    now: { type: 'array', items: cardSchema() },
    next: { type: 'array', items: cardSchema() },
    later: { type: 'array', items: cardSchema() },
    archived_today: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['title', 'reason'],
      },
    },
    summary: { type: 'string' },
    changes: { type: 'array', items: { type: 'string' } },
  },
  required: ['now', 'next', 'later', 'archived_today', 'summary', 'changes'],
}

function cardSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      title: { type: 'string' },
      note: { type: 'string' },
    },
    required: ['title', 'note'],
  }
}

async function updateRoadmap(currentRoadmap, standup) {
  const system =
    'You maintain a small product roadmap for a two-person team, organized into ' +
    'Now / Next / Later. Each day you are given the current board and the latest ' +
    "standup messages. Fold the standup into the board: move cards between buckets " +
    'as work progresses, update card notes with the latest status, add new cards ' +
    'mentioned, and archive cards that are clearly finished or dropped (put those in ' +
    'archived_today with a short reason). Keep titles stable so cards stay recognizable ' +
    'across days. Only make changes the standup actually supports — if nothing relevant ' +
    'was said about a card, leave it as-is. Write `summary` as one or two plain sentences ' +
    'for a Slack post, and `changes` as a short bullet list of concrete edits (e.g. ' +
    '"Moved X from Next to Now"). If the standup implies no roadmap changes, return the ' +
    'board unchanged with an empty changes list.'

  const userText =
    `Current board (JSON):\n${JSON.stringify(currentRoadmap, null, 2)}\n\n` +
    `Standup messages (last ${LOOKBACK_HOURS}h):\n${standup}`

  const response = await anthropic.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 4000,
    thinking: { type: 'adaptive' },
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
    system,
    messages: [{ role: 'user', content: userText }],
  })

  const text = response.content.find(b => b.type === 'text')?.text
  if (!text) throw new Error('No text content in Claude response')
  return JSON.parse(text)
}

function bucketBlock(label, cards) {
  const body = cards.length
    ? cards.map(c => `• *${c.title}*${c.note ? ` — ${c.note}` : ''}`).join('\n')
    : '_nothing here_'
  return { type: 'section', text: { type: 'mrkdwn', text: `*${label}*\n${body}` } }
}

function roadmapBlocks(roadmap) {
  const today = new Date().toISOString().slice(0, 10)
  return [
    { type: 'header', text: { type: 'plain_text', text: '🗺️  Roadmap' } },
    bucketBlock('Now', roadmap.now),
    bucketBlock('Next', roadmap.next),
    bucketBlock('Later', roadmap.later),
    { type: 'context', elements: [{ type: 'mrkdwn', text: `Updated ${today} from the daily standup` }] },
  ]
}

/** Rewrite the pinned board message, creating + pinning it if it doesn't exist yet. */
async function upsertBoard(roadmap, pinnedTs) {
  const blocks = roadmapBlocks(roadmap)
  const fallback = 'Roadmap — Now / Next / Later'

  if (pinnedTs) {
    try {
      await slack.chat.update({ channel: SLACK_CHANNEL_ID, ts: pinnedTs, text: fallback, blocks })
      return pinnedTs
    } catch (err) {
      console.warn(`Could not update pinned board (${err.data?.error ?? err.message}); posting a new one.`)
    }
  }

  const posted = await slack.chat.postMessage({ channel: SLACK_CHANNEL_ID, text: fallback, blocks })
  try {
    await slack.pins.add({ channel: SLACK_CHANNEL_ID, timestamp: posted.ts })
  } catch (err) {
    console.warn(`Could not pin board message: ${err.data?.error ?? err.message}`)
  }
  return posted.ts
}

async function postSummary(result) {
  const lines = [`*Roadmap updated.* ${result.summary}`]
  if (result.changes.length) lines.push('', ...result.changes.map(c => `• ${c}`))
  if (result.archived_today.length) {
    lines.push('', '*Archived today* (recoverable):')
    lines.push(...result.archived_today.map(a => `• ${a.title} — ${a.reason}`))
  }
  await slack.chat.postMessage({ channel: SLACK_CHANNEL_ID, text: lines.join('\n') })
}

function printDryRun(result, roadmap) {
  const bucket = (label, cards) => {
    console.log(`\n${label}`)
    if (!cards.length) return console.log('  (empty)')
    for (const c of cards) console.log(`  • ${c.title}${c.note ? ` — ${c.note}` : ''}`)
  }
  console.log('=== DRY RUN — nothing posted to Slack, no state saved ===')
  console.log(`\nSummary: ${result.summary}`)
  console.log('\nChanges:')
  if (result.changes.length) result.changes.forEach(c => console.log(`  • ${c}`))
  else console.log('  (none)')
  if (result.archived_today.length) {
    console.log('\nWould archive:')
    result.archived_today.forEach(a => console.log(`  • ${a.title} — ${a.reason}`))
  }
  console.log('\n--- Proposed board ---')
  bucket('Now', roadmap.now)
  bucket('Next', roadmap.next)
  bucket('Later', roadmap.later)
}

async function main() {
  const state = await loadState()
  const standup = await fetchStandup()

  if (!standup.trim()) {
    console.log('No standup messages in the lookback window — nothing to do.')
    return
  }

  const result = await updateRoadmap(state.roadmap, standup)
  const newRoadmap = { now: result.now, next: result.next, later: result.later }

  if (DRY_RUN) {
    printDryRun(result, newRoadmap)
    return
  }

  const pinnedTs = await upsertBoard(newRoadmap, state.pinned_ts)
  await postSummary(result)

  const today = new Date().toISOString().slice(0, 10)
  await saveState({
    roadmap: newRoadmap,
    archived: [
      ...state.archived,
      ...result.archived_today.map(a => ({ ...a, archived_on: today })),
    ],
    pinned_ts: pinnedTs,
  })
  console.log(`Done. ${result.changes.length} change(s), ${result.archived_today.length} archived.`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
