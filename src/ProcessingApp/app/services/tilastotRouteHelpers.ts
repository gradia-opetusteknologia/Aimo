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

import type { TilastoAikavali } from "@ostu/models";
import {
  profiiliKuuluuTutkintoon,
  tutkinnollaOnValmiitaHaastatteluja,
} from "./statisticsQueryService";
import {
  invalidTutkintoIdBody,
  parseAikavali,
  parseProfiiliId,
  parseTutkintoIdParam,
} from "./tilastotParams";

const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

const virhe = (error: string) =>
  new Response(JSON.stringify({ error }), { status: 400, headers: JSON_HEADERS });

/**
 * Validoi `$tutkintoId`, aikavälin, valinnaisen profiilirajauksen ja tutkinnon
 * olemassaolon ennen tilastokyselyä. Profiilin on kuuluttava tutkintoon.
 */
export async function valmisteleTilastoPyynto(
  params: { tutkintoId: string },
  request: Request,
): Promise<
  | { ok: true; tutkintoId: number; aikavali: TilastoAikavali; profiiliId: number | null }
  | { ok: false; response: Response }
> {
  const parsedId = parseTutkintoIdParam(params.tutkintoId);
  if (!parsedId.ok) {
    return {
      ok: false,
      response: new Response(invalidTutkintoIdBody(), {
        status: 400,
        headers: JSON_HEADERS,
      }),
    };
  }

  const aikavali = parseAikavali(request);
  if (!aikavali.ok) return { ok: false, response: virhe(aikavali.error) };

  const profiiliId = parseProfiiliId(request);
  if (!profiiliId.ok) return { ok: false, response: virhe(profiiliId.error) };

  if (!(await tutkinnollaOnValmiitaHaastatteluja(parsedId.value))) {
    return {
      ok: false,
      response: new Response(invalidTutkintoIdBody(), {
        status: 400,
        headers: JSON_HEADERS,
      }),
    };
  }

  if (
    profiiliId.value !== null &&
    !(await profiiliKuuluuTutkintoon(parsedId.value, profiiliId.value))
  ) {
    return { ok: false, response: virhe("Invalid profiiliId") };
  }

  return {
    ok: true,
    tutkintoId: parsedId.value,
    aikavali: aikavali.value,
    profiiliId: profiiliId.value,
  };
}
