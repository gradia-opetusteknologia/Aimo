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

import type { LlmAsetukset, LlmAsetuksetUpdate, LlmReasoningEffort } from "@ostu/models";
import { DEFAULT_LLM_ASETUKSET, LLM_TIMEOUT_MULTIPLIER_DEFAULT } from "@ostu/models";
import { eq, sql } from "drizzle-orm";
import { database } from "../database/context";
import { llmAsetukset } from "../database/schema";
import { kirjaaKonfiguraatioMuutos, type MuutosTekija } from "./konfiguraatioMuutosService";
import { decryptApiKey, encryptApiKey } from "./llmKeyCrypto";

/** Singleton-rivin tunniste (taulun check-rajoite varmistaa id = 1). */
const SINGLETON_ID = 1;

/**
 * Onko API-avain piilotettu ympäristöasetuksella (`OPENAI_HIDE_API_KEY`)?
 * Käytetään testiympäristössä, jossa admin-oikeuksia jaetaan, jotta avain ei
 * vuoda hallinta-UI:hin. Arvioidaan kutsukohtaisesti (ei moduulivakiona).
 */
export function isApiKeyHidden(): boolean {
  const raw = process.env.OPENAI_HIDE_API_KEY?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "yes";
}

/**
 * Peittää API-avaimen muotoon `xxxx....yyyy` (vain neljä ensimmäistä ja
 * viimeistä merkkiä). Lyhyet avaimet peitetään kokonaan. Vastaa UIApp:n
 * näkymätilan peittoa, mutta lasketaan palvelimella jottei koko avainta tarvitse
 * lähettää selaimelle piilotustilassa.
 */
function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  const visible = 4;
  if (k.length <= visible * 2) return "•".repeat(k.length);
  return `${k.slice(0, visible)}....${k.slice(-visible)}`;
}

/**
 * Riisuu API-avaimen admin-rajapinnan vastauksesta, kun piilotus on päällä.
 * EI muuta `getLlmAsetukset`-paluuta, jota tarvitaan ajonaikaisesti
 * (LLM-kutsut + testireitin avaimen täydennys). Vain UIAppille välitettävä
 * vastaus käsitellään tämän läpi, jolloin koko avain ei päädy selaimeen.
 * Näkymätilaa varten lähetetään peitetty esikatselu (`apiKeyMasked`).
 */
export function presentLlmAsetukset(a: LlmAsetukset): LlmAsetukset {
  if (!isApiKeyHidden()) {
    return { ...a, apiKeyHidden: false };
  }
  return {
    ...a,
    apiKey: "",
    apiKeyHidden: true,
    apiKeySet: a.apiKey.trim() !== "",
    apiKeyMasked: maskApiKey(a.apiKey),
  };
}

/** Normalisoi DB:n reasoning effort -merkkijonon malliksi (tyhjä/tuntematon -> null). */
function toReasoningEffort(value: string | null): LlmReasoningEffort | null {
  if (value == null || value.trim() === "") return null;
  return value as LlmReasoningEffort;
}

/** Muuntaa `numeric`-sarakkeen (drizzle palauttaa merkkijonona) numeroksi. */
function toNumber(value: string | null): number {
  if (value == null) return LLM_TIMEOUT_MULTIPLIER_DEFAULT;
  const n = Number(value);
  return Number.isFinite(n) ? n : LLM_TIMEOUT_MULTIPLIER_DEFAULT;
}

/**
 * Lukee LLM-asetusten singleton-rivin. Jos riviä ei ole, palautetaan
 * sisäänrakennetut oletusasetukset. Käytännössä ProcessingApp siementää rivin
 * ensimmäisellä käynnistyksellä (ks. `boot.ts` `seedLlmAsetukset`).
 */
export async function getLlmAsetukset(): Promise<LlmAsetukset> {
  const db = database();
  const rows = await db
    .select()
    .from(llmAsetukset)
    .where(eq(llmAsetukset.id, SINGLETON_ID))
    .limit(1);
  const row = rows[0];

  if (!row) {
    return { ...DEFAULT_LLM_ASETUKSET };
  }

  return {
    endpoint: row.endpoint ?? "",
    // Pura levossa salattu avain. Legacy-selkokielinen arvo palautuu sellaisenaan
    // ja salataan seuraavan tallennuksen yhteydessä.
    apiKey: decryptApiKey(row.apiKey ?? ""),
    chatModel: row.chatModel ?? "",
    chatReasoningEffort: toReasoningEffort(row.chatReasoningEffort ?? null),
    thinkModel: row.thinkModel ?? "",
    thinkReasoningEffort: toReasoningEffort(row.thinkReasoningEffort ?? null),
    timeoutMultiplier: toNumber(row.timeoutMultiplier ?? null),
  };
}

