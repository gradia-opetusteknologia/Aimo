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
 * Koski-vastauksen (`Oppija`) jäsentäminen Aimon `OpiskelijaProfiili`-malliin.
 * Toteuttaa:
 *   - henkilötietojen suodatuksen: vain `opiskeluoikeudet[]`
 *     luetaan, `henkilö`-rakenteeseen ei kosketa.
 *   - opiskeluoikeustyyppi → Aimon koulutustyyppi -mappauksen.
 *   - valmis/kesken/keskeytynyt-tilan päättelyn.
 *   - `suorituksenOsuus`-heuristiikan.
 *   - tutkinnon ja osaamisalan tunnistuksen.
 *   - `kenttametatiedot`-merkinnät.
 *   - statusyhteenvedon.
 *
 * Funktio on **puhdas** (ei ePerusteet/DB-riippuvuutta): kutsuja välittää
 * AHOT-kohdetutkinnon diaarinumeron, koulutuskoodin ja kokonaislaajuuden
 * `ParseKoskiOpts`-rakenteessa, jotta logiikka on yksikkötestattavissa.
 */

import type {
  Kenttametatiedot,
  LocalizedString,
  OpiskelijaProfiiliInput,
  SuorituksenOsuus,
  TuontiRivi,
  TuontiStatus,
} from "@ostu/models";
import { OpiskelijaKoulutus } from "@ostu/models";
import type {
  KoskiKoodiviite,
  KoskiOpiskeluoikeus,
  KoskiOppija,
  KoskiSuoritus,
} from "./koskiSchema";
import { keraaYtoLahteet } from "./koskiYto";

/** Yksittäisen koulutusrivin ehdokastyyppi (`OpiskelijaProfiili.opinnot.koulutukset[]`). */
type KoulutusKandidaatti = NonNullable<OpiskelijaProfiiliInput["opinnot"]>["koulutukset"][number];

/** Koulutusrivin kentät, joista metatieto kirjataan. */
interface KoulutusMetaKentat {
  tutkintoTaiPaaine?: string;
  ammattiTutkinnonAste?: string;
  valmistui?: boolean;
  valmistumisvuosi?: number | null;
  aloittamisvuosi?: number | null;
  lopettamisvuosi?: number | null;
  suorituksenOsuus?: SuorituksenOsuus;
}

export interface ParseKoskiOpts {
  /** AHOT-kohdetutkinnon `diaarinumero` (ensisijainen match-avain). */
  kohdeDiaarinumero?: string | null;
  /**
   * Kohdetutkinnon korvaamien vanhempien perusteiden diaarinumerot
   * (`korvattavatDiaarinumerot`). Koski kertoo sen perusteen, jonka mukaan
   * opiskelija on opiskellut, joten perusteen versiovaihdon jälkeen tunnukset
   * eivät täsmää ilman tätä ketjua (esim. OPH-5162-2021 → OPH-4394-2023).
   */
  kohdeKorvattavatDiaarinumerot?: string[] | null;
  /** AHOT-kohdetutkinnon 6-numeroinen koulutuskoodi (toissijainen fallback). */
  kohdeKoulutuskoodi?: string | null;
  /** AHOT-kohdetutkinnon kokonaislaajuus ePerusteista. */
  kohdeLaajuus?: number | null;
  /** Kiinnitetty aikaleima testejä varten. */
  nyt?: Date;
}

export interface ParseKoskiTulos {
  profiili: OpiskelijaProfiiliInput;
  status: TuontiStatus;
}

// --- Koodistovakiot ------------------------------------------------------

// Opiskeluoikeuden tila luetaan koulutustyypistä riippuen kahdesta koodistosta:
//  - `koskiopiskeluoikeudentila` (perusopetus/lukio/ammatillinen): merkkijonot
//    "valmistunut", "eronnut", "lasna", ...
//  - `virtaopiskeluoikeudentila` (korkeakoulutus): numerot "1" aktiivinen,
//    "2" optio, "3" valmistunut, "4" passivoitu, "5" luopunut, "6" päättynyt.
// Koodiarvot eivät mene päällekkäin (merkkijonot vs. numerot), joten samat
// joukot kattavat molemmat koodistot ilman koodistoUri-tarkistusta.
//
// Kesken-tilat (aktiivinen / lasna / optio / valiaikaisestikeskeytynyt / loma)
// ja tuntemattomat käsitellään paatteleTila:n fallback-haarassa.

