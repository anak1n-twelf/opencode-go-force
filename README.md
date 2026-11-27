<div align="center">

# OpenCode Go Force

**Live OpenCode Go limits, quota pace and token analytics, inside OpenCode Desktop.**

*May the usage be with you.*

[![CI](https://github.com/anak1n-twelf/opencode-go-force/actions/workflows/ci.yml/badge.svg)](https://github.com/anak1n-twelf/opencode-go-force/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-2.4.1-6f42c1)](https://opencode.ai)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-2ea44f)](#compatibility)

[Features](#feature-tour) · [Install](#installation) · [Website](https://anak1n-twelf.github.io/opencode-go-force/) · [Documentation](#documentation) · [Privacy](docs/privacy.md) · [Development](docs/development.md) · [Español](README.es.md)

</div>

![OpenCode Go Force report](docs/images/usage-report.svg)

OpenCode Go Force is a native GUI plugin for **OpenCode Desktop 2.4.1**. It puts the three OpenCode Go
usage windows in the session header, shows how fast you are consuming them, and turns the usage OpenCode
already records into a full report with charts, breakdowns, token types, model costs and tool reliability.

- **No second dashboard.** Everything is rendered by OpenCode Desktop, in its own header, side panel and
  Settings page.
- **No proxy and no telemetry.** The plugin reads the local OpenCode server and, only if you ask it to, the
  official Console usage export.
- **Private by design.** Local usage never leaves the machine. An optional Console API key is encrypted
  with the OS keychain and stays in the Electron main process.

## Feature tour

### Session header, at a glance

![Session header chips](docs/images/session-header.svg)

Two chips sit beside OpenCode's context ring:

- **Session statistics** — turns, steps, live tokens per second. Click it for LLM time, tool time, average
  time to first token and both the last-answer and whole-session TPS.
- **Go quota** — a compact ring and a percentage. The ring is the tighter of the 5-hour and weekly windows,
  and a small pie in its centre is the monthly one; the percentage reads the monthly window by default.
  Colors move from calm to warning to danger as each window fills. Choose in **Settings → Usage → Display
  options** which window the number reads and whether it shows the share used or the share left.

Both respect the compact header: only the icon and ring remain when there is no room for labels.

### Quota popover

![Go quota popover](docs/images/go-popover.svg)

The Go chip opens a popover with all three windows — **5 hours**, **weekly** and **monthly** — each with
used percentage, reset countdown and warning level. A button opens the full usage panel without leaving
the session.

### Usage side panel

<p align="center">
  <img src="docs/images/panel-limits.svg" alt="Usage panel: limits and budgets" width="420">
  <img src="docs/images/panel-usage.svg" alt="Usage panel: activity, tokens, models and tools" width="420">
</p>

The **Usage** panel is a real side tab, not an overlay. It can be dragged to the bottom pane and reopened
from the side panel's **+** menu.

- **Limits** — 5-hour, weekly and monthly meters with the used share, the reset time, a pace marker and
  projections such as “at this pace it runs out in 2h 10m”. A banner appears when a window is nearly full
  or already limited.
- **Budgets** — optional spending budgets reported by OpenCode, with model coverage and reset time.
- **Your usage** — today, 7 days or 30 days: prompts, steps, tokens, sessions, subagents and cost.
- **Activity** — one bar per day with the active-day count and streak.
- **Tokens** — input, output and reasoning split, plus cache reads.
- **Models** — one row per model with step share, provider, variants and cost.
- **Tools** — the busiest tools with call counts, failures and success rate.

### Sidebar quota

![Sidebar quota](docs/images/sidebar-quota.svg)

An optional, compact quota block above the sidebar footer shows the share left (or used, if you prefer) of all three windows.
The window closest to its limit also shows when it resets. Turn it on or off, and choose used or remaining, in **Settings → Usage → Display options**.

### Full usage report

**Settings → Usage** is the long-form report:

- **Sources** — *This computer* reads OpenCode's local session history; *Console* reads the official
  workspace export from every device.
- **Ranges** — past 24 hours, 7, 30 or 90 days.
- **Measures** — tokens, list-price value, or the Go limits themselves.
- **Chart** — daily or hourly, split by provider, with an interactive crosshair.
- **Totals** — processed tokens, cached and uncached input, output, list-price value and cache savings.
- **Tokens by type** — input, cache read, cache write, output and reasoning.
- **Breakdown** — by model, day or hour, ranked by tokens or value.
- **Tools** — calls, success rate, failures and median duration per tool.
- **Limits** — the same three Go windows and budgets, with more room than the side panel.

![Usage report limits](docs/images/report-limits.svg)

### Console export (optional)

![Console connection](docs/images/console-connect.svg)

If you have a Console API key with **Usage → Read**, the report can include every device in your
workspace and the amount the Console actually charged. The key is validated once, encrypted with
DPAPI/Keychain/libsecret, and never exposed to the app's windows. No key is required for local usage.

### Commands and navigation

| Where | Entry |
| --- | --- |
| Command palette | **Open Go usage**, **Refresh Go usage**, **Open Go usage report** |
| Session panel **+** menu | **Go usage** |
| Titlebar | **Usage** shortcut to the Settings report |
| Settings | **Usage** page with searchable **Usage**, **Limits** and **Display options** entries |
| Display options | What the header chip shows, its number's window, the sidebar quota switch and what it shows |

Every entry follows the app language (English and Spanish are included). The plugin declares no default
shortcut, so you can bind `@anak1n/opencode-go-force.open` in **Settings → Shortcuts** without conflicts.

## Installation

### Requirements

- **OpenCode Desktop 2.4.1** (the GUI plugin API is experimental and versioned with the app).
- An **OpenCode Go** subscription connected in OpenCode for the limits views. The local usage report works
  without Go.
- **Node.js 22.18 or newer** only if you want to build from source. The repository ships a prebuilt
  `dist/gui-experimental.cjs`, so a normal install does not need Node.

### Windows (PowerShell)

```powershell
git clone --branch v0.2.0 https://github.com/anak1n-twelf/opencode-go-force.git "$env:USERPROFILE\opencode-go-force"
```

Open `%USERPROFILE%\.config\opencode\opencode.jsonc` and add the folder to `plugins`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "C:/Users/<you>/opencode-go-force"
  ]
}
```

Use forward slashes. Keep any existing entries in the array.

### Linux

```bash
git clone --branch v0.2.0 https://github.com/anak1n-twelf/opencode-go-force.git ~/opencode-go-force
```

Edit `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "/home/<you>/opencode-go-force"
  ]
}
```

### Verify

The clone commands above pin the release tag. Omit `--branch v0.2.0` to track `main` instead.

1. Save the config. OpenCode reloads plugins automatically.
2. Open **Settings → Extensions → Plugins**; **@anak1n/opencode-go-force** should be listed and enabled.
3. Open a session. The stats chip and the Go chip appear in the header. If you do not see them, check
   [Troubleshooting](docs/troubleshooting.md).

### Update

```bash
cd ~/opencode-go-force   # or %USERPROFILE%\opencode-go-force
git pull
```

If you changed the source, rebuild with `npm ci && npm run build`. OpenCode reloads the new bundle.

### Uninstall

Remove the folder from `plugins` and delete the cloned directory. The optional Console key and the
sidebar preference live in OpenCode's own storage; remove the key from the report before deleting the
plugin if you want it gone immediately.

More detail: [Installation guide](docs/installation.md).

## Privacy and security

- **Local first.** Limits and statistics come from the OpenCode server running on your machine. The
  plugin has no remote server, no analytics and no update pings.
- **No credentials in this repository.** The source, tests, CI and screenshots contain no API keys,
  tokens, account IDs, session titles or personal paths. Feature screenshots use synthetic data; the
  initial report image is a real aggregate capture from the maintainer's workspace, with no keys, prompts
  or member names.
- **Console key.** Optional. It is encrypted with Electron `safeStorage` (DPAPI on Windows, Keychain on
  macOS, libsecret on Linux), kept in the main process, and sent only to `opencode.ai`. Without a working
  keychain the plugin refuses to store it.
- **Report exports** are cached in memory per range and cleared when you disconnect or the key changes.

Read the full data inventory in [docs/privacy.md](docs/privacy.md).

## Compatibility

| | Status |
| --- | --- |
| OpenCode Desktop 2.4.1 | Supported |
| Windows 10/11 (x64, ARM64) | Supported; runtime-tested on Windows 11 |
| Linux (x64, ARM64; deb, rpm, AppImage) | Supported; build and tests verified on Ubuntu 24.04 |
| macOS | Build and tests in CI; runtime not verified on a Mac |
| Light and dark themes | Follows the app theme |
| English, Spanish | Included; other locales fall back to English |

The GUI plugin API is experimental. A future Desktop release may change it; pin the plugin version that
matches your Desktop version and check the release notes before upgrading.

## How it works

```text
OpenCode Desktop window                     Electron main process
┌──────────────────────────────┐            ┌──────────────────────────────┐
│ header chips / panel / report│            │ optional Console client      │
│            │                 │            │  key in OS keychain          │
│            ▼                 │            │  CSV export only             │
│ OpenCode local server client │            └──────────────▲───────────────┘
│  experimental.usage.limits   │                           │ typed IPC
│  experimental.session.stats  │───────────────────────────┘
│  session messages            │
└──────────────────────────────┘
```

The GUI bundle is one CommonJS file loaded by Desktop. Most of it renders in the app's windows; a small
main-process half exists only for the optional Console export, where it keeps the key and makes the call. See
[docs/architecture.md](docs/architecture.md) for the process split, data sources, polling and the pace
algorithm.

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
```

