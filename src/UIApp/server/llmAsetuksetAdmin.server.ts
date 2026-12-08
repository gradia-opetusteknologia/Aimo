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
 * Hallintanäkymän LLM (OpenAI) -asetusten luku-/tallennus-/testilogiikka
 * (palvelinpuoli). Jaettu BFF-reittien (`/api/admin/llm` ja
 * `/api/admin/llm/test`) ja admin-SSR-loaderin kanssa.
 *
 * UIApp ei avaa omaa DB-yhteyttä, vaan kaikki kulkee ProcessingAppin sisäisten
 * rajapintojen kautta (`/api/internal/admin/llm[-test]`). Toisin kuin teema,
 * LLM-asetusten lukurajapinta vaatii identiteettiotsakkeet (sisältää API-avaimen),
 * joten myös GET välittää `entra`-otsakkeet.
 */

import type { LlmAsetukset, LlmTestResponse } from "@ostu/models";
import {
  LlmAsetukset as LlmAsetuksetSchema,
  LlmAsetuksetUpdate as LlmAsetuksetUpdateSchema,
  LlmTestRequest as LlmTestRequestSchema,
  LlmTestResponse as LlmTestResponseSchema,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { processingAppFetch } from "~/api/fetchUtils";

const READ_ENDPOINT = "/api/internal/admin/llm";
const WRITE_ENDPOINT = "/api/internal/admin/llm";
const TEST_ENDPOINT = "/api/internal/admin/llm-test";

/** Lyhyt aikakatkaisu luvulle/tallennukselle: admin-näkymä ei saa roikkua. */
const READ_TIMEOUT_MS = 5_000;
/** Testikutsu voi kestää: hieman yli ProcessingAppin 60 s turva-aikakatkaisun. */
const TEST_TIMEOUT_MS = 70_000;

/**
 * Lukee LLM-asetukset SUORAAN ProcessingAppista. Heittää virheen, jos
 * ProcessingApp ei vastaa tai palauttaa ei-OK-statuksen.
 */
export async function readLlmAsetukset(entra: Record<string, string>): Promise<LlmAsetukset> {
  const res = await processingAppFetch(
    READ_ENDPOINT,
    { method: "GET", headers: { ...entra, Accept: "application/json" } },
    READ_TIMEOUT_MS,
  );
  if (!res.ok) {
    throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  }
  const parsed = LlmAsetuksetSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error("ProcessingAppin LLM-asetusvastaus ei vastaa odotettua muotoa");
  }
  return parsed.data;
}

export type SaveLlmOutcome =
  | { ok: true; asetukset: LlmAsetukset }
  | { ok: false; status: 422; formError: string }
  | { ok: false; status: 502; upstreamStatus?: number };

/**
 * Validoi syötteen (`LlmAsetuksetUpdate`) ja tallentaa ProcessingAppiin.
 * @param input Pyynnön runko.
 * @param entra UIApp:n välittämät identiteettiotsakkeet (audit; `x-entra-oid`).
 */
export async function saveLlmAsetukset(
  input: unknown,
  entra: Record<string, string>,
): Promise<SaveLlmOutcome> {
  const parsed = LlmAsetuksetUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 422, formError: "Virheellinen pyyntö. Tarkista kentät." };
  }

  if (!entra["x-entra-oid"]) {
    logger.warn(
      "LLM (admin): x-entra-oid puuttuu — ProcessingApp hylkää tallennuksen (401). " +
        "Tarkista että Easy Auth -principal välittyy pyyntöön.",
    );
  }

  const res = await processingAppFetch(WRITE_ENDPOINT, {
    method: "PUT",
    headers: { ...entra, "Content-Type": "application/json" },
    body: JSON.stringify(parsed.data),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.error(
      `LLM (admin): tallennus ProcessingAppiin epäonnistui status=${res.status} ` +
        `body=${detail.slice(0, 500)}`,
    );
    return { ok: false, status: 502, upstreamStatus: res.status };
  }

  const savedParsed = LlmAsetuksetSchema.safeParse(await res.json());
  if (!savedParsed.success) {
    logger.error("LLM (admin): ProcessingAppin tallennusvastaus ei vastaa odotettua muotoa");
    return { ok: false, status: 502 };
  }
  return { ok: true, asetukset: savedParsed.data };
}

export type TestLlmOutcome =
  | { ok: true; result: LlmTestResponse }
  | { ok: false; status: 422 }
  | { ok: false; status: 502; upstreamStatus?: number };

/**
 * Lähettää testipyynnön ProcessingAppille (kiinteä promptti, lomakkeen
 * asetukset). Itse OpenAI-virhe palautuu `result.ok = false` -muodossa 200:lla,
 * joten 502 tarkoittaa vain UIApp↔ProcessingApp-tason ongelmaa.
 */
export async function testLlm(
  input: unknown,
  entra: Record<string, string>,
): Promise<TestLlmOutcome> {
  const parsed = LlmTestRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 422 };
  }

  const res = await processingAppFetch(
    TEST_ENDPOINT,
    {
      method: "POST",
      headers: { ...entra, "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    },
    TEST_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.error(
      `LLM (admin): testikutsu ProcessingAppiin epäonnistui status=${res.status} ` +
        `body=${detail.slice(0, 500)}`,
    );
    return { ok: false, status: 502, upstreamStatus: res.status };
  }

  const parsedRes = LlmTestResponseSchema.safeParse(await res.json());
  if (!parsedRes.success) {
    logger.error("LLM (admin): ProcessingAppin testivastaus ei vastaa odotettua muotoa");
    return { ok: false, status: 502 };
  }
  return { ok: true, result: parsedRes.data };
}
