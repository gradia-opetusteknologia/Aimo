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

import type { IstunnonTilaUpsertRequest } from "@ostu/models";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  aloitaHaastatteluIstunto,
  deleteIstunto,
  getIstunto,
  getThreadOwner,
  upsertIstunto,
} from "../../app/services/istunnotService";
import { luoTestiDatabase } from "../fixtures/pgliteDatabase";

const { poistaSaie } = vi.hoisted(() => ({ poistaSaie: vi.fn(async (_id: string) => {}) }));
vi.mock("../../app/langgraph/saikeenPoisto", () => ({ poistaSaie }));

const { withDatabase, query, kayttaja } = luoTestiDatabase();

beforeEach(() => {
  poistaSaie.mockClear();
});

const LUONNOS: IstunnonTilaUpsertRequest = {
  vaihe: "esitietolomake",
  kieli: "fi",
  tutkintoId: 101,
};

describe("upsertIstunto", () => {
  it("uusi istunto saa version 1 ja päivitys kasvattaa versiota", async () => {
    const u = await kayttaja("versio");
    await withDatabase(async () => {
      const eka = await upsertIstunto(u, LUONNOS);
      expect(eka).toMatchObject({ ok: true, istunto: { version: 1, tutkintoId: 101 } });

      const toka = await upsertIstunto(u, { ...LUONNOS, version: 1 });
      expect(toka).toMatchObject({ ok: true, istunto: { version: 2 } });
    });
  });

  it("vanhentunut versio hylätään eikä rivi muutu", async () => {
    const u = await kayttaja("versioristiriita");
    await withDatabase(async () => {
      await upsertIstunto(u, LUONNOS);
      const tulos = await upsertIstunto(u, { ...LUONNOS, tutkintoId: 202, version: 5 });
      expect(tulos).toMatchObject({ ok: false, status: 409, koodi: "versioristiriita" });
      expect(await getIstunto(u)).toMatchObject({ version: 1, tutkintoId: 101 });
    });
  });

  it("kyselyn kieltä ei voi vaihtaa, paitsi uudella kyselyllä", async () => {
    const u = await kayttaja("kielilukko");
    await withDatabase(async () => {
      await upsertIstunto(u, LUONNOS);
      const lukittu = await upsertIstunto(u, { ...LUONNOS, kieli: "sv" });
      expect(lukittu).toMatchObject({ ok: false, status: 409, koodi: "kielilukko" });

      const uusi = await upsertIstunto(u, { ...LUONNOS, kieli: "sv", uusiKysely: true });
      expect(uusi).toMatchObject({ ok: true, istunto: { kieli: "sv", version: 2 } });
    });
  });

  it("ilman tutkintoa ei synny luonnosta", async () => {
    const u = await kayttaja("eitutkintoa");
    await withDatabase(async () => {
      const tulos = await upsertIstunto(u, { vaihe: "esitietolomake", kieli: "fi" });
      expect(tulos).toMatchObject({ ok: false, status: 400, koodi: "tutkintoPuuttuu" });
      expect(await getIstunto(u)).toBeNull();
    });
  });

  it("osittainen tallennus perii kentät, uusi kysely ei peri haastattelun sisältöä", async () => {
    const u = await kayttaja("perinta");
    await withDatabase(async () => {
      await upsertIstunto(u, {
        ...LUONNOS,
        osaamisalaKoodi: "1234",
        suunnitelma: { aiheet: ["a"] },
        historia: [{ rooli: "ai" }],
        tunnistetutOsaamiset: [{ id: 1 }],
      });

      const osittainen = await upsertIstunto(u, {
        vaihe: "esitietolomake",
        kieli: "fi",
        version: 1,
      });
      expect(osittainen).toMatchObject({
        ok: true,
        istunto: {
          tutkintoId: 101,
          osaamisalaKoodi: "1234",
          suunnitelma: { aiheet: ["a"] },
          historia: [{ rooli: "ai" }],
          tunnistetutOsaamiset: [{ id: 1 }],
        },
      });

      const uusi = await upsertIstunto(u, {
        vaihe: "esitietolomake",
        kieli: "fi",
        tutkintoId: 202,
        uusiKysely: true,
      });
      expect(uusi).toMatchObject({
        ok: true,
        istunto: {
          tutkintoId: 202,
          osaamisalaKoodi: null,
          suunnitelma: null,
          historia: null,
          tunnistetutOsaamiset: null,
        },
      });
    });
  });

  it("bigint-profiili palautuu numerona", async () => {
    const u = await kayttaja("profiili");
    await withDatabase(async () => {
      const tulos = await upsertIstunto(u, { ...LUONNOS, profiiliId: 7 });
      expect(tulos.ok && tulos.istunto.profiiliId).toBe(7);
    });
  });

  it("paluu haastattelusta esitietoihin nollaa istunnon ja irrottaa säikeen", async () => {
    const u = await kayttaja("nollaus");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-nollaus", kieli: "fi", tutkintoId: 101 });

      // Kieli- ja versiolukkoa ei sovelleta nollaukseen.
      const tulos = await upsertIstunto(u, { ...LUONNOS, kieli: "sv", version: 999 });
      expect(tulos).toMatchObject({
        ok: true,
        istunto: { vaihe: "esitietolomake", kieli: "sv", threadId: null },
      });
      expect(await getThreadOwner("t-nollaus")).toBeNull();
      // Irrotetun säikeen välitila (myös hylätyt viestit) poistetaan heti.
      expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-nollaus");
    });
  });

  it("uusi kysely haastattelun päälle poistaa vanhan säikeen", async () => {
    const u = await kayttaja("uusi-kysely-saie");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-korvattava", kieli: "fi", tutkintoId: 101 });
      const tulos = await upsertIstunto(u, { ...LUONNOS, uusiKysely: true });
      expect(tulos).toMatchObject({ ok: true, istunto: { threadId: null } });
      expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-korvattava");
    });
  });

  it("tallennus, joka säilyttää säikeen, ei poista sitä", async () => {
    const u = await kayttaja("saie-sailyy");
    await withDatabase(async () => {
      await upsertIstunto(u, LUONNOS);
      await aloitaHaastatteluIstunto(u, { threadId: "t-sailyy", kieli: "fi" });
      await upsertIstunto(u, { vaihe: "haastattelu", kieli: "fi", version: 2 });
      await aloitaHaastatteluIstunto(u, { threadId: "t-sailyy", kieli: "fi" });
    });
    expect(poistaSaie).not.toHaveBeenCalled();
  });

  it("haastatteluvaiheen tallennus jääneellä uusiKysely-lipulla ei irrota säiettä", async () => {
    const u = await kayttaja("uusi-kysely-jaanne");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-kaynnissa", kieli: "fi", tutkintoId: 101 });
      const tulos = await upsertIstunto(u, {
        vaihe: "haastattelu",
        kieli: "fi",
        uusiKysely: true,
      });
      expect(tulos).toMatchObject({
        ok: true,
        istunto: { threadId: "t-kaynnissa", tutkintoId: 101 },
      });
    });
    expect(poistaSaie).not.toHaveBeenCalled();
  });
});

