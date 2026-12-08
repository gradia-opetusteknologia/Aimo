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

import type { HaastatteluTilastoRivi, TilastoAikavali } from "@ostu/models";
import { sql } from "drizzle-orm";
import { database } from "../database/context";
import type { HaastatteluRaaka, TunnistusRaaka } from "./statisticsMappers";
import { kokoaHaastattelut } from "./statisticsMappers";
import { haeTutkintoNimet } from "./statisticsQueryService";

/**
 * Hae tutkinnon anonyymit haastattelukohtaiset rivit (haastattelutiedot-näkymä +
 * raportointirajapinta). Vain valmiit haastattelut (`tyokokemus_vuodet` ei null),
 * valinnaisesti aikavälillä ja profiililla rajattuna.
 */
export async function haeHaastattelut(
  tutkintoId: number,
  aikavali?: TilastoAikavali,
  profiiliId?: number | null,
): Promise<HaastatteluTilastoRivi[]> {
  const db = database();
  const alku = aikavali?.alku ?? null;
  const loppu = aikavali?.loppu ?? null;
  const a = alku ? sql` AND aloitusaika >= ${alku}::date` : sql``;
  const b = loppu ? sql` AND aloitusaika < (${loppu}::date + interval '1 day')` : sql``;
  const p = profiiliId ? sql` AND profiili_id = ${profiiliId}` : sql``;
  const rajaus = sql`tutkinto_id = ${tutkintoId} AND tyokokemus_vuodet IS NOT NULL${a}${b}${p}`;

  const analyticsResult = await db.execute(sql`
        SELECT
            thread_id,
            tutkinto_id,
            profiili_id,
            osaamisala_koodi,
            aloitusaika,
            tyokokemus_vuodet,
            kieli,
            peruskoulu_vuosi,
            ammatillinen_vuosi,
            ammatillinen_kesken,
            lukio_vuosi,
            lukio_kesken,
            korkeakoulu_vuosi,
            korkeakoulu_kesken,
            ulkomaan_opinnot,
            muu_osaaminen
        FROM haastattelu_analytiikka
        WHERE ${rajaus}
        ORDER BY aloitusaika
    `);

  const rows = analyticsResult.rows as unknown as HaastatteluRaaka[];
  // Tyhjä aikaväli ei ole virhe: palautetaan tyhjä lista (200), jolloin UI näyttää
  // tyhjän tilan "ei löytynyt" -virheen sijaan (yhdenmukaisesti muiden tilastojen kanssa).
  if (rows.length === 0) return [];

  const unitsResult = await db.execute(sql`
        SELECT
            thread_id,
            tutkinnon_osa_id,
            tunnistus_taso,
            tunnistettu_tyokokemuksella,
            tunnistettu_opinnoilla,
            tunnistettu_harrastuksilla
        FROM tunnistustulokset
        WHERE tutkinto_id = ${tutkintoId}
          AND tutkinnon_osa_id IS NOT NULL
          AND thread_id IN (SELECT thread_id FROM haastattelu_analytiikka WHERE ${rajaus})
        ORDER BY thread_id, tutkinnon_osa_id
    `);

  const osaamisalaNimet = rows.some((r) => r.osaamisala_koodi)
    ? (await haeTutkintoNimet(tutkintoId)).osaamisalat
    : new Map();
  return kokoaHaastattelut(rows, unitsResult.rows as unknown as TunnistusRaaka[], osaamisalaNimet);
}
