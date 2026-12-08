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

import { AmmatillinenKoulutus, OpiskelijaKoulutus, Tutkinto } from "@ostu/models";
import { describe, expect, it } from "vitest";

/**
 * `OpiskelijaKoulutus.AmmatillinenKoulutus.osaamisala`
 * -kentän semantiikan testit.
 *
 * Kenttä on `optional`, koska osaamisalavalinnalla on kolme
 * laillista tilaa (tutkinto ilman osaamisaloja / "Ei vielä valittu" /
 * valittu osaamisala). Tällä lohkolla varmistetaan, että kaikki kolme
 * tilaa parseutuvat oikein ja että rakenne säilyy JSON-round-trip yli.
 */
describe("AmmatillinenKoulutus.osaamisala", () => {
  const baseInput = {
    tyyppi: "ammatillinenKoulutus" as const,
    tutkintoTaiPaaine: "Ravintola- ja catering-alan perustutkinto",
    ammattiTutkinnonAste: "perustutkinto" as const,
    valmistui: false,
    valmistumisvuosi: null,
    aloittamisvuosi: 2024,
    lopettamisvuosi: null,
    suorituksenOsuus: "alle_puolet" as const,
  };

  it("kenttä jätetään asettamatta, kun tutkinnolla ei ole osaamisaloja tai opiskelija valitsi 'Ei vielä valittu'", () => {
    // Erotusta caseihin "tutkinto ilman osaamisaloja" ja "Ei vielä valittu"
    // ei tehdä tällä tasolla: se päätellään perusteen osaamisalalistan
    // tyhjyydestä tai käyttöliittymässä tehdystä valinnasta.
    const parsed = AmmatillinenKoulutus.parse(baseInput);
    expect(parsed.osaamisala).toBeUndefined();
  });

  it("täydellinen osaamisala LocalizedString-nimellä ja tutkintonimikkeellä", () => {
    const parsed = AmmatillinenKoulutus.parse({
      ...baseInput,
      osaamisala: {
        koodiarvo: "1797",
        nimi: {
          fi: "Asiakaspalvelun osaamisala",
          sv: "Kompetensområde i kundservice",
          en: "Customer service competence area",
        },
        tutkintonimike: "Tarjoilija",
      },
    });
    expect(parsed.osaamisala?.koodiarvo).toBe("1797");
    expect(parsed.osaamisala?.nimi.fi).toBe("Asiakaspalvelun osaamisala");
    expect(parsed.osaamisala?.tutkintonimike).toBe("Tarjoilija");
  });

  it("osaamisala ilman tutkintonimikettä (kytkös voi puuttua datasta)", () => {
    const parsed = AmmatillinenKoulutus.parse({
      ...baseInput,
      osaamisala: {
        koodiarvo: "1797",
        nimi: { fi: "Asiakaspalvelun osaamisala" },
      },
    });
    expect(parsed.osaamisala?.koodiarvo).toBe("1797");
    expect(parsed.osaamisala?.tutkintonimike).toBeUndefined();
  });

  it("osaamisala LocalizedString-fallbackilla: vain fi-kieli täytetty", () => {
    const parsed = AmmatillinenKoulutus.parse({
      ...baseInput,
      osaamisala: {
        koodiarvo: "5003",
        nimi: { fi: "Gamman osaamisala" },
      },
    });
    expect(parsed.osaamisala?.nimi.fi).toBe("Gamman osaamisala");
    expect(parsed.osaamisala?.nimi.sv).toBeUndefined();
    expect(parsed.osaamisala?.nimi.en).toBeUndefined();
  });

  it("OpiskelijaKoulutus-union säilyttää osaamisala-kentän ammatillisen koulutuksen tapauksessa", () => {
    const parsed = OpiskelijaKoulutus.parse({
      ...baseInput,
      osaamisala: { koodiarvo: "1798", nimi: { fi: "Ruokapalvelun osaamisala" } },
    });
    if (parsed.tyyppi !== "ammatillinenKoulutus") {
      throw new Error("Odotettiin ammatillinenKoulutus-haaran valintaa");
    }
    expect(parsed.osaamisala?.koodiarvo).toBe("1798");
  });

  it("JSON round-trip säilyttää osaamisala-rakenteen identtisenä", () => {
    const input = {
      ...baseInput,
      osaamisala: {
        koodiarvo: "1797",
        nimi: { fi: "Asiakaspalvelun osaamisala", sv: "Kundservice", en: "Customer service" },
        tutkintonimike: "Tarjoilija",
      },
    };
    const json = JSON.stringify(AmmatillinenKoulutus.parse(input));
    const reparsed = AmmatillinenKoulutus.parse(JSON.parse(json));
    expect(reparsed.osaamisala).toEqual(input.osaamisala);
  });

  it("hylkää tuntemattomat kentät (strict-skeema) — varmistaa ettei osaamisala-laajennus murra strict-takuuta", () => {
    expect(() =>
      AmmatillinenKoulutus.parse({
        ...baseInput,
        osaamisala: { koodiarvo: "1797", nimi: { fi: "X" } },
        ylimaarainen: "ei sallittu",
      }),
    ).toThrow();
  });
});

/**
 * `Tutkinto` ryhmittelee yhden tai useamman {@link Profiili}:n.
 * Osaamisalat ja tutkintonimikkeet ovat profiilitasolla; `Profiili.osaamisalat`
 * on aina läsnä ja tyhjä lista kuvaa profiilia ilman osaamisaloja.
 * `Tutkintonimike.tutkintonimikeArvo` on aina pakollinen ja `osaamisalaKoodi`
 * on nullable (null = kytkös puuttuu).
 */
