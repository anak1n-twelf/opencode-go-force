import { usePlugin, type SlotMap } from "@opencode/plugin/gui"
import { createEffect, createMemo, createSignal, createUniqueId, For, onCleanup, Show } from "solid-js"
import type definition from "./gui"
import { chipNumberWindow, chipReadings, duration, sectorPath, shownPercent, viewWindows, type WindowView } from "./model"
import { hold, limitsFor, SLOW } from "./store"

/**
 * A 16px ring, as the app's context ring beside it: track, then the share shown. With `inner`, a second reading
 * fills a small pie sector in the centre, inside the same 16px, so the chip never outgrows the context ring.
 */
export function Ring(props: { percent: number; level: number; size?: number; inner?: { percent: number; level: number } }) {
  const size = () => props.size ?? 16
  const center = () => size() / 2
  // The stroke's outer edge on the box edge, as the app's context ring: same 16px, same visual weight.
  const radius = () => size() / 2 - 1
  const circumference = () => 2 * Math.PI * radius()
  // Inside the ring's 2px stroke with a 2px gap: 3px on a 16px ring.
  const dot = () => Math.max(2, radius() - 3.25)
  return (
    <svg class="gu-ring" data-level={props.level} width={size()} height={size()} viewBox={`0 0 ${size()} ${size()}`} aria-hidden="true">
      <circle class="gu-ring-track" cx={center()} cy={center()} r={radius()} />
      <circle
        class="gu-ring-value"
        cx={center()}
        cy={center()}
        r={radius()}
        stroke-dasharray={`${circumference()} ${circumference()}`}
        stroke-dashoffset={circumference() * (1 - Math.min(100, Math.max(0, props.percent)) / 100)}
        transform={`rotate(-90 ${center()} ${center()})`}
      />
      <Show when={props.inner}>
        {(inner) => (
          <>
            <circle class="gu-ring-dot-track" cx={center()} cy={center()} r={dot()} />
            <path class="gu-ring-dot" data-level={inner().level} d={sectorPath(center(), center(), dot(), inner().percent)} />
          </>
        )}
      </Show>
    </svg>
  )
}

/** The header chip: the tightest Go window, in the app's ghost button beside the context ring. */
export function HeaderChip(props: { input: SlotMap["session.header"]; onOpen: () => void }) {
  const ctx = usePlugin<typeof definition>()
  const entry = createMemo(() => limitsFor(props.input.session))
  createEffect(() => {
    if (!props.input.active) return
    onCleanup(hold(entry(), SLOW))
  })
  const [now, setNow] = createSignal(Date.now())
  const clock = setInterval(() => setNow(Date.now()), 30_000)
  onCleanup(() => clearInterval(clock))

  // Memoized: a refresh flips `loading` twice; only a new reading should rebuild the rows.
  const info = createMemo(() => entry().state().info)
  const windows = createMemo(() => viewWindows(info(), now()))
  const readings = createMemo(() => chipReadings(windows()))
  const mode = () => ctx.stores.displayPreferences.value.chip
  const numberChoice = () => ctx.stores.displayPreferences.value.number ?? "monthly"
  const popupId = `gu-usage-summary-${createUniqueId()}`
  const [pinned, setPinned] = createSignal(false)
  let popup: HTMLDivElement | undefined
  createEffect(() => {
    if (!props.input.active && popup?.matches(":popover-open")) popup.hidePopover()
  })
  const reset = (view: WindowView) =>
    view.resetsAt - now() < 60_000 ? ctx.t("resets.soon") : ctx.t("resets.in", { duration: duration(view.resetsAt - now()) })
  const Summary = () => (
    <div class="gu-tip">
      <strong>{ctx.t("chip.title")}</strong>
      <For each={windows()}>
        {(item) => (
          <span class="gu-tip-row" data-level={item.level}>
            <span>{ctx.t(`window.${item.key}`)}</span>
            <span>
              {item.limited
                ? ctx.t("pace.limited")
                : ctx.t(mode() === "used" ? "used" : "left", { percent: Math.round(shownPercent(item, mode())) })}
            </span>
            <span>{reset(item)}</span>
          </span>
        )}
      </For>
    </div>
  )

  return (
    <Show when={readings().short}>
      {(view) => {
        const month = () => readings().month
        // Either window at its limit is the news; the text and colour then speak for the whole plan.
        const limited = () => view().limited || !!month()?.limited
        const level = () => Math.max(view().level, month()?.level ?? 0)
        // The number reads the monthly window (the centre pie) by default, or the ring's 5-hour/weekly window.
        const numbered = () => chipNumberWindow(readings(), numberChoice()) ?? view()
        const label = () =>
          limited()
            ? ctx.t("chip.limited")
            : ctx.t(mode() === "used" ? "chip.label" : "chip.labelLeft", { percent: Math.round(shownPercent(numbered(), mode())) })
        return (
        <>
          <ctx.ui.Tooltip
            placement="bottom"
            value={<div class="gu-hover-quota" data-pinned={pinned() ? "" : undefined}><Summary /></div>}
          >
            <button
              type="button"
              data-component="button-v2"
              data-variant="ghost-muted"
              data-size="normal"
              class="gu-chip"
              data-level={level()}
              aria-label={ctx.t("chip.title")}
              aria-expanded={pinned()}
              popovertarget={popupId}
            >
              <Ring
                percent={shownPercent(view(), mode())}
                level={view().level}
                inner={month() ? { percent: shownPercent(month()!, mode()), level: month()!.level } : undefined}
              />
              <Show when={!props.input.compact}>
                <span class="gu-chip-text">{label()}</span>
              </Show>
            </button>
          </ctx.ui.Tooltip>
          <div
            ref={popup}
            id={popupId}
            class="gu-chip-popup"
            popover="auto"
            role="region"
            aria-label={ctx.t("chip.title")}
            onBeforeToggle={(event) => setPinned(event.newState === "open")}
          >
            <Summary />
            <div class="gu-chip-popup-actions">
              <ctx.ui.Button variant="ghost-muted" size="small" onClick={() => {
                popup?.hidePopover()
                props.onOpen()
              }}>
                {ctx.t("chip.openPanel")}
              </ctx.ui.Button>
            </div>
          </div>
        </>
        )
      }}
    </Show>
  )
}
