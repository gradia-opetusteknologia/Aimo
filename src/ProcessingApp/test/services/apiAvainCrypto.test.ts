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

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  API_AVAIN_PREFIX,
  ETULIITE_RUNKO_PITUUS,
  generoiApiAvain,
  hashitTasmaavat,
  laskeApiAvainHash,
  onApiAvaimenMuotoinen,
} from "../../app/services/apiAvainCrypto";

const PEPPER = "test-pepper";
const HEX64 = /^[0-9a-f]{64}$/;

describe("apiAvainCrypto", () => {
  describe("laskeApiAvainHash", () => {
    it("tuottaa 64 merkin heksahashin", () => {
      expect(laskeApiAvainHash("aimo_rk_abc", PEPPER)).toMatch(HEX64);
    });

    it("on deterministinen samalle avaimelle ja pepperille", () => {
      expect(laskeApiAvainHash("aimo_rk_abc", PEPPER)).toBe(
        laskeApiAvainHash("aimo_rk_abc", PEPPER),
      );
    });

    it("vastaa SHA-256(pepper:avain) -muotoa", () => {
      const odotettu = createHash("sha256").update(`${PEPPER}:aimo_rk_abc`).digest("hex");
      expect(laskeApiAvainHash("aimo_rk_abc", PEPPER)).toBe(odotettu);
    });

    it("eri pepper tuottaa eri hashin", () => {
      expect(laskeApiAvainHash("aimo_rk_abc", "a")).not.toBe(laskeApiAvainHash("aimo_rk_abc", "b"));
    });

    it("eri avain tuottaa eri hashin", () => {
      expect(laskeApiAvainHash("aimo_rk_a", PEPPER)).not.toBe(
        laskeApiAvainHash("aimo_rk_b", PEPPER),
      );
    });
  });

  describe("generoiApiAvain", () => {
    it("avain alkaa kiinteällä etuliitteellä", () => {
      const { avain } = generoiApiAvain(PEPPER);
      expect(avain.startsWith(API_AVAIN_PREFIX)).toBe(true);
    });

    it("etuliite on prefix + N merkkiä ja avaimen alkuosa", () => {
      const { avain, etuliite } = generoiApiAvain(PEPPER);
      expect(etuliite).toHaveLength(API_AVAIN_PREFIX.length + ETULIITE_RUNKO_PITUUS);
      expect(avain.startsWith(etuliite)).toBe(true);
    });

    it("avaimen runko on base64url-merkistöä (ei +, /, =)", () => {
      const { avain } = generoiApiAvain(PEPPER);
      const runko = avain.slice(API_AVAIN_PREFIX.length);
      expect(runko).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it("hash vastaa palautettua selkokielistä avainta", () => {
      const { avain, hash } = generoiApiAvain(PEPPER);
      expect(hash).toBe(laskeApiAvainHash(avain, PEPPER));
    });

    it("on satunnainen: kaksi peräkkäistä avainta ja hashia eroavat", () => {
      const a = generoiApiAvain(PEPPER);
      const b = generoiApiAvain(PEPPER);
      expect(a.avain).not.toBe(b.avain);
      expect(a.hash).not.toBe(b.hash);
    });

    it("riittävä entropia: runko on vähintään 40 merkkiä (≥256 bittiä)", () => {
      const { avain } = generoiApiAvain(PEPPER);
      const runko = avain.slice(API_AVAIN_PREFIX.length);
      expect(runko.length).toBeGreaterThanOrEqual(40);
    });
  });

  describe("hashitTasmaavat", () => {
    it("palauttaa true identtisille hasheille", () => {
      const h = laskeApiAvainHash("aimo_rk_x", PEPPER);
      expect(hashitTasmaavat(h, h)).toBe(true);
    });

    it("palauttaa false eri hasheille", () => {
      const a = laskeApiAvainHash("aimo_rk_a", PEPPER);
      const b = laskeApiAvainHash("aimo_rk_b", PEPPER);
      expect(hashitTasmaavat(a, b)).toBe(false);
    });

    it("palauttaa false eripituisille (ei kaadu timingSafeEqual)", () => {
      expect(hashitTasmaavat("abc", "abcd")).toBe(false);
    });

    it("palauttaa false tyhjän ja ei-tyhjän välillä", () => {
      expect(hashitTasmaavat("", "abc")).toBe(false);
    });
  });

  describe("onApiAvaimenMuotoinen", () => {
    it("hyväksyy oikealla etuliitteellä alkavan avaimen", () => {
      expect(onApiAvaimenMuotoinen("aimo_rk_jotain")).toBe(true);
    });

    it("hylkää väärän etuliitteen", () => {
      expect(onApiAvaimenMuotoinen("sk-1234")).toBe(false);
    });

    it("hylkää null/undefined/tyhjän", () => {
      expect(onApiAvaimenMuotoinen(null)).toBe(false);
      expect(onApiAvaimenMuotoinen(undefined)).toBe(false);
      expect(onApiAvaimenMuotoinen("")).toBe(false);
    });
  });
});
