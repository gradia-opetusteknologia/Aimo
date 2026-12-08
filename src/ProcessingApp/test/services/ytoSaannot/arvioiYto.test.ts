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

/** Matriisin valinta, lähteiden yhdistäminen ja raporttirivien muodostus. */

import type { LocalizedString, OsaamisTaso, RaporttiOsaaminenKohta } from "@ostu/models";
import { describe, expect, it } from "vitest";
import {
  ryhmaNimiMatchesTokens,
  YTO_RYHMA_NIMI_TOKENS,
} from "../../../app/services/eperusteetService";
import {
  arvioiYto,
  kaikkiYtoOsatTunnistamatta,
  merkitseTunnistamattomatYtoRyhmat,
  osaAlueetYtoOsalle,
  paatteleKohdeKausi,
  paatteleYtoOsa,
  ytoOsanTaso,
} from "../../../app/services/ytoSaannot";
import { lops2019TaydetOppiaineet, lukioLahde, PT_2018_TAYDET, ptLahde } from "./factories";

/**
 * Aito ePerusteet-arvo 1.8.2026 voimaan tulevalle perusteelle (esim.
 * OPH-7840-2025, Liiketoiminnan perustutkinto): Suomen keskiyö, ei UTC:n.
 */
const KOHDE_2026 = 1785531600000;
const KOHDE_2018 = Date.UTC(2021, 7, 1);

describe("paatteleKohdeKausi", () => {
  it("1.8.2026 alkaen voimaan tulevat perusteet käyttävät uutta rakennetta", () => {
    expect(paatteleKohdeKausi(KOHDE_2026)).toBe("2026");
    expect(paatteleKohdeKausi(KOHDE_2026 - 1)).toBe("2018");
    expect(paatteleKohdeKausi(KOHDE_2018)).toBe("2018");
  });

  it("hyväksyy myös UTC-keskiyönä ilmoitetun voimaantulon", () => {
    expect(paatteleKohdeKausi(Date.UTC(2026, 7, 1))).toBe("2026");
  });

  it("tuntematon voimaantulo tulkitaan uudeksi rakenteeksi", () => {
    expect(paatteleKohdeKausi(null)).toBe("2026");
    expect(paatteleKohdeKausi(undefined)).toBe("2026");
  });
});

