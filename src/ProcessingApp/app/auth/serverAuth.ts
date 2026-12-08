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

import { logger } from "@ostu/utils";
import { getThreadOwner } from "../services/istunnotService";
import { resolveAimoUser } from "../services/usersService";

export type RequestUser = {
  aimoUserId: string;
  entraOid: string;
  entraUpn: string | null;
};

/**
 * Lukee UIApp:n välittämät Entra-otsakkeet (`x-entra-oid`, `x-entra-upn`) ja
 * resolvoi niistä `AimoUserId`:n; resolvointi tehdään vain täällä ProcessingAppissa.
 * Palauttaa `null`, jos `EntraOid` puuttuu (pyyntö hylätään).
 */
export async function resolveRequestUser(request: Request): Promise<RequestUser | null> {
  const entraOid = request.headers.get("x-entra-oid")?.trim();
  if (!entraOid) return null;
  const entraUpn = request.headers.get("x-entra-upn")?.trim() || null;
  const aimoUserId = await resolveAimoUser(entraOid, entraUpn);
  return { aimoUserId, entraOid, entraUpn };
}

/** Vakiomuotoinen 401-vastaus käyttäjäkohtaisille rajapinnoille. */
export function unauthorizedResponse(): Response {
  return new Response(JSON.stringify({ error: "Unauthorized: EntraOid puuttuu" }), {
    status: 401,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** Vakiomuotoinen 403-vastaus, kun käyttäjä ei omista pyydettyä resurssia. */
export function forbiddenResponse(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * 404-vastaus säikeelle, jota ei ole sidottu yhteenkään istuntoon. Sama
 * vastaus kuin reittien omalla "Unknown thread_id" -tarkistuksella, jottei
 * vastauksesta voi päätellä, onko säie olemassa.
 */
function threadNotFoundResponse(): Response {
  return new Response(JSON.stringify({ error: "Unknown thread_id" }), {
    status: 404,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export type ThreadAccess = { ok: true; user: RequestUser } | { ok: false; response: Response };

/**
 * Varmista että pyynnön tekijä omistaa LangGraph-säikeen (`thread_id`)
 * ennen kuin sitä luetaan tai ajetaan (IDOR-suoja).
 *
 * - Jos identiteetti puuttuu → 401.
 * - Jos säikeellä on omistaja eikä se täsmää kutsujaan → 403.
 * - Jos säiettä ei ole sidottu yhteenkään istuntoon → 404. Säie sidotaan
 *   aloittajan istuntoon jo `aloitaHaastattelu`-reitillä, ja irrotettaessa
 *   (raportti valmis, istunto poistettu tai nollattu) sen välitila poistetaan
 *   (`poistaSaie`). Omistajaton säie on siis jäänne, jonka omistajuutta ei
 *   voida varmistaa.
 */
export async function authorizeThreadAccess(
  request: Request,
  threadId: string,
): Promise<ThreadAccess> {
  const user = await resolveRequestUser(request);
  if (!user) return { ok: false, response: unauthorizedResponse() };
  const owner = await getThreadOwner(threadId);
  if (!owner) return { ok: false, response: threadNotFoundResponse() };
  if (owner !== user.aimoUserId) {
    logger.warn("authorizeThreadAccess: omistajuusristiriita säikeellä", `thread_id=${threadId}`);
    return { ok: false, response: forbiddenResponse() };
  }
  return { ok: true, user };
}
