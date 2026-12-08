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

import type { Kieli, LuoRaporttiRequest, RaporttiMeta } from "@ostu/models";
import { sql } from "drizzle-orm";
import { database } from "../database/context";
import { poistaSaie } from "../langgraph/saikeenPoisto";

function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v ?? "");
}

/** `raportit`-taulun metatietorivi ilman PDF-sarakkeita. */
type RaporttiRivi = {
  id: unknown;
  kohde_tutkinto_id: unknown;
  kohde_osaamisala_koodi: string | null;
  alkuperainen_kieli: unknown;
  raportti_data: RaporttiMeta["raporttiData"];
  valmistunut_at: unknown;
};

function mapMeta(r: RaporttiRivi): RaporttiMeta {
  return {
    id: Number(r.id),
    kohdeTutkintoId: Number(r.kohde_tutkinto_id),
    kohdeOsaamisalaKoodi: r.kohde_osaamisala_koodi ?? null,
    alkuperainenKieli: r.alkuperainen_kieli as Kieli,
    valmistunutAt: toIso(r.valmistunut_at),
    raporttiData: r.raportti_data,
  };
}

/** Hae käyttäjän valmis raportti metatietoineen ilman PDF-tavujonoa. */
export async function getRaportti(aimoUserId: string): Promise<RaporttiMeta | null> {
  const db = database();
  const res = await db.execute(sql`
    SELECT "id", "kohde_tutkinto_id", "kohde_osaamisala_koodi", "alkuperainen_kieli",
           "raportti_data", "valmistunut_at"
    FROM "raportit" WHERE "omistaja_aimo_user_id" = ${aimoUserId}
  `);
  const row = res.rows?.[0] as RaporttiRivi | undefined;
  return row ? mapMeta(row) : null;
}

/** Raporttirivin PDF-sarake kieltä kohden. */
const PDF_COLUMN: Record<Kieli, string> = {
  fi: "pdf_fi",
  sv: "pdf_sv",
  en: "pdf_en",
};

/** PDF-tavujonot kielittäin (kaikki kolme tallennetaan kerralla). */
export type RaporttiPdfit = Record<Kieli, Buffer>;

/** Hae yhden kielen tallennettu PDF tai `null`. */
export async function getRaporttiPdf(aimoUserId: string, kieli: Kieli): Promise<Buffer | null> {
  const db = database();
  const column = PDF_COLUMN[kieli] ?? PDF_COLUMN.fi;
  const res = await db.execute(sql`
    SELECT ${sql.identifier(column)} AS pdf
    FROM "raportit" WHERE "omistaja_aimo_user_id" = ${aimoUserId}
  `);
  const row = res.rows?.[0] as { pdf: Buffer | Uint8Array | null } | undefined;
  const pdf = row?.pdf;
  if (!pdf) return null;
  return Buffer.isBuffer(pdf) ? pdf : Buffer.from(pdf);
}

/**
 * Tallenna raportin PDF:t kaikilla kolmella kielellä (fi/sv/en) käyttäjän
 * raportille (`PUT .../pdf`).
 *
 * @returns `true` jos raporttirivi löytyi ja PDF:t tallennettiin.
 */
export async function tallennaPdf(aimoUserId: string, pdfit: RaporttiPdfit): Promise<boolean> {
  const db = database();
  const res = await db.execute(sql`
    UPDATE "raportit"
    SET "pdf_fi" = ${pdfit.fi},
        "pdf_sv" = ${pdfit.sv},
        "pdf_en" = ${pdfit.en}
    WHERE "omistaja_aimo_user_id" = ${aimoUserId}
    RETURNING "id"
  `);
  return res.rows.length > 0;
}

/** Poista käyttäjän raportti (GDPR-pyyntö). */
export async function poistaRaportti(aimoUserId: string): Promise<void> {
  const db = database();
  await db.execute(sql`
    DELETE FROM "raportit" WHERE "omistaja_aimo_user_id" = ${aimoUserId}
  `);
}

/**
 * Luo raportti annetulle omistajalle atomisesti: aiempi raportti korvataan
 * ja vastaava keskeneräinen istunto poistetaan samassa
 * transaktiossa. Istunnon säie kirjataan raportin lähteeksi
 * (`haeSaikeenRaportti`), ja sen välitila poistetaan commitin jälkeen
 * (hylätyt viestit, ks. `poistaSaie`).
 */
export async function luoRaportti(
  aimoUserId: string,
  body: LuoRaporttiRequest,
): Promise<RaporttiMeta> {
  const db = database();
  const { meta, irrotettuSaie } = await db.transaction(async (tx) => {
    const poistettu = await tx.execute(sql`
      DELETE FROM "istunnon_tila" WHERE "omistaja_aimo_user_id" = ${aimoUserId}
      RETURNING "thread_id"
    `);
    const threadId = (poistettu.rows?.[0] as { thread_id: unknown } | undefined)?.thread_id;
    const lahdeThreadId = threadId ? String(threadId) : null;
    const res = await tx.execute(raportinUpsert(aimoUserId, body, lahdeThreadId));
    return { meta: mapMeta(res.rows[0] as RaporttiRivi), irrotettuSaie: lahdeThreadId };
  });
  if (irrotettuSaie) await poistaSaie(irrotettuSaie);
  return meta;
}

