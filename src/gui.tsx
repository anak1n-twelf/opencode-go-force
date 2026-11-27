import { Command, MenuItem, Panel, Plugin, SettingsPage, Slot, Store, Style, TitlebarItem, type PanelTab } from "@opencode/plugin/gui"
import { Schema } from "effect"
import { Show } from "solid-js"
import { UsageReport } from "./report"
import { StatsChip } from "./stats-chip"
import css from "./styles.css?inline"
import { i18n } from "./i18n"
import { HeaderChip } from "./chip"
import { UsagePanel } from "./panel"
import { SidebarQuota } from "./sidebar"
import { clearLimits, limitsFor } from "./store"
import { setupMain } from "./main"

const definition = Plugin.define({
  i18n,
  stores: {
    sidebarPreferences: Store.global(Schema.Struct({ showQuota: Schema.Boolean }), { showQuota: true }),
    // What the header chip and the sidebar quota show. A store of its own, so `sidebarPreferences` stored by
    // earlier versions still decode. The defaults are what each showed before the choice existed. `number` came
    // in 0.3.0, optional so 0.2.0's stored value still decodes; absent means the monthly window.
    displayPreferences: Store.global(
      Schema.Struct({
        chip: Schema.Literals(["used", "remaining"]),
        sidebar: Schema.Literals(["used", "remaining"]),
        number: Schema.optional(Schema.Literals(["monthly", "short"])),
      }),
      { chip: "used", sidebar: "remaining", number: "monthly" },
    ),
  },
  // The Console key and the export call live in the main process; see main.ts.
  main: (ctx) => setupMain(ctx),
  setup(ctx) {
    // A future GUI SDK that drops one of these must not take other plugins down with it.
    if (!Panel || !Command || !MenuItem || !Slot || !Style) return

    const removeStyle = ctx.add(Style, css)
    const key = `${ctx.id}:usage`
    const openReport = () => ctx.layout.settings(ctx.id)
    const open = () => {
      const session = ctx.sessions.current()
      if (session) ctx.layout.open(key, session, { tab: "select" })
    }

    const tab: PanelTab = {
      id: "usage",
      get title() {
        return ctx.t("panel.title")
      },
      closable: "hover",
    }

    const removePanel = ctx.add(Panel, {
      id: "usage",
      region: "side",
      width: 420,
      mobile: {
        get title() {
          return ctx.t("panel.title")
        },
        order: 46,
        kind: "drawer",
        icon: "status",
      },
      list: (input) => (input.open.includes("usage") ? [tab] : []),
      render: (props) => <UsagePanel {...props} />,
    })

    // The glanceable reading: the tightest Go window, beside the session's context ring.
    // Session statistics, DeepSeek Harness style: tok/s in the header, the timings on click. Left of the Go chip.
    const removeStats = ctx.add(Slot, {
      at: "session.header",
      order: -20,
      render: (input) => <StatsChip input={input} />,
    })

    const removeChip = ctx.add(Slot, {
      at: "session.header",
      order: -10,
      render: (input) => <HeaderChip input={input} onOpen={() => ctx.layout.open(key, input.session, { tab: "select" })} />,
    })

    const removeUsageShortcut = TitlebarItem && ctx.add(TitlebarItem, (): TitlebarItem => ({
      id: "usage",
      label: ctx.t("report.nav"),
      title: ctx.t("command.report"),
      icon: "status",
      run: openReport,
    }))
    const removeSidebarQuota = ctx.add(Slot, {
      at: "window.bottom",
      render: () => <Show when={ctx.stores.sidebarPreferences.value.showQuota}><SidebarQuota /></Show>,
    })

    const removeCommand = ctx.add(Command, (): Command => ({
      id: "open",
      title: ctx.t("command.open"),
      description: ctx.t("command.description"),
      keywords: "opencode go force usage limits quota subscription uso limites cuota suscripcion",
      group: ctx.t("group"),
      section: "general",
      enabled: !!ctx.sessions.current(),
      run: open,
    }))

    const removeRefresh = ctx.add(Command, (): Command => ({
      id: "refresh",
      title: ctx.t("command.refresh"),
      group: ctx.t("group"),
      section: "general",
      enabled: !!ctx.sessions.current(),
      run: () => {
        const session = ctx.sessions.current()
        if (session) void limitsFor(session).refresh()
      },
    }))

    // The full report lives in Settings, as T3 Code keeps its usage on a page of its own.
    const removeSettings = ctx.add(SettingsPage, (): SettingsPage => ({
      id: ctx.id,
      title: ctx.t("report.nav"),
      icon: "status",
      entries: [
        { id: "usage", title: ctx.t("report.title") },
        { id: "limits", title: ctx.t("section.limits") },
        {
          id: "display",
          title: ctx.t("display.title"),
          keywords: "sidebar chip header used remaining monthly weekly barra lateral usado restante mensual semanal",
        },
      ],
      render: () => <UsageReport />,
    }))

    const removeReport = ctx.add(Command, (): Command => ({
      id: "report",
      title: ctx.t("command.report"),
      description: ctx.t("report.description"),
      keywords: "usage report tokens cost chart opencode go informe uso tokens coste grafico",
      group: ctx.t("group"),
      section: "general",
      run: openReport,
    }))

    const removeMenu = ctx.add(MenuItem, (): MenuItem => {
      const session = ctx.sessions.current()
      return {
        menu: "session.panel",
        id: "usage",
        title: ctx.t("plugin.title"),
        description: ctx.t("menu.description"),
        icon: "status",
        keybind: `${ctx.id}.open`,
        opened: !!session && ctx.layout.state(key, session) !== "closed",
        run: open,
      }
    })

    return () => {
      removeReport()
      removeSettings()
      removeMenu()
      removeRefresh()
      removeCommand()
      removeStats()
      removeChip()
      removePanel()
      removeSidebarQuota()
      removeUsageShortcut?.()
      removeStyle()
      clearLimits()
    }
  },
})

export default definition
