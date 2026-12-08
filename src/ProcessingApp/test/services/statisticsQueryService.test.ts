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

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { LocalizedString } from "@ostu/models";
import { describe, expect, it } from "vitest";
import {
  haeKaikkiYhteenvedot,
  haeKayttajamaarat,
  haeSaatavillaOlevatTutkinnot,
  haeYhteenveto,
  profiiliKuuluuTutkintoon,
  tutkinnollaOnValmiitaHaastatteluja,
} from "../../app/services/statisticsQueryService";
import { haeHaastattelut } from "../../app/services/tutkinnotQueryService";
import { luoTestiDatabase } from "../fixtures/pgliteDatabase";

/**
 * Tilastot aggregoivat koko taulun yli, joten jokainen testi käyttää omaa
 * `tutkinto_id`:tään ja globaalit listaukset suodatetaan niihin ennen
 * assertointia. Aikaleimat ovat keskipäivällä (UTC), jotta `::date`-vertailu ei
 * riipu session aikavyöhykkeestä.
 */
const { withDatabase, query } = luoTestiDatabase();

let threadLaskuri = 0;

async function haastattelu(
  tutkintoId: number,
  rivi: {
    aloitusaika?: string;
    osaamisalaKoodi?: string | null;
    kieli?: string | null;
    tyokokemusVuodet?: number | null;
    tutkintoNimi?: LocalizedString | null;
    profiiliId?: number | null;
  } = {},
): Promise<string> {
  threadLaskuri += 1;
  const threadId = `t-tilasto-${threadLaskuri}`;
  await query(
    `INSERT INTO "haastattelu_analytiikka" (
       "thread_id", "tutkinto_id", "aloitusaika", "osaamisala_koodi", "kieli",
       "tyokokemus_vuodet", "tutkinto_nimi", "profiili_id"
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [
      threadId,
      tutkintoId,
      rivi.aloitusaika ?? "2026-03-15T12:00:00Z",
      rivi.osaamisalaKoodi ?? null,
      rivi.kieli === undefined ? "fi" : rivi.kieli,
      rivi.tyokokemusVuodet ?? null,
      rivi.tutkintoNimi ? JSON.stringify(rivi.tutkintoNimi) : null,
      rivi.profiiliId ?? null,
    ],
  );
  return threadId;
}

/** Raportin perustelujen kategoriat: [työkokemus, opinnot, harrastukset]; puuttuva = NULL. */
type Peruste = [boolean, boolean, boolean];

async function tunnistus(
  threadId: string,
  tutkintoId: number,
  tutkinnonOsaId: number | null,
  taso: "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu",
  peruste?: Peruste,
) {
  await query(
    `INSERT INTO "tunnistustulokset" (
       "thread_id", "tutkinto_id", "tutkinnon_osa_id", "tunnistus_taso",
       "tunnistettu_tyokokemuksella", "tunnistettu_opinnoilla", "tunnistettu_harrastuksilla"
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [threadId, tutkintoId, tutkinnonOsaId, taso, ...(peruste ?? [null, null, null])],
  );
}

async function profiili(tutkintoId: number, nimi: string, poistettu = false): Promise<number> {
  await query(
    `INSERT INTO "tutkintokonfiguraatio" ("id", "tutkinto_data") VALUES ($1, '{}'::jsonb)
     ON CONFLICT ("id") DO NOTHING`,
    [String(tutkintoId)],
  );
  const rivit = await query<{ id: string | number }>(
    `INSERT INTO "tutkintoprofiili" ("tutkinto_id", "nimi", "poistettu_at")
     VALUES ($1, $2::jsonb, $3) RETURNING "id"`,
    [String(tutkintoId), JSON.stringify({ fi: nimi }), poistettu ? new Date().toISOString() : null],
  );
  return Number(rivit[0].id);
}

describe("haeKayttajamaarat", () => {
  it("ryhmittelee osaamisaloittain ja laskee puuttuvan osaamisalan tuntemattomaksi", async () => {
    await haastattelu(9001, { osaamisalaKoodi: "A1" });
    await haastattelu(9001, { osaamisalaKoodi: "A1" });
    await haastattelu(9001, { osaamisalaKoodi: "B2" });
    await haastattelu(9001, { osaamisalaKoodi: null });

    const rivit = await withDatabase(() => haeKayttajamaarat());
    const rivi = rivit.find((r) => r.tutkintoId === 9001);
    expect(rivi).toMatchObject({ kayttajaMaara: 4, osaamisalaTuntematon: 1 });
    expect(rivi?.osaamisalat).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ koodi: "A1", kayttajaMaara: 2 }),
        expect.objectContaining({ koodi: "B2", kayttajaMaara: 1 }),
      ]),
    );
  });

  it("aikavälin alku- ja loppupäivä ovat inklusiivisia", async () => {
    await haastattelu(9002, { aloitusaika: "2026-02-28T12:00:00Z" });
    await haastattelu(9002, { aloitusaika: "2026-03-01T12:00:00Z" });
    await haastattelu(9002, { aloitusaika: "2026-03-31T12:00:00Z" });
    await haastattelu(9002, { aloitusaika: "2026-04-01T12:00:00Z" });
    const maaliskuu = { alku: "2026-03-01", loppu: "2026-03-31" };

    const rivit = await withDatabase(() => haeKayttajamaarat(maaliskuu));
    expect(rivit.find((r) => r.tutkintoId === 9002)?.kayttajaMaara).toBe(2);

    const yhteenveto = await withDatabase(() => haeYhteenveto(9002, maaliskuu));
    expect(yhteenveto.kayttajaMaarat.aloitetutHaastattelut).toBe(2);

    const vainAlku = await withDatabase(() => haeKayttajamaarat({ alku: "2026-04-01" }));
    expect(vainAlku.find((r) => r.tutkintoId === 9002)?.kayttajaMaara).toBe(1);
  });
});

