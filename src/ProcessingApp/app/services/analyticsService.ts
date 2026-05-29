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
import { haastatteluAnalytiikka, tunnistustulokset } from "../database/schema";

export async function paivitaHaastatteluAktiivisuus(threadId: string) {
  const db = database();
  await db.execute(sql`
        UPDATE "haastattelu_analytiikka"
        SET "viimeisin_aktiivisuus" = now()
        WHERE "thread_id" = ${threadId}
    `);
}

export async function kirjaaHaastatteluAloitettu(payload: {
  threadId: string;
  tutkintoId: number;
  kieli?: string;
}) {
  const db = database();
  await db
    .insert(haastatteluAnalytiikka)
    .values({
      threadId: payload.threadId,
      tutkintoId: payload.tutkintoId,
      kieli: payload.kieli ?? null,
    })
    .onConflictDoUpdate({
      target: haastatteluAnalytiikka.threadId,
      set: {
        viimeisinAktiivisuus: sql`now()`,
      },
    });
}

export interface TutkintoTiedot {
  peruskouluVuosi: number | null;
  ammatillinenVuosi: number | null;
  ammatillinenKesken: boolean;
  lukioVuosi: number | null;
  lukioKesken: boolean;
  korkeakouluVuosi: number | null;
  korkeakouluKesken: boolean;
  ulkomaanOpinnot: boolean;
  tunnistettuTyokokemuksella: boolean;
  tunnistettuKoulutuksella: boolean;
  tunnistettuMuulla: boolean;
  muuOsaaminen: boolean;
}

export async function kirjaaTilasto(params: {
  threadId: string;
  tutkintoId: number;
  tyokokemusVuodet: number;
  tulokset: Array<{ tutkinnonOsaId: number | null; tunnistusTaso: string }>;
  tutkintoTiedot?: TutkintoTiedot;
}) {
  const db = database();
  const t = params.tutkintoTiedot;
  await db.execute(sql`
        UPDATE "haastattelu_analytiikka"
        SET "tyokokemus_vuodet" = ${params.tyokokemusVuodet},
            "peruskoulu_vuosi" = ${t?.peruskouluVuosi ?? null},
            "ammatillinen_vuosi" = ${t?.ammatillinenVuosi ?? null},
            "ammatillinen_kesken" = ${t?.ammatillinenKesken ?? false},
            "lukio_vuosi" = ${t?.lukioVuosi ?? null},
            "lukio_kesken" = ${t?.lukioKesken ?? false},
            "korkeakoulu_vuosi" = ${t?.korkeakouluVuosi ?? null},
            "korkeakoulu_kesken" = ${t?.korkeakouluKesken ?? false},
            "ulkomaan_opinnot" = ${t?.ulkomaanOpinnot ?? false},
            "tunnistettu_tyokokemuksella" = ${t?.tunnistettuTyokokemuksella ?? false},
            "tunnistettu_koulutuksella" = ${t?.tunnistettuKoulutuksella ?? false},
            "tunnistettu_muulla" = ${t?.tunnistettuMuulla ?? false},
            "muu_osaaminen" = ${t?.muuOsaaminen ?? false}
        WHERE "thread_id" = ${params.threadId}
    `);
  if (params.tulokset.length > 0) {
    await db.insert(tunnistustulokset).values(
      params.tulokset.map((r) => ({
        threadId: params.threadId,
        tutkintoId: params.tutkintoId,
        tutkinnonOsaId: r.tutkinnonOsaId,
        tunnistusTaso: r.tunnistusTaso,
      })),
    );
  }
}
