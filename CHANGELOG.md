# Changelog

Dates are in Polish time. The versions up to 1.0.1 were made during HackNation 2026.

## 1.1.0, 26.12.2026

Changed after the event, while I was checking every claim of the documentation against the code.

**Fixed**

- Amounts keep 8 decimals. Before, 0.00345678 BTC was shown as 0.
- Token transfers of value zero are no activity of an address. Anybody can send them in somebody else's name.
- A messenger name must be written as a contact. `@kantor` no longer matches the word "kantor".
- The same nick on several sites is one claimant of an address, not several unrelated people.
- Keywords in capitals with the letter Ł are recognised.
- A web archive that refuses to answer is reported as an error. Before, it looked like "no earlier copies".
- API keys are dropped when a redirect leads to another host.
- In Docker the links to the evidence open in the browser.
- The pages of an address come in the order in which they were read. Before, the order was random, so the graph of the same case looked different after every analysis.
- `pnpm dev` takes the ports from `.env`. Before, the page looked for the API on port 3000 only.
- The taskbar says "SYNTHETIC DATA" only on a run that used nothing but the synthetic pages and transfers. Before, it said so on every screen, also after an analysis with live sources.
- On a phone the amounts of the address card stay in their boxes and long group titles no longer cover the text.
- File references go on after `KR/2026/9999`.
- A crossed threshold is described with both ways of crossing it: one transfer, and the sum of the transfers to cash-out services.
- Transfers without a price are named in every sum. Before, some places showed them as 0.00.

**Added**

- Deleting a case by hand and after its retention time. The time used to be stored and ignored.
- The calculation behind every PLN value: amount, price in USD, NBP rate and its date, on the address card and in the report.
- A link graph in columns that can be read and used from the keyboard. It replaces a graph library, so the JavaScript of the page went from 1,003 kB to 564 kB.
- A warning before the analysis when no ticked source looks an identifier up.
- `pnpm test:live` for the sources that need no key, `pnpm typecheck` for the tests, tests with random addresses, tests of the graph layout and of this documentation.
- `pnpm test:e2e`, the demo case in a real browser from the form to the PDF, also in CI. It asks no other host: the pages and the NBP rates are recorded.
- `pnpm sandbox` serves the synthetic pages without Docker.
- Films of the program made by `tools/capture.mjs`.
- `pnpm demo:results` writes `results.json`, the numbers of the README.
- Documentation in English, README in English and Polish.

**Changed**

- Scoring rules 1.2.0: the same points, stricter conditions.
- `docker compose` opens the ports on this computer only, and the API runs as an ordinary user.
- Security updates of three packages used by the build tools. The graph library that nothing used any more is gone from the dependencies.
- 147 texts of former screens and two unused settings are gone.

## 1.0.1, 22.11.2026

- Shorter hint on the new-case screen, corrected first slide.

## 1.0.0, 22.11.2026

- Slides in PDF, screenshots from a clean database.

## 0.9.0, 22.11.2026

- New look in windows, for all screens. IBM Plex Mono and VT323 are served locally. Keys F1 to F10 with Alt and a digit as the second way.
- One field for all identifiers with automatic recognition. File reference `KR/YYYY/NNNN`, basis of the proceedings, comment of the analyst.
- PDF report in the same fonts and colours.
- A stored analysis keeps the category an address had at that time.

## 0.8.0, 21.11.2026

- One acceptance test for each requirement of the task. List of licences made by a script.
- Search log for every source and identifier. Telegram public pages and search by e-mail in GitHub commits.
- Rate limit in a moving window, correction for TronGrid transfers without token data.

## 0.7.0, 21.11.2026

- Repeated analyses, comparison of runs, notifications. Wayback, Gravatar and ENS connectors. Optional local language model that never changes the score.

## 0.6.0, 21.11.2026

- Report with facts, calculations and conclusions as a page, PDF and JSON, with SHA-256. Request log.

## 0.5.0, 21.11.2026

- Web interface in Polish and English: cases, results with reasons, address card, graph.

## 0.4.0, 21.11.2026

- Blockchain data, categories of addresses, exclusions, cash-out indicators, thresholds, values in PLN at NBP rates.

## 0.3.0, 21.11.2026

- Synthetic pages, `EgressClient`, the pipeline and the API.

## 0.2.0, 21.11.2026

- Extraction and checking of addresses, recognition of context, scoring rules in YAML.

## 0.1.0, 21.11.2026

- Three packages, database schema, containers.
