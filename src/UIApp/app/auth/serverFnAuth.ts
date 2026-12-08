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
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { hasAppAccess, isAdmin, logAuthDecision } from "~/auth/authUtils";
import { type EntraIdentity, getEntraIdentity } from "~/auth/serverAuth";
import { onPurettavaServerFnPyynto } from "../../server/serverFnDescriptor";

const JSON_NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/** Startin virheet, joissa vika on kutsussa eikä palvelimessa. */
const TUNTEMATON_SERVER_FN = /^Server function (info not found|not accessible from client)/;

/** 400-vastaus (kutsua ei voi purkaa). Ei kerro syytä. */
function badRequestResponse(): Response {
  return new Response(JSON.stringify({ error: "Bad Request" }), {
    status: 400,
    headers: JSON_NO_STORE,
  });
}

/** Geneerinen 500-vastaus ilman Startin virheviestiä. */
function internalErrorResponse(): Response {
  return new Response(JSON.stringify({ error: "Internal Server Error" }), {
    status: 500,
    headers: JSON_NO_STORE,
  });
}

/** 401-vastaus (ei tunnistautunut). Selain ohjataan kirjautumaan `invokeServerFn`:ssä. */
function unauthorizedResponse(): Response {
  return new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: JSON_NO_STORE,
  });
}

/** 403-vastaus (tunnistautunut, mutta ei tarvittavaa roolia). */
function forbiddenResponse(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: JSON_NO_STORE,
  });
}

/**
 * Palauttaa Entra-identiteetin tai heittää `Response`-olion, jos käyttäjällä ei
 * ole oikeutta käyttää palvelua. Tarkoitettu server-funktioiden middlewaren
 * (sekä handlerien) käyttöön.
 * - 401, jos `EntraOid` puuttuu (ei tunnistautunut).
 * - 403, jos tunnistautuneella ei ole `User`- eikä `Admin`-roolia.
 *
 * Heitetty `Response` palautuu clientille raakana (TanStack asettaa
 * `x-tss-raw`), joten `invokeServerFn` näkee statuksen 401 ja ohjaa
 * kirjautumaan, aivan kuten `clientFetch` aiemmin BFF-reiteillä.
 */
export function assertUserAccess(request: Request): EntraIdentity {
  logAuthDecision(request, "assertUserAccess");
  const identity = getEntraIdentity(request);
  if (!identity) throw unauthorizedResponse();
  if (!hasAppAccess(request)) throw forbiddenResponse();
  return identity;
}

/**
 * Kuten `assertUserAccess`, mutta vaatii `Admin`-roolin.
 * - 401, jos ei tunnistautunut.
 * - 403, jos ei pääkäyttäjä.
 */
export function assertAdminAccess(request: Request): EntraIdentity {
  logAuthDecision(request, "assertAdminAccess");
  const identity = getEntraIdentity(request);
  if (!identity) throw unauthorizedResponse();
  if (!isAdmin(request)) throw forbiddenResponse();
  return identity;
}

/**
 * Server-funktiokutsun portti ennen kuin TanStack Start purkaa pyynnön. Start
 * hakee funktion tunnisteella ja jäsentää syötteen ennen funktion omaa
 * middlewarea (`userFnMiddleware`), ja purku- tai hakuvirhe palautuisi 500:na
 * Startin virheviestin kanssa (esim. jäsentimen viesti tai pyynnön tunniste).
 * - 401, jos identiteetti puuttuu (sama ehto kuin `assertUserAccess`issa).
 * - 400, jos kutsua ei voi purkaa tai Start ei tunne funktiota.
 * - 500 ilman virheviestiä, jos funktion haku kaatuu muusta syystä.
 *
 * Roolia ei tarkisteta tässä: 403 ja audit-lokitus jäävät funktion middlewarelle.
 */
export async function serverFnPyyntoPortti<T>(
  request: Request,
  next: () => T | Promise<T>,
): Promise<T> {
  if (!getEntraIdentity(request)) throw unauthorizedResponse();
  if (!(await onPurettavaServerFnPyynto(request))) {
    logger.warn("[serverFn] purkukelvoton kutsu hylätty (400)");
    throw badRequestResponse();
  }
  try {
    return await next();
  } catch (e) {
    if (e instanceof Response) throw e;
    const viesti = e instanceof Error ? e.message : String(e);
    if (TUNTEMATON_SERVER_FN.test(viesti)) {
      logger.warn("[serverFn] tuntematon server-funktio hylätty (400)");
      throw badRequestResponse();
    }
    logger.error(`[serverFn] server-funktion haku kaatui: ${viesti}`);
    throw internalErrorResponse();
  }
}

