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
 * Pääkäyttäjän tutkinnon osien ryhmittely
 * (`flattenUnits` + `ryhmittele`). Wizard-sivu 2 esittää tutkinnon osat
 * kategorioittain. Keskeiset säännöt:
 *  - YTO-osat (Yhteiset tutkinnon osat) merkitään `aina: true` -ryhmäksi;
 *    `kaytossa` noudattaa talletettua valintaa (puuttuva rivi = käytössä).
 *  - TOTSU-osat (Paikalliset tutkinnon osat) ryhmitellään omaan ryhmäänsä
 *    (`totsu: true`); `kaytossa` noudattaa talletettua valintaa.
 *  - Muut osat ryhmitellään pakollisuusluokan (ja osaamisalakoodin) mukaan.
 *  - Sama tutkinnon osa (koodiArvo) esiintyy vain kerran muissa luokissa;
 *    `osaamisala_pakollinen` säilyttää saman koodin eri osaamisaloissa erikseen
 *    (tyyppi C -jaetut pakolliset).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type LocalizedString,
  MAX_PROFIILI_NIMI_PITUUS,
  type PakollisuusLuokka,
} from "@ostu/models";
import { beforeAll, describe, expect, it } from "vitest";
import type {
  RakenneNodeLocalized,
  RakenneNodeLocalizedGroup,
  RakenneNodeLocalizedUnit,
} from "../../app/services/eperusteetService";
import {
  classifyTila,
  flattenUnits,
  lueMeta,
  lueOphLahdePaivitettyAt,
  type PaivitysDiffMeta,
  type PaivitysDiffSyote,
  rajaaProfiilinNimi,
  rakennaDetail,
  rakennaPaivitysDiff,
  rakennaPaivitysTarkistus,
  ryhmittele,
  uniqueNimikkeetByPari,
  uniqueUnitsByKoodi,
} from "../../app/services/tutkintoKonfiguraatioService";

function unit(
  koodiArvo: string,
  pakollisuusLuokka: PakollisuusLuokka,
  opts: { osaamisalaKoodi?: string; laajuus?: number; id?: number } = {},
): RakenneNodeLocalizedUnit {
  return {
    type: "unit",
    tutkinnonOsaId: opts.id ?? null,
    koodiArvo,
    nimi: { fi: `Osa ${koodiArvo}` },
    laajuus: opts.laajuus ?? 15,
    jarjestys: null,
    ammattitaidonOsoittamistavat: null,
    ammattitaitovaatimustenKohdealueet: [],
    pakollisuusLuokka,
    ...(opts.osaamisalaKoodi != null && { osaamisalaKoodi: opts.osaamisalaKoodi }),
  };
}

function group(
  nimi: LocalizedString | null,
  osat: RakenneNodeLocalized[],
): RakenneNodeLocalizedGroup {
  return { type: "group", nimi, laajuusMin: null, laajuusMax: null, osat };
}

/**
 * Realistinen rakennepuu: yhteiset pakolliset, yksi osaamisala, valinnaiset,
 * YTO-ryhmä ja TOTSU-ryhmä.
 */
function buildTree(): RakenneNodeLocalized {
  return group(null, [
    group({ fi: "Pakolliset tutkinnon osat" }, [unit("P1", "yhteinen_pakollinen")]),
    group({ fi: "Asiakaspalvelun osaamisala" }, [
      unit("O1", "osaamisala_pakollinen", { osaamisalaKoodi: "1797" }),
    ]),
    group({ fi: "Valinnaiset tutkinnon osat" }, [unit("V1", "valinnainen")]),
    group({ fi: "Yhteiset tutkinnon osat" }, [unit("Y1", "yhteinen_pakollinen")]),
    group({ fi: "Paikalliset tutkinnon osat" }, [unit("T1", "yhteinen_pakollinen")]),
  ]);
}