describe("arvioiYto", () => {
  it("ilman Opintopolku-lähdettä ei palauteta arviota lainkaan", () => {
    expect(arvioiYto(undefined, "2026")).toBeNull();
    expect(arvioiYto([], "2026")).toBeNull();
  });

  it("valitsee liitteen lähteen tyypin ja kohdekauden mukaan", () => {
    const lukio = arvioiYto([lukioLahde({ oppiaineet: lops2019TaydetOppiaineet() })], "2026");
    expect(lukio?.matriisit).toEqual(["liite1"]);

    const lukio2018 = arvioiYto([lukioLahde({ oppiaineet: lops2019TaydetOppiaineet() })], "2018");
    expect(lukio2018?.matriisit).toEqual(["liite2"]);

    const pt = arvioiYto([ptLahde({ osaAlueet: PT_2018_TAYDET })], "2026");
    expect(pt?.matriisit).toEqual(["liite3"]);

    const pt2018 = arvioiYto([ptLahde({ osaAlueet: PT_2018_TAYDET })], "2018");
    expect(pt2018?.matriisit).toEqual(["liite4"]);
  });

  it("tuottaa rivin jokaiselle kohdetutkinnon osa-alueelle laajuuksineen", () => {
    const arvio = arvioiYto([lukioLahde({ oppiaineet: lops2019TaydetOppiaineet() })], "2026");
    expect(arvio?.osaAlueet).toHaveLength(13);
    const aidinkieli = arvio?.osaAlueet.find((rivi) => rivi.id === "VV_AI");
    expect(aidinkieli?.laajuus).toBe(4);
    expect(aidinkieli?.nimi.fi).toBe("Viestintä ja vuorovaikutus äidinkielellä");
    expect(aidinkieli?.peruste?.fi).toContain("OPH-2263-2019");
  });

  it("useasta lähteestä valitaan paras: puhdas vastaavuus voittaa tähdellisen", () => {
    const arvio = arvioiYto(
      [
        ptLahde({ osaAlueet: PT_2018_TAYDET }),
        lukioLahde({ oppiaineet: lops2019TaydetOppiaineet() }),
      ],
      "2026",
    );
    const rivit = new Map(arvio?.osaAlueet.map((rivi) => [rivi.id, rivi]));

    // Ruotsi: lukiosta puhdas kaksi palloa, perustutkinnosta kaksi + tähti.
    expect(rivit.get("VV_RU")?.taso).toBe("osaamista");
    expect(rivit.get("VV_RU")?.taydennysMerkinta).toBeUndefined();

    // Digiosaamiselle lukiossa ei ole vastaavuutta, joten perustutkinto ratkaisee.
    expect(rivit.get("VV_DIGI")?.taso).toBe("osaamista");
    expect(rivit.get("VV_DIGI")?.taydennysMerkinta).toBe(true);

    expect(arvio?.matriisit).toEqual(["liite1", "liite3"]);
    expect(arvio?.taydennysMerkintoja).toBe(true);
  });

  it("korkeampi taso voittaa tähtimerkinnästä riippumatta", () => {
    const arvio = arvioiYto(
      [
        ptLahde({ osaAlueet: [{ koodi: "VVVK", laajuus: 3 }] }),
        lukioLahde({
          oppiaineet: [{ koodi: "A", kieli: "EN", moduulit: [{ koodi: "ENA1", laajuus: 2 }] }],
        }),
      ],
      "2026",
    );
    const vieras = arvio?.osaAlueet.find((rivi) => rivi.id === "VV_VK");
    expect(vieras?.taso).toBe("osaamista");
    expect(vieras?.taydennysMerkinta).toBe(true);
  });

  it("tasatilanteessa valmis tutkinto jää näkyviin lähteiden järjestyksestä riippumatta", () => {
    const valmis = ptLahde({
      osaAlueet: [{ koodi: "VVAI22", laajuus: 4 }],
      diaarinumero: "OPH-1111-2018",
      valmistumisvuosi: 2020,
    });
    const kesken = ptLahde({
      osaAlueet: [{ koodi: "VVAI22", laajuus: 4 }],
      diaarinumero: "OPH-2222-2021",
      valmistui: false,
      aloittamisvuosi: 2023,
    });

    for (const lahteet of [
      [valmis, kesken],
      [kesken, valmis],
    ]) {
      const arvio = arvioiYto(lahteet, "2026");
      const rivi = arvio?.osaAlueet.find((r) => r.id === "VV_AI");
      expect(rivi?.taso).toBe("osaamista");
      expect(rivi?.peruste?.fi).toContain("OPH-1111-2018");
      expect(arvio?.lahteet.map((l) => l.diaarinumero)).toEqual(["OPH-1111-2018", "OPH-2222-2021"]);
    }
  });

  it("kokoaa lähdetiivistelmän raportin huomautusta varten", () => {
    const arvio = arvioiYto(
      [lukioLahde({ oppiaineet: lops2019TaydetOppiaineet(), valmistumisvuosi: 2024 })],
      "2026",
    );
    expect(arvio?.lahteet).toEqual([
      {
        tyyppi: "lukio",
        nimi: "Lukion oppimäärä",
        diaarinumero: "OPH-2263-2019",
        vuosi: 2024,
        valmistui: true,
      },
    ]);
  });
});

