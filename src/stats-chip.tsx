import { usePlugin, type SlotMap } from "@opencode/plugin/gui"
import type { SessionMessageInfo } from "@opencode/client/promise"
import { createEffect, createMemo, createSignal, createUniqueId, on, onCleanup, Show } from "solid-js"
import type definition from "./gui"
import { deriveStats, formatDuration, formatTokensPerSecond, speedOf, turnTokensPerSecond } from "./session-stats"

/** Pages of history read once per session, so the totals cover the whole session, not only the loaded window. */
const PAGE = 200
const MAX_PAGES = 50
const history = new Map<string, SessionMessageInfo[]>()
const remember = (key: string, value: SessionMessageInfo[]) => {
  history.set(key, value)
  if (history.size > 50) {
    const oldest = history.keys().next().value
    if (oldest !== undefined) history.delete(oldest)
  }
}

/** The session an app event is about, from the shapes its events carry. */
function eventSession(details: unknown): string | undefined {
  const data = (details as { data?: Record<string, unknown> } | undefined)?.data
  if (!data) return undefined
  if (typeof data.sessionID === "string") return data.sessionID
  for (const key of ["info", "message", "part"]) {
    const value = data[key] as { sessionID?: unknown } | undefined
    if (typeof value?.sessionID === "string") return value.sessionID
  }
  return undefined
}

/**
 * Session statistics, as DeepSeek Harness's activity pill: the session's decode speed in the header, and on click
 * its turns and steps, LLM time, tool time, average time to first token and tokens per second.
 */
export function StatsChip(props: { input: SlotMap["session.header"] }) {
  const ctx = usePlugin<typeof definition>()
  const session = () => props.input.session
  const data = () => session().server.data
  const key = () => `${session().server.id}\n${session().id}`

  const [version, setVersion] = createSignal(0)
  const bump = () => setVersion((value) => value + 1)
  const [past, setPast] = createSignal<SessionMessageInfo[]>([])

  createEffect(
    on(key, (current) => {
      const id = session().id
      const stop = data().listen(({ details }) => {
        if (eventSession(details) === id) bump()
      })
      onCleanup(stop)
      setPast(history.get(current) ?? [])
      if (history.has(current)) return
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      void (async () => {
        const all: SessionMessageInfo[] = []
        let cursor: string | undefined
        for (let page = 0; page < MAX_PAGES; page++) {
          const result = await session().server.client.message.list(
            cursor ? { sessionID: id, cursor } : { sessionID: id, order: "asc", limit: PAGE },
            { signal: controller.signal },
          )
          all.push(...result.data)
          const next = result.cursor.next ?? undefined
          if (!next || result.data.length === 0) break
          cursor = next
        }
        if (controller.signal.aborted) return
        remember(current, all)
        setPast(all)
      })().catch(() => {})
    }),
  )

  // History read once, overlaid with the live window the app keeps for this session.
  const messages = createMemo(() => {
    version()
    const merged = new Map(past().map((message) => [message.id, message]))
    try {
      for (const message of data().session.message.list(session().id)) merged.set(message.id, message)
    } catch {
      // A session the app has not loaded yet: the history alone.
    }
    return [...merged.values()].sort((a, b) => a.time.created - b.time.created || a.id.localeCompare(b.id))
  })
  const stats = createMemo(() => deriveStats(messages()))
  const locale = () => ctx.locale.locale()
  // The header shows the speed OpenCode prints under the newest answer; the session's speed is in the details.
  const turnSpeed = createMemo(() => {
    const tps = turnTokensPerSecond(messages())
    return tps === undefined ? undefined : formatTokensPerSecond(tps, locale())
  })
  const sessionSpeed = () => speedOf(stats(), locale())
  const speed = () => turnSpeed() ?? sessionSpeed()
  const counts = () => ctx.t("stats.counts", { turns: stats().turns, steps: stats().steps })
  const text = () => (speed() ? `${counts()} · ${ctx.t("stats.speed", { tps: speed()! })}` : counts())

  const id = `gu-stats-${createUniqueId()}`
  const anchor = `--gu-stats-${id}`
  let popup: HTMLDivElement | undefined
  const [open, setOpen] = createSignal(false)
  createEffect(() => {
    if (!props.input.active && popup?.matches(":popover-open")) popup.hidePopover()
  })

  return (
    <Show when={stats().steps > 0}>
      <button
        type="button"
        data-component="button-v2"
        data-variant="ghost-muted"
        data-size="normal"
        class="gu-chip gu-stats-chip"
        style={{ "anchor-name": anchor }}
        aria-label={text()}
        aria-haspopup="dialog"
        aria-expanded={open()}
        title={open() ? undefined : text()}
        popovertarget={id}
      >
        <ctx.ui.Icon name="window-analytics" size="small" />
        <Show when={!props.input.compact}>
          <span class="gu-chip-text">{speed() ? ctx.t("stats.speed", { tps: speed()! }) : counts()}</span>
        </Show>
      </button>
      <div
        ref={popup}
        id={id}
        class="gu-stats-popup"
        style={{ "position-anchor": anchor }}
        popover="auto"
        role="dialog"
        aria-label={ctx.t("stats.title")}
        onBeforeToggle={(event) => setOpen(event.newState === "open")}
      >
        <div class="gu-stats-title">
          <span class="gu-stats-title-label">
            <ctx.ui.Icon name="window-analytics" size="small" />
            {ctx.t("stats.title")}
          </span>
          <span class="gu-stats-title-value">{counts()}</span>
        </div>
        <div class="gu-stats-rule" aria-hidden="true" />
        <dl class="gu-stats-details">
          <Show when={stats().llmMs > 0}>
            <dt>{ctx.t("stats.llm")}</dt>
            <dd>{formatDuration(stats().llmMs)}</dd>
          </Show>
          <Show when={stats().toolMs > 0}>
            <dt>{ctx.t("stats.tool")}</dt>
            <dd>{formatDuration(stats().toolMs)}</dd>
          </Show>
          <Show when={stats().ttftSteps > 0}>
            <dt>{ctx.t("stats.ttft")}</dt>
            <dd>{formatDuration(stats().ttftMs / stats().ttftSteps)}</dd>
          </Show>
          <Show when={turnSpeed()}>
            <dt>{ctx.t("stats.tpsTurn")}</dt>
            <dd>{ctx.t("stats.speed", { tps: turnSpeed()! })}</dd>
          </Show>
          <Show when={sessionSpeed()}>
            <dt>{ctx.t("stats.tps")}</dt>
            <dd>{ctx.t("stats.speed", { tps: sessionSpeed()! })}</dd>
          </Show>
        </dl>
      </div>
    </Show>
  )
}
