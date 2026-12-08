/**
 * SPDX-License-Identifier: LGPL-3.0-or-later
 * Copyright (C) 2025-2026 Atostek Oy
 *
 * This file is part of Aimo.
 *
 * Aimo is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * Aimo is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with Aimo. If not, see
 * <https://www.gnu.org/licenses/>.
 */

/**
 * ePerusteet- ja TOTSU-rajapintojen verkkokerros pääkäyttäjän tutkintojen
 * hallinnalle. Vastaa katalogihausta (selailu + suodatus), TOTSU-
 * hausta sekä yksittäisen perusteen/TOTSU:n raakahausta. Tallennus ja karsinta
 * tehdään `tutkintoKonfiguraatioService`-kerroksessa.
 */

import type {
  Koulutustyyppi,
  LocalizedString,
  TotsuKatalogiResponse,
  TutkintoKatalogiItem,
  TutkintoKatalogiResponse,
  TutkintoTila,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import {
  isRecord,
  type RaakaPeruste,
  type RaakaTotsu,
  raakaObjekti,
  raakaTaulukko,
} from "./eperusteetTyypit";

/** ePerusteet-/TOTSU-rajapinnan sivutettu listausvastaus. */
interface RaakaSivutettuVastaus {
  data?: unknown;
  kokonaismäärä?: unknown;
  kokonaismaara?: unknown;
  sivu?: unknown;
  sivukoko?: unknown;
}

/** ePerusteet-katalogin (`/api/external/perusteet`) listausalkio. */
interface RaakaKatalogiPeruste {
  id?: unknown;
  nimi?: unknown;
  diaarinumero?: unknown;
  voimassaoloAlkaa?: unknown;
  voimassaoloLoppuu?: unknown;
  koulutustyyppi?: unknown;
  tila?: unknown;
}

/** TOTSU-katalogin (`/api/external/opetussuunnitelmat`) listausalkio. */
interface RaakaKatalogiTotsu {
  id?: unknown;
  nimi?: unknown;
  peruste?: { perusteId?: unknown } | null;
  koulutustoimija?: { nimi?: { fi?: unknown; sv?: unknown } | null } | null;
}

/**
 * ePerusteet-/OPH-koodiston `koulutustyyppi`-koodi <-> Aimon `Koulutustyyppi`.
 * PT = `koulutustyyppi_1`, AT = `_11`, EAT = `_12`.
 */
const KOULUTUSTYYPPI_KOODIT: Record<Koulutustyyppi, string> = {
  perustutkinto: "koulutustyyppi_1",
  ammattitutkinto: "koulutustyyppi_11",
  erikoisammattitutkinto: "koulutustyyppi_12",
};

const KOODI_KOULUTUSTYYPPI: Record<string, Koulutustyyppi> = {
  koulutustyyppi_1: "perustutkinto",
  koulutustyyppi_11: "ammattitutkinto",
  koulutustyyppi_12: "erikoisammattitutkinto",
};

/** Kaikki tuetut tutkintotyypit (oletussuodatin kun tyyppiä ei ole rajattu). */
const KAIKKI_KOULUTUSTYYPIT: Koulutustyyppi[] = [
  "perustutkinto",
  "ammattitutkinto",
  "erikoisammattitutkinto",
];

/** Luokittele ePerusteet-koulutustyyppikoodi Aimon enumiksi; `null` jos tuntematon. */
export function luokitteleKoulutustyyppi(koodi: unknown): Koulutustyyppi | null {
  return typeof koodi === "string" && koodi in KOODI_KOULUTUSTYYPPI
    ? KOODI_KOULUTUSTYYPPI[koodi]
    : null;
}

/**
 * ePerusteet-/TOTSU-rajapintojen oletus-base-URL:t (julkinen tuotanto). Nämä
 * eivät käytännössä muutu, joten ympäristömuuttuja on valinnainen — se
 * tarvitaan vain testi-/poikkeusympäristöä varten.
 */
const DEFAULT_EPERUSTEET_API_URL = "https://virkailija.opintopolku.fi/eperusteet-service";
const DEFAULT_EPERUSTEET_TOTSU_API_URL =
  "https://virkailija.opintopolku.fi/eperusteet-amosaa-service";

function getEperusteetApiUrl(): string {
  const url = process.env.EPERUSTEET_API_URL?.trim() || DEFAULT_EPERUSTEET_API_URL;
  return url.replace(/\/$/, "");
}

function getTotsuApiUrl(): string {
  const url = process.env.EPERUSTEET_TOTSU_API_URL?.trim() || DEFAULT_EPERUSTEET_TOTSU_API_URL;
  return url.replace(/\/$/, "");
}

/** Hae JSON, varmista HTTP 200 ja jäsennä. Heittää kuvaavan virheen. */
async function fetchJson(url: string, description: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "Caller-Id": "ostubot", Accept: "application/json" },
    });
  } catch (err) {
    throw new Error(
      `Verkkovirhe haettaessa ${description}: ${(err as Error)?.message ?? String(err)}`,
    );
  }
  if (!res.ok) {
    throw new Error(`Haku epäonnistui: ${description}: HTTP ${res.status} ${res.statusText}`);
  }
  try {
    return await res.json();
  } catch {
    throw new Error(`Virheellinen JSON: ${description}`);
  }
}

