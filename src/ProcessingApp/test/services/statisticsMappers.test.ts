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

import type { OsaamisTaso, RaporttiOsaaminenKohta, RaporttiUnitAnalyysi } from "@ostu/models";
import { describe, expect, it } from "vitest";
import {
  keraaOsaTulokset,
  kokoaHaastattelut,
  kokoaKayttajamaarat,
  kokoaOsienRyhmat,
  kokoaTutkinnonOsat,
  kokoaYhteenveto,
  liukuluku,
  muotoilePvm,
  numero,
  type OsanRyhma,
  osanRyhma,
  type PerUnitRaaka,
  type TutkintoNimet,
  tunnistusperuste,
  yhdistaNimet,
} from "../../app/services/statisticsMappers";
import type { FlatUnit } from "../../app/services/tutkintoKonfiguraatioService";

const perUnit = (over: Partial<PerUnitRaaka>): PerUnitRaaka => ({
  tutkinnon_osa_id: 1,
  tunnistus_taso: "osaamista",
  cnt: 1,
  tyokokemus_cnt: 0,
  opinnot_cnt: 0,
  harrastukset_cnt: 0,
  tieto_cnt: 0,
  ...over,
});

describe("statisticsMappers — apurit", () => {
  describe("numero", () => {
    it("jäsentää tekstinumeron", () => {
      expect(numero("42")).toBe(42);
    });
    it("läpäisee numeron sellaisenaan", () => {
      expect(numero(7)).toBe(7);
    });
    it("palauttaa oletuksen null/undefined-arvolle", () => {
      expect(numero(null)).toBe(0);
      expect(numero(undefined, 5)).toBe(5);
    });
    it("palauttaa oletuksen virheelliselle", () => {
      expect(numero("xyz")).toBe(0);
    });
  });

  describe("liukuluku", () => {
    it("jäsentää desimaalin", () => {
      expect(liukuluku("3.5")).toBe(3.5);
    });
    it("palauttaa null puuttuvalle ja tyhjälle", () => {
      expect(liukuluku(null)).toBeNull();
      expect(liukuluku(undefined)).toBeNull();
      expect(liukuluku("")).toBeNull();
    });
    it("säilyttää nollan", () => {
      expect(liukuluku("0")).toBe(0);
      expect(liukuluku(0)).toBe(0);
    });
  });

  describe("muotoilePvm", () => {
    it("muotoilee ISO-päivän nollatäytöllä", () => {
      expect(muotoilePvm(new Date(2026, 0, 5))).toBe("2026-01-05");
      expect(muotoilePvm(new Date(2026, 11, 31))).toBe("2026-12-31");
    });
  });

  describe("yhdistaNimet", () => {
    const config: TutkintoNimet = {
      tutkinto: { fi: "Konfig-nimi" },
      osaamisalat: new Map([["A", { fi: "Osaamisala A" }]]),
      osat: new Map([[1, { fi: "Osa 1" }]]),
    };

    it("snapshot voittaa tutkinnon nimessä, osaamisala-/osanimet konfiguraatiosta", () => {
      const tulos = yhdistaNimet(config, { fi: "Snapshot-nimi" });
      expect(tulos?.tutkinto).toEqual({ fi: "Snapshot-nimi" });
      expect(tulos?.osaamisalat.get("A")).toEqual({ fi: "Osaamisala A" });
      expect(tulos?.osat.get(1)).toEqual({ fi: "Osa 1" });
    });

    it("käyttää konfiguraation nimeä kun snapshot puuttuu", () => {
      expect(yhdistaNimet(config, null)?.tutkinto).toEqual({ fi: "Konfig-nimi" });
      expect(yhdistaNimet(config, undefined)?.tutkinto).toEqual({ fi: "Konfig-nimi" });
    });

    it("toimii pelkällä snapshotilla (konfiguraatio poistettu)", () => {
      const tulos = yhdistaNimet(undefined, { fi: "Vain snapshot" });
      expect(tulos?.tutkinto).toEqual({ fi: "Vain snapshot" });
      expect(tulos?.osaamisalat.size).toBe(0);
      expect(tulos?.osat.size).toBe(0);
    });

    it("palauttaa undefined kun kumpaakaan lähdettä ei ole", () => {
      expect(yhdistaNimet(undefined, null)).toBeUndefined();
    });
  });
});