describe("haeYhteenveto", () => {
  it("laskee käyttäjämäärät, kielet, työkokemuksen jakauman ja tunnistukset", async () => {
    const h1 = await haastattelu(9003, { kieli: "fi", tyokokemusVuodet: 0.5 });
    const h2 = await haastattelu(9003, { kieli: "fi", tyokokemusVuodet: 2 });
    const h3 = await haastattelu(9003, { kieli: "sv", tyokokemusVuodet: 4 });
    const h4 = await haastattelu(9003, { kieli: null, tyokokemusVuodet: 12 });
    await haastattelu(9003, { kieli: "en", tyokokemusVuodet: null });

    await tunnistus(h1, 9003, 11, "osaamista", [true, false, false]);
    // Vanha rivi ilman tunnistusperustetta.
    await tunnistus(h2, 9003, 11, "osaamista");
    await tunnistus(h3, 9003, 11, "ei_tunnistettu", [true, true, true]);
    await tunnistus(h1, 9003, 12, "jonkin_verran_osaamista", [true, true, false]);
    // Osaton tunnistus näkyy yhteensä-luvuissa mutta ei osakohtaisessa erittelyssä.
    await tunnistus(h4, 9003, null, "osaamista");

    const tulos = await withDatabase(() => haeYhteenveto(9003));

    expect(tulos.kayttajaMaarat).toEqual({
      aloitetutHaastattelut: 5,
      valmistuneetRaportit: 4,
      kielet: { fi: 2, sv: 1, en: 1, unknown: 1 },
    });
    expect(tulos.tunnistettuOsaaminen.yhteensa).toEqual({
      osaamista: 3,
      jonkinVerranOsaamista: 1,
      eiTunnistettu: 1,
    });
    expect(tulos.opiskelijoidenTaustatiedot.tyokokemusVuosina).toEqual({
      keskiarvo: 4.6,
      mediaani: 3,
      jakauma: { "0-1": 1, "1-3": 1, "3-5": 1, "5-10": 0, yli10: 1 },
    });

    expect(tulos.tutkinnonOsat).toHaveLength(2);
    expect(tulos.tutkinnonOsat.find((o) => o.tutkinnonOsaId === 11)).toMatchObject({
      osaamista: 2,
      jonkinVerranOsaamista: 0,
      eiTunnistettu: 1,
      tunnistettuTyokokemuksella: 1,
      tunnistettuOpinnoilla: 0,
      tunnistettuHarrastuksilla: 0,
      tunnistustapaTiedossa: 1,
    });
    expect(tulos.tutkinnonOsat.find((o) => o.tutkinnonOsaId === 12)).toMatchObject({
      jonkinVerranOsaamista: 1,
      tunnistettuTyokokemuksella: 1,
      tunnistettuOpinnoilla: 1,
      tunnistustapaTiedossa: 1,
    });
    expect(tulos.tunnistettuOsaaminen.tunnistustapaPuuttuu).toBe(1);
    expect(tulos).not.toHaveProperty("profiili");
  });

  it("puuttuva tunnistustapa lasketaan vain haastatteluista, joilta peruste puuttuu kokonaan", async () => {
    // Ilman konfiguraatiota osat eivät luokitu yhteisiksi (ryhmä "muu"), joten
    // uuden haastattelun yhteisen osan NULL-peruste ei saa näkyä puuttuvana.
    const uusi = await haastattelu(9010, { tyokokemusVuodet: 1 });
    const vanha = await haastattelu(9010, { tyokokemusVuodet: 2 });
    await tunnistus(uusi, 9010, 31, "osaamista", [true, false, false]);
    await tunnistus(uusi, 9010, 32, "osaamista");
    await tunnistus(vanha, 9010, 31, "osaamista");
    await tunnistus(vanha, 9010, 32, "jonkin_verran_osaamista");
    await tunnistus(vanha, 9010, 33, "ei_tunnistettu");

    const tulos = await withDatabase(() => haeYhteenveto(9010));
    expect(tulos.tunnistettuOsaaminen.tunnistustapaPuuttuu).toBe(2);
    expect(tulos.tutkinnonOsat.find((o) => o.tutkinnonOsaId === 32)).toMatchObject({
      ryhma: "muu",
      tunnistettuTyokokemuksella: null,
      tunnistustapaTiedossa: 0,
    });
  });

  it("tyhjä tutkinto palauttaa nollatilaston eikä kaadu ilman konfiguraatiota", async () => {
    const tulos = await withDatabase(() => haeYhteenveto(9099));
    expect(tulos).toMatchObject({
      tutkintoId: 9099,
      nimi: null,
      kayttajaMaarat: { aloitetutHaastattelut: 0, valmistuneetRaportit: 0, kielet: {} },
      tutkinnonOsat: [],
    });
    expect(tulos.opiskelijoidenTaustatiedot.tyokokemusVuosina.keskiarvo).toBeNull();
  });
});

