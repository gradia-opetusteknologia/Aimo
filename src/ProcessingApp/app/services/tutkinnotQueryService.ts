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

interface TutkintoRivi {
  id: number;
  pvm: string;
  tutkintoId: number;
  peruskouluVuosi: number | null;
  ammatillinenVuosi: number | null;
  ammatillinenKesken: boolean;
  lukioVuosi: number | null;
  lukioKesken: boolean;
  korkeakouluVuosi: number | null;
  korkeakouluKesken: boolean;
  ulkomaanOpinnot: boolean;
  tyokokemusVuosia: number | null;
  osatOsaamista: number[];
  osatJonkinVerran: number[];
  osatEiTunnistettu: number[];
  tunnistettuTyokokemuksella: boolean;
  tunnistettuKoulutuksella: boolean;
  tunnistettuMuulla: boolean;
  kieli: string;
  muuOsaaminen: boolean;
}

function muotoilePvm(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export async function haeTutkinnot(tutkintoId: number): Promise<TutkintoRivi[]> {
  const db = database();

  const analyticsResult = await db.execute(sql`
        SELECT
            thread_id,
            tutkinto_id,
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
            tunnistettu_tyokokemuksella,
            tunnistettu_koulutuksella,
            tunnistettu_muulla,
            muu_osaaminen
        FROM haastattelu_analytiikka
        WHERE tutkinto_id = ${tutkintoId}
          AND tyokokemus_vuodet IS NOT NULL
        ORDER BY aloitusaika
    `);

  const rows = analyticsResult.rows as any[];
  if (rows.length === 0) {
    throw new Error("Tutkintoa ei löytynyt tai siihen ei ole vielä valmiita haastatteluja");
  }

  const unitsResult = await db.execute(sql`
        SELECT thread_id, tutkinnon_osa_id, tunnistus_taso
        FROM tunnistustulokset
        WHERE tutkinto_id = ${tutkintoId}
          AND tutkinnon_osa_id IS NOT NULL
        ORDER BY thread_id, tutkinnon_osa_id
    `);

  const unitsByThread = new Map<
    string,
    { osaamista: number[]; jonkinVerran: number[]; eiTunnistettu: number[] }
  >();
  for (const row of unitsResult.rows as any[]) {
    const tid = row.thread_id as string;
    if (!unitsByThread.has(tid)) {
      unitsByThread.set(tid, { osaamista: [], jonkinVerran: [], eiTunnistettu: [] });
    }
    const entry = unitsByThread.get(tid)!;
    const unitId = parseInt(row.tutkinnon_osa_id, 10);
    if (row.tunnistus_taso === "osaamista") entry.osaamista.push(unitId);
    else if (row.tunnistus_taso === "jonkin_verran_osaamista") entry.jonkinVerran.push(unitId);
    else if (row.tunnistus_taso === "ei_tunnistettu") entry.eiTunnistettu.push(unitId);
  }

  return rows.map((row, index) => {
    const units = unitsByThread.get(row.thread_id) ?? {
      osaamista: [],
      jonkinVerran: [],
      eiTunnistettu: [],
    };
    const workYears =
      row.tyokokemus_vuodet != null ? Math.round(parseFloat(row.tyokokemus_vuodet)) : null;

    return {
      id: index,
      pvm: muotoilePvm(new Date(row.aloitusaika)),
      tutkintoId: row.tutkinto_id as number,
      peruskouluVuosi: row.peruskoulu_vuosi ?? null,
      ammatillinenVuosi: row.ammatillinen_vuosi ?? null,
      ammatillinenKesken: row.ammatillinen_kesken ?? false,
      lukioVuosi: row.lukio_vuosi ?? null,
      lukioKesken: row.lukio_kesken ?? false,
      korkeakouluVuosi: row.korkeakoulu_vuosi ?? null,
      korkeakouluKesken: row.korkeakoulu_kesken ?? false,
      ulkomaanOpinnot: row.ulkomaan_opinnot ?? false,
      tyokokemusVuosia: workYears,
      osatOsaamista: units.osaamista,
      osatJonkinVerran: units.jonkinVerran,
      osatEiTunnistettu: units.eiTunnistettu,
      tunnistettuTyokokemuksella: row.tunnistettu_tyokokemuksella ?? false,
      tunnistettuKoulutuksella: row.tunnistettu_koulutuksella ?? false,
      tunnistettuMuulla: row.tunnistettu_muulla ?? false,
      kieli: row.kieli ?? "unknown",
      muuOsaaminen: row.muu_osaaminen ?? false,
    } satisfies TutkintoRivi;
  });
}
