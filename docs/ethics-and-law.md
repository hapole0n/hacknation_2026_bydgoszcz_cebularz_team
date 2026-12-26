# Ethics and law

The tool looks for people. These are the limits I set for it, and where they are enforced.

## Only what is public

- It reads official APIs and pages that anybody can open. It never logs in, never uses leaked data, never gets around a protection.
- Real sources are off by default. The analyst ticks them for one analysis and sees a warning that requests will leave the computer.
- Telegram is off twice: its terms limit the use of user content, so the live access also needs `TELEGRAM_LIVE=true` in `.env`.
- I checked the terms of use and `robots.txt` of each source when I added it. The program does not read `robots.txt` by itself.

## Where requests can go

Every request goes through `EgressClient`. A host that is not on the list in `config/egress-allowlist.yaml` is blocked and the attempt is logged.

| Host | What for |
|---|---|
| `api.github.com`, `raw.githubusercontent.com` | public profiles and their README, commits by author e-mail, addresses in code (needs a token) |
| `api.gravatar.com` | public profile by the hash of an e-mail |
| `ethereum-rpc.publicnode.com` | ENS names and their text records |
| `web.archive.org` | earlier copies of a page |
| `t.me` | public Telegram pages, only after switching them on |
| `api.etherscan.io` | Ethereum: transfers, contract check |
| `api.trongrid.io` | TRON: transfers, contract check |
| `mempool.space` | Bitcoin: transactions of an address |
| `api.nbp.pl` | mean exchange rates of the National Bank of Poland |
| `localhost`, `sandbox-web`, `ollama` | the synthetic pages and an optional local language model |

There is no telemetry, and the interface loads nothing from other hosts, fonts included.

## Synthetic data

The person in the demo, the pages, the adverts and the transfers are made up. The addresses come from random keys, the demo person's e-mail uses the reserved domain example.org, the other names are made up. The repository has a few real addresses, all of them public and institutional: exchange wallets, a DEX router, a token contract, a fundraising address with a public label and examples from specifications. I did not record lists of their transactions, because the other side of a transfer can be a private person.

## What is kept, and for how long

- Of a page: the URL, the time, the SHA-256 of the full content and a short excerpt around the address. The full content is not stored.
- A case can have a retention time. After it the program deletes the case with its runs, evidence, reports and the addresses known only from it. A button does the same at once.
- The request log stays after a case is deleted, because it shows what the program did. Paths in it can contain a nick or an address.

## What the result means

- It is a premise for further checks, not evidence in proceedings. The report says so on its first page and in the chapter about limitations.
- Every sentence in the report is marked as a fact from a source, a calculation or a conclusion that a person has to verify.
- The thresholds of 1,000, 10,000 and 15,000 EUR come from art. 35(1) of the Polish Act on counteracting money laundering and terrorist financing ([Journal of Laws 2025, item 644](https://api.sejm.gov.pl/eli/acts/DU/2025/644/text.pdf)). In the program they are a hint for the analyst, not a legal qualification.
- PLN values use the mean NBP rate of the last business day before the transfer, as in art. 11a of the Polish personal income tax act. Stablecoins are counted as US dollars.

## Who should not use it

The program is a prototype without a login and without roles. It needs a legal basis for processing personal data, and somebody who answers for it. The field "proceedings number / basis" is there for that reason and is copied to the request log view and to the report. It must not be used to look for private people out of curiosity, to harass or expose anybody, or to accuse somebody because of a score.
