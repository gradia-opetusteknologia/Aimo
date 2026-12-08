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

import { describe, expect, it } from "vitest";
import {
  bodyLimitForUrl,
  decodeServerFnDescriptor,
  describeServerFn,
  encodeServerFnId,
  MAX_BODY_BYTES,
  MAX_SESSION_BODY_BYTES,
  MAX_THEME_BODY_BYTES,
  onJson,
  onPurettavaServerFnPyynto,
  onTunnisteetonServerFnPolku,
  type ServerFnDescriptor,
  serverFnBodyLimit,
} from "../../server/serverFnDescriptor";

/**
 * Koodaa deskriptorin samalla tavalla kuin TanStack Start tuottaa
 * `/_serverFn/<base64url>`-polun: JSON → base64 → base64url (`+`→`-`, `/`→`_`).
 */
function encoded(desc: ServerFnDescriptor): string {
  return Buffer.from(JSON.stringify(desc), "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function serverFnPath(desc: ServerFnDescriptor, suffix = ""): string {
  return `/_serverFn/${encoded(desc)}${suffix}`;
}

describe("serverFnDescriptor: decodeServerFnDescriptor", () => {
  it("palauttaa null, kun polku ei ole server-funktiokutsu", () => {
    expect(decodeServerFnDescriptor("/api/tutkinnot")).toBeNull();
    expect(decodeServerFnDescriptor("/health")).toBeNull();
  });

  it("palauttaa null tyhjälle deskriptorille", () => {
    expect(decodeServerFnDescriptor("/_serverFn/")).toBeNull();
  });

  it("palauttaa null vioittuneelle base64/JSON-syötteelle (ei heitä)", () => {
    expect(decodeServerFnDescriptor("/_serverFn/!!!ei-validia$$$")).toBeNull();
    // Validi base64 mutta ei JSONia.
    const notJson = Buffer.from("pelkkää tekstiä", "utf-8").toString("base64");
    expect(decodeServerFnDescriptor(`/_serverFn/${notJson}`)).toBeNull();
  });

  it("purkaa deskriptorin polusta", () => {
    const desc = { file: "/app/routes/admin/teema.tsx", export: "getThemeFn" };
    expect(decodeServerFnDescriptor(serverFnPath(desc))).toEqual(desc);
  });

  it("purkaa deskriptorin täydestä URL:sta ja pätkii query/hashin pois", () => {
    const desc = { file: "/app/routes/istunto.tsx", export: "saveIstuntoFn" };
    const url = `https://aimo.test${serverFnPath(desc, "?payload=abc#frag")}`;
    expect(decodeServerFnDescriptor(url)).toEqual(desc);
  });

  it("käsittelee base64url-merkit (- ja _) oikein round-tripissä", () => {
    // Pitkä, realistinen deskriptori tuottaa tyypillisesti +/-merkkejä base64:ssa.
    const desc = {
      file: "/app/routes/admin/teema.tsx?tsr-split=server-fn",
      export: "saveThemeAdminFn_createServerFn_handler",
    };
    const enc = encoded(desc);
    expect(decodeServerFnDescriptor(`/_serverFn/${enc}`)).toEqual(desc);
  });
});

describe("serverFnDescriptor: kutsun purettavuus", () => {
  const DESC = { file: "/app/api/istunnot.ts", export: "haeIstuntoFn_createServerFn_handler" };
  const URL_BASE = `https://aimo.test${serverFnPath(DESC)}`;

  function json(method: string, body: string, contentType = "application/json"): Request {
    return new Request(URL_BASE, { method, body, headers: { "content-type": contentType } });
  }

  it("onTunnisteetonServerFnPolku tunnistaa vain tyhjän tunnisteen", () => {
    expect(onTunnisteetonServerFnPolku("/_serverFn/")).toBe(true);
    expect(onTunnisteetonServerFnPolku("/_serverFn//x")).toBe(true);
    expect(onTunnisteetonServerFnPolku(serverFnPath(DESC))).toBe(false);
    expect(onTunnisteetonServerFnPolku("/_serverFn")).toBe(false);
    expect(onTunnisteetonServerFnPolku("/api/x")).toBe(false);
  });

  it("onJson", () => {
    expect(onJson('{"a":1}')).toBe(true);
    expect(onJson("null")).toBe(true);
    expect(onJson("{a")).toBe(false);
    expect(onJson("")).toBe(false);
  });

  it("hyväksyy kelvollisen GET-kutsun payloadilla ja ilman", async () => {
    expect(await onPurettavaServerFnPyynto(new Request(URL_BASE))).toBe(true);
    const payload = encodeURIComponent('{"t":10,"i":0}');
    expect(await onPurettavaServerFnPyynto(new Request(`${URL_BASE}?payload=${payload}`))).toBe(
      true,
    );
    expect(await onPurettavaServerFnPyynto(new Request(`${URL_BASE}?payload=`))).toBe(true);
  });

  it("hylkää tunnisteen, joka ei purkaudu { file, export } -deskriptoriksi", async () => {
    const pyynto = (tunniste: string) => new Request(`https://aimo.test/_serverFn/${tunniste}`);
    expect(await onPurettavaServerFnPyynto(pyynto("!!!roskaa"))).toBe(false);
    expect(await onPurettavaServerFnPyynto(pyynto(encoded({ file: "/app/x.ts" })))).toBe(false);
    const numero = Buffer.from("5").toString("base64url");
    expect(await onPurettavaServerFnPyynto(pyynto(numero))).toBe(false);
  });

  it("hylkää GET-kutsun, jonka payload ei ole JSONia", async () => {
    expect(await onPurettavaServerFnPyynto(new Request(`${URL_BASE}?payload=%7Bx`))).toBe(false);
  });

  it("tarkistaa POST-kutsun JSON-rungon ja jättää alkuperäisen rungon lukematta", async () => {
    expect(await onPurettavaServerFnPyynto(json("POST", "{x"))).toBe(false);
    expect(await onPurettavaServerFnPyynto(json("POST", ""))).toBe(false);
    const ok = json("POST", '{"t":1}');
    expect(await onPurettavaServerFnPyynto(ok)).toBe(true);
    expect(await ok.json()).toEqual({ t: 1 });
  });

  it("ei tulkitse muuta kuin JSON-runkoa, mutta hylkää GET-lomakkeen kuten Start", async () => {
    expect(await onPurettavaServerFnPyynto(json("POST", "{x", "text/plain"))).toBe(true);
    expect(
      await onPurettavaServerFnPyynto(json("POST", "a=1", "application/x-www-form-urlencoded")),
    ).toBe(true);
    const getLomake = new Request(URL_BASE, {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(await onPurettavaServerFnPyynto(getLomake)).toBe(false);
  });
});

describe("serverFnDescriptor: encodeServerFnId (tuotannon generateFunctionId)", () => {
  it("on decodeServerFnDescriptorin käänteisoperaatio (round-trip)", () => {
    const desc = {
      file: "/app/routes/admin/teema.tsx",
      export: "saveThemeAdminFn_createServerFn_handler",
    };
    expect(decodeServerFnDescriptor(`/_serverFn/${encodeServerFnId(desc)}`)).toEqual(desc);
  });

  it("tuottaa id:n, jonka kokoraja tunnistuu (teema → 4 MB, ei 16 KB:n oletusta)", () => {
    // Jäljittelee tuotannon `generateFunctionId`-optiota: file = `/${filename}`.
    const id = encodeServerFnId({
      file: "/app/routes/admin/teema.tsx",
      export: "saveThemeAdminFn_createServerFn_handler",
    });
    expect(serverFnBodyLimit(`/_serverFn/${id}`)).toBe(MAX_THEME_BODY_BYTES);
  });

  it("tuottaa vain URL-turvallisia base64url-merkkejä", () => {
    const id = encodeServerFnId({
      file: "/app/routes/admin/teema.tsx?tsr-split=server-fn",
      export: "saveThemeAdminFn_createServerFn_handler",
    });
    expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe("serverFnDescriptor: serverFnBodyLimit", () => {
  it("palauttaa null, kun URL ei ole server-funktiokutsu", () => {
    expect(serverFnBodyLimit("/api/tutkinnot")).toBeNull();
    expect(serverFnBodyLimit("https://aimo.test/health")).toBeNull();
  });

  it("sallii 4 MB teeman tallennukselle (saveThemeAdminFn)", () => {
    const url = serverFnPath({ export: "saveThemeAdminFn_createServerFn_handler" });
    expect(serverFnBodyLimit(url)).toBe(MAX_THEME_BODY_BYTES);
  });

  it("sallii 1 MB istunto-/haastattelurungoille", () => {
    for (const fn of ["saveIstuntoFn", "aloitaHaastatteluFn", "kayttajanViestiFn"]) {
      expect(serverFnBodyLimit(serverFnPath({ export: fn }))).toBe(MAX_SESSION_BODY_BYTES);
    }
  });

  it("sallii 1 MB profiilin tarkistukselle", () => {
    // Profiili sisältää Opintopolku-tuonnin jälkeen `ytoLahteet`-lähdedatan,
    // jolloin runko ylittää 16 KB:n oletuksen ja pyyntö kaatuisi 413:een.
    expect(serverFnBodyLimit(serverFnPath({ export: "tarkistaOpiskelijaFn" }))).toBe(
      MAX_SESSION_BODY_BYTES,
    );
  });

  it("käyttää oletusta (16 KB) muille server-funktioille", () => {
    expect(serverFnBodyLimit(serverFnPath({ export: "getTutkinnotFn" }))).toBe(MAX_BODY_BYTES);
  });

  it("käyttää turvallista oletusta (16 KB), kun deskriptori on vioittunut", () => {
    expect(serverFnBodyLimit("/_serverFn/!!!rikki")).toBe(MAX_BODY_BYTES);
    expect(serverFnBodyLimit("/_serverFn/")).toBe(MAX_BODY_BYTES);
  });
});

describe("serverFnDescriptor: bodyLimitForUrl", () => {
  it("soveltaa server-funktion kokorajaa", () => {
    expect(bodyLimitForUrl(serverFnPath({ export: "saveThemeAdminFn" }))).toBe(
      MAX_THEME_BODY_BYTES,
    );
    expect(bodyLimitForUrl(serverFnPath({ export: "kayttajanViestiFn" }))).toBe(
      MAX_SESSION_BODY_BYTES,
    );
  });

  it("säilyttää /api/*-substringien rajat (varmuuden vuoksi)", () => {
    expect(bodyLimitForUrl("/api/admin/teema")).toBe(MAX_THEME_BODY_BYTES);
    expect(bodyLimitForUrl("/api/istunto")).toBe(MAX_SESSION_BODY_BYTES);
    expect(bodyLimitForUrl("/api/aloitaHaastattelu")).toBe(MAX_SESSION_BODY_BYTES);
    expect(bodyLimitForUrl("/api/kayttajanViesti")).toBe(MAX_SESSION_BODY_BYTES);
    expect(bodyLimitForUrl("/api/tarkistaOpiskelija")).toBe(MAX_SESSION_BODY_BYTES);
  });

  it("käyttää oletusta (16 KB) tavallisille reiteille", () => {
    expect(bodyLimitForUrl("/health")).toBe(MAX_BODY_BYTES);
    expect(bodyLimitForUrl("/sitemap.xml")).toBe(MAX_BODY_BYTES);
  });
});

describe("serverFnDescriptor: describeServerFn", () => {
  it("palauttaa null, kun polku ei ala /_serverFn/-markkerilla", () => {
    expect(describeServerFn("/api/tutkinnot")).toBeNull();
    // Täysi URL ei ala markkerilla, joten lokitetaan raaka polku.
    expect(describeServerFn("https://aimo.test/_serverFn/abc")).toBeNull();
  });

  it("tuottaa ihmisluettavan leiman (tiedosto#funktio)", () => {
    const path = serverFnPath({
      file: "/app/routes/admin/teema.tsx",
      export: "getThemeFn_createServerFn_handler",
    });
    expect(describeServerFn(path)).toBe("admin/teema.tsx#getThemeFn");
  });

  it("pätkii tiedoston query-osan pois", () => {
    const path = serverFnPath({
      file: "/app/routes/istunto.tsx?tsr-split=server-fn",
      export: "saveIstuntoFn",
    });
    expect(describeServerFn(path)).toBe("istunto.tsx#saveIstuntoFn");
  });

  it("palauttaa null tyhjälle tai täysin tyhjälle deskriptorille", () => {
    expect(describeServerFn("/_serverFn/")).toBeNull();
    expect(describeServerFn(serverFnPath({}))).toBeNull();
  });
});
