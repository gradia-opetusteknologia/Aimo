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
 * Tilastojen puhtaat muuntimet: muuttavat tietokannan raakarivit tyypitetyiksi
 * tilastorakenteiksi. Eriytetty SQL-kyselyistä, jotta aggregointi-, ryhmittely-
 * ja jäsennyslogiikka on yksikkötestattavissa ilman tietokantaa.
 *
 * Raakarivit tulevat raa'asta SQL:stä, joten numeeriset kentät ovat tyypillisesti
 * tekstiä (`::text`-castit). Jäsennys on siksi defensiivistä (`numero()`).
 */

import type {
  HaastatteluTilastoRivi,
  LocalizedString,
  OsaamisalaKayttajamaara,
  ProfiiliKayttajamaara,
  RaporttiOsaaminenKohta,
  RaporttiUnitAnalyysi,
  TilastoOsaRyhma,
  TilastoProfiili,
  TutkinnonOsaTilasto,
  TutkintoKayttajamaaraRivi,
  TutkintoYhteenveto,
} from "@ostu/models";
import { ryhmaNimiMatchesTokens, YTO_RYHMA_NIMI_TOKENS } from "./eperusteetService";
import type { FlatUnit } from "./tutkintoKonfiguraatioService";

/**
 * Tutkinnon osan tunnistusperuste raportilta: mille kategorioille
 * raportissa on osakohtainen perustelu. `null` = ei tietoa.
 */
export interface Tunnistusperuste {
  tunnistettuTyokokemuksella: boolean | null;
  tunnistettuOpinnoilla: boolean | null;
  tunnistettuHarrastuksilla: boolean | null;
}

/**
 * Poimii tunnistusperusteen raportin unit-solmun analyysistä. Raportti jättää
 * tyhjät kategoriat pois, joten kategorian olemassaolo vastaa sitä, mitä
 * raportilla näkyy. Yhteiset tutkinnon osat arvioidaan sääntöpohjaisesti ilman
 * perusteluja, joten niille palautetaan `null`.
 */
export function tunnistusperuste(
  analyysi: RaporttiUnitAnalyysi | undefined,
  onYto: boolean,
): Tunnistusperuste {
  if (onYto) {
    return {
      tunnistettuTyokokemuksella: null,
      tunnistettuOpinnoilla: null,
      tunnistettuHarrastuksilla: null,
    };
  }
  const taytetty = (ls: LocalizedString | undefined) =>
    !!ls && Object.values(ls).some((v) => typeof v === "string" && v.trim() !== "");
  return {
    tunnistettuTyokokemuksella: taytetty(analyysi?.tyokokemus),
    tunnistettuOpinnoilla: taytetty(analyysi?.opinnot),
    tunnistettuHarrastuksilla: taytetty(analyysi?.harrastukset),
  };
}

/** Yhden tutkinnon osan tunnistustulos tunnistusperusteineen (raportin perustelut). */
export interface OsaTulos extends Partial<Tunnistusperuste> {
  tutkinnonOsaId: number | null;
  tunnistusTaso: string;
}

/**
 * Kerää raportin rakennepuusta tutkinnon osien tunnistustulokset tilastoihin.
 * YTO-konteksti päätellään ryhmän nimestä samoin kuin raportin `mapNode`:ssa,
 * jotta sääntöpohjaisesti arvioidut yhteiset tutkinnon osat saavat
 * tunnistusperusteeksi `null`.
 */
export function keraaOsaTulokset(rakenne: RaporttiOsaaminenKohta | undefined): OsaTulos[] {
  const tulokset: OsaTulos[] = [];
  const keraa = (node: RaporttiOsaaminenKohta | undefined, onYto: boolean) => {
    if (!node) return;
    if (node.type === "unit") {
      tulokset.push({
        tutkinnonOsaId: node.tutkinnonOsaId ?? null,
        tunnistusTaso: node.taso,
        ...tunnistusperuste(node.analyysi, onYto),
      });
      return;
    }
    if (node.type === "group" && Array.isArray(node.osat)) {
      const lapsetYto = onYto || ryhmaNimiMatchesTokens(node.nimi, YTO_RYHMA_NIMI_TOKENS);
      for (const child of node.osat) keraa(child, lapsetYto);
    }
  };
  keraa(rakenne, false);
  return tulokset;
}

