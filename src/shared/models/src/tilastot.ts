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
 * Käyttötilastojen jaetut tyypit (hallintanäkymä ja raportointirajapinta).
 *
 * Samoja tyyppejä käytetään sekä ProcessingAppin tilastokyselyissä, pääkäyttäjän
 * hallintanäkymän (`/hallinta/tilastot`) BFF-kerroksessa että julkisessa
 * raportointirajapinnassa (`/api/raportointi/*`). Tilastot ovat aina aggregoituja
 * eivätkä sisällä henkilötietoja.
 */

import { z } from "zod";
import type { LocalizedString } from "./language";

/** Tilastonäkymän hakutyyppi (hallintanäkymän "Haun tyyppi" -valinta). */
export type TilastoHakuTyyppi = "kayttajamaarat" | "yhteenveto" | "yhteenvedot" | "haastattelut";

/** Sallitut hakutyypit ajonaikaista validointia varten. */
export const TILASTO_HAKU_TYYPIT = [
  "kayttajamaarat",
  "yhteenveto",
  "yhteenvedot",
  "haastattelut",
] as const;

/**
 * Valinnainen aikaväli tilastokyselyille. Päivät ovat ISO-muotoa (`YYYY-MM-DD`)
 * ja molemmat rajat ovat inklusiivisia (haastattelun aloitusaika).
 */
export const TilastoAikavali = z
  .object({
    alku: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    loppu: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
  })
  .strict();
export type TilastoAikavali = z.infer<typeof TilastoAikavali>;

/** Yksittäisen osaamisalan käyttäjämäärä tutkinnon sisällä. */
export interface OsaamisalaKayttajamaara {
  koodi: string;
  nimi: LocalizedString | null;
  kayttajaMaara: number;
}

/**
 * Tilastoissa näytettävä profiili. Nimi luetaan profiilin nykytilasta;
 * `nimi` on `null`, jos profiilia ei enää löydy, ja `poistettu` kertoo
 * pehmeästi poistetusta profiilista.
 */
export interface TilastoProfiili {
  profiiliId: number;
  nimi: LocalizedString | null;
  poistettu: boolean;
}

/** Yksittäisen profiilin käyttäjämäärä tutkinnon sisällä. */
export interface ProfiiliKayttajamaara extends TilastoProfiili {
  kayttajaMaara: number;
}

/**
 * Tutkintotason käyttäjämäärä, eriteltynä osaamisaloittain niille tutkinnoille,
 * joilla osaamisaloja on, sekä profiileittain. `osaamisalaTuntematon`
 * ja `profiiliTuntematon` kattavat haastattelut, joilla tietoa ei ole tallennettu.
 */
export interface TutkintoKayttajamaaraRivi {
  tutkintoId: number;
  nimi: LocalizedString | null;
  kayttajaMaara: number;
  osaamisalat: OsaamisalaKayttajamaara[];
  osaamisalaTuntematon: number;
  profiilit: ProfiiliKayttajamaara[];
  profiiliTuntematon: number;
}

/** Profiilin valintalistan rivi (tutkinnon alla). */
export interface TilastoProfiiliValinta extends TilastoProfiili {
  haastatteluita: number;
}

/** Tutkinnon valintalistan rivi (yhteenveto-/haastattelunäkymän pudotusvalikko). */
export interface TilastoTutkintoValinta {
  tutkintoId: number;
  nimi: LocalizedString | null;
  /** Perusteen diaarinumero snapshotista tai konfiguraatiosta (esim. `"OPH-4394-2023"`). */
  diaarinumero: string | null;
  haastatteluita: number;
  /** Profiilit, joiden kautta on valmiita haastatteluja. */
  profiilit: TilastoProfiiliValinta[];
}

/**
 * Tutkinnon osan ryhmä yhteenvetonäkymän väliotsikoita varten. `muu` kattaa
 * paikalliset osat ja osat, joita ei löydy perusteen rakenteesta.
 */
export type TilastoOsaRyhma =
  | "pakollinen"
  | "osaamisala_pakollinen"
  | "valinnainen"
  | "yto"
  | "muu";

/** Tutkinnon osan ryhmittelytiedot (väliotsikot ja järjestys). */
export interface TutkinnonOsaRyhmittely {
  ryhma: TilastoOsaRyhma;
  /** Täytetty vain ryhmälle `osaamisala_pakollinen`. */
  osaamisalaKoodi: string | null;
  osaamisalaNimi: LocalizedString | null;
}

