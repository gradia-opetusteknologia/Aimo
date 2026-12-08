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
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { getRaportti, getRaporttiPdf, tallennaPdf } from "../../../../services/raportitService";

const KIELET: readonly Kieli[] = ["fi", "sv", "en"] as const;

function isKieli(value: unknown): value is Kieli {
  return typeof value === "string" && (KIELET as readonly string[]).includes(value);
}

/**
 * `GET /api/internal/raportit/oma/pdf?kieli=fi|sv|en` → palauttaa pyydetyn
 * kielen tallennetun PDF:n. Ilman `kieli`-parametria käytetään
 * raportin alkuperäistä kieltä. 404 jos raporttia/PDF:ää ei ole.
 */
export const Route = createFileRoute("/api/internal/raportit/oma/pdf")({
  server: {
    handlers: {
      GET: (ctx) => loader(ctx),
      PUT: (ctx) => action(ctx),
    },
  },
});

async function loader({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const url = new URL(request.url);
  const kieliParam = url.searchParams.get("kieli");
  let kieli: Kieli | null = isKieli(kieliParam) ? kieliParam : null;
  if (!kieli) {
    const meta = await getRaportti(user.aimoUserId);
    kieli = meta?.alkuperainenKieli ?? "fi";
  }

  const pdf = await getRaporttiPdf(user.aimoUserId, kieli);
  if (!pdf) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" },
  });
}

/**
 * `PUT /api/internal/raportit/oma/pdf` → tallentaa UIApp:ssa generoidut PDF:t
 * kaikilla kolmella kielellä raportille. Body on JSON, jossa kullekin
 * kielelle base64-koodattu PDF: `{ "fi": "...", "sv": "...", "en": "..." }`.
 */
async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  if (request.method !== "PUT") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  try {
    const raw = (await request.json().catch(() => null)) as Partial<Record<Kieli, string>> | null;
    if (!raw) {
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }

    const pdfit = {} as Record<Kieli, Buffer>;
    for (const kieli of KIELET) {
      const b64 = raw[kieli];
      if (typeof b64 !== "string" || b64.length === 0) {
        return new Response(JSON.stringify({ error: `Missing PDF for language: ${kieli}` }), {
          status: 400,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      }
      const buffer = Buffer.from(b64, "base64");
      if (buffer.byteLength === 0) {
        return new Response(JSON.stringify({ error: `Empty PDF for language: ${kieli}` }), {
          status: 400,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      }
      pdfit[kieli] = buffer;
    }

    const ok = await tallennaPdf(user.aimoUserId, pdfit);
    return new Response(JSON.stringify({ ok }), {
      status: ok ? 200 : 404,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (e) {
    logger.error("raportit/oma/pdf PUT failed:", (e as Error)?.message);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
}
