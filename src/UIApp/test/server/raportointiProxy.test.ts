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
import { proxyRaportointi } from "../../server/raportointiProxy.server";

type FetchCall = { url: string; init?: RequestInit };
const originalFetch = globalThis.fetch;
let fetchCalls: FetchCall[];
let fetchImpl: (url: string, init?: RequestInit) => Promise<Response>;

const UNAUTHORIZED = JSON.stringify({ error: "Unauthorized" });

function pyynto(headers: Record<string, string> = {}, polku = "/api/raportointi/openapi.json") {
  return new Request(`https://aimo.test${polku}`, { headers });
}

beforeEach(() => {
  process.env.PROCESSING_APP_URL = "https://proc.test";
  fetchCalls = [];
  fetchImpl = async () => new Response("{}", { status: 200 });
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({ url: String(input), init });
    return fetchImpl(String(input), init);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.PROCESSING_APP_URL;
});

describe("proxyRaportointi", () => {
  it("palauttaa upstream-401:n selaimelle eikä ohjaa kirjautumiseen", async () => {
    fetchImpl = async () =>
      new Response(UNAUTHORIZED, {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    const res = await proxyRaportointi(
      pyynto({ Accept: "text/html,application/xhtml+xml" }),
      "/api/external/openapi.json",
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.text()).toBe(UNAUTHORIZED);
  });

  it("palauttaa upstream-401:n API-clientille", async () => {
    fetchImpl = async () =>
      new Response(UNAUTHORIZED, {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    const res = await proxyRaportointi(pyynto(), "/api/external/openapi.json");
    expect(res.status).toBe(401);
    expect(await res.text()).toBe(UNAUTHORIZED);
  });

  it("välittää avainotsakkeet ja query-osan upstreamiin", async () => {
    const res = await proxyRaportointi(
      pyynto(
        { Authorization: "Bearer aimo_rk_x", "X-API-Key": "aimo_rk_y", Cookie: "ei=vality" },
        "/api/raportointi/statistiikat/yhteenveto/1?alku=2026-01-01",
      ),
      "/api/external/statistiikat/yhteenveto/1",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchCalls[0]?.url).toBe(
      "https://proc.test/api/external/statistiikat/yhteenveto/1?alku=2026-01-01",
    );
    const headers = new Headers(fetchCalls[0]?.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer aimo_rk_x");
    expect(headers.get("x-api-key")).toBe("aimo_rk_y");
    expect(headers.get("cookie")).toBeNull();
  });

  it("palauttaa 502, kun upstream ei vastaa", async () => {
    fetchImpl = async () => {
      throw new Error("ECONNREFUSED");
    };
    const res = await proxyRaportointi(pyynto(), "/api/external/openapi.json");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Service unavailable" });
  });
});
