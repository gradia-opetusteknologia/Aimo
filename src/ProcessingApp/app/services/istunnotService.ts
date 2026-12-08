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

import type { IstunnonTila, IstunnonTilaUpsertRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { sql } from "drizzle-orm";
import { database } from "../database/context";
import { poistaSaie } from "../langgraph/saikeenPoisto";
import { tallennaEsitiedot } from "./kayttajanEsitiedotService";

/** Palauta jsonb-parametrin SQL-fragmentti (NULL tai `::jsonb`-cast). */
function jsonbParam(value: unknown) {
  return value === null || value === undefined ? sql`NULL` : sql`${JSON.stringify(value)}::jsonb`;
}

function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v ?? "");
}

/** `istunnon_tila`-taulun raakarivi (`SELECT *` / `RETURNING *`). */
type IstuntoRivi = {
  omistaja_aimo_user_id: unknown;
  thread_id: string | null;
  vaihe: IstunnonTila["vaihe"];
  kieli: IstunnonTila["kieli"];
  tutkinto_id: number | null;
  profiili_id: unknown;
  osaamisala_koodi: string | null;
  tutkintonimike_koodi: string | null;
  esitietolomake_sivu: string | null;
  esitietolomake: unknown;
  suunnitelma: unknown;
  historia: unknown;
  tunnistetut_osaamiset: unknown;
  version: unknown;
  created_at: unknown;
  updated_at: unknown;
};

