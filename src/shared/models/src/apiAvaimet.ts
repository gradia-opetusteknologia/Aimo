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
 * Raportointirajapinnan API-avainten jaetut tyypit. Selväkielistä avainta ei
 * koskaan kuljeteta listauksissa — vain `ApiAvainLuotu.avain` sisältää sen
 * kertaalleen luonnin yhteydessä.
 */

/** Pääkäyttäjälle näytettävät avaimen metatiedot (ei selväkielistä avainta). */
export interface ApiAvainMeta {
  id: number;
  /** Avaimen tunnistettava alkuosa, esim. `aimo_rk_ab12`. */
  etuliite: string;
  kuvaus: string | null;
  /** ISO 8601 -aikaleima. */
  luotuAt: string;
  /** ISO 8601 -aikaleima tai `null`, jos avainta ei ole vielä käytetty. */
  viimeisinKayttoAt: string | null;
  voimassa: boolean;
  /** ISO 8601 -aikaleima tai `null`, jos avainta ei ole kumottu. */
  kumottuAt: string | null;
}

/** Avaimen luontivastaus: selväkielinen avain (näytetään kerran) + metatiedot. */
export interface ApiAvainLuotu {
  /** Selväkielinen avain — näytetään pääkäyttäjälle vain tämän kerran. */
  avain: string;
  meta: ApiAvainMeta;
}

/** Uuden avaimen luonnin syöte. */
export interface ApiAvainLuontiPyynto {
  kuvaus?: string | null;
}
