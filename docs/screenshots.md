# Screenshots

Most images in `docs/images/` were captured from OpenCode Desktop 2.4.1 on Windows 11 with a temporary
**synthetic data build**. The initial report image, `usage-report.svg`, is a real aggregate Console capture
supplied by the maintainer; it contains no API keys, prompts, session titles or member names.

## How they were produced

The feature images use a throwaway copy of the plugin patched with a demo module that returns fixed values
for:

- the three Go windows and one budget;
- local session statistics and activity;
- the session statistics chip;
- a disconnected, secure Console status.

Then:

1. The demo bundle was loaded in Desktop with the same layout as the real plugin.
2. Each surface was opened with the plugin's own commands or demo auto-open, then captured at native
   resolution.
3. The captures were cropped to the plugin surface (panel, report content, header chips, sidebar block) so
   the session list, session titles, prompts, settings navigation and desktop were excluded.
4. The temporary bundle was replaced by the normal production bundle. The demo module is **not** part of
   this repository or the shipped plugin.

The initial report image was captured normally from the maintainer's Console; the Windows taskbar was
cropped, and the image is a single WebP payload like the others.

The image padding and borders are added for the README; the UI itself is not retouched, with one exception:
when the monthly centre pie was added, the Go ring in `session-header.svg` was redrawn from the plugin's own
SVG geometry (16 px box, radius 7, 2 px stroke, a 3.75 px centre pie) at the capture's scale, with colors
sampled from the capture. The rest of that image is the original capture.

The files are SVGs with an optimized **WebP** payload embedded as a data URI. That keeps the whole set around
350 KB instead of 2.6 MB while GitHub renders each one as a normal image. The source PNGs are not committed;
regenerate or replace a file with any optimized PNG/WebP and update the Markdown reference if you prefer a
standalone image.

## Demo values

| Field | Value |
| --- | --- |
| Workspace | `Acme` |
| 5-hour / weekly / monthly | 84% / 61% / 28% used |
| Budget | Claude Sonnet 4.5, $18.40 of $25.00 |
| Session | 14 turns, 42 steps, 52.4 tok/s |
| Report | 224.9M processed tokens, 180 sessions, 3,815 prompts |
| Models | DeepSeek V4.1 Flash, Claude Sonnet 4.5, GPT-5.1 Codex |
| Tools | 18,432 calls, 98.5% succeeded |

These values apply to the synthetic feature images. The initial report image shows the maintainer's real
aggregate totals (processed tokens, charged cost and cache savings), but no keys, prompts, member names or
session titles.

## Inventory

| Image | Surface | What it shows |
| --- | --- | --- |
| `session-header.svg` | Session header | Statistics chip, Go chip (5-hour ring, monthly centre pie; shown with **Chip number: 5h / weekly**) and the context ring |
| `go-popover.svg` | Quota popover | The three windows, resets and the panel action |
| `panel-limits.svg` | Usage panel | Warning banner, limits, pace, budgets and usage tiles |
| `panel-usage.svg` | Usage panel | Activity, token mix, models and the range selector |
| `sidebar-quota.svg` | Sidebar | The compact remaining-quota block |
| `usage-report.svg` | Settings report | Real aggregate Console report: range controls, chart, provider split and totals |
| `report-limits.svg` | Settings report | Limits measure with the three windows and budgets |
| `console-connect.svg` | Settings report | Console source, connect card and privacy note |

## Replacing an image

- Use synthetic data. Never capture a real usage report, key, workspace id, email, session title, prompt
  or personal path.
- Crop to the plugin surface; if the app shell is needed, review every pixel for personal content.
- Keep the same file name and roughly the same aspect ratio so the README stays stable.
- Update this inventory if you add or remove a surface.
- Run the repository's secret scan and review the diff before committing.

If you are unsure, open an issue with a description instead of a screenshot and a maintainer can help.