describe("haeKaikkiYhteenvedot", () => {
  it("palauttaa listan tutkintojen yhteenvedot samassa järjestyksessä aikavälillä rajattuna", async () => {
    await haastattelu(9020, { tyokokemusVuodet: 1, aloitusaika: "2026-05-10T12:00:00Z" });
    await haastattelu(9020, { tyokokemusVuodet: 2, aloitusaika: "2026-06-10T12:00:00Z" });
    await haastattelu(9021, { tyokokemusVuodet: 1, aloitusaika: "2026-05-10T12:00:00Z" });
    // Ilman valmista raporttia tutkinto ei kuulu raportointilistaukseen.
    await haastattelu(9022, { tyokokemusVuodet: null });

    const [kaikki, lista] = await withDatabase(() =>
      Promise.all([haeKaikkiYhteenvedot(), haeSaatavillaOlevatTutkinnot()]),
    );
    expect(kaikki.map((y) => y.tutkintoId)).toEqual(lista.map((t) => t.tutkintoId));
    expect(kaikki.some((y) => y.tutkintoId === 9022)).toBe(false);
    expect(kaikki.find((y) => y.tutkintoId === 9020)?.kayttajaMaarat.aloitetutHaastattelut).toBe(2);

    const toukokuu = await withDatabase(() =>
      haeKaikkiYhteenvedot({ alku: "2026-05-01", loppu: "2026-05-31" }),
    );
    expect(toukokuu.find((y) => y.tutkintoId === 9020)?.kayttajaMaarat.aloitetutHaastattelut).toBe(
      1,
    );
    expect(kaikki.every((y) => !("profiili" in y))).toBe(true);
    expect(toukokuu.every((y) => !("profiili" in y))).toBe(true);
  });
});

