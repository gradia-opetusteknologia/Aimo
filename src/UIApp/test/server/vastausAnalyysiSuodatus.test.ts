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

import type { VastaaKysymykseenResponse } from "@ostu/models";
import { describe, expect, it } from "vitest";
import { suodataVastausAnalyysi } from "../../server/vastausAnalyysiSuodatus";

function vastaus(
  analyysi?: VastaaKysymykseenResponse["vastauksenAnalyysi"],
): VastaaKysymykseenResponse {
  return {
    viestit: [
      {
        id: "1",
        date: "2026-01-02T10:00:00.000Z",
        role: "assistant",
        aihe: "A",
        viesti: "kysymys",
      },
    ],
    ...(analyysi ? { vastauksenAnalyysi: analyysi } : {}),
  } as VastaaKysymykseenResponse;
}

describe("suodataVastausAnalyysi (LLM-analyysin portti selaimeen)", () => {
  it("kun lippu on PÄÄLLÄ: koko analyysi (intentio/analyysi) välitetään sellaisenaan", () => {
    const resp = vastaus({
      intentio: "kayttajan_viesti_hylatty",
      analyysi: "Sisäinen LLM-päättely: terveystietoja.",
      aihe: "Asiakaspalvelu",
      seuraavaToiminto: "esita_jatkokysymys",
    } as VastaaKysymykseenResponse["vastauksenAnalyysi"]);

    const out = suodataVastausAnalyysi(resp, true);
    expect(out).toEqual(resp);
    expect(out.vastauksenAnalyysi?.intentio).toBe("kayttajan_viesti_hylatty");
    expect(out.vastauksenAnalyysi?.analyysi).toBeDefined();
  });

  it("kun lippu on POIS ja seuraavaToiminto on olemassa: vain seuraavaToiminto säilyy (intentio/analyysi/aihe poistetaan)", () => {
    const resp = vastaus({
      intentio: "kayttajan_viesti_hylatty",
      analyysi: "Sisäinen LLM-päättely, jota ei saa vuotaa selaimeen.",
      aihe: "Asiakaspalvelu",
      seuraavaToiminto: "esita_jatkokysymys",
    } as VastaaKysymykseenResponse["vastauksenAnalyysi"]);

    const out = suodataVastausAnalyysi(resp, false);
    expect(out.vastauksenAnalyysi).toEqual({ seuraavaToiminto: "esita_jatkokysymys" });
    // Diagnostista LLM-päättelyä ei vuoda.
    expect(JSON.stringify(out)).not.toContain("LLM-päättely");
    expect(out.vastauksenAnalyysi?.intentio).toBeUndefined();
    expect(out.vastauksenAnalyysi?.analyysi).toBeUndefined();
    // Viestit säilyvät.
    expect(out.viestit).toEqual(resp.viestit);
  });

  it("kun lippu on POIS eikä seuraavaToimintoa ole: koko vastauksenAnalyysi poistetaan", () => {
    const resp = vastaus({
      intentio: "kayttajan_viesti_hylatty",
      analyysi: "Salainen päättely.",
      aihe: "Asiakaspalvelu",
    } as VastaaKysymykseenResponse["vastauksenAnalyysi"]);

    const out = suodataVastausAnalyysi(resp, false);
    expect(out.vastauksenAnalyysi).toBeUndefined();
    expect(JSON.stringify(out)).not.toContain("Salainen");
    expect(out.viestit).toEqual(resp.viestit);
  });

  it("kun vastauksessa ei ole analyysiä: palautetaan sellaisenaan (lipusta riippumatta)", () => {
    const resp = vastaus();
    expect(suodataVastausAnalyysi(resp, false)).toEqual(resp);
    expect(suodataVastausAnalyysi(resp, true)).toEqual(resp);
  });
});
