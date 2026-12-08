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
import { OpiskelijaProfiili } from "@ostu/models";
import { beforeAll, describe, expect, it } from "vitest";
import { onJakolinkkiVanhentunut, parseKoski } from "../../../app/services/opintopolku/koskiParser";
import { KoskiOppija } from "../../../app/services/opintopolku/koskiSchema";

const FIXTURE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "fixtures",
  "koski",
);

async function lataaOppija(nimi: string): Promise<KoskiOppija> {
  const raw = await readFile(path.join(FIXTURE_DIR, `${nimi}.json`), "utf-8");
  return KoskiOppija.parse(JSON.parse(raw));
}

/** Rakentaa minimaalisen, skeeman läpäisevän Oppija-objektin reunatapaustesteille. */
function teeOppija(
  opiskeluoikeudet: unknown[],
  jakolinkki?: { voimassaAsti?: string },
): KoskiOppija {
  return KoskiOppija.parse({ opiskeluoikeudet, ...(jakolinkki ? { jakolinkki } : {}) });
}

const NYT = new Date("2026-01-01T00:00:00.000Z");

describe("parseKoski — oppija-perus", () => {
  let oppija: KoskiOppija;
  beforeAll(async () => {
    oppija = await lataaOppija("oppija-perus");
  });

  it("ei vuoda henkilötietoja profiiliin", () => {
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    const json = JSON.stringify(profiili);
    expect(json).not.toContain("Testinen");
    expect(json).not.toContain("010100A1234");
    expect(json).not.toContain("Synteettinen");
  });

  it("perusKoulu: valmistunut + valmistumisvuosi", () => {
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.perusKoulu.status).toBe("valmistunut");
    expect(profiili.opinnot.perusKoulu.valmistumisvuosi).toBe(2016);
  });

  it("ammatillinen kesken: kentät + AHOT-match + osaamisala", () => {
    const { profiili, status } = parseKoski(oppija, {
      nyt: NYT,
      kohdeDiaarinumero: "OPH-4420-2023",
      kohdeLaajuus: 180,
    });
    const k = profiili.opinnot.koulutukset[0];
    expect(k.tyyppi).toBe("ammatillinenKoulutus");
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.valmistui).toBe(false);
    expect(k.aloittamisvuosi).toBe(2023);
    expect(k.ammattiTutkinnonAste).toBe("perustutkinto");
    expect(k.liittyyTutkintoon).toBe("liittyy");
    expect(k.osaamisala?.koodiarvo).toBe("1576");
    expect(status.tutkintoMatch).toBe(true);
  });

  it("suorituksenOsuus skaalautuu kohdelaajuuden mukaan", () => {
    // Suoritettu (arvioitu) laajuus = 20 + 15 = 35 (kolmas osasuoritus ilman arviointia ei lasketa).
    const osuus = (laajuus: number) => {
      const { profiili } = parseKoski(oppija, {
        nyt: NYT,
        kohdeDiaarinumero: "OPH-4420-2023",
        kohdeLaajuus: laajuus,
      });
      const k = profiili.opinnot.koulutukset[0];
      return k.tyyppi === "ammatillinenKoulutus" ? k.suorituksenOsuus : null;
    };
    expect(osuus(180)).toBe("alle_puolet"); // 35/180 ≈ 0.19
    expect(osuus(60)).toBe("noin_puolet"); // 35/60 ≈ 0.58
    expect(osuus(40)).toBe("yli_puolet"); // 35/40 ≈ 0.88
  });

  it("ei kohdetutkintoa => tutkintoMatch false, liittyyTutkintoon ei_liity", () => {
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    expect(status.tutkintoMatch).toBe(false);
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi === "ammatillinenKoulutus") expect(k.liittyyTutkintoon).toBe("ei_liity");
  });

  it("kenttametatiedot merkitsee tuodut kentät opintopolku-lähteisiksi", () => {
    const { profiili } = parseKoski(oppija, { nyt: NYT, kohdeDiaarinumero: "OPH-4420-2023" });
    const meta = profiili.kenttametatiedot ?? {};
    const nimiMeta = meta["opinnot.koulutukset[0].tutkintoTaiPaaine"];
    expect(nimiMeta?.lahde).toBe("opintopolku");
    expect(nimiMeta?.tuotuArvo).toBe("Ravintola- ja catering-alan perustutkinto");
    expect(meta["opinnot.perusKoulu.status"]?.lahde).toBe("opintopolku");
    expect(meta["opinnot.koulutukset[0].osaamisala.koodiarvo"]?.tuotuArvo).toBe("1576");
  });

  it("tuotettu profiili läpäisee OpiskelijaProfiili-skeeman", () => {
    const { profiili } = parseKoski(oppija, { nyt: NYT, kohdeDiaarinumero: "OPH-4420-2023" });
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });
});

describe("parseKoski — oppija-monilainen", () => {
  let oppija: KoskiOppija;
  beforeAll(async () => {
    oppija = await lataaOppija("oppija-monilainen");
  });

  it("mappaa lukio/AMK/ammatillinen ja ohittaa mitatoity + tukemattomat", () => {
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    const tyypit = profiili.opinnot.koulutukset.map((k) => k.tyyppi);
    expect(tyypit).toEqual(["ammatillinenKoulutus", "lukio", "ammattikorkeakoulu"]);
    // mitatoity perusopetus ei aseta perusKoulua
    expect(profiili.opinnot.perusKoulu.status).toBeUndefined();
    // vapaan sivistystyön koulutus ohitetaan
    expect(status.ohitetutRivit.length).toBe(1);
    expect(status.ohitetutRivit[0]).toContain("Vapaan sivistystyön");
  });

  it("valmistuneet tutkinnot saavat valmistumisvuoden", () => {
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    const ammatillinen = profiili.opinnot.koulutukset[0];
    if (ammatillinen.tyyppi === "muu") throw new Error("odotettiin ammatillista tutkintoa");
    expect(ammatillinen.valmistui).toBe(true);
    expect(ammatillinen.valmistumisvuosi).toBe(2022);
  });

  it("monilainen profiili läpäisee OpiskelijaProfiili-skeeman", () => {
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });
});

