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

import {
  type AloitaHaastatteluRequest,
  type AloitaHaastatteluResponse,
  type HaastatteluJatkoResponse,
  Kieli,
  type VastaaKysymykseenRequest,
  type VastaaKysymykseenResponse,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { z } from "zod";
import { processingAppFetch } from "~/api/fetchUtils";
import { GetThreadId } from "~/auth/authUtils";
import { entraHeaders } from "~/auth/serverAuth";
import { userFnMiddleware } from "~/auth/serverFnAuth";
import { featureFlagsSnapshot } from "~/utils/featureFlags";
import { sanitizeViestit } from "../../../server/sanitizeChatHtml";
import { suodataVastausAnalyysi } from "../../../server/vastausAnalyysiSuodatus";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function parseJsonBody(data: string | undefined): Record<string, unknown> {
  if (!data) return {};
  try {
    const parsed = JSON.parse(data);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Aloita haastattelu valitulle profiilille. Runko (`kieli`,
 * `profiili_id`, `opiskelijaProfiili`, valinnaiset `osaamisala_koodi`/
 * `tutkintonimike_koodi`) tulee `data`-merkkijonona. `kieli` on istuntoon
 * lukittu kyselyn kieli; jos se puuttuu, käytetään `x-ostu-locale`-
 * otsaketta ja lopuksi oletusta `fi`.
 */
export const aloitaHaastatteluFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const request = getRequest();
    const body = parseJsonBody(data);
    // Haastattelun kieli on istuntoon lukittu kyselyn kieli, joka tulee
    // rungossa. UI-kielen otsake on vain varakeino (esim. vanha client),
    // koska käyttöliittymän kieli on erillinen valinta.
    const parsedKieli = Kieli.safeParse(body.kieli);
    const parsedLocale = Kieli.safeParse(request.headers.get("x-ostu-locale"));
    const kieli: Kieli = parsedKieli.success
      ? parsedKieli.data
      : parsedLocale.success
        ? parsedLocale.data
        : "fi";
    const profiiliIdParam = body.profiili_id ? String(body.profiili_id) : null;
    if (!profiiliIdParam) {
      logger.warn("aloitaHaastatteluFn: missing profiili_id");
      return new Response(JSON.stringify({ error: "Missing profiili_id" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const osaamisalaKoodi =
      typeof body.osaamisala_koodi === "string" && body.osaamisala_koodi.length > 0
        ? body.osaamisala_koodi
        : undefined;
    const tutkintonimikeKoodi =
      typeof body.tutkintonimike_koodi === "string" && body.tutkintonimike_koodi.length > 0
        ? body.tutkintonimike_koodi
        : undefined;
    const requestBody: z.input<typeof AloitaHaastatteluRequest> = {
      kieli,
      profiili_id: profiiliIdParam,
      ...(osaamisalaKoodi !== undefined && { osaamisala_koodi: osaamisalaKoodi }),
      ...(tutkintonimikeKoodi !== undefined && { tutkintonimike_koodi: tutkintonimikeKoodi }),
      opiskelijaProfiili: body.opiskelijaProfiili as z.input<
        typeof AloitaHaastatteluRequest
      >["opiskelijaProfiili"],
    };
    let res: Response;
    try {
      res = await processingAppFetch(
        "/api/internal/aloitaHaastattelu",
        {
          method: "POST",
          body: JSON.stringify(requestBody),
          headers: { "Content-Type": "application/json", ...entraHeaders(request) },
        },
        65000,
      );
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout ? "Request timed out. Please try again." : "Unexpected error";
      logger.error("aloitaHaastatteluFn failed:", (err as Error)?.message, {
        profiiliId: profiiliIdParam,
        isTimeout,
      });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
    if (!res.ok) {
      const status = res.status;
      const text = await res.text().catch(() => res.statusText);
      if (status >= 500) {
        logger.error("aloitaHaastatteluFn upstream failure:", status, text);
      } else {
        logger.warn("aloitaHaastatteluFn upstream returned non-ok:", status, text);
      }
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: status >= 500 ? 502 : 400,
        headers: NO_STORE,
      });
    }
    const responseData: AloitaHaastatteluResponse = await res.json();
    return new Response(JSON.stringify(responseData), { status: 200, headers: NO_STORE });
  });

/** Aihesiirtymä: hae seuraavan aiheen ensimmäinen kysymys (`x-thread-id`-otsake). */
export const aloitaAiheFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .handler(async () => {
    const request = getRequest();
    const threadId = GetThreadId(request);
    if (threadId === null) {
      logger.warn("aloitaAiheFn: invalid request", { hasThreadId: threadId !== null });
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    try {
      const res = await processingAppFetch(
        "/api/internal/aloitaAihe",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-thread-id": threadId,
            ...entraHeaders(request),
          },
          body: JSON.stringify({}),
        },
        30000,
      );
      if (!res.ok) {
        const status = res.status;
        const text = await res.text().catch(() => res.statusText);
        if (status >= 500) {
          logger.error("aloitaAiheFn upstream failure:", status, text);
        } else {
          logger.warn("aloitaAiheFn upstream returned non-ok:", status, text);
        }
        return new Response(JSON.stringify({ error: "Unexpected error" }), {
          status: status >= 500 ? 502 : 400,
          headers: NO_STORE,
        });
      }
      const data: VastaaKysymykseenResponse = await res.json();
      const sanitized = { ...data, viestit: sanitizeViestit(data.viestit) };
      const gated = suodataVastausAnalyysi(sanitized, featureFlagsSnapshot().showAnswerAnalysis);
      return new Response(JSON.stringify(gated), {
        status: 200,
        headers: NO_STORE,
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout ? "Request timed out. Please try again." : "Unexpected error";
      logger.error("aloitaAiheFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
  });

/** Lähetä käyttäjän viesti haastatteluun (`x-thread-id`-otsake; runko `data`:ssa). */
export const kayttajanViestiFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const request = getRequest();
    const threadId = GetThreadId(request);
    const body = parseJsonBody(data);
    if (threadId === null || body.viesti === undefined) {
      logger.warn("kayttajanViestiFn: invalid request", {
        hasThreadId: threadId !== null,
        hasMessage: body.viesti !== undefined,
      });
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    try {
      const requestBody = body as z.input<typeof VastaaKysymykseenRequest>;
      const res = await processingAppFetch(
        "/api/internal/kayttajanViesti",
        {
          method: "POST",
          body: JSON.stringify(requestBody),
          headers: {
            "Content-Type": "application/json",
            "x-thread-id": threadId,
            ...entraHeaders(request),
          },
        },
        30_000,
      );
      if (!res.ok) {
        const status = res.status;
        const text = await res.text().catch(() => res.statusText);
        if (status >= 500) {
          logger.error("kayttajanViestiFn upstream failure:", status, text);
        } else {
          logger.warn("kayttajanViestiFn upstream returned non-ok:", status, text);
        }
        return new Response(JSON.stringify({ error: "Unexpected error" }), {
          status: status >= 500 ? 502 : 400,
          headers: NO_STORE,
        });
      }
      const responseData: VastaaKysymykseenResponse = await res.json();
      const sanitized = { ...responseData, viestit: sanitizeViestit(responseData.viestit) };
      const gated = suodataVastausAnalyysi(sanitized, featureFlagsSnapshot().showAnswerAnalysis);
      return new Response(JSON.stringify(gated), {
        status: 200,
        headers: NO_STORE,
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout ? "Request timed out. Please try again." : "Unexpected error";
      logger.error("kayttajanViestiFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
  });

/** Generoi ehdotettu vastaus annetulla moodilla (`x-thread-id`-otsake; runko `data`:ssa). */
export const generoiVastausFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const request = getRequest();
    const threadId = GetThreadId(request);
    if (threadId === null) {
      logger.warn("generoiVastausFn: invalid request", { hasThreadId: threadId !== null });
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    try {
      const res = await processingAppFetch(
        "/api/internal/generoiVastaus",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-thread-id": threadId,
            ...entraHeaders(request),
          },
          body: data || JSON.stringify({}),
        },
        30_000,
      );
      const text = await res.text();
      if (!res.ok) {
        if (res.status >= 500) {
          logger.error("generoiVastausFn upstream failure:", res.status, text);
        } else {
          logger.warn("generoiVastausFn upstream returned non-ok:", res.status, text);
        }
        return new Response(JSON.stringify({ error: "Unexpected error" }), {
          status: res.status >= 500 ? 502 : 400,
          headers: NO_STORE,
        });
      }
      return new Response(text || "{}", { status: 200, headers: NO_STORE });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout ? "Request timed out. Please try again." : "Unexpected error";
      logger.error("generoiVastausFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
  });

/**
 * Jatka keskeneräistä haastattelua: hae aiempi keskustelu pysyvästä
 * checkpointista (`x-thread-id`-otsake).
 */
export const haastatteluHistoriaFn = createServerFn({ method: "GET" })
  .middleware([userFnMiddleware])
  .handler(async () => {
    const request = getRequest();
    const threadId = GetThreadId(request);
    if (threadId === null) {
      logger.warn("haastatteluHistoriaFn: missing thread_id");
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    try {
      const res = await processingAppFetch(
        "/api/internal/haastatteluHistoria",
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            "x-thread-id": threadId,
            ...entraHeaders(request),
          },
        },
        30000,
      );
      if (!res.ok) {
        const status = res.status;
        const text = await res.text().catch(() => res.statusText);
        if (status >= 500) {
          logger.error("haastatteluHistoriaFn upstream failure:", status, text);
        } else {
          logger.warn("haastatteluHistoriaFn upstream returned non-ok:", status, text);
        }
        return new Response(JSON.stringify({ error: "Unexpected error" }), {
          status: status === 404 ? 404 : status >= 500 ? 502 : 400,
          headers: NO_STORE,
        });
      }
      const data: HaastatteluJatkoResponse = await res.json();
      const sanitized = { ...data, historia: sanitizeViestit(data.historia) };
      return new Response(JSON.stringify(sanitized), { status: 200, headers: NO_STORE });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout ? "Request timed out. Please try again." : "Unexpected error";
      logger.error("haastatteluHistoriaFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
  });
