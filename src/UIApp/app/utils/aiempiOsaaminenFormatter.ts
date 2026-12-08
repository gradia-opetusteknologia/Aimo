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

import type {
  KentanLahde,
  Kenttametatiedot,
  LocalizedString,
  RaporttiUnitAnalyysi,
} from "@ostu/models";
import { korttiJarjestys, korttiLabelit } from "./cardLabelKeys";
import type { Kaantaja } from "./ytoFormatter";

/**
 * Resolvoi `LocalizedString`-arvon yhdeksi merkkijonoksi (esim. valitulla
 * kielellä + fallback). Annetaan muotoilijoille propsina, jotta sama logiikka
 * toimii sekä web-näkymässä (käyttöliittymän kieli) että PDF:ssä (PDF-kieli).
 */
export type LocalizedResolver = (value: LocalizedString | null | undefined) => string;

const UNIT_ANALYYSI_KATEGORIAT = ["tyokokemus", "opinnot", "harrastukset"] as const;

export type TFunc = Kaantaja;

/**
 * Muotoilijoiden lukemat kentät. Rakenteelliset tyypit hyväksyvät sekä
 * `@ostu/models`-skeemojen tulokset että vanhojen tallennettujen raporttien
 * rakenteet, joista osa kentistä voi puuttua.
 */
interface PeruskouluSyote {
  status?: string;
  valmistumisvuosi?: number | string | null;
  suoritettuSuomessa?: boolean | null;
  liittyyTutkintoon?: string;
}
interface KoulutusSyote {
  tyyppi: string;
  tutkintoTaiPaaine?: string;
  valmistui?: boolean;
  valmistumisvuosi?: number | string | null;
  aloittamisvuosi?: number | string | null;
  lopettamisvuosi?: number | string | null;
  suorituksenOsuus?: string | null;
  kuvaus?: string;
  liittyyTutkintoon?: string;
}
interface UlkomaanOpintoSyote {
  tyyppi?: string;
  kuvaus?: string;
  liittyyTutkintoon?: string;
}
interface UlkomaanOpinnotSyote {
  opinnot?: (UlkomaanOpintoSyote | null | undefined)[];
  /** Vanha vapaatekstimuoto ennen rakenteisia `opinnot`-rivejä. */
  kuvaus?: string;
}
interface KorttiSyote {
  id?: string;
  kuvaus?: string;
  liittyyTutkintoon?: string;
}
interface TyokokemusSyote {
  tehtava?: string;
  tyonantaja?: string;
  alkuKuukausi?: number | string | null;
  alkuVuosi?: number | string | null;
  loppuKuukausi?: number | string | null;
  loppuVuosi?: number | string | null;
  isPatkaTyo?: boolean;
  tyoaikamuoto?: string;
  kokonaiskestoKk?: number;
  liittyyTutkintoon?: string;
}
interface HarrastusSyote {
  nimi?: LocalizedString | null;
  vuodet?: number | null;
  lisatiedot?: LocalizedString[];
}
export interface MuotoiltuOsaaminenKohta {
  title: string;
  lines: string[];
  liittyyTutkintoon?: string;
  /**
   * Kohdan alkuperä. `"opintopolku"` => kaikki kohdan esitäytetyt
   * kentät ovat yhä Oma opintopolusta (ei muokattu) => raportilla näytetään
   * *"Lähde: Oma opintopolku"*. Muokattu/käsin syötetty => `undefined`.
   */
  lahde?: KentanLahde;
}

/**
 * Onko kaikilla annetulla kenttäpolkuprefiksillä alkavilla metatietomerkinnöillä
 * lähteenä `"opintopolku"` (eikä yhtään muokattua)? Edellyttää vähintään yhtä
 * merkintää. Trailing-piste prefiksissä erottaa indeksit (`[1].` vs `[10].`).
 */
