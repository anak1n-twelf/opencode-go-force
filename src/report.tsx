import { usePlugin } from "@opencode/plugin/gui"
import type { ModelInfo, ProviderInfo, SessionStatsInfo } from "@opencode/client/promise"
import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, Show } from "solid-js"
import type definition from "./gui"
import { AreaChart, type ChartSeries } from "./chart"
import { bucketStats, clearHistory, rangeStats } from "./history"
import { consoleIpc, exportToStats, KEYS_DOCS, parseExport, type ConsoleStatus, type ExportRange } from "./console"
import { duration, viewWindows } from "./model"
import { BudgetRow, WindowRow } from "./panel"
import {
  buckets,
  chargedValuation,
  listValuation,
  measure,
  modelRows,
  priceOf,
  processed,
  providerSeries,
  OPENCODE,
  providerKey,
  totals,
  variantSummary,
  type Metric,
  type ModelRow,
  type ReportRange,
} from "./report-model"
import { FAST, hold, limitsFor, useUsageWorkspace } from "./store"

type Ctx = ReturnType<typeof usePlugin<typeof definition>>
type View = Metric | "limits"
type Source = "local" | "console"
type ConsoleReport = ReturnType<typeof exportToStats> & { updatedAt?: number }

/** Colour follows the provider, never its rank: each provider keeps the slot it first got for the whole app run. */
const slots = new Map<string, number>()
const colorFor = (key: string) => {
  if (key === "other") return "var(--gu-series-other)"
  if (!slots.has(key)) slots.set(key, slots.size % 3)
  return `var(--gu-series-${slots.get(key)! + 1})`
}

/**
 * The full usage report, as a Settings page: totals and a per-provider chart over 24 hours to 90 days, tokens by
 * type, a model or day breakdown with list-price value, tool reliability, and the Go limits.
 */
