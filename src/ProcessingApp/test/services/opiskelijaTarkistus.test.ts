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
 * `tarkistaOpiskelijaProfiili` täydentää `liittyyTutkintoon`-
 * merkinnät kielimallilla ennen yhteenvetonäkymää.
 *
 * Testien painopiste on siinä, ettei kielimallin virheellinen vastaus estä
 * opiskelijaa etenemästä haastatteluun. Koska `OpiskelijaProfiili` on
 * `.strict()`, mallin keksimä ylimääräinen kenttä tai pudotettu rivi hylkäsi
 * ennen koko vastauksen ja jätti yhteenvedon lataamatta. Vastauksesta poimitaan
 * nyt vain liittyvyysarvot, joten profiili säilyy aina ehjänä.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MAX_ESITIETO_TEKSTIN_PITUUS,
  type OpiskelijaProfiili as OpiskelijaProfiiliTyyppi,
} from "@ostu/models";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { __setEperusteetDirForTests } from "../../app/services/eperusteetService";
import { tarkistaOpiskelijaProfiili } from "../../app/services/opiskelijaTarkistusService";
import { asennaLlmStub, poistaLlmStub } from "../fixtures/llmStub";

const FIXTURE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "eperusteet",
);

/** Fikstuurina oleva peruste, jotta ePerusteet-luku ei mene verkkoon. */
const TUTKINTO_ID = "8505690";

beforeAll(() => {
  __setEperusteetDirForTests(FIXTURE_DIR);
});

afterAll(() => {
  __setEperusteetDirForTests(null);
});

afterEach(() => {
  poistaLlmStub();
});

/** Opiskelija, joka ei ole suorittanut peruskoulua mutta on ollut töissä. */
function teeSyoteProfiili() {
  return {
    opinnot: {
      perusKoulu: { status: "ei_kaynyt", valmistumisvuosi: null, suoritettuSuomessa: null },
      koulutukset: [],
    },
    opinnotUlkomailla: { suorittanut: false, opinnot: [] },
    luvatJaKortit: { items: [{ id: "hygieniapassi" }] },
    tyokokemus: [
      {
        tehtava: "Keittiöapulainen",
        tyonantaja: "Ravintola Oy",
        alkuKuukausi: 1,
        alkuVuosi: 2021,
        loppuKuukausi: 12,
        loppuVuosi: 2023,
        tyoaikamuoto: "kokoaikainen",
      },
    ],
  };
}

function teeSyoteProfiiliTehtavalla(tehtava: string) {
  const syote = teeSyoteProfiili();
  return { ...syote, tyokokemus: syote.tyokokemus.map((tyo) => ({ ...tyo, tehtava })) };
}

/**
 * Kielimallin vastaus siinä muodossa kuin se kehotteen perusteella odotetaan:
 * `perusKoulu` puuttuu, koska sitä ei anneta mallille lainkaan.
 */
function teeLlmVastaus(muutokset: Record<string, unknown> = {}) {
  return {
    opinnot: { koulutukset: [] },
    opinnotUlkomailla: { suorittanut: false, opinnot: [] },
    luvatJaKortit: { items: [{ id: "hygieniapassi" }] },
    tyokokemus: [
      {
        tehtava: "Keittiöapulainen",
        tyonantaja: "Ravintola Oy",
        alkuKuukausi: 1,
        alkuVuosi: 2021,
        loppuKuukausi: 12,
        loppuVuosi: 2023,
        tyoaikamuoto: "kokoaikainen",
        liittyyTutkintoon: "liittyy",
      },
    ],
    ...muutokset,
  };
}

async function tarkista(rawProfile: unknown = teeSyoteProfiili()) {
  return tarkistaOpiskelijaProfiili({ rawProfile, tutkintoId: TUTKINTO_ID });
}

function odotaOk(tulos: Awaited<ReturnType<typeof tarkista>>): OpiskelijaProfiiliTyyppi {
  if (tulos.tila !== "ok") {
    throw new Error(`Odotettiin onnistunutta tulosta, saatiin: ${JSON.stringify(tulos)}`);
  }
  return tulos.profiili;
}