describe("aloitaHaastatteluIstunto", () => {
  it("sitoo säikeen, lukitsee vaiheen ja muistaa esitiedot ilman liittyvyyksiä", async () => {
    const u = await kayttaja("aloitus");
    await withDatabase(async () => {
      await upsertIstunto(u, LUONNOS);
      const istunto = await aloitaHaastatteluIstunto(u, {
        threadId: "t-aloitus",
        kieli: "fi",
        esitietolomake: { tyokokemus: [{ nimike: "kokki", liittyyTutkintoon: "liittyy" }] },
      });
      expect(istunto).toMatchObject({
        vaihe: "haastattelu",
        threadId: "t-aloitus",
        tutkintoId: 101,
        version: 2,
      });
      expect(await getThreadOwner("t-aloitus")).toBe(u);

      // Haastatteluvaiheen tallennus säilyttää säikeen.
      const tallennus = await upsertIstunto(u, { vaihe: "haastattelu", kieli: "fi", version: 2 });
      expect(tallennus).toMatchObject({ ok: true, istunto: { threadId: "t-aloitus" } });
    });

    const [muistettu] = await query(
      'SELECT "esitiedot", "tutkinto_id" FROM "kayttajan_esitiedot" WHERE "aimo_user_id" = $1',
      [u],
    );
    expect(muistettu).toEqual({
      esitiedot: { tyokokemus: [{ nimike: "kokki" }] },
      tutkinto_id: 101,
    });
  });

  it("uusi säie korvaa aiemman ja aiempi poistetaan", async () => {
    const u = await kayttaja("aloitus-korvaus");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(u, { threadId: "t-vanha", kieli: "fi", tutkintoId: 101 });
      await aloitaHaastatteluIstunto(u, { threadId: "t-uusi", kieli: "fi" });
      expect(await getThreadOwner("t-uusi")).toBe(u);
      expect(await getThreadOwner("t-vanha")).toBeNull();
    });
    expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-vanha");
  });
});

describe("omistajuus ja elinkaari", () => {
  it("säikeen omistaja on oikea eikä toinen käyttäjä näe tai poista istuntoa", async () => {
    const a = await kayttaja("omistaja-a");
    const b = await kayttaja("omistaja-b");
    await withDatabase(async () => {
      await aloitaHaastatteluIstunto(a, { threadId: "t-omistaja", kieli: "fi", tutkintoId: 101 });

      expect(await getThreadOwner("t-omistaja")).toBe(a);
      expect(await getThreadOwner("t-tuntematon")).toBeNull();
      expect(await getIstunto(b)).toBeNull();

      await deleteIstunto(b);
      expect(await getIstunto(a)).not.toBeNull();
      expect(poistaSaie).not.toHaveBeenCalled();

      await deleteIstunto(a);
      expect(await getIstunto(a)).toBeNull();
      expect(poistaSaie).toHaveBeenCalledExactlyOnceWith("t-omistaja");
    });
  });

  it("käyttäjän poisto poistaa istunnon (ON DELETE CASCADE)", async () => {
    const u = await kayttaja("cascade");
    await withDatabase(() => upsertIstunto(u, LUONNOS));

    await query('DELETE FROM "aimo_users" WHERE "aimo_user_id" = $1', [u]);

    const rivit = await query('SELECT 1 FROM "istunnon_tila" WHERE "omistaja_aimo_user_id" = $1', [
      u,
    ]);
    expect(rivit).toHaveLength(0);
  });
});
