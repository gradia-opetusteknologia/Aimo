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

import type { Teema, TeemaAsset, TeemaAssetAction, TeemaUpdate } from "@ostu/models";
import { eq, sql } from "drizzle-orm";
import { database } from "../database/context";
import { teema } from "../database/schema";
import { kirjaaKonfiguraatioMuutos, type MuutosTekija } from "./konfiguraatioMuutosService";

/** Singleton-rivin tunniste (taulun check-rajoite varmistaa id = 1). */
const SINGLETON_ID = 1;

/** Muodostaa luettavan kuva-assetin (base64 + mime) binääristä, tai `null`. */
function toAsset(data: Buffer | null, mime: string | null): TeemaAsset | null {
  if (data && mime) {
    return { mime, dataBase64: Buffer.from(data).toString("base64") };
  }
  return null;
}

/**
 * Lukee teeman singleton-rivin. Jos riviä ei ole, palautetaan tyhjä
 * teema (kaikki värit `null`, ei logoja) — sovellus käyttää tällöin
 * sisäänrakennettua oletusteemaa.
 */
export async function getTeema(): Promise<Teema> {
  const db = database();
  const rows = await db.select().from(teema).where(eq(teema.id, SINGLETON_ID)).limit(1);
  const row = rows[0];

  if (!row) {
    return {
      colors: {
        primaryColor: null,
        topBarBackgroundColor: null,
        topBarTextColor: null,
        pageBackground: null,
      },
      logo: { topbar: null, report: null, favicon: null },
    };
  }

  return {
    colors: {
      primaryColor: row.primaryColor ?? null,
      topBarBackgroundColor: row.topBarBackgroundColor ?? null,
      topBarTextColor: row.topBarTextColor ?? null,
      pageBackground: row.pageBackground ?? null,
    },
    logo: {
      topbar: toAsset(row.topbarData ?? null, row.topbarMime ?? null),
      report: toAsset(row.reportData ?? null, row.reportMime ?? null),
      favicon: toAsset(row.faviconData ?? null, row.faviconMime ?? null),
    },
  };
}

/** Ratkaisee yhden kuvapaikan lopulliset arvot päivitystoiminnon perusteella. */
function resolveImage(
  action: TeemaAssetAction,
  existingData: Buffer | null,
  existingMime: string | null,
): { data: Buffer | null; mime: string | null } {
  switch (action.action) {
    case "keep":
      return { data: existingData, mime: existingMime };
    case "remove":
      return { data: null, mime: null };
    case "set":
      return { data: Buffer.from(action.dataBase64, "base64"), mime: action.mime };
  }
}

/**
 * Tallentaa teeman singleton-rivin (id = 1) yhtenä transaktiona. Värit
 * kirjoitetaan aina annetuilla arvoilla (null = tyhjennä ylikirjoitus), kuvat
 * päivitetään kuvapaikkakohtaisen toiminnon mukaan (keep/remove/set). `keep`
 * lukee olemassa olevan binäärin ja kirjoittaa sen takaisin, jolloin upsert
 * pysyy yksinkertaisena ja oikeellisena sekä insert- että update-polulla.
 * Päivittää `paivitetty_at`-leiman ja viimeisimmän muokkaajan auditia varten.
 * Kirjaa muutoksen yhtenäiseen muutoshistoriaan.
 */