describe("kokoaKayttajamaarat", () => {
  it("ryhmittelee tutkinnoittain ja erittelee osaamisalat", () => {
    const rivit = kokoaKayttajamaarat(
      [
        { tutkinto_id: "1", osaamisala_koodi: "A", cnt: "3" },
        { tutkinto_id: "1", osaamisala_koodi: "B", cnt: "2" },
        { tutkinto_id: "1", osaamisala_koodi: null, cnt: "1" },
      ],
      () => undefined,
    );
    expect(rivit).toHaveLength(1);
    expect(rivit[0]).toMatchObject({
      tutkintoId: 1,
      kayttajaMaara: 6,
      osaamisalaTuntematon: 1,
    });
    expect(rivit[0].osaamisalat).toHaveLength(2);
    expect(rivit[0].osaamisalat.map((o) => o.koodi)).toEqual(["A", "B"]);
  });

  it("lajittelee tutkinnot laskevasti käyttäjämäärän mukaan", () => {
    const rivit = kokoaKayttajamaarat(
      [
        { tutkinto_id: "1", osaamisala_koodi: null, cnt: "2" },
        { tutkinto_id: "2", osaamisala_koodi: null, cnt: "9" },
      ],
      () => undefined,
    );
    expect(rivit.map((r) => r.tutkintoId)).toEqual([2, 1]);
  });

  it("resolvoi lokalisoidut nimet tutkinnolle ja osaamisalalle", () => {
    const nimet: TutkintoNimet = {
      tutkinto: { fi: "Tutkinto" },
      osaamisalat: new Map([["A", { fi: "Osaamisala A" }]]),
      osat: new Map(),
    };
    const rivit = kokoaKayttajamaarat([{ tutkinto_id: 1, osaamisala_koodi: "A", cnt: 4 }], (id) =>
      id === 1 ? nimet : undefined,
    );
    expect(rivit[0].nimi).toEqual({ fi: "Tutkinto" });
    expect(rivit[0].osaamisalat[0].nimi).toEqual({ fi: "Osaamisala A" });
  });

  it("nimi on null kun resolvointi ei löydä tutkintoa", () => {
    const rivit = kokoaKayttajamaarat(
      [{ tutkinto_id: 1, osaamisala_koodi: "A", cnt: 1 }],
      () => undefined,
    );
    expect(rivit[0].nimi).toBeNull();
    expect(rivit[0].osaamisalat[0].nimi).toBeNull();
  });

  it("palauttaa tyhjän listan tyhjälle syötteelle", () => {
    expect(kokoaKayttajamaarat([], () => undefined)).toEqual([]);
  });

  it("erittelee profiileittain ja summaa osaamisalat profiilien yli", () => {
    const rivit = kokoaKayttajamaarat(
      [
        { tutkinto_id: 1, osaamisala_koodi: "A", profiili_id: "12", cnt: 2 },
        { tutkinto_id: 1, osaamisala_koodi: "A", profiili_id: null, cnt: 1 },
        { tutkinto_id: 1, osaamisala_koodi: null, profiili_id: "12", cnt: 1 },
        { tutkinto_id: 1, osaamisala_koodi: "A", profiili_id: "13", cnt: 4 },
      ],
      () => undefined,
      (id) =>
        id === 12 ? { profiiliId: 12, nimi: { fi: "Oppisopimus" }, poistettu: true } : undefined,
    );
    expect(rivit[0]).toMatchObject({
      kayttajaMaara: 8,
      osaamisalaTuntematon: 1,
      profiiliTuntematon: 1,
    });
    expect(rivit[0].osaamisalat).toEqual([{ koodi: "A", nimi: null, kayttajaMaara: 7 }]);
    expect(rivit[0].profiilit).toEqual([
      { profiiliId: 13, nimi: null, poistettu: false, kayttajaMaara: 4 },
      { profiiliId: 12, nimi: { fi: "Oppisopimus" }, poistettu: true, kayttajaMaara: 3 },
    ]);
  });

  it("profiilit on tyhjä lista, kun profiilitietoa ei ole", () => {
    const rivit = kokoaKayttajamaarat(
      [{ tutkinto_id: 1, osaamisala_koodi: null, cnt: 3 }],
      () => undefined,
    );
    expect(rivit[0].profiilit).toEqual([]);
    expect(rivit[0].profiiliTuntematon).toBe(3);
  });
});