`npm run watch` rebuilds `dist/gui-experimental.cjs` on every change; OpenCode reloads the plugin in every
window and in the main process. The build is byte-for-byte reproducible across Windows, Linux and macOS.

Read [docs/development.md](docs/development.md) for the local workflow, the source map and the demo-data
screenshot process.

## Documentation

| Document | Contents |
| --- | --- |
| [Features](docs/features.md) | Every section, state and number in the UI |
| [Installation](docs/installation.md) | Windows, Linux, updates, uninstall |
| [Privacy](docs/privacy.md) | Data inventory, network calls, key storage |
| [Architecture](docs/architecture.md) | Processes, files, data flow, algorithms |
| [Development](docs/development.md) | Build, test, debug, release |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and fixes |
| [Screenshots](docs/screenshots.md) | How the images were produced |
| [Contributing](CONTRIBUTING.md) | Issues, pull requests, style |
| [Security](SECURITY.md) | Reporting a vulnerability |
| [Changelog](CHANGELOG.md) | Release history |

## License

[MIT](LICENSE) © 2026 Anak1n (TWELF Tech and Design)

OpenCode is a product of Anomaly Innovations. This plugin is an independent community project and is not
affiliated with or endorsed by OpenCode. “OpenCode Go” refers to the subscription plan exposed by
OpenCode's own local API.