describe("flattenUnits", () => {
  it("litistää puun ja merkitsee YTO/TOTSU-kontekstin", () => {
    const units = flattenUnits(buildTree());
    const byKoodi = new Map(units.map((u) => [u.koodiArvo, u]));

    expect(byKoodi.get("P1")?.onYto).toBe(false);
    expect(byKoodi.get("P1")?.onTotsu).toBe(false);
    expect(byKoodi.get("O1")?.osaamisalaKoodi).toBe("1797");
    expect(byKoodi.get("Y1")?.onYto).toBe(true);
    expect(byKoodi.get("T1")?.onTotsu).toBe(true);
  });

  it("deduplikoi saman koodiarvon (esiintyy vain kerran)", () => {
    const tree = group(null, [
      group({ fi: "Pakolliset tutkinnon osat" }, [unit("P1", "yhteinen_pakollinen")]),
      group({ fi: "Valinnaiset tutkinnon osat" }, [unit("P1", "valinnainen")]),
    ]);
    const units = flattenUnits(tree);
    expect(units.filter((u) => u.koodiArvo === "P1")).toHaveLength(1);
  });

  it("säilyttää saman koodin eri osaamisaloissa (tyyppi C -jaettu pakollinen)", () => {
    // Kasvatus- ja ohjausalan malli: Ammatillinen kohtaaminen molemmissa oa:issa,
    // mutta ei kaikissa (kolmas oa puuttuu → ei ylenny yhteiseksi).
    const tree = group(null, [
      group({ fi: "Nuoriso-oa" }, [
        unit("107282", "osaamisala_pakollinen", { osaamisalaKoodi: "1701" }),
        unit("107278", "osaamisala_pakollinen", { osaamisalaKoodi: "1701" }),
      ]),
      group({ fi: "Varhaiskasvatus-oa" }, [
        unit("107282", "osaamisala_pakollinen", { osaamisalaKoodi: "1702" }),
        unit("107294", "osaamisala_pakollinen", { osaamisalaKoodi: "1702" }),
      ]),
    ]);
    const units = flattenUnits(tree);
    const jaetut = units.filter((u) => u.koodiArvo === "107282");
    expect(jaetut).toHaveLength(2);
    expect(jaetut.map((u) => u.osaamisalaKoodi).sort()).toEqual(["1701", "1702"]);

    const osaamisalaNimet = new Map<string, LocalizedString>([
      ["1701", { fi: "Nuoriso- ja yhteisöohjauksen osaamisala" }],
      ["1702", { fi: "Varhaiskasvatuksen ja perhetoiminnan osaamisala" }],
    ]);
    const ryhmat = ryhmittele(units, osaamisalaNimet, null);
    const nuo = ryhmat.find((r) => r.osaamisalaKoodi === "1701");
    const varh = ryhmat.find((r) => r.osaamisalaKoodi === "1702");
    expect(nuo?.osat.map((o) => o.koodiArvo).sort()).toEqual(["107278", "107282"]);
    expect(varh?.osat.map((o) => o.koodiArvo).sort()).toEqual(["107282", "107294"]);
  });

  it("palauttaa tyhjän listan null-rakenteelle", () => {
    expect(flattenUnits(null)).toEqual([]);
  });
});

describe("uniqueUnitsByKoodi", () => {
  it("jättää yhden rivin per koodiArvo (DB-uniikkirajoite)", () => {
    const units = flattenUnits(
      group(null, [
        group({ fi: "A" }, [unit("X", "osaamisala_pakollinen", { osaamisalaKoodi: "1" })]),
        group({ fi: "B" }, [unit("X", "osaamisala_pakollinen", { osaamisalaKoodi: "2" })]),
      ]),
    );
    expect(units).toHaveLength(2);
    expect(uniqueUnitsByKoodi(units)).toHaveLength(1);
    expect(uniqueUnitsByKoodi(units)[0]?.osaamisalaKoodi).toBe("1");
  });
});

describe("uniqueNimikkeetByPari", () => {
  it("jättää yhden rivin per (osaamisala, nimike) -pari (DB-uniikkirajoite)", () => {
    // Media-alan PT listaa nimikkeen 10152 kolmesti; ilman karsintaa insert
    // rikkoisi uniikkiehdon (profiili_id, tutkintonimike_arvo,
    // osaamisala_koodiarvo) ja koko profiilin tallennus kaatuisi.
    const nimikkeet = [
      { tutkintonimikeArvo: "10152", osaamisalaKoodi: "1736", nimi: { fi: "Ensimmäinen" } },
      { tutkintonimikeArvo: "10152", osaamisalaKoodi: "1736", nimi: { fi: "Duplikaatti" } },
      { tutkintonimikeArvo: "10152", osaamisalaKoodi: "1737", nimi: { fi: "Toinen osaamisala" } },
      { tutkintonimikeArvo: "10214", osaamisalaKoodi: "1736", nimi: { fi: "Toinen nimike" } },
    ];
    expect(uniqueNimikkeetByPari(nimikkeet).map((n) => n.nimi.fi)).toEqual([
      "Ensimmäinen",
      "Toinen osaamisala",
      "Toinen nimike",
    ]);
  });

  it("erottaa litteän nimikkeen (osaamisalaKoodi null) osaamisalakohtaisesta", () => {
    const nimikkeet = [
      { tutkintonimikeArvo: "10059", osaamisalaKoodi: null },
      { tutkintonimikeArvo: "10059", osaamisalaKoodi: null },
      { tutkintonimikeArvo: "10059", osaamisalaKoodi: "1736" },
    ];
    expect(uniqueNimikkeetByPari(nimikkeet)).toEqual([
      { tutkintonimikeArvo: "10059", osaamisalaKoodi: null },
      { tutkintonimikeArvo: "10059", osaamisalaKoodi: "1736" },
    ]);
  });
});