describe("tarkistaOpiskelijaProfiili — peruskoulua ei ole suoritettu", () => {
  it("läpäisee ja merkitsee peruskoulun 'ei_liity'-arvolla", async () => {
    asennaLlmStub({ tarkistaOpiskelija: teeLlmVastaus() });

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot.perusKoulu.status).toBe("ei_kaynyt");
    expect(profiili.opinnot.perusKoulu.liittyyTutkintoon).toBe("ei_liity");
  });

  it("ei anna peruskoulua kielimallille lainkaan", async () => {
    let nahtyKehote = "";
    asennaLlmStub((options) => {
      nahtyKehote = options.prompt;
      return teeLlmVastaus();
    });

    odotaOk(await tarkista());

    expect(nahtyKehote).not.toContain("perusKoulu");
    expect(nahtyKehote).not.toContain("ei_kaynyt");
  });

  it("puhdistaa vapaatekstikentät kehotteessa mutta palauttaa ne muuttamattomina", async () => {
    const tehtava = "<b>Keittiöapulainen</b>\u200B";
    const syote = teeSyoteProfiiliTehtavalla(tehtava);
    let nahtyKehote = "";
    asennaLlmStub((options) => {
      nahtyKehote = options.prompt;
      return teeLlmVastaus();
    });

    const profiili = odotaOk(await tarkista(syote));

    expect(nahtyKehote).toContain("Keittiöapulainen");
    expect(nahtyKehote).not.toContain("<b>");
    expect(nahtyKehote).not.toContain("\u200B");
    expect(profiili.tyokokemus[0]?.tehtava).toBe(tehtava);
  });

  it("hylkää liian pitkän vapaatekstikentän kutsumatta kielimallia", async () => {
    const syote = teeSyoteProfiiliTehtavalla("a".repeat(MAX_ESITIETO_TEKSTIN_PITUUS + 1));
    let kutsuttu = false;
    asennaLlmStub(() => {
      kutsuttu = true;
      return teeLlmVastaus();
    });

    const tulos = await tarkista(syote);

    expect(tulos.tila).toBe("virheellinen_syote");
    if (tulos.tila === "virheellinen_syote") {
      expect(tulos.virhe.field).toBe("tyokokemus.0.tehtava");
    }
    expect(kutsuttu).toBe(false);
  });

  it("säilyttää kielimallin tuottamat työkokemuksen merkinnät", async () => {
    asennaLlmStub({ tarkistaOpiskelija: teeLlmVastaus() });

    const profiili = odotaOk(await tarkista());

    expect(profiili.tyokokemus[0]?.liittyyTutkintoon).toBe("liittyy");
  });
});

describe("tarkistaOpiskelijaProfiili — kielimallin virheelliset vastaukset", () => {
  it("kirjoittaa status-kenttään 'ei_liity' → syötteen status säilyy", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: teeLlmVastaus({
        opinnot: { perusKoulu: { status: "ei_liity" }, koulutukset: [] },
      }),
    });

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot.perusKoulu.status).toBe("ei_kaynyt");
    expect(profiili.opinnot.perusKoulu.liittyyTutkintoon).toBe("ei_liity");
  });

  it("lisää selittävän ylimääräisen kentän peruskouluun → kenttä ei päädy tulokseen", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: teeLlmVastaus({
        opinnot: {
          perusKoulu: { status: "ei_kaynyt", huomio: "ei suoritettu" },
          koulutukset: [],
        },
      }),
    });

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot.perusKoulu).not.toHaveProperty("huomio");
  });

  it("pudottaa perusKoulun kokonaan → se palautetaan syötteestä", async () => {
    asennaLlmStub({ tarkistaOpiskelija: teeLlmVastaus({ opinnot: { koulutukset: [] } }) });

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot.perusKoulu.status).toBe("ei_kaynyt");
  });

  it("lisää liittyyTutkintoon-kentän juuritasolle → kenttä siivotaan", async () => {
    asennaLlmStub({ tarkistaOpiskelija: teeLlmVastaus({ liittyyTutkintoon: "liittyy" }) });

    const profiili = odotaOk(await tarkista());

    expect(profiili).not.toHaveProperty("liittyyTutkintoon");
    expect(profiili.tyokokemus[0]?.liittyyTutkintoon).toBe("liittyy");
  });

  it("lisää liittyyTutkintoon-kentän opinnot-säiliöön → kenttä siivotaan", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: teeLlmVastaus({
        opinnot: { koulutukset: [], liittyyTutkintoon: "ei_liity" },
      }),
    });

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot).not.toHaveProperty("liittyyTutkintoon");
  });

  it("lisää liittyyTutkintoon-kentän korttiriville → kenttä siivotaan", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: teeLlmVastaus({
        luvatJaKortit: { items: [{ id: "hygieniapassi", liittyyTutkintoon: "liittyy" }] },
      }),
    });

    const profiili = odotaOk(await tarkista());

    expect(profiili.luvatJaKortit.items[0]).not.toHaveProperty("liittyyTutkintoon");
  });

  it("palauttaa täysin kelvottoman vastauksen sijaan syöteprofiilin", async () => {
    asennaLlmStub({ tarkistaOpiskelija: { tyokokemus: "ei ole taulukko" } });

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot.perusKoulu.status).toBe("ei_kaynyt");
    expect(profiili.tyokokemus[0]?.tehtava).toBe("Keittiöapulainen");
    expect(profiili.tyokokemus[0]?.liittyyTutkintoon).toBe("ei_liity");
  });

  it("palauttaa syöteprofiilin, kun kielimalli ei vastaa lainkaan", async () => {
    asennaLlmStub({});

    const profiili = odotaOk(await tarkista());

    expect(profiili.opinnot.perusKoulu.status).toBe("ei_kaynyt");
    expect(profiili.tyokokemus).toHaveLength(1);
  });

  it("yrittää uudelleen, kun ensimmäinen vastaus ei kelpaa skeemaan", async () => {
    let kutsuja = 0;
    asennaLlmStub(() => {
      kutsuja += 1;
      return kutsuja === 1 ? { tyokokemus: "ei ole taulukko" } : teeLlmVastaus();
    });

    const profiili = odotaOk(await tarkista());

    expect(kutsuja).toBe(2);
    expect(profiili.tyokokemus[0]?.liittyyTutkintoon).toBe("liittyy");
  });
});

