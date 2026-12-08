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

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseContext } from "../../app/database/context";
import { muodostaKysymys } from "../../app/langgraph/nodes/muodostaKysymys";
import type { KeskusteluMerkinta } from "../../app/langgraph/schemas/agentinTila";
import {
  HYLATYT_TAPAUKSET,
  teeHaastatteluTila,
  teeHylkaysTila,
  VIESTI_IDT,
} from "../fixtures/haastattelu";
import { asennaLlmStub, poistaLlmStub } from "../fixtures/llmStub";

/**
 * Kerää kaikki merkkijonoarvot (rekursiivisesti, sykli-turvallisesti) annetusta
 * objektista. Käytetään drizzle-`sql`-objektista tallennetun historian JSON:n
 * sisällön tarkistamiseen ilman sitoutumista drizzlen sisäiseen rakenteeseen.
 */
function kerääMerkkijonot(obj: unknown, nähty = new Set<unknown>(), syvyys = 0): string[] {
  if (syvyys > 8 || obj == null) return [];
  if (typeof obj === "string") return [obj];
  if (typeof obj !== "object") return [];
  if (nähty.has(obj)) return [];
  nähty.add(obj);
  const out: string[] = [];
  for (const v of Object.values(obj as Record<string, unknown>)) {
    out.push(...kerääMerkkijonot(v, nähty, syvyys + 1));
  }
  return out;
}

/** Fake-db, joka kaappaa `execute`-kutsujen SQL-objektit (tallennaHistoria). */
function teeKaappaavaDb() {
  const kutsut: unknown[] = [];
  const db = {
    execute: async (query: unknown) => {
      kutsut.push(query);
      return { rows: [] };
    },
  } as unknown as Parameters<typeof DatabaseContext.run>[0];
  return { db, kutsut };
}

let storeInterviewsAlkup: string | undefined;

beforeEach(() => {
  storeInterviewsAlkup = process.env.STORE_INTERVIEWS;
  // Varmista että reaaliaikainen persistointi on päällä, jotta tallennaHistoria ajetaan.
  process.env.STORE_INTERVIEWS = "true";
});

afterEach(() => {
  poistaLlmStub();
  if (storeInterviewsAlkup === undefined) delete process.env.STORE_INTERVIEWS;
  else process.env.STORE_INTERVIEWS = storeInterviewsAlkup;
});

