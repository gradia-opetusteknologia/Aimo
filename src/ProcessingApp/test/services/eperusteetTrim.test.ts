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
 * ePerusteet/TOTSU-aineiston karsinta (`eperusteetTrim`).
 *
 * Karsinnan keskeinen invariantti: karsittu rakenne tuottaa lukupolulla
 * (`buildTutkintoDetailsLocalizedFromData`) **täsmälleen saman** lokalisoidun
 * rakenteen kuin raaka ePerusteet-vastaus. Näin tietokantaan voi tallettaa vain
 * tarvitut kentät pudottamatta yhtään lukupolun käyttämää tietoa — erityisesti
 * `ammattitaitovaatimusten kohdealueet` säilyvät sekä perusteen osille että
 * TOTSU:n omille tutkinnon osille.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildTutkintoDetailsLocalizedFromData,
  readAhotMatchAvaimet,
} from "../../app/services/eperusteetService";
import { trimPerusteData, trimTotsuData } from "../../app/services/eperusteetTrim";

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

// Liiketoiminnan perustutkinto (TOTSU-ankkuri 6607528), ei osaamisaloja.
const LIIKETOIMINTA_ID = "8505690";
// Ravintola- ja catering-alan perustutkinto, kaksi osaamisalaa.
const RAVINTOLA_ID = "8516664";
const TOTSU_ID = "6607528";

let liiketoimintaData: any;
let ravintolaData: any;
let totsuData: any;

beforeAll(async () => {
  [liiketoimintaData, ravintolaData, totsuData] = await Promise.all([
    readFixture(LIIKETOIMINTA_ID),
    readFixture(RAVINTOLA_ID),
    readFixture(TOTSU_ID),
  ]);
});

/** Kerää kaikki unit-solmut rakennepuusta. */
function walkUnits(node: any, acc: any[] = []): any[] {
  if (!node) return acc;
  if (node.type === "unit") {
    acc.push(node);
    return acc;
  }
  for (const child of node.osat || []) walkUnits(child, acc);
  return acc;
}

function walkGroups(node: any, acc: any[] = []): any[] {
  if (!node) return acc;
  if (node.type === "group") acc.push(node);
  for (const child of node.osat || []) walkGroups(child, acc);
  return acc;
}