function onOpintopolkuLahde(meta: Kenttametatiedot | undefined, prefix: string): boolean {
  if (!meta) return false;
  const keys = Object.keys(meta).filter((k) => k.startsWith(prefix));
  if (keys.length === 0) return false;
  return keys.every((k) => meta[k]?.lahde === "opintopolku");
}
const opintoTyyppiLabelKey: Record<string, string> = {
  lukio: "opinnot.jatkoOpinnot.options.lukio",
  ammatillinenKoulutus: "opinnot.jatkoOpinnot.options.ammatillinenKoulutus",
  ammattikorkeakoulu: "opinnot.jatkoOpinnot.options.ammattikorkeakoulu",
  yliopisto: "opinnot.jatkoOpinnot.options.yliopisto",
  muu: "opinnot.ulkomailla.types.muu",
};
function muotoilePeruskouluKohta(perusKoulu: PeruskouluSyote, t: TFunc): MuotoiltuOsaaminenKohta {
  const label = t("yhteenveto.perusopetusLabel");
  const yearText = perusKoulu.valmistumisvuosi ? `, ${perusKoulu.valmistumisvuosi}` : "";
  const title = `${label}${yearText}`;
  const lines: string[] = [];
  switch (perusKoulu.status) {
    case "valmistunut":
      lines.push(t("yhteenveto.perusopetusValmistunut"));
      break;
    case "osittain_tai_epavarma":
      lines.push(t("yhteenveto.perusopetusOsittain"));
      break;
    case "ei_kaynyt":
      lines.push(t("yhteenveto.perusopetusEiSuoritettu"));
      break;
  }
  return { title, lines, liittyyTutkintoon: perusKoulu.liittyyTutkintoon };
}
/**
 * Onko peruskoulusta mitään näytettävää aiemman osaamisen listalla? Suorittamaton
 * perusopetus ei ole opinto, joten sitä ei listata: `"ei_kaynyt"` on opiskelijan
 * nimenomainen kielto ja puuttuva `status` tarkoittaa, ettei tietoa ole (esim.
 * Oma opintopolku -tuonti ilman perusopetuksen opiskeluoikeutta).
 */