/** Nimettyjen HTML-entiteettien purku (ePerusteet/AMOSAA-nimissä esiintyvät). */
const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/**
 * Pura HTML-entiteetit (esim. `&gt;` → `>`) ePerusteet/AMOSAA-nimistä, jotka
 * tulevat rajapinnasta osin HTML-koodattuina. Kattaa yleiset nimetyt sekä
 * numeeriset (desimaali ja heksa) entiteetit.
 */
function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return HTML_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** Säilytä `LocalizedString`-objektista vain kielikoodit `fi`/`sv`/`en`. */
function pickLocalized(obj: unknown): LocalizedString {
  const out: LocalizedString = {};
  if (isRecord(obj)) {
    for (const lang of ["fi", "sv", "en"] as const) {
      const v = obj[lang];
      if (typeof v === "string") out[lang] = decodeHtmlEntities(v);
    }
  }
  return out;
}

/**
 * Luokittele tutkinnon voimassaolotila. ePerusteet-katalogi ei
 * palauta erillistä poistettu-tilaa, joten luokittelu perustuu
 * voimassaolopäiviin.
 */
export function classifyTutkintoTila(raaka: unknown, now: number = Date.now()): TutkintoTila {
  const item = raakaObjekti<RaakaKatalogiPeruste>(raaka);
  const tila = typeof item?.tila === "string" ? item.tila.toLowerCase() : null;
  if (tila === "poistettu" || tila === "luonnos") return "poistunut";
  const loppu = item?.voimassaoloLoppuu;
  if (typeof loppu === "number" && loppu < now) return "vanhentunut";
  return "aktiivinen";
}

/**
 * Tunnistaa diaarinumeroa muistuttavan hakusanan, jotta haku voidaan ohjata
 * ePerusteetin `diaarinumero`-parametriin pelkän nimihaun sijaan.
 *
 * Katetut muodot:
 * - uudet: `OPH-5258-2025`, `OPH-2455-2017`
 * - vanhat kauttaviivalliset: `104/011/2014`, `39/011/2014`
 */
function nayttaaDiaarinumerolta(q: string): boolean {
  return /\//.test(q) || /^[a-zåäö]+-\d+-\d+$/i.test(q);
}

/**
 * Katalogihaku (wizard sivu 1). Oletuksena vain aktiiviset/tulevat; kun
 * `naytaVanhentuneet = true`, mukaan otetaan myös siirtymä- ja poistuneet
 * perusteet. `joLisatytIds` merkitsee jo konfiguraatioon lisätyt tutkinnot.
 */