describe("onJakolinkkiVanhentunut", () => {
  it("vanhentunut linkki tunnistetaan", async () => {
    const oppija = await lataaOppija("oppija-vanhentunut");
    expect(onJakolinkkiVanhentunut(oppija, NYT)).toBe(true);
  });

  it("voimassa oleva linkki ei ole vanhentunut", async () => {
    const oppija = await lataaOppija("oppija-perus");
    expect(onJakolinkkiVanhentunut(oppija, NYT)).toBe(false);
  });

  it("puuttuva voimassaAsti → ei vanhentunut", () => {
    expect(onJakolinkkiVanhentunut(teeOppija([]), NYT)).toBe(false);
  });

  it("viallinen päivämäärä → ei vanhentunut", () => {
    expect(onJakolinkkiVanhentunut(teeOppija([], { voimassaAsti: "ei-paiva" }), NYT)).toBe(false);
  });

  it("vanhenee tänään → vielä voimassa (raja päivän loppuun)", () => {
    const oppija = teeOppija([], { voimassaAsti: "2026-01-01" });
    expect(onJakolinkkiVanhentunut(oppija, new Date("2026-01-01T15:00:00.000Z"))).toBe(false);
  });

  it("vanheni eilen → vanhentunut", () => {
    const oppija = teeOppija([], { voimassaAsti: "2025-12-31" });
    expect(onJakolinkkiVanhentunut(oppija, new Date("2026-01-01T00:00:00.000Z"))).toBe(true);
  });

  it("voimassaAsti kellonajalla (ilman aikavyöhykettä) → vertaillaan vain päiväosaa", () => {
    // Suojaa siltä, ettei kellonaikaa sisältävä merkkijono tulkita paikalliseksi
    // (off-by-one palvelimen aikavyöhykkeestä riippuen): päiväosa 2026-01-01.
    const oppija = teeOppija([], { voimassaAsti: "2026-01-01T12:00:00" });
    expect(onJakolinkkiVanhentunut(oppija, new Date("2026-01-01T23:59:59.999Z"))).toBe(false);
    expect(onJakolinkkiVanhentunut(oppija, new Date("2026-01-02T00:00:00.000Z"))).toBe(true);
  });
});

describe("parseKoski — tila- ja tyyppireunatapaukset", () => {
  it("keskeytynyt ammatillinen: lopettamisvuosi + riviTila keskeytynyt, ei valmistui", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        alkamispäivä: "2020-08-01",
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2020-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2021-03-15", tila: { koodiarvo: "eronnut" } },
          ],
        },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Logistiikan perustutkinto" } } }],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.valmistui).toBe(false);
    expect(k.lopettamisvuosi).toBe(2021);
    expect(status.tunnistetutRivit[0].tila).toBe("keskeytynyt");
  });

  it("korkeakoulutus: oppilaitoksen nimi erottaa yliopiston ja AMK:n", () => {
    const teeKk = (oppilaitos: string) =>
      teeOppija([
        {
          tyyppi: { koodiarvo: "korkeakoulutus" },
          oppilaitos: { nimi: { fi: oppilaitos } },
          alkamispäivä: "2019-09-01",
          tila: { opiskeluoikeusjaksot: [{ alku: "2019-09-01", tila: { koodiarvo: "lasna" } }] },
          suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Kandidaatti" } } }],
        },
      ]);
    expect(
      parseKoski(teeKk("Tampereen yliopisto"), { nyt: NYT }).profiili.opinnot.koulutukset[0].tyyppi,
    ).toBe("yliopisto");
    expect(
      parseKoski(teeKk("Metropolia Ammattikorkeakoulu"), { nyt: NYT }).profiili.opinnot
        .koulutukset[0].tyyppi,
    ).toBe("ammattikorkeakoulu");
  });

  it("tila=valmistunut ilman vahvistusta → käsitellään keskeneräisenä", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2020-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2022-05-30", tila: { koodiarvo: "valmistunut" } },
          ],
        },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Logistiikan perustutkinto" } } }],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.valmistui).toBe(false);
    expect(status.tunnistetutRivit[0].tila).toBe("kesken");
  });

  it("aikuistenperusopetus → peruskoulu ja ylioppilastutkinto → lukio", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "aikuistenperusopetus" },
        päättymispäivä: "2018-06-01",
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2015-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2018-06-01", tila: { koodiarvo: "valmistunut" } },
          ],
        },
        suoritukset: [{ vahvistus: { päivä: "2018-06-01" } }],
      },
      {
        tyyppi: { koodiarvo: "ylioppilastutkinto" },
        tila: { opiskeluoikeusjaksot: [{ alku: "2018-08-01", tila: { koodiarvo: "lasna" } }] },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Ylioppilastutkinto" } } }],
      },
    ]);
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.perusKoulu.status).toBe("valmistunut");
    expect(profiili.opinnot.perusKoulu.valmistumisvuosi).toBe(2018);
    expect(profiili.opinnot.koulutukset.map((k) => k.tyyppi)).toEqual(["lukio"]);
  });

  it("tyhjä opiskeluoikeudet → tyhjä profiili ja status, läpäisee skeeman", () => {
    const { profiili, status } = parseKoski(teeOppija([]), { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(0);
    expect(profiili.opinnot.perusKoulu.status).toBeUndefined();
    expect(status.tunnistetutRivit).toHaveLength(0);
    expect(status.ohitetutRivit).toHaveLength(0);
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });
});