describe("tutkintojen nimet (snapshot)", () => {
  it("haastattelun nimi-snapshot voittaa konfiguraation nimen, diaarinumero tulee konfiguraatiosta", async () => {
    await query(
      `INSERT INTO "tutkintokonfiguraatio" ("id", "diaarinumero", "tutkinto_data")
       VALUES ('9004', '1/011/2020', $1::jsonb)`,
      [JSON.stringify({ nimi: { fi: "Konfiguraation nimi" } })],
    );
    await haastattelu(9004, { tyokokemusVuodet: 1, tutkintoNimi: { fi: "Snapshot-nimi" } });

    const yhteenveto = await withDatabase(() => haeYhteenveto(9004));
    expect(yhteenveto.nimi).toEqual({ fi: "Snapshot-nimi" });

    const valinnat = await withDatabase(() => haeSaatavillaOlevatTutkinnot());
    expect(valinnat.find((v) => v.tutkintoId === 9004)).toEqual({
      tutkintoId: 9004,
      nimi: { fi: "Snapshot-nimi" },
      diaarinumero: "1/011/2020",
      haastatteluita: 1,
      profiilit: [],
    });
  });

  it("ilman snapshotia nimi luetaan konfiguraatiosta", async () => {
    await query(
      `INSERT INTO "tutkintokonfiguraatio" ("id", "tutkinto_data") VALUES ('9005', $1::jsonb)`,
      [JSON.stringify({ nimi: { fi: "Vain konfiguraatiossa" } })],
    );
    await haastattelu(9005, { tyokokemusVuodet: 1 });

    const valinnat = await withDatabase(() => haeSaatavillaOlevatTutkinnot());
    expect(valinnat.find((v) => v.tutkintoId === 9005)?.nimi).toEqual({
      fi: "Vain konfiguraatiossa",
    });
  });
});

describe("haeHaastattelut", () => {
  it("liittää riveille osaamisalan nimen tutkinnon perusteesta", async () => {
    // Puutarha-alan perustutkinto, osaamisala 1777 = Viheralan osaamisala.
    const peruste = await readFile(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "fixtures",
        "eperusteet",
        "9714420.json",
      ),
      "utf-8",
    );
    await query(
      `INSERT INTO "tutkintokonfiguraatio" ("id", "tutkinto_data") VALUES ('9030', $1::jsonb)`,
      [peruste],
    );
    await haastattelu(9030, { tyokokemusVuodet: 1, osaamisalaKoodi: "1777" });

    const rivit = await withDatabase(() => haeHaastattelut(9030));
    expect(rivit).toHaveLength(1);
    const [rivi] = rivit;
    expect(rivi.osaamisalaKoodi).toBe("1777");
    expect(rivi.osaamisalaNimi?.fi).toBe("Viheralan osaamisala");
    expect(rivi.profiiliId).toBeNull();
  });
});

