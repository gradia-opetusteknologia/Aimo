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

/** OPH-3887-2026 liite 1 ja 2: lukio-opintojen vastaavuussäännöt. */

import type { OsaamisTaso } from "@ostu/models";
import { describe, expect, it } from "vitest";
import { arvioiLukio, valitseOps } from "../../../app/services/ytoSaannot/lukio";
import {
  LIITE1_LUKIO_2026,
  LIITE2_LUKIO_2018,
} from "../../../app/services/ytoSaannot/saannot/lukioMatriisit";
import type { LukioMatriisi } from "../../../app/services/ytoSaannot/tyypit";
import {
  type LukioSyote,
  lops2019TaydetOppiaineet,
  lukioLahde,
  moduulisarja,
  type OppiaineSyote,
} from "./factories";

/** Osa-alue → taso -kartta, jotta odotukset voi kirjoittaa lukukelpoisesti. */
function tasot(
  oppiaineet: OppiaineSyote[],
  optiot: Omit<LukioSyote, "oppiaineet"> = {},
  matriisi: LukioMatriisi = LIITE1_LUKIO_2026,
): Record<string, OsaamisTaso> {
  const tulokset = arvioiLukio(lukioLahde({ ...optiot, oppiaineet }), matriisi);
  return Object.fromEntries(tulokset.map((t) => [t.osaAlueId, t.taso]));
}

/** Yhden osa-alueen suomenkielinen perustelu. */
function peruste(
  osaAlueId: string,
  oppiaineet: OppiaineSyote[],
  optiot: Omit<LukioSyote, "oppiaineet"> = {},
): string {
  const tulokset = arvioiLukio(lukioLahde({ ...optiot, oppiaineet }), LIITE1_LUKIO_2026);
  return tulokset.find((t) => t.osaAlueId === osaAlueId)?.peruste.fi ?? "";
}

