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
 * Pääkäyttäjän tutkintojen ja profiilien CRUD + ePerusteet/TOTSU-orkestrointi.
 * Tutkinto (peruste) on ylätason ryhmä, jonka alla on yksi tai useampi
 * profiili. Peruste-data (`tutkinto_data`) on jaettu tutkinnon tasolla; TOTSU ja
 * osaamisala-/osa-/nimikevalinnat ovat profiilikohtaisia. Lukee/kirjoittaa
 * `tutkintokonfiguraatio`- ja `tutkintoprofiili`-tauluihin, karsii ePerusteet/
 * TOTSU-aineiston, ryhmittelee tutkinnon osat UI:lle ja kirjoittaa
 * muutoshistorian. Mitätöi `eperusteetService`-välimuistin jokaisen kirjoituksen
 * jälkeen.
 */

import type {
  AdminOsaamisala,
  AdminProfiiliListItem,
  AdminTutkinnonOsa,
  AdminTutkintoListItem,
  HakuStatus,
  Koulutustyyppi,
  LahdePaivitysTarkistus,
  LocalizedString,
  PaivitysDiffKohde,
  PaivitysDiffMuutos,
  PakollisuusLuokka,
  ProfiiliDetail,
  ProfiiliJarjestysSave,
  ProfiiliSave,
  TutkinnonOsaRyhma,
  TutkintoPaivitysDiff,
  TutkintoPaivitysTarkistus,
  TutkintoTila,
} from "@ostu/models";
import { MAX_PROFIILI_NIMI_PITUUS, resolveLocalizedString } from "@ostu/models";
import { logger } from "@ostu/utils";
import { and, count, eq, inArray, isNull, max } from "drizzle-orm";
import type { RequestUser } from "../auth/serverAuth";
import { database } from "../database/context";
import {
  istunnonTila,
  tutkintokonfiguraatio,
  tutkintoprofiili,
  tutkintoprofiiliOsaamisalat,
  tutkintoprofiiliTutkinnonOsat,
  tutkintoprofiiliTutkintonimikkeet,
} from "../database/schema";
import { haePerusteRaw, haeTotsuRaw, luokitteleKoulutustyyppi } from "./eperusteetHakuService";
import {
  buildTutkintoDetailsLocalizedFromData,
  type RakenneNodeLocalized,
  resetTutkintoConfigCache,
  ryhmaNimiMatchesTokens,
  TOTSU_RYHMA_NIMI_TOKENS,
  YTO_RYHMA_NIMI_TOKENS,
} from "./eperusteetService";
import { trimPerusteData, trimTotsuData } from "./eperusteetTrim";
import { kirjaaKonfiguraatioMuutos } from "./konfiguraatioMuutosService";

// -----------------------------------------------------------------------------
// YTO / TOTSU -tunnistus rakennepuun ryhmänimistä (token-listat keskitetty
// `eperusteetService`-moduuliin, jaettu karsinnan kanssa).
// -----------------------------------------------------------------------------

const YTO_TOKENS = YTO_RYHMA_NIMI_TOKENS;
const TOTSU_TOKENS = TOTSU_RYHMA_NIMI_TOKENS;

function nameMatches(nimi: LocalizedString | null | undefined, tokens: string[]): boolean {
  return ryhmaNimiMatchesTokens(nimi, tokens);
}

/** Drizzle-transaktiokahva (`db.transaction`-callbackin parametri). */
type Transaktio = Parameters<Parameters<ReturnType<typeof database>["transaction"]>[0]>[0];

/** Karsitun perusteen kentät, joita konfiguraatio lukee; arvot tarkistetaan käytettäessä. */
type PerusteKentat = {
  nimi?: LocalizedString | null;
  diaarinumero?: unknown;
  koulutuskoodiArvo?: unknown;
  koulutukset?: Array<{ koulutuskoodiArvo?: unknown } | null>;
  koulutustyyppi?: unknown;
  voimassaoloAlkaa?: unknown;
  voimassaoloLoppuu?: unknown;
};

/** Karsitun TOTSUn kentät, joita konfiguraatio lukee; arvot tarkistetaan käytettäessä. */
type TotsuKentat = {
  nimi?: unknown;
  voimaantulo?: unknown;
  voimassaoloLoppuu?: unknown;
  koulutustoimija?: { nimi?: unknown } | null;
};

function perusteKentat(perusteData: unknown): PerusteKentat | null {
  return perusteData && typeof perusteData === "object" ? (perusteData as PerusteKentat) : null;
}

function totsuKentat(totsuData: unknown): TotsuKentat | null {
  return totsuData && typeof totsuData === "object" ? (totsuData as TotsuKentat) : null;
}

export interface FlatUnit {
  tutkinnonOsaId: number | null;
  koodiArvo: string;
  nimi: LocalizedString;
  laajuus: number | null;
  pakollisuus: PakollisuusLuokka;
  osaamisalaKoodi: string | null;
  onYto: boolean;
  onTotsu: boolean;
}

/**
 * Dedup-avain litistykselle. Sama `koodiArvo` eri osaamisaloissa (tyyppi C
 * -jaettu pakollinen, esim. Ammatillinen kohtaaminen kasvatus- ja ohjausalalla)
 * säilytetään erikseen, jotta wizard näyttää osan jokaisen osaamisalan alla.
 * Muissa luokissa sama koodi esiintyy vain kerran.
 */
function flattenDedupKey(
  koodiArvo: string,
  pakollisuus: PakollisuusLuokka,
  osaamisalaKoodi: string | null,
): string {
  if (pakollisuus === "osaamisala_pakollinen" && osaamisalaKoodi) {
    return `${koodiArvo}|oa:${osaamisalaKoodi}`;
  }
  return koodiArvo;
}

