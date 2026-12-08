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

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type LocalizedString,
  type Osaamisala,
  resolveLocalizedString,
  resolveLocalizedStringWithMeta,
  type TutkinnotResponse,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { and, eq, isNull } from "drizzle-orm";
import { DatabaseContext } from "../database/context";
import {
  tutkintokonfiguraatio,
  tutkintoprofiili,
  tutkintoprofiiliOsaamisalat,
  tutkintoprofiiliTutkinnonOsat,
  tutkintoprofiiliTutkintonimikkeet,
} from "../database/schema";
import {
  isRecord,
  type RaakaKohdealue,
  type RaakaLaajuus,
  type RaakaOsaamisala,
  type RaakaPeruste,
  type RaakaRakenneSolmu,
  type RaakaSuoritustapa,
  type RaakaTotsu,
  type RaakaTotsuOsa,
  type RaakaTutkinnonOsa,
  type RaakaTutkinnonOsaViite,
  type RaakaTutkintonimike,
  raakaObjekti,
  raakaTaulukko,
} from "./eperusteetTyypit";

/**
 * Rakennepuun unit-solmun pakollisuusluokitus. Johdettu rakennepuun
 * parent-ryhmästä (`rooli` + ryhmänimi), EI leaf-tason `pakollinen`-flagistä,
 * joka todennetussa ePerusteet-datassa on aina `false` riippumatta
 * tutkinnon osan tosiasiallisesta pakollisuudesta.
 *
 * - `yhteinen_pakollinen`: kaikille osaamisalan opiskelijoille pakollinen yhteinen osa.
 * - `osaamisala_pakollinen`: tietyn osaamisalan opiskelijoille pakollinen osa
 *   (`osaamisalaKoodi`-kentässä koodiarvo, esim. `"1797"`).
 * - `valinnainen`: opiskelija voi valita.
 * - `tuntematon`: heuristiikka ei tunnistanut luokkaa (esim. TOTSU "Paikalliset tutkinnon osat",
 *   tai peruste jonka rakenneryhmillä ei ole tunnistettavia nimiä).
 */
export type PakollisuusLuokka =
  | "yhteinen_pakollinen"
  | "osaamisala_pakollinen"
  | "valinnainen"
  | "tuntematon";

/**
 * Konteksti jonka {@link mapRakenneNode}-funktio kuljettaa rekursiivisesti
 * alaspäin: paras tähän asti löydetty pakollisuusluokitus parent-ryhmistä.
 * Lähin (alin) tunnistettu sääntö voittaa juurta lähempänä olevat säännöt.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export interface RakenneClassContext {
  pakollisuusLuokka: PakollisuusLuokka;
  osaamisalaKoodi?: string | null;
}

/**
 * Yhden osaamisalan pakollisten osien koostekuvaus, jonka
 * {@link buildOsaamisalaRakenneIndex}-funktio palauttaa. Käytetään
 * haastattelun suunnittelu-noodissa opiskelijan osaamisala-
 * valinnan rajaamiseen.
 */
export interface OsaamisalaPakollisetGroup {
  /** Osaamisalan koodiarvo (`osaamisala`-koodisto, esim. `"1797"`). */
  osaamisalaKoodi: string;
  /** Osaamisalan lokalisoitu nimi `LocalizedString`-muodossa. */
  osaamisalaNimi: LocalizedString;
  /** Pakolliset tutkinnon osan id:t (string-muodossa) tämän osaamisalan alla. */
  tutkinnonOsaIds: string[];
}

export type Lang = "fi" | "sv" | "en";
export const isLang = (x: string): x is Lang => x === "fi" || x === "sv" || x === "en";

/**
 * Lue raaka ePerusteet-rajapinnan `{ fi, sv, en }` -tyyppinen kielikoodi-objekti
 * `LocalizedString`-muotoon ilman fallbackia ja ilman virheen heittämistä.
 *
 * Funktio palauttaa vain ne kielet, joille rajapinta tarjoaa merkkijonon.
 * Jos mitään kielikohtaista arvoa ei ole, palautetaan `null`, jolloin kutsuja
 * voi päättää, onko kenttä pakollinen vai sallitaanko tyhjä arvo.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function readLocalizedString(obj: unknown): LocalizedString | null {
  if (!isRecord(obj)) return null;
  const fi = typeof obj.fi === "string" ? obj.fi : undefined;
  const sv = typeof obj.sv === "string" ? obj.sv : undefined;
  const en = typeof obj.en === "string" ? obj.en : undefined;
  if (fi === undefined && sv === undefined && en === undefined) return null;
  return { fi, sv, en };
}

/**
 * Tarkista, joutuiko {@link resolveLocalizedString}-kutsuva taho turvautumaan
 * fallback-kieleen halutun sijasta. Käytetään fallback-kielen lokituksen
 * keräämiseen PDF-renderöinnin yhteydessä.
 */
export function resolveFallbackUsage(
  value: LocalizedString | null | undefined,
  requestedLang: Lang,
  fallbackLang: Lang = "fi",
): { value: string; usedLang: Lang | null; fallback: boolean } {
  const r = resolveLocalizedStringWithMeta(value ?? undefined, requestedLang, fallbackLang);
  return {
    value: r.value,
    usedLang: r.usedLang as Lang | null,
    fallback: r.fallback,
  };
}

const ROOT = process.cwd();
const PROD_DIR = path.join(ROOT, "data", "eperusteet");
const DEV_DIR = path.join(ROOT, "app", "eperusteet");
const DEFAULT_EPERUSTEET_DIR = process.env.NODE_ENV === "production" ? PROD_DIR : DEV_DIR;

/**
 * Testi-override ePerusteet-välimuistikansiolle. Tuotantokoodi ei aseta tätä;
 * arvo asetetaan vain `__setEperusteetDirForTests`-hookilla yksikkötesteistä.
 */
let eperusteetDirOverride: string | null = null;

function getEperusteetDir(): string {
  return eperusteetDirOverride ?? DEFAULT_EPERUSTEET_DIR;
}

/**
 * Yksittäisen tutkinnon konfiguraatio. Vastaa `tutkintokonfiguraatio`-taulun riviä.
 *
 * - `id`: ePerusteet-perusteen ID (esim. `"8505690"`).
 * - `totsuId`: valinnainen TOTSU-aineiston ID, jos kyseiselle perusteelle on
 *   tarjolla *Paikalliset tutkinnon osat* -ryhmä.
 * - `kaytossaOsaKoodit`: pääkäyttäjän käyttöön valitsemat tutkinnon osa
 *   -tunnisteet. Osa, jolla ei ole konfiguroitua riviä, on aina mukana.
 * - `konfiguroidutOsaKoodit`: kaikki konfiguroidut (DB-riviin tallennetut)
 *   tutkinnon osa -tunnisteet. Yhdessä `kaytossaOsaKoodit`:n kanssa kertoo
 *   mitkä osat suodatetaan pois: pudotetaan vain konfiguroidut osat, jotka eivät
 *   ole käytössä — uudet/tuntemattomat osat jäävät aina mukaan.
 * - `osaamisalat`: pääkäyttäjän per-tutkinto osaamisala-rajaus. Kun kenttä
 *   **puuttuu**, kaikki perusteen osaamisalat ovat oletuksena käytössä. Kun lista
 *   on **annettu mutta tyhjä**, koko osaamisala-askel piilotetaan opiskelijan
 *   UI:sta — se vastaa toiminnallisesti tilannetta, jossa perusteella ei
 *   lainkaan ole osaamisaloja. Yksittäisen alkion
 *   `kaytossa: false` poistaa kyseisen osaamisalan opiskelijalle näytettävältä
 *   listalta.
 */
export interface TutkintoConfig {
  /** Perusteen (tutkinnon) id — peruste-tiedoston/datan avain. */
  id: string;
  /** Profiilin surrogaattitunniste; ratkaisee käytettävän konfiguraation. */
  profiiliId?: number;
  /** Profiilin järjestysnumero tutkinnon sisällä (pienempi = ylempänä). */
  jarjestys?: number;
  /** Pääkäyttäjän antama profiilin nimi (LocalizedString). */
  nimi?: LocalizedString;
  totsuId?: string;
  kaytossaOsaKoodit?: string[];
  konfiguroidutOsaKoodit?: string[];
  osaamisalat?: TutkintoConfigOsaamisala[];
  /**
   * Pääkäyttäjän tutkintonimike-rajaus. Kun annettu, opiskelijalle
   * tarjotaan vain ne (osaamisala, nimike) -parit joilla `kaytossa = true`.
   * Avaimena toimii pari `osaamisalaKoodi` (null = litteä) + `arvo`.
   */
  tutkintonimikkeet?: TutkintoConfigTutkintonimike[];
}

export interface TutkintoConfigOsaamisala {
  /** Osaamisalan koodiarvo Opetushallituksen Koodistopalvelusta (esim. `"1797"`). */
  koodiarvo: string;
  /** `true` = osaamisala näytetään opiskelijalle, `false` = piilotetaan. */
  kaytossa: boolean;
}

export interface TutkintoConfigTutkintonimike {
  /** Tutkintonimikkeen koodiarvo (esim. `"10067"` = Tarjoilija). */
  arvo: string;
  /** Nimikkeen osaamisalakytkös (`null` = litteä/osaamisalaton nimike). */
  osaamisalaKoodi: string | null;
  /** `true` = nimike näytetään opiskelijalle, `false` = piilotetaan. */
  kaytossa: boolean;
}

/**
 * Suodata perusteen osaamisalat pääkäyttäjän
 * konfiguraatiorajauksen mukaan.
 *
 * - Jos `config.osaamisalat` puuttuu, palautetaan kaikki perusteen osaamisalat
 *   sellaisenaan (oletusarvo = kaikki käytössä).
 * - Jos `config.osaamisalat` on annettu mutta tyhjä, palautetaan tyhjä lista —
 *   tällöin UI piilottaa koko osaamisala-askeleen.
 * - Muutoin palautetaan vain ne perusteen osaamisalat, joiden `koodiarvo`
 *   löytyy konfiguraatiosta `kaytossa: true`-arvolla.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function applyOsaamisalaConfig(
  perusteenOsaamisalat: Osaamisala[],
  config: TutkintoConfig | undefined,
): Osaamisala[] {
  if (!config?.osaamisalat) return perusteenOsaamisalat;
  if (config.osaamisalat.length === 0) return [];
  const sallitut = new Set(
    config.osaamisalat.filter((o) => o.kaytossa).map((o) => String(o.koodiarvo)),
  );
  return perusteenOsaamisalat.filter((o) => sallitut.has(o.koodiarvo));
}

/**
 * Piilota tutkintonimikkeet, joiden osaamisala on pääkäyttäjän
 * rajaamana pois käytöstä, jotta UI:n näyttämä nimikelista vastaa
 * valittavissa olevia osaamisaloja (muuten kortilla näkyisi esim. neljä
 * nimikettä vaikka vain kaksi osaamisalaa olisi valittavissa).
 *
 * Nimike säilytetään, jos
 *  - sillä ei ole osaamisala-kytköstä (`osaamisalaKoodi == null`), tai
 *  - kytketty koodi ei vastaa mitään perusteen osaamisalaa (orpo kytkös —
 *    ei voida päätellä rajausta, joten näytetään varmuuden vuoksi), tai
 *  - kytketty osaamisala on edelleen käytössä.
 *
 * Vain tunnettuun mutta pois rajattuun osaamisalaan kytketyt nimikkeet
 * piilotetaan.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function filterNimikkeetByOsaamisala<T extends { osaamisalaKoodi: string | null }>(
  nimikkeet: T[],
  perusteenOsaamisalat: Osaamisala[],
  sallitutOsaamisalat: Osaamisala[],
): T[] {
  const kaikki = new Set(perusteenOsaamisalat.map((o) => o.koodiarvo));
  const sallitut = new Set(sallitutOsaamisalat.map((o) => o.koodiarvo));
  return nimikkeet.filter(
    (n) =>
      n.osaamisalaKoodi == null ||
      !kaikki.has(n.osaamisalaKoodi) ||
      sallitut.has(n.osaamisalaKoodi),
  );
}

/**
 * Piilota tutkintonimikkeet jotka pääkäyttäjä on rajannut pois
 * käytöstä. Rajaus on (osaamisala, nimike) -parikohtainen, koska sama
 * `tutkintonimikeArvo` voi kuulua usealle osaamisalalle.
 *
 * - Jos `config.tutkintonimikkeet` puuttuu tai on tyhjä, ei rajausta (vanha
 *   data / esikatselu) → kaikki säilytetään.
 * - Jos pari on konfiguraatiossa, noudatetaan sen `kaytossa`-tilaa.
 * - Jos pari **ei** ole konfiguraatiossa lainkaan (esim. peruste päivitetty
 *   uusilla nimikkeillä ennen tallennusta), näytetään varmuuden vuoksi.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function filterNimikkeetByConfig<
  T extends { osaamisalaKoodi: string | null; tutkintonimikeArvo: string },
>(nimikkeet: T[], config: TutkintoConfig | undefined): T[] {
  const conf = config?.tutkintonimikkeet;
  if (!conf || conf.length === 0) return nimikkeet;
  const avain = (osaamisalaKoodi: string | null, arvo: string) =>
    `${osaamisalaKoodi ?? ""}:${arvo}`;
  const tunnetut = new Set(conf.map((n) => avain(n.osaamisalaKoodi, n.arvo)));
  const sallitut = new Set(
    conf.filter((n) => n.kaytossa).map((n) => avain(n.osaamisalaKoodi, n.arvo)),
  );
  return nimikkeet.filter((n) => {
    const key = avain(n.osaamisalaKoodi, n.tutkintonimikeArvo);
    return !tunnetut.has(key) || sallitut.has(key);
  });
}

/**
 * Peruste katsotaan voimassaolevaksi, jos sen `voimassaoloLoppuu` on
 * `null` tai tulevaisuudessa. Vanhentuneita perusteita ei näytetä
 * opiskelijalle. ePerusteet-data tallentaa aikamerkit epoch-millisekunteina.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function isPerusteVoimassa(data: unknown, now: number = Date.now()): boolean {
  const loppu = raakaObjekti<RaakaPeruste>(data)?.voimassaoloLoppuu;
  if (loppu == null) return true;
  if (typeof loppu !== "number") return true;
  return loppu > now;
}

/**
 * Lue perusteen voimaantulopäivä (`voimassaoloAlkaa`) UI:ta varten.
 * Palautetaan epoch-millisekunteina; UI muuntaa sen lokalisoituun
 * `pp.kk.vvvv`-muotoon.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function readVoimaantulo(data: unknown): number | null {
  const alkaa = raakaObjekti<RaakaPeruste>(data)?.voimassaoloAlkaa;
  return typeof alkaa === "number" ? alkaa : null;
}

/**
 * Perusteen match-avaimet Koski-opiskeluoikeuden
 * tunnistamista varten. `korvattavatDiaarinumerot` kattaa perusteen
 * versiovaihdot: opiskeluoikeus viittaa siihen versioon, joka oli voimassa
 * opintojen alkaessa. Koulutuskoodi on perusteen `koulutukset`-listassa.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function readAhotMatchAvaimet(data: unknown): {
  diaarinumero: string | null;
  korvattavatDiaarinumerot: string[];
  koulutuskoodiArvo: string | null;
} {
  const peruste = (data ?? {}) as {
    diaarinumero?: unknown;
    korvattavatDiaarinumerot?: unknown;
    koulutuskoodiArvo?: unknown;
    koulutukset?: unknown;
  };
  const onMerkkijono = (x: unknown): x is string => typeof x === "string";
  const korvattavat = Array.isArray(peruste.korvattavatDiaarinumerot)
    ? peruste.korvattavatDiaarinumerot.filter(onMerkkijono)
    : [];
  // Sama lukujärjestys kuin `lueMeta`ssa: karsittu aineisto voi kantaa koodin
  // juuritasolla, raaka ePerusteet-vastaus vain `koulutukset`-listassa.
  const koulutuskoodi = onMerkkijono(peruste.koulutuskoodiArvo)
    ? peruste.koulutuskoodiArvo
    : Array.isArray(peruste.koulutukset)
      ? peruste.koulutukset
          .map((k) => (k as { koulutuskoodiArvo?: unknown })?.koulutuskoodiArvo)
          .find(onMerkkijono)
      : undefined;
  return {
    diaarinumero: onMerkkijono(peruste.diaarinumero) ? peruste.diaarinumero : null,
    korvattavatDiaarinumerot: korvattavat,
    koulutuskoodiArvo: koulutuskoodi ?? null,
  };
}

let cachedConfig: TutkintoConfig[] | null = null;
let configOverride: TutkintoConfig[] | null = null;

/**
 * Rakentaa `TutkintoConfig[]`-listan tietokannan
 * `tutkintokonfiguraatio`-tauluista. `kaytossaOsaKoodit` johdetaan
 * tutkinnon osa -riveistä joilla `kaytossa = true`; `konfiguroidutOsaKoodit` on
 * kaikki kyseisen tutkinnon osa -rivit. `osaamisalat` luetaan osaamisala-
 * riveistä `kaytossa`-tilan kera.
 */
