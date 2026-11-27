import type { SessionMessageInfo } from "@opencode/client/promise"

/**
 * Session statistics, folded exactly as DeepSeek Harness folds them (packages/client/ui-chat, StatsPills.tsx
 * `deriveStats` and contract/turn-metrics.ts `assistantStepReading`), read from OpenCode's messages:
 *
 * - turns: distinct user turns that got at least one assistant step;
 * - steps: assistant messages (one model request each);
 * - LLM time: Σ (completed − step start) over settled steps;
 * - tool time: Σ (result − call) over settled tool calls;
 * - TTFT: Σ (first token − step start) ÷ steps that recorded a first token;
 * - TPS: OpenCode's own measure (see `turnTokensPerSecond`) rather than DSH's, so the header agrees with the speed
 *   under each answer: Σ (output + reasoning tokens) ÷ Σ (streamed − first token), over steps whose stream ended.
 *
 * OpenCode's step start is the assistant message's `time.created`, its first token `time.firstToken`, the end of its
 * response body `time.streamed`, its end `time.completed`; completion tokens are `tokens.output` + `tokens.reasoning`.
 */
export interface SessionStats {
  readonly turns: number
  readonly steps: number
  readonly llmMs: number
  readonly toolMs: number
  readonly ttftMs: number
  readonly ttftSteps: number
  readonly decodeMs: number
  readonly decodeTokens: number
}

export const emptyStats: SessionStats = {
  turns: 0,
  steps: 0,
  llmMs: 0,
  toolMs: 0,
  ttftMs: 0,
  ttftSteps: 0,
  decodeMs: 0,
  decodeTokens: 0,
}

export function deriveStats(messages: readonly SessionMessageInfo[]): SessionStats {
  const turns = new Set<number>()
  let turn = 0
  let steps = 0
  let llmMs = 0
  let toolMs = 0
  let ttftMs = 0
  let ttftSteps = 0
  let decodeMs = 0
  let decodeTokens = 0
  for (const message of messages) {
    if (message.type === "user") {
      turn += 1
      continue
    }
    if (message.type !== "assistant") continue
    turns.add(turn)
    steps += 1
    const { created, firstToken, completed } = message.time
    if (completed !== undefined) llmMs += Math.max(0, completed - created)
    if (firstToken !== undefined) {
      ttftMs += Math.max(0, firstToken - created)
      ttftSteps += 1
    }
    // OpenCode's span: first token (request dispatch for steps older than the field) to the end of the stream.
    const { streamed } = message.time
    if (streamed !== undefined) {
      decodeMs += Math.max(0, streamed - (firstToken ?? created))
      decodeTokens += (message.tokens?.output ?? 0) + (message.tokens?.reasoning ?? 0)
    }
    for (const part of message.content) {
      if (part.type === "tool" && part.time.completed !== undefined) toolMs += Math.max(0, part.time.completed - part.time.created)
    }
  }
  return { turns: turns.size, steps, llmMs, toolMs, ttftMs, ttftSteps, decodeMs, decodeTokens }
}

/** OpenCode's tok/s text: always one decimal, in the app's locale ("196.0"). */
export function formatTokensPerSecond(tps: number, locale?: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.max(0, tps))
}

/** The session's tokens per second, or undefined while no step has streamed output. */
export const sessionTokensPerSecond = (stats: SessionStats) =>
  stats.decodeMs > 0 && stats.decodeTokens > 0 ? stats.decodeTokens / (stats.decodeMs / 1000) : undefined

/** The session's speed as text, or undefined while no step has streamed output. */
export const speedOf = (stats: SessionStats, locale?: string) => {
  const tps = sessionTokensPerSecond(stats)
  return tps === undefined ? undefined : formatTokensPerSecond(tps, locale)
}

/** The message fields OpenCode's turn speed reads. */
interface TurnMessage {
  readonly id: string
  readonly type: string
  readonly time: { readonly created: number; readonly firstToken?: number; readonly streamed?: number }
  readonly tokens?: { readonly output: number; readonly reasoning: number }
}

/**
 * The speed OpenCode prints under the newest answer that has one: a port of `SessionTurn.tokensPerSecond`
 * (@opencode/util 2.4.1). A turn's steps are the assistant messages after its prompt; the rate is undefined until
 * every step has streamed, so a turn still running shows the one before it.
 */
export function turnTokensPerSecond(messages: readonly TurnMessage[]): number | undefined {
  const legacy = !messages.some((message) => message.type === "idle")
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].type !== "assistant") continue
    const start = inputIndex(messages, index + 1, legacy)
    const steps = messages.slice(start + 1, index + 1).filter((message) => message.type === "assistant")
    const durations = steps.flatMap((step) =>
      step.time.streamed === undefined ? [] : [Math.max(0, step.time.streamed - (step.time.firstToken ?? step.time.created))],
    )
    const total = durations.reduce((sum, value) => sum + value, 0)
    const output = steps.reduce((sum, step) => sum + (step.tokens?.output ?? 0) + (step.tokens?.reasoning ?? 0), 0)
    if (steps.length > 0 && durations.length === steps.length && output > 0 && total > 0) return output / (total / 1000)
    // Skip to the turn before this one.
    index = Math.max(0, start)
  }
  return undefined
}

/** OpenCode's turn boundary: the nearest prompt in sessions without idle markers, else the first prompt after one. */
function inputIndex(messages: readonly TurnMessage[], end: number, legacy: boolean) {
  let input = -1
  for (let index = end - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.type === "idle") return input
    if (message.type !== "user" && message.type !== "synthetic") continue
    if (legacy) return index
    input = index
  }
  return input
}

/** DSH's compact duration: "45.2s" under a minute, "2m42s" from there on. */
export function formatDuration(ms: number) {
  const seconds = ms / 1000
  if (seconds < 60) return `${Math.round(seconds * 10) / 10}s`
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}m${whole % 60}s`
}
