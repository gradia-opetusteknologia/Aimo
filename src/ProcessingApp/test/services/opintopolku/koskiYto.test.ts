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
 * YTO-lähdedatan poiminta oikeista Koski-vastauksista ja koko putken savutesti
 * poiminnasta sääntöarvioon.
 *
 * Synteettiset skenaariot ovat `test/services/ytoSaannot/`-testeissä; nämä
 * varmistavat, että live-Koskin muoto (laajuudet, `pakollinen`-liput,
 * kaksitasoinen rakenne) tulkitaan oikein.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type YtoLahde, YtoLahde as YtoLahdeSkeema } from "@ostu/models";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { parseKoski } from "../../../app/services/opintopolku/koskiParser";
import { KoskiOppija } from "../../../app/services/opintopolku/koskiSchema";
import { arvioiYto } from "../../../app/services/ytoSaannot";

const FIXTURE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "fixtures",
  "koski",
);
const NYT = new Date("2026-01-01T00:00:00.000Z");

async function lataaOppija(nimi: string): Promise<KoskiOppija> {
  const raw = await readFile(path.join(FIXTURE_DIR, `${nimi}.json`), "utf-8");
  return KoskiOppija.parse(JSON.parse(raw));
}

/**
 * Parserin tuottamat lähteet skeeman läpi ajettuna. `parseKoski` palauttaa
 * profiilin skeeman *syötemuodossa* (vuosiluku voi olla merkkijono), kun taas
 * sääntömoottori odottaa validoitua ulostuloa — parsinta todentaa samalla,
 * että poiminta tuottaa skeeman mukaista dataa.
 */
function lahteet(oppija: KoskiOppija, opts: { kohdeDiaarinumero?: string } = {}): YtoLahde[] {
  const { profiili } = parseKoski(oppija, { nyt: NYT, ...opts });
  return z.array(YtoLahdeSkeema).parse(profiili.ytoLahteet ?? []);
}

/** Osa-alue → `"taso"` tai `"taso*"` (tähti = osaamisen vastaavuus puuttuu). */
function tasot(lahteet: YtoLahde[], kausi: "2026" | "2018" = "2026") {
  const arvio = arvioiYto(lahteet, kausi);
  if (!arvio) return null;
  return Object.fromEntries(
    arvio.osaAlueet.map((rivi) => [rivi.id, rivi.taydennysMerkinta ? `${rivi.taso}*` : rivi.taso]),
  );
}

describe("keraaYtoLahteet — valmis lukion oppimäärä", () => {
  let oppija: KoskiOppija;
  beforeAll(async () => {
    oppija = await lataaOppija("oppija-oikea-lukio");
  });

  it("poimii lukion oppiaineet moduuleineen, ei ylioppilastutkintoa", () => {
    const kaikki = lahteet(oppija);
    expect(kaikki).toHaveLength(1);
    const lahde = kaikki[0];
    expect(lahde?.tyyppi).toBe("lukio");
    expect(lahde?.diaarinumero).toBe("OPH-2263-2019");
    expect(lahde?.valmistui).toBe(true);
    expect(lahde?.valmistumisvuosi).toBe(2024);

    const aidinkieli = lahde?.suoritukset.find((s) => s.koodi === "AI");
    expect(aidinkieli?.kieli).toBe("AI1");
    expect(aidinkieli?.osat?.filter((m) => m.pakollinen)).toHaveLength(8);

    const matematiikka = lahde?.suoritukset.find((s) => s.koodi === "MA");
    expect(matematiikka?.oppimaara).toBe("MAA");
  });

  it("arvioi osa-alueet OPH:n liitteen 1 mukaan", () => {
    expect(tasot(lahteet(oppija))).toEqual({
      VV_AI: "osaamista",
      VV_RU: "osaamista",
      VV_VK: "osaamista",
      VV_TAIDE: "osaamista",
      ML_MA: "osaamista",
      ML_FYKE: "osaamista",
      YT_TH: "osaamista",
      // Lukion pakollisissa opinnoissa ei ole vastaavuutta.
      VV_DIGI: "ei_tunnistettu",
      YT_TT: "ei_tunnistettu",
      YT_YY: "ei_tunnistettu",
      // YH3 on hylätty (arvosana 4), joten kolmesta vaaditusta moduulista
      // täyttyy kaksi.
      YT_YK: "jonkin_verran_osaamista",
      // OP2 on suoritettu, mutta arvosanalla S — OPH edellyttää numeroa.
      YT_OU: "jonkin_verran_osaamista",
      // GE3 on LOPS 2021:ssä valinnainen moduuli, eikä opiskelija ole suorittanut sitä.
      YT_KK: "jonkin_verran_osaamista",
    });
  });
});