describe("osaAlueetYtoOsalle ja ytoOsanTaso", () => {
  const arvio = arvioiYto([lukioLahde({ oppiaineet: lops2019TaydetOppiaineet() })], "2026");

  it("jakaa osa-alueet kolmen yhteisen tutkinnon osan alle", () => {
    if (!arvio) throw new Error("arvio puuttuu");
    expect(osaAlueetYtoOsalle(arvio, "viestinta_ja_vuorovaikutus").map((r) => r.id)).toEqual([
      "VV_AI",
      "VV_RU",
      "VV_VK",
      "VV_DIGI",
      "VV_TAIDE",
    ]);
    expect(osaAlueetYtoOsalle(arvio, "matemaattis_luonnontieteellinen").map((r) => r.id)).toEqual([
      "ML_MA",
      "ML_FYKE",
    ]);
    expect(osaAlueetYtoOsalle(arvio, "yhteiskunta_ja_tyoelama")).toHaveLength(6);
  });

  it("tutkinnon osan taso: kaikki tunnistettu → kaksi palloa, osa → yksi", () => {
    if (!arvio) throw new Error("arvio puuttuu");
    // Matemaattis-luonnontieteellisen molemmat osa-alueet täyttyvät.
    expect(ytoOsanTaso(osaAlueetYtoOsalle(arvio, "matemaattis_luonnontieteellinen"))).toBe(
      "osaamista",
    );
    // Viestinnässä digiosaamiselle ei ole lukiovastaavuutta.
    expect(ytoOsanTaso(osaAlueetYtoOsalle(arvio, "viestinta_ja_vuorovaikutus"))).toBe(
      "jonkin_verran_osaamista",
    );
  });

  it("tyhjä lista tulkitaan tunnistamattomaksi", () => {
    expect(ytoOsanTaso([])).toBe("ei_tunnistettu");
  });
});

describe("kaikkiYtoOsatTunnistamatta", () => {
  const osa = (taso: OsaamisTaso): RaporttiOsaaminenKohta => ({
    type: "unit",
    nimi: { fi: "Yhteinen osa" },
    taso,
  });
  const ryhma = (osat: RaporttiOsaaminenKohta[]): RaporttiOsaaminenKohta => ({
    type: "group",
    nimi: { fi: "Ryhmä" },
    osat,
  });

  it("on tosi, kun jokainen osa sisäkkäisissäkin ryhmissä jäi tunnistamatta", () => {
    expect(
      kaikkiYtoOsatTunnistamatta([
        osa("ei_tunnistettu"),
        ryhma([osa("ei_tunnistettu"), ryhma([osa("ei_tunnistettu")])]),
      ]),
    ).toBe(true);
  });

  it("yksikin tunnistettu osa riittää", () => {
    expect(
      kaikkiYtoOsatTunnistamatta([osa("ei_tunnistettu"), ryhma([osa("jonkin_verran_osaamista")])]),
    ).toBe(false);
    expect(kaikkiYtoOsatTunnistamatta([osa("osaamista")])).toBe(false);
  });

  it("tyhjässä ryhmässä ei ole tunnistamatonta", () => {
    expect(kaikkiYtoOsatTunnistamatta([])).toBe(false);
    expect(kaikkiYtoOsatTunnistamatta([ryhma([])])).toBe(false);
  });
});

