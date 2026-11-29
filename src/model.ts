import type { UsageLimitsInfo, UsageLimitsMeter } from "@opencode/client/promise"

/** The three OpenCode Go windows, in the order the panel lists them. */
export const WINDOWS = ["rolling", "weekly", "monthly"] as const
export type WindowKey = (typeof WINDOWS)[number]

const HOUR = 3_600_000
const DAY = 24 * HOUR

/**
 * When a window started: 5 hours or 7 days before its reset, and one calendar month before for the monthly one.
 * The month is counted in UTC and clamped to the shorter month's last day: a reset on 31 March started on 28 (or 29)
 * February, not on 3 March as `setMonth` would overflow to.
 */
export function windowStart(key: WindowKey, resetsAt: number) {
  if (key === "rolling") return resetsAt - 5 * HOUR
  if (key === "weekly") return resetsAt - 7 * DAY
  const end = new Date(resetsAt)
  const year = end.getUTCFullYear()
  const month = end.getUTCMonth() - 1
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return Date.UTC(
    year,
    month,
    Math.min(end.getUTCDate(), lastDay),
    end.getUTCHours(),
    end.getUTCMinutes(),
    end.getUTCSeconds(),
    end.getUTCMilliseconds(),
  )
}

export type Pace = "limited" | "ahead" | "even" | "under" | "idle"

export interface WindowView {
  readonly key: WindowKey
  /** Share of the allowance used, 0–100. */
  readonly used: number
  /** Share of the allowance left, 0–100. */
  readonly left: number
  /** Share of the window's time that has passed, 0–100: where an even pace would be now. */
  readonly elapsed: number
  readonly limited: boolean
  readonly resetsAt: number
  readonly pace: Pace
  /** At the current pace, when the allowance runs out, if that is before the reset. */
  readonly runsOutAt?: number
  /** 0 calm, 1 watch (≥75%), 2 critical (≥90% or limited). */
  readonly level: 0 | 1 | 2
}

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value))

/**
 * One window as the panel shows it, with T3 Code's pace reading: usage is compared with how much of the window has
 * passed, so 40% used at 20% of the window is "ahead of pace" even though 60% is left.
 */
export function viewWindow(key: WindowKey, meter: UsageLimitsMeter, now: number): WindowView {
  const used = clamp(meter.percent)
  const start = windowStart(key, meter.resetsAt)
  const length = Math.max(1, meter.resetsAt - start)
  const elapsed = clamp(((now - start) / length) * 100)
  const delta = used - elapsed
  const pace: Pace = meter.limited
    ? "limited"
    : used < 1
      ? "idle"
      : delta > 10
        ? "ahead"
        : delta < -10
          ? "under"
          : "even"
  // Projecting from the first sliver of a window is noise (7% on day one of a month is not a warning), so only
  // project once a tenth of the window has passed and a fifth of the allowance is used.
  let runsOutAt: number | undefined
  if (!meter.limited && used >= 20 && used < 100 && elapsed >= 10) {
    const perMs = used / Math.max(1, now - start)
    const at = now + (100 - used) / perMs
    if (at < meter.resetsAt) runsOutAt = at
  }
  const level = meter.limited || used >= 90 ? 2 : used >= 75 || (runsOutAt && used >= 50) ? 1 : 0
  return {
    key,
    used,
    left: 100 - used,
    elapsed,
    limited: meter.limited,
    resetsAt: meter.resetsAt,
    pace,
    level,
    ...(runsOutAt ? { runsOutAt } : {}),
  }
}

export function viewWindows(info: UsageLimitsInfo | null | undefined, now: number): WindowView[] {
  const go = info?.go
  if (!go) return []
  return WINDOWS.map((key) => viewWindow(key, go[key], now))
}