export async function haeTutkintoKatalogi(
  params: {
    nimi?: string;
    sivu?: number;
    sivukoko?: number;
    naytaVanhentuneet?: boolean;
    tyypit?: Koulutustyyppi[];
  },
  joLisatytIds: Set<string>,
): Promise<TutkintoKatalogiResponse> {
  const sivu = params.sivu ?? 0;
  const sivukoko = params.sivukoko ?? 20;
  const naytaVanhentuneet = params.naytaVanhentuneet ?? false;
  // Tyhjä/puuttuva suodatin = kaikki tuetut tyypit (PT + AT + EAT).
  const tyypit = params.tyypit?.length ? params.tyypit : KAIKKI_KOULUTUSTYYPIT;

  const q = new URLSearchParams();
  q.set("sivu", String(sivu));
  q.set("sivukoko", String(sivukoko));
  q.set("kieli", "fi");
  // ePerusteet hyväksyy toistuvan koulutustyyppi-parametrin (OR-suodatus).
  for (const tyyppi of tyypit) q.append("koulutustyyppi", KOULUTUSTYYPPI_KOODIT[tyyppi]);
  // Haku nimellä TAI tunnisteella (diaarinumero): ePerusteetin `nimi`-parametri
  // ei täsmää diaarinumeroon, joten tunnistetta muistuttava haku ohjataan
  // erilliseen `diaarinumero`-parametriin (esim. "OPH-5258-2025", "104/011/2014").
  const haku = params.nimi?.trim();
  if (haku) {
    if (nayttaaDiaarinumerolta(haku)) q.set("diaarinumero", haku);
    else q.set("nimi", haku);
  }
  // Voimassaolosuodatus ePerusteet-rajapinnan lippuparametreilla.
  q.set("tuleva", "true");
  q.set("voimassaolo", "true");
  q.set("siirtyma", naytaVanhentuneet ? "true" : "false");
  q.set("poistunut", naytaVanhentuneet ? "true" : "false");

  const url = `${getEperusteetApiUrl()}/api/external/perusteet?${q.toString()}`;
  const json = raakaObjekti<RaakaSivutettuVastaus>(await fetchJson(url, "ePerusteet-katalogi"));
  const data = raakaTaulukko<RaakaKatalogiPeruste>(json?.data);
  const now = Date.now();

  const items: TutkintoKatalogiItem[] = data.map((p) => {
    const id = String(p?.id ?? "");
    return {
      id,
      nimi: pickLocalized(p?.nimi),
      diaarinumero: typeof p?.diaarinumero === "string" ? p.diaarinumero : null,
      voimassaoloAlkaa: typeof p?.voimassaoloAlkaa === "number" ? p.voimassaoloAlkaa : null,
      voimassaoloLoppuu: typeof p?.voimassaoloLoppuu === "number" ? p.voimassaoloLoppuu : null,
      tila: classifyTutkintoTila(p, now),
      koulutustyyppi: luokitteleKoulutustyyppi(p?.koulutustyyppi),
      joLisatty: joLisatytIds.has(id),
    };
  });

  // ePerusteetin nimihaku on sumea: se palauttaa myös löyhästi osuvia tuloksia
  // (esim. "Eläintenhoidon ammattitutkinto" haulle "hieronnan"). Rajataan
  // nimihaun tulokset niihin, joiden nimi (millä tahansa kielellä) tosiasiassa
  // sisältää hakusanan, jotta lista täsmää käyttäjän odotukseen. Tunnistehaku
  // (diaarinumero) täsmää jo rajapinnassa tarkasti, joten sitä ei suodateta.
  const nimiHaku = haku && !nayttaaDiaarinumerolta(haku) ? haku.toLowerCase() : null;
  const suodatetut = nimiHaku
    ? items.filter((i) =>
        [i.nimi?.fi, i.nimi?.sv, i.nimi?.en].some(
          (n) => typeof n === "string" && n.toLowerCase().includes(nimiHaku),
        ),
      )
    : items;

  return {
    items: suodatetut,
    kokonaismaara: nimiHaku
      ? suodatetut.length
      : typeof json?.kokonaismäärä === "number"
        ? json.kokonaismäärä
        : typeof json?.kokonaismaara === "number"
          ? json.kokonaismaara
          : suodatetut.length,
    sivu: typeof json?.sivu === "number" ? json.sivu : sivu,
    sivukoko: typeof json?.sivukoko === "number" ? json.sivukoko : sivukoko,
  };
}

