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
  ANON_FALLBACK_OID,
  ANON_OID_COOKIE,
  ANON_UPN,
  anonAccessAllowed,
  anonCookieHeader,
  logAnonIdentityCreated,
  newAnonOid,
  readAnonOid,
  warnAnonAccess,
} from "~/auth/anonAccess";
import {
  GetAzureUsername,
  GetAzureUserOid,
  GetAzureUserRoles,
  hasAppAccess,
  isAdmin,
} from "~/auth/authUtils";
import { getEntraIdentity } from "~/auth/serverAuth";

const ANON_OID = "11111111-2222-3333-4444-555555555555";

function req(headers: Record<string, string> = {}): Request {
  return new Request("https://aimo.test/_serverFn/x", { headers });
}

function reqWithCookie(cookie: string): Request {
  return req({ cookie });
}

/** base64-koodattu `x-ms-client-principal` annetuista claimeista. */
function principal(claims: Array<{ typ: string; val: string }>): string {
  return Buffer.from(JSON.stringify({ auth_typ: "aad", claims }), "utf-8").toString("base64");
}

const ENV_KEYS = [
  "AIMO_AUTH_AZURE_ANON_ACCESS",
  "CONTAINER_APP_NAME",
  "AIMO_ALLOW_MOCK_AUTH",
  "AIMO_SIMULATED_ROLES",
  "AIMO_SIMULATED_ENTRA_OID",
  "AIMO_SIMULATED_ENTRA_UPN",
  "AIMO_ADMIN_ROLE",
  "AIMO_USER_ROLE",
  "NODE_ENV",
] as const;

let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  // Vastaa Azure test -ympäristöä: Container Apps + tuotantobuild + lippu päällä.
  process.env.CONTAINER_APP_NAME = "ostubot-uiapp-test";
  process.env.NODE_ENV = "production";
  process.env.AIMO_AUTH_AZURE_ANON_ACCESS = "true";
  delete process.env.AIMO_ALLOW_MOCK_AUTH;
  delete process.env.AIMO_SIMULATED_ROLES;
  delete process.env.AIMO_SIMULATED_ENTRA_OID;
  delete process.env.AIMO_SIMULATED_ENTRA_UPN;
  delete process.env.AIMO_ADMIN_ROLE;
  delete process.env.AIMO_USER_ROLE;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("anonAccess: lipun tunnistus", () => {
  it("on päällä vain kun arvo on täsmälleen true", () => {
    expect(anonAccessAllowed()).toBe(true);
    process.env.AIMO_AUTH_AZURE_ANON_ACCESS = " TRUE ";
    expect(anonAccessAllowed()).toBe(true);
    process.env.AIMO_AUTH_AZURE_ANON_ACCESS = "1";
    expect(anonAccessAllowed()).toBe(false);
    process.env.AIMO_AUTH_AZURE_ANON_ACCESS = "false";
    expect(anonAccessAllowed()).toBe(false);
    delete process.env.AIMO_AUTH_AZURE_ANON_ACCESS;
    expect(anonAccessAllowed()).toBe(false);
  });

  it("ei kelpaa tuotantosovelluksessa (-prod-turvalukko)", () => {
    process.env.CONTAINER_APP_NAME = "ostubot-uiapp-prod";
    expect(anonAccessAllowed()).toBe(false);
  });
});

describe("anonAccess: evästeen luku ja kirjoitus", () => {
  it("lukee kelvollisen UUID:n evästeestä", () => {
    expect(readAnonOid(reqWithCookie(`${ANON_OID_COOKIE}=${ANON_OID}`))).toBe(ANON_OID);
  });

  it("löytää evästeen muiden evästeiden joukosta", () => {
    const cookie = `locale=fi; ${ANON_OID_COOKIE}=${ANON_OID}; other=1`;
    expect(readAnonOid(reqWithCookie(cookie))).toBe(ANON_OID);
  });

  it("palauttaa null, kun evästettä ei ole", () => {
    expect(readAnonOid(req())).toBeNull();
    expect(readAnonOid(reqWithCookie("locale=fi"))).toBeNull();
  });

  it("hylkää arvon, joka ei ole UUID (ei injektiota)", () => {
    expect(readAnonOid(reqWithCookie(`${ANON_OID_COOKIE}=../../etc/passwd`))).toBeNull();
    expect(readAnonOid(reqWithCookie(`${ANON_OID_COOKIE}=`))).toBeNull();
  });

  it("newAnonOid tuottaa evästeeseen kelpaavan arvon", () => {
    const oid = newAnonOid();
    expect(readAnonOid(reqWithCookie(`${ANON_OID_COOKIE}=${oid}`))).toBe(oid);
  });

  it("Secure asetetaan vain HTTPS-pyynnölle", () => {
    expect(anonCookieHeader(ANON_OID, true)).toContain("; Secure");
    expect(anonCookieHeader(ANON_OID, false)).not.toContain("Secure");
    expect(anonCookieHeader(ANON_OID, true)).toContain("HttpOnly");
  });
});

