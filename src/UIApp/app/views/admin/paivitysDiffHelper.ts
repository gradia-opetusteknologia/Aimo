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
 * Kehittäjän apuväline tutkinnon päivitys-diffin ({@link PaivitysDiffDialog})
 * testaamiseen: simuloi palvelimelta tulevia viestejä, jotta kaikki diff- ja
 * tilatapaukset voidaan käydä läpi UI:ssa ilman oikeaa ePerusteet-hakua.
 *
 * Apuvälineen näkyvyys ohjataan ominaisuuslipulla
 * `HELPER_SHOW_TUTKINNOT_DIFF_FIXTURES` (ks. `app/utils/featureFlags.ts`):
 * palvelin lukee env-muuttujan SSR:ssä ja injektoi sen clientille, ja URL-
 * parametri `?helpers=on`/`?helpers=off` voi pakottaa kaikki liput päälle/pois.
 * Skenaariot eivät kirjoita mitään: ne vain korvaavat dialogin lataaman
 * `TutkintoPaivitysDiff`-vastauksen.
 */

import type {
  LocalizedString,
  PaivitysDiffKohde,
  PaivitysDiffKohdeRivi,
  PaivitysDiffTotsu,
  TutkintoPaivitysDiff,
} from "@ostu/models";

/** Rakenna monikielinen nimi yhdestä suomenkielisestä tekstistä (dev-data). */
function nimi(fi: string): LocalizedString {
  return { fi, sv: `${fi} (sv)`, en: `${fi} (en)` };
}

/** Tulevaisuudessa oleva päivä `pp.kk.vvvv`-muodossa (N vuotta nykyhetkestä). */
function tulevaPvm(vuosia: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + vuosia);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function rivi(koodi: string, fi: string): PaivitysDiffKohdeRivi {
  return { koodi, nimi: nimi(fi) };
}

function kohde(
  lisatyt: PaivitysDiffKohdeRivi[] = [],
  poistetut: PaivitysDiffKohdeRivi[] = [],
): PaivitysDiffKohde {
  return { lisatyt, poistetut };
}

const TYHJA_KOHDE: PaivitysDiffKohde = kohde();

/** Epoch ms N päivää nykyhetkestä taaksepäin (dev-data aikaleimoille). */
function paivaaSitten(n: number): number {
  return Date.now() - n * 24 * 60 * 60 * 1000;
}

// Lähdeversion aikaleimat (vanha paikallinen → uusi tuore) simuloituun dataan.
const PERUSTE_AIKALEIMAT = { vanha: paivaaSitten(400), uusi: paivaaSitten(30) };
const TOTSU_AIKALEIMAT = { vanha: paivaaSitten(380), uusi: paivaaSitten(20) };

/**
 * Tyhjä pohja: ei muutoksia, ei virhettä. `totsu` on oletuksena `null` (ei
 * TOTSUa) — TOTSU-osio (ml. aikaleimat) rakennetaan erikseen valitun skenaarion
 * mukaan.
 */
function pohja(id: string): TutkintoPaivitysDiff {
  return {
    id,
    osaamisalat: TYHJA_KOHDE,
    tutkinnonOsat: TYHJA_KOHDE,
    tutkintonimikkeet: TYHJA_KOHDE,
    metatiedot: {
      nimi: null,
      diaarinumero: null,
      voimassaoloLoppuu: null,
    },
    // Oletus: ei tuoreempaa lähdeversiota (uusi = vanha). resolveDiffHelper
    // nostaa `uusi`-aikaleiman vasta jos sarakkeessa on muutoksia.
    aikaleimat: { vanha: PERUSTE_AIKALEIMAT.vanha, uusi: PERUSTE_AIKALEIMAT.vanha },
    totsu: null,
    eiMuutoksia: true,
    virhe: null,
  };
}

const OSAAMISALAT_LISATYT = [
  rivi("1578", "Asennuksen ja automaation osaamisala"),
  rivi("1579", "Levytyön ja hitsauksen osaamisala"),
];
const OSAAMISALAT_POISTETUT = [rivi("1623", "Valumallien valmistuksen osaamisala")];

