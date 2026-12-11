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
- [Asennus Azureen](#asennus-azureen)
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

Sovellus koostuu kahdesta erillisestä palvelusta (ajetaan **Bun**-ajonaikana), yhteisistä paketeista ja PostgreSQL-tietokannasta.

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

- **UIApp** – Käyttöliittymä ja SSR-palvelin. TanStack Start (React 19) + Hono (Bun.serve). Toimii BFF-roolissa selaimen suuntaan ja välittää tarvittavat kutsut ProcessingAppille.
- **ProcessingApp** – Taustalogiikka: haastattelun tilakone (LangGraph), LLM-kutsut (Azure OpenAI), sekä sisäinen ja ulkoinen REST-API. Sekin on TanStack Start -sovellus, jonka reitit ovat pääosin API-reittejä.
- **shared/** – Yhteiset TypeScript-paketit `@ostu/models` (Zod-skeemat ja tyypit) ja `@ostu/utils` (mm. logger).
- **PostgreSQL** – Haastattelun tilan ja LangGraphin tarkistuspisteiden tallennus.

## Teknologiat

| Alue | Valinta |
| --- | --- |
| Ajonaika ja paketinhallinta | Bun ≥ 1.4.5 |
| Kieli | TypeScript 5.9 |
| Sovelluskehys | TanStack Start + TanStack Router 1.x (tiedostopohjaiset reitit) |
| UI | React 19, MUI 7, Emotion, i18next |
| HTTP-palvelin | Hono 4 (Bun.serve) |
| Build | Vite 8 |
| LLM-orkestrointi | LangChain / LangGraph 1.x, Azure OpenAI |
| Tietokanta | PostgreSQL 17, Drizzle ORM + Drizzle Kit |
| Validointi | Zod 4 (`@ostu/models`) |
| PDF | `@react-pdf/renderer` |
| Lint & format | Biome 2.4 |
| Testaus | Vitest / `bun test` (yksikkö), Playwright (integraatio) |

## Nopea aloitus

Edellytyksenä **Bun ≥ 1.4.5** ja Docker (tai Podman) Compose. Projekti ajetaan Bunilla – npm/pnpm/yarn on estetty: jokaisessa `package.json`:ssa on `engines`-kenttä, joka vaatii Bunin, ja `.npmrc`:n `engine-strict=true` saa npm:n kaatumaan `EBADENGINE`-virheeseen **ennen** kuin se ehtii kirjoittaa `node_modules`- tai `package-lock.json`-tiedostoja. Bun jättää nämä asetukset huomiotta. Lisävarmistuksena `preinstall`-vahti tarkistaa vielä paketinhallinnan.

```bash
# Sovelluskoodi ja sen työkalut ovat src/-kansiossa
cd src

# 1. Rakenna jaetut paketit
cd shared && bun install && bun run build && cd ..

# 2. Käynnistä tietokanta
docker compose up -d postgres

# 3. Asenna ja käynnistä ProcessingApp
cd ProcessingApp && bun install && bun dev
# uudessa terminaalissa repon juuresta:
cd src/UIApp && bun install && bun dev
```

UIApp on oletuksena osoitteessa <http://localhost:3001> ja ProcessingApp <http://localhost:3002>. Ennen ensimmäistä käynnistystä kopioi kummankin sovelluksen `.env.example` nimelle `.env` ja täydennä puuttuvat arvot (vähintään `OPENAI_API_KEY` ja `OPENAI_ENDPOINT`) – ks. [Ympäristömuuttujat](#ympäristömuuttujat).

Koko pinon voi käynnistää myös kontitettuna (`src/`-kansiosta). Kopioi ensin kummankin sovelluksen `.env.example` nimelle `.env.docker` ja tee tiedoston alussa kuvatut muutokset (mm. `NODE_ENV=production`, `PGHOST=postgres`):

```bash
docker compose up --build
```

## Kehitysohjeet

Tarkemmat kehitysohjeet löytyvät sovellusten `package.json`-skripteistä, ympäristömuuttujien esimerkeistä (`.env.example`), jaettujen mallien README:stä (`src/shared/models/README.md`) ja kontitusohjeista (`src/UIApp/podman-commands.md`, `src/ProcessingApp/podman-commands.md`).

## Repon rakenne

```
src/
├── UIApp/              Käyttöliittymä (TanStack Start SSR + Hono/Bun)
├── ProcessingApp/      Taustapalvelu (LangGraph, LLM, PostgreSQL)
├── shared/             Jaetut paketit (@ostu/models, @ostu/utils)
├── docker-compose.yml  Geneerinen paikallinen ympäristö
├── biome.json          Jaettu lint- ja format-konfiguraatio
└── package.json        Yhteiset työkalut (Biome)
deploy/
└── azure/              Azure-asennusskriptit, Bicep, SQL ja asennusohje
```

## Ympäristömuuttujat

Kumpikin sovellus lukee asetuksensa omasta `.env`-tiedostostaan (paikallinen kehitys) tai `.env.docker`-tiedostosta (Docker Compose). Alla keskeisimmät muuttujat – täysi lista löytyy sovellusten `.env.example`-tiedostoista.

**ProcessingApp**

| Muuttuja | Kuvaus |
| --- | --- |
| `PORT` | HTTP-portti (oletus `3002`) |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | PostgreSQL-yhteys |
| `OPENAI_API_KEY`, `OPENAI_ENDPOINT` | LLM-palvelun API-pääsy |
| `OPENAI_CHAT_MODEL`, `OPENAI_THINK_MODEL` | Käytettävät mallideployment-nimet |
| `OPENAI_HIDE_API_KEY` | `true`/`1`/`yes`: piilottaa API-avaimen hallinta-UI:sta kokonaan (avainta ei lähetetä selaimelle edes muokkaustilassa). Tarkoitettu testiympäristöihin, joissa admin-oikeuksia jaetaan. Tyhjä avainkenttä tallennuksessa säilyttää nykyisen avaimen. |
| `LANGGRAPH_CHECKPOINTER_SETUP` | Alustetaan LangGraphin checkpoint-skeema käynnistyksessä |
| `EPERUSTEET_API_URL`, `EPERUSTEET_TOTSU_API_URL` | ePerusteet-palvelun osoitteet |

**UIApp**

| Muuttuja | Kuvaus |
| --- | --- |
| `PORT` | HTTP-portti (oletus `3001`) |
| `PROCESSING_APP_URL` | ProcessingAppin perus-URL |
| `HELPER_SHOW_*`, `HELPER_ALLOW_*` | Ominaisuuslippujen ajonaikaiset oletukset (määrittelemätön = false; URL-override `?helpers=on`/`?helpers=off`) |

> Älä koskaan commitoi oikeita salaisuuksia. Tuotannossa asetukset tulevat ympäristön ajonaikaisesta konfiguraatiosta ja salaisuushallinnasta.

## Skriptit

`src/`-kansiossa on yhteiset laatuskriptit (Biome):

```bash
bun run biome       # lint + format-tarkistus
bun run biome:fix   # korjaa automaattisesti
bun run format      # vain muotoilu
bun run lint        # vain lintti
```

Sovelluskohtaiset skriptit (ks. `src/UIApp/package.json` ja `src/ProcessingApp/package.json`):

```bash
bun dev             # kehityspalvelin (Vite + Hono, bun --env-file=.env --bun run vite dev)
bun run build       # tuotantobuild (bun --env-file=.env --bun run vite build)
bun run start       # tuotantokäynnistys (bun ./dist/server/server.js)
bun run typecheck   # TypeScript-tarkistukset
bun run u-test      # yksikkötestit
bun run i-test      # Playwright-integraatiotestit (vain UIApp)
```

ProcessingAppissa lisäksi Drizzle-skriptit `db:generate` ja `db:migrate` sekä LLM-testit `i-test:llm-pro` / `i-test:llm-unpro`.

## Testaus ja laatu

- **Lint & format:** [Biome](https://biomejs.dev/) ajetaan sekä lokaalisti (VS Code / Cursor) että skripteillä. Konfiguraatio `src/biome.json` on jaettu kaikelle sovelluskoodille.
- **Yksikkötestit:** `test/`-kansiossa. UIApp `bun run u-test` (Bunin oma test runner), ProcessingApp `bun run u-test` (Vitest).
- **Integraatiotestit:** `tests/`-kansiossa Playwright-spekkeinä. UIApp `bun run i-test` (`tests/api.spec.ts`).
- **LLM-käyttäytymistestit:** `src/ProcessingApp/tests/haastatteluLlmE2E.spec.ts` (`bun run i-test:llm-pro` / `i-test:llm-unpro`). Nämä kutsuvat oikeaa mallia, joten ne ajetaan erikseen.

## Asennus Azureen

Aimo asennetaan oppilaitoksen omaan Azure-tilaukseen PowerShell-skripteillä ja Bicepillä. Asennus- ja ylläpito-ohje on tiedostossa [`deploy/azure/README.md`](deploy/azure/README.md). Valmiit konttikuvat julkaistaan [GitHub-releaseina](https://github.com/gradia-opetusteknologia/Aimo/releases).

## Lisenssi

Copyright © 2025-2026 Atostek Oy.

Aimo on lisensoitu **GNU Lesser General Public License v3.0 tai myöhempi** (`LGPL-3.0-or-later`) -lisenssillä. Ks. [`LICENSE`](LICENSE) (LGPL) ja [`LICENSE.GPL`](LICENSE.GPL) (GPL, johon LGPL viittaa). Projektin kootut tekijänoikeustiedot ja kolmansien osapuolten komponenttien huomio löytyvät tiedostosta [`COPYRIGHT`](COPYRIGHT).
