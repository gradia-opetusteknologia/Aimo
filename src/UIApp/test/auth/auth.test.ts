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
  hasAppAccess,
  isAdmin,
} from "~/auth/authUtils";
import { getEntraIdentity } from "~/auth/serverAuth";
import { assertAdminAccess, assertUserAccess, serverFnPyyntoPortti } from "~/auth/serverFnAuth";

// Vartijat (`assertUserAccess`/`assertAdminAccess`) saavat `Request`:n parametrina
// ja nojaavat `authUtils`/`serverAuth`-toteutukseen; `getRequest`:iä ei kutsuta.

/** Rakentaa base64-koodatun `x-ms-client-principal`-otsakkeen claimeista. */
function principalHeader(opts: { oid?: string; name?: string; roles?: string[] }): string {
  const claims: Array<{ typ: string; val: string }> = [];
  if (opts.oid) claims.push({ typ: "oid", val: opts.oid });
  if (opts.name) claims.push({ typ: "name", val: opts.name });
  if (opts.roles && opts.roles.length > 0) {
    claims.push({ typ: "roles", val: opts.roles.join(",") });
  }
  const json = JSON.stringify({ auth_typ: "aad", claims });
  return Buffer.from(json, "utf-8").toString("base64");
}

function request(headers: Record<string, string> = {}): Request {
  return new Request("https://aimo.test/_serverFn/x", { headers });
}

function withPrincipal(opts: { oid?: string; name?: string; roles?: string[] }): Request {
  return request({ "x-ms-client-principal": principalHeader(opts) });
}

