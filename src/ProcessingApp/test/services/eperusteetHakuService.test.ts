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

/**
 * ePerusteet/TOTSU-katalogihaku ja voimassaolotilan
 * luokittelu (`eperusteetHakuService`). Pääkäyttäjän wizard-sivu 1 näyttää
 * oletuksena vain aktiiviset tutkinnot; checkbox tuo mukaan
 * vanhentuneet/poistuneet. Luokittelu perustuu katalogi-itemin `tila`-kenttään
 * (poistettu/luonnos) ja `voimassaoloLoppuu`-aikamerkkiin. Verkkokerros
 * testataan stubatulla `fetch`-kutsulla: tarkistetaan kyselyparametrit
 * (voimassaolosuodatus), vastauksen kartoitus ja virheluokitus.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  classifyTutkintoTila,
  haePerusteRaw,
  haeTotsuKatalogi,
  haeTotsuRaw,
  haeTutkintoKatalogi,
} from "../../app/services/eperusteetHakuService";

const NOW = 1_700_000_000_000;
const VUOSI_MS = 365 * 24 * 60 * 60 * 1000;

describe("classifyTutkintoTila", () => {
  it("luokittelee voimassaolevan perusteen aktiiviseksi (loppu puuttuu)", () => {
    expect(classifyTutkintoTila({}, NOW)).toBe("aktiivinen");
    expect(classifyTutkintoTila({ voimassaoloLoppuu: null }, NOW)).toBe("aktiivinen");
  });

  it("luokittelee tulevaisuuteen voimassa olevan aktiiviseksi", () => {
    expect(classifyTutkintoTila({ voimassaoloLoppuu: NOW + VUOSI_MS }, NOW)).toBe("aktiivinen");
  });

  it("luokittelee menneisyydessä päättyneen vanhentuneeksi", () => {
    expect(classifyTutkintoTila({ voimassaoloLoppuu: NOW - VUOSI_MS }, NOW)).toBe("vanhentunut");
    // Tasan now on jo mennyttä (< now ei täyty → aktiivinen vasta now+1).
    expect(classifyTutkintoTila({ voimassaoloLoppuu: NOW - 1 }, NOW)).toBe("vanhentunut");
  });

  it("luokittelee 'poistettu'/'luonnos' -tilan poistuneeksi voimassaolosta riippumatta", () => {
    expect(classifyTutkintoTila({ tila: "poistettu" }, NOW)).toBe("poistunut");
    expect(classifyTutkintoTila({ tila: "POISTETTU" }, NOW)).toBe("poistunut");
    expect(classifyTutkintoTila({ tila: "luonnos" }, NOW)).toBe("poistunut");
    // Poistettu voittaa voimassaolon vaikka loppu olisi tulevaisuudessa.
    expect(
      classifyTutkintoTila({ tila: "poistettu", voimassaoloLoppuu: NOW + VUOSI_MS }, NOW),
    ).toBe("poistunut");
  });

  it("'valmis'-tila voimassa olevana → aktiivinen", () => {
    expect(classifyTutkintoTila({ tila: "valmis", voimassaoloLoppuu: NOW + VUOSI_MS }, NOW)).toBe(
      "aktiivinen",
    );
  });

  it("on defensiivinen virheellisille loppu-arvoille", () => {
    expect(classifyTutkintoTila({ voimassaoloLoppuu: "2020-01-01" }, NOW)).toBe("aktiivinen");
    expect(classifyTutkintoTila({ voimassaoloLoppuu: undefined }, NOW)).toBe("aktiivinen");
    expect(classifyTutkintoTila(null, NOW)).toBe("aktiivinen");
  });
});

// ---------------------------------------------------------------------------
// Verkkokerroksen testit: stubattu fetch + ympäristömuuttujat.
// ---------------------------------------------------------------------------

const EPERUSTEET_URL = "https://eperusteet.test/";
const TOTSU_URL = "https://totsu.test";

const realFetch = globalThis.fetch;
let lastUrl: string | null;

/** Asenna fetch-stub joka tallentaa pyydetyn URL:n ja palauttaa annetun rungon. */
function stubFetch(body: unknown, init: { status?: number; rawText?: string } = {}): void {
  lastUrl = null;
  globalThis.fetch = (async (url: unknown) => {
    lastUrl = String(url);
    const text = init.rawText ?? JSON.stringify(body);
    return new Response(text, {
      status: init.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

function lastParams(): URLSearchParams {
  if (!lastUrl) throw new Error("fetch ei saanut URL:ää");
  return new URL(lastUrl).searchParams;
}

describe("haeTutkintoKatalogi — kyselyparametrit ja kartoitus", () => {
  const realEnv = process.env.EPERUSTEET_API_URL;
  beforeEach(() => {
    process.env.EPERUSTEET_API_URL = EPERUSTEET_URL;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realEnv === undefined) delete process.env.EPERUSTEET_API_URL;
    else process.env.EPERUSTEET_API_URL = realEnv;
  });

  it("oletuksena hakee vain aktiiviset/tulevat (siirtyma=false, poistunut=false)", async () => {
    stubFetch({ data: [] });
    await haeTutkintoKatalogi({}, new Set());
    const p = lastParams();
    expect(lastUrl?.startsWith("https://eperusteet.test/api/external/perusteet?")).toBe(true);
    expect(p.get("tuleva")).toBe("true");
    expect(p.get("voimassaolo")).toBe("true");
    expect(p.get("siirtyma")).toBe("false");
    expect(p.get("poistunut")).toBe("false");
    // Ilman tyyppisuodatinta haetaan kaikki tuetut tyypit (PT + AT + EAT).
    expect(p.getAll("koulutustyyppi")).toEqual([
      "koulutustyyppi_1",
      "koulutustyyppi_11",
      "koulutustyyppi_12",
    ]);
    expect(p.get("kieli")).toBe("fi");
    expect(p.get("sivu")).toBe("0");
    expect(p.get("sivukoko")).toBe("20");
    expect(p.has("nimi")).toBe(false);
  });

  it("naytaVanhentuneet=true tuo mukaan siirtymä- ja poistuneet perusteet", async () => {
    stubFetch({ data: [] });
    await haeTutkintoKatalogi({ naytaVanhentuneet: true }, new Set());
    const p = lastParams();
    expect(p.get("siirtyma")).toBe("true");
    expect(p.get("poistunut")).toBe("true");
    // voimassaolevat ja tulevat säilyvät aina mukana.
    expect(p.get("voimassaolo")).toBe("true");
    expect(p.get("tuleva")).toBe("true");
  });

  it("rajaa koulutustyypin tyypit-suodattimella (AT/EAT)", async () => {
    stubFetch({ data: [] });
    await haeTutkintoKatalogi({ tyypit: ["ammattitutkinto", "erikoisammattitutkinto"] }, new Set());
    expect(lastParams().getAll("koulutustyyppi")).toEqual([
      "koulutustyyppi_11",
      "koulutustyyppi_12",
    ]);
  });

  it("luokittelee itemin koulutustyypin ePerusteet-koodista", async () => {
    stubFetch({
      data: [
        { id: 1, nimi: { fi: "PT" }, koulutustyyppi: "koulutustyyppi_1" },
        { id: 2, nimi: { fi: "AT" }, koulutustyyppi: "koulutustyyppi_11" },
        { id: 3, nimi: { fi: "EAT" }, koulutustyyppi: "koulutustyyppi_12" },
        { id: 4, nimi: { fi: "Tuntematon" }, koulutustyyppi: "koulutustyyppi_999" },
        { id: 5, nimi: { fi: "Puuttuu" } },
      ],
    });
    const res = await haeTutkintoKatalogi({}, new Set());
    expect(res.items.map((i) => i.koulutustyyppi)).toEqual([
      "perustutkinto",
      "ammattitutkinto",
      "erikoisammattitutkinto",
      null,
      null,
    ]);
  });

  it("välittää nimi-haun (trimmattuna) ja sivutuksen", async () => {
    stubFetch({ data: [] });
    await haeTutkintoKatalogi({ nimi: "  liiketoiminta  ", sivu: 2, sivukoko: 5 }, new Set());
    const p = lastParams();
    expect(p.get("nimi")).toBe("liiketoiminta");
    expect(p.get("nimi")).not.toBeNull();
    expect(p.get("diaarinumero")).toBeNull();
    expect(p.get("sivu")).toBe("2");
    expect(p.get("sivukoko")).toBe("5");
  });

  it("suodattaa ePerusteetin sumean nimihaun nimeen täsmääviin (hieronnan)", async () => {
    stubFetch({
      data: [
        { id: 1, nimi: { fi: "Eläintenhoidon ammattitutkinto" }, diaarinumero: "OPH-2142-2025" },
        { id: 2, nimi: { fi: "Hieronnan ammattitutkinto" }, diaarinumero: "OPH-4950-2025" },
        { id: 3, nimi: { fi: "Hieronnan erikoisammattitutkinto" }, diaarinumero: "OPH-5258-2025" },
      ],
      kokonaismäärä: 3,
    });
    const res = await haeTutkintoKatalogi({ nimi: "hieronnan" }, new Set());
    expect(res.items.map((i) => i.id)).toEqual(["2", "3"]);
    expect(res.kokonaismaara).toBe(2);
  });

  it("ohjaa tunnistetta muistuttavan haun diaarinumero-parametriin", async () => {
    stubFetch({ data: [] });
    await haeTutkintoKatalogi({ nimi: "  OPH-5258-2025 " }, new Set());
    let p = lastParams();
    expect(p.get("diaarinumero")).toBe("OPH-5258-2025");
    expect(p.get("nimi")).toBeNull();

    // Vanha kauttaviivallinen muoto.
    await haeTutkintoKatalogi({ nimi: "104/011/2014" }, new Set());
    p = lastParams();
    expect(p.get("diaarinumero")).toBe("104/011/2014");
    expect(p.get("nimi")).toBeNull();
  });

  it("kartoittaa itemit, luokittelee tilan ja merkitsee jo lisätyt", async () => {
    stubFetch({
      data: [
        {
          id: 8505690,
          nimi: { fi: "Liiketoiminnan perustutkinto", sv: "Grundexamen", de: "ignoroidaan" },
          diaarinumero: "OPH-1",
          voimassaoloAlkaa: 1,
          voimassaoloLoppuu: null,
        },
        {
          id: 1234,
          nimi: { fi: "Vanha tutkinto" },
          voimassaoloLoppuu: NOW - VUOSI_MS,
        },
        { id: 5678, nimi: { fi: "Poistettu" }, tila: "poistettu" },
      ],
      kokonaismäärä: 99,
      sivu: 1,
      sivukoko: 20,
    });
    const res = await haeTutkintoKatalogi({}, new Set(["8505690"]));

    expect(res.kokonaismaara).toBe(99);
    expect(res.sivu).toBe(1);
    expect(res.items).toHaveLength(3);

    const [a, b, c] = res.items;
    expect(a.id).toBe("8505690");
    expect(a.nimi).toEqual({ fi: "Liiketoiminnan perustutkinto", sv: "Grundexamen" });
    expect(a.diaarinumero).toBe("OPH-1");
    expect(a.tila).toBe("aktiivinen");
    expect(a.joLisatty).toBe(true);

    expect(b.tila).toBe("vanhentunut");
    expect(b.joLisatty).toBe(false);
    expect(c.tila).toBe("poistunut");
  });

  it("käyttää items.length-fallbackia kun kokonaismäärä puuttuu", async () => {
    stubFetch({ data: [{ id: 1, nimi: { fi: "X" } }] });
    const res = await haeTutkintoKatalogi({}, new Set());
    expect(res.kokonaismaara).toBe(1);
  });

  it("heittää kuvaavan virheen kun HTTP-status ei ole ok", async () => {
    stubFetch({}, { status: 503 });
    await expect(haeTutkintoKatalogi({}, new Set())).rejects.toThrow(/Haku epäonnistui/);
  });

  it("heittää verkkovirheen kun fetch kaatuu", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(haeTutkintoKatalogi({}, new Set())).rejects.toThrow(/Verkkovirhe/);
  });

  it("heittää JSON-virheen kun runko ei ole kelvollista JSONia", async () => {
    stubFetch(null, { rawText: "<html>503</html>" });
    await expect(haeTutkintoKatalogi({}, new Set())).rejects.toThrow(/Virheellinen JSON/);
  });

  it("käyttää oletus-base-URL:ia kun EPERUSTEET_API_URL puuttuu", async () => {
    delete process.env.EPERUSTEET_API_URL;
    stubFetch({ data: [] });
    await haeTutkintoKatalogi({}, new Set());
    expect(
      lastUrl?.startsWith(
        "https://virkailija.opintopolku.fi/eperusteet-service/api/external/perusteet?",
      ),
    ).toBe(true);
  });
});

describe("haeTotsuKatalogi — perusteId-rajaus ja kartoitus", () => {
  const realEnv = process.env.EPERUSTEET_TOTSU_API_URL;
  beforeEach(() => {
    process.env.EPERUSTEET_TOTSU_API_URL = TOTSU_URL;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realEnv === undefined) delete process.env.EPERUSTEET_TOTSU_API_URL;
    else process.env.EPERUSTEET_TOTSU_API_URL = realEnv;
  });

  it("rajaa haun perusteId:llä ja välittää nimi-haun + sivutuksen", async () => {
    stubFetch({ data: [] });
    await haeTotsuKatalogi({ perusteId: "8505690", nimi: " amk ", sivu: 3, sivukoko: 7 });
    expect(lastUrl?.startsWith("https://totsu.test/api/external/opetussuunnitelmat?")).toBe(true);
    const p = lastParams();
    expect(p.get("perusteId")).toBe("8505690");
    expect(p.get("nimi")).toBe("amk");
    expect(p.get("sivu")).toBe("3");
    expect(p.get("sivukoko")).toBe("7");
  });

  it("kartoittaa opetussuunnitelmat (id, nimi, perusteId, organisaatio)", async () => {
    stubFetch({
      data: [
        {
          id: 6607528,
          nimi: { fi: "Tavastian OPS" },
          peruste: { perusteId: 8505690 },
          koulutustoimija: { nimi: { fi: "Koulutuskuntayhtymä Tavastia" } },
        },
        {
          id: 42,
          nimi: { sv: "Svensk plan" },
          koulutustoimija: { nimi: { sv: "Svenska samkommunen" } },
        },
      ],
      kokonaismäärä: 2,
    });
    const res = await haeTotsuKatalogi({ perusteId: "8505690" });
    expect(res.kokonaismaara).toBe(2);
    expect(res.items[0]).toEqual({
      id: "6607528",
      nimi: { fi: "Tavastian OPS" },
      perusteId: "8505690",
      organisaatio: "Koulutuskuntayhtymä Tavastia",
    });
    // Ilman perusteId-kytköstä → null; organisaatio sv-fallbackilla.
    expect(res.items[1].perusteId).toBeNull();
    expect(res.items[1].organisaatio).toBe("Svenska samkommunen");
  });

  it("käyttää oletus-base-URL:ia kun EPERUSTEET_TOTSU_API_URL puuttuu", async () => {
    delete process.env.EPERUSTEET_TOTSU_API_URL;
    stubFetch({ data: [] });
    await haeTotsuKatalogi({ perusteId: "1" });
    expect(
      lastUrl?.startsWith(
        "https://virkailija.opintopolku.fi/eperusteet-amosaa-service/api/external/opetussuunnitelmat?",
      ),
    ).toBe(true);
  });
});

describe("haePerusteRaw / haeTotsuRaw — yksittäishaun URL", () => {
  const realEpe = process.env.EPERUSTEET_API_URL;
  const realTotsu = process.env.EPERUSTEET_TOTSU_API_URL;
  beforeEach(() => {
    process.env.EPERUSTEET_API_URL = EPERUSTEET_URL;
    process.env.EPERUSTEET_TOTSU_API_URL = TOTSU_URL;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realEpe === undefined) delete process.env.EPERUSTEET_API_URL;
    else process.env.EPERUSTEET_API_URL = realEpe;
    if (realTotsu === undefined) delete process.env.EPERUSTEET_TOTSU_API_URL;
    else process.env.EPERUSTEET_TOTSU_API_URL = realTotsu;
  });

  it("haePerusteRaw hakee perusteen id:llä ja palauttaa rungon", async () => {
    stubFetch({ id: 8505690, nimi: { fi: "x" } });
    const data = await haePerusteRaw("8505690");
    expect(lastUrl).toBe("https://eperusteet.test/api/external/peruste/8505690");
    expect(data.id).toBe(8505690);
  });

  it("haeTotsuRaw hakee opetussuunnitelman id:llä", async () => {
    stubFetch({ id: 6607528 });
    const data = await haeTotsuRaw("6607528");
    expect(lastUrl).toBe("https://totsu.test/api/external/opetussuunnitelma/6607528");
    expect(data.id).toBe(6607528);
  });
});