describe("Tutkinto / Profiili / Tutkintonimike", () => {
  const profiili = (over: Record<string, unknown> = {}) => ({
    id: 1,
    nimi: { fi: "Oletusprofiili" },
    tutkintonimikkeet: [],
    osaamisalat: [],
    ...over,
  });

  it("profiili ilman osaamisaloja: osaamisalat = []", () => {
    const parsed = Tutkinto.parse({
      id: 8505690,
      nimi: { fi: "Liiketoiminnan perustutkinto" },
      voimaantulo: 1533081600000,
      diaarinumero: "OPH-1234-2018",
      totsuId: null,
      profiilit: [
        profiili({
          tutkintonimikkeet: [
            { nimi: { fi: "Merkonomi" }, tutkintonimikeArvo: "10059", osaamisalaKoodi: null },
          ],
        }),
      ],
    });
    expect(parsed.profiilit[0].osaamisalat).toEqual([]);
    expect(parsed.profiilit[0].tutkintonimikkeet[0].tutkintonimikeArvo).toBe("10059");
    expect(parsed.profiilit[0].tutkintonimikkeet[0].osaamisalaKoodi).toBeNull();
    expect(parsed.voimaantulo).toBe(1533081600000);
  });

  it("tutkinto voi sisältää useita profiileja", () => {
    const parsed = Tutkinto.parse({
      id: 8516664,
      nimi: { fi: "Ravintola- ja catering-alan perustutkinto" },
      voimaantulo: null,
      diaarinumero: null,
      totsuId: null,
      profiilit: [
        profiili({
          id: 1,
          nimi: { fi: "Oppilaitos A" },
          osaamisalat: [{ koodiarvo: "1797", nimi: { fi: "Asiakaspalvelun osaamisala" } }],
        }),
        profiili({
          id: 2,
          nimi: { fi: "Oppilaitos B" },
          osaamisalat: [{ koodiarvo: "1798", nimi: { fi: "Ruokapalvelun osaamisala" } }],
        }),
      ],
    });
    expect(parsed.profiilit).toHaveLength(2);
    expect(parsed.profiilit[0].osaamisalat).toHaveLength(1);
    expect(parsed.voimaantulo).toBeNull();
  });

  it("Tutkintonimike: osaamisalaKoodi voi olla null (kytkös tunnetusti puuttuu)", () => {
    const parsed = Tutkinto.parse({
      id: 1,
      nimi: { fi: "X" },
      voimaantulo: null,
      diaarinumero: null,
      totsuId: null,
      profiilit: [
        profiili({
          tutkintonimikkeet: [
            { nimi: { fi: "X" }, tutkintonimikeArvo: "12345", osaamisalaKoodi: null },
          ],
        }),
      ],
    });
    expect(parsed.profiilit[0].tutkintonimikkeet[0].osaamisalaKoodi).toBeNull();
  });

  it("Tutkintonimike: osaamisalaKoodi täytettynä kytkee nimikkeen osaamisalaan", () => {
    const parsed = Tutkinto.parse({
      id: 1,
      nimi: { fi: "X" },
      voimaantulo: null,
      diaarinumero: null,
      totsuId: null,
      profiilit: [
        profiili({
          tutkintonimikkeet: [
            { nimi: { fi: "Alfanikari" }, tutkintonimikeArvo: "20001", osaamisalaKoodi: "5001" },
          ],
          osaamisalat: [{ koodiarvo: "5001", nimi: { fi: "Alfan osaamisala" } }],
        }),
      ],
    });
    expect(parsed.profiilit[0].tutkintonimikkeet[0].osaamisalaKoodi).toBe("5001");
  });

  it("hylkää Tutkinto:n ilman `profiilit`-kenttää (pakollinen kenttä)", () => {
    expect(() =>
      Tutkinto.parse({
        id: 1,
        nimi: { fi: "X" },
        voimaantulo: null,
        diaarinumero: null,
      }),
    ).toThrow();
  });

  it("hylkää Profiili:n ilman `osaamisalat`-kenttää (pakollinen kenttä)", () => {
    expect(() =>
      Tutkinto.parse({
        id: 1,
        nimi: { fi: "X" },
        voimaantulo: null,
        diaarinumero: null,
        totsuId: null,
        profiilit: [{ id: 1, nimi: { fi: "X" }, tutkintonimikkeet: [] }],
      }),
    ).toThrow();
  });

  it("hylkää Tutkintonimike:n ilman `tutkintonimikeArvo`-kenttää (pakollinen kenttä)", () => {
    expect(() =>
      Tutkinto.parse({
        id: 1,
        nimi: { fi: "X" },
        voimaantulo: null,
        diaarinumero: null,
        profiilit: [
          profiili({ tutkintonimikkeet: [{ nimi: { fi: "X" }, osaamisalaKoodi: null }] }),
        ],
      }),
    ).toThrow();
  });

  it("hylkää Tutkinto:n ilman `voimaantulo`-kenttää (pakollinen, voi olla null)", () => {
    expect(() =>
      Tutkinto.parse({
        id: 1,
        nimi: { fi: "X" },
        diaarinumero: null,
        profiilit: [profiili()],
      }),
    ).toThrow();
  });
});
