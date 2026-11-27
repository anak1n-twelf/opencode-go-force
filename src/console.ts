import { Schema } from "effect"
import { Ipc } from "@opencode/plugin/gui"
import type { SessionStatsInfo, SessionStatsModelUsage } from "@opencode/client/promise"

/* ------------------------------------------------------------------------------------------------------------------
   OpenCode Console usage export (https://opencode.ai/docs/console/api/usage-export/).
   The key lives only in the main process, encrypted with the OS keychain; windows ask main for the CSV.
   ------------------------------------------------------------------------------------------------------------------ */

export const EXPORT_URL = "https://opencode.ai/console/api/v2/usage/export"
export const KEYS_DOCS = "https://opencode.ai/docs/console/api/usage-export/"

export type ExportRange = "7d" | "30d" | "90d"
const Range = Schema.Literals(["7d", "30d", "90d"])

const Result = Schema.Struct({
  ok: Schema.Boolean,
  csv: Schema.optional(Schema.String),
  updatedAt: Schema.optional(Schema.Number),
  status: Schema.optional(Schema.Number),
  error: Schema.optional(Schema.String),
})
export type ExportResult = typeof Result.Type

const Status = Schema.Struct({
  connected: Schema.Boolean,
  secure: Schema.Boolean,
  supportsRefresh: Schema.optional(Schema.Boolean),
})
export type ConsoleStatus = typeof Status.Type

/** The Ipc between the plugin's windows and its main process, under the plugin's own id. */
export const consoleIpc = (pluginID: string) =>
  Ipc.define({
    id: `${pluginID}.console`,
    methods: {
      status: { output: Status },
      connect: { input: Schema.String, output: Result },
      disconnect: {},
      exportUsage: { input: Range, output: Result },
      refreshUsage: { input: Range, output: Result },
    },
  })

export interface ExportRow {
  readonly day: string
  readonly userType: string
  readonly userID: string
  readonly userName: string
  readonly provider: string
  readonly model: string
  readonly requests: number
  readonly input: number
  readonly output: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly cost: number
}

/** Splits one CSV line, honouring quoted fields with embedded commas and doubled quotes. */
function splitLine(line: string) {
  const out: string[] = []
  let field = ""
  let quoted = false
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        field += '"'
        index++
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ",") {
      out.push(field)
      field = ""
    } else field += char
  }
  out.push(field)
  return out
}

/** Parses the export by its header names, so a column added later does not shift the others. */
export function parseExport(csv: string): ExportRow[] {
  const lines = csv.split(/\r?\n/).filter((line) => line.trim())
  if (lines.length === 0) return []
  const columns = new Map(splitLine(lines[0]!).map((name, index) => [name.trim(), index]))
  const day = columns.get("day") ?? -1
  const userType = columns.get("user_type") ?? -1
  const userID = columns.get("user_id") ?? -1
  const userName = columns.get("user_name") ?? -1
  const provider = columns.get("provider") ?? -1
  const model = columns.get("model") ?? -1
  const requests = columns.get("requests") ?? -1
  const input = columns.get("input_tokens") ?? -1
  const output = columns.get("output_tokens") ?? -1
  const cacheRead = columns.get("cache_read_tokens") ?? -1
  const cacheWrite5m = columns.get("cache_write_5m_tokens") ?? -1
  const cacheWrite1h = columns.get("cache_write_1h_tokens") ?? -1
  const costMicro = columns.get("cost_micro_cents")
  const costUsd = columns.get("cost_usd") ?? -1
  const num = (cells: string[], index: number) => {
    const value = Number(cells[index])
    return Number.isFinite(value) ? value : 0
  }
  return lines.slice(1).map((line) => {
    const cells = line.includes('"') ? splitLine(line) : line.split(",")
    return {
      day: cells[day] ?? "",
      userType: cells[userType] ?? "",
      userID: cells[userID] ?? "",
      userName: cells[userName] ?? "",
      provider: cells[provider] || "opencode",
      model: cells[model] ?? "",
      requests: num(cells, requests),
      input: num(cells, input),
      output: num(cells, output),
      cacheRead: num(cells, cacheRead),
      cacheWrite: num(cells, cacheWrite5m) + num(cells, cacheWrite1h),
      // micro-cents are exact integers: 100,000,000 per dollar.
      cost: costMicro === undefined ? num(cells, costUsd) : num(cells, costMicro) / 100_000_000,
    }
  })
}

/** UTC calendar days, oldest first, ending today: the export's own day buckets. */
export function utcDays(range: ExportRange, now: number) {
  const count = range === "7d" ? 7 : range === "30d" ? 30 : 90
  const today = new Date(now)
  const days: string[] = []
  for (let offset = count - 1; offset >= 0; offset--) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset))
    days.push(date.toISOString().slice(0, 10))
  }
  return days
}

function emptyStats(from: number, to: number): SessionStatsInfo {
  return {
    range: { from, to },
    sessions: 0,
    subagents: 0,
    prompts: 0,
    steps: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    cost: 0,
    tools: { mode: "none" },
    activeDays: 0,
    streak: 0,
    activity: [],
    models: [],
  }
}

function addRow(stats: SessionStatsInfo, models: Map<string, SessionStatsModelUsage>, key: string, row: ExportRow) {
  let usage = models.get(key)
  if (!usage) {
    usage = { model: { id: row.model, providerID: row.provider }, steps: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0 }
    models.set(key, usage)
    stats.models.push(usage)
  }
  const target = usage as { steps: number; cost: number; tokens: SessionStatsModelUsage["tokens"] }
  target.steps += row.requests
  target.cost += row.cost
  target.tokens.input += row.input
  target.tokens.output += row.output
  target.tokens.cache.read += row.cacheRead
  target.tokens.cache.write += row.cacheWrite
  stats.steps += row.requests
  stats.prompts += row.requests
  stats.cost += row.cost
  stats.tokens.input += row.input
  stats.tokens.output += row.output
  stats.tokens.cache.read += row.cacheRead
  stats.tokens.cache.write += row.cacheWrite
}

/**
 * The export in the report's own shape: one stats object per UTC day (for the chart and the day breakdown) and one
 * for the whole range. `steps` and `prompts` carry the request count; `cost` is what the Console actually charged.
 */
export function exportToStats(rows: readonly ExportRow[], range: ExportRange, now: number) {
  const days = utcDays(range, now)
  const index = new Map(days.map((day, position) => [day, position]))
  const perDay = days.map((day) => {
    const from = Date.parse(`${day}T00:00:00Z`)
    return emptyStats(from, Math.min(from + 86_400_000, now))
  })
  const whole = emptyStats(Date.parse(`${days[0]}T00:00:00Z`), now)
  const wholeModels = new Map<string, SessionStatsModelUsage>()
  const dailyModels = days.map(() => new Map<string, SessionStatsModelUsage>())
  const active = new Set<string>()
  const people = new Set<string>()
  for (const row of rows) {
    const position = index.get(row.day)
    // Only people with usage inside the range count, as everything else here.
    if (position === undefined) continue
    if (row.userID) people.add(row.userID)
    const key = `${row.provider}\0${row.model}`
    addRow(perDay[position]!, dailyModels[position]!, key, row)
    addRow(whole, wholeModels, key, row)
    if (row.requests > 0) active.add(row.day)
  }
  let streak = 0
  for (let position = days.length - 1; position >= 0 && active.has(days[position]!); position--) streak++
  return {
    days,
    perDay,
    whole: { ...whole, activeDays: active.size, streak, sessions: people.size },
  }
}
