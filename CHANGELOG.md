# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-11-27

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
- Cross-platform build and CI for Windows and Linux.
- Documentation, synthetic screenshots and issue templates.

### Security

- Refuse to store the Console key when Linux falls back to Electron's `basic_text` backend.
- Keep the Console key and the export request in the main process; renderers receive only CSV data.

[Unreleased]: https://github.com/anak1n-twelf/opencode-go-usage/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/anak1n-twelf/opencode-go-usage/releases/tag/v0.1.0
