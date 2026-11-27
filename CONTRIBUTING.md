# Contributing

Thanks for taking the time to improve OpenCode Go Usage.

## Before you start

- Read [docs/architecture.md](docs/architecture.md) and [docs/development.md](docs/development.md).
- Search existing issues and pull requests.
- For a large change, open an issue first so the design can be discussed.
- Never include real API keys, account IDs, prompts, session titles or personal file paths in an issue,
  pull request, test fixture or screenshot.

## Development setup

```bash
git clone https://github.com/anak1n-twelf/opencode-go-usage.git
cd opencode-go-usage
npm ci
npm run check
npm run build
```

Register the clone in `~/.config/opencode/opencode.jsonc` and run `npm run watch` while you work.

## What to include in a pull request

- A short description of the problem and the solution.
- The user-visible behavior change, with a screenshot or a short recording for UI work.
- Tests for pure logic changes (`src/model.ts`, `src/report-model.ts`, `src/console.ts`,
  `src/session-stats.ts`).
- Updated copy in **both** `en` and `es` in `src/i18n.ts`.
- Documentation updates when a feature, setting or data source changes.
- A clean `npm run check` and a rebuilt `dist/gui-experimental.cjs`.

## Style

- TypeScript, strict mode, no `any` unless it is confined to a platform boundary.
- Solid components: read reactive props where they are used; do not destructure `props.session`.
- CSS classes are prefixed `gu-` or `gr-`; colors come from the app's CSS variables with fallbacks.
- Use the app's own components (`ctx.ui.*`) and icons before adding anything custom.
- Keep module scope and `setup` light; async work belongs in components or `createKeyed`.
- Comments explain why, not what.

## Commit messages

Short imperative subjects. One logical change per commit.

```text
Add the 90-day report range
Fix pace projection at the start of a window
Document the Linux keyring requirement
```

## Testing UI changes

1. Run with a Go account: limits, budgets, warning banner, limits report.
2. Run without Go: empty state and **Open providers**.
3. Go offline: limits error and refresh.
4. Connect a Console key with Usage → Read: export, charged cost, disconnect.
5. Test a Linux session without a keyring: the Console connect button is disabled and nothing is stored.
6. Check light/dark themes and a narrow window; labels should collapse, not overlap.
7. Check English and Spanish.

## Screenshots

Screenshots must use synthetic data. Follow [docs/screenshots.md](docs/screenshots.md): no real session
titles, prompts, account names, emails, paths, notifications or keys. Crop or regenerate rather than blur
if in doubt.

## Reporting security issues

Do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contribution is licensed under the MIT license.
