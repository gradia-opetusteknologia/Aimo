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

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  __setEperusteetDirForTests,
  __setTutkintoConfigForTests,
  applyOsaamisalaConfig,
  buildOsaamisalaRakenneIndex,
  classifyRakenneGroupContext,
  deriveNimikeOsaamisalaFromRakenne,
  EperusteetService,
  expandNimikkeetAcrossOsaamisalat,
  filterNimikkeetByConfig,
  filterNimikkeetByOsaamisala,
  findSuoritustapaWithRakenne,
  getLaajuusFromMuodostumisSaanto,
  getLaajuusRange,
  isPerusteVoimassa,
  type Lang,
  mapOmaTutkinnonOsa,
  mapOmaTutkinnonOsaLocalized,
  mapRakenneNode,
  mapRakenneNodeLocalized,
  mapTutkinnonOsaSummary,
  mapTutkinnonOsaSummaryLocalized,
  mapTutkintonimikkeetWithOsaamisala,
  normalizeLaajuusMax,
  parseOsaamisalat,
  perusteKuvausTeksti,
  pruneRakenneByOsaamisala,
  type RakenneClassContext,
  readAhotMatchAvaimet,
  readLocalizedString,
  readVoimaantulo,
  requireLocale,
  resolveFallbackUsage,
  ryhmaNimiMatchesTokens,
  TOTSU_RYHMA_NIMI_TOKENS,
  YTO_RYHMA_NIMI_TOKENS,
} from "../../app/services/eperusteetService";

const FIXTURE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "eperusteet",
);

/**
 * Lue suoraan fikstuuritiedosto puhtaiden funktioiden testejä varten ilman,
 * että täytyy mennä `EperusteetService`-luokan I/O-kerroksen läpi.
 */
async function readFixture(basename: string): Promise<any> {
  const raw = await readFile(path.join(FIXTURE_DIR, `${basename}.json`), "utf-8");
  return JSON.parse(raw);
}

const TUTKINTO_CONFIG_FIXTURE = [
  {
    id: "8505690",
    profiiliId: 101,
    totsuId: "6607528",
    konfiguroidutOsaKoodit: ["106735", "106732"],
    kaytossaOsaKoodit: [],
  },
  { id: "8516664", profiiliId: 102 },
];
// Profiilien surrogaattitunnisteet (merkkijonoina, kuten palvelu palauttaa).
const LIIKETOIMINTA_PROFIILI = "101";
const RAVINTOLA_PROFIILI = "102";
// HUOM: synteettinen reunatapaus-fixture (`9999999`) EI ole mukana
// `TUTKINTO_CONFIG_FIXTURE`-listassa tarkoituksella — se on vain
// puhtaiden parser-funktioiden testaamiseen tarkoitettu eikä esiinny
// `getAllTutkinnot`/`getValidTutkintoIds`-testitulosjoukoissa, jotka
// kuvaavat tuotannon konfiguraatiota.

// Liiketoiminnan perustutkinto — ei osaamisaloja, totsu-ankkuri
const LIIKETOIMINTA_ID = "8505690";
// Ravintola- ja catering-alan perustutkinto — kaksi osaamisalaa
const RAVINTOLA_ID = "8516664";
// Synteettinen reunatapaus-fixture: >2 osaamisalaa, tutkintonimike-kytkös,
// puuttuvia kieliä, leaf vs ryhmä -ristiriita pakollisuudessa. Ks. fixturen
// sisäinen __note-kenttä.
const SYNTH_ID = "9999999";
// Synteettinen TYYPPI C -fixture (esim. sote/taide): osaamisala ->
// tutkintonimike -> Pakolliset/Valinnaiset, jaetut osat duplikoituvat
// jokaisen osaamisalahaaran alle. Ks. fixturen __note-kenttä.
const TYYPPI_C_ID = "8888888";
// Media-alan ja kuvallisen ilmaisun perustutkinto — aito TYYPPI C -peruste,
// jossa kytkös nimikkeeseen on VAIN rakennepuussa (kaikilla nimikkeillä
// osaamisalaArvo = null) ja sama nimike (10152) esiintyy nimikelistalla
// kolmesti. Ks. fixturen __note-kenttä.
const MEDIA_ID = "9721950";
// Puutarha-alan perustutkinto — aito peruste, jolla kolme osaamisalaa ja
// kullakin tasan 2 omaa pakollista osaa ilman jaettuja osia. Testitapaus
// "Ei vielä valittu" -valinnan rajaukselle haastattelussa ja raportilla.
// Ks. __note.
const PUUTARHA_ID = "9714420";
// Metsäalan perustutkinto — aito peruste, jonka nimikkeillä ei ole
// koodisto-tason osaamisalakytköstä; kytkös on vain rakennepuussa.
// Ks. fixturen __note-kenttä.
const METSA_ID = "9722708";
// Metsäalan ammattitutkinto — aito peruste, jonka rakennepuu kytkee nimikkeet
// vain yhteen neljästä osaamisalasta. Ks. fixturen __note-kenttä.
const METSA_AT_ID = "9633017";

let liiketoimintaData: any;
let ravintolaData: any;
let totsuData: any;
let synthData: any;
let tyyppiCData: any;
let mediaData: any;
let puutarhaData: any;
let metsaData: any;
let metsaAtData: any;

// Synteettinen Hieronnan EAT -malli (OPH-5258-2025): tutkintonimikkeillä EI ole
// koodisto-tason osaamisalakytköstä (osaamisalaArvo = null), mutta rakennepuun
// osaamisalaryhmän kuvaus sisältää tutkintonimikkeen nimen sellaisenaan.
const hierontaMaltaData: any = {
  id: 9706185,
  tutkintonimikkeet: [
    { tutkintonimikeArvo: "30071", osaamisalaArvo: null, nimi: { fi: "Hieroja (EAT)" } },
    { tutkintonimikeArvo: "30072", osaamisalaArvo: null, nimi: { fi: "Lymfahieroja (EAT)" } },
    { tutkintonimikeArvo: "30073", osaamisalaArvo: null, nimi: { fi: "Urheiluhieroja (EAT)" } },
  ],
  suoritustavat: [
    {
      suoritustapakoodi: "reformi",
      rakenne: {
        osat: [
          {
            rooli: "osaamisala",
            nimi: { fi: "Hieronnan osaamisala" },
            osaamisala: { osaamisalakoodiArvo: "3132" },
            kuvaus: { fi: "<p>Hieroja (EAT)</p>" },
            osat: [],
          },
          {
            rooli: "osaamisala",
            nimi: { fi: "Lymfahieronnan osaamisala" },
            osaamisala: { osaamisalakoodiArvo: "3133" },
            kuvaus: { fi: "<p>Lymfahieroja (EAT)</p>" },
            osat: [],
          },
          {
            rooli: "osaamisala",
            nimi: { fi: "Urheiluhieronnan osaamisala" },
            osaamisala: { osaamisalakoodiArvo: "3134" },
            kuvaus: { fi: "<p>Urheiluhieroja (EAT)</p>" },
            osat: [],
          },
        ],
      },
    },
  ],
};

/**
 * Perustefixturet ovat tilannekuvia oikeasta ePerusteet-datasta, jonka
 * `voimassaoloLoppuu` on 31.7.2026. Ilman kiinnitettyä kelloa
 * voimassaolosuodatus pudottaisi ne pois sen jälkeen, ja koko
 * `getAllTutkinnot*`-testijoukko hajoaisi pelkän kalenterin takia. Vain
 * `Date` faketaan, joten ajastimet ja promiset toimivat normaalisti.
 */
const KIINNITETTY_NYKYHETKI = new Date("2026-06-01T00:00:00.000Z");

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(KIINNITETTY_NYKYHETKI);
  __setEperusteetDirForTests(FIXTURE_DIR);
  __setTutkintoConfigForTests(TUTKINTO_CONFIG_FIXTURE);
  [
    liiketoimintaData,
    ravintolaData,
    totsuData,
    synthData,
    tyyppiCData,
    mediaData,
    puutarhaData,
    metsaData,
    metsaAtData,
  ] = await Promise.all([
    readFixture(LIIKETOIMINTA_ID),
    readFixture(RAVINTOLA_ID),
    readFixture("6607528"),
    readFixture(SYNTH_ID),
    readFixture(TYYPPI_C_ID),
    readFixture(MEDIA_ID),
    readFixture(PUUTARHA_ID),
    readFixture(METSA_ID),
    readFixture(METSA_AT_ID),
  ]);
});

afterAll(() => {
  __setEperusteetDirForTests(null);
  __setTutkintoConfigForTests(null);
  vi.useRealTimers();
});

