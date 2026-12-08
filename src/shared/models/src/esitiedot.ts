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

export const Esitieto = z.object({
  tutkintoId: z.number(),
});
export type Esitieto = z.infer<typeof Esitieto>;

/**
 * Kentän alkuperä. `"opintopolku"` = arvo on tuotu Oma
 * opintopolku -palvelusta eikä sitä ole muokattu; `"kayttaja"` = käyttäjän itse
 * syöttämä tai muokkaama (oletus, kun merkintä puuttuu).
 */
export const KentanLahde = z.enum(["opintopolku", "kayttaja"]);
export type KentanLahde = z.infer<typeof KentanLahde>;

/**
 * Yhden kentän alkuperämetatieto. `tuotuArvo` säilyttää tuontihetken arvon,
 * jotta palvelinpuolen muokkausmitätöinti (muokattu kenttä menettää
 * opintopolku-merkintänsä) voi verrata nykyarvoa alkuperäiseen ilman erillistä
 * istuntotaulua. `tuotuArvo` asetetaan vain `lahde === "opintopolku"` -kentille.
 */
export const Kenttametatieto = z.object({
  lahde: KentanLahde,
  paivitetty_at: z.string().datetime(),
  tuotuArvo: z.unknown().optional(),
});
export type Kenttametatieto = z.infer<typeof Kenttametatieto>;

/**
 * Kenttäpolku → metatieto -kartta. Avain on profiilin kenttäpolku,
 * esim. `"opinnot.koulutukset[0].tutkintoTaiPaaine"` tai
 * `"opinnot.perusKoulu.valmistumisvuosi"`.
 */
export const Kenttametatiedot = z.record(z.string(), Kenttametatieto);
export type Kenttametatiedot = z.infer<typeof Kenttametatiedot>;
