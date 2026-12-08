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

import { MuutoshistoriaParams, TILASTO_HAKU_TYYPIT, TilastoAikavali } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { entraHeaders, getEntraIdentity } from "~/auth/serverAuth";
import { adminFnMiddleware } from "~/auth/serverFnAuth";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/** Jäsennä server-funktion `data`-merkkijono JSON:ksi; epäonnistuessa `null`. */
function parseBody(data: string | undefined): unknown {
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

/** Pyynnön tekijä audit-lokia varten (EntraUpn, tai EntraOid jos UPN puuttuu). */
function auditActor(): string {
  const id = getEntraIdentity(getRequest());
  return id?.upn ?? id?.oid ?? "?";
}

// Raskaat server-moduulit ladataan dynaamisesti handlerin sisällä (kuten
// reittien SSR-loadereissa), jotta ne eivät päädy selainbundleen.

/** Hae teema (hallinta). Roolitus: `adminFnMiddleware`. */
export const getThemeAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .handler(async () => {
    try {
      const { readTheme } = await import("../../../server/themeAdmin.server");
      return json({ theme: await readTheme() });
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/** Tallenna teema (validointi + sanitointi server-moduulissa). */
export const saveThemeAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const { saveTheme } = await import("../../../server/themeAdmin.server");
    const outcome = await saveTheme(parseBody(data), entraHeaders(getRequest()));
    if (outcome.ok) return json({ theme: outcome.theme });
    if (outcome.status === 422) {
      return json({ fieldErrors: outcome.fieldErrors, formError: outcome.formError }, 422);
    }
    return json({ error: "Save failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Hae saavutettavuusseloste (hallinta). */
export const getStatementAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .handler(async () => {
    try {
      const { readStatement } = await import("../../../server/accessibilityStatementAdmin.server");
      return json({ statement: await readStatement() });
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/** Tallenna saavutettavuusseloste (validointi + HTML-sanitointi server-moduulissa). */
export const saveStatementAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const { saveStatement } = await import("../../../server/accessibilityStatementAdmin.server");
    const outcome = await saveStatement(parseBody(data), entraHeaders(getRequest()));
    if (outcome.ok) return json({ statement: outcome.statement });
    if (outcome.status === 422) return json({ fieldErrors: outcome.fieldErrors }, 422);
    return json({ error: "Save failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Hae LLM-asetukset (hallinta). */
export const getLlmAsetuksetAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .handler(async () => {
    try {
      const { readLlmAsetukset } = await import("../../../server/llmAsetuksetAdmin.server");
      return json({ asetukset: await readLlmAsetukset(entraHeaders(getRequest())) });
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/** Tallenna LLM-asetukset. */
export const saveLlmAsetuksetAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const { saveLlmAsetukset } = await import("../../../server/llmAsetuksetAdmin.server");
    const outcome = await saveLlmAsetukset(parseBody(data), entraHeaders(getRequest()));
    if (outcome.ok) return json({ asetukset: outcome.asetukset });
    if (outcome.status === 422) return json({ formError: outcome.formError }, 422);
    return json({ error: "Save failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Hae tilastonäkymän tutkinnon valintalista (hallinta). */
export const getTilastotTutkinnotFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .handler(async () => {
    try {
      const { readTilastotTutkinnot } = await import("../../../server/statisticsAdmin.server");
      return json({ tutkinnot: await readTilastotTutkinnot() });
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/**
 * Hae valitun tyypin tilastot (käyttäjämäärät / yhteenveto / haastattelut),
 * valinnaisella aikavälillä ja (yhteenveto/haastattelut) profiilirajauksella.
 * Body: `{ tyyppi, tutkintoId?, profiiliId?, aikavali? }`.
 */
export const haeTilastotFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const input = parseBody(data) as {
      tyyppi?: string;
      tutkintoId?: number;
      profiiliId?: unknown;
      aikavali?: unknown;
    } | null;

    const tyyppi = input?.tyyppi;
    if (!tyyppi || !(TILASTO_HAKU_TYYPIT as readonly string[]).includes(tyyppi)) {
      return json({ error: "Invalid request" }, 422);
    }
    const aikavaliParsed = TilastoAikavali.safeParse(input?.aikavali ?? {});
    if (!aikavaliParsed.success) return json({ error: "Invalid aikavali" }, 422);
    const aikavali = aikavaliParsed.data;

    const profiiliId = input?.profiiliId ?? null;
    if (profiiliId !== null && !(Number.isSafeInteger(profiiliId) && (profiiliId as number) > 0)) {
      return json({ error: "Invalid profiiliId" }, 422);
    }

    const tutkintoIdDetail = typeof input?.tutkintoId === "number" ? input.tutkintoId : "-";
    logger.info(
      `[admin-audit] type=read op=haeTilastotFn actor=${auditActor()} ` +
        `tyyppi=${tyyppi} tutkintoId=${tutkintoIdDetail} profiiliId=${profiiliId ?? "-"} ` +
        `alku=${aikavali.alku ?? "-"} loppu=${aikavali.loppu ?? "-"}`,
    );

    let mod: typeof import("../../../server/statisticsAdmin.server");
    try {
      mod = await import("../../../server/statisticsAdmin.server");
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }

    try {
      if (tyyppi === "kayttajamaarat") {
        return json({ tyyppi, data: await mod.readKayttajamaarat(aikavali) });
      }
      if (tyyppi === "yhteenvedot") {
        return json({ tyyppi, data: await mod.readYhteenvedot(aikavali) });
      }
      const tutkintoId = typeof input?.tutkintoId === "number" ? input.tutkintoId : Number.NaN;
      if (!Number.isFinite(tutkintoId)) return json({ error: "Missing tutkintoId" }, 422);
      const profiili = profiiliId as number | null;
      if (tyyppi === "yhteenveto") {
        return json({ tyyppi, data: await mod.readYhteenveto(tutkintoId, aikavali, profiili) });
      }
      return json({ tyyppi, data: await mod.readHaastattelut(tutkintoId, aikavali, profiili) });
    } catch (e) {
      if (e instanceof mod.TilastoUpstreamError && e.status === 400) {
        const virhe =
          e.message === "Invalid profiiliId" ? "invalid_profiiliId" : "invalid_tutkintoId";
        return json({ error: virhe }, 400);
      }
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/**
 * Hae konfiguraatiomuutosten muutoshistoria. Body: `MuutoshistoriaParams`
 * (kohdealue?, alku?, loppu?, limit?, offset?).
 */
export const haeMuutoshistoriaFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const parsed = MuutoshistoriaParams.safeParse(parseBody(data) ?? {});
    if (!parsed.success) return json({ error: "Invalid request" }, 422);

    logger.info(
      `[admin-audit] type=read op=haeMuutoshistoriaFn actor=${auditActor()} ` +
        `kohdealue=${parsed.data.kohdealue ?? "-"} ` +
        `alku=${parsed.data.alku ?? "-"} loppu=${parsed.data.loppu ?? "-"}`,
    );

    let mod: typeof import("../../../server/muutoshistoriaAdmin.server");
    try {
      mod = await import("../../../server/muutoshistoriaAdmin.server");
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }

    try {
      return json(await mod.readMuutoshistoria(parsed.data));
    } catch (e) {
      if (e instanceof mod.MuutoshistoriaUpstreamError && e.status === 400) {
        return json({ error: "Invalid request" }, 400);
      }
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/** Aja LLM-testikutsu (mahdollisesti tallentamattomilla lomakearvoilla). */
export const testLlmAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const { testLlm } = await import("../../../server/llmAsetuksetAdmin.server");
    const outcome = await testLlm(parseBody(data), entraHeaders(getRequest()));
    if (outcome.ok) return json({ result: outcome.result });
    if (outcome.status === 422) return json({ error: "Invalid request" }, 422);
    return json({ error: "Test failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Hae käyttäjän GDPR-tietopyyntö. Body: `{ tunniste }`. */
export const haeTietopyyntoFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const input = parseBody(data) as { tunniste?: unknown } | null;
    const tunniste = typeof input?.tunniste === "string" ? input.tunniste.trim() : "";
    if (!tunniste) return json({ error: "Invalid request" }, 422);
    // GDPR-pääsyn vastuullisuustietue: kirjaa kuka haki kenen tietoja.
    logger.info(
      `[admin-audit] type=read op=haeTietopyyntoFn actor=${auditActor()} target=${tunniste}`,
    );
    try {
      const { haeTietopyynto } = await import("../../../server/gdprAdmin.server");
      return json({ vastaus: await haeTietopyynto(tunniste) });
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/** Hae raportointirajapinnan API-avaimet (hallinta). */
export const getApiAvaimetFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .handler(async () => {
    try {
      const { readApiAvaimet } = await import("../../../server/apiAvaimetAdmin.server");
      return json({ avaimet: await readApiAvaimet(entraHeaders(getRequest())) });
    } catch {
      return json({ error: "Upstream unavailable" }, 502);
    }
  });

/** Luo uusi API-avain. Body: `{ kuvaus? }`. Avain palautetaan kerran. */
export const luoApiAvainFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const input = parseBody(data) as { kuvaus?: unknown } | null;
    const kuvaus = typeof input?.kuvaus === "string" ? input.kuvaus : null;
    const { createApiAvain } = await import("../../../server/apiAvaimetAdmin.server");
    const outcome = await createApiAvain(kuvaus, entraHeaders(getRequest()));
    if (outcome.ok) return json({ luotu: outcome.luotu }, 201);
    return json({ error: "Create failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Kumoa API-avain. Body: `{ id }`. */
export const kumoaApiAvainFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const input = parseBody(data) as { id?: unknown } | null;
    const id = typeof input?.id === "number" ? input.id : Number.NaN;
    if (!Number.isFinite(id)) return json({ error: "Invalid id" }, 422);
    const { revokeApiAvain } = await import("../../../server/apiAvaimetAdmin.server");
    const outcome = await revokeApiAvain(id, entraHeaders(getRequest()));
    if (outcome.ok) return json({ ok: true });
    if (outcome.status === 404) return json({ error: "Not found" }, 404);
    return json({ error: "Revoke failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });
