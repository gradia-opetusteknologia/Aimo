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
 * Piilotettujen (tombstone) keskusteluviestien suodatus.
 *
 * Kun käyttäjän viesti luokitellaan `kayttajan_viesti_hylatty`:ksi (esim. se
 * sisältää terveys- tai muita arkaluonteisia henkilötietoja, laitonta sisältöä
 * tai täysin asiaankuulumatonta tekstiä), viestin `id` lisätään tilan
 * `hiddenMessageIds`-listaan (ks. `nodes/analysoiVastaus.ts` ja
 * `nodes/muodostaKysymys.ts`). Tällaiset viestit on poistettava kaikkialta, missä
 * historiaa luetaan eteenpäin:
 *   - tallennettava `istunnon_tila.historia` (muodostaKysymys),
 *   - raportin syöte (nodes/raportti.ts),
 *   - jatko-/paluuhistoria-API (routes/api/internal/haastatteluHistoria.ts),
 *   - LLM:lle välitetty konteksti.
 *
 * Yhteinen apuri varmistaa, että suodatuslogiikka on identtinen kaikkialla eikä
 * pääse vahingossa eriytymään (yksityisyyskriittinen invariantti). Suodatus
 * tehdään viestin `id`:n perusteella (ei indeksin), ja id vertaillaan
 * merkkijonona, jotta numero/merkkijono-id:t täsmäävät.
 */

/** Rakentaa piilotettujen id:iden joukon (merkkijonoina) mistä tahansa syötteestä. */
export function piilotetutIdt(hiddenMessageIds: unknown): Set<string> {
  if (!Array.isArray(hiddenMessageIds)) return new Set<string>();
  return new Set<string>(hiddenMessageIds.map((x) => String(x)));
}

/**
 * Palauttaa historian, josta on poistettu kaikki piilotetut viestit. `hidden` voi
 * olla valmis `Set` (esim. kun kutsuja on lisännyt siihen vielä id:itä) tai raaka
 * `hiddenMessageIds`-arvo (taulukko tai puuttuva). Viesti poistetaan, jos sen
 * `id` (merkkijonona) on piilotettujen joukossa.
 */
export function suodataPiilotetut<T extends { id?: unknown }>(
  historia: readonly T[],
  hidden: ReadonlySet<string> | unknown,
): T[] {
  if (!Array.isArray(historia)) return [];
  const idt = hidden instanceof Set ? (hidden as ReadonlySet<string>) : piilotetutIdt(hidden);
  if (idt.size === 0) return [...historia];
  return historia.filter((m) => !idt.has(String((m as { id?: unknown })?.id ?? "")));
}