describe("tunnistusperuste", () => {
  it("kaikki kategoriat raportilla", () => {
    expect(
      tunnistusperuste(
        { tyokokemus: { fi: "a" }, opinnot: { sv: "b" }, harrastukset: { en: "c" } },
        false,
      ),
    ).toEqual({
      tunnistettuTyokokemuksella: true,
      tunnistettuOpinnoilla: true,
      tunnistettuHarrastuksilla: true,
    });
  });

  it("osa kategorioista; tyhjä teksti ei ole perustelu", () => {
    expect(tunnistusperuste({ opinnot: { fi: "x" }, tyokokemus: { fi: "  " } }, false)).toEqual({
      tunnistettuTyokokemuksella: false,
      tunnistettuOpinnoilla: true,
      tunnistettuHarrastuksilla: false,
    });
  });

  it("ammatillinen osa ilman analyysiä on false", () => {
    expect(tunnistusperuste(undefined, false)).toEqual({
      tunnistettuTyokokemuksella: false,
      tunnistettuOpinnoilla: false,
      tunnistettuHarrastuksilla: false,
    });
  });

  it("yhteinen tutkinnon osa on null", () => {
    expect(tunnistusperuste({ tyokokemus: { fi: "a" } }, true)).toEqual({
      tunnistettuTyokokemuksella: null,
      tunnistettuOpinnoilla: null,
      tunnistettuHarrastuksilla: null,
    });
  });
});

describe("keraaOsaTulokset", () => {
  const unit = (
    tutkinnonOsaId: number,
    analyysi?: RaporttiUnitAnalyysi,
    taso: OsaamisTaso = "osaamista",
  ): RaporttiOsaaminenKohta => ({
    type: "unit",
    nimi: { fi: `Osa ${tutkinnonOsaId}` },
    tutkinnonOsaId,
    laajuus: null,
    taso,
    ...(analyysi ? { analyysi } : {}),
  });
  const group = (nimi: string, osat: RaporttiOsaaminenKohta[]): RaporttiOsaaminenKohta => ({
    type: "group",
    nimi: { fi: nimi },
    laajuusMin: null,
    laajuusMax: null,
    osat,
  });

  it("kerää osat sisäkkäisistä ryhmistä ja merkitsee yhteiset osat null-perusteella", () => {
    const tulokset = keraaOsaTulokset(
      group("Tutkinto", [
        group("Pakolliset tutkinnon osat", [
          unit(1, { tyokokemus: { fi: "x" } }),
          unit(2, undefined, "ei_tunnistettu"),
        ]),
        group("Yhteiset tutkinnon osat", [group("Viestintä", [unit(3, { opinnot: { fi: "y" } })])]),
      ]),
    );
    expect(tulokset).toEqual([
      {
        tutkinnonOsaId: 1,
        tunnistusTaso: "osaamista",
        tunnistettuTyokokemuksella: true,
        tunnistettuOpinnoilla: false,
        tunnistettuHarrastuksilla: false,
      },
      {
        tutkinnonOsaId: 2,
        tunnistusTaso: "ei_tunnistettu",
        tunnistettuTyokokemuksella: false,
        tunnistettuOpinnoilla: false,
        tunnistettuHarrastuksilla: false,
      },
      {
        tutkinnonOsaId: 3,
        tunnistusTaso: "osaamista",
        tunnistettuTyokokemuksella: null,
        tunnistettuOpinnoilla: null,
        tunnistettuHarrastuksilla: null,
      },
    ]);
  });

  it("tunnistaa yhteiset osat myös ruotsinkielisestä ryhmän nimestä", () => {
    const [tulos] = keraaOsaTulokset(group("Gemensamma examensdelar", [unit(5)]));
    expect(tulos.tunnistettuTyokokemuksella).toBeNull();
  });

  it("palauttaa tyhjän listan puuttuvalle rakenteelle", () => {
    expect(keraaOsaTulokset(undefined)).toEqual([]);
  });
});

