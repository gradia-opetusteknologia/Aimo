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

/** OPH-3887-2026 liite 3 ja 4: aiemman perustutkinnon vastaavuussäännöt. */

import { describe, expect, it } from "vitest";
import { arvioiPt, paatteleLahdeKausi } from "../../../app/services/ytoSaannot/ammatillinenPt";
import { kohdeOsaAlueet } from "../../../app/services/ytoSaannot/saannot/kohdeOsaAlueet";
import {
  LIITE3_PT_2026,
  LIITE4_PT_2018,
} from "../../../app/services/ytoSaannot/saannot/ptMatriisit";
import type { KohdeKausi, PtMatriisi } from "../../../app/services/ytoSaannot/tyypit";
import {
  type OsaAlueSyote,
  PT_2015_TAYDET,
  PT_2018_TAYDET,
  type PtSyote,
  ptLahde,
} from "./factories";

function laajuudet(kausi: KohdeKausi) {
  return new Map(kohdeOsaAlueet(kausi).map((oa) => [oa.id, oa.osp]));
}

/** Osa-alue → `"taso"` tai `"taso*"` (tähti = osaamisen vastaavuus puuttuu). */
function tulokset(
  osaAlueet: OsaAlueSyote[],
  optiot: Omit<PtSyote, "osaAlueet"> = {},
  matriisi: PtMatriisi = LIITE3_PT_2026,
): Record<string, string> {
  const arvio = arvioiPt(
    ptLahde({ ...optiot, osaAlueet }),
    matriisi,
    laajuudet(matriisi.kohdeKausi),
  );
  return Object.fromEntries(
    arvio.map((t) => [t.osaAlueId, t.taydennysMerkinta ? `${t.taso}*` : t.taso]),
  );
}

describe("arvioiPt — liite 3, lähde 1.8.2018–31.7.2026", () => {
  it("täydet osp: kolme puhdasta kahta palloa, muut kaksi palloa + tähti", () => {
    expect(tulokset(PT_2018_TAYDET)).toEqual({
      VV_AI: "osaamista",
      ML_MA: "osaamista",
      ML_FYKE: "osaamista",
      VV_RU: "osaamista*",
      VV_VK: "osaamista*",
      VV_DIGI: "osaamista*",
      VV_TAIDE: "osaamista*",
      YT_YK: "osaamista*",
      YT_TT: "osaamista*",
      YT_OU: "osaamista*",
      YT_YY: "osaamista*",
      YT_TH: "osaamista*",
      YT_KK: "osaamista*",
    });
  });

  it("osittainen laajuus pudottaa yhteen palloon eikä anna tähteä", () => {
    const osittain = tulokset([{ koodi: "VVVK", laajuus: 1 }]);
    expect(osittain.VV_VK).toBe("jonkin_verran_osaamista");
  });

  it("puuttuva osa-alue jää tunnistamatta", () => {
    expect(tulokset([{ koodi: "VVAI22", laajuus: 4 }]).VV_VK).toBe("ei_tunnistettu");
  });

  it("hylätty osa-alue ei kelpaa lähteeksi", () => {
    const hylatty = tulokset([{ koodi: "VVAI22", laajuus: 4, hyvaksytty: false }]);
    expect(hylatty.VV_AI).toBe("ei_tunnistettu");
  });

  it("äidinkielen kielikohtaiset variantit tunnistetaan etuliitteellä", () => {
    for (const koodi of ["VVAI", "VVAI22", "VVAI23", "VVAI28"]) {
      expect(tulokset([{ koodi, laajuus: 4 }]).VV_AI).toBe("osaamista");
    }
  });

  it("valinnainen laajennus ei paikkaa vajaita pakollisia tavoitteita", () => {
    // Koski-datassa sama koodi esiintyy pakollisena ja valinnaisena rivinä.
    const vajaa = tulokset([
      { koodi: "VVVK", laajuus: 1, pakollinen: true },
      { koodi: "VVVK", laajuus: 6, pakollinen: false },
    ]);
    expect(vajaa.VV_VK).toBe("jonkin_verran_osaamista");

    const taysi = tulokset([
      { koodi: "VVVK", laajuus: 3, pakollinen: true },
      { koodi: "VVVK", laajuus: 6, pakollinen: false },
    ]);
    expect(taysi.VV_VK).toBe("osaamista*");
  });

  it("kun pakollisuuslippua ei ole merkitty, kaikki hyväksytyt rivit lasketaan", () => {
    // Oikeassa Koski-datassa esim. VVAI22 on usein `pakollinen: false` vaikka
    // laajuus vastaa täsmälleen pakollisia tavoitteita.
    const tulos = tulokset([{ koodi: "VVAI22", laajuus: 4, pakollinen: false }]);
    expect(tulos.VV_AI).toBe("osaamista");
  });

  it("keskeytynytkin tutkinto kelpaa lähteeksi osa-aluetasolla", () => {
    const kesken = tulokset([{ koodi: "MLFK", laajuus: 2 }], { valmistui: false });
    expect(kesken.ML_FYKE).toBe("osaamista");
  });
});

