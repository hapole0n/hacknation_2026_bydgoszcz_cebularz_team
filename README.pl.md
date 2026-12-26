[English](README.md) | Polski

![KROPKA: okno z nazwą, graf powiązań sprawy demonstracyjnej, który rośnie strona po stronie, i ja na scenie HackNation 2026](docs/assets/banner.webp)

[![CI](https://github.com/hapole0n/hacknation_2026_bydgoszcz_cebularz_team/actions/workflows/ci.yml/badge.svg)](https://github.com/hapole0n/hacknation_2026_bydgoszcz_cebularz_team/actions/workflows/ci.yml)
[![TypeScript: NestJS, React, PostgreSQL](https://img.shields.io/badge/TypeScript-NestJS%2C%20React%2C%20PostgreSQL-1c2f7a)](docs/architecture.md)
[![Licencja: wszelkie prawa zastrzeżone](https://img.shields.io/badge/licencja-wszelkie%20prawa%20zastrze%C5%BCone-6e6e6e)](LICENSE)

# KROPKA

KROPKA szuka osoby, która stoi za adresem kryptowalutowym, i korzysta tylko z jawnych źródeł. W sprawie demonstracyjnej o zmyślonej osobie czyta 13 stron, znajduje 10 adresów i trzy z nich łączy z osobą z oceną co najmniej 95 na 100, a każdy punkt ma swoje uzasadnienie. Tak wygląda jedna analiza, nagrana w działającym programie:

![Jedna analiza od formularza do raportu: wpisywanie identyfikatorów, wynik, uzasadnienie oceny, graf, karta adresu, raport](docs/assets/demo.pl.webp)

Wpisuje się to, co o kimś wiadomo: nick, e-mail, nazwę w komunikatorze, imię i nazwisko albo adres. Program przeszukuje otwarte strony i API, wyciąga z tekstu adresy krypto, ocenia każde powiązanie i pokazuje, dokąd poszły pieniądze. Osoba, strony i przelewy w tej sprawie są syntetyczne.

To moje zgłoszenie na HackNation 2026 w Bydgoszczy, do zadania Ministerstwa Finansów i Krajowej Administracji Skarbowej (KAS).

## Wyniki sprawy demonstracyjnej

| Co | Wynik |
|---|---|
| Strony z dowodami | 13, każda zapisana z adresem URL, czasem i skrótem SHA-256 |
| Znalezione adresy | 10, w sieciach Bitcoin, Ethereum i TRON |
| Powiązane z osobą | 6, z ocenami 100, 100, 95, 50, 20 i 15 |
| Odrzucone z oceną 0 | 4: portfel giełdy, router DEX, adres zbiórki, kantor |
| Przesłanki wypłaty do gotówki | 2: 46 109,09 zł na adres depozytowy giełdy, 68 800,35 zł do kantoru |
| W drugą stronę, od adresu do kont | 3 konta, które go opublikowały, z ocenami 90, 90 i 75 |
| Czas jednej analizy | 0,1 s, mediana z 10 przebiegów na 2 rdzeniach, strony lokalne |
| Raport | 12 rozdziałów, 15 stron w PDF, ta sama treść w JSON |
| Testy | 533 zaliczonych, 8 testów na żywo uruchamia się osobno |
| Ta sama sprawa w prawdziwej przeglądarce | 9 sprawdzeń, od formularza do pliku PDF |

Liczby pochodzą z pliku [`results.json`](results.json), który zapisuje `node scripts/with-program.mjs node scripts/demo-results.mjs --tests`. Strony tworzą mały syntetyczny internet, który jest częścią repozytorium. Tabela mówi więc, jak metoda działa na sprawie o znanej odpowiedzi, a nie, ile znalazłaby o prawdziwej osobie.

## Jak to działa

```mermaid
flowchart LR
    I["Co wiadomo<br/>nick, e-mail, nazwisko,<br/>komunikator, adres"] --> S["Szukanie<br/>jawne API i strony"]
    S --> X["Wyciąganie<br/>adresy z poprawną<br/>sumą kontrolną"]
    X --> C["Blockchain<br/>przelewy, etykiety,<br/>wartości w PLN"]
    C --> P["Ocena<br/>25 spisanych reguł"]
    P --> R["Raport<br/>fakty, obliczenia,<br/>wnioski"]
    R -. "co 15 minut, godzinę albo dobę" .-> S
```

- **Szukanie.** GitHub, Gravatar, ENS i Wayback Machine, a po włączeniu także Telegram. Każde zapytanie przechodzi przez jedną klasę, która ma listę dozwolonych serwerów, limity i dziennik widoczny dla analityka.
- **Wyciąganie adresów.** Adresy Bitcoin, Ethereum i TRON są przyjmowane tylko z poprawną sumą kontrolną. Testy sprawdzają to na 1200 losowych tekstach z poprawnymi adresami i na 1200 z jednym błędnym znakiem.
- **Blockchain.** Przelewy pochodzą z Etherscan, TronGrid i mempool.space. Ich wartość w złotych liczona jest po średnim kursie NBP z ostatniego dnia roboczego przed przelewem. Przelewy do giełd, kantorów, bramek płatniczych i wydawców kart są przesłanką wypłaty do gotówki. Program porównuje je z progami z ustawy AML: 1 000, 10 000 i 15 000 EUR.
- **Powtarzanie.** Sprawę można analizować ponownie co 15 minut, co godzinę albo co dobę. Program porównuje przebiegi i zgłasza różnice.
- **Raport.** Każde zdanie jest oznaczone jako fakt ze źródła, obliczenie albo wniosek do sprawdzenia. Raport jest po polsku, interfejs po polsku i po angielsku.

Więcej w dokumentach (po angielsku): [architektura](docs/architecture.md), [źródła](docs/sources.md), [etyka i prawo](docs/ethics-and-law.md).

![Graf powiązań: po lewej identyfikatory, w środku adresy, po prawej strony i kontrahenci, adresy wykluczone na czerwono](docs/assets/screens/3-graph.pl.png)

Na drugim filmie ktoś między dwiema analizami podmienia adres na stronie profilu. Następna analiza podaje stronę, stary adres i nowy:

![Dwie analizy jednej sprawy: po pierwszej adres na stronie profilu zostaje podmieniony, druga podaje stronę ze starym i nowym adresem](docs/assets/swap.pl.webp)

## Jak liczony jest wskaźnik pewności

Punkty startowe daje najmocniejsza strona: 85 za własną stronę lub profil osoby, 70 za ogłoszenie sprzedaży, 50 za wpis na forum, 25 za rozdanie. Potem reguły dodają i odejmują punkty, a każda ma swoje uzasadnienie i dowód. Jeśli adres należy do giełdy, kontraktu albo innej instytucji, ocena wynosi 0.

![Ocena dziesięciu adresów reguła po regule oraz suma przelewów do usług wypłaty na tle trzech progów](docs/assets/score.pl.gif)

Pierwszy adres stoi na stronie osoby (+85) obok e-maila z tej sprawy (+10), pokazuje go też drugi serwis (+15), a w tym czasie był używany (+5). Razem daje to 115, przycięte do 100.

Piąty należy do innej osoby, która ma ten sam nick na forum hobbystycznym. Wpis na forum daje 50, ale zgadza się tylko nick (-10), a ten sam adres publikują jeszcze dwa inne konta (-20). Zostaje 20 i słowo „niski”.

Wszystkie reguły i przykład policzony krok po kroku są w [confidence-score.md](docs/confidence-score.md). Analityk może potwierdzić albo odrzucić powiązanie. Jego decyzja jest zapisana obok oceny i jej nie zmienia.

## Co poszło źle i co zmieniłem

Po wydarzeniu porównałem każde zdanie dokumentacji z kodem. To są prawdziwe błędy wersji 1.0.1.

| Co było źle | Co zmieniłem |
|---|---|
| Kwoty były zaokrąglane do dwóch miejsc, więc 0,00345678 BTC pokazywało się jako 0 | Kwoty mają 8 miejsc po przecinku |
| Przelew tokenów o wartości zero liczył się jako aktywność, a każdy może go wysłać w cudzym imieniu | Takie przelewy są pomijane, a program podaje, ile ich było |
| Nazwa w komunikatorze `@kantor` pasowała do zwykłego słowa „kantor” i dostawała 10 punktów | Nazwa musi być zapisana jak kontakt: `@nazwa`, `t.me/nazwa` albo po nazwie komunikatora |
| Strony w grafie powiązań miały losową kolejność, więc ta sama sprawa po każdej analizie wyglądała inaczej | Są w kolejności, w jakiej program je czytał, a test porównuje dwa przebiegi |
| Jeden nick w trzech serwisach liczył się jako trzy obce osoby, co odejmowało 20 punktów | Reguła liczy różne nicki |
| Archiwum stron odmówiło odpowiedzi (HTTP 429), a wynik mówił „brak wcześniejszych kopii” | Odmowa jest błędem widocznym w wyniku |
| Przekierowanie na inny serwer zabierało ze sobą klucz API | Klucz odpada, gdy zmienia się serwer |
| W Dockerze każdy link do dowodu prowadził do serwera znanego tylko kontenerom | Linki mają adres, który otwiera przeglądarka |
| Czas przechowywania sprawy był zapisywany, ale nic go nie pilnowało, a sprawy nie dało się usunąć | Sprawy po terminie są usuwane, a przycisk usuwa sprawę od razu |
| Pola i podpisy grafu powiązań zasłaniały się nawzajem | Własny układ w kolumnach z testami, że nic się nie nakłada; strona potrzebuje 564 kB JavaScriptu zamiast 1003 kB |
| Karta adresu podawała kurs NBP dla ETH, którego bank nie ogłasza | Pokazuje kwotę, cenę w USD, kurs dolara w NBP i jego datę |

## Jak uruchomić

Z Dockerem:

```bash
git clone https://github.com/hapole0n/hacknation_2026_bydgoszcz_cebularz_team.git
cd hacknation_2026_bydgoszcz_cebularz_team
docker compose up --build
```

Potem http://localhost:5173 i „otwórz sprawę demonstracyjną”. Demonstracja potrzebuje internetu tylko do kursów NBP. Bez nich wartości w złotych są oznaczone jako brakujące.

Do pracy nad kodem, z Node.js 22.12 lub nowszym:

```bash
corepack enable
pnpm install
cp .env.example .env       # adres bazy, klucze, jeśli je masz
docker compose up -d db    # albo własny PostgreSQL 16
pnpm build
pnpm --filter api exec prisma migrate deploy
pnpm sandbox &    # syntetyczne strony na porcie 8088
pnpm dev          # http://localhost:5173, API wstaje do pół minuty później
pnpm test         # core, web i API, potrzebna baza
pnpm test:e2e     # sprawa demonstracyjna w Chrome, potrzebne `pnpm build` i baza
pnpm test:live    # pyta NBP, mempool.space, węzeł Ethereum i archiwum stron
```

Prawdziwe źródła zaznacza się w formularzu, osobno dla każdej analizy. Ethereum i TRON wymagają bezpłatnych kluczy `ETHERSCAN_API_KEY` i `TRONGRID_API_KEY` w pliku `.env`.

## Co jest w repozytorium

| Folder | Zawartość |
|---|---|
| `packages/core` | wyciąganie adresów, dopasowanie, ocena, wskaźniki blockchain, porównanie, raport; czyste funkcje |
| `apps/api` | NestJS: przebieg analizy, źródła, sieci blockchain, harmonogram, PDF, Prisma i PostgreSQL |
| `apps/web` | interfejs w React po polsku i po angielsku |
| `config` | reguły oceny, dozwolone serwery, listy etykiet adresów |
| `fixtures` | syntetyczne strony i przelewy, oczekiwane wyniki, zapisane przebiegi |
| `e2e` | sprawa demonstracyjna w prawdziwej przeglądarce |
| `docs` | architektura, ocena, źródła, etyka i prawo, [wymagania zadania](docs/requirements.md), [interfejs](docs/interface.md) |
| `docs/pitch` | [slajdy](docs/pitch/KROPKA_HackNation2026.pdf) i [dwuminutowy film](docs/pitch/KROPKA_demo.mp4), po polsku |
| `scripts`, `tools` | dane syntetyczne, licencje, wyniki, obrazy |

## Dla kogo

KROPKA powstała dla analityków administracji skarbowej, którzy mają podstawę prawną do przetwarzania danych osobowych. Nie wolno jej używać do szukania prywatnych osób z ciekawości, do nękania lub ujawniania kogokolwiek ani do oskarżania na podstawie samej oceny. Ocena jest powodem do dalszego sprawdzenia, a nie dowodem. Zasady są w dokumencie [etyka i prawo](docs/ethics-and-law.md) (po angielsku).

## Ograniczenia

- Fora, ogłoszenia P2P i serwisy społecznościowe są tylko symulowane. Prawdziwych połączeń z nimi nie ma.
- Ocena nie jest skalibrowana na prawdziwych sprawach. To suma punktów, a nie prawdopodobieństwo.
- Brakuje list mikserów, adresów objętych sankcjami, bramek płatniczych, wydawców kart i kantorów, a etykiety ma tylko niewiele portfeli giełd. Adres bez etykiety może wyglądać na prywatny.
- Nick, który jest zwykłym słowem, trafia na strony bez związku z osobą.
- Program nie ma logowania. Powstał dla jednego analityka przy jednym komputerze, dlatego `docker compose` otwiera porty tylko na nim.
- W tej wersji sprawdziłem na żywo NBP, mempool.space i ENS. Etherscan, TronGrid, GitHub, Gravatar i Telegram były testowane tylko na przygotowanych odpowiedziach. Archiwum stron podało listę kopii, ale samych kopii odmówiło.
- Opcjonalny model językowy na własnym serwerze może podpowiedzieć kontekst adresu. Nigdy nie zmienia oceny, jest domyślnie wyłączony, a z prawdziwym modelem go nie uruchamiałem.

## O projekcie

![HackNation 2026: ja na scenie z laptopem, z maskotką wydarzenia i hala pełna drużyn](docs/assets/event.webp)

HackNation 2026, Bydgoszcz, 21-22 listopada 2026, zespół cebularz, czyli jedna osoba: ja, Oleh Kropyva, student studiów magisterskich Politechniki Lubelskiej. Tagi do `v1.0.1` pochodzą z wydarzenia, wersja 1.1.0 z grudnia 2026 ([historia zmian](CHANGELOG.md), po angielsku).

Kod jest publiczny, żeby można go było przeczytać i ocenić, wszelkie prawa są zastrzeżone ([LICENSE](LICENSE)). Cudze składniki wymienia [LICENSES.md](LICENSES.md). Powered by Etherscan.io APIs.

Kontakt: mail@kropyva.com