describe("kokoaTutkinnonOsat", () => {
  it("yhdistää saman osan eri tunnistustasot yhdelle riville", () => {
    const osat = kokoaTutkinnonOsat(
      [
        perUnit({
          tutkinnon_osa_id: "10",
          tunnistus_taso: "osaamista",
          cnt: "5",
          tyokokemus_cnt: "3",
          opinnot_cnt: "1",
          harrastukset_cnt: "1",
          tieto_cnt: "5",
        }),
        perUnit({ tutkinnon_osa_id: "10", tunnistus_taso: "ei_tunnistettu", cnt: "2" }),
      ],
      new Map(),
    );
    expect(osat).toHaveLength(1);
    expect(osat[0]).toMatchObject({
      tutkinnonOsaId: 10,
      osaamista: 5,
      eiTunnistettu: 2,
      tunnistettuTyokokemuksella: 3,
      tunnistettuOpinnoilla: 1,
      tunnistettuHarrastuksilla: 1,
      tunnistustapaTiedossa: 5,
    });
  });

  it("ei laske tunnistusperusteita ei_tunnistettu-tasolle", () => {
    const osat = kokoaTutkinnonOsat(
      [
        perUnit({
          tunnistus_taso: "ei_tunnistettu",
          cnt: 4,
          tyokokemus_cnt: 9,
          opinnot_cnt: 9,
          harrastukset_cnt: 9,
          tieto_cnt: 4,
        }),
      ],
      new Map(),
    );
    expect(osat[0]).toMatchObject({
      tunnistettuTyokokemuksella: 0,
      tunnistettuOpinnoilla: 0,
      tunnistettuHarrastuksilla: 0,
      tunnistustapaTiedossa: 0,
    });
  });

  it("summaa tunnistusperusteet osaamista- ja jonkin_verran-tasoilta", () => {
    const osat = kokoaTutkinnonOsat(
      [
        perUnit({ cnt: 2, tyokokemus_cnt: 2, tieto_cnt: 2 }),
        perUnit({
          tunnistus_taso: "jonkin_verran_osaamista",
          cnt: 3,
          tyokokemus_cnt: 1,
          opinnot_cnt: 2,
          tieto_cnt: 3,
        }),
      ],
      new Map(),
    );
    expect(osat[0]).toMatchObject({
      osaamista: 2,
      jonkinVerranOsaamista: 3,
      tunnistettuTyokokemuksella: 3,
      tunnistettuOpinnoilla: 2,
      tunnistettuHarrastuksilla: 0,
      tunnistustapaTiedossa: 5,
    });
  });

  it("yhteisille tutkinnon osille perusteet ovat null", () => {
    const osat = kokoaTutkinnonOsat(
      [perUnit({ tutkinnon_osa_id: 4, cnt: 3 })],
      new Map(),
      new Map<number, OsanRyhma>([[4, { ryhma: "yto", osaamisalaKoodi: null }]]),
    );
    expect(osat[0]).toMatchObject({
      tunnistettuTyokokemuksella: null,
      tunnistettuOpinnoilla: null,
      tunnistettuHarrastuksilla: null,
    });
  });

  it("perusteet ovat null, kun tunnistetuista arvioista yhdeltäkään ei ole tietoa", () => {
    const [vanha, osittainen, eiTunnistettuja] = kokoaTutkinnonOsat(
      [
        perUnit({ tutkinnon_osa_id: 1, cnt: 2, tieto_cnt: 0 }),
        perUnit({ tutkinnon_osa_id: 2, cnt: 2, tyokokemus_cnt: 1, tieto_cnt: 1 }),
        perUnit({ tutkinnon_osa_id: 3, tunnistus_taso: "ei_tunnistettu", cnt: 2 }),
      ],
      new Map(),
    );
    expect(vanha.tunnistettuTyokokemuksella).toBeNull();
    expect(osittainen).toMatchObject({ tunnistettuTyokokemuksella: 1, tunnistustapaTiedossa: 1 });
    expect(eiTunnistettuja.tunnistettuTyokokemuksella).toBe(0);
  });

  it("liittää osan nimen kun se löytyy kartasta", () => {
    const osat = kokoaTutkinnonOsat(
      [perUnit({ tutkinnon_osa_id: 7 })],
      new Map([[7, { fi: "Osan nimi" }]]),
    );
    expect(osat[0].nimi).toEqual({ fi: "Osan nimi" });
  });

  describe("järjestys", () => {
    const rivi = (id: number) => perUnit({ tutkinnon_osa_id: id });

    it("järjestää rivit osienNimet-kartan (rakenteen) järjestyksessä", () => {
      const osat = kokoaTutkinnonOsat(
        [rivi(1), rivi(2), rivi(3)],
        new Map([
          [3, { fi: "Pakollinen" }],
          [1, { fi: "Valinnainen" }],
          [2, { fi: "Yhteinen" }],
        ]),
      );
      expect(osat.map((o) => o.tutkinnonOsaId)).toEqual([3, 1, 2]);
    });

    it("kartasta puuttuvat osat menevät loppuun tunnistejärjestyksessä", () => {
      const osat = kokoaTutkinnonOsat(
        [rivi(9), rivi(1), rivi(5), rivi(2)],
        new Map([[5, { fi: "Rakenteessa" }]]),
      );
      expect(osat.map((o) => o.tutkinnonOsaId)).toEqual([5, 1, 2, 9]);
    });

    it("tyhjällä kartalla järjestys on tunnistejärjestys", () => {
      const osat = kokoaTutkinnonOsat([rivi(3), rivi(1), rivi(2)], new Map());
      expect(osat.map((o) => o.tutkinnonOsaId)).toEqual([1, 2, 3]);
    });

    it("ryhmittelee: pakolliset, osaamisaloittain, valinnaiset, yto, muut", () => {
      const osienNimet = new Map<number, { fi: string }>([
        [6, { fi: "YTO" }],
        [5, { fi: "Valinnainen" }],
        [4, { fi: "Osaamisala B" }],
        [3, { fi: "Osaamisala A" }],
        [2, { fi: "Pakollinen" }],
      ]);
      const osienRyhmat = new Map<number, OsanRyhma>([
        [6, { ryhma: "yto", osaamisalaKoodi: null }],
        [5, { ryhma: "valinnainen", osaamisalaKoodi: null }],
        [4, { ryhma: "osaamisala_pakollinen", osaamisalaKoodi: "B" }],
        [3, { ryhma: "osaamisala_pakollinen", osaamisalaKoodi: "A" }],
        [2, { ryhma: "pakollinen", osaamisalaKoodi: null }],
      ]);
      const osaamisalaNimet = new Map([
        ["A", { fi: "Ala A" }],
        ["B", { fi: "Ala B" }],
      ]);
      const osat = kokoaTutkinnonOsat(
        [rivi(1), rivi(2), rivi(3), rivi(4), rivi(5), rivi(6)],
        osienNimet,
        osienRyhmat,
        osaamisalaNimet,
      );
      expect(osat.map((o) => o.tutkinnonOsaId)).toEqual([2, 3, 4, 5, 6, 1]);
      expect(osat.map((o) => o.ryhma)).toEqual([
        "pakollinen",
        "osaamisala_pakollinen",
        "osaamisala_pakollinen",
        "valinnainen",
        "yto",
        "muu",
      ]);
      expect(osat[1]).toMatchObject({ osaamisalaKoodi: "A", osaamisalaNimi: { fi: "Ala A" } });
      expect(osat[0]).toMatchObject({ osaamisalaKoodi: null, osaamisalaNimi: null });
    });
  });
});

