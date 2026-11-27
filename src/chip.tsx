import { usePlugin, type SlotMap } from "@opencode/plugin/gui"
import { createEffect, createMemo, createSignal, createUniqueId, For, onCleanup, Show } from "solid-js"
import type definition from "./gui"
import { duration, tightest, viewWindows, type WindowView } from "./model"
import { hold, limitsFor, SLOW } from "./store"

/** A 16px ring, as the app's context ring beside it: track, then the used share. */
export function Ring(props: { percent: number; level: number; size?: number }) {
  const size = () => props.size ?? 16
  const radius = () => size() / 2 - 1.75
  const circumference = () => 2 * Math.PI * radius()
  return (
    <svg class="gu-ring" data-level={props.level} width={size()} height={size()} viewBox={`0 0 ${size()} ${size()}`} aria-hidden="true">
      <circle class="gu-ring-track" cx={size() / 2} cy={size() / 2} r={radius()} />
      <circle
        class="gu-ring-value"
        cx={size() / 2}
        cy={size() / 2}
        r={radius()}
        stroke-dasharray={`${circumference()} ${circumference()}`}
        stroke-dashoffset={circumference() * (1 - Math.min(100, Math.max(0, props.percent)) / 100)}
        transform={`rotate(-90 ${size() / 2} ${size() / 2})`}
      />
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
  const top = createMemo(() => tightest(windows()))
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
            <span>{item.limited ? ctx.t("pace.limited") : ctx.t("used", { percent: Math.round(item.used) })}</span>
            <span>{reset(item)}</span>
          </span>
        )}
      </For>
    </div>
  )

  return (
    <Show when={top()}>
      {(view) => (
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
              data-level={view().level}
              aria-label={ctx.t("chip.title")}
              aria-expanded={pinned()}
              popovertarget={popupId}
            >
              <Ring percent={view().used} level={view().level} />
              <Show when={!props.input.compact}>
                <span class="gu-chip-text">
                  {view().limited ? ctx.t("chip.limited") : ctx.t("chip.label", { percent: Math.round(view().used) })}
                </span>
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
      )}
    </Show>
  )
}