/** Suorittaa `fn`:n ja palauttaa sen heittämän `Response`:n (tai kaataa testin). */
function caughtResponse(fn: () => unknown): Response {
  try {
    fn();
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
  throw new Error("Odotettiin heitettyä Response-oliota, mutta mitään ei heitetty");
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
  // Simuloi Azure Container Apps: mock-auth pois käytöstä, jolloin identiteetti
  // ja roolit luetaan VAIN Easy Auth -otsakkeista (fail-closed).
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

describe("authUtils: identiteetti ja roolit Easy Auth -otsakkeista", () => {
  it("lukee EntraOid:n ja UPN:n principal-otsakkeen claimeista", () => {
    const req = withPrincipal({ oid: "oid-123", name: "user@example.test", roles: ["User"] });
    expect(GetAzureUserOid(req)).toBe("oid-123");
    expect(GetAzureUsername(req)).toBe("user@example.test");
  });

  it("suosii suoria x-ms-client-principal-id/-name -otsakkeita", () => {
    const req = request({
      "x-ms-client-principal-id": "direct-oid",
      "x-ms-client-principal-name": "direct@example.test",
    });
    expect(GetAzureUserOid(req)).toBe("direct-oid");
    expect(GetAzureUsername(req)).toBe("direct@example.test");
  });

  it("jäsentää pilkulla erotetut roolit ja poistaa duplikaatit", () => {
    const req = withPrincipal({ oid: "o", roles: ["User", "Admin", "User"] });
    expect([...GetAzureUserRoles(req)].sort()).toEqual(["Admin", "User"]);
  });

  it("isAdmin on tosi vain Admin-roolilla", () => {
    expect(isAdmin(withPrincipal({ oid: "o", roles: ["Admin"] }))).toBe(true);
    expect(isAdmin(withPrincipal({ oid: "o", roles: ["User"] }))).toBe(false);
  });

  it("hasAppAccess on tosi User- tai Admin-roolilla, muuten epätosi", () => {
    expect(hasAppAccess(withPrincipal({ oid: "o", roles: ["User"] }))).toBe(true);
    expect(hasAppAccess(withPrincipal({ oid: "o", roles: ["Admin"] }))).toBe(true);
    expect(hasAppAccess(withPrincipal({ oid: "o", roles: [] }))).toBe(false);
    expect(hasAppAccess(withPrincipal({ oid: "o", roles: ["Muu"] }))).toBe(false);
  });

  it("kunnioittaa AIMO_ADMIN_ROLE/AIMO_USER_ROLE -konfiguraatiota", () => {
    process.env.AIMO_ADMIN_ROLE = "XAdmin";
    process.env.AIMO_USER_ROLE = "XUser";
    expect(isAdmin(withPrincipal({ oid: "o", roles: ["XAdmin"] }))).toBe(true);
    expect(isAdmin(withPrincipal({ oid: "o", roles: ["Admin"] }))).toBe(false);
    expect(hasAppAccess(withPrincipal({ oid: "o", roles: ["XUser"] }))).toBe(true);
  });

  it("ilman Easy Auth -otsaketta (Container Apps) ei identiteettiä eikä rooleja", () => {
    const req = request();
    expect(GetAzureUserOid(req)).toBeNull();
    expect(GetAzureUserRoles(req)).toEqual([]);
    expect(getEntraIdentity(req)).toBeNull();
  });
});

describe("serverFnAuth: assertUserAccess", () => {
  it("heittää 401 kun identiteetti puuttuu", () => {
    expect(caughtResponse(() => assertUserAccess(request())).status).toBe(401);
  });

  it("heittää 403 kun tunnistautuneella ei ole sovellusroolia", () => {
    const res = caughtResponse(() => assertUserAccess(withPrincipal({ oid: "o", roles: [] })));
    expect(res.status).toBe(403);
  });

  it("palauttaa identiteetin User-roolilla", () => {
    const id = assertUserAccess(withPrincipal({ oid: "oid-1", name: "u@e.test", roles: ["User"] }));
    expect(id).toEqual({ oid: "oid-1", upn: "u@e.test" });
  });

  it("sallii myös Admin-roolin tavalliseen pääsyyn", () => {
    const id = assertUserAccess(withPrincipal({ oid: "oid-2", roles: ["Admin"] }));
    expect(id.oid).toBe("oid-2");
  });
});

describe("serverFnAuth: assertAdminAccess", () => {
  it("heittää 401 kun identiteetti puuttuu", () => {
    expect(caughtResponse(() => assertAdminAccess(request())).status).toBe(401);
  });

  it("heittää 403 kun käyttäjällä on vain User-rooli", () => {
    const res = caughtResponse(() =>
      assertAdminAccess(withPrincipal({ oid: "o", roles: ["User"] })),
    );
    expect(res.status).toBe(403);
  });

  it("palauttaa identiteetin Admin-roolilla", () => {
    const id = assertAdminAccess(withPrincipal({ oid: "admin-1", roles: ["Admin"] }));
    expect(id.oid).toBe("admin-1");
  });
});

describe("serverFnAuth: serverFnPyyntoPortti", () => {
  const TUNNISTE = Buffer.from(
    JSON.stringify({ file: "/app/api/istunnot.ts", export: "haeIstuntoFn_createServerFn_handler" }),
  ).toString("base64url");

  function fnRequest(
    opts: { tunniste?: string; query?: string; init?: RequestInit; kirjautunut?: boolean } = {},
  ): Request {
    const headers = new Headers(opts.init?.headers);
    if (opts.kirjautunut !== false) {
      headers.set("x-ms-client-principal", principalHeader({ oid: "oid-1", roles: ["User"] }));
    }
    const url = `https://aimo.test/_serverFn/${opts.tunniste ?? TUNNISTE}${opts.query ?? ""}`;
    return new Request(url, { ...opts.init, headers });
  }

  async function caughtAsync(fn: () => Promise<unknown>): Promise<Response> {
    try {
      await fn();
    } catch (e) {
      if (e instanceof Response) return e;
      throw e;
    }
    throw new Error("Odotettiin heitettyä Response-oliota, mutta mitään ei heitetty");
  }

  let nextKutsuttu: boolean;
  const okNext = async () => {
    nextKutsuttu = true;
    return "ok";
  };
  const heittavaNext = (virhe: unknown) => async () => {
    nextKutsuttu = true;
    throw virhe;
  };

  beforeEach(() => {
    nextKutsuttu = false;
  });

  it("401 ilman identiteettiä ennen purkua, vaikka kutsu olisi purkukelvoton", async () => {
    const res = await caughtAsync(() =>
      serverFnPyyntoPortti(fnRequest({ tunniste: "roskaa", kirjautunut: false }), okNext),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(nextKutsuttu).toBe(false);
  });

  it("400 purkukelvottomalle tunnisteelle", async () => {
    const res = await caughtAsync(() =>
      serverFnPyyntoPortti(fnRequest({ tunniste: "roskaa" }), okNext),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Bad Request" });
    expect(nextKutsuttu).toBe(false);
  });

  it("400 GET-kutsulle, jonka payload ei ole JSONia", async () => {
    const res = await caughtAsync(() =>
      serverFnPyyntoPortti(fnRequest({ query: "?payload=%7Bx" }), okNext),
    );
    expect(res.status).toBe(400);
    expect(nextKutsuttu).toBe(false);
  });

  it("400 POST-kutsulle, jonka JSON-runko on rikki", async () => {
    const init = { method: "POST", body: "{x", headers: { "content-type": "application/json" } };
    const res = await caughtAsync(() => serverFnPyyntoPortti(fnRequest({ init }), okNext));
    expect(res.status).toBe(400);
    expect(nextKutsuttu).toBe(false);
  });

  it("päästää kirjautuneen kelvollisen kutsun läpi ja jättää rungon Startin luettavaksi", async () => {
    const init = {
      method: "POST",
      body: '{"t":1}',
      headers: { "content-type": "application/json" },
    };
    const req = fnRequest({ init });
    const tulos = await serverFnPyyntoPortti(req, async () => req.json());
    expect(tulos).toEqual({ t: 1 });
  });

  it("päästää paikallisen mock-identiteetin läpi (kehitys)", async () => {
    delete process.env.CONTAINER_APP_NAME;
    process.env.NODE_ENV = "development";
    expect(await serverFnPyyntoPortti(fnRequest({ kirjautunut: false }), okNext)).toBe("ok");
  });

  it("400, kun Start ei tunne funktiota", async () => {
    const virhe = new Error(`Server function info not found for ${TUNNISTE}`);
    const res = await caughtAsync(() => serverFnPyyntoPortti(fnRequest(), heittavaNext(virhe)));
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain(TUNNISTE);
  });

  it("välittää funktion middlewaren heittämän Responsen sellaisenaan (esim. 403)", async () => {
    const kielto = new Response("Forbidden", { status: 403 });
    const res = await caughtAsync(() => serverFnPyyntoPortti(fnRequest(), heittavaNext(kielto)));
    expect(res).toBe(kielto);
  });

  it("muu Startin virhe on geneerinen 500 ilman virheviestiä", async () => {
    const virhe = new Error(`Server function module not resolved for ${TUNNISTE}`);
    const res = await caughtAsync(() => serverFnPyyntoPortti(fnRequest(), heittavaNext(virhe)));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal Server Error" });
  });
});
