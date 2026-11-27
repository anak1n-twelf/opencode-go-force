# Features and UI reference

This page documents every surface the plugin adds to OpenCode Desktop, every state it can show, and what
the numbers mean. It describes OpenCode Desktop 2.4.1 and plugin version 0.1.0.

## Where the plugin appears

| Surface | Location | How to open |
| --- | --- | --- |
| Session statistics chip | Session header, left of the Go chip | Always visible while a session has steps |
| Go quota chip | Session header, beside the context ring | Always visible while a Go subscription has a reading |
| Quota popover | Anchored under the Go chip | Click the Go chip |
| Usage panel | Session side region, or bottom pane | Click the Go chip → **Open usage panel**; or **+** menu → **Go usage**; or the command palette |
| Sidebar quota | Above the sidebar footer | Always visible when enabled and a reading exists |
| Usage report | Settings | Command palette → **Open Go usage report**; titlebar **Usage**; Settings → Usage |
| Console setup | Inside the report | Report → source **Console** |

The plugin never adds a floating window of its own.

## Session header

![Session header chips](images/session-header.svg)

### Session statistics chip

The left chip summarizes the current session from OpenCode's own message history:

- The header label shows the most recent answer's speed, e.g. `48.6 tok/s`, and falls back to
  `14 turns 42 steps` before any answer has streamed.
- The icon is the app's analytics icon.

Click it to open a popover with:

| Field | Meaning |
| --- | --- |
| Turns / steps | Distinct user turns that produced at least one assistant step / assistant messages |
| LLM time | Sum of completed step durations |
| Tool time | Sum of completed tool-call durations |
| Avg time to first token | Mean delay from step start to first token |
| Last answer (TPS) | OpenCode's own per-answer speed for the newest settled turn |
| Whole session (TPS) | Output + reasoning tokens over streamed time, for every settled step |

The chip disappears when the session has no assistant steps. It reads the whole session, not only the
messages currently loaded in the timeline: it pages through the session history once and then follows live
events.

### Go quota chip