export async function upsertTeema(update: TeemaUpdate, tekija: MuutosTekija): Promise<void> {
  const db = database();
  await db.transaction(async (tx) => {
    const existing = (await tx.select().from(teema).where(eq(teema.id, SINGLETON_ID)).limit(1))[0];

    const topbar = resolveImage(
      update.logo.topbar,
      existing?.topbarData ?? null,
      existing?.topbarMime ?? null,
    );
    const report = resolveImage(
      update.logo.report,
      existing?.reportData ?? null,
      existing?.reportMime ?? null,
    );
    const favicon = resolveImage(
      update.logo.favicon,
      existing?.faviconData ?? null,
      existing?.faviconMime ?? null,
    );

    const columns = {
      primaryColor: update.colors.primaryColor,
      topBarBackgroundColor: update.colors.topBarBackgroundColor,
      topBarTextColor: update.colors.topBarTextColor,
      pageBackground: update.colors.pageBackground,
      topbarData: topbar.data,
      topbarMime: topbar.mime,
      reportData: report.data,
      reportMime: report.mime,
      faviconData: favicon.data,
      faviconMime: favicon.mime,
      paivittajaAimoUserId: tekija.aimoUserId,
      paivitettyAt: sql`now()`,
    };

    await tx
      .insert(teema)
      .values({ id: SINGLETON_ID, ...columns })
      .onConflictDoUpdate({
        target: teema.id,
        set: columns,
      });

    // Muutoshistoria: näytetään VAIN muuttuneet kentät (ei binääri-
    // dataa). Värit vertaillaan suoraan; logoista kerrotaan toiminto (asetettu/
    // päivitetty/poistettu) eikä pelkkää "true"/"false".
    const colorKeys = [
      "primaryColor",
      "topBarBackgroundColor",
      "topBarTextColor",
      "pageBackground",
    ] as const;
    const logoSlots = [
      { nimi: "topbar", action: update.logo.topbar.action, oliKuva: Boolean(existing?.topbarData) },
      { nimi: "report", action: update.logo.report.action, oliKuva: Boolean(existing?.reportData) },
      {
        nimi: "favicon",
        action: update.logo.favicon.action,
        oliKuva: Boolean(existing?.faviconData),
      },
    ] as const;
    const logoTila = (kuvaOlemassa: boolean) => (kuvaOlemassa ? "kuva asetettu" : "ei kuvaa");

    let vanhaArvo: Record<string, unknown> | null;
    let uusiArvo: Record<string, unknown>;
    if (!existing) {
      // Luonti: ei edeltävää arvoa, näytetään asetetut värit ja logot.
      vanhaArvo = null;
      uusiArvo = {
        colors: { ...update.colors },
        logo: {
          topbar: logoTila(Boolean(topbar.data)),
          report: logoTila(Boolean(report.data)),
          favicon: logoTila(Boolean(favicon.data)),
        },
      };
    } else {
      // Muokkaus: vain muuttuneet värit ja logot, joiden toiminto ei ole "keep".
      const vanha: Record<string, unknown> = {};
      const uusi: Record<string, unknown> = {};
      const vanhatVarit: Record<string, string | null> = {};
      const uudetVarit: Record<string, string | null> = {};
      for (const key of colorKeys) {
        const ennen = existing[key] ?? null;
        const jalkeen = update.colors[key] ?? null;
        if (ennen !== jalkeen) {
          vanhatVarit[key] = ennen;
          uudetVarit[key] = jalkeen;
        }
      }
      if (Object.keys(uudetVarit).length > 0) {
        vanha.colors = vanhatVarit;
        uusi.colors = uudetVarit;
      }

      const vanhatLogot: Record<string, string> = {};
      const uudetLogot: Record<string, string> = {};
      for (const slot of logoSlots) {
        if (slot.action === "keep") continue;
        vanhatLogot[slot.nimi] = logoTila(slot.oliKuva);
        uudetLogot[slot.nimi] = slot.action === "set" ? "kuva päivitetty" : "kuva poistettu";
      }
      if (Object.keys(uudetLogot).length > 0) {
        vanha.logo = vanhatLogot;
        uusi.logo = uudetLogot;
      }
      vanhaArvo = vanha;
      uusiArvo = uusi;
    }
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "teema",
      vanhaArvo,
      uusiArvo,
      kuvaus: existing ? "Päivitetty värit ja logo" : "Asetettu värit ja logo",
      tekija,
    });
  });
}
