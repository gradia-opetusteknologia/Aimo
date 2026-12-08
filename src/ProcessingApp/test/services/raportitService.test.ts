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

import type { LuoRaporttiRequest } from "@ostu/models";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aloitaHaastatteluIstunto, getIstunto } from "../../app/services/istunnotService";
import {
  getRaportti,
  getRaporttiPdf,
  haeSaikeenRaportti,
  luoRaportti,
  tallennaPdf,
  tallennaValmisRaportti,
} from "../../app/services/raportitService";
import { luoTestiDatabase } from "../fixtures/pgliteDatabase";

const { poistaSaie } = vi.hoisted(() => ({ poistaSaie: vi.fn(async (_id: string) => {}) }));
vi.mock("../../app/langgraph/saikeenPoisto", () => ({ poistaSaie }));

const { withDatabase, query, kayttaja } = luoTestiDatabase();

beforeEach(() => {
  poistaSaie.mockClear();
});

/** Palvelu tallentaa sisällön sellaisenaan jsonb:ksi; rakenteella ei ole väliä. */
function raporttiData(merkki: string) {
  return { merkki } as unknown as LuoRaporttiRequest["raporttiData"];
}

function pyynto(merkki: string): LuoRaporttiRequest {
  return { kohdeTutkintoId: 101, alkuperainenKieli: "fi", raporttiData: raporttiData(merkki) };
}

const PDFIT = {
  fi: Buffer.from("%PDF-fi"),
  sv: Buffer.from("%PDF-sv"),
  en: Buffer.from("%PDF-en"),
};

describe("luoRaportti", () => {
  it("poistaa keskeneräisen istunnon samassa transaktiossa", async () => {
    const u = await kayttaja("raportti-istunto");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-r-istunto", kieli: "fi", tutkintoId: 101 });

      const meta = await luoRaportti(u, { ...pyynto("eka"), kohdeOsaamisalaKoodi: "1234" });
      expect(meta).toMatchObject({
        kohdeTutkintoId: 101,
        kohdeOsaamisalaKoodi: "1234",
        alkuperainenKieli: "fi",
        raporttiData: { merkki: "eka" },
      });
      expect(await getIstunto(u)).toBeNull();
      // Säikeen välitila (myös hylätyt viestit) poistetaan raportin valmistuessa.
      expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-r-istunto");
    });
  });

  it("korvaa aiemman raportin ja nollaa sen PDF:t", async () => {
    const u = await kayttaja("raportti-korvaus");
    await withDatabase(async () => {
      const eka = await luoRaportti(u, pyynto("eka"));
      expect(await tallennaPdf(u, PDFIT)).toBe(true);

      const toka = await luoRaportti(u, { ...pyynto("toka"), alkuperainenKieli: "sv" });
      expect(toka.id).toBe(eka.id);
      expect(await getRaportti(u)).toMatchObject({
        alkuperainenKieli: "sv",
        raporttiData: { merkki: "toka" },
      });
      expect(await getRaporttiPdf(u, "fi")).toBeNull();
    });

    const rivit = await query('SELECT 1 FROM "raportit" WHERE "omistaja_aimo_user_id" = $1', [u]);
    expect(rivit).toHaveLength(1);
    // Ilman keskeneräistä istuntoa ei ole säiettäkään poistettavaksi.
    expect(poistaSaie).not.toHaveBeenCalled();
  });
});

