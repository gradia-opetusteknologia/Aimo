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

/**
 * Pääkäyttäjän tutkintojen hallinnan server-funktiot. Jokainen vaatii
 * `Admin`-roolin (`adminFnMiddleware`) ja delegoi raskaan logiikan jaettuun
 * `tutkinnotAdmin.server`-moduuliin, joka kutsuu ProcessingAppia. Server-moduuli
 * ladataan dynaamisesti handlerin sisällä, jottei se päädy selainbundleen.
 */

import type { Koulutustyyppi } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { entraHeaders, getEntraIdentity } from "~/auth/serverAuth";
import { adminFnMiddleware } from "~/auth/serverFnAuth";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * Logita niellyn virheen todellinen syy (esim. "ProcessingApp vastasi statuksella
 * 503") ja palauta käyttäjälle geneerinen virhevastaus. Ilman tätä server-fn:n
 * `catch`-lohkot hukkasivat virheen täysin, jolloin 502:n syytä ei voinut nähdä
 * UIApp-lokista.
 */
function fail(op: string, e: unknown, body: unknown, status = 502): Response {
  logger.error(`adminTutkinnot ${op} epäonnistui: ${e instanceof Error ? e.message : String(e)}`);
  return json(body, status);
}

function parseBody(data: string | undefined): Record<string, unknown> {
  if (!data) return {};
  try {
    const v = JSON.parse(data);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** Pyynnön tekijä audit-lokia varten (EntraUpn, tai EntraOid jos UPN puuttuu). */
function auditActor(): string {
  const id = getEntraIdentity(getRequest());
  return id?.upn ?? id?.oid ?? "?";
}

/** Kevyt audit-rivi pääkäyttäjän lukutoiminnosta (kuka katsoi mitä). */
function auditRead(op: string, detail: string): void {
  logger.info(`[admin-audit] type=read op=${op} actor=${auditActor()} ${detail}`);
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

const KOULUTUSTYYPIT: readonly string[] = [
  "perustutkinto",
  "ammattitutkinto",
  "erikoisammattitutkinto",
];

/** Validoi tyyppisuodatin (PT/AT/EAT). Tuntemattomat ohitetaan; tyhjä = ei rajausta. */
function tyypitArg(v: unknown): Koulutustyyppi[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter(
    (x): x is Koulutustyyppi => typeof x === "string" && KOULUTUSTYYPIT.includes(x),
  );
  return out.length ? out : undefined;
}

/** Lista tutkinnoista (hallinta). */
export const listTutkinnotAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .handler(async () => {
    try {
      const { listaaTutkinnot } = await import("../../../server/tutkinnotAdmin.server");
      return json({ items: await listaaTutkinnot(entraHeaders(getRequest())) });
    } catch (e) {
      return fail("listTutkinnot", e, { error: "Upstream unavailable" });
    }
  });

/** Yhden profiilin täydet tiedot (muokkaus). */
export const getProfiiliAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const profiiliId = num(parseBody(data).profiiliId);
    if (profiiliId === undefined) return json({ error: "Puuttuva profiiliId" }, 400);
    auditRead("getProfiiliAdminFn", `profiiliId=${profiiliId}`);
    try {
      const { haeProfiili } = await import("../../../server/tutkinnotAdmin.server");
      const detail = await haeProfiili(entraHeaders(getRequest()), profiiliId);
      if (!detail) return json({ error: "Not found" }, 404);
      return json({ detail });
    } catch (e) {
      return fail("getProfiili", e, { error: "Upstream unavailable" });
    }
  });

/**
 * Tarkista onko OPH/ePerusteet-lähteessä paikallista kopiota uudempi versio.
 * Peruste ja TOTSU ovat tutkinnon tasolla, joten tarkistus tehdään tutkinnon
 * (perusteen) id:llä.
 */
export const checkTutkintoPaivityksetAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const tutkintoId = str(parseBody(data).tutkintoId);
    if (!tutkintoId) return json({ error: "Puuttuva tutkintoId" }, 400);
    auditRead("checkTutkintoPaivityksetAdminFn", `tutkintoId=${tutkintoId}`);
    try {
      const { tarkistaPaivitykset } = await import("../../../server/tutkinnotAdmin.server");
      const tarkistus = await tarkistaPaivitykset(entraHeaders(getRequest()), tutkintoId);
      if (!tarkistus) return json({ error: "Not found" }, 404);
      return json({ tarkistus });
    } catch (e) {
      return fail("checkTutkintoPaivitykset", e, { error: "Upstream unavailable" });
    }
  });

