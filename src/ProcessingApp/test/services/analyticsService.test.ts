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

import { describe, expect, it } from "vitest";
import { kirjaaHaastatteluAloitettu, kirjaaTilasto } from "../../app/services/analyticsService";
import { haeYhteenveto } from "../../app/services/statisticsQueryService";
import { valmisteleTilastoPyynto } from "../../app/services/tilastotRouteHelpers";
import { luoTestiDatabase } from "../fixtures/pgliteDatabase";

const { withDatabase, query } = luoTestiDatabase();

type TunnistusRivi = {
  tutkinnon_osa_id: number | null;
  tunnistus_taso: string;
  profiili_id: string | number | null;
  tunnistettu_tyokokemuksella: boolean | null;
  tunnistettu_opinnoilla: boolean | null;
  tunnistettu_harrastuksilla: boolean | null;
};

const lueTunnistukset = (threadId: string) =>
  query<TunnistusRivi>(
    `SELECT "tutkinnon_osa_id", "tunnistus_taso", "profiili_id", "tunnistettu_tyokokemuksella",
            "tunnistettu_opinnoilla", "tunnistettu_harrastuksilla"
     FROM "tunnistustulokset" WHERE "thread_id" = $1 ORDER BY "id"`,
    [threadId],
  );

describe("kirjaaHaastatteluAloitettu", () => {
  const lueAnalytiikka = (threadId: string) =>
    query<{ profiili_id: string | number | null; osaamisala_koodi: string | null }>(
      `SELECT "profiili_id", "osaamisala_koodi" FROM "haastattelu_analytiikka"
       WHERE "thread_id" = $1`,
      [threadId],
    );

  it("tallentaa profiilin ja osaamisalan", async () => {
    await withDatabase(() =>
      kirjaaHaastatteluAloitettu({
        threadId: "t-aloitus-1",
        tutkintoId: 9110,
        profiiliId: 39,
        osaamisalaKoodi: "3089",
      }),
    );
    const [rivi] = await lueAnalytiikka("t-aloitus-1");
    expect(Number(rivi.profiili_id)).toBe(39);
    expect(rivi.osaamisala_koodi).toBe("3089");
  });

  it("puuttuva tai tyhjä osaamisala tallentuu NULLina", async () => {
    await withDatabase(async () => {
      await kirjaaHaastatteluAloitettu({ threadId: "t-aloitus-2", tutkintoId: 9110 });
      await kirjaaHaastatteluAloitettu({
        threadId: "t-aloitus-3",
        tutkintoId: 9110,
        osaamisalaKoodi: "",
      });
    });
    expect((await lueAnalytiikka("t-aloitus-2"))[0].osaamisala_koodi).toBeNull();
    expect((await lueAnalytiikka("t-aloitus-3"))[0].osaamisala_koodi).toBeNull();
  });
});

describe("kirjaaTilasto", () => {
  it("tallentaa tunnistusperusteet ja yhteisten osien NULL-arvot", async () => {
    await withDatabase(async () => {
      await kirjaaHaastatteluAloitettu({ threadId: "t-kirjaa-1", tutkintoId: 9101 });
      await kirjaaTilasto({
        threadId: "t-kirjaa-1",
        tutkintoId: 9101,
        profiiliId: 7,
        tyokokemusVuodet: 3,
        tulokset: [
          {
            tutkinnonOsaId: 1,
            tunnistusTaso: "osaamista",
            tunnistettuTyokokemuksella: true,
            tunnistettuOpinnoilla: false,
            tunnistettuHarrastuksilla: true,
          },
          {
            tutkinnonOsaId: 2,
            tunnistusTaso: "jonkin_verran_osaamista",
            tunnistettuTyokokemuksella: null,
            tunnistettuOpinnoilla: null,
            tunnistettuHarrastuksilla: null,
          },
        ],
      });
    });

    const rivit = await lueTunnistukset("t-kirjaa-1");
    expect(rivit.map((r) => ({ ...r, profiili_id: Number(r.profiili_id) }))).toEqual([
      {
        tutkinnon_osa_id: 1,
        tunnistus_taso: "osaamista",
        profiili_id: 7,
        tunnistettu_tyokokemuksella: true,
        tunnistettu_opinnoilla: false,
        tunnistettu_harrastuksilla: true,
      },
      {
        tutkinnon_osa_id: 2,
        tunnistus_taso: "jonkin_verran_osaamista",
        profiili_id: 7,
        tunnistettu_tyokokemuksella: null,
        tunnistettu_opinnoilla: null,
        tunnistettu_harrastuksilla: null,
      },
    ]);
    const [analytiikka] = await query<{ tyokokemus_vuodet: number }>(
      `SELECT "tyokokemus_vuodet" FROM "haastattelu_analytiikka" WHERE "thread_id" = $1`,
      ["t-kirjaa-1"],
    );
    expect(Number(analytiikka.tyokokemus_vuodet)).toBe(3);
  });

  it("raportin uudelleenmuodostus korvaa aiemmat tunnistusrivit", async () => {
    const tulos = (taso: string) => ({
      tutkinnonOsaId: 5,
      tunnistusTaso: taso,
      tunnistettuTyokokemuksella: true,
      tunnistettuOpinnoilla: false,
      tunnistettuHarrastuksilla: false,
    });
    await withDatabase(async () => {
      await kirjaaHaastatteluAloitettu({ threadId: "t-kirjaa-2", tutkintoId: 9102 });
      await kirjaaTilasto({
        threadId: "t-kirjaa-2",
        tutkintoId: 9102,
        tyokokemusVuodet: 1,
        tulokset: [tulos("ei_tunnistettu")],
      });
      await kirjaaTilasto({
        threadId: "t-kirjaa-2",
        tutkintoId: 9102,
        tyokokemusVuodet: 1,
        tulokset: [tulos("osaamista")],
      });
    });

    const rivit = await lueTunnistukset("t-kirjaa-2");
    expect(rivit.map((r) => r.tunnistus_taso)).toEqual(["osaamista"]);

    const yhteenveto = await withDatabase(() => haeYhteenveto(9102));
    expect(yhteenveto.tunnistettuOsaaminen.yhteensa).toEqual({
      osaamista: 1,
      jonkinVerranOsaamista: 0,
      eiTunnistettu: 0,
    });
  });
});

