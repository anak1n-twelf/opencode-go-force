# Installation

This guide installs OpenCode Go Force from a local clone. The plugin has no OpenCode server part: it is one
prebuilt CommonJS bundle that OpenCode Desktop loads from the folder you register. The clone commands pin
the `v0.2.0` release; omit `--branch v0.2.0` to track `main`.

## Requirements

| Requirement | Notes |
| --- | --- |
| OpenCode Desktop **2.4.1** | The GUI plugin API is experimental and tied to the Desktop release |
| OpenCode Go subscription | Needed for the limits chip, popover, panel limits and limits report |
| Git | To clone the repository |
| Node.js **22.18+** | Only for building from source; the repository ships a prebuilt bundle |

The local usage report, commands, sidebar quota and session statistics work without a Go subscription.
Only the Go-specific limits are empty.

## Windows

### 1. Clone the repository

```powershell
git clone --branch v0.2.0 https://github.com/anak1n-twelf/opencode-go-force.git "$env:USERPROFILE\opencode-go-force"
```

You can choose another folder, for example `D:\plugins\opencode-go-force`. Avoid paths with `#`, `%` or
non-ASCII characters if you want the simplest JSON escaping.

### 2. Register the plugin

Open `%USERPROFILE%\.config\opencode\opencode.jsonc` in an editor. Add the folder to the existing
`plugins` array:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "C:/Users/<you>/opencode-go-force"
  ]
}
```

If the array already contains plugins, keep them and add a comma:

```jsonc
{
  "plugins": [
    "C:/Users/<you>/another-plugin",
    "C:/Users/<you>/opencode-go-force"
  ]
}
```

Use **forward slashes** in the path. Windows accepts `C:/Users/...` in JSON; backslashes must be doubled,
which is easy to get wrong.

### 3. Let OpenCode reload

Save the file. OpenCode watches `opencode.jsonc` and reloads plugins automatically; `/reload` forces a
full reload if needed. No restart of the desktop app is required.

### 4. Verify

- Open **Settings → Extensions → Plugins**. The row **@anak1n/opencode-go-force** appears with its switch on.
- Open a session. The statistics chip and the Go chip appear in the header.
- Open the command palette and search for **Go usage**.

## Linux

### 1. Clone the repository

```bash
git clone --branch v0.2.0 https://github.com/anak1n-twelf/opencode-go-force.git ~/opencode-go-force
```

### 2. Register the plugin

Edit `~/.config/opencode/opencode.jsonc` (or `$XDG_CONFIG_HOME/opencode/opencode.jsonc`):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "/home/<you>/opencode-go-force"
  ]
}
```

Use an absolute path. `~` is not expanded inside JSON strings.

### 3. Verify

```bash
opencode service status
```

Then open **Settings → Extensions → Plugins** in Desktop and confirm the plugin is loaded. If the folder
is correct but the row is missing, see [Troubleshooting](troubleshooting.md).

### 4. Keyring (optional, Console export only)

The Console export stores its API key with Electron `safeStorage`:

- GNOME and most desktops use **libsecret** / GNOME Keyring.
- KDE uses **KWallet**.
- On a headless or minimal session with no secret store, Electron falls back to `basic_text`. Plugin
  version 0.1.0 detects this and **refuses to store the key** instead of writing weakly protected data.
  The local report still works.

To use the Console export on such a machine, install and unlock a secret store, for example:

```bash
sudo apt install gnome-keyring libsecret-1-0
```

Then sign in to a desktop session that starts the keyring, or configure KWallet.

## Build from source (optional)

The repository includes `dist/gui-experimental.cjs`, so this is only needed if you change the source.

```bash
cd ~/opencode-go-force
node --version        # must be >= 22.18
npm ci
npm run check
npm run build
```

Windows PowerShell:

```powershell
cd "$env:USERPROFILE\opencode-go-force"
node --version
npm.cmd ci
npm.cmd run check
npm.cmd run build
```

`npm run build` writes `dist/gui-experimental.cjs`. A running Desktop reloads the bundle on every rebuild;
`npm run watch` keeps rebuilding while you edit.

## Install with a project config

The plugin can also be enabled only for one project. Add it to any `opencode.jsonc` in the project root or
`.opencode/opencode.jsonc`:

```jsonc
{
  "plugins": [
    "C:/Users/<you>/opencode-go-force"
  ]
}
```

Project configuration is merged over the global config. If you install it globally, you do not need a
project entry.

## Update

```bash
cd ~/opencode-go-force
git pull
npm ci
npm run build      # only if dist changed or you build locally
```

Desktop reloads the new bundle when `dist/gui-experimental.cjs` changes. Reopen the report to clear
in-memory report caches; the side panel refreshes on its next poll.

## Uninstall

1. Remove the folder string from the `plugins` array in `opencode.jsonc`.
2. Save the file. The panel, chips, report and commands disappear.
3. Delete the clone.
4. Optional: before deleting, open the report, select **Console**, and press **Disconnect the Console** to
   remove the encrypted key from OpenCode's storage.

The sidebar preference is stored under the plugin's id in OpenCode's global storage. It is a single
boolean and is inert after uninstall.

## Upgrading from an earlier name

In 0.2.0 the project was renamed from OpenCode Go Usage to **OpenCode Go Force**: the repository is
`anak1n-twelf/opencode-go-force` and the npm package `@anak1n/opencode-go-force`. (Before that, the
unscoped `opencode-go-usage` name already belonged to another project.) The plugin id and command ids follow
the package name, so a copy installed under an earlier name starts with a new id: reconnect the Console key
and set the sidebar and display choices again. If your clone's folder still has the old name, point your
`opencode.jsonc` entry at wherever the new copy lives. The usage data itself is read from OpenCode, so
nothing is lost.

## Multiple OpenCode installations

The plugin follows the `opencode.jsonc` of the installation you are running. If you use a portable Desktop
build or a separate profile, clone the plugin once and register the same absolute path in that profile's
global config. Do not copy `node_modules` between operating systems; rebuild instead.

## Offline use

Everything except the optional Console export works offline:

- Limits and local statistics come from the local OpenCode server.
- The Console source needs `https://opencode.ai/console/api/v2/usage/export` and a valid key.
- No fonts, icons or scripts are fetched at runtime.

## What gets written to disk

| Item | Where | Contents |
| --- | --- | --- |
| Plugin code | Your clone + `dist/gui-experimental.cjs` | Read-only to OpenCode |
| Sidebar preference | OpenCode plugin storage | `{ "showQuota": true \| false }` |
| Console key | OpenCode plugin storage via Electron `safeStorage` | Encrypted bytes; never plain text |
| Report cache | Memory | Parsed exports for 7/30/90 days, cleared on reload or disconnect |

No usage data is written to the plugin folder. See [Privacy](privacy.md).

Next: [Features](features.md) · [Troubleshooting](troubleshooting.md)
