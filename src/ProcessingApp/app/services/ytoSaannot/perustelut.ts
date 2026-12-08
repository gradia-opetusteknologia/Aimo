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
 * Osa-aluekohtaiset perustelutekstit raportille.
 *
 * Tekstit ovat valmiiksi kolmikielisiä (fi/sv/en), koska YTO-arviointi on
 * sääntöpohjaista eikä käytä LLM:ää — käännöksiä ei siis voi tuottaa
 * ajonaikaisesti kuten ammatillisten osien analyysiteksteissä.
 */

import type { LocalizedString } from "@ostu/models";

export const PERUSTELU = {
  lukioTaysi: {
    fi: "Lukion pakolliset opinnot vastaavat osa-alueen pakollisia osaamistavoitteita.",
    sv: "De obligatoriska gymnasiestudierna motsvarar delområdets obligatoriska mål för kunnandet.",
    en: "Compulsory upper secondary studies cover the compulsory objectives of this sub-area.",
  },
  /**
   * Käytetään, kun lukion oppimäärä on suoritettu mutta Koski ei palauta
   * moduuli-/kurssitason rivejä, jolloin yksittäistä vaatimusta ei voi laskea.
   */
  lukioTaysiOletus: {
    fi: "Lukion oppimäärä on suoritettu; moduulikohtaisia tietoja ei ole saatavilla, joten pakolliset opinnot oletetaan suoritetuiksi.",
    sv: "Gymnasiets lärokurs är avlagd; uppgifter per modul saknas, så de obligatoriska studierna antas vara avlagda.",
    en: "The upper secondary syllabus is completed; module-level data is unavailable, so compulsory studies are assumed completed.",
  },
  /**
   * OPH edellyttää numeerista arvosanaa (OP2), mutta arvosanatietoa ei ole
   * saatavilla. Ehtoa ei voi olettaa täyttyneeksi, joten tulos jää osittaiseksi.
   */
  lukioArvosanaTuntematon: {
    fi: "Osa-alue edellyttää numeerista arvosanaa lukiosta; arvosanatieto puuttuu, joten se on tarkistettava todistuksesta.",
    sv: "Delområdet förutsätter ett numeriskt vitsord från gymnasiet; vitsordsuppgiften saknas och ska kontrolleras i betyget.",
    en: "This sub-area requires a numeric grade from upper secondary school; the grade is unavailable and must be checked from the certificate.",
  },
  /**
   * Vaaditut opinnot on suoritettu kokonaan, mutta arviointi on annettu
   * ilman numeroa (esim. `S`). Erotettu {@link lukioOsittain}sta, koska
   * "osa tavoitteista täyttyy" ohjaisi opettajan etsimään sisällöllistä
   * aukkoa, jollaista ei ole — kyse on vain arvosanan muodosta.
   */
  lukioArvosanaEiNumeerinen: {
    fi: "Vaaditut lukio-opinnot on suoritettu, mutta osa-alue edellyttää numeerista arvosanaa eikä suoritusta ole arvioitu numerolla.",
    sv: "De gymnasiestudier som krävs är avlagda, men delområdet förutsätter ett numeriskt vitsord och prestationen har inte bedömts med siffra.",
    en: "The required upper secondary studies are completed, but this sub-area requires a numeric grade and the performance was not graded numerically.",
  },
  lukioOsittain: {
    fi: "Lukio-opinnoista täyttyy osa osa-alueen pakollisista osaamistavoitteista.",
    sv: "Gymnasiestudierna täcker en del av delområdets obligatoriska mål för kunnandet.",
    en: "Upper secondary studies cover part of the compulsory objectives of this sub-area.",
  },
  lukioEiRiita: {
    fi: "Lukio-opinnoista ei löydy osa-alueen edellyttämiä pakollisia opintoja.",
    sv: "I gymnasiestudierna finns inte de obligatoriska studier som delområdet förutsätter.",
    en: "The upper secondary studies do not include the compulsory studies this sub-area requires.",
  },
  lukioEiVastaavuutta: {
    fi: "Lukion pakollisissa opinnoissa ei ole vastaavuutta tähän osa-alueeseen.",
    sv: "De obligatoriska gymnasiestudierna har ingen motsvarighet till detta delområde.",
    en: "Compulsory upper secondary studies have no equivalence to this sub-area.",
  },
  ptTaysi: {
    fi: "Aiemmin suoritettu osa-alue vastaa sisällöllisesti kohdetutkinnon osa-aluetta.",
    sv: "Det tidigare avlagda delområdet motsvarar innehållsmässigt delområdet i målexamen.",
    en: "The previously completed sub-area corresponds in content to the target qualification.",
  },
  ptTaydennys: {
    fi: "Aiemmin suoritettu osa-alue vastaa pääosin, mutta osa osaamistavoitteista jää täydennettäväksi.",
    sv: "Det tidigare avlagda delområdet motsvarar i huvudsak, men en del av målen för kunnandet återstår att komplettera.",
    en: "The previously completed sub-area mostly corresponds, but some objectives remain to be completed.",
  },
  ptOsittain: {
    fi: "Aiemmin suoritetusta osa-alueesta on kertynyt vain osa vaadituista osaamispisteistä.",
    sv: "Av det tidigare avlagda delområdet har endast en del av de kompetenspoäng som krävs samlats.",
    en: "Only part of the required competence points has accrued from the earlier sub-area.",
  },
  ptEiSuorituksia: {
    fi: "Aiemmasta perustutkinnosta ei löydy tätä osa-aluetta.",
    sv: "Detta delområde finns inte i den tidigare grundexamen.",
    en: "This sub-area is not present in the earlier vocational qualification.",
  },
  ptEiVastaavuutta: {
    fi: "Aiemman perustutkinnon osa-alueissa ei ole vastaavuutta tähän osa-alueeseen.",
    sv: "Delområdena i den tidigare grundexamen har ingen motsvarighet till detta delområde.",
    en: "The earlier qualification's sub-areas have no equivalence to this sub-area.",
  },
} as const satisfies Record<string, LocalizedString>;

/** Liittää perusteluun lähteen tunnisteen, esim. `" (OPH-2263-2019)"`. */
export function lisaaLahde(teksti: LocalizedString, diaarinumero?: string | null): LocalizedString {
  if (!diaarinumero) return { ...teksti };
  const liite = ` (${diaarinumero})`;
  return {
    fi: teksti.fi ? teksti.fi + liite : undefined,
    sv: teksti.sv ? teksti.sv + liite : undefined,
    en: teksti.en ? teksti.en + liite : undefined,
  };
}
