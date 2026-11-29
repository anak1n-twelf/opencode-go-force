import assert from "node:assert/strict"
import test from "node:test"
import type { SessionStatsInfo } from "@opencode/client/promise"
import {
  buckets,
  cacheSavings,
  chargedValuation,
  chartIndex,
  groupModels,
  listValuation,
  listValue,
  modelRows,
  modelUsageTokens,
  monotonePath,
  niceTicks,
  providerSeries,
  sortModelsByUsage,
  totals,
  variantSummary,
} from "../src/report-model.ts"
import { exportToStats, parseExport, utcDays } from "../src/console.ts"

const tokens = (input: number, output = 0, read = 0) => ({ input, output, reasoning: 0, cache: { read, write: 0 } })
const day = (models: { providerID: string; id: string; input: number }[]) =>
  ({ models: models.map((m) => ({ model: { providerID: m.providerID, id: m.id }, steps: 1, tokens: tokens(m.input), cost: 0 })) }) as unknown as SessionStatsInfo

test("maps a pointer's SVG x to the nearest point, clamped to the plot", () => {
  const left = 48
  const width = 400
  assert.equal(chartIndex(left, left, width, 5), 0)
  assert.equal(chartIndex(left + width / 2, left, width, 5), 2)
  assert.equal(chartIndex(left + width, left, width, 5), 4)
  assert.equal(chartIndex(left + width * 0.625, left, width, 5), 3)
  assert.equal(chartIndex(left - 20, left, width, 5), 0)
  assert.equal(chartIndex(left + width + 20, left, width, 5), 4)
  assert.equal(chartIndex(left, left, width, 1), 0)
  assert.equal(chartIndex(left, left, 0, 5), 0)
})

test("splits ranges into hourly or daily buckets ending now", () => {
  const now = new Date(2026, 10, 25, 15, 30).getTime()
  const hours = buckets("day", now)
  assert.equal(hours.length, 24)
  assert.equal(hours[hours.length - 1]!.to, now)
  const days = buckets("quarter", now)
  assert.equal(days.length, 90)
  assert.equal(new Date(days[0]!.from).getHours(), 0)
  assert.equal(days[89]!.to, now)
  assert.equal(buckets("week", now).length, 7)
})

test("smooth curve never overshoots the data range", () => {
  const points = [[0, 100], [10, 100], [20, 0], [30, 100], [40, 100]] as const
  const d = monotonePath(points)
  const ys = [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0])).filter((_, i) => i % 2 === 1)
  assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= 100, d)
  assert.equal(monotonePath([]), "")
})

test("nice axis ticks round up to 1, 2, 2.5 or 5 steps", () => {
  assert.deepEqual(niceTicks(540_000_000, 3).ticks, [0, 200_000_000, 400_000_000, 600_000_000])
  assert.equal(niceTicks(0).max, 1)
})

test("folds providers past three into Other and keeps colour order by size", () => {
  const stats = [
    day([{ providerID: "a", id: "m", input: 50 }, { providerID: "b", id: "m", input: 30 }]),
    day([{ providerID: "c", id: "m", input: 20 }, { providerID: "d", id: "m", input: 5 }, { providerID: "e", id: "m", input: 1 }]),
  ]
  const series = providerSeries(stats, "tokens", listValuation(() => undefined))
  assert.deepEqual(series.map((s) => s.key), ["a", "b", "c", "other"])
  assert.deepEqual(series[3]!.values, [0, 6])
})

test("values tokens at list price and counts cache savings", () => {
  const price = { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 }
  assert.equal(listValue(tokens(1_000_000, 1_000_000, 1_000_000), price), 3 + 15 + 0.3)
  assert.equal(cacheSavings(tokens(0, 0, 1_000_000), price), 2.7)
  assert.equal(listValue(tokens(1_000_000), undefined), 0)
  const sum = totals(day([{ providerID: "a", id: "m", input: 1_000_000 }]), listValuation(() => price))
  assert.equal(sum.processed, 1_000_000)
  assert.equal(sum.value, 3)
})
const CSV = [
  "day,user_type,user_id,user_name,provider,model,requests,input_tokens,output_tokens,cache_read_tokens,cache_write_5m_tokens,cache_write_1h_tokens,cost_micro_cents,cost_usd",
  "2026-11-24,service_account,svcacct_1,CI Pipeline,opencode,claude-sonnet-5-5,412,1830211,96402,5120330,210044,0,1512334800,15.123348",
  "2026-11-24,member,user_1,ada@example.com,opencode,claude-haiku-5-5,57,402118,31877,880012,0,0,214500000,2.145",
  '2026-11-23,member,user_1,"Ada, Lovelace",opencode,claude-sonnet-5-5,96,711560,48210,2204118,61022,10,587000000,5.87',
].join("\r\n")