/**
 * Yksi rivi per `koodiArvo` DB-kirjoitukseen (`tutkintoprofiili_tutkinnon_osat`
 * uniikki `(profiili_id, koodi_arvo)`). Jaetuista osaamisala-esiintymistä
 * säilytetään ensimmäinen.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function uniqueUnitsByKoodi(units: FlatUnit[]): FlatUnit[] {
  const seen = new Set<string>();
  const out: FlatUnit[] = [];
  for (const u of units) {
    if (seen.has(u.koodiArvo)) continue;
    seen.add(u.koodiArvo);
    out.push(u);
  }
  return out;
}

/**
 * Yksi rivi per (osaamisala, nimike) -pari DB-kirjoitukseen
 * (`tutkintoprofiili_tutkintonimikkeet` uniikki `(profiili_id,
 * tutkintonimike_arvo, osaamisala_koodiarvo)`). Peruste voi listata saman
 * nimikkeen useasti — media-alan ja kuvallisen ilmaisun perustutkinto listaa
 * `10152` "Mediapalvelujen toteuttaja" kolmesti, kerran per osaamisala johon
 * se kuuluu — ja jos kytkös puuttuu, monistus tuottaisi näistä identtisiä
 * pareja. Ensimmäinen esiintymä säilytetään.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function uniqueNimikkeetByPari<
  T extends { tutkintonimikeArvo: string; osaamisalaKoodi: string | null },
>(nimikkeet: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const n of nimikkeet) {
    const avain = nimikeAvain(n.tutkintonimikeArvo, n.osaamisalaKoodi);
    if (seen.has(avain)) continue;
    seen.add(avain);
    out.push(n);
  }
  return out;
}

/**
 * Litistä rakennepuu tutkinnon osiksi YTO/TOTSU-konteksti huomioiden.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function flattenUnits(rakenne: RakenneNodeLocalized | null): FlatUnit[] {
  const out: FlatUnit[] = [];
  const seen = new Set<string>();

  function walk(node: RakenneNodeLocalized, onYto: boolean, onTotsu: boolean): void {
    if (node.type === "unit") {
      const koodiArvo =
        node.koodiArvo ?? (node.tutkinnonOsaId != null ? String(node.tutkinnonOsaId) : "");
      if (!koodiArvo) return;
      const osaamisalaKoodi = node.osaamisalaKoodi ?? null;
      const key = flattenDedupKey(koodiArvo, node.pakollisuusLuokka, osaamisalaKoodi);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        tutkinnonOsaId: node.tutkinnonOsaId,
        koodiArvo,
        nimi: node.nimi ?? {},
        laajuus: node.laajuus,
        pakollisuus: node.pakollisuusLuokka,
        osaamisalaKoodi,
        onYto,
        onTotsu,
      });
      return;
    }
    const nextYto = onYto || nameMatches(node.nimi, YTO_TOKENS);
    const nextTotsu = onTotsu || nameMatches(node.nimi, TOTSU_TOKENS);
    for (const c of node.osat) walk(c, nextYto, nextTotsu);
  }

  if (rakenne) walk(rakenne, false, false);
  return out;
}

const RYHMA_NIMET: Record<string, LocalizedString> = {
  yto: {
    fi: "Yhteiset tutkinnon osat",
    sv: "Gemensamma examensdelar",
    en: "Common units",
  },
  totsu: {
    fi: "Paikalliset tutkinnon osat",
    sv: "Egna examensdelar",
    en: "Custom qualification units",
  },
  yhteinen_pakollinen: {
    fi: "Ammatilliset pakolliset tutkinnon osat",
    sv: "Obligatoriska yrkesinriktade examensdelar",
    en: "Mandatory vocational units",
  },
  valinnainen: {
    fi: "Valinnaiset tutkinnon osat",
    sv: "Valbara examensdelar",
    en: "Optional units",
  },
  tuntematon: {
    fi: "Muut tutkinnon osat",
    sv: "Övriga examensdelar",
    en: "Other units",
  },
};

/**
 * Ryhmittele litistetyt osat kategorian mukaan. YTO- ja TOTSU-ryhmät
 * tunnistetaan `aina`/`totsu`-lipuilla, mutta osia voi rajata pois kuten
 * muitakin.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function ryhmittele(
  units: FlatUnit[],
  osaamisalaNimet: Map<string, LocalizedString>,
  osaKaytossa: Map<string, boolean> | null,
): TutkinnonOsaRyhma[] {
  const groups = new Map<string, TutkinnonOsaRyhma>();
  const order: string[] = [];

  const ensure = (key: string, ryhma: () => TutkinnonOsaRyhma): TutkinnonOsaRyhma => {
    let g = groups.get(key);
    if (!g) {
      g = ryhma();
      groups.set(key, g);
      order.push(key);
    }
    return g;
  };

  for (const u of units) {
    const osa: AdminTutkinnonOsa = {
      tutkinnonOsaId: u.tutkinnonOsaId,
      koodiArvo: u.koodiArvo,
      nimi: u.nimi,
      laajuus: u.laajuus,
      pakollisuus: u.pakollisuus,
      osaamisalaKoodi: u.osaamisalaKoodi,
      // Talletetusta valinnasta, tai oletus käytössä (myös YTO/TOTSU).
      // Puuttuva rivi (vanhat profiilit ilman YTO-rivejä) → käytössä.
      kaytossa: osaKaytossa ? (osaKaytossa.get(u.koodiArvo) ?? true) : true,
    };

    let key: string;
    let factory: () => TutkinnonOsaRyhma;
    if (u.onYto) {
      key = "yto";
      factory = () => ({
        pakollisuus: "yhteinen_pakollinen",
        osaamisalaKoodi: null,
        nimi: RYHMA_NIMET.yto,
        aina: true,
        osat: [],
      });
    } else if (u.onTotsu) {
      key = "totsu";
      factory = () => ({
        pakollisuus: "yhteinen_pakollinen",
        osaamisalaKoodi: null,
        nimi: RYHMA_NIMET.totsu,
        aina: false,
        totsu: true,
        osat: [],
      });
    } else if (u.pakollisuus === "osaamisala_pakollinen" && u.osaamisalaKoodi) {
      key = `osaamisala:${u.osaamisalaKoodi}`;
      const koodi = u.osaamisalaKoodi;
      factory = () => ({
        pakollisuus: "osaamisala_pakollinen",
        osaamisalaKoodi: koodi,
        nimi: osaamisalaNimet.get(koodi) ?? {},
        aina: false,
        osat: [],
      });
    } else if (u.pakollisuus === "valinnainen") {
      key = "valinnainen";
      factory = () => ({
        pakollisuus: "valinnainen",
        osaamisalaKoodi: null,
        nimi: RYHMA_NIMET.valinnainen,
        aina: false,
        osat: [],
      });
    } else if (u.pakollisuus === "yhteinen_pakollinen") {
      key = "yhteinen_pakollinen";
      factory = () => ({
        pakollisuus: "yhteinen_pakollinen",
        osaamisalaKoodi: null,
        nimi: RYHMA_NIMET.yhteinen_pakollinen,
        aina: false,
        osat: [],
      });
    } else {
      key = "tuntematon";
      factory = () => ({
        pakollisuus: "tuntematon",
        osaamisalaKoodi: null,
        nimi: RYHMA_NIMET.tuntematon,
        aina: false,
        osat: [],
      });
    }
    ensure(key, factory).osat.push(osa);
  }

  // Vakiojärjestys: yhteiset pakolliset → osaamisalat → valinnaiset → muut → omat → YTO.
  const rank = (key: string): number => {
    if (key === "yhteinen_pakollinen") return 0;
    if (key.startsWith("osaamisala:")) return 1;
    if (key === "valinnainen") return 2;
    if (key === "tuntematon") return 3;
    if (key === "totsu") return 4;
    if (key === "yto") return 5;
    return 6;
  };
  return order
    .sort((a, b) => rank(a) - rank(b))
    .map((k) => groups.get(k))
    .filter((g): g is TutkinnonOsaRyhma => g != null);
}

/**
 * Luokittele konfiguroidun tutkinnon voimassaolotila lista-/detail-näkymälle.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function classifyTila(
  voimassaoloLoppuu: number | null,
  now: number = Date.now(),
): TutkintoTila {
  if (typeof voimassaoloLoppuu === "number" && voimassaoloLoppuu < now) return "vanhentunut";
  return "aktiivinen";
}

// -----------------------------------------------------------------------------
// Detailin rakentaminen datasta + valinnoista
// -----------------------------------------------------------------------------

interface DetailMeta {
  profiiliId: number | null;
  profiilinNimi: LocalizedString;
  diaarinumero: string | null;
  voimassaoloAlkaa: number | null;
  voimassaoloLoppuu: number | null;
  totsuId: string | null;
  totsuNimi: LocalizedString | null;
  hakuStatus: HakuStatus;
  hakuVirhe: string | null;
  haettuAt: string | null;
  totsuHaettuAt: string | null;
  perusteLahdePaivitettyAt: number | null;
  totsuLahdePaivitettyAt: number | null;
  lukittu: boolean;
}

/**
 * Rakenna UI:lle palautettava `ProfiiliDetail` karsitusta/raa'asta peruste- (ja
 * TOTSU-) datasta sekä talletetuista valinnoista. Osaamisalan `kaytossa` ratkeaa
 * annetusta valintakartasta: kun kartta on annettu, puuttuva koodi tarkoittaa
 * "ei käytössä"; kun karttaa ei ole (esikatselu), kaikki ovat käytössä.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function rakennaDetail(
  id: string,
  perusteData: unknown,
  totsuData: unknown,
  meta: DetailMeta,
  osaamisalaKaytossa: Map<string, boolean> | null,
  osaKaytossa: Map<string, boolean> | null,
  tutkintonimikeKaytossa: Map<string, boolean> | null = null,
): { detail: ProfiiliDetail; units: FlatUnit[] } {
  const details = buildTutkintoDetailsLocalizedFromData(perusteData, { totsuData });
  const osaamisalaNimet = new Map<string, LocalizedString>();
  for (const o of details.osaamisalat) osaamisalaNimet.set(o.koodiarvo, o.nimi);

  const osaamisalat: AdminOsaamisala[] = details.osaamisalat.map((o) => ({
    koodiArvo: o.koodiarvo,
    nimi: o.nimi,
    kaytossa: osaamisalaKaytossa ? (osaamisalaKaytossa.get(o.koodiarvo) ?? false) : true,
  }));

  const units = flattenUnits(details.rakenne);
  const ryhmat = ryhmittele(units, osaamisalaNimet, osaKaytossa);
  // Osan valinta on tallennettu koodin mukaan, joten valinnaisista valittu osa
  // näkyisi valittuna myös valitsemattoman osaamisalan pakollisissa.
  if (osaamisalaKaytossa) {
    for (const g of ryhmat) {
      if (g.pakollisuus !== "osaamisala_pakollinen" || !g.osaamisalaKoodi) continue;
      if (osaamisalaKaytossa.get(g.osaamisalaKoodi)) continue;
      for (const osa of g.osat) osa.kaytossa = false;
    }
  }

  const totsu = totsuKentat(totsuData);
  const totsuVoimaantulo = typeof totsu?.voimaantulo === "number" ? totsu.voimaantulo : null;
  const totsuVoimassaoloLoppuu =
    typeof totsu?.voimassaoloLoppuu === "number" ? totsu.voimassaoloLoppuu : null;
  const totsuOrganisaatio: LocalizedString | null =
    totsu?.koulutustoimija?.nimi && typeof totsu.koulutustoimija.nimi === "object"
      ? (totsu.koulutustoimija.nimi as LocalizedString)
      : null;

  const detail: ProfiiliDetail = {
    id,
    profiiliId: meta.profiiliId,
    profiilinNimi: meta.profiilinNimi,
    nimi: details.nimi,
    diaarinumero: meta.diaarinumero,
    koulutustyyppi: luokitteleKoulutustyyppi(perusteKentat(perusteData)?.koulutustyyppi),
    totsuId: meta.totsuId,
    totsuNimi: meta.totsuNimi,
    totsuOrganisaatio,
    totsuVoimaantulo,
    totsuVoimassaoloLoppuu,
    voimassaoloAlkaa: meta.voimassaoloAlkaa,
    voimassaoloLoppuu: meta.voimassaoloLoppuu,
    tila: classifyTila(meta.voimassaoloLoppuu),
    osaamisalat,
    tutkintonimikkeet: details.tutkintonimikkeet.map((t) => ({
      id: t.id,
      nimi: t.nimi,
      tutkintonimikeArvo: t.tutkintonimikeArvo,
      osaamisalaKoodi: t.osaamisalaKoodi,
      kaytossa: tutkintonimikeKaytossa
        ? (tutkintonimikeKaytossa.get(nimikeAvain(t.tutkintonimikeArvo, t.osaamisalaKoodi)) ??
          tutkintonimikeKaytossa.get(nimikeAvain(t.tutkintonimikeArvo, null)) ??
          false)
        : true,
    })),
    ryhmat,
    hakuStatus: meta.hakuStatus,
    hakuVirhe: meta.hakuVirhe,
    haettuAt: meta.haettuAt,
    totsuHaettuAt: meta.totsuHaettuAt,
    perusteLahdePaivitettyAt: meta.perusteLahdePaivitettyAt,
    totsuLahdePaivitettyAt: meta.totsuLahdePaivitettyAt,
    lukittu: meta.lukittu,
  };
  return { detail, units };
}

/**
 * Lue lista-/tallennusmetatiedot perusteen datasta. `koulutuskoodiArvo` luetaan
 * ensisijaisesti top-level-kentästä ja toissijaisesti `koulutukset[0]`-rivistä.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function lueMeta(perusteData: unknown): {
  nimiFi: string;
  diaarinumero: string | null;
  koulutuskoodiArvo: string | null;
  koulutustyyppi: Koulutustyyppi | null;
  voimassaoloAlkaa: number | null;
  voimassaoloLoppuu: number | null;
} {
  const peruste = perusteKentat(perusteData);
  const nimiFi = resolveLocalizedString(peruste?.nimi ?? {}, "fi");
  const koulutuskoodiArvo =
    typeof peruste?.koulutuskoodiArvo === "string"
      ? peruste.koulutuskoodiArvo
      : Array.isArray(peruste?.koulutukset) && peruste.koulutukset[0]?.koulutuskoodiArvo
        ? String(peruste.koulutukset[0].koulutuskoodiArvo)
        : null;
  return {
    nimiFi,
    diaarinumero: typeof peruste?.diaarinumero === "string" ? peruste.diaarinumero : null,
    koulutuskoodiArvo,
    koulutustyyppi: luokitteleKoulutustyyppi(peruste?.koulutustyyppi),
    voimassaoloAlkaa:
      typeof peruste?.voimassaoloAlkaa === "number" ? peruste.voimassaoloAlkaa : null,
    voimassaoloLoppuu:
      typeof peruste?.voimassaoloLoppuu === "number" ? peruste.voimassaoloLoppuu : null,
  };
}

/**
 * Lue OPH:n oma lähdeversioleima. Ensisijainen signaali on julkaistun version
 * aikaleima; `muokattu` toimii fallbackina rajapinnoille, joilta julkaisu puuttuu.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function lueOphLahdePaivitettyAt(raw: unknown): number | null {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const julkaistu = obj.viimeisinJulkaisuAika;
  if (typeof julkaistu === "number" && Number.isFinite(julkaistu)) return Math.trunc(julkaistu);
  const muokattu = obj.muokattu;
  if (typeof muokattu === "number" && Number.isFinite(muokattu)) return Math.trunc(muokattu);
  return null;
}

export function rakennaPaivitysTarkistus(
  paikallinenLahdePaivitettyAt: number | null,
  uusinLahdePaivitettyAt: number | null,
  tarkistettuAt: string,
  virhe: string | null = null,
): LahdePaivitysTarkistus {
  return {
    paikallinenLahdePaivitettyAt,
    uusinLahdePaivitettyAt,
    paivitysSaatavilla:
      uusinLahdePaivitettyAt == null
        ? null
        : paikallinenLahdePaivitettyAt == null ||
          uusinLahdePaivitettyAt > paikallinenLahdePaivitettyAt,
    tarkistettuAt,
    virhe,
  };
}

function HakuStatusVarmista(value: string | null): HakuStatus {
  return value === "ok" || value === "error" ? value : "never";
}

/**
 * Komposiittiavain tutkintonimikkeelle: `"<osaamisalaKoodi>:<tutkintonimikeArvo>"`.
 * `null`/`""` osaamisala = litteä nimike.
 */