async function buildTutkintoConfigFromDb(
  db: ReturnType<typeof DatabaseContext.getStore>,
): Promise<TutkintoConfig[]> {
  if (!db) return [];
  // Vain aktiiviset: pehmeästi poistettua tutkintoa TAI profiilia ei tarjota
  // opiskelijalle eikä niihin voi aloittaa uusia haastatteluja. Profiili näkyy
  // vain jos sekä profiili että sen tutkinto (peruste) ovat aktiivisia.
  const [profiilit, osaamisalat, osat, nimikkeet] = await Promise.all([
    db
      .select({
        profiiliId: tutkintoprofiili.id,
        tutkintoId: tutkintoprofiili.tutkintoId,
        nimi: tutkintoprofiili.nimi,
        jarjestys: tutkintoprofiili.jarjestys,
        // TOTSU on tutkinnon (perusteen) tasolla, jaettu kaikille profiileille.
        totsuId: tutkintokonfiguraatio.totsuId,
      })
      .from(tutkintoprofiili)
      .innerJoin(tutkintokonfiguraatio, eq(tutkintoprofiili.tutkintoId, tutkintokonfiguraatio.id))
      .where(and(isNull(tutkintoprofiili.poistettuAt), isNull(tutkintokonfiguraatio.poistettuAt))),
    db
      .select({
        profiiliId: tutkintoprofiiliOsaamisalat.profiiliId,
        koodiArvo: tutkintoprofiiliOsaamisalat.koodiArvo,
        kaytossa: tutkintoprofiiliOsaamisalat.kaytossa,
      })
      .from(tutkintoprofiiliOsaamisalat),
    db
      .select({
        profiiliId: tutkintoprofiiliTutkinnonOsat.profiiliId,
        koodiArvo: tutkintoprofiiliTutkinnonOsat.koodiArvo,
        kaytossa: tutkintoprofiiliTutkinnonOsat.kaytossa,
      })
      .from(tutkintoprofiiliTutkinnonOsat),
    db
      .select({
        profiiliId: tutkintoprofiiliTutkintonimikkeet.profiiliId,
        tutkintonimikeArvo: tutkintoprofiiliTutkintonimikkeet.tutkintonimikeArvo,
        osaamisalaKoodiarvo: tutkintoprofiiliTutkintonimikkeet.osaamisalaKoodiarvo,
        kaytossa: tutkintoprofiiliTutkintonimikkeet.kaytossa,
      })
      .from(tutkintoprofiiliTutkintonimikkeet),
  ]);

  return profiilit.map((p) => {
    const config: TutkintoConfig = {
      id: p.tutkintoId,
      profiiliId: p.profiiliId,
      jarjestys: p.jarjestys ?? 0,
      nimi: (p.nimi as LocalizedString) ?? {},
    };
    if (p.totsuId) config.totsuId = p.totsuId;
    const omatOsat = osat.filter((o) => o.profiiliId === p.profiiliId);
    config.kaytossaOsaKoodit = omatOsat.filter((o) => o.kaytossa).map((o) => o.koodiArvo);
    config.konfiguroidutOsaKoodit = omatOsat.map((o) => o.koodiArvo);
    config.osaamisalat = osaamisalat
      .filter((o) => o.profiiliId === p.profiiliId)
      .map((o) => ({ koodiarvo: o.koodiArvo, kaytossa: o.kaytossa }));
    config.tutkintonimikkeet = nimikkeet
      .filter((n) => n.profiiliId === p.profiiliId)
      .map((n) => ({
        arvo: n.tutkintonimikeArvo,
        osaamisalaKoodi: n.osaamisalaKoodiarvo === "" ? null : n.osaamisalaKoodiarvo,
        kaytossa: n.kaytossa,
      }));
    return config;
  });
}

/**
 * Laske rakenteesta pois suodatettavien tutkinnon osa -koodien joukko
 * konfiguraatiosta. Pudotetaan vain konfiguroidut osat, jotka eivät ole
 * käytössä — uudet/tuntemattomat osat (ei konfiguroitua riviä) jäävät aina
 * mukaan, jotta OPH:n myöhemmin lisäämä osa näkyy opiskelijalle oletuksena.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function poistetutKooditFromConfig(config: TutkintoConfig | undefined): Set<string> {
  if (!config) return new Set<string>();
  const kaytossa = new Set((config.kaytossaOsaKoodit ?? []).map(String));
  return new Set((config.konfiguroidutOsaKoodit ?? []).map(String).filter((k) => !kaytossa.has(k)));
}

async function lataaTutkintoConfig(): Promise<TutkintoConfig[]> {
  if (configOverride) return configOverride;
  if (cachedConfig) return cachedConfig;
  // Tutkintokonfiguraatio on puhtaasti tietokantapohjainen. Pyyntö-/
  // säiekontekstin DB luetaan `tutkintokonfiguraatio`-tauluista. Ilman
  // DB-kontekstia (esim. yksikkötestit ilman `__setTutkintoConfigForTests`-
  // overridea) palautetaan tyhjä lista — ei tiedosto- tai oletuslähdettä.
  const db = DatabaseContext.getStore();
  if (!db) return [];
  try {
    cachedConfig = await buildTutkintoConfigFromDb(db);
    return cachedConfig;
  } catch (e) {
    logger.error("lataaTutkintoConfig: DB-luku epäonnistui:", (e as Error)?.message);
    return [];
  }
}

/**
 * Mitätöi prosessivälimuistissa oleva tutkintokonfiguraatio. Kutsutaan
 * pääkäyttäjän tallennuksen/poiston jälkeen, jotta seuraava luku rakentaa
 * konfiguraation uudelleen tietokannasta.
 */
export function resetTutkintoConfigCache(): void {
  cachedConfig = null;
}

/**
 * Lukee karsitun ePerusteet/TOTSU-aineiston tietokannasta, jos pyyntö-/
 * säiekontekstin DB on asetettu. Palauttaa `null`, jos DB ei ole käytettävissä
 * (esim. yksikkötestit) tai riviä ei löydy — tällöin kutsuja palaa levyyn.
 */
async function readEperusteetFromDb(basename: string): Promise<unknown> {
  const db = DatabaseContext.getStore();
  if (!db) return null;
  try {
    const rows = await db
      .select({ tutkintoData: tutkintokonfiguraatio.tutkintoData })
      .from(tutkintokonfiguraatio)
      .where(eq(tutkintokonfiguraatio.id, basename))
      .limit(1);
    if (rows[0]?.tutkintoData != null) return rows[0].tutkintoData;
    // TOTSU on tutkinnon (perusteen) tasolla; luetaan jaettu totsu_data.
    const totsuRows = await db
      .select({ totsuData: tutkintokonfiguraatio.totsuData })
      .from(tutkintokonfiguraatio)
      .where(eq(tutkintokonfiguraatio.totsuId, basename))
      .limit(1);
    if (totsuRows[0]?.totsuData != null) return totsuRows[0].totsuData;
    return null;
  } catch (e) {
    logger.warn("readEperusteetFromDb epäonnistui:", basename, (e as Error)?.message);
    return null;
  }
}

/**
 * Lue lokalisoitu arvo annetusta kielikoodi-objektista. Heittää selvän
 * `MISSING_LOCALE`-virheen, jos pyydettyä kieltä ei ole — sallien kutsujan
 * tehdä halutessaan fallback-päätöksen.
 *
 * @internal Julkistettu yksikkötestien käyttöön, mutta käytä mieluummin
 *           {@link EperusteetService.mapTutkinto}-tyyppisiä korkean tason API:ja
 *           tuotantokoodissa.
 */
export function requireLocale(obj: unknown, lang: Lang, fieldPath: string): string {
  const value = isRecord(obj) ? obj[lang] : undefined;
  if (value == null) {
    const available = isRecord(obj) ? Object.keys(obj) : [];
    throw Object.assign(new Error(`Puuttuva kielikoodi '${lang}' kentälle ${fieldPath}`), {
      code: "MISSING_LOCALE",
      lang,
      field: fieldPath,
      available,
    });
  }
  // Kielikoodin arvoa ei validoida: ePerusteet-aineistossa se on merkkijono.
  return value as string;
}

/**
 * Muuntaa yhden tutkinnon osan ja sitä vastaavan viitteen tiivistettyyn
 * rajapintamuotoon, jota käytetään jatkokäsittelyssä ja UI:lle palautettavassa
 * tutkintorakenteessa.
 *
 * Funktio yhdistää tietoa kahdesta lähteestä:
 * - `unit`: tutkinnon osan varsinainen sisältö ja lokalisoidut tekstit
 * - `viite`: rakenteessa oleva viittaus, josta saadaan esimerkiksi laajuus ja järjestys
 *
 * Lisäksi funktio tekee kielifallbackeja osalle kentistä, jotta rakenne voidaan
 * muodostaa vaikka kaikkia kuvauskenttiä ei olisi täsmälleen pyydetyllä kielellä.
 *
 * @param unit Tutkinnon osan raakadata ePerusteet-aineistosta
 * @param viite Rakenteen viitedata, josta luetaan laajuus- ja järjestystiedot
 * @param lang Ensisijainen kieli lokalisoitujen kenttien lukemiseen
 * @returns Tiivistetty tutkinnon osa UI:n ja raportoinnin käyttöön
 * @throws Heittää, jos tutkinnon osan pakollinen nimi puuttuu pyydetyllä kielellä
 */
export function mapTutkinnonOsaSummary(
  unitRaw: unknown,
  viiteRaw: unknown,
  lang: Lang,
): {
  tutkinnonOsaId: number | null;
  koodiArvo: string | null;
  nimi: string;
  laajuus: number | null;
  jarjestys?: number | null;
  ammattitaidonOsoittamistavat?: string | null;
  ammattitaitovaatimustenKohdealueet?: string[];
} {
  const unit = raakaObjekti<RaakaTutkinnonOsa>(unitRaw);
  const viite = raakaObjekti<RaakaTutkinnonOsaViite>(viiteRaw);
  const nimi = requireLocale(unit?.nimi, lang, "tutkinnonOsa.nimi");
  const tutkinnonOsaId =
    typeof unit?.id === "number" ? unit.id : unit?.id != null ? Number(unit.id) : null;
  const koodiArvo = typeof unit?.koodiArvo === "string" ? unit.koodiArvo : null;
  const laajuus =
    typeof viite?.laajuus === "number"
      ? viite.laajuus
      : viite?.laajuus != null
        ? Number(viite.laajuus)
        : null;
  const jarjestys =
    typeof viite?.jarjestys === "number"
      ? viite.jarjestys
      : viite?.jarjestys != null
        ? Number(viite.jarjestys)
        : null;
  const osoittamistavatRaw = unit?.ammattitaidonOsoittamistavat;
  const osoittamistavat = isRecord(osoittamistavatRaw)
    ? (osoittamistavatRaw[lang] ??
      osoittamistavatRaw.fi ??
      osoittamistavatRaw.sv ??
      osoittamistavatRaw.en ??
      null)
    : null;
  const kohdealueetRaw =
    unit?.ammattitaitovaatimukset2019?.kohdealueet ?? unit?.ammattitaitovaatimukset?.kohdealueet;
  const ammattitaitovaatimustenKohdealueet = raakaTaulukko<RaakaKohdealue>(kohdealueetRaw)
    .map((ka) => {
      const kuvaus = ka?.kuvaus;
      if (!isRecord(kuvaus)) return null;
      const v = kuvaus[lang] ?? kuvaus.fi ?? kuvaus.sv ?? kuvaus.en ?? null;
      return typeof v === "string" ? v.trim() : null;
    })
    .filter((s): s is string => typeof s === "string" && s.length > 0);
  return {
    tutkinnonOsaId,
    koodiArvo,
    nimi,
    laajuus,
    jarjestys,
    ammattitaidonOsoittamistavat: typeof osoittamistavat === "string" ? osoittamistavat : null,
    ammattitaitovaatimustenKohdealueet,
  };
}

