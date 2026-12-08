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

import { END, START, StateGraph } from "@langchain/langgraph";
import { getCheckpointer, initCheckpointer, onCheckpointerRefreshed } from "../checkpointer";
import { analysoiVastaus } from "../nodes/analysoiVastaus";
import { muodostaKysymys } from "../nodes/muodostaKysymys";
import { raportti } from "../nodes/raportti";
import { suunnitelma } from "../nodes/suunnitelma";
import { AgentinTila, type AgentinTilaState } from "../schemas/agentinTila";

let compiledPromise: ReturnType<typeof build> | undefined;
let unsubscribe: (() => void) | undefined;

/**
 * Kokoaa haastattelun tilakoneen ja liittää siihen checkpointerin.
 *
 * Graafi käyttää `state.entry`-kenttää sekä nykyistä tilaa valitakseen, mistä
 * solmusta suoritus alkaa ja mihin se jatkuu. Tämä funktio määrittää siis koko
 * haastattelun korkean tason etenemisen:
 * - uusi haastattelu käynnistyy `Suunnitelma`-solmun kautta
 * - käyttäjän vastaus kulkee `AnalysoiVastaus` -> `MuodostaKysymys`
 * - raportin muodostus ohjataan suoraan `Raportti`-solmuun
 *
 * @returns Käännetty LangGraph-instanssi, joka käyttää globaalia checkpointeria
 */
async function build() {
  await initCheckpointer();
  const g = new StateGraph(AgentinTila)
    .addNode("Suunnitelma", suunnitelma)
    .addNode("MuodostaKysymys", muodostaKysymys)
    .addNode("AnalysoiVastaus", analysoiVastaus)
    .addNode("Raportti", raportti);

  g.addConditionalEdges(
    START,
    (s: AgentinTilaState) => {
      if (s?.entry === "vastaa") return "AnalysoiVastaus";

      if (s?.entry === "raportti") return "Raportti";

      if (s?.entry === "aloitaAihe") return "MuodostaKysymys";

      if (Array.isArray(s?.aiheet) && s.aiheet.length > 0) return "AnalysoiVastaus";

      return "Suunnitelma";
    },
    {
      Suunnitelma: "Suunnitelma",
      AnalysoiVastaus: "AnalysoiVastaus",
      MuodostaKysymys: "MuodostaKysymys",
      Raportti: "Raportti",
    },
  );

  g.addConditionalEdges(
    "Suunnitelma",
    (s: AgentinTilaState) => {
      if (s?.entry === "aloitaHaastattelu") return "END";
      return "MuodostaKysymys";
    },
    { MuodostaKysymys: "MuodostaKysymys", END },
  );
  g.addConditionalEdges(
    "MuodostaKysymys",
    (s) => {
      if (s.keskustelunTila === "loppu") return "END";
      if (s.rerunMuodostaKysymys) return "MuodostaKysymys";
      return "END";
    },
    { MuodostaKysymys: "MuodostaKysymys", END },
  );

  g.addEdge("AnalysoiVastaus", "MuodostaKysymys");
  g.addEdge("Raportti", END);

  return g.compile({
    checkpointer: getCheckpointer(),
    name: "OSTU-Agentti",
    description: "Haastattelu- ja raportointi-agentti",
  });
}

/**
 * Palauttaa singleton-tyyppisen haastattelugraafin.
 *
 * Graafi rakennetaan laiskasti ensimmäisellä kutsulla ja sitä käytetään sen
 * jälkeen uudelleen. Jos checkpointer virkistyy ajon aikana, aiempi koottu
 * instanssi hylätään ja seuraavat kutsut saavat uudelleen kootun graafin.
 *
 * Tämä funktio ei itse odota checkpointerin vaihtoa, vaan palauttaa aina
 * kulloinkin voimassa olevan build-promisen.
 *
 * @returns Promise käännetystä haastattelugraafista
 */
export function getHaastatteluGraph(): ReturnType<typeof build> {
  if (!compiledPromise) compiledPromise = build();

  if (!unsubscribe) {
    unsubscribe = onCheckpointerRefreshed(() => {
      compiledPromise = build();
    });
  }
  return compiledPromise;
}