describe("arvioiLukio — liite 1, LOPS 2019 (OPH-2263-2019)", () => {
  it("täydet pakolliset opinnot: kaikki vastaavuudelliset osa-alueet kahdelle pallolle", () => {
    expect(tasot(lops2019TaydetOppiaineet())).toEqual({
      VV_AI: "osaamista",
      VV_RU: "osaamista",
      VV_VK: "osaamista",
      // "Lukion pakollisissa opinnoissa ei ole vastaavuutta" -rivit.
      VV_DIGI: "ei_tunnistettu",
      VV_TAIDE: "osaamista",
      ML_MA: "osaamista",
      ML_FYKE: "osaamista",
      YT_YK: "osaamista",
      YT_TT: "ei_tunnistettu",
      YT_OU: "osaamista",
      YT_YY: "ei_tunnistettu",
      YT_TH: "osaamista",
      YT_KK: "osaamista",
    });
  });

  it("ei anna tähtimerkintää: liitteessä 1 ei ole 'osaamisen vastaavuus puuttuu' -rivejä", () => {
    const tulokset = arvioiLukio(
      lukioLahde({ oppiaineet: lops2019TaydetOppiaineet() }),
      LIITE1_LUKIO_2026,
    );
    expect(tulokset.every((t) => t.taydennysMerkinta === false)).toBe(true);
  });

  it("äidinkieli 4/8 op → yksi pallo, 8/8 op → kaksi palloa", () => {
    const vajaa = tasot([{ koodi: "AI", kieli: "AI1", moduulit: moduulisarja("ÄI", 1, 4) }]);
    expect(vajaa.VV_AI).toBe("jonkin_verran_osaamista");

    const taysi = tasot([{ koodi: "AI", kieli: "AI1", moduulit: moduulisarja("ÄI", 1, 8) }]);
    expect(taysi.VV_AI).toBe("osaamista");
  });

  it("kesken oleva lukio saa täydet pallot, jos osa-alueen vaatimus täyttyy", () => {
    const kesken = tasot([{ koodi: "AI", kieli: "AI1", moduulit: moduulisarja("ÄI", 1, 8) }], {
      valmistui: false,
    });
    expect(kesken.VV_AI).toBe("osaamista");
  });

  it("valinnaiset moduulit eivät korvaa pakollisia", () => {
    const tulos = tasot([
      {
        koodi: "AI",
        kieli: "AI1",
        moduulit: [
          { koodi: "ÄI1", laajuus: 4 },
          { koodi: "ÄI10", laajuus: 8, pakollinen: false },
        ],
      },
    ]);
    expect(tulos.VV_AI).toBe("jonkin_verran_osaamista");
  });

  it("hylätty arviointi ei kerrytä laajuutta", () => {
    const tulos = tasot([
      {
        koodi: "AI",
        kieli: "AI1",
        moduulit: [
          { koodi: "ÄI1", laajuus: 4 },
          { koodi: "ÄI2", laajuus: 4, hyvaksytty: false },
        ],
      },
    ]);
    expect(tulos.VV_AI).toBe("jonkin_verran_osaamista");
  });

  it("ruotsi ja vieras kieli erotellaan kielikoodilla, ei oppimäärällä", () => {
    // Ruotsi A-oppimääränä, vieras kieli vain B3:na (ei kelpaa lähteeksi).
    const tulos = tasot([
      { koodi: "A", kieli: "SV", moduulit: moduulisarja("RUA", 1, 6) },
      { koodi: "B3", kieli: "DE", moduulit: moduulisarja("SAB3", 1, 6) },
    ]);
    expect(tulos.VV_RU).toBe("osaamista");
    expect(tulos.VV_VK).toBe("ei_tunnistettu");
  });

  it("useasta vieraasta kielestä valitaan paras, laajuuksia ei lasketa yhteen", () => {
    const tulos = tasot([
      { koodi: "A", kieli: "EN", moduulit: moduulisarja("ENA", 1, 3) },
      { koodi: "A", kieli: "RU", moduulit: moduulisarja("VKA", 1, 3) },
    ]);
    expect(tulos.VV_VK).toBe("jonkin_verran_osaamista");
  });

  it("matematiikka: pitkä 4 op riittää, lyhyt vaatii 6 op", () => {
    const pitka = tasot([
      {
        koodi: "MA",
        oppimaara: "MAA",
        moduulit: [
          { koodi: "MAY1", laajuus: 2 },
          { koodi: "MAA2", laajuus: 2 },
          { koodi: "MAA3", laajuus: 2 },
        ],
      },
    ]);
    expect(pitka.ML_MA).toBe("osaamista");

    const lyhytVajaa = tasot([
      {
        koodi: "MA",
        oppimaara: "MAB",
        moduulit: [
          { koodi: "MAY1", laajuus: 2 },
          { koodi: "MAB2", laajuus: 2 },
          { koodi: "MAB3", laajuus: 2 },
        ],
      },
    ]);
    expect(lyhytVajaa.ML_MA).toBe("jonkin_verran_osaamista");
  });

  it("MAY1 ei kelpaa oppimäärän omaan kertymään", () => {
    const vainYhteinen = tasot([
      { koodi: "MA", oppimaara: "MAA", moduulit: [{ koodi: "MAY1", laajuus: 6 }] },
    ]);
    expect(vainYhteinen.ML_MA).toBe("jonkin_verran_osaamista");
  });

  it("fysiikka ilman kemiaa jää yhteen palloon", () => {
    const tulos = tasot([{ koodi: "FY", moduulit: moduulisarja("FY", 1, 2) }]);
    expect(tulos.ML_FYKE).toBe("jonkin_verran_osaamista");
  });

  it("OP2 ilman numeerista arvosanaa jää yhteen palloon", () => {
    const numeerinen = tasot([
      { koodi: "OP", moduulit: [{ koodi: "OP2", laajuus: 2, arvosana: "7" }] },
    ]);
    expect(numeerinen.YT_OU).toBe("osaamista");

    const suoritusmerkinta = tasot([
      { koodi: "OP", moduulit: [{ koodi: "OP2", laajuus: 2, arvosana: "S" }] },
    ]);
    expect(suoritusmerkinta.YT_OU).toBe("jonkin_verran_osaamista");
  });

  it("erottaa arvosanan muodon puuttuvista opinnoista perustelussa", () => {
    // OP2 tehty mutta arvioitu S:llä: opinnoissa ei ole aukkoa, joten
    // perustelun on osoitettava arvosanaan eikä osaamistavoitteisiin.
    const arvosanaVaarinMuotoa = peruste("YT_OU", [
      { koodi: "OP", moduulit: [{ koodi: "OP2", laajuus: 2, arvosana: "S" }] },
    ]);
    expect(arvosanaVaarinMuotoa).toContain("numeerista arvosanaa");
    expect(arvosanaVaarinMuotoa).not.toContain("täyttyy osa");

    // OP2 kokonaan tekemättä: tässä puute on aito, joten yleisperustelu pätee.
    const opintoPuuttuu = peruste("YT_OU", [
      { koodi: "OP", moduulit: [{ koodi: "OP1", laajuus: 2, arvosana: "8" }] },
    ]);
    expect(opintoPuuttuu).not.toContain("numeerista arvosanaa");
  });

  it("kestävä kehitys vaatii BI3:n lisäksi molemmat maantieteen moduulit", () => {
    const vajaa = tasot([
      { koodi: "BI", moduulit: [{ koodi: "BI3", laajuus: 2 }] },
      { koodi: "GE", moduulit: [{ koodi: "GE1", laajuus: 2 }] },
    ]);
    expect(vajaa.YT_KK).toBe("jonkin_verran_osaamista");
  });

  it("liite 1 vaatii sekä LI1:n että LI2:n, liite 2 riittää 2 op liikuntaa", () => {
    const vainLi1: OppiaineSyote[] = [
      { koodi: "LI", moduulit: [{ koodi: "LI1", laajuus: 2 }] },
      { koodi: "TE", moduulit: [{ koodi: "TE1", laajuus: 2 }] },
    ];
    expect(tasot(vainLi1).YT_TH).toBe("jonkin_verran_osaamista");
    expect(tasot(vainLi1, {}, LIITE2_LUKIO_2018).YT_TH).toBe("osaamista");
  });
});