/**
 * Sama kuin {@link mapTutkinnonOsaSummary}, mutta palauttaa **kaikki saatavilla
 * olevat kielet** `LocalizedString`-muodossa eikä heitä virhettä, vaikka jokin
 * kieli puuttuisi. Tämä on monikielinen rinnakkaismetodi: PDF-
 * renderöinti ja muut kutsujat, joiden pitää tukea pyydettyä PDF-kieltä
 * fallback-järjestyksellä, käyttävät tätä versiota.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function mapTutkinnonOsaSummaryLocalized(
  unitRaw: unknown,
  viiteRaw: unknown,
): {
  tutkinnonOsaId: number | null;
  koodiArvo: string | null;
  nimi: LocalizedString;
  laajuus: number | null;
  jarjestys: number | null;
  ammattitaidonOsoittamistavat: LocalizedString | null;
  ammattitaitovaatimustenKohdealueet: LocalizedString[];
} {
  const unit = raakaObjekti<RaakaTutkinnonOsa>(unitRaw);
  const viite = raakaObjekti<RaakaTutkinnonOsaViite>(viiteRaw);
  const nimi = readLocalizedString(unit?.nimi) ?? {};
  const tutkinnonOsaId =
    typeof unit?.id === "number" ? unit.id : unit?.id != null ? Number(unit.id) : null;
  const koodiArvo = typeof unit?.koodiArvo === "string" ? unit.koodiArvo : null;
  const laajuus =
    typeof viite?.laajuus === "number"
      ? viite.laajuus
      : viite?.laajuus != null
        ? Number(viite.laajuus)
        : null;
  const jarjestys =
    typeof viite?.jarjestys === "number"
      ? viite.jarjestys
      : viite?.jarjestys != null
        ? Number(viite.jarjestys)
        : null;
  const ammattitaidonOsoittamistavat = readLocalizedString(unit?.ammattitaidonOsoittamistavat);
  const kohdealueetRaw =
    unit?.ammattitaitovaatimukset2019?.kohdealueet ?? unit?.ammattitaitovaatimukset?.kohdealueet;
  const ammattitaitovaatimustenKohdealueet: LocalizedString[] = raakaTaulukko<RaakaKohdealue>(
    kohdealueetRaw,
  )
    .map((ka) => readLocalizedString(ka?.kuvaus))
    .filter((v): v is LocalizedString => v !== null);
  return {
    tutkinnonOsaId,
    koodiArvo,
    nimi,
    laajuus,
    jarjestys,
    ammattitaidonOsoittamistavat,
    ammattitaitovaatimustenKohdealueet,
  };
}

/**
 * Mappaa yhden "oma"-tyyppisen tutkinnon osan TOTSU-aineiston JSON-elementistä.
 * Palauttaa `null` jos kohde ei ole `oma`-tyyppiä tai pakollinen nimi puuttuu.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function mapOmaTutkinnonOsa(
  itemRaw: unknown,
  lang: Lang,
): {
  tutkinnonOsaId: number | null;
  koodiArvo: string | null;
  nimi: string;
  laajuus: number | null;
  jarjestys: null;
  ammattitaidonOsoittamistavat: null;
  ammattitaitovaatimustenKohdealueet: string[];
} | null {
  const item = raakaObjekti<RaakaTotsuOsa>(itemRaw);
  if (item?.tosa?.tyyppi !== "oma") return null;

  const nimiObj = item?.tekstiKappale?.nimi;
  if (!isRecord(nimiObj)) return null;
  const nimi = nimiObj[lang] ?? nimiObj.fi ?? nimiObj.sv ?? nimiObj.en ?? null;
  if (typeof nimi !== "string" || !nimi.trim()) return null;

  const tutkinnonOsaId =
    typeof item?.id === "number" ? item.id : item?.id != null ? Number(item.id) : null;
  const rawKoodi = item?.koodiArvo ?? item?.tosa?.omatutkinnonosa?.koodi;
  const koodiArvo =
    typeof rawKoodi === "string" ? rawKoodi : rawKoodi != null ? String(rawKoodi) : null;
  const laajuusRaw = item?.tosa?.omatutkinnonosa?.laajuus;
  const laajuus =
    typeof laajuusRaw === "number" ? laajuusRaw : laajuusRaw != null ? Number(laajuusRaw) : null;

  const kohdealueetRaw = item?.tosa?.omatutkinnonosa?.ammattitaitovaatimukset?.kohdealueet;
  const ammattitaitovaatimustenKohdealueet = raakaTaulukko<RaakaKohdealue>(kohdealueetRaw)
    .map((ka) => {
      const kuvaus = ka?.kuvaus;
      if (!isRecord(kuvaus)) return null;
      const v = kuvaus[lang] ?? kuvaus.fi ?? kuvaus.sv ?? kuvaus.en ?? null;
      return typeof v === "string" ? v.trim() : null;
    })
    .filter((s): s is string => typeof s === "string" && s.length > 0);

  return {
    tutkinnonOsaId,
    koodiArvo,
    nimi: nimi.trim(),
    laajuus,
    jarjestys: null,
    ammattitaidonOsoittamistavat: null,
    ammattitaitovaatimustenKohdealueet,
  };
}

/**
 * Sama kuin {@link mapOmaTutkinnonOsa}, mutta palauttaa kaikki saatavilla olevat
 * kielet `LocalizedString`-muodossa. Palauttaa `null`, jos kohde ei ole
 * `oma`-tyyppiä tai nimeä ei ole missään kielessä.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function mapOmaTutkinnonOsaLocalized(itemRaw: unknown): {
  tutkinnonOsaId: number | null;
  koodiArvo: string | null;
  nimi: LocalizedString;
  laajuus: number | null;
  jarjestys: null;
  ammattitaidonOsoittamistavat: LocalizedString | null;
  ammattitaitovaatimustenKohdealueet: LocalizedString[];
} | null {
  const item = raakaObjekti<RaakaTotsuOsa>(itemRaw);
  if (item?.tosa?.tyyppi !== "oma") return null;

  const nimi = readLocalizedString(item?.tekstiKappale?.nimi);
  if (!nimi) return null;

  const tutkinnonOsaId =
    typeof item?.id === "number" ? item.id : item?.id != null ? Number(item.id) : null;
  const rawKoodi = item?.koodiArvo ?? item?.tosa?.omatutkinnonosa?.koodi;
  const koodiArvo =
    typeof rawKoodi === "string" ? rawKoodi : rawKoodi != null ? String(rawKoodi) : null;
  const laajuusRaw = item?.tosa?.omatutkinnonosa?.laajuus;
  const laajuus =
    typeof laajuusRaw === "number" ? laajuusRaw : laajuusRaw != null ? Number(laajuusRaw) : null;

  const kohdealueetRaw = item?.tosa?.omatutkinnonosa?.ammattitaitovaatimukset?.kohdealueet;
  const ammattitaitovaatimustenKohdealueet: LocalizedString[] = raakaTaulukko<RaakaKohdealue>(
    kohdealueetRaw,
  )
    .map((ka) => readLocalizedString(ka?.kuvaus))
    .filter((v): v is LocalizedString => v !== null);

  return {
    tutkinnonOsaId,
    koodiArvo,
    nimi,
    laajuus,
    jarjestys: null,
    ammattitaidonOsoittamistavat: null,
    ammattitaitovaatimustenKohdealueet,
  };
}

/**
 * Lue perusteen `osaamisalat[]`-listalta jokainen osaamisala
 * `Osaamisala`-muotoon (`@ostu/models/tutkinnot.ts`).
 *
 * - `koodiarvo` luetaan ePerusteet-rajapinnan `arvo`-kentästä, joka käyttää
 *   keskitettyä `osaamisala`-koodistoa (sama jota Koski käyttää). Tämä
 *   mahdollistaa string-vertailun Koski-tuonnista parsittuun osaamisala-koodiarvoon.
 * - `nimi` luetaan `LocalizedString`-muodossa (`{ fi, sv, en }`); puuttuvat
 *   kielet jäävät pois eivätkä heitä virhettä (fallback ratkaistaan käyttöhetkellä).
 * - Mahdollinen tutkintonimike-suffiksi (`tutkintonimike`-kenttä) **ei
 *   asetu täällä** — kytkös haetaan {@link mapTutkintonimikkeetWithOsaamisala}-
 *   funktiosta.
 *
 * Palauttaa tyhjän listan jos perusteella ei ole osaamisaloja (esim.
 * liiketoiminnan perustutkinto OPH-4394-2023, `osaamisalat: []`).
 *
 * Sama `koodiarvo` palautuu vain kertaalleen: `tutkintoprofiili_osaamisalat`
 * on uniikki `(profiili_id, koodi_arvo)`, joten duplikaatti kaataisi
 * profiilin tallennuksen.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function parseOsaamisalat(data: unknown): Osaamisala[] {
  const lista = raakaTaulukko<RaakaOsaamisala>(raakaObjekti<RaakaPeruste>(data)?.osaamisalat);
  const nahdyt = new Set<string>();
  const out: Osaamisala[] = [];
  for (const o of lista) {
    const koodiarvo =
      typeof o?.arvo === "string" ? o.arvo : o?.arvo != null ? String(o.arvo) : null;
    if (!koodiarvo || nahdyt.has(koodiarvo)) continue;
    nahdyt.add(koodiarvo);
    out.push({ koodiarvo, nimi: readLocalizedString(o?.nimi) ?? {} });
  }
  return out;
}

/**
 * Yksittäisen tutkintonimikkeen ja sen mahdollisen osaamisala-kytköksen
 * koostekuvaus. Käytetään UI:ssa ja raportissa esim. *"Asiakaspalvelun
 * osaamisala (Tarjoilija)"* -näytön muodostamiseen.
 */
export interface TutkintonimikeWithOsaamisala {
  /**
   * Tutkintonimikkeen koodiarvo (esim. `"10067"` = Tarjoilija).
   *
   * Aina läsnä — ePerusteet-data sisältää koodiston `tutkintonimikkeet`
   * koodiarvon jokaiselle nimikkeelle. Mikäli kenttä jostain syystä
   * puuttuu, palautetaan tyhjä string `""`, jotta tutkinnon kelpoisuus ei
   * murru yhden puuttuvan koodin takia.
   */
  tutkintonimikeArvo: string;
  /** Tutkintonimikkeen lokalisoitu nimi. */
  nimi: LocalizedString;
  /**
   * Sen osaamisalan koodiarvo, johon nimike kytkeytyy, tai `null` mikäli
   * datasta puuttuu kytkös (`osaamisalaArvo` on `null` tai ei kentässä).
   *
   * **Huom:** kytkös voi puuttua ePerusteet-datasta — todennettu
   * fixturedatasta (esim. ravintola- ja catering-alan perustutkinto, jossa
   * Tarjoilija/Kokki-nimikkeillä on `osaamisalaArvo = null` vaikka
   * rakenneryhmittäin kytkös on ilmeinen). UI ja raportti näyttävät tällöin
   * pelkän osaamisalan nimen ilman nimikesuffiksia.
   */
  osaamisalaKoodi: string | null;
}

/**
 * Lue perusteen `tutkintonimikkeet[]`-listalta jokainen nimike sekä
 * sen mahdollinen kytkös osaamisalaan (`osaamisalaArvo`).
 *
 * `tutkintonimikeArvo` palautuu aina stringinä; `osaamisalaArvo` voi olla
 * `null` (ks. {@link TutkintonimikeWithOsaamisala}).
 *
 * Palautus on **(osaamisala, nimike) -pareja**, ei yksi rivi per lähdelistan
 * alkio: kun kytkös johdetaan rakennepuusta, sama nimike voi tuottaa useita
 * pareja. Vastaavasti perusteen nimikelista voi sisältää saman nimikkeen
 * useasti (media-alan PT listaa `10152` kolmesti, kerran per osaamisala) —
 * duplikaattiparit karsitaan, koska ne rikkoisivat `tutkintoprofiili_-
 * tutkintonimikkeet`-taulun uniikkiehdon.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function mapTutkintonimikkeetWithOsaamisala(data: unknown): TutkintonimikeWithOsaamisala[] {
  const lista = raakaTaulukko<RaakaTutkintonimike>(
    raakaObjekti<RaakaPeruste>(data)?.tutkintonimikkeet,
  );
  // Jos koodisto-tason kytkös puuttuu, johdetaan se
  // rakennepuusta osaamisalaryhmän kuvauksesta tai nimikesolmusta (ks.
  // deriveNimikeOsaamisalaFromRakenne).
  const johdettu = deriveNimikeOsaamisalaFromRakenne(data);
  const out: TutkintonimikeWithOsaamisala[] = [];
  const nahdyt = new Set<string>();
  const lisaa = (
    tutkintonimikeArvo: string,
    nimi: LocalizedString,
    osaamisalaKoodi: string | null,
  ): void => {
    const avain = nimikeParikey(tutkintonimikeArvo, osaamisalaKoodi);
    if (nahdyt.has(avain)) return;
    nahdyt.add(avain);
    out.push({ tutkintonimikeArvo, nimi, osaamisalaKoodi });
  };

  for (const t of lista) {
    const tutkintonimikeArvo =
      typeof t?.tutkintonimikeArvo === "string"
        ? t.tutkintonimikeArvo
        : t?.tutkintonimikeArvo != null
          ? String(t.tutkintonimikeArvo)
          : "";
    const osaamisalaKoodi =
      typeof t?.osaamisalaArvo === "string" && t.osaamisalaArvo.length > 0
        ? t.osaamisalaArvo
        : t?.osaamisalaArvo != null && t?.osaamisalaArvo !== ""
          ? String(t.osaamisalaArvo)
          : null;
    const nimi = readLocalizedString(t?.nimi) ?? {};
    // Koodisto-tason kytkös voittaa; vasta sen puuttuessa käytetään
    // rakennepuusta johdettua kytköstä (joka voi kattaa useita osaamisaloja).
    if (osaamisalaKoodi != null) {
      lisaa(tutkintonimikeArvo, nimi, osaamisalaKoodi);
      continue;
    }
    const johdetutKoodit = tutkintonimikeArvo ? johdettu.get(tutkintonimikeArvo) : undefined;
    if (johdetutKoodit != null && johdetutKoodit.length > 0) {
      for (const koodi of johdetutKoodit) lisaa(tutkintonimikeArvo, nimi, koodi);
      continue;
    }
    lisaa(tutkintonimikeArvo, nimi, null);
  }
  return out;
}

/**
 * Dedup-avain (osaamisala, nimike) -parille. `null`/`""` osaamisala = litteä
 * nimike. Vastaa `tutkintoprofiili_tutkintonimikkeet`-taulun uniikkiehtoa
 * `(profiili_id, tutkintonimike_arvo, osaamisala_koodiarvo)`.
 */
