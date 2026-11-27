# Development

## Prerequisites

- **Node.js 22.18+** and npm 10+.
- **OpenCode Desktop 2.4.1** to run the plugin.
- Git.
- Windows 10/11 or a Linux desktop. The build is verified on both; runtime is verified on Windows 11.

## First run

```bash
git clone https://github.com/anak1n-twelf/opencode-go-force.git
cd opencode-go-force
npm ci
npm run check
npm run build
```

Windows:

```powershell
git clone https://github.com/anak1n-twelf/opencode-go-force.git
cd opencode-go-force
npm.cmd ci
npm.cmd run check
npm.cmd run build
```

Register the folder in `~/.config/opencode/opencode.jsonc` (or `%USERPROFILE%\.config\opencode\opencode.jsonc`):

```jsonc
{
  "plugins": [
    "C:/Users/<you>/opencode-go-force"
  ]
}
```

Open **Settings → Extensions → Plugins** and confirm the plugin is loaded.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run build` | Builds `dist/gui-experimental.cjs` with Vite |
| `npm run watch` | Rebuilds on every change; Desktop reloads the plugin |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Node's test runner over `tests/*.test.ts` |
| `npm run check` | Typecheck + tests |
| `npm run prepublishOnly` | Check + build (runs automatically before `npm publish`) |

`npm test` uses Node's native TypeScript type stripping, which is why the minimum Node version is 22.18.

## Project layout

```text
.
├── src/                 Plugin source (see docs/architecture.md)
├── tests/               Pure unit tests
├── docs/                User and contributor documentation
│   └── images/          Screenshots (synthetic data)
├── .github/             CI, issue templates, PR template
├── dist/                Committed GUI bundle
├── package.json
├── vite.config.ts
└── tsconfig.json
```

## Loading and reloading

The GUI preset writes one CommonJS file. OpenCode Desktop watches a local plugin folder and reloads the
GUI in every window and in the main process when the file changes:

```bash
npm run watch
```

OpenCode's config watcher reloads the plugin when `opencode.jsonc` changes. `/reload` forces a full reload.
If a change to `main` does not seem to apply, close and reopen the window or restart Desktop; the main
process can outlive a renderer reload.

## Debugging

### Plugin row and errors

**Settings → Extensions → Plugins** shows whether the plugin loaded. A plugin whose server part fails has no
GUI; a bundle that throws during evaluation is listed as failed.

### DevTools

Open the Desktop DevTools with the app's own shortcut (`Ctrl+Shift+I` on Windows/Linux). The plugin runs in
the renderer context, so:

- **Console** shows component errors;
- **Network** shows the local `/api/experimental/usage/limits` and
  `/api/experimental/session/stats` calls, and the Console export request;
- **Elements** shows the `gu-`/`gr-` classes and the sidebar mount.

The main-process half logs one line when the Console key is accepted. Its errors are not sent to the
renderer with response bodies.

### Inspecting data

Use the OpenCode API directly:

```bash
opencode api get /api/experimental/usage/limits
opencode api get /api/experimental/session/stats --data '{"from":0,"tools":"detail"}'
```

The exact shape is in `node_modules/@opencode/client/dist/promise/generated/types.d.ts`
(`UsageLimitsInfo`, `SessionStatsInfo`, `SessionStatsModelUsage`, `TokenUsageInfo`).

### Common development issues

| Symptom | Fix |
| --- | --- |
| Build fails with “`x` is not a module the OpenCode app provides” | Import from the shared entries (`effect`, `@opencode/plugin/gui`, `solid-js`); the preset only externalizes the app's modules |
| Plugin not listed | Check the folder path in `opencode.jsonc`; the package name and `exports` must be intact |
| Plugin listed but no chips | Open a session; the chips require a session and, for Go, a Go subscription |
| Changes do not appear | Check that `dist/gui-experimental.cjs` was rebuilt; confirm the config points at the folder, not at a copy |
| Sidebar block missing | The sidebar DOM selector changed in the Desktop build; update `footerSelector` in `src/sidebar.tsx` |
| Type error in `main.ts` after an Electron update | Electron types change; cast narrowly at the boundary |

## Testing

The tests cover the pure data layer:

- `tests/model.test.ts` — windows, pace, projections, durations, ranges, activity;
- `tests/report.test.ts` — buckets, valuation, chart math, CSV parsing, model folding;
- `tests/session-stats.test.ts` — turns, steps, timings, TPS.

Add a test for any pure function change. UI behavior is checked manually in Desktop with:

1. a Go account (limits, budgets, warning banner);
2. a non-Go workspace (empty state);
3. an offline server (error state);
4. a Console key with Usage → Read (export, charged cost);
5. a Linux machine without a keyring (Console disabled, no key stored).

## Adding a section

1. Add copy to both `en` and `es` in `src/i18n.ts`.
2. Add the component to `src/panel.tsx` or `src/report.tsx`.
3. Use the app's components (`ctx.ui.*`) and the `gu-`/`gr-` class prefixes.
4. Keep numbers in `src/model.ts` or `src/report-model.ts` and test them.
5. Add a screenshot with synthetic data.

## Cross-platform checklist

- No hardcoded `C:\` or `/home/` paths in source, docs or tests.
- No `path.sep` assumptions in plugin code (the app owns paths).
- JSON examples use forward slashes on Windows.
- Keychain behavior differs on Linux; test the `basic_text` path.
- Build on Windows and Linux and compare `sha256sum dist/gui-experimental.cjs`; the current build is
  identical.

## Secret scan

CI runs gitleaks. Locally:

```bash
git grep -n -I -E '(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY)'
```

Review screenshots before committing: no session titles, prompts, account names, emails, file paths,
notifications or API keys.

## Release checklist

1. Update `CHANGELOG.md` and `package.json` version.
2. `npm run check`.
3. `npm run build`.
4. Run the plugin in Desktop: header chips, panel, sidebar, report, commands, Console connect/disconnect.
5. Verify the committed `dist/` is current (`git diff --exit-code dist` after a build).
6. Tag the release (`v0.3.0`) and push.
7. Attach release notes from the changelog. If publishing to npm, `npm publish` runs the prepublish check.

## Commit style

Short imperative subjects, one logical change per commit. Examples:

```text
Add the 90-day report range
Fix pace projection at the start of a window
Document the Linux keyring requirement
```

## License

By contributing, you agree that your contribution is licensed under the MIT license.
