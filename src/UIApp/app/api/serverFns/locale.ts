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

import { Kieli } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { processingAppFetch } from "~/api/fetchUtils";
import { entraHeaders } from "~/auth/serverAuth";
import { userFnMiddleware } from "~/auth/serverFnAuth";

type SetLocaleInput = { lng?: unknown; kohde?: unknown };

/** Kumpaan sarakkeeseen valinta kirjoitetaan (ks. `persistKieli`). */
type Kohde = "ui" | "kysely";

/** Persistoinnin lopputulos, jotta hiljainen epäonnistuminen ei jää piiloon. */
type PersistTulos = { ok: true } | { ok: false; syy: string };

/**
 * Persistoi kielivalinnan käyttäjän profiiliin (`aimo_users`). `kohde` valitsee
 * kumpi **erillinen** sarake päivitetään:
 *  - `"ui"` → `ui_kieli` (käyttöliittymän kieli, SSR-oletus).
 *  - `"kysely"` → `kysely_kieli` (kyselyn/raportin oletuskieli).
 *
 * Sarakkeita ei koskaan kirjoiteta yhtä aikaa: valinnat ovat erillisiä, eikä
 * kyselyn kielen valinta vaikuta käyttöliittymän kieleen.
 */
async function persistKieli(request: Request, value: Kieli, kohde: Kohde): Promise<PersistTulos> {
  const headers = entraHeaders(request);
  if (!headers["x-entra-oid"]) {
    return { ok: false, syy: "EntraOid puuttuu, käyttäjäkohtaista tallennusta ei voi tehdä" };
  }
  const body = kohde === "kysely" ? { kyselyKieli: value } : { uiKieli: value };
  const res = await processingAppFetch("/api/internal/kayttaja/oma", {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return { ok: false, syy: `ProcessingApp vastasi ${res.status}` };
  return { ok: true };
}

/**
 * Tallenna käyttäjän kielivalinta. Validoi kielen ja persistoi sen oikeaan
 * sarakkeeseen `kohde`:n mukaan.
 *
 * Epäonnistunut persistointi palautetaan kutsujalle statuksella 500 (ei 401,
 * joka ohjaisi kirjautumiseen): valinta on jo vaihdettu selaimessa, mutta jos
 * se ei päädy kantaan, se katoaa seuraavassa sivulatauksessa. Aiemmin virhe jäi
 * pelkäksi palvelinlokiriviksi, joten kutsupaikka ei voinut edes lokittaa sitä.
 */
export const setLocaleFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((input: SetLocaleInput) => input)
  .handler(async ({ data }) => {
    const request = getRequest();
    try {
      const value = typeof data?.lng === "string" ? data.lng : "";
      const parsed = Kieli.safeParse(value);
      if (!parsed.success) {
        logger.warn("setLocaleFn: invalid language", value);
        return new Response(JSON.stringify({ error: "Invalid language" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      const kohdeValue: Kohde = data?.kohde === "kysely" ? "kysely" : "ui";
      let tulos: PersistTulos;
      try {
        tulos = await persistKieli(request, parsed.data, kohdeValue);
      } catch (persistError) {
        tulos = { ok: false, syy: (persistError as Error)?.message || "tuntematon virhe" };
      }
      if (!tulos.ok) {
        logger.warn(`setLocaleFn: kielen persistointi (${kohdeValue}) epäonnistui: ${tulos.syy}`);
        return new Response(
          JSON.stringify({ ok: false, error: tulos.syy, lng: value, kohde: kohdeValue }),
          { status: 500, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true, lng: value, kohde: kohdeValue }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (error: unknown) {
      logger.error("setLocaleFn failed:", (error as Error)?.message, error);
      return new Response(
        JSON.stringify({ error: (error as Error)?.message || "Kielen asetus epäonnistui" }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }
  });
