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

import { OpinnotPerusKoulu, OpiskelijaProfiili } from "@ostu/models";
import { describe, expect, it } from "vitest";

/**
 * `OpinnotPerusKoulu`-skeeman sopimus. Peruskoulun kolme tilaa vastaavat
 * esitietolomakkeen radiovalintoja (`opinnot.perusKoulu.opt_*`), ja
 * `"ei_kaynyt"` on niistä se, jossa kaikki muut kentät jäävät tyhjiksi.
 */
describe("OpinnotPerusKoulu — statukset", () => {
  it("'ei_kaynyt' sallii tyhjän vuoden ja tuntemattoman suorituspaikan", () => {
    const parsed = OpinnotPerusKoulu.parse({
      status: "ei_kaynyt",
      valmistumisvuosi: null,
      suoritettuSuomessa: null,
    });
    expect(parsed.status).toBe("ei_kaynyt");
    expect(parsed.valmistumisvuosi).toBeNull();
    expect(parsed.suoritettuSuomessa).toBeNull();
  });

  it("'osittain_tai_epavarma' ei vaadi valmistumisvuotta", () => {
    const parsed = OpinnotPerusKoulu.parse({
      status: "osittain_tai_epavarma",
      valmistumisvuosi: null,
      suoritettuSuomessa: true,
    });
    expect(parsed.status).toBe("osittain_tai_epavarma");
  });

  it("'valmistunut' ilman valmistumisvuotta tuottaa issuen eikä heitä", () => {
    const res = OpinnotPerusKoulu.safeParse({ status: "valmistunut", valmistumisvuosi: null });
    expect(res.success).toBe(false);
    if (res.success) throw new Error("Odotettiin validoinnin epäonnistuvan");
    expect(res.error.issues[0]?.path).toEqual(["valmistumisvuosi"]);
  });

  it("liittyyTutkintoon saa oletusarvon 'ei_liity', kun sitä ei anneta", () => {
    const parsed = OpinnotPerusKoulu.parse({ status: "ei_kaynyt", valmistumisvuosi: null });
    expect(parsed.liittyyTutkintoon).toBe("ei_liity");
  });

  it("hylkää status-arvon 'ei_liity' (LiittyyTutkintoon-arvo ei kelpaa statukseksi)", () => {
    const res = OpinnotPerusKoulu.safeParse({ status: "ei_liity", valmistumisvuosi: null });
    expect(res.success).toBe(false);
    if (res.success) throw new Error("Odotettiin validoinnin epäonnistuvan");
    expect(res.error.issues[0]?.path).toEqual(["status"]);
  });

  it("hylkää liittyyTutkintoon-arvon 'ei_kaynyt' (status-arvo ei kelpaa liittyvyydeksi)", () => {
    const res = OpinnotPerusKoulu.safeParse({
      status: "ei_kaynyt",
      valmistumisvuosi: null,
      liittyyTutkintoon: "ei_kaynyt",
    });
    expect(res.success).toBe(false);
    if (res.success) throw new Error("Odotettiin validoinnin epäonnistuvan");
    expect(res.error.issues[0]?.path).toEqual(["liittyyTutkintoon"]);
  });

  it("hylkää tuntemattomat kentät (strict-skeema)", () => {
    const res = OpinnotPerusKoulu.safeParse({
      status: "ei_kaynyt",
      valmistumisvuosi: null,
      huomio: "ei peruskoulua",
    });
    expect(res.success).toBe(false);
  });
});

const perusProfiili = {
  opinnot: {
    perusKoulu: { status: "ei_kaynyt" as const, valmistumisvuosi: null },
    koulutukset: [],
  },
  opinnotUlkomailla: { suorittanut: false, opinnot: [] },
  luvatJaKortit: { items: [] },
  tyokokemus: [],
};

describe("OpiskelijaProfiili — perusKoulu on pakollinen rakenne", () => {
  it("hyväksyy profiilin, jossa opiskelija ei ole suorittanut peruskoulua", () => {
    const parsed = OpiskelijaProfiili.parse(perusProfiili);
    expect(parsed.opinnot.perusKoulu.status).toBe("ei_kaynyt");
  });

  it("hylkää profiilin, josta perusKoulu puuttuu kokonaan", () => {
    const res = OpiskelijaProfiili.safeParse({
      ...perusProfiili,
      opinnot: { koulutukset: [] },
    });
    expect(res.success).toBe(false);
    if (res.success) throw new Error("Odotettiin validoinnin epäonnistuvan");
    expect(res.error.issues[0]?.path).toEqual(["opinnot", "perusKoulu"]);
  });

  it("hylkää profiilin, jossa perusKoulu on null", () => {
    const res = OpiskelijaProfiili.safeParse({
      ...perusProfiili,
      opinnot: { perusKoulu: null, koulutukset: [] },
    });
    expect(res.success).toBe(false);
  });
});

/**
 * Regressio: `Vuosi`- ja `Kuukausi`-skeemat raportoivat kelvottoman arvon
 * `ctx.addIssue`:lla. Aiemmin ne heittivät `.transform`in sisältä, jolloin
 * poikkeus karkasi `safeParse`n ohi kutsujalle ja rajapinnat palauttivat
 * geneerisen 500:n ilman kenttäpolkua.
 */
describe("Vuosi ja Kuukausi — kelvoton arvo ei saa heittää safeParsen ohi", () => {
  it("kelvoton valmistumisvuosi palauttaa success=false kenttäpolulla", () => {
    // Jos skeema heittää, testi kaatuu tähän kutsuun — juuri se oli vika.
    const res = OpiskelijaProfiili.safeParse({
      ...perusProfiili,
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: "n. 1998" },
        koulutukset: [],
      },
    });
    expect(res.success).toBe(false);
    if (res.success) throw new Error("Odotettiin validoinnin epäonnistuvan");
    expect(res.error.issues[0]?.path).toEqual(["opinnot", "perusKoulu", "valmistumisvuosi"]);
  });

  it("kelvoton alkukuukausi palauttaa success=false kenttäpolulla", () => {
    const res = OpiskelijaProfiili.safeParse({
      ...perusProfiili,
      tyokokemus: [
        {
          tehtava: "Myyjä",
          tyonantaja: "Kauppa Oy",
          alkuKuukausi: 13,
          alkuVuosi: 2020,
          loppuKuukausi: null,
          loppuVuosi: null,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    });
    expect(res.success).toBe(false);
    if (res.success) throw new Error("Odotettiin validoinnin epäonnistuvan");
    expect(res.error.issues[0]?.path).toEqual(["tyokokemus", 0, "alkuKuukausi"]);
  });

  it("kelvollinen vuosi normalisoituu numeroksi merkkijonosyötteestä", () => {
    const parsed = OpiskelijaProfiili.parse({
      ...perusProfiili,
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: "1998" },
        koulutukset: [],
      },
    });
    expect(parsed.opinnot.perusKoulu.valmistumisvuosi).toBe(1998);
  });
});