describe("merkitseTunnistamattomatYtoRyhmat", () => {
  const onYtoRyhma = (nimi: LocalizedString | null) =>
    ryhmaNimiMatchesTokens(nimi, YTO_RYHMA_NIMI_TOKENS);
  const osa = (taso: OsaamisTaso): RaporttiOsaaminenKohta => ({
    type: "unit",
    nimi: { fi: "Osa" },
    taso,
  });
  const ryhma = (nimi: LocalizedString, osat: RaporttiOsaaminenKohta[]) =>
    ({ type: "group", nimi, osat }) satisfies RaporttiOsaaminenKohta;
  const tutkinto = (ytoOsat: RaporttiOsaaminenKohta[], ammatillinen = osa("ei_tunnistettu")) =>
    ryhma({ fi: "Tutkinto" }, [
      ryhma({ fi: "Ammatilliset tutkinnon osat" }, [ammatillinen]),
      ryhma({ fi: "Yhteiset tutkinnon osat" }, [
        ryhma({ fi: "Viestintä- ja vuorovaikutusosaaminen" }, ytoOsat),
      ]),
    ]);
  const merkityt = (puu: RaporttiOsaaminenKohta): string[] => {
    if (puu.type !== "group") return [];
    const oma = puu.ytoTunnistamatta ? [puu.nimi?.fi ?? puu.nimi?.sv ?? ""] : [];
    return [...oma, ...(puu.osat ?? []).flatMap(merkityt)];
  };

  it("merkitsee vain ylimmän yhteisten tutkinnon osien ryhmän, kun mitään ei tunnistettu", () => {
    const tulos = merkitseTunnistamattomatYtoRyhmat(
      tutkinto([osa("ei_tunnistettu"), osa("ei_tunnistettu")]),
      onYtoRyhma,
    );
    expect(merkityt(tulos)).toEqual(["Yhteiset tutkinnon osat"]);
  });

  it("ei merkitse, jos yksikin yhteinen osa tunnistettiin", () => {
    const tulos = merkitseTunnistamattomatYtoRyhmat(
      tutkinto([osa("ei_tunnistettu"), osa("jonkin_verran_osaamista")]),
      onYtoRyhma,
    );
    expect(merkityt(tulos)).toEqual([]);
  });

  it("ammatillisten osien tunnistus ei vaikuta merkintään", () => {
    const tulos = merkitseTunnistamattomatYtoRyhmat(
      tutkinto([osa("ei_tunnistettu")], osa("osaamista")),
      onYtoRyhma,
    );
    expect(merkityt(tulos)).toEqual(["Yhteiset tutkinnon osat"]);
  });

  it("tunnistaa ryhmän ruotsinkielisestä nimestä", () => {
    const tulos = merkitseTunnistamattomatYtoRyhmat(
      ryhma({ fi: "Tutkinto" }, [
        ryhma({ sv: "Gemensamma examensdelar" }, [osa("ei_tunnistettu")]),
      ]),
      onYtoRyhma,
    );
    expect(merkityt(tulos)).toEqual(["Gemensamma examensdelar"]);
  });

  it("tutkinto ilman yhteisiä tutkinnon osia jää ennalleen", () => {
    const puu = ryhma({ fi: "Tutkinto" }, [
      ryhma({ fi: "Valinnaiset tutkinnon osat" }, [osa("ei_tunnistettu")]),
    ]);
    expect(merkitseTunnistamattomatYtoRyhmat(puu, onYtoRyhma)).toEqual(puu);
  });
});

describe("paatteleYtoOsa", () => {
  it("tunnistaa yhteisen tutkinnon osan nimestä kaikilla kielillä", () => {
    expect(paatteleYtoOsa({ fi: "Viestintä- ja vuorovaikutusosaaminen" })).toBe(
      "viestinta_ja_vuorovaikutus",
    );
    expect(paatteleYtoOsa({ sv: "Kunnande i kommunikation och interaktion" })).toBe(
      "viestinta_ja_vuorovaikutus",
    );
    expect(paatteleYtoOsa({ en: "Communication and interaction competence" })).toBe(
      "viestinta_ja_vuorovaikutus",
    );
    expect(paatteleYtoOsa({ fi: "Matemaattis-luonnontieteellinen osaaminen" })).toBe(
      "matemaattis_luonnontieteellinen",
    );
    expect(paatteleYtoOsa({ sv: "Matematiskt-naturvetenskapligt kunnande" })).toBe(
      "matemaattis_luonnontieteellinen",
    );
    expect(paatteleYtoOsa({ fi: "Yhteiskunta- ja työelämäosaaminen" })).toBe(
      "yhteiskunta_ja_tyoelama",
    );
    expect(paatteleYtoOsa({ sv: "Kunnande som behövs i samhället och i arbetslivet" })).toBe(
      "yhteiskunta_ja_tyoelama",
    );
  });

  it("palauttaa null tuntemattomalle nimelle", () => {
    expect(paatteleYtoOsa({ fi: "Asiakaspalvelu" })).toBeNull();
    expect(paatteleYtoOsa(null)).toBeNull();
  });
});
