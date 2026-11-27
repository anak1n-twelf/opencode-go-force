# Architecture

This document explains how the plugin is put together, where each number comes from, and which parts run
in which Electron process.

## One bundle, two processes

OpenCode Desktop evaluates the same `dist/gui-experimental.cjs` file in two places:

| Process | Entry | What runs |
| --- | --- | --- |
| Every window (renderer) | `setup(ctx)` | Solid components, panels, chips, settings page, commands, styles |
| Electron main | `main(ctx)` | Console API key storage, keychain encryption, the usage export HTTP call |

The bundle declares no server part, so the Desktop app assigns the plugin id from the package name:
`@anak1n/opencode-go-force`.

```text
src/gui.tsx ──────────────┐
  Plugin.define({ i18n, stores, main, setup })
                           │
        ┌──────────────────┴──────────────────┐
        │                                     │
   setup(ctx)                            main(ctx)
   renderer process                      Electron main
        │                                     │
        ├─ Style (CSS)                        ├─ Store "console-key"
        ├─ Panel "usage"                      ├─ safeStorage (DPAPI/Keychain/libsecret)
        ├─ Slot session.header ×2             ├─ fetch opencode.ai CSV
        ├─ TitlebarItem "usage"               └─ Ipc "@anak1n/opencode-go-force.console"
        ├─ MenuItem session.panel
        ├─ SettingsPage
        └─ Command ×3
```

The renderer calls the main process through the typed `Ipc` defined in `src/console.ts`:

```ts
Ipc.define({
  id: "@anak1n/opencode-go-force.console",
  methods: {
    status,
    connect,       // validate + encrypt + store
    disconnect,    // remove the stored key
    exportUsage,   // cached CSV for 7d/30d/90d
    refreshUsage,  // bypass the 60s cache
  },
})
```

The CSV crosses the IPC boundary; the key never does.

## Source map

| File | Responsibility |
| --- | --- |
| `src/gui.tsx` | `Plugin.define`: i18n, sidebar store, registrations, cleanup |
| `src/main.ts` | Main-process Console client, keychain, cache, IPC provider |
| `src/console.ts` | Ipc contract, CSV parser, export-to-stats conversion |
| `src/store.ts` | One shared limits reading per server + workspace, polling, subscription counts |
| `src/model.ts` | Go windows, pace, projections, durations, date ranges, activity filling |
| `src/chip.tsx` | Header Go chip, ring, popover |
| `src/stats-chip.tsx` | Header session statistics chip, message history, popover |
| `src/session-stats.ts` | Turn/step folding, LLM/tool time, TTFT, TPS |
| `src/panel.tsx` | Usage side panel: limits, budgets, usage tiles, details |
| `src/report.tsx` | Settings report: sources, ranges, chart, totals, breakdown, tools, limits, Console UI |
| `src/report-model.ts` | Buckets, valuation, provider series, model rows, chart math |
| `src/chart.tsx` | SVG area/line chart with crosshair |
| `src/history.ts` | Per-bucket stats cache and concurrency limiter |
| `src/sidebar.tsx` | Sidebar quota block, mounted into the sidebar flow |
| `src/i18n.ts` | English and Spanish copy |
| `src/styles.css` | All plugin CSS, scoped under `gu-`/`gr-` class names |

Tests live in `tests/` and exercise the pure modules: pace, buckets, valuation, CSV parsing, chart math and
session folding. There are no DOM integration tests; the plugin is exercised in Desktop during
development.

## Data sources

### 1. OpenCode Go limits

```text
GET /api/experimental/usage/limits?location=<directory>
→ { location, data: { workspace, go, budgets } | null }
```

`data.go` has three meters:

```ts
{ percent: number; limited: boolean; resetsAt: number }
```

`src/store.ts` keeps one entry per `server.id + directory`, so the header chip, the panel, the report and
the sidebar share a single reading. Subscribers register an interval:

- header chip and sidebar: 120 s (`SLOW`);
- panel and report: 30 s (`FAST`).

The entry polls at the fastest interval any mounted subscriber asked for. When the last subscriber
unmounts, the timer stops. Manual refresh bypasses the cache.

### 2. Local session statistics

```text
GET /api/experimental/session/stats?from&to&timezone&tools=detail
→ SessionStatsInfo
```

Used by:

- the panel's **Your usage** section for today / 7 days / 30 days;
- the report's local source, once for the whole range and once per bucket.

Per-bucket requests are limited to six in flight and cached once a bucket is older than 10 minutes
(`src/history.ts`). A 90-day report therefore adds one request per new day rather than re-reading history.

### 3. Session messages

The statistics chip pages through `GET /api/session/:id/message` (200 per page, up to 50 pages) once per
session, remembers the result for up to 50 sessions, and overlays the live message window the app keeps.
It then folds the messages:

