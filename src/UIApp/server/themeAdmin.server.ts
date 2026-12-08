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
 * Hallintanäkymän teemoituksen luku-/tallennuslogiikka (palvelinpuoli).
 *
 * Jaettu BFF-reitin (`/api/admin/teema`, GET+PUT) kanssa. Admin lukee/tallentaa
 * AINA suoraan ProcessingAppista (ohi UIApp:n välimuistin); onnistunut tallennus
 * päivittää välimuistin, jotta uusi teema näkyy heti seuraavalla juurilatauksella.
 *
 * Validointi ja sanitointi tehdään täällä ennen ProcessingAppiin lähettämistä:
 * värit tarkistetaan hex-muotoon, kuvat mime/koko/magic-tavujen osalta, ja SVG
 * sanitoidaan (skriptit, tapahtumankäsittelijät ja ulkoiset viittaukset pois).
 */

import type {
  Teema,
  TeemaAssetAction,
  TeemaAssetSlot,
  TeemaColors,
  TeemaUpdate,
} from "@ostu/models";
import {
  TEEMA_ALLOWED_MIME,
  TEEMA_ASSET_SLOTS,
  TEEMA_MAX_ASSET_BYTES,
  Teema as TeemaSchema,
  TeemaUpdate as TeemaUpdateSchema,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { processingAppFetch } from "~/api/fetchUtils";
import { setThemeCache } from "./theme.server";
import { isHexColor } from "./themeConfig";

const READ_ENDPOINT = "/api/internal/config/teema";
const WRITE_ENDPOINT = "/api/internal/admin/teema";
/** Lyhyt aikakatkaisu: admin-näkymä ei saa jäädä roikkumaan jos ProcessingApp on alhaalla. */
const READ_TIMEOUT_MS = 5_000;

const COLOR_KEYS = [
  "primaryColor",
  "topBarBackgroundColor",
  "topBarTextColor",
  "pageBackground",
] as const satisfies readonly (keyof TeemaColors)[];

/** Lomakkeen kenttäavaimet virheilmoituksia varten (värit + kuvapaikat). */
export type ThemeFieldKey = (typeof COLOR_KEYS)[number] | TeemaAssetSlot;

/**
 * Lukee teeman SUORAAN ProcessingAppista (ohi välimuistin), esikatselua varten.
 * Heittää virheen, jos ProcessingApp ei vastaa tai palauttaa ei-OK-statuksen.
 */
export async function readTheme(): Promise<Teema> {
  const res = await processingAppFetch(
    READ_ENDPOINT,
    { method: "GET", headers: { Accept: "application/json" } },
    READ_TIMEOUT_MS,
  );
  if (!res.ok) {
    throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  }
  const parsed = TeemaSchema.safeParse(await res.json());
  if (!parsed.success) {
    throw new Error("ProcessingAppin teemavastaus ei vastaa odotettua muotoa");
  }
  return parsed.data;
}

export type SaveThemeOutcome =
  | { ok: true; theme: Teema }
  | {
      ok: false;
      status: 422;
      fieldErrors: Partial<Record<ThemeFieldKey, string>>;
      formError?: string;
    }
  | { ok: false; status: 502; upstreamStatus?: number };

/** Purkaa base64-merkkijonon (sietää data-URI-etuliitteen) tavupuskuriksi. */
function decodeBase64(input: string): Buffer | null {
  let b64 = input.trim();
  const comma = b64.indexOf(",");
  if (b64.startsWith("data:") && comma !== -1) {
    b64 = b64.slice(comma + 1);
  }
  b64 = b64.replace(/\s+/g, "");
  if (b64.length === 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null;
  try {
    return Buffer.from(b64, "base64");
  } catch {
    return null;
  }
}

function hasMagic(buf: Buffer, magic: readonly number[]): boolean {
  if (buf.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (buf[i] !== magic[i]) return false;
  }
  return true;
}

/**
 * Sanitoi SVG-merkkijonon: poistaa skriptilohkot, `<foreignObject>`-lohkot,
 * `on*`-tapahtumankäsittelijät ja `javascript:`-URI:t. Hylkää tiedostot, joissa
 * on DOCTYPE/ENTITY (XXE-riski) tai jotka eivät ole SVG:tä.
 */
function sanitizeSvg(svg: string): { ok: true; svg: string } | { ok: false } {
  if (/<!doctype/i.test(svg) || /<!entity/i.test(svg)) return { ok: false };

  let cleaned = svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<script\b[^>]*\/>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/javascript:/gi, "");

  if (!/<svg[\s>]/i.test(cleaned)) return { ok: false };
  cleaned = cleaned.trim();
  return { ok: true, svg: cleaned };
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const ICO_MAGIC = [0x00, 0x00, 0x01, 0x00] as const;

/**
 * Validoi ja sanitoi yhden `set`-kuvatoiminnon. Palauttaa normalisoidun
 * toiminnon (base64 uudelleenkoodattuna, SVG sanitoituna) tai virhesyyn.
 */
function validateSetAction(
  slot: TeemaAssetSlot,
  action: Extract<TeemaAssetAction, { action: "set" }>,
): { ok: true; action: TeemaAssetAction } | { ok: false; reason: string } {
  const allowed = TEEMA_ALLOWED_MIME[slot];
  if (!allowed.includes(action.mime)) {
    return {
      ok: false,
      reason: `Tiedostotyyppi ei ole sallittu (sallitut: ${allowed.join(", ")}).`,
    };
  }

  const buf = decodeBase64(action.dataBase64);
  if (!buf) return { ok: false, reason: "Kuvadatan luku epäonnistui." };

  const max = TEEMA_MAX_ASSET_BYTES[slot];
  if (buf.length > max) {
    return { ok: false, reason: `Kuva on liian suuri (enintään ${Math.round(max / 1024)} kt).` };
  }

  if (action.mime === "image/png") {
    if (!hasMagic(buf, PNG_MAGIC)) {
      return { ok: false, reason: "Tiedosto ei ole kelvollinen PNG-kuva." };
    }
    return {
      ok: true,
      action: { action: "set", mime: action.mime, dataBase64: buf.toString("base64") },
    };
  }

  if (action.mime === "image/svg+xml") {
    const sanitized = sanitizeSvg(buf.toString("utf8"));
    if (!sanitized.ok) {
      return {
        ok: false,
        reason:
          "SVG sisältää kiellettyä sisältöä (skriptit ja ulkoiset viittaukset eivät ole sallittuja).",
      };
    }
    return {
      ok: true,
      action: {
        action: "set",
        mime: action.mime,
        dataBase64: Buffer.from(sanitized.svg, "utf8").toString("base64"),
      },
    };
  }

  if (action.mime === "image/x-icon" || action.mime === "image/vnd.microsoft.icon") {
    if (!hasMagic(buf, ICO_MAGIC)) {
      return { ok: false, reason: "Tiedosto ei ole kelvollinen ICO-kuva." };
    }
    return {
      ok: true,
      action: { action: "set", mime: action.mime, dataBase64: buf.toString("base64") },
    };
  }

  return { ok: false, reason: "Tiedostotyyppiä ei tueta." };
}

/**
 * Validoi + sanitoi syötteen, tallentaa ProcessingAppiin ja päivittää välimuistin.
 *
 * @param input  Pyynnön runko (validoidaan `TeemaUpdate`-skeemalla).
 * @param entra  UIApp:n välittämät identiteettiotsakkeet (audit; `x-entra-oid`).
 */
export async function saveTheme(
  input: unknown,
  entra: Record<string, string>,
): Promise<SaveThemeOutcome> {
  const parsed = TeemaUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 422, fieldErrors: {}, formError: "Virheellinen pyyntö." };
  }

  const fieldErrors: Partial<Record<ThemeFieldKey, string>> = {};

  // Värit: tyhjä/null tyhjentää ylikirjoituksen, muuten oltava hex.
  const colors: TeemaColors = { ...parsed.data.colors };
  for (const key of COLOR_KEYS) {
    const value = colors[key];
    if (value == null || value.trim() === "") {
      colors[key] = null;
      continue;
    }
    const trimmed = value.trim();
    if (!isHexColor(trimmed)) {
      fieldErrors[key] = "Virheellinen väri (käytä muotoa #rrggbb tai #rgb).";
      continue;
    }
    colors[key] = trimmed;
  }

  // Kuvat: keep/remove sellaisenaan, set validoidaan ja sanitoidaan.
  const logo: TeemaUpdate["logo"] = { ...parsed.data.logo };
  for (const slot of TEEMA_ASSET_SLOTS) {
    const action = logo[slot];
    if (action.action !== "set") continue;
    const result = validateSetAction(slot, action);
    if (!result.ok) {
      fieldErrors[slot] = result.reason;
      continue;
    }
    logo[slot] = result.action;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, status: 422, fieldErrors };
  }

  const payload: TeemaUpdate = { colors, logo };

  if (!entra["x-entra-oid"]) {
    logger.warn(
      "Teema (admin): x-entra-oid puuttuu — ProcessingApp hylkää tallennuksen (401). " +
        "Tarkista että Easy Auth -principal välittyy pyyntöön.",
    );
  }

  const res = await processingAppFetch(WRITE_ENDPOINT, {
    method: "PUT",
    headers: { ...entra, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.error(
      `Teema (admin): tallennus ProcessingAppiin epäonnistui status=${res.status} ` +
        `body=${detail.slice(0, 500)}`,
    );
    return { ok: false, status: 502, upstreamStatus: res.status };
  }

  const savedParsed = TeemaSchema.safeParse(await res.json());
  if (!savedParsed.success) {
    logger.error("Teema (admin): ProcessingAppin tallennusvastaus ei vastaa odotettua muotoa");
    return { ok: false, status: 502 };
  }

  // Päivitä välimuisti heti, jotta tallennettu teema näkyy ilman uutta hakua
  // (logo/favicon/värit seuraavalla juurilatauksella).
  setThemeCache(savedParsed.data);
  return { ok: true, theme: savedParsed.data };
}
