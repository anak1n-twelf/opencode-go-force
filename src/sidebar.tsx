import { usePlugin } from "@opencode/plugin/gui"
import { createEffect, createMemo, createSignal, Index, onCleanup, onMount, Show } from "solid-js"
import { Portal } from "solid-js/web"
import type definition from "./gui"
import { duration, shownPercent, tightest, usedTone, viewWindows } from "./model"
import { hold, limitsFor, SLOW, useUsageWorkspace } from "./store"

const footerSelector = '[data-slot="vertical-tabs-sidebar"] [data-slot="vertical-tabs-footer"]'

export function SidebarQuota() {
  const ctx = usePlugin<typeof definition>()
  const { server, location } = useUsageWorkspace(ctx)
  const mount = document.createElement("div")
  mount.className = "gu-sidebar-quota-mount"
  const [attached, setAttached] = createSignal(false)

  onMount(() => {
    // The GUI SDK has no sidebar slot. Place the plugin-owned mount in the
    // sidebar flow before the native footer, where the session list leaves room.
    let footer: Element | null = null
    let frame: number | undefined
    const sync = () => {
      frame = undefined
      if (mount.isConnected && mount.nextElementSibling === footer) return
      footer = document.querySelector(footerSelector)
      if (footer) footer.before(mount)
      else mount.remove()
      setAttached(footer !== null)
    }
    const observer = new MutationObserver(() => {
      if (mount.isConnected && mount.nextElementSibling === footer) return
      if (frame === undefined) frame = requestAnimationFrame(sync)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    sync()
    onCleanup(() => {
      observer.disconnect()
      if (frame !== undefined) cancelAnimationFrame(frame)
      mount.remove()
    })
  })

  const entry = createMemo(() => {
    const current = server()
    return attached() && current ? limitsFor({ server: current, location: location() }) : undefined
  })
  const [now, setNow] = createSignal(Date.now())
  createEffect(() => {
    const current = entry()
    if (!current) return
    const release = hold(current, SLOW)
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    onCleanup(() => {
      release()
      clearInterval(timer)
    })
  })

  // Memoized: a refresh flips `loading` twice; only a new reading should rebuild the rows.
  const info = createMemo(() => entry()?.state().info)
  const windows = createMemo(() => viewWindows(info(), now()))
  const mostUsed = createMemo(() => tightest(windows())?.key)
  const mode = () => ctx.stores.displayPreferences.value.sidebar

  return (
    <Show when={windows().length > 0}>
      <Portal mount={mount}>
        <section class="gu-sidebar-quota" aria-label={ctx.t("sidebar.title")} lang={ctx.locale.locale()}>
          <header>
            <strong>{ctx.t("sidebar.title")}</strong>
            <span>{ctx.t(mode() === "used" ? "sidebar.used" : "sidebar.remaining")}</span>
          </header>
          <dl>
            {/* Index, not For: rows keep their nodes across refreshes. Any DOM change in the sidebar costs
                OpenCode a full style pass (its :has() rules), so only changed text should be touched. */}
            <Index each={windows()}>
              {(item) => {
                const shown = () => Math.round(shownPercent(item(), mode()))
                const left = () => item().resetsAt - now()
                return (
                  <>
                    <dt>{ctx.t(`sidebar.${item().key}`)}</dt>
                    <dd>
                      <Show when={mostUsed() === item().key}>
                        <span class="gu-sidebar-reset">
                          {left() > 0
                            ? ctx.t("sidebar.resets", { duration: duration(left()) })
                            : ctx.t("sidebar.resetsSoon")}
                        </span>
                      </Show>
                      {/* The tone follows what is used in either mode, so a warning never flips meaning. */}
                      <span class="gu-sidebar-percent" data-tone={usedTone(item())}>
                        {shown()}%
                      </span>
                    </dd>
                  </>
                )
              }}
            </Index>
          </dl>
        </section>
      </Portal>
    </Show>
  )
}