// -----------------------------------------------------------------------------
// Koko katalogin muisticache (wizard sivu 1)
// -----------------------------------------------------------------------------

/** Sisäisen sivutushaun sivukoko koko katalogia haettaessa. */
const KOKO_KATALOGI_SIVUKOKO = 100;
/** Turvaraja sisäisen sivutushaun kierroksille (estää ikilenkin). */
const KOKO_KATALOGI_MAX_SIVUT = 100;
/** Välimuistin elinikä (1 h): ePerusteet-katalogi muuttuu harvoin. */
const KOKO_KATALOGI_TTL_MS = 60 * 60 * 1000;

/**
 * Koko katalogin välimuisti (kaikki tyypit + vanhentuneet, ILMAN `joLisatty`-
 * lippua, joka riippuu kannan tilasta ja lasketaan aina pyyntökohtaisesti).
 * Per-prosessi; riittää tähän käyttöön. `inflight` estää rinnakkaiset
 * upstream-rynnistykset (cache stampede).
 */
let kokoKatalogiCache: { items: TutkintoKatalogiItem[]; expires: number } | null = null;
let kokoKatalogiInflight: Promise<TutkintoKatalogiItem[]> | null = null;

/** Hakee koko katalogin ePerusteetista sisäisesti sivuttaen (kaikki tyypit + vanhentuneet). */
async function haeKokoKatalogiUpstream(): Promise<TutkintoKatalogiItem[]> {
  const kaikki: TutkintoKatalogiItem[] = [];
  for (let sivu = 0; sivu < KOKO_KATALOGI_MAX_SIVUT; sivu++) {
    // Käytetään olemassa olevaa hakua: ei nimihakua → `kokonaismaara` on todellinen.
    // `joLisatty` lasketaan vasta palautuksessa, joten välitetään tyhjä setti.
    const res = await haeTutkintoKatalogi(
      { sivu, sivukoko: KOKO_KATALOGI_SIVUKOKO, naytaVanhentuneet: true, tyypit: [] },
      new Set(),
    );
    kaikki.push(...res.items);
    const haettu = (sivu + 1) * (res.sivukoko || KOKO_KATALOGI_SIVUKOKO);
    if (res.items.length === 0 || haettu >= res.kokonaismaara) break;
  }
  return kaikki;
}

/** Palauttaa koko katalogin välimuistista; hakee upstreamista vain cache-missillä. */
async function getKokoKatalogiCached(): Promise<TutkintoKatalogiItem[]> {
  if (kokoKatalogiCache && kokoKatalogiCache.expires > Date.now()) {
    return kokoKatalogiCache.items;
  }
  if (!kokoKatalogiInflight) {
    kokoKatalogiInflight = haeKokoKatalogiUpstream()
      .then((items) => {
        kokoKatalogiCache = { items, expires: Date.now() + KOKO_KATALOGI_TTL_MS };
        return items;
      })
      .finally(() => {
        kokoKatalogiInflight = null;
      });
  }
  return kokoKatalogiInflight;
}

/** Tyhjentää koko katalogin välimuistin (testit / manuaalinen invalidointi). */
export function tyhjennaKokoKatalogiCache(): void {
  kokoKatalogiCache = null;
  kokoKatalogiInflight = null;
}