describe("osanRyhma / kokoaOsienRyhmat", () => {
  const osa = (over: Partial<FlatUnit>): FlatUnit => ({
    tutkinnonOsaId: 1,
    koodiArvo: "1",
    nimi: {},
    laajuus: null,
    pakollisuus: "valinnainen",
    osaamisalaKoodi: null,
    onYto: false,
    onTotsu: false,
    ...over,
  });

  it("päättelee ryhmän pakollisuudesta ja YTO/TOTSU-kontekstista", () => {
    expect(osanRyhma(osa({ pakollisuus: "yhteinen_pakollinen" })).ryhma).toBe("pakollinen");
    expect(osanRyhma(osa({ pakollisuus: "valinnainen" })).ryhma).toBe("valinnainen");
    expect(osanRyhma(osa({ pakollisuus: "tuntematon" })).ryhma).toBe("muu");
    expect(osanRyhma(osa({ pakollisuus: "yhteinen_pakollinen", onYto: true })).ryhma).toBe("yto");
    expect(osanRyhma(osa({ onTotsu: true })).ryhma).toBe("muu");
    expect(osanRyhma(osa({ pakollisuus: "osaamisala_pakollinen", osaamisalaKoodi: "A" }))).toEqual({
      ryhma: "osaamisala_pakollinen",
      osaamisalaKoodi: "A",
    });
  });

  it("osaamisalan pakollinen ilman osaamisalaa on pakollinen", () => {
    expect(osanRyhma(osa({ pakollisuus: "osaamisala_pakollinen" })).ryhma).toBe("pakollinen");
  });

  it("ensimmäinen esiintymä ratkaisee ja id:ttömät ohitetaan", () => {
    const ryhmat = kokoaOsienRyhmat([
      osa({ tutkinnonOsaId: 7, pakollisuus: "osaamisala_pakollinen", osaamisalaKoodi: "A" }),
      osa({ tutkinnonOsaId: 7, pakollisuus: "valinnainen" }),
      osa({ tutkinnonOsaId: null, pakollisuus: "yhteinen_pakollinen" }),
    ]);
    expect(ryhmat.size).toBe(1);
    expect(ryhmat.get(7)).toEqual({ ryhma: "osaamisala_pakollinen", osaamisalaKoodi: "A" });
  });
});

