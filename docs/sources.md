# Sources, labels and rates

What the program can ask, under which conditions, and what I tested. All limits are per second and enforced in `EgressClient`.

## Pages and profiles

| Source | Looks up | How | Limit | Needs | Tested |
|---|---|---|---|---|---|
| `sandbox` | every identifier | the synthetic pages in `fixtures/sandbox-web` | none | nothing | in every test run |
| `github` | nick, login, full name, e-mail, address | [REST API](https://docs.github.com/en/rest): profile, its README, commits by author e-mail, code search | 1 | `GITHUB_TOKEN` only for addresses in code | recorded shapes |
| `gravatar` | e-mail | [REST API](https://docs.gravatar.com/) by the SHA-256 of the e-mail | 1 | `GRAVATAR_API_KEY` for the wallets of a profile | recorded shapes |
| `ens` | Ethereum address, `.eth` name | `eth_call` on a public node, [ENS docs](https://docs.ens.domains/) | 2 | nothing | live, 26.12.2026 |
| `wayback` | pages found by the other sources | [CDX API](https://archive.org/about/terms.php) and the raw copies | 1 | nothing | the list of copies live; the copies themselves only recorded, the archive answered HTTP 429 to my network |
| `telegram_public` | messenger name | the public pages `t.me/<name>` and `t.me/s/<name>` | 0.5 | `TELEGRAM_LIVE=true`, off because of the [terms](https://telegram.org/tos/content-licensing) | recorded shapes |

An ENS name found for an address counts only when the name points back to the same address. For the synthetic person no real service is asked: the synthetic pages answer instead.

**What is missing.** There is no connector for forums, P2P adverts and social networks. They have no official API for this, and reading their pages would need a review of the terms of each one. In the demo the synthetic pages stand in for them, which shows the format and proves nothing about those sites.

## Blockchains

| Chain | Provider | Limit | Needs | Tested |
|---|---|---|---|---|
| Ethereum | [Etherscan API v2](https://docs.etherscan.io): transfers, ERC-20 tokens, bytecode | 3 | `ETHERSCAN_API_KEY` | live during the hackathon, now with recorded answers |
| TRON | [TronGrid](https://developers.tron.network/reference/rate-limits): transfers, TRC-20 tokens, contract check | 10 | `TRONGRID_API_KEY` | live during the hackathon, now with recorded answers |
| Bitcoin | [mempool.space](https://mempool.space/docs/api/rest): transactions of an address | 2 | nothing | live, 26.12.2026 |

A missing key is a note in the result, not an error. For Bitcoin the program reads up to 50 latest transactions and does not group addresses into wallets.

## What an address is

1. A label from `config/labels`. Every list has its source, licence and date in the header, otherwise the program does not start.
2. The contract check: bytecode on Ethereum, `getcontract` on TRON.
3. Behaviour: an address that passes at least 90% of what it receives to a labelled exchange wallet is a deposit address of that exchange. An address with at least 100 mostly one-off counterparties is a service.

| List | Entries | Covers |
|---|---|---|
| `exchanges-tron.json` | 79 | OKX wallets on TRON from its proof of reserves |
| `binance-tron.json` | 8 | Binance wallets on TRON from its public post of 2022 |
| `exchanges.json` | 1 | one Binance hot wallet on Ethereum |
| `dex.json` | 2 | Uniswap routers |
| `charity.json` | 1 | one donation address with a public label; I could not confirm it on an official page |
| `examples.json` | 8 | addresses from specifications and burn addresses |
| `synthetic-demo.json` | 1 | the exchange office of the demo case |

There is no list of mixers, sanctioned addresses, payment gateways, card issuers, exchange offices or exchange wallets on Bitcoin. The rules for them exist and are tested, but without a list such an address is not recognised. In real use a licensed list can be added in the same format.

## Values in PLN and EUR

- Rates: [NBP API](https://api.nbp.pl/en.html), table A, the mean rate of the last business day before the transfer. They are read once and kept in the database.
- Stablecoins count as 1 USD. Another asset gets a value only when the transfer carries a price, as in the synthetic histories. Without a price it is shown as not valued and named in every sum it is missing from.
- A transfer of zero tokens is left out. Anybody can send one in somebody else's name.