function nimikeParikey(tutkintonimikeArvo: string, osaamisalaKoodi: string | null): string {
  return `${osaamisalaKoodi ?? ""}\u0000${tutkintonimikeArvo}`;
}

/**
 * Kun perusteella on osaamisaloja mutta ePerusteet **ei**
 * kytke tutkintonimikettä mihinkään osaamisalaan (`osaamisalaKoodi == null`,
 * eikä rakennepuusta saatu johdettua kytköstä — esim. ravintola- ja
 * catering-alan perustutkinto), data ei tarjoa oikeaa hierarkiaa. Tällöin
 * replikoidaan jokainen kytkemätön nimike jokaiselle osaamisalalle, jotta
 * pääkäyttäjä näkee (osaamisala, nimike) -puun ja voi karsia oikean
 * hierarkian Admin-UI:ssa (esim. ottaa Kokki pois Asiakaspalvelun
 * osaamisalalta). Karsinta tallentuu parikohtaisena `kaytossa`-tilana ja
 * suodattaa opiskelijan nimikelistan valitun osaamisalan mukaan.
 *
 * - Jo kytketyt nimikkeet (`osaamisalaKoodi != null`) säilyvät sellaisinaan.
 * - Kytkemätöntä nimikettä ei monisteta osaamisalalle, jolla on jo omia
 *   kytkettyjä nimikkeitä (esim. metsäalan AT: Metsätalouden osaamisalalla on
 *   rakennepuussa omat nimikkeensä, muilla ei). Jos kaikilla osaamisaloilla on
 *   omia nimikkeitä, monistetaan kaikille.
 * - Jos perusteella ei ole osaamisaloja, lista palautetaan muuttumattomana
 *   (litteät nimikkeet).
 * - Tulos on pari-uniikki: monistus ei voi tuottaa kahta samaa (osaamisala,
 *   nimike) -paria, joka rikkoisi DB:n uniikkiehdon.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function expandNimikkeetAcrossOsaamisalat<
  T extends { osaamisalaKoodi: string | null; tutkintonimikeArvo: string },
>(nimikkeet: T[], perusteenOsaamisalat: Osaamisala[]): T[] {
  if (perusteenOsaamisalat.length === 0) return nimikkeet;
  const kytketyt = new Set(
    nimikkeet.map((n) => n.osaamisalaKoodi).filter((k): k is string => k != null),
  );
  const ilmanNimikkeita = perusteenOsaamisalat.filter((o) => !kytketyt.has(o.koodiarvo));
  const kohteet = ilmanNimikkeita.length > 0 ? ilmanNimikkeita : perusteenOsaamisalat;
  const out: T[] = [];
  const nahdyt = new Set<string>();
  const lisaa = (n: T): void => {
    const avain = nimikeParikey(n.tutkintonimikeArvo, n.osaamisalaKoodi);
    if (nahdyt.has(avain)) return;
    nahdyt.add(avain);
    out.push(n);
  };
  for (const n of nimikkeet) {
    if (n.osaamisalaKoodi != null) {
      lisaa(n);
      continue;
    }
    for (const o of kohteet) {
      lisaa({ ...n, osaamisalaKoodi: o.koodiarvo });
    }
  }
  return out;
}

/**
 * ePerusteet ei aina kytke tutkintonimikettä osaamisalaan
 * koodisto-tasolla — `tutkintonimike.osaamisalaArvo` voi olla `null`, vaikka
 * peruste rakenteellisesti erottaa nimikkeet osaamisaloittain (esim. Hieronnan
 * erikoisammattitutkinto OPH-5258-2025). Näissä perusteissa kytkös on kuitenkin
 * luettavissa rakennepuusta: jokainen `rooli="osaamisala"` -ryhmäsolmu sisältää
 * `kuvaus`-kentässä tutkintonimikkeen nimen **sellaisenaan** (esim. osaamisala
 * `3133` "Lymfahieronnan osaamisala" → kuvaus *"Lymfahieroja (EAT)"* → nimike
 * `30072`).
 *
 * Tämä **ei** ole sama kuin epäluotettava osaamisalan ja nimikkeen nimien
 * vapaa vertailu, jota ei käytetä: vertaamme vain
 * perusteen tekijöiden rakennepuuhun kirjaamaa nimike-nimeä täsmälleen samaan
 * tutkintonimikkeen nimeen. Mikäli täsmäystä ei löydy, nimike jää
 * osaamisalattomaksi (`null`) ja näytetään ilman osaamisalakytköstä.
 *
 * Toinen, yksikäsitteisempi kytkös on **rakenteellinen**: osa perusteista
 * (esim. media-alan ja kuvallisen ilmaisun perustutkinto OPH-1187-2025) jättää
 * `kuvaus`-kentän tyhjäksi mutta sijoittaa osaamisalaryhmän alle
 * `rooli="tutkintonimike"` -solmun, jolla on nimikkeen koodiarvo
 * (`tutkintonimike.arvo`). Tämä luetaan suoraan ilman nimivertailua.
 *
 * Palauttaa kartan `tutkintonimikeArvo → osaamisalaKoodit[]`. Sama nimike voi
 * kuulua useaan osaamisalaan (media-alan `10152` "Mediapalvelujen toteuttaja"
 * kolmessa osaamisalassa), joten arvo on lista eikä yksittäinen koodi.
 * Järjestys seuraa rakennepuuta ja koodit ovat uniikkeja.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function deriveNimikeOsaamisalaFromRakenne(data: unknown): Map<string, string[]> {
  const result = new Map<string, string[]>();
  const suoritustapa: RaakaSuoritustapa | null = findSuoritustapaWithRakenne(data);
  const rakenne = suoritustapa?.rakenne ?? null;
  if (!rakenne) return result;

  const norm = (s: string) =>
    s
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const langs = ["fi", "sv", "en"] as const;

  // Per-kieli haku normalisoidusta nimike-nimestä → tutkintonimikeArvo.
  const nimikkeet = raakaTaulukko<RaakaTutkintonimike>(
    raakaObjekti<RaakaPeruste>(data)?.tutkintonimikkeet,
  );
  const nameToArvo = new Map<string, string>();
  const tunnetutArvot = new Set<string>();
  for (const t of nimikkeet) {
    const arvo = t?.tutkintonimikeArvo != null ? String(t.tutkintonimikeArvo) : "";
    if (!arvo) continue;
    tunnetutArvot.add(arvo);
    const nimi = raakaObjekti<Record<string, unknown>>(t?.nimi);
    for (const lang of langs) {
      const nimiKielella = nimi?.[lang];
      const v = typeof nimiKielella === "string" ? norm(nimiKielella) : "";
      if (v) nameToArvo.set(`${lang}\u0000${v}`, arvo);
    }
  }
  if (tunnetutArvot.size === 0) return result;

  /** Kytke nimike osaamisalaan; ohita perusteen nimikelistalta puuttuvat. */
  const lisaaKytkos = (arvo: string, osaamisalaKoodi: string): void => {
    if (!tunnetutArvot.has(arvo)) return;
    const nykyiset = result.get(arvo);
    if (nykyiset == null) {
      result.set(arvo, [osaamisalaKoodi]);
    } else if (!nykyiset.includes(osaamisalaKoodi)) {
      nykyiset.push(osaamisalaKoodi);
    }
  };

  function walk(solmu: unknown, peritty: string | null): void {
    const node = raakaObjekti<RaakaRakenneSolmu>(solmu);
    if (!node) return;
    let osaamisalaKoodi = peritty;
    const koodi = node?.osaamisala?.osaamisalakoodiArvo;
    if (node?.rooli === "osaamisala" && koodi != null) {
      osaamisalaKoodi = String(koodi);
      const kuvaus = node?.kuvaus;
      if (isRecord(kuvaus)) {
        for (const lang of langs) {
          const kuvausKielella = kuvaus[lang];
          const v = typeof kuvausKielella === "string" ? norm(kuvausKielella) : "";
          if (!v) continue;
          const arvo = nameToArvo.get(`${lang}\u0000${v}`);
          if (arvo) {
            lisaaKytkos(arvo, osaamisalaKoodi);
            break;
          }
        }
      }
    }
    // Rakenteellinen kytkös: nimikesolmu lähimmän osaamisalaryhmän sisällä.
    if (node?.rooli === "tutkintonimike" && osaamisalaKoodi != null) {
      const nimikeArvo = node?.tutkintonimike?.arvo;
      if (nimikeArvo != null) lisaaKytkos(String(nimikeArvo), osaamisalaKoodi);
    }
    for (const c of raakaTaulukko<unknown>(node?.osat)) walk(c, osaamisalaKoodi);
  }
  walk(rakenne, null);
  return result;
}