describe("keraaYtoLahteet — aiemmat ammatilliset perustutkinnot", () => {
  let oppija: KoskiOppija;
  beforeAll(async () => {
    oppija = await lataaOppija("oppija-oikea-ammatillinen");
  });

  it("poimii molemmat perustutkinnot vain YTO-tutkinnon osien osalta", () => {
    const kaikki = lahteet(oppija);
    expect(kaikki.map((l) => l.diaarinumero)).toEqual(["47/011/2014", "OPH-2697-2017"]);
    const vanha = kaikki[0];
    // Ammatilliset tutkinnon osat (100168…) eivät sisällä osa-alueita, joten
    // vain YTO-osat päätyvät lähteeseen.
    expect(vanha?.suoritukset.map((s) => s.koodi)).toEqual([
      "101053",
      "101054",
      "101055",
      "101056",
    ]);
    expect(vanha?.suoritukset[0]?.osat?.map((o) => o.koodi)).toEqual(["AI", "AI", "TK1", "VK"]);
  });

  it("yhdistää molempien tutkintojen osa-alueet parhaaksi tulokseksi", () => {
    // 2015–2018 tutkinnosta äidinkieli, ruotsi, vieras kieli, matematiikka,
    // fysiikka/kemia ja yhteiskunta-/työelämätaidot; 2018–2026 tutkinnosta
    // lisäksi fysikaaliset ilmiöt ja työkyky.
    expect(tasot(lahteet(oppija))).toEqual({
      VV_AI: "osaamista",
      ML_FYKE: "osaamista",
      VV_RU: "osaamista*",
      VV_VK: "osaamista*",
      ML_MA: "osaamista*",
      YT_YK: "osaamista*",
      YT_TT: "osaamista*",
      YT_YY: "osaamista*",
      YT_TH: "osaamista*",
      VV_DIGI: "ei_tunnistettu",
      VV_TAIDE: "ei_tunnistettu",
      YT_OU: "ei_tunnistettu",
      YT_KK: "ei_tunnistettu",
    });
  });

  it("ei käytä AHOT-kohdetutkintoa oman osaamisensa lähteenä", () => {
    const rajatut = lahteet(oppija, { kohdeDiaarinumero: "47/011/2014" });
    expect(rajatut.map((l) => l.diaarinumero)).toEqual(["OPH-2697-2017"]);
  });
});

describe("keraaYtoLahteet — lukion aineopinnot ja käynnissä oleva perustutkinto", () => {
  let oppija: KoskiOppija;
  beforeAll(async () => {
    oppija = await lataaOppija("oppija-oikea-liiketoiminta");
  });

  it("ohittaa ylioppilastutkinnon ja korkeakouluopinnot", () => {
    expect(lahteet(oppija).map((l) => l.tyyppi)).toEqual(["ammatillinen_pt", "lukio"]);
  });

  it("kesken oleva lukio tuottaa osittaisen tunnistuksen", () => {
    const lukio = lahteet(oppija).filter((l) => l.tyyppi === "lukio");
    expect(lukio[0]?.valmistui).toBe(false);

    const rivit = tasot(lukio);
    // ÄI4 puuttuu, mutta pakollisia opintoja on silti 10 op (vaatimus 8 op).
    expect(rivit?.VV_AI).toBe("osaamista");
    // Kemiaa ei ole suoritettu lainkaan.
    expect(rivit?.ML_FYKE).toBe("jonkin_verran_osaamista");
    // Liikuntaa ei ole suoritettu, terveystieto on.
    expect(rivit?.YT_TH).toBe("jonkin_verran_osaamista");
    expect(rivit?.VV_TAIDE).toBe("ei_tunnistettu");
  });

  it("ei poimi lähteitä, jos opiskelija ei ole tuonut tietoja Opintopolusta", () => {
    expect(arvioiYto(undefined, "2026")).toBeNull();
  });
});

describe("keraaYtoLahteet — synteettiset perusfixtuurit", () => {
  it("ohittaa mitätöidyn opiskeluoikeuden", async () => {
    const oppija = await lataaOppija("oppija-monilainen");
    const nimet = lahteet(oppija).map((l) => l.nimi ?? "");
    expect(nimet.join("|")).not.toContain("mitätöity");
  });

  it("ammattitutkinto ei kelpaa YTO-lähteeksi (vain perustutkinto)", async () => {
    const oppija = await lataaOppija("oppija-aikuisperus");
    for (const lahde of lahteet(oppija)) {
      expect(lahde.tyyppi === "lukio" || lahde.tyyppi === "ammatillinen_pt").toBe(true);
    }
  });
});
