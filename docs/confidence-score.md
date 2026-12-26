# Confidence score

The score says how strongly the collected evidence links one identifier with one address, from 0 to 100. It is a sum of points from written rules. It is not a probability: I had no set of confirmed cases to calibrate it on.

The rules are in [`config/scoring-rules.v1.yaml`](../config/scoring-rules.v1.yaml), version 1.2.0. The starting values for the kinds of sources follow the task of the hackathon, the other rules are mine.

![Score of the ten addresses of the demo case, rule by rule, and the money sent to cash-out services](assets/score.en.gif)

## How it is computed

`score = points for the source + modifiers`, cut to the range 0 to 100. If any exclusion applies, the score is 0.

**1. Points for the source.** The strongest page counts. Others add nothing here, but they can give the bonus for independent sources.

| Where the address was published | Points |
|---|---|
| own profile or website | 85 |
| sale advert, P2P offer, e-mail footer, settlement in a messenger | 70 |
| discussion on a forum | 50 |
| mass comment, giveaway | 25 |

**2. Modifiers.**

| Rule | Points | When |
|---|---|---|
| `IDENT_EXACT_SAME_PLATFORM` | +10 | the author's nick equals the identifier and another identifier of the case stands on the same page, or a messenger name is written as a contact (`@name`, `t.me/name`) |
| `IDENT_EMAIL_EXACT` | +10 | the e-mail stands on the page |
| `SYNERGY_INDEPENDENT_SOURCES` | +15 | the same address on at least two different sites; ten posts on one forum count once |
| `CHAIN_ACTIVE_CONSISTENT` | +5 | the address was used within 90 days of the publication |
| `CHAIN_NEVER_USED` | -10 | the address has no transfers |
| `IDENT_NICK_VARIANT` | -5 | only a variant of the nick fits, for example `jan_kowalski` and `jankowalski` |
| `IDENT_NICK_OTHER_PLATFORM` | -10 | only the nick fits, nothing else on the page confirms the person |
| `IDENT_NAME_ONLY` | -20 | only the full name fits |
| `TRACE_OLDER_THAN_3Y` | -5 | the newest page is older than three years |
| `ADDRESS_MULTI_IDENTITY` | -20 | three or more different people publish the same address |

**3. Exclusions.** The address belongs to an institution or a program, so it says nothing about a person. The contact with it is still recorded, because an exchange can be asked for the data of its customer.

`EXCL_CEX` exchange wallet, `EXCL_CUSTODIAL_DEPOSIT` deposit address of an exchange, `EXCL_CONTRACT` smart contract, `EXCL_MIXER` mixer, `EXCL_CHARITY` fundraising address, `EXCL_EXAMPLE` address from a specification or a burn address, `EXCL_SERVICE` exchange office, payment gateway or card issuer.

**4. Band.** 80-100 very high, 60-79 probable, 40-59 medium (needs a second trace), below 40 low, excluded.

## A worked example

The demo person has the nick `jtestowy`, the e-mail `jan.testowy@example.org` and the messenger name `@jtestowy_pl`. The address `0x8ae1..3A47` stands on the personal website, in the profile of a code hosting site and in an e-mail footer.

| Step for `jtestowy` | Points | Why |
|---|---|---|
| `BASE_OFFICIAL_PROFILE` | +85 | the strongest page is the person's own website |
| `IDENT_EXACT_SAME_PLATFORM` | +10 | the author is `jtestowy`, and the e-mail from the case is on the same page |
| `SYNERGY_INDEPENDENT_SOURCES` | +15 | two different sites show the same address |
| `CHAIN_ACTIVE_CONSISTENT` | +5 | transfers in September and October 2026, the page is from October 2026 |
| `CLAMP` | -15 | 115 is cut to 100 |
| **Score** | **100** | very high |

One address of the case must not score high: another person uses the same nick `jtestowy` on a hobby forum, and two spam accounts copied the address from that post.

| Step for `jtestowy` | Points | Why |
|---|---|---|
| `BASE_FORUM_DISCUSSION` | +50 | a forum post |
| `IDENT_NICK_OTHER_PLATFORM` | -10 | the nick fits, nothing else on the page does |
| `ADDRESS_MULTI_IDENTITY` | -20 | three different accounts publish this address |
| **Score** | **20** | low |

Test `Z-17` compares the score, the band and the rules of all 17 links of the demo case with `fixtures/expected.json`.

## What stands next to the score

- **Hints** say what would change it, for example "a second independent source would add 15 pp".
- **The decision of the analyst** (confirmed or rejected, who, when, why) is stored apart and never changes the number.
- **The version of the rules** is kept with every run. Changing a number in the YAML file means a new version.

## Limits

- The numbers are a judgement, not a measurement. Nobody has checked yet how often a score of 95 is right on real people.
- A nick that is an ordinary word matches ordinary text. Such a match gets no bonus, but it can still bring in a page that has nothing to do with the person.
- Two sites count as independent when their domains differ. The program does not see that one person copied the same text to both.
- An address of a service without a label and without a visible history looks like a private wallet.
