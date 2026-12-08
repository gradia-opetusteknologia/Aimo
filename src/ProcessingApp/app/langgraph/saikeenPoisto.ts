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

import { logger } from "@ostu/utils";
import { retryOnDbTokenExpiry } from "../utils/dbTokenRetry";
import { initCheckpointer } from "./checkpointer";

/**
 * Poistaa LangGraph-säikeen välitilan (`checkpoints`, `checkpoint_writes`,
 * `checkpoint_blobs`), kun säie irtoaa istunnosta: raportti valmistuu, istunto
 * poistetaan tai haastattelu nollataan. Välitilassa ovat myös hylätyt viestit
 * (`hiddenMessageIds`), jotka eivät päädy pysyvään historiaan eivätkä
 * raporttiin; ilman poistoa ne säilyisivät siivousajoon asti
 * (`CHECKPOINTER_TTL_HOURS`). Irrotettu säie on lisäksi omistajaton, eikä
 * `authorizeThreadAccess` päästä siihen ketään.
 *
 * Paras yritys: virhe kirjataan eikä sitä heitetä, jottei jo tehty
 * pääoperaatio (esim. raportin tallennus) kaadu. Siivousajo poistaa jäänteet.
 */
export async function poistaSaie(threadId: string | null | undefined): Promise<void> {
  const id = threadId?.trim();
  if (!id) return;
  try {
    await retryOnDbTokenExpiry(async () => {
      const cp = await initCheckpointer();
      await cp.deleteThread(id);
    });
  } catch (e) {
    logger.warn(
      "poistaSaie: säikeen välitilan poisto epäonnistui, siivousajo poistaa sen myöhemmin",
      e instanceof Error ? e.message : String(e),
    );
  }
}
