import type { ModelInfo, SessionStatsInfo, SessionStatsModelUsage, TokenUsageInfo } from "@opencode/client/promise"

/* ------------------------------------------------------------------------------------------------------------------
   The usage report: time buckets, per-provider series, list-price value and cache savings.
   ------------------------------------------------------------------------------------------------------------------ */

export type ReportRange = "day" | "week" | "month" | "quarter"
export type Metric = "tokens" | "cost"

const HOUR = 3_600_000

export interface Bucket {
  readonly from: number
  readonly to: number
}

/** Hourly buckets for the past 24 hours; local-midnight days for the rest, the last one ending now. */
export function buckets(range: ReportRange, now: number): Bucket[] {
  if (range === "day") {
    const end = new Date(now)
    end.setMinutes(0, 0, 0)
    const list: Bucket[] = []
    for (let index = 23; index >= 0; index--) {
      const from = end.getTime() - index * HOUR
      list.push({ from, to: index === 0 ? now : from + HOUR })
    }
    return list
  }
  const days = range === "week" ? 7 : range === "month" ? 30 : 90
  const list: Bucket[] = []
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  for (let index = 0; index < days; index++) {
    const from = new Date(start)
    from.setDate(start.getDate() + index)
    const to = new Date(from)
    to.setDate(from.getDate() + 1)
    list.push({ from: from.getTime(), to: Math.min(to.getTime(), now) })
  }
  return list
}

/** Every token the provider processed: fresh input, output, reasoning and cache traffic. */
export const processed = (tokens: TokenUsageInfo) =>
  tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write

export interface Price {
  readonly input: number
  readonly output: number
  readonly cacheRead: number
  readonly cacheWrite: number
}

/** The model's list price per million tokens (its base tier), or undefined when the app has none. */
export function priceOf(models: readonly ModelInfo[], providerID: string, id: string): Price | undefined {
  // A Console export names Go models under its own provider id; fall back to the model id alone.
  const model =
    models.find((item) => item.providerID === providerID && item.id === id) ?? models.find((item) => item.id === id)
  const cost = model?.cost?.find((tier) => !tier.tier) ?? model?.cost?.[0]
  if (!cost) return undefined
  return { input: cost.input, output: cost.output, cacheRead: cost.cache.read, cacheWrite: cost.cache.write }
}

/** What the tokens would cost at list price; reasoning bills as output. */
export function listValue(tokens: TokenUsageInfo, price: Price | undefined) {
  if (!price) return 0
  return (
    (tokens.input * price.input +
      (tokens.output + tokens.reasoning) * price.output +
      tokens.cache.read * price.cacheRead +
      tokens.cache.write * price.cacheWrite) /
    1_000_000
  )
}

/** What reading from the cache saved against paying full input price for the same tokens. */
export function cacheSavings(tokens: TokenUsageInfo, price: Price | undefined) {
  if (!price) return 0
  return (tokens.cache.read * Math.max(0, price.input - price.cacheRead)) / 1_000_000
}

export type Pricing = (providerID: string, id: string) => Price | undefined

/**
 * How a usage row turns into money. Local stats are valued at list price; a Console export carries what was
 * actually charged, which is what its report shows.
 */
export interface Valuation {
  value(usage: SessionStatsModelUsage): number
  savings(usage: SessionStatsModelUsage): number
  priced(usage: SessionStatsModelUsage): boolean
  free(usage: SessionStatsModelUsage): boolean
}

export function listValuation(pricing: Pricing): Valuation {
  const price = (usage: SessionStatsModelUsage) => pricing(usage.model.providerID, usage.model.id)
  return {
    value: (usage) => listValue(usage.tokens, price(usage)),
    savings: (usage) => cacheSavings(usage.tokens, price(usage)),
    priced: (usage) => !!price(usage),
    free: (usage) => {
      const value = price(usage)
      return !!value && value.input === 0 && value.output === 0
    },
  }
}

export function chargedValuation(pricing: Pricing): Valuation {
  const price = (usage: SessionStatsModelUsage) => pricing(usage.model.providerID, usage.model.id)
  return {
    value: (usage) => usage.cost,
    savings: (usage) => cacheSavings(usage.tokens, price(usage)),
    priced: () => true,
    free: (usage) => usage.cost === 0,
  }
}

/** OpenCode's provider family: Zen (`opencode`) and Go (`opencode-go`) report as one provider. */
export const OPENCODE = "opencode"

