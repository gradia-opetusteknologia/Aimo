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

import { createFileRoute } from "@tanstack/react-router";

/**
 * Oma opintopolku -tuonnin sisäinen rajapinta. Ottaa vastaan
 * jakolinkin, hakee ja jäsentää Koski-datan palvelinpuolella ja palauttaa
 * esitäytetyn `OpiskelijaProfiili`:n + `TuontiStatus`-yhteenvedon.
 *
 * Kaikki henkilötietojen suodatus tapahtuu palvelimella ennen kuin
 * vastaus palautetaan BFF:lle/selaimelle.
 */

import {
  OpintopolkuHaeRequest,
  type OpintopolkuHaeResponse,
  type OpintopolkuVirheResponse,
  OpiskelijaProfiili,
  type TuontiVirheluokka,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { EperusteetService, readAhotMatchAvaimet } from "../../../../services/eperusteetService";
import {
  emuloiVirhe,
  haeOppija,
  lataaFixtureOppija,
  OpintopolkuTuontiError,
  onFixtureViittaus,
  onVirheEmulointi,
} from "../../../../services/opintopolku/jakolinkkiClient";
import { onJakolinkkiVanhentunut, parseKoski } from "../../../../services/opintopolku/koskiParser";
import type { KoskiOppija } from "../../../../services/opintopolku/koskiSchema";
import { validoiJaNormalisoiJakolinkki } from "../../../../services/opintopolku/urlValidation";

/** Vikaluokka → HTTP-status. */
const STATUS_BY_VIRHELUOKKA: Record<TuontiVirheluokka, number> = {
  validointi: 400,
  vanhentunut: 410,
  verkko: 502,
  http: 502,
  ei_json: 502,
  skeema: 502,
  tuntematon: 500,
};

function virhevastaus(virheluokka: TuontiVirheluokka, error: string): Response {
  const body: OpintopolkuVirheResponse = { error, virheluokka };
  return new Response(JSON.stringify(body), {
    status: STATUS_BY_VIRHELUOKKA[virheluokka],
    headers: { "Content-Type": "application/json" },
  });
}

/** Kohdetutkinnon match-avaimet + laajuus (`suorituksenOsuus`-laskentaa varten). */
interface Kohdetiedot {
  kohdeDiaarinumero: string | null;
  kohdeKorvattavatDiaarinumerot: string[] | null;
  kohdeKoulutuskoodi: string | null;
  kohdeLaajuus: number | null;
}

const EI_KOHDETTA: Kohdetiedot = {
  kohdeDiaarinumero: null,
  kohdeKorvattavatDiaarinumerot: null,
  kohdeKoulutuskoodi: null,
  kohdeLaajuus: null,
};

/** Hakee AHOT-kohdetutkinnon match-avaimet ja laajuuden ePerusteista. */
async function haeKohdetiedot(tutkintoId: string | undefined): Promise<Kohdetiedot> {
  if (!tutkintoId) return EI_KOHDETTA;
  try {
    const data = await EperusteetService.readEperusteetFile(tutkintoId);
    const avaimet = readAhotMatchAvaimet(data);
    let kohdeLaajuus: number | null = null;
    try {
      const details = (await EperusteetService.getTutkintoDetails(tutkintoId, "fi")) as {
        laajuus?: unknown;
      };
      kohdeLaajuus = typeof details?.laajuus === "number" ? details.laajuus : null;
    } catch {
      kohdeLaajuus = null;
    }
    return {
      kohdeDiaarinumero: avaimet.diaarinumero,
      kohdeKorvattavatDiaarinumerot:
        avaimet.korvattavatDiaarinumerot.length > 0 ? avaimet.korvattavatDiaarinumerot : null,
      kohdeKoulutuskoodi: avaimet.koulutuskoodiArvo,
      kohdeLaajuus,
    };
  } catch (e) {
    logger.warn("opintopolku/hae: kohdetutkinnon ePerusteet-haku epäonnistui", {
      tutkintoId,
      message: (e as Error)?.message,
    });
    return EI_KOHDETTA;
  }
}

export const Route = createFileRoute("/api/internal/opintopolku/hae")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  try {
    const body = await request.json().catch(() => ({}) as unknown);
    const parsed = OpintopolkuHaeRequest.safeParse(body);
    if (!parsed.success) {
      return virhevastaus("validointi", "Virheellinen pyyntö");
    }
    const { jakolinkkiUrl, tutkinto_id } = parsed.data;

    // 0. Dev-only: virhetilanteen emulointi (`virhe:<luokka>`) ilman fikstuuria.
    if (onVirheEmulointi(jakolinkkiUrl)) {
      emuloiVirhe(jakolinkkiUrl); // heittää OpintopolkuTuontiError → catch
    }

    // 1. Hae Koski-data (fixture kehityksessä, muuten validoitu jakolinkki).
    let oppija: KoskiOppija;
    if (onFixtureViittaus(jakolinkkiUrl)) {
      oppija = await lataaFixtureOppija(jakolinkkiUrl);
    } else {
      const validointi = validoiJaNormalisoiJakolinkki(jakolinkkiUrl);
      if (!validointi.ok) {
        return virhevastaus("validointi", "Jakolinkki ei ole kelvollinen Oma opintopolku -linkki");
      }
      oppija = await haeOppija(validointi.apiUrl);
    }

    // 2. Vanhentunut jakolinkki.
    if (onJakolinkkiVanhentunut(oppija)) {
      return virhevastaus("vanhentunut", "Jakolinkki on vanhentunut");
    }

    // 3. Kohdetutkinnon match-avaimet + laajuus.
    const kohde = await haeKohdetiedot(tutkinto_id);

    // 4. Jäsennä profiiliksi.
    const { profiili, status } = parseKoski(oppija, kohde);

    // 5. Validoi tuotettu profiili (varmistaa myös defaultit/transform).
    const profiiliValidointi = OpiskelijaProfiili.safeParse(profiili);
    if (!profiiliValidointi.success) {
      const first = profiiliValidointi.error.issues[0];
      logger.error("opintopolku/hae: tuotettu profiili ei läpäissyt validointia", {
        issue: first?.message,
        path: first?.path?.join("."),
      });
      return virhevastaus("tuntematon", "Tuonnin tulos oli virheellinen");
    }

    const response: OpintopolkuHaeResponse = { profiili: profiiliValidointi.data, status };
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof OpintopolkuTuontiError) {
      return virhevastaus(error.virheluokka, error.message);
    }
    logger.error("opintopolku/hae.action failed:", (error as Error)?.message);
    return virhevastaus("tuntematon", "Tuonti epäonnistui");
  }
}
