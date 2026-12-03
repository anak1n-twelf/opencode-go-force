import { usePanel, usePlugin, type PanelProps } from "@opencode/plugin/gui"
import type { SessionStatsInfo, SessionStatsToolUsage, UsageLimitsBudget } from "@opencode/client/promise"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type JSX } from "solid-js"
import type definition from "./gui"
import { Ring } from "./chip"
import {
  activityWeeks,
  duration,
  fillUtcDays,
  mergeActivityDays,
  rangeBounds,
  tightest,
  viewWindows,
  type ActivityWeek,
  type Range,
  type WindowView,
} from "./model"
import { FAST, hold, limitsFor } from "./store"
import { groupModels, modelUsageTokens, OPENCODE, sortModelsByUsage, variantSummary } from "./report-model"
import { consoleIpc, parseExport, utcDays, type ConsoleStatus } from "./console"

type Ctx = ReturnType<typeof usePlugin<typeof definition>>

export function UsagePanel(props: PanelProps) {
  const ctx = usePlugin<typeof definition>()
  const panel = usePanel()
  const entry = createMemo(() => limitsFor(props.session))
  createEffect(() => onCleanup(hold(entry(), FAST)))
  const state = () => entry().state()
  const [now, setNow] = createSignal(Date.now())
  const clock = setInterval(() => setNow(Date.now()), 15_000)
  onCleanup(() => clearInterval(clock))

  // Memoized: a refresh flips `loading` twice; only a new reading should rebuild the rows.
  const info = createMemo(() => state().info)
  const windows = createMemo(() => viewWindows(info(), now()))
  const top = createMemo(() => tightest(windows()))
  const banner = createMemo(() => {
    const view = top()
    if (!view) return undefined
    if (view.limited) return { tone: "danger" as const, view }
    if (view.level >= 1) return { tone: "warning" as const, view }
    return undefined
  })

  // Names for model rows, from the app's own lists.
  const location = () => props.session.location
  createEffect(
    on(location, (loc) => {
      if (!loc) return
      void props.session.server.data.location.model.sync(loc).catch(() => {})
      void props.session.server.data.location.provider.sync(loc).catch(() => {})
    }),
  )
  const modelName = (providerID: string, id: string) =>
    props.session.server.data.location.model
      .list(location())
      ?.find((model) => model.providerID === providerID && model.id === id)?.name ?? id
  // Zen and Go count as one provider (providerKey): plain "OpenCode", not the app's "Default / OpenCode".
  const providerName = (id: string) =>
    id === OPENCODE
      ? ctx.t("provider.opencode")
      : props.session.server.data.location.provider.list(location())?.find((provider) => provider.id === id)?.name ?? id

  // Local usage details for the chosen range.
  const [range, setRange] = createSignal<Range>("week")
  const [stats, setStats] = createSignal<SessionStatsInfo>()
  const [statsError, setStatsError] = createSignal(false)
  const [statsTick, setStatsTick] = createSignal(0)
  const statsTimer = setInterval(() => setStatsTick((value) => value + 1), 60_000)
  onCleanup(() => clearInterval(statsTimer))
  createEffect(
    on([range, statsTick], ([current], previous) => {
      // A new range must not show the last range's numbers while it loads, or hide its own error behind them.
      if (!previous || previous[0] !== current) {
        setStats(undefined)
        setStatsError(false)
      }
      const { from, to } = rangeBounds(current, Date.now())
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      void props.session.server.client.experimental.session
        .stats(
          { from, to, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, tools: "detail" },
          { signal: controller.signal },
        )
        .then((value) => {
          if (controller.signal.aborted) return
          setStats(value)
          setStatsError(false)
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatsError(true)
        })
    }),
  )

  // Activity covers a year: Console supplies every device for its 90-day export, local stats fill the rest.
  // Both use UTC day keys so overlapping days can be merged without double-counting this PC.
  const consoleApi = ctx.main(consoleIpc(ctx.id))
  const [consoleStatus, setConsoleStatus] = createSignal<ConsoleStatus>()
  const [consoleActivity, setConsoleActivity] = createSignal<{ date: string; steps: number }[]>()
  const [consoleTick, setConsoleTick] = createSignal(0)
  void consoleApi
    .status()
    .then(setConsoleStatus)
    .catch(() => setConsoleStatus({ connected: false, secure: false }))
  createEffect(
    on([() => consoleStatus()?.connected, consoleTick], ([connected, tick], previous) => {
      if (!connected) {
        setConsoleActivity(undefined)
        return
      }
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      const refresh = !!previous && previous[1] !== tick
      const request = refresh && consoleStatus()?.supportsRefresh
        ? consoleApi.refreshUsage("90d", { signal: controller.signal })
        : consoleApi.exportUsage("90d", { signal: controller.signal })
      void request.then((result) => {
        if (controller.signal.aborted) return
        if (!result.ok || result.csv === undefined) {
          if (result.error === "disconnected" || result.error === "unauthorized" || result.error === "forbidden") {
            setConsoleActivity(undefined)
            if (result.error !== "disconnected") void consoleApi.status().then(setConsoleStatus).catch(() => {})
          }
          return
        }
        const days = utcDays("90d", result.updatedAt ?? Date.now())
        const counts = new Map(days.map((date) => [date, 0]))
        for (const row of parseExport(result.csv)) {
          if (counts.has(row.day)) counts.set(row.day, (counts.get(row.day) ?? 0) + row.requests)
        }
        setConsoleActivity(days.map((date) => ({ date, steps: counts.get(date) ?? 0 })))
      }).catch(() => {})
    }),
  )

  const [yearActivity, setYearActivity] = createSignal<{ date: string; steps: number }[]>([])
  const [yearTick, setYearTick] = createSignal(0)
  const yearBounds = () => {
    const to = Date.now()
    const from = new Date(to)
    from.setUTCHours(0, 0, 0, 0)
    // Start on Sunday 52 weeks back, so the graph never opens with a lonely partial week.
    from.setUTCDate(from.getUTCDate() - from.getUTCDay() - 51 * 7)
    return { from: from.getTime(), to }
  }
  // The year is read in quarter-sized windows: one request spanning a whole year can be refused or come back
  // without its per-day activity, which left the graph empty while the 7- and 30-day ranges had data.
  createEffect(() => {
    yearTick()
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const { from, to } = yearBounds()
    const step = 91 * 864e5
    const windows: { from: number; to: number }[] = []
    for (let start = from; start <= to; start += step) windows.push({ from: start, to: Math.min(start + step - 1, to) })
    void Promise.all(
      windows.map((window) =>
        props.session.server.client.experimental.session
          .stats({ from: window.from, to: window.to, timezone: "UTC", tools: "none" }, { signal: controller.signal })
          .then((value) => value.activity)
          .catch((error) => {
            if (!controller.signal.aborted) console.warn("[go-usage] activity window failed", error)
            return []
          }),
      ),
    ).then((parts) => {
      if (controller.signal.aborted) return
      const days = new Map<string, number>()
      for (const part of parts) for (const day of part) days.set(day.date, Math.max(days.get(day.date) ?? 0, day.steps))
      setYearActivity([...days].map(([date, steps]) => ({ date, steps })))
    })
  })
  const heatDays = createMemo(() => {
    const { from, to } = yearBounds()
    return fillUtcDays(mergeActivityDays(yearActivity(), consoleActivity()), from, to, 370)
  })
  const weeks = createMemo(() =>
    activityWeeks(heatDays(), (date) => new Intl.DateTimeFormat(ctx.locale.locale(), { month: "short" }).format(date)),
  )

  const refresh = () => {
    void entry().refresh()
    setStatsTick((value) => value + 1)
    setYearTick((value) => value + 1)
    if (consoleStatus()?.connected) setConsoleTick((value) => value + 1)
  }
  const updated = () => {
    const at = state().updatedAt
    if (!at) return ""
    const ago = now() - at
    return ago < 60_000 ? ctx.t("updated.now") : ctx.t("updated", { ago: duration(ago) })
  }

  return (
    <section class="gu-root" aria-label={ctx.t("plugin.title")}>
      <header class="gu-header" classList={{ "has-reserve": panel.reserve() }}>
        <div class="gu-heading">
          <ctx.ui.Icon name="status" size="normal" class="gu-mark" />
          <div class="gu-heading-text">
            <h1>OpenCode Go</h1>
            <Show when={info()?.workspace}>
              {(workspace) => <p>{ctx.t("header.workspace", { name: workspace().name ?? workspace().id })}</p>}
            </Show>
          </div>
        </div>
        <div class="gu-header-actions">
          <ctx.ui.Tooltip value={ctx.t("refresh")}>
            <ctx.ui.IconButton icon="refresh" label={ctx.t("refresh")} size="large" busy={state().loading} onClick={refresh} />
          </ctx.ui.Tooltip>
          <Show when={info()?.workspace.usageURL}>
            {(url) => (
              <ctx.ui.Tooltip value={ctx.t("console")}>
                <ctx.ui.IconButton
                  icon="outline-arrow-up-right"
                  label={ctx.t("console")}
                  size="large"
                  onClick={() => ctx.system.openExternal(url())}
                />
              </ctx.ui.Tooltip>
            )}
          </Show>
        </div>
      </header>

      <div class="gu-scroll">
        <Show when={info() === undefined && !state().error}>
          <div class="gu-state">
            <ctx.ui.Loader size="large" />
            <p>{ctx.t("loading")}</p>
          </div>
        </Show>

        <Show when={info() === undefined && state().error}>
          <div class="gu-state">
            <strong>{ctx.t("error.title")}</strong>
            <p>{ctx.t("error.body")}</p>
            <ctx.ui.Button variant="neutral" size="small" icon="refresh" onClick={refresh}>
              {ctx.t("refresh")}
            </ctx.ui.Button>
          </div>
        </Show>

        <Show when={info() !== undefined && !info()?.go}>
          <div class="gu-state">
            <strong>{ctx.t("none.title")}</strong>
            <p>{ctx.t("none.body")}</p>
            <ctx.ui.Button variant="neutral" size="small" onClick={() => ctx.layout.settings("providers")}>
              {ctx.t("none.connect")}
            </ctx.ui.Button>
          </div>
        </Show>

        <Show when={banner()}>
          {(value) => (
            <div class="gu-banner" data-tone={value().tone} role="status">
              <ctx.ui.Icon name={value().tone === "danger" ? "circle-ban-sign" : "warning"} size="small" />
              <div>
                <strong>
                  {ctx.t(value().tone === "danger" ? "banner.limited" : "banner.close", {
                    window: ctx.t(`window.${value().view.key}.adj`),
                  })}
                </strong>
                <p>
                  {value().tone === "danger"
                    ? ctx.t("banner.limited.body", { duration: duration(value().view.resetsAt - now()) })
                    : value().view.runsOutAt
                      ? ctx.t("banner.close.body", {
                          percent: Math.round(value().view.used),
                          duration: duration(value().view.runsOutAt! - now()),
                        })
                      : ctx.t("banner.close.reset", {
                          percent: Math.round(value().view.used),
                          duration: duration(value().view.resetsAt - now()),
                        })}
                </p>
              </div>
            </div>
          )}
        </Show>

        <Show when={windows().length > 0}>
          <Section title={ctx.t("section.limits")}>
            <div class="gu-windows">
              <For each={windows()}>{(view) => <WindowRow ctx={ctx} view={view} now={now()} />}</For>
            </div>
          </Section>
        </Show>

        <Show when={(info()?.budgets.length ?? 0) > 0}>
          <Section title={ctx.t("section.budgets")}>
            <div class="gu-windows">
              <For each={info()!.budgets}>
                {(budget) => <BudgetRow ctx={ctx} budget={budget} now={now()} modelName={modelName} />}
              </For>
            </div>
          </Section>
        </Show>

        <Section
          title={ctx.t("section.usage")}
          aside={
            <div class="gu-segmented" role="radiogroup" aria-label={ctx.t("section.usage")}>
              <For each={["today", "week", "month"] as const}>
                {(value) => (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={range() === value}
                    data-active={range() === value ? "" : undefined}
                    onClick={() => setRange(value)}
                  >
                    {ctx.t(`range.${value}`)}
                  </button>
                )}
              </For>
            </div>
          }
        >
          <Show when={stats()} fallback={<p class="gu-muted">{statsError() ? ctx.t("stats.error") : ctx.t("loading")}</p>}>
            {(value) => (
              <Show
                when={value().steps > 0 || value().prompts > 0 || weeks().length > 0}
                fallback={<p class="gu-muted">{ctx.t("stats.empty")}</p>}
              >
                <Details
                  ctx={ctx}
                  stats={value()}
                  range={range()}
                  weeks={weeks()}
                  hasConsole={consoleActivity() !== undefined}
                  consoleConnected={consoleStatus()?.connected === true}
                  modelName={modelName}
                  providerName={providerName}
                />
              </Show>
            )}
          </Show>
        </Section>

        <Show when={updated()}>
          <p class="gu-updated">{updated()}</p>
        </Show>
      </div>
    </section>
  )
}