function nimikeAvain(tutkintonimikeArvo: string, osaamisalaKoodi: string | null): string {
  return `${osaamisalaKoodi ?? ""}:${tutkintonimikeArvo}`;
}

/** Varmista talletettu koulutustyyppi-arvo enumiksi; tuntematon/null -> null. */
function koulutustyyppiTaiNull(value: string | null): Koulutustyyppi | null {
  return value === "perustutkinto" ||
    value === "ammattitutkinto" ||
    value === "erikoisammattitutkinto"
    ? value
    : null;
}

/** Resolvoi TOTSUn lokalisoitu nimi karsitusta totsu-datasta. */
function totsuNimiFromData(totsuData: unknown): LocalizedString | null {
  const totsu = totsuKentat(totsuData);
  return totsu?.nimi ? (totsu.nimi as LocalizedString) : null;
}

// -----------------------------------------------------------------------------
// Julkinen API — tutkintotaso
// -----------------------------------------------------------------------------

/** Palauta konfiguraatioon jo lisättyjen perusteiden id:t (katalogin merkintä). */
export async function haeKonfiguraatioIdt(): Promise<Set<string>> {
  const db = database();
  // Vain aktiiviset: pehmeästi poistettu tutkinto näkyy katalogissa lisättävänä.
  const rows = await db
    .select({ id: tutkintokonfiguraatio.id })
    .from(tutkintokonfiguraatio)
    .where(isNull(tutkintokonfiguraatio.poistettuAt));
  return new Set(rows.map((r) => r.id));
}

/** Lista pääkäyttäjän hallintanäkymälle: tutkinnot ja niiden profiilit. */
export async function listaaTutkinnot(): Promise<AdminTutkintoListItem[]> {
  const db = database();
  const [perusteet, profiilit, osaamisalat, osat, nimikkeet] = await Promise.all([
    db.select().from(tutkintokonfiguraatio).where(isNull(tutkintokonfiguraatio.poistettuAt)),
    db.select().from(tutkintoprofiili).where(isNull(tutkintoprofiili.poistettuAt)),
    db
      .select({
        profiiliId: tutkintoprofiiliOsaamisalat.profiiliId,
        kaytossa: tutkintoprofiiliOsaamisalat.kaytossa,
      })
      .from(tutkintoprofiiliOsaamisalat),
    db
      .select({
        profiiliId: tutkintoprofiiliTutkinnonOsat.profiiliId,
        kaytossa: tutkintoprofiiliTutkinnonOsat.kaytossa,
      })
      .from(tutkintoprofiiliTutkinnonOsat),
    db
      .select({
        profiiliId: tutkintoprofiiliTutkintonimikkeet.profiiliId,
        kaytossa: tutkintoprofiiliTutkintonimikkeet.kaytossa,
      })
      .from(tutkintoprofiiliTutkintonimikkeet),
  ]);

  const profiiliItem = (p: (typeof profiilit)[number]): AdminProfiiliListItem => {
    const oas = osaamisalat.filter((o) => o.profiiliId === p.id);
    const os = osat.filter((o) => o.profiiliId === p.id);
    const nim = nimikkeet.filter((n) => n.profiiliId === p.id);
    return {
      profiiliId: p.id,
      nimi: (p.nimi as LocalizedString) ?? {},
      jarjestys: p.jarjestys ?? 0,
      osaamisalatKaytossa: oas.filter((o) => o.kaytossa).length,
      osaamisalatYhteensa: oas.length,
      tutkintonimikkeetKaytossa: nim.filter((n) => n.kaytossa).length,
      tutkintonimikkeetYhteensa: nim.length,
      osatKaytossa: os.filter((o) => o.kaytossa).length,
      osatYhteensa: os.length,
    };
  };

  return perusteet
    .map((p): AdminTutkintoListItem => {
      const perusteenNimi = perusteKentat(p.tutkintoData)?.nimi;
      const nimi: LocalizedString = perusteenNimi
        ? perusteenNimi
        : p.nimiFi
          ? { fi: p.nimiFi }
          : {};
      const profiilitForTutkinto = profiilit
        .filter((pr) => pr.tutkintoId === p.id)
        .map(profiiliItem)
        // Pääkäyttäjän asettama järjestys; tasapelin ratkaisee id (luontijärjestys).
        .sort((a, b) => a.jarjestys - b.jarjestys || a.profiiliId - b.profiiliId);
      return {
        id: p.id,
        nimi,
        diaarinumero: p.diaarinumero,
        koulutustyyppi: koulutustyyppiTaiNull(p.koulutustyyppi),
        voimassaoloAlkaa: p.voimassaoloAlkaa,
        voimassaoloLoppuu: p.voimassaoloLoppuu,
        tila: classifyTila(p.voimassaoloLoppuu),
        haettuAt: p.haettuAt ? p.haettuAt.toISOString() : null,
        perusteLahdePaivitettyAt: p.perusteLahdePaivitettyAt,
        hakuStatus: HakuStatusVarmista(p.hakuStatus),
        hakuVirhe: p.hakuVirhe,
        totsuId: p.totsuId,
        totsuNimi: totsuNimiFromData(p.totsuData),
        totsuHaettuAt: p.totsuHaettuAt ? p.totsuHaettuAt.toISOString() : null,
        totsuLahdePaivitettyAt: p.totsuLahdePaivitettyAt,
        profiilit: profiilitForTutkinto,
      };
    })
    .sort((a, b) =>
      resolveLocalizedString(a.nimi, "fi").localeCompare(
        resolveLocalizedString(b.nimi, "fi"),
        "fi",
      ),
    );
}

// -----------------------------------------------------------------------------
// Julkinen API — profiilitaso
// -----------------------------------------------------------------------------

/** Hae yhden profiilin täydet tiedot DB:stä (muokkausta varten). */
export async function haeProfiiliDetail(profiiliId: number): Promise<ProfiiliDetail | null> {
  const db = database();
  const profRows = await db
    .select()
    .from(tutkintoprofiili)
    .where(eq(tutkintoprofiili.id, profiiliId))
    .limit(1);
  const prof = profRows[0];
  if (!prof) return null;

  const tutkintoRows = await db
    .select()
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, prof.tutkintoId))
    .limit(1);
  const tutkinto = tutkintoRows[0];
  if (!tutkinto) return null;

  // TOTSU on tutkinnon (perusteen) tasolla, jaettu kaikkien profiilien kesken.
  const totsuData = tutkinto.totsuData ?? null;
  const totsuNimi = totsuNimiFromData(totsuData);

  if (!tutkinto.tutkintoData) {
    const totsu = totsuKentat(totsuData);
    // Perustetta ei ole vielä haettu onnistuneesti — palauta minimitiedot.
    return {
      id: tutkinto.id,
      profiiliId: prof.id,
      profiilinNimi: (prof.nimi as LocalizedString) ?? {},
      nimi: tutkinto.nimiFi ? { fi: tutkinto.nimiFi } : {},
      diaarinumero: tutkinto.diaarinumero,
      koulutustyyppi: koulutustyyppiTaiNull(tutkinto.koulutustyyppi),
      totsuId: tutkinto.totsuId,
      totsuNimi,
      totsuOrganisaatio: totsu?.koulutustoimija?.nimi
        ? (totsu.koulutustoimija.nimi as LocalizedString)
        : null,
      totsuVoimaantulo: typeof totsu?.voimaantulo === "number" ? totsu.voimaantulo : null,
      totsuVoimassaoloLoppuu:
        typeof totsu?.voimassaoloLoppuu === "number" ? totsu.voimassaoloLoppuu : null,
      voimassaoloAlkaa: tutkinto.voimassaoloAlkaa,
      voimassaoloLoppuu: tutkinto.voimassaoloLoppuu,
      tila: classifyTila(tutkinto.voimassaoloLoppuu),
      osaamisalat: [],
      tutkintonimikkeet: [],
      ryhmat: [],
      hakuStatus: HakuStatusVarmista(tutkinto.hakuStatus),
      hakuVirhe: tutkinto.hakuVirhe,
      haettuAt: tutkinto.haettuAt ? tutkinto.haettuAt.toISOString() : null,
      totsuHaettuAt: tutkinto.totsuHaettuAt ? tutkinto.totsuHaettuAt.toISOString() : null,
      perusteLahdePaivitettyAt: tutkinto.perusteLahdePaivitettyAt,
      totsuLahdePaivitettyAt: tutkinto.totsuLahdePaivitettyAt,
      lukittu: true,
    };
  }

  const [osaamisalaRows, osaRows, nimikeRows] = await Promise.all([
    db
      .select({
        koodiArvo: tutkintoprofiiliOsaamisalat.koodiArvo,
        kaytossa: tutkintoprofiiliOsaamisalat.kaytossa,
      })
      .from(tutkintoprofiiliOsaamisalat)
      .where(eq(tutkintoprofiiliOsaamisalat.profiiliId, profiiliId)),
    db
      .select({
        koodiArvo: tutkintoprofiiliTutkinnonOsat.koodiArvo,
        kaytossa: tutkintoprofiiliTutkinnonOsat.kaytossa,
      })
      .from(tutkintoprofiiliTutkinnonOsat)
      .where(eq(tutkintoprofiiliTutkinnonOsat.profiiliId, profiiliId)),
    db
      .select({
        tutkintonimikeArvo: tutkintoprofiiliTutkintonimikkeet.tutkintonimikeArvo,
        osaamisalaKoodiarvo: tutkintoprofiiliTutkintonimikkeet.osaamisalaKoodiarvo,
        kaytossa: tutkintoprofiiliTutkintonimikkeet.kaytossa,
      })
      .from(tutkintoprofiiliTutkintonimikkeet)
      .where(eq(tutkintoprofiiliTutkintonimikkeet.profiiliId, profiiliId)),
  ]);

  const osaamisalaKaytossa = new Map(osaamisalaRows.map((o) => [o.koodiArvo, o.kaytossa]));
  const osaKaytossa = new Map(osaRows.map((o) => [o.koodiArvo, o.kaytossa]));
  const tutkintonimikeKaytossa = new Map(
    nimikeRows.map((n) => [
      nimikeAvain(
        n.tutkintonimikeArvo,
        n.osaamisalaKoodiarvo === "" ? null : n.osaamisalaKoodiarvo,
      ),
      n.kaytossa,
    ]),
  );

  const { detail } = rakennaDetail(
    tutkinto.id,
    tutkinto.tutkintoData,
    totsuData,
    {
      profiiliId: prof.id,
      profiilinNimi: (prof.nimi as LocalizedString) ?? {},
      diaarinumero: tutkinto.diaarinumero,
      voimassaoloAlkaa: tutkinto.voimassaoloAlkaa,
      voimassaoloLoppuu: tutkinto.voimassaoloLoppuu,
      totsuId: tutkinto.totsuId,
      totsuNimi,
      hakuStatus: HakuStatusVarmista(tutkinto.hakuStatus),
      hakuVirhe: tutkinto.hakuVirhe,
      haettuAt: tutkinto.haettuAt ? tutkinto.haettuAt.toISOString() : null,
      totsuHaettuAt: tutkinto.totsuHaettuAt ? tutkinto.totsuHaettuAt.toISOString() : null,
      perusteLahdePaivitettyAt: tutkinto.perusteLahdePaivitettyAt,
      totsuLahdePaivitettyAt: tutkinto.totsuLahdePaivitettyAt,
      lukittu: true,
    },
    osaamisalaKaytossa,
    osaKaytossa,
    tutkintonimikeKaytossa,
  );
  return detail;
}