/** Tutkinnon ePerusteet-päivityksen itemoitu diff (esikatselu ennen päivitystä). */
export const getTutkintoDiffAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const tutkintoId = str(parseBody(data).tutkintoId);
    if (!tutkintoId) return json({ error: "Puuttuva tutkintoId" }, 400);
    auditRead("getTutkintoDiffAdminFn", `tutkintoId=${tutkintoId}`);
    try {
      const { laskeDiff } = await import("../../../server/tutkinnotAdmin.server");
      const diff = await laskeDiff(entraHeaders(getRequest()), tutkintoId);
      if (!diff) return json({ error: "Not found" }, 404);
      return json({ diff });
    } catch (e) {
      return fail("getTutkintoDiff", e, { error: "Upstream unavailable" });
    }
  });

/** Uuden profiilin pohja tutkinnon tallennetusta datasta (kaikki valinnat käytössä). */
export const getTutkintoPohjaAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const tutkintoId = str(parseBody(data).tutkintoId);
    if (!tutkintoId) return json({ error: "Puuttuva tutkintoId" }, 400);
    auditRead("getTutkintoPohjaAdminFn", `tutkintoId=${tutkintoId}`);
    try {
      const { haeTutkintoPohja } = await import("../../../server/tutkinnotAdmin.server");
      const detail = await haeTutkintoPohja(entraHeaders(getRequest()), tutkintoId);
      if (!detail) return json({ error: "Not found" }, 404);
      return json({ detail });
    } catch (e) {
      return fail("getTutkintoPohja", e, { error: "Upstream unavailable" });
    }
  });

/** ePerusteet-katalogihaku (wizard sivu 1). */
export const katalogiTutkinnotAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const b = parseBody(data);
    auditRead(
      "katalogiTutkinnotAdminFn",
      `nimi=${str(b.nimi) || "-"} sivu=${num(b.sivu) ?? "-"} tyypit=${(tyypitArg(b.tyypit) ?? []).join("|") || "-"}`,
    );
    try {
      const { haeKatalogi } = await import("../../../server/tutkinnotAdmin.server");
      const result = await haeKatalogi(entraHeaders(getRequest()), {
        nimi: str(b.nimi) || undefined,
        sivu: num(b.sivu),
        sivukoko: num(b.sivukoko),
        naytaVanhentuneet: b.naytaVanhentuneet === true,
        tyypit: tyypitArg(b.tyypit),
        koko: b.koko === true,
      });
      return json({ result });
    } catch (e) {
      return fail("haeKatalogi", e, { error: "Upstream unavailable" });
    }
  });

/** TOTSU-haku (wizard sivu 2). */
export const totsutAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const b = parseBody(data);
    const perusteId = str(b.perusteId);
    if (!perusteId) return json({ error: "Puuttuva perusteId" }, 400);
    auditRead("totsutAdminFn", `perusteId=${perusteId} nimi=${str(b.nimi) || "-"}`);
    try {
      const { haeTotsut } = await import("../../../server/tutkinnotAdmin.server");
      const result = await haeTotsut(entraHeaders(getRequest()), {
        perusteId,
        nimi: str(b.nimi) || undefined,
        sivu: num(b.sivu),
        sivukoko: num(b.sivukoko),
      });
      return json({ result });
    } catch (e) {
      return fail("haeTotsut", e, { error: "Upstream unavailable" });
    }
  });

