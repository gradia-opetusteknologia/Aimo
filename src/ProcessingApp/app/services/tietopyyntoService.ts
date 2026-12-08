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
 * GDPR-tietopyynnön kyselykerros. Kokoaa
 * käyttäjästä tallennetut **omat henkilötiedot** (opiskelijan näkökulma):
 * identiteetti (`aimo_users`), keskeneräinen istunto (`istunnon_tila`),
 * profiiliin muistetut esitiedot (`kayttajan_esitiedot`), valmis raportti
 * (`raportit`) sekä aktiivisen istunnon haastatteluanalytiikka
 * (`haastattelu_analytiikka` + `tunnistustulokset`, linkitettynä `thread_id`:llä).
 *
 * Rajaukset (tarkoituksellisesti pois):
 *  - Pääkäyttäjätoimintojen audit-lokit (`api_avaimet`, `tutkintokonfiguraatio*`,
 *    `teema`/`llm_asetukset`/`saavutettavuusseloste` -muokkaajat) — operatiivisia
 *    lokeja, eivät opiskelijan henkilötietoa.
 *  - PDF-binäärit — vain tallennetut kieliversiot ilmoitetaan.
 *  - Valmistuneiden raporttien anonymisoitu analytiikka — `istunnon_tila` ja sen
 *    `thread_id` poistetaan raportin valmistuessa, joten anonyymiä analytiikkaa
 *    ei voida enää luotettavasti yhdistää käyttäjään.
 *
 * LangGraph-checkpointerin välitilasta otetaan mukaan vain hylätyt viestit
 * (`hylatytViestit`): muu käyttäjälle näkyvä keskustelu sisältyy jo
 * `istunnon_tila.historia`-kenttään, josta hylätyt on suodatettu pois.
 */

import type {
  Kieli,
  TietopyyntoAnalytiikka,
  TietopyyntoHylattyViesti,
  TietopyyntoIstunto,
  TietopyyntoKayttaja,
  TietopyyntoMuistetutEsitiedot,
  TietopyyntoRaportti,
  TietopyyntoVastaus,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { sql } from "drizzle-orm";
import { database } from "../database/context";
import { initCheckpointer } from "../langgraph/checkpointer";
import { piilotetutIdt } from "../langgraph/historiaSuodatus";
import { retryOnDbTokenExpiry } from "../utils/dbTokenRetry";
import { isRecord } from "./eperusteetTyypit";
import { type AimoUserPerustiedot, haeKayttajatTunnisteella } from "./usersService";

/** Vakioidut rajausselitteet, jotka kuljetetaan myös ladattavassa JSON:ssa. */
const RAJOITUKSET: readonly string[] = [
  "Raportti kattaa käyttäjän omat henkilötiedot: identiteetin, keskeneräisen istunnon (myös haastattelun välitilaan jääneet hylätyt viestit), profiiliin muistetut esitiedot, valmiin raportin sekä aktiivisen istunnon haastatteluanalytiikan.",
  "Raportti ei sisällä pääkäyttäjätoimintojen audit-lokeja (esim. API-avainten luonti tai tutkintokonfiguraation muokkaukset).",
  "Raportti ei sisällä PDF-tiedostojen binääristä sisältöä; tallennetut kieliversiot ilmoitetaan erikseen.",
  "Valmistuneiden raporttien anonymisoitua haastatteluanalytiikkaa ei voida yhdistää käyttäjään istunnon poiston jälkeen.",
  "Tietopyyntö ei poista käyttäjän tietoja; poistot hoidetaan säilytysaikojen tai erillisen IT-toimenpiteen kautta.",
];

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value == null ? "" : String(value);
}