/**
 * Rakenna profiilin pohja (esikatselu) tutkinnon TALLENNETUSTA datasta uuden
 * profiilin luontia varten: kaikki osaamisalat/osat/nimikkeet oletuksena
 * käytössä, `profiiliId` on `null`. Käyttää tutkinnon jaettua peruste-/TOTSU-
 * dataa (ei hae ePerusteetista uudelleen), jotta luotava profiili nojaa
 * lukittuun tutkintodataan.
 */
export async function haeTutkintoPohja(tutkintoId: string): Promise<ProfiiliDetail | null> {
  const db = database();
  const rows = await db
    .select()
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, tutkintoId))
    .limit(1);
  const tutkinto = rows[0];
  if (!tutkinto?.tutkintoData) return null;

  const totsuData = tutkinto.totsuData ?? null;
  const { detail } = rakennaDetail(
    tutkinto.id,
    tutkinto.tutkintoData,
    totsuData,
    {
      profiiliId: null,
      profiilinNimi: {},
      diaarinumero: tutkinto.diaarinumero,
      voimassaoloAlkaa: tutkinto.voimassaoloAlkaa,
      voimassaoloLoppuu: tutkinto.voimassaoloLoppuu,
      totsuId: tutkinto.totsuId,
      totsuNimi: totsuNimiFromData(totsuData),
      hakuStatus: HakuStatusVarmista(tutkinto.hakuStatus),
      hakuVirhe: tutkinto.hakuVirhe,
      haettuAt: tutkinto.haettuAt ? tutkinto.haettuAt.toISOString() : null,
      totsuHaettuAt: tutkinto.totsuHaettuAt ? tutkinto.totsuHaettuAt.toISOString() : null,
      perusteLahdePaivitettyAt: tutkinto.perusteLahdePaivitettyAt,
      totsuLahdePaivitettyAt: tutkinto.totsuLahdePaivitettyAt,
      lukittu: false,
    },
    null,
    null,
  );
  return detail;
}

/**
 * Esikatsele peruste (ja valinnainen TOTSU) ePerusteetista ilman tallennusta.
 * Käytetään lisäys-/kloonaus-wizardissa: kaikki osaamisalat/osat oletuksena
 * käytössä, `profiiliId` on `null` (ei vielä tallennettu).
 */
export async function esikatseleEperusteet(
  id: string,
  totsuId: string | null,
): Promise<ProfiiliDetail> {
  const perusteRaw = await haePerusteRaw(id);
  const perusteLahdePaivitettyAt = lueOphLahdePaivitettyAt(perusteRaw);
  const perusteData = trimPerusteData(perusteRaw);
  let totsuData: unknown = null;
  let totsuNimi: LocalizedString | null = null;
  let totsuLahdePaivitettyAt: number | null = null;
  if (totsuId) {
    const totsuRaw = await haeTotsuRaw(totsuId);
    totsuLahdePaivitettyAt = lueOphLahdePaivitettyAt(totsuRaw);
    totsuData = trimTotsuData(totsuRaw);
    totsuNimi = totsuNimiFromData(totsuData);
  }
  const meta = lueMeta(perusteData);
  const { detail } = rakennaDetail(
    id,
    perusteData,
    totsuData,
    {
      profiiliId: null,
      profiilinNimi: {},
      diaarinumero: meta.diaarinumero,
      voimassaoloAlkaa: meta.voimassaoloAlkaa,
      voimassaoloLoppuu: meta.voimassaoloLoppuu,
      totsuId,
      totsuNimi,
      hakuStatus: "ok",
      hakuVirhe: null,
      haettuAt: new Date().toISOString(),
      totsuHaettuAt: totsuId ? new Date().toISOString() : null,
      perusteLahdePaivitettyAt,
      totsuLahdePaivitettyAt,
      lukittu: false,
    },
    null,
    null,
  );
  return detail;
}

/**
 * Luo uusi tutkinto (peruste + valinnainen TOTSU). Hakee ja karsii peruste- ja
 * TOTSU-aineiston ePerusteetista ja tallentaa ne tutkinnon (perusteen) tasolle
 * jaettavaksi kaikille profiileille. Peruste ja TOTSU ovat tutkinnon tasolla
 * eikä niitä voi enää vaihtaa luonnin jälkeen — vain ePerusteet-päivitys muuttaa
 * dataa. Profiilit lisätään tutkinnolle erikseen `tallennaProfiili`-kutsulla.
 *
 * Jo lisätyn (aktiivisen) tutkinnon uudelleenluonti heittää virheen; pehmeästi
 * poistettu tutkinto aktivoidaan ja sen data päivitetään.
 */
export async function luoTutkinto(
  perusteId: string,
  totsuId: string | null,
  user: RequestUser | null,
): Promise<string> {
  const db = database();
  const existingRows = await db
    .select({ id: tutkintokonfiguraatio.id, poistettuAt: tutkintokonfiguraatio.poistettuAt })
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, perusteId))
    .limit(1);
  const existing = existingRows[0];
  if (existing && !existing.poistettuAt) {
    throw new Error("Tutkinto on jo lisätty");
  }

  const perusteRaw = await haePerusteRaw(perusteId);
  const perusteLahdePaivitettyAt = lueOphLahdePaivitettyAt(perusteRaw);
  const perusteData = trimPerusteData(perusteRaw);
  const meta = lueMeta(perusteData);

  let totsuData: unknown = null;
  let totsuLahdePaivitettyAt: number | null = null;
  if (totsuId) {
    const totsuRaw = await haeTotsuRaw(totsuId);
    totsuLahdePaivitettyAt = lueOphLahdePaivitettyAt(totsuRaw);
    totsuData = trimTotsuData(totsuRaw);
  }

  const now = new Date();
  const values = {
    id: perusteId,
    diaarinumero: meta.diaarinumero,
    koulutuskoodiArvo: meta.koulutuskoodiArvo,
    koulutustyyppi: meta.koulutustyyppi,
    nimiFi: meta.nimiFi,
    voimassaoloAlkaa: meta.voimassaoloAlkaa,
    voimassaoloLoppuu: meta.voimassaoloLoppuu,
    tutkintoData: perusteData,
    haettuAt: now,
    perusteLahdePaivitettyAt,
    totsuId,
    totsuData,
    totsuHaettuAt: totsuId ? now : null,
    totsuLahdePaivitettyAt,
    hakuStatus: "ok" as const,
    hakuVirhe: null,
    paivitettyAt: now,
    paivittajaAimoUserId: user?.aimoUserId ?? null,
    poistettuAt: null,
    poistajaAimoUserId: null,
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(tutkintokonfiguraatio)
      .values(values)
      .onConflictDoUpdate({ target: tutkintokonfiguraatio.id, set: values });
    const totsuOsa = totsuId ? `, TOTSU ${totsuId}` : "";
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: perusteId,
      vanhaArvo: existing ? { poistettu: true } : null,
      uusiArvo: { perusteId, totsuId },
      kuvaus: `Lisätty tutkinto ${perusteId}${meta.nimiFi ? ` (${meta.nimiFi})` : ""}${totsuOsa}`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  logger.info(`Tutkinto luotu: ${perusteId}${totsuId ? ` (TOTSU ${totsuId})` : ""}`);
  return perusteId;
}

/** Kirjoita profiilin lapsirivit (osaamisalat/osat/nimikkeet) valintojen mukaan. */
async function kirjoitaProfiilinLapsirivit(
  tx: Transaktio,
  profiiliId: number,
  perusteData: unknown,
  totsuData: unknown,
  valinnat: {
    osaamisalaKoodit: Set<string>;
    kaytossaOsaKoodit: Set<string>;
    valitutNimikkeet: Set<string>;
  },
): Promise<void> {
  const details = buildTutkintoDetailsLocalizedFromData(perusteData, { totsuData });
  const units = uniqueUnitsByKoodi(flattenUnits(details.rakenne));

  await tx
    .delete(tutkintoprofiiliOsaamisalat)
    .where(eq(tutkintoprofiiliOsaamisalat.profiiliId, profiiliId));
  await tx
    .delete(tutkintoprofiiliTutkinnonOsat)
    .where(eq(tutkintoprofiiliTutkinnonOsat.profiiliId, profiiliId));
  await tx
    .delete(tutkintoprofiiliTutkintonimikkeet)
    .where(eq(tutkintoprofiiliTutkintonimikkeet.profiiliId, profiiliId));

  if (details.osaamisalat.length > 0) {
    await tx.insert(tutkintoprofiiliOsaamisalat).values(
      details.osaamisalat.map((o) => ({
        profiiliId,
        koodiArvo: o.koodiarvo,
        nimiFi: resolveLocalizedString(o.nimi, "fi") || null,
        kaytossa: valinnat.osaamisalaKoodit.has(o.koodiarvo),
      })),
    );
  }
  if (units.length > 0) {
    await tx.insert(tutkintoprofiiliTutkinnonOsat).values(
      units.map((u) => ({
        profiiliId,
        koodiArvo: u.koodiArvo,
        nimiFi: resolveLocalizedString(u.nimi, "fi") || null,
        pakollisuus: u.pakollisuus,
        osaamisalaKoodiarvo: u.osaamisalaKoodi,
        kaytossa: valinnat.kaytossaOsaKoodit.has(u.koodiArvo),
      })),
    );
  }
  if (details.tutkintonimikkeet.length > 0) {
    await tx.insert(tutkintoprofiiliTutkintonimikkeet).values(
      uniqueNimikkeetByPari(details.tutkintonimikkeet).map((t) => ({
        profiiliId,
        tutkintonimikeArvo: t.tutkintonimikeArvo,
        osaamisalaKoodiarvo: t.osaamisalaKoodi ?? "",
        nimiFi: resolveLocalizedString(t.nimi, "fi") || null,
        kaytossa: valinnat.valitutNimikkeet.has(
          nimikeAvain(t.tutkintonimikeArvo, t.osaamisalaKoodi),
        ),
      })),
    );
  }
}