/** The provider a usage counts under: the OpenCode family as one, any other provider as itself. */
export const providerKey = (providerID: string) => (providerID === "opencode-go" ? OPENCODE : providerID)

export const measure = (usage: SessionStatsModelUsage, metric: Metric, valuation: Valuation) =>
  metric === "tokens" ? processed(usage.tokens) : valuation.value(usage)

export interface Series {
  readonly key: string
  readonly values: readonly number[]
  readonly total: number
}

/**
 * One series per provider across the buckets, largest first. Past `max` providers the rest fold into "other", so
 * the chart never needs a generated colour.
 */
export function providerSeries(
  stats: readonly (SessionStatsInfo | undefined)[],
  metric: Metric,
  valuation: Valuation,
  max = 3,
): Series[] {
  const byProvider = new Map<string, number[]>()
  stats.forEach((bucket, index) => {
    for (const usage of bucket?.models ?? []) {
      const key = providerKey(usage.model.providerID)
      const values = byProvider.get(key) ?? new Array<number>(stats.length).fill(0)
      values[index] = (values[index] ?? 0) + measure(usage, metric, valuation)
      byProvider.set(key, values)
    }
  })
  const all = [...byProvider].map(([key, values]) => ({ key, values, total: values.reduce((sum, value) => sum + value, 0) }))
  all.sort((a, b) => b.total - a.total)
  if (all.length <= max + 1) return all
  const kept = all.slice(0, max)
  const rest = all.slice(max)
  const other = new Array<number>(stats.length).fill(0)
  for (const series of rest) series.values.forEach((value, index) => (other[index] = (other[index] ?? 0) + value))
  return [...kept, { key: "other", values: other, total: other.reduce((sum, value) => sum + value, 0) }]
}

/** One model's usage, whichever providers and variants it ran through. */
export interface ModelGroup {
  readonly id: string
  /** The provider (as it ran) with the most tokens, which names the model. */
  readonly providerID: string
  /** Every provider it ran through, the OpenCode family counted once (`providerKey`), most tokens first. */
  readonly providerIDs: readonly string[]
  /** Steps per variant, most first; empty when it only ran as one. */
  readonly variants: readonly { readonly name: string; readonly steps: number }[]
  readonly usages: readonly SessionStatsModelUsage[]
  readonly tokens: TokenUsageInfo
  readonly steps: number
  readonly cost: number
}

const emptyTokens = (): TokenUsageInfo => ({ input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } })

/**
 * The server reports usage per provider, model and variant (`hy4-flash-free` through OpenCode Go at `high`, the same
 * through Go at `default`, the same through OpenCode Zen). One model is one row: its usages summed, its providers and
 * variants kept for the row's detail.
 */
export function groupModels(models: readonly SessionStatsModelUsage[]): ModelGroup[] {
  const groups = new Map<string, SessionStatsModelUsage[]>()
  for (const usage of models) groups.set(usage.model.id, [...(groups.get(usage.model.id) ?? []), usage])
  return [...groups].map(([id, usages]) => {
    const tokens = emptyTokens()
    const byProvider = new Map<string, number>()
    const byRawProvider = new Map<string, number>()
    const byVariant = new Map<string, number>()
    let steps = 0
    let cost = 0
    for (const usage of usages) {
      tokens.input += usage.tokens.input
      tokens.output += usage.tokens.output
      tokens.reasoning += usage.tokens.reasoning
      tokens.cache.read += usage.tokens.cache.read
      tokens.cache.write += usage.tokens.cache.write
      steps += usage.steps
      cost += usage.cost
      const family = providerKey(usage.model.providerID)
      byProvider.set(family, (byProvider.get(family) ?? 0) + processed(usage.tokens))
      byRawProvider.set(usage.model.providerID, (byRawProvider.get(usage.model.providerID) ?? 0) + processed(usage.tokens))
      const variant = usage.model.variant ?? "default"
      byVariant.set(variant, (byVariant.get(variant) ?? 0) + usage.steps)
    }
    const providerIDs = [...byProvider].sort((a, b) => b[1] - a[1]).map(([provider]) => provider)
    const providerID = [...byRawProvider].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
    const variants =
      byVariant.size > 1 ? [...byVariant].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, steps: count })) : []
    return { id, providerID, providerIDs, variants, usages, tokens, steps, cost }
  })
}

/** Tokens shown in the compact Models rows: everything except reused cache reads. */
export const modelUsageTokens = (model: Pick<ModelGroup, "tokens">) =>
  model.tokens.input + model.tokens.output + model.tokens.reasoning + model.tokens.cache.write