function Section(props: { title: string; aside?: JSX.Element; children: JSX.Element }) {
  return (
    <section class="gu-section">
      <header class="gu-section-head">
        <h2>{props.title}</h2>
        {props.aside}
      </header>
      {props.children}
    </section>
  )
}

export function WindowRow(props: { ctx: Ctx; view: WindowView; now: number }) {
  const ctx = props.ctx
  const view = () => props.view
  const resets = () => {
    const left = view().resetsAt - props.now
    return left < 60_000 ? ctx.t("resets.soon") : ctx.t("resets.in", { duration: duration(left) })
  }
  const resetDate = () =>
    new Intl.DateTimeFormat(ctx.locale.locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
      view().resetsAt,
    )
  return (
    <div class="gu-window" data-level={view().level}>
      <div class="gu-window-head">
        <span class="gu-window-label">{ctx.t(`window.${view().key}`)}</span>
        <span class="gu-window-value">
          {view().limited ? ctx.t("pace.limited") : ctx.t("left", { percent: Math.round(view().left) })}
        </span>
      </div>
      <div
        class="gu-bar"
        role="meter"
        aria-label={ctx.t(`window.${view().key}`)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(view().used)}
        aria-valuetext={ctx.t("used", { percent: Math.round(view().used) })}
      >
        <div class="gu-bar-fill" style={{ width: `${view().used}%` }} />
        <Show when={!view().limited && view().elapsed > 0 && view().elapsed < 100}>
          <div
            class="gu-bar-marker"
            style={{ left: `${view().elapsed}%` }}
            title={ctx.t("pace.marker", { percent: Math.round(view().elapsed) })}
          />
        </Show>
      </div>
      <div class="gu-window-meta">
        <span class="gu-pace" data-pace={view().pace} title={ctx.t(`pace.${view().pace}.hint`)}>
          {ctx.t(`pace.${view().pace}`)}
        </span>
        <span class="gu-reset" title={ctx.t("resets.at", { date: resetDate() })}>
          {resets()}
        </span>
      </div>
      <Show when={view().runsOutAt}>
        {(at) => <div class="gu-window-warn">{ctx.t("runs.out", { duration: duration(at() - props.now) })}</div>}
      </Show>
    </div>
  )
}

