import assert from "node:assert/strict"
import test from "node:test"
import type { SessionMessageInfo } from "@opencode/client/promise"
import {
  deriveStats,
  formatDuration,
  formatTokensPerSecond,
  sessionTokensPerSecond,
  speedOf,
  turnTokensPerSecond,
} from "../src/session-stats.ts"

const user = (id: string, created: number) => ({ id, type: "user", text: "q", time: { created } }) as unknown as SessionMessageInfo
const step = (
  id: string,
  time: { created: number; firstToken?: number; streamed?: number; completed?: number },
  output: number,
  tools: [number, number?][] = [],
  reasoning = 0,
) =>
  ({
    id,
    type: "assistant",
    agent: "build",
    model: { id: "m", providerID: "p" },
    time,
    tokens: { input: 10, output, reasoning, cache: { read: 0, write: 0 } },
    content: tools.map(([created, completed], index) => ({
      type: "tool",
      id: `${id}-t${index}`,
      name: "bash",
      state: { status: "completed", input: {}, content: [{ type: "text", text: "" }] },
      time: completed === undefined ? { created } : { created, completed },
    })),
  }) as unknown as SessionMessageInfo

test("folds a session the way DeepSeek Harness does, with OpenCode's speed", () => {
  const stats = deriveStats([
    user("u1", 0),
    step("a1", { created: 1_000, firstToken: 3_000, streamed: 4_500, completed: 5_000 }, 200, [[5_000, 6_500]], 100),
    step("a2", { created: 7_000, firstToken: 8_000, streamed: 9_500, completed: 10_000 }, 100),
    user("u2", 11_000),
    step("a3", { created: 12_000 }, 0),
  ])
  assert.equal(stats.turns, 2)
  assert.equal(stats.steps, 3)
  // LLM time sums settled steps only: (5−1) + (10−7) seconds.
  assert.equal(stats.llmMs, 7_000)
  assert.equal(stats.toolMs, 1_500)
  // TTFT averages the steps that recorded a first token: (2 + 1) / 2 seconds.
  assert.equal(stats.ttftMs / stats.ttftSteps, 1_500)
  // Speed counts output and reasoning, first token to end of stream: 400 tokens over (1.5 + 1.5) seconds.
  assert.equal(stats.decodeTokens, 400)
  assert.equal(stats.decodeMs, 3_000)
  assert.equal(sessionTokensPerSecond(stats)!.toFixed(3), "133.333")
})

test("matches OpenCode's per-answer speed and skips a turn still running", () => {
  const messages = [
    user("u1", 0),
    step("a1", { created: 1_000, firstToken: 2_000, streamed: 4_000, completed: 4_200 }, 300, [], 100),
    step("a2", { created: 5_000, firstToken: 5_500, streamed: 7_500, completed: 7_600 }, 400),
    user("u2", 8_000),
    step("a3", { created: 9_000, firstToken: 9_500 }, 50),
  ]
  // Turn 1: 800 tokens over (2 + 2) seconds. Turn 2 has not finished streaming, so it is skipped.
  assert.equal(turnTokensPerSecond(messages as never), 200)
  // Once it streams, the newest turn alone: 50 tokens over 0.5 s.
  const done = [...messages.slice(0, 4), step("a3", { created: 9_000, firstToken: 9_500, streamed: 10_000 }, 50)]
  assert.equal(turnTokensPerSecond(done as never), 100)
  assert.equal(turnTokensPerSecond([user("u", 0)] as never), undefined)
})

test("formats speed as OpenCode does and durations as DeepSeek Harness does", () => {
  assert.equal(formatTokensPerSecond(196, "en-US"), "196.0")
  assert.equal(formatTokensPerSecond(3.14, "en-US"), "3.1")
  assert.equal(formatTokensPerSecond(76.66, "es-ES"), "76,7")
  assert.equal(formatDuration(43_900), "43.9s")
  assert.equal(formatDuration(3_726_000), "62m6s")
  assert.equal(speedOf(deriveStats([user("u", 0)])), undefined)
})
