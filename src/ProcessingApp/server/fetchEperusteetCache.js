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

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { logger } from "@ostu/utils";
import {
  ALLOWED_PERUSTE_IDS,
  DEFAULT_TUTKINNOT_CONFIG,
  TUTKINNOT_FILENAME,
} from "./tutkinnot-constants.js";

export { DEFAULT_TUTKINNOT_CONFIG };

/**
 * Lataa ja jäsennä tutkintokonfiguraatio annetusta polusta.
 * @param {string} configPath
 * @returns {Promise<import("../app/services/eperusteetService.js").TutkintoKonfiguraatio>}
 */
async function lataaTutkintoKonfiguraatio(configPath) {
  const raw = await readFile(configPath, "utf-8");
  return JSON.parse(raw);
}

/**
 * Validoi että kaikki tutkintojen id:t ovat sallittujen listalla.
 * Heittää selkeän virheilmoituksen jos jokin id on virheellinen.
 *
 * Tämä on tarkoituksella tiukka validaattori: se ei hyväksy ylimääräisiä avaimia,
 * kirjoitusvirheitä eikä väärän tyyppisiä arvoja. Näin käynnistys epäonnistuu
 * heti, jos jaettu tutkintokonfiguraatio poikkeaa sovitusta skeemasta.
 *
 * @param {import("../app/services/eperusteetService.js").TutkintoKonfiguraatio} config
 * @throws {Error} Jos rakenne, sallitut avaimet tai yksittäiset tunnisteet eivät täsmää
 */
function validoiTutkintoKonfiguraatio(config) {
  if (!Array.isArray(config) || config.length === 0) {
    throw new Error(`${TUTKINNOT_FILENAME}: juuriarvon tulee olla ei-tyhjä lista`);
  }
  for (let i = 0; i < config.length; i++) {
    const q = config[i];
    if (!q || typeof q !== "object" || Array.isArray(q)) {
      throw new Error(`${TUTKINNOT_FILENAME}: tutkinto[${i}] tulee olla objekti`);
    }
    if ("excludedPartsIds" in q) {
      throw new Error(
        `${TUTKINNOT_FILENAME}: tutkinto[${i}] käyttää virheellistä avainta ` +
          `"excludedPartsIds"; tarkoititko "excludedPartIds"?`,
      );
    }
    const allowedKeys = new Set(["id", "totsuId", "excludedPartIds"]);
    const unknownKeys = Object.keys(q).filter((key) => !allowedKeys.has(key));
    if (unknownKeys.length > 0) {
      throw new Error(
        `${TUTKINNOT_FILENAME}: tutkinto[${i}] sisältää tuntemattomia avaimia: ${unknownKeys.join(", ")}`,
      );
    }
    if (typeof q.id !== "string" || q.id.trim() === "") {
      throw new Error(
        `${TUTKINNOT_FILENAME}: tutkinto[${i}].id tulee olla ei-tyhjä merkkijono`,
      );
    }
    const id = q.id.trim();
    if (!ALLOWED_PERUSTE_IDS.has(id)) {
      throw new Error(
        `${TUTKINNOT_FILENAME}: tutkinnon id "${id}" ei ole sallittujen listalla. ` +
          `Sallitut id:t: ${[...ALLOWED_PERUSTE_IDS].join(", ")}`,
      );
    }
    if (q.totsuId !== undefined && (typeof q.totsuId !== "string" || q.totsuId.trim() === "")) {
      throw new Error(
        `${TUTKINNOT_FILENAME}: tutkinto[${i}].totsuId tulee olla ei-tyhjä merkkijono kun se on annettu`,
      );
    }
    if (q.excludedPartIds !== undefined) {
      if (!Array.isArray(q.excludedPartIds)) {
        throw new Error(
          `${TUTKINNOT_FILENAME}: tutkinto[${i}].excludedPartIds tulee olla merkkijonolista`,
        );
      }
      for (let j = 0; j < q.excludedPartIds.length; j++) {
        const value = q.excludedPartIds[j];
        if (typeof value !== "string" || value.trim() === "") {
          throw new Error(
            `${TUTKINNOT_FILENAME}: tutkinto[${i}].excludedPartIds[${j}] tulee olla ei-tyhjä merkkijono`,
          );
        }
      }
    }
  }
}