describe("parseKoski — AHOT-match ja suorituksenOsuus", () => {
  const ammatillinen = (extraModuuli: Record<string, unknown>, osasuoritukset?: unknown[]) =>
    teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        tila: { opiskeluoikeusjaksot: [{ alku: "2023-08-01", tila: { koodiarvo: "lasna" } }] },
        suoritukset: [
          {
            koulutusmoduuli: {
              perusteenNimi: { fi: "Ravintola-alan perustutkinto" },
              ...extraModuuli,
            },
            ...(osasuoritukset ? { osasuoritukset } : {}),
          },
        ],
      },
    ]);

  it("koulutuskoodi-fallback toimii myös kun kohdediaari ei täsmää", () => {
    const oppija = ammatillinen({
      tunniste: { koodiarvo: "351301", koodistoUri: "koulutus" },
      perusteenDiaarinumero: "OPH-1111-2018",
    });
    expect(
      parseKoski(oppija, { nyt: NYT, kohdeKoulutuskoodi: "351301" }).status.tutkintoMatch,
    ).toBe(true);
    // Sama tutkinto, vanhempi perusteversio: koulutuskoodi tunnistaa sen silti.
    expect(
      parseKoski(oppija, {
        nyt: NYT,
        kohdeDiaarinumero: "OPH-9999-2021",
        kohdeKoulutuskoodi: "351301",
      }).status.tutkintoMatch,
    ).toBe(true);
    // Eri tutkinto: kumpikaan avain ei täsmää.
    expect(
      parseKoski(oppija, {
        nyt: NYT,
        kohdeDiaarinumero: "OPH-9999-2021",
        kohdeKoulutuskoodi: "381142",
      }).status.tutkintoMatch,
    ).toBe(false);
  });

  it("korvattu perusteversio tunnistetaan kohdetutkinnoksi", () => {
    // Koski kertoo perusteen, jonka mukaan opiskelija on opiskellut; kohdetutkinto
    // on voimassa oleva peruste, joka listaa vanhan tunnuksen korvattavissa.
    const oppija = ammatillinen({ perusteenDiaarinumero: "OPH-5162-2021" });
    const { profiili, status } = parseKoski(oppija, {
      nyt: NYT,
      kohdeDiaarinumero: "OPH-4394-2023",
      kohdeKorvattavatDiaarinumerot: ["OPH-5162-2021"],
    });
    expect(status.tutkintoMatch).toBe(true);
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.liittyyTutkintoon).toBe("liittyy");
  });

  it("AHOT-match toimii myös ammattitutkinto-kohdetutkinnolla (diaarinumero)", () => {
    const oppija = ammatillinen({
      koulutustyyppi: { koodiarvo: "11" },
      perusteenDiaarinumero: "OPH-AT-2023",
    });
    const { profiili, status } = parseKoski(oppija, {
      nyt: NYT,
      kohdeDiaarinumero: "OPH-AT-2023",
    });
    expect(status.tutkintoMatch).toBe(true);
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.liittyyTutkintoon).toBe("liittyy");
  });

  it("tunnustettu (hyväksiluku) lasketaan suoritetuksi laajuudeksi", () => {
    const oppija = ammatillinen({ perusteenDiaarinumero: "OPH-1234-2022" }, [
      { koulutusmoduuli: { laajuus: { arvo: 60 } }, tunnustettu: { selite: { fi: "AHOT" } } },
      { koulutusmoduuli: { laajuus: { arvo: 40 } } },
    ]);
    const { profiili } = parseKoski(oppija, {
      nyt: NYT,
      kohdeDiaarinumero: "OPH-1234-2022",
      kohdeLaajuus: 100,
    });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.suorituksenOsuus).toBe("noin_puolet"); // 60/100 = 0.6
  });

  it("oletus alle_puolet kun kohdelaajuutta ei tunneta", () => {
    const { profiili } = parseKoski(ammatillinen({}), { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.suorituksenOsuus).toBe("alle_puolet");
  });

  it("useita aktiivisia osaamisaloja: valitaan ensimmäinen aktiivinen", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        tila: { opiskeluoikeusjaksot: [{ alku: "2023-08-01", tila: { koodiarvo: "lasna" } }] },
        suoritukset: [
          {
            koulutusmoduuli: { perusteenNimi: { fi: "Autoalan perustutkinto" } },
            osaamisala: [
              { alku: "2023-08-01", osaamisala: { koodiarvo: "1525", koodistoUri: "osaamisala" } },
              { alku: "2023-08-01", osaamisala: { koodiarvo: "1526", koodistoUri: "osaamisala" } },
            ],
          },
        ],
      },
    ]);
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.osaamisala?.koodiarvo).toBe("1525");
  });
});

