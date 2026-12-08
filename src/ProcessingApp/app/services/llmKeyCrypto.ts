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
 * LLM-API-avaimen envelope-salaus levossa.
 *
 * Avain (`llm_asetukset.api_key`) tallennetaan tietokantaan AES-256-GCM:llä
 * salattuna, jotta se ei vuoda tietokannan varmuuskopioista tai dumpeista.
 * Salausavain luetaan ympäristömuuttujasta `LLM_KEY_ENC_KEY` (mikä tahansa
 * riittävän satunnainen merkkijono: GUID, base64 tai passphrase), josta johdetaan
 * 32-tavuinen AES-256-avain SHA-256:lla. Asetetaan Container App -secretinä
 * (ks. Bicep, oletus `newGuid()`).
 *
 * **TÄRKEÄÄ – avaimen pysyvyys:** `LLM_KEY_ENC_KEY`:n on pysyttävä SAMANA
 * deployauksesta toiseen. Jos arvo vaihtuu, aiemmin tallennetut salatut avaimet
 * eivät enää aukea (palautuvat tyhjinä) ja pääkäyttäjän on syötettävä LLM-avain
 * uudelleen. Bicepissä `newGuid()`-oletus rotatoi arvon joka deployllä; pinnaa
 * parametri kiinteään arvoon tuotannossa (ks. Bicep-kommentit).
 *
 * **Taaksepäinyhteensopivuus & paikallinen kehitys:**
 * - Jos `LLM_KEY_ENC_KEY` puuttuu, avain tallennetaan selkokielisenä (kuten
 *   ennen) — sama image toimii paikallisesti ilman lisäkonfiguraatiota.
 * - Luettaessa selkokielinen (ei `enc:v1:`-etuliitettä) arvo palautetaan
 *   sellaisenaan; se salataan automaattisesti seuraavan tallennuksen yhteydessä.
 *
 * Tallennusmuoto: `enc:v1:` + base64( iv[12] | authTag[16] | ciphertext ).
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { logger } from "@ostu/utils";

const PREFIX = "enc:v1:";
const ALGO = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Johda 32-tavuinen AES-256-avain ympäristön salaisuudesta, tai `null` jos
 * salaisuutta ei ole konfiguroitu. Salaisuus voi olla mikä tahansa merkkijono
 * (GUID, base64, passphrase); SHA-256 normalisoi sen oikeaan avainpituuteen.
 */
function getEncKey(): Buffer | null {
  const raw = process.env.LLM_KEY_ENC_KEY?.trim();
  if (!raw) return null;
  return createHash("sha256").update(raw, "utf8").digest();
}

/** Onko arvo tämän moduulin salaama (enc:v1:-etuliite)? */
export function isEncryptedApiKey(stored: string): boolean {
  return typeof stored === "string" && stored.startsWith(PREFIX);
}

/**
 * Salaa API-avain tallennusta varten. Tyhjä avain palautuu tyhjänä. Jos
 * `LLM_KEY_ENC_KEY` puuttuu, palautetaan selkokielinen arvo (paikallinen kehitys).
 */
export function encryptApiKey(plain: string): string {
  if (typeof plain !== "string" || plain === "") return "";
  // Jo salattu (esim. arvoa kierrätetään) — älä salaa toista kertaa.
  if (isEncryptedApiKey(plain)) return plain;
  const key = getEncKey();
  if (!key) return plain;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

/**
 * Pura tallennettu API-avain. Selkokielinen (legacy) arvo palautuu sellaisenaan.
 * Jos salattu arvo ei aukea (väärä/puuttuva avain tai vioittunut data),
 * palautetaan tyhjä merkkijono (fail-safe), jottei vioittunut salaisuus kaada
 * LLM-polkua eikä vuoda raakaa ciphertextiä.
 */
export function decryptApiKey(stored: string): string {
  if (typeof stored !== "string" || stored === "") return "";
  if (!isEncryptedApiKey(stored)) return stored;
  const key = getEncKey();
  if (!key) {
    logger.warn("LLM-avain on salattu, mutta LLM_KEY_ENC_KEY puuttuu — avainta ei voida purkaa.");
    return "";
  }
  try {
    const blob = Buffer.from(stored.slice(PREFIX.length), "base64");
    const iv = blob.subarray(0, IV_BYTES);
    const tag = blob.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ciphertext = blob.subarray(IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch (e) {
    logger.warn(`LLM-avaimen purku epäonnistui: ${(e as Error)?.message ?? e}`);
    return "";
  }
}