function mapRow(r: IstuntoRivi): IstunnonTila {
  return {
    omistajaAimoUserId: String(r.omistaja_aimo_user_id),
    threadId: r.thread_id ?? null,
    vaihe: r.vaihe,
    kieli: r.kieli,
    tutkintoId: r.tutkinto_id ?? null,
    // `profiili_id` on bigint-sarake: node-postgres palauttaa sen raakakyselyssä
    // merkkijonona (toisin kuin integer-`tutkinto_id`). Pakotetaan numeroksi,
    // jotta tiukka vertailu (esim. profiilin haku tutkintolistasta UIApp:ssa)
    // toimii — muutoin "1" === 1 epäonnistuu ja luonnoskortti piiloutuu.
    profiiliId: r.profiili_id != null ? Number(r.profiili_id) : null,
    osaamisalaKoodi: r.osaamisala_koodi ?? null,
    tutkintonimikeKoodi: r.tutkintonimike_koodi ?? null,
    esitietolomakeSivu: r.esitietolomake_sivu ?? null,
    esitietolomake: r.esitietolomake ?? null,
    suunnitelma: r.suunnitelma ?? null,
    historia: r.historia ?? null,
    tunnistetutOsaamiset: r.tunnistetut_osaamiset ?? null,
    version: Number(r.version),
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

/**
 * Hae LangGraph-säikeen (`thread_id`) omistajan `aimoUserId` keskeneräisestä
 * istunnosta, tai `null` jos säiettä ei ole sidottu yhteenkään istuntoon
 * (esim. istunto on jo muutettu valmiiksi raportiksi tai nollattu). Käytetään
 * thread-reittien omistajuustarkistukseen (IDOR-suoja).
 */
export async function getThreadOwner(threadId: string): Promise<string | null> {
  const db = database();
  const res = await db.execute(sql`
    SELECT "omistaja_aimo_user_id" FROM "istunnon_tila" WHERE "thread_id" = ${threadId}
  `);
  const row = res.rows?.[0] as { omistaja_aimo_user_id: unknown } | undefined;
  return row ? String(row.omistaja_aimo_user_id) : null;
}

/** Hae käyttäjän ainoa keskeneräinen istunto tai `null`. */
export async function getIstunto(aimoUserId: string): Promise<IstunnonTila | null> {
  const db = database();
  const res = await db.execute(sql`
    SELECT * FROM "istunnon_tila" WHERE "omistaja_aimo_user_id" = ${aimoUserId}
  `);
  const row = res.rows?.[0] as IstuntoRivi | undefined;
  return row ? mapRow(row) : null;
}

/**
 * Koneluettava hylkäyssyy. Pelkkä HTTP-status ei riitä asiakkaalle: sekä
 * kielilukko että versiolukko vastaavat 409:llä, mutta vain versioristiriita
 * korjaantuu hakemalla tuore versio ja yrittämällä uudelleen. Ilman koodia
 * autotallennus yrittäisi uudelleen myös pysyvästi hylättyä tallennusta.
 */
export type UpsertVirhekoodi = "kielilukko" | "versioristiriita" | "tutkintoPuuttuu";

export type UpsertResult =
  | { ok: true; istunto: IstunnonTila }
  | { ok: false; status: number; error: string; koodi: UpsertVirhekoodi };

/**
 * Upsert keskeneräiselle istunnolle. Toteuttaa:
 * - esitietolomakkeen lukitus haastattelun alettua (409),
 * - kyselyn kielen lukitus (409),
 * - optimistinen lukko versionumerolla (409).
 */
export async function upsertIstunto(
  aimoUserId: string,
  body: IstunnonTilaUpsertRequest,
): Promise<UpsertResult> {
  const db = database();
  const existing = await getIstunto(aimoUserId);

  // Esitietolomake on lukittu haastattelun aikana. Kun käyttäjä
  // kuitenkin palaa esitietoihin ("Palaa ja poista haastattelu") tai aloittaa
  // uuden kyselyn olemassa olevan istunnon päälle ("Aloita uusi ja korvaa"),
  // UIApp lähettää `vaihe: "esitietolomake"` -tallennuksen samaan istuntoriviin
  // (yksi istunto / käyttäjä). Kyseessä on tällöin käyttäjän jo
  // dialogissa vahvistama istunnon NOLLAUS — ei käynnissä olevan haastattelun
  // korruptointi. Jos tämä hylättäisiin 409:llä, "Tallenna"-nappi jäisi
  // pysyvästi jumiin, kun käyttäjän istunto on haastatteluvaiheessa.
  // Käsitellään se nollauksena: hylätään haastattelu (poistetaan thread_id) ja
  // kirjoitetaan esitiedot luonnoksena. Optimistista versio- ja kielilukkoa ei
  // sovelleta nollaukseen, koska asiakaspuolen tila on paluun jälkeen
  // tarkoituksella eri kuin palvelimen jumiutunut haastatteluistunto.
  const resetFromHaastattelu = existing?.vaihe === "haastattelu" && body.vaihe === "esitietolomake";

  // Uusi kysely kirjoittuu samaan istuntoriviin, koska istuntoja on
  // yksi per käyttäjä. Käyttäjä on vahvistanut korvaamisen "Korvaa luonnos"
  // -dialogissa, joten kyseessä on nollaus eikä vanhan luonnoksen päivitys.
  // Lukkoja ei siksi sovelleta: kielilukko lukitsee kielen *kyseiselle*
  // luonnokselle, ja korvaava kysely on uusi luonnos. Ilman tätä eri kielellä
  // aloitettu vanha luonnos hylkäisi jokaisen uuden kyselyn tallennuksen
  // pysyvästi — autotallennus jäisi yrittämään eikä työ tallentuisi lainkaan.
  // Haastatteluvaiheessa lippu voi olla vain jäänne epäonnistuneista
  // esitietotallennuksista: uusi kysely on jo sidottu säikeeseensä aloituksessa,
  // eikä tallennus saa irrottaa (ja siten poistaa) käynnissä olevaa haastattelua.
  const uusiKysely = body.uusiKysely === true && body.vaihe !== "haastattelu";

  if (!resetFromHaastattelu && !uusiKysely) {
    if (existing?.kieli && body.kieli && existing.kieli !== body.kieli) {
      // Lokitetaan myös prod-buildissa (warn näkyy aina), jotta hylkäyksen syy
      // on diagnosoitavissa palvelimen lokeista — pelkkä 409-vastaus asiakkaalle
      // ei jätä palvelimelle jälkeä.
      logger.warn(
        "upsertIstunto hylätty (kielilukko):",
        `aimoUserId=${aimoUserId}`,
        `vaihe=${body.vaihe}`,
        `palvelinKieli=${existing.kieli}`,
        `pyyntoKieli=${body.kieli}`,
      );
      return {
        ok: false,
        status: 409,
        error: "Kyselyn kieltä ei voi vaihtaa aloituksen jälkeen.",
        koodi: "kielilukko",
      };
    }
    if (existing && typeof body.version === "number" && body.version !== existing.version) {
      logger.warn(
        "upsertIstunto hylätty (versioristiriita):",
        `aimoUserId=${aimoUserId}`,
        `vaihe=${body.vaihe}`,
        `palvelinVersio=${existing.version}`,
        `pyyntoVersio=${body.version}`,
      );
      return {
        ok: false,
        status: 409,
        error: "Versioristiriita.",
        koodi: "versioristiriita",
      };
    }
  }

  // Puuttuvat kentät peritään olemassa olevalta riviltä, jotta osittainen
  // tallennus ei pyyhi muualla asetettuja arvoja. Uusi kysely ei kuitenkaan saa
  // periä mitään: vanhan luonnoksen suunnitelma, historia ja tunnistetut
  // osaamiset kuuluvat korvattavaan haastatteluun, eikä UIApp lähetä niitä
  // esitietovaiheen tallennuksessa — ilman tätä ne valuisivat uuteen kyselyyn.
  const peritty = uusiKysely ? undefined : existing;

  const tutkintoId =
    body.tutkintoId !== undefined ? body.tutkintoId : (peritty?.tutkintoId ?? null);
  const profiiliId =
    body.profiiliId !== undefined ? body.profiiliId : (peritty?.profiiliId ?? null);

  // Tutkinto on istunnon ankkuritieto. Ilman valittua
  // tutkintoa istunnosta ei synny tallennuskelpoista (nimettyä, jatkettavaa)
  // luonnosta, joten tallennus torjutaan jo palvelimella riippumatta kutsujasta.
  // Tämä estää tyhjän, nimettömän luonnoskortin syntymisen Omat tiedot -näkymään.
  if (tutkintoId == null) {
    logger.warn(
      "upsertIstunto hylätty (puuttuva tutkinto):",
      `aimoUserId=${aimoUserId}`,
      `vaihe=${body.vaihe}`,
    );
    return {
      ok: false,
      status: 400,
      error: "Tutkinto on pakollinen keskeneräisen istunnon tallennukselle.",
      koodi: "tutkintoPuuttuu",
    };
  }

  const osaamisalaKoodi =
    body.osaamisalaKoodi !== undefined ? body.osaamisalaKoodi : (peritty?.osaamisalaKoodi ?? null);
  const tutkintonimikeKoodi =
    body.tutkintonimikeKoodi !== undefined
      ? body.tutkintonimikeKoodi
      : (peritty?.tutkintonimikeKoodi ?? null);
  const esitSivu =
    body.esitietolomakeSivu !== undefined
      ? body.esitietolomakeSivu
      : (peritty?.esitietolomakeSivu ?? null);
  const esit =
    body.esitietolomake !== undefined ? body.esitietolomake : (peritty?.esitietolomake ?? null);
  const suun = body.suunnitelma !== undefined ? body.suunnitelma : (peritty?.suunnitelma ?? null);
  const hist = body.historia !== undefined ? body.historia : (peritty?.historia ?? null);
  const tunn =
    body.tunnistetutOsaamiset !== undefined
      ? body.tunnistetutOsaamiset
      : (peritty?.tunnistetutOsaamiset ?? null);
  const newVersion = existing ? existing.version + 1 : 1;
  // Esitietolomakkeen tallennus (luonnos) ei koskaan kanna LangGraph-säikeen
  // tunnistetta; haastatteluvaiheen tallennus säilyttää olemassa olevan
  // säikeen. Tämä varmistaa, että nollaus haastattelusta esitietoihin todella
  // irrottaa istunnon vanhasta säikeestä.
  const threadId = body.vaihe === "haastattelu" ? (peritty?.threadId ?? null) : null;

  const res = await db.execute(sql`
    INSERT INTO "istunnon_tila" (
      "omistaja_aimo_user_id", "thread_id", "vaihe", "kieli", "tutkinto_id", "profiili_id", "osaamisala_koodi", "tutkintonimike_koodi",
      "esitietolomake_sivu", "esitietolomake", "suunnitelma", "historia", "tunnistetut_osaamiset", "version", "updated_at"
    ) VALUES (
      ${aimoUserId}, ${threadId}, ${body.vaihe}, ${body.kieli}, ${tutkintoId ?? null}, ${profiiliId ?? null}, ${osaamisalaKoodi ?? null}, ${tutkintonimikeKoodi ?? null},
      ${esitSivu ?? null}, ${jsonbParam(esit)}, ${jsonbParam(suun)}, ${jsonbParam(hist)}, ${jsonbParam(tunn)}, ${newVersion}, now()
    )
    ON CONFLICT ("omistaja_aimo_user_id") DO UPDATE SET
      "thread_id" = EXCLUDED."thread_id",
      "vaihe" = EXCLUDED."vaihe",
      "kieli" = EXCLUDED."kieli",
      "tutkinto_id" = EXCLUDED."tutkinto_id",
      "profiili_id" = EXCLUDED."profiili_id",
      "osaamisala_koodi" = EXCLUDED."osaamisala_koodi",
      "tutkintonimike_koodi" = EXCLUDED."tutkintonimike_koodi",
      "esitietolomake_sivu" = EXCLUDED."esitietolomake_sivu",
      "esitietolomake" = EXCLUDED."esitietolomake",
      "suunnitelma" = EXCLUDED."suunnitelma",
      "historia" = EXCLUDED."historia",
      "tunnistetut_osaamiset" = EXCLUDED."tunnistetut_osaamiset",
      "version" = EXCLUDED."version",
      "updated_at" = now()
    RETURNING *
  `);
  const istunto = mapRow(res.rows[0] as IstuntoRivi);

  // Nollaus esitietoihin ja uusi kysely irrottavat aiemman haastattelun
  // säikeen istunnosta; sen välitila (myös hylätyt viestit) poistetaan heti.
  if (existing?.threadId && existing.threadId !== istunto.threadId) {
    await poistaSaie(existing.threadId);
  }

  // Kopioi esitiedot käyttäjäprofiiliin, jotta ne säilyvät istunnon
  // poistuttua ja seuraava kysely voidaan esitäyttää. Tehdään vasta onnistuneen
  // kirjoituksen jälkeen, jottei profiili päivity sisällöllä, jonka
  // esitietolomakkeen lukko tai versiolukko olisi hylännyt.
  await tallennaEsitiedot(aimoUserId, {
    esitiedot: istunto.esitietolomake,
    tutkintoId: istunto.tutkintoId ?? null,
  });

  return { ok: true, istunto };
}

/**
 * Poista käyttäjän keskeneräinen istunto ja siihen sidotun LangGraph-säikeen
 * välitila.
 */
export async function deleteIstunto(aimoUserId: string): Promise<void> {
  const db = database();
  const res = await db.execute(sql`
    DELETE FROM "istunnon_tila" WHERE "omistaja_aimo_user_id" = ${aimoUserId}
    RETURNING "thread_id"
  `);
  const threadId = (res.rows?.[0] as { thread_id: unknown } | undefined)?.thread_id;
  if (threadId) await poistaSaie(String(threadId));
}

/**
 * Siirrä istunto haastatteluvaiheeseen ja liitä LangGraph-säikeen tunniste
 * (`aloita-haastattelu`-kutsu). Käytetään haastattelun aloituksessa: luo rivin
 * jos sitä ei vielä ole. Lukitsee esitietolomakkeen.
 */
export async function aloitaHaastatteluIstunto(
  aimoUserId: string,
  args: {
    threadId: string;
    kieli: string;
    tutkintoId?: number | null;
    profiiliId?: number | null;
    osaamisalaKoodi?: string | null;
    tutkintonimikeKoodi?: string | null;
    esitietolomake?: unknown;
  },
): Promise<IstunnonTila> {
  const db = database();
  const existing = await getIstunto(aimoUserId);
  const esit =
    args.esitietolomake !== undefined ? args.esitietolomake : (existing?.esitietolomake ?? null);
  const tutkintoId = args.tutkintoId ?? existing?.tutkintoId ?? null;
  const profiiliId = args.profiiliId ?? existing?.profiiliId ?? null;
  const osaamisalaKoodi = args.osaamisalaKoodi ?? existing?.osaamisalaKoodi ?? null;
  const tutkintonimikeKoodi = args.tutkintonimikeKoodi ?? existing?.tutkintonimikeKoodi ?? null;
  const newVersion = existing ? existing.version + 1 : 1;

  const res = await db.execute(sql`
    INSERT INTO "istunnon_tila" (
      "omistaja_aimo_user_id", "thread_id", "vaihe", "kieli", "tutkinto_id", "profiili_id",
      "osaamisala_koodi", "tutkintonimike_koodi", "esitietolomake", "version", "updated_at"
    ) VALUES (
      ${aimoUserId}, ${args.threadId}, 'haastattelu', ${args.kieli}, ${tutkintoId ?? null}, ${profiiliId ?? null},
      ${osaamisalaKoodi ?? null}, ${tutkintonimikeKoodi ?? null}, ${jsonbParam(esit)}, ${newVersion}, now()
    )
    ON CONFLICT ("omistaja_aimo_user_id") DO UPDATE SET
      "thread_id" = EXCLUDED."thread_id",
      "vaihe" = 'haastattelu',
      "kieli" = EXCLUDED."kieli",
      "tutkinto_id" = EXCLUDED."tutkinto_id",
      "profiili_id" = EXCLUDED."profiili_id",
      "osaamisala_koodi" = EXCLUDED."osaamisala_koodi",
      "tutkintonimike_koodi" = EXCLUDED."tutkintonimike_koodi",
      "esitietolomake" = COALESCE(EXCLUDED."esitietolomake", "istunnon_tila"."esitietolomake"),
      "version" = "istunnon_tila"."version" + 1,
      "updated_at" = now()
    RETURNING *
  `);
  const istunto = mapRow(res.rows[0] as IstuntoRivi);

  if (existing?.threadId && existing.threadId !== istunto.threadId) {
    await poistaSaie(existing.threadId);
  }

  // Viimeinen kopio ennen esitietolomakkeen lukitusta: haastattelun aikana esitietoja
  // ei enää muokata, joten tämä on se sisältö, jolla seuraava kysely
  // esitäytetään.
  await tallennaEsitiedot(aimoUserId, {
    esitiedot: istunto.esitietolomake,
    tutkintoId: istunto.tutkintoId ?? null,
  });

  return istunto;
}
