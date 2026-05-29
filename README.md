# Aimo

> Tekoälyavusteinen verkkosovellus aikaisemman osaamisen tunnistamiseen ammatillisten tutkintojen yhteydessä.

Aimo tukee opiskelijaa ja ohjaajaa tutkinnon osien **aiemman osaamisen tunnistamisessa (AHOT)**: käyttäjä täyttää lyhyen esitietolomakkeen, käy tekoälyn kanssa ohjatun haastattelun ja saa lopuksi PDF-muotoisen raportin, jossa osaaminen on peilattu valitun tutkinnon perusteisiin.

---

## Sisällys

- [Yleiskuvaus](#yleiskuvaus)
- [Arkkitehtuuri](#arkkitehtuuri)
- [Teknologiat](#teknologiat)
- [Nopea aloitus](#nopea-aloitus)
- [Kehitysohjeet](#kehitysohjeet)
- [Repon rakenne](#repon-rakenne)
- [Ympäristömuuttujat](#ympäristömuuttujat)
- [Skriptit](#skriptit)
- [Testaus ja laatu](#testaus-ja-laatu)
- [Julkaisu](#julkaisu)
- [Dokumentaatio](#dokumentaatio)
- [Lisenssi](#lisenssi)

---

## Yleiskuvaus

Aimo muodostaa haastattelun, jossa tekoäly esittää opiskelijalle kysymyksiä tämän aikaisemmista opinnoista, työkokemuksesta ja muusta osaamisesta. Järjestelmä arvioi vastauksia **ePerusteet-tutkintorakennetta** vasten ja tuottaa lopuksi koostetun raportin tunnistetuista osaamisista tasoittain.

Keskeiset ominaisuudet:

- Ohjattu esitietolomake (tutkinto, opinnot, työkokemus, muu osaaminen)
- Tekoälyavusteinen haastattelu (LangGraph-pohjainen tilakone)
- Tutkinnon osakohtainen osaamisen arviointi
- PDF-raportti tunnistetusta osaamisesta
- Monikielinen käyttöliittymä (fi / sv / en)
- Anonyymit tilastorajapinnat tutkimus- ja kehityskäyttöön

## Arkkitehtuuri

Sovellus koostuu kahdesta erillisestä Node.js-palvelusta, yhteisistä paketeista ja PostgreSQL-tietokannasta.

```
┌─────────────┐      HTTP       ┌──────────────────┐      SQL       ┌────────────┐
│   UIApp     │ ──────────────► │  ProcessingApp   │ ─────────────► │ PostgreSQL │
│ (React SSR) │ ◄────────────── │ (LangGraph / LLM)│ ◄───────────── │            │
└─────────────┘                 └──────────────────┘                └────────────┘
       │                               │
       │                               ▼
       │                        ┌──────────────┐
       │                        │  Azure AI    │
       │                        │  Foundry     │
       │                        │ (OpenAI API) │
       │                        └──────────────┘
       ▼
  Käyttäjä
```

- **UIApp** – Käyttöliittymä ja SSR-palvelin. React Router 7 + Express. Toimii BFF-roolissa selaimen suuntaan ja välittää tarvittavat kutsut ProcessingAppille.
- **ProcessingApp** – Taustalogiikka: haastattelun tilakone (LangGraph), LLM-kutsut (Azure OpenAI / GPT-5.1), sekä sisäinen ja ulkoinen REST-API.
- **shared/** – Yhteiset TypeScript-paketit `@ostu/models` (Zod-skeemat ja tyypit) ja `@ostu/utils` (mm. logger).
- **PostgreSQL** – Haastattelun tilan ja LangGraphin tarkistuspisteiden tallennus.


## Nopea aloitus

Edellytyksenä Node.js ≥ 24.14 ja Docker (tai Podman) Compose.

```bash
# 1. Rakenna jaetut paketit
cd shared && npm install && npm run build && cd ..

# 2. Käynnistä tietokanta
docker compose up -d postgres

# 3. Asenna ja käynnistä ProcessingApp
cd ProcessingApp && npm install && npm run dev
# uudessa terminaalissa:
cd UIApp && npm install && npm run dev
```

UIApp on oletuksena osoitteessa <http://localhost:3001> ja ProcessingApp <http://localhost:3002>. Ennen ensimmäistä käynnistystä kopioi ja täydennä ympäristömuuttujat (`.env`) kumpaankin sovellukseen – ks. [Ympäristömuuttujat](#ympäristömuuttujat).

Koko pinon voi käynnistää myös kontitettuna:

```bash
docker compose up --build
```

## Kehitysohjeet

Tarkemmat kehitysohjeet löytyvät sovelluskohtaisista README-tiedostoista ja konfiguraatioesimerkeistä.

## Repon rakenne

```
src/
├── UIApp/              Käyttöliittymä (React SSR + Express)
├── ProcessingApp/      Taustapalvelu (LangGraph, LLM, PostgreSQL)
├── shared/             Jaetut paketit (@ostu/models, @ostu/utils)
├── docker-compose.yml  Geneerinen paikallinen ympäristö
├── biome.json          Jaettu lint- ja format-konfiguraatio
└── package.json        Juuren työkalut (Biome)
```

## Ympäristömuuttujat

Kumpikin sovellus lukee asetuksensa omasta `.env`-tiedostostaan (paikallinen kehitys) tai `.env.docker`-tiedostosta (Docker Compose). Alla keskeisimmät muuttujat – täysi lista löytyy sovellusten README-tiedostoista ja `.env`-esimerkeistä.

**ProcessingApp**

| Muuttuja | Kuvaus |
| --- | --- |
| `PORT` | HTTP-portti (oletus `3002`) |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | PostgreSQL-yhteys |
| `OPENAI_API_KEY`, `OPENAI_ENDPOINT` | LLM-palvelun API-pääsy |
| `OPENAI_CHAT_MODEL`, `OPENAI_THINK_MODEL` | Käytettävät mallideployment-nimet |
| `LANGGRAPH_CHECKPOINTER_SETUP` | Alustetaan LangGraphin checkpoint-skeema käynnistyksessä |
| `EPERUSTEET_API_URL`, `EPERUSTEET_TOTSU_API_URL` | ePerusteet-palvelun osoitteet |

**UIApp**

| Muuttuja | Kuvaus |
| --- | --- |
| `PORT` | HTTP-portti (oletus `3001`) |
| `PROCESSING_APP_URL` | ProcessingAppin perus-URL |
| `VITE_SHOW_*`, `VITE_ALLOW_*` | Ominaisuuslippujen oletukset buildiin |

> Älä koskaan commitoi oikeita salaisuuksia. Tuotannossa asetukset tulevat ympäristön ajonaikaisesta konfiguraatiosta ja salaisuushallinnasta.

## Skriptit

Repon juuressa on yhteiset laatuskriptit (Biome):

```bash
npm run check       # lint + format-tarkistus
npm run check:fix   # korjaa automaattisesti
npm run format      # vain muotoilu
npm run lint        # vain lintti
```

Sovelluskohtaiset skriptit (ks. `UIApp/package.json` ja `ProcessingApp/package.json`):

```bash
npm run dev         # kehityspalvelin
npm run build       # tuotantobuild
npm run start       # tuotantokäynnistys
npm run typecheck   # TypeScript-tarkistukset
npm run test        # Playwright-testit
```

ProcessingAppissa lisäksi Drizzle-skriptit `db:generate` ja `db:migrate`.

## Testaus ja laatu

- **Lint & format:** [Biome](https://biomejs.dev/) ajetaan sekä lokaalisti (VS Code / Cursor) että skripteillä. Konfiguraatio `biome.json` on jaettu koko repolle.
- **Yksikkö- ja API-testit:** Playwright molemmissa sovelluksissa.
- **LLM-käyttäytymistestit:** `ProcessingApp/tests/llm.spec.ts` (`npm run test:llm-pro` / `test:llm-unpro`).

## Lisenssi

Copyright © 2025-2026 Atostek Oy.

Aimo on lisensoitu **GNU Lesser General Public License v3.0 tai myöhempi** (`LGPL-3.0-or-later`) -lisenssillä. Ks. [`LICENSE`](LICENSE) (LGPL) ja [`LICENSE.GPL`](LICENSE.GPL) (GPL, johon LGPL viittaa). Projektin kootut tekijänoikeustiedot ja kolmansien osapuolten komponenttien huomio löytyvät tiedostosta [`COPYRIGHT`](COPYRIGHT).
