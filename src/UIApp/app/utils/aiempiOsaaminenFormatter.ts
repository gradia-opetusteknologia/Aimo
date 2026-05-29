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

import { korttiJarjestys, korttiLabelit } from "./cardLabelKeys";

export type TFunc = (...args: any[]) => string;
export interface MuotoiltuOsaaminenKohta {
  title: string;
  lines: string[];
  liittyyTutkintoon?: string;
}
const opintoTyyppiLabelKey: Record<string, string> = {
  lukio: "opinnot.jatkoOpinnot.options.lukio",
  ammatillinenKoulutus: "opinnot.jatkoOpinnot.options.ammatillinenKoulutus",
  ammattikorkeakoulu: "opinnot.jatkoOpinnot.options.ammattikorkeakoulu",
  yliopisto: "opinnot.jatkoOpinnot.options.yliopisto",
  muu: "opinnot.ulkomailla.types.muu",
};
function muotoilePeruskouluKohta(perusKoulu: any, t: TFunc): MuotoiltuOsaaminenKohta {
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
export function haeMuotoiltuPeruskoulu(
  perusKoulu: any,
  t: TFunc,
): MuotoiltuOsaaminenKohta | null {
  if (!perusKoulu) return null;
  if (perusKoulu.suoritettuSuomessa === false) return null;
  return muotoilePeruskouluKohta(perusKoulu, t);
}
export function haeMuotoiltuUlkomaanPeruskoulu(
  perusKoulu: any,
  t: TFunc,
): MuotoiltuOsaaminenKohta | null {
  if (!perusKoulu) return null;
  if (perusKoulu.suoritettuSuomessa !== false) return null;
  return muotoilePeruskouluKohta(perusKoulu, t);
}
export function haeMuotoillutOpinnot(koulutukset: any[], t: TFunc): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(koulutukset)) return [];
  const regular = koulutukset.filter((k) => k.tyyppi !== "muu");
  const others = koulutukset.filter((k) => k.tyyppi === "muu");
  return [...regular, ...others].map((k) => {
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
        lines.push(t(typeLabelKey as any));
      }
    }
    if (k.tyyppi === "lukio" && k.valmistui) {
      lines.push(t("yhteenveto.lukioValmistunutLabel"));
    }
    if (!k.valmistui && k.suorituksenOsuus) {
      const progressText = t(`raporttiPdf.suoritus.osuus.${k.suorituksenOsuus}` as any);
      lines.push(`${t("yhteenveto.suorituksenOsuus")} ${progressText}`);
    }
    if (k.kuvaus && String(k.kuvaus).trim() !== "") {
      lines.push(k.kuvaus.trim());
    }
    return {
      title,
      lines,
      liittyyTutkintoon: k.liittyyTutkintoon,
    };
  });
}
export function haeMuotoillutUlkomaanOpinnot(
  ulkomailla: any,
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
    for (const item of ulkomailla.opinnot as any[]) {
      if (!item) continue;
      const rawType = String(item.tyyppi ?? "").trim();
      const labelKey = typeLabelKey[rawType];
      const title = labelKey ? t(labelKey as any) : rawType;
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
        title: t("opinnot.ulkomailla.sectionTitle" as any),
        lines: [legacy],
      });
    }
  }
  return entries;
}
export function haeMuotoillutKortit(items: any[], t: TFunc): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(items)) return [];
  const sorted = [...items].sort((a: any, b: any) => {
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
    const title = labelKey ? t(labelKey as any) : id;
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
export function haeMuotoiltuTyokokemus(tyokokemus: any[], t: TFunc): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(tyokokemus)) return [];
  return tyokokemus.map((w) => {
    const startYear = w?.alkuVuosi;
    const startMonth = w?.alkuKuukausi;
    const endYear = w?.loppuVuosi;
    const endMonth = w?.loppuKuukausi;
    let period = "";
    if (startYear) {
      const startMonthName = startMonth ? t(`months.${startMonth}` as any) : "";
      const startPart = startMonthName ? `${startMonthName} ${startYear}` : `${startYear}`;
      if (endYear && endMonth) {
        const endMonthName = t(`months.${endMonth}` as any);
        const endPart = endMonthName ? `${endMonthName} ${endYear}` : `${endYear}`;
        period = `, ${startPart} \u2013 ${endPart}`;
      } else {
        period = `, ${startPart} \u2013 ${t("yhteenveto.tyokokemusJatkuuEdelleen" as any)}`;
      }
    }
    const title = `${w.tehtava ?? ""}${period}`;
    const lines: string[] = [];
    if (w.tyonantaja) {
      lines.push(w.tyonantaja);
    }
    if (w.isPatkaTyo) {
      const kk = w.kokonaiskestoKk;
      lines.push(t("yhteenveto.tyokokemusPatkaTyoKesto" as any, { kk: kk ?? "?" }));
    } else if (w.tyoaikamuoto) {
      const label =
        w.tyoaikamuoto === "kokoaikainen"
          ? t("yhteenveto.tyokokemusKokoaikainen" as any)
          : t("yhteenveto.tyokokemusOsaAikainen" as any);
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
  harrastukset: any[],
  t: TFunc,
): MuotoiltuOsaaminenKohta[] {
  if (!Array.isArray(harrastukset)) return [];
  return harrastukset.map((v) => {
    const yearsText =
      typeof v.vuodet === "number" && v.vuodet > 0
        ? `, ${v.vuodet} ${t("raporttiPdf.common.years")}`
        : "";
    const title = `${v.nimi ?? ""}${yearsText}`;
    const lines: string[] = [];
    if (Array.isArray(v.lisatiedot) && v.lisatiedot.length > 0) {
      lines.push(v.lisatiedot.join(", "));
    }
    return {
      title,
      lines,
    };
  });
}
export function liittyyLabel(value: string | undefined, t: TFunc): string {
  switch (value) {
    case "liittyy":
      return t("yhteenveto.liittyy");
    case "saattaa_liittya":
      return t("yhteenveto.saattaaLiittya");
    case "ei_liity":
    default:
      return t("yhteenveto.eiLiity");
  }
}
