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
 * OPH-3887-2026 liitteet 3–4: aiemman ammatillisen perustutkinnon
 * YTO-osa-alueiden arviointi kohdetutkintoa vasten.
 *
 * Vastaavuus ratkeaa osa-aluetasolla, ei tutkinnon tasolla: keskeytyneenkin
 * tutkinnon hyväksytysti suoritettu osa-alue kelpaa lähteeksi, kun taas
 * valmiissa tutkinnossa yksittäinen puuttuva osa-alue jää tunnistamatta.
 */

import type { OsaamisTaso, YtoLahde, YtoSuoritusRivi } from "@ostu/models";
import { koodiTasmaa, onSuoritettu, onTaysi, osuus, tasoOsuudesta } from "./apurit";
import { lisaaLahde, PERUSTELU } from "./perustelut";
import type { LahdeKausi, OsaAlueTulos, PtMatriisi } from "./tyypit";

/** Uuden muodon diaarinumero, esim. `OPH-2697-2017`. */
const DIAARI_UUSI = /^OPH-\d+-\d{4}$/i;
/** Vanhan muodon diaarinumero, esim. `47/011/2014`. */
const DIAARI_VANHA = /^\d+\/\d+\/\d{4}$/;

/** Kaikki lähdesarakkeessa esiintyvät osa-aluekoodit, esim. `VVAI*`, `MLFK`. */
function kaudenKoodit(matriisi: PtMatriisi, kausi: LahdeKausi): string[] {
  return matriisi.saannot.flatMap((saanto) => saanto.lahteet[kausi]?.koodit ?? []);
}

/** Kaikki lähteen osa-aluerivit (tutkinnon osien alta) yhtenä listana. */
function osaAlueRivit(lahde: YtoLahde): YtoSuoritusRivi[] {
  return lahde.suoritukset.flatMap((tutkinnonOsa) => tutkinnonOsa.osat ?? []);
}

/**
 * Päättelee, minkä kauden YTO-rakenteen mukaan lähde on suoritettu.
 *
 * Ensisijainen tunniste ovat osa-aluekoodit itse: kausien koodistot ovat
 * erilliset (`AI`/`TK1`/`MA` vs. `VVAI22`/`VVTK`/`MLMA`), joten enemmistö
 * ratkaisee. Tämä on diaarinumeroa luotettavampi, koska sama peruste voi olla
 * julkaistu ennen sen voimaantuloa (esim. `OPH-2697-2017` on 1.8.2018 alkaen
 * voimassa ollut rakenne).
 */
export function paatteleLahdeKausi(lahde: YtoLahde, matriisi: PtMatriisi): LahdeKausi {
  const rivit = osaAlueRivit(lahde);
  const laske = (kausi: LahdeKausi) => {
    const koodit = kaudenKoodit(matriisi, kausi);
    return rivit.filter((rivi) => koodit.some((ehto) => koodiTasmaa(rivi.koodi, ehto))).length;
  };
  const uudet = laske("2018-2026");
  const vanhat = laske("2015-2018");
  if (uudet !== vanhat) return uudet > vanhat ? "2018-2026" : "2015-2018";

  const diaari = lahde.diaarinumero?.trim() ?? "";
  if (DIAARI_UUSI.test(diaari)) return "2018-2026";
  if (DIAARI_VANHA.test(diaari)) return "2015-2018";

  const vuosi = lahde.aloittamisvuosi ?? lahde.valmistumisvuosi;
  return vuosi != null && vuosi < 2018 ? "2015-2018" : "2018-2026";
}

/**
 * Osa-alueen hyväksytysti suoritetut rivit.
 *
 * Koski-datassa sama koodi esiintyy usein kahdesti: pakollisten
 * osaamistavoitteiden rivinä ja valinnaisena laajennuksena (`VVVK` 3 osp +
 * `VVVK` 6 osp). Kun `pakollinen: true` -riviä on tarjolla, vain se lasketaan,
 * jotta valinnainen laajennus ei paikkaa puuttuvia pakollisia tavoitteita.
 *
 * Lippuun ei kuitenkaan voi luottaa yksinään: kun koodilla on vain yksi rivi,
 * se on oikeassa aineistossa usein merkitty `pakollinen: false` vaikka sen
 * laajuus vastaa täsmälleen pakollisia tavoitteita (esim. `VVAI22` 4 osp).
 * Siksi ilman pakollisiksi merkittyjä rivejä lasketaan kaikki osumat.
 */
function suoritetutRivit(rivit: YtoSuoritusRivi[], koodit: string[]): YtoSuoritusRivi[] {
  const osuvat = rivit.filter(
    (rivi) => onSuoritettu(rivi) && koodit.some((ehto) => koodiTasmaa(rivi.koodi, ehto)),
  );
  const pakolliset = osuvat.filter((rivi) => rivi.pakollinen === true);
  return pakolliset.length > 0 ? pakolliset : osuvat;
}

export function arvioiPt(
  lahde: YtoLahde,
  matriisi: PtMatriisi,
  kohdeLaajuudet: Map<string, number>,
): OsaAlueTulos[] {
  const kausi = paatteleLahdeKausi(lahde, matriisi);
  const rivit = osaAlueRivit(lahde);

  return matriisi.saannot.map((saanto): OsaAlueTulos => {
    const sarake = saanto.lahteet[kausi];
    const perusta = (
      taso: OsaamisTaso,
      teksti: Parameters<typeof lisaaLahde>[0],
      taydennysMerkinta = false,
    ) => ({
      osaAlueId: saanto.osaAlueId,
      taso,
      taydennysMerkinta,
      peruste: lisaaLahde(teksti, lahde.diaarinumero),
    });

    if (!sarake || sarake.tila === "ei_vastaavuutta" || !sarake.koodit?.length) {
      return perusta("ei_tunnistettu", PERUSTELU.ptEiVastaavuutta);
    }

    const osumat = suoritetutRivit(rivit, sarake.koodit);
    if (osumat.length === 0) return perusta("ei_tunnistettu", PERUSTELU.ptEiSuorituksia);

    const vaadittu = sarake.osp ?? kohdeLaajuudet.get(saanto.osaAlueId) ?? 0;
    const summa = osumat.reduce((yhteensa, rivi) => yhteensa + (rivi.laajuus ?? 0), 0);
    // Laajuudeton mutta hyväksytty rivi tulkitaan täydeksi: arviointi on
    // annettu osa-alueen pakollisista tavoitteista.
    const taysi = summa === 0 || onTaysi(summa, vaadittu);
    const taso = tasoOsuudesta(osuus(summa, vaadittu), taysi);

    if (taso !== "osaamista") return perusta(taso, PERUSTELU.ptOsittain);
    return sarake.tila === "vastaavuus_puuttuu"
      ? perusta(taso, PERUSTELU.ptTaydennys, true)
      : perusta(taso, PERUSTELU.ptTaysi);
  });
}
