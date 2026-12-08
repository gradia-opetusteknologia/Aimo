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
import { OpiskelijaProfiili } from "./haastattelu";
import { Kieli } from "./language";

/**
 * Käyttäjän profiili ja kieliasetukset. `aimo_users`-tauluun tallennetut
 * **kaksi erillistä** kielivalintaa, jotta molemmat säilyvät oletuksina yli
 * istuntojen:
 *
 *  - `uiKieli`: käyttöliittymän kieli. SSR tuottaa tästä oletuskielen
 *    sivun ensimmäisellä latauksella ilman evästettä.
 *  - `kyselyKieli`: viimeksi valittu kyselyn/raportin kieli. Toimii
 *    *Aloita kysely* -sivun kielivalinnan oletuksena. Lukittu istuntokohtainen
 *    arvo tallentuu edelleen `istunnon_tila.kieli`-sarakkeeseen.
 *
 * Molemmat ovat `null`, kunnes käyttäjä on tehnyt valinnan vähintään kerran.
 */
export const KayttajaProfiili = z.object({
  entraUpn: z.string().nullable(),
  uiKieli: Kieli.nullable(),
  kyselyKieli: Kieli.nullable(),
});
export type KayttajaProfiili = z.infer<typeof KayttajaProfiili>;

/**
 * Pyyntö käyttäjän kieliasetusten päivittämiseen (`PUT /api/internal/kayttaja/oma`).
 * Molemmat kentät ovat valinnaisia, mutta vähintään yksi on annettava — UI
 * päivittää joko `uiKieli`:n (käyttäjävalikko/Aloitus-sivu) tai `kyselyKieli`:n
 * (kyselyn aloitus) kerrallaan.
 */
export const KieliasetuksetRequest = z
  .object({
    uiKieli: Kieli.optional(),
    kyselyKieli: Kieli.optional(),
  })
  .refine((v) => v.uiKieli !== undefined || v.kyselyKieli !== undefined, {
    message: "Vähintään yksi kieliasetus (uiKieli tai kyselyKieli) vaaditaan",
  });
export type KieliasetuksetRequest = z.infer<typeof KieliasetuksetRequest>;

/**
 * Tallennettujen esitietojen skeemaversio (`kayttajan_esitiedot.skeema_versio`).
 *
 * Kasvata tätä aina, kun `OpiskelijaProfiili` muuttuu tavalla, joka tekee
 * aiemmin tallennetusta sisällöstä kelvottoman. Vanhemmalla versiolla
 * tallennettuja esitietoja ei esitäytetä, vaan kysely aloitetaan tyhjänä —
 * `OpiskelijaProfiili` on `.strict()`, joten osittainen palautus ei ole
 * turvallista ilman erillistä migraatiologiikkaa.
 */
export const ESITIEDOT_SKEEMA_VERSIO = 1;

/**
 * Käyttäjäprofiiliin muistetut esitiedot, joilla seuraava kysely esitäytetään.
 *
 * Elinkaari poikkeaa `istunnon_tila`:sta: istunto poistetaan raportin
 * valmistuessa, mutta nämä säilyvät `aimo_users`-rivin mukana, eli
 * `AIMO_USER_RETENTION_DAYS`:n verran viimeisimmästä kirjautumisesta.
 *
 * Sisältö poikkeaa istunnon esitietolomakkeesta kahdella tapaa:
 *
 *  - `liittyyTutkintoon`-merkinnät on karsittu pois. Ne ovat arvio suhteessa
 *    kohdetutkintoon ja ohjaavat haastattelun aiheiden priorisointia, joten
 *    väärälle tutkinnolle laskettuina ne vääristäisivät haastattelua. Arvot
 *    muodostetaan aina uudelleen Yhteenveto-sivulla.
 *  - Vain `tutkintoId` muistetaan. Profiili, osaamisala ja tutkintonimike
 *    valitaan joka kerta uudelleen, koska ne ovat tutkintokohtaisia valintoja
 *    ja pääkäyttäjä voi muuttaa niitä kyselyjen välillä.
 */
export const TallennetutEsitiedot = z.object({
  esitiedot: OpiskelijaProfiili,
  /**
   * Viimeksi käytetty tutkinto. Esivalitaan vain, jos se löytyy yhä
   * opiskelijalle näytettävästä tutkintoluettelosta — poistettu tai
   * uudella perusteversiolla korvattu tutkinto jää esivalitsematta.
   */
  tutkintoId: z.number().int().nullable(),
  paivitettyAt: z.string(),
});
export type TallennetutEsitiedot = z.infer<typeof TallennetutEsitiedot>;