describe("ryhmittele", () => {
  const osaamisalaNimet = new Map<string, LocalizedString>([
    ["1797", { fi: "Asiakaspalvelun osaamisala" }],
  ]);

  it("ryhmittelee osat kategorioittain vakiojärjestyksessä", () => {
    const ryhmat = ryhmittele(flattenUnits(buildTree()), osaamisalaNimet, null);
    // yhteinen_pakollinen → osaamisala → valinnainen → totsu → yto.
    expect(ryhmat.map((r) => r.pakollisuus)).toEqual([
      "yhteinen_pakollinen",
      "osaamisala_pakollinen",
      "valinnainen",
      "yhteinen_pakollinen", // TOTSU-ryhmä
      "yhteinen_pakollinen", // YTO-ryhmä
    ]);
    // YTO viimeisenä, TOTSU sitä ennen.
    expect(ryhmat[ryhmat.length - 1].nimi.fi).toBe("Yhteiset tutkinnon osat");
    expect(ryhmat[ryhmat.length - 2].nimi.fi).toBe("Paikalliset tutkinnon osat");
  });

  it("merkitsee YTO-ryhmän aina-lipulla ja TOTSU-ryhmän totsu-lipulla", () => {
    const ryhmat = ryhmittele(flattenUnits(buildTree()), osaamisalaNimet, null);
    const yto = ryhmat.find((r) => r.nimi.fi === "Yhteiset tutkinnon osat");
    const totsu = ryhmat.find((r) => r.nimi.fi === "Paikalliset tutkinnon osat");
    const osaamisala = ryhmat.find((r) => r.osaamisalaKoodi === "1797");
    expect(yto?.aina).toBe(true);
    expect(yto?.totsu).toBeFalsy();
    // TOTSU omassa ryhmässä, ei `aina`-YTO:na.
    expect(totsu?.aina).toBe(false);
    expect(totsu?.totsu).toBe(true);
    expect(osaamisala?.aina).toBe(false);
    expect(osaamisala?.totsu).toBeFalsy();
    expect(osaamisala?.nimi).toEqual({ fi: "Asiakaspalvelun osaamisala" });
  });

  it("YTO- ja TOTSU-osat kunnioittavat talletettua pois-valintaa", () => {
    const osaKaytossa = new Map<string, boolean>([
      ["P1", false],
      ["V1", false],
      ["Y1", false],
      ["T1", false],
    ]);
    const ryhmat = ryhmittele(flattenUnits(buildTree()), osaamisalaNimet, osaKaytossa);

    const yto = ryhmat.find((r) => r.nimi.fi === "Yhteiset tutkinnon osat");
    expect(yto?.osat.every((o) => o.kaytossa)).toBe(false);

    const totsu = ryhmat.find((r) => r.nimi.fi === "Paikalliset tutkinnon osat");
    expect(totsu?.osat.every((o) => o.kaytossa)).toBe(false);

    const yhteiset = ryhmat.find(
      (r) =>
        r.pakollisuus === "yhteinen_pakollinen" &&
        r.nimi.fi === "Ammatilliset pakolliset tutkinnon osat",
    );
    expect(yhteiset?.osat.find((o) => o.koodiArvo === "P1")?.kaytossa).toBe(false);
    const valinnaiset = ryhmat.find((r) => r.pakollisuus === "valinnainen");
    expect(valinnaiset?.osat.find((o) => o.koodiArvo === "V1")?.kaytossa).toBe(false);
  });

  it("puuttuva YTO-rivi oletetaan käytössä (vanhat profiilit ilman YTO-rivejä)", () => {
    const osaKaytossa = new Map<string, boolean>([["P1", false]]);
    const ryhmat = ryhmittele(flattenUnits(buildTree()), osaamisalaNimet, osaKaytossa);
    const yto = ryhmat.find((r) => r.nimi.fi === "Yhteiset tutkinnon osat");
    expect(yto?.osat.find((o) => o.koodiArvo === "Y1")?.kaytossa).toBe(true);
    const totsu = ryhmat.find((r) => r.nimi.fi === "Paikalliset tutkinnon osat");
    expect(totsu?.osat.find((o) => o.koodiArvo === "T1")?.kaytossa).toBe(true);
  });

  it("oletuksena (osaKaytossa=null) kaikki osat ovat käytössä", () => {
    const ryhmat = ryhmittele(flattenUnits(buildTree()), osaamisalaNimet, null);
    for (const r of ryhmat) {
      for (const o of r.osat) expect(o.kaytossa).toBe(true);
    }
  });

  it("tuntemattomat pakollisuusluokat päätyvät 'Muut tutkinnon osat' -ryhmään", () => {
    const tree = group(null, [group({ fi: "Sekalaiset" }, [unit("X1", "tuntematon")])]);
    const ryhmat = ryhmittele(flattenUnits(tree), osaamisalaNimet, null);
    expect(ryhmat).toHaveLength(1);
    expect(ryhmat[0].pakollisuus).toBe("tuntematon");
    expect(ryhmat[0].nimi.fi).toBe("Muut tutkinnon osat");
  });
});

describe("classifyTila", () => {
  const NOW = 1_700_000_000_000;
  const VUOSI_MS = 365 * 24 * 60 * 60 * 1000;

  it("luokittelee voimassaolevan aktiiviseksi", () => {
    expect(classifyTila(null, NOW)).toBe("aktiivinen");
    expect(classifyTila(NOW + VUOSI_MS, NOW)).toBe("aktiivinen");
  });

  it("luokittelee menneisyydessä päättyneen vanhentuneeksi", () => {
    expect(classifyTila(NOW - VUOSI_MS, NOW)).toBe("vanhentunut");
    expect(classifyTila(NOW - 1, NOW)).toBe("vanhentunut");
  });
});