/**
 * Luokittele yksittäinen rakennepuun ryhmäsolmu
 * pakollisuusluokkaan ottaen huomioon parent-kontekstin.
 *
 * - `rooli === "osaamisala"` + `osaamisala.osaamisalakoodiArvo` → `osaamisala_pakollinen`
 * - Ryhmänimi sisältää sanan "Valinnaiset" (case-insensitive, fi/sv/en) → `valinnainen`
 * - Ryhmänimi sisältää sanan "Pakolliset" (case-insensitive, fi/sv/en):
 *   - jos parent on jo `osaamisala_pakollinen` (tyyppi C: "Pakolliset"-ryhmä
 *     osaamisalan sisällä, esim. sote/taide) → säilytä `osaamisala_pakollinen`
 *     + osaamisalakoodi (osat ovat osaamisalakohtaisia, eivät yhteisiä)
 *   - muutoin → `yhteinen_pakollinen`
 * - Muutoin peritään parent-konteksti (lähin tunnistettu sääntö voittaa)
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function classifyRakenneGroupContext(
  solmu: unknown,
  parent: RakenneClassContext,
): RakenneClassContext {
  const node = raakaObjekti<RaakaRakenneSolmu>(solmu);
  if (node?.rooli === "osaamisala") {
    const koodi =
      typeof node?.osaamisala?.osaamisalakoodiArvo === "string"
        ? node.osaamisala.osaamisalakoodiArvo
        : node?.osaamisala?.osaamisalakoodiArvo != null
          ? String(node.osaamisala.osaamisalakoodiArvo)
          : null;
    return {
      pakollisuusLuokka: "osaamisala_pakollinen",
      osaamisalaKoodi: koodi,
    };
  }
  const nimi = node?.nimi;
  const nameStrings: string[] = [];
  if (isRecord(nimi)) {
    for (const lang of ["fi", "sv", "en"] as const) {
      const v = nimi[lang];
      if (typeof v === "string") nameStrings.push(v.toLowerCase());
    }
  }
  const VALINNAISET_TOKENS = ["valinnaiset", "valinnainen", "valbara", "optional"];
  const PAKOLLISET_TOKENS = [
    "pakolliset",
    "pakollinen",
    "obligatoriska",
    "obligatorisk",
    "mandatory",
  ];
  if (nameStrings.some((s) => VALINNAISET_TOKENS.some((t) => s.includes(t)))) {
    return { pakollisuusLuokka: "valinnainen", osaamisalaKoodi: null };
  }
  if (nameStrings.some((s) => PAKOLLISET_TOKENS.some((t) => s.includes(t)))) {
    // Tyyppi C (esim. sote/taide): "Pakolliset tutkinnon osat"
    // -ryhmä voi sijaita osaamisalaryhmän (rooli="osaamisala") sisällä,
    // tyypillisesti tutkintonimike-välitason kautta. Tällöin sen osat ovat
    // kyseisen osaamisalan pakollisia, EIVÄT yhteisiä — säilytä peritty
    // osaamisalakonteksti, jotta osaamisalarajaus toimii. Vain juuritason
    // (osaamisalan ulkopuolinen) "Pakolliset" on yhteinen_pakollinen.
    if (parent.pakollisuusLuokka === "osaamisala_pakollinen" && parent.osaamisalaKoodi) {
      return {
        pakollisuusLuokka: "osaamisala_pakollinen",
        osaamisalaKoodi: parent.osaamisalaKoodi,
      };
    }
    return { pakollisuusLuokka: "yhteinen_pakollinen", osaamisalaKoodi: null };
  }
  return parent;
}

/**
 * Rakentaa indeksin perusteen rakennepuusta: per osaamisalakoodi listataan ne
 * tutkinnon osan id:t (`_tutkinnonOsa`-kentästä viitteen kautta), jotka ovat
 * `rooli="osaamisala"`-solmun alla. Lisäksi listataan **yhteiset pakolliset**
 * osat (rakenneryhmä jonka nimi sisältää "Pakolliset" eikä ole osaamisala-
 * spesifi) sekä **valinnaiset** osat.
 *
 * Käytetään haastattelun suunnitelma-noodissa: opiskelijan osaamisalavalinta
 * suodattaa haastattelun käsiteltäväksi yhteiset pakolliset + valitun
 * osaamisalan pakolliset. "Ei vielä valittu" -tapaus ottaa vain
 * yhteiset pakolliset.
 *
 * Palauttaa myös `tuntematonGroups`-listan niistä osaamisaloista joita
 * datassa on (perusteen `osaamisalat[]`-listalla) mutta joita ei löytynyt rakenne-
 * puusta — tämä tunnistaa datavirheitä (peruste jossa osaamisala on
 * metadatassa muttei rakenteessa, tai päinvastoin).
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function buildOsaamisalaRakenneIndex(
  data: unknown,
  osaamisalat: Osaamisala[],
): {
  yhteisetPakolliset: string[];
  osaamisalaPakolliset: OsaamisalaPakollisetGroup[];
  valinnaiset: string[];
  tuntemattomat: string[];
} {
  const peruste = raakaObjekti<RaakaPeruste>(data);
  const suoritustapa: RaakaSuoritustapa | null = findSuoritustapaWithRakenne(data);
  const rakenne = suoritustapa?.rakenne ?? null;
  const viitteet = raakaTaulukko<RaakaTutkinnonOsaViite>(
    Array.isArray(peruste?.tutkinnonOsaViitteet)
      ? peruste.tutkinnonOsaViitteet
      : suoritustapa?.tutkinnonOsaViitteet,
  );
  const viiteById = new Map<string, RaakaTutkinnonOsaViite>();
  for (const v of viitteet) {
    if (v == null) continue;
    const key = `${v.id != null ? v.id : v?._id}`;
    if (key) viiteById.set(key, v);
  }

  const yhteisetPakolliset = new Set<string>();
  const osaamisalaPakollisetMap = new Map<string, Set<string>>();
  const valinnaiset = new Set<string>();
  const tuntemattomat = new Set<string>();

  function walk(solmu: unknown, ctx: RakenneClassContext): void {
    const node = raakaObjekti<RaakaRakenneSolmu>(solmu);
    if (!node) return;
    const maybeViiteId = node?._tutkinnonOsaViite;
    if (maybeViiteId != null) {
      const viite = viiteById.get(`${maybeViiteId}`);
      const unitId = viite ? `${viite?._tutkinnonOsa ?? viite?.tutkinnonOsa}` : null;
      if (!unitId) return;
      switch (ctx.pakollisuusLuokka) {
        case "yhteinen_pakollinen":
          yhteisetPakolliset.add(unitId);
          return;
        case "osaamisala_pakollinen": {
          const koodi = ctx.osaamisalaKoodi;
          if (!koodi) return;
          const setForOsaamisala = osaamisalaPakollisetMap.get(koodi) ?? new Set<string>();
          setForOsaamisala.add(unitId);
          osaamisalaPakollisetMap.set(koodi, setForOsaamisala);
          return;
        }
        case "valinnainen":
          valinnaiset.add(unitId);
          return;
        default:
          tuntemattomat.add(unitId);
          return;
      }
    }
    const nextCtx = classifyRakenneGroupContext(node, ctx);
    for (const c of raakaTaulukko<unknown>(node?.osat)) walk(c, nextCtx);
  }

  if (rakenne) {
    walk(rakenne, { pakollisuusLuokka: "tuntematon", osaamisalaKoodi: null });
  }

  // Tyyppi C (esim. sote/taide): osat jotka esiintyvät osaamisala-
  // pakollisina KAIKISSA osaamisaloissa (≥2) ovat tosiasiassa kaikille
  // pakollisia → siirrä ne yhteisiin pakollisiin ja poista osaamisala-
  // kohtaisista joukoista. Tyypeillä A/B tämä on no-op.
  const osaamisalaKoodit = osaamisalat.map((oa) => oa.koodiarvo);
  if (osaamisalaKoodit.length >= 2) {
    const kaikkiOsaamisalaIds = new Set<string>();
    for (const set of osaamisalaPakollisetMap.values()) {
      for (const id of set) kaikkiOsaamisalaIds.add(id);
    }
    for (const id of kaikkiOsaamisalaIds) {
      const esiintyyKaikissa = osaamisalaKoodit.every((k) =>
        osaamisalaPakollisetMap.get(k)?.has(id),
      );
      if (esiintyyKaikissa) {
        yhteisetPakolliset.add(id);
        for (const k of osaamisalaKoodit) osaamisalaPakollisetMap.get(k)?.delete(id);
      }
    }
  }

  const osaamisalaPakolliset: OsaamisalaPakollisetGroup[] = osaamisalat.map((oa) => ({
    osaamisalaKoodi: oa.koodiarvo,
    osaamisalaNimi: oa.nimi,
    tutkinnonOsaIds: Array.from(osaamisalaPakollisetMap.get(oa.koodiarvo) ?? new Set()),
  }));

  return {
    yhteisetPakolliset: Array.from(yhteisetPakolliset),
    osaamisalaPakolliset,
    valinnaiset: Array.from(valinnaiset),
    tuntemattomat: Array.from(tuntemattomat),
  };
}

/**
 * Rajaa annetun rakennepuun (`mapRakenneNode`-tulos) sen
 * mukaan, mikä osaamisala on opiskelijalle valittu.
 *
 * **Säännöt:**
 * - **Kun `osaamisalaKoodi == null`** (tutkinnolla ei ole
 *   osaamisaloja TAI opiskelija valitsi "Ei vielä valittu"):
 *   palautetaan vain **yhteiset pakolliset** osat (`yhteinen_pakollinen`),
 *   valinnaiset ja tuntemattomat. Osaamisala-spesifit pakolliset osat
 *   **jätetään pois**, koska ilman valintaa ei tiedetä mitä osia
 *   opiskelija aikoo suorittaa. Tämä on haastattelun rajaus;
 *   raportti kattaa koko tutkinnon `opts.sisallytaKaikkiIlmanValintaa`-
 *   valitsimella (ks. alla).
 * - **Kun `osaamisalaKoodi` on annettu**: palautetaan yhteiset pakolliset
 *   osat **PLUS** valitun osaamisalan osat; muiden osaamisalojen
 *   **kokonaiset haarat pudotetaan**.
 * - **Valinnaiset osat (`valinnainen`) ja tuntemattomat (`tuntematon`)**
 *   palautetaan AINA — niistä ei oteta kantaa osaamisalaan.
 *
 * **Tyyppi C (esim. sote/taide):** rakennepuussa sama tutkinnon osa toistuu
 * jokaisen osaamisalahaaran alla (osaamisala → tutkintonimike →
 * Pakolliset/Valinnaiset). Tämä funktio:
 *  1. **Ylentää** osat jotka esiintyvät osaamisala-pakollisina KAIKISSA
 *     osaamisaloissa (≥2) yhteisiksi pakollisiksi — ne ovat tosiasiassa
 *     kaikille pakollisia.
 *  2. **Pudottaa** valitsematta jääneet osaamisalahaarat kokonaan
 *     osaamisalaryhmän koodin perusteella (`osaamisalaKoodi`-kenttä, jonka
 *     {@link mapRakenneNode} asettaa), jolloin muiden osaamisalojen rajaus toteutuu vaikka
 *     haaroissa olisi (jaettuja) valinnaisia.
 *  3. **Deduplikoi** tutkinnon osat `tutkinnonOsaId`:n perusteella, jolloin
 *     toistuvat jaetut osat näkyvät vain kerran.
 *
 * Tuntemattomalle/olemattomalle valinnalle (koodi jota ei löydy puusta)
 * käyttäydytään kuten "ei valittu". Tyypeillä A (ei osaamisaloja) ja B
 * (osaamisalat sisaruksina, jaetut valinnaiset omassa ryhmässään) ylennys ja
 * deduplikaatio ovat no-op.
 *
 * Mikäli tuloksena oleva ryhmäsolmu jää tyhjäksi, se suodatetaan pois.
 * Juuren rakenne on aina `group`-tyyppinen.
 *
 * **`opts.sisallytaKaikkiIlmanValintaa`** koskee vain tilannetta, jossa
 * valintaa ei ole. Tällöin osaamisala-spesifit pakolliset osat säilyvät
 * **kaikista** osaamisaloista, jolloin puu kattaa koko tutkinnon kaikkine
 * vaihtoehtoineen. Valitsin on tarkoitettu raportille: osaamisalakohtaiset osat
 * rajataan pois vain haastattelusta, kun taas raportilla valinnan puuttuminen
 * ainoastaan merkitään. Valitulle osaamisalalle valitsimella ei ole vaikutusta —
 * muiden osaamisalojen rajaus pätee silloin sekä haastatteluun että raporttiin.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
/**
 * Rakennepuun ryhmänimien YTO/TOTSU-tunnistuksen token-listat. Keskitetty tähän
 * (aiemmin hajallaan `tutkintoKonfiguraatioService.ts`:ssä ja `raportti.ts`:ssä)
 * jotta YTO/TOTSU-haaran tunnistus on yhdenmukainen. Tunnistus tehdään
 * ryhmänimen perusteella eikä `pakollisuusLuokka`-kentän, koska YTO-osat
 * luokittuvat usein `tuntematon`/`valinnainen`-luokkiin.
 */
export const YTO_RYHMA_NIMI_TOKENS = [
  "yhteiset tutkinnon osat",
  "gemensamma examensdelar",
  "common units",
];
export const TOTSU_RYHMA_NIMI_TOKENS = [
  "paikalliset tutkinnon osat",
  "omat tutkinnon osat",
  "egna examensdelar",
  "custom qualification units",
];

/**
 * Täsmääkö rakennepuun solmun nimi (millä tahansa kielellä) johonkin tokeniin.
 * Hyväksyy sekä lokalisoidun `LocalizedString`-nimen (esim. raportti-noodin
 * `getTutkintoDetailsLocalized`-puu) että jo kieleen resolvoidun merkkijonon
 * (esim. suunnitelma-/kysymys-noodin `getTutkintoDetails`-puu).
 */
export function ryhmaNimiMatchesTokens(
  nimi: LocalizedString | string | null | undefined,
  tokens: string[],
): boolean {
  if (!nimi) return false;
  const matchesStr = (v: unknown): boolean => {
    if (typeof v !== "string") return false;
    const lc = v.toLowerCase();
    return tokens.some((t) => lc.includes(t));
  };
  if (typeof nimi === "string") return matchesStr(nimi);
  if (typeof nimi !== "object") return false;
  for (const lang of ["fi", "sv", "en"] as const) {
    if (matchesStr((nimi as Record<string, unknown>)[lang])) return true;
  }
  return false;
}

export function pruneRakenneByOsaamisala<T extends { type: string }>(
  node: T | null,
  osaamisalaKoodi: string | null | undefined,
  opts?: { sisallytaKaikkiIlmanValintaa?: boolean },
): T | null {
  if (!node) return null;
  const sisallytaKaikki = opts?.sisallytaKaikkiIlmanValintaa ?? false;

  // 1) Esiselaus: kerää kaikki osaamisalakoodit ja per-tutkinnonOsa
  //    osaamisalajäsenyys (osaamisala_pakollisena), jotta voidaan ylentää
  //    kaikissa osaamisaloissa esiintyvät osat yhteisiksi.
  const allOsaamisalaKoodit = new Set<string>();
  const unitMembership = new Map<string, Set<string>>();
  (function scan(n: unknown): void {
    if (!isRecord(n)) return;
    if (n.type === "unit") {
      if (n.pakollisuusLuokka === "osaamisala_pakollinen" && n.osaamisalaKoodi != null) {
        const id = String(n.tutkinnonOsaId ?? "");
        if (id) {
          const set = unitMembership.get(id) ?? new Set<string>();
          set.add(String(n.osaamisalaKoodi));
          unitMembership.set(id, set);
        }
      }
      return;
    }
    if (n.osaamisalaKoodi != null) allOsaamisalaKoodit.add(String(n.osaamisalaKoodi));
    if (Array.isArray(n.osat)) for (const c of n.osat) scan(c);
  })(node);

  const totalOsaamisala = allOsaamisalaKoodit.size;
  const promotedYhteiset = new Set<string>();
  if (totalOsaamisala >= 2) {
    for (const [id, set] of unitMembership) {
      if (set.size === totalOsaamisala) promotedYhteiset.add(id);
    }
  }

  // Valinta joka ei vastaa mitään puun osaamisalaa → kohdellaan kuten "ei
  // valittu" (ei nollata jaettua sisältöä tyyppi C:llä).
  const effectiveKoodi =
    osaamisalaKoodi != null && allOsaamisalaKoodit.has(String(osaamisalaKoodi))
      ? String(osaamisalaKoodi)
      : null;

  const seen = new Set<string>();

  function prune(n: unknown): unknown {
    if (!isRecord(n)) return null;
    if (n.type === "unit") {
      const id = String(n.tutkinnonOsaId ?? "");
      const pl = n.pakollisuusLuokka as PakollisuusLuokka | undefined;
      const koodi = n.osaamisalaKoodi as string | undefined;
      const promoted = id !== "" && promotedYhteiset.has(id);
      const effPl: PakollisuusLuokka | undefined = promoted ? "yhteinen_pakollinen" : pl;

      let include: boolean;
      if (effPl === "osaamisala_pakollinen") {
        // Ilman valintaa: haastattelu pudottaa osan, raportti säilyttää sen
        // kaikista osaamisaloista.
        include = effectiveKoodi != null ? koodi === effectiveKoodi : sisallytaKaikki;
      } else {
        // yhteinen_pakollinen | valinnainen | tuntematon (ja oletus) säilyvät.
        include = true;
      }
      if (!include) return null;

      // Deduplikoi jaetut osat (tyyppi C): sama tutkinnon osa vain kerran.
      if (id !== "") {
        if (seen.has(id)) return null;
        seen.add(id);
      }

      if (promoted) {
        // Ylennetty yhteiseksi: päivitä luokka ja poista osaamisalaKoodi.
        const { osaamisalaKoodi: _omitKoodi, ...rest } = n;
        return { ...rest, pakollisuusLuokka: "yhteinen_pakollinen" };
      }
      return n;
    }
    if (n.type === "group") {
      // Pudota kokonaan valitsematta jäänyt osaamisalahaara.
      if (
        effectiveKoodi != null &&
        n.osaamisalaKoodi != null &&
        String(n.osaamisalaKoodi) !== effectiveKoodi
      ) {
        return null;
      }
      const childrenIn = raakaTaulukko<unknown>(n.osat);
      const childrenOut = childrenIn.map((c) => prune(c)).filter((v) => v !== null);
      if (childrenOut.length === 0) return null;
      return { ...n, osat: childrenOut };
    }
    return n;
  }

  return prune(node) as T | null;
}

/**
 * Etsii ePerusteet-aineistosta sen suoritustavan, joka sisältää rakennepuun.
 * Suosii `suoritustapakoodi === "reformi"` -kohdetta, mutta palaa muihin jos
 * tarpeen.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function findSuoritustapaWithRakenne(data: unknown): RaakaSuoritustapa | null {
  const list = raakaTaulukko<RaakaSuoritustapa>(raakaObjekti<RaakaPeruste>(data)?.suoritustavat);
  const reformi = list.find((s) => s && s.suoritustapakoodi === "reformi" && s.rakenne);
  if (reformi) return reformi;
  const anyWithRakenne = list.find((s) => s?.rakenne);
  return anyWithRakenne ?? null;
}

function tryGetNodeName(node: RaakaRakenneSolmu, lang: Lang): string | null {
  const n = node?.nimi;
  if (!isRecord(n)) return null;
  const v = n[lang];
  return typeof v === "string" ? v : null;
}

function tryGetNodeNameLocalized(node: RaakaRakenneSolmu): LocalizedString | null {
  return readLocalizedString(node?.nimi);
}

/**
 * Lukee solmun `muodostumisSaanto.laajuus`-arvoista yhden numeron (suosii minimiä).
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function getLaajuusFromMuodostumisSaanto(node: unknown): number | null {
  const laajuus: RaakaLaajuus =
    raakaObjekti<RaakaRakenneSolmu>(node)?.muodostumisSaanto?.laajuus ?? {};
  const min = laajuus?.minimi;
  const max = laajuus?.maksimi;
  if (typeof min === "number") return min;
  if (typeof max === "number") return max;
  return null;
}

/**
 * Lukee solmun `muodostumisSaanto.laajuus`-arvoista laajuusalueen
 * (minimi/maksimi) erillisinä kenttinä.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function getLaajuusRange(node: unknown): { min: number | null; max: number | null } {
  const laajuus: RaakaLaajuus =
    raakaObjekti<RaakaRakenneSolmu>(node)?.muodostumisSaanto?.laajuus ?? {};
  const min = typeof laajuus?.minimi === "number" ? laajuus.minimi : null;
  const max = typeof laajuus?.maksimi === "number" ? laajuus.maksimi : null;
  return { min, max };
}

/**
 * Normalisoi ryhmäsolmun laajuusalueen ylärajan: kun ePerusteet ilmoittaa
 * kiinteälle laajuudelle sekä minimin että saman maksimin (esim. 145/145),
 * pudotetaan `max` pois (`null`), jottei raportissa näy turhaa "145-145"-aluetta
 * vaan pelkkä "145". Aito vaihteluväli (esim. 40-60) säilyy ennallaan.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function normalizeLaajuusMax(min: number | null, max: number | null): number | null {
  return min != null && max != null && min === max ? null : max;
}

/**
 * Rekursiivinen rakennesolmun mappaaja: muuntaa ePerusteet-rakennepuun
 * Aimon sisäiseen muotoon, jossa kukin solmu on joko `group` (lapsia)
 * tai `unit` (yksi tutkinnon osa).
 *
 * Suodattaa pois solmut, joiden `koodiArvo` on `poistetutKoodit`-joukossa,
 * sekä tyhjät ryhmät (joilla ei ole ainoatakaan mapattua lasta).
 *
 * Unit-solmuihin liitetään `pakollisuusLuokka` ja `osaamisalaKoodi`
 * (jos `osaamisala_pakollinen`). Luokitus johdetaan rakennepuun
 * parent-ryhmistä {@link classifyRakenneGroupContext}-säännöillä.
 * Parameter `parentCtx` antaa juurikutsulle alustavan kontekstin
 * (`pakollisuusLuokka: "tuntematon"`), ja rekursio päivittää sen lähimmän
 * tunnistetun ryhmän mukaan.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function mapRakenneNode(
  solmu: unknown,
  lang: Lang,
  viiteById: Map<string, RaakaTutkinnonOsaViite>,
  osaById: Map<string, RaakaTutkinnonOsa>,
  poistetutKoodit: Set<string>,
  parentCtx: RakenneClassContext = { pakollisuusLuokka: "tuntematon", osaamisalaKoodi: null },
  isRoot = true,
): RakenneNode | null {
  const node = raakaObjekti<RaakaRakenneSolmu>(solmu);
  if (!node) return null;
  const maybeViiteId = node?._tutkinnonOsaViite;
  if (maybeViiteId != null) {
    const viite = viiteById.get(`${maybeViiteId}`);
    const unitId = `${viite?._tutkinnonOsa ?? viite?.tutkinnonOsa}`;
    const unitObj = osaById.get(unitId);
    if (!viite || !unitObj) return null;
    const summary = mapTutkinnonOsaSummary(unitObj, viite, lang);
    if (summary.koodiArvo != null && poistetutKoodit.has(summary.koodiArvo)) return null;
    const unit: RakenneNodeUnit = {
      type: "unit",
      ...summary,
      pakollisuusLuokka: parentCtx.pakollisuusLuokka,
      ...(parentCtx.osaamisalaKoodi != null && { osaamisalaKoodi: parentCtx.osaamisalaKoodi }),
    };
    return unit;
  }
  const { min, max } = getLaajuusRange(node);
  // Juurisolmu vastaa koko tutkinnon muodostumista ja on raportissa päällekkäinen
  // tutkinto-otsikon (nimi + kokonaislaajuus) kanssa, joten sille ei aseteta
  // näytettävää nimeä. Tämä estää myös sen, että puutteellisesti lokalisoitu
  // juuren nimi (esim. ePerusteet-placeholder "xx grundexamen", joka on vain
  // ruotsiksi) vuotaisi raporttiin.
  const name = isRoot ? null : (tryGetNodeName(node, lang) ?? null);
  const nextCtx = classifyRakenneGroupContext(node, parentCtx);
  const children = raakaTaulukko<unknown>(node?.osat);
  const mappedChildren: RakenneNode[] = children
    .map((c) => mapRakenneNode(c, lang, viiteById, osaById, poistetutKoodit, nextCtx, false))
    .filter((n): n is RakenneNode => n !== null);
  if (mappedChildren.length === 0) return null;
  // Merkitse osaamisalaryhmä koodillaan, jotta pruneRakenneByOsaamisala
  // voi pudottaa kokonaan valitsematta jääneet osaamisalahaarat (tyyppi C).
  const osaamisalaKoodi =
    node?.rooli === "osaamisala" && nextCtx.osaamisalaKoodi != null
      ? nextCtx.osaamisalaKoodi
      : null;
  const group: RakenneNodeGroup = {
    type: "group",
    nimi: name,
    laajuusMin: min,
    laajuusMax: normalizeLaajuusMax(min, max),
    ...(osaamisalaKoodi != null && { osaamisalaKoodi }),
    osat: mappedChildren,
  };
  return group;
}

/**
 * Solmun tyyppi {@link mapRakenneNode}-funktion palautuksessa: nimet on
 * resolvoitu pyydetylle kielelle (vrt. {@link RakenneNodeLocalized}).
 */
export interface RakenneNodeUnit {
  type: "unit";
  tutkinnonOsaId: number | null;
  koodiArvo: string | null;
  nimi: string;
  laajuus: number | null;
  jarjestys?: number | null;
  ammattitaidonOsoittamistavat?: string | null;
  ammattitaitovaatimustenKohdealueet?: string[];
  /** Rakennepuusta päätelty pakollisuusluokka. */
  pakollisuusLuokka: PakollisuusLuokka;
  /** Osaamisalan koodiarvo, jos `pakollisuusLuokka === "osaamisala_pakollinen"`. */
  osaamisalaKoodi?: string | null;
}
export interface RakenneNodeGroup {
  type: "group";
  nimi: string | null;
  laajuusMin: number | null;
  laajuusMax: number | null;
  /** Osaamisalaryhmän koodiarvo (ks. {@link RakenneNodeLocalizedGroup}). */
  osaamisalaKoodi?: string | null;
  osat: RakenneNode[];
}
export type RakenneNode = RakenneNodeUnit | RakenneNodeGroup;

/**
 * Solmun tyyppi {@link mapRakenneNodeLocalized}-funktion palautuksessa. Rakenne
 * on yhteensopiva `@ostu/models`-paketin `RaporttiOsaaminenKohta`-tyypin
 * kanssa ePerusteet-osien (`nimi` `LocalizedString`-muodossa) osalta. Yksiköiltä
 * puuttuu `taso`/`analyysi`-kentät, jotka raportti-noodi liittää myöhemmin.
 */
export interface RakenneNodeLocalizedUnit {
  type: "unit";
  tutkinnonOsaId: number | null;
  koodiArvo: string | null;
  nimi: LocalizedString;
  laajuus: number | null;
  jarjestys: number | null;
  ammattitaidonOsoittamistavat: LocalizedString | null;
  ammattitaitovaatimustenKohdealueet: LocalizedString[];
  /** Rakennepuusta päätelty pakollisuusluokka. */
  pakollisuusLuokka: PakollisuusLuokka;
  /** Osaamisalan koodiarvo, jos `pakollisuusLuokka === "osaamisala_pakollinen"`. */
  osaamisalaKoodi?: string | null;
}
export interface RakenneNodeLocalizedGroup {
  type: "group";
  nimi: LocalizedString | null;
  laajuusMin: number | null;
  laajuusMax: number | null;
  /**
   * Osaamisalaryhmän (`rooli="osaamisala"`) koodiarvo, jos solmu
   * on osaamisalaryhmä. Muilla ryhmillä kenttä puuttuu.
   * {@link pruneRakenneByOsaamisala} käyttää tätä pudottaakseen kokonaan
   * valitsematta jääneet osaamisalahaarat (tyyppi C: sote/taide).
   */
  osaamisalaKoodi?: string | null;
  osat: RakenneNodeLocalized[];
}
export type RakenneNodeLocalized = RakenneNodeLocalizedUnit | RakenneNodeLocalizedGroup;

/**
 * Sama kuin {@link mapRakenneNode}, mutta säilyttää tutkinnon osien ja
 * ryhmien nimet `LocalizedString`-muodossa kaikilla saatavilla olevilla
 * kielillä. Palauttaa `null` jos solmua ei ole tai ryhmälle ei jää
 * yhtäkään lasta (esim. suodatuksen jälkeen).
 *
 * Unit-solmut saavat `pakollisuusLuokka`-kentän (ja mahdollisesti
 * `osaamisalaKoodi`-kentän) rakennepuun parent-ryhmien perusteella, ks.
 * {@link classifyRakenneGroupContext}.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function mapRakenneNodeLocalized(
  solmu: unknown,
  viiteById: Map<string, RaakaTutkinnonOsaViite>,
  osaById: Map<string, RaakaTutkinnonOsa>,
  poistetutKoodit: Set<string>,
  parentCtx: RakenneClassContext = { pakollisuusLuokka: "tuntematon", osaamisalaKoodi: null },
  isRoot = true,
): RakenneNodeLocalized | null {
  const node = raakaObjekti<RaakaRakenneSolmu>(solmu);
  if (!node) return null;
  const maybeViiteId = node?._tutkinnonOsaViite;
  if (maybeViiteId != null) {
    const viite = viiteById.get(`${maybeViiteId}`);
    const unitId = `${viite?._tutkinnonOsa ?? viite?.tutkinnonOsa}`;
    const unitObj = osaById.get(unitId);
    if (!viite || !unitObj) return null;
    const summary = mapTutkinnonOsaSummaryLocalized(unitObj, viite);
    if (summary.koodiArvo != null && poistetutKoodit.has(summary.koodiArvo)) return null;
    return {
      type: "unit",
      ...summary,
      pakollisuusLuokka: parentCtx.pakollisuusLuokka,
      ...(parentCtx.osaamisalaKoodi != null && { osaamisalaKoodi: parentCtx.osaamisalaKoodi }),
    };
  }
  const { min, max } = getLaajuusRange(node);
  // Juurisolmu = tutkinnon muodostuminen → ei näytettävää nimeä (ks. mapRakenneNode).
  const name = isRoot ? null : tryGetNodeNameLocalized(node);
  const nextCtx = classifyRakenneGroupContext(node, parentCtx);
  const children = raakaTaulukko<unknown>(node?.osat);
  const mappedChildren = children
    .map((c) => mapRakenneNodeLocalized(c, viiteById, osaById, poistetutKoodit, nextCtx, false))
    .filter((v): v is RakenneNodeLocalized => v !== null);
  if (mappedChildren.length === 0) return null;
  // Merkitse osaamisalaryhmä koodillaan (ks. mapRakenneNode).
  const osaamisalaKoodi =
    node?.rooli === "osaamisala" && nextCtx.osaamisalaKoodi != null
      ? nextCtx.osaamisalaKoodi
      : null;
  return {
    type: "group",
    nimi: name,
    laajuusMin: min,
    laajuusMax: normalizeLaajuusMax(min, max),
    ...(osaamisalaKoodi != null && { osaamisalaKoodi }),
    osat: mappedChildren,
  };
}

/**
 * Perusteen yleiskuvauksen (`suorittaneenOsaaminen`,
 * `tyotehtavatJoissaVoiToimia`) muunto LLM-kehotteeseen sopivaksi
 * pelkkätekstiksi. Kieli resolvoidaan pyydetylle kielelle (fallback `fi`),
 * kappale- ja listarajat muuttuvat virkerajoiksi ja HTML-tagit riisutaan.
 *
 * Tekstit kuvaavat **koko tutkintoa**, eivät yksittäistä osaamisalaa:
 * ePerusteet ei tarjoa osaamisalakohtaisia kuvauksia luotettavasti
 * koneellisesti eroteltavassa muodossa. Palauttaa tyhjän merkkijonon, jos
 * kenttä puuttuu — esimerkiksi ennen kuin peruste on päivitetty ePerusteista
 * karsintalogiikan muutoksen jälkeen.
 *
 * @internal Julkistettu yksikkötestien käyttöön.
 */
