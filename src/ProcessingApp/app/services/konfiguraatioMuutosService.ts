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
 * Konfiguraatiomuutosten yhtenäinen lokituspalvelu. Tarjoaa
 * yhden kirjoitusapurin (`kirjaaKonfiguraatioMuutos`), jota kaikki pääkäyttäjän
 * tallennuspolut kutsuvat, sekä muutoshistorianäkymän lukukyselyn
 * (`haeKonfiguraatioMuutokset`). Kirjoitusapuri hyväksyy joko tietokanta- tai
 * transaktiokahvan, jotta lokirivi voidaan kirjoittaa samassa transaktiossa
 * varsinaisen muutoksen kanssa.
 */

import type {
  JsonValue,
  KohdeAlue,
  KonfiguraatioMuutosRivi,
  MuutoshistoriaParams,
  MuutoshistoriaTulos,
} from "@ostu/models";
import { MUUTOSHISTORIA_DEFAULT_LIMIT, MUUTOSHISTORIA_MAX_LIMIT } from "@ostu/models";
import { logger } from "@ostu/utils";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { database } from "../database/context";
import type * as schema from "../database/schema";
import { konfiguraatioMuutokset } from "../database/schema";

/** Tietokanta- tai transaktiokahva (drizzle), jotta lokitus pysyy atomisena. */
type DbOrTx =
  | NodePgDatabase<typeof schema>
  | Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

/** Tekijän audit-tunnisteet (resolvoidaan Entra-otsakkeista). */
export interface MuutosTekija {
  aimoUserId: string | null;
  entraUpn: string | null;
}

/** Yksittäisen kirjattavan konfiguraatiomuutoksen syöte. */
export interface KirjattavaMuutos {
  kohdealue: KohdeAlue;
  /** Kohteen tunniste (esim. tutkinto_id, kieli, asetuksen avain). */
  tunniste?: string | null;
  /** Edellinen arvo soveltuvin osin (ei salaisuuksia eikä suuria blobeja). */
  vanhaArvo?: unknown;
  /** Uusi arvo soveltuvin osin (ei salaisuuksia eikä suuria blobeja). */
  uusiArvo?: unknown;
  /** Vapaamuotoinen ihmiselle ymmärrettävä lyhyt kuvaus. */
  kuvaus?: string | null;
  tekija: MuutosTekija;
}

/**
 * Kirjaa yhden konfiguraatiomuutoksen yhtenäiseen `konfiguraatio_muutokset`
 * -lokiin. `db` voi olla joko tietokantakahva tai meneillään oleva
 * transaktio. Lokitus ei saa koskaan sisältää arkaluonteisia arvoja.
 *
 * Kirjoittaa lisäksi kevyen audit-rivin sovelluslokiin (kuka teki, mihin
 * kohdealueeseen): tarkka ennen/jälkeen-detalji jää `konfiguraatio_muutokset`
 * -riviin (vanhaArvo/uusiArvo), sovellusloki kertoo vain tekijän ja kohteen.
 */
export async function kirjaaKonfiguraatioMuutos(
  db: DbOrTx,
  muutos: KirjattavaMuutos,
): Promise<void> {
  await db.insert(konfiguraatioMuutokset).values({
    kohdealue: muutos.kohdealue,
    tunniste: muutos.tunniste ?? null,
    vanhaArvo: muutos.vanhaArvo ?? null,
    uusiArvo: muutos.uusiArvo ?? null,
    kuvaus: muutos.kuvaus ?? null,
    tekijaAimoUserId: muutos.tekija.aimoUserId,
    tekijaEntraUpnKopio: muutos.tekija.entraUpn,
  });

  logger.info(
    `[admin-audit] type=write kohdealue=${muutos.kohdealue} ` +
      `tunniste=${muutos.tunniste ?? "-"} ` +
      `actor=${muutos.tekija.entraUpn ?? muutos.tekija.aimoUserId ?? "?"}` +
      (muutos.kuvaus ? ` kuvaus="${muutos.kuvaus}"` : ""),
  );
}

/** Päivän alkuhetki UTC:ssä inklusiivista aikavälisuodatusta varten. */
function dayStart(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** Päivän loppuhetki UTC:ssä inklusiivista aikavälisuodatusta varten. */
function dayEnd(iso: string): Date {
  return new Date(`${iso}T23:59:59.999Z`);
}

/**
 * Hakee muutoshistorian rivit uusin ensin. Tukee kohdealue- ja
 * aikavälisuodatusta sekä offset-sivutusta. Hakee `limit + 1` riviä jotta
 * tiedetään onko seuraavaa sivua (`onLisaa`).
 */
export async function haeKonfiguraatioMuutokset(
  params: MuutoshistoriaParams,
): Promise<MuutoshistoriaTulos> {
  const db = database();
  const limit = Math.min(params.limit ?? MUUTOSHISTORIA_DEFAULT_LIMIT, MUUTOSHISTORIA_MAX_LIMIT);
  const offset = params.offset ?? 0;

  const ehdot = [];
  if (params.kohdealue) ehdot.push(eq(konfiguraatioMuutokset.kohdealue, params.kohdealue));
  if (params.alku) ehdot.push(gte(konfiguraatioMuutokset.muutosaika, dayStart(params.alku)));
  if (params.loppu) ehdot.push(lte(konfiguraatioMuutokset.muutosaika, dayEnd(params.loppu)));

  const rows = await db
    .select({
      id: konfiguraatioMuutokset.id,
      muutosaika: konfiguraatioMuutokset.muutosaika,
      tekijaEntraUpnKopio: konfiguraatioMuutokset.tekijaEntraUpnKopio,
      kohdealue: konfiguraatioMuutokset.kohdealue,
      tunniste: konfiguraatioMuutokset.tunniste,
      kuvaus: konfiguraatioMuutokset.kuvaus,
      vanhaArvo: konfiguraatioMuutokset.vanhaArvo,
      uusiArvo: konfiguraatioMuutokset.uusiArvo,
    })
    .from(konfiguraatioMuutokset)
    .where(ehdot.length ? and(...ehdot) : undefined)
    .orderBy(desc(konfiguraatioMuutokset.muutosaika), desc(konfiguraatioMuutokset.id))
    .limit(limit + 1)
    .offset(offset);

  const onLisaa = rows.length > limit;
  const sivu = onLisaa ? rows.slice(0, limit) : rows;

  const rivit: KonfiguraatioMuutosRivi[] = sivu.map((row) => ({
    id: row.id,
    muutosaika: row.muutosaika.toISOString(),
    tekijaEntraUpn: row.tekijaEntraUpnKopio,
    kohdealue: row.kohdealue as KohdeAlue,
    tunniste: row.tunniste,
    kuvaus: row.kuvaus,
    vanhaArvo: (row.vanhaArvo ?? null) as JsonValue,
    uusiArvo: (row.uusiArvo ?? null) as JsonValue,
  }));

  return { rivit, onLisaa };
}
