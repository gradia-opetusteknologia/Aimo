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
 * Kohdetutkinnon YTO-osa-alueluettelot raportin rivejä varten.
 *
 * Osa-alueet tulevat sääntödatasta eivätkä ePerusteista, koska
 * `eperusteetTrim.trimOsa` karsii `osaAlueet`-rakenteen pois jo tietokantaan
 * tallennettaessa. Nimet ja laajuudet ovat kuitenkin OPH:n määräämiä ja samat
 * kaikissa perustutkinnoissa, joten ne voidaan luetteloida tässä. Suomen- ja
 * englanninkieliset nimet on otettu ePerusteiden `ammatillisenoppiaineet`-
 * osa-alueista; ruotsi täydennetty siltä osin kuin ePerusteista puuttuu.
 */

import type { KohdeKausi, KohdeOsaAlue } from "../tyypit";

/** 1.8.2026 alkaen voimaan tulevien perusteiden YTO-osa-alueet (OPH liite 1 / 3 kohdesarake). */
const KOHDE_2026: KohdeOsaAlue[] = [
  {
    id: "VV_AI",
    ytoOsa: "viestinta_ja_vuorovaikutus",
    osp: 4,
    nimi: {
      fi: "Viestintä ja vuorovaikutus äidinkielellä",
      sv: "Kommunikation och interaktion på modersmålet",
      en: "Communication and interaction in mother tongue",
    },
  },
  {
    id: "VV_RU",
    ytoOsa: "viestinta_ja_vuorovaikutus",
    osp: 1,
    nimi: {
      fi: "Viestintä ja vuorovaikutus toisella kotimaisella kielellä, ruotsi",
      sv: "Kommunikation och interaktion på det andra inhemska språket, svenska",
      en: "Communication and interaction in the second national language, Swedish",
    },
  },
  {
    id: "VV_VK",
    ytoOsa: "viestinta_ja_vuorovaikutus",
    osp: 3,
    nimi: {
      fi: "Viestintä ja vuorovaikutus vieraalla kielellä",
      sv: "Kommunikation och interaktion på ett främmande språk",
      en: "Communication and interaction in a foreign language",
    },
  },
  {
    id: "VV_DIGI",
    ytoOsa: "viestinta_ja_vuorovaikutus",
    osp: 2,
    nimi: {
      fi: "Toiminta digitaalisessa ympäristössä",
      sv: "Verksamhet i den digitala miljön",
      en: "Operating in a digital environment",
    },
  },
  {
    id: "VV_TAIDE",
    ytoOsa: "viestinta_ja_vuorovaikutus",
    osp: 1,
    nimi: {
      fi: "Taide ja luova ilmaisu",
      sv: "Konst och kreativt uttryck",
      en: "Art and creative expression",
    },
  },
  {
    id: "ML_MA",
    ytoOsa: "matemaattis_luonnontieteellinen",
    osp: 4,
    nimi: {
      fi: "Matematiikka ja matematiikan soveltaminen",
      sv: "Matematik och tillämpad matematik",
      en: "Mathematics and application of mathematics",
    },
  },
  {
    id: "ML_FYKE",
    ytoOsa: "matemaattis_luonnontieteellinen",
    osp: 2,
    nimi: {
      fi: "Fysikaaliset ja kemialliset ilmiöt ja niiden soveltaminen",
      sv: "Fysikaliska och kemiska fenomen och tillämpning av dem",
      en: "Physical and chemical phenomena and their application",
    },
  },
  {
    id: "YT_YK",
    ytoOsa: "yhteiskunta_ja_tyoelama",
    osp: 2,
    nimi: {
      fi: "Yhteiskunnassa ja kansalaisena toimiminen",
      sv: "Att verka i samhället och som medborgare",
      en: "Operating as a member of society and a citizen",
    },
  },
  {
    id: "YT_TT",
    ytoOsa: "yhteiskunta_ja_tyoelama",
    osp: 2,
    nimi: {
      fi: "Työelämässä toimiminen",
      sv: "Att verka i arbetslivet",
      en: "Operating in the world of work",
    },
  },
  {
    id: "YT_OU",
    ytoOsa: "yhteiskunta_ja_tyoelama",
    osp: 1,
    nimi: {
      fi: "Opiskelu- ja urasuunnitteluvalmiudet",
      sv: "Färdigheter i studie- och karriärplanering",
      en: "Study and career planning",
    },
  },
  {
    id: "YT_YY",
    ytoOsa: "yhteiskunta_ja_tyoelama",
    osp: 1,
    nimi: {
      fi: "Yrittäjyys ja yrittäjämäinen toiminta",
      sv: "Företagsamhet och företagarinriktad verksamhet",
      en: "Entrepreneurship and entrepreneurial activities",
    },
  },
  {
    id: "YT_TH",
    ytoOsa: "yhteiskunta_ja_tyoelama",
    osp: 2,
    nimi: {
      fi: "Liikunta ja terveystieto sekä työkyvyn ja hyvinvoinnin edistäminen",
      sv: "Motion och hälsokunskap samt främjande av arbetsförmåga och välbefinnande",
      en: "Physical and health education and promotion of ability to work and wellbeing",
    },
  },
  {
    id: "YT_KK",
    ytoOsa: "yhteiskunta_ja_tyoelama",
    osp: 1,
    nimi: {
      fi: "Kestävän kehityksen edistäminen",
      sv: "Främjande av hållbar utveckling",
      en: "Promoting sustainable development",
    },
  },
];

/**
 * 1.8.2018–31.7.2026 voimassa olleiden perusteiden YTO-osa-alueet
 * (OPH liite 2 / 4 kohdesarake). Ero 2026-rakenteeseen on ainoastaan
 * `YT_TH`-osa-alueen nimessä; laajuudet ja jaottelu ovat samat.
 */
const KOHDE_2018: KohdeOsaAlue[] = KOHDE_2026.map((oa) =>
  oa.id === "YT_TH"
    ? {
        ...oa,
        nimi: {
          fi: "Työkyvyn ja hyvinvoinnin ylläpitäminen",
          sv: "Upprätthållande av arbetsförmågan och välbefinnandet",
          en: "Maintaining ability to work and wellbeing at work",
        },
      }
    : oa,
);

export function kohdeOsaAlueet(kausi: KohdeKausi): KohdeOsaAlue[] {
  return kausi === "2026" ? KOHDE_2026 : KOHDE_2018;
}