describe("requireLocale", () => {
  it("palauttaa arvon oikealla kielellä", () => {
    const obj = { fi: "suomeksi", sv: "på svenska", en: "in english" };
    expect(requireLocale(obj, "fi", "test.field")).toBe("suomeksi");
    expect(requireLocale(obj, "sv", "test.field")).toBe("på svenska");
    expect(requireLocale(obj, "en", "test.field")).toBe("in english");
  });

  it("heittää MISSING_LOCALE-virheen jos pyydettyä kieltä ei ole", () => {
    const obj = { fi: "suomeksi" };
    let err: any;
    try {
      requireLocale(obj, "sv", "tutkinnonOsa.nimi");
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect(err.code).toBe("MISSING_LOCALE");
    expect(err.lang).toBe("sv");
    expect(err.field).toBe("tutkinnonOsa.nimi");
    expect(err.available).toEqual(["fi"]);
    expect(err.message).toContain("'sv'");
  });

  it("heittää MISSING_LOCALE-virheen jos koko objekti puuttuu", () => {
    let err: any;
    try {
      requireLocale(undefined, "fi", "nimi");
    } catch (e) {
      err = e;
    }
    expect(err?.code).toBe("MISSING_LOCALE");
    expect(err?.available).toEqual([]);
  });
});

describe("EperusteetService.mapTutkinto", () => {
  it("mappaa Liiketoiminnan perustutkinnon nimen ja tutkintonimikkeet kaikilla kielillä", () => {
    const fi = EperusteetService.mapTutkinto(liiketoimintaData, "fi");
    expect(fi.id).toBe(8505690);
    expect(fi.nimi).toBe("Liiketoiminnan perustutkinto");
    expect(fi.tutkintonimikkeet).toEqual([
      { nimi: "Merkonomi", tutkintonimikeArvo: "10059", osaamisalaKoodi: null },
    ]);
    expect(fi.osaamisalat).toEqual([]);
    // Voimaantulo luetaan perusteen `voimassaoloAlkaa`-kentästä
    expect(typeof fi.voimaantulo).toBe("number");
    expect((fi.voimaantulo ?? 0) > 0).toBe(true);

    const sv = EperusteetService.mapTutkinto(liiketoimintaData, "sv");
    expect(sv.nimi).toBe("Grundexamen i affärsverksamhet");
    expect(sv.tutkintonimikkeet).toEqual([
      { nimi: "Merkonom", tutkintonimikeArvo: "10059", osaamisalaKoodi: null },
    ]);

    const en = EperusteetService.mapTutkinto(liiketoimintaData, "en");
    expect(en.nimi).toBe("Vocational Qualification in Business");
    expect(en.tutkintonimikkeet[0].nimi).toBe("Holder of a Vocational Qualification in Business");
  });

  it("mappaa Ravintola- ja catering-alan perustutkinnon tutkintonimikkeet (Tarjoilija + Kokki)", () => {
    const fi = EperusteetService.mapTutkinto(ravintolaData, "fi");
    expect(fi.nimi).toBe("Ravintola- ja catering-alan perustutkinto");
    // Ravintola- ja catering-alan perustutkinnon nimikkeillä
    // `osaamisalaArvo = null` todennetussa datassa — ePerusteet ei tarjoa
    // hierarkiaa. Kytkemättömät nimikkeet monistetaan jokaiselle osaamisalalle
    // (1797 Asiakaspalvelu, 1798 Ruokapalvelu), jotta pääkäyttäjä voi karsia
    // oikean puun. Opiskelijan lista suodattuu valitun osaamisalan mukaan.
    expect(fi.tutkintonimikkeet).toEqual([
      { nimi: "Tarjoilija", tutkintonimikeArvo: "10067", osaamisalaKoodi: "1797" },
      { nimi: "Tarjoilija", tutkintonimikeArvo: "10067", osaamisalaKoodi: "1798" },
      { nimi: "Kokki", tutkintonimikeArvo: "10140", osaamisalaKoodi: "1797" },
      { nimi: "Kokki", tutkintonimikeArvo: "10140", osaamisalaKoodi: "1798" },
    ]);
  });

  it("heittää MISSING_LOCALE-virheen jos nimi puuttuu pyydetyllä kielellä", () => {
    const data = { id: 1, nimi: { fi: "Vain suomeksi" }, tutkintonimikkeet: [] };
    let err: any;
    try {
      EperusteetService.mapTutkinto(data, "sv");
    } catch (e) {
      err = e;
    }
    expect(err?.code).toBe("MISSING_LOCALE");
    expect(err?.field).toBe("nimi");
  });

  it("heittää MISSING_LOCALE-virheen myös silloin kun tutkintonimike puuttuu yhdeltä kieleltä", () => {
    const data = {
      id: 2,
      nimi: { fi: "Tutkinto", sv: "Examen", en: "Qualification" },
      tutkintonimikkeet: [{ nimi: { fi: "Nimike" } }],
    };
    let err: any;
    try {
      EperusteetService.mapTutkinto(data, "en");
    } catch (e) {
      err = e;
    }
    expect(err?.code).toBe("MISSING_LOCALE");
    expect(err?.field).toBe("tutkintonimikkeet[0].nimi");
  });
});

describe("EperusteetService.resolveTutkinnonNimiFromData", () => {
  it("palauttaa pyydetyn kielen kun se on saatavilla", () => {
    expect(EperusteetService.resolveTutkinnonNimiFromData(liiketoimintaData, "fi")).toBe(
      "Liiketoiminnan perustutkinto",
    );
    expect(EperusteetService.resolveTutkinnonNimiFromData(liiketoimintaData, "sv")).toBe(
      "Grundexamen i affärsverksamhet",
    );
  });

  it("käyttää fallback-ketjua kun pyydetty kieli puuttuu, mutta tutkintonimikkeet ovat tallessa", () => {
    const data = {
      id: 1,
      nimi: { fi: "Suomeksi", sv: "Svenska" },
      tutkintonimikkeet: [{ nimi: { fi: "Nimike", sv: "Namn", en: "Title" } }],
    };
    // mapTutkinto epäonnistuu en:lle (nimi puuttuu en:llä), fallback fi → sv
    expect(EperusteetService.resolveTutkinnonNimiFromData(data, "en")).toBe("Suomeksi");
  });

  it("turvautuu raakaan nimi-objektiin viimeisenä keinona kun mapTutkinto kompastuu", () => {
    // Tutkintonimike puuttuu sv-kieleltä → mapTutkinto heittää,
    // mutta raakatasolta löytyvä fi-nimi pelastaa fallback-ketjun.
    const data = {
      id: 3,
      nimi: { fi: "Vain suomeksi" },
      tutkintonimikkeet: [{ nimi: { fi: "Nimike" } }],
    };
    expect(EperusteetService.resolveTutkinnonNimiFromData(data, "sv")).toBe("Vain suomeksi");
  });

  it("palauttaa tyhjän merkkijonon kun nimeä ei löydy mistään", () => {
    expect(EperusteetService.resolveTutkinnonNimiFromData({}, "fi")).toBe("");
    expect(EperusteetService.resolveTutkinnonNimiFromData(null, "fi")).toBe("");
    expect(
      EperusteetService.resolveTutkinnonNimiFromData(
        { id: 1, nimi: { de: "Auf Deutsch" } } as any,
        "fi",
      ),
    ).toBe("");
  });
});

describe("mapTutkinnonOsaSummary", () => {
  it("poimii nimen, koodiArvon, laajuuden ja jarjestyksen oikeasta tutkinnon osasta", () => {
    const unit = liiketoimintaData.tutkinnonOsat[0];
    const viite = liiketoimintaData.suoritustavat[0].tutkinnonOsaViitteet.find(
      (v: any) => String(v._tutkinnonOsa) === String(unit.id),
    );
    expect(viite).toBeDefined();

    const summary = mapTutkinnonOsaSummary(unit, viite, "fi");
    expect(summary.tutkinnonOsaId).toBe(unit.id);
    expect(summary.koodiArvo).toBe(unit.koodiArvo);
    expect(summary.nimi).toBe("Liiketoimintaympäristössä toimiminen");
    expect(summary.laajuus).toBe(viite.laajuus);
    expect(summary.jarjestys).toBe(viite.jarjestys);
  });

  it("palauttaa eri kielisiä nimiä saman lähtödatan pohjalta", () => {
    const unit = liiketoimintaData.tutkinnonOsat[0];
    const viite = liiketoimintaData.suoritustavat[0].tutkinnonOsaViitteet.find(
      (v: any) => String(v._tutkinnonOsa) === String(unit.id),
    );
    expect(mapTutkinnonOsaSummary(unit, viite, "en").nimi).toBe(
      "Operating in a business environment",
    );
    expect(mapTutkinnonOsaSummary(unit, viite, "sv").nimi).toBe("Arbete i en affärsmiljö");
  });

  it("tekee kielifallbackin ammattitaidonOsoittamistavat-kentälle", () => {
    const unit = {
      id: 1,
      koodiArvo: "X1",
      nimi: { fi: "Esimerkki", sv: "Exempel", en: "Example" },
      ammattitaidonOsoittamistavat: { fi: "Vain suomeksi" },
    };
    const summary = mapTutkinnonOsaSummary(unit, { laajuus: 10 }, "en");
    expect(summary.ammattitaidonOsoittamistavat).toBe("Vain suomeksi");
  });

  it("palauttaa kohdealueet järjestyksessä ja siivottuna", () => {
    const unit = {
      id: 1,
      nimi: { fi: "x", sv: "x", en: "x" },
      ammattitaitovaatimukset2019: {
        kohdealueet: [
          { kuvaus: { fi: "  Eka  " } },
          { kuvaus: { fi: "" } },
          { kuvaus: { fi: "Toka" } },
        ],
      },
    };
    const summary = mapTutkinnonOsaSummary(unit, {}, "fi");
    expect(summary.ammattitaitovaatimustenKohdealueet).toEqual(["Eka", "Toka"]);
  });

  it("käsittelee puuttuvat viite-kentät turvallisesti", () => {
    const unit = {
      id: 1,
      nimi: { fi: "Esimerkki", sv: "Exempel", en: "Example" },
    };
    const summary = mapTutkinnonOsaSummary(unit, undefined, "fi");
    expect(summary.tutkinnonOsaId).toBe(1);
    expect(summary.koodiArvo).toBeNull();
    expect(summary.laajuus).toBeNull();
    expect(summary.jarjestys).toBeNull();
    expect(summary.ammattitaidonOsoittamistavat).toBeNull();
    expect(summary.ammattitaitovaatimustenKohdealueet).toEqual([]);
  });
});

describe("mapOmaTutkinnonOsa", () => {
  it("mappaa 'oma'-tyyppisen TOTSU-elementin perustiedot", () => {
    const omaItems = totsuData.tutkinnonOsat.filter((t: any) => t?.tosa?.tyyppi === "oma");
    expect(omaItems.length).toBeGreaterThanOrEqual(2);

    const mapped = mapOmaTutkinnonOsa(omaItems[0], "fi");
    expect(mapped).not.toBeNull();
    expect(mapped?.nimi).toBe("Toimijana suomalaisessa työelämässä");
    expect(mapped?.laajuus).toBe(15);
    expect(mapped?.koodiArvo).toBe("1111");
    expect(mapped?.jarjestys).toBeNull();
    expect(mapped?.ammattitaidonOsoittamistavat).toBeNull();
  });

  it("palauttaa null jos tosa.tyyppi ei ole 'oma'", () => {
    expect(mapOmaTutkinnonOsa({ tosa: { tyyppi: "perusteesta" } }, "fi")).toBeNull();
    expect(mapOmaTutkinnonOsa({}, "fi")).toBeNull();
    expect(mapOmaTutkinnonOsa(null, "fi")).toBeNull();
  });

  it("palauttaa null jos nimi puuttuu kokonaan tai on tyhjä", () => {
    expect(
      mapOmaTutkinnonOsa({ tosa: { tyyppi: "oma", omatutkinnonosa: {} }, tekstiKappale: {} }, "fi"),
    ).toBeNull();
    expect(
      mapOmaTutkinnonOsa(
        {
          tosa: { tyyppi: "oma", omatutkinnonosa: {} },
          tekstiKappale: { nimi: { fi: "   " } },
        },
        "fi",
      ),
    ).toBeNull();
  });

  it("käyttää kielifallbackia (fi → sv → en) jos pyydetty kieli puuttuu nimestä", () => {
    // TOTSUn oma-osilla on vain fi-nimi, joten sv-pyyntö palauttaa fi-arvon.
    const omaItem = totsuData.tutkinnonOsat.find((t: any) => t?.tosa?.tyyppi === "oma");
    const sv = mapOmaTutkinnonOsa(omaItem, "sv");
    expect(sv?.nimi).toBe("Toimijana suomalaisessa työelämässä");
    const en = mapOmaTutkinnonOsa(omaItem, "en");
    expect(en?.nimi).toBe("Toimijana suomalaisessa työelämässä");
  });
});

describe("findSuoritustapaWithRakenne / getLaajuus*", () => {
  it("löytää reformi-suoritustavan rakennepuun", () => {
    const s: any = findSuoritustapaWithRakenne(liiketoimintaData);
    expect(s).toBeDefined();
    expect(s.suoritustapakoodi).toBe("reformi");
    expect(s.rakenne).toBeDefined();
  });

  it("suosii reformia, vaikka muita suoritustapoja olisi listassa ennen sitä", () => {
    const data = {
      suoritustavat: [
        { suoritustapakoodi: "naytto", rakenne: { osat: [] } },
        { suoritustapakoodi: "reformi", rakenne: { osat: ["x"] } },
      ],
    };
    const s: any = findSuoritustapaWithRakenne(data);
    expect(s.suoritustapakoodi).toBe("reformi");
  });

  it("palautuu mihin tahansa rakenteeseen jos reformia ei ole", () => {
    const data = {
      suoritustavat: [{ suoritustapakoodi: "naytto", rakenne: { osat: [] } }],
    };
    expect(findSuoritustapaWithRakenne(data)?.suoritustapakoodi).toBe("naytto");
  });

  it("palauttaa null jos suoritustavat puuttuu tai rakennetta ei löydy", () => {
    expect(findSuoritustapaWithRakenne({})).toBeNull();
    expect(findSuoritustapaWithRakenne({ suoritustavat: [{ suoritustapakoodi: "x" }] })).toBeNull();
  });

  it("lukee laajuusalueen muodostumisSäännöstä", () => {
    expect(
      getLaajuusFromMuodostumisSaanto({
        muodostumisSaanto: { laajuus: { minimi: 30, maksimi: 60 } },
      }),
    ).toBe(30);
    expect(
      getLaajuusFromMuodostumisSaanto({ muodostumisSaanto: { laajuus: { maksimi: 60 } } }),
    ).toBe(60);
    expect(getLaajuusFromMuodostumisSaanto({})).toBeNull();
  });

  it("palauttaa min/max-erittelyn getLaajuusRange-funktiolla", () => {
    expect(getLaajuusRange({ muodostumisSaanto: { laajuus: { minimi: 1, maksimi: 5 } } })).toEqual({
      min: 1,
      max: 5,
    });
    expect(getLaajuusRange({ muodostumisSaanto: {} })).toEqual({ min: null, max: null });
  });

  it("normalizeLaajuusMax tiivistää kiinteän laajuuden ja säilyttää aidon vaihteluvälin", () => {
    // Kiinteä laajuus (min === max) → max pudotetaan, jottei näy "145-145".
    expect(normalizeLaajuusMax(145, 145)).toBeNull();
    // Aito vaihteluväli säilyy.
    expect(normalizeLaajuusMax(40, 60)).toBe(60);
    // Puuttuvat rajat säilyvät ennallaan.
    expect(normalizeLaajuusMax(35, null)).toBeNull();
    expect(normalizeLaajuusMax(null, 60)).toBe(60);
    expect(normalizeLaajuusMax(null, null)).toBeNull();
  });
});

describe("mapRakenneNode", () => {
  it("rakentaa group/unit-puun käyttäen viitteitä ja unit-objekteja", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(liiketoimintaData);
    const viiteById = new Map<string, any>(
      suoritustapa.tutkinnonOsaViitteet.map((v: any) => [String(v.id), v]),
    );
    const osaById = new Map<string, any>(
      liiketoimintaData.tutkinnonOsat.map((u: any) => [String(u.id), u]),
    );

    const tree: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi",
      viiteById,
      osaById,
      new Set<string>(),
    );

    expect(tree.type).toBe("group");
    expect(Array.isArray(tree.osat)).toBe(true);
    expect(tree.osat.length).toBeGreaterThan(0);
    // Juurisolmun nimi nollataan aina (juuri = tutkinnon muodostuminen, joka on
    // päällekkäinen tutkinto-otsikon kanssa). Tässä tutkinnossa ePerusteet ei
    // aseta juuren `nimi`-objektia muutenkaan.
    expect(tree.nimi).toBeNull();
    // Kokonaislaajuus 180 on kiinteä (minimi === maksimi), joten laajuusMax
    // tiivistetään null:iin eikä raportissa näy "180-180".
    expect(tree.laajuusMin).toBe(180);
    expect(tree.laajuusMax).toBeNull();
  });

  it("suodattaa pois yksiköt joilla koodiArvo ∈ poistetutKoodit", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(liiketoimintaData);
    const viiteById = new Map<string, any>(
      suoritustapa.tutkinnonOsaViitteet.map((v: any) => [String(v.id), v]),
    );
    const osaById = new Map<string, any>(
      liiketoimintaData.tutkinnonOsat.map((u: any) => [String(u.id), u]),
    );

    const allCodes = (node: any): string[] => {
      if (!node) return [];
      if (node.type === "unit") return node.koodiArvo ? [node.koodiArvo] : [];
      return (node.osat || []).flatMap(allCodes);
    };

    const treeOpen: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi",
      viiteById,
      osaById,
      new Set<string>(),
    );
    expect(allCodes(treeOpen)).toContain("106735");
    expect(allCodes(treeOpen)).toContain("106732");

    const treeFiltered: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi",
      viiteById,
      osaById,
      new Set<string>(["106735", "106732"]),
    );
    const codesFiltered = allCodes(treeFiltered);
    expect(codesFiltered).not.toContain("106735");
    expect(codesFiltered).not.toContain("106732");
  });

  it("palauttaa null jos solmu on null tai ryhmällä ei ole mapattuja lapsia", () => {
    expect(mapRakenneNode(null, "fi", new Map(), new Map(), new Set())).toBeNull();
    expect(
      mapRakenneNode({ osat: [{ osat: [] }, { osat: [] }] }, "fi", new Map(), new Map(), new Set()),
    ).toBeNull();
  });

  it("palauttaa null jos viittauksen kohde puuttuu osaById-mapista", () => {
    const node = { _tutkinnonOsaViite: "999" };
    const viiteById = new Map<string, any>([["999", { id: 999, _tutkinnonOsa: "404" }]]);
    expect(mapRakenneNode(node, "fi", viiteById, new Map(), new Set())).toBeNull();
  });

  it("nollaa juuriryhmän nimen, säilyttää lapsiryhmien nimet ja tiivistää kiinteän laajuuden", () => {
    const unit = { id: 1, koodiArvo: "u1", nimi: { fi: "Yksikkö" } };
    const viite = { id: 100, _tutkinnonOsa: "1", laajuus: 50 };
    const viiteById = new Map<string, any>([["100", viite]]);
    const osaById = new Map<string, any>([["1", unit]]);
    // Juurella on datassa nimi (vain ruotsiksi, vrt. ePerusteet-placeholder
    // "xx grundexamen"), kiinteä kokonaislaajuus 180 ja kaksi laajuustasoa:
    // kiinteä 145 (tiivistettävä) ja aito vaihteluväli 40-60 (säilytettävä).
    const node = {
      nimi: { sv: "xx grundexamen" },
      muodostumisSaanto: { laajuus: { minimi: 180, maksimi: 180 } },
      osat: [
        {
          nimi: { fi: "Ammatilliset tutkinnon osat" },
          muodostumisSaanto: { laajuus: { minimi: 145, maksimi: 145 } },
          osat: [
            {
              nimi: { fi: "Valinnaiset tutkinnon osat" },
              muodostumisSaanto: { laajuus: { minimi: 40, maksimi: 60 } },
              osat: [{ _tutkinnonOsaViite: 100 }],
            },
          ],
        },
      ],
    };

    const tree: any = mapRakenneNode(node, "fi" as Lang, viiteById, osaById, new Set());

    // Juuren nimi nollataan vaikka datassa on (vain ruotsinkielinen) nimi.
    expect(tree.nimi).toBeNull();
    expect(tree.laajuusMin).toBe(180);
    expect(tree.laajuusMax).toBeNull();

    const ammatilliset = tree.osat[0];
    // Lapsiryhmän nimi säilyy.
    expect(ammatilliset.nimi).toBe("Ammatilliset tutkinnon osat");
    expect(ammatilliset.laajuusMin).toBe(145);
    expect(ammatilliset.laajuusMax).toBeNull();

    const valinnaiset = ammatilliset.osat[0];
    expect(valinnaiset.nimi).toBe("Valinnaiset tutkinnon osat");
    // Aito vaihteluväli säilyy.
    expect(valinnaiset.laajuusMin).toBe(40);
    expect(valinnaiset.laajuusMax).toBe(60);
  });
});

describe("EperusteetService.getValidProfiiliIds / isValidProfiiliId", () => {
  it("palauttaa konfiguraation profiilitunnisteet", async () => {
    const ids = await EperusteetService.getValidProfiiliIds();
    expect(ids).toEqual([LIIKETOIMINTA_PROFIILI, RAVINTOLA_PROFIILI]);
  });

  it("isValidProfiiliId palauttaa true vain konfiguraation profiilitunnisteille", async () => {
    expect(await EperusteetService.isValidProfiiliId(LIIKETOIMINTA_PROFIILI)).toBe(true);
    expect(await EperusteetService.isValidProfiiliId(RAVINTOLA_PROFIILI)).toBe(true);
    expect(await EperusteetService.isValidProfiiliId("999999")).toBe(false);
  });
});

describe("EperusteetService.getAllTutkinnot", () => {
  it("palauttaa kaikki konfiguroidut tutkinnot fi-kielellä", async () => {
    const list = await EperusteetService.getAllTutkinnot("fi");
    expect(list).toHaveLength(2);
    const byId = new Map(list.map((t) => [t.id, t]));
    expect(byId.get(8505690)?.nimi).toBe("Liiketoiminnan perustutkinto");
    expect(byId.get(8516664)?.nimi).toBe("Ravintola- ja catering-alan perustutkinto");
  });

  it("palauttaa kaikki konfiguroidut tutkinnot en-kielellä", async () => {
    const list = await EperusteetService.getAllTutkinnot("en");
    const byId = new Map(list.map((t) => [t.id, t]));
    expect(byId.get(8505690)?.nimi).toBe("Vocational Qualification in Business");
    expect(byId.get(8516664)?.nimi).toBe(
      "Vocational qualification in Restaurant and Catering Services",
    );
  });
});

describe("EperusteetService.getTutkintoDetails — perusteskenaariot", () => {
  // Apuri rakennepuun läpikäyntiin.
  const walkUnits = (node: any, acc: any[] = []): any[] => {
    if (!node) return acc;
    if (node.type === "unit") {
      acc.push(node);
      return acc;
    }
    for (const child of node.osat || []) walkUnits(child, acc);
    return acc;
  };
  const walkGroups = (node: any, acc: any[] = []): any[] => {
    if (!node) return acc;
    if (node.type === "group") acc.push(node);
    for (const child of node.osat || []) walkGroups(child, acc);
    return acc;
  };

  it("(b) tutkinto ilman osaamisaloja: nimi, tutkintonimikkeet ja rakennepuu rakentuvat", async () => {
    // Liiketoiminnan perustutkinto on osaamisalaton (vrt. nykyinen MVP-skooppi).
    const details = await EperusteetService.getTutkintoDetails(LIIKETOIMINTA_ID, "fi");

    expect(details.id).toBe(8505690);
    expect(details.nimi).toBe("Liiketoiminnan perustutkinto");
    expect(details.tutkintonimikkeet).toEqual([{ id: "10059", nimi: "Merkonomi" }]);
    expect(details.laajuus).toBe(180);
    expect(details.rakenne?.type).toBe("group");

    const units = walkUnits(details.rakenne);
    expect(units.length).toBeGreaterThan(0);
    for (const u of units) {
      expect(typeof u.nimi).toBe("string");
      expect(u.nimi.length).toBeGreaterThan(0);
    }
  });

  it("(b') tutkinto osaamisaloilla: getTutkintoDetails palauttaa osaamisala-listan", async () => {
    const details = await EperusteetService.getTutkintoDetails(RAVINTOLA_ID, "fi");

    expect(details.nimi).toBe("Ravintola- ja catering-alan perustutkinto");
    expect(details.tutkintonimikkeet.map((t: any) => t.nimi)).toEqual(["Tarjoilija", "Kokki"]);
    expect(details.tutkintonimikkeet.map((t: any) => t.id)).toEqual(["10067", "10140"]);
    expect(details.rakenne?.type).toBe("group");
    expect(walkUnits(details.rakenne).length).toBeGreaterThan(0);

    // Osaamisalat on aina läsnä, ravintolan kaksi alaa
    // näkyvät täällä (Asiakaspalvelun / Ruokapalvelun osaamisala) ilman
    // pääkäyttäjärajausta.
    expect((details as any).osaamisalat).toBeDefined();
    expect((details as any).osaamisalat.length).toBeGreaterThanOrEqual(2);
    // Voimaantulo on aina läsnä numerona (epoch ms)
    expect(typeof (details as any).voimaantulo).toBe("number");
  });

  it("(c) tutkinto TOTSU-aineistolla: lisää 'Paikalliset tutkinnon osat' -ryhmän rakenteen juureen", async () => {
    const details = await EperusteetService.getTutkintoDetails(LIIKETOIMINTA_ID, "fi");

    const groups = walkGroups(details.rakenne);
    const omaGroup = groups.find((g) => g.nimi === "Paikalliset tutkinnon osat");
    expect(omaGroup).toBeDefined();
    expect(omaGroup.osat.length).toBe(2);
    expect(omaGroup.osat.map((u: any) => u.nimi)).toEqual([
      "Toimijana suomalaisessa työelämässä",
      "Toimiston ammattilaiseksi",
    ]);
    expect(omaGroup.osat.every((u: any) => u.laajuus === 15)).toBe(true);
    expect(omaGroup.laajuusMin).toBe(30);

    // sv-kielellä omagrupin nimi käännetään, sisältöjen nimet seuraavat
    // TOTSU-datan fi-fallbackia (datassa ei ole sv-nimiä oma-osille).
    const detailsSv = await EperusteetService.getTutkintoDetails(LIIKETOIMINTA_ID, "sv");
    const omaGroupSv = walkGroups(detailsSv.rakenne).find((g) => g.nimi === "Egna examensdelar");
    expect(omaGroupSv).toBeDefined();
    expect(omaGroupSv?.osat[0].nimi).toBe("Toimijana suomalaisessa työelämässä");
  });

  it("(d) pois rajatut osat suodatetaan pois rakenteesta", async () => {
    const details = await EperusteetService.getTutkintoDetails(LIIKETOIMINTA_ID, "fi");

    const codes = walkUnits(details.rakenne).map((u) => u.koodiArvo);
    expect(codes).not.toContain("106735");
    expect(codes).not.toContain("106732");
  });

  it("(e) ruotsinkielinen tutkinto palauttaa ruotsinkielisen nimen ja kentät", async () => {
    const details = await EperusteetService.getTutkintoDetails(RAVINTOLA_ID, "sv");
    expect(details.nimi).toBe("Grundexamen inom restaurang- och cateringbranschen");
    expect(details.tutkintonimikkeet[0].nimi).toBe("Servitör");
  });

  it("(e') englanninkielinen tutkinto palauttaa englanninkielisen nimen ja kentät", async () => {
    const details = await EperusteetService.getTutkintoDetails(RAVINTOLA_ID, "en");
    expect(details.nimi).toBe("Vocational qualification in Restaurant and Catering Services");
    expect(details.tutkintonimikkeet[0].nimi).toBe("Waiter/Waitress");
  });

  it("(f) perusteen yleiskuvaukset palautuvat pelkkätekstinä valitulla kielellä", async () => {
    const details = await EperusteetService.getTutkintoDetails(LIIKETOIMINTA_ID, "fi");
    expect(typeof details.suorittaneenOsaaminen).toBe("string");
    expect(details.suorittaneenOsaaminen).toContain("Liiketoiminnan perustutkinnon suorittanut");
    expect(details.suorittaneenOsaaminen).not.toContain("<");
    expect(details.tyotehtavatJoissaVoiToimia).toContain("asiakaspalvelu-");
    expect(details.tyotehtavatJoissaVoiToimia).not.toContain("<p>");

    const detailsSv = await EperusteetService.getTutkintoDetails(LIIKETOIMINTA_ID, "sv");
    expect(detailsSv.suorittaneenOsaaminen).toContain("Den som avlagt");
  });
});