describe("parseKoski — negatiiviset: mappaamattomat opiskeluoikeudet", () => {
  it("tukemattomat tyypit ohitetaan kokonaan eikä niitä esitäytetä", () => {
    const oppija = teeOppija([
      {
        tyyppi: {
          koodiarvo: "vapaansivistystyonkoulutus",
          nimi: { fi: "Vapaan sivistystyön koulutus" },
        },
        tila: { opiskeluoikeusjaksot: [{ alku: "2023-01-01", tila: { koodiarvo: "lasna" } }] },
      },
      {
        tyyppi: { koodiarvo: "tuva", nimi: { fi: "Tutkintokoulutukseen valmentava koulutus" } },
        tila: { opiskeluoikeusjaksot: [{ alku: "2022-08-01", tila: { koodiarvo: "lasna" } }] },
      },
      {
        tyyppi: { koodiarvo: "taiteenperusopetus", nimi: { fi: "Taiteen perusopetus" } },
        tila: { opiskeluoikeusjaksot: [{ alku: "2020-01-01", tila: { koodiarvo: "lasna" } }] },
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    // Ei esitäyttöä Aimon malliin.
    expect(profiili.opinnot.koulutukset).toHaveLength(0);
    expect(profiili.opinnot.perusKoulu.status).toBeUndefined();
    expect(profiili.kenttametatiedot ?? {}).toEqual({});
    // Kaikki kolme raportoidaan ohitettuina, ei lisättyinä.
    expect(status.tunnistetutRivit).toHaveLength(0);
    expect(status.ohitetutRivit).toEqual(
      expect.arrayContaining([
        "Vapaan sivistystyön koulutus",
        "Tutkintokoulutukseen valmentava koulutus",
        "Taiteen perusopetus",
      ]),
    );
    expect(status.ohitetutRivit).toHaveLength(3);
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });

  it("UI:n lisätyt-lista sisältää vain mapatut rivit; mappaamaton vain ohitetut-listalla", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        tila: { opiskeluoikeusjaksot: [{ alku: "2023-08-01", tila: { koodiarvo: "lasna" } }] },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Logistiikan perustutkinto" } } }],
      },
      {
        tyyppi: {
          koodiarvo: "vapaansivistystyonkoulutus",
          nimi: { fi: "Kansanopiston vapaa sivistystyö" },
        },
        tila: { opiskeluoikeusjaksot: [{ alku: "2022-01-01", tila: { koodiarvo: "lasna" } }] },
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    // Tuontistatuksen lisätyt-lista = vain mapattu ammatillinen.
    expect(profiili.opinnot.koulutukset).toHaveLength(1);
    expect(status.tunnistetutRivit).toHaveLength(1);
    expect(status.tunnistetutRivit[0].koulutustyyppi).toBe("ammatillinenKoulutus");
    expect(status.tunnistetutRivit[0].tutkintoNimi).toBe("Logistiikan perustutkinto");
    // Mappaamaton rivi EI esiinny lisätyt-listalla.
    const lisatytNimet = status.tunnistetutRivit.map((r) => r.tutkintoNimi ?? "");
    expect(lisatytNimet).not.toContain("Kansanopiston vapaa sivistystyö");
    // …vaan ainoastaan ohitetut-listalla.
    expect(status.ohitetutRivit).toEqual(["Kansanopiston vapaa sivistystyö"]);
  });
});

describe("parseKoski — robustius rikkovaa dataa vastaan (hae.ts-validointi)", () => {
  it("opiskeluoikeus ilman tyyppiä → ohitetaan 'tuntematon', ei poikkeusta", () => {
    const oppija = teeOppija([
      { tila: { opiskeluoikeusjaksot: [{ alku: "2020-01-01", tila: { koodiarvo: "lasna" } }] } },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(0);
    expect(status.ohitetutRivit).toEqual(["tuntematon"]);
  });

  it("täysin tyhjä opiskeluoikeus {} → ohitetaan, ei poikkeusta", () => {
    const { profiili, status } = parseKoski(teeOppija([{}]), { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(0);
    expect(status.ohitetutRivit).toEqual(["tuntematon"]);
  });

  it("ammatillinen ilman suorituksia ja päivämääriä → skeematon rivi ohjataan ohitetuiksi (#4)", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus", nimi: { fi: "Ammatillinen koulutus" } },
        tila: { opiskeluoikeusjaksot: [] },
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(0);
    expect(status.tunnistetutRivit).toHaveLength(0);
    expect(status.ohitetutRivit).toEqual(["Ammatillinen koulutus"]);
    // Skeematon rivi ei jätä metatietoja eikä jää profiiliin.
    expect(profiili.kenttametatiedot ?? {}).toEqual({});
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });

  it("yksi skeematon rivi ei kaada koko tuontia: kelvollinen rivi tuodaan silti (#4)", () => {
    const oppija = teeOppija([
      // Skeematon: kesken ilman aloittamisvuotta → OpiskelijaKoulutus hylkää.
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus", nimi: { fi: "Rikkinäinen tutkinto" } },
        tila: { opiskeluoikeusjaksot: [] },
      },
      // Kelvollinen valmistunut tutkinto.
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2018-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2021-05-30", tila: { koodiarvo: "valmistunut" } },
          ],
        },
        suoritukset: [
          {
            vahvistus: { päivä: "2021-05-30" },
            koulutusmoduuli: { perusteenNimi: { fi: "Logistiikan perustutkinto" } },
          },
        ],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(1);
    expect(status.tunnistetutRivit).toHaveLength(1);
    expect(status.tunnistetutRivit[0].tutkintoNimi).toBe("Logistiikan perustutkinto");
    expect(status.ohitetutRivit).toEqual(["Rikkinäinen tutkinto"]);
    // Tärkein: koko profiili on validi → tuonti ei kaadu hae.ts:n validointiin.
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });

  it("peruskoulu 'valmistunut' ilman vuotta → laskee epävarmaksi (ei kaada validointia)", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "perusopetus" },
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2010-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2018-01-01", tila: { koodiarvo: "valmistunut" } },
          ],
        },
        suoritukset: [{ vahvistus: {} }], // vahvistus ilman päivää, ei päättymispäivää
      },
    ]);
    const { profiili } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.perusKoulu.status).toBe("osittain_tai_epavarma");
    expect(profiili.opinnot.perusKoulu.valmistumisvuosi).toBeNull();
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });
});