// ---------------------------------------------------------------------------
// Fixturepohjaiset testit: detailin kokoaminen ja meta-kenttien luku.
// ---------------------------------------------------------------------------

const FIXTURE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "eperusteet",
);

async function readFixture(basename: string): Promise<any> {
  const raw = await readFile(path.join(FIXTURE_DIR, `${basename}.json`), "utf-8");
  return JSON.parse(raw);
}

const LIIKETOIMINTA_ID = "8505690";
const RAVINTOLA_ID = "8516664";
const METSA_ID = "9722708";
const METSA_AT_ID = "9633017";

let liiketoimintaData: any;
let ravintolaData: any;
let metsaData: any;
let metsaAtData: any;

beforeAll(async () => {
  [liiketoimintaData, ravintolaData, metsaData, metsaAtData] = await Promise.all([
    readFixture(LIIKETOIMINTA_ID),
    readFixture(RAVINTOLA_ID),
    readFixture(METSA_ID),
    readFixture(METSA_AT_ID),
  ]);
});

function baseMeta(overrides: Record<string, unknown> = {}) {
  return {
    profiiliId: null,
    profiilinNimi: {},
    diaarinumero: "OPH-1",
    voimassaoloAlkaa: 1,
    voimassaoloLoppuu: null,
    totsuId: null,
    totsuNimi: null,
    hakuStatus: "ok" as const,
    hakuVirhe: null,
    haettuAt: "2026-01-01T00:00:00.000Z",
    totsuHaettuAt: null,
    perusteLahdePaivitettyAt: 1_776_770_092_264,
    totsuLahdePaivitettyAt: null,
    lukittu: false,
    ...overrides,
  };
}

describe("rajaaProfiilinNimi", () => {
  it("jättää tyhjät kielet pois, jotta lukuvaihe putoaa suomeen", () => {
    expect(rajaaProfiilinNimi({ fi: "Nimi", sv: "", en: "   " })).toEqual({ fi: "Nimi" });
  });

  it("trimmaa arvot", () => {
    expect(rajaaProfiilinNimi({ fi: "  Nimi  ", sv: " Namn " })).toEqual({
      fi: "Nimi",
      sv: "Namn",
    });
  });

  it("rajaa liian pitkän nimen", () => {
    const nimi = rajaaProfiilinNimi({ fi: "a".repeat(200) });
    expect(nimi.fi).toHaveLength(MAX_PROFIILI_NIMI_PITUUS);
  });
});

