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
 * Yhteisten tutkinnon osien (YTO) sääntöpohjainen osaamisen tunnistus.
 *
 * Moduuli on tarkoituksella riippumaton LangGraphista, ePerusteiden
 * tiedostoluvusta ja LLM:stä: se saa syötteenä pelkän `ytoLahteet`-taulukon
 * ja kohdetutkinnon YTO-kauden, ja palauttaa valmiit raporttirivit.
 *
 * Säännöt tulevat OPH-3887-2026:n liitteistä 1–4, ks. `saannot/`.
 */

import type {
  LocalizedString,
  OsaamisTaso,
  RaporttiOsaAlue,
  RaporttiOsaaminenKohta,
  YtoLahde,
} from "@ostu/models";
import { arvioiPt } from "./ammatillinenPt";
import { tasonPaino } from "./apurit";
import { arvioiLukio } from "./lukio";
import { kohdeOsaAlueet } from "./saannot/kohdeOsaAlueet";
import { LIITE1_LUKIO_2026, LIITE2_LUKIO_2018 } from "./saannot/lukioMatriisit";
import { LIITE3_PT_2026, LIITE4_PT_2018 } from "./saannot/ptMatriisit";
import type { KohdeKausi, KohdeOsaAlue, OsaAlueTulos, YtoOsa } from "./tyypit";

export { paatteleYtoOsa } from "./kohdistus";
export type { KohdeKausi, YtoOsa } from "./tyypit";

/**
 * 1.8.2026 voimaan tulevien perusteiden raja (epoch ms).
 *
 * ePerusteet palauttaa `voimassaoloAlkaa`-kentän Suomen keskiyönä, ei UTC:n:
 * 1.8.2026 voimaan tuleva peruste on aineistossa `1785531600000`
 * (31.7.2026 21:00 UTC, kesäaika UTC+3). Raja on siksi sidottava Suomen
 * aikavyöhykkeeseen — UTC-keskiyö olisi kolme tuntia myöhässä ja tulkitsisi
 * uudet perusteet vanhaan 2018-rakenteeseen.
 */
export const KOHDEKAUSI_2026_ALKAA = Date.UTC(2026, 6, 31, 21);

/** Yhden lähteen tiivistelmä raportin YTO-huomautusta varten. */
export interface YtoLahdeTiivistelma {
  tyyppi: YtoLahde["tyyppi"];
  nimi?: string;
  diaarinumero?: string;
  vuosi?: number | null;
  valmistui?: boolean;
}

export interface YtoArvio {
  kohdeKausi: KohdeKausi;
  /** Sovelletut liitteet, esim. `["liite1", "liite3"]`. */
  matriisit: string[];
  lahteet: YtoLahdeTiivistelma[];
  /** Kaikki kohdetutkinnon osa-alueet arvioituna, taulukon järjestyksessä. */
  osaAlueet: RaporttiOsaAlue[];
  taydennysMerkintoja: boolean;
}

/**
 * Kohdetutkinnon YTO-rakenteen kausi perusteen voimaantulosta
 * (`ePerusteet.voimassaoloAlkaa`, epoch ms). Tuntematon voimaantulo tulkitaan
 * uudeksi rakenteeksi, koska 1.8.2026 alkaen julkaistavat perusteet ovat
 * jatkossa oletus.
 */
/**
 * Merkitsee raportin rakennepuusta ylimmän tason yhteisten tutkinnon osien
 * ryhmät, joiden jokainen osa jäi tunnistamatta (`ytoTunnistamatta`). Raportti
 * näyttää niiden kohdalla huomautuksen. Ryhmän tunnistus annetaan funktiona,
 * jotta moduuli pysyy riippumattomana ePerusteiden nimilogiikasta.
 */
export function merkitseTunnistamattomatYtoRyhmat(
  rakenne: RaporttiOsaaminenKohta,
  onYtoRyhma: (nimi: LocalizedString | null) => boolean,
): RaporttiOsaaminenKohta {
  if (rakenne.type !== "group") return rakenne;
  const osat = rakenne.osat ?? [];
  if (onYtoRyhma(rakenne.nimi)) {
    return kaikkiYtoOsatTunnistamatta(osat) ? { ...rakenne, ytoTunnistamatta: true } : rakenne;
  }
  return {
    ...rakenne,
    osat: osat.map((osa) => merkitseTunnistamattomatYtoRyhmat(osa, onYtoRyhma)),
  };
}

