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
 * Yhteisten tutkinnon osien sääntöarvioinnin huomautustekstit. Jaettu
 * web-raportin ja PDF:n kesken, jotta molemmissa lukee sanasta sanaan sama
 * asia (PDF on raportin virallinen muoto).
 */

import type { RaporttiYtoTiedot } from "@ostu/models";

/** i18next-kääntäjä siinä muodossa kuin PDF-komponentit sen välittävät. */
export type Kaantaja = (key: string, opt?: Record<string, unknown>) => string;

/**
 * Lähdeopinnot luettavina riveinä, esim.
 * `"Ylioppilastutkinto (valmistunut 2024, OPH-2263-2019)"`. Diaarinumero
 * näytetään vuosiluvun rinnalla, koska se ratkaisee sovelletun OPH-sarakkeen.
 */
export function muotoileYtoLahteet(yto: RaporttiYtoTiedot, t: Kaantaja): string[] {
  return (yto.lahteet ?? []).map((lahde) => {
    const nimi = lahde.nimi?.trim() || t(`raporttiPdf.yto.lahdeTyyppi.${lahde.tyyppi}`);
    const tarkenteet: string[] = [];
    if (lahde.vuosi != null) {
      tarkenteet.push(
        t(lahde.valmistui ? "raporttiPdf.yto.valmistui" : "raporttiPdf.yto.aloitettu", {
          vuosi: lahde.vuosi,
        }),
      );
    }
    if (lahde.diaarinumero) tarkenteet.push(lahde.diaarinumero);
    return tarkenteet.length > 0 ? `${nimi} (${tarkenteet.join(", ")})` : nimi;
  });
}

/** Huomautuksen rivit järjestyksessä; tyhjä lista = ei näytettävää. */
export function muotoileYtoHuomautus(
  yto: RaporttiYtoTiedot | undefined,
  t: Kaantaja,
): { lahdeRivi?: string; tahtiRivi?: string } {
  if (!yto) return {};
  const lahteet = muotoileYtoLahteet(yto, t);
  return {
    ...(lahteet.length > 0
      ? { lahdeRivi: t("raporttiPdf.yto.lahteet", { lahteet: lahteet.join("; ") }) }
      : {}),
    ...(yto.taydennysMerkintoja
      ? { tahtiRivi: `* = ${t("raporttiPdf.yto.taydennysSelite")}` }
      : {}),
  };
}
