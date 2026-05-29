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

import fs from "node:fs";
import path from "node:path";
import { logger } from "@ostu/utils";
import type { CustomThemeConfig } from "~/context";

const TEEMA_FILENAME = "teema.json";

let cachedThemeConfig: CustomThemeConfig | null | undefined;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isHexColor(value: string): boolean {
  return /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(value);
}

function loadAssetAsDataUri(
  configDir: string,
  rawPath: string,
  allowedExtensions: string[],
  label: string,
): string | undefined {
  if (rawPath.startsWith("http://") || rawPath.startsWith("https://")) {
    throw new Error(
      `${label}: polun tulee olla suhteellinen, etä-URL-osoitteet eivät ole sallittuja: ${rawPath}`,
    );
  }
  if (path.isAbsolute(rawPath)) {
    throw new Error(`${label}: polun tulee olla suhteellinen: ${rawPath}`);
  }

  const absPath = path.join(configDir, rawPath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`${label}: tiedostoa ei löytynyt polusta ${absPath}`);
  }
  const ext = path.extname(absPath).toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    throw new Error(
      `${label}: tiedostopääte ei ole tuettu polussa ${absPath} (sallitut: ${allowedExtensions.join(
        ", ",
      )})`,
    );
  }

  try {
    const file = fs.readFileSync(absPath);
    let mime = "";
    if (ext === ".svg") mime = "image/svg+xml";
    else if (ext === ".png") mime = "image/png";
    else if (ext === ".ico") mime = "image/x-icon";

    return `data:${mime};base64,${file.toString("base64")}`;
  } catch {
    throw new Error(`${label}: tiedoston lataus epäonnistui polusta ${absPath}`);
  }
}

/**
 * Jäsentää `teema.json`-tiedoston ja validoi sen sallitut rakenteet.
 *
 * Funktio hyväksyy vain tunnetut juuritason avaimet ja tarkistaa sekä väriarvot
 * että logopolut ennen kuin ne muunnetaan `CustomThemeConfig`-muotoon.
 * Logot luetaan levyltä data-URI-muotoon, jotta niitä voidaan käyttää suoraan
 * selaimessa ja PDF-raporteissa ilman erillistä staattista tiedostopalvelua.
 *
 * @param raw Tiedoston raakasisältö merkkijonona
 * @param configDir Hakemisto, johon suhteelliset logopolut ratkaistaan
 * @returns Validoitu teemakonfiguraatio
 * @throws {Error} Jos tiedoston rakenne, värit tai logopolut ovat virheellisiä
 */
function parseOstuBotThemeConfig(raw: string, configDir: string): CustomThemeConfig {
  const parsed = JSON.parse(raw) as unknown;
  if (!isPlainObject(parsed)) {
    throw new Error(`${TEEMA_FILENAME}: juuriarvon tulee olla objekti`);
  }

  const allowedRootKeys = new Set(["colors", "logo"]);
  const unknownRootKeys = Object.keys(parsed).filter((key) => !allowedRootKeys.has(key));
  if (unknownRootKeys.length > 0) {
    throw new Error(
      `${TEEMA_FILENAME}: tuntematon juuritason avain: ${unknownRootKeys.join(", ")}`,
    );
  }

  const result: CustomThemeConfig = {};

  if ("colors" in parsed) {
    if (!isPlainObject(parsed.colors)) {
      throw new Error(`${TEEMA_FILENAME}: colors-arvon tulee olla objekti`);
    }
    const colorsObj = parsed.colors;
    const allowedColorKeys = new Set([
      "primaryColor",
      "topBarBackgroundColor",
      "topBarTextColor",
      "pageBackground",
    ]);
    const unknownColorKeys = Object.keys(colorsObj).filter((key) => !allowedColorKeys.has(key));
    if (unknownColorKeys.length > 0) {
      throw new Error(
        `${TEEMA_FILENAME}: colors sisältää tuntemattomia avaimia: ${unknownColorKeys.join(", ")}`,
      );
    }
    for (const key of Object.keys(colorsObj)) {
      const value = colorsObj[key];
      if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`${TEEMA_FILENAME}: colors.${key} tulee olla ei-tyhjä merkkijono`);
      }
      if (!isHexColor(value)) {
        throw new Error(
          `${TEEMA_FILENAME}: colors.${key} tulee olla heksadesimaaliväri, saatiin "${value}"`,
        );
      }
    }
    if (typeof colorsObj.primaryColor === "string") result.primaryColor = colorsObj.primaryColor;
    if (typeof colorsObj.topBarBackgroundColor === "string") {
      result.topBarBackgroundColor = colorsObj.topBarBackgroundColor;
    }
    if (!result.topBarBackgroundColor && result.primaryColor) {
      result.topBarBackgroundColor = result.primaryColor;
    }
    if (typeof colorsObj.topBarTextColor === "string")
      result.topBarTextColor = colorsObj.topBarTextColor;
    if (typeof colorsObj.pageBackground === "string")
      result.pageBackground = colorsObj.pageBackground;
  }

  if ("logo" in parsed) {
    if (!isPlainObject(parsed.logo)) {
      throw new Error(`${TEEMA_FILENAME}: logo-arvon tulee olla objekti`);
    }
    const logoObj = parsed.logo;
    const allowedLogoKeys = new Set(["topbar", "report", "favicon"]);
    const unknownLogoKeys = Object.keys(logoObj).filter((key) => !allowedLogoKeys.has(key));
    if (unknownLogoKeys.length > 0) {
      throw new Error(
        `${TEEMA_FILENAME}: logo sisältää tuntemattomia avaimia: ${unknownLogoKeys.join(", ")}`,
      );
    }
    for (const key of Object.keys(logoObj)) {
      const value = logoObj[key];
      if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`${TEEMA_FILENAME}: logo.${key} tulee olla ei-tyhjä merkkijono`);
      }
    }

    const topbarSrc =
      typeof logoObj.topbar === "string"
        ? loadAssetAsDataUri(configDir, logoObj.topbar, [".png", ".svg"], "Yläpalkin logo")
        : undefined;
    const reportSrc =
      typeof logoObj.report === "string"
        ? loadAssetAsDataUri(configDir, logoObj.report, [".png", ".svg"], "Raportin logo")
        : undefined;
    const faviconSrc =
      typeof logoObj.favicon === "string"
        ? loadAssetAsDataUri(configDir, logoObj.favicon, [".ico"], "Favicon")
        : undefined;

    if (topbarSrc || reportSrc || faviconSrc) {
      result.logo = {};
      if (topbarSrc) result.logo.topbar = topbarSrc;
      if (reportSrc) result.logo.report = reportSrc;
      if (faviconSrc) result.logo.favicon = faviconSrc;
    }
  }

  return result;
}