describe("parseKoski — korkeakoulu (VIRTA) ja ylioppilastutkinto", () => {
  it("VIRTA valmistunut (tila '3') + vahvistus → valmis, valmistumisvuosi vahvistuksesta", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "korkeakoulutus" },
        oppilaitos: { nimi: { fi: "Aalto-yliopisto" } },
        alkamispäivä: "2001-01-12",
        tila: {
          opiskeluoikeusjaksot: [
            {
              alku: "2001-01-12",
              tila: { koodiarvo: "1", koodistoUri: "virtaopiskeluoikeudentila" },
            },
            {
              alku: "2005-11-01",
              tila: { koodiarvo: "3", koodistoUri: "virtaopiskeluoikeudentila" },
            },
          ],
        },
        suoritukset: [
          {
            vahvistus: { päivä: "2005-10-31" },
            koulutusmoduuli: { perusteenNimi: { fi: "Dipl.ins., tietoliikennetekniikka" } },
          },
        ],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "yliopisto") throw new Error("tyyppi");
    expect(k.valmistui).toBe(true);
    expect(k.valmistumisvuosi).toBe(2005);
    expect(status.tunnistetutRivit[0].tila).toBe("valmistunut");
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });

  it("VIRTA passivoitu (tila '4') ilman vahvistusta → keskeytynyt, lopettamisvuosi viimeisestä jaksosta", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "korkeakoulutus" },
        oppilaitos: { nimi: { fi: "Aalto-yliopisto" } },
        alkamispäivä: "1998-07-03",
        tila: {
          opiskeluoikeusjaksot: [
            {
              alku: "1998-08-01",
              tila: { koodiarvo: "1", koodistoUri: "virtaopiskeluoikeudentila" },
            },
            {
              alku: "2001-01-12",
              tila: { koodiarvo: "4", koodistoUri: "virtaopiskeluoikeudentila" },
            },
          ],
        },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Dipl.ins., sähkötekniikka" } } }],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "yliopisto") throw new Error("tyyppi");
    expect(k.valmistui).toBe(false);
    expect(k.aloittamisvuosi).toBe(1998);
    expect(k.lopettamisvuosi).toBe(2001);
    expect(status.tunnistetutRivit[0].tila).toBe("keskeytynyt");
  });

  it("ylioppilastutkinto vahvistuksella otetaan mukaan (ei ohiteta) → lukio, valmis", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "ylioppilastutkinto" },
        suoritukset: [
          {
            vahvistus: { päivä: "1998-05-30" },
            koulutusmoduuli: { perusteenNimi: { fi: "Ylioppilastutkinto" } },
          },
        ],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    expect(status.ohitetutRivit).toHaveLength(0);
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "lukio") throw new Error("tyyppi");
    expect(k.valmistui).toBe(true);
    expect(k.valmistumisvuosi).toBe(1998);
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });

  it("Aalto-tyyppinen koko profiili: valmis maisteri + keskeytynyt + yo, kaikki mukana", () => {
    const oppija = teeOppija([
      {
        tyyppi: { koodiarvo: "korkeakoulutus" },
        oppilaitos: { nimi: { fi: "Aalto-yliopisto" } },
        alkamispäivä: "2001-01-12",
        tila: {
          opiskeluoikeusjaksot: [
            {
              alku: "2001-01-12",
              tila: { koodiarvo: "1", koodistoUri: "virtaopiskeluoikeudentila" },
            },
            {
              alku: "2005-11-01",
              tila: { koodiarvo: "3", koodistoUri: "virtaopiskeluoikeudentila" },
            },
          ],
        },
        suoritukset: [
          {
            vahvistus: { päivä: "2005-10-31" },
            koulutusmoduuli: { perusteenNimi: { fi: "Dipl.ins., tietoliikennetekniikka" } },
          },
        ],
      },
      {
        tyyppi: { koodiarvo: "ylioppilastutkinto" },
        suoritukset: [
          {
            vahvistus: { päivä: "1998-05-30" },
            koulutusmoduuli: { perusteenNimi: { fi: "Ylioppilastutkinto" } },
          },
        ],
      },
      {
        tyyppi: { koodiarvo: "korkeakoulutus" },
        oppilaitos: { nimi: { fi: "Aalto-yliopisto" } },
        alkamispäivä: "1998-07-03",
        tila: {
          opiskeluoikeusjaksot: [
            {
              alku: "1998-08-01",
              tila: { koodiarvo: "1", koodistoUri: "virtaopiskeluoikeudentila" },
            },
            {
              alku: "2001-01-12",
              tila: { koodiarvo: "4", koodistoUri: "virtaopiskeluoikeudentila" },
            },
          ],
        },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Dipl.ins., sähkötekniikka" } } }],
      },
    ]);
    const { profiili, status } = parseKoski(oppija, { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(3);
    expect(status.ohitetutRivit).toHaveLength(0);
    // Valmis maisteri (VIRTA "3") → vuosi 2005.
    const valmisRivi = status.tunnistetutRivit.find(
      (r) => r.koulutustyyppi === "yliopisto" && r.tila === "valmistunut",
    );
    expect(valmisRivi?.vuodet).toBe("2005");
    // Passivoitu (VIRTA "4") → keskeytynyt 1998–2001.
    const keskeytynyt = status.tunnistetutRivit.find((r) => r.tila === "keskeytynyt");
    expect(keskeytynyt?.koulutustyyppi).toBe("yliopisto");
    expect(keskeytynyt?.vuodet).toBe("1998\u20132001");
    // Ylioppilastutkinto mukana (lukio), valmis 1998.
    const yoRivi = status.tunnistetutRivit.find(
      (r) => r.koulutustyyppi === "lukio" && r.tila === "valmistunut",
    );
    expect(yoRivi?.vuodet).toBe("1998");
    expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
  });
});

