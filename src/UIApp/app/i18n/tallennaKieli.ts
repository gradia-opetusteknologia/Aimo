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

import type { Kieli } from "@ostu/models";
import { logger } from "@ostu/utils";
import { invokeServerFn } from "~/api/fetchUtils";
import { setLocaleFn } from "~/api/serverFns/locale";

/** Kumpi `aimo_users`-sarake valinta päivittää. */
export type KieliKohde = "ui" | "kysely";

/**
 * Persistoi kielivalinnan käyttäjän profiiliin ja **lokittaa epäonnistumisen**.
 *
 * Tallennus on best-effort: kieli on jo vaihdettu selaimessa, eikä verkkokutsu
 * saa estää UI:n päivittymistä. Epäonnistuminen ei silti saa jäädä täysin
 * näkymättömäksi — jos valinta ei päädy kantaan, se katoaa seuraavassa
 * sivulatauksessa (juuri tästä syntyy "valitsin ruotsin, mutta kysely tarjoaa
 * suomea" -oire).
 *
 * @returns `true`, kun valinta tallentui kantaan.
 */
export async function tallennaKieli(lng: Kieli, kohde: KieliKohde = "ui"): Promise<boolean> {
  try {
    const res = await invokeServerFn(setLocaleFn, { data: { lng, kohde } });
    if (!res.ok) {
      const virhe = await res
        .json()
        .then((body: { error?: string }) => body?.error)
        .catch(() => undefined);
      logger.warn(
        `tallennaKieli: kielivalinnan (${kohde}=${lng}) tallennus epäonnistui: ` +
          `${res.status}${virhe ? ` – ${virhe}` : ""}`,
      );
      return false;
    }
    return true;
  } catch (e) {
    logger.warn(
      `tallennaKieli: kielivalinnan (${kohde}=${lng}) tallennus epäonnistui:`,
      (e as Error)?.message,
    );
    return false;
  }
}
