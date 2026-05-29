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

import type { OpiskelijaProfiili as OpiskelijaProfiiliSchema } from "@ostu/models";
import type { z } from "zod";

type OpiskelijaProfiiliInput = z.input<typeof OpiskelijaProfiiliSchema>;
export const TEST_PROFILES: Array<{
  id: string;
  label: string;
  profile: OpiskelijaProfiiliInput;
}> = [
  {
    id: "A",
    label: "Parturi-kampaaja valmis + työkokemus",
    profile: {
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: 2017, suoritettuSuomessa: true },
        koulutukset: [
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: "Parturi-kampaaja",
            ammattiTutkinnonAste: "perustutkinto",
            valmistui: true,
            valmistumisvuosi: 2020,
            aloittamisvuosi: 2017,
            lopettamisvuosi: 2020,
            suorituksenOsuus: null,
          },
        ],
      },
      opinnotUlkomailla: { suorittanut: false, opinnot: [] },
      luvatJaKortit: { items: [] },
      tyokokemus: [
        {
          tehtava: "Parturi-kampaaja",
          tyonantaja: "Parturi Hiusmestarit",
          alkuKuukausi: 6,
          alkuVuosi: 2020,
          loppuKuukausi: 4,
          loppuVuosi: 2025,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    },
  },
  {
    id: "B",
    label: "Logistiikka-alan perustutkinto + kuljetusalan työkokemus",
    profile: {
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: 2000, suoritettuSuomessa: true },
        koulutukset: [
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: "Logistiikka",
            ammattiTutkinnonAste: "perustutkinto",
            valmistui: true,
            valmistumisvuosi: 2003,
            aloittamisvuosi: 2000,
            lopettamisvuosi: 2003,
            suorituksenOsuus: null,
          },
        ],
      },
      opinnotUlkomailla: { suorittanut: false, opinnot: [] },
      luvatJaKortit: { items: [] },
      tyokokemus: [
        {
          tehtava: "Pakettiauton kuljettaja",
          tyonantaja: "Kuljetus Pekka & pojat",
          alkuKuukausi: 8,
          alkuVuosi: 2004,
          loppuKuukausi: 9,
          loppuVuosi: 2006,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Maitoauton kuljettaja",
          tyonantaja: "Valion maitoauto",
          alkuKuukausi: 12,
          alkuVuosi: 2006,
          loppuKuukausi: 9,
          loppuVuosi: 2010,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Apumies",
          tyonantaja: "Rakennus Pekka & pojat",
          alkuKuukausi: 11,
          alkuVuosi: 2011,
          loppuKuukausi: 6,
          loppuVuosi: 2012,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Pakettiauton kuljettaja",
          tyonantaja: "Kuljetus Pekka & pojat",
          alkuKuukausi: 6,
          alkuVuosi: 2015,
          loppuKuukausi: 11,
          loppuVuosi: 2020,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Pakettiauton kuljettaja",
          tyonantaja: "Stemma",
          alkuKuukausi: 12,
          alkuVuosi: 2020,
          loppuKuukausi: 6,
          loppuVuosi: 2023,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Ravintolatyöntekijä",
          tyonantaja: "Kylägrilli Oy",
          alkuKuukausi: 9,
          alkuVuosi: 2024,
          loppuKuukausi: 7,
          loppuVuosi: 2025,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    },
  },
  {
    id: "C",
    label: "Lukio keskeneräinen + kesätyö",
    profile: {
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: 2023, suoritettuSuomessa: true },
        koulutukset: [
          {
            tyyppi: "lukio",
            tutkintoTaiPaaine: "",
            valmistui: false,
            valmistumisvuosi: null,
            aloittamisvuosi: 2021,
            lopettamisvuosi: null,
            suorituksenOsuus: "noin_puolet",
          },
        ],
      },
      opinnotUlkomailla: { suorittanut: false, opinnot: [] },
      luvatJaKortit: { items: [{ id: "ensiaputodistus_ea1" }] },
      tyokokemus: [
        {
          tehtava: "Myyjä",
          tyonantaja: "Prisma",
          alkuKuukausi: 6,
          alkuVuosi: 2023,
          loppuKuukausi: 8,
          loppuVuosi: 2023,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    },
  },
  {
    id: "D",
    label: "Ammattitutkinto aloitettu kauan sitten + ravintola-alan kokemus",
    profile: {
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: 1996, suoritettuSuomessa: true },
        koulutukset: [
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: "Kokki",
            ammattiTutkinnonAste: "ammattitutkinto",
            valmistui: false,
            valmistumisvuosi: null,
            aloittamisvuosi: 1996,
            lopettamisvuosi: null,
            suorituksenOsuus: "noin_puolet",
          },
        ],
      },
      opinnotUlkomailla: { suorittanut: false, opinnot: [] },
      luvatJaKortit: { items: [{ id: "hygieniapassi" }, { id: "anniskelupassi" }] },
      tyokokemus: [
        {
          tehtava: "Tarjoilija",
          tyonantaja: "Ravintola Höyry",
          alkuKuukausi: 5,
          alkuVuosi: 1998,
          loppuKuukausi: null,
          loppuVuosi: null,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    },
  },
  {
    id: "E",
    label: "Lukio, Tradenomi (liiketalous), EAT + myyjäkokemus",
    profile: {
      opinnot: {
        perusKoulu: { status: "valmistunut", valmistumisvuosi: 1994, suoritettuSuomessa: true },
        koulutukset: [
          {
            tyyppi: "lukio",
            tutkintoTaiPaaine: "",
            valmistui: true,
            valmistumisvuosi: 1997,
            aloittamisvuosi: 1994,
            lopettamisvuosi: 1997,
            suorituksenOsuus: null,
          },
          {
            tyyppi: "ammattikorkeakoulu",
            tutkintoTaiPaaine: "Tradenomi, liiketalous",
            valmistui: true,
            valmistumisvuosi: 2015,
            aloittamisvuosi: 2011,
            lopettamisvuosi: 2015,
            suorituksenOsuus: null,
          },
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: "Tuotekehitystyön erikoisammattitutkinto",
            ammattiTutkinnonAste: "erikoisammattitutkinto",
            valmistui: true,
            valmistumisvuosi: 2022,
            aloittamisvuosi: 2021,
            lopettamisvuosi: 2022,
            suorituksenOsuus: null,
          },
        ],
      },
      opinnotUlkomailla: { suorittanut: false, opinnot: [] },
      luvatJaKortit: { items: [] },
      tyokokemus: [
        {
          tehtava: "Myyjä",
          tyonantaja: "Stockmann Oy",
          alkuKuukausi: 3,
          alkuVuosi: 2000,
          loppuKuukausi: 12,
          loppuVuosi: 2000,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Myyjä",
          tyonantaja: "Stockmann Oy",
          alkuKuukausi: 2,
          alkuVuosi: 2001,
          loppuKuukausi: 10,
          loppuVuosi: 2002,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Myyjä",
          tyonantaja: "Kolme Kaveria Oy",
          alkuKuukausi: 10,
          alkuVuosi: 2003,
          loppuKuukausi: 11,
          loppuVuosi: 2019,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Pakkaaja",
          tyonantaja: "Atria Oy",
          alkuKuukausi: 12,
          alkuVuosi: 2009,
          loppuKuukausi: 1,
          loppuVuosi: 2019,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    },
  },
  {
    id: "F",
    label: "Kaikki kombinaatiot (testaus)",
    profile: {
      opinnot: {
        perusKoulu: {
          status: "valmistunut",
          valmistumisvuosi: 2010,
          suoritettuSuomessa: false,
        },
        koulutukset: [
          {
            tyyppi: "lukio",
            tutkintoTaiPaaine: "",
            valmistui: true,
            valmistumisvuosi: 2013,
            aloittamisvuosi: null,
            lopettamisvuosi: null,
            suorituksenOsuus: null,
          },
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: "Kassalaskennan ammattitutkinto",
            ammattiTutkinnonAste: "perustutkinto",
            valmistui: false,
            valmistumisvuosi: null,
            aloittamisvuosi: 2023,
            lopettamisvuosi: null,
            suorituksenOsuus: "noin_puolet",
          },
          {
            tyyppi: "ammatillinenKoulutus",
            tutkintoTaiPaaine: "Automyyjän ammattitutkinto",
            ammattiTutkinnonAste: "ammattitutkinto",
            valmistui: true,
            valmistumisvuosi: 2020,
            aloittamisvuosi: null,
            lopettamisvuosi: null,
            suorituksenOsuus: null,
          },
          {
            tyyppi: "ammattikorkeakoulu",
            tutkintoTaiPaaine: "Kirjanpitäjän perustutkinto",
            opintojenTavoite: "tutkinto",
            valmistui: false,
            valmistumisvuosi: null,
            aloittamisvuosi: 2017,
            lopettamisvuosi: 2019,
            suorituksenOsuus: "noin_puolet",
          },
          {
            tyyppi: "ammattikorkeakoulu",
            tutkintoTaiPaaine: "Markkinoinnin perusteet",
            opintojenTavoite: "kurssit",
            valmistui: false,
            valmistumisvuosi: null,
            aloittamisvuosi: 2021,
            lopettamisvuosi: 2021,
            suorituksenOsuus: "alle_puolet",
          },
          {
            tyyppi: "yliopisto",
            tutkintoTaiPaaine: "Rahanpainannan kandidaatti",
            valmistui: false,
            valmistumisvuosi: null,
            aloittamisvuosi: 2015,
            lopettamisvuosi: 2017,
            suorituksenOsuus: "yli_puolet",
          },
          {
            tyyppi: "muu",
            kuvaus: "Valmentava koulutus, markkinointi, suoritettu 2022",
          },
        ],
      },
      opinnotUlkomailla: {
        suorittanut: true,
        opinnot: [
          { tyyppi: "lukioVastaava", kuvaus: "International Baccalaureate, Saksa 2010-2012" },
          { tyyppi: "ammatillinenVastaava", kuvaus: "Kaupan alan koulutus Virossa, 2008-2010" },
          { tyyppi: "ammattikorkeaVastaava", kuvaus: "Vaihto-opinnot TU München, 6kk 2017" },
          { tyyppi: "yliopistoVastaava", kuvaus: "Erasmus-opinnot Sorbonne, Pariisi 2016" },
          { tyyppi: "muu", kuvaus: "Kielikurssi, Espanja 3kk 2019" },
        ],
      },
      luvatJaKortit: {
        items: [
          { id: "anniskelupassi" },
          { id: "ensiaputodistus_ea1" },
          { id: "ensiaputodistus_ea2" },
          { id: "hygieniapassi" },
          { id: "ikarajapassi" },
          { id: "jarjestyksenvalvojakortti" },
          { id: "tulityokortti" },
          { id: "tyoturvallisuuskortti" },
          { id: "muu", kuvaus: "Trukkikortti T1-T5, hankittu 2019" },
        ],
      },
      tyokokemus: [
        {
          tehtava: "Myyjä",
          tyonantaja: "K-Citymarket",
          alkuKuukausi: 6,
          alkuVuosi: 2012,
          loppuKuukausi: 8,
          loppuVuosi: 2012,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Asiakaspalvelija",
          tyonantaja: "Elisa Oyj",
          alkuKuukausi: 1,
          alkuVuosi: 2014,
          loppuKuukausi: 6,
          loppuVuosi: 2016,
          tyoaikamuoto: "osa_aikainen",
        },
        {
          tehtava: "Varastokeikkatyö",
          tyonantaja: "Posti Oy, DHL, Schenker",
          alkuKuukausi: 3,
          alkuVuosi: 2016,
          loppuKuukausi: 11,
          loppuVuosi: 2019,
          isPatkaTyo: true,
          kokonaiskestoKk: 18,
        },
        {
          tehtava: "Toimistosihteeri",
          tyonantaja: "Vakuutusyhtiö Fennia",
          alkuKuukausi: 8,
          alkuVuosi: 2016,
          loppuKuukausi: 12,
          loppuVuosi: 2019,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Varastotyöntekijä",
          tyonantaja: "Posti Oy",
          alkuKuukausi: 1,
          alkuVuosi: 2020,
          loppuKuukausi: 8,
          loppuVuosi: 2021,
          tyoaikamuoto: "kokoaikainen",
        },
        {
          tehtava: "Vuoropäällikkö",
          tyonantaja: "S-Market",
          alkuKuukausi: 9,
          alkuVuosi: 2021,
          loppuKuukausi: null,
          loppuVuosi: null,
          tyoaikamuoto: "kokoaikainen",
        },
      ],
    },
  },
];
export type TestProfile = (typeof TEST_PROFILES)[number];
