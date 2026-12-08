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
  GetAzureUsername,
  GetAzureUserOid,
  GetAzureUserRoles,
  GetThreadId,
  getAdminRoleName,
  getAppRoleNames,
  getUserRoleName,
  hasEasyAuthHeader,
} from "~/auth/authUtils";
import { MOCK_ENTRA_OID, MOCK_ENTRA_UPN } from "~/auth/mockUser";
import { entraHeaders, getEntraIdentity } from "~/auth/serverAuth";

type Claim = { typ: string; val: string };

/** base64-koodattu `x-ms-client-principal` annetuista claimeista. */
function principal(claims: Claim[]): string {
  return Buffer.from(JSON.stringify({ auth_typ: "aad", claims }), "utf-8").toString("base64");
}

function req(headers: Record<string, string> = {}): Request {
  return new Request("https://aimo.test/_serverFn/x", { headers });
}

function reqPrincipal(claims: Claim[]): Request {
  return req({ "x-ms-client-principal": principal(claims) });
}

const ENV_KEYS = [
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
  // Oletus: Azure Container Apps + fail-closed (identiteetti vain otsakkeista).
  process.env.CONTAINER_APP_NAME = "unit-test";
  process.env.NODE_ENV = "test";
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

describe("serverAuth: getEntraIdentity / entraHeaders", () => {
  it("getEntraIdentity palauttaa oid + upn principal-claimeista", () => {
    const r = reqPrincipal([
      { typ: "oid", val: "oid-9" },
      { typ: "name", val: "u@e.test" },
    ]);
    expect(getEntraIdentity(r)).toEqual({ oid: "oid-9", upn: "u@e.test" });
  });

  it("getEntraIdentity palauttaa null, kun oid puuttuu (fail-closed)", () => {
    expect(getEntraIdentity(req())).toBeNull();
  });

  it("getEntraIdentity: upn on null, kun nimeä ei ole", () => {
    const id = getEntraIdentity(reqPrincipal([{ typ: "oid", val: "oid-1" }]));
    expect(id).toEqual({ oid: "oid-1", upn: null });
  });

  it("entraHeaders on tyhjä ilman identiteettiä", () => {
    expect(entraHeaders(req())).toEqual({});
  });

  it("entraHeaders sisältää vain x-entra-oid:n, kun upn puuttuu", () => {
    const headers = entraHeaders(reqPrincipal([{ typ: "oid", val: "oid-2" }]));
    expect(headers).toEqual({ "x-entra-oid": "oid-2" });
  });

  it("entraHeaders sisältää sekä oid:n että upn:n", () => {
    const headers = entraHeaders(
      reqPrincipal([
        { typ: "oid", val: "oid-3" },
        { typ: "name", val: "n@e.test" },
      ]),
    );
    expect(headers).toEqual({ "x-entra-oid": "oid-3", "x-entra-upn": "n@e.test" });
  });
});

describe("authUtils: robustius ja claim-tyypit (Container Apps, fail-closed)", () => {
  it("vioittunut principal-otsake ei kaada — ei identiteettiä eikä rooleja", () => {
    const r = req({ "x-ms-client-principal": "%%%-ei-validia-base64-json" });
    expect(GetAzureUserOid(r)).toBeNull();
    expect(GetAzureUserRoles(r)).toEqual([]);
    expect(getEntraIdentity(r)).toBeNull();
  });

  it("lukee oid:n SAML-objectidentifier-claimista", () => {
    const r = reqPrincipal([
      { typ: "http://schemas.microsoft.com/identity/claims/objectidentifier", val: "saml-oid" },
    ]);
    expect(GetAzureUserOid(r)).toBe("saml-oid");
  });

  it("lukee roolit SAML-role-URI-claimista", () => {
    const r = reqPrincipal([
      { typ: "oid", val: "o" },
      {
        typ: "http://schemas.microsoft.com/ws/2008/06/identity/claims/role",
        val: "Admin,User",
      },
    ]);
    expect([...GetAzureUserRoles(r)].sort()).toEqual(["Admin", "User"]);
  });

  it("hasEasyAuthHeader tunnistaa kaikki kolme otsaketta", () => {
    expect(hasEasyAuthHeader(req({ "x-ms-client-principal": "x" }))).toBe(true);
    expect(hasEasyAuthHeader(req({ "x-ms-client-principal-id": "x" }))).toBe(true);
    expect(hasEasyAuthHeader(req({ "x-ms-client-principal-name": "x" }))).toBe(true);
    expect(hasEasyAuthHeader(req())).toBe(false);
  });

  it("GetThreadId lukee x-thread-id:n tai palauttaa null", () => {
    expect(GetThreadId(req({ "x-thread-id": "  t-1  " }))).toBe("t-1");
    expect(GetThreadId(req())).toBeNull();
  });
});

describe("authUtils: roolinimien konfiguraatio", () => {
  it("oletukset ovat User ja Admin", () => {
    expect(getUserRoleName()).toBe("User");
    expect(getAdminRoleName()).toBe("Admin");
    expect(getAppRoleNames()).toEqual(["User", "Admin"]);
  });

  it("kunnioittaa AIMO_ADMIN_ROLE/AIMO_USER_ROLE-ympäristömuuttujia", () => {
    process.env.AIMO_ADMIN_ROLE = "XAdmin";
    process.env.AIMO_USER_ROLE = "XUser";
    expect(getAppRoleNames()).toEqual(["XUser", "XAdmin"]);
  });
});

describe("authUtils: paikallinen kehitys (ei Container Apps, mock sallittu)", () => {
  beforeEach(() => {
    delete process.env.CONTAINER_APP_NAME;
    process.env.NODE_ENV = "development";
  });

  it("ilman otsaketta palautetaan dev-oletusidentiteetti ja täydet roolit", () => {
    const r = req();
    expect(GetAzureUserOid(r)).toBe(MOCK_ENTRA_OID);
    expect(GetAzureUsername(r)).toBe(MOCK_ENTRA_UPN);
    expect([...GetAzureUserRoles(r)].sort()).toEqual(["Admin", "User"]);
  });

  it("AIMO_SIMULATED_ROLES ohittaa roolit (tyhjä = ei rooleja, testaa 403)", () => {
    process.env.AIMO_SIMULATED_ROLES = "User";
    expect(GetAzureUserRoles(req())).toEqual(["User"]);
    process.env.AIMO_SIMULATED_ROLES = "";
    expect(GetAzureUserRoles(req())).toEqual([]);
  });

  it("AIMO_SIMULATED_ENTRA_OID/UPN ohittavat dev-oletuksen", () => {
    process.env.AIMO_SIMULATED_ENTRA_OID = "sim-oid";
    process.env.AIMO_SIMULATED_ENTRA_UPN = "sim@e.test";
    expect(GetAzureUserOid(req())).toBe("sim-oid");
    expect(GetAzureUsername(req())).toBe("sim@e.test");
  });
});

describe("authUtils: tuotanto on fail-closed", () => {
  it("ilman otsaketta tuotannossa ei identiteettiä eikä rooleja", () => {
    delete process.env.CONTAINER_APP_NAME;
    process.env.NODE_ENV = "production";
    const r = req();
    expect(GetAzureUserOid(r)).toBeNull();
    expect(GetAzureUserRoles(r)).toEqual([]);
  });

  it("AIMO_ALLOW_MOCK_AUTH=true sallii mockin paikallisessa tuotantobuildissa (ei Container Apps)", () => {
    delete process.env.CONTAINER_APP_NAME;
    process.env.NODE_ENV = "production";
    process.env.AIMO_ALLOW_MOCK_AUTH = "true";
    expect(GetAzureUserOid(req())).toBe(MOCK_ENTRA_OID);
    expect([...GetAzureUserRoles(req())].sort()).toEqual(["Admin", "User"]);
  });

  it("AIMO_ALLOW_MOCK_AUTH=true EI salli mockia Container Apps -alustalla (ohitus estetty)", () => {
    process.env.CONTAINER_APP_NAME = "ca-app";
    process.env.NODE_ENV = "production";
    process.env.AIMO_ALLOW_MOCK_AUTH = "true";
    expect(GetAzureUserOid(req())).toBeNull();
    expect(GetAzureUserRoles(req())).toEqual([]);
  });
});