export function UsageReport() {
  const ctx = usePlugin<typeof definition>()
  const { server, location } = useUsageWorkspace(ctx)

  const [range, setRange] = createSignal<ReportRange>("month")
  // Where the numbers come from: this computer's sessions, or the Console's export (every device, real cost).
  const consoleApi = ctx.main(consoleIpc(ctx.id))
  const [consoleStatus, setConsoleStatus] = createSignal<ConsoleStatus>()
  const [selectedSource, setSource] = createSignal<Source>()
  const source = createMemo<Source>(() => selectedSource() ?? (consoleStatus()?.connected === false ? "local" : "console"))
  const [consoleError, setConsoleError] = createSignal<string>()
  const [consoleReports, setConsoleReports] = createSignal<Partial<Record<ExportRange, ConsoleReport>>>({})
  const [consoleLoading, setConsoleLoading] = createSignal(false)
  const [consoleRefresh, setConsoleRefresh] = createSignal(0)
  const loadStatus = () =>
    consoleApi
      .status()
      .then(setConsoleStatus)
      .catch(() => setConsoleStatus({ connected: false, secure: false }))
  void loadStatus()
  // The export counts whole UTC days: no past-24-hours view.
  createEffect(() => {
    if (source() === "console" && range() === "day") setRange("week")
  })
  const [view, setView] = createSignal<View>("tokens")
  const [breakdown, setBreakdown] = createSignal<"model" | "day">("model")
  const [tick, setTick] = createSignal(0)
  const [now, setNow] = createSignal(Date.now())
  const clock = setInterval(() => setNow(Date.now()), 30_000)
  onCleanup(() => clearInterval(clock))

  // Limits, shared with the header chip and the side panel.
  const limits = createMemo(() => {
    const value = server()
    return value ? limitsFor({ server: value, location: location() }) : undefined
  })
  createEffect(() => {
    const entry = limits()
    if (entry) onCleanup(hold(entry, FAST))
  })
  // Memoized: a refresh flips `loading` twice; only a new reading should rebuild the rows.
  const info = createMemo(() => limits()?.state().info)
  const windows = createMemo(() => viewWindows(info(), now()))

  // Names and list prices, from the app's model and provider lists.
  createEffect(
    on(location, (loc) => {
      const value = server()
      if (!value || !loc) return
      void value.data.location.model.sync(loc).catch(() => {})
      void value.data.location.provider.sync(loc).catch(() => {})
    }),
  )
  const models = createMemo<ModelInfo[]>(() => server()?.data.location.model.list(location()) ?? [])
  const providers = createMemo<ProviderInfo[]>(() => server()?.data.location.provider.list(location()) ?? [])
  const pricing = (providerID: string, id: string) => priceOf(models(), providerID, id)
  const valuation = createMemo(() => (source() === "console" ? chargedValuation(pricing) : listValuation(pricing)))
  const modelName = (providerID: string, id: string) =>
    models().find((model) => model.providerID === providerID && model.id === id)?.name ?? id
  // Zen and Go count as one provider (providerKey); it reads as plain "OpenCode", not the app's "Default / OpenCode".
  const providerName = (id: string) =>
    id === "other"
      ? ctx.t("report.other")
      : id === OPENCODE
        ? ctx.t("provider.opencode")
        : providers().find((provider) => provider.id === id)?.name ?? id

  // The range as a whole (sessions, prompts, tools) and bucket by bucket (the chart and the day breakdown).
  const list = createMemo(() => buckets(range(), now() - (now() % 60_000)))
  // The first bucket moves only when an hour (24h view) or a day ends: the moment the loaded report goes stale.
  const rollover = createMemo(() => list()[0]?.from)
  // The report keeps the buckets it was read for, so its labels never drift from its numbers as the clock moves on.
  const [localReport, setLocalReport] = createSignal<{
    whole: SessionStatsInfo
    perDay: (SessionStatsInfo | undefined)[]
    range: ReportRange
    starts: number[]
  }>()
  const [localLoading, setLocalLoading] = createSignal(true)
  const [localFailed, setLocalFailed] = createSignal(false)
  const localServer = createMemo(() => source() === "local" ? server() : undefined)
  const exportRange = createMemo<ExportRange | undefined>(() => {
    if (source() !== "console" || range() === "day") return
    return range() === "week" ? "7d" : range() === "month" ? "30d" : "90d"
  })
  const consoleReport = () => {
    const period = exportRange()
    return period && consoleStatus()?.connected ? consoleReports()[period] : undefined
  }
  const reportData = () => source() === "console" ? consoleReport() : localReport()
  const whole = () => reportData()?.whole
  const series = () => reportData()?.perDay ?? []
  const loading = () => source() === "console" ? !consoleStatus() || consoleLoading() : localLoading()
  const failed = () => source() === "local" && localFailed()

  createEffect(
    on([exportRange, () => consoleStatus()?.connected, consoleRefresh], ([period, connected, refresh], previous) => {
      if (!period || !connected) {
        setConsoleLoading(false)
        return
      }
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      setConsoleError(undefined)
      setConsoleLoading(true)
      // A running desktop can reload the renderer before reloading the plugin's main process.
      const requestedRefresh = previous && previous[2] !== refresh
      const response = requestedRefresh && consoleStatus()?.supportsRefresh
        ? consoleApi.refreshUsage(period, { signal: controller.signal })
        : consoleApi.exportUsage(period, { signal: controller.signal })
      void response.then((result) => {
        if (controller.signal.aborted) return
        const { csv, updatedAt } = result
        if (!result.ok || csv === undefined) {
          batch(() => {
            setConsoleError(result.error ?? "server")
            if (result.error === "disconnected" || result.error === "unauthorized" || result.error === "forbidden") {
              setConsoleReports({})
            }
            setConsoleLoading(false)
          })
          if (result.error === "disconnected" || result.error === "unauthorized") void loadStatus()
          return
        }
        batch(() => {
          if (updatedAt === undefined || consoleReports()[period]?.updatedAt !== updatedAt) {
            const converted = exportToStats(parseExport(csv), period, updatedAt ?? Date.now())
            setConsoleReports((reports) => ({ ...reports, [period]: { ...converted, updatedAt } }))
          }
          setConsoleLoading(false)
        })
      }).catch(() => {
        if (controller.signal.aborted) return
        batch(() => {
          setConsoleError("network")
          setConsoleLoading(false)
        })
      })
    }),
  )
  createEffect(
    on([range, tick, localServer, rollover], ([period, , current]) => {
      const client = current?.client
      if (!client) return
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      const end = Date.now()
      const bucketList = buckets(period, end)
      setLocalLoading(true)
      setLocalFailed(false)
      void Promise.all([
        rangeStats(client, bucketList[0]!.from, end, controller.signal),
        bucketStats(client, bucketList, controller.signal),
      ])
        .then(([whole, perDay]) => {
          if (controller.signal.aborted) return
          batch(() => {
            setLocalReport({ whole, perDay, range: period, starts: bucketList.map((bucket) => bucket.from) })
            setLocalLoading(false)
          })
        })
        .catch(() => {
          if (controller.signal.aborted) return
          batch(() => {
            setLocalFailed(true)
            setLocalLoading(false)
          })
        })
    }),
  )
  const refresh = () => {
    if (source() === "console") {
      if (view() === "limits") void limits()?.refresh()
      if (consoleStatus()?.connected) setConsoleRefresh((value) => value + 1)
      return
    }
    clearHistory()
    void limits()?.refresh()
    setTick((value) => value + 1)
  }

  const metric = (): Metric => (view() === "cost" ? "cost" : "tokens")
  const sum = createMemo(() => totals(whole(), valuation()))
  const rows = createMemo(() => modelRows(whole(), valuation()))
  const chartSeries = createMemo<ChartSeries[]>(() =>
    providerSeries(series(), metric(), valuation()).map((item) => ({
      key: item.key,
      name: providerName(item.key),
      color: colorFor(item.key),
      values: item.values,
    })),
  )
  const providerTotals = createMemo(() => {
    const byProvider = new Map<string, { tokens: number; value: number; steps: number }>()
    for (const usage of whole()?.models ?? []) {
      const key = providerKey(usage.model.providerID)
      const entry = byProvider.get(key) ?? { tokens: 0, value: 0, steps: 0 }
      entry.tokens += processed(usage.tokens)
      entry.value += measure(usage, "cost", valuation())
      entry.steps += usage.steps
      byProvider.set(key, entry)
    }
    return [...byProvider].sort((a, b) => b[1].tokens - a[1].tokens)
  })

  const locale = () => ctx.locale.locale()
  const compact = (value: number) => new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: value >= 1e9 ? 2 : 1 }).format(value)
  const whole0 = (value: number) => new Intl.NumberFormat(locale()).format(value)
  const money = (value: number) =>
    new Intl.NumberFormat(locale(), { style: "currency", currency: "USD", maximumFractionDigits: value > 0 && value < 1 ? 2 : value >= 1000 ? 0 : 2 }).format(value)
  const percent = (value: number) => (value > 0 && value < 0.1 ? "<0.1%" : `${value.toFixed(1)}%`)
  const variantText = (variants: ModelRow["variants"]) => variantSummary(variants, whole0)
  const format = (value: number) => (metric() === "cost" ? money(value) : compact(value))
  const headline = () => (metric() === "cost" ? sum().value : sum().processed)
  // Bucket starts: local hours or days for this computer, UTC days for the Console export.
  const starts = createMemo(() =>
    source() === "console" ? (consoleReport()?.perDay.map((day) => day.range.from) ?? []) : (localReport()?.starts ?? []),
  )
  const timeZone = () => (source() === "console" ? "UTC" : undefined)
  const hourly = () => source() === "local" && (localReport()?.range ?? range()) === "day"
  const bucketFormatter = createMemo(() => new Intl.DateTimeFormat(locale(), hourly()
    ? { hour: "2-digit", minute: "2-digit" }
    : { weekday: "short", day: "numeric", month: "short", timeZone: timeZone() }))
  const axisFormatter = createMemo(() => new Intl.DateTimeFormat(locale(), hourly()
    ? { hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short", timeZone: timeZone() }))
  const bucketLabel = (index: number) => {
    const from = starts()[index]
    return from === undefined ? "" : bucketFormatter().format(from)
  }
  const axisLabels = () => {
    const all = starts()
    if (all.length === 0) return []
    const pick = [0, Math.floor((all.length - 1) / 2), all.length - 1]
    const formatter = axisFormatter()
    return pick.map((index) => formatter.format(all[index]!).toUpperCase())
  }
  const [keyDraft, setKeyDraft] = createSignal("")
  const [connecting, setConnecting] = createSignal(false)
  const connect = async () => {
    setConnecting(true)
    setConsoleError(undefined)
    try {
      const result = await consoleApi.connect(keyDraft())
      if (!result.ok) setConsoleError(result.error ?? "server")
      else setKeyDraft("")
    } catch {
      setConsoleError("server")
    } finally {
      setConnecting(false)
      void loadStatus()
    }
  }
  const disconnect = async () => {
    await consoleApi.disconnect().catch(() => {})
    batch(() => {
      setSource("console")
      setConsoleReports({})
      setConsoleStatus((status) => status && { ...status, connected: false })
    })
    void loadStatus()
  }
  const dayRows = createMemo(() =>
    series()
      .map((stats, index) => ({
        index,
        tokens: (stats?.models ?? []).reduce((total, usage) => total + processed(usage.tokens), 0),
        value: (stats?.models ?? []).reduce((total, usage) => total + measure(usage, "cost", valuation()), 0),
        steps: stats?.steps ?? 0,
      }))
      .filter((row) => row.tokens > 0)
      .reverse(),
  )
  const sortedRows = createMemo(() =>
    [...rows()].sort((a, b) => (metric() === "cost" ? b.value - a.value || processed(b.tokens) - processed(a.tokens) : processed(b.tokens) - processed(a.tokens))),
  )
  const tools = createMemo(() => {
    const value = whole()?.tools
    return value?.mode === "detail" ? [...value.usage].sort((a, b) => b.calls - a.calls) : []
  })
  const toolTotals = () => {
    const value = whole()?.tools
    return value && value.mode !== "none" ? value.totals : undefined
  }

  const filters = (
    <div class="gr-bar">
      <div class="gr-heading">
        <div class="gr-crumbs">
          <span>{ctx.t("report.title")}</span>
          <span class="gr-slash">/</span>
          <strong>OpenCode Go</strong>
          <Show when={info()?.workspace}>
            {(workspace) => (
              <>
                <span class="gr-slash">/</span>
                <span>{workspace().name ?? workspace().id}</span>
              </>
            )}
          </Show>
        </div>
        {/* On the breadcrumb row, which always has room, so it never wraps onto a line of its own. */}
        <ctx.ui.Tooltip value={ctx.t("display.title")}>
          <ctx.ui.IconButton
            icon="sliders"
            label={ctx.t("display.title")}
            onClick={() => displaySection?.scrollIntoView({ behavior: "smooth", block: "start" })}
          />
        </ctx.ui.Tooltip>
      </div>
      <div class="gr-controls">
        <Segmented
          label={ctx.t("report.source")}
          value={source()}
          onChange={setSource}
          options={(["local", "console"] as const).map((value) => ({ value, label: ctx.t(`report.source.${value}`) }))}
        />
        <Segmented
          label={ctx.t("report.range")}
          value={range()}
          onChange={setRange}
          options={(source() === "console" ? (["week", "month", "quarter"] as const) : (["day", "week", "month", "quarter"] as const)).map((value) => ({
            value,
            label: ctx.t(`report.range.${value}`),
          }))}
        />
        <Segmented
          label={ctx.t("report.view")}
          value={view()}
          onChange={setView}
          options={(["cost", "tokens", "limits"] as const).map((value) => ({ value, label: ctx.t(`report.view.${value}`) }))}
        />
        <ctx.ui.Tooltip value={ctx.t("refresh")}>
          <ctx.ui.IconButton icon="refresh" label={ctx.t("refresh")} busy={loading()} onClick={refresh} />
        </ctx.ui.Tooltip>
        <Show when={info()?.workspace.usageURL}>
          {(url) => (
            <ctx.ui.Tooltip value={ctx.t("console")}>
              <ctx.ui.IconButton icon="outline-arrow-up-right" label={ctx.t("console")} onClick={() => ctx.system.openExternal(url())} />
            </ctx.ui.Tooltip>
          )}
        </Show>
      </div>
    </div>
  )

  // Display options: what the header chip and the sidebar quota show. Rarely changed, so they live in a settings
  // section of their own under the report, with the app's rows, rather than among the report's filters.
  let displaySection: HTMLDivElement | undefined
  const display = ctx.stores.displayPreferences
  const setDisplay = (patch: Partial<typeof display.value>) => display.set({ ...display.value, ...patch })
  const usedOrLeft = () => (["used", "remaining"] as const).map((value) => ({ value, label: ctx.t(`display.${value}`) }))
  const displaySettings = (
    <div ref={displaySection} class="gr-display">
      <ctx.ui.SettingsSection title={ctx.t("display.chip")}>
        <ctx.ui.SettingsRow id="display" title={ctx.t("display.chipShows")} description={ctx.t("display.chipShows.description")}>
          <ctx.ui.Select
            label={ctx.t("display.chipShows")}
            value={display.value.chip}
            onChange={(chip) => setDisplay({ chip })}
            options={usedOrLeft()}
          />
        </ctx.ui.SettingsRow>
        <ctx.ui.SettingsRow title={ctx.t("display.number")} description={ctx.t("display.number.description")}>
          <ctx.ui.Select
            label={ctx.t("display.number")}
            value={display.value.number ?? "monthly"}
            onChange={(number) => setDisplay({ number })}
            options={(["monthly", "short"] as const).map((value) => ({ value, label: ctx.t(`display.number.${value}`) }))}
          />
        </ctx.ui.SettingsRow>
      </ctx.ui.SettingsSection>
      <ctx.ui.SettingsSection title={ctx.t("display.sidebar")}>
        <ctx.ui.SettingsRow title={ctx.t("sidebar.showQuota")} description={ctx.t("display.showQuota.description")}>
          <ctx.ui.Switch
            label={ctx.t("sidebar.showQuota")}
            hideLabel
            checked={ctx.stores.sidebarPreferences.value.showQuota}
            onChange={(checked) => ctx.stores.sidebarPreferences.set({ showQuota: checked })}
          />
        </ctx.ui.SettingsRow>
        <ctx.ui.SettingsRow title={ctx.t("display.sidebarShows")} description={ctx.t("display.sidebarShows.description")}>
          <ctx.ui.Select
            label={ctx.t("display.sidebarShows")}
            value={display.value.sidebar}
            onChange={(sidebar) => setDisplay({ sidebar })}
            options={usedOrLeft()}
            disabled={!ctx.stores.sidebarPreferences.value.showQuota}
          />
        </ctx.ui.SettingsRow>
      </ctx.ui.SettingsSection>
    </div>
  )

  const report = (
    <div class="gr">
      <Show
        when={view() !== "limits"}
        fallback={
          <div class="gr-section">
            <Show when={windows().length > 0} fallback={<p class="gu-muted">{info() === undefined ? ctx.t("loading") : ctx.t("none.body")}</p>}>
              <div class="gr-limits">
                <For each={windows()}>{(item) => <WindowRow ctx={ctx} view={item} now={now()} />}</For>
              </div>
            </Show>
            <Show when={(info()?.budgets.length ?? 0) > 0}>
              <h2 class="gr-h2">{ctx.t("section.budgets")}</h2>
              <div class="gr-limits">
                <For each={info()!.budgets}>{(budget) => <BudgetRow ctx={ctx} budget={budget} now={now()} modelName={modelName} />}</For>
              </div>
            </Show>
          </div>
        }
      >
        <Show when={source() === "console" && consoleStatus() && !consoleStatus()!.connected}>
          <div class="gr-connect">
            <strong>{ctx.t("console.title")}</strong>
            <p>{ctx.t("console.body")}</p>
            <ol>
              <li>{ctx.t("console.step1")}</li>
              <li>{ctx.t("console.step2")}</li>
            </ol>
            <Show when={consoleStatus() && !consoleStatus()!.secure}>
              <p class="gr-connect-error">{ctx.t("console.error.insecure")}</p>
            </Show>
            <form
              class="gr-connect-row"
              onSubmit={(event) => {
                event.preventDefault()
                void connect()
              }}
            >
              <ctx.ui.TextInput
                type="password"
                value={keyDraft()}
                onInput={setKeyDraft}
                onSubmit={() => void connect()}
                label={ctx.t("console.key")}
                placeholder="oc_sk_…"
                invalid={!!consoleError()}
                disabled={connecting() || !consoleStatus()!.secure}
                class="gr-connect-input"
              />
              <ctx.ui.Button variant="contrast" type="submit" busy={connecting()} disabled={!keyDraft().trim() || !consoleStatus()!.secure}>
                {ctx.t("console.connect")}
              </ctx.ui.Button>
            </form>
            <Show when={consoleError()}>
              {(code) => <p class="gr-connect-error">{ctx.t(`console.error.${code()}`)}</p>}
            </Show>
            <p class="gr-connect-privacy">
              <ctx.ui.Icon name="lock" size="small" />
              {ctx.t("console.privacy")}
            </p>
            <button type="button" class="gr-link" onClick={() => ctx.system.openExternal(KEYS_DOCS)}>
              {ctx.t("console.docs")}
              <ctx.ui.Icon name="outline-arrow-up-right" size="small" />
            </button>
          </div>
        </Show>
        <Show when={source() === "console" && consoleStatus()?.connected && consoleError()}>
          {(code) => (
            <div class="gu-banner" data-tone="danger" role="status">
              <ctx.ui.Icon name="circle-exclamation" size="small" />
              <div>
                <strong>{ctx.t("console.failed")}</strong>
                <p>{ctx.t(`console.error.${code()}`)}</p>
              </div>
            </div>
          )}
        </Show>
        <Show when={source() === "console" && !consoleReport() && (consoleLoading() || !consoleStatus())}>
          <p class="gu-muted gr-pad" role="status">{ctx.t("console.loading")}</p>
        </Show>
        <Show when={!failed() && (source() === "local" || consoleReport())} fallback={<Show when={failed()}><p class="gu-muted gr-pad">{ctx.t("stats.error")}</p></Show>}>
          <div class="gr-top" data-loading={loading() && !whole() ? "" : undefined}>
            <div class="gr-hero">
              <strong class="gr-big">{format(headline())}</strong>
              <span class="gr-sub">
                <Show
                  when={source() === "console"}
                  fallback={
                    <>
                      {ctx.plural("report.sessions", whole()?.sessions ?? 0)} · {ctx.plural("report.prompts", whole()?.prompts ?? 0)}
                    </>
                  }
                >
                  {ctx.plural("report.requests", whole()?.steps ?? 0)} · {ctx.plural("report.people", whole()?.sessions ?? 0)}
                </Show>
              </span>
              <div class="gr-providers">
                <For each={providerTotals()}>
                  {([key, entry]) => (
                    <div class="gr-provider">
                      <div class="gr-provider-head">
                        <i style={{ background: colorFor(chartSeries().some((item) => item.key === key) ? key : "other") }} />
                        <span class="gr-provider-name">{providerName(key)}</span>
                        <b>{metric() === "cost" ? money(entry.value) : compact(entry.tokens)}</b>
                      </div>
                      <span class="gr-provider-meta">
                        {ctx.t("report.share", { share: percent(sum().processed ? (entry.tokens / sum().processed) * 100 : 0) })}
                        {" · "}
                        {metric() === "cost" ? compact(entry.tokens) : money(entry.value)}
                      </span>
                    </div>
                  )}
                </For>
              </div>
            </div>
            <div class="gr-chart-card">
              <h2 class="gr-h2">
                {/* The Console export carries what was charged, not a list-price estimate. */}
                {source() === "console" && metric() === "cost"
                  ? ctx.t("report.chart.charged.daily")
                  : ctx.t(`report.chart.${metric()}.${hourly() ? "hourly" : "daily"}`)}
              </h2>
              <AreaChart
                series={chartSeries()}
                labels={starts().map((_, index) => bucketLabel(index))}
                axisLabels={axisLabels()}
                format={format}
                totalLabel={ctx.t("report.total")}
              />
            </div>
          </div>

          <section class="gr-section">
            <h2 class="gr-h2">{ctx.t("report.totals")}</h2>
            <div class="gr-totals">
              <Total label={ctx.t("report.processed")} value={compact(sum().processed)} />
              <Total label={ctx.t("report.cached")} value={compact(sum().cachedInput)} />
              <Total label={ctx.t("report.uncached")} value={compact(sum().uncachedInput)} />
              <Total label={ctx.t("report.output")} value={compact(sum().output + sum().reasoning)} />
              <Total
                label={ctx.t(source() === "console" ? "report.charged" : "report.value")}
                value={money(sum().value)}
                hint={ctx.t(source() === "console" ? "report.charged.hint" : "report.value.hint")}
              />
              <Total label={ctx.t("report.savings")} value={money(sum().savings)} hint={ctx.t("report.savings.hint")} />
            </div>
          </section>

          <section class="gr-section">
            <h2 class="gr-h2">{ctx.t("report.types")}</h2>
            <TypeBar
              ctx={ctx}
              compact={compact}
              parts={[
                { key: "input", value: sum().uncachedInput },
                { key: "cache", value: sum().cachedInput },
                { key: "write", value: sum().cacheWrite },
                { key: "output", value: sum().output },
                { key: "reasoning", value: sum().reasoning },
              ]}
            />
          </section>

          <section class="gr-section">
            <div class="gr-section-head">
              <h2 class="gr-h2">{ctx.t("report.breakdown")}</h2>
              <Segmented
                label={ctx.t("report.breakdown")}
                value={breakdown()}
                onChange={setBreakdown}
                options={[
                  { value: "model", label: ctx.t("report.by.model") },
                  { value: "day", label: ctx.t(range() === "day" ? "report.by.hour" : "report.by.day") },
                ]}
              />
            </div>
            <div class="gr-table" role="table">
              <div class="gr-tr gr-th" role="row">
                <span role="columnheader">#</span>
                <span role="columnheader">{ctx.t(breakdown() === "model" ? "report.col.model" : range() === "day" ? "report.col.hour" : "report.col.day")}</span>
                <span role="columnheader">{ctx.t("report.col.value")}</span>
                <span role="columnheader">{ctx.t("report.col.share")}</span>
                <span role="columnheader">{ctx.t("report.col.tokens")}</span>
              </div>
              <Show
                when={breakdown() === "model"}
                fallback={
                  <For each={dayRows()} fallback={<p class="gu-muted gr-pad">{ctx.t("stats.empty")}</p>}>
                    {(row, index) => {
                      const share = () => (sum().processed ? (row.tokens / sum().processed) * 100 : 0)
                      return (
                        <div class="gr-tr" role="row">
                          <span class="gr-rank">{index() + 1}</span>
                          <span class="gr-name">
                            <span>{bucketLabel(row.index)}</span>
                            <u style={{ width: `${Math.max(2, share())}%`, background: "var(--gu-series-1)" }} />
                          </span>
                          <span class="gr-num">{money(row.value)}</span>
                          <span class="gr-num gr-dim">{percent(share())}</span>
                          <span class="gr-num gr-dim">{compact(row.tokens)}</span>
                        </div>
                      )
                    }}
                  </For>
                }
              >
                <For each={sortedRows()} fallback={<p class="gu-muted gr-pad">{ctx.t("stats.empty")}</p>}>
                  {(row, index) => {
                    const share = () => (sum().processed ? (processed(row.tokens) / sum().processed) * 100 : 0)
                    const seriesKey = () => (chartSeries().some((item) => item.key === row.providerIDs[0]) ? row.providerIDs[0]! : "other")
                    return (
                      <div class="gr-tr" role="row">
                        <span class="gr-rank">{index() + 1}</span>
                        <span class="gr-name">
                          <span>
                            {modelName(row.providerID, row.id)}
                            <em>{row.providerIDs.map(providerName).join(" · ")}</em>
                            <Show when={row.variants.length > 0}>
                              <em class="gr-variants">{ctx.t("model.variants", { list: variantText(row.variants) })}</em>
                            </Show>
                          </span>
                          <u style={{ width: `${Math.max(2, share())}%`, background: colorFor(seriesKey()) }} />
                        </span>
                        <span class="gr-num" classList={{ "gr-dim": !row.priced || row.free }}>
                          {!row.priced
                            ? ctx.t("report.unpriced")
                            : row.free
                              ? ctx.t(source() === "console" ? "report.included" : "report.free")
                              : money(row.value)}
                        </span>
                        <span class="gr-num gr-dim">{percent(share())}</span>
                        <span class="gr-num gr-dim">{compact(processed(row.tokens))}</span>
                      </div>
                    )
                  }}
                </For>
              </Show>
            </div>
          </section>

          <Show when={toolTotals()}>
            {(sums) => (
              <section class="gr-section">
                <div class="gr-section-head">
                  <h2 class="gr-h2">{ctx.t("section.tools")}</h2>
                  <span class="gu-muted">
                    {ctx.t("tools.calls", {
                      calls: whole0(sums().calls),
                      rate: sums().calls ? ((sums().succeeded / sums().calls) * 100).toFixed(1) : "100",
                    })}
                  </span>
                </div>
                <div class="gr-table gr-tools" role="table">
                  <div class="gr-tr gr-th" role="row">
                    <span role="columnheader">{ctx.t("report.col.tool")}</span>
                    <span role="columnheader">{ctx.t("report.col.calls")}</span>
                    <span role="columnheader">{ctx.t("report.col.success")}</span>
                    <span role="columnheader">{ctx.t("report.col.failed")}</span>
                    <span role="columnheader">{ctx.t("report.col.p50")}</span>
                  </div>
                  <For each={tools()}>
                    {(tool) => (
                      <div class="gr-tr" role="row">
                        <span class="gr-name">
                          <span class="gu-mono">{tool.name}</span>
                          <u style={{ width: `${(tool.calls / Math.max(1, tools()[0]?.calls ?? 1)) * 100}%`, background: "var(--gu-series-1)" }} />
                        </span>
                        <span class="gr-num">{whole0(tool.calls)}</span>
                        <span class="gr-num gr-dim">{tool.calls ? `${((tool.succeeded / tool.calls) * 100).toFixed(1)}%` : "—"}</span>
                        <span class="gr-num" classList={{ "gr-dim": tool.failed === 0, "gr-bad": tool.failed > 0 }}>{whole0(tool.failed)}</span>
                        <span class="gr-num gr-dim">{tool.durationP50 !== undefined ? (tool.durationP50 >= 1000 ? `${(tool.durationP50 / 1000).toFixed(1)}s` : `${Math.round(tool.durationP50)}ms`) : "—"}</span>
                      </div>
                    )}
                  </For>
                </div>
              </section>
            )}
          </Show>

          <p class="gr-note">
            {ctx.t(source() === "console" ? "report.note.console" : "report.note")}
            <Show when={source() === "console"}>
              {" "}
              <button type="button" class="gr-link" onClick={() => void disconnect()}>
                {ctx.t("console.disconnect")}
              </button>
            </Show>
            <Show when={whole()}>
              {(stats) => (
                <>
                  {" "}
                  {ctx.plural("stat.days", stats().activeDays)}
                  <Show when={stats().streak > 1}> · {ctx.plural("stat.streak", stats().streak)}</Show>.
                </>
              )}
            </Show>
          </p>
        </Show>
      </Show>
      <Show when={windows().length > 0 && view() !== "limits"}>
        <button type="button" class="gr-limits-strip" onClick={() => setView("limits")}>
          <For each={windows()}>
            {(item) => (
              <span data-level={item.level}>
                {ctx.t(`window.${item.key}`)} <b>{item.limited ? ctx.t("pace.limited") : ctx.t("used", { percent: Math.round(item.used) })}</b>
                <em>{ctx.t("resets.in", { duration: duration(item.resetsAt - now()) })}</em>
              </span>
            )}
          </For>
        </button>
      </Show>
    </div>
  )

  return (
    <ctx.ui.SettingsLayout title={ctx.t("report.nav")} description={ctx.t("report.description")} actions={filters}>
      {report}
      {displaySettings}
    </ctx.ui.SettingsLayout>
  )
}

function Segmented<T extends string>(props: {
  label: string
  value: T
  onChange: (value: T) => void
  options: readonly { value: T; label: string }[]
}) {
  return (
    <div class="gu-segmented" role="radiogroup" aria-label={props.label}>
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            role="radio"
            aria-checked={props.value === option.value}
            data-active={props.value === option.value ? "" : undefined}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  )
}

function Total(props: { label: string; value: string; hint?: string }) {
  return (
    <div class="gr-total" title={props.hint}>
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  )
}

function TypeBar(props: { ctx: Ctx; compact: (value: number) => string; parts: readonly { key: string; value: number }[] }) {
  const shown = () => props.parts.filter((part) => part.value > 0)
  return (
    <>
      <div class="gr-typebar" aria-hidden="true">
        <For each={shown()}>{(part) => <span data-type={part.key} style={{ flex: `${part.value} 1 0` }} />}</For>
      </div>
      <div class="gr-typelegend">
        <For each={shown()}>
          {(part) => (
            <span>
              <i data-type={part.key} />
              {props.ctx.t(`report.type.${part.key}`)}
              <b>{props.compact(part.value)}</b>
            </span>
          )}
        </For>
      </div>
    </>
  )
}