describe("profiilirajaus", () => {
  it("rajaa yhteenvedon ja haastattelut profiiliin ja listaa profiilit", async () => {
    const p1 = await profiili(9007, "Oppisopimus");
    const p2 = await profiili(9007, "Vanha", true);
    const a = await haastattelu(9007, { tyokokemusVuodet: 1, profiiliId: p1 });
    const b = await haastattelu(9007, { tyokokemusVuodet: 2, profiiliId: p2 });
    await haastattelu(9007, { tyokokemusVuodet: 3 });
    await tunnistus(a, 9007, 21, "osaamista", [false, true, false]);
    await tunnistus(b, 9007, 21, "osaamista", [true, false, false]);

    const rajattu = await withDatabase(() => haeYhteenveto(9007, undefined, p1));
    expect(rajattu.profiili).toEqual({
      profiiliId: p1,
      nimi: { fi: "Oppisopimus" },
      poistettu: false,
    });
    expect(rajattu.kayttajaMaarat.aloitetutHaastattelut).toBe(1);
    expect(rajattu.tutkinnonOsat).toEqual([
      expect.objectContaining({
        tutkinnonOsaId: 21,
        osaamista: 1,
        tunnistettuTyokokemuksella: 0,
        tunnistettuOpinnoilla: 1,
      }),
    ]);

    const kaikki = await withDatabase(() => haeYhteenveto(9007));
    expect(kaikki.kayttajaMaarat.aloitetutHaastattelut).toBe(3);
    expect(kaikki).not.toHaveProperty("profiili");

    const kaikkiHaastattelut = await withDatabase(() => haeHaastattelut(9007));
    expect(kaikkiHaastattelut).toHaveLength(3);
    expect(kaikkiHaastattelut.map((h) => h.profiiliId)).toEqual(
      expect.arrayContaining([p1, p2, null]),
    );

    const haastattelut = await withDatabase(() => haeHaastattelut(9007, undefined, p2));
    expect(haastattelut).toHaveLength(1);
    expect(haastattelut[0]).toMatchObject({
      profiiliId: p2,
      tunnistettuTyokokemuksella: true,
      tunnistettuOpinnoilla: false,
      tunnistettuHarrastuksilla: false,
    });

    const valinta = (await withDatabase(() => haeSaatavillaOlevatTutkinnot())).find(
      (v) => v.tutkintoId === 9007,
    );
    expect(valinta?.profiilit).toEqual(
      expect.arrayContaining([
        { profiiliId: p1, nimi: { fi: "Oppisopimus" }, poistettu: false, haastatteluita: 1 },
        { profiiliId: p2, nimi: { fi: "Vanha" }, poistettu: true, haastatteluita: 1 },
      ]),
    );

    const km = (await withDatabase(() => haeKayttajamaarat())).find((r) => r.tutkintoId === 9007);
    expect(km).toMatchObject({ kayttajaMaara: 3, profiiliTuntematon: 1 });
    expect(km?.profiilit.map((p) => p.profiiliId).sort()).toEqual([p1, p2].sort());
  });

  it("profiilin on kuuluttava tutkintoon", async () => {
    const oma = await profiili(9008, "Oma");
    const vieras = await profiili(9009, "Vieras");
    await haastattelu(9008, { tyokokemusVuodet: 1, profiiliId: 424242 });

    expect(await withDatabase(() => profiiliKuuluuTutkintoon(9008, oma))).toBe(true);
    expect(await withDatabase(() => profiiliKuuluuTutkintoon(9008, vieras))).toBe(false);
    // Kokonaan poistettu profiili löytyy vielä haastatteludatasta.
    expect(await withDatabase(() => profiiliKuuluuTutkintoon(9008, 424242))).toBe(true);
  });
});

describe("tutkinnollaOnValmiitaHaastatteluja", () => {
  it("vaatii vähintään yhden haastattelun, jolla on työkokemus", async () => {
    await haastattelu(9006, { tyokokemusVuodet: null });
    expect(await withDatabase(() => tutkinnollaOnValmiitaHaastatteluja(9006))).toBe(false);

    await haastattelu(9006, { tyokokemusVuodet: 0 });
    expect(await withDatabase(() => tutkinnollaOnValmiitaHaastatteluja(9006))).toBe(true);

    const valinnat = await withDatabase(() => haeSaatavillaOlevatTutkinnot());
    expect(valinnat.find((v) => v.tutkintoId === 9006)?.haastatteluita).toBe(1);
  });
});
