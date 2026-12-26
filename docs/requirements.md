# Requirements of the task and where they are met

The task came from the Polish Ministry of Finance and the National Revenue Administration (KAS): a tool that connects traces from open sources with public crypto addresses. Its document belongs to the organiser, so it is not in this repository. I numbered the requirements and wrote one acceptance test for each in `apps/api/test/zadanie.acceptance.test.ts`. The tests use synthetic data, a local PostgreSQL and no internet.

"Partly" means that something is missing. What exactly is written below the table.

| Id | Requirement | Where | Status |
|---|---|---|---|
| Z-01 | Input: at least one of name, nick, messenger name, login, e-mail, crypto address | `packages/core/src/identity.ts`, `NewCasePage.tsx` | done |
| Z-02 | Automatic search in public sources | `apps/api/src/connectors` | partly |
| Z-03 | Public information only, no logging in, no broken protections | `EgressClient`, `config/egress-allowlist.yaml` | done |
| Z-04 | Analyses that repeat by themselves | `apps/api/src/schedule` | done |
| Z-05 | Results of all analyses are kept | `apps/api/prisma/schema.prisma` | done |
| Z-06 | Results are compared | `packages/core/src/diff.ts` | done |
| Z-07 | New sources, blockchains and analyses can be added | `ConnectorRegistry`, `ChainRegistry` | partly |
| Z-08 | Readable presentation | `apps/web`, `packages/core/src/report` | partly |
| Z-09 | Traces are linked with public crypto addresses | `apps/api/src/pipeline` | done |
| Z-10 | Categories of links and an own confidence score | `config/scoring-rules.v1.yaml`, `packages/core/src/scoring` | done |
| Z-11 | Crypto addresses are recognised in text and extracted correctly | `packages/core/src/extract` | done |
| Z-12 | Signs of cashing out: P2P, gateways, cards, stablecoins, large amounts | `packages/core/src/chain/indicators.ts` | partly |
| Z-13 | Exchanges, custodial wallets, contracts and institutions are ruled out | `config/labels`, `packages/core/src/chain/classify.ts` | partly |
| Z-14 | Optional: changes over time, for example a swapped address | `diff.ts`, the `wayback` connector | done |
| Z-15 | Finds the addresses that are there and no others | `packages/core/src/extract` | done |
| Z-16 | Combines information from different sources | rule `SYNERGY_INDEPENDENT_SOURCES` | done |
| Z-17 | The score follows the described algorithm | `fixtures/expected.json` | done |
| Z-18 | Shows the sources and reasons of a link | the list of rules of every score | done |
| Z-19 | Recognises chosen patterns on the blockchain | `packages/core/src/chain` | done |
| Z-20 | Keeps source, URL, time and what is needed to repeat the analysis | tables `Evidence` and `Run` | done |
| Z-21 | Licences of open-source components are listed | `LICENSES.md`, written by a script | done |
| Z-22 | Node.js and TypeScript, React, PostgreSQL | `apps/api`, `apps/web` | done |
| Z-23 | A language model only locally, replaceable through a common API | `apps/api/src/ai`, off by default | partly |
| Z-24 | No untrusted resources, no data to services that nobody approved | `EgressClient`, the request log | done |
| Z-25 | One repository, containers allowed | `pnpm-workspace.yaml`, `docker-compose.yml` | done |
| Z-26 | Origin of the label lists | headers in `config/labels` | done |
| Z-27 | No secrets in the repository | `.env.example`, `.gitignore` | done |
| Z-28 | README with the required chapters | `README.md`, `README.pl.md`, `docs` | done |
| Z-29 | The demonstration in seven steps | `fixtures/demo-case.json` | done |
| Z-30 | The report separates facts, calculations and conclusions and describes the transfers in order of time | `packages/core/src/report` | done |
| Z-31 | Synthetic data in tests and demo | `fixtures` | done |
| Z-32 | Slides (up to 10) and a film (up to 3 minutes) | `docs/pitch` | done |

## What "partly" means

- **Z-02.** Forums, P2P adverts and social networks are only simulated. See [sources.md](sources.md).
- **Z-07.** A new source is a class in the code, not a file dropped into a folder. A new indicator also needs code.
- **Z-08.** The report is in Polish only. The interface has unit tests and tests of the graph layout. I check the screens with a scripted browser when I make the pictures, there is no end-to-end test in CI apart from one run of the demo case in containers.
- **Z-12, Z-13.** The rules work on synthetic histories, but there are no real lists of payment gateways, card issuers, exchange offices and mixers.
- **Z-23.** Tested with a stand-in for the model server. I have not run it with a real model.