/**
 * Rajaa profiilin nimen jokaisen kielikohtaisen arvon enintään
 * {@link MAX_PROFIILI_NIMI_PITUUS} merkkiin ja jättää tyhjät kielet kokonaan
 * pois. Puolustava viimeinen suoja DB:n suuntaan; REST-kerros torjuu liian
 * pitkät ja tyhjät nimet jo {@link ProfiilinNimi}lla. Tyhjiä arvoja ei
 * tallenneta, jotta kääntämätön kieli putoaa lukuvaiheessa suomeen.
 */
export function rajaaProfiilinNimi(nimi: LocalizedString): LocalizedString {
  const out: LocalizedString = {};
  for (const kieli of ["fi", "sv", "en"] as const) {
    const arvo = nimi[kieli];
    if (typeof arvo !== "string") continue;
    const rajattu = arvo.trim().slice(0, MAX_PROFIILI_NIMI_PITUUS).trim();
    if (rajattu !== "") out[kieli] = rajattu;
  }
  return out;
}

/**
 * Seuraava vapaa järjestysnumero tutkinnon profiileille: suurin nykyinen + 1
 * (huomioiden myös pehmeästi poistetut, jotta arvot eivät törmää jos profiili
 * palautetaan). Uusi/kloonattu profiili sijoittuu näin listan loppuun.
 */
async function seuraavaJarjestys(tx: Transaktio, tutkintoId: string): Promise<number> {
  const rows = await tx
    .select({ max: max(tutkintoprofiili.jarjestys) })
    .from(tutkintoprofiili)
    .where(eq(tutkintoprofiili.tutkintoId, tutkintoId));
  const nykyinen = rows[0]?.max;
  return typeof nykyinen === "number" ? nykyinen + 1 : 0;
}

/**
 * Luo tai päivitä profiili. Profiili kuuluu jo olemassa olevan tutkinnon
 * (perusteen) alle; peruste ja TOTSU tulevat tutkinnon tasolta (jaettu data).
 * Profiili sisältää vain nimen ja osaamisala-/osa-/nimikevalinnat. Kirjoittaa
 * lapsirivit valintojen mukaan, auditin ja mitätöi välimuistin.
 */
