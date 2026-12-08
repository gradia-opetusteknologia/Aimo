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
 * Pääkäyttäjän tutkintojen hallinnan palvelinpuolen BFF-logiikka.
 * UIApp ei avaa omaa DB-yhteyttä, vaan kaikki kulkee ProcessingAppin sisäisten
 * admin-rajapintojen kautta (`/api/internal/admin/tutkinnot...`). Identiteetti
 * välitetään `entra`-otsakkeilla auditia varten; varsinainen
 * pääkäyttäjävaltuutus tehdään serverFn-kerroksen `adminFnMiddleware`-portilla.
 */

import type {
  AdminTutkintoListItem,
  Koulutustyyppi,
  ProfiiliDetail,
  TotsuKatalogiResponse,
  TutkintoKatalogiResponse,
  TutkintoPaivitysDiff,
  TutkintoPaivitysTarkistus,
} from "@ostu/models";
import {
  AdminTutkintoListResponse as AdminTutkintoListResponseSchema,
  ProfiiliDetail as ProfiiliDetailSchema,
  ProfiiliSave as ProfiiliSaveSchema,
  TotsuKatalogiResponse as TotsuKatalogiResponseSchema,
  TutkintoKatalogiResponse as TutkintoKatalogiResponseSchema,
  TutkintoPaivitysDiff as TutkintoPaivitysDiffSchema,
  TutkintoPaivitysTarkistus as TutkintoPaivitysTarkistusSchema,
  TutkintoSave as TutkintoSaveSchema,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { processingAppFetch } from "~/api/fetchUtils";

const BASE = "/api/internal/admin/tutkinnot";

/** Lyhyt aikakatkaisu kevyille DB-luvuille (lista/detail/poisto). */
const READ_TIMEOUT_MS = 10_000;
/** Pidempi aikakatkaisu ePerusteet/TOTSU-verkkohaun sisältäville operaatioille. */
const FETCH_TIMEOUT_MS = 30_000;

type Entra = Record<string, string>;

function jsonHeaders(entra: Entra): Record<string, string> {
  return { ...entra, Accept: "application/json" };
}

function warnIfNoIdentity(entra: Entra, op: string): void {
  if (!entra["x-entra-oid"]) {
    logger.warn(
      `Tutkinnot (admin): x-entra-oid puuttuu (${op}) — ProcessingApp hylkää pyynnön (401). ` +
        "Tarkista että Easy Auth -principal välittyy.",
    );
  }
}

// -----------------------------------------------------------------------------
// Luku
// -----------------------------------------------------------------------------

/** Lista pääkäyttäjän hallintanäkymälle. Heittää, jos upstream ei vastaa OK. */
export async function listaaTutkinnot(entra: Entra): Promise<AdminTutkintoListItem[]> {
  const res = await processingAppFetch(
    BASE,
    { method: "GET", headers: jsonHeaders(entra) },
    READ_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = AdminTutkintoListResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Tutkintolistavastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/** Hae yhden profiilin täydet tiedot. `null` jos 404. */
export async function haeProfiili(
  entra: Entra,
  profiiliId: number,
): Promise<ProfiiliDetail | null> {
  const res = await processingAppFetch(
    `${BASE}/${encodeURIComponent(String(profiiliId))}`,
    { method: "GET", headers: jsonHeaders(entra) },
    READ_TIMEOUT_MS,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = ProfiiliDetailSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Profiilivastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/**
 * Tarkista onko OPH/ePerusteet-lähteessä paikallista kopiota uudempi versio.
 * Peruste ja TOTSU ovat tutkinnon tasolla, joten tarkistus tehdään tutkinnon
 * (perusteen) id:llä.
 */
export async function tarkistaPaivitykset(
  entra: Entra,
  tutkintoId: string,
): Promise<TutkintoPaivitysTarkistus | null> {
  const res = await processingAppFetch(
    `${BASE}/${encodeURIComponent(tutkintoId)}/paivitykset`,
    { method: "GET", headers: jsonHeaders(entra) },
    FETCH_TIMEOUT_MS,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = TutkintoPaivitysTarkistusSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Päivitystarkistusvastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/**
 * Laske tutkinnon ePerusteet-päivityksen itemoitu diff (lisätyt/poistetut
 * osaamisalat, osat ja nimikkeet sekä muuttuvat metatiedot). `null` jos 404.
 */
export async function laskeDiff(
  entra: Entra,
  tutkintoId: string,
): Promise<TutkintoPaivitysDiff | null> {
  const res = await processingAppFetch(
    `${BASE}?diff=${encodeURIComponent(tutkintoId)}`,
    { method: "GET", headers: jsonHeaders(entra) },
    FETCH_TIMEOUT_MS,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = TutkintoPaivitysDiffSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Diff-vastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/**
 * Hae uuden profiilin pohja tutkinnon tallennetusta datasta (kaikki osaamisalat/
 * osat/nimikkeet oletuksena käytössä). `null` jos 404.
 */
export async function haeTutkintoPohja(
  entra: Entra,
  tutkintoId: string,
): Promise<ProfiiliDetail | null> {
  const res = await processingAppFetch(
    `${BASE}?pohja=${encodeURIComponent(tutkintoId)}`,
    { method: "GET", headers: jsonHeaders(entra) },
    READ_TIMEOUT_MS,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = ProfiiliDetailSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Pohjavastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/** ePerusteet-katalogihaku (wizard sivu 1). */
export async function haeKatalogi(
  entra: Entra,
  params: {
    nimi?: string;
    sivu?: number;
    sivukoko?: number;
    naytaVanhentuneet?: boolean;
    tyypit?: Koulutustyyppi[];
    /** `true`: hae koko katalogi yhtenä (välimuistitettuna) vastauksena. */
    koko?: boolean;
  },
): Promise<TutkintoKatalogiResponse> {
  const q = new URLSearchParams();
  if (params.koko) q.set("koko", "true");
  if (params.nimi?.trim()) q.set("nimi", params.nimi.trim());
  if (params.sivu != null) q.set("sivu", String(params.sivu));
  if (params.sivukoko != null) q.set("sivukoko", String(params.sivukoko));
  if (params.naytaVanhentuneet) q.set("naytaVanhentuneet", "true");
  if (params.tyypit?.length) q.set("tyypit", params.tyypit.join(","));

  const res = await processingAppFetch(
    `${BASE}/katalogi?${q.toString()}`,
    { method: "GET", headers: jsonHeaders(entra) },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = TutkintoKatalogiResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Katalogivastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/** TOTSU-haku (wizard sivu 2). */
export async function haeTotsut(
  entra: Entra,
  params: { perusteId: string; nimi?: string; sivu?: number; sivukoko?: number },
): Promise<TotsuKatalogiResponse> {
  const q = new URLSearchParams();
  q.set("perusteId", params.perusteId);
  if (params.nimi?.trim()) q.set("nimi", params.nimi.trim());
  if (params.sivu != null) q.set("sivu", String(params.sivu));
  if (params.sivukoko != null) q.set("sivukoko", String(params.sivukoko));

  const res = await processingAppFetch(
    `${BASE}/totsut?${q.toString()}`,
    { method: "GET", headers: jsonHeaders(entra) },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = TotsuKatalogiResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("TOTSU-vastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/** Esikatsele peruste (+ valinnainen TOTSU) ePerusteetista ilman tallennusta. */
export async function esikatsele(
  entra: Entra,
  id: string,
  totsuId: string | null,
): Promise<ProfiiliDetail> {
  const q = new URLSearchParams();
  q.set("id", id);
  if (totsuId) q.set("totsuId", totsuId);

  const res = await processingAppFetch(
    `${BASE}/esikatselu?${q.toString()}`,
    { method: "GET", headers: jsonHeaders(entra) },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = ProfiiliDetailSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Esikatseluvastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

// -----------------------------------------------------------------------------
// Kirjoitus
// -----------------------------------------------------------------------------

export type SaveOutcome =
  | { ok: true; detail: ProfiiliDetail }
  | { ok: false; status: 422; formError: string }
  | { ok: false; status: 502; upstreamStatus?: number };

export type CreateTutkintoOutcome =
  | { ok: true; id: string }
  | { ok: false; status: 422; formError: string }
  | { ok: false; status: 502; upstreamStatus?: number };

/**
 * Luo uusi tutkinto (peruste + valinnainen TOTSU) tutkinnon tasolle. Profiilit
 * lisätään erikseen `tallennaProfiili`-kutsulla.
 */
export async function luoTutkinto(
  entra: Entra,
  input: { perusteId: string; totsuId: string | null },
): Promise<CreateTutkintoOutcome> {
  const parsed = TutkintoSaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 422, formError: "Virheellinen pyyntö. Tarkista valinnat." };
  }
  warnIfNoIdentity(entra, "create-tutkinto");
  const res = await processingAppFetch(
    BASE,
    {
      method: "POST",
      headers: { ...entra, "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.error(
      `Tutkinnot (admin): tutkinnon luonti epäonnistui status=${res.status} body=${detail.slice(0, 500)}`,
    );
    return { ok: false, status: 502, upstreamStatus: res.status };
  }
  const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : null;
  if (!id) {
    logger.error("Tutkinnot (admin): tutkinnon luontivastaus ei sisältänyt id:tä");
    return { ok: false, status: 502 };
  }
  return { ok: true, id };
}

/**
 * Luo uusi tai päivitä olemassa oleva profiili. Profiili kuuluu olemassa olevan
 * tutkinnon alle; peruste ja TOTSU tulevat tutkinnon tasolta. Muokkauksessa
 * `profiiliId` on pakollinen.
 */
export async function tallennaProfiili(
  entra: Entra,
  input: unknown,
  mode: "create" | "update",
): Promise<SaveOutcome> {
  const parsed = ProfiiliSaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 422, formError: "Virheellinen pyyntö. Tarkista valinnat." };
  }
  warnIfNoIdentity(entra, mode);

  const path =
    mode === "create" ? BASE : `${BASE}/${encodeURIComponent(String(parsed.data.profiiliId))}`;
  const method = mode === "create" ? "POST" : "PUT";
  const res = await processingAppFetch(
    path,
    {
      method,
      headers: { ...entra, "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.error(
      `Tutkinnot (admin): tallennus epäonnistui status=${res.status} body=${detail.slice(0, 500)}`,
    );
    return { ok: false, status: 502, upstreamStatus: res.status };
  }
  const savedParsed = ProfiiliDetailSchema.safeParse(await res.json());
  if (!savedParsed.success) {
    logger.error("Tutkinnot (admin): tallennusvastaus ei vastaa odotettua muotoa");
    return { ok: false, status: 502 };
  }
  return { ok: true, detail: savedParsed.data };
}

/**
 * Aseta tutkinnon profiilien keskinäinen järjestys. `jarjestys` = profiilien
 * id:t haluttuun näyttöjärjestykseen. `false` jos 404.
 */
export async function jarjestaProfiilit(
  entra: Entra,
  tutkintoId: string,
  jarjestys: number[],
): Promise<boolean> {
  warnIfNoIdentity(entra, "reorder");
  const res = await processingAppFetch(
    BASE,
    {
      method: "PUT",
      headers: { ...entra, "Content-Type": "application/json" },
      body: JSON.stringify({ tutkintoId, jarjestys }),
    },
    READ_TIMEOUT_MS,
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  return true;
}

/** Kloonaa profiili uudeksi profiiliksi saman tutkinnon alle. `null` jos 404. */
export async function kloonaaProfiili(
  entra: Entra,
  profiiliId: number,
): Promise<ProfiiliDetail | null> {
  warnIfNoIdentity(entra, "clone");
  const res = await processingAppFetch(
    `${BASE}/${encodeURIComponent(String(profiiliId))}`,
    { method: "POST", headers: { ...entra, Accept: "application/json" } },
    FETCH_TIMEOUT_MS,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const parsed = ProfiiliDetailSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error("Kloonausvastaus ei vastaa odotettua muotoa");
  return parsed.data;
}

/**
 * Päivitä tutkinnon (perusteen) data uudelleen ePerusteetista lähdekohtaisesti.
 * `kind` = `peruste` (ePerusteet) tai `totsu` (ePerusteet-AMOSAA). Päivitys
 * reconciloi kaikkien tutkinnon profiilien valinnat. `false` jos 404.
 */
export async function paivitaTutkinto(
  entra: Entra,
  tutkintoId: string,
  kind: "peruste" | "totsu",
): Promise<boolean> {
  warnIfNoIdentity(entra, "refresh");
  const res = await processingAppFetch(
    `${BASE}/${encodeURIComponent(tutkintoId)}/refresh?kind=${kind}`,
    { method: "POST", headers: { ...entra, Accept: "application/json" } },
    FETCH_TIMEOUT_MS,
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  return true;
}

/** Hae kuinka monta keskeneräistä kyselyä viittaa profiiliin (poiston varoitus). */
export async function haeProfiilinKaytto(
  entra: Entra,
  profiiliId: number,
): Promise<{ keskenerasia: number }> {
  const res = await processingAppFetch(
    `${BASE}/${encodeURIComponent(String(profiiliId))}/kaytto`,
    { method: "GET", headers: jsonHeaders(entra) },
    READ_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const body = (await res.json()) as { keskenerasia?: unknown };
  const n = typeof body?.keskenerasia === "number" ? body.keskenerasia : 0;
  return { keskenerasia: Number.isFinite(n) && n > 0 ? n : 0 };
}

/** Hae kuinka monta keskeneräistä kyselyä viittaa tutkinnon profiileihin. */
export async function haeTutkinnonKaytto(
  entra: Entra,
  tutkintoId: string,
): Promise<{ keskenerasia: number }> {
  const res = await processingAppFetch(
    `${BASE}?kaytto=${encodeURIComponent(tutkintoId)}`,
    { method: "GET", headers: jsonHeaders(entra) },
    READ_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  const body = (await res.json()) as { keskenerasia?: unknown };
  const n = typeof body?.keskenerasia === "number" ? body.keskenerasia : 0;
  return { keskenerasia: Number.isFinite(n) && n > 0 ? n : 0 };
}

/** Poista profiili (pehmeä). `false` jos 404. */
export async function poistaProfiili(entra: Entra, profiiliId: number): Promise<boolean> {
  warnIfNoIdentity(entra, "delete-profiili");
  const res = await processingAppFetch(
    `${BASE}/${encodeURIComponent(String(profiiliId))}`,
    { method: "DELETE", headers: { ...entra, Accept: "application/json" } },
    READ_TIMEOUT_MS,
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  return true;
}

/** Poista tutkinto ja kaikki sen profiilit (pehmeä). `false` jos 404. */
export async function poistaTutkinto(entra: Entra, tutkintoId: string): Promise<boolean> {
  warnIfNoIdentity(entra, "delete");
  const res = await processingAppFetch(
    `${BASE}?tutkintoId=${encodeURIComponent(tutkintoId)}`,
    { method: "DELETE", headers: { ...entra, Accept: "application/json" } },
    READ_TIMEOUT_MS,
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  return true;
}