function onNaytettavaPeruskoulu(
  perusKoulu: PeruskouluSyote | null | undefined,
): perusKoulu is PeruskouluSyote {
  return perusKoulu?.status === "valmistunut" || perusKoulu?.status === "osittain_tai_epavarma";
}
export function haeMuotoiltuPeruskoulu(
  perusKoulu: PeruskouluSyote | null | undefined,
  t: TFunc,
  meta?: Kenttametatiedot,
): MuotoiltuOsaaminenKohta | null {
  if (!onNaytettavaPeruskoulu(perusKoulu)) return null;
  if (perusKoulu.suoritettuSuomessa === false) return null;
  const kohta = muotoilePeruskouluKohta(perusKoulu, t);
  if (onOpintopolkuLahde(meta, "opinnot.perusKoulu.")) kohta.lahde = "opintopolku";
  return kohta;
}
export function haeMuotoiltuUlkomaanPeruskoulu(
  perusKoulu: PeruskouluSyote | null | undefined,
  t: TFunc,
): MuotoiltuOsaaminenKohta | null {
  if (!onNaytettavaPeruskoulu(perusKoulu)) return null;
  if (perusKoulu.suoritettuSuomessa !== false) return null;
  return muotoilePeruskouluKohta(perusKoulu, t);
}
export function haeMuotoillutOpinnot(
  koulutukset: KoulutusSyote[],
  t: TFunc,
  meta?: Kenttametatiedot,
): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(koulutukset)) return [];
  const withIdx = koulutukset.map((k, idx) => ({ k, idx }));
  const regular = withIdx.filter((x) => x.k.tyyppi !== "muu");
  const others = withIdx.filter((x) => x.k.tyyppi === "muu");
  return [...regular, ...others].map(({ k, idx }) => {
    const isMuu = k.tyyppi === "muu";
    const hasTutkintoName = k.tutkintoTaiPaaine && String(k.tutkintoTaiPaaine).trim() !== "";
    const baseName = hasTutkintoName
      ? k.tutkintoTaiPaaine
      : k.tyyppi === "lukio"
        ? t("yhteenveto.lukioLabel")
        : isMuu
          ? t("opinnot.ulkomailla.types.muu")
          : k.tyyppi;
    const yearText = k.valmistumisvuosi
      ? `, ${k.valmistumisvuosi}`
      : !k.valmistui && k.aloittamisvuosi
        ? `, ${k.aloittamisvuosi}-${k.lopettamisvuosi ?? ""}`
        : "";
    const title = isMuu ? t("opinnot.ulkomailla.types.muu") : `${baseName}${yearText}`;
    const lines: string[] = [];
    if (!isMuu && hasTutkintoName) {
      const typeLabelKey = opintoTyyppiLabelKey[k.tyyppi];
      if (typeLabelKey) {
        lines.push(t(typeLabelKey));
      }
    }
    if (k.tyyppi === "lukio" && k.valmistui) {
      lines.push(t("yhteenveto.lukioValmistunutLabel"));
    }
    if (!k.valmistui && k.suorituksenOsuus) {
      const progressText = t(`raporttiPdf.suoritus.osuus.${k.suorituksenOsuus}`);
      lines.push(`${t("yhteenveto.suorituksenOsuus")} ${progressText}`);
    }
    if (k.kuvaus && String(k.kuvaus).trim() !== "") {
      lines.push(k.kuvaus.trim());
    }
    const lahde: KentanLahde | undefined = onOpintopolkuLahde(meta, `opinnot.koulutukset[${idx}].`)
      ? "opintopolku"
      : undefined;
    return {
      title,
      lines,
      liittyyTutkintoon: k.liittyyTutkintoon,
      lahde,
    };
  });
}
export function haeMuotoillutUlkomaanOpinnot(
  ulkomailla: UlkomaanOpinnotSyote | null | undefined,
  t: TFunc,
): MuotoiltuOsaaminenKohta[] {
  if (!ulkomailla) return [];
  const typeLabelKey: Record<string, string> = {
    lukioVastaava: "opinnot.ulkomailla.types.lukio",
    ammatillinenVastaava: "opinnot.ulkomailla.types.ammatillinen",
    ammattikorkeaVastaava: "opinnot.ulkomailla.types.ammattikorkea",
    yliopistoVastaava: "opinnot.ulkomailla.types.yliopisto",
    muu: "opinnot.ulkomailla.types.muu",
  };
  const entries: MuotoiltuOsaaminenKohta[] = [];
  if (Array.isArray(ulkomailla.opinnot)) {
    for (const item of ulkomailla.opinnot) {
      if (!item) continue;
      const rawType = String(item.tyyppi ?? "").trim();
      const labelKey = typeLabelKey[rawType];
      const title = labelKey ? t(labelKey) : rawType;
      const description = String(item.kuvaus ?? "").trim();
      if (!title && !description) continue;
      entries.push({
        title,
        lines: description ? [description] : [],
        liittyyTutkintoon: item.liittyyTutkintoon,
      });
    }
  }
  if (entries.length === 0) {
    const legacy = String(ulkomailla.kuvaus ?? "").trim();
    if (legacy) {
      entries.push({
        title: t("opinnot.ulkomailla.sectionTitle"),
        lines: [legacy],
      });
    }
  }
  return entries;
}
export function haeMuotoillutKortit(items: KorttiSyote[], t: TFunc): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(items)) return [];
  const sorted = [...items].sort((a, b) => {
    const aId = String(a?.id ?? "");
    const bId = String(b?.id ?? "");
    const aIdx = korttiJarjestys.indexOf(aId);
    const bIdx = korttiJarjestys.indexOf(bId);
    return (
      (aIdx === -1 ? Number.MAX_SAFE_INTEGER : aIdx) -
      (bIdx === -1 ? Number.MAX_SAFE_INTEGER : bIdx)
    );
  });
  return sorted.map((it) => {
    const id = String(it?.id ?? "");
    const labelKey = korttiLabelit[id];
    const title = labelKey ? t(labelKey) : id;
    const isOther = id === "muu";
    const lines: string[] = [];
    if (isOther && it?.kuvaus) {
      lines.push(it.kuvaus);
    }
    return {
      title,
      lines,
      liittyyTutkintoon: it.liittyyTutkintoon,
    };
  });
}
export function haeMuotoiltuTyokokemus(
  tyokokemus: TyokokemusSyote[],
  t: TFunc,
): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(tyokokemus)) return [];
  return tyokokemus.map((w) => {
    const startYear = w?.alkuVuosi;
    const startMonth = w?.alkuKuukausi;
    const endYear = w?.loppuVuosi;
    const endMonth = w?.loppuKuukausi;
    let period = "";
    if (startYear) {
      const startMonthName = startMonth ? t(`months.${startMonth}`) : "";
      const startPart = startMonthName ? `${startMonthName} ${startYear}` : `${startYear}`;
      if (endYear && endMonth) {
        const endMonthName = t(`months.${endMonth}`);
        const endPart = endMonthName ? `${endMonthName} ${endYear}` : `${endYear}`;
        period = `, ${startPart} \u2013 ${endPart}`;
      } else {
        period = `, ${startPart} \u2013 ${t("yhteenveto.tyokokemusJatkuuEdelleen")}`;
      }
    }
    const title = `${w.tehtava ?? ""}${period}`;
    const lines: string[] = [];
    if (w.tyonantaja) {
      lines.push(w.tyonantaja);
    }
    if (w.isPatkaTyo) {
      const kk = w.kokonaiskestoKk;
      lines.push(t("yhteenveto.tyokokemusPatkaTyoKesto", { kk: kk ?? "?" }));
    } else if (w.tyoaikamuoto) {
      const label =
        w.tyoaikamuoto === "kokoaikainen"
          ? t("yhteenveto.tyokokemusKokoaikainen")
          : t("yhteenveto.tyokokemusOsaAikainen");
      lines.push(label);
    }
    return {
      title,
      lines,
      liittyyTutkintoon: w.liittyyTutkintoon,
    };
  });
}
export function haeMuotoillutHarrastukset(
  harrastukset: HarrastusSyote[],
  t: TFunc,
  resolve: LocalizedResolver,
): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(harrastukset)) return [];
  return harrastukset.map((v) => {
    const yearsText =
      typeof v.vuodet === "number" && v.vuodet > 0
        ? `, ${v.vuodet} ${t("raporttiPdf.common.years")}`
        : "";
    const nimi = resolve(v?.nimi);
    const title = `${nimi}${yearsText}`;
    const lines: string[] = [];
    const lisatiedot = Array.isArray(v?.lisatiedot)
      ? v.lisatiedot.map((d: LocalizedString) => resolve(d)).filter((s: string) => s.length > 0)
      : [];
    if (lisatiedot.length > 0) {
      lines.push(lisatiedot.join(", "));
    }
    return {
      title,
      lines,
    };
  });
}