/** Esikatsele peruste (+ valinnainen TOTSU) ilman tallennusta. */
export const esikatseleTutkintoAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const b = parseBody(data);
    const id = str(b.id);
    if (!id) return json({ error: "Puuttuva id" }, 400);
    auditRead("esikatseleTutkintoAdminFn", `id=${id} totsuId=${str(b.totsuId) || "-"}`);
    try {
      const { esikatsele } = await import("../../../server/tutkinnotAdmin.server");
      const detail = await esikatsele(entraHeaders(getRequest()), id, str(b.totsuId) || null);
      return json({ detail });
    } catch (e) {
      return fail("esikatseleTutkinto", e, { error: "Upstream unavailable" });
    }
  });

/** Luo uusi tutkinto (peruste + valinnainen TOTSU). Profiilit lisätään erikseen. */
export const createTutkintoAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const b = parseBody(data);
    const perusteId = str(b.perusteId);
    if (!perusteId) return json({ error: "Puuttuva perusteId" }, 400);
    const totsuId = str(b.totsuId) || null;
    const { luoTutkinto } = await import("../../../server/tutkinnotAdmin.server");
    const outcome = await luoTutkinto(entraHeaders(getRequest()), { perusteId, totsuId });
    if (outcome.ok) return json({ id: outcome.id });
    if (outcome.status === 422) return json({ formError: outcome.formError }, 422);
    return json({ error: "Save failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Luo uusi profiili olemassa olevan tutkinnon alle. */
export const createProfiiliAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const { tallennaProfiili } = await import("../../../server/tutkinnotAdmin.server");
    const outcome = await tallennaProfiili(entraHeaders(getRequest()), parseBody(data), "create");
    if (outcome.ok) return json({ detail: outcome.detail });
    if (outcome.status === 422) return json({ formError: outcome.formError }, 422);
    return json({ error: "Save failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Päivitä olemassa oleva profiili (peruste lukittu). */
export const updateProfiiliAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const { tallennaProfiili } = await import("../../../server/tutkinnotAdmin.server");
    const outcome = await tallennaProfiili(entraHeaders(getRequest()), parseBody(data), "update");
    if (outcome.ok) return json({ detail: outcome.detail });
    if (outcome.status === 422) return json({ formError: outcome.formError }, 422);
    return json({ error: "Save failed", upstreamStatus: outcome.upstreamStatus }, 502);
  });

/** Kloonaa profiili uudeksi profiiliksi saman tutkinnon alle. */
export const kloonaaProfiiliAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const profiiliId = num(parseBody(data).profiiliId);
    if (profiiliId === undefined) return json({ error: "Puuttuva profiiliId" }, 400);
    try {
      const { kloonaaProfiili } = await import("../../../server/tutkinnotAdmin.server");
      const detail = await kloonaaProfiili(entraHeaders(getRequest()), profiiliId);
      if (!detail) return json({ error: "Not found" }, 404);
      return json({ detail });
    } catch (e) {
      return fail("kloonaaProfiili", e, { error: "Clone failed" });
    }
  });

/** Aseta tutkinnon profiilien keskinäinen järjestys (ylös/alas-siirrot). */
export const jarjestaProfiilitAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const b = parseBody(data);
    const tutkintoId = str(b.tutkintoId);
    const jarjestys = Array.isArray(b.jarjestys)
      ? b.jarjestys.filter((x): x is number => typeof x === "number" && Number.isFinite(x))
      : [];
    if (!tutkintoId) return json({ error: "Puuttuva tutkintoId" }, 400);
    if (jarjestys.length === 0) return json({ error: "Puuttuva jarjestys" }, 400);
    try {
      const { jarjestaProfiilit } = await import("../../../server/tutkinnotAdmin.server");
      const ok = await jarjestaProfiilit(entraHeaders(getRequest()), tutkintoId, jarjestys);
      if (!ok) return json({ error: "Not found" }, 404);
      return json({ ok: true });
    } catch (e) {
      return fail("jarjestaProfiilit", e, { error: "Reorder failed" });
    }
  });