/**
 * Ilman valmistumista päättyneet (keskeytyneet) tilat: koski
 * eronnut / peruutettu / katsotaaneronneeksi / keskeytynyt / paattynyt sekä
 * virta "4" passivoitu / "5" luopunut / "6" päättynyt.
 */
const TILA_KESKEYTYNYT = new Set([
  "eronnut",
  "peruutettu",
  "katsotaaneronneeksi",
  "keskeytynyt",
  "paattynyt",
  "4",
  "5",
  "6",
]);
const TILA_MITATOITY = "mitatoity";

/** Ammatillisen koulutustyyppi-koodi → Aimon `TutkinnonAste`. */
const KOULUTUSTYYPPI_ASTE: Record<
  string,
  "perustutkinto" | "ammattitutkinto" | "erikoisammattitutkinto" | "tutkinnon_osa"
> = {
  "1": "perustutkinto",
  "11": "ammattitutkinto",
  "12": "erikoisammattitutkinto",
  "4": "tutkinnon_osa",
};

// --- Pienet apurit -------------------------------------------------------

/** Lukee vuosiluvun "YYYY-..."-muotoisesta päivämäärästä. */
function vuosiOf(date?: string | null): number | null {
  if (!date || typeof date !== "string") return null;
  const m = date.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

/** Muuntaa Koski-lokalisoidun nimen Aimon `LocalizedString`-muotoon. */
function toLocalized(value?: { fi?: string; sv?: string; en?: string } | null): LocalizedString {
  return { fi: value?.fi, sv: value?.sv, en: value?.en };
}

/** Suomi ensisijaisesti, sitten sv/en. */
function resolveNimi(value?: { fi?: string; sv?: string; en?: string } | null): string {
  return value?.fi ?? value?.sv ?? value?.en ?? "";
}

/** Viimeisin opiskeluoikeusjakso suurimman `alku`-päivämäärän mukaan. */
function viimeisinJakso(oo: KoskiOpiskeluoikeus) {
  const jaksot = oo.tila?.opiskeluoikeusjaksot ?? [];
  if (jaksot.length === 0) return null;
  return [...jaksot].sort((a, b) => (a.alku ?? "").localeCompare(b.alku ?? "")).at(-1) ?? null;
}

/** Päätason suoritus, jolla on eniten tietoa (ensisijaisesti ensimmäinen). */
function paaSuoritus(oo: KoskiOpiskeluoikeus): KoskiSuoritus | null {
  return oo.suoritukset?.[0] ?? null;
}

/** Aloittamisvuosi useammasta lähteestä (varmistaa arvon kesken-tiloille). */
function aloittamisvuosi(oo: KoskiOpiskeluoikeus, suoritus: KoskiSuoritus | null): number | null {
  const jaksot = oo.tila?.opiskeluoikeusjaksot ?? [];
  const ekaJakso = [...jaksot].sort((a, b) => (a.alku ?? "").localeCompare(b.alku ?? "")).at(0);
  return (
    vuosiOf(oo.alkamispäivä) ?? vuosiOf(suoritus?.alkamispäivä) ?? vuosiOf(ekaJakso?.alku) ?? null
  );
}

type TilaPaattely = {
  valmistui: boolean;
  valmistumisvuosi: number | null;
  lopettamisvuosi: number | null;
  keskeytynyt: boolean;
  riviTila: TuontiRivi["tila"];
};

/**
 * Valmis/kesken/keskeytynyt-päättely, yleistettynä korkeakoulutuksen
 * (VIRTA) ja ylioppilastutkinnon koodistoille.
 *
 * Valmistuneeksi tulkitaan, kun päätason suoritus on **vahvistettu** (Koskin
 * "SUORITUS VALMIS") ja valmistumisvuosi on pääteltävissä. Vahvistus on
 * luotettavin yhteinen valmistumissignaali kaikille koodistoille, koska
 * tilakoodit eroavat koulutustyypeittäin (esim. korkeakoulun "3" = valmistunut
 * tai ylioppilastutkinto, jonka opiskeluoikeuden tilaa emme erikseen tunnista).
 * Keskeytyneeksi tulkitaan VIRTA-tilat passivoitu/luopunut/päättynyt sekä
 * koski-tilat eronnut/peruutettu/katsotaaneronneeksi; tällöin
 * `lopettamisvuosi = viimeisin jakso`.
 */
function paatteleTila(oo: KoskiOpiskeluoikeus, suoritus: KoskiSuoritus | null): TilaPaattely {
  const last = viimeisinJakso(oo);
  const tila = last?.tila?.koodiarvo ?? null;
  const onVahvistus = Boolean(suoritus?.vahvistus);
  const valmistumisvuosi = vuosiOf(suoritus?.vahvistus?.päivä) ?? vuosiOf(oo.päättymispäivä);

  if (onVahvistus && valmistumisvuosi != null) {
    return {
      valmistui: true,
      valmistumisvuosi,
      lopettamisvuosi: null,
      keskeytynyt: false,
      riviTila: "valmistunut",
    };
  }
  if (tila != null && TILA_KESKEYTYNYT.has(tila)) {
    return {
      valmistui: false,
      valmistumisvuosi: null,
      lopettamisvuosi: vuosiOf(last?.alku),
      keskeytynyt: true,
      riviTila: "keskeytynyt",
    };
  }
  // aktiivinen / lasna / optio / loma / valiaikaisestikeskeytynyt tai tuntematon → kesken
  return {
    valmistui: false,
    valmistumisvuosi: null,
    lopettamisvuosi: null,
    keskeytynyt: false,
    riviTila: "kesken",
  };
}

/** Onko osasuorituksella vähintään yksi arviointi tai hyväksiluku. */
function onSuoritettu(osa: { arviointi?: unknown[]; tunnustettu?: unknown }): boolean {
  return (Array.isArray(osa.arviointi) && osa.arviointi.length > 0) || osa.tunnustettu != null;
}

/** `suorituksenOsuus`-heuristiikka. */
function paatteleSuorituksenOsuus(
  suoritus: KoskiSuoritus | null,
  kohdeLaajuus: number | null | undefined,
): SuorituksenOsuus {
  const osat = suoritus?.osasuoritukset ?? [];
  const suoritettu = osat
    .filter((o) => onSuoritettu(o))
    .reduce((sum, o) => sum + (o.koulutusmoduuli?.laajuus?.arvo ?? 0), 0);

  if (!kohdeLaajuus || kohdeLaajuus <= 0 || suoritettu <= 0) {
    return "alle_puolet";
  }
  const ratio = suoritettu / kohdeLaajuus;
  if (ratio < 0.33) return "alle_puolet";
  if (ratio <= 0.67) return "noin_puolet";
  return "yli_puolet";
}

type OsaamisalaValinta = {
  koodiarvo: string;
  nimi: LocalizedString;
} | null;

/** Osaamisalan valinta. */
function valitseOsaamisala(suoritus: KoskiSuoritus | null): OsaamisalaValinta {
  const jaksot = (suoritus?.osaamisala ?? []).filter((j) => j.osaamisala?.koodiarvo);
  if (jaksot.length === 0) return null;
  const aktiiviset = jaksot.filter((j) => !j.loppu);
  let valittu: KoskiKoodiviite | undefined;
  if (aktiiviset.length >= 1) {
    valittu = aktiiviset[0].osaamisala;
  } else {
    valittu = [...jaksot]
      .sort((a, b) => (a.alku ?? "").localeCompare(b.alku ?? ""))
      .at(-1)?.osaamisala;
  }
  if (!valittu?.koodiarvo) return null;
  return { koodiarvo: valittu.koodiarvo, nimi: toLocalized(valittu.nimi) };
}

/** Korkeakoulun AMK/yliopisto-erottelu oppilaitoksen nimestä (heuristiikka). */
function korkeakouluTyyppi(oo: KoskiOpiskeluoikeus): "ammattikorkeakoulu" | "yliopisto" {
  const nimi = resolveNimi(oo.oppilaitos?.nimi).toLowerCase();
  if (/ammattikorkea|\bamk\b|yrkeshögskola|university of applied/.test(nimi)) {
    return "ammattikorkeakoulu";
  }
  return "yliopisto";
}

/** Tutkinnon nimi suorituksesta. */
function tutkinnonNimi(suoritus: KoskiSuoritus | null): string {
  const m = suoritus?.koulutusmoduuli;
  return resolveNimi(m?.perusteenNimi) || resolveNimi(m?.tunniste?.nimi) || "";
}

// --- Pääfunktio ----------------------------------------------------------

/**
 * Jäsentää Koski-`Oppija`-objektin Aimon profiiliksi + statusyhteenvedoksi.
 */
export function parseKoski(oppija: KoskiOppija, opts: ParseKoskiOpts = {}): ParseKoskiTulos {
  const nytIso = (opts.nyt ?? new Date()).toISOString();
  const meta: Kenttametatiedot = {};
  const merkitse = (polku: string, arvo: unknown) => {
    if (arvo === null || arvo === undefined || arvo === "") return;
    meta[polku] = { lahde: "opintopolku", paivitetty_at: nytIso, tuotuArvo: arvo };
  };

  const koulutukset: NonNullable<OpiskelijaProfiiliInput["opinnot"]>["koulutukset"] = [];
  let perusKoulu: OpiskelijaProfiiliInput["opinnot"]["perusKoulu"] = { valmistumisvuosi: null };
  let perusKouluAsetettu = false;

  const tunnistetutRivit: TuontiRivi[] = [];
  const ohitetutRivit: string[] = [];
  let tutkintoMatch = false;

  /**
   * Lisää koulutusrivin vain jos se läpäisee `OpiskelijaKoulutus`-skeeman.
   * Skeeman vastaiset rivit (esim. kesken-tila ilman aloittamisvuotta tai
   * laajuutta) ohjataan `ohitetut`-listalle sen sijaan, että ne
   * kaataisivat koko tuonnin validoinnin (hae.ts). Palauttaa `true`, jos rivi
   * lisättiin.
   */
  const commitKoulutus = (
    kandidaatti: KoulutusKandidaatti,
    rivi: TuontiRivi,
    metaKentat: KoulutusMetaKentat,
    ohitettuLabel: string,
    osaamisalaKoodi?: string | null,
  ): boolean => {
    if (!OpiskelijaKoulutus.safeParse(kandidaatti).success) {
      ohitetutRivit.push(ohitettuLabel);
      return false;
    }
    const idx = koulutukset.length;
    koulutukset.push(kandidaatti);
    merkitseKoulutus(merkitse, idx, metaKentat);
    if (osaamisalaKoodi) {
      merkitse(`opinnot.koulutukset[${idx}].osaamisala.koodiarvo`, osaamisalaKoodi);
    }
    tunnistetutRivit.push(rivi);
    return true;
  };

  for (const oo of oppija.opiskeluoikeudet ?? []) {
    const tyyppi = oo.tyyppi?.koodiarvo;
    const last = viimeisinJakso(oo);

    // mitatoity ohitetaan kokonaan.
    if (last?.tila?.koodiarvo === TILA_MITATOITY) continue;

    const suoritus = paaSuoritus(oo);

    switch (tyyppi) {
      case "perusopetus":
      case "aikuistenperusopetus": {
        const tila = paatteleTila(oo, suoritus);
        const valmistumisvuosi = tila.valmistumisvuosi ?? vuosiOf(oo.päättymispäivä);
        // "valmistunut" edellyttää vuotta (OpinnotPerusKoulu superRefine);
        // muuten merkitään epävarmaksi, jottei profiilivalidointi kaadu.
        const status =
          tila.valmistui && valmistumisvuosi != null ? "valmistunut" : "osittain_tai_epavarma";
        perusKoulu = {
          status,
          valmistumisvuosi: status === "valmistunut" ? valmistumisvuosi : null,
          suoritettuSuomessa: true,
        };
        perusKouluAsetettu = true;
        merkitse("opinnot.perusKoulu.status", status);
        if (status === "valmistunut") {
          merkitse("opinnot.perusKoulu.valmistumisvuosi", valmistumisvuosi);
        }
        merkitse("opinnot.perusKoulu.suoritettuSuomessa", true);
        tunnistetutRivit.push({
          koulutustyyppi: "peruskoulu",
          tutkintoNimi: null,
          vuodet: valmistumisvuosi ? String(valmistumisvuosi) : null,
          tila: status === "valmistunut" ? "valmistunut" : "osittain",
        });
        break;
      }

      case "lukiokoulutus":
      case "ylioppilastutkinto": {
        const tila = paatteleTila(oo, suoritus);
        const alkuv = aloittamisvuosi(oo, suoritus);
        const nimi = tutkinnonNimi(suoritus);
        const osuus = tila.valmistui
          ? undefined
          : paatteleSuorituksenOsuus(suoritus, opts.kohdeLaajuus);
        commitKoulutus(
          {
            tyyppi: "lukio",
            tutkintoTaiPaaine: nimi,
            valmistui: tila.valmistui,
            valmistumisvuosi: tila.valmistumisvuosi,
            aloittamisvuosi: alkuv,
            lopettamisvuosi: tila.lopettamisvuosi,
            suorituksenOsuus: osuus ?? null,
          },
          riviOf("lukio", nimi, alkuv, tila, osuus),
          {
            tutkintoTaiPaaine: nimi,
            valmistui: tila.valmistui,
            valmistumisvuosi: tila.valmistumisvuosi,
            aloittamisvuosi: alkuv,
            lopettamisvuosi: tila.lopettamisvuosi,
            suorituksenOsuus: osuus,
          },
          nimi || resolveNimi(oo.tyyppi?.nimi) || (tyyppi ?? "tuntematon"),
        );
        break;
      }

      case "ammatillinenkoulutus": {
        const tila = paatteleTila(oo, suoritus);
        const alkuv = aloittamisvuosi(oo, suoritus);
        const nimi = tutkinnonNimi(suoritus);
        const astekoodi = suoritus?.koulutusmoduuli?.koulutustyyppi?.koodiarvo ?? "";
        const ammattiTutkinnonAste = KOULUTUSTYYPPI_ASTE[astekoodi] ?? "perustutkinto";
        const diaari = suoritus?.koulutusmoduuli?.perusteenDiaarinumero ?? null;
        const koulutuskoodi = suoritus?.koulutusmoduuli?.tunniste?.koodiarvo ?? null;
        const liittyy = onAhotKohde(diaari, koulutuskoodi, opts);
        const osaamisala = valitseOsaamisala(suoritus);
        let osuus: SuorituksenOsuus | undefined;
        if (!tila.valmistui) {
          osuus = paatteleSuorituksenOsuus(suoritus, liittyy ? opts.kohdeLaajuus : null);
        }
        const committed = commitKoulutus(
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: nimi,
            ammattiTutkinnonAste,
            valmistui: tila.valmistui,
            valmistumisvuosi: tila.valmistumisvuosi,
            aloittamisvuosi: alkuv,
            lopettamisvuosi: tila.lopettamisvuosi,
            suorituksenOsuus: osuus ?? null,
            liittyyTutkintoon: liittyy ? "liittyy" : "ei_liity",
            ...(osaamisala
              ? { osaamisala: { koodiarvo: osaamisala.koodiarvo, nimi: osaamisala.nimi } }
              : {}),
          },
          riviOf("ammatillinenKoulutus", nimi, alkuv, tila, osuus),
          {
            tutkintoTaiPaaine: nimi,
            ammattiTutkinnonAste,
            valmistui: tila.valmistui,
            valmistumisvuosi: tila.valmistumisvuosi,
            aloittamisvuosi: alkuv,
            lopettamisvuosi: tila.lopettamisvuosi,
            suorituksenOsuus: osuus,
          },
          nimi || resolveNimi(oo.tyyppi?.nimi) || (tyyppi ?? "tuntematon"),
          osaamisala?.koodiarvo,
        );
        if (committed && liittyy) tutkintoMatch = true;
        break;
      }

      case "korkeakoulutus": {
        const kkTyyppi = korkeakouluTyyppi(oo);
        const tila = paatteleTila(oo, suoritus);
        const alkuv = aloittamisvuosi(oo, suoritus);
        const nimi = tutkinnonNimi(suoritus);
        const osuus = tila.valmistui ? undefined : paatteleSuorituksenOsuus(suoritus, null);
        const kandidaatti: KoulutusKandidaatti =
          kkTyyppi === "ammattikorkeakoulu"
            ? {
                tyyppi: "ammattikorkeakoulu",
                tutkintoTaiPaaine: nimi,
                opintojenTavoite: "tutkinto",
                valmistui: tila.valmistui,
                valmistumisvuosi: tila.valmistumisvuosi,
                aloittamisvuosi: alkuv,
                lopettamisvuosi: tila.lopettamisvuosi,
                suorituksenOsuus: osuus ?? null,
              }
            : {
                tyyppi: "yliopisto",
                tutkintoTaiPaaine: nimi,
                valmistui: tila.valmistui,
                valmistumisvuosi: tila.valmistumisvuosi,
                aloittamisvuosi: alkuv,
                lopettamisvuosi: tila.lopettamisvuosi,
                suorituksenOsuus: osuus ?? null,
              };
        commitKoulutus(
          kandidaatti,
          riviOf(kkTyyppi, nimi, alkuv, tila, osuus),
          {
            tutkintoTaiPaaine: nimi,
            valmistui: tila.valmistui,
            valmistumisvuosi: tila.valmistumisvuosi,
            aloittamisvuosi: alkuv,
            lopettamisvuosi: tila.lopettamisvuosi,
            suorituksenOsuus: osuus,
          },
          nimi || resolveNimi(oo.tyyppi?.nimi) || (tyyppi ?? "tuntematon"),
        );
        break;
      }

      default: {
        // Tukemattomat tyypit (tuva, vapaasivistystyo, taiteenperusopetus, ...).
        const label = resolveNimi(oo.tyyppi?.nimi) || tyyppi || "tuntematon";
        ohitetutRivit.push(label);
        break;
      }
    }
  }

  // YTO-sääntömoottorin lähdedata (OPH-3887-2026 liitteet 1–4). Poimitaan
  // profiilin juureen eikä koulutusriveille — ks. `YtoLahde`-skeeman perustelut.
  const ytoLahteet = keraaYtoLahteet(oppija, {
    onPerustutkinto: (astekoodi) =>
      (KOULUTUSTYYPPI_ASTE[astekoodi] ?? "perustutkinto") === "perustutkinto",
    onKohdetutkinto: (diaari, koulutuskoodi) => onAhotKohde(diaari, koulutuskoodi, opts),
  });

  const profiili: OpiskelijaProfiiliInput = {
    opinnot: {
      perusKoulu: perusKouluAsetettu ? perusKoulu : { valmistumisvuosi: null },
      koulutukset,
    },
    opinnotUlkomailla: { opinnot: [] },
    luvatJaKortit: { items: [] },
    tyokokemus: [],
    kenttametatiedot: meta,
    // Hakuhetki näytetään opiskelijalle, kun profiili esitäytetään aiemmasta
    // kyselystä: Opintopolku-data voi silloin olla kuukausia vanhaa eikä Aimo
    // hae sitä automaattisesti uudelleen.
    opintopolkuHaettuAt: nytIso,
    ...(ytoLahteet.length > 0 ? { ytoLahteet } : {}),
  };

  return {
    profiili,
    status: {
      tunnistetutRivit,
      ohitetutRivit,
      tutkintoMatch,
    },
  };
}