describe("valmisteleTilastoPyynto", () => {
  const pyynto = (haku = "") => new Request(`http://localhost/tilastot${haku}`);

  async function tutkintoProfiililla(tutkintoId: number): Promise<number> {
    await query(
      `INSERT INTO "tutkintokonfiguraatio" ("id", "tutkinto_data") VALUES ($1, '{}'::jsonb)
       ON CONFLICT ("id") DO NOTHING`,
      [String(tutkintoId)],
    );
    const [rivi] = await query<{ id: string | number }>(
      `INSERT INTO "tutkintoprofiili" ("tutkinto_id", "nimi") VALUES ($1, $2::jsonb) RETURNING "id"`,
      [String(tutkintoId), JSON.stringify({ fi: "Profiili" })],
    );
    await query(
      `INSERT INTO "haastattelu_analytiikka" ("thread_id", "tutkinto_id", "tyokokemus_vuodet")
       VALUES ($1, $2, 1)`,
      [`t-valmistele-${tutkintoId}`, tutkintoId],
    );
    return Number(rivi.id);
  }

  async function virhe(tulos: Awaited<ReturnType<typeof valmisteleTilastoPyynto>>) {
    if (tulos.ok) throw new Error("Odotettiin virhettä");
    expect(tulos.response.status).toBe(400);
    return (await tulos.response.json()) as { error: string };
  }

  it("hyväksyy tutkintoon kuuluvan profiilin ja palauttaa rajauksen", async () => {
    const profiiliId = await tutkintoProfiililla(9103);
    const tulos = await withDatabase(() =>
      valmisteleTilastoPyynto(
        { tutkintoId: "9103" },
        pyynto(`?profiiliId=${profiiliId}&alku=2026-01-01`),
      ),
    );
    expect(tulos).toEqual({
      ok: true,
      tutkintoId: 9103,
      aikavali: { alku: "2026-01-01" },
      profiiliId,
    });
  });

  it("ilman profiilia rajaus on null", async () => {
    await tutkintoProfiililla(9104);
    const tulos = await withDatabase(() =>
      valmisteleTilastoPyynto({ tutkintoId: "9104" }, pyynto()),
    );
    expect(tulos).toMatchObject({ ok: true, profiiliId: null });
  });

  it("hylkää toisen tutkinnon profiilin ja virheellisen arvon", async () => {
    await tutkintoProfiililla(9105);
    const vieras = await tutkintoProfiililla(9106);

    const vaaraTutkinto = await withDatabase(() =>
      valmisteleTilastoPyynto({ tutkintoId: "9105" }, pyynto(`?profiiliId=${vieras}`)),
    );
    expect(await virhe(vaaraTutkinto)).toEqual({ error: "Invalid profiiliId" });

    const eiNumero = await withDatabase(() =>
      valmisteleTilastoPyynto({ tutkintoId: "9105" }, pyynto("?profiiliId=abc")),
    );
    expect(await virhe(eiNumero)).toEqual({ error: "Invalid profiiliId" });
  });

  it("tuntematon tutkinto on virhe, vaikka profiili olisi annettu", async () => {
    const profiiliId = await tutkintoProfiililla(9107);
    const tulos = await withDatabase(() =>
      valmisteleTilastoPyynto({ tutkintoId: "9198" }, pyynto(`?profiiliId=${profiiliId}`)),
    );
    expect((await virhe(tulos)).error).not.toBe("Invalid profiiliId");
  });
});