/**
 * Profiili, joka vastaa asiakkaalta raportoitua tapausta: lukio suoritettu,
 * yliopisto-opinnot kesken ("jatkuu edelleen" → `lopettamisvuosi: null`) ja
 * työkokemusta useammasta paikasta.
 */
function teeLaajaSyoteProfiili() {
  return {
    opinnot: {
      perusKoulu: { status: "valmistunut", valmistumisvuosi: 2012, suoritettuSuomessa: true },
      koulutukset: [
        {
          tyyppi: "lukio",
          tutkintoTaiPaaine: "",
          valmistui: true,
          valmistumisvuosi: 2015,
          aloittamisvuosi: null,
          lopettamisvuosi: null,
        },
        {
          tyyppi: "yliopisto",
          tutkintoTaiPaaine: "Tietojenkäsittelytiede",
          opintojenTavoite: "tutkinto",
          valmistui: false,
          valmistumisvuosi: null,
          aloittamisvuosi: 2016,
          lopettamisvuosi: null,
          suorituksenOsuus: "noin_puolet",
        },
        {
          tyyppi: "ammatillinenKoulutus",
          tutkintoTaiPaaine: "Lähihoitaja",
          ammattiTutkinnonAste: "perustutkinto",
          valmistui: true,
          valmistumisvuosi: 2020,
          aloittamisvuosi: null,
          lopettamisvuosi: null,
        },
      ],
    },
    opinnotUlkomailla: { suorittanut: false, opinnot: [] },
    luvatJaKortit: { items: [] },
    tyokokemus: [],
  };
}