/**
 * Lokita yksi rivi per tutkinto: perusteen id ja mahdolliset ylikirjoitukset (totsu, poisrajatut osat).
 * @param {import("../app/services/eperusteetService.js").TutkintoKonfiguraatio} config
 */
function lokitaTutkintoKonfiguraatioYhteenveto(config) {
  const list = Array.isArray(config) ? config : [];
  logger.info(`${TUTKINNOT_FILENAME}: ${list.length} tutkinto(a) jäsennyksen ja validoinnin jälkeen`);
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    const id = String(q?.id ?? "").trim();
    const segments = [`perusteId=${id || "(puuttuu)"}`];
    const totsu = q?.totsuId != null ? String(q.totsuId).trim() : "";
    if (totsu) segments.push(`totsuId=${totsu}`);
    const excluded = Array.isArray(q?.excludedPartIds)
      ? q.excludedPartIds.map((x) => String(x).trim()).filter(Boolean)
      : [];
    if (excluded.length > 0) segments.push(`excludedPartIds=${excluded.join(",")}`);
    logger.info(`  [${i + 1}/${list.length}] ${segments.join(" | ")}`);
  }
}

/**
 * Hae kaikki konfiguraation mukaiset perusteet ja totsut ja kirjoita ne välimuistihakemistoon.
 * Heittää virheen verkko- tai kirjoitusvirheessä.
 *
 * Funktio toimii käynnistyksen esilatauksena: jokaiselle tutkinnolle haetaan
 * vähintään peruste ja tarvittaessa myös TOTSU-aineisto. Jos kohdetiedosto on jo
 * olemassa välimuistissa, sitä ei haeta uudelleen eikä ylikirjoiteta.
 *
 * @param {import("../app/services/eperusteetService.js").TutkintoKonfiguraatio} config
 * @param {string} cacheDir   Välimuistihakemiston absoluuttinen polku
 * @param {string} eperusteetApiUrl   ePerusteet-palvelun perus-URL
 * @param {string} totsuApiUrl        ePerusteet-amosaa-palvelun perus-URL
 * @throws {Error} Jos verkko, HTTP-vastaus, JSON-parsinta tai tiedostokirjoitus epäonnistuu
 */