- **turns** — distinct user turns with at least one assistant step;
- **steps** — assistant messages;
- **LLM time** — `completed - created` for settled steps;
- **tool time** — `completed - created` for settled tool parts;
- **TTFT** — `firstToken - created`;
- **TPS** — `(output + reasoning) / (streamed - firstToken)`, matching OpenCode's own per-answer speed.

The chip also listens to the app's event stream and re-folds when a message for the current session changes.

### 4. Console export (optional)

```text
GET https://opencode.ai/console/api/v2/usage/export?range=7d|30d|90d
Authorization: Bearer <key>
Accept: text/csv
```

The parser reads columns by header name (`day`, `user_type`, `user_id`, `user_name`, `provider`, `model`,
`requests`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_5m_tokens`,
`cache_write_1h_tokens`, `cost_micro_cents` or `cost_usd`). It supports quoted fields and doubled quotes.

Rows are aggregated into UTC-day buckets. `cost_micro_cents` is exact (100,000,000 micro-cents per USD).
The report shows charged cost for Console data and list-price value for local data.

## Algorithms

### Pace

For a window with reset `R`:

- 5-hour start = `R - 5h`;
- weekly start = `R - 7d`;
- monthly start = one calendar month before `R`, in UTC, clamped to the shorter month's last day (a reset on
  31 March started on the last day of February).

`elapsed = (now - start) / (R - start) * 100`.

- `used - elapsed > 10` → **ahead of pace**;
- `used - elapsed < -10` → **under pace**;
- otherwise → **on pace**;
- `used < 1` → **not used yet**;
- `limited` → **limit reached**.

The projection is calculated only when `used >= 20` and `elapsed >= 10`:

```text
rate = used / (now - start)
runsOutAt = now + (100 - used) / rate
```

It is shown only if `runsOutAt < R`.

### Warning levels

- level 2: limited or `used >= 90`;
- level 1: `used >= 75`, or a projected exhaustion with `used >= 50`;
- level 0: everything else.

The banner uses level 2 for danger and level 1 for warning.

### Valuation

Local stats are valued at each model's base list price:

```text
input * inputPrice
+ (output + reasoning) * outputPrice
+ cache.read * cacheReadPrice
+ cache.write * cacheWritePrice
/ 1,000,000
```

Cache savings use the difference between the input price and the cache-read price. Console stats use the
charged cost from the CSV and mark Go usage as **Included**.

### Chart

The chart is plain SVG. It uses monotone cubic interpolation (no overshoot), a three-tick “nice” scale,
a gradient under the leading series, and a crosshair driven by pointer position. Up to three providers
keep stable color slots for the app run; the rest fold into **Other**.

## Rendering and lifecycle

- `setup` registers every contribution once and returns a cleanup that removes each one and clears the
  shared limits timers.
- The panel is a native `Panel` with `region: "side"` and `width: 420`; the host owns dragging, restoring
  and the mobile drawer.
- The sidebar block uses a `Portal` because the GUI SDK has no sidebar slot. It finds
  `[data-slot="vertical-tabs-sidebar"] [data-slot="vertical-tabs-footer"]` and inserts a plugin-owned
  mount before it, re-checking on DOM mutations. If the selector is absent, nothing is rendered.
- Components read reactive props where they render (`props.session` in panels); they never destructure
  the session at the top of `render`.
- Chip popovers are native `popover="auto"` elements, so Escape and focus behavior come from the browser.

## Styling

All classes are prefixed (`gu-`, `gr-`) and colors come from the app's CSS variables, with fallbacks:

```css
--gu-text: var(--v2-text-text-base, #fafbfc);
--gu-muted: var(--v2-text-text-muted, #8b949e);
--gu-accent: var(--v2-icon-icon-accent, #4da3e8);
--gu-warning: var(--v2-state-fg-warning, #e8b85b);
--gu-danger: var(--v2-state-fg-danger, #f16d6d);
```

The plugin does not import fonts, icon fonts or external stylesheets. Icons are the app's own `Icon`
component; there are no bundled SVGs.

## Build

```text
vite build
  └─ @opencode/plugin/gui/vite preset
       ├─ vite-plugin-solid (JSX)
       ├─ one CJS file
       ├─ inlineDynamicImports
       ├─ external: effect, @opencode/*, solid-js, electron, Node built-ins
       └─ dist/gui-experimental.cjs
```

The preset fails the build if the bundle imports a module the host does not provide (for example another
`effect/*` subpath). That keeps one shared instance of `effect`, Solid and the OpenCode client between the
app and the plugin.

The current output is about 114 kB (32 kB gzip). The build is byte-for-byte reproducible on Windows and
Linux; CI checks the committed bundle.

## Compatibility and failure behavior

- The GUI API is experimental. The plugin guards optional registries (`if (!Panel || !Command ...) return`)
  so one missing export does not take down other plugins.
- Limits errors show a readable state with **Refresh**; the rest of the app keeps working.
- A failed Console request is mapped to a short code; it never breaks the local report.
- `main` commands never pass the response body or the key to the renderer.

Next: [Development](development.md) · [Privacy](privacy.md)
