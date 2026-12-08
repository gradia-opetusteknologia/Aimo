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
 * Hallintanäkymän saavutettavuusselosteen luku-/tallennuslogiikka (palvelinpuoli).
 *
 * Jaettu BFF-reitin (`/api/admin/saavutettavuusseloste`, GET+PUT) ja reitin
 * SSR-loaderin kesken, jotta sama logiikka ei toistu kahdessa paikassa. Admin
 * lukee/tallentaa AINA suoraan ProcessingAppista (ohi UIApp:n välimuistin);
 * onnistunut tallennus päivittää välimuistin opiskelijan dialogia varten.
 */

import { type Kieli, Saavutettavuusseloste } from "@ostu/models";
import { logger } from "@ostu/utils";
import { processingAppFetch } from "~/api/fetchUtils";
import { setAccessibilityStatementCache } from "./accessibilityStatement.server";
import {
  AccessibilityHtmlValidationError,
  sanitizeAccessibilityHtml,
} from "./saavutettavuusseloste";

/** Selosteen muoto: kaikki kolme kieltä aina läsnä (tyhjä = ""). */
export type StatementForm = Saavutettavuusseloste;

const LANGS = ["fi", "sv", "en"] as const;
const READ_ENDPOINT = "/api/internal/config/saavutettavuusseloste";
const WRITE_ENDPOINT = "/api/internal/admin/saavutettavuusseloste";
/** Lyhyt aikakatkaisu: admin-näkymä ei saa jäädä roikkumaan jos ProcessingApp on alhaalla. */
const READ_TIMEOUT_MS = 5_000;

export function normalizeStatement(input: Record<string, unknown>): StatementForm {
  return {
    fi: typeof input.fi === "string" ? input.fi : "",
    sv: typeof input.sv === "string" ? input.sv : "",
    en: typeof input.en === "string" ? input.en : "",
  };
}

/**
 * Lukee selosteen SUORAAN ProcessingAppista (ohi välimuistin). Heittää virheen,
 * jos ProcessingApp ei vastaa tai palauttaa ei-OK-statuksen.
 */
export async function readStatement(): Promise<StatementForm> {
  const res = await processingAppFetch(
    READ_ENDPOINT,
    { method: "GET", headers: { Accept: "application/json" } },
    READ_TIMEOUT_MS,
  );
  if (!res.ok) {
    throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  }
  return normalizeStatement((await res.json()) as Record<string, unknown>);
}

export type SaveOutcome =
  | { ok: true; statement: StatementForm }
  | { ok: false; status: 422; fieldErrors: Partial<Record<Kieli, string>> }
  | { ok: false; status: 502; upstreamStatus?: number };

/**
 * Validoi + sanitoi syötteen, tallentaa ProcessingAppiin ja päivittää välimuistin.
 *
 * @param input  Pyynnön runko (validoidaan `Saavutettavuusseloste`-skeemalla).
 * @param entra  UIApp:n välittämät identiteettiotsakkeet (audit; `x-entra-oid`).
 */
export async function saveStatement(
  input: unknown,
  entra: Record<string, string>,
): Promise<SaveOutcome> {
  const parsed = Saavutettavuusseloste.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      fieldErrors: { fi: "Virheellinen syöte." },
    };
  }

  const sanitized: StatementForm = { fi: "", sv: "", en: "" };
  const fieldErrors: Partial<Record<Kieli, string>> = {};
  for (const lang of LANGS) {
    try {
      sanitized[lang] = sanitizeAccessibilityHtml(parsed.data[lang] ?? "");
    } catch (e) {
      fieldErrors[lang] =
        e instanceof AccessibilityHtmlValidationError
          ? e.message
          : "Sisällön käsittely epäonnistui.";
    }
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, status: 422, fieldErrors };
  }

  if (!entra["x-entra-oid"]) {
    logger.warn(
      "Saavutettavuusseloste (admin): x-entra-oid puuttuu — ProcessingApp hylkää tallennuksen (401). " +
        "Tarkista että Easy Auth -principal välittyy pyyntöön.",
    );
  }

  const res = await processingAppFetch(WRITE_ENDPOINT, {
    method: "PUT",
    headers: { ...entra, "Content-Type": "application/json" },
    body: JSON.stringify(sanitized),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.error(
      `Saavutettavuusseloste (admin): tallennus ProcessingAppiin epäonnistui ` +
        `status=${res.status} body=${detail.slice(0, 500)}`,
    );
    return { ok: false, status: 502, upstreamStatus: res.status };
  }

  const saved = normalizeStatement((await res.json()) as Record<string, unknown>);
  // Päivitä välimuisti heti, jotta tallennettu sisältö näkyy ilman uutta hakua
  // (myös opiskelijan dialogissa seuraavalla juurilatauksella).
  setAccessibilityStatementCache(saved);
  return { ok: true, statement: saved };
}
