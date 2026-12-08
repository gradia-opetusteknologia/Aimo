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

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  kumoaApiAvain,
  listaaApiAvaimet,
  luoApiAvain,
  tarkistaApiAvain,
  tunnistaApiAvain,
} from "../../app/services/apiAvaimetService";
import type { MuutosTekija } from "../../app/services/konfiguraatioMuutosService";
import { luoTestiDatabase } from "../fixtures/pgliteDatabase";

const { withDatabase, query, kayttaja } = luoTestiDatabase();

beforeEach(() => {
  vi.stubEnv("AIMO_API_KEY_PEPPER", "testi-pepper");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

async function paakayttaja(nimi: string): Promise<MuutosTekija> {
  return { aimoUserId: await kayttaja(nimi), entraUpn: `${nimi}@aimo.test` };
}

describe("API-avaimen elinkaari", () => {
  it("luotu avain tunnistuu ja kumottu ei", async () => {
    const tekija = await paakayttaja("avain-elinkaari");
    await withDatabase(async () => {
      const { avain, meta } = await luoApiAvain({ kuvaus: "  Raportointi  ", tekija });
      expect(meta).toMatchObject({ kuvaus: "Raportointi", voimassa: true, kumottuAt: null });
      expect(avain.startsWith(meta.etuliite)).toBe(true);

      expect(await tunnistaApiAvain(avain)).toEqual({ id: meta.id, etuliite: meta.etuliite });
      expect(await tarkistaApiAvain(avain)).toBe(true);

      expect(await kumoaApiAvain(meta.id, tekija)).toBe(true);
      expect(await tunnistaApiAvain(avain)).toBeNull();
      expect(await tarkistaApiAvain(avain)).toBe(false);

      const listattu = (await listaaApiAvaimet()).find((a) => a.id === meta.id);
      expect(listattu).toMatchObject({ voimassa: false });
      expect(listattu?.kumottuAt).not.toBeNull();
    });
  });

  it("tunnistus päivittää viimeisimmän käyttöajan", async () => {
    const tekija = await paakayttaja("avain-kaytto");
    await withDatabase(async () => {
      const { avain, meta } = await luoApiAvain({ tekija });
      expect(meta.viimeisinKayttoAt).toBeNull();

      await tunnistaApiAvain(avain);
      const listattu = (await listaaApiAvaimet()).find((a) => a.id === meta.id);
      expect(listattu?.viimeisinKayttoAt).not.toBeNull();
    });
  });

  it("eri pepperillä tai väärän muotoisena avain ei tunnistu", async () => {
    const tekija = await paakayttaja("avain-pepper");
    const { avain } = await withDatabase(() => luoApiAvain({ tekija }));

    vi.stubEnv("AIMO_API_KEY_PEPPER", "toinen-pepper");
    expect(await withDatabase(() => tunnistaApiAvain(avain))).toBeNull();

    vi.stubEnv("AIMO_API_KEY_PEPPER", "testi-pepper");
    expect(await withDatabase(() => tunnistaApiAvain(`${avain}x`))).toBeNull();
    expect(await withDatabase(() => tunnistaApiAvain(null))).toBeNull();
  });
});

describe("muutoshistoria", () => {
  it("luonti ja kumoaminen kirjataan kerran ilman avainta tai hashia", async () => {
    const tekija = await paakayttaja("avain-loki");
    const { avain, meta } = await withDatabase(async () => {
      const luotu = await luoApiAvain({ kuvaus: "Loki", tekija });
      await kumoaApiAvain(luotu.meta.id, tekija);
      // Jo kumotun avaimen uusi kumoaminen ei ole muutos.
      expect(await kumoaApiAvain(luotu.meta.id, tekija)).toBe(false);
      return luotu;
    });

    const loki = await query<{ kuvaus: string; tekija_entra_upn_kopio: string }>(
      `SELECT * FROM "konfiguraatio_muutokset"
       WHERE "kohdealue" = 'api_avaimet' AND "tunniste" = $1 ORDER BY "id"`,
      [String(meta.id)],
    );
    expect(loki).toHaveLength(2);
    expect(loki.map((r) => r.tekija_entra_upn_kopio)).toEqual([tekija.entraUpn, tekija.entraUpn]);
    expect(loki[0].kuvaus).toContain(meta.etuliite);

    const [{ hash }] = await query<{ hash: string }>(
      'SELECT "hash" FROM "api_avaimet" WHERE "id" = $1',
      [meta.id],
    );
    const lokiTeksti = JSON.stringify(loki);
    expect(lokiTeksti).not.toContain(avain);
    expect(lokiTeksti).not.toContain(hash);
  });
});
