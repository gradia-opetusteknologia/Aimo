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
import { LocalizedString } from "./language";

/**
 * `Tutkintonimike` kuvaa yhden ePerusteet-perusteen tutkintonimikkeen
 * (esim. *Tarjoilija*, *Kokki*, *Merkonomi*). Nimike voi kytkeytyä tiettyyn
 * osaamisalaan (`osaamisalaKoodi`), jolloin se näkyy raportissa muodossa
 * *"Asiakaspalvelun osaamisala (Tarjoilija)"* — tai se on yleisnimike
 * (`osaamisalaKoodi == null`), jolloin nimike näkyy ilman osaamisala-suffiksia.
 *
 * - `tutkintonimikeArvo`: ePerusteet-koodisto `tutkintonimikkeet`-koodiarvo.
 * - `osaamisalaKoodi`: ePerusteet-koodisto `osaamisala`-koodiarvo, jos
 *   nimike kytkeytyy johonkin osaamisalaan, muutoin `null`.
 */
export const Tutkintonimike = z.object({
  nimi: LocalizedString,
  tutkintonimikeArvo: z.string(),
  osaamisalaKoodi: z.string().nullable(),
});
export type Tutkintonimike = z.infer<typeof Tutkintonimike>;

/**
 * `Osaamisala` kuvaa yhden ePerusteet-perusteen osaamisalan (esim.
 * ravintola- ja catering-alan perustutkinnon *Asiakaspalvelun osaamisala*
 * tai *Ruokapalvelun osaamisala*).
 *
 * - `koodiarvo` on Opetushallituksen Koodistopalvelun `osaamisala`-koodiston
 *   koodiarvo (esim. `"1797"`), jota käytetään match-avaimena sekä Koski-
 *   tuonnissa että haastattelun/raportin suunnittelussa.
 * - `nimi` on `LocalizedString` perusteen `nimi`-kentän mukaisesti.
 * - `tutkintonimike` on **valinnainen** näyttömuoto raporttia varten
 *   (esim. *"Tarjoilija"* → näkyy raportissa *"Asiakaspalvelun osaamisala
 *   (Tarjoilija)"*). Kytkös lasketaan {@link Tutkintonimike}-listan
 *   `osaamisalaKoodi`-kentästä mikäli se on täytettynä; muutoin kenttä jää
 *   asettamatta ja UI näyttää pelkän osaamisalan nimen ilman suffiksia.
 */
export const Osaamisala = z.object({
  koodiarvo: z.string(),
  nimi: LocalizedString,
  tutkintonimike: z.string().optional(),
});
export type Osaamisala = z.infer<typeof Osaamisala>;

/**
 * `Profiili` kuvaa yhden tutkinnon (perusteen) alle määritellyn pääkäyttäjän
 * räätälöimän profiilin. Sama peruste voi tarjota useita profiileja (esim. eri
 * toteuttamissuunnitelmilla tai osaamisala-/osakarsinnalla). Opiskelija valitsee
 * ensin tutkinnon ja sitten käytettävän profiilin.
 *
 * - `id`: profiilin pysyvä surrogaattitunniste (ei perusteId). Tätä käytetään
 *   haastattelun aloitukseen, istunnon tilaan ja raporttiin.
 * - `nimi`: pääkäyttäjän antama monikielinen profiilin nimi.
 * - `osaamisalat`: aina läsnä. Lista voi olla tyhjä (a) jos perusteella ei
 *   ole osaamisaloja tai (b) jos pääkäyttäjä on rajannut käytössä olevat
 *   osaamisalat tyhjäksi.
 *
 * TOTSU on tutkinnon (perusteen) tasolla jaettu kaikkien profiilien kesken,
 * joten profiili ei sisällä omaa `totsuId`-kenttää (ks. {@link Tutkinto}).
 */
export const Profiili = z.object({
  id: z.number().int(),
  nimi: LocalizedString,
  tutkintonimikkeet: z.array(Tutkintonimike),
  osaamisalat: z.array(Osaamisala),
});
export type Profiili = z.infer<typeof Profiili>;

/**
 * `Tutkinto` kuvaa yhden ePerusteet-perusteen UI:lle ja agentille
 * välitettävässä muodossa. Tutkinto on katalogin ylätason ryhmä, jonka alla on
 * yksi tai useampi {@link Profiili}.
 *
 * - `voimaantulo`: perusteen `voimassaoloAlkaa` epoch-millisekunteina, tai
 *   `null` jos peruste ei sisällä kenttää. UI muotoilee päivämäärän
 *   `pp.kk.vvvv`-muotoon.
 * - `diaarinumero`: perusteen diaarinumero (esim. `"OPH-1738-2022"`), tai
 *   `null` jos peruste ei sisällä kenttää. Näytetään tunnisteena tutkinnon
 *   id:n sijasta.
 * - `totsuId`: valinnaisen TOTSU-toteuttamissuunnitelman ePerusteet-AMOSAA-ID,
 *   tai `null` jos tutkinnolle ei ole määritetty TOTSU-aineistoa. TOTSU on
 *   tutkinnon tasolla ja jaettu kaikkien sen profiilien kesken.
 * - `profiilit`: tutkinnon valittavissa olevat profiilit (vähintään yksi).
 */
export const Tutkinto = z.object({
  id: z.number().int().nullable(),
  nimi: LocalizedString,
  voimaantulo: z.number().int().nullable(),
  diaarinumero: z.string().nullable(),
  totsuId: z.string().nullable(),
  profiilit: z.array(Profiili),
});
export type Tutkinto = z.infer<typeof Tutkinto>;
export const TutkinnotResponse = z.array(Tutkinto);
export type TutkinnotResponse = z.infer<typeof TutkinnotResponse>;
