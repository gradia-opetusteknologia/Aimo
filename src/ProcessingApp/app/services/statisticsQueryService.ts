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

export interface TilastoTulos {
  tutkintoId: number;
  kayttajaMaarat: {
    aloitetutHaastattelut: number;
    valmistuneetRaportit: number;
    kielet: Record<string, number>;
  };
  tunnistettuOsaaminen: {
    yhteensa: {
      osaamista: number;
      jonkinVerranOsaamista: number;
      eiTunnistettu: number;
    };
  };
  tutkinnonOsat: Array<{
    tutkinnonOsaId: number;
    osaamista: number;
    jonkinVerranOsaamista: number;
    eiTunnistettu: number;
    tunnistettuTyokokemuksella: number;
    tunnistettuKoulutuksella: number;
    tunnistettuMuulla: number;
  }>;
  opiskelijoidenTaustatiedot: {
    tyokokemusVuosina: {
      keskiarvo: number | null;
      mediaani: number | null;
      jakauma: Record<string, number>;
    };
  };
}

export async function haeSaatavillaOlevatTutkinnot(): Promise<
  Array<{ tutkintoId: number; haastatteluita: number }>
> {
  const db = database();
  const result = await db.execute(sql`
        SELECT tutkinto_id, COUNT(*) as haastatteluita
        FROM haastattelu_analytiikka
        WHERE tyokokemus_vuodet IS NOT NULL
        GROUP BY tutkinto_id
        ORDER BY haastatteluita DESC, tutkinto_id
    `);
  return (result.rows as any[]).map((r) => ({
    tutkintoId: parseInt(r.tutkinto_id, 10),
    haastatteluita: parseInt(r.haastatteluita, 10),
  }));
}