function mapIstunto(r: Record<string, unknown>): TietopyyntoIstunto {
  return {
    threadId: r.thread_id == null ? null : String(r.thread_id),
    vaihe: String(r.vaihe ?? ""),
    kieli: String(r.kieli ?? ""),
    tutkintoId: r.tutkinto_id == null ? null : Number(r.tutkinto_id),
    profiiliId: r.profiili_id == null ? null : Number(r.profiili_id),
    osaamisalaKoodi: r.osaamisala_koodi == null ? null : String(r.osaamisala_koodi),
    tutkintonimikeKoodi: r.tutkintonimike_koodi == null ? null : String(r.tutkintonimike_koodi),
    esitietolomakeSivu: r.esitietolomake_sivu == null ? null : String(r.esitietolomake_sivu),
    esitietolomake: r.esitietolomake ?? null,
    suunnitelma: r.suunnitelma ?? null,
    historia: r.historia ?? null,
    tunnistetutOsaamiset: r.tunnistetut_osaamiset ?? null,
    hylatytViestit: [],
    version: Number(r.version ?? 0),
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

function mapMuistetutEsitiedot(r: Record<string, unknown>): TietopyyntoMuistetutEsitiedot {
  return {
    esitiedot: r.esitiedot ?? null,
    tutkintoId: r.tutkinto_id == null ? null : Number(r.tutkinto_id),
    skeemaVersio: Number(r.skeema_versio ?? 0),
    paivitettyAt: toIso(r.paivitetty_at),
  };
}

function mapRaportti(r: Record<string, unknown>): TietopyyntoRaportti {
  const pdfKielet: Kieli[] = [];
  if (r.pdf_fi) pdfKielet.push("fi");
  if (r.pdf_sv) pdfKielet.push("sv");
  if (r.pdf_en) pdfKielet.push("en");
  return {
    id: Number(r.id),
    kohdeTutkintoId: Number(r.kohde_tutkinto_id),
    kohdeOsaamisalaKoodi:
      r.kohde_osaamisala_koodi == null ? null : String(r.kohde_osaamisala_koodi),
    alkuperainenKieli: String(r.alkuperainen_kieli ?? ""),
    raporttiData: r.raportti_data ?? null,
    pdfKielet,
    valmistunutAt: toIso(r.valmistunut_at),
  };
}

/** Aktiivisen istunnon haastatteluanalytiikka (thread_id tunnetaan vain luonnokselle). */
async function haeAnalytiikka(threadId: string): Promise<TietopyyntoAnalytiikka> {
  const db = database();
  const [haRes, ttRes] = await Promise.all([
    db.execute(sql`SELECT * FROM haastattelu_analytiikka WHERE "thread_id" = ${threadId}`),
    db.execute(sql`SELECT * FROM tunnistustulokset WHERE "thread_id" = ${threadId} ORDER BY "id"`),
  ]);
  const haRow = (haRes.rows?.[0] as Record<string, unknown> | undefined) ?? null;
  return {
    threadId,
    haastattelu: haRow,
    tunnistustulokset: (ttRes.rows ?? []) as Record<string, unknown>[],
  };
}

/**
 * Lukee säikeen välitilasta käyttäjän hylätyt viestit (`hiddenMessageIds`).
 * Palauttaa `null`, jos välitilaa ei voitu lukea, jotta tietopyyntö ei
 * hiljaisesti väitä hylättyjä viestejä olemattomiksi.
 */
async function haeHylatytViestit(threadId: string): Promise<TietopyyntoHylattyViesti[] | null> {
  try {
    const cp = await initCheckpointer();
    const tuple = await retryOnDbTokenExpiry(() =>
      cp.getTuple({ configurable: { thread_id: threadId } }),
    );
    if (!tuple) return [];
    const arvot = tuple.checkpoint.channel_values as Record<string, unknown>;
    const piilotetut = piilotetutIdt(arvot.hiddenMessageIds);
    if (piilotetut.size === 0) return [];
    const historia = Array.isArray(arvot.keskusteluHistoria) ? arvot.keskusteluHistoria : [];
    return historia
      .filter(
        (m): m is Record<string, unknown> =>
          isRecord(m) && m.role === "user" && piilotetut.has(String(m.id ?? "")),
      )
      .map((m) => ({
        date: toIso(m.date),
        aihe: typeof m.aihe === "string" ? m.aihe : "",
        viesti: typeof m.viesti === "string" ? m.viesti : "",
      }));
  } catch (e) {
    logger.warn(
      "GDPR-tietopyyntö: välitilan hylättyjä viestejä ei voitu lukea",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}

/** Kokoaa yhden käyttäjän henkilötiedot kaikista olennaisista tauluista. */
export async function haeKayttajanTiedot(
  perustiedot: AimoUserPerustiedot,
): Promise<TietopyyntoKayttaja> {
  const db = database();
  const aimoUserId = perustiedot.aimoUserId;

  const [istuntoRes, raporttiRes, esitiedotRes] = await Promise.all([
    db.execute(sql`
      SELECT "thread_id", "vaihe", "kieli", "tutkinto_id", "profiili_id", "osaamisala_koodi",
             "tutkintonimike_koodi", "esitietolomake_sivu", "esitietolomake", "suunnitelma",
             "historia", "tunnistetut_osaamiset", "version", "created_at", "updated_at"
      FROM "istunnon_tila"
      WHERE "omistaja_aimo_user_id" = ${aimoUserId}
    `),
    db.execute(sql`
      SELECT "id", "kohde_tutkinto_id", "kohde_osaamisala_koodi", "alkuperainen_kieli",
             "raportti_data",
             ("pdf_fi" IS NOT NULL) AS "pdf_fi",
             ("pdf_sv" IS NOT NULL) AS "pdf_sv",
             ("pdf_en" IS NOT NULL) AS "pdf_en",
             "valmistunut_at"
      FROM "raportit"
      WHERE "omistaja_aimo_user_id" = ${aimoUserId}
    `),
    db.execute(sql`
      SELECT "esitiedot", "tutkinto_id", "skeema_versio", "paivitetty_at"
      FROM "kayttajan_esitiedot"
      WHERE "aimo_user_id" = ${aimoUserId}
    `),
  ]);

  const istuntoRow = istuntoRes.rows?.[0] as Record<string, unknown> | undefined;
  const keskenerainenIstunto = istuntoRow ? mapIstunto(istuntoRow) : null;
  const raporttiRow = raporttiRes.rows?.[0] as Record<string, unknown> | undefined;
  const raportti = raporttiRow ? mapRaportti(raporttiRow) : null;
  const esitiedotRow = esitiedotRes.rows?.[0] as Record<string, unknown> | undefined;
  const muistetutEsitiedot = esitiedotRow ? mapMuistetutEsitiedot(esitiedotRow) : null;

  // Analytiikka ja välitila voidaan yhdistää käyttäjään vain aktiivisen
  // istunnon thread_id:llä.
  const threadId = keskenerainenIstunto?.threadId ?? null;
  const [analytiikka, hylatytViestit] = threadId
    ? await Promise.all([haeAnalytiikka(threadId), haeHylatytViestit(threadId)])
    : [null, []];
  if (keskenerainenIstunto) keskenerainenIstunto.hylatytViestit = hylatytViestit;

  return {
    kayttaja: {
      aimoUserId: perustiedot.aimoUserId,
      entraOid: perustiedot.entraOid,
      entraUpn: perustiedot.entraUpn,
      uiKieli: perustiedot.uiKieli,
      kyselyKieli: perustiedot.kyselyKieli,
      createdAt: perustiedot.createdAt,
      lastSeenAt: perustiedot.lastSeenAt,
    },
    keskenerainenIstunto,
    muistetutEsitiedot,
    raportti,
    analytiikka,
  };
}

/**
 * Muodostaa GDPR-tietopyynnön: resolvoi tunnisteen käyttäjä(t) ja kokoaa
 * kunkin henkilötiedot. Tyhjä `kayttajat`-lista tarkoittaa, ettei tunnisteella
 * löytynyt käyttäjää.
 */
export async function haeTietopyynto(tunniste: string): Promise<TietopyyntoVastaus> {
  const arvo = tunniste.trim();
  const perustiedot = await haeKayttajatTunnisteella(arvo);
  const kayttajat: TietopyyntoKayttaja[] = [];
  for (const p of perustiedot) {
    kayttajat.push(await haeKayttajanTiedot(p));
  }
  if (perustiedot.length > 1) {
    logger.info(`GDPR-tietopyyntö: tunnisteella löytyi ${perustiedot.length} käyttäjää.`);
  }
  return {
    tunniste: arvo,
    haettuAt: new Date().toISOString(),
    kayttajat,
    rajoitukset: [...RAJOITUKSET],
  };
}
