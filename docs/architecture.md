# Architecture

One repository with three packages, a PostgreSQL database and a folder of synthetic data. The browser talks to the API, the API runs the analysis and keeps every result.

```mermaid
flowchart LR
    B["Browser<br/>apps/web, React"] -->|REST| A["apps/api<br/>NestJS"]
    A --> D[("PostgreSQL 16")]
    A --> P["Pipeline<br/>one analysis = one run"]
    P --> C["packages/core<br/>pure functions, no I/O"]
    P --> S["Connectors<br/>GitHub, Gravatar, ENS,<br/>Wayback, Telegram, sandbox"]
    P --> K["Chain adapters<br/>Etherscan, TronGrid,<br/>mempool.space, fixtures"]
    P -. "off by default" .-> M["Language model<br/>on a local server"]
    S --> E["EgressClient<br/>allowed hosts, rate limit,<br/>cache, request log"]
    K --> E
    M --> E
    E --> N["Public APIs and pages"]
    E --> X["Synthetic pages<br/>fixtures/sandbox-web"]
```

## The parts

| Part | What it does |
|---|---|
| `packages/core` | Finds and checks addresses in text, recognises the context, matches identifiers, scores, computes the on-chain indicators, compares two runs and writes the report document. It reads no files, no network and no clock, so the same input always gives the same output. |
| `apps/api` | REST API, the pipeline, connectors, chain adapters, NBP exchange rates, the schedule, the PDF. |
| `apps/web` | The interface in Polish and English. The link graph is drawn by `src/lib/graph-layout.ts`, without a graph library. |
| `config` | Scoring rules (YAML), allowed hosts, lists of address labels with source, licence and date. |
| `fixtures` | The synthetic pages and transfer histories, the expected result of the demo case, two saved runs, recorded answers for five public addresses. |

## One analysis

1. **Search by identifiers.** Every ticked source gets the identifiers it can look up. The program writes down what each source did with each identifier: found, nothing, skipped because of a missing key, error.
2. **Extraction.** Addresses are cut out of the text and checked: Base58Check and Bech32 or Bech32m for Bitcoin, the EIP-55 checksum for Ethereum, Base58Check for TRON. Transaction hashes and addresses with a wrong checksum are dropped. Addresses split over two lines are joined only when the checksum of the whole fits.
3. **Archives.** When the web archive is ticked, it is asked for earlier copies of up to 10 pages with addresses: which address was there, and when.
4. **Reverse search.** Every address that may belong to a person is searched for once more, to see who else publishes it.
5. **Accounts.** Only when an address was typed in: the accounts that published it, and what else they publish.
6. **Blockchain.** The history of each such address, its category (label, contract check, behaviour), the value of every transfer in PLN and EUR, the cash-out indicators.
7. **Score.** One score for every pair of identifier and address, with the list of rules behind it. See [confidence-score.md](confidence-score.md).
8. **Comparison and report.** The run is compared with the previous one of the same case, notifications are created, the report is built when somebody opens it.

A source that fails never stops the analysis. Its error is shown in the result, because "no answer" and "nothing found" are different things.

## What is stored

| Table | Content |
|---|---|
| `Case`, `Identifier` | the file reference (`KR/2026/0001`), the basis of the proceedings, what is known about the person, the schedule and the retention time |
| `Run` | the parameters, the versions of the rules and of the program, the summary |
| `Evidence`, `Trace` | the page: URL, time, SHA-256 of the full content and a short excerpt; the address found on it and its context |
| `Address`, `Link` | the category and labels of an address; the score, the rules and the decision of the analyst |
| `ChainSnapshot` | the indicators and up to 500 latest transfers as they were at that moment |
| `RunDiff`, `Notification`, `Report` | the comparison, the messages, the finished files |
| `AuditLog` | every request to another host: time, host, path without the query, status |

Old runs are never recalculated. When a rule changes, its version changes too, and a new run shows the difference.

## Decisions and their reasons

- **Rules instead of a trained model.** There is no set of confirmed cases to train on, and an analyst has to be able to explain every point.
- **One class for all outgoing requests.** `EgressClient` checks the host on every hop of a redirect, keeps the rate limits and writes the log. No other code calls `fetch`.
- **The synthetic pages are served over HTTP.** The demo goes through the same code as a real page: request, hash, extraction, log.
- **The report is a document first.** `packages/core` builds one structure, and the page, the PDF and the JSON file show the same one. Its SHA-256 is printed in all three.
- **Messages travel as codes.** The API sends `{ code, params }` and the interface translates them, so nothing in the database depends on a language.

## Adding a source or a blockchain

A source implements `SourceConnector` (`apps/api/src/connectors/connector.ts`): which identifiers it accepts, its terms of use, its rate limit and `search()`. It is registered in `ConnectorRegistry` and its host goes to `config/egress-allowlist.yaml`. A blockchain implements `ChainAdapter` in the same way. Test `Z-07` does both with small plug-ins.