/**
 * Muotoilee tutkinnon osan LLM-analyysin näytettäviksi riveiksi kategorioittain
 * (työkokemus → opinnot → harrastukset). Kategorian otsikko tulee i18n:stä ja
 * perustelun teksti resolvoidaan halutulle kielelle. Tyhjät kategoriat ohitetaan.
 * Käytetään sekä web-näkymässä että PDF:ssä.
 */
export function muotoileUnitAnalyysiRivit(
  analyysi: RaporttiUnitAnalyysi | null | undefined,
  t: TFunc,
  resolve: LocalizedResolver,
): string[] {
  if (!analyysi) return [];
  const rivit: string[] = [];
  for (const kategoria of UNIT_ANALYYSI_KATEGORIAT) {
    const teksti = resolve(analyysi[kategoria]).trim();
    if (teksti) {
      rivit.push(`${t(`raporttiPdf.analyysiKategoriat.${kategoria}`)}: ${teksti}`);
    }
  }
  return rivit;
}
export function liittyyLabel(value: string | undefined, t: TFunc): string {
  switch (value) {
    case "liittyy":
      return t("yhteenveto.liittyy");
    case "saattaa_liittya":
      return t("yhteenveto.saattaaLiittya");
    default:
      return t("yhteenveto.eiLiity");
  }
}