export function perusteKuvausTeksti(value: unknown, lang: Lang): string {
  const html = resolveLocalizedString((value ?? null) as LocalizedString | null, lang, "fi");
  if (!html) return "";
  return (
    html
      // Lohkotagien sulut ovat kappale- ja luettelorajoja.
      .split(/<\/(?:p|li|h[1-6]|div)>/i)
      .map((osa) =>
        osa
          .replace(/<[^>]*>/g, " ")
          .replace(/&nbsp;/gi, " ")
          .replace(/\s+/g, " ")
          // Tagien tilalle jäänyt väli ei saa erottaa välimerkkiä sanasta.
          .replace(/\s+([.,;:!?])/g, "$1")
          .trim(),
      )
      .filter((osa) => osa.length > 0)
      // Luettelon alkiot ovat harvoin virkkeitä ("työskentelee tiimissä"), joten
      // päättämätön pala jatkuu puolipisteellä eikä pisteellä.
      .map((osa) => (/[.!?:;]$/.test(osa) ? osa : `${osa};`))
      .join(" ")
      .replace(/;$/, ".")
  );
}

/**
 * Rakentaa tutkinnon lokalisoidut yksityiskohdat **jo ladatusta** ePerusteet-
 * datasta (ei I/O:ta). Tämä on {@link EperusteetService.getTutkintoDetailsLocalized}-
 * funktion puhdas ydin, jota pääkäyttäjän hallinta käyttää esikatseluun
 * (peruste haetaan ePerusteetista mutta ei vielä talleteta).
 *
 * @param data Karsittu/raaka perusteen JSON
 * @param options.config Pääkäyttäjän osaamisala-rajaus (oletus: ei rajausta)
 * @param options.poistetutKoodit Rakenteesta pois suodatettavat tutkinnon osa
 *   -koodit (oletus: tyhjä)
 * @param options.totsuData Karsittu/raaka TOTSU-aineisto omille tutkinnon osille
 */
export function buildTutkintoDetailsLocalizedFromData(
  data: unknown,
  options?: {
    config?: TutkintoConfig;
    poistetutKoodit?: Set<string>;
    totsuData?: unknown;
  },
): {
  id: number | null;
  nimi: LocalizedString;
  tutkintonimikkeet: {
    id: string;
    nimi: LocalizedString;
    tutkintonimikeArvo: string;
    osaamisalaKoodi: string | null;
  }[];
  laajuus: number | null;
  laajuusYksikko: string | null;
  rakenne: RakenneNodeLocalized | null;
  osaamisalat: Osaamisala[];
  voimaantulo: number | null;
} {
  const poistetutKoodit = options?.poistetutKoodit ?? new Set<string>();
  const base = EperusteetService.mapTutkintoLocalized(data, options?.config);

  // Komposiitti-id (osaamisala + nimike), koska sama nimikearvo voi esiintyä
  // usean osaamisalan alla erillisinä valittavina pareina.
  const tutkintonimikkeet = base.tutkintonimikkeet.map((t) => ({
    id: `${t.osaamisalaKoodi ?? ""}:${t.tutkintonimikeArvo}`,
    nimi: t.nimi,
    tutkintonimikeArvo: t.tutkintonimikeArvo,
    osaamisalaKoodi: t.osaamisalaKoodi,
  }));

  const peruste = raakaObjekti<RaakaPeruste>(data);
  const suoritustapa: RaakaSuoritustapa | null = findSuoritustapaWithRakenne(data);
  const rakenne = suoritustapa?.rakenne ?? null;
  const unit =
    (suoritustapa?.laajuusYksikko as string) ?? (peruste?.laajuusYksikko as string) ?? null;
  const totalLaajuus = rakenne ? getLaajuusFromMuodostumisSaanto(rakenne) : null;

  const viitteetArr = raakaTaulukko<RaakaTutkinnonOsaViite>(
    Array.isArray(peruste?.tutkinnonOsaViitteet)
      ? peruste.tutkinnonOsaViitteet
      : suoritustapa?.tutkinnonOsaViitteet,
  );
  const osatArr = raakaTaulukko<RaakaTutkinnonOsa>(
    Array.isArray(peruste?.tutkinnonOsat) ? peruste.tutkinnonOsat : suoritustapa?.tutkinnonOsat,
  );
  const viiteById = new Map<string, RaakaTutkinnonOsaViite>();
  for (const v of viitteetArr) {
    if (v == null) continue;
    const key = `${v.id != null ? v.id : v?._id}`;
    if (key) viiteById.set(key, v);
  }
  const osaById = new Map<string, RaakaTutkinnonOsa>();
  for (const u of osatArr) {
    if (u == null) continue;
    const key = `${u.id != null ? u.id : u?._id}`;
    if (key) osaById.set(key, u);
  }

  const rakenneTree = rakenne
    ? mapRakenneNodeLocalized(rakenne, viiteById, osaById, poistetutKoodit)
    : null;

  const totsuData = options?.totsuData ?? null;
  if (totsuData && rakenneTree && rakenneTree.type === "group") {
    const totsuOsat = raakaTaulukko<RaakaTotsuOsa>(
      raakaObjekti<RaakaTotsu>(totsuData)?.tutkinnonOsat,
    );
    const omaUnits = totsuOsat
      .map((item) => mapOmaTutkinnonOsaLocalized(item))
      .filter((u): u is NonNullable<ReturnType<typeof mapOmaTutkinnonOsaLocalized>> => u !== null)
      .filter((u) => u.koodiArvo == null || !poistetutKoodit.has(u.koodiArvo));

    if (omaUnits.length > 0) {
      const omaGroupName: LocalizedString = {
        fi: "Paikalliset tutkinnon osat",
        sv: "Egna examensdelar",
        en: "Custom qualification units",
      };
      const omaTotalLaajuus = omaUnits.reduce((sum, u) => sum + (u.laajuus ?? 0), 0) || null;
      const omaGroup: RakenneNodeLocalizedGroup = {
        type: "group",
        nimi: omaGroupName,
        laajuusMin: omaTotalLaajuus,
        laajuusMax: null,
        osat: omaUnits.map((u) => ({
          type: "unit",
          ...u,
          pakollisuusLuokka: "yhteinen_pakollinen" as const,
        })),
      };
      rakenneTree.osat.push(omaGroup);
    }
  }

  return {
    id: base.id,
    nimi: base.nimi,
    tutkintonimikkeet,
    laajuus: totalLaajuus,
    laajuusYksikko: unit,
    rakenne: rakenneTree,
    osaamisalat: base.osaamisalat,
    voimaantulo: base.voimaantulo,
  };
}

/** {@link EperusteetService.getTutkintoDetails}-funktion palautus: nimet pyydetyllä kielellä. */
export interface TutkintoDetails {
  id: number | null;
  nimi: string;
  tutkintonimikkeet: { id: string; nimi: string }[];
  laajuus: number | null;
  laajuusYksikko: string | null;
  rakenne: RakenneNode | null;
  osaamisalat: Osaamisala[];
  voimaantulo: number | null;
  suorittaneenOsaaminen: string;
  tyotehtavatJoissaVoiToimia: string;
}