/**
 * Yhden tutkinnon osan tunnistustilastot (yhteenvetonäkymän taulu).
 *
 * `tunnistettu*`-kentät laskevat tunnistetuista arvioista (`osaamista` tai
 * `jonkin verran`) ne, joissa raportin osakohtainen perustelu viittaa kyseiseen
 * taustaan. Yksi arvio voi perustua useaan taustaan. Arvo on `null` yhteisille
 * tutkinnon osille (sääntöpohjainen arvio ilman perusteluja) ja osille, joiden
 * tunnistetuista arvioista yhdeltäkään ei ole tietoa. `tunnistustapaTiedossa`
 * kertoo, monestako tunnistetusta arviosta tieto on tallennettu.
 */
export interface TutkinnonOsaTilasto extends TutkinnonOsaRyhmittely {
  tutkinnonOsaId: number;
  nimi: LocalizedString | null;
  osaamista: number;
  jonkinVerranOsaamista: number;
  eiTunnistettu: number;
  tunnistettuTyokokemuksella: number | null;
  tunnistettuOpinnoilla: number | null;
  tunnistettuHarrastuksilla: number | null;
  tunnistustapaTiedossa: number;
}

/** Tutkinnon koostetut tilastot (yhteenvetonäkymä + raportointirajapinta). */
export interface TutkintoYhteenveto {
  tutkintoId: number;
  nimi: LocalizedString | null;
  /**
   * Profiili, johon luvut on rajattu. Mukana vain, kun haussa on annettu
   * `profiiliId`; ilman sitä luvuissa ovat kaikki haastattelut eikä kenttää ole.
   */
  profiili?: TilastoProfiili;
  kayttajaMaarat: {
    aloitetutHaastattelut: number;
    valmistuneetRaportit: number;
    kielet: Record<string, number>;
  };
  tunnistettuOsaaminen: {
    yhteensa: {
      osaamista: number;
      jonkinVerranOsaamista: number;
      eiTunnistettu: number;
    };
    /**
     * Tunnistetut arviot (pl. yhteiset tutkinnon osat) haastatteluista, joille
     * tunnistusperustetta ei ole tallennettu (tehty ennen tallennuksen käyttöönottoa).
     */
    tunnistustapaPuuttuu: number;
  };
  tutkinnonOsat: TutkinnonOsaTilasto[];
  opiskelijoidenTaustatiedot: {
    tyokokemusVuosina: {
      keskiarvo: number | null;
      mediaani: number | null;
      jakauma: Record<string, number>;
    };
  };
}

/**
 * Yksittäisen haastattelun anonyymi raakatieto (haastattelunäkymä +
 * raportointirajapinta). `id` on vastauksen sisäinen juokseva indeksi, ei
 * pysyvä tietokanta-avain.
 */
export interface HaastatteluTilastoRivi {
  id: number;
  pvm: string;
  tutkintoId: number;
  /**
   * Profiili, jonka kautta haastattelu tehtiin (`TilastoProfiili.profiiliId`).
   * `null` ennen profiilien käyttöönottoa tehdyillä haastatteluilla.
   */
  profiiliId: number | null;
  /** Opiskelijan valitsema osaamisala; `null` jos osaamisalaa ei valittu. */
  osaamisalaKoodi: string | null;
  /** Osaamisalan nimi tutkinnon perusteesta; `null` jos koodia tai nimeä ei ole. */
  osaamisalaNimi: LocalizedString | null;
  peruskouluVuosi: number | null;
  ammatillinenVuosi: number | null;
  ammatillinenKesken: boolean;
  lukioVuosi: number | null;
  lukioKesken: boolean;
  korkeakouluVuosi: number | null;
  korkeakouluKesken: boolean;
  ulkomaanOpinnot: boolean;
  tyokokemusVuosia: number | null;
  osatOsaamista: number[];
  osatJonkinVerran: number[];
  osatEiTunnistettu: number[];
  /**
   * Tosi, jos vähintään yhden tunnistetun tutkinnon osan raportin perustelu
   * viittaa kyseiseen taustaan. `null` = ei tietoa (vanha haastattelu).
   */
  tunnistettuTyokokemuksella: boolean | null;
  tunnistettuOpinnoilla: boolean | null;
  tunnistettuHarrastuksilla: boolean | null;
  kieli: string;
  muuOsaaminen: boolean;
}
