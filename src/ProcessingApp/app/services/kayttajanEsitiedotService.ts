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
 * Käyttäjäprofiiliin muistetut esitiedot, joilla seuraava kysely esitäytetään.
 *
 * Istunto poistetaan raportin valmistuessa, joten esitietolomakkeen
 * sisältö on kopioitava talteen jo istuntoa tallennettaessa. Kopiointi tehdään
 * kirjoitushetkellä (`upsertIstunto`, `aloitaHaastatteluIstunto`), jolloin
 * raportinluontia ei tarvitse koskea: esitiedot lukitaan haastattelun alkaessa,
 * joten viimeisin sisältö on aina jo kopioitu ennen lukitusta.
 */

import {
  ESITIEDOT_SKEEMA_VERSIO,
  OpiskelijaProfiili,
  type TallennetutEsitiedot,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { sql } from "drizzle-orm";
import { database } from "../database/context";

/** Kirjoitusyhteys: joko poolattu yhteys tai käynnissä oleva transaktio. */
type Executor = Pick<ReturnType<typeof database>, "execute">;

function jsonbParam(value: unknown) {
  return value === null || value === undefined ? sql`NULL` : sql`${JSON.stringify(value)}::jsonb`;
}

function onObjekti(arvo: unknown): arvo is Record<string, unknown> {
  return typeof arvo === "object" && arvo !== null && !Array.isArray(arvo);
}

/**
 * Poista `liittyyTutkintoon`-merkinnät koko profiilista.
 *
 * Merkintä on arvio suhteessa **kohdetutkintoon**, ei neutraalia taustatietoa,
 * ja haastattelun suunnittelusolmu suodattaa sekä priorisoi aiheita sillä
 * (`langgraph/nodes/suunnitelma.ts`). Väärälle tutkinnolle laskettuna se
 * vääristäisi haastattelua näkymättömästi, koska oletusarvo `"ei_liity"`
 * pudottaa osaamisen hiljaa pois. Arvot muodostetaan siksi aina uudelleen
 * Yhteenveto-sivulla kohdetutkinnon perusteella.
 *
 * Käydään koko rakenne läpi rekursiivisesti, koska merkintä esiintyy sekä
 * `opinnot.perusKoulu`- että `opinnot.koulutukset[]`- ja `tyokokemus[]`-tasolla.
 */
function karsiLiittyvyydet<T>(arvo: T): T {
  if (Array.isArray(arvo)) {
    return arvo.map((alkio) => karsiLiittyvyydet(alkio)) as unknown as T;
  }
  if (onObjekti(arvo)) {
    const tulos: Record<string, unknown> = {};
    for (const [avain, sisalto] of Object.entries(arvo)) {
      if (avain === "liittyyTutkintoon") continue;
      tulos[avain] = karsiLiittyvyydet(sisalto);
    }
    return tulos as unknown as T;
  }
  return arvo;
}

/**
 * Hae käyttäjän muistetut esitiedot, tai `null` jos niitä ei ole tai niitä ei
 * voi turvallisesti käyttää.
 *
 * Palauttaa `null` myös silloin, kun tallennettu sisältö on vanhempaa
 * skeemaversiota tai ei läpäise validointia. `OpiskelijaProfiili` on
 * `.strict()`, joten osittaista palautusta ei voi tehdä ilman erillistä
 * migraatiologiikkaa — turvallisin lopputulos on aloittaa kysely tyhjänä.
 */
export async function haeEsitiedot(aimoUserId: string): Promise<TallennetutEsitiedot | null> {
  const db = database();
  const res = await db.execute(sql`
    SELECT * FROM "kayttajan_esitiedot" WHERE "aimo_user_id" = ${aimoUserId}
  `);
  const row = res.rows?.[0] as Record<string, unknown> | undefined;
  if (!row || row.esitiedot == null) return null;

  if (Number(row.skeema_versio) !== ESITIEDOT_SKEEMA_VERSIO) {
    logger.info(
      "haeEsitiedot: ohitetaan vanha skeemaversio",
      `tallennettu=${row.skeema_versio}`,
      `nykyinen=${ESITIEDOT_SKEEMA_VERSIO}`,
    );
    return null;
  }

  const parsed = OpiskelijaProfiili.safeParse(row.esitiedot);
  if (!parsed.success) {
    logger.warn(
      "haeEsitiedot: tallennetut esitiedot eivät läpäisseet validointia, ohitetaan esitäyttö:",
      parsed.error.issues[0]?.path.join(".") ?? "-",
    );
    return null;
  }

  const paivitettyAt = row.paivitetty_at;
  return {
    esitiedot: parsed.data,
    tutkintoId: row.tutkinto_id != null ? Number(row.tutkinto_id) : null,
    paivitettyAt:
      paivitettyAt instanceof Date ? paivitettyAt.toISOString() : String(paivitettyAt ?? ""),
  };
}

/**
 * Kopioi esitietolomakkeen sisältö käyttäjäprofiiliin.
 *
 * Kutsutaan istunnon kirjoituspoluista, ja koska muistaminen on
 * käyttömukavuutta eikä istunnon eheyden edellytys, virhe ei saa kaataa
 * istunnon tallennusta — se lokitetaan ja ohitetaan.
 *
 * @param executor Käynnissä oleva transaktio, kun kutsutaan istunnon
 *   kirjoituksen yhteydessä; muutoin poolattu yhteys.
 */
export async function tallennaEsitiedot(
  aimoUserId: string,
  args: { esitiedot: unknown; tutkintoId: number | null },
  executor?: Executor,
): Promise<void> {
  if (args.esitiedot == null) return;
  const db = executor ?? database();
  const karsittu = karsiLiittyvyydet(args.esitiedot);
  try {
    await db.execute(sql`
      INSERT INTO "kayttajan_esitiedot" (
        "aimo_user_id", "esitiedot", "tutkinto_id", "skeema_versio", "paivitetty_at"
      ) VALUES (
        ${aimoUserId}, ${jsonbParam(karsittu)}, ${args.tutkintoId ?? null}, ${ESITIEDOT_SKEEMA_VERSIO}, now()
      )
      ON CONFLICT ("aimo_user_id") DO UPDATE SET
        "esitiedot" = EXCLUDED."esitiedot",
        "tutkinto_id" = EXCLUDED."tutkinto_id",
        "skeema_versio" = EXCLUDED."skeema_versio",
        "paivitetty_at" = now()
    `);
  } catch (e) {
    logger.error("tallennaEsitiedot epäonnistui:", (e as Error)?.message);
  }
}