export const EperusteetService = {
  /**
   * Lukee karsitun ePerusteet/TOTSU-aineiston. Ensisijaisesti tietokannasta,
   * ja palaa levyhakemistoon vain jos DB ei ole käytettävissä tai
   * riviä ei löydy (yksikkötestit `__setEperusteetDirForTests` + fikstuurit).
   */
  async readEperusteetFile(basename: string): Promise<unknown> {
    const fromDb = await readEperusteetFromDb(basename);
    if (fromDb != null) return fromDb;
    const file = path.join(getEperusteetDir(), `${basename}.json`);
    const raw = await readFile(file, "utf-8");
    return JSON.parse(raw);
  },

  mapTutkinto(data: unknown, lang: Lang, config?: TutkintoConfig) {
    const d = raakaObjekti<RaakaPeruste>(data);
    const nimi = requireLocale(d?.nimi, lang, "nimi");
    // Osaamisalat luetaan perusteesta ja suodatetaan
    // pääkäyttäjän rajauksella ennen UIApp:lle välittämistä.
    const perusteenOsaamisalat = parseOsaamisalat(d);
    // Kytkemättömät nimikkeet monistetaan jokaiselle osaamisalalle,
    // jotta opiskelijan valinta vastaa pääkäyttäjän karsimaa hierarkiaa.
    const nimikkeetMeta = expandNimikkeetAcrossOsaamisalat(
      mapTutkintonimikkeetWithOsaamisala(d),
      perusteenOsaamisalat,
    );
    const osaamisalat = applyOsaamisalaConfig(perusteenOsaamisalat, config);
    const kaikkiNimikkeet: {
      nimi: string;
      tutkintonimikeArvo: string;
      osaamisalaKoodi: string | null;
    }[] = nimikkeetMeta.map((meta, i) => ({
      nimi: requireLocale(meta.nimi, lang, `tutkintonimikkeet[${i}].nimi`),
      tutkintonimikeArvo: meta.tutkintonimikeArvo,
      osaamisalaKoodi: meta.osaamisalaKoodi,
    }));
    // Nimikelista seuraa osaamisalarajausta — pois rajatun osaamisalan
    // nimikkeet eivät näy. Pääkäyttäjän nimikekohtainen rajaus piilottaa
    // myös yksittäisiä nimikkeitä.
    const tutkintonimikkeet = filterNimikkeetByConfig(
      filterNimikkeetByOsaamisala(kaikkiNimikkeet, perusteenOsaamisalat, osaamisalat),
      config,
    );
    const voimaantulo = readVoimaantulo(d);
    return { id: d?.id ?? null, nimi, tutkintonimikkeet, osaamisalat, voimaantulo };
  },

  /**
   * Sama kuin {@link mapTutkinto}, mutta palauttaa tutkinnon ja sen
   * tutkintonimikkeet `LocalizedString`-muodossa kaikilla saatavilla olevilla
   * kielillä. Toisin kuin yksikielinen versio, tämä **ei heitä virhettä**, vaikka
   * jokin kielikohtainen arvo puuttuisi — kutsuja tekee fallback-päätöksen
   * `resolveLocalizedString`-apurilla. Rinnakkaismetodia käyttää erityisesti
   * PDF-renderöinti.
   *
   * Palautukseen lisätään osaamisalat ja tutkintonimikkeiden
   * osaamisala-kytkös, mikäli peruste niitä sisältää. Kentät ovat aina läsnä
   * (osaamisalat tyhjänä listana jos perusteella ei ole osaamisaloja),
   * mikä yksinkertaistaa kuluttajien fallback-logiikkaa.
   */
  mapTutkintoLocalized(
    data: unknown,
    config?: TutkintoConfig,
  ): {
    id: number | null;
    nimi: LocalizedString;
    tutkintonimikkeet: {
      nimi: LocalizedString;
      tutkintonimikeArvo: string;
      osaamisalaKoodi: string | null;
    }[];
    osaamisalat: Osaamisala[];
    voimaantulo: number | null;
    diaarinumero: string | null;
    totsuId: string | null;
  } {
    const d = raakaObjekti<RaakaPeruste>(data);
    const nimi = readLocalizedString(d?.nimi) ?? {};
    const perusteenOsaamisalat = parseOsaamisalat(d);
    // Kytkemättömät nimikkeet monistetaan jokaiselle osaamisalalle
    // (ePerusteet ei tarjoa hierarkiaa) — pääkäyttäjä karsii oikean puun.
    const nimikkeetMeta = expandNimikkeetAcrossOsaamisalat(
      mapTutkintonimikkeetWithOsaamisala(d),
      perusteenOsaamisalat,
    );
    const osaamisalat = applyOsaamisalaConfig(perusteenOsaamisalat, config);
    // Nimikelista seuraa osaamisalarajausta — pois rajatun osaamisalan
    // nimikkeet eivät näy. Pääkäyttäjän nimikekohtainen rajaus piilottaa
    // myös yksittäisiä nimikkeitä.
    const tutkintonimikkeet = filterNimikkeetByConfig(
      filterNimikkeetByOsaamisala(
        nimikkeetMeta.map((meta) => ({
          nimi: meta.nimi,
          tutkintonimikeArvo: meta.tutkintonimikeArvo,
          osaamisalaKoodi: meta.osaamisalaKoodi,
        })),
        perusteenOsaamisalat,
        osaamisalat,
      ),
      config,
    );
    const voimaantulo = readVoimaantulo(d);
    const diaarinumero = typeof d?.diaarinumero === "string" ? d.diaarinumero : null;
    const totsuId = config?.totsuId ?? null;
    return {
      id: d?.id ?? null,
      nimi,
      tutkintonimikkeet,
      osaamisalat,
      voimaantulo,
      diaarinumero,
      totsuId,
    };
  },

  resolveTutkinnonNimiFromData(data: unknown, primaryLang: Lang): string {
    try {
      const name = EperusteetService.mapTutkinto(data, primaryLang).nimi;
      if (typeof name === "string" && name.trim()) return name.trim();
    } catch {}
    const fallbackOrder: Lang[] = ["fi", "sv", "en"].filter((l) => l !== primaryLang) as Lang[];
    for (const lang of fallbackOrder) {
      try {
        const name = EperusteetService.mapTutkinto(data, lang).nimi;
        if (typeof name === "string" && name.trim()) return name.trim();
      } catch {}
    }
    const raw = raakaObjekti<RaakaPeruste>(data)?.nimi;
    if (isRecord(raw)) {
      for (const key of [primaryLang, ...fallbackOrder]) {
        const v = raw[key];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
    }
    return "";
  },

  /**
   * Palauttaa kaikki opiskelijalle näytettävät tutkinnot. Vanhentuneet
   * perusteversiot (`voimassaoloLoppuu` jo mennyt) suodatetaan pois.
   * Pääkäyttäjän osaamisala-rajaus sovelletaan kunkin
   * tutkinnon osaamisaloihin {@link mapTutkinto}-funktiossa.
   */
  async getAllTutkinnot(lang: Lang) {
    const configs = await lataaTutkintoConfig();
    const items = await Promise.all(
      configs.map(async (q) => ({
        config: q,
        data: await EperusteetService.readEperusteetFile(q.id),
      })),
    );
    return items
      .filter(({ data }) => isPerusteVoimassa(data))
      .map(({ data, config }) => EperusteetService.mapTutkinto(data, lang, config));
  },

  /**
   * Sama kuin {@link getAllTutkinnot}, mutta palauttaa tutkintojen nimet ja
   * tutkintonimikkeet `LocalizedString`-muodossa kaikilla saatavilla olevilla
   * kielillä. Soveltuu UIApp:n tutkintovalitsimelle silloin, kun valitsimen
   * käyttöliittymäkieli halutaan resolvoida vasta renderöinnissä.
   *
   * Vanhentuneet perusteversiot suodatetaan pois.
   * Pääkäyttäjän osaamisala-rajaus sovelletaan.
   */
  async getAllTutkinnotLocalized(): Promise<TutkinnotResponse> {
    const configs = await lataaTutkintoConfig();
    const items = await Promise.all(
      configs.map(async (q) => ({
        config: q,
        data: await EperusteetService.readEperusteetFile(q.id),
      })),
    );

    // Ryhmittele profiilit tutkinnon (perusteen) alle. Tutkinto näkyy
    // opiskelijalle vain jos peruste on voimassa ja sillä on vähintään
    // yksi aktiivinen profiili.
    const byPeruste = new Map<string, { data: unknown; configs: TutkintoConfig[] }>();
    for (const { data, config } of items) {
      if (!isPerusteVoimassa(data)) continue;
      let entry = byPeruste.get(config.id);
      if (!entry) {
        entry = { data, configs: [] };
        byPeruste.set(config.id, entry);
      }
      entry.configs.push(config);
    }

    const tutkinnot: TutkinnotResponse = [];
    for (const { data, configs: perusteConfigs } of byPeruste.values()) {
      const peruste = raakaObjekti<RaakaPeruste>(data);
      const nimi = readLocalizedString(peruste?.nimi) ?? {};
      const voimaantulo = readVoimaantulo(data);
      const diaarinumero = typeof peruste?.diaarinumero === "string" ? peruste.diaarinumero : null;
      const profiilit = perusteConfigs
        .filter((c) => c.profiiliId != null)
        // Pääkäyttäjän asettama järjestys; tasapelin ratkaisee profiili-id.
        .sort(
          (a, b) =>
            (a.jarjestys ?? 0) - (b.jarjestys ?? 0) || (a.profiiliId ?? 0) - (b.profiiliId ?? 0),
        )
        .map((c) => {
          const m = EperusteetService.mapTutkintoLocalized(data, c);
          return {
            id: c.profiiliId as number,
            nimi: c.nimi ?? {},
            tutkintonimikkeet: m.tutkintonimikkeet,
            osaamisalat: m.osaamisalat,
          };
        });
      // TOTSU on tutkinnon (perusteen) tasolla, jaettu kaikkien profiilien
      // kesken — luetaan ensimmäisestä konfiguraatiosta (kaikilla sama).
      const totsuId = perusteConfigs.find((c) => c.totsuId != null)?.totsuId ?? null;
      tutkinnot.push({
        id: peruste?.id ?? null,
        nimi,
        voimaantulo,
        diaarinumero,
        totsuId,
        profiilit,
      });
    }
    return tutkinnot;
  },

  /**
   * Palauttaa konfiguraation mukaisten **opiskelijavalittavissa** olevien
   * tutkintojen id:t. Vanhentuneet perusteversiot
   * (`voimassaoloLoppuu` jo mennyt) suodatetaan pois — niitä ei voi
   * käynnistää haastatteluna, vaikka konfiguraatiossa olisivatkin.
   */
  async getValidProfiiliIds(): Promise<string[]> {
    const configs = await lataaTutkintoConfig();
    const items = await Promise.all(
      configs.map(async (q) => ({
        profiiliId: q.profiiliId,
        data: await EperusteetService.readEperusteetFile(q.id),
      })),
    );
    return items
      .filter(({ data, profiiliId }) => profiiliId != null && isPerusteVoimassa(data))
      .map(({ profiiliId }) => String(profiiliId));
  },

  async isValidProfiiliId(id: string): Promise<boolean> {
    const ids = await EperusteetService.getValidProfiiliIds();
    return ids.includes(id);
  },

  /**
   * Hae profiilin konfiguraatio surrogaattitunnisteella. Käytetään mm.
   * haastattelun aloituksessa perusteen (analytiikan tutkintoId) resolvointiin
   * profiili-id:stä. `null` jos profiilia ei löydy aktiivisista.
   */
  async getTutkintoConfigForProfiili(profiiliId: string): Promise<TutkintoConfig | null> {
    const configs = await lataaTutkintoConfig();
    return configs.find((c) => String(c.profiiliId) === profiiliId) ?? null;
  },

  /** @deprecated Käytä moduuli-tason `mapTutkinnonOsaSummary`-funktiota. */
  mapTutkinnonOsaSummary(unit: unknown, viite: unknown, lang: Lang) {
    return mapTutkinnonOsaSummary(unit, viite, lang);
  },

  /**
   * Palauttaa tutkinnon yksityiskohtaiset tiedot yhdistelemällä perusteen,
   * mahdollisen TOTSU-aineiston ja tutkintokonfiguraation.
   *
   * Funktio muodostaa yhden yhtenäisen näkymän tutkinnosta:
   * - perustiedot ja tutkintonimikkeet
   * - tutkinnon kokonaislaajuus ja laajuusyksikkö
   * - puumainen `rakenne`, jossa solmut ovat joko ryhmiä tai tutkinnon osia
   * - mahdolliset "paikalliset tutkinnon osat" TOTSU-aineistosta lisättynä rakenteeseen
   *
   * Konfiguraation perusteella pois rajatut osat suodatetaan pois ennen
   * lopullisen rakenteen palauttamista (ks. {@link poistetutKooditFromConfig}).
   * Kehityksessä data luetaan `app/eperusteet`-hakemistosta ja tuotannossa
   * `data/eperusteet`-hakemistosta.
   *
   * @param id Tutkinnon peruste-id, jolla välimuistitettu JSON-tiedosto haetaan
   * @param lang Ensisijainen kieli lokalisoitujen kenttien lukemiseen
   * @returns Tutkinnon yhdistetty kuvaus, jota käytetään mm. haastattelun suunnittelussa
   *          ja raportoinnissa
   * @throws Heittää, jos peruste- tai totsu-tiedostoa ei löydy, JSON on virheellinen tai
   *         pakollinen lokalisoitu kenttä puuttuu
   */
  async getTutkintoDetails(id: string, lang: Lang): Promise<TutkintoDetails> {
    // `id` on profiilin tunniste; peruste resolvoidaan profiilin konfiguraatiosta.
    const configs = await lataaTutkintoConfig();
    const config =
      configs.find((q) => String(q.profiiliId) === id) ?? configs.find((q) => q.id === id);
    const perusteId = config?.id ?? id;
    const data = await EperusteetService.readEperusteetFile(perusteId);
    const peruste = raakaObjekti<RaakaPeruste>(data);
    const poistetutKoodit = poistetutKooditFromConfig(config);

    const base = EperusteetService.mapTutkinto(data, lang, config);

    const tutkintonimikkeet = raakaTaulukko<RaakaTutkintonimike>(peruste?.tutkintonimikkeet).map(
      (t, i) => ({
        id: `${t?.tutkintonimikeArvo ?? t?.tutkintonimike?.arvo ?? ""}`,
        nimi: requireLocale(t?.nimi, lang, `tutkintonimikkeet[${i}].nimi`),
      }),
    );

    const suoritustapa: RaakaSuoritustapa | null = findSuoritustapaWithRakenne(data);
    const rakenne = suoritustapa?.rakenne ?? null;
    const unit =
      (suoritustapa?.laajuusYksikko as string) ?? (peruste?.laajuusYksikko as string) ?? null;
    const totalLaajuus = rakenne ? getLaajuusFromMuodostumisSaanto(rakenne) : null;

    const viitteetArr = raakaTaulukko<RaakaTutkinnonOsaViite>(
      Array.isArray(peruste?.tutkinnonOsaViitteet)
        ? peruste.tutkinnonOsaViitteet
        : suoritustapa?.tutkinnonOsaViitteet,
    );
    const osatArr = raakaTaulukko<RaakaTutkinnonOsa>(
      Array.isArray(peruste?.tutkinnonOsat) ? peruste.tutkinnonOsat : suoritustapa?.tutkinnonOsat,
    );
    const viiteById = new Map<string, RaakaTutkinnonOsaViite>();
    for (const v of viitteetArr) {
      if (v == null) continue;
      const key = `${v.id != null ? v.id : v?._id}`;
      if (key) viiteById.set(key, v);
    }
    const osaById = new Map<string, RaakaTutkinnonOsa>();
    for (const u of osatArr) {
      if (u == null) continue;
      const key = `${u.id != null ? u.id : u?._id}`;
      if (key) osaById.set(key, u);
    }

    const rakenneTree: RakenneNode | null = rakenne
      ? mapRakenneNode(rakenne, lang, viiteById, osaById, poistetutKoodit)
      : null;

    if (config?.totsuId && rakenneTree) {
      const totsuData = await EperusteetService.readEperusteetFile(config.totsuId);
      const totsuOsat = raakaTaulukko<RaakaTotsuOsa>(
        raakaObjekti<RaakaTotsu>(totsuData)?.tutkinnonOsat,
      );
      const omaUnits = totsuOsat
        .map((item) => mapOmaTutkinnonOsa(item, lang))
        .filter((u): u is NonNullable<ReturnType<typeof mapOmaTutkinnonOsa>> => u !== null)
        .filter((u) => u.koodiArvo == null || !poistetutKoodit.has(u.koodiArvo));

      if (omaUnits.length > 0) {
        const omaGroupNames: Record<Lang, string> = {
          fi: "Paikalliset tutkinnon osat",
          sv: "Egna examensdelar",
          en: "Custom qualification units",
        };
        const omaTotalLaajuus = omaUnits.reduce((sum, u) => sum + (u.laajuus ?? 0), 0) || null;
        const omaGroup: RakenneNodeGroup = {
          type: "group",
          nimi: omaGroupNames[lang] ?? omaGroupNames.fi,
          laajuusMin: omaTotalLaajuus,
          laajuusMax: null,
          osat: omaUnits.map((u) => ({
            type: "unit",
            ...u,
            pakollisuusLuokka: "yhteinen_pakollinen" as const,
          })),
        };
        if ("osat" in rakenneTree && Array.isArray(rakenneTree.osat)) {
          rakenneTree.osat.push(omaGroup);
        }
      }
    }

    return {
      id: base.id,
      nimi: base.nimi,
      tutkintonimikkeet,
      laajuus: totalLaajuus,
      laajuusYksikko: unit,
      rakenne: rakenneTree,
      osaamisalat: base.osaamisalat,
      voimaantulo: base.voimaantulo,
      // Perusteen yleiskuvaukset haastattelun kehotteisiin.
      suorittaneenOsaaminen: perusteKuvausTeksti(peruste?.suorittaneenOsaaminen, lang),
      tyotehtavatJoissaVoiToimia: perusteKuvausTeksti(peruste?.tyotehtavatJoissaVoiToimia, lang),
    };
  },

  /**
   * Sama kuin {@link getTutkintoDetails}, mutta palauttaa tutkinnon nimet,
   * tutkintonimikkeet ja koko rakennepuun `LocalizedString`-muodossa
   * (kaikki saatavilla olevat kielet) eikä heitä virhettä, vaikka jokin
   * kielikohtainen arvo puuttuisi. Rinnakkaismetodia käyttää erityisesti
   * raportti-noodi.
   *
   * "Paikalliset tutkinnon osat" -ryhmän vakionimi tallennetaan suoraan
   * `LocalizedString`-objektina (`{ fi, sv, en }`), jolloin PDF-rendaaja voi
   * resolvoida ryhmän nimen valitulla PDF-kielellä.
   *
   * @param id Tutkinnon peruste-id
   * @returns Tutkinnon yhdistetty kuvaus LocalizedString-arvoilla
   * @throws Heittää, jos peruste- tai totsu-tiedostoa ei löydy tai JSON on
   *         virheellinen. Puuttuvat kielet eivät heitä virhettä.
   */
  async getTutkintoDetailsLocalized(id: string): Promise<{
    id: number | null;
    nimi: LocalizedString;
    tutkintonimikkeet: {
      id: string;
      nimi: LocalizedString;
      tutkintonimikeArvo: string;
      osaamisalaKoodi: string | null;
    }[];
    laajuus: number | null;
    laajuusYksikko: string | null;
    rakenne: RakenneNodeLocalized | null;
    osaamisalat: Osaamisala[];
    voimaantulo: number | null;
  }> {
    // `id` on profiilin tunniste; peruste resolvoidaan profiilin konfiguraatiosta.
    const configs = await lataaTutkintoConfig();
    const config =
      configs.find((q) => String(q.profiiliId) === id) ?? configs.find((q) => q.id === id);
    const perusteId = config?.id ?? id;
    const data = await EperusteetService.readEperusteetFile(perusteId);
    const poistetutKoodit = poistetutKooditFromConfig(config);

    const totsuData = config?.totsuId
      ? await EperusteetService.readEperusteetFile(config.totsuId)
      : null;

    return buildTutkintoDetailsLocalizedFromData(data, { config, poistetutKoodit, totsuData });
  },
};

// -----------------------------------------------------------------------------
// Test-only helpers — älä käytä tuotantokoodissa.
// -----------------------------------------------------------------------------

/**
 * Aseta ePerusteet-välimuistikansio testikäyttöön. Anna `null` palauttaaksesi
 * ympäristön mukaan päätellyn oletuksen voimaan.
 *
 * @internal Tarkoitettu vain yksikkötestien käyttöön.
 */
export function __setEperusteetDirForTests(dir: string | null): void {
  eperusteetDirOverride = dir;
}

/**
 * Aseta tutkintokonfiguraatio testikäyttöön ilman, että tiedostosta luetaan.
 * Anna `null` palauttaaksesi normaalin tiedostonlukuun perustuvan polun voimaan
 * (samalla nollataan myös välimuistitettu konfiguraatio).
 *
 * @internal Tarkoitettu vain yksikkötestien käyttöön.
 */
export function __setTutkintoConfigForTests(config: TutkintoConfig[] | null): void {
  configOverride = config;
  cachedConfig = null;
}
