import assert from "node:assert/strict"
import test from "node:test"
import {
  activityWeeks,
  chipNumberWindow,
  chipReadings,
  duration,
  fillDays,
  fillUtcDays,
  mergeActivityDays,
  rangeBounds,
  sectorPath,
  shownPercent,
  tightest,
  usedTone,
  viewWindow,
  viewWindows,
  windowStart,
} from "../src/model.ts"

const HOUR = 3_600_000
const DAY = 24 * HOUR

test("windows start 5 hours, 7 days and one calendar month before their reset", () => {
  const reset = new Date(2026, 11, 26, 10, 0).getTime()
  assert.equal(windowStart("rolling", reset), reset - 5 * HOUR)
  assert.equal(windowStart("weekly", reset), reset - 7 * DAY)
  assert.equal(new Date(windowStart("monthly", reset)).getMonth(), 10)
})

test("a monthly window ending on the 29th–31st starts on the shorter month's last day", () => {
  const start = (reset: string) => new Date(windowStart("monthly", Date.parse(reset))).toISOString()
  assert.equal(start("2027-03-31T08:30:00.000Z"), "2027-02-28T08:30:00.000Z")
  assert.equal(start("2028-03-31T08:30:00.000Z"), "2028-02-29T08:30:00.000Z")
  assert.equal(start("2027-05-31T00:00:00.000Z"), "2027-04-30T00:00:00.000Z")
  assert.equal(start("2027-01-15T12:00:00.000Z"), "2026-12-15T12:00:00.000Z")
  assert.equal(start("2027-04-15T12:00:00.000Z"), "2027-03-15T12:00:00.000Z")
})

test("reads pace the way T3 Code does: usage against elapsed window time", () => {
  const reset = 10 * HOUR
  // 5h window from 5h to 10h; now at 6h → 20% elapsed.
  const now = 6 * HOUR
  assert.equal(viewWindow("rolling", { percent: 50, limited: false, resetsAt: reset }, now).pace, "ahead")
  assert.equal(viewWindow("rolling", { percent: 22, limited: false, resetsAt: reset }, now).pace, "even")
  assert.equal(viewWindow("rolling", { percent: 5, limited: false, resetsAt: reset }, now).pace, "under")
  assert.equal(viewWindow("rolling", { percent: 0, limited: false, resetsAt: reset }, now).pace, "idle")
  assert.equal(viewWindow("rolling", { percent: 100, limited: true, resetsAt: reset }, now).pace, "limited")
  const view = viewWindow("rolling", { percent: 22, limited: false, resetsAt: reset }, now)
  assert.equal(Math.round(view.elapsed), 20)
  assert.equal(view.left, 78)
})

test("projects when the allowance runs out, only if that is before the reset", () => {
  const reset = 10 * HOUR
  // 60% used in the first hour of five: runs out about 40 minutes later.
  const fast = viewWindow("rolling", { percent: 60, limited: false, resetsAt: reset }, 6 * HOUR)
  assert.ok(fast.runsOutAt && fast.runsOutAt < reset)
  assert.equal(Math.round((fast.runsOutAt! - 6 * HOUR) / 60_000), 40)
  assert.equal(fast.level, 1)
  const calm = viewWindow("rolling", { percent: 10, limited: false, resetsAt: reset }, 6 * HOUR)
  assert.equal(calm.runsOutAt, undefined)
  assert.equal(calm.level, 0)
})

test("picks the limited window first, then the fullest", () => {
  const now = 6 * HOUR
  const go = {
    rolling: { percent: 30, limited: false, resetsAt: 10 * HOUR },
    weekly: { percent: 100, limited: true, resetsAt: 3 * DAY },
    monthly: { percent: 50, limited: false, resetsAt: 20 * DAY },
  }
  const windows = viewWindows({ workspace: { id: "w", usageURL: "" }, go, budgets: [] }, now)
  assert.equal(tightest(windows)?.key, "weekly")
  assert.deepEqual(viewWindows({ workspace: { id: "w", usageURL: "" }, budgets: [] }, now), [])
})