/** Raportin lisäys tai korvaus; PDF:t nollataan, koska sisältö vaihtuu. */
function raportinUpsert(
  aimoUserId: string,
  body: LuoRaporttiRequest,
  lahdeThreadId: string | null,
) {
  return sql`
    INSERT INTO "raportit" (
      "omistaja_aimo_user_id", "kohde_tutkinto_id", "kohde_profiili_id", "kohde_osaamisala_koodi",
      "alkuperainen_kieli", "raportti_data", "valmistunut_at", "lahde_thread_id"
    ) VALUES (
      ${aimoUserId}, ${body.kohdeTutkintoId}, ${body.kohdeProfiiliId ?? null}, ${body.kohdeOsaamisalaKoodi ?? null},
      ${body.alkuperainenKieli}, ${JSON.stringify(body.raporttiData)}::jsonb, now(), ${lahdeThreadId}
    )
    ON CONFLICT ("omistaja_aimo_user_id") DO UPDATE SET
      "kohde_tutkinto_id" = EXCLUDED."kohde_tutkinto_id",
      "kohde_profiili_id" = EXCLUDED."kohde_profiili_id",
      "kohde_osaamisala_koodi" = EXCLUDED."kohde_osaamisala_koodi",
      "alkuperainen_kieli" = EXCLUDED."alkuperainen_kieli",
      "raportti_data" = EXCLUDED."raportti_data",
      "pdf_fi" = NULL,
      "pdf_sv" = NULL,
      "pdf_en" = NULL,
      "valmistunut_at" = now(),
      "lahde_thread_id" = EXCLUDED."lahde_thread_id"
    RETURNING "id", "kohde_tutkinto_id", "kohde_osaamisala_koodi", "alkuperainen_kieli",
              "raportti_data", "valmistunut_at"
  `;
}

/**
 * Hae käyttäjän tallennettu raportti, jos se on muodostettu annetusta säikeestä.
 * Raportin tallennus poistaa säikeen, joten saman säikeen uusintapyyntö (esim.
 * vastaus katosi aikakatkaisussa) saa tämän raportin eikä 404:ää. Vain
 * viimeisin raportti säilyy, joten aiemman kyselyn säie ei osu.
 */
export async function haeSaikeenRaportti(
  aimoUserId: string,
  threadId: string,
): Promise<RaporttiMeta | null> {
  const db = database();
  const res = await db.execute(sql`
    SELECT "id", "kohde_tutkinto_id", "kohde_osaamisala_koodi", "alkuperainen_kieli",
           "raportti_data", "valmistunut_at"
    FROM "raportit"
    WHERE "omistaja_aimo_user_id" = ${aimoUserId} AND "lahde_thread_id" = ${threadId}
  `);
  const row = res.rows?.[0] as RaporttiRivi | undefined;
  return row ? mapMeta(row) : null;
}

/**
 * Tallenna valmis raportti haastattelun valmistumishetkellä (`/api/internal/raportti`
 * -reitin kutsumana). Omistaja resolvoidaan keskeneräisen istunnon `thread_id`:n
 * perusteella poistamalla istunto samassa transaktiossa. Jos istuntoa ei löydy
 * (raportti on jo tallennettu, myös rinnakkaisen pyynnön toimesta), mitään ei
 * kirjoiteta, jottei jo tallennettu raportti ja sen lähdesäie korvaudu.
 *
 * @returns `true` jos raportti tallennettiin.
 */
export async function tallennaValmisRaportti(
  threadId: string,
  raporttiData: LuoRaporttiRequest["raporttiData"],
  meta: {
    kohdeTutkintoId: number;
    kohdeProfiiliId?: number | null;
    kohdeOsaamisalaKoodi?: string | null;
    alkuperainenKieli: Kieli;
  },
): Promise<boolean> {
  const db = database();
  const tallennettiin = await db.transaction(async (tx) => {
    const poistettu = await tx.execute(sql`
      DELETE FROM "istunnon_tila" WHERE "thread_id" = ${threadId}
      RETURNING "omistaja_aimo_user_id"
    `);
    const aimoUserId = (poistettu.rows?.[0] as { omistaja_aimo_user_id: unknown } | undefined)
      ?.omistaja_aimo_user_id;
    if (!aimoUserId) return false;
    await tx.execute(
      raportinUpsert(
        String(aimoUserId),
        {
          kohdeTutkintoId: meta.kohdeTutkintoId,
          kohdeProfiiliId: meta.kohdeProfiiliId ?? null,
          kohdeOsaamisalaKoodi: meta.kohdeOsaamisalaKoodi ?? null,
          alkuperainenKieli: meta.alkuperainenKieli,
          raporttiData,
        },
        threadId,
      ),
    );
    return true;
  });
  if (tallennettiin) await poistaSaie(threadId);
  return tallennettiin;
}