/** Most used first for the selected period; steps only break a token tie. */
export const sortModelsByUsage = (models: readonly ModelGroup[]) =>
  [...models].sort((a, b) =>
    modelUsageTokens(b) - modelUsageTokens(a) || b.steps - a.steps || a.id.localeCompare(b.id),
  )

/** "High 266 · Default 238": a model's steps per variant, as the model picker names its variants. */
export function variantSummary(variants: ModelGroup["variants"], count: (value: number) => string) {
  return variants.map((variant) => `${variant.name.charAt(0).toUpperCase()}${variant.name.slice(1)} ${count(variant.steps)}`).join(" · ")
}

export interface ModelRow extends ModelGroup {
  readonly value: number
  readonly priced: boolean
  readonly free: boolean
}

/** The range's models, one row each, with their value summed over the providers they ran through. */
export function modelRows(stats: SessionStatsInfo | undefined, valuation: Valuation): ModelRow[] {
  return groupModels(stats?.models ?? []).map((group) => ({
    ...group,
    value: group.usages.reduce((sum, usage) => sum + valuation.value(usage), 0),
    priced: group.usages.some((usage) => valuation.priced(usage)),
    free: group.usages.every((usage) => valuation.free(usage)),
  }))
}

export interface Totals {
  readonly processed: number
  readonly cachedInput: number
  readonly uncachedInput: number
  readonly output: number
  readonly reasoning: number
  readonly cacheWrite: number
  readonly value: number
  readonly savings: number
}

export function totals(stats: SessionStatsInfo | undefined, valuation: Valuation): Totals {
  const sum = { processed: 0, cachedInput: 0, uncachedInput: 0, output: 0, reasoning: 0, cacheWrite: 0, value: 0, savings: 0 }
  for (const usage of stats?.models ?? []) {
    sum.processed += processed(usage.tokens)
    sum.cachedInput += usage.tokens.cache.read
    sum.uncachedInput += usage.tokens.input
    sum.output += usage.tokens.output
    sum.reasoning += usage.tokens.reasoning
    sum.cacheWrite += usage.tokens.cache.write
    sum.value += valuation.value(usage)
    sum.savings += valuation.savings(usage)
  }
  return sum
}

/* ------------------------------------------------------------------------------------------------------------------
   Chart geometry
   ------------------------------------------------------------------------------------------------------------------ */

/**
 * A smooth SVG path through the points with monotone cubic interpolation (Fritsch–Carlson): curves round off like
 * the reference charts but never overshoot, so a spike never dips below zero beside it.
 */
export function monotonePath(points: readonly (readonly [number, number])[]) {
  const n = points.length
  if (n === 0) return ""
  if (n === 1) return `M${points[0]![0]},${points[0]![1]}`
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1]![0] - points[i]![0])
    slope.push((points[i + 1]![1] - points[i]![1]) / (dx[i] || 1))
  }
  const tangent: number[] = [slope[0]!]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1]!
    const b = slope[i]!
    if (a * b <= 0) tangent.push(0)
    else {
      const w1 = 2 * dx[i]! + dx[i - 1]!
      const w2 = dx[i]! + 2 * dx[i - 1]!
      tangent.push((w1 + w2) / (w1 / a + w2 / b))
    }
  }
  tangent.push(slope[n - 2]!)
  let d = `M${points[0]![0]},${points[0]![1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    const h = dx[i]! / 3
    d += `C${x0 + h},${y0 + tangent[i]! * h},${x1 - h},${y1 - tangent[i + 1]! * h},${x1},${y1}`
  }
  return d
}

/** A "nice" axis maximum and its tick values: 1, 2 or 5 times a power of ten, split in `count` steps. */
export function niceTicks(max: number, count = 3) {
  if (max <= 0) return { max: 1, ticks: [0, 1] }
  const raw = max / count
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((value) => value >= raw) ?? 10 * power
  const top = step * Math.ceil(max / step)
  const ticks: number[] = []
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(value)
  return { max: top, ticks }
}

/** Nearest data point for a pointer x in the SVG's own pixel space, clamped inside the plot. */
export function chartIndex(px: number, left: number, width: number, count: number) {
  if (count <= 1 || width <= 0) return 0
  const index = Math.round(((px - left) / width) * (count - 1))
  return Math.min(count - 1, Math.max(0, index))
}