test("formats durations compactly", () => {
  assert.equal(duration(30_000), "<1m")
  assert.equal(duration(45 * 60_000), "45m")
  assert.equal(duration(3 * HOUR + 12 * 60_000), "3h 12m")
  assert.equal(duration(2 * DAY + 4 * HOUR), "2d 4h")
  assert.equal(duration(2 * DAY), "2d")
})

test("fills every day of a range, zero where nothing ran", () => {
  const now = new Date(2026, 10, 25, 15).getTime()
  const { from, to } = rangeBounds("week", now)
  const days = fillDays([{ date: "2026-11-24", steps: 150 }], from, to)
  assert.equal(days.length, 8)
  assert.equal(days.find((day) => day.date === "2026-11-24")?.steps, 150)
  assert.equal(days[days.length - 1]!.date, "2026-11-25")
  const today = rangeBounds("today", now)
  assert.equal(new Date(today.from).getHours(), 0)
})

test("fills Console-style UTC days across month boundaries", () => {
  const days = fillUtcDays(
    [{ date: "2026-11-01", steps: 4 }],
    Date.parse("2026-10-31T12:00:00Z"),
    Date.parse("2026-11-01T12:00:00Z"),
  )
  assert.deepEqual(days, [{ date: "2026-10-31", steps: 0 }, { date: "2026-11-01", steps: 4 }])
})

test("merges Console and local activity without double-counting overlapping days", () => {
  const merged = mergeActivityDays(
    [{ date: "2026-11-24", steps: 20 }, { date: "2026-08-01", steps: 3 }],
    [{ date: "2026-11-24", steps: 35 }, { date: "2026-11-25", steps: 8 }],
  )
  assert.deepEqual(merged, [
    { date: "2026-08-01", steps: 3 },
    { date: "2026-11-24", steps: 35 },
    { date: "2026-11-25", steps: 8 },
  ])
})

test("lays days out in a Sunday-first contribution grid with intensity levels", () => {
  const days = fillDays(
    [{ date: "2026-11-24", steps: 100 }, { date: "2026-11-25", steps: 25 }],
    new Date(2026, 10, 23).getTime(),
    new Date(2026, 10, 25, 12).getTime(),
  )
  const weeks = activityWeeks(days, (date) => new Intl.DateTimeFormat("en", { month: "short" }).format(date))
  assert.equal(weeks.length, 1)
  assert.equal(weeks[0]!.month, "Nov")
  assert.equal(weeks[0]!.days[0]!.date, "2026-11-22")
  assert.equal(weeks[0]!.days[0]!.outside, true)
  assert.equal(weeks[0]!.days[2]!.steps, 100)
  assert.equal(weeks[0]!.days[2]!.level, 4)
  assert.equal(weeks[0]!.days[3]!.level, 1)
  assert.equal(weeks[0]!.days[1]!.steps, 0)
  assert.equal(weeks[0]!.days[1]!.level, 0)
  assert.equal(weeks[0]!.days[1]!.outside, undefined)
  assert.equal(weeks[0]!.days[4]!.outside, true)
})

test("a local year fills 52 whole contribution weeks, including months without activity", () => {
  const days = fillUtcDays(
    [{ date: "2026-11-24", steps: 10 }],
    Date.parse("2025-11-30T00:00:00Z"),
    Date.parse("2026-11-28T23:00:00Z"),
    370,
  )
  const weeks = activityWeeks(days, (date) => new Intl.DateTimeFormat("en", { month: "short" }).format(date))
  assert.equal(days.length, 364)
  assert.equal(weeks.length, 52)
  assert.equal(weeks[0]!.days.every((day) => !day.outside), true)
  assert.equal(weeks[weeks.length - 1]!.days.every((day) => !day.outside), true)
  assert.equal(weeks[0]!.month, "Nov")
  assert.equal(weeks.slice(-5).some((week) => week.month === "Nov"), true)
  assert.equal(weeks.flatMap((week) => week.days).find((day) => day.steps > 0)?.date, "2026-11-24")
})