/**
 * Koko ePerusteet-katalogi yhtenä vastauksena (wizard sivu 1). Tulos haetaan
 * muistivälimuistista (TTL {@link KOKO_KATALOGI_TTL_MS}); suodatus (tyyppi,
 * vanhentuneet, nimi/tunniste) tehdään käyttöliittymässä. `joLisatty` lasketaan
 * aina tuoreesta konfiguraatiosta, joten cache ei vanhene lisäysten takia.
 */
export async function haeKokoTutkintoKatalogi(
  joLisatytIds: Set<string>,
): Promise<TutkintoKatalogiResponse> {
  const items = await getKokoKatalogiCached();
  const withFlag = items.map((i) => ({ ...i, joLisatty: joLisatytIds.has(i.id) }));
  return { items: withFlag, kokonaismaara: withFlag.length, sivu: 0, sivukoko: withFlag.length };
}

/**
 * TOTSU-haku (eperusteet-amosaa `opetussuunnitelmat`). Haetaan perusteId:n
 * mukaiset opetussuunnitelmat, joista pääkäyttäjä voi valita paikalliset tutkinnon
 * osat -lähteen.
 */
export async function haeTotsuKatalogi(params: {
  perusteId: string;
  sivu?: number;
  sivukoko?: number;
  nimi?: string;
}): Promise<TotsuKatalogiResponse> {
  const sivu = params.sivu ?? 0;
  const sivukoko = params.sivukoko ?? 20;
  const q = new URLSearchParams();
  q.set("perusteId", params.perusteId);
  q.set("sivu", String(sivu));
  q.set("sivukoko", String(sivukoko));
  if (params.nimi?.trim()) q.set("nimi", params.nimi.trim());

  const url = `${getTotsuApiUrl()}/api/external/opetussuunnitelmat?${q.toString()}`;
  const json = raakaObjekti<RaakaSivutettuVastaus>(await fetchJson(url, "TOTSU-katalogi"));
  const data = raakaTaulukko<RaakaKatalogiTotsu>(json?.data);

  const items = data.map((o) => ({
    id: String(o?.id ?? ""),
    nimi: pickLocalized(o?.nimi),
    perusteId: o?.peruste?.perusteId != null ? String(o.peruste.perusteId) : null,
    organisaatio:
      typeof o?.koulutustoimija?.nimi?.fi === "string"
        ? decodeHtmlEntities(o.koulutustoimija.nimi.fi)
        : typeof o?.koulutustoimija?.nimi?.sv === "string"
          ? decodeHtmlEntities(o.koulutustoimija.nimi.sv)
          : null,
  }));

  return {
    items,
    kokonaismaara:
      typeof json?.kokonaismäärä === "number"
        ? json.kokonaismäärä
        : typeof json?.kokonaismaara === "number"
          ? json.kokonaismaara
          : items.length,
    sivu: typeof json?.sivu === "number" ? json.sivu : sivu,
    sivukoko: typeof json?.sivukoko === "number" ? json.sivukoko : sivukoko,
  };
}

/** Hae yksittäisen perusteen koko JSON (karsitaan tallennusvaiheessa). */
export async function haePerusteRaw(id: string): Promise<RaakaPeruste> {
  const url = `${getEperusteetApiUrl()}/api/external/peruste/${id}`;
  return (await fetchJson(url, `peruste ${id}`)) as RaakaPeruste;
}

/** Hae yksittäisen TOTSU-opetussuunnitelman koko JSON. */
export async function haeTotsuRaw(id: string): Promise<RaakaTotsu> {
  const url = `${getTotsuApiUrl()}/api/external/opetussuunnitelma/${id}`;
  return (await fetchJson(url, `totsu ${id}`)) as RaakaTotsu;
}

/** Lokita varoitus (esim. seed/refresh) yhteneväisesti. */
export function logHakuVaroitus(viesti: string, virhe: unknown): void {
  logger.warn(`eperusteetHaku: ${viesti}: ${(virhe as Error)?.message ?? String(virhe)}`);
}