describe("arvioiLukio — liite 2 (kohde 1.8.2018–31.7.2026)", () => {
  it("taide vaatii lisäksi 1 op äidinkieltä", () => {
    const vainMusiikki: OppiaineSyote[] = [
      { koodi: "MU", moduulit: [{ koodi: "MU1", laajuus: 2 }] },
    ];
    expect(tasot(vainMusiikki, {}, LIITE1_LUKIO_2026).VV_TAIDE).toBe("osaamista");
    expect(tasot(vainMusiikki, {}, LIITE2_LUKIO_2018).VV_TAIDE).toBe("jonkin_verran_osaamista");

    const musiikkiJaAidinkieli: OppiaineSyote[] = [
      ...vainMusiikki,
      { koodi: "AI", kieli: "AI1", moduulit: [{ koodi: "ÄI1", laajuus: 1 }] },
    ];
    expect(tasot(musiikkiJaAidinkieli, {}, LIITE2_LUKIO_2018).VV_TAIDE).toBe("osaamista");
  });

  it("yhteiskuntaoppi mitataan opintopisteinä eikä nimetyillä moduuleilla", () => {
    // 4 op yhteiskuntaoppia ilman YH3:a: riittää liitteessä 2, ei liitteessä 1.
    const yh: OppiaineSyote[] = [{ koodi: "YH", moduulit: moduulisarja("YH", 1, 2, 2) }];
    expect(tasot(yh, {}, LIITE2_LUKIO_2018).YT_YK).toBe("osaamista");
    expect(tasot(yh, {}, LIITE1_LUKIO_2026).YT_YK).toBe("jonkin_verran_osaamista");
  });
});

describe("arvioiLukio — LOPS 2015 ja 2003 (kurssipohjaiset sarakkeet)", () => {
  const neljaKurssia: OppiaineSyote[] = [
    { koodi: "AI", kieli: "AI1", moduulit: moduulisarja("ÄI", 1, 4) },
  ];

  it("äidinkielen neljä pakollista kurssia riittää", () => {
    const tulos = tasot(neljaKurssia, { diaarinumero: "60/011/2015", yksikko: "kurssi" });
    expect(tulos.VV_AI).toBe("osaamista");
  });

  it("kestävällä kehityksellä ei ole vastaavuutta ennen LOPS 2019:ää", () => {
    const tulos = tasot(
      [
        { koodi: "BI", moduulit: [{ koodi: "BI3" }] },
        { koodi: "GE", moduulit: [{ koodi: "GE1" }, { koodi: "GE3" }] },
      ],
      { diaarinumero: "60/011/2015", yksikko: "kurssi" },
    );
    expect(tulos.YT_KK).toBe("ei_tunnistettu");
  });

  it("opinto-ohjauksella ei ole vastaavuutta LOPS 2003:ssa", () => {
    const tulos = tasot([{ koodi: "OP", moduulit: [{ koodi: "OP2", arvosana: "8" }] }], {
      diaarinumero: "33/011/2003",
      yksikko: "kurssi",
    });
    expect(tulos.YT_OU).toBe("ei_tunnistettu");
  });

  it("matematiikan lyhyt oppimäärä vaatii LOPS 2003:ssa neljä kurssia", () => {
    const kolme = tasot([{ koodi: "MA", oppimaara: "MAB", moduulit: moduulisarja("MAB", 1, 3) }], {
      diaarinumero: "33/011/2003",
      yksikko: "kurssi",
    });
    expect(kolme.ML_MA).toBe("jonkin_verran_osaamista");

    const nelja = tasot([{ koodi: "MA", oppimaara: "MAB", moduulit: moduulisarja("MAB", 1, 4) }], {
      diaarinumero: "33/011/2003",
      yksikko: "kurssi",
    });
    expect(nelja.ML_MA).toBe("osaamista");
  });
});