test("a Sunday-only trailing week is hidden so the grid has no lone square", () => {
  const days = fillUtcDays(
    [{ date: "2026-11-29", steps: 12 }],
    Date.parse("2026-11-22T00:00:00Z"),
    Date.parse("2026-11-29T12:00:00Z"),
    370,
  )
  const weeks = activityWeeks(days, (date) => new Intl.DateTimeFormat("en", { month: "short" }).format(date))
  assert.equal(weeks.length, 2)
  assert.equal(weeks[1]!.days.every((day) => day.outside), true)
  assert.equal(weeks[1]!.days[0]!.steps, 12)
})

test("does not warn from the first sliver of a window", () => {
  // Monthly window, one day in: 7% used would extrapolate past 100%, but it is too early to say.
  const reset = 30 * DAY
  const view = viewWindow("monthly", { percent: 7, limited: false, resetsAt: reset }, reset - 29 * DAY)
  assert.equal(view.runsOutAt, undefined)
  assert.equal(view.level, 0)
})

test("a reading shows what is used or what is left, and a limited window is all used", () => {
  assert.equal(shownPercent({ used: 18, left: 82, limited: false }, "used"), 18)
  assert.equal(shownPercent({ used: 18, left: 82, limited: false }, "remaining"), 82)
  assert.equal(shownPercent({ used: 64, left: 36, limited: true }, "used"), 100)
  assert.equal(shownPercent({ used: 64, left: 36, limited: true }, "remaining"), 0)
})

test("the warning tone follows what is used, whatever the reading shows", () => {
  assert.equal(usedTone({ used: 18, limited: false }), undefined)
  assert.equal(usedTone({ used: 70, limited: false }), "warning")
  assert.equal(usedTone({ used: 90, limited: false }), "danger")
  assert.equal(usedTone({ used: 5, limited: true }), "danger")
})

test("the header chip rings the tighter short window and keeps the month in its centre", () => {
  const reset = 10 * DAY
  const now = reset - 2 * DAY
  const windows = viewWindows(
    {
      go: {
        rolling: { percent: 1, limited: false, resetsAt: now + 4 * HOUR },
        weekly: { percent: 18, limited: false, resetsAt: reset },
        monthly: { percent: 95, limited: false, resetsAt: reset + 20 * DAY },
      },
    } as never,
    now,
  )
  const { short, month } = chipReadings(windows)
  // The month is the fullest here, yet the ring stays on the short windows: the centre carries the month.
  assert.equal(short?.key, "weekly")
  assert.equal(month?.key, "monthly")
  // The chip's number reads the month by default, or the ring's window when chosen.
  assert.equal(chipNumberWindow({ short, month }, "monthly")?.key, "monthly")
  assert.equal(chipNumberWindow({ short, month }, "short")?.key, "weekly")
  // A missing reading falls back to the other window rather than leaving the chip blank.
  assert.equal(chipNumberWindow({ short }, "monthly")?.key, "weekly")
  assert.equal(chipNumberWindow({ month }, "short")?.key, "monthly")
})

test("draws the monthly centre as a pie sector from 12 o'clock", () => {
  assert.equal(sectorPath(8, 8, 3, 0), "")
  assert.equal(sectorPath(8, 8, 3, 25), "M8 8L8 5A3 3 0 0 1 11 8Z")
  assert.equal(sectorPath(8, 8, 3, 75), "M8 8L8 5A3 3 0 1 1 5 8Z")
  assert.match(sectorPath(8, 8, 3, 100), /^M8 5A3 3 0 1 1 8 11A3 3 0 1 1 8 5Z$/)
})