/** Tutkinnon osan ryhmä ja (osaamisalan pakollisille) osaamisala. */
export interface OsanRyhma {
  ryhma: TilastoOsaRyhma;
  osaamisalaKoodi: string | null;
}

/** Tutkinnon lokalisoidut nimet nimiresolvointia varten. */
export interface TutkintoNimet {
  tutkinto: LocalizedString | null;
  osaamisalat: Map<string, LocalizedString>;
  osat: Map<number, LocalizedString>;
  /** Osien ryhmät rakenteesta; puuttuu kun rakennetta ei saatu luettua. */
  osienRyhmat?: Map<number, OsanRyhma>;
}

/** Litistetyn rakenteen osan ryhmä yhteenvetonäkymän väliotsikoita varten. */
export function osanRyhma(u: FlatUnit): OsanRyhma {
  if (u.onTotsu) return { ryhma: "muu", osaamisalaKoodi: null };
  if (u.onYto) return { ryhma: "yto", osaamisalaKoodi: null };
  switch (u.pakollisuus) {
    case "yhteinen_pakollinen":
      return { ryhma: "pakollinen", osaamisalaKoodi: null };
    case "osaamisala_pakollinen":
      return u.osaamisalaKoodi
        ? { ryhma: "osaamisala_pakollinen", osaamisalaKoodi: u.osaamisalaKoodi }
        : { ryhma: "pakollinen", osaamisalaKoodi: null };
    case "valinnainen":
      return { ryhma: "valinnainen", osaamisalaKoodi: null };
    default:
      return { ryhma: "muu", osaamisalaKoodi: null };
  }
}

/**
 * Osien ryhmät litistetystä rakenteesta. Sama osa voi esiintyä useassa
 * ryhmässä (esim. pakollinen yhdessä osaamisalassa, valinnainen toisessa);
 * tilastossa se on yksi rivi, joten ensimmäinen esiintymä ratkaisee.
 */
export function kokoaOsienRyhmat(units: FlatUnit[]): Map<number, OsanRyhma> {
  const out = new Map<number, OsanRyhma>();
  for (const u of units) {
    if (u.tutkinnonOsaId != null && !out.has(u.tutkinnonOsaId)) {
      out.set(u.tutkinnonOsaId, osanRyhma(u));
    }
  }
  return out;
}

const RYHMA_JARJESTYS: Record<TilastoOsaRyhma, number> = {
  pakollinen: 0,
  osaamisala_pakollinen: 1,
  valinnainen: 2,
  yto: 3,
  muu: 4,
};

/**
 * Yhdistää konfiguraatiosta luetut nimet ja haastatteluun tallennetun
 * nimi-snapshotin. Snapshot voittaa tutkinnon tason nimessä (se on
 * elinkaaririippumaton ja vastaa sitä mitä opiskelija näki), mutta
 * osaamisala-/osanimet otetaan konfiguraatiosta. Palauttaa `undefined` vain jos
 * kumpaakaan lähdettä ei ole.
 */
export function yhdistaNimet(
  config: TutkintoNimet | undefined,
  snapshotNimi: LocalizedString | null | undefined,
): TutkintoNimet | undefined {
  if (!config && !snapshotNimi) return undefined;
  return {
    tutkinto: snapshotNimi ?? config?.tutkinto ?? null,
    osaamisalat: config?.osaamisalat ?? new Map(),
    osat: config?.osat ?? new Map(),
    osienRyhmat: config?.osienRyhmat,
  };
}

/** Jäsentää kokonaisluvun raa'asta arvosta (string/number/null) turvallisesti. */
export function numero(arvo: unknown, oletus = 0): number {
  if (arvo == null) return oletus;
  const n = typeof arvo === "number" ? arvo : parseInt(String(arvo), 10);
  return Number.isNaN(n) ? oletus : n;
}