/**
 * AHOT-kohdematch: diaarinumero ensisijaisesti, sitten
 * kohdeperusteen korvaamat vanhat diaarit, viimeisenä koulutuskoodi.
 *
 * Opiskeluoikeus viittaa siihen perusteeseen, joka oli voimassa opintojen
 * alkaessa, kun taas kohdetutkinto on aina voimassa oleva peruste. Pelkkä
 * diaarivertailu jättäisi siksi tunnistamatta saman tutkinnon aina, kun
 * perusteesta on julkaistu uusi versio.
 */
function onAhotKohde(
  diaari: string | null,
  koulutuskoodi: string | null,
  opts: ParseKoskiOpts,
): boolean {
  if (diaari) {
    if (opts.kohdeDiaarinumero === diaari) return true;
    if (opts.kohdeKorvattavatDiaarinumerot?.includes(diaari)) return true;
  }
  // Koulutuskoodi (6 numeroa) yksilöi tutkinnon perusteversiosta riippumatta,
  // joten se kattaa myös korvattavuusketjun ulkopuoliset versiovaihdot.
  if (opts.kohdeKoulutuskoodi && koulutuskoodi && opts.kohdeKoulutuskoodi === koulutuskoodi) {
    return true;
  }
  return false;
}

/** Rakentaa status-rivin yhteisistä kentistä. */
function riviOf(
  koulutustyyppi: TuontiRivi["koulutustyyppi"],
  nimi: string,
  alkuv: number | null,
  tila: TilaPaattely,
  osuus: SuorituksenOsuus | undefined,
): TuontiRivi {
  const vuodet = tila.valmistui
    ? tila.valmistumisvuosi
      ? String(tila.valmistumisvuosi)
      : alkuv
        ? String(alkuv)
        : null
    : alkuv
      ? `${alkuv}\u2013${tila.lopettamisvuosi ?? ""}`
      : null;
  return {
    koulutustyyppi,
    tutkintoNimi: nimi || null,
    vuodet,
    tila: tila.riviTila,
    suorituksenOsuus: osuus ?? null,
  };
}