/**
 * Server-funktioiden middleware tavallisille (User/Admin) toiminnoille.
 * Suorittaa roolituksen keskitetysti ennen handlerin ajoa.
 */
export const userFnMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  assertUserAccess(getRequest());
  return next();
});

/**
 * Pääkäyttäjän server-funktioiden luku/kirjoitus-luokitus audit-lokia varten.
 * HTTP-metodi ei kerro luotettavasti tyyppiä (osa luvuista, kuten `haeTilastotFn`
 * ja `haeTietopyyntoFn`, käyttää POSTia hakuehtojen välittämiseen), joten tyyppi
 * luetaan tästä eksplisiittisestä `serverFnMeta.name → type` -kartasta. Uusi
 * admin-serverFn on lisättävä tähän, muuten se lokittuu `unclassified`.
 */
const ADMIN_OP_TYPES: Record<string, "read" | "write" | "action"> = {
  // admin.ts – luvut
  getThemeAdminFn: "read",
  getStatementAdminFn: "read",
  getLlmAsetuksetAdminFn: "read",
  getTilastotTutkinnotFn: "read",
  getApiAvaimetFn: "read",
  haeTilastotFn: "read",
  haeMuutoshistoriaFn: "read",
  haeTietopyyntoFn: "read",
  // admin.ts – kirjoitukset
  saveThemeAdminFn: "write",
  saveStatementAdminFn: "write",
  saveLlmAsetuksetAdminFn: "write",
  luoApiAvainFn: "write",
  kumoaApiAvainFn: "write",
  // admin.ts – toiminto (ei tallennusta, laukaisee LLM-testikutsun)
  testLlmAdminFn: "action",
  // adminTutkinnot.ts – luvut
  listTutkinnotAdminFn: "read",
  getProfiiliAdminFn: "read",
  checkTutkintoPaivityksetAdminFn: "read",
  getTutkintoDiffAdminFn: "read",
  getTutkintoPohjaAdminFn: "read",
  katalogiTutkinnotAdminFn: "read",
  totsutAdminFn: "read",
  esikatseleTutkintoAdminFn: "read",
  getProfiilinKayttoAdminFn: "read",
  getTutkinnonKayttoAdminFn: "read",
  // adminTutkinnot.ts – kirjoitukset
  createTutkintoAdminFn: "write",
  createProfiiliAdminFn: "write",
  updateProfiiliAdminFn: "write",
  kloonaaProfiiliAdminFn: "write",
  jarjestaProfiilitAdminFn: "write",
  refreshTutkintoAdminFn: "write",
  deleteProfiiliAdminFn: "write",
  deleteTutkintoAdminFn: "write",
};

/**
 * Server-funktioiden middleware pelkille pääkäyttäjätoiminnoille. Tarkistaa
 * `Admin`-roolin ja kirjaa jokaisesta admin-luku-/kirjoitustoiminnosta
 * info-tason audit-rivin (kuka, mitä, milloin). Pyyntörunkoja ei lokita, jottei
 * arkaluonteisia arvoja (esim. API-avaimet) vuoda; GDPR-haun kohdekäyttäjä
 * lokitetaan erikseen `haeTietopyyntoFn`-handlerissa.
 */
export const adminFnMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next, method, serverFnMeta }) => {
    const identity = assertAdminAccess(getRequest());
    const actor = identity.upn ?? identity.oid;
    const op = serverFnMeta.name;
    const type = ADMIN_OP_TYPES[op] ?? "unclassified";
    const started = Date.now();
    try {
      const result = await next();
      logger.info(
        `[admin-audit] type=${type} op=${op} method=${method} actor=${actor} ` +
          `outcome=completed durationMs=${Date.now() - started}`,
      );
      return result;
    } catch (e) {
      logger.warn(
        `[admin-audit] type=${type} op=${op} method=${method} actor=${actor} ` +
          `outcome=threw durationMs=${Date.now() - started}`,
      );
      throw e;
    }
  },
);
