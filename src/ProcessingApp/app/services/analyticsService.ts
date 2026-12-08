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

import type { LocalizedString } from "@ostu/models";
import { logger } from "@ostu/utils";
import { eq, sql } from "drizzle-orm";
import { database } from "../database/context";
import {
  haastatteluAnalytiikka,
  tunnistustulokset,
  tutkintokonfiguraatio,
} from "../database/schema";
import type { OsaTulos } from "./statisticsMappers";

/**
 * Lukee tutkinnon identiteetin "snapshotin" konfiguraatiosta haastattelun
 * alkaessa. Tilastojen nimet eivät saa riippua tutkintokonfiguraation myöhemmästä
 * elinkaaresta (poisto/päivitys uuteen perusteversioon), joten nimi, koulutuskoodi
 * ja diaarinumero kirjataan haastatteluriville sellaisenaan.
 */
async function lueTutkintoSnapshot(tutkintoId: number): Promise<{
  tutkintoNimi: LocalizedString | null;
  koulutuskoodiArvo: string | null;
  diaarinumero: string | null;
}> {
  const tyhja = { tutkintoNimi: null, koulutuskoodiArvo: null, diaarinumero: null };
  try {
    const db = database();
    const rows = await db
      .select({
        tutkintoData: tutkintokonfiguraatio.tutkintoData,
        koulutuskoodiArvo: tutkintokonfiguraatio.koulutuskoodiArvo,
        diaarinumero: tutkintokonfiguraatio.diaarinumero,
      })
      .from(tutkintokonfiguraatio)
      .where(eq(tutkintokonfiguraatio.id, String(tutkintoId)))
      .limit(1);
    const row = rows[0];
    if (!row) return tyhja;
    const data = row.tutkintoData as { nimi?: unknown } | null;
    const tutkintoNimi =
      data?.nimi && typeof data.nimi === "object" ? (data.nimi as LocalizedString) : null;
    return {
      tutkintoNimi,
      koulutuskoodiArvo: row.koulutuskoodiArvo ?? null,
      diaarinumero: row.diaarinumero ?? null,
    };
  } catch (e) {
    logger.warn(
      `Tutkinnon snapshotin luku epäonnistui (tutkinto ${tutkintoId}): ${(e as Error)?.message}`,
    );
    return tyhja;
  }
}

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
  profiiliId?: number | null;
  osaamisalaKoodi?: string | null;
  kieli?: string;
}) {
  const db = database();
  const snapshot = await lueTutkintoSnapshot(payload.tutkintoId);
  await db
    .insert(haastatteluAnalytiikka)
    .values({
      threadId: payload.threadId,
      tutkintoId: payload.tutkintoId,
      profiiliId: payload.profiiliId ?? null,
      osaamisalaKoodi: payload.osaamisalaKoodi || null,
      kieli: payload.kieli ?? null,
      tutkintoNimi: snapshot.tutkintoNimi,
      koulutuskoodiArvo: snapshot.koulutuskoodiArvo,
      diaarinumero: snapshot.diaarinumero,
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
  muuOsaaminen: boolean;
}

/**
 * Kirjaa valmiin raportin tilastotiedot. Raportin uudelleenmuodostus samalle
 * haastattelulle korvaa aiemmat tunnistusrivit, jotta osakohtaiset luvut eivät
 * tuplaannu.
 */
export async function kirjaaTilasto(params: {
  threadId: string;
  tutkintoId: number;
  profiiliId?: number | null;
  tyokokemusVuodet: number;
  tulokset: OsaTulos[];
  tutkintoTiedot?: TutkintoTiedot;
}) {
  const t = params.tutkintoTiedot;
  await database().transaction(async (db) => {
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
            "muu_osaaminen" = ${t?.muuOsaaminen ?? false}
        WHERE "thread_id" = ${params.threadId}
    `);
    await db.delete(tunnistustulokset).where(eq(tunnistustulokset.threadId, params.threadId));
    if (params.tulokset.length > 0) {
      await db.insert(tunnistustulokset).values(
        params.tulokset.map((r) => ({
          threadId: params.threadId,
          tutkintoId: params.tutkintoId,
          profiiliId: params.profiiliId ?? null,
          tutkinnonOsaId: r.tutkinnonOsaId,
          tunnistusTaso: r.tunnistusTaso,
          tunnistettuTyokokemuksella: r.tunnistettuTyokokemuksella ?? null,
          tunnistettuOpinnoilla: r.tunnistettuOpinnoilla ?? null,
          tunnistettuHarrastuksilla: r.tunnistettuHarrastuksilla ?? null,
        })),
      );
    }
  });
}
