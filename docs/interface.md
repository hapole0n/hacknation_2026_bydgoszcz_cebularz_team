# Interface

The program looks like a desktop application from 1995: one window, a menu, a toolbar, a status bar. An analyst sees a form, a table and a list of reasons, the parts that matter in this work. The interface is in Polish and English, the button is at the top right. The report is in Polish.

## Screens

| Screen | What is there | Pictures |
|---|---|---|
| New case | what is known about the person, which sources may be asked | [English](assets/screens/1-start.en.png), [Polish](assets/screens/1-start.pl.png) |
| Result | the addresses, their scores and the reasons | [English](assets/screens/2-result.en.png), [Polish](assets/screens/2-result.pl.png) |
| Link graph | the person, the addresses, the pages, and where the money went | [English](assets/screens/3-graph.en.png), [Polish](assets/screens/3-graph.pl.png) |
| Address card | all transfers, the calculation behind every value in PLN, the thresholds | [English](assets/screens/4-address.en.png), [Polish](assets/screens/4-address.pl.png) |
| Report | the document for the case file, also as PDF and JSON | [English](assets/screens/5-report.en.png), [Polish](assets/screens/5-report.pl.png) |
| Request log | every request the program sent: time, host, path, result | [English](assets/screens/6-request-log.en.png), [Polish](assets/screens/6-request-log.pl.png) |

There are also the case register, the page of one case with all its analyses, and the notifications.

![Result of the demo case: six attributed addresses with their scores, on the right the reasons of the first one, rule by rule](assets/screens/2-result.en.png)

![Address card: received, sent and remaining amounts, transfers day by day with the calculation behind every value, thresholds of the AML act](assets/screens/4-address.en.png)

## Colours and type

| Colour | Used for |
|---|---|
| `#2f6f6f` | the desktop |
| `#c3c3c3` | windows, buttons, groups |
| `#ffffff` | data: tables, fields, the graph |
| `#1c2f7a` | the selected thing, links between a person and an address, points added |
| `#8a2b0e` | only exclusions, cash-out signals and points taken away |

Colour never carries the meaning alone: an exclusion also has a word, a dashed line or a struck-out address. The text is set in IBM Plex Mono, large headings in VT323, both served from the program itself.

## Keys

| Key | Action | Key | Action |
|---|---|---|---|
| F1 | help | F6 | link graph |
| F2 | new case | F7 | PDF report |
| F3 | copy the address | F8 | request log |
| F4 | case register | F9 | notifications |
| F5 | run the analysis | F10 | settings |

Alt with a digit does the same (Alt+0 for F10), because some browsers keep a few F keys for themselves. When that happens, the program notices and shows the other combination on its buttons. Esc goes back. The boxes of the graph can be reached with Tab and opened with Enter.