const OSAT_LISATYT = [
  rivi("100052", "Robotiikka ja automaatio"),
  rivi("100053", "Hitsaus ja levytyö"),
  rivi("100054", "CNC-koneistus"),
];
const OSAT_POISTETUT = [
  rivi("100001", "Manuaalinen koneistus"),
  rivi("100002", "Perinteinen levytyö"),
];

const NIMIKKEET_LISATYT = [rivi("10042", "Automaatioasentaja")];
const NIMIKKEET_POISTETUT = [rivi("10001", "Koneenasentaja")];

const TOTSU_OSAT_LISATYT = [
  rivi("200010", "Paikallinen robotiikkaprojekti"),
  rivi("200011", "Oppilaitoksen kärkiprojekti"),
];
const TOTSU_OSAT_POISTETUT = [rivi("200001", "Vanha paikallinen tutkinnon osa")];
const TOTSU_NIMI_MUUTOS = {
  ennen: "Toteutussuunnitelma 2019",
  jalkeen: "Toteutussuunnitelma 2024",
};

/**
 * Erikoistilat, jotka eivät ole diff-vastauksia vaan dialogin UI-tiloja:
 * jatkuva lataus ja palvelinvirhe (HTTP-haku epäonnistuu).
 */
export type DiffHelperResult =
  | { kind: "loading" }
  | { kind: "loadError" }
  | { kind: "diff"; diff: TutkintoPaivitysDiff };

type Skenaario = { id: string; label: string };

/**
 * Tutkinto-sarakkeen (vasen) skenaariot. Oletus on `ei-muutoksia` (simuloitu
 * tyhjä diff). `lataus`/`haku-virhe` ovat koko dialogin tiloja ja `virhe`
 * asettaa `diff.virhe`-kentän.
 */
export const TUTKINTO_SKENAARIOT: ReadonlyArray<Skenaario> = [
  { id: "ei-muutoksia", label: "Ei muutoksia" },
  { id: "osaamisalat", label: "Osaamisalat (lisätyt + poistetut)" },
  { id: "osat", label: "Tutkinnon osat (lisätyt + poistetut)" },
  { id: "nimikkeet", label: "Tutkintonimikkeet (lisätyt + poistetut)" },
  { id: "metatiedot", label: "Metatiedot (nimi, diaari, voimassaolo)" },
  { id: "voimassaolo-tuleva", label: "Voimassaolo tyhjä → tuleva päivä" },
  { id: "vain-lisaykset", label: "Pelkät lisäykset" },
  { id: "vain-poistot", label: "Pelkät poistot" },
  { id: "kaikki", label: "Kaikki muutostyypit" },
  { id: "iso", label: "Iso diff (vieritystestaus)" },
  { id: "virhe", label: "Diff-haun virhe (diff.virhe)" },
  { id: "lataus", label: "Jatkuva lataus (koko dialogi)" },
  { id: "haku-virhe", label: "Palvelinvirhe (koko dialogi)" },
];

/**
 * TOTSU-sarakkeen (oikea) skenaariot. Oletus on `ei-muutoksia` (TOTSU mukana,
 * ei muutoksia). Käytetään vain jos tutkinnolla on TOTSU.
 */
export const TOTSU_SKENAARIOT: ReadonlyArray<Skenaario> = [
  { id: "ei-muutoksia", label: "Ei muutoksia" },
  { id: "osat", label: "Paikalliset osat (lisätyt + poistetut)" },
  { id: "nimi", label: "Nimimuutos" },
  { id: "voimassaolo-tuleva", label: "Päättymispäivä tyhjä → tuleva päivä" },
  { id: "vain-lisaykset", label: "Pelkät lisäykset" },
  { id: "vain-poistot", label: "Pelkät poistot" },
  { id: "kaikki", label: "Osat + nimi + päättymispäivä" },
];

const META_TYYPILLINEN = {
  nimi: { ennen: "Kone- ja tuotantotekniikan PT", jalkeen: "Koneenrakennuksen PT" },
  diaarinumero: { ennen: "OPH-1234-2019", jalkeen: "OPH-5678-2024" },
  voimassaoloLoppuu: { ennen: null as string | null, jalkeen: "31.12.2027" },
};

