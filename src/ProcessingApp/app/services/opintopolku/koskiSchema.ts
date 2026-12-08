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
 * Kevyt, itsenäinen Zod-skeema Opetushallituksen Koski-järjestelmän julkaiseman
 * `Oppija`-tietomallin osajoukolle (ei vendoroida Koskin generoituja TS-tyyppejä,
 * vaan toteutetaan vain tarvittava osajoukko).
 *
 * Skeema on tarkoituksella **salliva**: tuntemattomat kentät sallitaan
 * (`passthrough`) ja lähes kaikki kentät ovat valinnaisia, koska Koski-data
 * vaihtelee koulutustyypeittäin ja skeemaversioittain. Ajonaikainen validointi
 * varmistaa vain rakenteen perustason (`jakolinkki.voimassaAsti`,
 * `opiskeluoikeudet[]`-lista), ja parseri (`koskiParser.ts`) käsittelee
 * puuttuvat kentät mappausvaiheessa.
 *
 * Lähteet: Koski oppija-schema -dokumentaatio ja
 * `Opetushallitus/koski`-repositorion `schema/`-Scala-lähdekoodi.
 */

import { z } from "zod";

/** Koski-lokalisoitu merkkijono. */
export const KoskiLocalizedString = z
  .object({
    fi: z.string().optional(),
    sv: z.string().optional(),
    en: z.string().optional(),
  })
  .passthrough();
export type KoskiLocalizedString = z.infer<typeof KoskiLocalizedString>;

/** Koodistopalvelun koodiviite (`koodistoUri` + `koodiarvo`). */
export const KoskiKoodiviite = z
  .object({
    koodiarvo: z.string(),
    koodistoUri: z.string().optional(),
    nimi: KoskiLocalizedString.optional(),
    lyhytNimi: KoskiLocalizedString.optional(),
  })
  .passthrough();
export type KoskiKoodiviite = z.infer<typeof KoskiKoodiviite>;

/** Yksi opiskeluoikeusjakso (`tila.opiskeluoikeusjaksot[]`). */
export const KoskiOpiskeluoikeusjakso = z
  .object({
    alku: z.string().optional(),
    tila: KoskiKoodiviite.optional(),
  })
  .passthrough();
export type KoskiOpiskeluoikeusjakso = z.infer<typeof KoskiOpiskeluoikeusjakso>;

/** Osaamisalajakso (`suoritus.osaamisala[]`). `koodistoUri = "osaamisala"`. */
export const KoskiOsaamisalajakso = z
  .object({
    osaamisala: KoskiKoodiviite.optional(),
    alku: z.string().optional(),
    loppu: z.string().optional(),
  })
  .passthrough();
export type KoskiOsaamisalajakso = z.infer<typeof KoskiOsaamisalajakso>;

/** Yhden osasuorituksen arviointimerkintä. */
export const KoskiArviointi = z
  .object({
    arvosana: KoskiKoodiviite.optional(),
    hyväksytty: z.boolean().optional(),
  })
  .passthrough();

/**
 * Osasuorituksen koulutusmoduuli (laajuuden lähde).
 *
 * `kieli` ja `oppimäärä` tarvitaan YTO-vastaavuussääntöihin: lukion kieliaineet
 * erotellaan toisistaan vain `kieli`-koodilla (A/B1-oppiaine + `SV`/`EN`) ja
 * matematiikan pitkä/lyhyt oppimäärä `oppimäärä`-koodilla (`MAA`/`MAB`).
 */