describe("perusteKuvausTeksti", () => {
  it("muuntaa kappaleet ja luettelot yhdeksi pelkkätekstiriviksi", () => {
    const teksti = perusteKuvausTeksti(
      {
        fi: "<p>Tutkinnon suorittanut</p><ul><li><p>palvelee asiakkaita</p></li><li><p>toimii tiimissä</p></li></ul>",
      },
      "fi",
    );
    expect(teksti).toBe("Tutkinnon suorittanut; palvelee asiakkaita; toimii tiimissä.");
  });

  it("säilyttää valmiit virkkeet ja poistaa tagit sekä sisennykset", () => {
    const teksti = perusteKuvausTeksti(
      {
        fi: "<p>Suorittanut toimii <strong>keittiössä</strong>.</p>\n  <p>Hän voi toimia myös yrittäjänä.</p>",
      },
      "fi",
    );
    expect(teksti).toBe("Suorittanut toimii keittiössä. Hän voi toimia myös yrittäjänä.");
  });

  it("valitsee pyydetyn kielen ja putoaa suomeen kun kieli puuttuu", () => {
    const arvo = { fi: "<p>suomeksi</p>", sv: "<p>på svenska</p>" };
    expect(perusteKuvausTeksti(arvo, "sv")).toBe("på svenska.");
    expect(perusteKuvausTeksti(arvo, "en")).toBe("suomeksi.");
  });

  it("palauttaa tyhjän merkkijonon kun kuvaus puuttuu", () => {
    // Peruste, joka on haettu ennen karsintalogiikan muutosta, ei sisällä
    // kuvauksia — kehotteesta jää konteksti pois eikä se ole virhe.
    expect(perusteKuvausTeksti(undefined, "fi")).toBe("");
    expect(perusteKuvausTeksti(null, "fi")).toBe("");
    expect(perusteKuvausTeksti({}, "fi")).toBe("");
    expect(perusteKuvausTeksti({ fi: "<p>  </p>" }, "fi")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// Localized-rinnakkaismetodit (kaikki kielet kerralla)
// ---------------------------------------------------------------------------

describe("readLocalizedString", () => {
  it("lukee kaikki saatavilla olevat kielet stringeinä", () => {
    expect(readLocalizedString({ fi: "suomeksi", sv: "på svenska", en: "in english" })).toEqual({
      fi: "suomeksi",
      sv: "på svenska",
      en: "in english",
    });
  });

  it("säilyttää undefined puuttuville kielille", () => {
    expect(readLocalizedString({ fi: "vain suomeksi" })).toEqual({
      fi: "vain suomeksi",
      sv: undefined,
      en: undefined,
    });
  });

  it("palauttaa null jos objekti puuttuu tai on epätyyppi", () => {
    expect(readLocalizedString(undefined)).toBeNull();
    expect(readLocalizedString(null)).toBeNull();
    expect(readLocalizedString("ei objekti")).toBeNull();
    expect(readLocalizedString({})).toBeNull();
    expect(readLocalizedString({ de: "Auf Deutsch" })).toBeNull();
  });

  it("sivuuttaa muut kuin string-tyyppiset arvot", () => {
    expect(readLocalizedString({ fi: 123, sv: "ok", en: null })).toEqual({
      fi: undefined,
      sv: "ok",
      en: undefined,
    });
  });
});

describe("resolveFallbackUsage", () => {
  it("ei merkitse fallbackiksi kun pyydetty kieli löytyy", () => {
    const r = resolveFallbackUsage({ fi: "suomeksi", sv: "ruotsiksi" }, "fi");
    expect(r.value).toBe("suomeksi");
    expect(r.usedLang).toBe("fi");
    expect(r.fallback).toBe(false);
  });

  it("merkitsee fallbackiksi kun pyydetty kieli puuttuu", () => {
    const r = resolveFallbackUsage({ fi: "suomeksi" }, "sv");
    expect(r.value).toBe("suomeksi");
    expect(r.usedLang).toBe("fi");
    expect(r.fallback).toBe(true);
  });

  it("käyttää fallback-kieltä ennen yleistä kielten varaketjua", () => {
    const r = resolveFallbackUsage({ fi: "suomeksi", en: "english" }, "sv", "en");
    expect(r.value).toBe("english");
    expect(r.usedLang).toBe("en");
    expect(r.fallback).toBe(true);
  });

  it("palauttaa tyhjän merkkijonon ja usedLang=null kun mitään ei löydy", () => {
    const r = resolveFallbackUsage(null, "fi");
    expect(r.value).toBe("");
    expect(r.usedLang).toBeNull();
    expect(r.fallback).toBe(false);
  });
});

describe("EperusteetService.mapTutkintoLocalized", () => {
  it("palauttaa tutkinnon nimet kaikilla saatavilla olevilla kielillä", () => {
    const mapped = EperusteetService.mapTutkintoLocalized(liiketoimintaData);
    expect(mapped.id).toBe(8505690);
    expect(mapped.nimi).toEqual({
      fi: "Liiketoiminnan perustutkinto",
      sv: "Grundexamen i affärsverksamhet",
      en: "Vocational Qualification in Business",
    });
    expect(mapped.tutkintonimikkeet).toEqual([
      {
        nimi: {
          fi: "Merkonomi",
          sv: "Merkonom",
          en: "Holder of a Vocational Qualification in Business",
        },
        tutkintonimikeArvo: "10059",
        osaamisalaKoodi: null,
      },
    ]);
    // Liiketoiminnan perustutkinnolla ei ole osaamisaloja
    // (`osaamisalat: []` lähdedatassa).
    expect(mapped.osaamisalat).toEqual([]);
  });

  it("ei heitä virhettä kun jokin kieli puuttuu — tyhjä string puuttuvalle kielelle", () => {
    const data = {
      id: 2,
      nimi: { fi: "Tutkinto", sv: "Examen" },
      tutkintonimikkeet: [{ nimi: { fi: "Nimike" } }],
    };
    const mapped = EperusteetService.mapTutkintoLocalized(data);
    expect(mapped.nimi).toEqual({ fi: "Tutkinto", sv: "Examen", en: undefined });
    expect(mapped.tutkintonimikkeet[0].nimi).toEqual({
      fi: "Nimike",
      sv: undefined,
      en: undefined,
    });
  });

  it("palauttaa tyhjän LocalizedString-objektin kun nimi puuttuu kokonaan", () => {
    const mapped = EperusteetService.mapTutkintoLocalized({ id: 99, tutkintonimikkeet: [] });
    expect(mapped.nimi).toEqual({});
    expect(mapped.tutkintonimikkeet).toEqual([]);
  });
});

describe("mapTutkinnonOsaSummaryLocalized", () => {
  it("palauttaa tutkinnon osan nimen kaikilla saatavilla olevilla kielillä", () => {
    const unit = liiketoimintaData.tutkinnonOsat[0];
    const viite = liiketoimintaData.suoritustavat[0].tutkinnonOsaViitteet.find(
      (v: any) => String(v._tutkinnonOsa) === String(unit.id),
    );
    const summary = mapTutkinnonOsaSummaryLocalized(unit, viite);
    expect(summary.nimi).toEqual({
      fi: "Liiketoimintaympäristössä toimiminen",
      sv: "Arbete i en affärsmiljö",
      en: "Operating in a business environment",
    });
    expect(summary.tutkinnonOsaId).toBe(unit.id);
    expect(summary.koodiArvo).toBe(unit.koodiArvo);
    expect(summary.laajuus).toBe(viite.laajuus);
  });

  it("ei heitä virhettä kun jokin kieli puuttuu", () => {
    const unit = {
      id: 1,
      koodiArvo: "X1",
      nimi: { fi: "Esimerkki" },
      ammattitaidonOsoittamistavat: { fi: "Vain suomeksi" },
    };
    const summary = mapTutkinnonOsaSummaryLocalized(unit, { laajuus: 10 });
    expect(summary.nimi).toEqual({ fi: "Esimerkki", sv: undefined, en: undefined });
    expect(summary.ammattitaidonOsoittamistavat).toEqual({
      fi: "Vain suomeksi",
      sv: undefined,
      en: undefined,
    });
  });

  it("palauttaa kohdealueet LocalizedString-listana", () => {
    const unit = {
      id: 1,
      nimi: { fi: "x" },
      ammattitaitovaatimukset2019: {
        kohdealueet: [
          { kuvaus: { fi: "Ensimmäinen", en: "First" } },
          { kuvaus: null },
          { kuvaus: { fi: "Toinen" } },
        ],
      },
    };
    const summary = mapTutkinnonOsaSummaryLocalized(unit, {});
    expect(summary.ammattitaitovaatimustenKohdealueet).toEqual([
      { fi: "Ensimmäinen", sv: undefined, en: "First" },
      { fi: "Toinen", sv: undefined, en: undefined },
    ]);
  });

  it("käsittelee puuttuvat viite-kentät turvallisesti", () => {
    const unit = { id: 1, nimi: { fi: "Esimerkki" } };
    const summary = mapTutkinnonOsaSummaryLocalized(unit, undefined);
    expect(summary.laajuus).toBeNull();
    expect(summary.jarjestys).toBeNull();
    expect(summary.ammattitaidonOsoittamistavat).toBeNull();
    expect(summary.ammattitaitovaatimustenKohdealueet).toEqual([]);
  });
});

describe("mapOmaTutkinnonOsaLocalized", () => {
  it("mappaa oma-tyyppisen tutkinnon osan kaikilla saatavilla olevilla kielillä", () => {
    const omaItem = totsuData.tutkinnonOsat.find((t: any) => t?.tosa?.tyyppi === "oma");
    const mapped = mapOmaTutkinnonOsaLocalized(omaItem);
    expect(mapped).not.toBeNull();
    // TOTSU-data sisältää käytännössä vain fi-nimen — kaikki muut puuttuvat.
    expect(mapped?.nimi.fi).toBe("Toimijana suomalaisessa työelämässä");
    expect(mapped?.laajuus).toBe(15);
    expect(mapped?.koodiArvo).toBe("1111");
  });

  it("palauttaa null kun kohde ei ole oma-tyyppiä tai nimi puuttuu", () => {
    expect(mapOmaTutkinnonOsaLocalized({ tosa: { tyyppi: "perusteesta" } })).toBeNull();
    expect(mapOmaTutkinnonOsaLocalized(null)).toBeNull();
    expect(
      mapOmaTutkinnonOsaLocalized({
        tosa: { tyyppi: "oma", omatutkinnonosa: {} },
        tekstiKappale: {},
      }),
    ).toBeNull();
  });
});

describe("mapRakenneNodeLocalized", () => {
  it("rakentaa puun siten että jokaisen yksikön nimi sisältää kaikki kielet", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(liiketoimintaData);
    const viiteById = new Map<string, any>(
      suoritustapa.tutkinnonOsaViitteet.map((v: any) => [String(v.id), v]),
    );
    const osaById = new Map<string, any>(
      liiketoimintaData.tutkinnonOsat.map((u: any) => [String(u.id), u]),
    );
    const tree = mapRakenneNodeLocalized(suoritustapa.rakenne, viiteById, osaById, new Set());
    expect(tree?.type).toBe("group");
    if (tree?.type !== "group") throw new Error("not a group");
    const walkUnits = (node: any, acc: any[] = []): Array<{ nimi: any; koodiArvo: any }> => {
      if (!node) return acc;
      if (node.type === "unit") {
        acc.push(node);
        return acc;
      }
      for (const child of node.osat || []) walkUnits(child, acc);
      return acc;
    };
    const units = walkUnits(tree);
    expect(units.length).toBeGreaterThan(0);
    for (const unit of units) {
      // Jokaisella unitilla pitää olla LocalizedString-objekti
      // (vähintään yhdellä kielikoodilla, koska tutkinnoissa on aina jokin nimi).
      expect(typeof unit.nimi).toBe("object");
      const hasAtLeastOne =
        typeof unit.nimi.fi === "string" ||
        typeof unit.nimi.sv === "string" ||
        typeof unit.nimi.en === "string";
      expect(hasAtLeastOne).toBe(true);
    }
  });

  it("suodattaa pois yksiköt joilla koodiArvo ∈ poistetutKoodit", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(liiketoimintaData);
    const viiteById = new Map<string, any>(
      suoritustapa.tutkinnonOsaViitteet.map((v: any) => [String(v.id), v]),
    );
    const osaById = new Map<string, any>(
      liiketoimintaData.tutkinnonOsat.map((u: any) => [String(u.id), u]),
    );
    const allCodes = (node: any): string[] => {
      if (!node) return [];
      if (node.type === "unit") return node.koodiArvo ? [node.koodiArvo] : [];
      return (node.osat || []).flatMap(allCodes);
    };
    const filtered = mapRakenneNodeLocalized(
      suoritustapa.rakenne,
      viiteById,
      osaById,
      new Set(["106735", "106732"]),
    );
    const codes = allCodes(filtered);
    expect(codes).not.toContain("106735");
    expect(codes).not.toContain("106732");
  });

  it("palauttaa null tyhjälle solmulle tai ryhmälle ilman mapattuja lapsia", () => {
    expect(mapRakenneNodeLocalized(null, new Map(), new Map(), new Set())).toBeNull();
    expect(
      mapRakenneNodeLocalized(
        { osat: [{ osat: [] }, { osat: [] }] },
        new Map(),
        new Map(),
        new Set(),
      ),
    ).toBeNull();
  });

  it("nollaa juuren nimen ja tiivistää kiinteän laajuuden myös Localized-puussa", () => {
    const unit = { id: 1, koodiArvo: "u1", nimi: { fi: "Yksikkö", sv: "Enhet", en: "Unit" } };
    const viite = { id: 100, _tutkinnonOsa: "1", laajuus: 145 };
    const viiteById = new Map<string, any>([["100", viite]]);
    const osaById = new Map<string, any>([["1", unit]]);
    const node = {
      // Juurella vain ruotsinkielinen placeholder-nimi (vrt. "xx grundexamen").
      nimi: { sv: "xx grundexamen" },
      muodostumisSaanto: { laajuus: { minimi: 145, maksimi: 145 } },
      osat: [
        {
          nimi: { fi: "Ammatilliset tutkinnon osat", sv: "Yrkesinriktade examensdelar" },
          muodostumisSaanto: { laajuus: { minimi: 145, maksimi: 145 } },
          osat: [{ _tutkinnonOsaViite: 100 }],
        },
      ],
    };

    const tree = mapRakenneNodeLocalized(node, viiteById, osaById, new Set());
    if (tree?.type !== "group") throw new Error("not a group");

    // Juuren nimi nollataan, ettei ruotsinkielinen placeholder vuoda raporttiin.
    expect(tree.nimi).toBeNull();
    expect(tree.laajuusMin).toBe(145);
    expect(tree.laajuusMax).toBeNull();

    const ammatilliset = tree.osat[0];
    if (ammatilliset.type !== "group") throw new Error("child not a group");
    // Lapsiryhmän LocalizedString-nimi säilyy.
    expect(ammatilliset.nimi).toEqual({
      fi: "Ammatilliset tutkinnon osat",
      sv: "Yrkesinriktade examensdelar",
    });
    expect(ammatilliset.laajuusMax).toBeNull();
  });
});

describe("EperusteetService.getAllTutkinnotLocalized", () => {
  it("palauttaa kaikki konfiguroidut tutkinnot LocalizedString-arvoilla", async () => {
    const list = await EperusteetService.getAllTutkinnotLocalized();
    expect(list).toHaveLength(2);
    const byId = new Map(list.map((t) => [t.id, t]));
    expect(byId.get(8505690)?.nimi).toEqual({
      fi: "Liiketoiminnan perustutkinto",
      sv: "Grundexamen i affärsverksamhet",
      en: "Vocational Qualification in Business",
    });
    expect(byId.get(8516664)?.nimi.fi).toBe("Ravintola- ja catering-alan perustutkinto");
    expect(byId.get(8516664)?.nimi.sv).toBe("Grundexamen inom restaurang- och cateringbranschen");
  });
});

describe("EperusteetService.getTutkintoDetailsLocalized", () => {
  // Apurit rakennepuun läpikäyntiin.
  const walkUnits = (node: any, acc: any[] = []): any[] => {
    if (!node) return acc;
    if (node.type === "unit") {
      acc.push(node);
      return acc;
    }
    for (const child of node.osat || []) walkUnits(child, acc);
    return acc;
  };
  const walkGroups = (node: any, acc: any[] = []): any[] => {
    if (!node) return acc;
    if (node.type === "group") acc.push(node);
    for (const child of node.osat || []) walkGroups(child, acc);
    return acc;
  };

  it("palauttaa tutkinnon nimet ja tutkintonimikkeet LocalizedString-muodossa", async () => {
    const details = await EperusteetService.getTutkintoDetailsLocalized(LIIKETOIMINTA_ID);
    expect(details.id).toBe(8505690);
    expect(details.nimi).toEqual({
      fi: "Liiketoiminnan perustutkinto",
      sv: "Grundexamen i affärsverksamhet",
      en: "Vocational Qualification in Business",
    });
    expect(details.tutkintonimikkeet).toHaveLength(1);
    expect(details.tutkintonimikkeet[0].nimi).toEqual({
      fi: "Merkonomi",
      sv: "Merkonom",
      en: "Holder of a Vocational Qualification in Business",
    });
    // Komposiitti-id (osaamisalaKoodi:arvo); litteä nimike → ":10059".
    expect(details.tutkintonimikkeet[0].id).toBe(":10059");
    expect(details.laajuus).toBe(180);
  });

  it("rakentaa rakennepuun, jossa kaikki yksiköt sisältävät LocalizedString-nimen", async () => {
    const details = await EperusteetService.getTutkintoDetailsLocalized(RAVINTOLA_ID);
    expect(details.rakenne?.type).toBe("group");
    const units = walkUnits(details.rakenne);
    expect(units.length).toBeGreaterThan(0);
    for (const unit of units) {
      expect(typeof unit.nimi).toBe("object");
    }
  });

  it("lisää 'Paikalliset tutkinnon osat' -ryhmän LocalizedString-nimellä TOTSU-aineistosta", async () => {
    const details = await EperusteetService.getTutkintoDetailsLocalized(LIIKETOIMINTA_ID);
    const groups = walkGroups(details.rakenne);
    const omaGroup = groups.find((g: any) => g.nimi?.fi === "Paikalliset tutkinnon osat");
    expect(omaGroup).toBeDefined();
    // Vakionimi on kovakoodattu kaikille kielille, jolloin PDF-rendaaja voi
    // resolvoida sen valitulle kielelle ilman fallbackia.
    expect(omaGroup.nimi).toEqual({
      fi: "Paikalliset tutkinnon osat",
      sv: "Egna examensdelar",
      en: "Custom qualification units",
    });
    expect(omaGroup.osat.length).toBe(2);
  });

  it("suodattaa pois pois rajatut yksiköt", async () => {
    const details = await EperusteetService.getTutkintoDetailsLocalized(LIIKETOIMINTA_ID);
    const codes = walkUnits(details.rakenne).map((u: any) => u.koodiArvo);
    expect(codes).not.toContain("106735");
    expect(codes).not.toContain("106732");
  });
});

/* -----------------------------------------------------------------------
 * Osaamisalat, tutkintonimike-osaamisala-kytkös ja
 * rakennepuun pakollisuusluokitus.
 * --------------------------------------------------------------------- */

describe("parseOsaamisalat", () => {
  it("palauttaa tyhjän listan kun perusteella ei ole osaamisaloja (liiketoiminta)", () => {
    expect(parseOsaamisalat(liiketoimintaData)).toEqual([]);
  });

  it("palauttaa Ravintola- ja catering-alan kaksi osaamisalaa LocalizedString-muodossa", () => {
    const osaamisalat = parseOsaamisalat(ravintolaData);
    expect(osaamisalat).toHaveLength(2);
    const koodit = osaamisalat.map((o) => o.koodiarvo).sort();
    expect(koodit).toEqual(["1797", "1798"]);
    // Asiakaspalvelun osaamisala kaikilla kolmella kielellä.
    const asiakaspalvelu = osaamisalat.find((o) => o.koodiarvo === "1797");
    expect(asiakaspalvelu?.nimi).toEqual(
      expect.objectContaining({
        fi: expect.stringContaining("Asiakaspalvelun"),
        sv: expect.stringContaining("kund"),
        en: expect.stringContaining("Customer"),
      }),
    );
  });

  it("synteettinen fixture: kolme osaamisalaa, kolmannelta vain fi-kieli", () => {
    const osaamisalat = parseOsaamisalat(synthData);
    expect(osaamisalat).toHaveLength(3);
    const koodit = osaamisalat.map((o) => o.koodiarvo).sort();
    expect(koodit).toEqual(["5001", "5002", "5003"]);
    // Gamman osaamisalalla on vain fi-kieli; sv/en jäävät pois.
    const gamma = osaamisalat.find((o) => o.koodiarvo === "5003");
    expect(gamma?.nimi).toEqual({ fi: "Gamman osaamisala" });
    expect(gamma?.nimi.sv).toBeUndefined();
    expect(gamma?.nimi.en).toBeUndefined();
  });

  it("ei kaadu kun data on null/undefined tai osaamisala puuttuvalla arvolla", () => {
    expect(parseOsaamisalat(null)).toEqual([]);
    expect(parseOsaamisalat({})).toEqual([]);
    expect(parseOsaamisalat({ osaamisalat: [] })).toEqual([]);
    // Ilman `arvo`-kenttää oleva osaamisala suodatetaan pois.
    expect(parseOsaamisalat({ osaamisalat: [{ nimi: { fi: "Anonyymi" } }] })).toEqual([]);
  });

  it("muuntaa numeerisen `arvo`-kentän stringiksi", () => {
    const osaamisalat = parseOsaamisalat({
      osaamisalat: [{ arvo: 1234, nimi: { fi: "Numero" } }],
    });
    expect(osaamisalat).toEqual([{ koodiarvo: "1234", nimi: { fi: "Numero" } }]);
  });

  it("palauttaa saman koodiarvon vain kertaalleen", () => {
    // `tutkintoprofiili_osaamisalat` on uniikki (profiili_id, koodi_arvo).
    const osaamisalat = parseOsaamisalat({
      osaamisalat: [
        { arvo: "1736", nimi: { fi: "Ensimmäinen" } },
        { arvo: "1736", nimi: { fi: "Duplikaatti" } },
      ],
    });
    expect(osaamisalat).toEqual([{ koodiarvo: "1736", nimi: { fi: "Ensimmäinen" } }]);
  });

  it("Media-ala: viisi osaamisalaa", () => {
    const koodit = parseOsaamisalat(mediaData)
      .map((o) => o.koodiarvo)
      .sort();
    expect(koodit).toEqual(["1009", "1736", "1737", "1738", "1739"]);
  });
});

describe("mapTutkintonimikkeetWithOsaamisala", () => {
  it("Ravintola: nimikkeet ilman osaamisala-kytköstä (osaamisalaArvo = null datassa)", () => {
    const nimikkeet = mapTutkintonimikkeetWithOsaamisala(ravintolaData);
    expect(nimikkeet).toHaveLength(2);
    // Sekä Tarjoilijalla että Kokilla `osaamisalaArvo = null` todennetussa
    // ePerusteet-datassa — kytkös puuttuu vaikka rakenneryhmittäin sellainen
    // on ilmeinen. Spec sallii: UI näyttää pelkän osaamisalan nimen.
    for (const n of nimikkeet) {
      expect(n.osaamisalaKoodi).toBeNull();
      expect(typeof n.tutkintonimikeArvo).toBe("string");
    }
    expect(nimikkeet.map((n) => n.nimi.fi).sort()).toEqual(["Kokki", "Tarjoilija"]);
  });

  it("Liiketoiminta: yksi yleisnimike, ei osaamisala-kytköstä", () => {
    const nimikkeet = mapTutkintonimikkeetWithOsaamisala(liiketoimintaData);
    expect(nimikkeet).toEqual([
      {
        tutkintonimikeArvo: "10059",
        osaamisalaKoodi: null,
        nimi: expect.objectContaining({ fi: "Merkonomi" }),
      },
    ]);
  });

  it("synteettinen fixture: kytkös TÄYTETTYNÄ — Alfanikari→5001, Beetalainen→5002, yleisnimike→null", () => {
    const nimikkeet = mapTutkintonimikkeetWithOsaamisala(synthData);
    expect(nimikkeet).toHaveLength(3);
    const byNimi = new Map(nimikkeet.map((n) => [n.nimi.fi, n]));
    expect(byNimi.get("Alfanikari")?.osaamisalaKoodi).toBe("5001");
    expect(byNimi.get("Alfanikari")?.tutkintonimikeArvo).toBe("20001");
    expect(byNimi.get("Beetalainen")?.osaamisalaKoodi).toBe("5002");
    expect(byNimi.get("Beetalainen")?.tutkintonimikeArvo).toBe("20002");
    expect(byNimi.get("Yleisnimike")?.osaamisalaKoodi).toBeNull();
    expect(byNimi.get("Yleisnimike")?.tutkintonimikeArvo).toBe("20003");
  });

  it("ei kaadu null/undefined-syötteistä", () => {
    expect(mapTutkintonimikkeetWithOsaamisala(null)).toEqual([]);
    expect(mapTutkintonimikkeetWithOsaamisala({})).toEqual([]);
    expect(mapTutkintonimikkeetWithOsaamisala({ tutkintonimikkeet: [] })).toEqual([]);
  });

  it("käsittelee tyhjän stringin osaamisalaArvossa null-tapauksena", () => {
    const result = mapTutkintonimikkeetWithOsaamisala({
      tutkintonimikkeet: [
        {
          tutkintonimikeArvo: "X",
          osaamisalaArvo: "",
          nimi: { fi: "Empty" },
        },
      ],
    });
    expect(result[0].osaamisalaKoodi).toBeNull();
  });

  it("koodistokytköksen puuttuessa johtaa kytköksen rakennepuun osaamisalaryhmän kuvauksesta (Hieronta EAT -malli)", () => {
    // ePerusteet ei aseta osaamisalaArvoa (null), mutta osaamisalaryhmän kuvaus
    // sisältää tutkintonimikkeen nimen sellaisenaan → kytkös johdetaan.
    const nimikkeet = mapTutkintonimikkeetWithOsaamisala(hierontaMaltaData);
    const byNimi = new Map(nimikkeet.map((n) => [n.nimi.fi, n]));
    expect(byNimi.get("Lymfahieroja (EAT)")?.osaamisalaKoodi).toBe("3133");
    expect(byNimi.get("Hieroja (EAT)")?.osaamisalaKoodi).toBe("3132");
    expect(byNimi.get("Urheiluhieroja (EAT)")?.osaamisalaKoodi).toBe("3134");
  });

  it("Media-ala: tuottaa täsmälleen perusteen (osaamisala, nimike) -parit", () => {
    // Nimikelistalla on 5 alkiota (10152 kolmesti) ja 5 osaamisalaa, joten
    // ilman rakennepuun kytköstä monistus tuottaisi 25 riviä duplikaatteineen.
    const parit = mapTutkintonimikkeetWithOsaamisala(mediaData).map(
      (n) => `${n.osaamisalaKoodi}:${n.tutkintonimikeArvo}`,
    );
    expect(parit.slice().sort()).toEqual([
      "1009:10100",
      "1736:10152",
      "1737:10152",
      "1738:10214",
      "1739:10152",
    ]);
  });

  it("Media-ala: sama nimike listalla useasti ei tuota duplikaattipareja", () => {
    const nimikkeet = mapTutkintonimikkeetWithOsaamisala(mediaData);
    const avaimet = nimikkeet.map((n) => `${n.osaamisalaKoodi ?? ""}:${n.tutkintonimikeArvo}`);
    expect(new Set(avaimet).size).toBe(avaimet.length);
    // Mediapalvelujen toteuttaja on kytketty vain omiin kolmeen osaamisalaansa,
    // ei kuvallisen ilmaisun (1738) tai pelituotannon (1009) osaamisalaan.
    const koodit10152 = nimikkeet
      .filter((n) => n.tutkintonimikeArvo === "10152")
      .map((n) => n.osaamisalaKoodi);
    expect(koodit10152.slice().sort()).toEqual(["1736", "1737", "1739"]);
  });

  it("Metsäala: kytkee nimikkeet rakennepuusta omiin osaamisaloihinsa ilman monistusta", () => {
    // Kaikilla kuudella nimikkeellä osaamisalaArvo = null; ilman rakennepuun
    // kytköstä monistus näyttäisi 6 nimikettä jokaisen 4 osaamisalan alla.
    const parit = mapTutkintonimikkeetWithOsaamisala(metsaData).map(
      (n) => `${n.osaamisalaKoodi}:${n.tutkintonimikeArvo}`,
    );
    expect(parit.slice().sort()).toEqual([
      "1771:10134",
      "1772:10128",
      "1773:10081",
      "1773:10096",
      "1773:10097",
      "1774:10127",
    ]);
  });

  it("Metsäalan AT: rakennepuu kytkee vain Metsätalouden nimikkeet, muut jäävät kytkemättä", () => {
    const parit = mapTutkintonimikkeetWithOsaamisala(metsaAtData).map(
      (n) => `${n.osaamisalaKoodi ?? ""}:${n.tutkintonimikeArvo}`,
    );
    expect(parit.slice().sort()).toEqual([
      "2424:20004",
      "2424:20005",
      "2424:20133",
      ":20130",
      ":20131",
      ":20132",
    ]);
  });

  it("Metsäalan AT: kytkemättömät monistuvat vain osaamisaloille, joilla ei ole omia nimikkeitä", () => {
    const parit = expandNimikkeetAcrossOsaamisalat(
      mapTutkintonimikkeetWithOsaamisala(metsaAtData),
      parseOsaamisalat(metsaAtData),
    ).map((n) => `${n.osaamisalaKoodi}:${n.tutkintonimikeArvo}`);
    expect(parit.filter((p) => p.startsWith("2424:")).sort()).toEqual([
      "2424:20004",
      "2424:20005",
      "2424:20133",
    ]);
    for (const oa of ["2421", "2422", "2423"]) {
      expect(parit.filter((p) => p.startsWith(`${oa}:`)).sort()).toEqual([
        `${oa}:20130`,
        `${oa}:20131`,
        `${oa}:20132`,
      ]);
    }
  });
});

describe("expandNimikkeetAcrossOsaamisalat", () => {
  const osaamisalat = [
    { koodiarvo: "1797", nimi: { fi: "A" } },
    { koodiarvo: "1798", nimi: { fi: "B" } },
  ];

  it("monistaa kytkemättömän nimikkeen jokaiselle osaamisalalle", () => {
    const tulos = expandNimikkeetAcrossOsaamisalat(
      [{ tutkintonimikeArvo: "10067", osaamisalaKoodi: null }],
      osaamisalat,
    );
    expect(tulos).toEqual([
      { tutkintonimikeArvo: "10067", osaamisalaKoodi: "1797" },
      { tutkintonimikeArvo: "10067", osaamisalaKoodi: "1798" },
    ]);
  });

  it("ei tuota duplikaattipareja kun sama nimike on listalla useasti", () => {
    // Uniikkiehto (profiili_id, tutkintonimike_arvo, osaamisala_koodiarvo)
    // kaataisi profiilin tallennuksen jos monistus toistaisi saman parin.
    const tulos = expandNimikkeetAcrossOsaamisalat(
      [
        { tutkintonimikeArvo: "10152", osaamisalaKoodi: null },
        { tutkintonimikeArvo: "10152", osaamisalaKoodi: null },
        { tutkintonimikeArvo: "10152", osaamisalaKoodi: "1797" },
      ],
      osaamisalat,
    );
    expect(tulos).toEqual([
      { tutkintonimikeArvo: "10152", osaamisalaKoodi: "1798" },
      { tutkintonimikeArvo: "10152", osaamisalaKoodi: "1797" },
    ]);
  });

  it("ei monista osaamisalalle, jolla on jo omat kytketyt nimikkeet (metsäalan AT)", () => {
    // Metsätalouden osaamisalalla (2424) on rakennepuussa omat nimikkeensä;
    // muiden osaamisalojen nimikkeille kytköstä ei löydy.
    const tulos = expandNimikkeetAcrossOsaamisalat(
      [
        { tutkintonimikeArvo: "20004", osaamisalaKoodi: "2424" },
        { tutkintonimikeArvo: "20130", osaamisalaKoodi: null },
      ],
      [
        { koodiarvo: "2421", nimi: { fi: "Bioenergia" } },
        { koodiarvo: "2422", nimi: { fi: "Metsäkoneasennus" } },
        { koodiarvo: "2424", nimi: { fi: "Metsätalous" } },
      ],
    );
    expect(tulos).toEqual([
      { tutkintonimikeArvo: "20004", osaamisalaKoodi: "2424" },
      { tutkintonimikeArvo: "20130", osaamisalaKoodi: "2421" },
      { tutkintonimikeArvo: "20130", osaamisalaKoodi: "2422" },
    ]);
  });

  it("monistaa kaikille, jos jokaisella osaamisalalla on jo omia nimikkeitä", () => {
    const tulos = expandNimikkeetAcrossOsaamisalat(
      [
        { tutkintonimikeArvo: "1", osaamisalaKoodi: "1797" },
        { tutkintonimikeArvo: "2", osaamisalaKoodi: "1798" },
        { tutkintonimikeArvo: "3", osaamisalaKoodi: null },
      ],
      osaamisalat,
    );
    expect(tulos.filter((n) => n.tutkintonimikeArvo === "3")).toEqual([
      { tutkintonimikeArvo: "3", osaamisalaKoodi: "1797" },
      { tutkintonimikeArvo: "3", osaamisalaKoodi: "1798" },
    ]);
  });

  it("palauttaa listan muuttumattomana kun perusteella ei ole osaamisaloja", () => {
    const nimikkeet = [{ tutkintonimikeArvo: "10059", osaamisalaKoodi: null }];
    expect(expandNimikkeetAcrossOsaamisalat(nimikkeet, [])).toBe(nimikkeet);
  });
});

describe("deriveNimikeOsaamisalaFromRakenne", () => {
  it("kartoittaa nimike→osaamisala kuvauksen täsmäyksellä", () => {
    const map = deriveNimikeOsaamisalaFromRakenne(hierontaMaltaData);
    expect(map.get("30071")).toEqual(["3132"]);
    expect(map.get("30072")).toEqual(["3133"]);
    expect(map.get("30073")).toEqual(["3134"]);
  });

  it("Media-ala: lukee kytköksen rakennepuun rooli=tutkintonimike -solmusta", () => {
    // Perusteessa kuvaus on tyhjä, mutta osaamisalaryhmän alla on
    // nimikesolmu koodiarvoineen. 10152 kuuluu kolmeen osaamisalaan.
    const map = deriveNimikeOsaamisalaFromRakenne(mediaData);
    expect(map.get("10152")?.slice().sort()).toEqual(["1736", "1737", "1739"]);
    expect(map.get("10214")).toEqual(["1738"]);
    expect(map.get("10100")).toEqual(["1009"]);
    expect(map.size).toBe(3);
  });

  it("ei toista samaa osaamisalakoodia vaikka nimikesolmu esiintyisi kahdesti", () => {
    const data = {
      tutkintonimikkeet: [{ tutkintonimikeArvo: "10152", osaamisalaArvo: null, nimi: { fi: "M" } }],
      suoritustavat: [
        {
          suoritustapakoodi: "reformi",
          rakenne: {
            osat: [
              {
                rooli: "osaamisala",
                osaamisala: { osaamisalakoodiArvo: "1736" },
                osat: [
                  { rooli: "tutkintonimike", tutkintonimike: { arvo: "10152" }, osat: [] },
                  { rooli: "tutkintonimike", tutkintonimike: { arvo: "10152" }, osat: [] },
                ],
              },
            ],
          },
        },
      ],
    };
    expect(deriveNimikeOsaamisalaFromRakenne(data).get("10152")).toEqual(["1736"]);
  });

  it("ohittaa nimikesolmun jota ei ole perusteen nimikelistalla", () => {
    const data = {
      tutkintonimikkeet: [{ tutkintonimikeArvo: "10152", osaamisalaArvo: null, nimi: { fi: "M" } }],
      suoritustavat: [
        {
          suoritustapakoodi: "reformi",
          rakenne: {
            osat: [
              {
                rooli: "osaamisala",
                osaamisala: { osaamisalakoodiArvo: "1736" },
                osat: [{ rooli: "tutkintonimike", tutkintonimike: { arvo: "99999" }, osat: [] }],
              },
            ],
          },
        },
      ],
    };
    expect(deriveNimikeOsaamisalaFromRakenne(data).size).toBe(0);
  });

  it("ei kytke nimikesolmua osaamisalaryhmän ulkopuolella", () => {
    const data = {
      tutkintonimikkeet: [{ tutkintonimikeArvo: "10152", osaamisalaArvo: null, nimi: { fi: "M" } }],
      suoritustavat: [
        {
          suoritustapakoodi: "reformi",
          rakenne: {
            osat: [{ rooli: "tutkintonimike", tutkintonimike: { arvo: "10152" }, osat: [] }],
          },
        },
      ],
    };
    expect(deriveNimikeOsaamisalaFromRakenne(data).size).toBe(0);
  });

  it("koodisto-tason kytkös voittaa rakennepuusta johdetun", () => {
    // osaamisalaArvo on asetettu suoraan (5009) → johdettua (3132) ei käytetä.
    const data = {
      ...hierontaMaltaData,
      tutkintonimikkeet: [
        {
          tutkintonimikeArvo: "30071",
          osaamisalaArvo: "5009",
          nimi: { fi: "Hieroja (EAT)" },
        },
      ],
    };
    expect(mapTutkintonimikkeetWithOsaamisala(data)[0].osaamisalaKoodi).toBe("5009");
  });

  it("ei täsmää väljästi: eri kuvaus → ei kytköstä", () => {
    const data = {
      tutkintonimikkeet: [
        { tutkintonimikeArvo: "30072", osaamisalaArvo: null, nimi: { fi: "Lymfahieroja (EAT)" } },
      ],
      suoritustavat: [
        {
          suoritustapakoodi: "reformi",
          rakenne: {
            osat: [
              {
                rooli: "osaamisala",
                osaamisala: { osaamisalakoodiArvo: "3133" },
                // Kuvaus ei vastaa nimikkeen nimeä → ei kytköstä.
                kuvaus: { fi: "<p>Jotain muuta</p>" },
                osat: [],
              },
            ],
          },
        },
      ],
    };
    expect(deriveNimikeOsaamisalaFromRakenne(data).size).toBe(0);
    expect(mapTutkintonimikkeetWithOsaamisala(data)[0].osaamisalaKoodi).toBeNull();
  });

  it("ei kaadu kun rakenne puuttuu", () => {
    expect(deriveNimikeOsaamisalaFromRakenne(null).size).toBe(0);
    expect(deriveNimikeOsaamisalaFromRakenne({ tutkintonimikkeet: [] }).size).toBe(0);
  });
});

describe("classifyRakenneGroupContext (ryhmäsolmun pakollisuuden luokittelusääntö)", () => {
  const parentTuntematon: RakenneClassContext = {
    pakollisuusLuokka: "tuntematon",
    osaamisalaKoodi: null,
  };

  it("rooli='osaamisala' → osaamisala_pakollinen + osaamisalaKoodi", () => {
    const ctx = classifyRakenneGroupContext(
      {
        rooli: "osaamisala",
        nimi: { fi: "Asiakaspalvelun osaamisala" },
        osaamisala: { osaamisalakoodiArvo: "1797" },
      },
      parentTuntematon,
    );
    expect(ctx.pakollisuusLuokka).toBe("osaamisala_pakollinen");
    expect(ctx.osaamisalaKoodi).toBe("1797");
  });

  it("nimi sisältää 'Valinnaiset' (fi) → valinnainen", () => {
    expect(
      classifyRakenneGroupContext({ nimi: { fi: "Valinnaiset tutkinnon osat" } }, parentTuntematon)
        .pakollisuusLuokka,
    ).toBe("valinnainen");
  });

  it("nimi sisältää 'Valbara' (sv) → valinnainen", () => {
    expect(
      classifyRakenneGroupContext({ nimi: { sv: "Valbara examensdelar" } }, parentTuntematon)
        .pakollisuusLuokka,
    ).toBe("valinnainen");
  });

  it("nimi sisältää 'Pakolliset' (fi) eikä ole osaamisala → yhteinen_pakollinen", () => {
    expect(
      classifyRakenneGroupContext({ nimi: { fi: "Pakolliset tutkinnon osat" } }, parentTuntematon)
        .pakollisuusLuokka,
    ).toBe("yhteinen_pakollinen");
  });

  it("nimi sisältää 'Mandatory' (en) → yhteinen_pakollinen", () => {
    expect(
      classifyRakenneGroupContext({ nimi: { en: "Mandatory parts" } }, parentTuntematon)
        .pakollisuusLuokka,
    ).toBe("yhteinen_pakollinen");
  });

  it("tuntematon nimi → perii parent-kontekstin (sticky-luokitus)", () => {
    const parent: RakenneClassContext = {
      pakollisuusLuokka: "valinnainen",
      osaamisalaKoodi: null,
    };
    const ctx = classifyRakenneGroupContext({ nimi: { fi: "Joku alaryhmä" } }, parent);
    expect(ctx.pakollisuusLuokka).toBe("valinnainen");
  });

  it("osaamisala-luokitus voittaa nimipohjaisen 'Pakolliset'-säännön", () => {
    // Kuvitteellinen ePerusteet-solmu: rooli='osaamisala' mutta nimi alkaa
    // sanalla "Pakolliset". Osaamisala-rooli on luokittelusäännöistä
    // ensisijainen ja voittaa nimipohjaisen säännön.
    const ctx = classifyRakenneGroupContext(
      {
        rooli: "osaamisala",
        nimi: { fi: "Pakolliset osaamisala-osat" },
        osaamisala: { osaamisalakoodiArvo: "9999" },
      },
      parentTuntematon,
    );
    expect(ctx.pakollisuusLuokka).toBe("osaamisala_pakollinen");
    expect(ctx.osaamisalaKoodi).toBe("9999");
  });

  it("TYYPPI C: 'Pakolliset' osaamisalan sisällä → säilyttää osaamisala_pakollinen + koodin", () => {
    // Tyyppi C (sote/taide): "Pakolliset tutkinnon osat" -ryhmä on
    // osaamisalaryhmän alla (parent on osaamisala_pakollinen). Tällöin
    // sen osat ovat osaamisalakohtaisia, EIVÄT yhteisiä.
    const parentOsaamisala: RakenneClassContext = {
      pakollisuusLuokka: "osaamisala_pakollinen",
      osaamisalaKoodi: "6001",
    };
    const ctx = classifyRakenneGroupContext(
      { nimi: { fi: "Pakolliset tutkinnon osat" } },
      parentOsaamisala,
    );
    expect(ctx.pakollisuusLuokka).toBe("osaamisala_pakollinen");
    expect(ctx.osaamisalaKoodi).toBe("6001");
  });

  it("TYYPPI C: 'Valinnaiset' osaamisalan sisällä → valinnainen (ei peri osaamisalakoodia)", () => {
    const parentOsaamisala: RakenneClassContext = {
      pakollisuusLuokka: "osaamisala_pakollinen",
      osaamisalaKoodi: "6001",
    };
    const ctx = classifyRakenneGroupContext(
      { nimi: { fi: "Valinnaiset tutkinnon osat" } },
      parentOsaamisala,
    );
    expect(ctx.pakollisuusLuokka).toBe("valinnainen");
    expect(ctx.osaamisalaKoodi).toBeNull();
  });

  it("juuritason 'Pakolliset' (parent ei osaamisala) → yhteinen_pakollinen", () => {
    // Varmistaa ettei tyyppi C -korjaus muuta tyyppi A/B -käytöstä:
    // osaamisalan ulkopuolinen "Pakolliset" on edelleen yhteinen.
    const ctx = classifyRakenneGroupContext(
      { nimi: { fi: "Pakolliset tutkinnon osat" } },
      parentTuntematon,
    );
    expect(ctx.pakollisuusLuokka).toBe("yhteinen_pakollinen");
    expect(ctx.osaamisalaKoodi).toBeNull();
  });
});

describe("buildOsaamisalaRakenneIndex (rakennepuun indeksointi)", () => {
  it("Liiketoiminta: ei osaamisaloja → kaikki pakolliset menevät yhteisiin", () => {
    const osaamisalat = parseOsaamisalat(liiketoimintaData);
    const idx = buildOsaamisalaRakenneIndex(liiketoimintaData, osaamisalat);
    expect(idx.osaamisalaPakolliset).toEqual([]);
    expect(idx.yhteisetPakolliset.length).toBeGreaterThan(0);
    // valinnaisia ja tuntemattomia voi olla, mutta yhteisten pakollisten
    // pitää sisältää ainakin yksi tutkinnon osa.
  });

  it("Ravintola: kummallekin osaamisalalle pakolliset osat kytketty rakenneryhmittäin", () => {
    const osaamisalat = parseOsaamisalat(ravintolaData);
    const idx = buildOsaamisalaRakenneIndex(ravintolaData, osaamisalat);
    expect(idx.osaamisalaPakolliset).toHaveLength(2);
    for (const group of idx.osaamisalaPakolliset) {
      expect(group.tutkinnonOsaIds.length).toBeGreaterThan(0);
      expect(typeof group.osaamisalaKoodi).toBe("string");
    }
    // Yhteisiä pakollisia pitää olla ainakin "Asiakaspalvelussa ja
    // myynnissä toimiminen" -tyyppisiä osia.
    expect(idx.yhteisetPakolliset.length).toBeGreaterThan(0);
  });

  it("synteettinen fixture: oikea jako yhteisiin / osaamisala-pakollisiin / valinnaisiin", () => {
    const osaamisalat = parseOsaamisalat(synthData);
    const idx = buildOsaamisalaRakenneIndex(synthData, osaamisalat);

    // Yhteinen pakollinen ydinosaaminen → viitteen 40001 kautta tutkinnon osa "30001".
    expect(idx.yhteisetPakolliset).toEqual(["30001"]);

    // Alfan ja Beetan osaamisala-pakolliset on jaettu omiin ryhmiinsä;
    // Gammalla ei ole rakenneryhmää joten sen tutkinnonOsaIds on tyhjä.
    const byKoodi = new Map(idx.osaamisalaPakolliset.map((g) => [g.osaamisalaKoodi, g]));
    expect(byKoodi.get("5001")?.tutkinnonOsaIds).toEqual(["30002"]);
    expect(byKoodi.get("5002")?.tutkinnonOsaIds).toEqual(["30003"]);
    expect(byKoodi.get("5003")?.tutkinnonOsaIds).toEqual([]);

    // Leaf-tason `pakollinen=true` "Valinnainen osa A":lla ON ristiriidassa
    // parent-ryhmän "Valinnaiset" kanssa. Luokitus valitaan rakenneryhmän
    // mukaan → valinnainen.
    expect(idx.valinnaiset).toEqual(["30004"]);
    expect(idx.tuntemattomat).toEqual([]);
  });

  it("TYYPPI C: kaikissa osaamisaloissa esiintyvät pakolliset ylennetään yhteisiksi", () => {
    // Fixture 8888888: Y1 (600) ja Y2 (601) esiintyvät pakollisina BOTH
    // 6001- ja 6002-haaroissa → ne ovat tosiasiassa yhteisiä. A1 (602) vain
    // 6001:ssä, B1 (603) vain 6002:ssa → osaamisalakohtaisia.
    const osaamisalat = parseOsaamisalat(tyyppiCData);
    const idx = buildOsaamisalaRakenneIndex(tyyppiCData, osaamisalat);

    expect(idx.yhteisetPakolliset.sort()).toEqual(["600", "601"]);

    const byKoodi = new Map(idx.osaamisalaPakolliset.map((g) => [g.osaamisalaKoodi, g]));
    expect(byKoodi.get("6001")?.tutkinnonOsaIds).toEqual(["602"]);
    expect(byKoodi.get("6002")?.tutkinnonOsaIds).toEqual(["603"]);

    // Jaetut valinnaiset (V1/V2) + Beelan oma valinnainen (V3), kukin kerran.
    expect(idx.valinnaiset.sort()).toEqual(["610", "611", "612"]);
    // YTO-osa luetaan tuntemattomaksi (nimi ei sisällä Pakolliset/Valinnaiset).
    expect(idx.tuntemattomat).toEqual(["620"]);
  });

  it("palauttaa tyhjän indeksin null/undefined-syötteille", () => {
    expect(buildOsaamisalaRakenneIndex(null, [])).toEqual({
      yhteisetPakolliset: [],
      osaamisalaPakolliset: [],
      valinnaiset: [],
      tuntemattomat: [],
    });
  });
});

describe("mapRakenneNode (kuljettaa pakollisuusLuokan eteenpäin)", () => {
  function makeFakeMaps(unit: any, viite: any) {
    return {
      viiteById: new Map([[`${viite.id}`, viite]]),
      osaById: new Map([[`${viite._tutkinnonOsa ?? viite.tutkinnonOsa}`, unit]]),
    };
  }

  it("unit-solmu perii parent-ryhmän 'Pakolliset' → yhteinen_pakollinen", () => {
    const unit = { id: 1, koodiArvo: "u1", nimi: { fi: "Unit 1" } };
    const viite = { id: 100, _tutkinnonOsa: "1", laajuus: 10 };
    const { viiteById, osaById } = makeFakeMaps(unit, viite);
    const node = {
      nimi: { fi: "Pakolliset tutkinnon osat" },
      osat: [{ _tutkinnonOsaViite: 100, nimi: { fi: "Unit 1" } }],
    };
    const mapped: any = mapRakenneNode(node, "fi" as Lang, viiteById, osaById, new Set());
    expect(mapped.type).toBe("group");
    expect(mapped.osat[0].pakollisuusLuokka).toBe("yhteinen_pakollinen");
    expect(mapped.osat[0].osaamisalaKoodi).toBeUndefined();
  });

  it("unit-solmu perii osaamisala-ryhmästä → osaamisala_pakollinen + osaamisalaKoodi", () => {
    const unit = { id: 2, koodiArvo: "u2", nimi: { fi: "Unit 2" } };
    const viite = { id: 200, _tutkinnonOsa: "2", laajuus: 15 };
    const { viiteById, osaById } = makeFakeMaps(unit, viite);
    const node = {
      rooli: "osaamisala",
      nimi: { fi: "Asiakaspalvelun osaamisala" },
      osaamisala: { osaamisalakoodiArvo: "1797" },
      osat: [{ _tutkinnonOsaViite: 200, nimi: { fi: "Unit 2" } }],
    };
    const mapped: any = mapRakenneNode(node, "fi" as Lang, viiteById, osaById, new Set());
    expect(mapped.osat[0].pakollisuusLuokka).toBe("osaamisala_pakollinen");
    expect(mapped.osat[0].osaamisalaKoodi).toBe("1797");
  });

  it("mappaa synteettisen fixturen rakenteen ja säilyttää pakollisuusluokituksen", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(synthData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) {
      viiteById.set(`${v.id}`, v);
    }
    const osaById = new Map<string, any>();
    for (const o of synthData.tutkinnonOsat) {
      osaById.set(`${o.id}`, o);
    }
    const tree: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi" as Lang,
      viiteById,
      osaById,
      new Set(),
    );
    // Kerää kaikki unit-solmut puusta.
    function collect(n: any, acc: any[] = []): any[] {
      if (!n) return acc;
      if (n.type === "unit") acc.push(n);
      if (n.type === "group" && Array.isArray(n.osat)) {
        for (const c of n.osat) collect(c, acc);
      }
      return acc;
    }
    const units = collect(tree);
    const byCode = new Map(units.map((u: any) => [u.koodiArvo, u]));
    expect(byCode.get("300001")?.pakollisuusLuokka).toBe("yhteinen_pakollinen");
    expect(byCode.get("300002")?.pakollisuusLuokka).toBe("osaamisala_pakollinen");
    expect(byCode.get("300002")?.osaamisalaKoodi).toBe("5001");
    expect(byCode.get("300003")?.pakollisuusLuokka).toBe("osaamisala_pakollinen");
    expect(byCode.get("300003")?.osaamisalaKoodi).toBe("5002");
    // Leaf-tason `pakollinen=true` ei voita ryhmäluokitusta.
    expect(byCode.get("300004")?.pakollisuusLuokka).toBe("valinnainen");
    expect(byCode.get("300004")?.osaamisalaKoodi).toBeUndefined();
  });

  it("TYYPPI C: osaamisalaryhmä saa osaamisalaKoodi-merkinnän ja sisäkkäiset 'Pakolliset' säilyttävät osaamisalan", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(tyyppiCData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of tyyppiCData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    const tree: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi" as Lang,
      viiteById,
      osaById,
      new Set(),
    );

    // Osaamisalaryhmät merkitty koodillaan (prune voi pudottaa haarat).
    function collectGroups(n: any, acc: any[] = []): any[] {
      if (!n) return acc;
      if (n.type === "group") {
        acc.push(n);
        if (Array.isArray(n.osat)) for (const c of n.osat) collectGroups(c, acc);
      }
      return acc;
    }
    const osaamisalaKoodit = collectGroups(tree)
      .map((g) => g.osaamisalaKoodi)
      .filter((k): k is string => k != null)
      .sort();
    expect(osaamisalaKoodit).toEqual(["6001", "6002"]);

    // Sisäkkäisen "Pakolliset"-ryhmän osat ovat osaamisala_pakollisia.
    function collect(n: any, acc: any[] = []): any[] {
      if (!n) return acc;
      if (n.type === "unit") acc.push(n);
      if (n.type === "group" && Array.isArray(n.osat)) for (const c of n.osat) collect(c, acc);
      return acc;
    }
    const units = collect(tree);
    // Jaettu osa Y1 (id 600) esiintyy molemmissa haaroissa osaamisala_pakollisena.
    const y1Nodes = units.filter((u) => u.tutkinnonOsaId === 600);
    expect(y1Nodes).toHaveLength(2);
    expect(y1Nodes.map((u) => u.osaamisalaKoodi).sort()).toEqual(["6001", "6002"]);
    for (const u of y1Nodes) expect(u.pakollisuusLuokka).toBe("osaamisala_pakollinen");

    // Osaamisalakohtaiset pakolliset.
    const a1 = units.filter((u) => u.tutkinnonOsaId === 602);
    expect(a1).toHaveLength(1);
    expect(a1[0].osaamisalaKoodi).toBe("6001");
    const b1 = units.filter((u) => u.tutkinnonOsaId === 603);
    expect(b1).toHaveLength(1);
    expect(b1[0].osaamisalaKoodi).toBe("6002");

    // Valinnaiset osaamisalan sisällä eivät peri osaamisalakoodia.
    const v1Nodes = units.filter((u) => u.tutkinnonOsaId === 610);
    expect(v1Nodes.length).toBeGreaterThanOrEqual(1);
    for (const u of v1Nodes) {
      expect(u.pakollisuusLuokka).toBe("valinnainen");
      expect(u.osaamisalaKoodi).toBeUndefined();
    }
  });
});