/** Täytä diffin tutkinto-puoli (perusteen kentät) valitun skenaarion mukaan. */
function taytaTutkinto(diff: TutkintoPaivitysDiff, skenaario: string): void {
  switch (skenaario) {
    case "ei-muutoksia":
      break;
    case "osaamisalat":
      diff.osaamisalat = kohde(OSAAMISALAT_LISATYT, OSAAMISALAT_POISTETUT);
      break;
    case "osat":
      diff.tutkinnonOsat = kohde(OSAT_LISATYT, OSAT_POISTETUT);
      break;
    case "nimikkeet":
      diff.tutkintonimikkeet = kohde(NIMIKKEET_LISATYT, NIMIKKEET_POISTETUT);
      break;
    case "metatiedot":
      diff.metatiedot = { ...META_TYYPILLINEN };
      break;
    case "voimassaolo-tuleva":
      // Aiemmin voimassaolo oli toistaiseksi (tyhjä); päivityksessä tulee tuleva
      // päättymispäivä (lasketaan dynaamisesti aina tulevaisuuteen).
      diff.metatiedot = {
        nimi: null,
        diaarinumero: null,
        voimassaoloLoppuu: { ennen: null, jalkeen: tulevaPvm(2) },
      };
      break;
    case "vain-lisaykset":
      diff.osaamisalat = kohde(OSAAMISALAT_LISATYT, []);
      diff.tutkinnonOsat = kohde(OSAT_LISATYT, []);
      diff.tutkintonimikkeet = kohde(NIMIKKEET_LISATYT, []);
      break;
    case "vain-poistot":
      diff.osaamisalat = kohde([], OSAAMISALAT_POISTETUT);
      diff.tutkinnonOsat = kohde([], OSAT_POISTETUT);
      diff.tutkintonimikkeet = kohde([], NIMIKKEET_POISTETUT);
      break;
    case "kaikki":
      diff.osaamisalat = kohde(OSAAMISALAT_LISATYT, OSAAMISALAT_POISTETUT);
      diff.tutkinnonOsat = kohde(OSAT_LISATYT, OSAT_POISTETUT);
      diff.tutkintonimikkeet = kohde(NIMIKKEET_LISATYT, NIMIKKEET_POISTETUT);
      diff.metatiedot = {
        ...META_TYYPILLINEN,
        voimassaoloLoppuu: { ennen: "31.07.2024", jalkeen: null },
      };
      break;
    case "iso": {
      const lisaa = (n: number, etu: string) =>
        Array.from({ length: n }, (_, i) => rivi(`L${etu}${i + 1}`, `${etu} lisätty osa ${i + 1}`));
      const poista = (n: number, etu: string) =>
        Array.from({ length: n }, (_, i) =>
          rivi(`P${etu}${i + 1}`, `${etu} poistettu osa ${i + 1}`),
        );
      diff.osaamisalat = kohde(lisaa(8, "OA"), poista(6, "OA"));
      diff.tutkinnonOsat = kohde(lisaa(20, "TO"), poista(15, "TO"));
      diff.tutkintonimikkeet = kohde(lisaa(10, "TN"), poista(8, "TN"));
      diff.metatiedot = {
        nimi: { ennen: "Vanha nimi", jalkeen: "Uusi nimi" },
        diaarinumero: null,
        voimassaoloLoppuu: { ennen: null, jalkeen: "31.12.2030" },
      };
      break;
    }
    case "virhe":
      diff.virhe = "ePerusteet-haku epäonnistui (simuloitu): aikakatkaisu.";
      break;
  }
}