describe("parseKoski — tilamatriisi: korkeakoulu (VIRTA-koodisto)", () => {
  const teeKk = (viimeinenKoodi: string, vahvistus?: string) =>
    teeOppija([
      {
        tyyppi: { koodiarvo: "korkeakoulutus" },
        oppilaitos: { nimi: { fi: "Tampereen yliopisto" } },
        alkamispäivä: "2010-09-01",
        tila: {
          opiskeluoikeusjaksot: [
            {
              alku: "2010-09-01",
              tila: { koodiarvo: "1", koodistoUri: "virtaopiskeluoikeudentila" },
            },
            {
              alku: "2014-05-31",
              tila: { koodiarvo: viimeinenKoodi, koodistoUri: "virtaopiskeluoikeudentila" },
            },
          ],
        },
        suoritukset: [
          {
            ...(vahvistus ? { vahvistus: { päivä: vahvistus } } : {}),
            koulutusmoduuli: { perusteenNimi: { fi: "Luonnontieteiden kandidaatti" } },
          },
        ],
      },
    ]);

  // 1 aktiivinen / 2 optio → kesken (avoin kesto "2010–").
  for (const [koodi, nimi] of [
    ["1", "aktiivinen"],
    ["2", "optio"],
  ]) {
    it(`tila '${koodi}' (${nimi}) ilman vahvistusta → kesken, vuodet '2010–'`, () => {
      const { profiili, status } = parseKoski(teeKk(koodi), { nyt: NYT });
      const k = profiili.opinnot.koulutukset[0];
      if (k.tyyppi !== "yliopisto") throw new Error("tyyppi");
      expect(k.valmistui).toBe(false);
      expect(status.tunnistetutRivit[0].tila).toBe("kesken");
      expect(status.tunnistetutRivit[0].vuodet).toBe("2010\u2013");
      expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
    });
  }

  // 4 passivoitu / 5 luopunut / 6 päättynyt → keskeytynyt (kesto "2010–2014").
  for (const [koodi, nimi] of [
    ["4", "passivoitu"],
    ["5", "luopunut"],
    ["6", "päättynyt"],
  ]) {
    it(`tila '${koodi}' (${nimi}) ilman vahvistusta → keskeytynyt, vuodet '2010–2014'`, () => {
      const { profiili, status } = parseKoski(teeKk(koodi), { nyt: NYT });
      const k = profiili.opinnot.koulutukset[0];
      if (k.tyyppi !== "yliopisto") throw new Error("tyyppi");
      expect(k.valmistui).toBe(false);
      expect(k.lopettamisvuosi).toBe(2014);
      expect(status.tunnistetutRivit[0].tila).toBe("keskeytynyt");
      expect(status.tunnistetutRivit[0].vuodet).toBe("2010\u20132014");
      expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
    });
  }

  it("tila '3' (valmistunut) + vahvistus → valmis, vuodet = valmistumisvuosi", () => {
    const { profiili, status } = parseKoski(teeKk("3", "2014-05-31"), { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "yliopisto") throw new Error("tyyppi");
    expect(k.valmistui).toBe(true);
    expect(k.valmistumisvuosi).toBe(2014);
    expect(status.tunnistetutRivit[0].tila).toBe("valmistunut");
    expect(status.tunnistetutRivit[0].vuodet).toBe("2014");
  });
});

describe("parseKoski — tilamatriisi: lukio (koskiopiskeluoikeudentila)", () => {
  const teeLukio = (viimeinenKoodi: string, vahvistus?: string) =>
    teeOppija([
      {
        tyyppi: { koodiarvo: "lukiokoulutus" },
        alkamispäivä: "2015-08-01",
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2015-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2018-06-01", tila: { koodiarvo: viimeinenKoodi } },
          ],
        },
        suoritukset: [
          {
            ...(vahvistus ? { vahvistus: { päivä: vahvistus } } : {}),
            koulutusmoduuli: {
              tunniste: { koodiarvo: "309902", nimi: { fi: "Lukion oppimäärä" } },
            },
          },
        ],
      },
    ]);

  for (const koodi of ["loma", "valiaikaisestikeskeytynyt"]) {
    it(`viimeisin tila '${koodi}' → kesken, vuodet '2015–'`, () => {
      const { profiili, status } = parseKoski(teeLukio(koodi), { nyt: NYT });
      const k = profiili.opinnot.koulutukset[0];
      if (k.tyyppi !== "lukio") throw new Error("tyyppi");
      expect(k.valmistui).toBe(false);
      expect(status.tunnistetutRivit[0].tila).toBe("kesken");
      expect(status.tunnistetutRivit[0].vuodet).toBe("2015\u2013");
      expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
    });
  }

  for (const koodi of [
    "eronnut",
    "peruutettu",
    "katsotaaneronneeksi",
    "keskeytynyt",
    "paattynyt",
  ]) {
    it(`viimeisin tila '${koodi}' → keskeytynyt, vuodet '2015–2018'`, () => {
      const { profiili, status } = parseKoski(teeLukio(koodi), { nyt: NYT });
      const k = profiili.opinnot.koulutukset[0];
      if (k.tyyppi !== "lukio") throw new Error("tyyppi");
      expect(k.valmistui).toBe(false);
      expect(k.lopettamisvuosi).toBe(2018);
      expect(status.tunnistetutRivit[0].tila).toBe("keskeytynyt");
      expect(status.tunnistetutRivit[0].vuodet).toBe("2015\u20132018");
      expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
    });
  }

  it("valmistunut + vahvistus → valmis, vuodet '2018'", () => {
    const { profiili, status } = parseKoski(teeLukio("valmistunut", "2018-06-01"), { nyt: NYT });
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "lukio") throw new Error("tyyppi");
    expect(k.valmistui).toBe(true);
    expect(k.valmistumisvuosi).toBe(2018);
    expect(status.tunnistetutRivit[0].vuodet).toBe("2018");
  });

  it("mitätöity → ohitetaan kokonaan (ei tunnistettu eikä esitäytetty)", () => {
    const { profiili, status } = parseKoski(teeLukio("mitatoity"), { nyt: NYT });
    expect(profiili.opinnot.koulutukset).toHaveLength(0);
    expect(status.tunnistetutRivit).toHaveLength(0);
  });
});