export async function haeTilastot(tutkintoId: number): Promise<TilastoTulos> {
  const db = database();

  const userCountsResult = await db.execute(sql`
        SELECT
            COUNT(*)::text AS total,
            COUNT(tyokokemus_vuodet)::text AS with_report
        FROM haastattelu_analytiikka
        WHERE tutkinto_id = ${tutkintoId}
    `);
  const userCounts = userCountsResult.rows[0] as any;
  if (parseInt(userCounts?.total ?? "0", 10) === 0) {
    throw new Error("Tutkintoa ei löytynyt tai siihen ei ole vielä haastatteluja");
  }

  const langResult = await db.execute(sql`
        SELECT COALESCE(kieli, 'unknown') AS kieli, COUNT(*)::text AS cnt
        FROM haastattelu_analytiikka
        WHERE tutkinto_id = ${tutkintoId}
        GROUP BY kieli
    `);
  const langMap: Record<string, number> = {};
  for (const row of langResult.rows as any[]) {
    langMap[row.kieli] = parseInt(row.cnt, 10);
  }

  const recognitionResult = await db.execute(sql`
        SELECT tunnistus_taso, COUNT(*)::text AS cnt
        FROM tunnistustulokset
        WHERE tutkinto_id = ${tutkintoId}
        GROUP BY tunnistus_taso
    `);
  const totalsMap: Record<string, number> = {};
  for (const row of recognitionResult.rows as any[]) {
    totalsMap[row.tunnistus_taso] = parseInt(row.cnt, 10);
  }

  const perUnitResult = await db.execute(sql`
        SELECT
            u.tutkinnon_osa_id::text,
            u.tunnistus_taso,
            COUNT(*)::text AS cnt,
            COUNT(NULLIF(i.tunnistettu_tyokokemuksella, false))::text as tyokokemus_cnt,
            COUNT(NULLIF(i.tunnistettu_koulutuksella, false))::text as koulutus_cnt,
            COUNT(NULLIF(i.tunnistettu_muulla, false))::text as muulla_cnt
        FROM tunnistustulokset u
        JOIN haastattelu_analytiikka i ON u.thread_id = i.thread_id
        WHERE u.tutkinto_id = ${tutkintoId}
          AND u.tutkinnon_osa_id IS NOT NULL
        GROUP BY u.tutkinnon_osa_id, u.tunnistus_taso
        ORDER BY u.tutkinnon_osa_id
    `);
  const unitMap = new Map<
    number,
    {
      osaamista: number;
      jonkinVerranOsaamista: number;
      eiTunnistettu: number;
      tunnistettuTyokokemuksella: number;
      tunnistettuKoulutuksella: number;
      tunnistettuMuulla: number;
    }
  >();

  for (const row of perUnitResult.rows as any[]) {
    const uid = parseInt(row.tutkinnon_osa_id, 10);
    if (!unitMap.has(uid)) {
      unitMap.set(uid, {
        osaamista: 0,
        jonkinVerranOsaamista: 0,
        eiTunnistettu: 0,
        tunnistettuTyokokemuksella: 0,
        tunnistettuKoulutuksella: 0,
        tunnistettuMuulla: 0,
      });
    }
    const entry = unitMap.get(uid)!;
    const count = parseInt(row.cnt, 10);

    if (row.tunnistus_taso === "osaamista") entry.osaamista = count;
    else if (row.tunnistus_taso === "jonkin_verran_osaamista")
      entry.jonkinVerranOsaamista = count;
    else if (row.tunnistus_taso === "ei_tunnistettu") entry.eiTunnistettu = count;

    if (
      row.tunnistus_taso === "osaamista" ||
      row.tunnistus_taso === "jonkin_verran_osaamista"
    ) {
      entry.tunnistettuTyokokemuksella += parseInt(row.tyokokemus_cnt, 10);
      entry.tunnistettuKoulutuksella += parseInt(row.koulutus_cnt, 10);
      entry.tunnistettuMuulla += parseInt(row.muulla_cnt, 10);
    }
  }

  const workExpResult = await db.execute(sql`
        SELECT
            ROUND(AVG(tyokokemus_vuodet), 1)::text AS avg_years,
            ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY tyokokemus_vuodet)::numeric, 1)::text AS median_years,
            COUNT(*) FILTER (WHERE tyokokemus_vuodet < 1)::text AS bucket_0_1,
            COUNT(*) FILTER (WHERE tyokokemus_vuodet >= 1 AND tyokokemus_vuodet < 3)::text AS bucket_1_3,
            COUNT(*) FILTER (WHERE tyokokemus_vuodet >= 3 AND tyokokemus_vuodet < 5)::text AS bucket_3_5,
            COUNT(*) FILTER (WHERE tyokokemus_vuodet >= 5 AND tyokokemus_vuodet < 10)::text AS bucket_5_10,
            COUNT(*) FILTER (WHERE tyokokemus_vuodet >= 10)::text AS bucket_10_plus
        FROM haastattelu_analytiikka
        WHERE tutkinto_id = ${tutkintoId}
          AND tyokokemus_vuodet IS NOT NULL
    `);
  const stats = (workExpResult.rows[0] as any) ?? {};

  return {
    tutkintoId,
    kayttajaMaarat: {
      aloitetutHaastattelut: parseInt(userCounts?.total ?? "0", 10),
      valmistuneetRaportit: parseInt(userCounts?.with_report ?? "0", 10),
      kielet: langMap,
    },
    tunnistettuOsaaminen: {
      yhteensa: {
        osaamista: totalsMap["osaamista"] ?? 0,
        jonkinVerranOsaamista: totalsMap["jonkin_verran_osaamista"] ?? 0,
        eiTunnistettu: totalsMap["ei_tunnistettu"] ?? 0,
      },
    },
    tutkinnonOsat: Array.from(unitMap.entries()).map(([id, counts]) => ({
      tutkinnonOsaId: id,
      ...counts,
    })),
    opiskelijoidenTaustatiedot: {
      tyokokemusVuosina: {
        keskiarvo: stats.avg_years != null ? parseFloat(stats.avg_years) : null,
        mediaani: stats.median_years != null ? parseFloat(stats.median_years) : null,
        jakauma: {
          "0-1": parseInt(stats.bucket_0_1 ?? "0", 10),
          "1-3": parseInt(stats.bucket_1_3 ?? "0", 10),
          "3-5": parseInt(stats.bucket_3_5 ?? "0", 10),
          "5-10": parseInt(stats.bucket_5_10 ?? "0", 10),
          yli10: parseInt(stats.bucket_10_plus ?? "0", 10),
        },
      },
    },
  };
}