The right chip is a 16 px ring, the size of OpenCode's context ring, plus `Go 42%`. The ring is the **tightest**
of the 5-hour and weekly windows; a small pie in the ring's centre is the monthly window, so all three are in
view without a second chip. The label's number reads the monthly window by default (**Chip number: Monthly** in
[display options](#display-options)), or the ring's window (**Chip number: 5h / weekly**). If any window is limited, the
label reads `Go limit`. “Tightest”
means, in order:

1. a window that is already limited,
2. the window with the highest warning level,
3. the window with the highest used percentage,
4. the window that runs out soonest.

Colors:

| Level | When | Look |
| --- | --- | --- |
| 0 | Below 75% and no projected exhaustion | Calm |
| 1 | At least 75%, or at least 50% with a projected exhaustion | Warning |
| 2 | At least 90%, or limited | Danger |

The ring and the centre pie each take their own window's color. With **Chip shows: Remaining**, the ring, the pie and the label show the share left instead (`Go 58% left`); the colors still follow
what is used, so a warning means the same in either mode.

When the header is compact, both chips keep their icon/ring and hide their labels. The chip is a native
ghost button and keeps keyboard focus and screen-reader labels.

## Quota popover

![Go quota popover](images/go-popover.svg)

Click the Go chip for a pinned popover listing all three windows:

- **5 hours** — a rolling five-hour window.
- **Weekly** — a seven-day window.
- **Monthly** — one calendar month.

Each row shows the window name, used percentage (or **Limit reached**), the warning level and the reset
countdown. The footer button **Open usage panel** closes the popover and opens the side panel for the
current session.

## Usage panel

The panel is registered as a side-region panel with a 420 px preferred width. It can be dragged to the
bottom pane, restored from the side panel's **+** menu, and is translated with the app language. While it
is open it refreshes limits every 30 seconds and local statistics every 60 seconds.

### Header

- Icon, title **OpenCode Go**, and the workspace name reported by OpenCode.
- **Refresh** button: reloads limits and usage statistics.
- **Open usage in Console** button: opens the workspace usage page in your browser when OpenCode reports
  a URL.

### Limits

![Usage panel: limits and budgets](images/panel-limits.svg)

One row per Go window:

- **Label** — 5 hours, Weekly or Monthly.
- **Used / left** — `58% left` or **Limit reached**.
- **Bar** — the filled share. A thin marker shows where an even pace would be now, so a 40% bar with a
  20% marker is visibly ahead of pace.
- **Pace** — **Ahead of pace**, **On pace**, **Under pace**, **Not used yet** or **Limit reached**.
  Hovering explains the calculation.
- **Reset** — relative countdown, with the absolute date on hover.
- **Projection** — “At this pace it runs out in …” when the current rate would exhaust the window before
  its reset.
- **Banner** — a warning banner when the tightest window is at least 75% full; a danger banner when it is
  limited and Go models are paused until the reset.

Pace compares usage with time elapsed in the window. More than 10 percentage points above elapsed is
**ahead**; more than 10 below is **under**; otherwise **even**. Projections start only after 10% of the
window has passed and 20% of the allowance is used, to avoid noise at the start of a window.

### Budgets

When OpenCode reports spending budgets, each one gets a row with its model or vendor coverage, amount
spent of the limit, a bar and the reset countdown. Budgets are independent of the three Go windows.

### Your usage

![Usage panel: activity, tokens, models and tools](images/panel-usage.svg)

A segmented control selects **Today**, **7 days** or **30 days**. The numbers come from OpenCode's local
session statistics for the current workspace.

| Tile | Meaning |
| --- | --- |
| Prompts | User prompts in the range |
| Steps | Assistant steps in the range |
| Tokens | Fresh input + output + reasoning, excluding cache traffic |
| Sessions | Sessions in the range; subagents are shown as `+N subagents` |
| Cost | Charged cost reported by OpenCode, when above zero |

Below the tiles:

- **Active days / streak** — for the 7- and 30-day ranges.
- **Activity** — a small bar chart, one bar per day, with the step count on hover.
- **Tokens** — a stacked bar and legend for input, output, reasoning and cache read.
- **Models** — one row per model with a step-share bar, provider name(s), variants and cost.
- **Tools** — up to six tools with call counts, failure counts and a relative bar.

The footer shows how long ago the reading was updated.

### Panel states

| State | What it shows |
| --- | --- |
| Loading | A loader and “Reading your OpenCode Go limits…” |
| Error | “Could not read your limits”, with a **Refresh** button |
| No Go subscription | “No OpenCode Go subscription here”, with **Open providers** |
| No usage in range | “No activity in this range.” |
| Statistics unavailable | “Usage details are not available right now.” |

## Sidebar quota

![Sidebar quota](images/sidebar-quota.svg)

The compact block above the sidebar footer shows **Remaining** quota for all three windows (or **Used**, with
**Sidebar shows: Used**). The window
closest to its limit also shows its reset countdown. Colors follow what is used in either mode: warning
from 70% used (30% left) and danger from 90% used. It is placed in the sidebar flow by the plugin, not overlaid on the session list.

Turn it on or off with **Show quota in sidebar** in [display options](#display-options). The preference is
stored in OpenCode's global plugin store and follows you across windows.

### Display options

At the bottom of **Settings → Usage** (the sliders button beside the breadcrumb jumps there, and settings search
finds it as **Display options**), in OpenCode's own settings rows:

| Section | Row | Choices | Default |
| --- | --- | --- | --- |
| Header chip | Chip shows | Used / Remaining | Used |
| Header chip | Chip number | Monthly / 5h / weekly | Monthly |
| Sidebar | Show quota in sidebar | On / Off | On |
| Sidebar | Sidebar shows | Used / Remaining (off while the quota is hidden) | Remaining |

## Usage report

Open **Settings → Usage** (or the titlebar **Usage** item). The page uses the app's own settings layout,
so it follows the theme, language, density and search.

### Controls

- **Source** — *This computer* or *Console*.
  - *This computer* queries the local OpenCode server for the current workspace.
  - *Console* uses the official workspace usage export. It requires a connected Console API key.
  - If no Console key is connected, the page defaults to *This computer*.
- **Range** — **Past 24h**, **7 days**, **30 days**, **90 days**. The Console source offers only whole-day
  ranges (7/30/90), because its export is counted in UTC days.
- **Measure** — **Tokens**, **Cost** or **Limits**.
- **Refresh** — re-reads the report. On the Console source it asks for a fresh export when the main
  process supports it.
- **Open usage in Console** — opens the workspace usage page.
- **Show quota in sidebar** — toggles the sidebar block.

### Overview

![Usage report](images/usage-report.svg)

- **Headline** — processed tokens or list-price value for the range.
- **Subline** — sessions and prompts for local data; requests and members for Console data.
- **Provider summary** — one block per provider with its share and the other measure.
- **Chart** — an SVG area/line chart with monotone curves, a soft gradient, three grid lines and a
  crosshair tooltip. Hourly for the 24-hour range; daily otherwise. Up to three providers keep their own
  color; the rest fold into **Other**.

### Totals

| Label | Definition |
| --- | --- |
| Processed tokens | Input + output + reasoning + cache read + cache write |
| Cached input | Tokens read from the prompt cache |
| Uncached input | Fresh input tokens |
| Output | Output + reasoning tokens |
| Value at list price | What these tokens would cost through each provider's API at list price; hidden for Console data |
| Charged | What the Console actually charged; only for Console data |
| Cache savings | What the cache read saved against full input price |

Hover a total for a one-line explanation. Go models are covered by the Go plan, so their local list-price
value is informational; the Console shows what was actually charged.

### Tokens by type

A single stacked bar with input, cache read, cache write, output and reasoning, plus exact compact values.

### Breakdown

Use **Model** or **Day** (or **Hour** for the 24-hour range). Each row shows rank, name, value, share of
tokens and token count. Rows are sorted by the active measure. Model rows include provider and variant
details; the bar is colored by the provider.

### Tools

When OpenCode returns tool detail, a table lists every tool with calls, success rate, failures and median
duration. The header shows total calls and the overall success rate.

### Limits

![Usage report limits](images/report-limits.svg)

Select **Limits** as the measure for a roomy version of the three Go windows and budgets, with the same
pace marker, projections and reset countdowns as the side panel. When the measure is anything else, a
compact strip at the bottom summarizes the three windows and links to the limits view.

## Console export

![Console connection](images/console-connect.svg)

The Console source adds workspace-wide history and real charges:

1. In the OpenCode Console, create an API key with **Usage → Read**. Use a service-account key, or an
   owner/admin key. A member's personal key cannot read workspace usage.
2. Open the report, select **Console**, paste the key and press **Connect**.
3. The key is checked once against the Console. On success it is encrypted with the OS keychain and the
   report loads the selected range.

The setup card explains each step and links to the official documentation. **Disconnect the Console**
removes the stored key and clears the in-memory exports.

Error states are translated and specific:

- `401` — the key is wrong, expired or revoked.
- `403` — the key lacks Usage → Read, or is a member key without workspace access.
- `429` — the Console is rate limiting; try again in a minute.
- `503` — daily totals are not ready yet.
- No keychain — the plugin refuses to store the key and saves nothing.

## Commands, menus and settings

| Entry | ID | Action |
| --- | --- | --- |
| **Open Go usage** | `@anak1n/opencode-go-force.open` | Opens the side panel for the current session |
| **Refresh Go usage** | `@anak1n/opencode-go-force.refresh` | Refreshes limits and usage |
| **Open Go usage report** | `@anak1n/opencode-go-force.report` | Opens Settings → Usage |
| **Go usage** (`+` menu) | — | Opens the side panel; shows whether it is already open |
| **Usage** (titlebar) | — | Opens Settings → Usage |
| **Usage** / **Limits** (Settings search) | — | Jump to the report and the limits view |

The panel also supports the app's native panel behaviors: close, restore, drag to the bottom pane, and
mobile drawer presentation.

## Languages and appearance

- English and Spanish copy is built in. The plugin follows OpenCode's language and falls back to English
  for other locales.
- It uses the app's CSS tokens, so it follows light/dark themes, accent colors and borders.
- It uses the app's own icons; no external icon font is loaded.
- Reduced-motion preferences are respected by the app's components; the plugin's bars and charts do not
  animate by default.

## Accessibility

- Meters expose `role="meter"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and a text value.
- Chips are buttons with accessible names, `aria-expanded` and native popovers.
- The report uses `role="table"`, `role="row"` and `role="columnheader"` for its breakdowns.
- Every icon-only button has a label and a tooltip.
- The report is keyboard navigable through the app's settings layout.

## Data semantics

- **Fresh tokens** exclude cache reads and writes.
- **Processed tokens** include all input, output, reasoning and cache traffic, so they are larger than the
  number shown in the header chip.
- **Cost** is what OpenCode records for the session; the local report also values tokens at each model's
  list price.
- **Go limits** are read from `experimental.usage.limits` on the local server; the plugin does not scrape
  the Console or estimate limits from tokens.
- **Reset times** come from the server. The monthly window starts one calendar month before the reset, so
  its length varies.
- **Pace** is usage versus elapsed time, not a prediction of the subscription's rules.

Next: [Installation](installation.md) · [Privacy](privacy.md) · [Troubleshooting](troubleshooting.md)