export const KoskiOsasuorituksenModuuli = z
  .object({
    tunniste: KoskiKoodiviite.optional(),
    kieli: KoskiKoodiviite.optional(),
    oppimäärä: KoskiKoodiviite.optional(),
    pakollinen: z.boolean().optional(),
    laajuus: z
      .object({ arvo: z.number().optional(), yksikkö: KoskiKoodiviite.optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

/**
 * Osasuoritus (`osasuoritukset[]`). Rakenne on rekursiivinen: lukion
 * oppiaineella on moduulit/kurssit ja ammatillisen tutkinnon osalla YTO:n
 * osa-alueet omina `osasuoritukset`-riveinään.
 */
export type KoskiOsasuoritus = {
  koulutusmoduuli?: z.infer<typeof KoskiOsasuorituksenModuuli>;
  arviointi?: z.infer<typeof KoskiArviointi>[];
  tunnustettu?: Record<string, unknown>;
  tyyppi?: KoskiKoodiviite;
  osasuoritukset?: KoskiOsasuoritus[];
  [key: string]: unknown;
};
export const KoskiOsasuoritus: z.ZodType<KoskiOsasuoritus> = z.lazy(() =>
  z
    .object({
      koulutusmoduuli: KoskiOsasuorituksenModuuli.optional(),
      arviointi: z.array(KoskiArviointi).optional(),
      tunnustettu: z.object({}).passthrough().optional(),
      /** `suorituksentyyppi`-koodisto, esim. `ammatillisentutkinnonosanosaalue`. */
      tyyppi: KoskiKoodiviite.optional(),
      osasuoritukset: z.array(KoskiOsasuoritus).optional(),
    })
    .passthrough(),
);

/** Suorituksen koulutusmoduuli (tutkinto / koulutuskoodi / peruste). */
export const KoskiKoulutusmoduuli = z
  .object({
    tunniste: KoskiKoodiviite.optional(),
    perusteenDiaarinumero: z.string().optional(),
    perusteenNimi: KoskiLocalizedString.optional(),
    koulutustyyppi: KoskiKoodiviite.optional(),
  })
  .passthrough();
export type KoskiKoulutusmoduuli = z.infer<typeof KoskiKoulutusmoduuli>;

/** Päätason suoritus opiskeluoikeudella (`suoritukset[]`). */
export const KoskiSuoritus = z
  .object({
    tyyppi: KoskiKoodiviite.optional(),
    koulutusmoduuli: KoskiKoulutusmoduuli.optional(),
    vahvistus: z.object({ päivä: z.string().optional() }).passthrough().optional(),
    osaamisala: z.array(KoskiOsaamisalajakso).optional(),
    tutkintonimike: z.array(KoskiKoodiviite).optional(),
    osasuoritukset: z.array(KoskiOsasuoritus).optional(),
    alkamispäivä: z.string().optional(),
    toimipiste: z.object({ nimi: KoskiLocalizedString.optional() }).passthrough().optional(),
  })
  .passthrough();
export type KoskiSuoritus = z.infer<typeof KoskiSuoritus>;

/** Oppilaitos. AMK/yliopisto-erottelu tehdään `oppilaitosnumero`-koodistosta. */
export const KoskiOppilaitos = z
  .object({
    oid: z.string().optional(),
    nimi: KoskiLocalizedString.optional(),
    oppilaitosnumero: KoskiKoodiviite.optional(),
  })
  .passthrough();
export type KoskiOppilaitos = z.infer<typeof KoskiOppilaitos>;

/** Yksittäinen opiskeluoikeus. */
export const KoskiOpiskeluoikeus = z
  .object({
    tyyppi: KoskiKoodiviite.optional(),
    oppilaitos: KoskiOppilaitos.optional(),
    koulutustoimija: z.object({ nimi: KoskiLocalizedString.optional() }).passthrough().optional(),
    alkamispäivä: z.string().optional(),
    päättymispäivä: z.string().optional(),
    tila: z
      .object({ opiskeluoikeusjaksot: z.array(KoskiOpiskeluoikeusjakso).optional() })
      .passthrough()
      .optional(),
    suoritukset: z.array(KoskiSuoritus).optional(),
  })
  .passthrough();
export type KoskiOpiskeluoikeus = z.infer<typeof KoskiOpiskeluoikeus>;

/** Jakolinkin metatieto. `voimassaAsti`:n perusteella tunnistetaan vanhentunut linkki. */
export const KoskiJakolinkki = z
  .object({
    voimassaAsti: z.string().optional(),
  })
  .passthrough();
export type KoskiJakolinkki = z.infer<typeof KoskiJakolinkki>;

/**
 * Jakolinkki-API:n palauttama `Oppija`-objekti. `henkilö` sallitaan skeemassa,
 * mutta parseri **ei lue eikä tallenna** sen sisältöä —
 * kenttä on `unknown`, jotta sen sisältöön ei vahingossa kosketa.
 */
export const KoskiOppija = z
  .object({
    jakolinkki: KoskiJakolinkki.optional(),
    henkilö: z.unknown().optional(),
    opiskeluoikeudet: z.array(KoskiOpiskeluoikeus),
  })
  .passthrough();
export type KoskiOppija = z.infer<typeof KoskiOppija>;