test("reads the Console export by header, with quoted fields and exact micro-cent costs", () => {
  const rows = parseExport(CSV)
  assert.equal(rows.length, 3)
  assert.equal(rows[0]!.cost, 15.123348)
  assert.equal(rows[2]!.userName, "Ada, Lovelace")
  assert.equal(rows[2]!.cacheWrite, 61032)
})

test("turns the export into UTC-day buckets with charged cost", () => {
  const now = Date.parse("2026-11-25T15:00:00Z")
  assert.deepEqual(utcDays("7d", now).slice(-2), ["2026-11-24", "2026-11-25"])
  const { days, perDay, whole } = exportToStats(parseExport(CSV), "7d", now)
  assert.equal(days.length, 7)
  assert.equal(perDay[days.indexOf("2026-11-24")]!.steps, 469)
  assert.equal(whole.models.length, 2)
  assert.equal(whole.activeDays, 2)
  assert.equal(whole.sessions, 2)
  const sum = totals(whole, chargedValuation(() => undefined))
  assert.ok(Math.abs(sum.value - (15.123348 + 2.145 + 5.87)) < 1e-9)
})

test("counts only the people with usage inside the range", () => {
  const now = Date.parse("2026-11-25T15:00:00Z")
  const outside = `${CSV}\r\n2026-10-01,member,user_9,Old Member,opencode,claude-haiku-5-5,3,10,10,0,0,0,100,0.000001`
  assert.equal(exportToStats(parseExport(outside), "7d", now).whole.sessions, 2)
})
test("compact model rows sort by period tokens, not steps", () => {
  const models = [
    {
      model: { providerID: "opencode", id: "many-steps" },
      steps: 100,
      tokens: { input: 100, output: 0, reasoning: 0, cache: { read: 999, write: 0 } },
      cost: 0,
    },
    {
      model: { providerID: "opencode", id: "heavy" },
      steps: 2,
      tokens: { input: 1000, output: 100, reasoning: 0, cache: { read: 500, write: 50 } },
      cost: 0,
    },
  ]
  const groups = groupModels(models as never)
  assert.equal(modelUsageTokens(groups.find((group) => group.id === "many-steps")!), 100)
  assert.equal(modelUsageTokens(groups.find((group) => group.id === "heavy")!), 1150)
  assert.deepEqual(sortModelsByUsage(groups).map((group) => group.id), ["heavy", "many-steps"])
})

test("one row per model, whichever providers and variants it ran through", () => {
  // The shape the server reported: hy4-flash-free split three ways.
  const usage = (providerID: string, id: string, variant: string, steps: number, input: number, cost = 0) => ({
    model: { providerID, id, variant },
    steps,
    tokens: tokens(input, 10, 5),
    cost,
  })
  const models = [
    usage("opencode-go", "hungerg-free", "default", 1019, 900),
    usage("opencode", "hy4-flash-free", "default", 177, 100),
    usage("opencode-go", "hy4-flash-free", "default", 238, 300),
    usage("opencode-go", "hy4-flash-free", "high", 266, 400, 0.5),
  ]
  const groups = groupModels(models as never)
  assert.equal(groups.length, 2)
  const hy4 = groups.find((group) => group.id === "hy4-flash-free")!
  assert.equal(hy4.steps, 681)
  assert.equal(hy4.tokens.input, 800)
  assert.equal(hy4.tokens.output, 30)
  assert.equal(hy4.tokens.cache.read, 15)
  assert.equal(hy4.cost, 0.5)
  // Zen and Go are one provider; Go, with the most tokens, names the model.
  assert.deepEqual(hy4.providerIDs, ["opencode"])
  assert.equal(hy4.providerID, "opencode-go")
  assert.equal(variantSummary(hy4.variants, String), "Default 415 · High 266")
  // A model that ran as one variant lists none.
  assert.deepEqual(groups.find((group) => group.id === "hungerg-free")!.variants, [])
  // Rows sum each usage's own value.
  const rows = modelRows({ models } as never, chargedValuation(() => undefined))
  assert.equal(rows.find((row) => row.id === "hy4-flash-free")!.value, 0.5)
  assert.equal(rows.find((row) => row.id === "hy4-flash-free")!.free, false)
})
