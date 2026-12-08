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
import { ANON_FALLBACK_OID, ANON_UPN, anonAccessAllowed, readAnonOid } from "~/auth/anonAccess";
import { MOCK_ENTRA_OID, MOCK_ENTRA_UPN } from "~/auth/mockUser";

/**
 * Pääkäyttäjäroolin nimi. Oletus `"Admin"`, mutta konfiguroitavissa
 * `AIMO_ADMIN_ROLE`-ympäristömuuttujalla, jotta koodi vastaa Entra ID:hen
 * luotuja App Role -arvoja (esim. `"XAdmin"`). Arvon on täsmättävä TÄSMÄLLEEN
 * Entran App role -arvoon (`value`-kenttä), sillä se välitetään `roles`-claimissa.
 */
export function getAdminRoleName(): string {
  return process.env.AIMO_ADMIN_ROLE?.trim() || "Admin";
}

/**
 * Tavallisen käyttäjän roolin nimi. Oletus `"User"`, konfiguroitavissa
 * `AIMO_USER_ROLE`-ympäristömuuttujalla (esim. `"UserX"`).
 */
export function getUserRoleName(): string {
  return process.env.AIMO_USER_ROLE?.trim() || "User";
}

/**
 * Roolit, joista vähintään yksi tarvitaan palvelun käyttöön.
 * `User`-rooli = tavallinen pääsy, `Admin`-rooli = pääkäyttäjä (sallitaan myös
 * tavallisiin näkymiin). Nimet ratkaistaan ajonaikaisesti ympäristömuuttujista.
 */
export function getAppRoleNames(): string[] {
  return [getUserRoleName(), getAdminRoleName()];
}

/** Onko pyynnössä Azure Easy Authin asettama identiteetti-otsake. */
export function hasEasyAuthHeader(request: Request): boolean {
  return (
    request.headers.get("x-ms-client-principal") != null ||
    request.headers.get("x-ms-client-principal-id") != null ||
    request.headers.get("x-ms-client-principal-name") != null
  );
}

export function GetThreadId(request: Request) {
  const headerThread = request.headers.get("x-thread-id")?.trim();
  if (headerThread) return headerThread;
  return null;
}

/**
 * Easy Auth -otsakkeen `x-ms-client-principal` (base64-koodattu JSON) sisältö.
 * Sisältää `claims`-listan sekä claim-tyyppien nimet (`name_typ`/`role_typ`).
 */
type EasyAuthPrincipal = {
  auth_typ?: string;
  name_typ?: string;
  role_typ?: string;
  claims?: Array<{ typ?: string; val?: string }>;
};

/** Onko suoritusympäristö Azure Container Apps. */
function onContainerApps(): boolean {
  return (
    typeof process.env.CONTAINER_APP_NAME === "string" && process.env.CONTAINER_APP_NAME.length > 0
  );
}

/**
 * Saako mock-/simulointi-identiteettiä ja -rooleja käyttää (paikallinen kehitys)?
 *
 * **Fail-closed tuotannossa:** kun `NODE_ENV=production`, mockia EI käytetä, vaikka
 * `CONTAINER_APP_NAME` ei olisikaan näkyvissä. Näin tuotannossa identiteetti ja
 * roolit tulevat aina vain Easy Auth -otsakkeesta; jos otsaketta ei ole, käyttäjä
 * ei ole tunnistautunut eikä saa rooleja (estetään, ei oletus-Adminia).
 *
 * Poikkeus: `AIMO_ALLOW_MOCK_AUTH=true` sallii mockin paikallisessa
 * tuotantobuildissa (esim. paikallinen tuotantoajo tai e2e-testit).
 *
 * **Container Apps -alustalla mockia ei sallita KOSKAAN** — `onContainerApps()`
 * ohittaa `AIMO_ALLOW_MOCK_AUTH`:n, jottei vahingossa asetettu ympäristömuuttuja
 * voi avata auth-ohitusta oikeassa Azure-ympäristössä.
 */
function mockAuthAllowed(): boolean {
  if (onContainerApps()) return false;
  if (process.env.AIMO_ALLOW_MOCK_AUTH?.trim().toLowerCase() === "true") return true;
  if (process.env.NODE_ENV === "production") return false;
  return true;
}

