# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- The side panel's activity section is a GitHub-style year heatmap again, merging this PC's local stats with the
  Console export's daily request counts without double-counting overlapping days.
- Compact model rows sort by the tokens actually used in the period, not by step count; reused cache reads do not
  count as usage.

### Changed

- The report's top is one full-width chart: the headline and the series legend sit above it, so the empty column beside the
  graph is gone. The chart grows with the report's width, **Totals** follows it directly, and the legend no longer repeats
  the headline total, the single-provider 100% share or the value shown in Totals.

### Fixed

- The usage chart's crosshair and tooltip now follow the pointer. Hovering measured the hit rectangle, which
  already starts at the left padding, and then subtracted that padding again, so the highlighted point sat 48px
  behind the cursor.
- The activity grid no longer ends in a lone square when today is the only day of its week (e.g. on a Sunday).
  That trailing column is hidden; its steps still count in the total.

## 0.3.0 - 2026-11-27

### Added

- **Chip number**: the header chip's percentage reads the monthly window (the centre pie) by default, or the
  ring's 5-hour/weekly window. The ring itself is unchanged.

### Changed

- The display options left the report header for a **Display options** section under the report, in
  OpenCode's own settings rows with selects, a sliders button beside the breadcrumb and a settings-search
  entry. The report header keeps only the report's own filters.

## 0.2.0 - 2026-11-27

*May the quota be with you.*

### Changed

- Renamed from OpenCode Go Usage to **OpenCode Go Force**: the repository is `anak1n-twelf/opencode-go-force`,
  the npm package `@anak1n/opencode-go-force` and the site `anak1n-twelf.github.io/opencode-go-force`. The
  plugin id and command ids follow the package name, so an earlier install starts with a new id: reconnect the
  Console key and set the sidebar and display choices again.

### Added

- The header chip's ring carries the monthly window as a small pie in its centre, inside the same 16px. The
  ring and its label are the tighter of the 5-hour and weekly windows; either window at its limit reads as
  "Go limit".
- Settings choices for what the header chip and the sidebar quota show: used or remaining. The warning colours
  follow what is used in either mode.

### Fixed

- The header ring is now exactly the size of OpenCode's context ring beside it (it was 1.5px narrower).

## 0.1.0 - 2026-11-27

### Added

- Native OpenCode Desktop GUI plugin for OpenCode Go usage.
- Session header chips: session statistics (turns, steps, TPS, timings) and the tightest Go window.
- Quota popover with the 5-hour, weekly and monthly windows.
- Usage side panel: limits, pace, projections, budgets, usage tiles, activity, tokens, models and tools.
- Optional sidebar quota block.
- Settings usage report: local or Console source, 24h/7/30/90-day ranges, token/cost/limits measures,
  provider chart, totals, token types, model/day/hour breakdown and tool reliability.
- Optional Console usage export, with the API key encrypted by the OS keychain in the Electron main
  process.
- English and Spanish copy.
- Commands, session-panel menu item and titlebar shortcut.
- Cross-platform build and CI for Windows, Linux and macOS.
- Documentation, synthetic screenshots, a landing page and issue templates.

### Fixed

- The monthly window started on the wrong day when its reset fell on the 29th–31st (`setMonth` overflow),
  which skewed its pace, elapsed marker and run-out projection.
- The Console report counted people whose only usage was outside the selected range.
- The report chart's labels drifted one hour (or day) from its numbers after the clock rolled over; the
  report now keeps the buckets it was read for and reloads when a bucket ends.
- The Console report's cost chart was titled "value at list price" although it shows the charged cost.
- Budgets named a model by its raw id when the app's model list did not know it, instead of the budget's
  own model name.
- The bucket cache could serve another server's or another time zone's stats.
- The side panel showed the previous range's numbers while a new range loaded, and hid its error.
- Every refresh rebuilt the limit rows of the panel, header chip, report and sidebar twice (the loading flag
  going on and off), not only when a new reading came in. The sidebar quota now keeps its rows and updates
  their text in place: in OpenCode Desktop any DOM change in the sidebar costs a full style pass.

### Changed

- The npm package is `@anak1n/opencode-go-usage`; the unscoped name belongs to an unrelated package. The
  plugin id and command ids follow the package name.

### Security

- Refuse to store the Console key when Linux falls back to Electron's `basic_text` backend.
- Keep the Console key and the export request in the main process; renderers receive only CSV data.