export function BudgetRow(props: { ctx: Ctx; budget: UsageLimitsBudget; now: number; modelName: (provider: string, id: string) => string }) {
  const ctx = props.ctx
  const money = (value: number) =>
    new Intl.NumberFormat(ctx.locale.locale(), { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value)
  const used = () => (props.budget.limit > 0 ? Math.min(100, (props.budget.spent / props.budget.limit) * 100) : 0)
  const label = () =>
    props.budget.coverage === "all"
      ? props.budget.vendors.join(", ") || "—"
      : props.budget.models
          .map((model) => {
            // modelName falls back to the raw id; the budget's own name reads better than that.
            const name = props.modelName(model.providerID, model.modelID)
            return name === model.modelID ? model.name || name : name
          })
          .join(", ")
  return (
    <div class="gu-window" data-level={used() >= 90 ? 2 : used() >= 75 ? 1 : 0}>
      <div class="gu-window-head">
        <span class="gu-window-label">{label()}</span>
        <span class="gu-window-value">{ctx.t("budget.spent", { spent: money(props.budget.spent), limit: money(props.budget.limit) })}</span>
      </div>
      <div class="gu-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used())}>
        <div class="gu-bar-fill" style={{ width: `${used()}%` }} />
      </div>
      <div class="gu-window-meta">
        <span />
        <span class="gu-reset">{ctx.t("resets.in", { duration: duration(props.budget.resetsAt - props.now) })}</span>
      </div>
    </div>
  )
}

function Details(props: {
  ctx: Ctx
  stats: SessionStatsInfo
  range: Range
  weeks: ActivityWeek[]
  hasConsole: boolean
  consoleConnected: boolean
  modelName: (provider: string, id: string) => string
  providerName: (id: string) => string
}) {
  const ctx = props.ctx
  const compact = (value: number) =>
    new Intl.NumberFormat(ctx.locale.locale(), { notation: "compact", maximumFractionDigits: 1 }).format(value)
  const whole = (value: number) => new Intl.NumberFormat(ctx.locale.locale()).format(value)
  const money = (value: number) =>
    new Intl.NumberFormat(ctx.locale.locale(), { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value)
  const s = () => props.stats
  const fresh = () => s().tokens.input + s().tokens.output + s().tokens.reasoning
  const dayLabel = (date: string) =>
    new Intl.DateTimeFormat(ctx.locale.locale(), { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`))
  const heatTotal = () => props.weeks.reduce((sum, week) => sum + week.days.reduce((n, day) => n + day.steps, 0), 0)
  const firstActive = () => {
    for (const week of props.weeks) {
      for (const day of week.days) if (day.steps > 0) return day.date
    }
    return undefined
  }
  const firstActiveLabel = () => {
    const date = firstActive()
    if (!date) return ""
    return new Intl.DateTimeFormat(ctx.locale.locale(), { day: "numeric", month: "short", year: "numeric" }).format(
      new Date(`${date}T12:00:00`),
    )
  }
  // One row per model: the server splits a model by provider and variant.
  const models = createMemo(() => sortModelsByUsage(groupModels(s().models)))
  const modelPeak = () => Math.max(1, ...models().map(modelUsageTokens))
  const tools = createMemo<SessionStatsToolUsage[]>(() => {
    const value = s().tools
    return value.mode === "detail" ? [...value.usage].sort((a, b) => b.calls - a.calls).slice(0, 6) : []
  })
  const totals = () => {
    const value = s().tools
    return value.mode === "none" ? undefined : value.totals
  }
  const tokenParts = () => [
    { key: "input", value: s().tokens.input },
    { key: "output", value: s().tokens.output },
    { key: "reasoning", value: s().tokens.reasoning },
  ]

  return (
    <div class="gu-details">
      <div class="gu-tiles">
        <div class="gu-tile">
          <span>{ctx.t("stat.prompts")}</span>
          <strong>{whole(s().prompts)}</strong>
        </div>
        <div class="gu-tile">
          <span>{ctx.t("stat.steps")}</span>
          <strong>{whole(s().steps)}</strong>
        </div>
        <div class="gu-tile">
          <span>{ctx.t("stat.tokens")}</span>
          <strong>{compact(fresh())}</strong>
        </div>
        <div class="gu-tile">
          <span>{ctx.t("stat.sessions")}</span>
          <strong>{whole(s().sessions)}</strong>
          <Show when={s().subagents > 0}>
            <em>{ctx.plural("stat.subagents", s().subagents)}</em>
          </Show>
        </div>
        <Show when={s().cost > 0}>
          <div class="gu-tile">
            <span>{ctx.t("stat.cost")}</span>
            <strong>{money(s().cost)}</strong>
          </div>
        </Show>
      </div>
      <Show when={props.range !== "today"}>
        <p class="gu-muted gu-tight">
          {ctx.plural("stat.days", s().activeDays)}
          <Show when={s().streak > 1}> · {ctx.plural("stat.streak", s().streak)}</Show>
        </p>
      </Show>

      <Show when={props.weeks.length > 0}>
        <div class="gu-block">
          <h3>
            {ctx.t("section.activity")}
            <em class="gu-activity-total">{ctx.plural("activity.total", heatTotal())}</em>
          </h3>
          <div class="gu-heatmap" style={{ "--gu-weeks": String(props.weeks.length) } as JSX.CSSProperties}>
            <div class="gu-heatmap-months" aria-hidden="true">
              <For each={props.weeks}>{(week) => <span>{week.month ?? ""}</span>}</For>
            </div>
            <div class="gu-heatmap-body">
              <div class="gu-heatmap-days" aria-hidden="true">
                <For each={["", ctx.t("activity.mon"), "", ctx.t("activity.wed"), "", ctx.t("activity.fri"), ""]}>
                  {(label) => <span>{label}</span>}
                </For>
              </div>
              <div class="gu-heatmap-grid" role="img" aria-label={ctx.plural("activity.total", heatTotal())}>
                <For each={props.weeks}>
                  {(week) => (
                    <div class="gu-heatmap-week">
                      <For each={week.days}>
                        {(day) => (
                          <span
                            class="gu-heatmap-cell"
                            data-level={day.level}
                            data-outside={day.outside ? "" : undefined}
                            title={day.outside ? undefined : ctx.plural("activity.steps", day.steps, { date: dayLabel(day.date) })}
                          />
                        )}
                      </For>
                    </div>
                  )}
                </For>
              </div>
            </div>
            <div class="gu-heatmap-footer">
              <Show
                when={props.consoleConnected}
                fallback={
                  <button type="button" class="gu-heatmap-connect" onClick={() => ctx.layout.settings(ctx.id)}>
                    {ctx.t("activity.connectConsole")}
                  </button>
                }
              >
                <span class="gu-heatmap-source">
                  {ctx.t(props.hasConsole ? "activity.sourceBoth" : "activity.sourceLocal")}
                  <Show when={firstActive()}> · {ctx.t("activity.from", { date: firstActiveLabel() })}</Show>
                </span>
              </Show>
              <div class="gu-heatmap-legend">
                <span>{ctx.t("activity.less")}</span>
                <For each={[0, 1, 2, 3, 4] as const}>{(level) => <i data-level={level} />}</For>
                <span>{ctx.t("activity.more")}</span>
              </div>
            </div>
          </div>
        </div>
      </Show>

      <div class="gu-block">
        <h3>{ctx.t("section.tokens")}</h3>
        <div class="gu-stack" aria-hidden="true">
          <For each={tokenParts()}>
            {(part) => <span data-part={part.key} style={{ flex: `${part.value} 1 0` }} />}
          </For>
        </div>
        <div class="gu-legend">
          <For each={tokenParts()}>
            {(part) => (
              <span>
                <i data-part={part.key} />
                {ctx.t(`tokens.${part.key}`)}
                <b>{compact(part.value)}</b>
              </span>
            )}
          </For>
          <span title={ctx.t("tokens.cacheHint")}>
            <i data-part="cache" />
            {ctx.t("tokens.cache")}
            <b>{compact(s().tokens.cache.read)}</b>
          </span>
        </div>
      </div>

      <Show when={models().length > 0}>
        <div class="gu-block">
          <h3>{ctx.t("section.models")}</h3>
          <div class="gu-rows">
            <For each={models()}>
              {(model) => (
                <div class="gu-row">
                  <div class="gu-row-head">
                    <span class="gu-row-name">
                      {props.modelName(model.providerID, model.id)}
                      <em>{model.providerIDs.map(props.providerName).join(" · ")}</em>
                    </span>
                    <span class="gu-row-value">{compact(modelUsageTokens(model))}</span>
                  </div>
                  <div class="gu-mini">
                    <span style={{ width: `${(modelUsageTokens(model) / modelPeak()) * 100}%` }} />
                  </div>
                  <span class="gu-row-meta">
                    {ctx.plural("model.steps", model.steps)}
                    <Show when={model.variants.length > 0}> · {ctx.t("model.variants", { list: variantSummary(model.variants, whole) })}</Show>
                    <Show when={model.cost > 0}> · {money(model.cost)}</Show>
                  </span>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>

      <Show when={totals()}>
        {(sum) => (
          <div class="gu-block">
            <h3>{ctx.t("section.tools")}</h3>
            <p class="gu-muted gu-tight">
              {ctx.t("tools.calls", {
                calls: whole(sum().calls),
                rate: sum().calls ? ((sum().succeeded / sum().calls) * 100).toFixed(1) : "100",
              })}
            </p>
            <div class="gu-rows">
              <For each={tools()}>
                {(tool) => (
                  <div class="gu-row gu-row-inline">
                    <span class="gu-row-name gu-mono">{tool.name}</span>
                    <div class="gu-mini" data-tone={tool.failed > 0 ? "mixed" : undefined}>
                      <span style={{ width: `${(tool.calls / Math.max(1, tools()[0]?.calls ?? 1)) * 100}%` }} />
                    </div>
                    <span class="gu-row-value">
                      {whole(tool.calls)}
                      <Show when={tool.failed > 0}>
                        <em class="gu-fail">{ctx.plural("tools.failed", tool.failed)}</em>
                      </Show>
                    </span>
                  </div>
                )}
              </For>
            </div>
          </div>
        )}
      </Show>
    </div>
  )
}