describe("rakennaDetail", () => {
  it("kokoaa detailin perustiedot ja ryhmittelee osat (liiketoiminta)", () => {
    const { detail } = rakennaDetail(
      LIIKETOIMINTA_ID,
      liiketoimintaData,
      null,
      baseMeta(),
      null,
      null,
    );
    expect(detail.id).toBe(LIIKETOIMINTA_ID);
    expect(detail.nimi.fi).toBe("Liiketoiminnan perustutkinto");
    expect(detail.tila).toBe("aktiivinen");
    expect(detail.lukittu).toBe(false);
    expect(detail.hakuStatus).toBe("ok");
    // Liiketoiminnalla ei ole osaamisaloja, mutta tutkinnon osa -ryhmiä on.
    expect(detail.osaamisalat).toEqual([]);
    expect(detail.ryhmat.length).toBeGreaterThan(0);
  });

  it("merkitsee osaamisalan kaytossa-tilan valintakartan mukaan (ravintola)", () => {
    // Vain 1797 valittu → 1798 (puuttuu kartasta) on ei-käytössä.
    const valinta = new Map<string, boolean>([["1797", true]]);
    const { detail } = rakennaDetail(RAVINTOLA_ID, ravintolaData, null, baseMeta(), valinta, null);
    const byKoodi = new Map(detail.osaamisalat.map((o) => [o.koodiArvo, o]));
    expect(detail.osaamisalat).toHaveLength(2);
    expect(byKoodi.get("1797")?.kaytossa).toBe(true);
    expect(byKoodi.get("1798")?.kaytossa).toBe(false);
  });

  it("esikatselussa (valintakartta null) kaikki osaamisalat ovat käytössä", () => {
    const { detail } = rakennaDetail(RAVINTOLA_ID, ravintolaData, null, baseMeta(), null, null);
    expect(detail.osaamisalat).toHaveLength(2);
    expect(detail.osaamisalat.every((o) => o.kaytossa)).toBe(true);
  });

  it("monistaa kytkemättömät tutkintonimikkeet osaamisaloille puuksi (ravintola: Tarjoilija + Kokki)", () => {
    const { detail } = rakennaDetail(RAVINTOLA_ID, ravintolaData, null, baseMeta(), null, null);
    const byId = new Map(detail.tutkintonimikkeet.map((t) => [t.id, t]));
    // ePerusteet ei kytke nimikkeitä osaamisaloihin → monistuvat molemmille
    // osaamisaloille (1797 Asiakaspalvelu, 1798 Ruokapalvelu). Komposiitti-id
    // "<osaamisala>:<arvo>".
    expect(detail.tutkintonimikkeet).toHaveLength(4);
    expect(byId.get("1797:10067")?.nimi.fi).toBe("Tarjoilija");
    expect(byId.get("1797:10067")?.osaamisalaKoodi).toBe("1797");
    expect(byId.get("1798:10067")?.nimi.fi).toBe("Tarjoilija");
    expect(byId.get("1797:10140")?.nimi.fi).toBe("Kokki");
    expect(byId.get("1798:10140")?.nimi.fi).toBe("Kokki");
  });

  it("merkitsee tutkintonimikkeen kaytossa-tilan komposiittiavaimen mukaan (parikohtainen karsinta)", () => {
    // Pääkäyttäjä karsii oikean puun: Tarjoilija Asiakaspalveluun (1797),
    // Kokki Ruokapalveluun (1798); ristiin menevät parit pois.
    const nimikeKaytossa = new Map<string, boolean>([
      ["1797:10067", true],
      ["1798:10140", true],
    ]);
    const { detail } = rakennaDetail(
      RAVINTOLA_ID,
      ravintolaData,
      null,
      baseMeta(),
      null,
      null,
      nimikeKaytossa,
    );
    const byId = new Map(detail.tutkintonimikkeet.map((t) => [t.id, t]));
    expect(byId.get("1797:10067")?.kaytossa).toBe(true);
    expect(byId.get("1798:10140")?.kaytossa).toBe(true);
    expect(byId.get("1798:10067")?.kaytossa).toBe(false);
    expect(byId.get("1797:10140")?.kaytossa).toBe(false);
  });

  it("esikatselussa (nimike-valintakartta null) kaikki tutkintonimikkeet ovat käytössä", () => {
    const { detail } = rakennaDetail(RAVINTOLA_ID, ravintolaData, null, baseMeta(), null, null);
    expect(detail.tutkintonimikkeet.length).toBeGreaterThan(0);
    expect(detail.tutkintonimikkeet.every((t) => t.kaytossa)).toBe(true);
  });

  it("välittää erilliset peruste- ja TOTSU-hakuajat metasta", () => {
    const { detail } = rakennaDetail(
      RAVINTOLA_ID,
      ravintolaData,
      null,
      baseMeta({
        haettuAt: "2026-01-01T00:00:00.000Z",
        totsuHaettuAt: "2026-03-03T12:00:00.000Z",
      }),
      null,
      null,
    );
    expect(detail.haettuAt).toBe("2026-01-01T00:00:00.000Z");
    expect(detail.totsuHaettuAt).toBe("2026-03-03T12:00:00.000Z");
  });

  it("välittää OPH:n lähdepäivitysleimat metasta", () => {
    const { detail } = rakennaDetail(
      RAVINTOLA_ID,
      ravintolaData,
      null,
      baseMeta({
        perusteLahdePaivitettyAt: 1_776_770_092_264,
        totsuLahdePaivitettyAt: 1_770_315_919_709,
      }),
      null,
      null,
    );
    expect(detail.perusteLahdePaivitettyAt).toBe(1_776_770_092_264);
    expect(detail.totsuLahdePaivitettyAt).toBe(1_770_315_919_709);
  });

  it("kytkee metsäalan nimikkeet omiin osaamisaloihinsa (ei monistusta)", () => {
    const { detail } = rakennaDetail(METSA_ID, metsaData, null, baseMeta(), null, null);
    expect(detail.tutkintonimikkeet.map((t) => t.id).sort()).toEqual([
      "1771:10134",
      "1772:10128",
      "1773:10081",
      "1773:10096",
      "1773:10097",
      "1774:10127",
    ]);
  });

  it("metsäalan AT: Metsätalouden alla vain omat nimikkeet, muille monistuvat kytkemättömät", () => {
    const { detail } = rakennaDetail(METSA_AT_ID, metsaAtData, null, baseMeta(), null, null);
    const idt = (oa: string) =>
      detail.tutkintonimikkeet
        .filter((t) => t.osaamisalaKoodi === oa)
        .map((t) => t.tutkintonimikeArvo)
        .sort();
    expect(detail.osaamisalat).toHaveLength(4);
    expect(idt("2424")).toEqual(["20004", "20005", "20133"]);
    for (const oa of ["2421", "2422", "2423"]) {
      expect(idt(oa)).toEqual(["20130", "20131", "20132"]);
    }
  });

  it("valinnaisista valittu osa ei näy valittuna valitsemattoman osaamisalan pakollisissa", () => {
    // Metsäkoneen huolto ja korjaus (107170) on Metsäkoneasennuksen (1772)
    // pakollinen ja muilla osaamisaloilla valinnainen. Vain Metsätalous (1774) valittu.
    const osaamisalaKaytossa = new Map<string, boolean>([
      ["1771", false],
      ["1772", false],
      ["1773", false],
      ["1774", true],
    ]);
    const osaKaytossa = new Map<string, boolean>([["107170", true]]);
    const { detail } = rakennaDetail(
      METSA_ID,
      metsaData,
      null,
      baseMeta(),
      osaamisalaKaytossa,
      osaKaytossa,
    );
    const esiintymat = detail.ryhmat.flatMap((g) =>
      g.osat
        .filter((o) => o.koodiArvo === "107170")
        .map((o) => ({ pakollisuus: g.pakollisuus, oa: g.osaamisalaKoodi, kaytossa: o.kaytossa })),
    );
    expect(esiintymat).toContainEqual({ pakollisuus: "valinnainen", oa: null, kaytossa: true });
    expect(esiintymat).toContainEqual({
      pakollisuus: "osaamisala_pakollinen",
      oa: "1772",
      kaytossa: false,
    });
    // Valitun osaamisalan pakolliset säilyvät talletetun valinnan mukaisina.
    const metsatalous = detail.ryhmat.find((g) => g.osaamisalaKoodi === "1774");
    expect(metsatalous?.osat.length).toBeGreaterThan(0);
    expect(metsatalous?.osat.every((o) => o.kaytossa)).toBe(true);
  });

  it("TOTSU-hakuaika on null kun TOTSUa ei ole valittu", () => {
    const { detail } = rakennaDetail(RAVINTOLA_ID, ravintolaData, null, baseMeta(), null, null);
    expect(detail.totsuHaettuAt).toBeNull();
  });

  it("johtaa tilan meta.voimassaoloLoppuu-kentästä ja välittää lukittu-lipun", () => {
    const past = Date.now() - 365 * 24 * 60 * 60 * 1000;
    const { detail } = rakennaDetail(
      LIIKETOIMINTA_ID,
      liiketoimintaData,
      null,
      baseMeta({ voimassaoloLoppuu: past, lukittu: true }),
      null,
      null,
    );
    expect(detail.tila).toBe("vanhentunut");
    expect(detail.lukittu).toBe(true);
  });
});

