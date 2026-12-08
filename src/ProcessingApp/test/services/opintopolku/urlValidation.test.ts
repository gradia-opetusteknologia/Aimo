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
import { validoiJaNormalisoiJakolinkki } from "../../../app/services/opintopolku/urlValidation";

describe("validoiJaNormalisoiJakolinkki", () => {
  it("hyväksyy /koski/opinnot/<id> ja normalisoi /koski/api/opinnot/<id>", () => {
    const r = validoiJaNormalisoiJakolinkki("https://opintopolku.fi/koski/opinnot/abc-123");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.apiUrl).toBe("https://opintopolku.fi/koski/api/opinnot/abc-123");
      expect(r.id).toBe("abc-123");
      expect(r.host).toBe("opintopolku.fi");
    }
  });

  it("hyväksyy jo api-muotoisen linkin sellaisenaan", () => {
    const r = validoiJaNormalisoiJakolinkki("https://opintopolku.fi/koski/api/opinnot/XYZ_9");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.apiUrl).toBe("https://opintopolku.fi/koski/api/opinnot/XYZ_9");
  });

  it("hyväksyy testiopintopolku.fi-hostin", () => {
    const r = validoiJaNormalisoiJakolinkki("https://testiopintopolku.fi/koski/opinnot/t1");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.apiUrl).toBe("https://testiopintopolku.fi/koski/api/opinnot/t1");
  });

  it("ympäröivät välilyönnit poistetaan", () => {
    const r = validoiJaNormalisoiJakolinkki("  https://opintopolku.fi/koski/opinnot/a1  ");
    expect(r.ok).toBe(true);
  });

  it.each([
    ["tyhjä", ""],
    ["ei-url", "abc"],
    ["http (ei https)", "http://opintopolku.fi/koski/opinnot/a1"],
    ["väärä host", "https://example.com/koski/opinnot/a1"],
    ["väärä polku", "https://opintopolku.fi/koski/jotain/a1"],
    ["puuttuva tunniste", "https://opintopolku.fi/koski/opinnot/"],
    ["query-osa", "https://opintopolku.fi/koski/opinnot/a1?x=1"],
    ["ylimääräinen segmentti", "https://opintopolku.fi/koski/opinnot/a1/extra"],
    ["epäkelpo merkki tunnisteessa", "https://opintopolku.fi/koski/opinnot/a1$%"],
  ])("hylkää: %s", (_nimi, input) => {
    expect(validoiJaNormalisoiJakolinkki(input).ok).toBe(false);
  });
});

/**
 * Tietoturva: klassiset URL-validoinnin ohitusvektorit. Nämä lukitsevat sen,
 * ettei tuleva refaktorointi (esim. raakasyötteen läpäisy uudelleenrakennuksen
 * sijaan) hiljaa palauta SSRF/phishing-reikää. Lähtevä pyyntö menee aina vain
 * allowlistatulle hostille, ja host/portti/userinfo torjutaan eksplisiittisesti.
 */
describe("validoiJaNormalisoiJakolinkki — tietoturva (SSRF / host-ohitus)", () => {
  it.each([
    // Credential-`@`-ohitus: oikea host on aina @-merkin jälkeen.
    ["userinfo osoittaa pois sallitusta", "https://opintopolku.fi@evil.com/koski/opinnot/a1"],
    ["userinfo sallitun hostin edessä", "https://evil.com@opintopolku.fi/koski/opinnot/a1"],
    ["userinfo + salasana", "https://user:pass@opintopolku.fi/koski/opinnot/a1"],
    // Alidomain / suffiksi-host: vain tarkka täsmäys sallitaan.
    ["alidomain", "https://sub.opintopolku.fi/koski/opinnot/a1"],
    ["suffiksi-host", "https://opintopolku.fi.evil.com/koski/opinnot/a1"],
    ["host sisältää sallitun nimen", "https://notopintopolku.fi/koski/opinnot/a1"],
    ["trailing dot FQDN", "https://opintopolku.fi./koski/opinnot/a1"],
    // Portti.
    ["poikkeava portti", "https://opintopolku.fi:8443/koski/opinnot/a1"],
    // Enkoodattu polkutraversal / kauttaviiva tunnisteessa.
    ["enkoodattu .. (segmentti romahtaa)", "https://opintopolku.fi/koski/opinnot/%2e%2e"],
    ["kirjaimellinen .. ", "https://opintopolku.fi/koski/opinnot/.."],
    ["enkoodattu kauttaviiva", "https://opintopolku.fi/koski/opinnot/%2f%2f"],
    ["null-tavu tunnisteessa", "https://opintopolku.fi/koski/opinnot/a%00"],
    // Ei-https-skeemat.
    ["file-skeema", "file:///etc/passwd"],
    ["javascript-skeema", "javascript:alert(1)"],
    ["data-skeema", "data:text/html,<h1>x</h1>"],
    ["ftp-skeema", "ftp://opintopolku.fi/koski/opinnot/a1"],
    ["skeematon (protocol-relative)", "//opintopolku.fi/koski/opinnot/a1"],
  ])("torjuu: %s", (_nimi, input) => {
    expect(validoiJaNormalisoiJakolinkki(input).ok).toBe(false);
  });

  it("hostin kirjainkoko normalisoidaan (hyväksytään)", () => {
    const r = validoiJaNormalisoiJakolinkki("https://OPINTOPOLKU.FI/koski/opinnot/a1");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.host).toBe("opintopolku.fi");
      expect(r.apiUrl).toBe("https://opintopolku.fi/koski/api/opinnot/a1");
    }
  });

  it("lähtevä apiUrl rakennetaan vain validoiduista paloista (ei raakasyötteestä)", () => {
    // Vaikka syötteessä olisi api-polku ja eri kirjainkoko, tulos on kanoninen.
    const r = validoiJaNormalisoiJakolinkki("https://opintopolku.fi/koski/api/opinnot/Abc_1-2");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.apiUrl).toBe("https://opintopolku.fi/koski/api/opinnot/Abc_1-2");
  });
});
