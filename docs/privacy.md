# Privacy and security

OpenCode Go Force is built to keep your usage data on your machine. This page lists exactly what it
reads, what it stores, what leaves the computer, and how to verify it.

## Summary

- **No remote server and no telemetry.** The plugin has no OpenCode server part and no analytics service; a
  small Electron main-process half exists only for the optional Console export.
- **Local by default.** Limits and statistics come from the OpenCode server running on your computer.
- **The Console export is opt-in.** It is the only feature that sends data to a remote service, and it
  requires a key you provide.
- **The Console key is never exposed to the renderer.** It is encrypted with the OS keychain in the
  Electron main process and sent only to `opencode.ai`.
- **No secrets in this repository.** The source, tests, CI configuration and screenshots are scanned and
  reviewed for keys, tokens, account identifiers, personal paths and session content.

## What the plugin reads

| Data | Source | Purpose | Stored? |
| --- | --- | --- | --- |
| Go limits, reset times, workspace id/name, usage URL, budgets | `GET /api/experimental/usage/limits` on the local OpenCode server | Chips, panel, limits report | No; memory only |
| Session statistics: sessions, prompts, steps, tokens, cost, models, tools, activity | `GET /api/experimental/session/stats` on the local OpenCode server | Panel, report | No; a short-lived bucket cache in memory |
| Session messages | The app's local session store / `GET /api/session/:id/message` | Session statistics chip (turns, steps, TPS, timings) | No; memory only |
| Model and provider names, list prices | The app's own model/provider catalog | Labels and list-price valuation | No |
| Optional Console export (CSV) | `GET https://opencode.ai/console/api/v2/usage/export` | Workspace-wide report and charged cost | Parsed report cached in memory; raw CSV is not written to disk |
| Console API key | You paste it | Authentication for the export | Encrypted with the OS keychain |

The local endpoints are served by OpenCode on `127.0.0.1`. They are the same data OpenCode itself uses for
its usage views and session history.

The Console export's CSV contains per-day, per-model rows with a member identifier and display name.
The plugin aggregates rows by provider and model and counts distinct member identifiers for the
“members” subline. It does not display member names, identifiers or prompts.

## Network calls

The plugin makes no network calls of its own except these:

1. **Local OpenCode API** — over the app's own authenticated local connection.
2. **Console export** — only after you connect a key, and only to
   `https://opencode.ai/console/api/v2/usage/export?range=7d|30d|90d`, with the key in an `Authorization:
   Bearer` header from the **main process**.
3. **External links** — `ctx.system.openExternal` runs only when you click **Open usage in Console** or
   **How to create the key**. No URL is opened automatically.

There are no calls to analytics, crash reporting, CDNs, font services, image hosts, or update servers.
The GUI bundle is loaded by Desktop from your local folder.

## The Console key

### Where it lives

The key is held in the Electron main process, not in a window. Windows ask the main process for a CSV;
they never receive the key.

- **Windows** — Electron `safeStorage` uses DPAPI, tied to your Windows user.
- **macOS** — Keychain.
- **Linux** — KWallet or GNOME Keyring/libsecret.
- **Linux without a secret store** — Electron would fall back to `basic_text` (a hardcoded password).
  Plugin 0.1.0 detects `basic_text` and returns **insecure**, so the key is **not stored at all** and the
  Connect button is disabled until a keyring is available.

The encrypted value is stored through OpenCode's plugin storage under the plugin's id. It is never written
to the clone, logs or report exports.

### Validation

On **Connect**, the key is sent once to the Console export for the last 7 days. Only a successful response
is stored. Error codes are mapped to short messages (`401`, `403`, `429`, `503`, network); the response
body is not copied into the UI or logs.

### Removal

**Disconnect the Console** removes the stored value immediately and clears the in-memory reports for all
ranges. Uninstalling the plugin without disconnecting leaves an encrypted, inert value in OpenCode's
storage; remove it from the report first if you want it gone at once.

## What is stored on disk

| Key | Value | Where |
| --- | --- | --- |
| `plugin.@anak1n/opencode-go-force.sidebarPreferences` | `{ "showQuota": boolean }` | OpenCode global plugin storage |
| `plugin.@anak1n/opencode-go-force.displayPreferences` | `{ "chip": "used" \| "remaining", "sidebar": "used" \| "remaining", "number"?: "monthly" \| "short" }` | OpenCode global plugin storage |
| Console key | Encrypted bytes | OpenCode plugin storage (main process) |
| Report exports | Parsed statistics | RAM only, cleared on reload/disconnect |
| Limits/stats readings | Numbers | RAM only |

No database, cache file, log file or temporary file is created by the plugin. The optional demo build
used for screenshots writes nothing; it is not part of the shipped bundle.

## Logs

The plugin writes one informational line when a Console key is accepted:

```text
go usage: console export connected
```

It contains no key, account id, usage values or prompt. Errors from the Console are not logged with their
response bodies.

## Screenshots and demo data

Most images in `docs/images/` use synthetic demo data. The initial report image, `usage-report.svg`, is a
real aggregate Console capture supplied by the maintainer: it shows workspace totals but no API keys,
prompts, session titles, member names or personal paths.

The other synthetic images use:

- a fictional workspace (`Acme`);
- fictional limits, budgets, tokens, costs, models, tool counts and reset times;
- no real session titles, prompts, account ids, email addresses or file paths.

The screenshot process is documented in [screenshots.md](screenshots.md). Images are reviewed before
commit for window chrome, notifications, sidebars and background content.

## Repository hygiene

- `.gitignore` excludes `node_modules/`, `dist/` build output is intentionally committed, and local
  `.env` files are ignored.
- CI runs a secret scan (`gitleaks`) on every push and pull request.
- The test suite uses fixed fixtures; it does not read your config, credentials or OpenCode data.
- The only string that resembles a credential is the placeholder `oc_sk_…` in the Console input, and the
  literal `Bearer ${key}` template in the request code.

## Verify it yourself

1. Open **Settings → Extensions → Plugins** and confirm only the expected plugin is enabled.
2. Open the app's DevTools **Network** tab and use the report. You should see requests to the local
   OpenCode server; only the Console source adds a request to `opencode.ai`.
3. Search the clone:

   ```bash
   git grep -n -I -E '(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY)'
   ```

4. Check what is stored by OpenCode if you are curious; the Console value is ciphertext, not a readable
   key.

## Threat model and limits

- The plugin protects the Console key from other users on the same machine (DPAPI/Keychain/libsecret)
  and from the renderer process. It does not protect against malware running as your user, a compromised
  OpenCode build, or a debugger attached to the main process.
- The local OpenCode API is trusted. If another local process can impersonate it, it can feed the plugin
  false usage data; it cannot read the Console key through the plugin.
- The Console service and `opencode.ai` are trusted for the optional export.
- The plugin is not a security boundary for OpenCode itself.

If you find a security issue, please follow [SECURITY.md](../SECURITY.md) instead of opening a public
issue with details.
