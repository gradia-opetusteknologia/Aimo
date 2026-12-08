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
import { aloitaHaastatteluIstunto } from "../../app/services/istunnotService";
import { luoRaportti, tallennaPdf } from "../../app/services/raportitService";
import { haeTietopyynto } from "../../app/services/tietopyyntoService";
import { luoTestiDatabase } from "../fixtures/pgliteDatabase";

/** Säikeiden välitila (`channel_values`) thread_id:n mukaan; `Error` = lukuvirhe. */
const { valitilat } = vi.hoisted(() => ({
  valitilat: new Map<string, Record<string, unknown> | Error>(),
}));
vi.mock("../../app/langgraph/checkpointer", () => ({
  initCheckpointer: async () => ({
    getTuple: async ({ configurable }: { configurable: { thread_id: string } }) => {
      const arvot = valitilat.get(configurable.thread_id);
      if (arvot instanceof Error) throw arvot;
      return arvot ? { checkpoint: { channel_values: arvot } } : undefined;
    },
    deleteThread: async (id: string) => {
      valitilat.delete(id);
    },
  }),
  forceRefreshCheckpointer: async () => {},
}));

const { withDatabase, query, kayttaja } = luoTestiDatabase();

beforeEach(() => {
  valitilat.clear();
});

/**
 * Käyttäjä, jolla on valmis raportti PDF:ineen sekä sen jälkeen aloitettu uusi
 * haastattelu analytiikkariveineen. Näin kaikki tietopyynnön osat ovat
 * olemassa yhtä aikaa (raportin luonti poistaa sitä edeltävän istunnon).
 */
async function taysiKayttaja(nimi: string) {
  const aimoUserId = await kayttaja(nimi);
  const threadId = `t-${nimi}`;
  await withDatabase(async () => {
    await luoRaportti(aimoUserId, {
      kohdeTutkintoId: 101,
      alkuperainenKieli: "fi",
      raporttiData: { omistaja: nimi } as unknown as LuoRaporttiRequest["raporttiData"],
    });
    await tallennaPdf(aimoUserId, {
      fi: Buffer.from("fi"),
      sv: Buffer.from("sv"),
      en: Buffer.from("en"),
    });
    await aloitaHaastatteluIstunto(aimoUserId, {
      threadId,
      kieli: "fi",
      tutkintoId: 202,
      esitietolomake: { omistaja: nimi },
    });
  });
  await query(
    'INSERT INTO "haastattelu_analytiikka" ("thread_id", "tutkinto_id", "kieli") VALUES ($1, 202, $2)',
    [threadId, "fi"],
  );
  await query(
    'INSERT INTO "tunnistustulokset" ("thread_id", "tutkinto_id", "tunnistus_taso") VALUES ($1, 202, $2)',
    [threadId, "osaamista"],
  );
  return { aimoUserId, threadId, upn: `${nimi}@aimo.test` };
}

