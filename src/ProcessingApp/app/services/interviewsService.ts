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

import { sql } from "drizzle-orm";
import { database } from "../database/context";

function onKaytossa() {
  const v = String(process.env.STORE_INTERVIEWS ?? "true").toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

/**
 * Reaaliaikainen haastattelun suunnitelmaosan tallennus. Kirjoitetaan
 * keskeneräisen istunnon riville `thread_id`:n perusteella. Rivi on luotu
 * haastattelun aloituksessa (aloitaHaastattelu), joten UPDATE riittää.
 */
export async function tallennaSuunnitelma(threadId: string, suunnitelma: unknown) {
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    UPDATE "istunnon_tila"
    SET "suunnitelma" = ${JSON.stringify(suunnitelma)}::jsonb,
        "updated_at" = now()
    WHERE "thread_id" = ${threadId}
  `);
}

/**
 * Reaaliaikainen haastattelun keskusteluhistorian tallennus.
 */
export async function tallennaHistoria(threadId: string, historia: unknown) {
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    UPDATE "istunnon_tila"
    SET "historia" = ${JSON.stringify(historia)}::jsonb,
        "updated_at" = now()
    WHERE "thread_id" = ${threadId}
  `);
}

/**
 * Reaaliaikainen tunnistettujen osaamisten tallennus.
 */
export async function tallennaTunnistetutOsaamiset(threadId: string, tunnistetut: unknown) {
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    UPDATE "istunnon_tila"
    SET "tunnistetut_osaamiset" = ${JSON.stringify(tunnistetut)}::jsonb,
        "updated_at" = now()
    WHERE "thread_id" = ${threadId}
  `);
}
