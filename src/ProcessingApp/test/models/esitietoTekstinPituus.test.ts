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

import { MAX_ESITIETO_TEKSTIN_PITUUS, OpiskelijaProfiili } from "@ostu/models";
import { describe, expect, it } from "vitest";

/**
 * Esitietolomakkeen vapaatekstikenttien pituusraja palvelimella. Profiili
 * kulkee kielimallikehotteisiin ja raporttiin, joten käyttöliittymän
 * `maxLength` ei yksin riitä.
 */

type Polku = (string | number)[];

function teeProfiili(teksti: string) {
  return {
    opinnot: {
      perusKoulu: { status: "valmistunut", valmistumisvuosi: 2015, suoritettuSuomessa: true },
      koulutukset: [
        {
          tyyppi: "ammatillinenKoulutus",
          tutkintoTaiPaaine: teksti,
          ammattiTutkinnonAste: "perustutkinto",
          valmistui: true,
          valmistumisvuosi: 2018,
          aloittamisvuosi: 2015,
          lopettamisvuosi: 2018,
        },
        {
          tyyppi: "lukio",
          tutkintoTaiPaaine: teksti,
          valmistui: true,
          valmistumisvuosi: 2018,
          aloittamisvuosi: 2015,
          lopettamisvuosi: 2018,
        },
        {
          tyyppi: "ammattikorkeakoulu",
          tutkintoTaiPaaine: teksti,
          valmistui: true,
          valmistumisvuosi: 2022,
          aloittamisvuosi: 2018,
          lopettamisvuosi: 2022,
        },
        {
          tyyppi: "yliopisto",
          tutkintoTaiPaaine: teksti,
          valmistui: true,
          valmistumisvuosi: 2022,
          aloittamisvuosi: 2018,
          lopettamisvuosi: 2022,
        },
        { tyyppi: "muu", kuvaus: teksti },
      ],
    },
    opinnotUlkomailla: { suorittanut: true, opinnot: [{ tyyppi: "muu", kuvaus: teksti }] },
    luvatJaKortit: { items: [{ id: "muu", kuvaus: teksti }] },
    tyokokemus: [
      {
        tehtava: teksti,
        tyonantaja: teksti,
        alkuKuukausi: 1,
        alkuVuosi: 2020,
        loppuKuukausi: 12,
        loppuVuosi: 2021,
        tyoaikamuoto: "kokoaikainen",
      },
    ],
  };
}

function asetaPolkuun(kohde: unknown, polku: Polku, arvo: unknown): void {
  let nykyinen = kohde as Record<string | number, unknown>;
  for (const osa of polku.slice(0, -1)) {
    nykyinen = nykyinen[osa] as Record<string | number, unknown>;
  }
  nykyinen[polku[polku.length - 1] as string | number] = arvo;
}

const KENTAT: Polku[] = [
  ["opinnot", "koulutukset", 0, "tutkintoTaiPaaine"],
  ["opinnot", "koulutukset", 1, "tutkintoTaiPaaine"],
  ["opinnot", "koulutukset", 2, "tutkintoTaiPaaine"],
  ["opinnot", "koulutukset", 3, "tutkintoTaiPaaine"],
  ["opinnot", "koulutukset", 4, "kuvaus"],
  ["opinnotUlkomailla", "opinnot", 0, "kuvaus"],
  ["luvatJaKortit", "items", 0, "kuvaus"],
  ["tyokokemus", 0, "tehtava"],
  ["tyokokemus", 0, "tyonantaja"],
];

describe("esitietolomakkeen vapaatekstikenttien pituusraja", () => {
  it("hyväksyy kaikki kentät täsmälleen enimmäispituisina", () => {
    const tulos = OpiskelijaProfiili.safeParse(
      teeProfiili("a".repeat(MAX_ESITIETO_TEKSTIN_PITUUS)),
    );
    expect(tulos.success).toBe(true);
  });

  it.each(
    KENTAT.map((polku) => [polku.join("."), polku] as const),
  )("hylkää liian pitkän kentän %s", (_nimi, polku) => {
    const profiili = teeProfiili("lyhyt");
    asetaPolkuun(profiili, polku, "a".repeat(MAX_ESITIETO_TEKSTIN_PITUUS + 1));

    const tulos = OpiskelijaProfiili.safeParse(profiili);

    expect(tulos.success).toBe(false);
    // Koulutusrivit ovat unionia, jonka virhe voi osoittaa riviin eikä kenttään.
    const virhepolku = tulos.error?.issues[0]?.path ?? [];
    expect(virhepolku.length).toBeGreaterThanOrEqual(3);
    expect(polku.slice(0, virhepolku.length)).toEqual(virhepolku);
  });
});