describe("haeTietopyynto", () => {
  it("kokoaa identiteetin, istunnon, esitiedot, raportin ja analytiikan", async () => {
    const a = await taysiKayttaja("gdpr-kaikki");

    const vastaus = await withDatabase(() => haeTietopyynto(a.upn));
    expect(vastaus.kayttajat).toHaveLength(1);
    const [tiedot] = vastaus.kayttajat;

    expect(tiedot.kayttaja).toMatchObject({ aimoUserId: a.aimoUserId, entraUpn: a.upn });
    expect(tiedot.keskenerainenIstunto).toMatchObject({
      threadId: a.threadId,
      vaihe: "haastattelu",
      esitietolomake: { omistaja: "gdpr-kaikki" },
    });
    expect(tiedot.muistetutEsitiedot).toMatchObject({
      esitiedot: { omistaja: "gdpr-kaikki" },
      tutkintoId: 202,
    });
    expect(tiedot.raportti).toMatchObject({
      kohdeTutkintoId: 101,
      raporttiData: { omistaja: "gdpr-kaikki" },
      pdfKielet: ["fi", "sv", "en"],
    });
    // PDF-binäärit eivät kuulu tietopyyntöön, vain tallennetut kieliversiot.
    expect(JSON.stringify(tiedot.raportti)).not.toMatch(/pdf_(fi|sv|en)/);

    expect(tiedot.analytiikka?.threadId).toBe(a.threadId);
    expect(tiedot.analytiikka?.haastattelu).toMatchObject({ thread_id: a.threadId });
    expect(tiedot.analytiikka?.tunnistustulokset).toHaveLength(1);
    expect(vastaus.rajoitukset.length).toBeGreaterThan(0);
  });

  it("ei sisällä toisen käyttäjän tietoja", async () => {
    const a = await taysiKayttaja("gdpr-a");
    const b = await taysiKayttaja("gdpr-b");

    const vastaus = await withDatabase(() => haeTietopyynto(a.upn));
    const sisalto = JSON.stringify(vastaus);
    expect(vastaus.kayttajat.map((k) => k.kayttaja.aimoUserId)).toEqual([a.aimoUserId]);
    expect(sisalto).not.toContain(b.aimoUserId);
    expect(sisalto).not.toContain(b.threadId);
    expect(sisalto).not.toContain("gdpr-b");
  });

  it("valmistuneen raportin analytiikkaa ei enää yhdistetä käyttäjään", async () => {
    const a = await taysiKayttaja("gdpr-valmis");
    await withDatabase(() =>
      luoRaportti(a.aimoUserId, {
        kohdeTutkintoId: 202,
        alkuperainenKieli: "fi",
        raporttiData: {} as unknown as LuoRaporttiRequest["raporttiData"],
      }),
    );

    const vastaus = await withDatabase(() => haeTietopyynto(a.upn));
    expect(vastaus.kayttajat[0].keskenerainenIstunto).toBeNull();
    expect(vastaus.kayttajat[0].analytiikka).toBeNull();
    expect(vastaus.kayttajat[0].raportti?.pdfKielet).toEqual([]);
  });

  it("keskeneräisen haastattelun hylätyt viestit sisältyvät tietopyyntöön", async () => {
    const a = await taysiKayttaja("gdpr-hylatyt");
    valitilat.set(a.threadId, {
      hiddenMessageIds: ["u-hylatty"],
      keskusteluHistoria: [
        { id: "a-1", role: "assistant", aihe: "Työ", viesti: "Kerro työstäsi.", date: "x" },
        {
          id: "u-hylatty",
          role: "user",
          aihe: "Työ",
          viesti: "Minulla on todettu masennus.",
          date: new Date("2026-11-24T10:00:00.000Z"),
        },
        { id: "u-ok", role: "user", aihe: "Työ", viesti: "Hoidin kassaa.", date: "x" },
      ],
    });

    const vastaus = await withDatabase(() => haeTietopyynto(a.upn));
    expect(vastaus.kayttajat[0].keskenerainenIstunto?.hylatytViestit).toEqual([
      { date: "2026-11-24T10:00:00.000Z", aihe: "Työ", viesti: "Minulla on todettu masennus." },
    ]);
  });

  it("välitilan lukuvirhe näkyy null-arvona eikä tyhjänä listana", async () => {
    const a = await taysiKayttaja("gdpr-valitila-virhe");
    valitilat.set(a.threadId, new Error("checkpointer ei vastaa"));

    const vastaus = await withDatabase(() => haeTietopyynto(a.upn));
    expect(vastaus.kayttajat[0].keskenerainenIstunto?.hylatytViestit).toBeNull();
  });

  it("tunniste on kirjainkoosta riippumaton ja tuntematon tunniste palauttaa tyhjän", async () => {
    const a = await taysiKayttaja("gdpr-kirjainkoko");

    const isoilla = await withDatabase(() => haeTietopyynto(`  ${a.upn.toUpperCase()}  `));
    expect(isoilla.kayttajat.map((k) => k.kayttaja.aimoUserId)).toEqual([a.aimoUserId]);

    const tuntematon = await withDatabase(() => haeTietopyynto("ei-ole@aimo.test"));
    expect(tuntematon.kayttajat).toEqual([]);
  });
});