describe("valitseOps — sarakkeen valinta", () => {
  it("tunnistaa sarakkeen diaarinumerosta", () => {
    for (const [diaari, odotus] of [
      ["OPH-2263-2019", "ops2019"],
      ["60/011/2015", "ops2015"],
      ["33/011/2003", "ops2003"],
    ] as const) {
      const lahde = lukioLahde({ diaarinumero: diaari, oppiaineet: [] });
      expect(valitseOps(lahde, LIITE1_LUKIO_2026)).toEqual({ ops: odotus, diaarilla: true });
    }
  });

  it("ilman diaaria: opintopisteet → LOPS 2019, kurssit → aloitusvuoden mukaan", () => {
    const opintopisteina = lukioLahde({
      diaarinumero: null,
      oppiaineet: [{ koodi: "AI", moduulit: [{ koodi: "ÄI1" }] }],
    });
    expect(valitseOps(opintopisteina, LIITE1_LUKIO_2026)).toEqual({
      ops: "ops2019",
      diaarilla: false,
    });

    const kurssit2016 = lukioLahde({
      diaarinumero: null,
      yksikko: "kurssi",
      aloittamisvuosi: 2017,
      oppiaineet: [{ koodi: "AI", moduulit: [{ koodi: "ÄI1" }] }],
    });
    expect(valitseOps(kurssit2016, LIITE1_LUKIO_2026).ops).toBe("ops2015");

    const kurssit2010 = lukioLahde({
      diaarinumero: null,
      yksikko: "kurssi",
      aloittamisvuosi: 2010,
      oppiaineet: [{ koodi: "AI", moduulit: [{ koodi: "ÄI1" }] }],
    });
    expect(valitseOps(kurssit2010, LIITE1_LUKIO_2026).ops).toBe("ops2003");
  });
});

describe("arvioiLukio — moduulitiedot puuttuvat kokonaan", () => {
  const pelkatOppiaineet: OppiaineSyote[] = [
    { koodi: "AI", kieli: "AI1", laajuus: 12 },
    { koodi: "MA", oppimaara: "MAA", laajuus: 20 },
  ];

  it("valmis oppimäärä: pakolliset opinnot oletetaan suoritetuiksi (11.8.2026 linjaus)", () => {
    const tulos = tasot(pelkatOppiaineet, { valmistui: true });
    expect(tulos.VV_AI).toBe("osaamista");
    expect(tulos.ML_MA).toBe("osaamista");
    // Rivit joilla ei ole vastaavuutta pysyvät nollassa myös oletuksella.
    expect(tulos.VV_DIGI).toBe("ei_tunnistettu");
    expect(tulos.YT_TT).toBe("ei_tunnistettu");
  });

  it("numeerisen arvosanan ehtoa ei oleteta täyttyneeksi", () => {
    // OP2:n tunnustaminen edellyttää numeroa, eikä sitä voi päätellä siitä,
    // että oppimäärä on suoritettu.
    expect(tasot(pelkatOppiaineet, { valmistui: true }).YT_OU).toBe("jonkin_verran_osaamista");
  });

  it("kesken oleva oppimäärä ilman moduuleita ei tuota osaamista", () => {
    const tulos = tasot(pelkatOppiaineet, { valmistui: false });
    expect(Object.values(tulos).every((taso) => taso === "ei_tunnistettu")).toBe(true);
  });
});