export async function tallennaProfiili(
  save: ProfiiliSave,
  user: RequestUser | null,
): Promise<ProfiiliDetail> {
  const db = database();

  // Puolustava raja DB:n (jsonb) suuntaan: REST validoi jo {@link ProfiilinNimi},
  // mutta varmistetaan vielä ettei kohtuuttoman pitkä nimi päädy tietokantaan.
  const profiilinNimi = rajaaProfiilinNimi(save.profiilinNimi);

  const kaytossaKoodit = new Set(save.kaytossaOsaKoodit.map(String));
  const valitutOsaamisalat = new Set(save.osaamisalaKoodit.map(String));
  const valitutNimikkeet = new Set(
    (save.tutkintonimikkeet ?? []).map((t) => nimikeAvain(t.tutkintonimikeArvo, t.osaamisalaKoodi)),
  );

  // Peruste ja TOTSU ovat tutkinnon (perusteen) tasolla; luetaan jaettu data.
  const tutkintoRows = await db
    .select()
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, save.id))
    .limit(1);
  const tutkinto = tutkintoRows[0];
  if (!tutkinto?.tutkintoData) {
    throw new Error("Tutkintoa ei ole luotu tai sen peruste-dataa ei ole haettu");
  }
  const perusteData = tutkinto.tutkintoData;
  const totsuData = tutkinto.totsuData ?? null;

  const onLuonti = save.profiiliId == null;
  let profiiliId = save.profiiliId ?? 0;

  await db.transaction(async (tx) => {
    if (onLuonti) {
      const inserted = await tx
        .insert(tutkintoprofiili)
        .values({
          tutkintoId: save.id,
          nimi: profiilinNimi,
          // Uusi profiili listan loppuun (suurin järjestysnumero + 1).
          jarjestys: await seuraavaJarjestys(tx, save.id),
          paivittajaAimoUserId: user?.aimoUserId ?? null,
        })
        .returning({ id: tutkintoprofiili.id });
      profiiliId = inserted[0].id;
    } else {
      await tx
        .update(tutkintoprofiili)
        .set({
          nimi: profiilinNimi,
          paivitettyAt: new Date(),
          paivittajaAimoUserId: user?.aimoUserId ?? null,
          // Tallennus aktivoi mahdollisesti pehmeästi poistetun profiilin.
          poistettuAt: null,
          poistajaAimoUserId: null,
        })
        .where(eq(tutkintoprofiili.id, profiiliId));
    }

    await kirjoitaProfiilinLapsirivit(tx, profiiliId, perusteData, totsuData, {
      osaamisalaKoodit: valitutOsaamisalat,
      kaytossaOsaKoodit: kaytossaKoodit,
      valitutNimikkeet,
    });

    const meta = lueMeta(perusteData);
    const nimiOsa = meta.nimiFi ? ` (${meta.nimiFi})` : "";
    const profiilinNimiFi = resolveLocalizedString(profiilinNimi, "fi");
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: save.id,
      vanhaArvo: onLuonti ? null : { profiiliId },
      uusiArvo: {
        profiiliId,
        profiilinNimi,
        osaamisalaKoodit: save.osaamisalaKoodit,
        kaytossaOsaKoodit: save.kaytossaOsaKoodit,
      },
      kuvaus: `${onLuonti ? "Lisätty" : "Muokattu"} profiili${profiilinNimiFi ? ` "${profiilinNimiFi}"` : ""} tutkinnolle ${save.id}${nimiOsa}`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  const detail = await haeProfiiliDetail(profiiliId);
  if (!detail) throw new Error("Tallennettua profiilia ei löytynyt");
  return detail;
}

/**
 * Kloonaa olemassa oleva profiili saman tutkinnon alle uudeksi profiiliksi.
 * Kopioi nimen (+ " (kopio)") ja kaikki osaamisala-/osa-/nimikevalinnat. TOTSU
 * on tutkinnon tasolla ja jaettu sellaisenaan. Ei hae lähdettä uudelleen.
 */
export async function kloonaaProfiili(
  profiiliId: number,
  user: RequestUser | null,
): Promise<ProfiiliDetail | null> {
  const db = database();
  const profRows = await db
    .select()
    .from(tutkintoprofiili)
    .where(eq(tutkintoprofiili.id, profiiliId))
    .limit(1);
  const lahde = profRows[0];
  if (!lahde) return null;

  const [osaamisalaRows, osaRows, nimikeRows] = await Promise.all([
    db
      .select()
      .from(tutkintoprofiiliOsaamisalat)
      .where(eq(tutkintoprofiiliOsaamisalat.profiiliId, profiiliId)),
    db
      .select()
      .from(tutkintoprofiiliTutkinnonOsat)
      .where(eq(tutkintoprofiiliTutkinnonOsat.profiiliId, profiiliId)),
    db
      .select()
      .from(tutkintoprofiiliTutkintonimikkeet)
      .where(eq(tutkintoprofiiliTutkintonimikkeet.profiiliId, profiiliId)),
  ]);

  const lahdeNimi = (lahde.nimi as LocalizedString) ?? {};
  const kopioNimi = rajaaProfiilinNimi({
    fi: lahdeNimi.fi ? `${lahdeNimi.fi} (kopio)` : undefined,
    sv: lahdeNimi.sv ? `${lahdeNimi.sv} (kopia)` : undefined,
    en: lahdeNimi.en ? `${lahdeNimi.en} (copy)` : undefined,
  });

  let uusiId = 0;
  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(tutkintoprofiili)
      .values({
        tutkintoId: lahde.tutkintoId,
        nimi: kopioNimi,
        // Klooni listan loppuun (suurin järjestysnumero + 1).
        jarjestys: await seuraavaJarjestys(tx, lahde.tutkintoId),
        paivittajaAimoUserId: user?.aimoUserId ?? null,
      })
      .returning({ id: tutkintoprofiili.id });
    uusiId = inserted[0].id;

    if (osaamisalaRows.length > 0) {
      await tx.insert(tutkintoprofiiliOsaamisalat).values(
        osaamisalaRows.map((o) => ({
          profiiliId: uusiId,
          koodiArvo: o.koodiArvo,
          nimiFi: o.nimiFi,
          kaytossa: o.kaytossa,
        })),
      );
    }
    if (osaRows.length > 0) {
      await tx.insert(tutkintoprofiiliTutkinnonOsat).values(
        osaRows.map((o) => ({
          profiiliId: uusiId,
          koodiArvo: o.koodiArvo,
          nimiFi: o.nimiFi,
          pakollisuus: o.pakollisuus,
          osaamisalaKoodiarvo: o.osaamisalaKoodiarvo,
          kaytossa: o.kaytossa,
        })),
      );
    }
    if (nimikeRows.length > 0) {
      await tx.insert(tutkintoprofiiliTutkintonimikkeet).values(
        nimikeRows.map((n) => ({
          profiiliId: uusiId,
          tutkintonimikeArvo: n.tutkintonimikeArvo,
          osaamisalaKoodiarvo: n.osaamisalaKoodiarvo,
          nimiFi: n.nimiFi,
          kaytossa: n.kaytossa,
        })),
      );
    }

    const kopioNimiFi = resolveLocalizedString(kopioNimi, "fi");
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: lahde.tutkintoId,
      vanhaArvo: { kloonattuProfiilista: profiiliId },
      uusiArvo: { profiiliId: uusiId, profiilinNimi: kopioNimi },
      kuvaus: `Kloonattu profiili${kopioNimiFi ? ` "${kopioNimiFi}"` : ""} (lähde ${profiiliId})`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  return haeProfiiliDetail(uusiId);
}

/**
 * Aseta tutkinnon profiilien keskinäinen järjestys. `jarjestys` = profiilien
 * id:t haluttuun näyttöjärjestykseen (ensimmäinen ylimmäs). Vain annetut,
 * tutkintoon kuuluvat aktiiviset profiilit huomioidaan; tuntemattomat/muiden
 * tutkintojen id:t ohitetaan. Järjestys heijastuu sekä admin- että
 * opiskelija-UI:hin. Palauttaa `false` jos tutkintoa ei löytynyt.
 */
export async function jarjestaProfiilit(
  save: ProfiiliJarjestysSave,
  user: RequestUser | null,
): Promise<boolean> {
  const db = database();

  const tutkintoRows = await db
    .select({
      id: tutkintokonfiguraatio.id,
      tutkintoData: tutkintokonfiguraatio.tutkintoData,
      nimiFi: tutkintokonfiguraatio.nimiFi,
    })
    .from(tutkintokonfiguraatio)
    .where(
      and(eq(tutkintokonfiguraatio.id, save.tutkintoId), isNull(tutkintokonfiguraatio.poistettuAt)),
    )
    .limit(1);
  if (tutkintoRows.length === 0) return false;

  // Tutkinnon nimi auditlokin kuvaukseen (pelkkä id ei kerro mistä on kyse).
  const tutkintoRow = tutkintoRows[0];
  const tutkintoRivinPeruste = perusteKentat(tutkintoRow.tutkintoData);
  const tutkintoNimi =
    (tutkintoRivinPeruste && resolveLocalizedString(tutkintoRivinPeruste.nimi ?? {}, "fi")) ||
    tutkintoRow.nimiFi ||
    save.tutkintoId;

  // Tutkinnon aktiiviset profiilit; vain näiden järjestystä saa muuttaa.
  const profiiliRows = await db
    .select({
      id: tutkintoprofiili.id,
      nimi: tutkintoprofiili.nimi,
      jarjestys: tutkintoprofiili.jarjestys,
    })
    .from(tutkintoprofiili)
    .where(
      and(eq(tutkintoprofiili.tutkintoId, save.tutkintoId), isNull(tutkintoprofiili.poistettuAt)),
    );
  const sallitut = new Set(profiiliRows.map((r) => r.id));

  // Profiilien nimet auditlokia varten (id → fi-nimi); pelkät id:t eivät kerro
  // muutoshistoriassa mitään.
  const nimiById = new Map<number, string>();
  for (const r of profiiliRows) {
    const nimi = resolveLocalizedString((r.nimi as LocalizedString) ?? {}, "fi");
    nimiById.set(r.id, nimi || `#${r.id}`);
  }

  // Suodata pyydetty järjestys sallittuihin ja lisää loppuun mahdolliset
  // puuttuvat (esim. samanaikaisesti luotu profiili), jotta yksikään ei jää
  // ilman järjestysnumeroa.
  const jarjestetyt = save.jarjestys.filter((id) => sallitut.has(id));
  for (const id of sallitut) if (!jarjestetyt.includes(id)) jarjestetyt.push(id);

  // Aiempi järjestys (nykyinen jarjestys-arvo, tasapeli id:llä) nimineen, jotta
  // muutoshistoriassa näkyy luettava ennen/jälkeen-vertailu.
  const aiemminJarjestyksessa = [...profiiliRows]
    .sort((a, b) => (a.jarjestys ?? 0) - (b.jarjestys ?? 0) || a.id - b.id)
    .map((r) => nimiById.get(r.id) ?? `#${r.id}`);
  const uudetNimet = jarjestetyt.map((id) => nimiById.get(id) ?? `#${id}`);

  await db.transaction(async (tx) => {
    for (let i = 0; i < jarjestetyt.length; i++) {
      await tx
        .update(tutkintoprofiili)
        .set({
          jarjestys: i,
          paivitettyAt: new Date(),
          paivittajaAimoUserId: user?.aimoUserId ?? null,
        })
        .where(eq(tutkintoprofiili.id, jarjestetyt[i]));
    }

    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: save.tutkintoId,
      vanhaArvo: { jarjestys: aiemminJarjestyksessa },
      uusiArvo: { jarjestys: uudetNimet },
      kuvaus: `Muutettu profiilien järjestys tutkinnolle "${tutkintoNimi}": ${uudetNimet.join(" → ")}`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  return true;
}

/**
 * Reconciloi yhden profiilin lapsirivit tuoreen peruste-/TOTSU-rakenteen mukaan
 * transaktiossa: säilyttää aiemmat `kaytossa`-valinnat avaimittain, uudet kohteet
 * tulevat oletuksena käyttöön ja poistuneet katoavat.
 */
async function reconciloiProfiilinLapsirivit(
  tx: Transaktio,
  profiiliId: number,
  details: ReturnType<typeof buildTutkintoDetailsLocalizedFromData>,
  units: FlatUnit[],
): Promise<void> {
  const [osaamisalaRows, osaRows, nimikeRows] = await Promise.all([
    tx
      .select({
        koodiArvo: tutkintoprofiiliOsaamisalat.koodiArvo,
        kaytossa: tutkintoprofiiliOsaamisalat.kaytossa,
      })
      .from(tutkintoprofiiliOsaamisalat)
      .where(eq(tutkintoprofiiliOsaamisalat.profiiliId, profiiliId)),
    tx
      .select({
        koodiArvo: tutkintoprofiiliTutkinnonOsat.koodiArvo,
        kaytossa: tutkintoprofiiliTutkinnonOsat.kaytossa,
      })
      .from(tutkintoprofiiliTutkinnonOsat)
      .where(eq(tutkintoprofiiliTutkinnonOsat.profiiliId, profiiliId)),
    tx
      .select({
        tutkintonimikeArvo: tutkintoprofiiliTutkintonimikkeet.tutkintonimikeArvo,
        osaamisalaKoodiarvo: tutkintoprofiiliTutkintonimikkeet.osaamisalaKoodiarvo,
        kaytossa: tutkintoprofiiliTutkintonimikkeet.kaytossa,
      })
      .from(tutkintoprofiiliTutkintonimikkeet)
      .where(eq(tutkintoprofiiliTutkintonimikkeet.profiiliId, profiiliId)),
  ]);
  const prevOsaamisala = new Map<string, boolean>(
    osaamisalaRows.map((o: { koodiArvo: string; kaytossa: boolean }) => [o.koodiArvo, o.kaytossa]),
  );
  const prevOsa = new Map<string, boolean>(
    osaRows.map((o: { koodiArvo: string; kaytossa: boolean }) => [o.koodiArvo, o.kaytossa]),
  );
  const prevNimike = new Map<string, boolean>(
    nimikeRows.map(
      (n: { tutkintonimikeArvo: string; osaamisalaKoodiarvo: string; kaytossa: boolean }) => [
        nimikeAvain(
          n.tutkintonimikeArvo,
          n.osaamisalaKoodiarvo === "" ? null : n.osaamisalaKoodiarvo,
        ),
        n.kaytossa,
      ],
    ),
  );

  await tx
    .delete(tutkintoprofiiliOsaamisalat)
    .where(eq(tutkintoprofiiliOsaamisalat.profiiliId, profiiliId));
  await tx
    .delete(tutkintoprofiiliTutkinnonOsat)
    .where(eq(tutkintoprofiiliTutkinnonOsat.profiiliId, profiiliId));
  await tx
    .delete(tutkintoprofiiliTutkintonimikkeet)
    .where(eq(tutkintoprofiiliTutkintonimikkeet.profiiliId, profiiliId));

  if (details.osaamisalat.length > 0) {
    await tx.insert(tutkintoprofiiliOsaamisalat).values(
      details.osaamisalat.map((o) => ({
        profiiliId,
        koodiArvo: o.koodiarvo,
        nimiFi: resolveLocalizedString(o.nimi, "fi") || null,
        kaytossa: prevOsaamisala.has(o.koodiarvo)
          ? (prevOsaamisala.get(o.koodiarvo) ?? true)
          : true,
      })),
    );
  }
  if (units.length > 0) {
    await tx.insert(tutkintoprofiiliTutkinnonOsat).values(
      uniqueUnitsByKoodi(units).map((u) => ({
        profiiliId,
        koodiArvo: u.koodiArvo,
        nimiFi: resolveLocalizedString(u.nimi, "fi") || null,
        pakollisuus: u.pakollisuus,
        osaamisalaKoodiarvo: u.osaamisalaKoodi,
        kaytossa: prevOsa.has(u.koodiArvo) ? (prevOsa.get(u.koodiArvo) ?? true) : true,
      })),
    );
  }
  if (details.tutkintonimikkeet.length > 0) {
    await tx.insert(tutkintoprofiiliTutkintonimikkeet).values(
      uniqueNimikkeetByPari(details.tutkintonimikkeet).map((t) => {
        const avain = nimikeAvain(t.tutkintonimikeArvo, t.osaamisalaKoodi);
        return {
          profiiliId,
          tutkintonimikeArvo: t.tutkintonimikeArvo,
          osaamisalaKoodiarvo: t.osaamisalaKoodi ?? "",
          nimiFi: resolveLocalizedString(t.nimi, "fi") || null,
          kaytossa: prevNimike.has(avain) ? (prevNimike.get(avain) ?? true) : true,
        };
      }),
    );
  }
}

/**
 * Päivitä tutkinnon (perusteen) jaettu data uudelleen ePerusteetista
 * lähdekohtaisesti. `peruste` päivittää jaetun tutkinto-datan; `totsu` päivittää
 * tutkinnon jaetun TOTSUn. Päivitys johtaa KAIKKIEN tutkinnon profiilien
 * lapsirivit uudelleen säilyttäen aiemmat valinnat (uudet kohteet käyttöön,
 * poistuneet katoavat). Palauttaa `true` onnistuessa, `false` jos tutkintoa ei
 * löydy, ja heittää virheen jos ePerusteet-haku epäonnistuu.
 */
export async function paivitaTutkinto(
  tutkintoId: string,
  kind: "peruste" | "totsu",
  user: RequestUser | null,
): Promise<boolean> {
  const db = database();
  const tutkintoRows = await db
    .select()
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, tutkintoId))
    .limit(1);
  const tutkinto = tutkintoRows[0];
  if (!tutkinto) return false;

  // TOTSU-päivitys ilman valittua toteuttamissuunnitelmaa: ei tehtävää.
  if (kind === "totsu" && !tutkinto.totsuId) return true;

  let perusteData: unknown = tutkinto.tutkintoData;
  let totsuData: unknown = tutkinto.totsuData ?? null;
  let perusteLahdePaivitettyAt: number | null = tutkinto.perusteLahdePaivitettyAt;
  let totsuLahdePaivitettyAt: number | null = tutkinto.totsuLahdePaivitettyAt;
  try {
    if (kind === "peruste") {
      const perusteRaw = await haePerusteRaw(tutkintoId);
      perusteLahdePaivitettyAt = lueOphLahdePaivitettyAt(perusteRaw);
      perusteData = trimPerusteData(perusteRaw);
    } else {
      const totsuRaw = await haeTotsuRaw(tutkinto.totsuId as string);
      totsuLahdePaivitettyAt = lueOphLahdePaivitettyAt(totsuRaw);
      totsuData = trimTotsuData(totsuRaw);
    }
  } catch (e) {
    const virhe = (e as Error)?.message ?? "Tuntematon virhe";
    await db
      .update(tutkintokonfiguraatio)
      .set({
        hakuStatus: "error",
        hakuVirhe: virhe,
        ...(kind === "peruste" ? { haettuAt: new Date() } : { totsuHaettuAt: new Date() }),
        paivitettyAt: new Date(),
      })
      .where(eq(tutkintokonfiguraatio.id, tutkintoId));
    resetTutkintoConfigCache();
    throw new Error(virhe);
  }

  if (!perusteData) return false;

  const details = buildTutkintoDetailsLocalizedFromData(perusteData, { totsuData });
  const units = flattenUnits(details.rakenne);
  const meta = lueMeta(perusteData);

  // Kaikki tutkinnon profiilit reconciloidaan tuoreeseen rakenteeseen.
  const profiilit = await db
    .select({ id: tutkintoprofiili.id })
    .from(tutkintoprofiili)
    .where(eq(tutkintoprofiili.tutkintoId, tutkintoId));

  await db.transaction(async (tx) => {
    if (kind === "peruste") {
      await tx
        .update(tutkintokonfiguraatio)
        .set({
          diaarinumero: meta.diaarinumero,
          koulutuskoodiArvo: meta.koulutuskoodiArvo,
          koulutustyyppi: meta.koulutustyyppi,
          nimiFi: meta.nimiFi,
          voimassaoloAlkaa: meta.voimassaoloAlkaa,
          voimassaoloLoppuu: meta.voimassaoloLoppuu,
          tutkintoData: perusteData,
          haettuAt: new Date(),
          perusteLahdePaivitettyAt,
          hakuStatus: "ok",
          hakuVirhe: null,
          paivitettyAt: new Date(),
          paivittajaAimoUserId: user?.aimoUserId ?? null,
        })
        .where(eq(tutkintokonfiguraatio.id, tutkintoId));
    } else {
      await tx
        .update(tutkintokonfiguraatio)
        .set({
          totsuData,
          totsuHaettuAt: new Date(),
          totsuLahdePaivitettyAt,
          hakuStatus: "ok",
          hakuVirhe: null,
          paivitettyAt: new Date(),
          paivittajaAimoUserId: user?.aimoUserId ?? null,
        })
        .where(eq(tutkintokonfiguraatio.id, tutkintoId));
    }

    for (const p of profiilit) {
      await reconciloiProfiilinLapsirivit(tx, p.id, details, units);
    }

    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: tutkintoId,
      vanhaArvo: null,
      uusiArvo: { paivitetty: kind },
      kuvaus: `Päivitetty tutkinnon ${tutkintoId} ${kind === "peruste" ? "peruste" : "TOTSU"} ePerusteetista (${profiilit.length} profiilia)`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  return true;
}

/** Lokalisoidun tutkintorakenteen osat, joita {@link rakennaPaivitysDiff} vertaa. */
export type PaivitysDiffSyote = {
  nimi: LocalizedString;
  osaamisalat: { koodiarvo: string; nimi: LocalizedString }[];
  rakenne: RakenneNodeLocalized | null;
  tutkintonimikkeet: {
    tutkintonimikeArvo: string;
    osaamisalaKoodi: string | null;
    nimi: LocalizedString;
  }[];
};

/** {@link rakennaPaivitysDiff}:n metatietovertailun syöte (esimuotoiltu fi-arvo). */
export type PaivitysDiffMeta = {
  vanhaDiaarinumero: string | null;
  uusiDiaarinumero: string | null;
  vanhaVoimassaoloLoppuu: string | null;
  uusiVoimassaoloLoppuu: string | null;
  vanhaTotsuNimi: string | null;
  uusiTotsuNimi: string | null;
  vanhaTotsuVoimassaoloLoppuu: string | null;
  uusiTotsuVoimassaoloLoppuu: string | null;
  /** `true` jos tutkinnolla on TOTSU; muutoin `totsuNimi`-muutosta ei lasketa. */
  totsuValittu: boolean;
  /** Perusteen lähdeversion aikaleimat (epoch ms): paikallinen → tuore. */
  vanhaPerusteLahdePaivitettyAt: number | null;
  uusiPerusteLahdePaivitettyAt: number | null;
  /** TOTSUn lähdeversion aikaleimat (epoch ms): paikallinen → tuore. */
  vanhaTotsuLahdePaivitettyAt: number | null;
  uusiTotsuLahdePaivitettyAt: number | null;
};

/**
 * Laske kahden lokalisoidun tutkintorakenteen välinen itemoitu diff: lisättävät/
 * poistuvat osaamisalat, tutkinnon osat (YTO-osat pois suljettuna — ne
 * räätälöidään wizardissa, ei tässä päivitysdiffissä) ja tutkintonimikkeet
 * sekä muuttuvat metatiedot. Puhdas funktio (ei
 * DB/verkko) testattavuuden vuoksi; {@link laskeTutkintoPaivitysDiff} kokoaa
 * syötteen ja kutsuu tätä.
 */
export function rakennaPaivitysDiff(
  tutkintoId: string,
  vanha: PaivitysDiffSyote,
  uusi: PaivitysDiffSyote,
  meta: PaivitysDiffMeta,
): TutkintoPaivitysDiff {
  const diffKohde = (
    vanhaRivit: { koodi: string; nimi: LocalizedString }[],
    uusiRivit: { koodi: string; nimi: LocalizedString }[],
  ): PaivitysDiffKohde => {
    const vanhaKoodit = new Set(vanhaRivit.map((r) => r.koodi));
    const uusiKoodit = new Set(uusiRivit.map((r) => r.koodi));
    return {
      lisatyt: uusiRivit
        .filter((r) => !vanhaKoodit.has(r.koodi))
        .map((r) => ({ koodi: r.koodi, nimi: r.nimi })),
      poistetut: vanhaRivit
        .filter((r) => !uusiKoodit.has(r.koodi))
        .map((r) => ({ koodi: r.koodi, nimi: r.nimi })),
    };
  };

  const osaamisalaRivit = (d: PaivitysDiffSyote) =>
    d.osaamisalat.map((o) => ({ koodi: o.koodiarvo, nimi: o.nimi }));
  // Perusteen osat (ei YTO eikä TOTSU): kuuluvat vasempaan (tutkinto) sarakkeeseen.
  // uniqueUnitsByKoodi: jaettu osaamisala-osa esiintyy litistyksessä useasti,
  // mutta diff vertaa koodiarvoittain.
  const perusteOsaRivit = (d: PaivitysDiffSyote) =>
    uniqueUnitsByKoodi(flattenUnits(d.rakenne).filter((u) => !u.onYto && !u.onTotsu)).map((u) => ({
      koodi: u.koodiArvo,
      nimi: u.nimi,
    }));
  // TOTSUn paikalliset osat: kuuluvat oikeaan (TOTSU) sarakkeeseen.
  const totsuOsaRivit = (d: PaivitysDiffSyote) =>
    uniqueUnitsByKoodi(flattenUnits(d.rakenne).filter((u) => u.onTotsu)).map((u) => ({
      koodi: u.koodiArvo,
      nimi: u.nimi,
    }));
  const nimikeRivit = (d: PaivitysDiffSyote) =>
    d.tutkintonimikkeet.map((t) => ({
      koodi: nimikeAvain(t.tutkintonimikeArvo, t.osaamisalaKoodi),
      nimi: t.nimi,
    }));

  const muutos = (ennen: string | null, jalkeen: string | null): PaivitysDiffMuutos | null =>
    (ennen ?? "") === (jalkeen ?? "") ? null : { ennen, jalkeen };

  const metatiedot = {
    nimi: muutos(
      resolveLocalizedString(vanha.nimi, "fi") || null,
      resolveLocalizedString(uusi.nimi, "fi") || null,
    ),
    diaarinumero: muutos(meta.vanhaDiaarinumero, meta.uusiDiaarinumero),
    voimassaoloLoppuu: muutos(meta.vanhaVoimassaoloLoppuu, meta.uusiVoimassaoloLoppuu),
  };

  const osaamisalat = diffKohde(osaamisalaRivit(vanha), osaamisalaRivit(uusi));
  const tutkinnonOsat = diffKohde(perusteOsaRivit(vanha), perusteOsaRivit(uusi));
  const tutkintonimikkeet = diffKohde(nimikeRivit(vanha), nimikeRivit(uusi));

  // TOTSUn muutokset omaan kenttäänsä (oikea sarake). `null` jos ei TOTSUa.
  const totsu: TutkintoPaivitysDiff["totsu"] = meta.totsuValittu
    ? {
        tutkinnonOsat: diffKohde(totsuOsaRivit(vanha), totsuOsaRivit(uusi)),
        nimi: muutos(meta.vanhaTotsuNimi, meta.uusiTotsuNimi),
        voimassaoloLoppuu: muutos(
          meta.vanhaTotsuVoimassaoloLoppuu,
          meta.uusiTotsuVoimassaoloLoppuu,
        ),
        aikaleimat: {
          vanha: meta.vanhaTotsuLahdePaivitettyAt,
          uusi: meta.uusiTotsuLahdePaivitettyAt,
        },
      }
    : null;

  const eiMuutoksia =
    osaamisalat.lisatyt.length === 0 &&
    osaamisalat.poistetut.length === 0 &&
    tutkinnonOsat.lisatyt.length === 0 &&
    tutkinnonOsat.poistetut.length === 0 &&
    tutkintonimikkeet.lisatyt.length === 0 &&
    tutkintonimikkeet.poistetut.length === 0 &&
    metatiedot.nimi == null &&
    metatiedot.diaarinumero == null &&
    metatiedot.voimassaoloLoppuu == null &&
    (totsu == null ||
      (totsu.tutkinnonOsat.lisatyt.length === 0 &&
        totsu.tutkinnonOsat.poistetut.length === 0 &&
        totsu.nimi == null &&
        totsu.voimassaoloLoppuu == null));

  return {
    id: tutkintoId,
    osaamisalat,
    tutkinnonOsat,
    tutkintonimikkeet,
    metatiedot,
    aikaleimat: {
      vanha: meta.vanhaPerusteLahdePaivitettyAt,
      uusi: meta.uusiPerusteLahdePaivitettyAt,
    },
    totsu,
    eiMuutoksia,
    virhe: null,
  };
}

/**
 * Laske ePerusteet-päivityksen itemoitu diff vertaamalla tutkinnon tallennettua
 * peruste-/TOTSU-dataa tuoreeseen ePerusteet-hakuun. Ei kirjoita tietokantaan.
 * Listaa lisättävät/poistuvat osaamisalat, tutkinnon osat ja tutkintonimikkeet
 * sekä muuttuvat metatiedot (nimi, diaarinumero, voimassaolo, TOTSUn nimi).
 */
export async function laskeTutkintoPaivitysDiff(
  tutkintoId: string,
): Promise<TutkintoPaivitysDiff | null> {
  const db = database();
  const rows = await db
    .select()
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, tutkintoId))
    .limit(1);
  const tutkinto = rows[0];
  if (!tutkinto) return null;

  const tyhjaKohde = (): PaivitysDiffKohde => ({ lisatyt: [], poistetut: [] });
  // Virhetilassa uusi lähdeleima ei ole tiedossa (haku epäonnistui) → null.
  const tyhjaDiff = (virhe: string | null): TutkintoPaivitysDiff => ({
    id: tutkintoId,
    osaamisalat: tyhjaKohde(),
    tutkinnonOsat: tyhjaKohde(),
    tutkintonimikkeet: tyhjaKohde(),
    metatiedot: { nimi: null, diaarinumero: null, voimassaoloLoppuu: null },
    aikaleimat: { vanha: tutkinto.perusteLahdePaivitettyAt, uusi: null },
    totsu: tutkinto.totsuId
      ? {
          tutkinnonOsat: tyhjaKohde(),
          nimi: null,
          voimassaoloLoppuu: null,
          aikaleimat: { vanha: tutkinto.totsuLahdePaivitettyAt, uusi: null },
        }
      : null,
    eiMuutoksia: virhe == null,
    virhe,
  });

  let uusiPerusteData: unknown;
  let uusiTotsuData: unknown = null;
  let uusiPerusteLahdePaivitettyAt: number | null = null;
  let uusiTotsuLahdePaivitettyAt: number | null = null;
  try {
    const perusteRaw = await haePerusteRaw(tutkintoId);
    uusiPerusteData = trimPerusteData(perusteRaw);
    uusiPerusteLahdePaivitettyAt = lueOphLahdePaivitettyAt(perusteRaw);
    if (tutkinto.totsuId) {
      const totsuRaw = await haeTotsuRaw(tutkinto.totsuId);
      uusiTotsuData = trimTotsuData(totsuRaw);
      uusiTotsuLahdePaivitettyAt = lueOphLahdePaivitettyAt(totsuRaw);
    }
  } catch (e) {
    return tyhjaDiff((e as Error)?.message ?? "Tuntematon virhe");
  }

  const vanha = buildTutkintoDetailsLocalizedFromData(tutkinto.tutkintoData ?? {}, {
    totsuData: tutkinto.totsuData ?? null,
  });
  const uusi = buildTutkintoDetailsLocalizedFromData(uusiPerusteData, { totsuData: uusiTotsuData });

  const lueDiaari = (v: unknown) => (typeof v === "string" ? v : null);
  const luePvm = (v: unknown) => (typeof v === "number" ? String(v) : null);

  return rakennaPaivitysDiff(tutkintoId, vanha, uusi, {
    vanhaDiaarinumero: lueDiaari(perusteKentat(tutkinto.tutkintoData)?.diaarinumero),
    uusiDiaarinumero: lueDiaari(perusteKentat(uusiPerusteData)?.diaarinumero),
    vanhaVoimassaoloLoppuu: luePvm(perusteKentat(tutkinto.tutkintoData)?.voimassaoloLoppuu),
    uusiVoimassaoloLoppuu: luePvm(perusteKentat(uusiPerusteData)?.voimassaoloLoppuu),
    vanhaTotsuNimi:
      resolveLocalizedString(totsuNimiFromData(tutkinto.totsuData) ?? {}, "fi") || null,
    uusiTotsuNimi: resolveLocalizedString(totsuNimiFromData(uusiTotsuData) ?? {}, "fi") || null,
    vanhaTotsuVoimassaoloLoppuu: luePvm(totsuKentat(tutkinto.totsuData)?.voimassaoloLoppuu),
    uusiTotsuVoimassaoloLoppuu: luePvm(totsuKentat(uusiTotsuData)?.voimassaoloLoppuu),
    totsuValittu: !!tutkinto.totsuId,
    vanhaPerusteLahdePaivitettyAt: tutkinto.perusteLahdePaivitettyAt,
    uusiPerusteLahdePaivitettyAt,
    vanhaTotsuLahdePaivitettyAt: tutkinto.totsuLahdePaivitettyAt,
    uusiTotsuLahdePaivitettyAt,
  });
}

/**
 * Tarkista onko OPH/ePerusteet-lähteessä uudempi versio kuin tutkinnon
 * paikallisiin kopioihin (peruste ja TOTSU tutkinnon tasolla) tallennettu.
 */
export async function tarkistaTutkinnonPaivitykset(
  tutkintoId: string,
): Promise<TutkintoPaivitysTarkistus | null> {
  const db = database();
  const tutkintoRows = await db
    .select()
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, tutkintoId))
    .limit(1);
  const tutkinto = tutkintoRows[0];
  if (!tutkinto) return null;

  const tarkistettuAt = new Date().toISOString();
  const perustePromise = haePerusteRaw(tutkintoId)
    .then((raw) =>
      rakennaPaivitysTarkistus(
        tutkinto.perusteLahdePaivitettyAt,
        lueOphLahdePaivitettyAt(raw),
        tarkistettuAt,
      ),
    )
    .catch((e) =>
      rakennaPaivitysTarkistus(
        tutkinto.perusteLahdePaivitettyAt,
        null,
        tarkistettuAt,
        (e as Error)?.message ?? "Tuntematon virhe",
      ),
    );

  const totsuPromise = tutkinto.totsuId
    ? haeTotsuRaw(tutkinto.totsuId)
        .then((raw) =>
          rakennaPaivitysTarkistus(
            tutkinto.totsuLahdePaivitettyAt,
            lueOphLahdePaivitettyAt(raw),
            tarkistettuAt,
          ),
        )
        .catch((e) =>
          rakennaPaivitysTarkistus(
            tutkinto.totsuLahdePaivitettyAt,
            null,
            tarkistettuAt,
            (e as Error)?.message ?? "Tuntematon virhe",
          ),
        )
    : Promise.resolve(null);

  const [peruste, totsu] = await Promise.all([perustePromise, totsuPromise]);
  return { id: tutkintoId, peruste, totsu };
}