/** Kirjaa koulutus-rivin kenttäkohtaiset metatiedot. */
function merkitseKoulutus(
  merkitse: (polku: string, arvo: unknown) => void,
  idx: number,
  kentat: KoulutusMetaKentat,
) {
  const base = `opinnot.koulutukset[${idx}]`;
  merkitse(`${base}.tutkintoTaiPaaine`, kentat.tutkintoTaiPaaine);
  if (kentat.ammattiTutkinnonAste)
    merkitse(`${base}.ammattiTutkinnonAste`, kentat.ammattiTutkinnonAste);
  merkitse(`${base}.valmistui`, kentat.valmistui);
  merkitse(`${base}.valmistumisvuosi`, kentat.valmistumisvuosi);
  merkitse(`${base}.aloittamisvuosi`, kentat.aloittamisvuosi);
  merkitse(`${base}.lopettamisvuosi`, kentat.lopettamisvuosi);
  merkitse(`${base}.suorituksenOsuus`, kentat.suorituksenOsuus);
}

/** Onko jakolinkki vanhentunut? Tarkistaa `jakolinkki.voimassaAsti`. */
export function onJakolinkkiVanhentunut(oppija: KoskiOppija, nyt: Date = new Date()): boolean {
  const voimassaAsti = oppija.jakolinkki?.voimassaAsti;
  if (!voimassaAsti) return false;
  const raja = new Date(voimassaAsti);
  if (Number.isNaN(raja.getTime())) return false;
  // voimassaAsti on päivämäärä (YYYY-MM-DD): voimassa kyseisen päivän loppuun.
  return raja.getTime() < new Date(nyt.toISOString().slice(0, 10)).getTime();
}
