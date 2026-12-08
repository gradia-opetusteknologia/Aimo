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

import { Koulutustyyppi } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import {
  haeKokoTutkintoKatalogi,
  haeTutkintoKatalogi,
} from "../../../../services/eperusteetHakuService";
import { haeKonfiguraatioIdt } from "../../../../services/tutkintoKonfiguraatioService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET /api/internal/admin/tutkinnot/katalogi` → ePerusteet-katalogihaku
 * wizardin sivulle 1. Oletuksena vain aktiiviset/tulevat tutkinnot;
 * `naytaVanhentuneet=true` tuo mukaan myös vanhentuneet/poistuneet. Jo
 * konfiguraatioon lisätyt merkitään `joLisatty`-lipulla.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot/katalogi")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
    },
  },
});

async function getHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const url = new URL(request.url);
  // `koko=true`: koko katalogi yhtenä vastauksena (välimuistitettu); UI suodattaa.
  const koko = url.searchParams.get("koko") === "true";
  const nimi = url.searchParams.get("nimi") ?? undefined;
  const sivu = numParam(url.searchParams.get("sivu"));
  const sivukoko = numParam(url.searchParams.get("sivukoko"));
  const naytaVanhentuneet = url.searchParams.get("naytaVanhentuneet") === "true";
  const tyypit = tyypitParam(url.searchParams.get("tyypit"));

  try {
    const joLisatyt = await haeKonfiguraatioIdt();
    const result = koko
      ? await haeKokoTutkintoKatalogi(joLisatyt)
      : await haeTutkintoKatalogi({ nimi, sivu, sivukoko, naytaVanhentuneet, tyypit }, joLisatyt);
    return json(result);
  } catch (e) {
    logger.error("admin/tutkinnot/katalogi GET failed:", (e as Error)?.message);
    return json({ error: "Katalogihaku epäonnistui", detail: (e as Error)?.message }, 502);
  }
}

function numParam(v: string | null): number | undefined {
  if (v == null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Jäsennä `tyypit`-suodatin pilkulla erotetusta listasta. Tuntemattomat arvot
 * ohitetaan; tyhjä/puuttuva = ei rajausta (kaikki tyypit).
 */
function tyypitParam(v: string | null): Koulutustyyppi[] | undefined {
  if (v == null || v.trim() === "") return undefined;
  const tyypit = v
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is Koulutustyyppi => Koulutustyyppi.safeParse(s).success);
  return tyypit.length ? tyypit : undefined;
}
