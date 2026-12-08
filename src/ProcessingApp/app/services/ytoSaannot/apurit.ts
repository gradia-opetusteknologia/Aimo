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

/** YTO-sääntömoottorin jaetut apufunktiot. */

import type { OsaamisTaso, YtoSuoritusRivi } from "@ostu/models";

/**
 * Liukulukujen vertailuvara. Laajuudet ovat Koskessa desimaalilukuja
 * (`4.0`, `1.5`), joten summa voi jäädä hiuksenhienosti vaatimuksen alle.
 */
const EPSILON = 1e-6;

/**
 * Suoritettu = hyväksytty arviointi tai hyväksiluku. `hyvaksytty` on
 * `undefined`, kun suoritusta ei ole vielä arvioitu (kesken oleva opinto), ja
 * `false`, kun arviointi on hylätty. Kumpikaan ei kelpaa osaamisen
 * tunnistamiseen.
 */
export function onSuoritettu(rivi: YtoSuoritusRivi): boolean {
  return rivi.hyvaksytty === true;
}

/** Onko arvosana numeerinen (OPH: OP2:n tunnustaminen edellyttää numeroa)? */
export function onNumeerinenArvosana(rivi: YtoSuoritusRivi): boolean {
  const arvosana = rivi.arvosana;
  if (typeof arvosana !== "string") return false;
  return /^\d+([.,]\d+)?$/.test(arvosana.trim());
}

/** Kertymän suhde vaatimukseen välillä 0–1. Vaatimus ≤ 0 tulkitaan täytetyksi. */
export function osuus(kertyma: number, vaadittu: number): number {
  if (vaadittu <= 0) return kertyma > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, kertyma / vaadittu));
}

export function onTaysi(kertyma: number, vaadittu: number): boolean {
  if (vaadittu <= 0) return kertyma > 0;
  return kertyma + EPSILON >= vaadittu;
}

/**
 * Kertymä palloiksi (11.8.2026 linjaus):
 *   täysi → 2 palloa · osittainen → 1 pallo · ei mitään → 0.
 */
export function tasoOsuudesta(tulosOsuus: number, taysi: boolean): OsaamisTaso {
  if (taysi) return "osaamista";
  return tulosOsuus > 0 ? "jonkin_verran_osaamista" : "ei_tunnistettu";
}

/** Osaamistasojen järjestys, kun useasta lähteestä valitaan paras tulos. */
export function tasonPaino(taso: OsaamisTaso): number {
  switch (taso) {
    case "osaamista":
      return 2;
    case "jonkin_verran_osaamista":
      return 1;
    default:
      return 0;
  }
}

/**
 * Täsmääkö koodi sääntötaulukon hakuehtoon? Loppu-`*` on etuliitehaku, jota
 * tarvitaan äidinkielen kielikohtaisiin variantteihin (`VVAI`, `VVAI22`,
 * `VVAI23`, …).
 */
export function koodiTasmaa(koodi: string | null | undefined, ehto: string): boolean {
  if (!koodi) return false;
  return ehto.endsWith("*") ? koodi.startsWith(ehto.slice(0, -1)) : koodi === ehto;
}