describe("trimPerusteData", () => {
  it("säilyttää lukupolun käyttämät metatiedot ja pudottaa ylimääräisen datan", () => {
    const trimmed: any = trimPerusteData(liiketoimintaData);
    expect(trimmed.id).toBe(liiketoimintaData.id);
    expect(trimmed.nimi).toEqual(expect.objectContaining({ fi: "Liiketoiminnan perustutkinto" }));
    expect(trimmed.diaarinumero).toBe(liiketoimintaData.diaarinumero);
    expect(trimmed.voimassaoloAlkaa).toBe(liiketoimintaData.voimassaoloAlkaa);
    // Vain rakennepuun sisältävä suoritustapa säilytetään (reformi etusijalla).
    expect(Array.isArray(trimmed.suoritustavat)).toBe(true);
    expect(trimmed.suoritustavat).toHaveLength(1);
    expect(trimmed.suoritustavat[0].rakenne).toBeDefined();
    // Karsittu aineisto on selvästi pienempi kuin raaka (raaka möhkäle pois).
    const rawSize = JSON.stringify(liiketoimintaData).length;
    const trimmedSize = JSON.stringify(trimmed).length;
    expect(trimmedSize).toBeLessThan(rawSize);
  });

  it("säilyttää AHOT-täsmäytyksen match-avaimet", () => {
    // Tietokantaan talletettu karsittu aineisto on `hae.ts`:n ensisijainen lähde,
    // joten korvattujen perusteiden diaarit ja koulutuskoodi eivät saa kadota.
    const trimmed: any = trimPerusteData(liiketoimintaData);
    expect(readAhotMatchAvaimet(trimmed)).toEqual(readAhotMatchAvaimet(liiketoimintaData));
    expect(readAhotMatchAvaimet(trimmed)).toEqual({
      diaarinumero: "OPH-4394-2023",
      korvattavatDiaarinumerot: ["OPH-5162-2021"],
      koulutuskoodiArvo: "331101",
    });
  });

  it("tuottaa lukupolulla saman lokalisoidun rakenteen kuin raaka aineisto (liiketoiminta)", () => {
    const fromRaw = buildTutkintoDetailsLocalizedFromData(liiketoimintaData);
    const fromTrimmed = buildTutkintoDetailsLocalizedFromData(trimPerusteData(liiketoimintaData));
    expect(fromTrimmed).toEqual(fromRaw);
  });

  it("tuottaa lukupolulla saman rakenteen myös osaamisaloilla (ravintola)", () => {
    const fromRaw = buildTutkintoDetailsLocalizedFromData(ravintolaData);
    const fromTrimmed = buildTutkintoDetailsLocalizedFromData(trimPerusteData(ravintolaData));
    expect(fromTrimmed).toEqual(fromRaw);
    // Osaamisalat säilyvät karsinnan läpi.
    expect(fromTrimmed.osaamisalat.map((o) => o.koodiarvo).sort()).toEqual(["1797", "1798"]);
  });

  it("säilyttää tutkintonimikkeiden (osaamisala, nimike) -parin karsinnan läpi (ravintola)", () => {
    const fromTrimmed = buildTutkintoDetailsLocalizedFromData(trimPerusteData(ravintolaData));
    // Ravintola: Tarjoilija (10067) + Kokki (10140) ovat ePerusteissa kytkemättömiä
    // → monistuvat molemmille osaamisaloille (1797, 1798) → komposiitti-id
    // "<osaamisala>:<arvo>".
    expect(fromTrimmed.tutkintonimikkeet.map((t) => t.id).sort()).toEqual([
      "1797:10067",
      "1797:10140",
      "1798:10067",
      "1798:10140",
    ]);
  });

  it("säilyttää ammattitaitovaatimusten kohdealueet vähintään yhdellä tutkinnon osalla", () => {
    const fromTrimmed = buildTutkintoDetailsLocalizedFromData(trimPerusteData(liiketoimintaData));
    const units = walkUnits(fromTrimmed.rakenne);
    expect(units.length).toBeGreaterThan(0);
    const withKohdealueet = units.filter(
      (u) =>
        Array.isArray(u.ammattitaitovaatimustenKohdealueet) &&
        u.ammattitaitovaatimustenKohdealueet.length > 0,
    );
    expect(withKohdealueet.length).toBeGreaterThan(0);
    // Jokainen säilytetty kohdealue on LocalizedString (vähintään fi).
    for (const u of withKohdealueet) {
      for (const ka of u.ammattitaitovaatimustenKohdealueet) {
        expect(typeof ka).toBe("object");
        expect(typeof ka.fi).toBe("string");
      }
    }
  });

  it("säilyttää rakennepuun nimikesolmun koodiarvon", () => {
    // Media-alan PT ilmaisee nimike↔osaamisala-kytköksen vain rakenteellisesti:
    // osaamisalaryhmän alla on rooli="tutkintonimike" -solmu koodiarvoineen.
    // Ilman tätä kenttää kytkös katoaa karsinnassa eikä sitä voi johtaa
    // tietokannasta luetusta aineistosta.
    const trimmed: any = trimPerusteData({
      id: 1,
      suoritustavat: [
        {
          suoritustapakoodi: "reformi",
          rakenne: {
            osat: [
              {
                rooli: "osaamisala",
                osaamisala: { osaamisalakoodiArvo: "1736" },
                osat: [
                  {
                    rooli: "tutkintonimike",
                    tutkintonimike: { arvo: "10152", uri: "x" },
                    osat: [],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const osaamisalaSolmu = trimmed.suoritustavat[0].rakenne.osat[0];
    expect(osaamisalaSolmu.osaamisala).toEqual({ osaamisalakoodiArvo: "1736" });
    // Vain `arvo` säilyy; muut koodiston kentät karsiutuvat.
    expect(osaamisalaSolmu.osat[0].tutkintonimike).toEqual({ arvo: "10152" });
  });

  it("säilyttää perusteen yleiskuvaukset haastattelun kontekstiin", () => {
    const trimmed: any = trimPerusteData(liiketoimintaData);
    expect(trimmed.suorittaneenOsaaminen).toEqual(
      expect.objectContaining({
        fi: liiketoimintaData.suorittaneenOsaaminen.fi,
        sv: liiketoimintaData.suorittaneenOsaaminen.sv,
        en: liiketoimintaData.suorittaneenOsaaminen.en,
      }),
    );
    expect(trimmed.tyotehtavatJoissaVoiToimia).toEqual(
      expect.objectContaining({ fi: liiketoimintaData.tyotehtavatJoissaVoiToimia.fi }),
    );
    // Koodisto-metatiedot (_id yms.) eivät säily.
    expect(Object.keys(trimmed.suorittaneenOsaaminen).sort()).toEqual(["en", "fi", "sv"]);
    // Peruste ilman kuvauksia ei saa kenttiä lainkaan.
    const ilmanKuvauksia: any = trimPerusteData({ id: 1 });
    expect(ilmanKuvauksia.suorittaneenOsaaminen).toBeUndefined();
    expect(ilmanKuvauksia.tyotehtavatJoissaVoiToimia).toBeUndefined();
  });

  it("säilyttää koulutustyypin (PT/AT/EAT) talletettavaksi", () => {
    const kanssa: any = trimPerusteData({ id: 1, koulutustyyppi: "koulutustyyppi_11" });
    expect(kanssa.koulutustyyppi).toBe("koulutustyyppi_11");
    // Ei kenttää kun lähteestä puuttuu.
    const ilman: any = trimPerusteData({ id: 1 });
    expect(ilman.koulutustyyppi).toBeUndefined();
  });

  it("ei kaadu null/undefined-syötteistä", () => {
    expect(trimPerusteData(null)).toBeNull();
    expect(trimPerusteData(undefined)).toBeUndefined();
    expect(trimPerusteData("ei objekti")).toBe("ei objekti");
  });
});

describe("trimTotsuData", () => {
  it("säilyttää vain 'oma'-tyyppiset tutkinnon osat", () => {
    const rawOmaCount = totsuData.tutkinnonOsat.filter(
      (t: any) => t?.tosa?.tyyppi === "oma",
    ).length;
    expect(rawOmaCount).toBeGreaterThanOrEqual(2);

    const trimmed: any = trimTotsuData(totsuData);
    expect(trimmed.tutkinnonOsat).toHaveLength(rawOmaCount);
    for (const o of trimmed.tutkinnonOsat) {
      expect(o.tosa.tyyppi).toBe("oma");
    }
    // Karsinta pienentää aineistoa merkittävästi.
    expect(JSON.stringify(trimmed).length).toBeLessThan(JSON.stringify(totsuData).length);
  });

  it("säilyttää omien tutkinnon osien koodin, laajuuden, nimen ja kohdealueet", () => {
    const trimmed: any = trimTotsuData(totsuData);
    const first = trimmed.tutkinnonOsat[0];
    expect(first.tosa.omatutkinnonosa.koodi).toBeDefined();
    expect(typeof first.tosa.omatutkinnonosa.laajuus).toBe("number");
    expect(typeof first.tekstiKappale.nimi.fi).toBe("string");
    const kohdealueet = first.tosa.omatutkinnonosa.ammattitaitovaatimukset?.kohdealueet;
    expect(Array.isArray(kohdealueet)).toBe(true);
    expect(kohdealueet.length).toBeGreaterThan(0);
    expect(typeof kohdealueet[0].kuvaus.fi).toBe("string");
  });

  it("tuottaa lukupolulla saman 'Paikalliset tutkinnon osat' -ryhmän kuin raaka TOTSU", () => {
    const fromRaw = buildTutkintoDetailsLocalizedFromData(liiketoimintaData, {
      totsuData,
    });
    const fromTrimmed = buildTutkintoDetailsLocalizedFromData(trimPerusteData(liiketoimintaData), {
      totsuData: trimTotsuData(totsuData),
    });
    expect(fromTrimmed).toEqual(fromRaw);

    // Varmista että ryhmä todella muodostui ja sisältää oma-osat kohdealueineen.
    const omaGroup = walkGroups(fromTrimmed.rakenne).find(
      (g) => g.nimi?.fi === "Paikalliset tutkinnon osat",
    );
    expect(omaGroup).toBeDefined();
    expect(omaGroup.osat.length).toBeGreaterThanOrEqual(2);
    expect(
      omaGroup.osat.some(
        (u: any) =>
          Array.isArray(u.ammattitaitovaatimustenKohdealueet) &&
          u.ammattitaitovaatimustenKohdealueet.length > 0,
      ),
    ).toBe(true);
  });

  it("säilyttää omistavan koulutustoimijan (oppilaitoksen) nimen", () => {
    const trimmed: any = trimTotsuData({
      tutkinnonOsat: [],
      koulutustoimija: {
        nimi: { fi: "Esimerkki Oppilaitos", sv: "Exempel" },
        organisaatio: "1.2.3",
      },
    });
    expect(trimmed.koulutustoimija).toEqual({
      nimi: { fi: "Esimerkki Oppilaitos", sv: "Exempel" },
    });
  });

  it("ei kaadu null/undefined- tai vajaista syötteistä", () => {
    expect(trimTotsuData(null)).toBeNull();
    expect(trimTotsuData({})).toEqual({ tutkinnonOsat: [] });
    expect(trimTotsuData({ tutkinnonOsat: [{ tosa: { tyyppi: "perusteesta" } }] })).toEqual({
      tutkinnonOsat: [],
    });
  });
});
