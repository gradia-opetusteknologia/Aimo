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

import { z } from "zod";

export const Kieli = z.enum(["fi", "sv", "en"]);
export type Kieli = z.infer<typeof Kieli>;

/**
 * `LocalizedString` kapseloi yhden tekstikentän monikielisen sisällön.
 *
 * Kaikki kielikoodikohtaiset arvot ovat valinnaisia, jotta ePerusteet-rajapinnan
 * puutteelliset käännökset eivät kaada validointia; puuttuva kieli korvataan
 * lukuvaiheessa fallback-kielellä.
 *
 * Lue lokalisoitu arvo apufunktiolla {@link resolveLocalizedString}.
 */
export const LocalizedString = z.object({
  fi: z.string().optional(),
  sv: z.string().optional(),
  en: z.string().optional(),
});
export type LocalizedString = z.infer<typeof LocalizedString>;

/**
 * Lue `LocalizedString`-objektista paras saatavilla oleva merkkijono
 * fallback-järjestyksessä:
 *
 *   pyydetty kieli → fallback-kieli (raportin alkuperäinen kieli) → fi → sv → en → ""
 *
 * Apufunktio palauttaa aina merkkijonon: jos objektia ei ole tai mikään kielistä
 * ei tuota arvoa, palautetaan tyhjä merkkijono. Kutsuja voi käyttää
 * {@link resolveLocalizedStringWithMeta}-versiota saadakseen tiedon siitä,
 * mitä kieltä lopulta käytettiin (esim. fallback-lokitusta varten).
 *
 * Tyhjä tai pelkkää tyhjämerkkiä sisältävä kielikohtainen arvo tulkitaan
 * puuttuvaksi, jotta käännöstä vailla oleva kenttä ei jää tyhjäksi vaan
 * putoaa fallback-ketjussa seuraavaan kieleen.
 *
 * @param value Lokalisoitu sisältö tai `undefined`/`null`
 * @param requestedLang Pyydetty kieli (esim. käyttäjän valinta PDF:lle)
 * @param fallbackLang Toissijainen kieli, jos pyydettyä ei ole (oletus `"fi"`,
 *                    käytännössä raportin alkuperäinen kieli)
 * @returns Lokalisoitu merkkijono fallback-järjestyksen mukaisesti
 */
export function resolveLocalizedString(
  value: LocalizedString | undefined | null,
  requestedLang: Kieli,
  fallbackLang: Kieli = "fi",
): string {
  return resolveLocalizedStringWithMeta(value, requestedLang, fallbackLang).value;
}

/**
 * Käytetystä kielestä riippuva resolvoinnin lopputulos.
 */
export interface LocalizedResolution {
  /** Lokalisoitu merkkijono (tyhjä jos mitään ei löytynyt). */
  value: string;
  /**
   * Kielikoodi, jonka arvosta `value` luettiin. `null` tarkoittaa, että mitään
   * kielikohtaista arvoa ei löytynyt — tällöin `value` on aina tyhjä merkkijono.
   */
  usedLang: Kieli | null;
  /**
   * `true` jos arvo luettiin muulta kieleltä kuin pyydetyltä. Hyödyllinen
   * fallback-lokitukseen.
   */
  fallback: boolean;
}

/**
 * Sama kuin {@link resolveLocalizedString} mutta palauttaa myös metatiedot
 * siitä, mistä kielestä arvo todellisuudessa luettiin. Tämä on tarkoitettu
 * lokitusta varten silloin, kun pyydetylle kielelle joudutaan käyttämään
 * fallbackiä.
 *
 * Tyhjä tai pelkkää tyhjämerkkiä sisältävä arvo ohitetaan kuten puuttuva.
 */
export function resolveLocalizedStringWithMeta(
  value: LocalizedString | undefined | null,
  requestedLang: Kieli,
  fallbackLang: Kieli = "fi",
): LocalizedResolution {
  if (!value) {
    return { value: "", usedLang: null, fallback: false };
  }
  const orderedLangs: Kieli[] = [requestedLang, fallbackLang, "fi", "sv", "en"];
  for (const lang of orderedLangs) {
    const v = value[lang];
    if (typeof v === "string" && v.trim() !== "") {
      return {
        value: v,
        usedLang: lang,
        fallback: lang !== requestedLang,
      };
    }
  }
  return { value: "", usedLang: null, fallback: false };
}