describe("kokoaYhteenveto", () => {
  it("laskee puuttuvat tunnistusperusteet ammatillisista osista ja välittää profiilin", () => {
    const tulos = kokoaYhteenveto({
      tutkintoId: 1,
      nimet: {
        tutkinto: null,
        osaamisalat: new Map(),
        osat: new Map(),
        osienRyhmat: new Map<number, OsanRyhma>([
          [1, { ryhma: "pakollinen", osaamisalaKoodi: null }],
          [2, { ryhma: "yto", osaamisalaKoodi: null }],
        ]),
      },
      profiili: { profiiliId: 12, nimi: { fi: "P" }, poistettu: false },
      userCounts: undefined,
      langRows: [],
      totalsRows: [],
      perUnitRows: [
        perUnit({ tutkinnon_osa_id: 1, cnt: 3, tieto_cnt: 1, vanha_cnt: 2 }),
        perUnit({
          tutkinnon_osa_id: 1,
          tunnistus_taso: "jonkin_verran_osaamista",
          cnt: 2,
          vanha_cnt: 2,
        }),
        perUnit({ tutkinnon_osa_id: 1, tunnistus_taso: "ei_tunnistettu", cnt: 5, vanha_cnt: 5 }),
        perUnit({ tutkinnon_osa_id: 2, cnt: 4, vanha_cnt: 4 }),
        // Rakenteesta puuttuva osa (esim. perusteversion vaihduttua): uusissa
        // haastatteluissa NULL ei ole puuttuvaa tietoa, vanhoissa on.
        perUnit({ tutkinnon_osa_id: 3, cnt: 6, vanha_cnt: 1 }),
      ],
      workExp: undefined,
    });
    expect(tulos.tunnistettuOsaaminen.tunnistustapaPuuttuu).toBe(5);
    expect(tulos.profiili).toEqual({ profiiliId: 12, nimi: { fi: "P" }, poistettu: false });
    expect(tulos.tutkinnonOsat.map((o) => o.ryhma)).toEqual(["pakollinen", "yto", "muu"]);
  });

  it("ilman rajausta profiili-kenttää ei ole", () => {
    const tulos = kokoaYhteenveto({
      tutkintoId: 1,
      nimet: { tutkinto: null, osaamisalat: new Map(), osat: new Map() },
      userCounts: undefined,
      langRows: [],
      totalsRows: [],
      perUnitRows: [],
      workExp: undefined,
    });
    expect(tulos).not.toHaveProperty("profiili");
    expect(tulos.tunnistettuOsaaminen.tunnistustapaPuuttuu).toBe(0);
  });

  it("kokoaa täyden yhteenvetorakenteen", () => {
    const tulos = kokoaYhteenveto({
      tutkintoId: 1,
      nimet: { tutkinto: { fi: "Tutkinto" }, osaamisalat: new Map(), osat: new Map() },
      userCounts: { total: "10", with_report: "7" },
      langRows: [
        { kieli: "fi", cnt: "8" },
        { kieli: "sv", cnt: "2" },
      ],
      totalsRows: [
        { tunnistus_taso: "osaamista", cnt: "5" },
        { tunnistus_taso: "ei_tunnistettu", cnt: "3" },
      ],
      perUnitRows: [],
      workExp: {
        avg_years: "4.5",
        median_years: "3.0",
        bucket_0_1: "1",
        bucket_1_3: "2",
        bucket_3_5: "3",
        bucket_5_10: "4",
        bucket_10_plus: "5",
      },
    });
    expect(tulos.nimi).toEqual({ fi: "Tutkinto" });
    expect(tulos.kayttajaMaarat).toMatchObject({
      aloitetutHaastattelut: 10,
      valmistuneetRaportit: 7,
      kielet: { fi: 8, sv: 2 },
    });
    expect(tulos.tunnistettuOsaaminen.yhteensa).toMatchObject({
      osaamista: 5,
      jonkinVerranOsaamista: 0,
      eiTunnistettu: 3,
    });
    expect(tulos.opiskelijoidenTaustatiedot.tyokokemusVuosina).toMatchObject({
      keskiarvo: 4.5,
      mediaani: 3,
      jakauma: { "0-1": 1, "1-3": 2, "3-5": 3, "5-10": 4, yli10: 5 },
    });
  });

  it("nollatilasto tyhjälle datalle (200 ilman virhettä)", () => {
    const tulos = kokoaYhteenveto({
      tutkintoId: 2,
      nimet: { tutkinto: null, osaamisalat: new Map(), osat: new Map() },
      userCounts: { total: "0", with_report: "0" },
      langRows: [],
      totalsRows: [],
      perUnitRows: [],
      workExp: { avg_years: null, median_years: null },
    });
    expect(tulos.kayttajaMaarat.aloitetutHaastattelut).toBe(0);
    expect(tulos.kayttajaMaarat.kielet).toEqual({});
    expect(tulos.opiskelijoidenTaustatiedot.tyokokemusVuosina.keskiarvo).toBeNull();
    expect(tulos.opiskelijoidenTaustatiedot.tyokokemusVuosina.mediaani).toBeNull();
    expect(tulos.tutkinnonOsat).toEqual([]);
  });

  it("kestää puuttuvan userCounts/workExp-rivin", () => {
    const tulos = kokoaYhteenveto({
      tutkintoId: 3,
      nimet: { tutkinto: null, osaamisalat: new Map(), osat: new Map() },
      userCounts: undefined,
      langRows: [],
      totalsRows: [],
      perUnitRows: [],
      workExp: undefined,
    });
    expect(tulos.kayttajaMaarat.aloitetutHaastattelut).toBe(0);
    expect(tulos.opiskelijoidenTaustatiedot.tyokokemusVuosina.jakauma["0-1"]).toBe(0);
  });
});

