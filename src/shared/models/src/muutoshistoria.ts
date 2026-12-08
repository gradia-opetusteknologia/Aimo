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
 * Konfiguraatiomuutosten muutoshistorian jaetut tyypit. Samaa DTO:ta käytetään
 * ProcessingAppin lukukyselyssä, UIAppin BFF-kerroksessa että pääkäyttäjän
 * hallintanäkymässä (`/hallinta/muutoshistoria`). Rivit ovat yhteenvetoja:
 * arkaluonteisia arvoja (esim. API-avaimet, LLM-API-avain) ei koskaan
 * tallenneta `vanhaArvo`/`uusiArvo`-kenttiin.
 */

import { z } from "zod";

/** Konfiguraatiomuutoksen kohdealue (vastaa tietokantataulun CHECK-rajoitetta). */
export const KONFIGURAATIO_KOHDEALUEET = [
  "tutkinnot",
  "tutkinnon_osat",
  "osaamisalat",
  "asetukset",
  "teema",
  "saavutettavuusseloste",
  "api_avaimet",
] as const;

export type KohdeAlue = (typeof KONFIGURAATIO_KOHDEALUEET)[number];

/** JSON-yhteensopiva arvo (`vanhaArvo`/`uusiArvo` JSONB-sarakkeista). */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

/** Muutoshistorian listauksen oletus- ja maksimisivukoko. */
export const MUUTOSHISTORIA_DEFAULT_LIMIT = 50;
export const MUUTOSHISTORIA_MAX_LIMIT = 200;

/**
 * Muutoshistorian hakuparametrit. `kohdealue` suodattaa yhden kohdealueen,
 * `alku`/`loppu` rajaavat muutosajan (ISO `YYYY-MM-DD`, inklusiivinen), ja
 * `limit`/`offset` toteuttavat sivutuksen (uusin ensin).
 */
export const MuutoshistoriaParams = z
  .object({
    kohdealue: z.enum(KONFIGURAATIO_KOHDEALUEET).nullable().optional(),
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
    limit: z.number().int().min(1).max(MUUTOSHISTORIA_MAX_LIMIT).optional(),
    offset: z.number().int().min(0).optional(),
  })
  .strict();
export type MuutoshistoriaParams = z.infer<typeof MuutoshistoriaParams>;

/** Yksittäinen muutoshistorian rivi (kuka, mitä, milloin, vanha/uusi). */
export interface KonfiguraatioMuutosRivi {
  id: number;
  /** ISO 8601 -aikaleima. */
  muutosaika: string;
  /** Tekijän EntraUPN kirjoitushetkellä (säilyy vaikka käyttäjä poistettaisiin). */
  tekijaEntraUpn: string | null;
  kohdealue: KohdeAlue;
  /** Kohteen tunniste, esim. tutkinto_id, kieli, asetuksen avain. */
  tunniste: string | null;
  /** Vapaamuotoinen, ihmiselle ymmärrettävä lyhyt kuvaus muutoksesta. */
  kuvaus: string | null;
  /** Edellinen arvo soveltuvin osin (NULL ensimmäisellä luonnilla). */
  vanhaArvo: JsonValue;
  /** Uusi arvo soveltuvin osin (NULL poistolla). */
  uusiArvo: JsonValue;
}

/** Muutoshistorian listausvastaus sivutustietoineen. */
export interface MuutoshistoriaTulos {
  rivit: KonfiguraatioMuutosRivi[];
  /** Onko hakuehtoihin lisää rivejä tämän sivun jälkeen (offset-sivutus). */
  onLisaa: boolean;
}
