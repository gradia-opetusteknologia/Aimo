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

import { ProfiiliJarjestysSave, ProfiiliSave, TutkintoSave } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import {
  haeTutkintoPohja,
  jarjestaProfiilit,
  laskeTutkinnonKaytto,
  laskeTutkintoPaivitysDiff,
  listaaTutkinnot,
  luoTutkinto,
  poistaTutkinto,
  tallennaProfiili,
} from "../../../../services/tutkintoKonfiguraatioService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET/POST/DELETE /api/internal/admin/tutkinnot` → pääkäyttäjän tutkintojen
 * hallinta. Tutkinto on ylätason ryhmä, jonka alla on profiileja.
 * Peruste ja TOTSU ovat tutkinnon tasolla; profiili sisältää vain nimen ja
 * osaamisala-/osa-/nimikevalinnat.
 * - `GET` palauttaa tutkinnot profiileineen. Vaihtoehtoiset kyselyparametrit:
 *   `?kaytto=<tutkintoId>` keskeneräisten kyselyjen määrä (poiston varoitus),
 *   `?diff=<tutkintoId>` ePerusteet-päivityksen itemoitu diff,
 *   `?pohja=<tutkintoId>` uuden profiilin pohja (kaikki valinnat käytössä).
 * - `POST` luo uuden tutkinnon (runko sisältää `perusteId`) TAI uuden profiilin
 *   (runko on `ProfiiliSave`, sisältää `id` = perusteId).
 * - `PUT` asettaa tutkinnon profiilien keskinäisen järjestyksen (runko on
 *   `ProfiiliJarjestysSave`).
 * - `DELETE ?tutkintoId=<id>` pehmeästi poistaa tutkinnon ja kaikki sen
 *   profiilit.
 * Identiteetti resolvoidaan UIApp:n välittämistä Entra-otsakkeista auditia
 * varten; varsinainen pääkäyttäjävaltuutus tehdään UIApp:n `isAdmin`-portilla.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
      POST: (ctx) => postHandler(ctx),
      PUT: (ctx) => putHandler(ctx),
      DELETE: (ctx) => deleteHandler(ctx),
    },
  },
});

async function getHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const params = new URL(request.url).searchParams;
  const kayttoTutkintoId = (params.get("kaytto") ?? "").trim();
  const diffTutkintoId = (params.get("diff") ?? "").trim();
  const pohjaTutkintoId = (params.get("pohja") ?? "").trim();
  try {
    if (kayttoTutkintoId) {
      return json(await laskeTutkinnonKaytto(kayttoTutkintoId));
    }
    if (diffTutkintoId) {
      const diff = await laskeTutkintoPaivitysDiff(diffTutkintoId);
      if (!diff) return json({ error: "Tutkintoa ei löytynyt" }, 404);
      return json(diff);
    }
    if (pohjaTutkintoId) {
      const pohja = await haeTutkintoPohja(pohjaTutkintoId);
      if (!pohja) return json({ error: "Tutkintoa ei löytynyt" }, 404);
      return json(pohja);
    }
    return json(await listaaTutkinnot());
  } catch (e) {
    logger.error("admin/tutkinnot GET failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}

async function postHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);

  // Runko erotellaan: `perusteId` → tutkinnon luonti, muutoin profiilin luonti.
  if (raw && typeof raw === "object" && "perusteId" in (raw as object)) {
    const parsed = TutkintoSave.safeParse(raw);
    if (!parsed.success) {
      return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
    }
    try {
      const id = await luoTutkinto(parsed.data.perusteId, parsed.data.totsuId, user);
      return json({ id }, 201);
    } catch (e) {
      logger.error("admin/tutkinnot POST (tutkinto) failed:", (e as Error)?.message);
      return json({ error: "Tallennus epäonnistui", detail: (e as Error)?.message }, 502);
    }
  }

  // Uuden profiilin luonti: rungon profiiliId pakotetaan tyhjäksi.
  const parsed = ProfiiliSave.safeParse({ ...(raw as object), profiiliId: null });
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }
  try {
    const detail = await tallennaProfiili(parsed.data, user);
    return json(detail, 201);
  } catch (e) {
    logger.error("admin/tutkinnot POST (profiili) failed:", (e as Error)?.message);
    return json({ error: "Tallennus epäonnistui", detail: (e as Error)?.message }, 502);
  }
}

async function putHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const raw = await request.json().catch(() => null);
  const parsed = ProfiiliJarjestysSave.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }
  try {
    const ok = await jarjestaProfiilit(parsed.data, user);
    if (!ok) return json({ error: "Tutkintoa ei löytynyt" }, 404);
    return json({ ok: true });
  } catch (e) {
    logger.error("admin/tutkinnot PUT (jarjestys) failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}

async function deleteHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const tutkintoId = (new URL(request.url).searchParams.get("tutkintoId") ?? "").trim();
  if (!tutkintoId) return json({ error: "Puuttuva tutkintoId" }, 400);
  try {
    const ok = await poistaTutkinto(tutkintoId, user);
    if (!ok) return json({ error: "Tutkintoa ei löytynyt" }, 404);
    return json({ ok: true });
  } catch (e) {
    logger.error("admin/tutkinnot DELETE failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