describe("parseKoski — ammatillinen: kaikki keskeytynyt-tilat", () => {
  const teeAmm = (viimeinenKoodi: string) =>
    teeOppija([
      {
        tyyppi: { koodiarvo: "ammatillinenkoulutus" },
        alkamispäivä: "2019-08-01",
        tila: {
          opiskeluoikeusjaksot: [
            { alku: "2019-08-01", tila: { koodiarvo: "lasna" } },
            { alku: "2021-02-01", tila: { koodiarvo: viimeinenKoodi } },
          ],
        },
        suoritukset: [{ koulutusmoduuli: { perusteenNimi: { fi: "Logistiikan perustutkinto" } } }],
      },
    ]);

  for (const koodi of [
    "eronnut",
    "peruutettu",
    "katsotaaneronneeksi",
    "keskeytynyt",
    "paattynyt",
  ]) {
    it(`tila '${koodi}' → keskeytynyt, vuodet '2019–2021'`, () => {
      const { profiili, status } = parseKoski(teeAmm(koodi), { nyt: NYT });
      const k = profiili.opinnot.koulutukset[0];
      if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
      expect(k.valmistui).toBe(false);
      expect(k.lopettamisvuosi).toBe(2021);
      expect(status.tunnistetutRivit[0].tila).toBe("keskeytynyt");
      expect(status.tunnistetutRivit[0].vuodet).toBe("2019\u20132021");
      expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
    });
  }
});

describe("parseKoski — dev-pickerin fikstuurit parsiutuvat (smoke)", () => {
  // Kaikki opintopolku.haku.view:n OPINTOPOLKU_PROFIILI_FIKSTUURIT-listan profiilit
  // (vanhentunut on erillinen virhe-fikstuuri), jotka kopioidaan myös prod-imageen.
  for (const nimi of [
    "oppija-perus",
    "oppija-monilainen",
    "oppija-lukio",
    "oppija-amk",
    "oppija-yliopisto",
    "oppija-keskeytynyt",
    "oppija-osaamisala",
    "oppija-aikuisperus",
    "oppija-oikea-avoinamk",
    "oppija-oikea-ammatillinen",
    "oppija-oikea-liiketoiminta",
    "oppija-oikea-lukio",
  ]) {
    it(`${nimi}: tuottaa skeemavalidin profiilin ja ≥1 tunnistetun rivin`, async () => {
      const oppija = await lataaOppija(nimi);
      const { profiili, status } = parseKoski(oppija, { nyt: NYT });
      expect(OpiskelijaProfiili.safeParse(profiili).success).toBe(true);
      expect(status.tunnistetutRivit.length).toBeGreaterThan(0);
    });
  }

  it("oppija-vanhentunut: tunnistetaan vanhentuneeksi linkiksi", async () => {
    const oppija = await lataaOppija("oppija-vanhentunut");
    expect(onJakolinkkiVanhentunut(oppija, NYT)).toBe(true);
  });
});

/**
 * Osasuorituksen muoto fikstuureissa. Koski-skeema (`KoskiOsasuoritus`) ei
 * tyypitä sisäkkäisiä `osasuoritukset`-tasoja, koska parseri ei niitä lue;
 * fikstuureissa ne ovat mukana, jotta oikea kurssitason data säilyy.
 */
type FixtureOsasuoritus = {
  koulutusmoduuli?: {
    laajuus?: { arvo?: number; yksikkö?: { koodiarvo?: string } };
  };
  tunnustettu?: unknown;
  osasuoritukset?: FixtureOsasuoritus[];
};

async function lataaOsasuoritukset(
  nimi: string,
  opiskeluoikeusIndeksi: number,
): Promise<FixtureOsasuoritus[]> {
  const raw = await readFile(path.join(FIXTURE_DIR, `${nimi}.json`), "utf-8");
  const data = JSON.parse(raw) as {
    opiskeluoikeudet: { suoritukset?: { osasuoritukset?: FixtureOsasuoritus[] }[] }[];
  };
  return data.opiskeluoikeudet[opiskeluoikeusIndeksi]?.suoritukset?.[0]?.osasuoritukset ?? [];
}

/**
 * Oikeasta Koski-datasta karsituista fikstuureista on poistettu henkilötiedot,
 * mutta suoritussisällön (osat, kurssit, laajuudet) on säilyttävä — se on
 * `suorituksenOsuus`-heuristiikan ainoa aito testiaineisto.
 */