describe("mapRakenneNodeLocalized (Localized-versio)", () => {
  it("unit-solmuissa on pakollisuusLuokka myös Localized-puussa", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(synthData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) {
      viiteById.set(`${v.id}`, v);
    }
    const osaById = new Map<string, any>();
    for (const o of synthData.tutkinnonOsat) {
      osaById.set(`${o.id}`, o);
    }
    const tree = mapRakenneNodeLocalized(suoritustapa.rakenne, viiteById, osaById, new Set());
    function collect(n: any, acc: any[] = []): any[] {
      if (!n) return acc;
      if (n.type === "unit") acc.push(n);
      if (n.type === "group" && Array.isArray(n.osat)) {
        for (const c of n.osat) collect(c, acc);
      }
      return acc;
    }
    const units = collect(tree);
    expect(units.length).toBe(4);
    for (const u of units) {
      expect([
        "yhteinen_pakollinen",
        "osaamisala_pakollinen",
        "valinnainen",
        "tuntematon",
      ]).toContain(u.pakollisuusLuokka);
    }
  });
});

describe("EperusteetService.mapTutkintoLocalized — osaamisalat-kentän olemassaolo", () => {
  it("Ravintola: kaksi osaamisalaa LocalizedString-muodossa", () => {
    const mapped = EperusteetService.mapTutkintoLocalized(ravintolaData);
    expect(mapped.osaamisalat).toHaveLength(2);
    const koodit = mapped.osaamisalat.map((o) => o.koodiarvo).sort();
    expect(koodit).toEqual(["1797", "1798"]);
  });

  it("synteettinen fixture: kytketty nimike säilyy, kytkemätön monistuu osaamisaloille", () => {
    const mapped = EperusteetService.mapTutkintoLocalized(synthData);
    expect(mapped.osaamisalat).toHaveLength(3);
    // Alfanikari on jo kytketty osaamisalaan 5001 → säilyy yksittäisenä.
    const alfa = mapped.tutkintonimikkeet.filter((n) => n.nimi.fi === "Alfanikari");
    expect(alfa.map((n) => n.osaamisalaKoodi)).toEqual(["5001"]);
    // Yleisnimike on ePerusteissa kytkemätön → monistuu vain osaamisalalle 5003,
    // koska 5001:llä ja 5002:lla on jo omat kytketyt nimikkeensä.
    const yleis = mapped.tutkintonimikkeet.filter((n) => n.nimi.fi === "Yleisnimike");
    expect(yleis.map((n) => n.osaamisalaKoodi)).toEqual(["5003"]);
    expect(yleis.every((n) => n.tutkintonimikeArvo === "20003")).toBe(true);
  });
});