/**
 * Profiilin pehmeä poisto: asettaa `poistettuAt`-leiman. Profiili piilotetaan
 * hallinnasta, katalogista ja opiskelijan valinnasta, mutta rivi säilyy
 * tilastoja varten.
 */
export async function poistaProfiili(
  profiiliId: number,
  user: RequestUser | null,
): Promise<boolean> {
  const db = database();
  const rows = await db
    .select({
      id: tutkintoprofiili.id,
      tutkintoId: tutkintoprofiili.tutkintoId,
      nimi: tutkintoprofiili.nimi,
      poistettuAt: tutkintoprofiili.poistettuAt,
    })
    .from(tutkintoprofiili)
    .where(eq(tutkintoprofiili.id, profiiliId))
    .limit(1);
  if (rows.length === 0) return false;
  if (rows[0]?.poistettuAt) return true;

  const nimiFi = resolveLocalizedString((rows[0]?.nimi as LocalizedString) ?? {}, "fi");
  await db.transaction(async (tx) => {
    await tx
      .update(tutkintoprofiili)
      .set({
        poistettuAt: new Date(),
        poistajaAimoUserId: user?.aimoUserId ?? null,
        paivitettyAt: new Date(),
      })
      .where(eq(tutkintoprofiili.id, profiiliId));
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: rows[0]?.tutkintoId ?? null,
      vanhaArvo: { profiiliId, profiilinNimi: rows[0]?.nimi ?? null },
      uusiArvo: { poistettu: true },
      kuvaus: `Poistettu profiili${nimiFi ? ` "${nimiFi}"` : ""} (${profiiliId})`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  logger.info(`Tutkintoprofiili poistettu (pehmeä): ${profiiliId}`);
  return true;
}

/**
 * Tutkinnon (perusteen) pehmeä poisto: asettaa `poistettuAt`-leiman. Tutkinto JA
 * kaikki sen profiilit piilotetaan hallinnasta, katalogista ja opiskelijan
 * valinnasta, mutta rivit säilyvät tilastoja varten. Profiilien rivejä
 * ei muuteta — lukupolku ja listaus suodattavat tutkinnon poiston perusteella.
 */
export async function poistaTutkinto(id: string, user: RequestUser | null): Promise<boolean> {
  const db = database();
  const rows = await db
    .select({
      id: tutkintokonfiguraatio.id,
      nimiFi: tutkintokonfiguraatio.nimiFi,
      poistettuAt: tutkintokonfiguraatio.poistettuAt,
    })
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, id))
    .limit(1);
  if (rows.length === 0) return false;
  if (rows[0]?.poistettuAt) return true; // jo poistettu

  await db.transaction(async (tx) => {
    await tx
      .update(tutkintokonfiguraatio)
      .set({
        poistettuAt: new Date(),
        poistajaAimoUserId: user?.aimoUserId ?? null,
        paivitettyAt: new Date(),
      })
      .where(eq(tutkintokonfiguraatio.id, id));
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "tutkinnot",
      tunniste: id,
      vanhaArvo: { nimiFi: rows[0]?.nimiFi ?? null },
      uusiArvo: { poistettu: true },
      kuvaus: `Poistettu tutkinto ${id}${rows[0]?.nimiFi ? ` (${rows[0].nimiFi})` : ""} (kaikki profiilit)`,
      tekija: { aimoUserId: user?.aimoUserId ?? null, entraUpn: user?.entraUpn ?? null },
    });
  });

  resetTutkintoConfigCache();
  logger.info(`Tutkintokonfiguraatio poistettu (pehmeä): ${id}`);
  return true;
}

