import assert from "node:assert/strict"
import test from "node:test"
import { duration, fillDays, rangeBounds, tightest, viewWindow, viewWindows, windowStart } from "../src/model.ts"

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

test("does not warn from the first sliver of a window", () => {
  // Monthly window, one day in: 7% used would extrapolate past 100%, but it is too early to say.
  const reset = 30 * DAY
  const view = viewWindow("monthly", { percent: 7, limited: false, resetsAt: reset }, reset - 29 * DAY)
  assert.equal(view.runsOutAt, undefined)
  assert.equal(view.level, 0)
})
