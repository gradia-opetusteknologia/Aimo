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

import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptApiKey, encryptApiKey, isEncryptedApiKey } from "../../app/services/llmKeyCrypto";

const KEY_B64 = randomBytes(32).toString("base64");

describe("llmKeyCrypto (envelope-salaus)", () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.LLM_KEY_ENC_KEY;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.LLM_KEY_ENC_KEY;
    else process.env.LLM_KEY_ENC_KEY = saved;
  });

  describe("kun LLM_KEY_ENC_KEY on asetettu", () => {
    beforeEach(() => {
      process.env.LLM_KEY_ENC_KEY = KEY_B64;
    });

    it("salaa ja purkaa avaimen (roundtrip)", () => {
      const plain = "sk-test-1234567890";
      const enc = encryptApiKey(plain);
      expect(isEncryptedApiKey(enc)).toBe(true);
      expect(enc).not.toContain(plain);
      expect(decryptApiKey(enc)).toBe(plain);
    });

    it("tuottaa eri ciphertextin samalle avaimelle (satunnainen IV)", () => {
      expect(encryptApiKey("sama-avain")).not.toBe(encryptApiKey("sama-avain"));
    });

    it("ei salaa jo salattua arvoa uudelleen", () => {
      const enc = encryptApiKey("avain");
      expect(encryptApiKey(enc)).toBe(enc);
    });

    it("legacy-selkokielinen arvo purkautuu sellaisenaan", () => {
      expect(decryptApiKey("selkokielinen-avain")).toBe("selkokielinen-avain");
    });

    it("vioittunut ciphertext palautuu tyhjänä (fail-safe)", () => {
      const enc = encryptApiKey("avain");
      const tampered = `${enc.slice(0, -4)}AAAA`;
      expect(decryptApiKey(tampered)).toBe("");
    });

    it("tyhjä avain palautuu tyhjänä", () => {
      expect(encryptApiKey("")).toBe("");
      expect(decryptApiKey("")).toBe("");
    });
  });

  describe("avain voi olla mikä tahansa merkkijono (esim. GUID newGuid():sta)", () => {
    it("GUID-muotoinen LLM_KEY_ENC_KEY toimii (sha256-johdettu AES-avain)", () => {
      process.env.LLM_KEY_ENC_KEY = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
      const plain = "sk-guid-key-123";
      const enc = encryptApiKey(plain);
      expect(isEncryptedApiKey(enc)).toBe(true);
      expect(decryptApiKey(enc)).toBe(plain);
    });
  });

  describe("kun LLM_KEY_ENC_KEY puuttuu (paikallinen kehitys)", () => {
    beforeEach(() => {
      delete process.env.LLM_KEY_ENC_KEY;
    });

    it("tallentaa selkokielisenä ja lukee sellaisenaan", () => {
      const plain = "sk-local-dev";
      expect(encryptApiKey(plain)).toBe(plain);
      expect(decryptApiKey(plain)).toBe(plain);
    });

    it("salattua arvoa ei voida purkaa ilman avainta → tyhjä", () => {
      process.env.LLM_KEY_ENC_KEY = KEY_B64;
      const enc = encryptApiKey("avain");
      delete process.env.LLM_KEY_ENC_KEY;
      expect(decryptApiKey(enc)).toBe("");
    });
  });
});
