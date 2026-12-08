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

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EASY_AUTH_PUUTTUU_OTSAKE,
  ilmanIdentiteettiotsakkeita,
  koetaEasyAuth,
  luoEasyAuthTila,
  luotetaankoIdentiteettiotsakkeisiin,
  onEasyAuthKoetinpolku,
} from "~/auth/easyAuthTila";

const ENV_KEYS = ["CONTAINER_APP_NAME", "AIMO_AUTH_AZURE_ANON_ACCESS"] as const;
let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.CONTAINER_APP_NAME = "ostubot-uiapp-test";
  delete process.env.AIMO_AUTH_AZURE_ANON_ACCESS;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function vastaavaFetch(otsakkeet: Record<string, string> = {}, status = 302): typeof fetch {
  return (async () => new Response(null, { status, headers: otsakkeet })) as typeof fetch;
}

describe("easyAuthTila: identiteettiotsakkeiden luotettavuus", () => {
  it("Container Appsissa otsakkeisiin luotetaan, kunnes Easy Auth todetaan puuttuvaksi", () => {
    const tila = luoEasyAuthTila();
    expect(luotetaankoIdentiteettiotsakkeisiin(tila)).toBe(true);
    tila.merkitsePuuttuvaksi("testi");
    expect(luotetaankoIdentiteettiotsakkeisiin(tila)).toBe(false);
  });

  it("puuttuvaksi todettu tila ei palaudu", () => {
    const tila = luoEasyAuthTila();
    tila.merkitsePuuttuvaksi("ensimmäinen");
    tila.merkitsePuuttuvaksi("toinen");
    expect(tila.puuttuu()).toBe(true);
  });

  it("anonyymissä kokeilupääsyssä otsakkeisiin ei luoteta (Easy Auth on silloin pois)", () => {
    process.env.AIMO_AUTH_AZURE_ANON_ACCESS = "true";
    expect(luotetaankoIdentiteettiotsakkeisiin(luoEasyAuthTila())).toBe(false);
  });

  it("Container Appsin ulkopuolella otsakkeisiin luotetaan (paikallinen kehitys ja testit)", () => {
    delete process.env.CONTAINER_APP_NAME;
    const tila = luoEasyAuthTila();
    tila.merkitsePuuttuvaksi("testi");
    expect(luotetaankoIdentiteettiotsakkeisiin(tila)).toBe(true);
  });
});

describe("easyAuthTila: ilmanIdentiteettiotsakkeita", () => {
  it("poistaa kaikki x-ms-client-principal*-otsakkeet ja säilyttää muut", () => {
    const alkuperainen = new Headers({
      "x-ms-client-principal": "eyJ9",
      "X-MS-CLIENT-PRINCIPAL-ID": "oid",
      "x-ms-client-principal-name": "u@e.test",
      "x-ms-client-principal-idp": "aad",
      cookie: "a=1",
    });
    const kopio = ilmanIdentiteettiotsakkeita(alkuperainen);
    expect(kopio && [...kopio.keys()]).toEqual(["cookie"]);
    expect(alkuperainen.get("x-ms-client-principal-id")).toBe("oid");
  });

  it("palauttaa null, kun otsakkeita ei ole", () => {
    expect(ilmanIdentiteettiotsakkeita(new Headers({ cookie: "a=1" }))).toBeNull();
  });
});

describe("easyAuthTila: koetinpolku ja koetin", () => {
  it("tunnistaa vain sivuvaunun kirjautumispolun", () => {
    expect(onEasyAuthKoetinpolku("/.auth/login/aad")).toBe(true);
    expect(onEasyAuthKoetinpolku("/.auth/login/aad/callback")).toBe(true);
    expect(onEasyAuthKoetinpolku("/.auth/login/aadx")).toBe(false);
    expect(onEasyAuthKoetinpolku("/.auth/me")).toBe(false);
    expect(onEasyAuthKoetinpolku("/")).toBe(false);
  });

  it("pyytää koetinpolkua sovelluksen omasta osoitteesta seuraamatta uudelleenohjausta", async () => {
    let pyydetty: { url: string; redirect?: RequestRedirect } | undefined;
    const fetchFn = (async (url: string, init?: RequestInit) => {
      pyydetty = { url, redirect: init?.redirect };
      return new Response(null, { status: 302 });
    }) as typeof fetch;
    await koetaEasyAuth("app--rev.example.test", luoEasyAuthTila(), fetchFn);
    expect(pyydetty).toEqual({
      url: "https://app--rev.example.test/.auth/login/aad",
      redirect: "manual",
    });
  });

  it("sovelluksen merkkiotsake vastauksessa: Easy Auth puuttuu", async () => {
    const tila = luoEasyAuthTila();
    const tulos = await koetaEasyAuth(
      "app.example.test",
      tila,
      vastaavaFetch({ [EASY_AUTH_PUUTTUU_OTSAKE]: "1" }, 503),
    );
    expect(tulos).toBe("puuttuu");
    expect(tila.puuttuu()).toBe(true);
  });

  it("sivuvaunun vastaus (302 kirjautumiseen) ei muuta tilaa", async () => {
    const tila = luoEasyAuthTila();
    const fetchFn = vastaavaFetch({ location: "https://login.microsoftonline.com/x" });
    expect(await koetaEasyAuth("app.example.test", tila, fetchFn)).toBe("ei-sovellus");
    expect(tila.puuttuu()).toBe(false);
  });

  it("verkkovirhe ei muuta tilaa", async () => {
    const tila = luoEasyAuthTila();
    const fetchFn = (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch;
    expect(await koetaEasyAuth("app.example.test", tila, fetchFn)).toBe("virhe");
    expect(tila.puuttuu()).toBe(false);
  });
});
