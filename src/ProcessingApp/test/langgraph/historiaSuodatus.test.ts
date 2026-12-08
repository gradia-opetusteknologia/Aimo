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
import { piilotetutIdt, suodataPiilotetut } from "../../app/langgraph/historiaSuodatus";
import {
  HYLATYT_TAPAUKSET,
  teeHylattyMerkinta,
  teeKeskusteluHistoria,
  VIESTI_IDT,
} from "../fixtures/haastattelu";

describe("piilotetutIdt", () => {
  it("rakentaa merkkijonojoukon taulukosta ja pakottaa arvot merkkijonoiksi", () => {
    const set = piilotetutIdt(["a", 1, true]);
    expect(set.has("a")).toBe(true);
    expect(set.has("1")).toBe(true);
    expect(set.has("true")).toBe(true);
    expect(set.size).toBe(3);
  });

  it("palauttaa tyhjän joukon, kun syöte ei ole taulukko (undefined/null/objekti)", () => {
    expect(piilotetutIdt(undefined).size).toBe(0);
    expect(piilotetutIdt(null).size).toBe(0);
    expect(piilotetutIdt({} as unknown).size).toBe(0);
  });
});

// suodataPiilotetut on ANALYYSIN/raportin suodatin: se poistaa hylätyt viestit
// osaamisen tunnistuksen ja raportin syötteestä. Keskusteluhistorian näkymä EI
// käytä tätä (hylätyt saavat näkyä historiassa).
describe("suodataPiilotetut (analyysin/raportin poissulku)", () => {
  it("poistaa analyysin syötteestä hylätyn viestin (terveystieto)", () => {
    const hylatty = teeHylattyMerkinta(HYLATYT_TAPAUKSET[0]);
    const historia = [...teeKeskusteluHistoria(), hylatty];

    const analyysiSyote = suodataPiilotetut(historia, [hylatty.id]);
    const idt = analyysiSyote.map((m) => m.id);

    expect(idt).not.toContain(hylatty.id);
    // Asialliset viestit säilyvät analyysissä.
    expect(idt).toContain(VIESTI_IDT.botinKysymys);
    expect(idt).toContain(VIESTI_IDT.normaaliVastaus);
    expect(idt).toContain(VIESTI_IDT.jatkoVastaus);
    expect(analyysiSyote).toHaveLength(historia.length - 1);
  });

  it("poistaa useita hylättyjä viestejä (eri syyt) analyysistä", () => {
    const hylatyt = HYLATYT_TAPAUKSET.map(teeHylattyMerkinta);
    const historia = [...teeKeskusteluHistoria(), ...hylatyt];

    const analyysiSyote = suodataPiilotetut(
      historia,
      hylatyt.map((m) => m.id),
    );

    for (const h of hylatyt) {
      expect(analyysiSyote.map((m) => m.id)).not.toContain(h.id);
    }
    expect(analyysiSyote).toHaveLength(teeKeskusteluHistoria().length);
  });

  it("ei poista mitään, kun piilotettuja id:itä ei ole", () => {
    const historia = teeKeskusteluHistoria();
    expect(suodataPiilotetut(historia, [])).toHaveLength(historia.length);
    expect(suodataPiilotetut(historia, undefined)).toHaveLength(historia.length);
  });

  it("hyväksyy valmiin Setin (kutsuja on lisännyt id:itä)", () => {
    const hylatty = teeHylattyMerkinta(HYLATYT_TAPAUKSET[0]);
    const historia = [...teeKeskusteluHistoria(), hylatty];
    const set = piilotetutIdt([]);
    set.add(hylatty.id);
    const analyysiSyote = suodataPiilotetut(historia, set);
    expect(analyysiSyote.map((m) => m.id)).toEqual([
      VIESTI_IDT.botinKysymys,
      VIESTI_IDT.normaaliVastaus,
      VIESTI_IDT.jatkoVastaus,
    ]);
  });

  it("vertailee id:t merkkijonona (numero vs. merkkijono täsmää)", () => {
    const historia = [
      { id: 42, viesti: "poistettava" },
      { id: "7", viesti: "säilyy" },
    ];
    const analyysiSyote = suodataPiilotetut(historia, ["42"]);
    expect(analyysiSyote).toHaveLength(1);
    expect(analyysiSyote[0]?.id).toBe("7");
  });

  it("palauttaa kopion, ei alkuperäistä viittausta", () => {
    const historia = teeKeskusteluHistoria();
    const analyysiSyote = suodataPiilotetut(historia, []);
    expect(analyysiSyote).not.toBe(historia);
    expect(analyysiSyote).toHaveLength(historia.length);
  });

  it("käsittelee ei-taulukko-historian turvallisesti", () => {
    expect(suodataPiilotetut(undefined as unknown as { id?: unknown }[], ["x"])).toEqual([]);
  });
});
