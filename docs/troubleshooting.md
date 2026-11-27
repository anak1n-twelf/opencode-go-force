# Troubleshooting

## The plugin does not appear in Settings → Extensions → Plugins

1. Confirm the path in `opencode.jsonc` points to the folder that contains `package.json` with
   `"name": "@anak1n/opencode-go-force"` and the `./gui-experimental` export.
2. Use forward slashes (`C:/Users/you/opencode-go-force`) or a POSIX absolute path.
3. Save the config and run `/reload`; OpenCode watches config files but a manual reload rules out a missed
   event.
4. Check the OpenCode log (`~/.local/share/opencode/log/opencode.log` on Linux/macOS,
   `%USERPROFILE%\.local\share\opencode\log\opencode.log` on Windows) for a plugin load error.
5. Confirm `dist/gui-experimental.cjs` exists. If you cloned only part of the repository, run
   `npm ci && npm run build`.

## The plugin is listed but the switch is off

Turn the switch on. The plugin's GUI is disabled without deleting its config. If the row says it failed to
load, open DevTools and check the Console for an evaluation error; a bundle that imports a module the host
does not provide fails at load time.

## The plugin is listed but there are no chips

- Open a session. Both chips belong to the session header.
- The statistics chip only appears once the session has at least one assistant step.
- The Go chip only appears when the local server returns a Go reading. Without a Go subscription, the
  panel shows **No OpenCode Go subscription here** and offers **Open providers**.
- If the header is very narrow, the chips collapse to their icon/ring; the labels are hidden by design.

## I have Go but the panel says there is no subscription

The reading comes from the workspace the session belongs to. Check that:

- the Go subscription is connected in **Settings → Providers**;
- the session's folder belongs to the same workspace/account;
- the OpenCode version is 2.4.1 or a version that still exposes `experimental.usage.limits`.

Try **Refresh** in the panel. If it still fails, the panel's error state explains whether the local server
could not be reached.

## Limits look stale

- The header chip and sidebar refresh every 120 seconds; the open panel and report every 30 seconds.
- Press **Refresh** in the panel or report to read immediately.
- A cached report range is reused for up to 60 seconds.
- If the app was asleep, the first refresh after wake can take a moment. The updated footer shows the age
  of the reading.

## The Console source rejects my key (401/403)

- `401` — the key is wrong, expired, revoked, or has whitespace. Create a new key and paste it again.
- `403` — the key cannot read usage. It needs **Usage → Read**. A member's personal key cannot read
  workspace usage; use a service-account key or an owner/admin key.
- `429` — the Console is rate limiting. Wait a minute.
- `503` — daily totals are not ready yet. Try later.

The key is checked once against the last 7 days. The response body is not shown; only the mapped error.

## “Your system keychain is not available”

This appears on Linux when Electron selected the `basic_text` backend (no GNOME Keyring/KWallet), or when
encryption is unavailable. The plugin intentionally refuses to store the Console key in that state.

- Install and unlock a secret store, for example `sudo apt install gnome-keyring libsecret-1-0`.
- Sign in to a desktop session that starts the keyring, or configure KWallet.
- The local usage report, chips and panel still work; only the Console export is disabled.

On Windows and macOS this message normally means the OS keychain is unavailable to the app; check the
system credential service.

## The report is empty for “This computer”

- The range may have no sessions in this workspace. Try 30 or 90 days.
- The report only counts sessions under the current workspace. Switch the source to **Console** if you
  need every device.
- If the stats endpoint fails, the page shows **Usage details are not available right now.** Check that the
  OpenCode server is running (`opencode service status`).
- The 24-hour range uses hours and the others use local calendar days; a session just before midnight can
  appear in the previous day.

## The sidebar quota block is missing

The GUI SDK has no sidebar slot, so the plugin inserts its block before the sidebar footer using a DOM
selector. A Desktop update can change that selector. The block is also hidden when:

- **Show quota in sidebar** is off;
- there is no Go reading;
- the sidebar is collapsed.

If you are developing, update `footerSelector` in `src/sidebar.tsx`. If you are not, open an issue with your
Desktop version and a screenshot of the sidebar.

## The header chips overlap or look wrong

- This is most likely a header width or density change in a new Desktop version.
- Try a wider window; the chips hide their labels when compact.
- Report the Desktop version, theme, scale factor and a screenshot with synthetic data if possible.

## The build fails

| Error | Fix |
| --- | --- |
| `Vite requires Node.js version 20.19+ or 22.12+` | Use Node 22.18+ (`node --version`) |
| `npm ci` cannot find a lockfile | Run it from the repository root; do not delete `package-lock.json` |
| `Cannot find module '@opencode/plugin/gui'` | Run `npm ci`; the dependency is in `node_modules` |
| `effect/... is not a module the OpenCode app provides` | Import from `effect` or another shared entry, not a private subpath |
| `tsc` errors after an Electron update | Update `@types/node`/Electron types and cast narrowly at the boundary |
| Build works but Desktop shows the old UI | Check the folder in config; rebuild `dist/gui-experimental.cjs`; reopen the window |

After dependency changes:

```bash
rm -rf node_modules
npm ci
npm run check
```

Windows PowerShell: `Remove-Item -Recurse -Force node_modules`.

## A Desktop update broke the plugin

The GUI plugin API is experimental. Pin the plugin version that matches your Desktop release and read the
release notes. If a registry export moved, the plugin's guard (`if (!Panel || !Command ...) return`) should
keep other plugins working, but the affected surface may disappear. Please open an issue with:

- Desktop version and channel;
- OS and version;
- plugin version/commit;
- what disappeared;
- a DevTools console error, if any.

## How do I reset the plugin state?

- **Console key** — open the report, select **Console**, press **Disconnect the Console**.
- **Sidebar block** — toggle **Show quota in sidebar** in Settings → Usage → Display options.
- **Everything** — remove the plugin from `opencode.jsonc`, save, then re-add it. The encrypted key remains
  in OpenCode's storage until you disconnect it; it is inert without the plugin.

## Where are the logs?

OpenCode writes its logs under `~/.local/share/opencode/log/` (Linux/macOS) or
`%USERPROFILE%\.local\share\opencode\log\` (Windows). Plugin load errors appear there; the plugin itself
logs only `go usage: console export connected` when a Console key is accepted.

For a deeper trace, run OpenCode with `OPENCODE_LOG_LEVEL=DEBUG` and reproduce once. Do not paste keys,
auth headers, prompts or file contents into a public issue.

## Still stuck?

Open an issue with the [bug report template](https://github.com/anak1n-twelf/opencode-go-force/issues/new?template=bug_report.yml).
Include versions and a description; replace any personal data in screenshots with synthetic values.