describe("lueMeta", () => {
  it("lukee nimen, diaarinumeron ja voimassaolon perusteesta (liiketoiminta)", () => {
    const meta = lueMeta(liiketoimintaData);
    expect(meta.nimiFi).toBe("Liiketoiminnan perustutkinto");
    expect(typeof meta.diaarinumero).toBe("string");
    expect(typeof meta.voimassaoloAlkaa).toBe("number");
  });

  it("lukee koulutuskoodiArvon top-level-kentästä", () => {
    expect(lueMeta({ koulutuskoodiArvo: "351301" }).koulutuskoodiArvo).toBe("351301");
  });

  it("käyttää koulutukset[0]-fallbackia kun top-level puuttuu", () => {
    const meta = lueMeta({ koulutukset: [{ koulutuskoodiArvo: 351302 }] });
    expect(meta.koulutuskoodiArvo).toBe("351302");
  });

  it("luokittelee koulutustyypin (PT/AT/EAT)", () => {
    expect(lueMeta({ koulutustyyppi: "koulutustyyppi_1" }).koulutustyyppi).toBe("perustutkinto");
    expect(lueMeta({ koulutustyyppi: "koulutustyyppi_11" }).koulutustyyppi).toBe("ammattitutkinto");
    expect(lueMeta({ koulutustyyppi: "koulutustyyppi_12" }).koulutustyyppi).toBe(
      "erikoisammattitutkinto",
    );
  });

  it("palauttaa koulutustyypin null:na tuntemattomalle koodille", () => {
    expect(lueMeta({ koulutustyyppi: "koulutustyyppi_999" }).koulutustyyppi).toBeNull();
  });

  it("palauttaa null-kentät tyhjälle/virheelliselle datalle", () => {
    const meta = lueMeta({});
    expect(meta.nimiFi).toBe("");
    expect(meta.diaarinumero).toBeNull();
    expect(meta.koulutuskoodiArvo).toBeNull();
    expect(meta.koulutustyyppi).toBeNull();
    expect(meta.voimassaoloAlkaa).toBeNull();
    expect(meta.voimassaoloLoppuu).toBeNull();
  });
});

describe("lueOphLahdePaivitettyAt", () => {
  it("käyttää ensisijaisesti viimeisinJulkaisuAika-kenttää", () => {
    expect(lueOphLahdePaivitettyAt({ viimeisinJulkaisuAika: 20, muokattu: 10 })).toBe(20);
  });

  it("käyttää muokattu-kenttää fallbackina", () => {
    expect(lueOphLahdePaivitettyAt({ muokattu: 10 })).toBe(10);
  });

  it("palauttaa null, jos lähdeleimaa ei ole", () => {
    expect(lueOphLahdePaivitettyAt({ luotu: 1 })).toBeNull();
  });
});

