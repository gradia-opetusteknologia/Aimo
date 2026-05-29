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
import { paivitaHaastatteluAktiivisuus } from "./analyticsService";

function onKaytossa() {
  const v = String(process.env.STORE_INTERVIEWS ?? "true").toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

export async function tallennaSuunnitelma(threadId: string, suunnitelma: any) {
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    INSERT INTO "haastattelut" ("thread_id", "suunnitelma")
    VALUES (${threadId}, ${JSON.stringify(suunnitelma)}::jsonb)
    ON CONFLICT ("thread_id") DO UPDATE SET
      "suunnitelma" = EXCLUDED."suunnitelma"
  `);
}

export async function tallennaHistoria(threadId: string, historia: any) {
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    INSERT INTO "haastattelut" ("thread_id", "historia")
    VALUES (${threadId}, ${JSON.stringify(historia)}::jsonb)
    ON CONFLICT ("thread_id") DO UPDATE SET
      "historia" = EXCLUDED."historia"
  `);
}

export async function tallennaRaportti(threadId: string, raportti: any) {
  await paivitaHaastatteluAktiivisuus(threadId);
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    INSERT INTO "haastattelut" ("thread_id", "raportti")
    VALUES (${threadId}, ${JSON.stringify(raportti)}::jsonb)
    ON CONFLICT ("thread_id") DO UPDATE SET
      "raportti" = EXCLUDED."raportti"
  `);
}

export async function tallennaRaporttiPdf(threadId: string, pdfBuffer: Buffer) {
  if (!onKaytossa()) return;
  const db = database();
  await db.execute(sql`
    UPDATE "haastattelut"
    SET "raportti_pdf" = ${pdfBuffer}
    WHERE "thread_id" = ${threadId}
  `);
}