describe("muodostaKysymys — hylkäysvuoro: botin hylkäysviesti piilotetaan ja suodatetaan persistoinnista", () => {
  it("merkitsee botin oman hylkäysviestin piilotettavaksi (hiddenMessageIds) ja jättää sen pois persistoinnista", async () => {
    const tapaus = HYLATYT_TAPAUKSET[0]; // terveystiedot
    const botinHylkaysViesti =
      "<p>Kiitos viestistäsi. Tätä vastausta ei valitettavasti voida käyttää haastattelussa. Voisitko kuvata saman tilanteen uudelleen omin sanoin?</p>";

    asennaLlmStub({ muodostaKysymys: botinHylkaysViesti });

    // Tila kuten analysoiVastaus-vaiheen jälkeen: käyttäjän hylätty viesti on jo
    // merkitty piilotettavaksi, intentti on hylätty ja seuraava on jatkokysymys.
    const tila = teeHylkaysTila(tapaus, {
      viimeisinIntentti: "kayttajan_viesti_hylatty",
      seuraavaKysymysTyyppi: "follow_up",
      hiddenMessageIds: [tapaus.id],
    });

    const { db, kutsut } = teeKaappaavaDb();
    const update = await DatabaseContext.run(
      db,
      async () => (await muodostaKysymys(tila)) as Record<string, unknown>,
    );

    // Paluuarvo: uusi botin viesti on historiassa ja juuri se merkitään piilotettavaksi.
    const historia = update.keskusteluHistoria as KeskusteluMerkinta[];
    expect(historia).toHaveLength(1);
    const botinViestinId = String(historia[0].id);
    expect(historia[0].role).toBe("assistant");
    expect(update.hiddenMessageIds).toEqual([botinViestinId]);

    // Persistointi ajettiin täsmälleen kerran.
    expect(kutsut).toHaveLength(1);

    // Persistoituun historiaan EI päädy botin hylkäysviesti eikä aiemmin hylätty
    // käyttäjäviesti; asialliset viestit säilyvät.
    const persistoitu = kerääMerkkijonot(kutsut[0]).join("\n");
    expect(persistoitu).not.toContain(botinViestinId);
    expect(persistoitu).not.toContain(tapaus.id);
    expect(persistoitu).not.toContain("käyttää haastattelussa");
    expect(persistoitu).toContain(VIESTI_IDT.botinKysymys);
    expect(persistoitu).toContain(VIESTI_IDT.normaaliVastaus);
  });

  it("ei piilota botin viestiä asiallisella jatkovuorolla (ei hylkäystä) ja persistoi sen normaalisti", async () => {
    const botinKysymys = "<p>Hienoa! Voitko kertoa tarkemmin, miten ratkaisit reklamaation?</p>";
    asennaLlmStub({ muodostaKysymys: botinKysymys });

    const tila = teeHaastatteluTila({
      viimeisinIntentti: "kysymykseen_vastattu",
      seuraavaKysymysTyyppi: "follow_up",
    });

    const { db, kutsut } = teeKaappaavaDb();
    const update = await DatabaseContext.run(
      db,
      async () => (await muodostaKysymys(tila)) as Record<string, unknown>,
    );

    const historia = update.keskusteluHistoria as KeskusteluMerkinta[];
    expect(historia).toHaveLength(1);
    const botinViestinId = String(historia[0].id);

    // Asiallisella vuorolla botin viestiä EI merkitä piilotettavaksi.
    expect(update.hiddenMessageIds).toBeUndefined();

    // Botin uusi viesti päätyy persistoituun historiaan.
    expect(kutsut).toHaveLength(1);
    const persistoitu = kerääMerkkijonot(kutsut[0]).join("\n");
    expect(persistoitu).toContain(botinViestinId);
    expect(persistoitu).toContain(VIESTI_IDT.botinKysymys);
  });
});

describe("muodostaKysymys — osaamisalakonteksti kehotteessa", () => {
  /** Aja solmu stubilla, joka kaappaa kysymyskehotteen. */
  async function haeKehote(tila: ReturnType<typeof teeHaastatteluTila>): Promise<string> {
    let kehote = "";
    asennaLlmStub((options) => {
      if (options.tag === "muodostaKysymys") kehote = String(options.prompt ?? "");
      return "<p>Kysymys?</p>";
    });
    const { db } = teeKaappaavaDb();
    await DatabaseContext.run(db, async () => muodostaKysymys(tila));
    return kehote;
  }

  it("valittu osaamisala kohdistetaan kysymyksiin", async () => {
    const kehote = await haeKehote(
      teeHaastatteluTila({
        viimeisinIntentti: "kysymykseen_vastattu",
        osaamisalaNimi: "Viheralan osaamisala",
      } as any),
    );
    expect(kehote).toContain("Opiskelijan valitsema osaamisala");
    expect(kehote).toContain("Viheralan osaamisala");
    expect(kehote).not.toContain("ei ole vielä valinnut osaamisalaa");
  });

  it("'Ei vielä valittu': kehotteessa kerrotaan valinnan puuttuminen ja tarjolla olevat alat", async () => {
    const kehote = await haeKehote(
      teeHaastatteluTila({
        viimeisinIntentti: "kysymykseen_vastattu",
        osaamisalaVaihtoehdot: [
          "Kukka- ja puutarhakaupan osaamisala",
          "Puutarhatuotannon osaamisala",
          "Viheralan osaamisala",
        ],
      } as any),
    );
    expect(kehote).toContain("ei ole vielä valinnut osaamisalaa");
    expect(kehote).toContain("Kukka- ja puutarhakaupan osaamisala");
    expect(kehote).toContain("Viheralan osaamisala");
    // Kysymyksiä ei kohdisteta yhteen alaan.
    expect(kehote).toContain("Älä kohdista kysymyksiä yhteen osaamisalaan");
    expect(kehote).not.toContain("Opiskelijan valitsema osaamisala");
  });

  it("tutkinto ilman osaamisaloja: kehotteeseen ei lisätä osaamisalakontekstia", async () => {
    const kehote = await haeKehote(
      teeHaastatteluTila({ viimeisinIntentti: "kysymykseen_vastattu" }),
    );
    expect(kehote).not.toContain("Opiskelijan valitsema osaamisala");
    expect(kehote).not.toContain("ei ole vielä valinnut osaamisalaa");
  });
});

