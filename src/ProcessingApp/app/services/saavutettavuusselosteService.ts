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

import type { Kieli, Saavutettavuusseloste } from "@ostu/models";
import { sql } from "drizzle-orm";
import { database } from "../database/context";
import { saavutettavuusseloste } from "../database/schema";
import { kirjaaKonfiguraatioMuutos, type MuutosTekija } from "./konfiguraatioMuutosService";

const KIELET: readonly Kieli[] = ["fi", "sv", "en"] as const;

/**
 * Lukee saavutettavuusselosteen kaikilla kolmella kielellä. Puuttuvat
 * tai tyhjät kielet palautetaan tyhjänä merkkijonona, joten paluuarvossa on aina
 * `fi`/`sv`/`en`-kentät.
 */
export async function getSaavutettavuusseloste(): Promise<Saavutettavuusseloste> {
  const db = database();
  const rows = await db
    .select({
      kieli: saavutettavuusseloste.kieli,
      sisaltoHtml: saavutettavuusseloste.sisaltoHtml,
    })
    .from(saavutettavuusseloste);

  const result: Saavutettavuusseloste = { fi: "", sv: "", en: "" };
  for (const row of rows) {
    if (row.kieli === "fi" || row.kieli === "sv" || row.kieli === "en") {
      result[row.kieli] = row.sisaltoHtml ?? "";
    }
  }
  return result;
}

/**
 * Tallentaa saavutettavuusselosteen kaikki kolme kieltä yhtenä transaktiona
 * (upsert per kieli). `sisalto_html` on jo sanitoitua (UIApp sanitoi ennen
 * lähetystä). Päivittää `paivitetty_at`-leiman ja viimeisimmän muokkaajan
 * (`paivittaja_aimo_user_id`) audit-tarkoituksiin. Kirjaa muutoksen
 * yhtenäiseen muutoshistoriaan — HTML-sisältöä ei tallenneta lokiin,
 * vain tieto muuttuneista kielistä ja sisällön pituuksista.
 */
export async function upsertSaavutettavuusseloste(
  data: Saavutettavuusseloste,
  tekija: MuutosTekija,
): Promise<void> {
  const db = database();
  await db.transaction(async (tx) => {
    const aiemmat = await tx
      .select({
        kieli: saavutettavuusseloste.kieli,
        sisaltoHtml: saavutettavuusseloste.sisaltoHtml,
      })
      .from(saavutettavuusseloste);
    const vanhat: Record<string, string> = { fi: "", sv: "", en: "" };
    for (const rivi of aiemmat) {
      if (rivi.kieli === "fi" || rivi.kieli === "sv" || rivi.kieli === "en") {
        vanhat[rivi.kieli] = rivi.sisaltoHtml ?? "";
      }
    }

    for (const kieli of KIELET) {
      await tx
        .insert(saavutettavuusseloste)
        .values({
          kieli,
          sisaltoHtml: data[kieli],
          paivittajaAimoUserId: tekija.aimoUserId,
          paivitettyAt: sql`now()`,
        })
        .onConflictDoUpdate({
          target: saavutettavuusseloste.kieli,
          set: {
            sisaltoHtml: data[kieli],
            paivittajaAimoUserId: tekija.aimoUserId,
            paivitettyAt: sql`now()`,
          },
        });
    }

    const muuttuneet = KIELET.filter((kieli) => (vanhat[kieli] ?? "") !== data[kieli]);
    const pituudet = (lahde: Record<string, string>) => ({
      fi: (lahde.fi ?? "").length,
      sv: (lahde.sv ?? "").length,
      en: (lahde.en ?? "").length,
    });
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "saavutettavuusseloste",
      tunniste: muuttuneet.join(",") || null,
      vanhaArvo: { merkkimaarat: pituudet(vanhat) },
      uusiArvo: { merkkimaarat: pituudet(data), muuttuneetKielet: muuttuneet },
      kuvaus:
        muuttuneet.length > 0
          ? `Päivitetty saavutettavuusseloste (${muuttuneet.join(", ")})`
          : "Tallennettu saavutettavuusseloste (ei muutoksia)",
      tekija,
    });
  });
}