/** Pura `x-ms-client-principal` -otsake JSON-rakenteeksi. */
function parseClientPrincipal(request: Request): EasyAuthPrincipal | null {
  const raw = request.headers.get("x-ms-client-principal");
  if (!raw) return null;
  try {
    const json = Buffer.from(raw, "base64").toString("utf-8");
    return JSON.parse(json) as EasyAuthPrincipal;
  } catch {
    return null;
  }
}

/** Etsi `claims`-listalta ensimmäinen annettuun tyyppiin täsmäävä arvo. */
function findClaim(principal: EasyAuthPrincipal | null, ...types: string[]): string | null {
  if (!principal?.claims) return null;
  for (const typ of types) {
    const match = principal.claims.find((c) => c.typ === typ && typeof c.val === "string");
    if (match?.val) return match.val;
  }
  return null;
}

/**
 * Palauttaa kirjautuneen käyttäjän `EntraUpn`:n (näytettävä sähköpostimuotoinen
 * tunniste). Lukujärjestys:
 * 1. `x-ms-client-principal-name`
 * 2. `x-ms-client-principal` -claim `name_typ` (fallback `"name"`)
 * 3. Jos anonyymi testikäyttö on päällä: `ANON_UPN` (ks. `anonAccess.ts`)
 * 4. Jos alusta ei ole Container Apps: `AIMO_SIMULATED_ENTRA_UPN`
 * 5. Jos alusta ei ole Container Apps: sisäänrakennettu dev-oletus
 *    `MOCK_ENTRA_UPN`, jotta paikallinen kehitys toimii ilman konfigurointia
 * 6. `null` (vain Container Apps -alustalla, jos otsakkeet puuttuvat)
 */
export function GetAzureUsername(request: Request): string | null {
  const direct = request.headers.get("x-ms-client-principal-name")?.trim();
  if (direct) return direct;

  const principal = parseClientPrincipal(request);
  if (principal) {
    const nameType = principal.name_typ;
    const fromClaim = findClaim(
      principal,
      ...(nameType ? [nameType] : []),
      "name",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name",
    );
    if (fromClaim) return fromClaim;
  }

  // Tilapäinen ohitus, ei tuotantoon (ks. `~/auth/anonAccess`).
  if (anonAccessAllowed()) return ANON_UPN;

  if (mockAuthAllowed()) {
    const simulated = process.env.AIMO_SIMULATED_ENTRA_UPN?.trim();
    return simulated || MOCK_ENTRA_UPN;
  }
  return null;
}

/**
 * Palauttaa kirjautuneen käyttäjän `EntraOid`:n (vakaa avain). Lukujärjestys:
 * 1. `x-ms-client-principal-id`
 * 2. `x-ms-client-principal` -claim `"oid"` / SAML-URI `objectidentifier`
 * 3. Jos anonyymi testikäyttö on päällä: selainkohtainen arvo
 *    `aimo-anon-oid`-evästeestä, tai `ANON_FALLBACK_OID` jos evästettä ei ole
 * 4. Jos alusta ei ole Container Apps: `AIMO_SIMULATED_ENTRA_OID`
 * 5. Jos alusta ei ole Container Apps: sisäänrakennettu dev-oletus
 *    `MOCK_ENTRA_OID`, jotta paikallinen kehitys toimii ilman konfigurointia
 *    (käyttäjäkohtainen tallennus toimii myös devissä)
 * 6. `null` (vain Container Apps -alustalla, jos otsakkeet puuttuvat → fail closed)
 */
export function GetAzureUserOid(request: Request): string | null {
  const direct = request.headers.get("x-ms-client-principal-id")?.trim();
  if (direct) return direct;

  const principal = parseClientPrincipal(request);
  const fromClaim = findClaim(
    principal,
    "oid",
    "http://schemas.microsoft.com/identity/claims/objectidentifier",
  );
  if (fromClaim) return fromClaim;

  // Tilapäinen ohitus, ei tuotantoon (ks. `~/auth/anonAccess`).
  if (anonAccessAllowed()) return readAnonOid(request) ?? ANON_FALLBACK_OID;

  if (mockAuthAllowed()) {
    const simulated = process.env.AIMO_SIMULATED_ENTRA_OID?.trim();
    return simulated || MOCK_ENTRA_OID;
  }
  return null;
}

/** Claim-tyypit, joista Easy Auth välittää App Roles -roolit. */
const ROLE_CLAIM_TYPES = ["roles", "http://schemas.microsoft.com/ws/2008/06/identity/claims/role"];

