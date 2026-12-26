# Security policy

## Reporting a vulnerability

Please report it privately: on GitHub choose *Security*, then *Report a vulnerability*. Do not open a public issue and do not paste keys, the contents of `.env` or real personal data. Say which version (tag or commit) you used, how to reproduce the problem and what it leads to. This is a project from a hackathon, so I answer when I can.

Only the latest tag on `main` gets fixes.

## What the program does to stay safe

- Every request to another host goes through one class, `EgressClient`: a list of allowed hosts, a rate limit, a cache and a log entry with the host, the path and the status.
- API keys live only in `.env`. They are sent to the host they belong to and are dropped when a redirect leads to another host.
- There is no telemetry and nothing is loaded from a CDN, fonts included.
- `docker compose` opens every port on this computer only (127.0.0.1).

## What it does not do

- There is no login and no user accounts. Anybody who can reach the port can read and delete the cases, so do not put it on a network without a proxy that checks who is asking.
- The database is not encrypted by the program and its default password in `docker-compose.yml` is meant for a local test.

## Zgłaszanie podatności (po polsku)

Proszę o zgłoszenie prywatne: na GitHubie *Security*, potem *Report a vulnerability*. Bez kluczy, zawartości `.env` i prawdziwych danych osobowych. Wystarczy wersja, kroki odtworzenia i skutek.
