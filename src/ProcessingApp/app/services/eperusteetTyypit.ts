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
 * Raa'an ePerusteet-/TOTSU-JSONin muodot niiltä osin kuin Aimo niitä lukee.
 * Aineistoa ei validoida, joten kaikki kentät ovat valinnaisia ja ne kentät,
 * joiden tyyppi tarkistetaan lukuhetkellä, ovat `unknown`-tyyppisiä. Sama muoto
 * pätee sekä raakaan rajapintavastaukseen että `eperusteetTrim`-karsittuun
 * aineistoon.
 */

/** Sisäkkäinen objekti, jota ei ole validoitu; `null` sallitaan rajapinnan tapaan. */
type Valinnainen<T> = T | null | undefined;

export interface RaakaKohdealueet {
  kohdealueet?: unknown;
}

export interface RaakaKohdealue {
  kuvaus?: unknown;
}

export interface RaakaTutkinnonOsa {
  id?: unknown;
  _id?: unknown;
  koodiArvo?: unknown;
  nimi?: unknown;
  ammattitaidonOsoittamistavat?: unknown;
  ammattitaitovaatimukset2019?: Valinnainen<RaakaKohdealueet>;
  ammattitaitovaatimukset?: Valinnainen<RaakaKohdealueet>;
}

export interface RaakaTutkinnonOsaViite {
  id?: unknown;
  _id?: unknown;
  _tutkinnonOsa?: unknown;
  tutkinnonOsa?: unknown;
  laajuus?: unknown;
  jarjestys?: unknown;
}

export interface RaakaLaajuus {
  minimi?: unknown;
  maksimi?: unknown;
}

export interface RaakaRakenneSolmu {
  _tutkinnonOsaViite?: unknown;
  rooli?: unknown;
  nimi?: unknown;
  kuvaus?: unknown;
  osaamisala?: Valinnainen<{ osaamisalakoodiArvo?: unknown }>;
  tutkintonimike?: Valinnainen<{ arvo?: unknown }>;
  muodostumisSaanto?: Valinnainen<{ laajuus?: Valinnainen<RaakaLaajuus> }>;
  osat?: unknown;
}

export interface RaakaSuoritustapa {
  suoritustapakoodi?: unknown;
  laajuusYksikko?: unknown;
  rakenne?: Valinnainen<RaakaRakenneSolmu>;
  tutkinnonOsaViitteet?: unknown;
  tutkinnonOsat?: unknown;
}

export interface RaakaTutkintonimike {
  tutkintonimikeArvo?: unknown;
  osaamisalaArvo?: unknown;
  nimi?: unknown;
  tutkintonimike?: Valinnainen<{ arvo?: unknown }>;
}

export interface RaakaOsaamisala {
  arvo?: unknown;
  nimi?: unknown;
}

export interface RaakaPeruste {
  id?: number | null;
  nimi?: unknown;
  diaarinumero?: unknown;
  korvattavatDiaarinumerot?: unknown;
  koulutuskoodiArvo?: unknown;
  koulutukset?: unknown;
  koulutustyyppi?: unknown;
  voimassaoloAlkaa?: unknown;
  voimassaoloLoppuu?: unknown;
  laajuusYksikko?: unknown;
  tila?: unknown;
  suorittaneenOsaaminen?: unknown;
  tyotehtavatJoissaVoiToimia?: unknown;
  tutkintonimikkeet?: unknown;
  osaamisalat?: unknown;
  tutkinnonOsaViitteet?: unknown;
  tutkinnonOsat?: unknown;
  suoritustavat?: unknown;
}

/** TOTSU-aineiston (eperusteet-amosaa) `tutkinnonOsat[]`-alkio. */
export interface RaakaTotsuOsa {
  id?: unknown;
  koodiArvo?: unknown;
  tosa?: Valinnainen<{
    tyyppi?: unknown;
    omatutkinnonosa?: Valinnainen<{
      koodi?: unknown;
      laajuus?: unknown;
      ammattitaitovaatimukset?: Valinnainen<RaakaKohdealueet>;
    }>;
  }>;
  tekstiKappale?: Valinnainen<{ nimi?: unknown }>;
}

/** TOTSU-opetussuunnitelma (eperusteet-amosaa `opetussuunnitelma`). */
export interface RaakaTotsu {
  id?: unknown;
  nimi?: unknown;
  tutkinnonOsat?: unknown;
  koulutustoimija?: Valinnainen<{ nimi?: unknown }>;
  voimaantulo?: unknown;
  voimassaoloLoppuu?: unknown;
}

/** Objektityyppinen arvo (myös taulukko), jonka kenttiä voi lukea turvallisesti. */
export function isRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === "object";
}

/**
 * Tulkitse objektityyppinen raaka-arvo annetuksi raakamuodoksi; muu arvo →
 * `undefined`. Kenttiä ei validoida, vaan ne tarkistetaan lukuhetkellä.
 */
export function raakaObjekti<T extends object>(x: unknown): T | undefined {
  return isRecord(x) ? (x as T) : undefined;
}

/**
 * Lue raaka taulukkokenttä annetun alkiomuodon taulukoksi; muu arvo → tyhjä
 * lista. Alkioita ei validoida, joten ne voivat olla myös `null`/`undefined`.
 */
export function raakaTaulukko<T>(x: unknown): Array<T | null | undefined> {
  return Array.isArray(x) ? (x as Array<T | null | undefined>) : [];
}