/**
 * Palauttaa kirjautuneen käyttäjän App Roles -roolit. Roolit luetaan
 * `x-ms-client-principal`-otsakkeen base64-puretuista claimeista (tyypit
 * `"roles"` ja SAML-muotoinen role-URI).
 *
 * **Tärkeää (fail-closed):** jos pyynnössä on Easy Auth -otsake, palautetaan VAIN
 * siitä luetut roolit (mahdollisesti tyhjä lista) — mock-/simulointiarvoja EI
 * käytetä. Näin tuotannossa (oikea kirjautuminen) roolitarkistus aina vastaa
 * Entran rooleja, vaikka `CONTAINER_APP_NAME` ei olisi asetettu.
 *
 * Vain kun otsaketta EI ole (paikallinen kehitys ilman Easy Authia):
 * - jos anonyymi testikäyttö on päällä → pelkkä `User`-rooli. `Admin`ia ei anneta
 *   koskaan, eikä `AIMO_SIMULATED_ROLES` voi ohittaa tätä.
 * - jos alusta ei ole Container Apps ja `AIMO_SIMULATED_ROLES` on asetettu →
 *   sen pilkkuerotettu sisältö (tyhjä arvo = ei rooleja, testaa 403),
 * - jos alusta ei ole Container Apps eikä simulointia → dev-oletus
 *   `MOCK_ENTRA_ROLES`,
 * - muutoin tyhjä lista.
 */
export function GetAzureUserRoles(request: Request): string[] {
  const principal = parseClientPrincipal(request);
  if (principal) {
    const roles: string[] = [];
    for (const claim of principal.claims ?? []) {
      if (claim.typ && ROLE_CLAIM_TYPES.includes(claim.typ) && typeof claim.val === "string") {
        for (const part of claim.val.split(",")) {
          const value = part.trim();
          if (value) roles.push(value);
        }
      }
    }
    return Array.from(new Set(roles));
  }

  // Tilapäinen ohitus, ei tuotantoon (ks. `~/auth/anonAccess`). Vain `User`.
  if (anonAccessAllowed()) return [getUserRoleName()];

  if (mockAuthAllowed()) {
    const raw = process.env.AIMO_SIMULATED_ROLES;
    if (raw !== undefined) {
      return raw
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    }
    // Dev-oletus: täysi pääsy konfiguroiduilla roolinimillä (toimii myös, jos
    // AIMO_ADMIN_ROLE/AIMO_USER_ROLE on asetettu vastaamaan Entraa).
    return getAppRoleNames();
  }
  return [];
}

/** Onko käyttäjällä pääkäyttäjärooli (`AIMO_ADMIN_ROLE`, oletus `Admin`). */
export function isAdmin(request: Request): boolean {
  return GetAzureUserRoles(request).includes(getAdminRoleName());
}

/**
 * Onko käyttäjällä jokin palvelun käyttöön oikeuttava rooli (`User` tai
 * `Admin`). Pääkäyttäjät sallitaan myös tavallisiin näkymiin.
 */
export function hasAppAccess(request: Request): boolean {
  const allowed = new Set(getAppRoleNames());
  return GetAzureUserRoles(request).some((role) => allowed.has(role));
}

/**
 * Kirjoittaa lokiin roolipohjaisen pääsypäätöksen taustatiedot, kun
 * `AIMO_AUTH_DEBUG=true`. Auttaa selvittämään, miksi pyyntö sallittiin/estettiin
 * (mitkä roolit luettiin, oliko Easy Auth -otsake, onko alusta Container Apps).
 */
export function logAuthDecision(request: Request, where: string): void {
  if (process.env.AIMO_AUTH_DEBUG?.trim().toLowerCase() !== "true") return;
  const roles = GetAzureUserRoles(request);
  logger.info(
    `[auth] ${where}: nodeEnv=${process.env.NODE_ENV ?? "?"} ` +
      `easyAuthHeader=${hasEasyAuthHeader(request)} onContainerApps=${onContainerApps()} ` +
      `mockAllowed=${mockAuthAllowed()} azureAnonAccess=${anonAccessAllowed()} ` +
      `roles=[${roles.join(",")}] ` +
      `adminRole=${getAdminRoleName()} userRole=${getUserRoleName()} ` +
      `isAdmin=${roles.includes(getAdminRoleName())} hasAppAccess=${hasAppAccess(request)}`,
  );
}