/**
 * Laske montako keskeneräistä kyselyä (`istunnon_tila`) viittaa profiiliin.
 * Käytetään profiilin poiston varoituksessa.
 */
export async function laskeProfiilinKaytto(profiiliId: number): Promise<{ keskenerasia: number }> {
  const db = database();
  const rows = await db
    .select({ value: count() })
    .from(istunnonTila)
    .where(eq(istunnonTila.profiiliId, profiiliId));
  return { keskenerasia: rows[0]?.value ?? 0 };
}

/**
 * Laske montako keskeneräistä kyselyä (`istunnon_tila`) viittaa tutkinnon
 * johonkin profiiliin. Käytetään tutkinnon poiston varoituksessa.
 */
export async function laskeTutkinnonKaytto(id: string): Promise<{ keskenerasia: number }> {
  const db = database();
  const profiilit = await db
    .select({ id: tutkintoprofiili.id })
    .from(tutkintoprofiili)
    .where(eq(tutkintoprofiili.tutkintoId, id));
  const ids = profiilit.map((p) => p.id);
  if (ids.length === 0) return { keskenerasia: 0 };
  const rows = await db
    .select({ value: count() })
    .from(istunnonTila)
    .where(inArray(istunnonTila.profiiliId, ids));
  return { keskenerasia: rows[0]?.value ?? 0 };
}