describe("kokoaHaastattelut", () => {
  const analytics = {
    thread_id: "t1",
    tutkinto_id: 1,
    aloitusaika: new Date(2026, 2, 15),
    tyokokemus_vuodet: "4.6",
    kieli: "fi",
    peruskoulu_vuosi: 2010,
    ammatillinen_vuosi: null,
    ammatillinen_kesken: null,
    lukio_vuosi: null,
    lukio_kesken: null,
    korkeakoulu_vuosi: null,
    korkeakoulu_kesken: null,
    ulkomaan_opinnot: null,
    muu_osaaminen: null,
  };
  const peruste = (
    tyokokemus: boolean | null,
    opinnot: boolean | null,
    harrastukset: boolean | null,
  ) => ({
    tunnistettu_tyokokemuksella: tyokokemus,
    tunnistettu_opinnoilla: opinnot,
    tunnistettu_harrastuksilla: harrastukset,
  });

  it("liittää thread-kohtaiset tunnistukset ja pyöristää työkokemusvuodet", () => {
    const rivit = kokoaHaastattelut(
      [analytics],
      [
        { thread_id: "t1", tutkinnon_osa_id: "10", tunnistus_taso: "osaamista" },
        { thread_id: "t1", tutkinnon_osa_id: "11", tunnistus_taso: "jonkin_verran_osaamista" },
        { thread_id: "t1", tutkinnon_osa_id: "12", tunnistus_taso: "ei_tunnistettu" },
      ],
    );
    expect(rivit).toHaveLength(1);
    expect(rivit[0]).toMatchObject({
      id: 0,
      pvm: "2026-03-15",
      tyokokemusVuosia: 5,
      osatOsaamista: [10],
      osatJonkinVerran: [11],
      osatEiTunnistettu: [12],
      kieli: "fi",
    });
  });

  it("johtaa tunnistusperusteet tunnistettujen osien perusteluista", () => {
    const rivit = kokoaHaastattelut(
      [analytics],
      [
        {
          thread_id: "t1",
          tutkinnon_osa_id: 1,
          tunnistus_taso: "osaamista",
          ...peruste(true, false, false),
        },
        {
          thread_id: "t1",
          tutkinnon_osa_id: 2,
          tunnistus_taso: "ei_tunnistettu",
          ...peruste(false, true, true),
        },
        {
          thread_id: "t1",
          tutkinnon_osa_id: 3,
          tunnistus_taso: "jonkin_verran_osaamista",
          ...peruste(null, null, null),
        },
      ],
    );
    expect(rivit[0]).toMatchObject({
      tunnistettuTyokokemuksella: true,
      tunnistettuOpinnoilla: false,
      tunnistettuHarrastuksilla: false,
    });
  });

  it("perusteet ovat false, kun tietoa on mutta yksikään tunnistettu osa ei perustu taustaan", () => {
    const rivit = kokoaHaastattelut(
      [analytics],
      [
        {
          thread_id: "t1",
          tutkinnon_osa_id: 1,
          tunnistus_taso: "ei_tunnistettu",
          ...peruste(false, false, false),
        },
      ],
    );
    expect(rivit[0].tunnistettuOpinnoilla).toBe(false);
  });

  it("käyttää oletuksia null-kentille; perusteet null ilman tallennettua tietoa", () => {
    const rivit = kokoaHaastattelut(
      [{ ...analytics, kieli: null, ammatillinen_kesken: null }],
      [{ thread_id: "t1", tutkinnon_osa_id: 1, tunnistus_taso: "osaamista" }],
    );
    expect(rivit[0].kieli).toBe("unknown");
    expect(rivit[0].tunnistettuTyokokemuksella).toBeNull();
    expect(rivit[0].tunnistettuOpinnoilla).toBeNull();
    expect(rivit[0].tunnistettuHarrastuksilla).toBeNull();
    expect(rivit[0].ammatillinenKesken).toBe(false);
    expect(kokoaHaastattelut([analytics], [])[0].osatOsaamista).toEqual([]);
  });

  it("antaa juoksevan id:n usealle riville", () => {
    const rivit = kokoaHaastattelut(
      [
        { ...analytics, thread_id: "t1" },
        { ...analytics, thread_id: "t2" },
      ],
      [],
    );
    expect(rivit.map((r) => r.id)).toEqual([0, 1]);
  });

  it("tyokokemusVuosia on null kun lähde on null", () => {
    const rivit = kokoaHaastattelut([{ ...analytics, tyokokemus_vuodet: null }], []);
    expect(rivit[0].tyokokemusVuosia).toBeNull();
  });

  it("liittää profiilin ja osaamisalan nimineen", () => {
    const nimet = new Map([["1777", { fi: "Viheralan osaamisala" }]]);
    const rivit = kokoaHaastattelut(
      [
        { ...analytics, thread_id: "t1", profiili_id: "12", osaamisala_koodi: "1777" },
        { ...analytics, thread_id: "t2", profiili_id: 13, osaamisala_koodi: "9999" },
      ],
      [],
      nimet,
    );
    expect(rivit[0]).toMatchObject({
      profiiliId: 12,
      osaamisalaKoodi: "1777",
      osaamisalaNimi: { fi: "Viheralan osaamisala" },
    });
    expect(rivit[1]).toMatchObject({
      profiiliId: 13,
      osaamisalaKoodi: "9999",
      osaamisalaNimi: null,
    });
  });

  it("profiili ja osaamisala ovat null, kun niitä ei ole", () => {
    const [ilman, tyhja] = kokoaHaastattelut(
      [
        { ...analytics, thread_id: "t1" },
        { ...analytics, thread_id: "t2", profiili_id: null, osaamisala_koodi: "" },
      ],
      [],
    );
    for (const rivi of [ilman, tyhja]) {
      expect(rivi).toMatchObject({ profiiliId: null, osaamisalaKoodi: null, osaamisalaNimi: null });
    }
  });

  it("palauttaa tyhjän listan tyhjälle datalle", () => {
    expect(kokoaHaastattelut([], [])).toEqual([]);
  });
});