/**
 * Lataa ajonaikaisen teemakonfiguraation kehitys- tai tuotantoympäristön
 * oikeasta sijainnista.
 *
 * Kehitysympäristössä tiedosto luetaan aina levyltä, jotta muutokset näkyvät
 * heti. Tuotannossa tulos välimuistitetaan prosessin muistiin ensimmäisen
 * onnistuneen latauksen jälkeen. Puuttuva tiedosto ei ole virhe, vaan silloin
 * palautetaan tyhjiä logo-oletuksia sisältävä konfiguraatio.
 *
 * @returns Teemakonfiguraatio tai tyhjä oletuskonfiguraatio
 * @throws {Error} Jos tiedosto löytyy mutta sen sisältö on virheellinen
 */
export function loadOstuBotThemeConfig(): CustomThemeConfig | null {
  const isDev = process.env.NODE_ENV === "development";
  const configPath = isDev
    ? path.join(process.cwd(), "public", "config", TEEMA_FILENAME)
    : path.join("/sharedvolume", TEEMA_FILENAME);

  if (!isDev && cachedThemeConfig !== undefined) {
    return cachedThemeConfig;
  }

  const configDir = path.dirname(configPath);
  let result: CustomThemeConfig | null = null;
  try {
    if (!fs.existsSync(configPath)) {
      result = { logo: { topbar: "", report: "" } };
    } else {
      const raw = fs.readFileSync(configPath, "utf8");
      result = parseOstuBotThemeConfig(raw, configDir);
    }
  } catch (err) {
    throw new Error(
      `Virheellinen ${TEEMA_FILENAME} polussa ${configPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!isDev) {
    cachedThemeConfig = result;
  }

  return result;
}

export function hasThemeOverrides(themeConfig: CustomThemeConfig | null | undefined): boolean {
  return Boolean(
    themeConfig?.primaryColor ||
      themeConfig?.topBarBackgroundColor ||
      themeConfig?.topBarTextColor ||
      themeConfig?.pageBackground ||
      themeConfig?.logo?.topbar ||
      themeConfig?.logo?.report ||
      themeConfig?.logo?.favicon,
  );
}

export function logThemeStatus(): void {
  const themeConfig = loadOstuBotThemeConfig();
  if (hasThemeOverrides(themeConfig)) {
    logger.info(`${TEEMA_FILENAME}: mukautettu teema ladattu (ylikirjoitukset käytössä)`);
  } else {
    logger.info(
      `${TEEMA_FILENAME}: ei löydy tai on tyhjä, käytetään sisäänrakennettuja oletuksia`,
    );
  }
}