async function haeJaTallennaEperusteet(config, cacheDir, eperusteetApiUrl, totsuApiUrl) {
  await mkdir(cacheDir, { recursive: true });

  /**
   * Hae URL, varmista HTTP 200 ja kelvollinen JSON, palauta raakateksti.
   * Heittää kuvaavan virheen jos mikä tahansa epäonnistuu, jotta käynnistys keskeytyy.
   * @param {string} url
   * @param {string} description
   * @returns {Promise<string>}
   */
  const fetchJson = async (url, description) => {
    logger.info(`Haetaan ${description}: ${url}`);
    let res;
    try {
      res = await fetch(url, {
        headers: {
          "Caller-Id": "ostubot",
          Accept: "application/json",
        },
      });
    } catch (err) {
      throw new Error(`Verkkovirhe haettaessa ${description} osoitteesta ${url}: ${err.message}`);
    }
    if (!res.ok) {
      throw new Error(
        `Haku epäonnistui: ${description} osoitteesta ${url}: HTTP ${res.status} ${res.statusText}`,
      );
    }
    const text = await res.text();
    try {
      JSON.parse(text);
    } catch {
      throw new Error(`Virheellinen JSON vastaanotettu: ${description} osoitteesta ${url}`);
    }
    return text;
  };

  /** @param {string} filePath */
  const fileExists = async (filePath) => {
    try {
      await access(filePath);
      return true;
    } catch {
      return false;
    }
  };

  for (const q of config) {
    const id = String(q.id);
    const destPath = path.join(cacheDir, `${id}.json`);
    if (await fileExists(destPath)) {
      logger.info(`Ohitetaan peruste ${id} — jo välimuistissa polussa ${destPath}`);
    } else {
      const perusteUrl = `${eperusteetApiUrl}/api/external/peruste/${id}`;
      const json = await fetchJson(perusteUrl, `peruste ${id}`);
      await writeFile(destPath, json, "utf-8");
      logger.info(`Perusteen ${id} välimuistitettu → ${destPath}`);
    }

    if (q.totsuId) {
      const totsuId = String(q.totsuId);
      const totsuDest = path.join(cacheDir, `${totsuId}.json`);
      if (await fileExists(totsuDest)) {
        logger.info(`Ohitetaan totsu ${totsuId} — jo välimuistissa polussa ${totsuDest}`);
      } else {
        const totsuUrl = `${totsuApiUrl}/api/external/opetussuunnitelma/${totsuId}`;
        const totsuJson = await fetchJson(totsuUrl, `totsu ${totsuId}`);
        await writeFile(totsuDest, totsuJson, "utf-8");
        logger.info(`Totsun ${totsuId} välimuistitettu → ${totsuDest}`);
      }
    }
  }
}

/**
 * Käynnistyksen aikainen orkestrointi: lataa tutkintokonfiguraatio, validoi se,
 * lokita yhteenveto ja päivitä ePerusteet-välimuisti.
 *
 * Poistuu prosessista (`process.exit(1)`) jos jokin kriittinen vaihe epäonnistuu.
 * Puuttuva konfiguraatiotiedosto ei kuitenkaan ole virhe, vaan silloin käytetään
 * sisäänrakennettuja oletustutkintoja.
 *
 * @param {boolean} isDev Määrittää sekä konfiguraation että välimuistin polut
 */
export async function initializeTutkinnotAndCache(isDev) {
  const configPath = isDev
    ? path.join(process.cwd(), "public", "config", TUTKINNOT_FILENAME)
    : path.join("/sharedvolume", TUTKINNOT_FILENAME);

  let tutkintoKonfiguraatio;
  try {
    tutkintoKonfiguraatio = await lataaTutkintoKonfiguraatio(configPath);
    logger.info(`${TUTKINNOT_FILENAME}: ladattu polusta ${configPath}`);
    validoiTutkintoKonfiguraatio(tutkintoKonfiguraatio);
  } catch (err) {
    if (err && err.code === "ENOENT") {
      tutkintoKonfiguraatio = DEFAULT_TUTKINNOT_CONFIG;
      logger.info(
        `${TUTKINNOT_FILENAME} ei löytynyt polusta ${configPath}; käytetään sisäänrakennettuja oletustutkintoja`,
      );
    } else {
      logger.error(`VIRHE: Virheellinen ${TUTKINNOT_FILENAME}: ${err.message}`);
      process.exit(1);
    }
  }

  lokitaTutkintoKonfiguraatioYhteenveto(tutkintoKonfiguraatio);

  const cacheDir = isDev
    ? path.join(process.cwd(), "app", "eperusteet")
    : path.join(process.cwd(), "data", "eperusteet");

  try {
    await haeJaTallennaEperusteet(
      tutkintoKonfiguraatio,
      cacheDir,
      process.env.EPERUSTEET_API_URL,
      process.env.EPERUSTEET_TOTSU_API_URL,
    );
    logger.info("ePerusteet-välimuisti päivitetty onnistuneesti.");
  } catch (err) {
    logger.error(`VIRHE: ePerusteet-datan haku epäonnistui: ${err.message}`);
    process.exit(1);
  }
}
