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
 * ePerusteiden yhteinen tutkinnon osa → OPH-taulukon osa-alueryhmä.
 *
 * Kohdistus tehdään nimellä, koska ePerusteiden tutkinnon osa -tunnisteet
 * vaihtuvat perusteversioittain (`106727` ≠ `400012`) kun taas kolmen
 * YTO-tutkinnon osan nimet ovat pysyneet samoina. Tunnistus on samaa muotoa
 * kuin `eperusteetService`in `ryhmaNimiMatchesTokens`, mutta paikallisena:
 * sääntömoottori ei saa riippua ePerusteiden tiedostoluvusta, jotta se pysyy
 * yksikkötestattavana.
 */

import type { LocalizedString } from "@ostu/models";
import type { YtoOsa } from "./tyypit";

/**
 * Tunnistetokenit järjestyksessä. Ensimmäinen osuma voittaa, joten tokenit
 * eivät saa mennä ryhmien välillä päällekkäin.
 */
const TOKENIT: { ytoOsa: YtoOsa; tokenit: string[] }[] = [
  {
    ytoOsa: "viestinta_ja_vuorovaikutus",
    tokenit: ["viestintä", "vuorovaikutus", "kommunikation", "interaktion", "communication"],
  },
  {
    ytoOsa: "matemaattis_luonnontieteellinen",
    tokenit: ["matemaattis", "luonnontiet", "matematisk", "naturvetenskap", "mathemat", "science"],
  },
  {
    ytoOsa: "yhteiskunta_ja_tyoelama",
    tokenit: [
      "yhteiskunta",
      "työelämä",
      "samhäll",
      "arbetsliv",
      "society",
      "working life",
      "social",
    ],
  },
];

function sisaltaa(nimi: LocalizedString | string | null | undefined, tokenit: string[]): boolean {
  if (!nimi) return false;
  const arvot = typeof nimi === "string" ? [nimi] : [nimi.fi, nimi.sv, nimi.en];
  return arvot.some(
    (arvo) => typeof arvo === "string" && tokenit.some((t) => arvo.toLowerCase().includes(t)),
  );
}

/**
 * Mihin kolmesta YTO-tutkinnon osasta nimi viittaa? `null` = ei tunnistettu.
 *
 * Itse YTO-ryhmän tunnistus (`"Yhteiset tutkinnon osat"`) on
 * `eperusteetService`in `YTO_RYHMA_NIMI_TOKENS`-listassa; tässä kohdistetaan
 * vain ryhmän sisällä olevat kolme tutkinnon osaa.
 */
export function paatteleYtoOsa(nimi: LocalizedString | string | null | undefined): YtoOsa | null {
  for (const { ytoOsa, tokenit } of TOKENIT) {
    if (sisaltaa(nimi, tokenit)) return ytoOsa;
  }
  return null;
}