describe("muodostaKysymys — perusteen yleiskuvaukset kehotteessa", () => {
  async function haeKehote(tila: ReturnType<typeof teeHaastatteluTila>): Promise<string> {
    let kehote = "";
    asennaLlmStub((options) => {
      if (options.tag === "muodostaKysymys") kehote = String(options.prompt ?? "");
      return "<p>Kysymys?</p>";
    });
    const { db } = teeKaappaavaDb();
    await DatabaseContext.run(db, async () => muodostaKysymys(tila));
    return kehote;
  }

  it("kuvaukset välittyvät kehotteeseen työelämän sanaston lähteeksi", async () => {
    const kehote = await haeKehote(
      teeHaastatteluTila({
        viimeisinIntentti: "kysymykseen_vastattu",
        tutkinnonSuorittaneenOsaaminen: "Suorittanut palvelee asiakkaita; hoitaa kasveja.",
        tutkinnonTyotehtavat: "Suorittanut voi toimia puutarhurina tai kukkakauppiaana.",
      } as any),
    );
    expect(kehote).toContain("Suorittanut palvelee asiakkaita; hoitaa kasveja.");
    expect(kehote).toContain("puutarhurina tai kukkakauppiaana");
    expect(kehote).toContain("koskee koko tutkintoa");
    expect(kehote).toContain("työelämän sanaston");
    // Ilman osaamisalavalintaa kuvauksia ei kohdisteta yhteen alaan.
    expect(kehote).toContain("älä kohdista kysymyksiä niissä mainittuun yksittäiseen osaamisalaan");
  });

  it("valittu osaamisala on kuvauksiin nähden ensisijainen", async () => {
    // Yleiskuvaus kertoo usein myös muiden osaamisalojen työtehtävistä, joten
    // kehotteen on kerrottava kumpi ohjaa kysymyksiä.
    const kehote = await haeKehote(
      teeHaastatteluTila({
        viimeisinIntentti: "kysymykseen_vastattu",
        osaamisalaNimi: "Viheralan osaamisala",
        tutkinnonSuorittaneenOsaaminen: "Suorittanut hoitaa kasveja; myy kukkia.",
        tutkinnonTyotehtavat: "Suorittanut voi toimia puutarhurina tai kukkakauppiaana.",
      } as any),
    );
    expect(kehote).toContain('Osaamisala "Viheralan osaamisala" on ensisijainen');
    expect(kehote).toContain("poimi niistä vain tähän osaamisalaan sopivat kohdat");
    expect(kehote).not.toContain(
      "älä kohdista kysymyksiä niissä mainittuun yksittäiseen osaamisalaan",
    );
  });

  it("liian pitkä kuvaus katkaistaan, koska kehote muodostetaan joka vuorolla", async () => {
    const paate = "TAMA_LOPPU_EI_MAHDU";
    const kehote = await haeKehote(
      teeHaastatteluTila({
        viimeisinIntentti: "kysymykseen_vastattu",
        tutkinnonSuorittaneenOsaaminen: `${"osaa asioita. ".repeat(120)}${paate}`,
      } as any),
    );
    expect(kehote).toContain("osaa asioita.");
    expect(kehote).not.toContain(paate);
    expect(kehote).toContain("…");
  });

  it("ilman kuvauksia kehotteeseen ei lisätä kontekstia", async () => {
    const kehote = await haeKehote(
      teeHaastatteluTila({ viimeisinIntentti: "kysymykseen_vastattu" }),
    );
    expect(kehote).not.toContain("ePerusteiden kuvaus");
  });
});