describe("oikeat fikstuurit — opintosuoritukset ja laajuudet säilyneet karsinnassa", () => {
  const laajuusSumma = (osat: FixtureOsasuoritus[]): number =>
    osat.reduce((summa, o) => summa + (o.koulutusmoduuli?.laajuus?.arvo ?? 0), 0);
  const kurssiMaara = (osat: FixtureOsasuoritus[]): number =>
    osat.reduce((summa, o) => summa + (o.osasuoritukset?.length ?? 0), 0);
  const yksikot = (osat: FixtureOsasuoritus[]): string[] => [
    ...new Set(osat.map((o) => o.koulutusmoduuli?.laajuus?.yksikkö?.koodiarvo ?? "")),
  ];

  it("oppija-oikea-lukio: 20 oppiainetta, 150 op ja 79 opintojaksoa", async () => {
    const aineet = await lataaOsasuoritukset("oppija-oikea-lukio", 0);
    expect(aineet).toHaveLength(20);
    expect(laajuusSumma(aineet)).toBe(150);
    expect(kurssiMaara(aineet)).toBe(79);
    // Koodisto `opintojenlaajuusyksikko`: 2 = opintopistettä.
    expect(yksikot(aineet)).toEqual(["2"]);
  });

  it("oppija-oikea-liiketoiminta: ammatillinen 180 osp ja lukio-opinnot 68 op", async () => {
    const tutkinnonOsat = await lataaOsasuoritukset("oppija-oikea-liiketoiminta", 0);
    expect(tutkinnonOsat).toHaveLength(11);
    expect(laajuusSumma(tutkinnonOsat)).toBe(180);
    expect(kurssiMaara(tutkinnonOsat)).toBe(18);
    // Koodisto `opintojenlaajuusyksikko`: 6 = osaamispistettä.
    expect(yksikot(tutkinnonOsat)).toEqual(["6"]);

    const lukioAineet = await lataaOsasuoritukset("oppija-oikea-liiketoiminta", 1);
    expect(lukioAineet).toHaveLength(7);
    expect(laajuusSumma(lukioAineet)).toBe(68);
    expect(kurssiMaara(lukioAineet)).toBe(38);
    expect(yksikot(lukioAineet)).toEqual(["2"]);
  });

  it("oppija-oikea-liiketoiminta: tunnustetut osat (AHOT) säilyneet", async () => {
    const lukioAineet = await lataaOsasuoritukset("oppija-oikea-liiketoiminta", 1);
    const tunnustetut = lukioAineet
      .flatMap((a) => a.osasuoritukset ?? [])
      .filter((o) => o.tunnustettu != null);
    expect(tunnustetut.length).toBeGreaterThan(0);
  });
});

/**
 * Oikeissa opiskeluoikeuksissa `perusteenDiaarinumero` on se perusteversio, joka
 * oli voimassa opintojen alkaessa (esim. Liiketoiminnan perustutkinto
 * `OPH-5162-2021` / `OPH-2697-2017`), kun taas AHOT-kohdetutkinto on aina
 * voimassa oleva peruste (`OPH-4394-2023`). Ilman korvattavuusketjua ja
 * koulutuskoodi-fallbackia yksikään aito opiskeluoikeus ei osuisi kohteeseen.
 */
describe("oikeat fikstuurit — AHOT-match perusteen versiovaihdon yli", () => {
  // Liiketoiminnan perustutkinto, ePerusteet-id 8505690.
  const KOHDE = {
    nyt: NYT,
    kohdeDiaarinumero: "OPH-4394-2023",
    kohdeKorvattavatDiaarinumerot: ["OPH-5162-2021"],
    kohdeKoulutuskoodi: "331101",
  };

  it("korvattu diaari (OPH-5162-2021) tunnistetaan kohdetutkinnoksi", async () => {
    const oppija = await lataaOppija("oppija-oikea-liiketoiminta");
    const { profiili, status } = parseKoski(oppija, KOHDE);
    expect(status.tutkintoMatch).toBe(true);
    const k = profiili.opinnot.koulutukset[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.tutkintoTaiPaaine).toBe("Liiketoiminnan perustutkinto");
    expect(k.liittyyTutkintoon).toBe("liittyy");
  });

  it("pelkkä nykyisen diaarin vertailu ei tunnistaisi samaa tutkintoa", async () => {
    const oppija = await lataaOppija("oppija-oikea-liiketoiminta");
    const { status } = parseKoski(oppija, { nyt: NYT, kohdeDiaarinumero: KOHDE.kohdeDiaarinumero });
    expect(status.tutkintoMatch).toBe(false);
  });

  it("korvattavuusketjun ulkopuolinen versio osuu koulutuskoodilla", async () => {
    // Kesken jäänyt Liiketoiminnan perustutkinto perusteella OPH-2697-2017, jota
    // kohdeperusteen `korvattavatDiaarinumerot` ei listaa.
    const oppija = await lataaOppija("oppija-oikea-ammatillinen");
    const { profiili, status } = parseKoski(oppija, KOHDE);
    expect(status.tutkintoMatch).toBe(true);
    const liittyvat = profiili.opinnot.koulutukset.filter(
      (k) => k.tyyppi === "ammatillinenKoulutus" && k.liittyyTutkintoon === "liittyy",
    );
    expect(liittyvat).toHaveLength(1);
    const k = liittyvat[0];
    if (k.tyyppi !== "ammatillinenKoulutus") throw new Error("tyyppi");
    expect(k.tutkintoTaiPaaine).toBe("Liiketoiminnan perustutkinto");
  });
});
