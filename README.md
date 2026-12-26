English | [Polski](README.pl.md)

![KROPKA: a window with the name, the link graph of the demo case growing page by page, and me on the stage of HackNation 2026](docs/assets/banner.webp)

[![CI](https://github.com/hapole0n/hacknation_2026_bydgoszcz_cebularz_team/actions/workflows/ci.yml/badge.svg)](https://github.com/hapole0n/hacknation_2026_bydgoszcz_cebularz_team/actions/workflows/ci.yml)
[![TypeScript: NestJS, React, PostgreSQL](https://img.shields.io/badge/TypeScript-NestJS%2C%20React%2C%20PostgreSQL-1c2f7a)](docs/architecture.md)
[![Licence: all rights reserved](https://img.shields.io/badge/licence-all%20rights%20reserved-6e6e6e)](LICENSE)

# KROPKA

KROPKA looks for the person behind a crypto address and uses only public sources. In the demo case, about an invented person, it reads 13 pages, finds 10 addresses and links 3 of them to the person with a score of 95 or more out of 100, each point with its reason. This is one analysis, filmed in the running program:

![One analysis from the form to the report: typing the identifiers, the result, the reasons of a score, the graph, the address card, the report](docs/assets/demo.en.webp)

You type what is known about somebody: a nick, an e-mail, a messenger name, a full name or an address. The program searches open pages and APIs, takes crypto addresses out of the text, scores every link and shows where the money went. The person, the pages and the transfers of the demo are synthetic.

It is my entry for HackNation 2026 in Bydgoszcz, for a task of the Polish Ministry of Finance and the National Revenue Administration (KAS).

## Results of the demo case

| What | Result |
|---|---|
| Pages with evidence | 13, each stored with its URL, time and SHA-256 |
| Addresses found | 10, on Bitcoin, Ethereum and TRON |
| Linked with the person | 6, with scores 100, 100, 95, 50, 20 and 15 |
| Ruled out with score 0 | 4: exchange wallet, DEX router, donation address, exchange office |
| Cash-out signals | 2: PLN 46,109.09 to a deposit address of an exchange, PLN 68,800.35 to an exchange office |
| The other direction, from an address to accounts | 3 accounts that published it, with scores 90, 90 and 75 |
| Time of one analysis | 0.1 s, median of 10 runs on 2 cores, local pages |
| Report | 12 chapters, 15 pages in PDF, the same content as JSON |
| Tests | 533 passed, 8 live ones run on request |
| The same case in a real browser | 9 checks, from the form to the PDF |

The numbers come from [`results.json`](results.json), which `node scripts/with-program.mjs node scripts/demo-results.mjs --tests` writes. The pages are a small synthetic internet that is part of the repository. The table therefore says how the method works on a case with a known answer, and nothing about how much it would find on a real person.

## How it works

```mermaid
flowchart LR
    I["What is known<br/>nick, e-mail, name,<br/>messenger, address"] --> S["Search<br/>public APIs and pages"]
    S --> X["Extraction<br/>addresses with a<br/>valid checksum"]
    X --> C["Blockchain<br/>transfers, labels,<br/>values in PLN"]
    C --> P["Score<br/>25 written rules"]
    P --> R["Report<br/>facts, calculations,<br/>conclusions"]
    R -. "every 15 min, hour or day" .-> S
```

- **Search.** GitHub, Gravatar, ENS and the Wayback Machine, Telegram after switching it on. Every request goes through one class with a list of allowed hosts, rate limits and a log that the analyst can read.
- **Extraction.** Bitcoin, Ethereum and TRON addresses are accepted only with a correct checksum. The tests check this with 1,200 random texts that contain valid addresses and 1,200 with one wrong character.
- **Blockchain.** Transfers come from Etherscan, TronGrid and mempool.space. Their value in PLN uses the mean rate of the National Bank of Poland (NBP) from the last business day before the transfer. Transfers to exchanges, exchange offices, payment gateways and card issuers are cash-out signals, compared with the thresholds of the Polish AML act: 1,000, 10,000 and 15,000 EUR.
- **Repeating.** A case can be analysed again every 15 minutes, hour or day. The program compares the runs and reports what is different.
- **Report.** Each sentence is marked as a fact from a source, a calculation or a conclusion to verify. The report is in Polish, the interface in Polish and English.

More in [architecture](docs/architecture.md), [sources](docs/sources.md) and [ethics and law](docs/ethics-and-law.md).

![Link graph: identifiers on the left, addresses in the middle, pages and counterparties on the right, excluded addresses in red](docs/assets/screens/3-graph.en.png)

In the second film somebody replaces the address on the profile page between two analyses. The next one names the page, the old address and the new one:

![Two analyses of one case: after the first one the address on the profile page is replaced, the second one reports the page with the old and the new address](docs/assets/swap.en.webp)

## How the score is computed

The strongest page gives the starting points: 85 for a person's own website or profile, 70 for a sale advert, 50 for a forum post, 25 for a giveaway. Then rules add and take away points, each with its reason and its evidence. If the address belongs to an exchange, a contract or another institution, the score is 0.

![Score of the ten addresses rule by rule, and the running sum sent to cash-out services against the three thresholds](docs/assets/score.en.gif)

The first address stands on the person's website (+85) next to an e-mail that belongs to the case (+10), a second site shows it too (+15), and it was used at that time (+5). That makes 115, cut to 100.

The fifth one belongs to somebody else, who uses the same nick on a hobby forum. A forum post gives 50, but only the nick fits (-10) and two other accounts publish the same address (-20). It ends with 20 and the word "low".

All rules, with a worked example, are in [confidence-score.md](docs/confidence-score.md). The analyst can confirm or reject a link. The decision is stored next to the score and does not change it.

## What went wrong and what I changed

After the event I checked every sentence of the documentation against the code. These were real mistakes in version 1.0.1.

| What was wrong | What I changed |
|---|---|
| Amounts were rounded to two decimals, so 0.00345678 BTC was shown as 0 | Amounts keep 8 decimals |
| A token transfer of value zero counted as activity, and anybody can send one in somebody else's name | Such transfers are left out, a note says how many |
| The messenger name `@kantor` matched the ordinary Polish word "kantor" and got 10 points | A messenger name must be written as a contact: `@name`, `t.me/name` or after the name of a messenger |
| The pages in the link graph were in a random order, so the same case looked different after every analysis | They come in the order in which they were read, and a test compares two runs |
| One nick on three sites was counted as three strangers, which cost 20 points | The rule counts different nicks |
| The web archive refused to answer (HTTP 429) and the result said "no earlier copies" | A refusal is an error in the result |
| A redirect to another host took the API key along | Keys are dropped when the host changes |
| In Docker every link to the evidence led to a host that only the containers know | Links use the address the browser can open |
| The retention time of a case was stored and never applied, and no case could be deleted | Expired cases are deleted, a button deletes one at once |
| Boxes and labels of the link graph covered each other | My own layout in columns, with tests that nothing overlaps; the page needs 564 kB of JavaScript instead of 1,003 kB |
| The address card named an NBP rate for ETH, which the bank does not publish | It shows amount, price in USD, NBP rate of the dollar and its date |

## How to run it

With Docker:

```bash
git clone https://github.com/hapole0n/hacknation_2026_bydgoszcz_cebularz_team.git
cd hacknation_2026_bydgoszcz_cebularz_team
docker compose up --build
```

Open http://localhost:5173, choose EN at the top right and click "open the demonstration case". The demo needs the internet only for NBP rates. Without them the values in PLN are marked as missing.

For development, with Node.js 22.12 or newer:

```bash
corepack enable
pnpm install
cp .env.example .env       # the address of the database, keys if you have them
docker compose up -d db    # or your own PostgreSQL 16
pnpm build
pnpm --filter api exec prisma migrate deploy
pnpm sandbox &    # the synthetic pages on port 8088
pnpm dev          # http://localhost:5173, the API needs up to half a minute more
pnpm test         # core, web and API, needs the database
pnpm test:e2e     # the demo case in Chrome, needs `pnpm build` and the database
pnpm test:live    # asks NBP, mempool.space, an Ethereum node and the web archive
```

Real sources are ticked in the form, one analysis at a time. Ethereum and TRON need free keys, `ETHERSCAN_API_KEY` and `TRONGRID_API_KEY` in `.env`.

## What is in the repository

| Folder | Content |
|---|---|
| `packages/core` | extraction, matching, score, on-chain indicators, comparison, report; pure functions |
| `apps/api` | NestJS: pipeline, sources, blockchains, schedule, PDF, Prisma and PostgreSQL |
| `apps/web` | React interface in Polish and English |
| `config` | scoring rules, allowed hosts, lists of address labels |
| `fixtures` | synthetic pages and transfers, expected results, saved runs |
| `e2e` | the demo case in a real browser |
| `docs` | architecture, score, sources, ethics and law, [requirements of the task](docs/requirements.md), [interface](docs/interface.md) |
| `docs/pitch` | [slides](docs/pitch/KROPKA_HackNation2026.pdf) and a [two-minute film](docs/pitch/KROPKA_demo.mp4), in Polish |
| `scripts`, `tools` | synthetic data, licences, results, pictures |

## Who it is for

KROPKA was made for analysts of the tax administration who have a legal basis for processing personal data. It must not be used to look for private people out of curiosity, to harass or expose anybody, or to accuse somebody because of a score. A score is a reason to check further, not evidence. The rules I set are in [ethics and law](docs/ethics-and-law.md).

## Limits

- Forums, P2P adverts and social networks are only simulated. There are no real connectors for them.
- The score is not calibrated on real cases. It is a sum of points, not a probability.
- There are no lists of mixers, sanctioned addresses, payment gateways, card issuers or exchange offices, and only few wallets of exchanges are labelled. An address without a label can look private.
- A nick that is an ordinary word finds pages that have nothing to do with the person.
- The program has no login. It is made for one analyst on one computer, so `docker compose` opens its ports only there.
- For this version I checked NBP, mempool.space and ENS live. Etherscan, TronGrid, GitHub, Gravatar and Telegram were tested only with prepared answers. The web archive gave me its list of copies but refused the copies.
- An optional language model on your own server can suggest the context of an address. It never changes the score, it is off by default, and I have not tried it with a real model.

## About

![HackNation 2026: me on the stage with the laptop, with the mascot of the event, and the hall full of teams](docs/assets/event.webp)

HackNation 2026, Bydgoszcz, 21-22 November 2026, team cebularz, which was one person: me, Oleh Kropyva, a master's student at Lublin University of Technology. The tags up to `v1.0.1` are from the event, version 1.1.0 is from December 2026 ([changelog](CHANGELOG.md)).

The code is public to be read and assessed, all rights are reserved ([LICENSE](LICENSE)). Components of others are listed in [LICENSES.md](LICENSES.md). Powered by Etherscan.io APIs.

Contact: mail@kropyva.com
