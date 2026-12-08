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
 * Käyttötilastojen kyselykerros. Palauttaa aina
 * aggregoituja, anonyymejä tuloksia (ei henkilötietoja). Samoja funktioita
 * käyttävät pääkäyttäjän hallintanäkymä ja julkinen raportointirajapinta.
 *
 * Kaikki kyselyt tukevat valinnaista aikaväliä (`aloitusaika`-pohjainen,
 * inklusiivinen). Nimet resolvoidaan tutkintokonfiguraatiosta; jos nimeä ei
 * löydy, palautetaan `null` (rajapinnan kuluttaja voi näyttää tunnisteen).
 */

import type {
  HaastatteluTilastoRivi,
  LocalizedString,
  TilastoAikavali,
  TilastoProfiili,
  TilastoTutkintoValinta,
  TutkintoKayttajamaaraRivi,
  TutkintoYhteenveto,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { and, eq, inArray, sql } from "drizzle-orm";
import { database } from "../database/context";
import { tutkintokonfiguraatio, tutkintoprofiili } from "../database/schema";
import { buildTutkintoDetailsLocalizedFromData } from "./eperusteetService";
import type {
  KayttajamaaraRaaka,
  PerUnitRaaka,
  TutkintoNimet,
  YhteenvetoRaaka,
} from "./statisticsMappers";
import {
  kokoaKayttajamaarat,
  kokoaOsienRyhmat,
  kokoaYhteenveto,
  numero,
  profiiliTiedot,
  yhdistaNimet,
} from "./statisticsMappers";
import { flattenUnits } from "./tutkintoKonfiguraatioService";

/**
 * Rakentaa SQL-fragmentit aikavälisuodatusta varten. Olettaa, että
 * `haastattelu_analytiikka` on liitetty aliaksella `ha`. Tyhjät fragmentit ovat
 * turvallisia interpoloitavaksi WHERE-lauseeseen.
 */
function aikavaliFragmentit(aikavali?: TilastoAikavali) {
  const alku = aikavali?.alku ?? null;
  const loppu = aikavali?.loppu ?? null;
  const a = alku ? sql` AND ha.aloitusaika >= ${alku}::date` : sql``;
  // Loppupäivä inklusiivinen: < seuraavan päivän alku.
  const b = loppu ? sql` AND ha.aloitusaika < (${loppu}::date + interval '1 day')` : sql``;
  return { a, b };
}

/** Profiilirajauksen SQL-fragmentti (alias `ha`); tyhjä kun rajausta ei ole. */
function profiiliFragmentti(profiiliId?: number | null) {
  return profiiliId ? sql` AND ha.profiili_id = ${profiiliId}` : sql``;
}

/**
 * Profiilien näyttötiedot (nykyinen nimi ja poistotieto) tunnisteiden perusteella.
 * Pehmeästi poistetut profiilit ovat mukana; kokonaan kadonneet puuttuvat
 * kartasta. Virhe ei kaada kyselyä.
 */
export async function haeProfiiliNimet(ids: number[]): Promise<Map<number, TilastoProfiili>> {
  const map = new Map<number, TilastoProfiili>();
  const uniikit = Array.from(new Set(ids));
  if (uniikit.length === 0) return map;
  try {
    const rows = await database()
      .select({
        id: tutkintoprofiili.id,
        nimi: tutkintoprofiili.nimi,
        poistettuAt: tutkintoprofiili.poistettuAt,
      })
      .from(tutkintoprofiili)
      .where(inArray(tutkintoprofiili.id, uniikit));
    for (const r of rows) {
      map.set(r.id, { profiiliId: r.id, nimi: r.nimi ?? null, poistettu: r.poistettuAt != null });
    }
  } catch (e) {
    logger.warn(`Profiilien nimien haku epäonnistui: ${(e as Error)?.message}`);
  }
  return map;
}

/**
 * Kuuluuko profiili tutkintoon: löytyy tutkinnon profiileista (myös poistetut)
 * tai tutkinnon haastatteludatasta (profiili poistettu kokonaan).
 */
export async function profiiliKuuluuTutkintoon(
  tutkintoId: number,
  profiiliId: number,
): Promise<boolean> {
  const db = database();
  const profiilit = await db
    .select({ id: tutkintoprofiili.id })
    .from(tutkintoprofiili)
    .where(
      and(eq(tutkintoprofiili.id, profiiliId), eq(tutkintoprofiili.tutkintoId, String(tutkintoId))),
    )
    .limit(1);
  if (profiilit.length > 0) return true;
  const result = await db.execute(sql`
        SELECT 1
        FROM haastattelu_analytiikka ha
        WHERE ha.tutkinto_id = ${tutkintoId}
          AND ha.profiili_id = ${profiiliId}
        LIMIT 1
    `);
  return result.rows.length > 0;
}

/**
 * Lukee tutkinnon lokalisoidut nimet (tutkinto, osaamisalat ja tutkinnon osat)
 * suoraan tallennetusta `tutkinto_data`-rakenteesta. `tunnistustulokset`-rivit ja
 * `haastattelu_analytiikka.osaamisala_koodi` viittaavat ePerusteet-tunnisteisiin,
 * joten litistetty rakenne on luotettavin nimilähde. Virhe ei kaada kyselyä.
 */
export async function haeTutkintoNimet(tutkintoId: number): Promise<TutkintoNimet> {
  const db = database();
  const tulos: TutkintoNimet = { tutkinto: null, osaamisalat: new Map(), osat: new Map() };
  const rows = await db
    .select({
      tutkintoData: tutkintokonfiguraatio.tutkintoData,
    })
    .from(tutkintokonfiguraatio)
    .where(eq(tutkintokonfiguraatio.id, String(tutkintoId)));
  const row = rows[0];
  if (!row?.tutkintoData) return tulos;
  const data = row.tutkintoData as { nimi?: unknown };
  if (data.nimi && typeof data.nimi === "object") tulos.tutkinto = data.nimi as LocalizedString;
  try {
    // Tilastot ryhmitellään perusteen (tutkinnon) tasolla; TOTSU on
    // profiilikohtainen eikä yksikäsitteistä TOTSUa ole tutkintotasolla, joten
    // nimet luetaan vain perusteen jaetusta `tutkinto_data`-rakenteesta.
    const details = buildTutkintoDetailsLocalizedFromData(row.tutkintoData, {});
    for (const o of details.osaamisalat) {
      if (o?.koodiarvo)
        tulos.osaamisalat.set(String(o.koodiarvo), (o.nimi ?? {}) as LocalizedString);
    }
    const osat = flattenUnits(details.rakenne);
    for (const u of osat) {
      if (u.tutkinnonOsaId != null)
        tulos.osat.set(u.tutkinnonOsaId, (u.nimi ?? {}) as LocalizedString);
    }
    tulos.osienRyhmat = kokoaOsienRyhmat(osat);
  } catch (e) {
    logger.warn(
      `Tutkinnon nimien resolvointi epäonnistui (tutkinto ${tutkintoId}): ${(e as Error)?.message}`,
    );
  }
  return tulos;
}

/**
 * Kartta `tutkintoId → tutkinnon nimi (LocalizedString)` kaikille
 * konfiguraatioille (käytetään listanäkymissä, joissa nimi tarvitaan monelle
 * tutkinnolle kerralla).
 */
async function haeKaikkiTutkintoNimet(): Promise<Map<string, LocalizedString>> {
  const db = database();
  const map = new Map<string, LocalizedString>();
  const rows = await db
    .select({ id: tutkintokonfiguraatio.id, tutkintoData: tutkintokonfiguraatio.tutkintoData })
    .from(tutkintokonfiguraatio);
  for (const r of rows) {
    const data = r.tutkintoData as { nimi?: unknown } | null;
    if (data?.nimi && typeof data.nimi === "object") {
      map.set(r.id, data.nimi as LocalizedString);
    }
  }
  return map;
}

/**
 * Tutkinnon identiteetti-snapshot haastattelu-analytiikasta (nimi + diaarinumero).
 * Snapshot kirjataan haastattelun alkaessa eikä riipu konfiguraation elinkaaresta.
 */
interface TutkintoSnapshot {
  nimi: LocalizedString | null;
  diaarinumero: string | null;
}

/**
 * Tutkinnon snapshotit (`tutkinto_id → { nimi, diaarinumero }`) haastattelu-
 * analytiikasta. Käytetään tuoreinta (aloitusajan mukaan) ei-null arvoa kullekin
 * tutkinnolle.
 */
async function haeTutkintoSnapshotit(ids: number[]): Promise<Map<number, TutkintoSnapshot>> {
  const map = new Map<number, TutkintoSnapshot>();
  if (ids.length === 0) return map;
  try {
    const db = database();
    const result = await db.execute(sql`
        SELECT DISTINCT ON (ha.tutkinto_id) ha.tutkinto_id, ha.tutkinto_nimi, ha.diaarinumero
        FROM haastattelu_analytiikka ha
        WHERE ha.tutkinto_id = ANY(ARRAY[${sql.join(ids, sql`, `)}]::int[])
          AND (ha.tutkinto_nimi IS NOT NULL OR ha.diaarinumero IS NOT NULL)
        ORDER BY ha.tutkinto_id, ha.aloitusaika DESC
    `);
    const rows = result.rows as unknown as {
      tutkinto_id: string | number;
      tutkinto_nimi: unknown;
      diaarinumero: string | null;
    }[];
    for (const r of rows) {
      map.set(Number(r.tutkinto_id), {
        nimi:
          r.tutkinto_nimi && typeof r.tutkinto_nimi === "object"
            ? (r.tutkinto_nimi as LocalizedString)
            : null,
        diaarinumero: typeof r.diaarinumero === "string" ? r.diaarinumero : null,
      });
    }
  } catch (e) {
    logger.warn(
      `Tutkinto-snapshot -kysely epäonnistui (saraketta ei ehkä vielä migroitu): ${(e as Error)?.message}`,
    );
  }
  return map;
}

/** Kartta `tutkintoId → diaarinumero` kaikista konfiguraatioista (fallback). */
async function haeKaikkiTutkintoDiaarinumerot(): Promise<Map<string, string>> {
  const db = database();
  const map = new Map<string, string>();
  const rows = await db
    .select({
      id: tutkintokonfiguraatio.id,
      diaarinumero: tutkintokonfiguraatio.diaarinumero,
    })
    .from(tutkintokonfiguraatio);
  for (const r of rows) {
    if (r.diaarinumero) map.set(r.id, r.diaarinumero);
  }
  return map;
}

/**
 * Tutkinnon valintalista (yhteenveto-/haastattelunäkymän pudotusvalikko):
 * tutkinnot joilla on valmiita (tyokokemus_vuodet ei null) haastatteluja, sekä
 * kunkin tutkinnon profiilit, joiden kautta valmiita haastatteluja on tehty.
 */
export async function haeSaatavillaOlevatTutkinnot(): Promise<TilastoTutkintoValinta[]> {
  const db = database();
  const [result, profiiliResult, nimet, diaarinumerot] = await Promise.all([
    db.execute(sql`
        SELECT ha.tutkinto_id, COUNT(*) AS haastatteluita
        FROM haastattelu_analytiikka ha
        WHERE ha.tyokokemus_vuodet IS NOT NULL
        GROUP BY ha.tutkinto_id
        ORDER BY haastatteluita DESC, ha.tutkinto_id
    `),
    db.execute(sql`
        SELECT ha.tutkinto_id, ha.profiili_id, COUNT(*) AS haastatteluita
        FROM haastattelu_analytiikka ha
        WHERE ha.tyokokemus_vuodet IS NOT NULL
          AND ha.profiili_id IS NOT NULL
        GROUP BY ha.tutkinto_id, ha.profiili_id
        ORDER BY haastatteluita DESC, ha.profiili_id
    `),
    haeKaikkiTutkintoNimet(),
    haeKaikkiTutkintoDiaarinumerot(),
  ]);
  const rows = result.rows as unknown as {
    tutkinto_id: string | number;
    haastatteluita: string | number;
  }[];
  const profiiliRows = profiiliResult.rows as unknown as {
    tutkinto_id: string | number;
    profiili_id: string | number;
    haastatteluita: string | number;
  }[];
  const [snapshotit, profiiliNimet] = await Promise.all([
    haeTutkintoSnapshotit(rows.map((r) => Number(r.tutkinto_id))),
    haeProfiiliNimet(profiiliRows.map((r) => numero(r.profiili_id))),
  ]);
  return rows.map((r) => {
    const id = Number(r.tutkinto_id);
    const snap = snapshotit.get(id);
    return {
      tutkintoId: numero(r.tutkinto_id),
      nimi: snap?.nimi ?? nimet.get(String(r.tutkinto_id)) ?? null,
      diaarinumero: snap?.diaarinumero ?? diaarinumerot.get(String(r.tutkinto_id)) ?? null,
      haastatteluita: numero(r.haastatteluita),
      profiilit: profiiliRows
        .filter((p) => numero(p.tutkinto_id) === id)
        .map((p) => ({
          ...profiiliTiedot(numero(p.profiili_id), (pid) => profiiliNimet.get(pid)),
          haastatteluita: numero(p.haastatteluita),
        })),
    };
  });
}

/**
 * Käyttäjämäärät-näkymä: aloitettujen haastattelujen määrä tutkinnoittain
 * aikavälillä, eriteltynä osaamisaloittain ja profiileittain. `osaamisalaTuntematon`
 * ja `profiiliTuntematon` kattavat rivit, joilla tietoa ei ole tallennettu.
 */
export async function haeKayttajamaarat(
  aikavali?: TilastoAikavali,
): Promise<TutkintoKayttajamaaraRivi[]> {
  const db = database();
  const { a, b } = aikavaliFragmentit(aikavali);

  const result = await db.execute(sql`
        SELECT ha.tutkinto_id, ha.osaamisala_koodi, ha.profiili_id, COUNT(*) AS cnt
        FROM haastattelu_analytiikka ha
        WHERE TRUE${a}${b}
        GROUP BY ha.tutkinto_id, ha.osaamisala_koodi, ha.profiili_id
        ORDER BY ha.tutkinto_id, ha.osaamisala_koodi
    `);

  const rows = result.rows as unknown as KayttajamaaraRaaka[];
  // Lokalisoidut nimet vain tuloksessa esiintyville tutkinnoille (yleensä muutama).
  const tutkintoIdt = Array.from(new Set(rows.map((r) => Number(r.tutkinto_id))));
  const profiiliIdt = rows.flatMap((r) => (r.profiili_id != null ? [numero(r.profiili_id)] : []));
  const nimetPerTutkinto = new Map<number, TutkintoNimet>();
  const [, snapshotit, profiiliNimet] = await Promise.all([
    Promise.all(
      tutkintoIdt.map(async (id) => {
        nimetPerTutkinto.set(id, await haeTutkintoNimet(id));
      }),
    ),
    haeTutkintoSnapshotit(tutkintoIdt),
    haeProfiiliNimet(profiiliIdt),
  ]);

  // Snapshot voittaa tutkinnon nimessä; osaamisala-/osanimet konfiguraatiosta.
  return kokoaKayttajamaarat(
    rows,
    (id) => yhdistaNimet(nimetPerTutkinto.get(id), snapshotit.get(id)?.nimi ?? null),
    (id) => profiiliNimet.get(id),
  );
}

/**
 * Tutkinnon koostetut tilastot (yhteenvetonäkymä). Sisältää käyttäjämäärät,
 * kielijakauman, tunnistetun osaamisen koonnin ja tutkinnon osien erittelyn
 * nimineen sekä opiskelijoiden työkokemusjakauman. Valinnainen `profiiliId`
 * rajaa kaikki luvut kyseisen profiilin kautta tehtyihin haastatteluihin.
 */
export async function haeYhteenveto(
  tutkintoId: number,
  aikavali?: TilastoAikavali,
  profiiliId?: number | null,
): Promise<TutkintoYhteenveto> {
  const db = database();
  const { a, b } = aikavaliFragmentit(aikavali);
  const p = profiiliFragmentti(profiiliId);

  const userCountsResult = await db.execute(sql`
        SELECT
            COUNT(*)::text AS total,
            COUNT(tyokokemus_vuodet)::text AS with_report
        FROM haastattelu_analytiikka ha
        WHERE ha.tutkinto_id = ${tutkintoId}${a}${b}${p}
    `);
  // Tyhjä aikaväli ei ole virhe: palautetaan nollatilasto (200), jotta UI näyttää
  // rakenteen ja tutkinnon nimen "ei löytynyt" -virheen sijaan.

  const langResult = await db.execute(sql`
        SELECT COALESCE(ha.kieli, 'unknown') AS kieli, COUNT(*)::text AS cnt
        FROM haastattelu_analytiikka ha
        WHERE ha.tutkinto_id = ${tutkintoId}${a}${b}${p}
        GROUP BY ha.kieli
    `);

  const recognitionResult = await db.execute(sql`
        SELECT u.tunnistus_taso, COUNT(*)::text AS cnt
        FROM tunnistustulokset u
        JOIN haastattelu_analytiikka ha ON u.thread_id = ha.thread_id
        WHERE u.tutkinto_id = ${tutkintoId}${a}${b}${p}
        GROUP BY u.tunnistus_taso
    `);

  const perUnitResult = await db.execute(sql`
        SELECT
            u.tutkinnon_osa_id::text,
            u.tunnistus_taso,
            COUNT(*)::text AS cnt,
            COUNT(*) FILTER (WHERE u.tunnistettu_tyokokemuksella)::text AS tyokokemus_cnt,
            COUNT(*) FILTER (WHERE u.tunnistettu_opinnoilla)::text AS opinnot_cnt,
            COUNT(*) FILTER (WHERE u.tunnistettu_harrastuksilla)::text AS harrastukset_cnt,
            COUNT(*) FILTER (WHERE u.tunnistettu_tyokokemuksella IS NOT NULL)::text AS tieto_cnt,
            COUNT(*) FILTER (WHERE tiedolliset.thread_id IS NULL)::text AS vanha_cnt
        FROM tunnistustulokset u
        JOIN haastattelu_analytiikka ha ON u.thread_id = ha.thread_id
        LEFT JOIN (
            SELECT DISTINCT thread_id
            FROM tunnistustulokset
            WHERE tutkinto_id = ${tutkintoId}
              AND tunnistettu_tyokokemuksella IS NOT NULL
        ) tiedolliset ON tiedolliset.thread_id = u.thread_id
        WHERE u.tutkinto_id = ${tutkintoId}
          AND u.tutkinnon_osa_id IS NOT NULL${a}${b}${p}
        GROUP BY u.tutkinnon_osa_id, u.tunnistus_taso
        ORDER BY u.tutkinnon_osa_id
    `);

  const workExpResult = await db.execute(sql`
        SELECT
            ROUND(AVG(ha.tyokokemus_vuodet), 1)::text AS avg_years,
            ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ha.tyokokemus_vuodet)::numeric, 1)::text AS median_years,
            COUNT(*) FILTER (WHERE ha.tyokokemus_vuodet < 1)::text AS bucket_0_1,
            COUNT(*) FILTER (WHERE ha.tyokokemus_vuodet >= 1 AND ha.tyokokemus_vuodet < 3)::text AS bucket_1_3,
            COUNT(*) FILTER (WHERE ha.tyokokemus_vuodet >= 3 AND ha.tyokokemus_vuodet < 5)::text AS bucket_3_5,
            COUNT(*) FILTER (WHERE ha.tyokokemus_vuodet >= 5 AND ha.tyokokemus_vuodet < 10)::text AS bucket_5_10,
            COUNT(*) FILTER (WHERE ha.tyokokemus_vuodet >= 10)::text AS bucket_10_plus
        FROM haastattelu_analytiikka ha
        WHERE ha.tutkinto_id = ${tutkintoId}
          AND ha.tyokokemus_vuodet IS NOT NULL${a}${b}${p}
    `);
  const [configNimet, snapshotit, profiiliNimet] = await Promise.all([
    haeTutkintoNimet(tutkintoId),
    haeTutkintoSnapshotit([tutkintoId]),
    haeProfiiliNimet(profiiliId ? [profiiliId] : []),
  ]);
  // Snapshot voittaa tutkinnon nimessä; osaamisala-/osanimet konfiguraatiosta.
  const nimet = yhdistaNimet(configNimet, snapshotit.get(tutkintoId)?.nimi ?? null) ?? configNimet;

  return kokoaYhteenveto({
    tutkintoId,
    nimet,
    profiili: profiiliId ? profiiliTiedot(profiiliId, (id) => profiiliNimet.get(id)) : undefined,
    userCounts: userCountsResult.rows[0] as { total?: unknown; with_report?: unknown } | undefined,
    langRows: langResult.rows as unknown as { kieli: string; cnt: string | number }[],
    totalsRows: recognitionResult.rows as unknown as {
      tunnistus_taso: string;
      cnt: string | number;
    }[],
    perUnitRows: perUnitResult.rows as unknown as PerUnitRaaka[],
    workExp: workExpResult.rows[0] as YhteenvetoRaaka["workExp"],
  });
}

/**
 * Kaikkien raportointilistauksen tutkintojen yhteenvedot yhdellä kutsulla, jotta
 * raportointityökalun ei tarvitse hakea jokaista tutkintoa erikseen. Järjestys
 * ja tutkintojoukko ovat samat kuin `haeSaatavillaOlevatTutkinnot`issa.
 * Profiilirajausta ei tueta, koska profiilit ovat tutkintokohtaisia.
 */
export async function haeKaikkiYhteenvedot(
  aikavali?: TilastoAikavali,
): Promise<TutkintoYhteenveto[]> {
  const tutkinnot = await haeSaatavillaOlevatTutkinnot();
  // Peräkkäin, jottei tutkintomäärä moninkertaista yhtäaikaisia kyselyitä poolissa.
  const yhteenvedot: TutkintoYhteenveto[] = [];
  for (const tutkinto of tutkinnot) {
    yhteenvedot.push(await haeYhteenveto(tutkinto.tutkintoId, aikavali));
  }
  return yhteenvedot;
}

export type { HaastatteluTilastoRivi };

/** Onko tutkinnolla vähintään yksi valmis haastattelu (raportointilistauksen kriteeri). */
export async function tutkinnollaOnValmiitaHaastatteluja(tutkintoId: number): Promise<boolean> {
  const db = database();
  const result = await db.execute(sql`
        SELECT 1
        FROM haastattelu_analytiikka ha
        WHERE ha.tutkinto_id = ${tutkintoId}
          AND ha.tyokokemus_vuodet IS NOT NULL
        LIMIT 1
    `);
  return result.rows.length > 0;
}
