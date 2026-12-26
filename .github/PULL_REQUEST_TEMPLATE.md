## What and why

<!-- One or two sentences: what changes and why. Link the issue if there is one. -->

## Checklist

- [ ] The branch was cut from `develop` and the pull request goes to `develop` (only `develop` goes to `main`)
- [ ] `pnpm lint`, `pnpm build`, `pnpm typecheck` and `pnpm test` are green (CI runs them too)
- [ ] Synthetic or anonymised data only: no real person in fixtures, tests, screenshots or the demo
- [ ] No secrets (`.env`, keys) and no links to real private profiles in the diff
- [ ] Requests to other hosts go through `EgressClient`; no CDN, no telemetry, no hosted language model
- [ ] A new dependency has a reviewed open-source licence and `pnpm licenses:report` was run
- [ ] Texts the user sees are in both dictionaries (`pl`, `en`), the documents in `docs/` match the behaviour