/**
 * Jäikö jokainen yhteisten tutkinnon osien ryhmän osa tunnistamatta? Tyhjä
 * ryhmä ei ole tunnistamatta, koska siinä ei ole arvioitavaa.
 */
export function kaikkiYtoOsatTunnistamatta(osat: RaporttiOsaaminenKohta[]): boolean {
  const tasot: OsaamisTaso[] = [];
  const keraa = (solmut: RaporttiOsaaminenKohta[]) => {
    for (const solmu of solmut) {
      if (solmu.type === "unit") tasot.push(solmu.taso);
      else keraa(solmu.osat ?? []);
    }
  };
  keraa(osat);
  return tasot.length > 0 && tasot.every((taso) => taso === "ei_tunnistettu");
}

export function paatteleKohdeKausi(voimaantulo: number | null | undefined): KohdeKausi {
  if (typeof voimaantulo !== "number") return "2026";
  return voimaantulo >= KOHDEKAUSI_2026_ALKAA ? "2026" : "2018";
}

/**
 * Kumpi kahdesta tuloksesta on parempi, kun sama osa-alue tunnistetaan
 * useasta lähteestä (esim. lukio ja aiempi perustutkinto)? Korkeampi taso
 * voittaa; tasatilanteessa puhdas vastaavuus voittaa tähdellä merkityn.
 */
function paras(a: OsaAlueTulos | undefined, b: OsaAlueTulos): OsaAlueTulos {
  if (!a) return b;
  const paino = tasonPaino(b.taso) - tasonPaino(a.taso);
  if (paino !== 0) return paino > 0 ? b : a;
  if (a.taydennysMerkinta && !b.taydennysMerkinta) return b;
  return a;
}

/**
 * Lähteet vahvimmasta heikoimpaan: valmis tutkinto ennen keskeneräistä ja
 * tuoreempi ennen vanhempaa. Tasatilanteessa `paras` säilyttää ensin nähdyn
 * tuloksen, joten tämä järjestys ratkaisee myös sen, kenen perusteteksti ja
 * diaarinumero jäävät raporttiin näkyviin. Ilman sitä näkyvä peruste
 * riippuisi Kosken palautusjärjestyksestä.
 */
function lahdeJarjestys(a: YtoLahde, b: YtoLahde): number {
  if (a.valmistui !== b.valmistui) return a.valmistui ? -1 : 1;
  const vuosiA = a.valmistumisvuosi ?? a.aloittamisvuosi ?? 0;
  const vuosiB = b.valmistumisvuosi ?? b.aloittamisvuosi ?? 0;
  return vuosiB - vuosiA;
}

function tiivista(lahde: YtoLahde): YtoLahdeTiivistelma {
  const tiivistelma: YtoLahdeTiivistelma = { tyyppi: lahde.tyyppi, valmistui: lahde.valmistui };
  if (lahde.nimi) tiivistelma.nimi = lahde.nimi;
  if (lahde.diaarinumero) tiivistelma.diaarinumero = lahde.diaarinumero;
  const vuosi = lahde.valmistumisvuosi ?? lahde.aloittamisvuosi;
  if (vuosi != null) tiivistelma.vuosi = vuosi;
  return tiivistelma;
}

function riviOf(osaAlue: KohdeOsaAlue, tulos: OsaAlueTulos | undefined): RaporttiOsaAlue {
  const rivi: RaporttiOsaAlue = {
    id: osaAlue.id,
    nimi: osaAlue.nimi,
    laajuus: osaAlue.osp,
    taso: tulos?.taso ?? "ei_tunnistettu",
  };
  if (tulos?.taydennysMerkinta) rivi.taydennysMerkinta = true;
  if (tulos?.peruste) rivi.peruste = tulos.peruste;
  return rivi;
}