/** The window that binds first: a limited one, else the fullest, else the one that runs out soonest. */
export function tightest(windows: readonly WindowView[]): WindowView | undefined {
  return [...windows].sort(
    (a, b) =>
      Number(b.limited) - Number(a.limited) ||
      b.level - a.level ||
      b.used - a.used ||
      (a.runsOutAt ?? Infinity) - (b.runsOutAt ?? Infinity),
  )[0]
}

/** What a reading shows: the share used, or the share left. */
export type Display = "used" | "remaining"

/** The percentage a window shows in `mode`, 0–100. A limited window is all used, nothing left. */
export function shownPercent(view: Pick<WindowView, "used" | "left" | "limited">, mode: Display) {
  if (view.limited) return mode === "used" ? 100 : 0
  return clamp(mode === "used" ? view.used : view.left)
}

/** The tone a reading takes, from what is used whatever it shows: watch from 70%, critical from 90% or limited. */
export function usedTone(view: Pick<WindowView, "used" | "limited">): "warning" | "danger" | undefined {
  if (view.limited || view.used >= 90) return "danger"
  return view.used >= 70 ? "warning" : undefined
}

/**
 * The header chip's two readings: the outer ring is the tighter of the 5-hour and weekly windows, the centre the
 * monthly one, so the month is always in view without a second chip.
 */
export function chipReadings(windows: readonly WindowView[]) {
  return {
    short: tightest(windows.filter((view) => view.key !== "monthly")),
    month: windows.find((view) => view.key === "monthly"),
  }
}

/** Which window the header chip's number reads: the monthly one (the centre pie) or the ring's 5-hour/weekly one. */
export type ChipNumber = "monthly" | "short"

/** The window behind the chip's number; when the chosen one has no reading, the other one. */
export function chipNumberWindow(readings: { short?: WindowView; month?: WindowView }, choice: ChipNumber) {
  return choice === "monthly" ? (readings.month ?? readings.short) : (readings.short ?? readings.month)
}

/** SVG path of a pie sector from 12 o'clock, clockwise, `percent` of a full turn; a full disc at 100. */
export function sectorPath(cx: number, cy: number, r: number, percent: number) {
  const share = clamp(percent) / 100
  if (share <= 0) return ""
  if (share >= 1) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx} ${cy + r}A${r} ${r} 0 1 1 ${cx} ${cy - r}Z`
  const angle = share * 2 * Math.PI
  const x = cx + r * Math.sin(angle)
  const y = cy - r * Math.cos(angle)
  const round = (value: number) => Math.round(value * 1000) / 1000
  return `M${cx} ${cy}L${cx} ${cy - r}A${r} ${r} 0 ${share > 0.5 ? 1 : 0} 1 ${round(x)} ${round(y)}Z`
}

/** "3h 12m", "2d 4h", "45m", "<1m". */
export function duration(ms: number) {
  if (ms < 60_000) return "<1m"
  const minutes = Math.round(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  return `${mins}m`
}

export type Range = "today" | "week" | "month"

/** The stats range: from local midnight today, or the last 7 or 30 days through now. */
export function rangeBounds(range: Range, now: number) {
  if (range === "today") {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    return { from: start.getTime(), to: now }
  }
  return { from: now - (range === "week" ? 7 : 30) * DAY, to: now }
}

/** Every day of the range, oldest first, filled with zero where there was no activity. */
export function fillDays(activity: readonly { date: string; steps: number }[], from: number, to: number, limit = 62) {
  const steps = new Map(activity.map((day) => [day.date, day.steps]))
  const days: { date: string; steps: number }[] = []
  const cursor = new Date(from)
  cursor.setHours(0, 0, 0, 0)
  const end = new Date(to)
  while (cursor <= end && days.length < limit) {
    const date = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`
    days.push({ date, steps: steps.get(date) ?? 0 })
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

