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
import { suodataPiilotetut } from "../../app/langgraph/historiaSuodatus";
import { analysoiVastaus } from "../../app/langgraph/nodes/analysoiVastaus";
import {
  HYLATYT_TAPAUKSET,
  teeHaastatteluTila,
  teeHylattyMerkinta,
  teeHylkaysTila,
  teeKeskusteluHistoria,
  VIESTI_IDT,
} from "../fixtures/haastattelu";
import { asennaLlmStub, poistaLlmStub } from "../fixtures/llmStub";

afterEach(() => {
  poistaLlmStub();
});

// Jokainen hylkäyssyy testataan OMANA tapauksenaan (ei usean syyn yhdistelmää
// samassa testissä eikä samassa viestissä).
describe("analysoiVastaus — hylkäys merkitsee viestin pois ANALYYSISTÄ (eri syyt erikseen)", () => {
  for (const tapaus of HYLATYT_TAPAUKSET) {
    it(`hylkäyssyy: ${tapaus.syy} → viestin id lisätään hiddenMessageIds-listaan`, async () => {
      asennaLlmStub({
        analysoiVastaus_intent: {
          intentio: "kayttajan_viesti_hylatty",
          analyysi: `Hylätty syystä: ${tapaus.syy}.`,
        },
      });

      const tila = teeHylkaysTila(tapaus);
      const update = (await analysoiVastaus(tila)) as Record<string, unknown>;

      expect(update.viimeisinIntentti).toBe("kayttajan_viesti_hylatty");
      // Vain juuri hylätyn viestin id merkitään piilotettavaksi (analyysistä).
      expect(update.hiddenMessageIds).toEqual([tapaus.id]);
    });
  }
});

describe("analysoiVastaus — hylätty viesti saa näkyä historiassa, mutta ei analyysissä", () => {
  it("hylätty viesti SÄILYY keskusteluhistoriassa mutta suljetaan pois analyysin/raportin syötteestä", async () => {
    const tapaus = HYLATYT_TAPAUKSET[0]; // terveystiedot
    asennaLlmStub({
      analysoiVastaus_intent: {
        intentio: "kayttajan_viesti_hylatty",
        analyysi: "Viesti sisältää terveystietoja.",
      },
    });

    const tila = teeHylkaysTila(tapaus);
    const update = (await analysoiVastaus(tila)) as { hiddenMessageIds?: string[] };

    // Keskusteluhistoria (käyttäjän näkymä, haastatteluHistoria-API) EI suodata:
    // hylätty viesti pysyy näkyvissä keskustelussa.
    const historianNakyma = tila.keskusteluHistoria;
    expect(historianNakyma.map((m) => m.id)).toContain(tapaus.id);

    // Analyysin/raportin syöte (suodataPiilotetut, kuten nodes/raportti.ts):
    // hylätty viesti on poissa, asialliset säilyvät.
    const analyysiSyote = suodataPiilotetut(historianNakyma, update.hiddenMessageIds);
    expect(analyysiSyote.map((m) => m.id)).not.toContain(tapaus.id);
    expect(analyysiSyote.map((m) => m.id)).toContain(VIESTI_IDT.normaaliVastaus);
  });

  it("asiallinen vastaus (kysymykseen_vastattu) ei tuota hiddenMessageIds:iä", async () => {
    asennaLlmStub({
      analysoiVastaus_intent: {
        intentio: "kysymykseen_vastattu",
        analyysi: "Asiallinen ja riittävä vastaus asiakaspalvelusta.",
      },
    });

    // Asiallinen tapaus: viimeisin viesti on tavallinen vastaus.
    const tila = teeHylkaysTila({
      id: "msg-user-asiallinen",
      syy: "asiallinen",
      viesti: "Vastasin asiakkaan kysymyksiin ja ohjasin häntä oikean tuotteen valinnassa.",
    });
    const update = (await analysoiVastaus(tila)) as Record<string, unknown>;

    expect(update.viimeisinIntentti).toBe("kysymykseen_vastattu");
    expect(update.hiddenMessageIds).toBeUndefined();
  });

  it("aiemmin hylätty viesti EI päädy analyysin LLM-kontekstiin (botti ei näe hylättyä sisältöä)", async () => {
    const terveys = teeHylattyMerkinta(HYLATYT_TAPAUKSET[0]); // sisältää "ADHD"
    const base = teeKeskusteluHistoria();
    // Historia: botin kysymys → aiemmin hylätty terveystietoviesti → uusi asiallinen vastaus.
    const historia = [base[0], terveys, base[1]];

    let kaapattuKehote = "";
    asennaLlmStub((opts) => {
      if (opts.tag === "analysoiVastaus_intent") {
        kaapattuKehote = opts.prompt;
        return { intentio: "kysymykseen_vastattu", analyysi: "Asiallinen vastaus." };
      }
      return null;
    });

    const tila = teeHaastatteluTila({
      keskusteluHistoria: historia,
      hiddenMessageIds: [terveys.id],
    });
    await analysoiVastaus(tila);

    // Aiemmin hylätyn viestin sisältö ei näy LLM:lle annetussa historiakontekstissa.
    // (HUOM: sana "ADHD" esiintyy promptin staattisessa ohjetekstissä, joten
    // testataan uniikilla käyttäjäfraasilla ja viestin id:llä, jotka esiintyisivät
    // vain jos hylätty viesti olisi mukana kontekstissa.)
    expect(kaapattuKehote).not.toContain("Minulla on muuten diagnosoitu");
    expect(kaapattuKehote).not.toContain(terveys.id);
    // Asiallinen (juuri arvioitava) vastaus on mukana kontekstissa.
    expect(kaapattuKehote).toContain("reklamaation");
  });

  it("lopeta_haastattelu palauttaa lopetustilan eikä piilota viestiä", async () => {
    asennaLlmStub({
      analysoiVastaus_intent: { intentio: "lopeta_haastattelu", analyysi: "Käyttäjä lopettaa." },
    });

    const tila = teeHylkaysTila({
      id: "msg-user-lopeta",
      syy: "lopetus",
      viesti: "Lopeta haastattelu, kiitos.",
    });
    const update = (await analysoiVastaus(tila)) as Record<string, unknown>;

    expect(update.viimeisinIntentti).toBe("lopeta_haastattelu");
    expect(update.seuraavaKysymysTyyppi).toBeNull();
    expect(update.hiddenMessageIds).toBeUndefined();
  });
});