/**
 * Päivitä tutkinnon (perusteen) data uudelleen ePerusteetista. `kind` = `peruste`
 * (ePerusteet) tai `totsu` (ePerusteet-AMOSAA). Reconciloi kaikkien profiilien
 * valinnat tutkinnon alla.
 */
export const refreshTutkintoAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const b = parseBody(data);
    const tutkintoId = str(b.tutkintoId);
    if (!tutkintoId) return json({ error: "Puuttuva tutkintoId" }, 400);
    const kind = str(b.kind) === "totsu" ? "totsu" : "peruste";
    try {
      const { paivitaTutkinto } = await import("../../../server/tutkinnotAdmin.server");
      const ok = await paivitaTutkinto(entraHeaders(getRequest()), tutkintoId, kind);
      if (!ok) return json({ error: "Not found" }, 404);
      return json({ ok: true });
    } catch (e) {
      return fail("refreshTutkinto", e, { error: "Refresh failed" });
    }
  });

/** Kuinka monta keskeneräistä kyselyä profiiliin liittyy (poiston varoitus). */
export const getProfiilinKayttoAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const profiiliId = num(parseBody(data).profiiliId);
    if (profiiliId === undefined) return json({ error: "Puuttuva profiiliId" }, 400);
    auditRead("getProfiilinKayttoAdminFn", `profiiliId=${profiiliId}`);
    try {
      const { haeProfiilinKaytto } = await import("../../../server/tutkinnotAdmin.server");
      const kaytto = await haeProfiilinKaytto(entraHeaders(getRequest()), profiiliId);
      return json(kaytto);
    } catch (e) {
      return fail("getProfiilinKaytto", e, { error: "Upstream unavailable" });
    }
  });

/** Kuinka monta keskeneräistä kyselyä koko tutkintoon liittyy (poiston varoitus). */
export const getTutkinnonKayttoAdminFn = createServerFn({ method: "GET" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const id = str(parseBody(data).tutkintoId);
    if (!id) return json({ error: "Puuttuva tutkintoId" }, 400);
    auditRead("getTutkinnonKayttoAdminFn", `tutkintoId=${id}`);
    try {
      const { haeTutkinnonKaytto } = await import("../../../server/tutkinnotAdmin.server");
      const kaytto = await haeTutkinnonKaytto(entraHeaders(getRequest()), id);
      return json(kaytto);
    } catch (e) {
      return fail("getTutkinnonKaytto", e, { error: "Upstream unavailable" });
    }
  });

/** Poista yksittäinen profiili. */
export const deleteProfiiliAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const profiiliId = num(parseBody(data).profiiliId);
    if (profiiliId === undefined) return json({ error: "Puuttuva profiiliId" }, 400);
    try {
      const { poistaProfiili } = await import("../../../server/tutkinnotAdmin.server");
      const ok = await poistaProfiili(entraHeaders(getRequest()), profiiliId);
      if (!ok) return json({ error: "Not found" }, 404);
      return json({ ok: true });
    } catch (e) {
      return fail("poistaProfiili", e, { error: "Delete failed" });
    }
  });

/** Poista koko tutkinto ja kaikki sen profiilit. */
export const deleteTutkintoAdminFn = createServerFn({ method: "POST" })
  .middleware([adminFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const id = str(parseBody(data).tutkintoId);
    if (!id) return json({ error: "Puuttuva tutkintoId" }, 400);
    try {
      const { poistaTutkinto } = await import("../../../server/tutkinnotAdmin.server");
      const ok = await poistaTutkinto(entraHeaders(getRequest()), id);
      if (!ok) return json({ error: "Not found" }, 404);
      return json({ ok: true });
    } catch (e) {
      return fail("poistaTutkinto", e, { error: "Delete failed" });
    }
  });
