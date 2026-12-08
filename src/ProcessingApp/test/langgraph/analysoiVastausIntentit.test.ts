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

import { afterEach, describe, expect, it } from "vitest";
import { analysoiVastaus } from "../../app/langgraph/nodes/analysoiVastaus";
import type { AgentinTilaState } from "../../app/langgraph/schemas/agentinTila";
import { teeHaastatteluTila, teeKeskusteluHistoria, VIESTI_IDT } from "../fixtures/haastattelu";
import { asennaLlmStub, poistaLlmStub } from "../fixtures/llmStub";

afterEach(() => {
  poistaLlmStub();
});

type Update = Record<string, unknown>;

/** Aja analysoiVastaus annetulla LLM-intentiolla ja tilan ohituksilla. */
async function aja(intentio: string, overrides: Partial<AgentinTilaState> = {}): Promise<Update> {
  asennaLlmStub({ analysoiVastaus_intent: { intentio, analyysi: "perustelu" } });
  const tila = teeHaastatteluTila(overrides);
  return (await analysoiVastaus(tila)) as Update;
}

describe("analysoiVastaus — intentio → seuraava toiminto (deterministinen kartoitus)", () => {
  it("kysymykseen_vastattu → uusi kysymys, ketjut nollataan", async () => {
    const u = await aja("kysymykseen_vastattu", {
      kysymysKetjuPituus: 1,
      followUpStreak: 1,
      kayttajanKysymysKetjuPituus: 1,
    });
    expect(u.seuraavaKysymysTyyppi).toBe("new");
    expect(u.kysymysKetjuPituus).toBe(0);
    expect(u.followUpStreak).toBe(0);
    expect(u.kayttajanKysymysKetjuPituus).toBe(0);
    expect(u.hiddenMessageIds).toBeUndefined();
  });

  it("tarvitaan_jatkokysymys → jatkokysymys, kysymysketju kasvaa yhdellä", async () => {
    const u = await aja("tarvitaan_jatkokysymys", { kysymysKetjuPituus: 0 });
    expect(u.seuraavaKysymysTyyppi).toBe("follow_up");
    expect(u.kysymysKetjuPituus).toBe(1);
  });

  it("tarvitaan_jatkokysymys katon kohdalla (ketju 1 → 2) pakottaa uuden kysymyksen", async () => {
    const u = await aja("tarvitaan_jatkokysymys", { kysymysKetjuPituus: 1 });
    expect(u.seuraavaKysymysTyyppi).toBe("new");
    expect(u.kysymysKetjuPituus).toBe(0);
  });

  it("ohita_kysymys → uusi kysymys, kaikki ketjut nollataan", async () => {
    const u = await aja("ohita_kysymys", {
      kysymysKetjuPituus: 1,
      followUpStreak: 2,
      kayttajanKysymysKetjuPituus: 1,
    });
    expect(u.seuraavaKysymysTyyppi).toBe("new");
    expect(u.kysymysKetjuPituus).toBe(0);
    expect(u.followUpStreak).toBe(0);
    expect(u.kayttajanKysymysKetjuPituus).toBe(0);
  });

  it("seuraava_aihe → ei seuraavaa kysymystyyppiä (null), ketjut nollataan", async () => {
    const u = await aja("seuraava_aihe", { kysymysKetjuPituus: 1, followUpStreak: 1 });
    expect(u.seuraavaKysymysTyyppi).toBeNull();
    expect(u.followUpStreak).toBe(0);
    expect(u.hiddenMessageIds).toBeUndefined();
  });

  it("kayttajan_kysymys_botille → jatkokysymys, käyttäjän kysymysketju kasvaa", async () => {
    const u = await aja("kayttajan_kysymys_botille", { kayttajanKysymysKetjuPituus: 0 });
    expect(u.seuraavaKysymysTyyppi).toBe("follow_up");
    expect(u.kayttajanKysymysKetjuPituus).toBe(1);
  });

  it("kayttajan_kysymys_botille katon kohdalla (ketju 2 → 3) pakottaa uuden kysymyksen", async () => {
    const u = await aja("kayttajan_kysymys_botille", { kayttajanKysymysKetjuPituus: 2 });
    expect(u.seuraavaKysymysTyyppi).toBe("new");
    expect(u.kayttajanKysymysKetjuPituus).toBe(0);
  });
});

describe("analysoiVastaus — toistuvat hylätyt viestit (esim. terveystiedot): katto + pysyvä piilotus", () => {
  it("hylätty viesti kasvattaa followUpStreakia ja pysyy jatkokysymyksessä (alle katon)", async () => {
    const u = await aja("kayttajan_viesti_hylatty", { followUpStreak: 0 });
    expect(u.seuraavaKysymysTyyppi).toBe("follow_up");
    expect(u.followUpStreak).toBe(1);
    // Hylätty viesti (viimeisin käyttäjäviesti) merkitään piilotettavaksi analyysistä.
    expect(u.hiddenMessageIds).toEqual([VIESTI_IDT.jatkoVastaus]);
  });

  it("kolmas peräkkäinen hylätty (streak 2 → 3) pakottaa botin siirtymään eteenpäin, MUTTA viesti pysyy piilotettuna", async () => {
    const u = await aja("kayttajan_viesti_hylatty", { followUpStreak: 2 });
    // Katto saavutettu → botti muodostaa uuden kysymyksen eikä jää jankkaamaan.
    expect(u.seuraavaKysymysTyyppi).toBe("new");
    expect(u.followUpStreak).toBe(0);
    // Yksityisyys: hylätty sisältö suljetaan silti pois analyysistä.
    expect(u.hiddenMessageIds).toEqual([VIESTI_IDT.jatkoVastaus]);
  });
});

describe("analysoiVastaus — robustius (virheelliset/puuttuvat LLM-vastaukset)", () => {
  it("tuntematon intentio-arvo putoaa turvalliseen oletukseen (tarvitaan_jatkokysymys)", async () => {
    const u = await aja("täysin_tuntematon_arvo");
    expect(u.viimeisinIntentti).toBe("tarvitaan_jatkokysymys");
    expect(u.seuraavaKysymysTyyppi).toBe("follow_up");
  });

  it("LLM palauttaa null → ei heitä, putoaa oletukseen ja tyhjentää analyysin", async () => {
    asennaLlmStub(() => null);
    const tila = teeHaastatteluTila();
    const u = (await analysoiVastaus(tila)) as Update;
    expect(u.viimeisinIntentti).toBe("tarvitaan_jatkokysymys");
    expect(u.viimeisinAnalyysi).toBe("");
  });

  it("puuttuva kieliPrompt heittää selkeän virheen", async () => {
    asennaLlmStub({ analysoiVastaus_intent: { intentio: "kysymykseen_vastattu" } });
    const tila = teeHaastatteluTila({ kieliPrompt: null });
    await expect(analysoiVastaus(tila)).rejects.toThrow(/kieliPrompt/);
  });

  it("ei käyttäjän viestiä aiheessa → palauttaa tyhjän historiapäivityksen", async () => {
    const vainBotti = [teeKeskusteluHistoria()[0]]; // pelkkä botin kysymys (assistant)
    const tila = teeHaastatteluTila({ keskusteluHistoria: vainBotti });
    const u = (await analysoiVastaus(tila)) as Update;
    expect(u.keskusteluHistoria).toEqual([]);
    expect(u.hiddenMessageIds).toBeUndefined();
  });
});