/** UTC calendar days, for Console exports and local stats requested in the same time zone. */
export function fillUtcDays(activity: readonly { date: string; steps: number }[], from: number, to: number, limit = 62) {
  const steps = new Map(activity.map((day) => [day.date, day.steps]))
  const days: { date: string; steps: number }[] = []
  const cursor = new Date(from)
  cursor.setUTCHours(0, 0, 0, 0)
  const end = new Date(to)
  while (cursor <= end && days.length < limit) {
    const date = cursor.toISOString().slice(0, 10)
    days.push({ date, steps: steps.get(date) ?? 0 })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return days
}

/** Console covers every device while local stats can be fresher; keep the larger count without adding both. */
export function mergeActivityDays(
  local: readonly { date: string; steps: number }[],
  remote: readonly { date: string; steps: number }[] = [],
) {
  const merged = new Map(remote.map((day) => [day.date, day.steps]))
  for (const day of local) merged.set(day.date, Math.max(merged.get(day.date) ?? 0, day.steps))
  return [...merged].map(([date, steps]) => ({ date, steps })).sort((a, b) => a.date.localeCompare(b.date))
}

/** One square of the GitHub-style activity grid. Level 0 is empty; 1–4 are increasing activity. */
export interface ActivityDay {
  date: string
  steps: number
  level: 0 | 1 | 2 | 3 | 4
  /** Outside the filled range: the square is left blank. */
  outside?: boolean
}

/** A Sunday-first column of the grid, optionally labelled with the month it starts. */
export interface ActivityWeek {
  days: ActivityDay[]
  month?: string
}

/**
 * Lay days out like GitHub's contribution graph: one column per week, Sunday at the top. Intensity is spread over
 * the busiest day in the range, and a month label sits on the first column of each month.
 */
export function activityWeeks(
  days: readonly { date: string; steps: number }[],
  monthName: (date: Date) => string,
): ActivityWeek[] {
  if (days.length === 0) return []
  const byDate = new Map(days.map((day) => [day.date, day.steps]))
  const peak = Math.max(1, ...days.map((day) => day.steps))
  const first = new Date(`${days[0]!.date}T12:00:00`)
  const last = new Date(`${days[days.length - 1]!.date}T12:00:00`)
  const cursor = new Date(first)
  cursor.setDate(cursor.getDate() - cursor.getDay())
  const end = new Date(last)
  end.setDate(end.getDate() + (6 - end.getDay()))
  const weeks: ActivityWeek[] = []
  while (cursor <= end) {
    const week: ActivityWeek = { days: [] }
    for (let i = 0; i < 7; i++) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`
      const steps = byDate.get(key)
      const outside = cursor < first || cursor > last
      week.days.push({
        date: key,
        steps: steps ?? 0,
        level: !steps ? 0 : (Math.min(4, Math.max(1, Math.ceil((steps / peak) * 4))) as 1 | 2 | 3 | 4),
        ...(outside ? { outside: true } : {}),
      })
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  }
  // A trailing week with a single in-range day (today on a Sunday) reads as a lone square. Hide that column:
  // its steps still count in the total, but the grid ends on the last full week.
  const trailing = weeks[weeks.length - 1]
  if (trailing && trailing.days.filter((day) => !day.outside).length === 1) {
    for (const day of trailing.days) day.outside = true
  }
  let lastMonth = ""
  let lastLabelWeek = -3
  for (let index = 0; index < weeks.length; index++) {
    const week = weeks[index]!
    const day = week.days.find((cell) => !cell.outside)
    if (!day) continue
    const date = new Date(`${day.date}T12:00:00`)
    const name = monthName(date)
    // Skip a label that would sit right next to the previous one, as GitHub does.
    if (index === 0 || (date.getDate() <= 7 && name !== lastMonth && index - lastLabelWeek >= 3)) {
      week.month = name
      lastMonth = name
      lastLabelWeek = index
    }
  }
  return weeks
}

export const totalTokens = (tokens: { input: number; output: number; reasoning: number; cache: { read: number; write: number } }) =>
  tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write