/**
 * Tallentaa LLM-asetusten singleton-rivin (id = 1) upsertina. Päivittää
 * `paivitetty_at`-leiman ja viimeisimmän muokkaajan auditia varten. Arvot on
 * validoitu jo UIAppissa (`LlmAsetuksetUpdate`), mutta reitti validoi ne myös
 * tässä päässä ennen kutsua (defense in depth). Kirjaa muutoksen yhtenäiseen
 * muutoshistoriaan — API-avainta ei koskaan tallenneta lokiin, vain
 * tieto siitä onko avain asetettu ja muuttuiko se.
 */
export async function upsertLlmAsetukset(
  update: LlmAsetuksetUpdate,
  tekija: MuutosTekija,
): Promise<void> {
  const db = database();
  const columns = {
    endpoint: update.endpoint,
    apiKey: encryptApiKey(update.apiKey),
    chatModel: update.chatModel,
    chatReasoningEffort: update.chatReasoningEffort,
    thinkModel: update.thinkModel,
    thinkReasoningEffort: update.thinkReasoningEffort,
    // `numeric`-sarake kirjoitetaan merkkijonona drizzlelle.
    timeoutMultiplier: String(update.timeoutMultiplier),
    paivittajaAimoUserId: tekija.aimoUserId,
    paivitettyAt: sql`now()`,
  };

  await db.transaction(async (tx) => {
    const existing = (
      await tx.select().from(llmAsetukset).where(eq(llmAsetukset.id, SINGLETON_ID)).limit(1)
    )[0];

    await tx
      .insert(llmAsetukset)
      .values({ id: SINGLETON_ID, ...columns })
      .onConflictDoUpdate({
        target: llmAsetukset.id,
        set: columns,
      });

    // Muutoshistoria: näytetään VAIN muuttuneet kentät. API-avainta
    // ei koskaan tallenneta lokiin — vain tieto siitä mitä sille tehtiin.
    const vanhaAvain = existing ? decryptApiKey(existing.apiKey ?? "") : "";
    let vanhaArvo: Record<string, unknown> | null;
    let uusiArvo: Record<string, unknown>;
    if (!existing) {
      // Luonti: ei edeltävää arvoa, näytetään asetetut arvot.
      vanhaArvo = null;
      uusiArvo = {
        endpoint: update.endpoint,
        chatModel: update.chatModel,
        chatReasoningEffort: update.chatReasoningEffort,
        thinkModel: update.thinkModel,
        thinkReasoningEffort: update.thinkReasoningEffort,
        timeoutMultiplier: update.timeoutMultiplier,
        apiAvain: update.apiKey.trim() !== "" ? "asetettu" : "ei asetettu",
      };
    } else {
      // Muokkaus: vain muuttuneet kentät vanha→uusi.
      const vanha: Record<string, unknown> = {};
      const uusi: Record<string, unknown> = {};
      const lisaaJosMuuttui = (avain: string, ennen: unknown, jalkeen: unknown) => {
        if (ennen !== jalkeen) {
          vanha[avain] = ennen;
          uusi[avain] = jalkeen;
        }
      };
      lisaaJosMuuttui("endpoint", existing.endpoint ?? "", update.endpoint);
      lisaaJosMuuttui("chatModel", existing.chatModel ?? "", update.chatModel);
      lisaaJosMuuttui(
        "chatReasoningEffort",
        existing.chatReasoningEffort ?? null,
        update.chatReasoningEffort,
      );
      lisaaJosMuuttui("thinkModel", existing.thinkModel ?? "", update.thinkModel);
      lisaaJosMuuttui(
        "thinkReasoningEffort",
        existing.thinkReasoningEffort ?? null,
        update.thinkReasoningEffort,
      );
      lisaaJosMuuttui(
        "timeoutMultiplier",
        toNumber(existing.timeoutMultiplier ?? null),
        update.timeoutMultiplier,
      );
      if (vanhaAvain !== update.apiKey) {
        vanha.apiAvain = vanhaAvain.trim() !== "" ? "asetettu" : "ei asetettu";
        uusi.apiAvain = update.apiKey.trim() !== "" ? "päivitetty" : "poistettu";
      }
      vanhaArvo = vanha;
      uusiArvo = uusi;
    }
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "asetukset",
      tunniste: "llm",
      vanhaArvo,
      uusiArvo,
      kuvaus: "Päivitetty LLM-asetukset",
      tekija,
    });
  });
}