describe("arvioiPt — liite 3, lähde 1.8.2015–31.7.2018", () => {
  it("vanhemman rakenteen osa-alueet kohdistuvat uusiin osa-alueisiin", () => {
    expect(tulokset(PT_2015_TAYDET, { diaarinumero: "47/011/2014" })).toEqual({
      VV_AI: "osaamista",
      ML_FYKE: "osaamista",
      VV_RU: "osaamista*",
      VV_VK: "osaamista*",
      ML_MA: "osaamista*",
      YT_YK: "osaamista*",
      YT_TT: "osaamista*",
      YT_YY: "osaamista*",
      YT_TH: "osaamista*",
      // "Ei vastaavuutta" 1.8.2015–31.7.2018 perusteissa.
      VV_DIGI: "ei_tunnistettu",
      VV_TAIDE: "ei_tunnistettu",
      YT_OU: "ei_tunnistettu",
      YT_KK: "ei_tunnistettu",
    });
  });

  it("tieto- ja viestintätekniikka ei tuota digiosaamista kohteessa 2026", () => {
    const tulos = tulokset([{ koodi: "TVT", laajuus: 1 }], { diaarinumero: "47/011/2014" });
    expect(tulos.VV_DIGI).toBe("ei_tunnistettu");
  });
});

describe("arvioiPt — liite 4 (kohde 1.8.2018–31.7.2026)", () => {
  it("tieto- ja viestintätekniikasta tulee digiosaamista tähdellä", () => {
    const tulos = tulokset(PT_2015_TAYDET, { diaarinumero: "47/011/2014" }, LIITE4_PT_2018);
    expect(tulos.VV_DIGI).toBe("osaamista*");
    expect(tulos.VV_RU).toBe("osaamista");
    expect(tulos.VV_VK).toBe("osaamista");
    expect(tulos.YT_YK).toBe("osaamista");
    expect(tulos.ML_MA).toBe("osaamista*");
    expect(tulos.VV_TAIDE).toBe("ei_tunnistettu");
    expect(tulos.YT_KK).toBe("ei_tunnistettu");
  });

  it("saman kauden lähde ja kohde vastaavat toisiaan sellaisenaan", () => {
    const tulos = tulokset(PT_2018_TAYDET, {}, LIITE4_PT_2018);
    expect(Object.values(tulos).every((t) => t === "osaamista")).toBe(true);
  });
});

describe("paatteleLahdeKausi", () => {
  it("ratkaisee kauden osa-aluekoodeista, ei diaarinumerosta", () => {
    // OPH-2697-2017 on julkaistu 2017 mutta sen rakenne on 1.8.2018 alkaen voimassa ollut.
    const uusiRakenne = ptLahde({
      diaarinumero: "OPH-2697-2017",
      osaAlueet: [{ koodi: "VVAI" }, { koodi: "VVTK" }, { koodi: "MLFK" }],
    });
    expect(paatteleLahdeKausi(uusiRakenne, LIITE3_PT_2026)).toBe("2018-2026");

    const vanhaRakenne = ptLahde({
      diaarinumero: "47/011/2014",
      osaAlueet: [{ koodi: "AI" }, { koodi: "TK1" }, { koodi: "FK" }],
    });
    expect(paatteleLahdeKausi(vanhaRakenne, LIITE3_PT_2026)).toBe("2015-2018");
  });

  it("turvautuu diaarinumeron muotoon, kun koodeja ei tunnisteta", () => {
    const uusi = ptLahde({ diaarinumero: "OPH-1234-2021", osaAlueet: [{ koodi: "XX" }] });
    expect(paatteleLahdeKausi(uusi, LIITE3_PT_2026)).toBe("2018-2026");

    const vanha = ptLahde({ diaarinumero: "47/011/2014", osaAlueet: [{ koodi: "XX" }] });
    expect(paatteleLahdeKausi(vanha, LIITE3_PT_2026)).toBe("2015-2018");
  });

  it("viimeisenä keinona aloittamisvuosi", () => {
    const vanha = ptLahde({
      diaarinumero: null,
      aloittamisvuosi: 2016,
      osaAlueet: [{ koodi: "XX" }],
    });
    expect(paatteleLahdeKausi(vanha, LIITE3_PT_2026)).toBe("2015-2018");
  });
});