/** Jäsentää liukuluvun raa'asta arvosta; `null` jos puuttuu tai virheellinen. */
export function liukuluku(arvo: unknown): number | null {
  if (arvo == null || arvo === "") return null;
  const n = typeof arvo === "number" ? arvo : parseFloat(String(arvo));
  return Number.isNaN(n) ? null : n;
}

/** Muotoilee Date:n ISO-päiväksi (`YYYY-MM-DD`) paikallisessa aikavyöhykkeessä. */
export function muotoilePvm(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// --- Käyttäjämäärät ---

export interface KayttajamaaraRaaka {
  tutkinto_id: string | number;
  osaamisala_koodi: string | null;
  profiili_id?: string | number | null;
  cnt: string | number;
}

/** Profiilin näyttötiedot tunnisteen perusteella (puuttuva = ei löydy). */
export type ProfiiliHaku = (profiiliId: number) => TilastoProfiili | undefined;

/** Profiilin näyttötiedot; tuntematon profiili näytetään pelkällä tunnisteella. */
export function profiiliTiedot(profiiliId: number, haku: ProfiiliHaku): TilastoProfiili {
  return haku(profiiliId) ?? { profiiliId, nimi: null, poistettu: false };
}

/**
 * Kokoaa käyttäjämäärärivit tutkinnoittain ja erittelee osaamisaloittain ja
 * profiileittain. Raakarivit on ryhmitelty (tutkinto, osaamisala, profiili)
 * -yhdistelmittäin, joten molemmat erittelyt summataan riveistä. `nimet`
 * resolvoi lokalisoidut nimet tutkinnolle; tuntematon osaamisala tai profiili
 * (null) summautuu `osaamisalaTuntematon`- / `profiiliTuntematon`-kenttään.
 * Tutkinnot lajitellaan laskevasti käyttäjämäärän mukaan, profiilit samoin.
 */
export function kokoaKayttajamaarat(
  rows: KayttajamaaraRaaka[],
  nimet: (tutkintoId: number) => TutkintoNimet | undefined,
  profiilit: ProfiiliHaku = () => undefined,
): TutkintoKayttajamaaraRivi[] {
  const byTutkinto = new Map<
    number,
    {
      rivi: TutkintoKayttajamaaraRivi;
      osaamisalat: Map<string, OsaamisalaKayttajamaara>;
      profiilit: Map<number, ProfiiliKayttajamaara>;
    }
  >();
  for (const r of rows) {
    const tutkintoId = numero(r.tutkinto_id);
    const cnt = numero(r.cnt);
    const koodi = r.osaamisala_koodi ?? null;
    const profiiliId = r.profiili_id != null ? numero(r.profiili_id) : null;
    const tutkinnonNimet = nimet(tutkintoId);
    let kooste = byTutkinto.get(tutkintoId);
    if (!kooste) {
      kooste = {
        rivi: {
          tutkintoId,
          nimi: tutkinnonNimet?.tutkinto ?? null,
          kayttajaMaara: 0,
          osaamisalat: [],
          osaamisalaTuntematon: 0,
          profiilit: [],
          profiiliTuntematon: 0,
        },
        osaamisalat: new Map(),
        profiilit: new Map(),
      };
      byTutkinto.set(tutkintoId, kooste);
    }
    kooste.rivi.kayttajaMaara += cnt;
    if (koodi) {
      const osaamisala = kooste.osaamisalat.get(koodi) ?? {
        koodi,
        nimi: tutkinnonNimet?.osaamisalat.get(koodi) ?? null,
        kayttajaMaara: 0,
      };
      osaamisala.kayttajaMaara += cnt;
      kooste.osaamisalat.set(koodi, osaamisala);
    } else {
      kooste.rivi.osaamisalaTuntematon += cnt;
    }
    if (profiiliId) {
      const profiili = kooste.profiilit.get(profiiliId) ?? {
        ...profiiliTiedot(profiiliId, profiilit),
        kayttajaMaara: 0,
      };
      profiili.kayttajaMaara += cnt;
      kooste.profiilit.set(profiiliId, profiili);
    } else {
      kooste.rivi.profiiliTuntematon += cnt;
    }
  }
  return Array.from(byTutkinto.values(), (k) => ({
    ...k.rivi,
    osaamisalat: Array.from(k.osaamisalat.values()),
    profiilit: Array.from(k.profiilit.values()).sort(
      (x, y) => y.kayttajaMaara - x.kayttajaMaara || x.profiiliId - y.profiiliId,
    ),
  })).sort((x, y) => y.kayttajaMaara - x.kayttajaMaara);
}

// --- Yhteenveto (yhteenvetonäkymä) ---

export interface PerUnitRaaka {
  tutkinnon_osa_id: string | number;
  tunnistus_taso: string;
  cnt: string | number;
  tyokokemus_cnt: string | number;
  opinnot_cnt: string | number;
  harrastukset_cnt: string | number;
  /** Rivit, joilla tunnistusperuste on tallennettu (sarakkeet eivät ole NULL). */
  tieto_cnt: string | number;
  /**
   * Rivit haastatteluista, joille ei ole tallennettu yhtään tunnistusperustetta
   * (tehty ennen tallennuksen käyttöönottoa). Erottaa puuttuvan tiedon yhteisten
   * tutkinnon osien NULL-arvoista ilman riippuvuutta tutkinnon rakenteesta.
   */
  vanha_cnt?: string | number;
}

const onTunnistettuTaso = (taso: string) =>
  taso === "osaamista" || taso === "jonkin_verran_osaamista";

/**
 * Kokoaa tutkinnon osien tunnistustilastot. Sama osa esiintyy useammalla rivillä
 * (eri tunnistustaso); tunnistusperusteet (raportin perustelujen kategoriat)
 * lasketaan vain tunnistetuille tasoille (`osaamista`, `jonkin_verran_osaamista`).
 * Perusteet ovat `null` yhteisille tutkinnon osille sekä osille, joiden
 * tunnistetuista arvioista yhdeltäkään ei ole tietoa (vanhat haastattelut).
 *
 * Rivit ryhmitellään väliotsikoita varten järjestykseen pakolliset,
 * osaamisalan pakolliset (osaamisaloittain `osaamisalaNimet`-kartan
 * järjestyksessä), valinnaiset, yhteiset tutkinnon osat ja muut. Ryhmän sisällä
 * järjestys seuraa `osienNimet`-kartan avainjärjestystä eli tutkinnon rakennetta
 * (sama kuin raportissa). Osat, joita ei löydy rakenteesta (paikalliset osat,
 * perusteesta poistetut), kuuluvat ryhmään `muu` tunnistejärjestyksessä.
 */
export function kokoaTutkinnonOsat(
  rows: PerUnitRaaka[],
  osienNimet: Map<number, LocalizedString>,
  osienRyhmat: Map<number, OsanRyhma> = new Map(),
  osaamisalaNimet: Map<string, LocalizedString> = new Map(),
): TutkinnonOsaTilasto[] {
  const unitMap = new Map<number, TutkinnonOsaTilasto>();
  const perusteet = new Map<
    number,
    { tyokokemus: number; opinnot: number; harrastukset: number }
  >();
  for (const row of rows) {
    const uid = numero(row.tutkinnon_osa_id);
    let entry = unitMap.get(uid);
    if (!entry) {
      const ryhma = osienRyhmat.get(uid) ?? { ryhma: "muu", osaamisalaKoodi: null };
      entry = {
        tutkinnonOsaId: uid,
        nimi: osienNimet.get(uid) ?? null,
        ryhma: ryhma.ryhma,
        osaamisalaKoodi: ryhma.osaamisalaKoodi,
        osaamisalaNimi: ryhma.osaamisalaKoodi
          ? (osaamisalaNimet.get(ryhma.osaamisalaKoodi) ?? null)
          : null,
        osaamista: 0,
        jonkinVerranOsaamista: 0,
        eiTunnistettu: 0,
        tunnistettuTyokokemuksella: 0,
        tunnistettuOpinnoilla: 0,
        tunnistettuHarrastuksilla: 0,
        tunnistustapaTiedossa: 0,
      };
      unitMap.set(uid, entry);
    }
    const count = numero(row.cnt);
    if (row.tunnistus_taso === "osaamista") entry.osaamista = count;
    else if (row.tunnistus_taso === "jonkin_verran_osaamista") entry.jonkinVerranOsaamista = count;
    else if (row.tunnistus_taso === "ei_tunnistettu") entry.eiTunnistettu = count;

    if (onTunnistettuTaso(row.tunnistus_taso)) {
      const p = perusteet.get(uid) ?? { tyokokemus: 0, opinnot: 0, harrastukset: 0 };
      p.tyokokemus += numero(row.tyokokemus_cnt);
      p.opinnot += numero(row.opinnot_cnt);
      p.harrastukset += numero(row.harrastukset_cnt);
      perusteet.set(uid, p);
      entry.tunnistustapaTiedossa += numero(row.tieto_cnt);
    }
  }
  for (const entry of unitMap.values()) {
    const tunnistettuja = entry.osaamista + entry.jonkinVerranOsaamista;
    if (entry.ryhma === "yto" || (tunnistettuja > 0 && entry.tunnistustapaTiedossa === 0)) {
      entry.tunnistettuTyokokemuksella = null;
      entry.tunnistettuOpinnoilla = null;
      entry.tunnistettuHarrastuksilla = null;
    } else {
      const p = perusteet.get(entry.tutkinnonOsaId);
      entry.tunnistettuTyokokemuksella = p?.tyokokemus ?? 0;
      entry.tunnistettuOpinnoilla = p?.opinnot ?? 0;
      entry.tunnistettuHarrastuksilla = p?.harrastukset ?? 0;
    }
  }
  const jarjestys = new Map(Array.from(osienNimet.keys(), (id, i) => [id, i]));
  const osaamisalaJarjestys = new Map(Array.from(osaamisalaNimet.keys(), (k, i) => [k, i]));
  const vertaa = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
  const osaamisalaIndeksi = (koodi: string | null | undefined) =>
    koodi ? (osaamisalaJarjestys.get(koodi) ?? Number.POSITIVE_INFINITY) : -1;
  return Array.from(unitMap.values()).sort(
    (x, y) =>
      vertaa(RYHMA_JARJESTYS[x.ryhma], RYHMA_JARJESTYS[y.ryhma]) ||
      vertaa(osaamisalaIndeksi(x.osaamisalaKoodi), osaamisalaIndeksi(y.osaamisalaKoodi)) ||
      (x.osaamisalaKoodi ?? "").localeCompare(y.osaamisalaKoodi ?? "") ||
      vertaa(
        jarjestys.get(x.tutkinnonOsaId) ?? Number.POSITIVE_INFINITY,
        jarjestys.get(y.tutkinnonOsaId) ?? Number.POSITIVE_INFINITY,
      ) ||
      x.tutkinnonOsaId - y.tutkinnonOsaId,
  );
}

export interface YhteenvetoRaaka {
  tutkintoId: number;
  nimet: TutkintoNimet;
  profiili?: TilastoProfiili;
  userCounts: { total?: unknown; with_report?: unknown } | undefined;
  langRows: { kieli: string; cnt: string | number }[];
  totalsRows: { tunnistus_taso: string; cnt: string | number }[];
  perUnitRows: PerUnitRaaka[];
  workExp:
    | {
        avg_years?: unknown;
        median_years?: unknown;
        bucket_0_1?: unknown;
        bucket_1_3?: unknown;
        bucket_3_5?: unknown;
        bucket_5_10?: unknown;
        bucket_10_plus?: unknown;
      }
    | undefined;
}

/** Kokoaa tutkinnon yhteenvetorakenteen raaoista tulosjoukoista. */
export function kokoaYhteenveto(input: YhteenvetoRaaka): TutkintoYhteenveto {
  const langMap: Record<string, number> = {};
  for (const row of input.langRows) langMap[row.kieli] = numero(row.cnt);

  const totalsMap: Record<string, number> = {};
  for (const row of input.totalsRows) totalsMap[row.tunnistus_taso] = numero(row.cnt);

  const stats = input.workExp ?? {};

  const tutkinnonOsat = kokoaTutkinnonOsat(
    input.perUnitRows,
    input.nimet.osat,
    input.nimet.osienRyhmat,
    input.nimet.osaamisalat,
  );
  const ytoOsat = new Set(
    tutkinnonOsat.filter((o) => o.ryhma === "yto").map((o) => o.tutkinnonOsaId),
  );
  let tunnistustapaPuuttuu = 0;
  for (const row of input.perUnitRows) {
    if (!onTunnistettuTaso(row.tunnistus_taso) || ytoOsat.has(numero(row.tutkinnon_osa_id))) {
      continue;
    }
    tunnistustapaPuuttuu += numero(row.vanha_cnt);
  }

  return {
    tutkintoId: input.tutkintoId,
    nimi: input.nimet.tutkinto,
    ...(input.profiili ? { profiili: input.profiili } : {}),
    kayttajaMaarat: {
      aloitetutHaastattelut: numero(input.userCounts?.total),
      valmistuneetRaportit: numero(input.userCounts?.with_report),
      kielet: langMap,
    },
    tunnistettuOsaaminen: {
      yhteensa: {
        osaamista: totalsMap.osaamista ?? 0,
        jonkinVerranOsaamista: totalsMap.jonkin_verran_osaamista ?? 0,
        eiTunnistettu: totalsMap.ei_tunnistettu ?? 0,
      },
      tunnistustapaPuuttuu,
    },
    tutkinnonOsat,
    opiskelijoidenTaustatiedot: {
      tyokokemusVuosina: {
        keskiarvo: liukuluku(stats.avg_years),
        mediaani: liukuluku(stats.median_years),
        jakauma: {
          "0-1": numero(stats.bucket_0_1),
          "1-3": numero(stats.bucket_1_3),
          "3-5": numero(stats.bucket_3_5),
          "5-10": numero(stats.bucket_5_10),
          yli10: numero(stats.bucket_10_plus),
        },
      },
    },
  };
}

// --- Haastattelut (haastattelutiedot-näkymä) ---

export interface HaastatteluRaaka {
  thread_id: string;
  tutkinto_id: number;
  profiili_id?: string | number | null;
  osaamisala_koodi?: string | null;
  aloitusaika: string | Date;
  tyokokemus_vuodet: string | number | null;
  kieli: string | null;
  peruskoulu_vuosi: number | null;
  ammatillinen_vuosi: number | null;
  ammatillinen_kesken: boolean | null;
  lukio_vuosi: number | null;
  lukio_kesken: boolean | null;
  korkeakoulu_vuosi: number | null;
  korkeakoulu_kesken: boolean | null;
  ulkomaan_opinnot: boolean | null;
  muu_osaaminen: boolean | null;
}

export interface TunnistusRaaka {
  thread_id: string;
  tutkinnon_osa_id: string | number;
  tunnistus_taso: string;
  tunnistettu_tyokokemuksella?: boolean | null;
  tunnistettu_opinnoilla?: boolean | null;
  tunnistettu_harrastuksilla?: boolean | null;
}

interface ThreadinTunnistukset {
  osaamista: number[];
  jonkinVerran: number[];
  eiTunnistettu: number[];
  /** Onko haastattelulla yksikin rivi, jolle tunnistusperuste on tallennettu. */
  perusteTiedossa: boolean;
  tyokokemus: boolean;
  opinnot: boolean;
  harrastukset: boolean;
}

/**
 * Ryhmittelee tunnistustulokset thread_id:n mukaan tunnistustasoittain ja
 * johtaa haastattelukohtaiset tunnistusperusteet: peruste on tosi, jos
 * yksikin tunnistettu tutkinnon osa perusteltiin raportilla kyseisellä taustalla.
 */
function ryhmitteleTunnistukset(rows: TunnistusRaaka[]) {
  const byThread = new Map<string, ThreadinTunnistukset>();
  for (const row of rows) {
    const tid = row.thread_id;
    let entry = byThread.get(tid);
    if (!entry) {
      entry = {
        osaamista: [],
        jonkinVerran: [],
        eiTunnistettu: [],
        perusteTiedossa: false,
        tyokokemus: false,
        opinnot: false,
        harrastukset: false,
      };
      byThread.set(tid, entry);
    }
    const unitId = numero(row.tutkinnon_osa_id);
    if (row.tunnistus_taso === "osaamista") entry.osaamista.push(unitId);
    else if (row.tunnistus_taso === "jonkin_verran_osaamista") entry.jonkinVerran.push(unitId);
    else if (row.tunnistus_taso === "ei_tunnistettu") entry.eiTunnistettu.push(unitId);

    if (row.tunnistettu_tyokokemuksella != null) entry.perusteTiedossa = true;
    if (onTunnistettuTaso(row.tunnistus_taso)) {
      entry.tyokokemus ||= row.tunnistettu_tyokokemuksella === true;
      entry.opinnot ||= row.tunnistettu_opinnoilla === true;
      entry.harrastukset ||= row.tunnistettu_harrastuksilla === true;
    }
  }
  return byThread;
}

/**
 * Kokoaa anonyymit haastattelurivit (haastattelutiedot-näkymä). Liittää
 * thread-kohtaiset tutkinnon osien tunnistukset ja pyöristää työkokemusvuodet.
 * Tunnistusperusteet ovat `null`, jos haastattelulle ei ole tallennettu
 * perusteita lainkaan (ennen tallennuksen käyttöönottoa tehdyt haastattelut).
 * Osaamisalan nimi haetaan `osaamisalaNimet`-kartasta (koodiarvo → nimi).
 * Rivi-id on listan indeksi (ei sisällä henkilötietoja).
 */
export function kokoaHaastattelut(
  analyticsRows: HaastatteluRaaka[],
  unitRows: TunnistusRaaka[],
  osaamisalaNimet: Map<string, LocalizedString> = new Map(),
): HaastatteluTilastoRivi[] {
  const unitsByThread = ryhmitteleTunnistukset(unitRows);
  return analyticsRows.map((row, index) => {
    const units = unitsByThread.get(row.thread_id);
    const peruste = (arvo: boolean | undefined) => (units?.perusteTiedossa ? !!arvo : null);
    const workYears =
      row.tyokokemus_vuodet != null ? Math.round(Number(row.tyokokemus_vuodet)) : null;
    const osaamisalaKoodi = row.osaamisala_koodi || null;
    return {
      id: index,
      pvm: muotoilePvm(new Date(row.aloitusaika)),
      tutkintoId: row.tutkinto_id,
      profiiliId: row.profiili_id != null ? numero(row.profiili_id) : null,
      osaamisalaKoodi,
      osaamisalaNimi: osaamisalaKoodi ? (osaamisalaNimet.get(osaamisalaKoodi) ?? null) : null,
      peruskouluVuosi: row.peruskoulu_vuosi ?? null,
      ammatillinenVuosi: row.ammatillinen_vuosi ?? null,
      ammatillinenKesken: row.ammatillinen_kesken ?? false,
      lukioVuosi: row.lukio_vuosi ?? null,
      lukioKesken: row.lukio_kesken ?? false,
      korkeakouluVuosi: row.korkeakoulu_vuosi ?? null,
      korkeakouluKesken: row.korkeakoulu_kesken ?? false,
      ulkomaanOpinnot: row.ulkomaan_opinnot ?? false,
      tyokokemusVuosia: workYears,
      osatOsaamista: units?.osaamista ?? [],
      osatJonkinVerran: units?.jonkinVerran ?? [],
      osatEiTunnistettu: units?.eiTunnistettu ?? [],
      tunnistettuTyokokemuksella: peruste(units?.tyokokemus),
      tunnistettuOpinnoilla: peruste(units?.opinnot),
      tunnistettuHarrastuksilla: peruste(units?.harrastukset),
      kieli: row.kieli ?? "unknown",
      muuOsaaminen: row.muu_osaaminen ?? false,
    } satisfies HaastatteluTilastoRivi;
  });
}