/** Rakenna TOTSU-osio (oikea sarake) valitun skenaarion mukaan. */
function rakennaTotsu(skenaario: string): PaivitysDiffTotsu {
  const muutokset = ((): Pick<
    PaivitysDiffTotsu,
    "tutkinnonOsat" | "nimi" | "voimassaoloLoppuu"
  > => {
    const tyhja = { tutkinnonOsat: kohde(), nimi: null, voimassaoloLoppuu: null };
    switch (skenaario) {
      case "osat":
        return { ...tyhja, tutkinnonOsat: kohde(TOTSU_OSAT_LISATYT, TOTSU_OSAT_POISTETUT) };
      case "nimi":
        return { ...tyhja, nimi: TOTSU_NIMI_MUUTOS };
      case "voimassaolo-tuleva":
        // Päättymispäivä on ollut tyhjä; päivityksessä siihen merkitään tuleva päivä.
        return { ...tyhja, voimassaoloLoppuu: { ennen: null, jalkeen: tulevaPvm(2) } };
      case "vain-lisaykset":
        return { ...tyhja, tutkinnonOsat: kohde(TOTSU_OSAT_LISATYT, []) };
      case "vain-poistot":
        return { ...tyhja, tutkinnonOsat: kohde([], TOTSU_OSAT_POISTETUT) };
      case "kaikki":
        return {
          tutkinnonOsat: kohde(TOTSU_OSAT_LISATYT, TOTSU_OSAT_POISTETUT),
          nimi: TOTSU_NIMI_MUUTOS,
          voimassaoloLoppuu: { ennen: null, jalkeen: tulevaPvm(3) },
        };
      default:
        // "ei-muutoksia": TOTSU mukana mutta ilman muutoksia (tyhjä sarake).
        return tyhja;
    }
  })();
  // Tuoreempi lähdeversio (uusi) merkitään vain jos TOTSUssa on muutoksia.
  const uusi = totsuTyhja(muutokset) ? TOTSU_AIKALEIMAT.vanha : TOTSU_AIKALEIMAT.uusi;
  return { ...muutokset, aikaleimat: { vanha: TOTSU_AIKALEIMAT.vanha, uusi } };
}

const tyhjaKohde = (k: PaivitysDiffKohde) => k.lisatyt.length === 0 && k.poistetut.length === 0;

/** Onko perusteen (vasemman sarakkeen) puolella mitään muutosta. */
function perusteTyhja(diff: TutkintoPaivitysDiff): boolean {
  return (
    tyhjaKohde(diff.osaamisalat) &&
    tyhjaKohde(diff.tutkinnonOsat) &&
    tyhjaKohde(diff.tutkintonimikkeet) &&
    diff.metatiedot.nimi == null &&
    diff.metatiedot.diaarinumero == null &&
    diff.metatiedot.voimassaoloLoppuu == null
  );
}

/** Onko TOTSU-sarakkeen puolella mitään muutosta. */
function totsuTyhja(
  totsu: Pick<PaivitysDiffTotsu, "tutkinnonOsat" | "nimi" | "voimassaoloLoppuu">,
): boolean {
  return tyhjaKohde(totsu.tutkinnonOsat) && totsu.nimi == null && totsu.voimassaoloLoppuu == null;
}

/** Onko diffissä yhtään muutosta (peruste tai TOTSU). */
function laskeEiMuutoksia(diff: TutkintoPaivitysDiff): boolean {
  return diff.virhe == null && perusteTyhja(diff) && (diff.totsu == null || totsuTyhja(diff.totsu));
}

/**
 * Ratkaise tutkinto- ja TOTSU-sarakkeiden valinnoista yhdistetty simuloitu
 * tulos. Oletusskenaario `ei-muutoksia` tuottaa tyhjän diffin. `totsuSkenaario`
 * on `null` kun tutkinnolla ei ole TOTSUa (oikea sarake piilossa).
 */
export function resolveDiffHelper(
  tutkintoId: string,
  tutkintoSkenaario: string,
  totsuSkenaario: string | null,
): DiffHelperResult {
  // Koko dialogin tilat tulevat tutkinto-valikosta ja ohittavat muun.
  if (tutkintoSkenaario === "lataus") return { kind: "loading" };
  if (tutkintoSkenaario === "haku-virhe") return { kind: "loadError" };

  const diff = pohja(tutkintoId);
  taytaTutkinto(diff, tutkintoSkenaario);
  // Nosta perusteen tuore lähdeversio vain jos sarakkeessa on muutoksia.
  if (!perusteTyhja(diff)) diff.aikaleimat = { ...diff.aikaleimat, uusi: PERUSTE_AIKALEIMAT.uusi };
  diff.totsu = totsuSkenaario ? rakennaTotsu(totsuSkenaario) : null;
  diff.eiMuutoksia = laskeEiMuutoksia(diff);
  return { kind: "diff", diff };
}
