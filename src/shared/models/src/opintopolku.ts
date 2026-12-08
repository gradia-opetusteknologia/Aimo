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

import { z } from "zod";
import { OpiskelijaProfiili, SuorituksenOsuus } from "./haastattelu";

/**
 * Oma opintopolku -tuonnin pyyntö. `jakolinkkiUrl` on opiskelijan Oma
 * opintopolusta luoma julkinen jakolinkki. `tutkinto_id` ja `osaamisala_koodi`
 * ovat opiskelijan jo valitsema AHOT-kohdetutkinto ja mahdollinen osaamisala,
 * joita vasten Koski-datan `perusteenDiaarinumero` täsmätään
 * (`liittyyTutkintoon`-merkintä).
 */
export const OpintopolkuHaeRequest = z
  .object({
    jakolinkkiUrl: z.string(),
    tutkinto_id: z.string().optional(),
    osaamisala_koodi: z.string().optional(),
  })
  .strict();
export type OpintopolkuHaeRequest = z.infer<typeof OpintopolkuHaeRequest>;

/**
 * Tuonnin virheluokitus. Käytetään valitsemaan käyttäjälle
 * näytettävä virheviesti vuotamatta alustan vastausta tai pino-jälkeä.
 */
export const TuontiVirheluokka = z.enum([
  "validointi", // URL ei vastaa hyväksyttyä kaavaa
  "vanhentunut", // jakolinkki.voimassaAsti on mennyt umpeen
  "verkko", // verkkovirhe
  "http", // upstream HTTP 4xx/5xx
  "ei_json", // vastaus ei ollut JSON
  "skeema", // skeeman validointi epäonnistui
  "tuntematon",
]);
export type TuontiVirheluokka = z.infer<typeof TuontiVirheluokka>;

/**
 * Yksittäisen tunnistetun opiskeluoikeuden/koulutuksen yhteenveto status-
 * korttia varten. Kentät ovat semanttisia, jotta UI voi
 * lokalisoida labelit; `tutkintoNimi` ja `vuodet` ovat valmiiksi muotoiltuja.
 */
export const TuontiRiviTila = z.enum(["valmistunut", "kesken", "keskeytynyt", "osittain"]);
export type TuontiRiviTila = z.infer<typeof TuontiRiviTila>;

/**
 * Statusrivin koulutustyyppi. Tuonti ei tuota `"muu"`-tyyppiä (sitä ei mapata
 * Koskista), joten tässä on rajattu joukko, joka kattaa myös `"peruskoulu"`:n.
 */
export const TuontiKoulutustyyppi = z.enum([
  "peruskoulu",
  "ammatillinenKoulutus",
  "lukio",
  "ammattikorkeakoulu",
  "yliopisto",
]);
export type TuontiKoulutustyyppi = z.infer<typeof TuontiKoulutustyyppi>;

export const TuontiRivi = z
  .object({
    koulutustyyppi: TuontiKoulutustyyppi,
    tutkintoNimi: z.string().nullable(),
    /** Esim. `"2024"`, `"2020–2021"` tai `"2024–"`. */
    vuodet: z.string().nullable(),
    tila: TuontiRiviTila.nullable(),
    suorituksenOsuus: SuorituksenOsuus.nullable().optional(),
  })
  .strict();
export type TuontiRivi = z.infer<typeof TuontiRivi>;

/**
 * Tuonnin statusyhteenveto. Onnistuneen luennan tulos.
 */
export const TuontiStatus = z
  .object({
    /** Tunnistetut ja esitäytetyt rivit (näytetään numeroituna listana). */
    tunnistetutRivit: z.array(TuontiRivi),
    /** Ohitetut opiskeluoikeustyypit, joita ei mapata. */
    ohitetutRivit: z.array(z.string()),
    /**
     * `true` jos jokin tuotu ammatillinen opiskeluoikeus vastaa Aimossa
     * valittua AHOT-kohdetutkintoa (`perusteenDiaarinumero`).
     */
    tutkintoMatch: z.boolean().optional(),
  })
  .strict();
export type TuontiStatus = z.infer<typeof TuontiStatus>;

/**
 * Onnistuneen tuonnin vastaus. `profiili` sisältää esitäytetyt kentät ja
 * `kenttametatiedot`-merkinnät.
 */
export const OpintopolkuHaeResponse = z
  .object({
    profiili: OpiskelijaProfiili,
    status: TuontiStatus,
  })
  .strict();
export type OpintopolkuHaeResponse = z.infer<typeof OpintopolkuHaeResponse>;

/**
 * Virhevastaus. `virheluokka` ohjaa käyttöliittymän viestin valintaa.
 */
export const OpintopolkuVirheResponse = z
  .object({
    error: z.string(),
    virheluokka: TuontiVirheluokka,
  })
  .strict();
export type OpintopolkuVirheResponse = z.infer<typeof OpintopolkuVirheResponse>;
