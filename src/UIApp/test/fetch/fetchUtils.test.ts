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
import { invokeServerFn, processingAppFetch, redirectToLogin } from "~/api/fetchUtils";

// --- Globaalien (fetch/window) hallinta ilman runner-spesifejä mockkeja ------

type FetchCall = { url: string; init?: RequestInit };
const originalFetch = globalThis.fetch;
let fetchCalls: FetchCall[];
let fetchImpl: (url: string, init?: RequestInit) => Promise<Response>;

type FakeLocation = {
  pathname: string;
  search: string;
  hash: string;
  assign: (url: string) => void;
};
let assignCalls: string[];

function setWindow(pathname: string, search = "", hash = ""): void {
  assignCalls = [];
  const location: FakeLocation = {
    pathname,
    search,
    hash,
    assign: (url: string) => assignCalls.push(url),
  };
  (globalThis as { window?: unknown }).window = { location };
}

function clearWindow(): void {
  delete (globalThis as { window?: unknown }).window;
}

beforeEach(() => {
  fetchCalls = [];
  fetchImpl = async () => new Response("ok", { status: 200 });
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({ url: String(input), init });
    return fetchImpl(String(input), init);
  }) as typeof fetch;
  assignCalls = [];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearWindow();
  delete process.env.PROCESSING_APP_URL;
});

describe("processingAppFetch", () => {
  it("heittää, jos PROCESSING_APP_URL puuttuu", async () => {
    delete process.env.PROCESSING_APP_URL;
    await expect(processingAppFetch("/api/internal/x")).rejects.toThrow(/PROCESSING_APP_URL/);
  });

  it("rakentaa kohde-URL:n base-URL:sta ja polusta", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    const res = await processingAppFetch("/api/internal/tutkinnot");
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0]?.url).toBe("https://proc.test/api/internal/tutkinnot");
    expect(await res.text()).toBe("ok");
  });

  it("palauttaa ei-OK-vastauksen sellaisenaan mutaatiolle (ei toista POST:ia)", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    fetchImpl = async () => new Response("upstream down", { status: 502 });
    const res = await processingAppFetch("/api/internal/x", { method: "POST" });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(502);
    expect(fetchCalls).toHaveLength(1);
  });

  it("ei toista mutaatiota transientilla statuksella (POST 503)", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    fetchImpl = async () => new Response("", { status: 503 });
    const res = await processingAppFetch("/api/internal/x", { method: "POST" });
    expect(res.status).toBe(503);
    expect(fetchCalls).toHaveLength(1);
  });

  it("toistaa idempotentin GET:n transientilla statuksella ja palauttaa lopulta onnistuneen", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    let n = 0;
    fetchImpl = async () => {
      n += 1;
      return n === 1 ? new Response("", { status: 503 }) : new Response("ok", { status: 200 });
    };
    const res = await processingAppFetch("/api/internal/x");
    expect(res.status).toBe(200);
    expect(fetchCalls).toHaveLength(2);
  });

  it("toistaa idempotentin GET:n ohimenevästä verkkovirheestä ja palauttaa onnistuneen", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    let n = 0;
    fetchImpl = async () => {
      n += 1;
      if (n === 1) throw new Error("ECONNREFUSED");
      return new Response("ok", { status: 200 });
    };
    const res = await processingAppFetch("/api/internal/x");
    expect(res.status).toBe(200);
    expect(fetchCalls).toHaveLength(2);
  });

  it("välittää metodin ja rungon fetch-asetuksina", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    await processingAppFetch("/api/internal/x", { method: "POST", body: "payload" });
    expect(fetchCalls[0]?.init?.method).toBe("POST");
    expect(fetchCalls[0]?.init?.body).toBe("payload");
  });

  it("heittää edelleen, jos mutaation verkkokutsu epäonnistuu (POST, ei toistoa)", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    fetchImpl = async () => {
      throw new Error("ECONNREFUSED");
    };
    await expect(processingAppFetch("/api/internal/x", { method: "POST" })).rejects.toThrow(
      /ECONNREFUSED/,
    );
    expect(fetchCalls).toHaveLength(1);
  });

  it("yhdistää kutsujan abort-signaalin eikä riko paluuarvoa", async () => {
    process.env.PROCESSING_APP_URL = "https://proc.test";
    const controller = new AbortController();
    const res = await processingAppFetch("/api/internal/x", { signal: controller.signal });
    expect(res.status).toBe(200);
    expect(fetchCalls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });
});

// HUOM: `redirectToLogin` käyttää moduulitason loop-vahtia (`redirectingToLogin`),
// joka jää päälle ensimmäisen ohjauksen jälkeen. Testit on järjestetty niin, että
// vahdittomat tapaukset ajetaan ensin ja varsinainen ohjaus + uudelleenohjauksen
// esto viimeisenä (sama prosessi → jaettu moduulitila).
describe("invokeServerFn ja redirectToLogin", () => {
  it("redirectToLogin: ei tee mitään ilman selainikkunaa (SSR)", () => {
    clearWindow();
    expect(() => redirectToLogin()).not.toThrow();
  });

  it("redirectToLogin: ei ohjaa, jos ollaan jo /.auth-polulla", () => {
    setWindow("/.auth/login/aad");
    redirectToLogin();
    expect(assignCalls).toHaveLength(0);
  });

  it("invokeServerFn (SSR, ei window): ei lisää x-ostu-locale-otsaketta", async () => {
    clearWindow();
    let received: { data?: unknown; headers?: Headers } | null = null;
    const fn = async (opts: { data?: unknown; headers?: Headers }) => {
      received = opts;
      return new Response(null, { status: 200 });
    };
    await invokeServerFn(fn, { data: { a: 1 } });
    expect(received).not.toBeNull();
    expect((received as unknown as { headers: Headers }).headers.has("x-ostu-locale")).toBe(false);
  });

  it("invokeServerFn: välittää datan ja lisää x-ostu-locale-otsakkeen selaimessa", async () => {
    setWindow("/jokin/sivu");
    let received: { data?: unknown; headers?: Headers } | null = null;
    const fn = async (opts: { data?: unknown; headers?: Headers }) => {
      received = opts;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const res = await invokeServerFn(fn, { data: { kysely: "x" } });
    const opts = received as unknown as { data: unknown; headers: Headers };
    expect(opts.data).toEqual({ kysely: "x" });
    expect(opts.headers.get("x-ostu-locale")).toBe("fi");
    expect(res.status).toBe(200);
  });

  it("invokeServerFn: ohjaa kirjautumaan ja palauttaa 401:n, kun fn palauttaa 401", async () => {
    setWindow("/raportti", "?id=5");
    const fn = async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    const res = await invokeServerFn(fn);
    expect(res.status).toBe(401);
    expect(assignCalls).toHaveLength(1);
    expect(assignCalls[0]).toBe(
      `/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent("/raportti?id=5")}`,
    );
  });

  it("redirectToLogin: loop-vahti estää toistuvan ohjauksen", () => {
    // Edellinen testi on jo asettanut vahdin päälle → uusi kutsu on no-op.
    setWindow("/toinen/sivu");
    redirectToLogin();
    expect(assignCalls).toHaveLength(0);
  });
});