/**
 * Arvioi kohdetutkinnon YTO-osa-alueet Opintopolusta tuoduista lähteistä.
 *
 * Palauttaa `null`, kun lähteitä ei ole. Kutsuja tulkitsee sen 11.8.2026
 * linjauksen mukaisesti: ilman Opintopolku-lähdettä YTO-osuutta ei arvioida
 * lainkaan (`ei_tunnistettu`), eikä LLM:ää käytetä sen paikkaamiseen.
 */
export function arvioiYto(
  ytoLahteet: YtoLahde[] | undefined | null,
  kohdeKausi: KohdeKausi,
): YtoArvio | null {
  if (!ytoLahteet?.length) return null;

  const osaAlueet = kohdeOsaAlueet(kohdeKausi);
  const kohdeLaajuudet = new Map(osaAlueet.map((oa) => [oa.id, oa.osp]));
  const lukioMatriisi = kohdeKausi === "2026" ? LIITE1_LUKIO_2026 : LIITE2_LUKIO_2018;
  const ptMatriisi = kohdeKausi === "2026" ? LIITE3_PT_2026 : LIITE4_PT_2018;

  const parhaat = new Map<string, OsaAlueTulos>();
  const matriisit = new Set<string>();
  const jarjestetyt = [...ytoLahteet].sort(lahdeJarjestys);

  for (const lahde of jarjestetyt) {
    const onLukio = lahde.tyyppi === "lukio";
    const matriisi = onLukio ? lukioMatriisi : ptMatriisi;
    const tulokset = onLukio
      ? arvioiLukio(lahde, lukioMatriisi)
      : arvioiPt(lahde, ptMatriisi, kohdeLaajuudet);
    // Liite kirjataan lähdekohtaisesti eikä osumakohtaisesti, jotta lista ei
    // riipu lähteiden järjestyksestä: mukaan tulevat ne liitteet, joista
    // syntyi vähintään yksi tunnistus.
    if (tulokset.some((tulos) => tulos.taso !== "ei_tunnistettu")) matriisit.add(matriisi.id);
    for (const tulos of tulokset) {
      parhaat.set(tulos.osaAlueId, paras(parhaat.get(tulos.osaAlueId), tulos));
    }
  }

  const rivit = osaAlueet.map((osaAlue) => riviOf(osaAlue, parhaat.get(osaAlue.id)));
  return {
    kohdeKausi,
    matriisit: [...matriisit].sort(),
    lahteet: jarjestetyt.map(tiivista),
    osaAlueet: rivit,
    taydennysMerkintoja: rivit.some((rivi) => rivi.taydennysMerkinta === true),
  };
}

/** Yhden YTO-tutkinnon osan alle kuuluvat osa-alueet raportin järjestyksessä. */
export function osaAlueetYtoOsalle(arvio: YtoArvio, ytoOsa: YtoOsa): RaporttiOsaAlue[] {
  const kuuluu = new Set(
    kohdeOsaAlueet(arvio.kohdeKausi)
      .filter((osaAlue) => osaAlue.ytoOsa === ytoOsa)
      .map((osaAlue) => osaAlue.id),
  );
  return arvio.osaAlueet.filter((rivi) => kuuluu.has(rivi.id));
}

/**
 * Tutkinnon osan taso osa-alueistaan: kaikki tunnistettu → kaksi palloa,
 * osa tunnistettu → yksi pallo, ei mitään → nolla. Painotettua keskiarvoa ei
 * käytetä, koska osa-alueet ovat erillisiä osaamiskokonaisuuksia eikä yhden
 * osa-alueen ylimääräinen osaaminen korvaa toisen puutetta.
 */
export function ytoOsanTaso(osaAlueet: RaporttiOsaAlue[]): OsaamisTaso {
  if (osaAlueet.length === 0) return "ei_tunnistettu";
  if (osaAlueet.every((rivi) => rivi.taso === "osaamista")) return "osaamista";
  if (osaAlueet.some((rivi) => rivi.taso !== "ei_tunnistettu")) return "jonkin_verran_osaamista";
  return "ei_tunnistettu";
}