describe("anonAccess: identiteetti ja roolit Container Apps -alustalla", () => {
  it("identiteetti tulee evästeestä ja rooli on pelkkä User", () => {
    const r = reqWithCookie(`${ANON_OID_COOKIE}=${ANON_OID}`);
    expect(GetAzureUserOid(r)).toBe(ANON_OID);
    expect(GetAzureUsername(r)).toBe(ANON_UPN);
    expect(GetAzureUserRoles(r)).toEqual(["User"]);
    expect(isAdmin(r)).toBe(false);
    expect(hasAppAccess(r)).toBe(true);
    expect(getEntraIdentity(r)).toEqual({ oid: ANON_OID, upn: ANON_UPN });
  });

  it("ilman evästettä käytetään kiinteää vara-OID:ta", () => {
    expect(GetAzureUserOid(req())).toBe(ANON_FALLBACK_OID);
  });

  it("kelvoton eväste johtaa vara-OID:hin", () => {
    expect(GetAzureUserOid(reqWithCookie(`${ANON_OID_COOKIE}=roska`))).toBe(ANON_FALLBACK_OID);
  });

  it("AIMO_SIMULATED_ROLES ei voi antaa Admin-roolia", () => {
    process.env.AIMO_SIMULATED_ROLES = "Admin";
    const r = reqWithCookie(`${ANON_OID_COOKIE}=${ANON_OID}`);
    expect(GetAzureUserRoles(r)).toEqual(["User"]);
    expect(isAdmin(r)).toBe(false);
  });

  it("AIMO_ALLOW_MOCK_AUTH ei voi antaa Admin-roolia", () => {
    process.env.AIMO_ALLOW_MOCK_AUTH = "true";
    expect(isAdmin(req())).toBe(false);
  });

  it("noudattaa konfiguroitua User-roolin nimeä", () => {
    process.env.AIMO_USER_ROLE = "UserX";
    const r = req();
    expect(GetAzureUserRoles(r)).toEqual(["UserX"]);
    expect(hasAppAccess(r)).toBe(true);
  });

  it("oikea Easy Auth -otsake voittaa lipun", () => {
    const r = req({
      "x-ms-client-principal": principal([
        { typ: "oid", val: "oid-oikea" },
        { typ: "name", val: "kirjautunut@e.test" },
        { typ: "roles", val: "Admin" },
      ]),
      cookie: `${ANON_OID_COOKIE}=${ANON_OID}`,
    });
    expect(GetAzureUserOid(r)).toBe("oid-oikea");
    expect(GetAzureUsername(r)).toBe("kirjautunut@e.test");
    expect(GetAzureUserRoles(r)).toEqual(["Admin"]);
    expect(isAdmin(r)).toBe(true);
  });

  it("tuotantosovelluksessa lippu ei avaa mitään (fail-closed)", () => {
    process.env.CONTAINER_APP_NAME = "ostubot-uiapp-prod";
    const r = reqWithCookie(`${ANON_OID_COOKIE}=${ANON_OID}`);
    expect(GetAzureUserOid(r)).toBeNull();
    expect(GetAzureUsername(r)).toBeNull();
    expect(GetAzureUserRoles(r)).toEqual([]);
    expect(getEntraIdentity(r)).toBeNull();
  });

  it("ilman lippua Container Apps pysyy fail-closed", () => {
    delete process.env.AIMO_AUTH_AZURE_ANON_ACCESS;
    const r = reqWithCookie(`${ANON_OID_COOKIE}=${ANON_OID}`);
    expect(GetAzureUserOid(r)).toBeNull();
    expect(GetAzureUserRoles(r)).toEqual([]);
  });
});

describe("anonAccess: lokitus tekee avoimen ympäristön näkyväksi", () => {
  let warnings: string[];
  let errors: string[];
  let originalWarn: typeof console.warn;
  let originalError: typeof console.error;

  beforeEach(() => {
    warnings = [];
    errors = [];
    originalWarn = console.warn;
    originalError = console.error;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    };
  });

  afterEach(() => {
    console.warn = originalWarn;
    console.error = originalError;
  });

  it("käynnistyksen banneri kertoo lipun ja tuotantokiellon", () => {
    warnAnonAccess();
    expect(warnings).toHaveLength(1);
    expect(errors).toHaveLength(0);
    const banner = warnings[0];
    expect(banner).toContain("AIMO_AUTH_AZURE_ANON_ACCESS=true");
    expect(banner).toContain("AUTENTIKAATIO OHITETTU");
    expect(banner).toContain("EI TUOTANTOKÄYTTÖÖN");
    expect(banner).toContain("ostubot-uiapp-test");
  });

  it("ilman lippua ei tulosteta mitään", () => {
    delete process.env.AIMO_AUTH_AZURE_ANON_ACCESS;
    warnAnonAccess();
    expect(warnings).toHaveLength(0);
    expect(errors).toHaveLength(0);
  });

  it("tuotantosovelluksessa hylkäys kirjataan virheenä", () => {
    process.env.CONTAINER_APP_NAME = "ostubot-uiapp-prod";
    warnAnonAccess();
    expect(warnings).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("TUOTANTOSOVELLUKSEEN");
    expect(errors[0]).toContain("HYLÄTTY");
  });

  it("identiteetin luonti lokitetaan ilman koko tunnistetta", () => {
    logAnonIdentityCreated(ANON_OID);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(ANON_OID.slice(0, 8));
    expect(warnings[0]).not.toContain(ANON_OID);
    expect(warnings[0]).toContain("EI TUOTANTOKÄYTTÖÖN");
  });
});