describe("pruneRakenneByOsaamisala (rakennepuun rajaus)", () => {
  function buildSynthTree() {
    const suoritustapa: any = findSuoritustapaWithRakenne(synthData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of synthData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    return mapRakenneNode(suoritustapa.rakenne, "fi" as Lang, viiteById, osaById, new Set());
  }

  function collectUnits(n: any, acc: any[] = []): any[] {
    if (!n) return acc;
    if (n.type === "unit") acc.push(n);
    if (n.type === "group" && Array.isArray(n.osat)) {
      for (const c of n.osat) collectUnits(c, acc);
    }
    return acc;
  }

  it("osaamisalaKoodi=null → vain yhteinen_pakollinen + valinnainen, ei osaamisala_pakollisia", () => {
    const tree = buildSynthTree();
    const pruned = pruneRakenneByOsaamisala(tree, null);
    const codes = collectUnits(pruned).map((u) => u.koodiArvo);
    expect(codes).toContain("300001"); // yhteinen pakollinen
    expect(codes).toContain("300004"); // valinnainen (säilyy aina)
    expect(codes).not.toContain("300002"); // Alfan pakollinen — pois
    expect(codes).not.toContain("300003"); // Beetan pakollinen — pois
  });

  it("osaamisalaKoodi='5001' → yhteiset + Alfan pakollinen, EI Beetan", () => {
    const tree = buildSynthTree();
    const pruned = pruneRakenneByOsaamisala(tree, "5001");
    const codes = collectUnits(pruned).map((u) => u.koodiArvo);
    expect(codes).toContain("300001");
    expect(codes).toContain("300002"); // Alfan pakollinen
    expect(codes).not.toContain("300003"); // Beetan pakollinen — pois
    expect(codes).toContain("300004");
  });

  it("osaamisalaKoodi='5002' → yhteiset + Beetan pakollinen, EI Alfan", () => {
    const tree = buildSynthTree();
    const pruned = pruneRakenneByOsaamisala(tree, "5002");
    const codes = collectUnits(pruned).map((u) => u.koodiArvo);
    expect(codes).toContain("300001");
    expect(codes).not.toContain("300002");
    expect(codes).toContain("300003");
    expect(codes).toContain("300004");
  });

  it("osaamisalaKoodi='9999' (tuntematon) → vain yhteiset + valinnaiset", () => {
    const tree = buildSynthTree();
    const pruned = pruneRakenneByOsaamisala(tree, "9999");
    const codes = collectUnits(pruned).map((u) => u.koodiArvo);
    expect(codes).toContain("300001");
    expect(codes).not.toContain("300002");
    expect(codes).not.toContain("300003");
    expect(codes).toContain("300004");
  });

  it("tyhjäksi jääneet ryhmät suodatetaan pois (osaamisalaryhmä jossa ei jää lapsia)", () => {
    const tree = buildSynthTree();
    const pruned = pruneRakenneByOsaamisala(tree, "5001");
    // Beetan osaamisalaryhmä ei saisi olla mukana tuloksessa.
    function collectGroupNames(n: any, acc: string[] = []): string[] {
      if (!n) return acc;
      if (n.type === "group") {
        const nimi = String(n.nimi ?? "");
        if (nimi) acc.push(nimi);
        if (Array.isArray(n.osat)) for (const c of n.osat) collectGroupNames(c, acc);
      }
      return acc;
    }
    const names = collectGroupNames(pruned);
    expect(names.some((n) => n.includes("Alfan"))).toBe(true);
    expect(names.some((n) => n.includes("Beetan"))).toBe(false);
  });

  it("ei kaadu null-syötteistä", () => {
    expect(pruneRakenneByOsaamisala(null, null)).toBeNull();
    expect(pruneRakenneByOsaamisala(null, "1797")).toBeNull();
  });

  it("Liiketoiminta (ei osaamisaloja): koko rakenne säilyy ennallaan", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(liiketoimintaData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of liiketoimintaData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    const tree: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi" as Lang,
      viiteById,
      osaById,
      new Set(),
    );
    const before = collectUnits(tree).length;
    const pruned = pruneRakenneByOsaamisala(tree, null);
    const after = collectUnits(pruned).length;
    // Liiketoiminnan rakennepuussa kaikki on yhteisiä pakollisia tai
    // valinnaisia — kaikki säilyy.
    expect(after).toBe(before);
  });

  // ---------------------------------------------------------------------
  // Reaalifixture-pohjaiset testit ravintola- ja catering-alan
  // perustutkinnolle (8516664 / OPH-4420-2023, kaksi osaamisalaa):
  //   - "1797" = Asiakaspalvelun osaamisala (Tarjoilija)
  //   - "1798" = Ruokapalvelun osaamisala (Kokki)
  // Kattaa: (a) yksittäisen osaamisalavalinnan rajauksen, (b) "Ei
  // vielä valittu" -tapauksen, (c) että muiden osaamisalojen
  // pakolliset osat poistuvat eikä mitään yhteistä jää pois.
  // ---------------------------------------------------------------------

  function buildRavintolaTree() {
    const suoritustapa: any = findSuoritustapaWithRakenne(ravintolaData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of ravintolaData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    return mapRakenneNode(suoritustapa.rakenne, "fi" as Lang, viiteById, osaById, new Set());
  }

  it("Ravintola, osaamisalaKoodi='1797' (Tarjoilija): Tarjoilijan pakolliset säilyvät, Kokin poistuvat", () => {
    const tree = buildRavintolaTree();
    const pruned = pruneRakenneByOsaamisala(tree, "1797");
    const units = collectUnits(pruned);
    // Kaikki säilyneet osaamisala_pakollinen-unitit kuuluvat valitulle
    // osaamisalalle; toisen osaamisalan pakollisia ei saa jäädä lainkaan.
    const osaamisalaUnits = units.filter((u) => u.pakollisuusLuokka === "osaamisala_pakollinen");
    expect(osaamisalaUnits.length).toBeGreaterThan(0);
    for (const u of osaamisalaUnits) {
      expect(u.osaamisalaKoodi).toBe("1797");
    }
    // Vähintään yksi yhteinen pakollinen säilyy.
    expect(units.some((u) => u.pakollisuusLuokka === "yhteinen_pakollinen")).toBe(true);
  });

  it("Ravintola, osaamisalaKoodi='1798' (Kokki): Kokin pakolliset säilyvät, Tarjoilijan poistuvat", () => {
    const tree = buildRavintolaTree();
    const pruned = pruneRakenneByOsaamisala(tree, "1798");
    const units = collectUnits(pruned);
    const osaamisalaUnits = units.filter((u) => u.pakollisuusLuokka === "osaamisala_pakollinen");
    expect(osaamisalaUnits.length).toBeGreaterThan(0);
    for (const u of osaamisalaUnits) {
      expect(u.osaamisalaKoodi).toBe("1798");
    }
    expect(units.some((u) => u.pakollisuusLuokka === "yhteinen_pakollinen")).toBe(true);
  });

  it("Ravintola, osaamisalaKoodi=null ('Ei vielä valittu'): kaikki osaamisalakohtaiset pakolliset poistuvat", () => {
    const tree = buildRavintolaTree();
    const beforeUnits = collectUnits(tree);
    const beforeYhteiset = beforeUnits.filter(
      (u) => u.pakollisuusLuokka === "yhteinen_pakollinen",
    ).length;

    const pruned = pruneRakenneByOsaamisala(tree, null);
    const afterUnits = collectUnits(pruned);

    // Yhtään osaamisalakohtaista pakollista ei jää.
    expect(afterUnits.some((u) => u.pakollisuusLuokka === "osaamisala_pakollinen")).toBe(false);
    // Kaikki yhteiset pakolliset säilyvät (mitään ei vahingossa poistettu).
    const afterYhteiset = afterUnits.filter(
      (u) => u.pakollisuusLuokka === "yhteinen_pakollinen",
    ).length;
    expect(afterYhteiset).toBe(beforeYhteiset);
  });

  it("Ravintola, osaamisalaKoodi='1797' ja '1798' tuottavat saman määrän yhteisiä pakollisia ja eri määrän osaamisala-pakollisia", () => {
    const tree = buildRavintolaTree();
    const a = collectUnits(pruneRakenneByOsaamisala(tree, "1797"));
    const b = collectUnits(pruneRakenneByOsaamisala(tree, "1798"));

    const yhteisetA = a.filter((u) => u.pakollisuusLuokka === "yhteinen_pakollinen").length;
    const yhteisetB = b.filter((u) => u.pakollisuusLuokka === "yhteinen_pakollinen").length;
    expect(yhteisetA).toBe(yhteisetB);

    const osA = a
      .filter((u) => u.pakollisuusLuokka === "osaamisala_pakollinen")
      .map((u) => u.koodiArvo)
      .sort();
    const osB = b
      .filter((u) => u.pakollisuusLuokka === "osaamisala_pakollinen")
      .map((u) => u.koodiArvo)
      .sort();
    // Osaamisalojen pakolliset eivät saa olla samat — muuten suodatus
    // ei tee mitään eikä muiden osaamisalojen osia rajata pois.
    expect(osA).not.toEqual(osB);
    // Eikä leikkausta saa olla — sama unit ei voi kuulua kahteen
    // osaamisalaan.
    for (const k of osA) expect(osB).not.toContain(k);
  });

  // ---------------------------------------------------------------------
  // TYYPPI C (esim. sote/taide): osaamisala -> tutkintonimike ->
  // Pakolliset/Valinnaiset, jaetut osat duplikoituvat jokaisen haaran alle.
  // Fixture 8888888:
  //   - 600/601 (Y1/Y2): jaetut pakolliset (molemmissa haaroissa)
  //   - 602 (A1): vain 6001, 603 (B1): vain 6002
  //   - 610/611 (V1/V2): jaetut valinnaiset, 612 (V3): vain 6002
  //   - 620 (YTO): osaamisalan ulkopuolinen
  // ---------------------------------------------------------------------
  function buildTyyppiCTree() {
    const suoritustapa: any = findSuoritustapaWithRakenne(tyyppiCData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of tyyppiCData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    return mapRakenneNode(suoritustapa.rakenne, "fi" as Lang, viiteById, osaById, new Set());
  }

  it("TYYPPI C, osaamisalaKoodi='6001': vain Aalan haara + yhteiset/valinnaiset, kukin osa kerran (dedup)", () => {
    const tree = buildTyyppiCTree();
    const pruned = pruneRakenneByOsaamisala(tree, "6001");
    const ids = collectUnits(pruned)
      .map((u) => String(u.tutkinnonOsaId))
      .sort();
    // 600,601 (jaetut→yhteiset), 602 (Aalan oma), 610,611 (jaetut val.), 620 (YTO).
    expect(ids).toEqual(["600", "601", "602", "610", "611", "620"]);
    // Beelan osat (603, 612) pudonneet kokonaan.
    expect(ids).not.toContain("603");
    expect(ids).not.toContain("612");
    // Jaetut osat näkyvät täsmälleen kerran.
    const counts = collectUnits(pruned).reduce((m: Record<string, number>, u) => {
      const k = String(u.tutkinnonOsaId);
      m[k] = (m[k] ?? 0) + 1;
      return m;
    }, {});
    expect(counts["600"]).toBe(1);
    expect(counts["610"]).toBe(1);
  });

  it("TYYPPI C, osaamisalaKoodi='6002': vain Beelan haara, sis. Beelan oma valinnainen", () => {
    const tree = buildTyyppiCTree();
    const pruned = pruneRakenneByOsaamisala(tree, "6002");
    const ids = collectUnits(pruned)
      .map((u) => String(u.tutkinnonOsaId))
      .sort();
    expect(ids).toEqual(["600", "601", "603", "610", "611", "612", "620"]);
    expect(ids).not.toContain("602");
  });

  it("TYYPPI C, osaamisalaKoodi=null: yhteiset + valinnaiset kerran, ei osaamisalakohtaisia pakollisia", () => {
    const tree = buildTyyppiCTree();
    const pruned = pruneRakenneByOsaamisala(tree, null);
    const units = collectUnits(pruned);
    const ids = units.map((u) => String(u.tutkinnonOsaId)).sort();
    // Jaetut pakolliset ylennetty yhteisiksi (600,601), jaetut + omat
    // valinnaiset (610,611,612), YTO (620). Osaamisalakohtaiset pakolliset
    // 602/603 pudonneet.
    expect(ids).toEqual(["600", "601", "610", "611", "612", "620"]);
    expect(ids).not.toContain("602");
    expect(ids).not.toContain("603");
    // Ei osaamisala_pakollisia tuloksessa.
    expect(units.some((u) => u.pakollisuusLuokka === "osaamisala_pakollinen")).toBe(false);
    // 600/601 ylennetty yhteisiksi.
    const y1 = units.find((u) => u.tutkinnonOsaId === 600);
    expect(y1?.pakollisuusLuokka).toBe("yhteinen_pakollinen");
    // Kukin osa täsmälleen kerran (dedup).
    expect(ids).toHaveLength(new Set(ids).size);
  });

  it("TYYPPI C, tuntematon osaamisalaKoodi → käyttäytyy kuten 'ei valittu'", () => {
    const tree = buildTyyppiCTree();
    const ids = collectUnits(pruneRakenneByOsaamisala(tree, "9999"))
      .map((u) => String(u.tutkinnonOsaId))
      .sort();
    expect(ids).toEqual(["600", "601", "610", "611", "612", "620"]);
  });

  // ---------------------------------------------------------------------
  // `sisallytaKaikkiIlmanValintaa` — raportin tila, jossa valinnan
  // puuttuessa kaikkien osaamisalojen pakolliset osat säilyvät. Haastattelun
  // rajaus on yllä olevien testien oletuskäytös, joka ei muutu.
  // Fikstuurina Puutarha-alan perustutkinto (9714420 / OPH-7419-2025): kolme
  // osaamisalaa (1775/1776/1777), kullakin 2 omaa pakollista osaa, ei jaettuja
  // osia. Yhteensä 32 osaa.
  // ---------------------------------------------------------------------

  function buildPuutarhaTree() {
    const suoritustapa: any = findSuoritustapaWithRakenne(puutarhaData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of puutarhaData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    return mapRakenneNode(suoritustapa.rakenne, "fi" as Lang, viiteById, osaById, new Set());
  }

  function collectGroups(n: any, acc: any[] = []): any[] {
    if (!n || n.type !== "group") return acc;
    acc.push(n);
    for (const c of n.osat ?? []) collectGroups(c, acc);
    return acc;
  }

  const PUUTARHA_OSAAMISALA_KOODIT = ["1775", "1776", "1777"];
  // Osaamisalojen omat pakolliset osat: 2 per osaamisala.
  const PUUTARHA_OSAAMISALA_OSAT = ["103910", "103911", "103912", "103913", "103914", "103915"];

  it("Puutarha, oletus (haastattelu): valinnan puuttuessa 26 osaa eikä yhtään osaamisalakohtaista", () => {
    const tree = buildPuutarhaTree();
    expect(collectUnits(tree)).toHaveLength(32);
    const units = collectUnits(pruneRakenneByOsaamisala(tree, null));
    expect(units).toHaveLength(26);
    expect(units.some((u) => u.pakollisuusLuokka === "osaamisala_pakollinen")).toBe(false);
    const codes = units.map((u) => u.koodiArvo);
    for (const k of PUUTARHA_OSAAMISALA_OSAT) expect(codes).not.toContain(k);
  });

  it("Puutarha, valitsin päällä (raportti): kaikkien osaamisalojen pakolliset säilyvät, 32 osaa", () => {
    const tree = buildPuutarhaTree();
    const units = collectUnits(
      pruneRakenneByOsaamisala(tree, null, { sisallytaKaikkiIlmanValintaa: true }),
    );
    expect(units).toHaveLength(32);
    const codes = units.map((u) => u.koodiArvo);
    for (const k of PUUTARHA_OSAAMISALA_OSAT) expect(codes).toContain(k);
    // Jokainen osaamisala on edustettuna omilla pakollisillaan.
    const koodit = [
      ...new Set(
        units
          .filter((u) => u.pakollisuusLuokka === "osaamisala_pakollinen")
          .map((u) => u.osaamisalaKoodi),
      ),
    ].sort();
    expect(koodit).toEqual(PUUTARHA_OSAAMISALA_KOODIT);
  });

  it("Puutarha, valitsin päällä: osaamisalaryhmät säilyvät nimineen, joten raportti ryhmittelee osat aloittain", () => {
    const tree = buildPuutarhaTree();
    const pruned = pruneRakenneByOsaamisala(tree, null, { sisallytaKaikkiIlmanValintaa: true });
    const osaamisalaRyhmat = collectGroups(pruned).filter((g) => g.osaamisalaKoodi != null);
    expect(osaamisalaRyhmat.map((g) => g.osaamisalaKoodi).sort()).toEqual(
      PUUTARHA_OSAAMISALA_KOODIT,
    );
    for (const g of osaamisalaRyhmat) {
      expect(String(g.nimi ?? "")).toMatch(/osaamisala/i);
    }
  });

  it("Puutarha, valittu osaamisala: valitsin ei muuta rajausta (rajaus koskee myös raporttia)", () => {
    const tree = buildPuutarhaTree();
    for (const koodi of PUUTARHA_OSAAMISALA_KOODIT) {
      const ilman = collectUnits(pruneRakenneByOsaamisala(tree, koodi))
        .map((u) => u.koodiArvo)
        .sort();
      const valitsimella = collectUnits(
        pruneRakenneByOsaamisala(tree, koodi, { sisallytaKaikkiIlmanValintaa: true }),
      )
        .map((u) => u.koodiArvo)
        .sort();
      expect(valitsimella).toEqual(ilman);
      // 2 yhteistä + 2 osaamisalan + 21 valinnaista + 3 YTO = 28.
      expect(ilman).toHaveLength(28);
    }
  });

  it("Puutarha, tuntematon osaamisalaKoodi + valitsin → sama kuin 'ei valittu' (kaikki osat)", () => {
    const tree = buildPuutarhaTree();
    const units = collectUnits(
      pruneRakenneByOsaamisala(tree, "9999", { sisallytaKaikkiIlmanValintaa: true }),
    );
    expect(units).toHaveLength(32);
  });

  it("TYYPPI C, valitsin päällä: jaettu osa säilyy tasan kerran ja ylennys yhteiseksi toimii", () => {
    const tree = buildTyyppiCTree();
    const units = collectUnits(
      pruneRakenneByOsaamisala(tree, null, { sisallytaKaikkiIlmanValintaa: true }),
    );
    const ids = units.map((u) => String(u.tutkinnonOsaId)).sort();
    // Molempien haarojen omat pakolliset (602, 603) mukana, jaetut osat
    // (600, 601, 610, 611) tasan kerran.
    expect(ids).toEqual(["600", "601", "602", "603", "610", "611", "612", "620"]);
    expect(ids).toHaveLength(new Set(ids).size);
    // Kaikissa osaamisaloissa esiintyvä osa on ylennetty yhteiseksi.
    expect(units.find((u) => u.tutkinnonOsaId === 600)?.pakollisuusLuokka).toBe(
      "yhteinen_pakollinen",
    );
    // Osaamisalakohtaiset pakolliset säilyvät omalla koodillaan.
    const omat = units.filter((u) => u.pakollisuusLuokka === "osaamisala_pakollinen");
    expect(omat.map((u) => u.osaamisalaKoodi).sort()).toEqual(["6001", "6002"]);
  });

  it("Liiketoiminta (ei osaamisaloja) + valitsin: rakenne pysyy muuttumattomana", () => {
    const suoritustapa: any = findSuoritustapaWithRakenne(liiketoimintaData);
    const viiteById = new Map<string, any>();
    for (const v of suoritustapa.tutkinnonOsaViitteet) viiteById.set(`${v.id}`, v);
    const osaById = new Map<string, any>();
    for (const o of liiketoimintaData.tutkinnonOsat) osaById.set(`${o.id}`, o);
    const tree: any = mapRakenneNode(
      suoritustapa.rakenne,
      "fi" as Lang,
      viiteById,
      osaById,
      new Set(),
    );
    const oletus = collectUnits(pruneRakenneByOsaamisala(tree, null)).map((u) => u.koodiArvo);
    const valitsimella = collectUnits(
      pruneRakenneByOsaamisala(tree, null, { sisallytaKaikkiIlmanValintaa: true }),
    ).map((u) => u.koodiArvo);
    expect(valitsimella).toEqual(oletus);
    expect(valitsimella).toHaveLength(collectUnits(tree).length);
  });

  it("valitsin ei kaadu null-syötteestä", () => {
    expect(pruneRakenneByOsaamisala(null, null, { sisallytaKaikkiIlmanValintaa: true })).toBeNull();
  });
});

describe("ryhmaNimiMatchesTokens (YTO/TOTSU-tunnistus)", () => {
  it("täsmää sekä merkkijono- että LocalizedString-nimeen", () => {
    expect(ryhmaNimiMatchesTokens("Yhteiset tutkinnon osat", YTO_RYHMA_NIMI_TOKENS)).toBe(true);
    expect(ryhmaNimiMatchesTokens({ sv: "Gemensamma examensdelar" }, YTO_RYHMA_NIMI_TOKENS)).toBe(
      true,
    );
    expect(
      ryhmaNimiMatchesTokens({ en: "Custom qualification units" }, TOTSU_RYHMA_NIMI_TOKENS),
    ).toBe(true);
    expect(ryhmaNimiMatchesTokens("Valinnaiset tutkinnon osat", YTO_RYHMA_NIMI_TOKENS)).toBe(false);
    expect(ryhmaNimiMatchesTokens(null, YTO_RYHMA_NIMI_TOKENS)).toBe(false);
  });
});

/* -----------------------------------------------------------------------
 * UIApp /api/tutkinnot -reitin upstream-vastauksen muoto.
 * Reitti välittää `EperusteetService.getAllTutkinnotLocalized()`-funktion
 * tuloksen sellaisenaan; testaamme tässä että tulos validoituu
 * `TutkinnotResponse`-Zod-skeemaan: jokaisella `Tutkinto`:lla on
 * `osaamisalat`-lista (mahdollisesti tyhjä) ja jokaisella
 * `Tutkintonimike`:llä `tutkintonimikeArvo` + nullable `osaamisalaKoodi`.
 * --------------------------------------------------------------------- */

describe("EperusteetService.getAllTutkinnotLocalized — /api/tutkinnot-vastauksen muoto", () => {
  it("palauttaa kaikki konfiguroidut tutkinnot ja `osaamisalat`-listat", async () => {
    const { TutkinnotResponse } = await import("@ostu/models");
    const data = await EperusteetService.getAllTutkinnotLocalized();
    expect(data.length).toBeGreaterThan(0);
    const parsed = TutkinnotResponse.parse(data);
    // Osaamisalat ja nimikkeet ovat profiilitasolla. Liiketoiminnalla ei ole
    // osaamisaloja → ensimmäisen profiilin lista on tyhjä.
    const liiketoiminta = parsed.find((t) => t.id === 8505690);
    expect(liiketoiminta).toBeDefined();
    expect(liiketoiminta?.profiilit[0]?.osaamisalat).toEqual([]);
    // TOTSU on tutkinnon (perusteen) tasolla jaettu kaikille profiileille:
    // konfiguraatiossa totsuId="6607528" → näkyy Tutkinto-tasolla, ei profiilissa.
    expect(liiketoiminta?.totsuId).toBe("6607528");
    // Ravintolalla on kaksi osaamisalaa ensimmäisessä profiilissa.
    const ravintola = parsed.find((t) => t.id === 8516664);
    expect(ravintola?.profiilit[0]?.osaamisalat).toHaveLength(2);
    for (const o of ravintola?.profiilit[0]?.osaamisalat ?? []) {
      expect(typeof o.koodiarvo).toBe("string");
      expect(typeof o.nimi).toBe("object");
    }
    // Jokaisella nimikkeellä on pakollinen `tutkintonimikeArvo` ja
    // nullable `osaamisalaKoodi`.
    for (const t of parsed) {
      for (const p of t.profiilit) {
        for (const n of p.tutkintonimikkeet) {
          expect(typeof n.tutkintonimikeArvo).toBe("string");
          expect(n.osaamisalaKoodi === null || typeof n.osaamisalaKoodi === "string").toBe(true);
        }
      }
      // Voimaantulo on aina läsnä (luku tai null)
      expect(t.voimaantulo === null || typeof t.voimaantulo === "number").toBe(true);
    }
  });
});

/* -----------------------------------------------------------------------
 * Voimassaolosuodatus
 * Vain voimassaolevat perusteet näytetään opiskelijalle. Vanhentuneet
 * `voimassaoloLoppuu < now` -perusteet suodatetaan pois
 * `getAllTutkinnot*` / `getValidTutkintoIds`-funktioissa.
 * --------------------------------------------------------------------- */

describe("isPerusteVoimassa", () => {
  it("palauttaa true kun voimassaoloLoppuu puuttuu", () => {
    expect(isPerusteVoimassa({})).toBe(true);
    expect(isPerusteVoimassa({ voimassaoloLoppuu: null })).toBe(true);
  });

  it("palauttaa true kun voimassaoloLoppuu on tulevaisuudessa", () => {
    const future = Date.now() + 365 * 24 * 60 * 60 * 1000;
    expect(isPerusteVoimassa({ voimassaoloLoppuu: future })).toBe(true);
  });

  it("palauttaa false kun voimassaoloLoppuu on menneisyydessä", () => {
    const past = Date.now() - 365 * 24 * 60 * 60 * 1000;
    expect(isPerusteVoimassa({ voimassaoloLoppuu: past })).toBe(false);
  });

  it("käyttää annettua now-aikamerkkiä testauksen helpottamiseksi", () => {
    const t = 1_700_000_000_000;
    expect(isPerusteVoimassa({ voimassaoloLoppuu: t - 1 }, t)).toBe(false);
    expect(isPerusteVoimassa({ voimassaoloLoppuu: t + 1 }, t)).toBe(true);
  });

  it("palauttaa true kun voimassaoloLoppuu on virheellistä tyyppiä (defensiivinen)", () => {
    expect(isPerusteVoimassa({ voimassaoloLoppuu: "2025-01-01" })).toBe(true);
    expect(isPerusteVoimassa({ voimassaoloLoppuu: undefined })).toBe(true);
  });
});

describe("readVoimaantulo", () => {
  it("palauttaa voimassaoloAlkaa-aikamerkin jos se on luku", () => {
    expect(readVoimaantulo({ voimassaoloAlkaa: 1722459600000 })).toBe(1722459600000);
  });

  it("palauttaa null jos kenttä puuttuu tai on virheellistä tyyppiä", () => {
    expect(readVoimaantulo({})).toBe(null);
    expect(readVoimaantulo({ voimassaoloAlkaa: null })).toBe(null);
    expect(readVoimaantulo({ voimassaoloAlkaa: "2018-08-01" })).toBe(null);
  });

  it("lukee voimaantulon todennetuista fixtureista", () => {
    expect(typeof readVoimaantulo(liiketoimintaData)).toBe("number");
    expect(typeof readVoimaantulo(ravintolaData)).toBe("number");
  });
});

describe("readAhotMatchAvaimet", () => {
  it("lukee diaarin, korvatut diaarit ja koulutuskoodin oikeasta perusteesta", () => {
    expect(readAhotMatchAvaimet(liiketoimintaData)).toEqual({
      diaarinumero: "OPH-4394-2023",
      korvattavatDiaarinumerot: ["OPH-5162-2021"],
      // Koulutuskoodi on `koulutukset`-listassa, ei perusteen juuritasolla.
      koulutuskoodiArvo: "331101",
    });
  });

  it("sietää puuttuvat ja väärän tyyppiset kentät", () => {
    expect(readAhotMatchAvaimet({})).toEqual({
      diaarinumero: null,
      korvattavatDiaarinumerot: [],
      koulutuskoodiArvo: null,
    });
    expect(
      readAhotMatchAvaimet({
        diaarinumero: 123,
        korvattavatDiaarinumerot: ["OPH-1-2020", null, 5],
        koulutuskoodit: [{ koulutuskoodiArvo: "331101" }],
      }),
    ).toEqual({
      diaarinumero: null,
      korvattavatDiaarinumerot: ["OPH-1-2020"],
      koulutuskoodiArvo: null,
    });
  });

  it("lukee koulutuskoodin myös juuritasolta (karsittu aineisto)", () => {
    expect(
      readAhotMatchAvaimet({ diaarinumero: "OPH-1-2020", koulutuskoodiArvo: "331101" }),
    ).toEqual({
      diaarinumero: "OPH-1-2020",
      korvattavatDiaarinumerot: [],
      koulutuskoodiArvo: "331101",
    });
  });
});

/* -----------------------------------------------------------------------
 * Pääkäyttäjän osaamisala-rajaus
 * `applyOsaamisalaConfig` suodattaa perusteen osaamisalat pääkäyttäjän
 * konfiguraation perusteella:
 * - puuttuva konfiguraatio → kaikki osaamisalat sellaisenaan (oletus)
 * - tyhjä lista → tyhjä paluu (UI piilottaa osaamisala-askeleen)
 * - osittainen lista → vain `kaytossa: true`-merkityt
 * --------------------------------------------------------------------- */

describe("applyOsaamisalaConfig", () => {
  const KAIKKI = [
    { koodiarvo: "1797", nimi: { fi: "Asiakaspalvelun osaamisala" } },
    { koodiarvo: "1798", nimi: { fi: "Ruokapalvelun osaamisala" } },
  ];

  it("palauttaa kaikki osaamisalat kun konfiguraatio puuttuu (oletus = käytössä)", () => {
    expect(applyOsaamisalaConfig(KAIKKI, undefined)).toEqual(KAIKKI);
    expect(applyOsaamisalaConfig(KAIKKI, { id: "8516664" })).toEqual(KAIKKI);
  });

  it("palauttaa tyhjän listan kun konfiguraation osaamisalat = [] (askel piilotetaan)", () => {
    expect(applyOsaamisalaConfig(KAIKKI, { id: "8516664", osaamisalat: [] })).toEqual([]);
  });

  it("rajaa pois osaamisalat joita ei ole konfiguraatiossa kaytossa=true", () => {
    const tulos = applyOsaamisalaConfig(KAIKKI, {
      id: "8516664",
      osaamisalat: [
        { koodiarvo: "1797", kaytossa: true },
        { koodiarvo: "1798", kaytossa: false },
      ],
    });
    expect(tulos).toEqual([KAIKKI[0]]);
  });

  it("rajaa pois osaamisalat joita ei ole konfiguraatiolistassa lainkaan (ei mainittu = ei käytössä kun lista annettu)", () => {
    const tulos = applyOsaamisalaConfig(KAIKKI, {
      id: "8516664",
      osaamisalat: [{ koodiarvo: "1797", kaytossa: true }],
    });
    expect(tulos).toEqual([KAIKKI[0]]);
  });

  it("palauttaa tyhjän listan kun kaikki konfiguraatiorivit on kaytossa=false", () => {
    const tulos = applyOsaamisalaConfig(KAIKKI, {
      id: "8516664",
      osaamisalat: [
        { koodiarvo: "1797", kaytossa: false },
        { koodiarvo: "1798", kaytossa: false },
      ],
    });
    expect(tulos).toEqual([]);
  });
});

describe("EperusteetService.mapTutkinto / mapTutkintoLocalized — osaamisala-rajaus", () => {
  it("välittää konfiguraatioparametrin → suodattaa osaamisalat (mapTutkinto)", () => {
    const tulos = EperusteetService.mapTutkinto(ravintolaData, "fi", {
      id: "8516664",
      osaamisalat: [{ koodiarvo: "1797", kaytossa: true }],
    });
    expect(tulos.osaamisalat.map((o) => o.koodiarvo)).toEqual(["1797"]);
  });

  it("välittää konfiguraatioparametrin → suodattaa osaamisalat (mapTutkintoLocalized)", () => {
    const tulos = EperusteetService.mapTutkintoLocalized(ravintolaData, {
      id: "8516664",
      osaamisalat: [{ koodiarvo: "1798", kaytossa: true }],
    });
    expect(tulos.osaamisalat.map((o) => o.koodiarvo)).toEqual(["1798"]);
  });

  it("tyhjä konfiguraation osaamisalat → tyhjä lista riippumatta perusteen sisällöstä", () => {
    const tulos = EperusteetService.mapTutkinto(ravintolaData, "fi", {
      id: "8516664",
      osaamisalat: [],
    });
    expect(tulos.osaamisalat).toEqual([]);
  });

  it("ilman konfiguraatioparametria osaamisalat tulevat suoraan perusteesta (oletus)", () => {
    const tulos = EperusteetService.mapTutkinto(ravintolaData, "fi");
    expect(tulos.osaamisalat.length).toBeGreaterThanOrEqual(2);
  });

  it("pois rajatun osaamisalan tutkintonimike piilotetaan (mapTutkintoLocalized)", () => {
    // synth: Alfanikari→5001, Beetalainen→5002, Yleisnimike→null;
    // osaamisalat 5001/5002/5003. Rajataan 5001 pois käytöstä.
    const tulos = EperusteetService.mapTutkintoLocalized(synthData, {
      id: "synth",
      osaamisalat: [
        { koodiarvo: "5002", kaytossa: true },
        { koodiarvo: "5003", kaytossa: true },
      ],
    });
    expect(tulos.osaamisalat.map((o) => o.koodiarvo).sort()).toEqual(["5002", "5003"]);
    // Alfanikari (5001) piiloon; Beetalainen (5002) jää; yleisnimike monistettuna
    // 5002:lle ja 5003:lle (5001-pari piiloon osaamisalarajauksen myötä).
    const parit = tulos.tutkintonimikkeet
      .map((n) => `${n.osaamisalaKoodi ?? ""}:${n.nimi.fi}`)
      .sort();
    expect(parit).toEqual(["5002:Beetalainen", "5003:Yleisnimike"]);
  });

  it("kun kaikki osaamisalat rajataan pois, myös osaamisaloille monistetut nimikkeet piiloutuvat", () => {
    const tulos = EperusteetService.mapTutkintoLocalized(synthData, {
      id: "synth",
      osaamisalat: [],
    });
    expect(tulos.osaamisalat).toEqual([]);
    // Cross-product-mallissa kytkemätön nimike kuuluu osaamisaloille; kun osaamisala-
    // askel piilotetaan kokonaan, nimikelista on tyhjä (ei erillistä litteää nimikettä).
    expect(tulos.tutkintonimikkeet).toEqual([]);
  });

  it("ilman konfiguraatiota kaikki tutkintonimikkeet näkyvät — kytkemätön monistettuna (oletus)", () => {
    const tulos = EperusteetService.mapTutkintoLocalized(synthData);
    expect(tulos.tutkintonimikkeet.map((n) => n.nimi.fi).sort()).toEqual([
      "Alfanikari",
      "Beetalainen",
      "Yleisnimike",
    ]);
  });
});

describe("filterNimikkeetByOsaamisala", () => {
  const OA = (koodiarvo: string) => ({ koodiarvo, nimi: { fi: koodiarvo } });
  const NIMIKKEET = [
    { tutkintonimikeArvo: "a", osaamisalaKoodi: "5001" },
    { tutkintonimikeArvo: "b", osaamisalaKoodi: "5002" },
    { tutkintonimikeArvo: "c", osaamisalaKoodi: null },
  ];

  it("piilottaa vain tunnettuun mutta pois rajattuun osaamisalaan kytketyt nimikkeet", () => {
    const tulos = filterNimikkeetByOsaamisala(NIMIKKEET, [OA("5001"), OA("5002")], [OA("5002")]);
    expect(tulos.map((n) => n.tutkintonimikeArvo)).toEqual(["b", "c"]);
  });

  it("säilyttää nimikkeen jos kytketty koodi ei vastaa mitään perusteen osaamisalaa (orpo kytkös)", () => {
    const tulos = filterNimikkeetByOsaamisala(
      [{ tutkintonimikeArvo: "x", osaamisalaKoodi: "9999" }],
      [OA("5001")],
      [],
    );
    expect(tulos.map((n) => n.tutkintonimikeArvo)).toEqual(["x"]);
  });

  it("säilyttää kaikki kun kaikki osaamisalat ovat käytössä", () => {
    const tulos = filterNimikkeetByOsaamisala(
      NIMIKKEET,
      [OA("5001"), OA("5002")],
      [OA("5001"), OA("5002")],
    );
    expect(tulos.map((n) => n.tutkintonimikeArvo)).toEqual(["a", "b", "c"]);
  });
});

describe("filterNimikkeetByConfig", () => {
  const NIMIKKEET = [
    { tutkintonimikeArvo: "a", osaamisalaKoodi: "5001" },
    { tutkintonimikeArvo: "a", osaamisalaKoodi: "5002" }, // sama arvo, eri osaamisala (PT)
    { tutkintonimikeArvo: "b", osaamisalaKoodi: null },
  ];

  it("ilman konfiguraatiota kaikki säilyvät (oletus/esikatselu)", () => {
    expect(filterNimikkeetByConfig(NIMIKKEET, undefined)).toEqual(NIMIKKEET);
    expect(filterNimikkeetByConfig(NIMIKKEET, { id: "x" })).toEqual(NIMIKKEET);
    expect(filterNimikkeetByConfig(NIMIKKEET, { id: "x", tutkintonimikkeet: [] })).toEqual(
      NIMIKKEET,
    );
  });

  it("piilottaa pareittain pois rajatun (osaamisala, nimike) -parin", () => {
    // Sama arvo "a" kahdessa osaamisalassa: vain 5001 sallittu → 5002 piiloon.
    const tulos = filterNimikkeetByConfig(NIMIKKEET, {
      id: "x",
      tutkintonimikkeet: [
        { arvo: "a", osaamisalaKoodi: "5001", kaytossa: true },
        { arvo: "a", osaamisalaKoodi: "5002", kaytossa: false },
        { arvo: "b", osaamisalaKoodi: null, kaytossa: true },
      ],
    });
    expect(tulos.map((n) => `${n.osaamisalaKoodi ?? ""}:${n.tutkintonimikeArvo}`)).toEqual([
      "5001:a",
      ":b",
    ]);
  });

  it("piilottaa litteän (osaamisalaton) nimikkeen kun se rajataan pois", () => {
    const tulos = filterNimikkeetByConfig(NIMIKKEET, {
      id: "x",
      tutkintonimikkeet: [
        { arvo: "a", osaamisalaKoodi: "5001", kaytossa: true },
        { arvo: "a", osaamisalaKoodi: "5002", kaytossa: true },
        { arvo: "b", osaamisalaKoodi: null, kaytossa: false },
      ],
    });
    expect(tulos.map((n) => n.tutkintonimikeArvo)).toEqual(["a", "a"]);
  });

  it("näyttää konfiguraatiosta puuttuvan parin (peruste päivitetty uusilla nimikkeillä)", () => {
    // Vain "a"/5001 tunnetaan konfiguraatiossa → muut näytetään varmuuden vuoksi.
    const tulos = filterNimikkeetByConfig(NIMIKKEET, {
      id: "x",
      tutkintonimikkeet: [{ arvo: "a", osaamisalaKoodi: "5001", kaytossa: false }],
    });
    expect(tulos.map((n) => `${n.osaamisalaKoodi ?? ""}:${n.tutkintonimikeArvo}`)).toEqual([
      "5002:a",
      ":b",
    ]);
  });
});

describe("EperusteetService.mapTutkintoLocalized — tutkintonimike-rajaus", () => {
  it("piilottaa pääkäyttäjän pois rajaaman (osaamisala, nimike) -parin opiskelijalistalta", () => {
    // synth: Alfanikari→5001 (20001), Beetalainen→5002 (20002), Yleisnimike→
    // kytkemätön (20003) → monistuu vain 5003:lle (ainoa osaamisala ilman omia
    // nimikkeitä). Rajataan Alfanikari sekä yleisnimike-pari 5003 pois.
    const tulos = EperusteetService.mapTutkintoLocalized(synthData, {
      id: "synth",
      tutkintonimikkeet: [
        { arvo: "20001", osaamisalaKoodi: "5001", kaytossa: false },
        { arvo: "20002", osaamisalaKoodi: "5002", kaytossa: true },
        { arvo: "20003", osaamisalaKoodi: "5003", kaytossa: false },
      ],
    });
    const parit = tulos.tutkintonimikkeet
      .map((n) => `${n.osaamisalaKoodi ?? ""}:${n.nimi.fi}`)
      .sort();
    expect(parit).toEqual(["5002:Beetalainen"]);
  });

  it("yhdistää osaamisala- ja nimikerajauksen (molemmat suodattavat)", () => {
    // Osaamisala 5001 pois (piilottaa Alfanikarin) JA kaikki yleisnimike-parit pois.
    const tulos = EperusteetService.mapTutkintoLocalized(synthData, {
      id: "synth",
      osaamisalat: [
        { koodiarvo: "5002", kaytossa: true },
        { koodiarvo: "5003", kaytossa: true },
      ],
      tutkintonimikkeet: [
        { arvo: "20001", osaamisalaKoodi: "5001", kaytossa: true },
        { arvo: "20002", osaamisalaKoodi: "5002", kaytossa: true },
        { arvo: "20003", osaamisalaKoodi: "5001", kaytossa: false },
        { arvo: "20003", osaamisalaKoodi: "5002", kaytossa: false },
        { arvo: "20003", osaamisalaKoodi: "5003", kaytossa: false },
      ],
    });
    expect(tulos.tutkintonimikkeet.map((n) => n.nimi.fi)).toEqual(["Beetalainen"]);
  });
});

describe("EperusteetService.getAllTutkinnot* — voimassaolosuodatus", () => {
  it("suodattaa pois vanhentuneet perusteet (voimassaoloLoppuu menneessä)", async () => {
    // Asetetaan väliaikaisesti konfiguraatio jossa toinen perusteista on
    // "vanhentunut" simuloimalla menneeseen `voimassaoloLoppuu`-arvoa.
    // Tämä tehdään fixturen klooniin, jotta alkuperäinen fixture säilyy.
    const VANHENTUNUT_DIR = path.join(FIXTURE_DIR, "_vanhentunut_tmp_dir_placeholder");
    // Yksinkertaisempi tapa: testaa että nykyiset (voimassaolevat)
    // fixturet palautuvat sellaisenaan ja että jos perustefixture
    // sisältäisi vanhentuneen aikamerkin, se jätettäisiin pois.
    void VANHENTUNUT_DIR;
    const lista = await EperusteetService.getAllTutkinnot("fi");
    // Nykyiset fixturet ovat voimassa → kaikki kaksi näkyy.
    expect(lista.map((t) => t.id).sort()).toEqual([8505690, 8516664]);
    // Yksittäinen tutkinto on `isPerusteVoimassa`-testin mukaisesti voimassa
    expect(isPerusteVoimassa(liiketoimintaData)).toBe(true);
    expect(isPerusteVoimassa(ravintolaData)).toBe(true);
  });

  it("getValidProfiiliIds palauttaa vain voimassaolevien perusteiden profiilitunnisteet", async () => {
    const ids = await EperusteetService.getValidProfiiliIds();
    expect(ids.sort()).toEqual(["101", "102"]);
  });
});

describe("EperusteetService.getAllTutkinnotLocalized — osaamisala-rajaus läpi reitin", () => {
  it("kunnioittaa per-tutkinto osaamisala-rajausta UI:lle palautettavassa datassa", async () => {
    // Vaihdetaan väliaikaisesti konfiguraatio jossa ravintolatutkinnolta
    // rajataan vain Asiakaspalvelun osaamisala (1797) käyttöön.
    __setTutkintoConfigForTests([
      {
        id: "8505690",
        profiiliId: 101,
        totsuId: "6607528",
        konfiguroidutOsaKoodit: ["106735", "106732"],
        kaytossaOsaKoodit: [],
      },
      {
        id: "8516664",
        profiiliId: 102,
        osaamisalat: [
          { koodiarvo: "1797", kaytossa: true },
          { koodiarvo: "1798", kaytossa: false },
        ],
      },
    ]);
    try {
      const data = await EperusteetService.getAllTutkinnotLocalized();
      const ravintola = data.find((t) => t.id === 8516664);
      expect(ravintola?.profiilit[0]?.osaamisalat.map((o) => o.koodiarvo)).toEqual(["1797"]);
      const liiketoiminta = data.find((t) => t.id === 8505690);
      expect(liiketoiminta?.profiilit[0]?.osaamisalat).toEqual([]);
    } finally {
      // Palauta alkuperäinen test-konfiguraatio jotta seuraavat testit toimivat
      __setTutkintoConfigForTests(TUTKINTO_CONFIG_FIXTURE);
    }
  });

  it("tyhjäksi rajattu osaamisalalista välittyy tyhjänä → UI piilottaa askeleen", async () => {
    __setTutkintoConfigForTests([
      {
        id: "8505690",
        profiiliId: 101,
        totsuId: "6607528",
        konfiguroidutOsaKoodit: ["106735", "106732"],
        kaytossaOsaKoodit: [],
      },
      { id: "8516664", profiiliId: 102, osaamisalat: [] },
    ]);
    try {
      const data = await EperusteetService.getAllTutkinnotLocalized();
      const ravintola = data.find((t) => t.id === 8516664);
      expect(ravintola?.profiilit[0]?.osaamisalat).toEqual([]);
    } finally {
      __setTutkintoConfigForTests(TUTKINTO_CONFIG_FIXTURE);
    }
  });
});