describe("tarkistaOpiskelijaProfiili — profiili säilyy ehjänä", () => {
  it("kielimallin keksimä ylimääräinen kenttä ei kaada yhteenvetoa", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: {
        opinnot: {
          koulutukset: [
            { tyyppi: "lukio", liittyyTutkintoon: "ei_liity" },
            // Malli "normalisoi" yliopistorivin AMK-rivien näköiseksi.
            { tyyppi: "yliopisto", opintojenTavoite: "kurssit", tila: "kesken" },
            { tyyppi: "ammatillinenKoulutus", liittyyTutkintoon: "liittyy" },
          ],
        },
        tyokokemus: [],
      },
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    const yliopisto = profiili.opinnot.koulutukset[1];
    expect(yliopisto).not.toHaveProperty("tila");
    expect(yliopisto).toMatchObject({
      tyyppi: "yliopisto",
      opintojenTavoite: "tutkinto",
      suorituksenOsuus: "noin_puolet",
    });
  });

  it("ei sovella liittyvyyksiä, jos kielimalli pudottaa rivin", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: {
        opinnot: { koulutukset: [{ tyyppi: "lukio", liittyyTutkintoon: "liittyy" }] },
        tyokokemus: [],
      },
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(profiili.opinnot.koulutukset).toHaveLength(3);
    expect(profiili.opinnot.koulutukset[0]?.liittyyTutkintoon).toBe("ei_liity");
  });

  it("ei anna kielimallin muuttaa muita kenttiä", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: {
        opinnot: {
          koulutukset: [
            { tyyppi: "lukio", valmistumisvuosi: 1999, liittyyTutkintoon: "saattaa_liittya" },
            { tyyppi: "yliopisto", suorituksenOsuus: "yli_puolet", liittyyTutkintoon: "liittyy" },
            { tyyppi: "ammatillinenKoulutus", liittyyTutkintoon: "liittyy" },
          ],
        },
        tyokokemus: [],
      },
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(profiili.opinnot.koulutukset[0]).toMatchObject({
      valmistumisvuosi: 2015,
      liittyyTutkintoon: "saattaa_liittya",
    });
    expect(profiili.opinnot.koulutukset[1]).toMatchObject({
      suorituksenOsuus: "noin_puolet",
      liittyyTutkintoon: "liittyy",
    });
  });

  it("merkitsee ammatillisen koulutuksen aina liittyväksi mallin arviosta riippumatta", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: {
        opinnot: {
          koulutukset: [
            { tyyppi: "lukio", liittyyTutkintoon: "ei_liity" },
            { tyyppi: "yliopisto", liittyyTutkintoon: "ei_liity" },
            { tyyppi: "ammatillinenKoulutus", liittyyTutkintoon: "ei_liity" },
          ],
        },
        tyokokemus: [],
      },
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(profiili.opinnot.koulutukset[2]?.liittyyTutkintoon).toBe("liittyy");
  });

  it("ei anna ammatillisen koulutuksen tietoja kielimallille", async () => {
    let nahtyKehote = "";
    asennaLlmStub((options) => {
      nahtyKehote = options.prompt;
      return { opinnot: { koulutukset: [{}, {}, {}] }, tyokokemus: [] };
    });

    odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(nahtyKehote).not.toContain("Lähihoitaja");
    expect(nahtyKehote).toContain("Tietojenkäsittelytiede");
  });

  it("korjaa kielimallin kirjoitusvirheet liittyvyysarvoissa", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: {
        opinnot: {
          koulutukset: [
            { liittyyTutkintoon: "liityy" },
            { liittyyTutkintoon: "saattaa_liitya" },
            {},
          ],
        },
        tyokokemus: [],
      },
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(profiili.opinnot.koulutukset[0]?.liittyyTutkintoon).toBe("liittyy");
    expect(profiili.opinnot.koulutukset[1]?.liittyyTutkintoon).toBe("saattaa_liittya");
  });

  it("ei kaadu, vaikka mallikutsu heittää poikkeuksen", async () => {
    asennaLlmStub(() => {
      throw new Error("upstream 503");
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(profiili.opinnot.koulutukset).toHaveLength(3);
    expect(profiili.opinnot.koulutukset[1]?.liittyyTutkintoon).toBe("ei_liity");
    expect(profiili.opinnot.koulutukset[2]?.liittyyTutkintoon).toBe("liittyy");
  });

  it("sivuuttaa tuntemattoman liittyvyysarvon ja käyttää oletusta", async () => {
    asennaLlmStub({
      tarkistaOpiskelija: {
        opinnot: { koulutukset: [{ liittyyTutkintoon: "ehkä" }, {}, {}] },
        tyokokemus: [],
      },
    });

    const profiili = odotaOk(await tarkista(teeLaajaSyoteProfiili()));

    expect(profiili.opinnot.koulutukset[0]?.liittyyTutkintoon).toBe("ei_liity");
  });
});

describe("tarkistaOpiskelijaProfiili — syötteen validointi", () => {
  it("hylkää profiilin, josta pakollisia osia puuttuu", async () => {
    asennaLlmStub({ tarkistaOpiskelija: teeLlmVastaus() });

    const tulos = await tarkista({ opinnot: { koulutukset: [] } });

    expect(tulos.tila).toBe("virheellinen_syote");
    if (tulos.tila !== "virheellinen_syote") throw new Error("Odotettiin syötevirhettä");
    expect(tulos.virhe.field).toBe("opinnot.perusKoulu");
  });

  it("hylkää kelvottoman valmistumisvuoden kenttäpolun kanssa eikä heitä", async () => {
    asennaLlmStub({ tarkistaOpiskelija: teeLlmVastaus() });

    const syote = teeSyoteProfiili();
    const tulos = await tarkista({
      ...syote,
      opinnot: {
        ...syote.opinnot,
        perusKoulu: { status: "valmistunut", valmistumisvuosi: "n. 1998" },
      },
    });

    expect(tulos.tila).toBe("virheellinen_syote");
    if (tulos.tila !== "virheellinen_syote") throw new Error("Odotettiin syötevirhettä");
    expect(tulos.virhe.field).toBe("opinnot.perusKoulu.valmistumisvuosi");
  });
});