describe("tallennaValmisRaportti", () => {
  it("resolvoi omistajan säikeestä", async () => {
    const u = await kayttaja("valmis-raportti");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-valmis", kieli: "en", tutkintoId: 303 });

      const tallennettu = await tallennaValmisRaportti("t-valmis", raporttiData("valmis"), {
        kohdeTutkintoId: 303,
        alkuperainenKieli: "en",
      });
      expect(tallennettu).toBe(true);
      expect(await getRaportti(u)).toMatchObject({
        kohdeTutkintoId: 303,
        raporttiData: { merkki: "valmis" },
      });
      expect(await getIstunto(u)).toBeNull();
      expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-valmis");
    });
  });

  it("saman säikeen toinen tallennus ei korvaa ensimmäistä eikä sen lähdesäiettä", async () => {
    const u = await kayttaja("valmis-raportti-tupla");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-tupla", kieli: "fi", tutkintoId: 101 });
      const meta = { kohdeTutkintoId: 101, alkuperainenKieli: "fi" } as const;

      expect(await tallennaValmisRaportti("t-tupla", raporttiData("eka"), meta)).toBe(true);
      expect(await tallennaValmisRaportti("t-tupla", raporttiData("toka"), meta)).toBe(false);

      expect(await haeSaikeenRaportti(u, "t-tupla")).toMatchObject({
        raporttiData: { merkki: "eka" },
      });
      expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-tupla");
    });
  });

  it("tuntematon säie ei luo raporttia", async () => {
    await withDatabase(async () => {
      const tallennettu = await tallennaValmisRaportti("t-ei-ole", raporttiData("x"), {
        kohdeTutkintoId: 101,
        alkuperainenKieli: "fi",
      });
      expect(tallennettu).toBe(false);
    });
    const rivit = await query(`SELECT 1 FROM "raportit" WHERE "raportti_data"->>'merkki' = 'x'`);
    expect(rivit).toHaveLength(0);
  });
});

describe("haeSaikeenRaportti", () => {
  it("palauttaa raportin vain sille säikeelle ja omistajalle, josta se muodostettiin", async () => {
    const u = await kayttaja("saikeen-raportti");
    const muu = await kayttaja("saikeen-raportti-muu");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-lahde", kieli: "fi", tutkintoId: 101 });
      await tallennaValmisRaportti("t-lahde", raporttiData("lahde"), {
        kohdeTutkintoId: 101,
        alkuperainenKieli: "fi",
      });

      expect(await haeSaikeenRaportti(u, "t-lahde")).toMatchObject({
        raporttiData: { merkki: "lahde" },
      });
      expect(await haeSaikeenRaportti(u, "t-joku-muu")).toBeNull();
      expect(await haeSaikeenRaportti(muu, "t-lahde")).toBeNull();
    });
  });

  it("uusi raportti korvaa lähteen, joten aiemman kyselyn säie ei enää osu", async () => {
    const u = await kayttaja("saikeen-raportti-korvaus");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-vanha", kieli: "fi", tutkintoId: 101 });
      await tallennaValmisRaportti("t-vanha", raporttiData("vanha"), {
        kohdeTutkintoId: 101,
        alkuperainenKieli: "fi",
      });
      await aloitaHaastatteluIstunto(u, { threadId: "t-uusi", kieli: "fi", tutkintoId: 101 });
      await tallennaValmisRaportti("t-uusi", raporttiData("uusi"), {
        kohdeTutkintoId: 101,
        alkuperainenKieli: "fi",
      });

      expect(await haeSaikeenRaportti(u, "t-vanha")).toBeNull();
      expect(await haeSaikeenRaportti(u, "t-uusi")).toMatchObject({
        raporttiData: { merkki: "uusi" },
      });
    });
  });

  it("ilman istuntoa luodulla raportilla ei ole lähdesäiettä", async () => {
    const u = await kayttaja("saikeen-raportti-ei-istuntoa");
    await withDatabase(async () => {
      await luoRaportti(u, pyynto("ilman"));
    });
    const rivit = await query(
      'SELECT "lahde_thread_id" FROM "raportit" WHERE "omistaja_aimo_user_id" = $1',
      [u],
    );
    expect(rivit).toEqual([{ lahde_thread_id: null }]);
  });
});

describe("PDF:t", () => {
  it("tallennetut tavut palautuvat kielittäin muuttumattomina", async () => {
    const u = await kayttaja("pdf");
    await withDatabase(async () => {
      await luoRaportti(u, pyynto("pdf"));
      expect(await tallennaPdf(u, PDFIT)).toBe(true);

      for (const kieli of ["fi", "sv", "en"] as const) {
        const pdf = await getRaporttiPdf(u, kieli);
        expect(pdf?.equals(PDFIT[kieli])).toBe(true);
      }
    });
  });

  it("ilman raporttia tallennus palauttaa false", async () => {
    const u = await kayttaja("pdf-ei-raporttia");
    await withDatabase(async () => {
      expect(await tallennaPdf(u, PDFIT)).toBe(false);
      expect(await getRaporttiPdf(u, "fi")).toBeNull();
    });
  });
});
