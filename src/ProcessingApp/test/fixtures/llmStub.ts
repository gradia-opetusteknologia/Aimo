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

/**
 * Deterministinen LLM-stub yksikkötesteille. Korvaa `runLLMWithRetry`-ajurin
 * koukulla `__setLlmRunnerForTests`, jolloin haastattelusolmut saavat ennalta
 * määrätyn vastauksen ilman oikeaa mallikutsua.
 *
 * Stub palauttaa arvon SAMASSA muodossa kuin yksittäinen mallikutsu palauttaisi
 * onnistuessaan: `responseType: "json"` -kutsuille jäsennetyn objektin ja
 * teksti-/html-kutsuille merkkijonon. Reititys tehdään `options.tag`:n
 * perusteella.
 *
 * Stub korvaa vain mallikutsun, joten `runLLMWithRetry`:n uusinta- ja
 * `validate`-logiikka pätee myös stubattuun vastaukseen: kelpaamaton vastaus
 * johtaa uuteen kutsuun stubille.
 */

import { __setLlmRunnerForTests, type RunLLMOptions } from "../../app/langgraph/llm";

export type StubVastaus = unknown | ((options: RunLLMOptions) => unknown);

/**
 * Asenna stub joko tagikohtaisella kartalla tai yhdellä funktiolla. Tagikartassa
 * puuttuva tagi palauttaa `null` (kuten oikea ajuri epäonnistuessaan).
 */
export function asennaLlmStub(
  reitit: Record<string, StubVastaus> | ((options: RunLLMOptions) => unknown | null),
): void {
  if (typeof reitit === "function") {
    __setLlmRunnerForTests(async (options) => reitit(options) ?? null);
    return;
  }
  __setLlmRunnerForTests(async (options) => {
    const tag = options.tag ?? "";
    if (!(tag in reitit)) return null;
    const arvo = reitit[tag];
    return typeof arvo === "function" ? (arvo as (o: RunLLMOptions) => unknown)(options) : arvo;
  });
}

/** Poista stub ja palauta oikea LLM-ajuri käyttöön. Kutsu `afterEach`-koukussa. */
export function poistaLlmStub(): void {
  __setLlmRunnerForTests(null);
}