describe("rakennaPaivitysDiff", () => {
  const META_TYHJA: PaivitysDiffMeta = {
    vanhaDiaarinumero: "OPH-1",
    uusiDiaarinumero: "OPH-1",
    vanhaVoimassaoloLoppuu: null,
    uusiVoimassaoloLoppuu: null,
    vanhaTotsuNimi: null,
    uusiTotsuNimi: null,
    vanhaTotsuVoimassaoloLoppuu: null,
    uusiTotsuVoimassaoloLoppuu: null,
    totsuValittu: false,
    vanhaPerusteLahdePaivitettyAt: null,
    uusiPerusteLahdePaivitettyAt: null,
    vanhaTotsuLahdePaivitettyAt: null,
    uusiTotsuLahdePaivitettyAt: null,
  };

  function syote(overrides: Partial<PaivitysDiffSyote> = {}): PaivitysDiffSyote {
    return {
      nimi: { fi: "Tutkinto" },
      osaamisalat: [{ koodiarvo: "1797", nimi: { fi: "Asiakaspalvelu" } }],
      rakenne: group(null, [
        group({ fi: "Valinnaiset tutkinnon osat" }, [unit("V1", "valinnainen")]),
      ]),
      tutkintonimikkeet: [
        { tutkintonimikeArvo: "100", osaamisalaKoodi: "1797", nimi: { fi: "Merkonomi" } },
      ],
      ...overrides,
    };
  }

  it("merkitsee identtiset rakenteet muuttumattomiksi (eiMuutoksia)", () => {
    const diff = rakennaPaivitysDiff("123", syote(), syote(), META_TYHJA);
    expect(diff.eiMuutoksia).toBe(true);
    expect(diff.osaamisalat.lisatyt).toEqual([]);
    expect(diff.osaamisalat.poistetut).toEqual([]);
    expect(diff.tutkinnonOsat.lisatyt).toEqual([]);
    expect(diff.tutkinnonOsat.poistetut).toEqual([]);
    expect(diff.tutkintonimikkeet.lisatyt).toEqual([]);
    expect(diff.tutkintonimikkeet.poistetut).toEqual([]);
    expect(diff.metatiedot.nimi).toBeNull();
    expect(diff.virhe).toBeNull();
  });

  it("listaa lisätyt ja poistetut osaamisalat, osat ja nimikkeet", () => {
    const vanha = syote();
    const uusi = syote({
      // 1797 säilyy, 1798 lisätään.
      osaamisalat: [
        { koodiarvo: "1797", nimi: { fi: "Asiakaspalvelu" } },
        { koodiarvo: "1798", nimi: { fi: "Ruokapalvelu" } },
      ],
      // V1 poistuu, V2 lisätään.
      rakenne: group(null, [
        group({ fi: "Valinnaiset tutkinnon osat" }, [unit("V2", "valinnainen")]),
      ]),
      // 100 poistuu, 200 lisätään.
      tutkintonimikkeet: [
        { tutkintonimikeArvo: "200", osaamisalaKoodi: "1798", nimi: { fi: "Kokki" } },
      ],
    });
    const diff = rakennaPaivitysDiff("123", vanha, uusi, META_TYHJA);

    expect(diff.eiMuutoksia).toBe(false);
    expect(diff.osaamisalat.lisatyt.map((r) => r.koodi)).toEqual(["1798"]);
    expect(diff.osaamisalat.poistetut).toEqual([]);
    expect(diff.tutkinnonOsat.lisatyt.map((r) => r.koodi)).toEqual(["V2"]);
    expect(diff.tutkinnonOsat.poistetut.map((r) => r.koodi)).toEqual(["V1"]);
    expect(diff.tutkintonimikkeet.lisatyt).toHaveLength(1);
    expect(diff.tutkintonimikkeet.poistetut).toHaveLength(1);
  });

  it("jättää YTO-osat päivitysdiffin ulkopuolelle", () => {
    const vanha = syote({
      rakenne: group(null, [
        group({ fi: "Yhteiset tutkinnon osat" }, [unit("Y1", "yhteinen_pakollinen")]),
      ]),
    });
    const uusi = syote({
      rakenne: group(null, [
        group({ fi: "Yhteiset tutkinnon osat" }, [unit("Y2", "yhteinen_pakollinen")]),
      ]),
    });
    const diff = rakennaPaivitysDiff("123", vanha, uusi, META_TYHJA);
    expect(diff.tutkinnonOsat.lisatyt).toEqual([]);
    expect(diff.tutkinnonOsat.poistetut).toEqual([]);
  });

  it("havaitsee metatietomuutokset (nimi, diaarinumero, voimassaolo)", () => {
    const diff = rakennaPaivitysDiff("123", syote(), syote({ nimi: { fi: "Uusi nimi" } }), {
      ...META_TYHJA,
      uusiDiaarinumero: "OPH-2",
      vanhaVoimassaoloLoppuu: null,
      uusiVoimassaoloLoppuu: "1800000000000",
    });
    expect(diff.eiMuutoksia).toBe(false);
    expect(diff.metatiedot.nimi).toEqual({ ennen: "Tutkinto", jalkeen: "Uusi nimi" });
    expect(diff.metatiedot.diaarinumero).toEqual({ ennen: "OPH-1", jalkeen: "OPH-2" });
    expect(diff.metatiedot.voimassaoloLoppuu).toEqual({ ennen: null, jalkeen: "1800000000000" });
  });

  it("laskee TOTSUn nimimuutoksen vain kun TOTSU on valittu", () => {
    const ilmanTotsua = rakennaPaivitysDiff("123", syote(), syote(), {
      ...META_TYHJA,
      vanhaTotsuNimi: "Vanha TOTSU",
      uusiTotsuNimi: "Uusi TOTSU",
      totsuValittu: false,
    });
    // Ilman TOTSUa koko totsu-kenttä on null.
    expect(ilmanTotsua.totsu).toBeNull();

    const totsulla = rakennaPaivitysDiff("123", syote(), syote(), {
      ...META_TYHJA,
      vanhaTotsuNimi: "Vanha TOTSU",
      uusiTotsuNimi: "Uusi TOTSU",
      totsuValittu: true,
    });
    expect(totsulla.totsu?.nimi).toEqual({
      ennen: "Vanha TOTSU",
      jalkeen: "Uusi TOTSU",
    });
  });

  it("välittää lähdeversion aikaleimat tutkinnolle ja TOTSUlle", () => {
    const diff = rakennaPaivitysDiff("123", syote(), syote(), {
      ...META_TYHJA,
      totsuValittu: true,
      vanhaPerusteLahdePaivitettyAt: 1000,
      uusiPerusteLahdePaivitettyAt: 2000,
      vanhaTotsuLahdePaivitettyAt: 3000,
      uusiTotsuLahdePaivitettyAt: 4000,
    });
    expect(diff.aikaleimat).toEqual({ vanha: 1000, uusi: 2000 });
    expect(diff.totsu?.aikaleimat).toEqual({ vanha: 3000, uusi: 4000 });
  });

  it("havaitsee TOTSUn voimassaolon päättymispäivän muutoksen", () => {
    const diff = rakennaPaivitysDiff("123", syote(), syote(), {
      ...META_TYHJA,
      totsuValittu: true,
      vanhaTotsuVoimassaoloLoppuu: null,
      uusiTotsuVoimassaoloLoppuu: "1900000000000",
    });
    expect(diff.eiMuutoksia).toBe(false);
    expect(diff.totsu?.voimassaoloLoppuu).toEqual({ ennen: null, jalkeen: "1900000000000" });
  });

  it("erottelee TOTSUn paikalliset osat perusteen osista", () => {
    const totsuRyhma = (koodi: string) =>
      group({ fi: "Paikalliset tutkinnon osat" }, [unit(koodi, "valinnainen")]);
    const vanha = syote({
      rakenne: group(null, [
        group({ fi: "Valinnaiset tutkinnon osat" }, [unit("P1", "valinnainen")]),
        totsuRyhma("T1"),
      ]),
    });
    const uusi = syote({
      rakenne: group(null, [
        group({ fi: "Valinnaiset tutkinnon osat" }, [unit("P2", "valinnainen")]),
        totsuRyhma("T2"),
      ]),
    });
    const diff = rakennaPaivitysDiff("123", vanha, uusi, { ...META_TYHJA, totsuValittu: true });

    // Perusteen osat vasemmalla (tutkinnonOsat), TOTSUn osat oikealla (totsu).
    expect(diff.tutkinnonOsat.lisatyt.map((r) => r.koodi)).toEqual(["P2"]);
    expect(diff.tutkinnonOsat.poistetut.map((r) => r.koodi)).toEqual(["P1"]);
    expect(diff.totsu?.tutkinnonOsat.lisatyt.map((r) => r.koodi)).toEqual(["T2"]);
    expect(diff.totsu?.tutkinnonOsat.poistetut.map((r) => r.koodi)).toEqual(["T1"]);
  });
});

describe("rakennaPaivitysTarkistus", () => {
  it("merkitsee päivityksen saataville, kun lähteen leima on paikallista uudempi", () => {
    const tarkistus = rakennaPaivitysTarkistus(10, 20, "2026-01-01T00:00:00.000Z");
    expect(tarkistus.paivitysSaatavilla).toBe(true);
  });

  it("merkitsee ajantasaiseksi, kun lähteen leima ei ole paikallista uudempi", () => {
    const tarkistus = rakennaPaivitysTarkistus(20, 20, "2026-01-01T00:00:00.000Z");
    expect(tarkistus.paivitysSaatavilla).toBe(false);
  });

  it("merkitsee päivityksen saataville, jos paikallinen lähdeleima puuttuu", () => {
    const tarkistus = rakennaPaivitysTarkistus(null, 20, "2026-01-01T00:00:00.000Z");
    expect(tarkistus.paivitysSaatavilla).toBe(true);
  });

  it("ei päättele päivitystä, jos lähteen tuoretta leimaa ei saada", () => {
    const tarkistus = rakennaPaivitysTarkistus(20, null, "2026-01-01T00:00:00.000Z");
    expect(tarkistus.paivitysSaatavilla).toBeNull();
  });
});
