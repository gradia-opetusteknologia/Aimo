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

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_TUTKINNOT_CONFIG,
  TUTKINNOT_FILENAME,
} from "../../server/tutkinnot-constants.js";

export type Lang = "fi" | "sv" | "en";
export const isLang = (x: string): x is Lang => x === "fi" || x === "sv" || x === "en";

const ROOT = process.cwd();
const PROD_DIR = path.join(ROOT, "data", "eperusteet");
const DEV_DIR = path.join(ROOT, "app", "eperusteet");
const EPERUSTEET_DIR = process.env.NODE_ENV === "production" ? PROD_DIR : DEV_DIR;

export interface TutkintoKonfig {
  id: string;
  totsuId?: string;
  excludedPartIds?: string[];
}

export type TutkintoKonfiguraatio = TutkintoKonfig[];

let cachedConfig: TutkintoKonfiguraatio | null = null;

function haeTutkintoKonfigPolku(): string {
  const isDev = process.env.NODE_ENV !== "production";
  return isDev
    ? path.join(ROOT, "public", "config", TUTKINNOT_FILENAME)
    : path.join("/sharedvolume", TUTKINNOT_FILENAME);
}

async function lataaTutkintoKonfiguraatio(): Promise<TutkintoKonfiguraatio> {
  if (cachedConfig) return cachedConfig;
  const configPath = haeTutkintoKonfigPolku();
  try {
    const raw = await readFile(configPath, "utf-8");
    cachedConfig = JSON.parse(raw) as TutkintoKonfiguraatio;
  } catch {
    cachedConfig = DEFAULT_TUTKINNOT_CONFIG;
  }
  return cachedConfig;
}

export class EperusteetService {
  static async readEperusteetFile(basename: string) {
    const file = path.join(EPERUSTEET_DIR, `${basename}.json`);
    const raw = await readFile(file, "utf-8");
    return JSON.parse(raw);
  }

  private static requireLocale(obj: any, lang: Lang, fieldPath: string) {
    const value = obj && typeof obj === "object" ? obj[lang] : undefined;
    if (value == null) {
      const available = obj && typeof obj === "object" ? Object.keys(obj) : [];
      const err: any = new Error(`Puuttuva kielikoodi '${lang}' kentälle ${fieldPath}`);
      err.code = "MISSING_LOCALE";
      err.lang = lang;
      err.field = fieldPath;
      err.available = available;
      throw err;
    }
    return value;
  }

  static mapTutkinto(d: any, lang: Lang) {
    const nimi = EperusteetService.requireLocale(d?.nimi, lang, "nimi");
    const tutkintonimikkeet = Array.isArray(d?.tutkintonimikkeet)
      ? d.tutkintonimikkeet.map((t: any, i: number) => ({
          nimi: EperusteetService.requireLocale(t?.nimi, lang, `tutkintonimikkeet[${i}].nimi`),
        }))
      : [];
    return { id: d?.id ?? null, nimi, tutkintonimikkeet };
  }

  static resolveTutkinnonNimiFromData(data: any, primaryLang: Lang): string {
    try {
      const name = EperusteetService.mapTutkinto(data, primaryLang).nimi;
      if (typeof name === "string" && name.trim()) return name.trim();
    } catch {}
    const fallbackOrder: Lang[] = ["fi", "sv", "en"].filter((l) => l !== primaryLang) as Lang[];
    for (const lang of fallbackOrder) {
      try {
        const name = EperusteetService.mapTutkinto(data, lang).nimi;
        if (typeof name === "string" && name.trim()) return name.trim();
      } catch {}
    }
    const raw = data?.nimi;
    if (raw && typeof raw === "object") {
      for (const key of [primaryLang, ...fallbackOrder]) {
        const v = (raw as any)[key];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
    }
    return "";
  }

  static async getAllTutkinnot(lang: Lang) {
    const config = await lataaTutkintoKonfiguraatio();
    const datas = await Promise.all(
      config.map((q) => EperusteetService.readEperusteetFile(q.id)),
    );
    return datas.map((d) => EperusteetService.mapTutkinto(d, lang));
  }

  static async getValidTutkintoIds(): Promise<string[]> {
    const config = await lataaTutkintoKonfiguraatio();
    return config.map((q) => q.id);
  }

  static async isValidTutkintoId(id: string): Promise<boolean> {
    const ids = await EperusteetService.getValidTutkintoIds();
    return ids.includes(id);
  }

  /**
   * Muuntaa yhden tutkinnon osan ja sitä vastaavan viitteen tiivistettyyn
   * rajapintamuotoon, jota käytetään jatkokäsittelyssä ja UI:lle palautettavassa
   * tutkintorakenteessa.
   *
   * Funktio yhdistää tietoa kahdesta lähteestä:
   * - `unit`: tutkinnon osan varsinainen sisältö ja lokalisoidut tekstit
   * - `viite`: rakenteessa oleva viittaus, josta saadaan esimerkiksi laajuus ja järjestys
   *
   * Lisäksi funktio tekee kielifallbackeja osalle kentistä, jotta rakenne voidaan
   * muodostaa vaikka kaikkia kuvauskenttiä ei olisi täsmälleen pyydetyllä kielellä.
   *
   * @param unit Tutkinnon osan raakadata ePerusteet-aineistosta
   * @param viite Rakenteen viitedata, josta luetaan laajuus- ja järjestystiedot
   * @param lang Ensisijainen kieli lokalisoitujen kenttien lukemiseen
   * @returns Tiivistetty tutkinnon osa UI:n ja raportoinnin käyttöön
   * @throws Heittää, jos tutkinnon osan pakollinen nimi puuttuu pyydetyllä kielellä
   */
  static mapTutkinnonOsaSummary(
    unit: any,
    viite: any,
    lang: Lang,
  ): {
    tutkinnonOsaId: number | null;
    koodiArvo: string | null;
    nimi: string;
    laajuus: number | null;
    jarjestys?: number | null;
    ammattitaidonOsoittamistavat?: string | null;
    ammattitaitovaatimustenKohdealueet?: string[];
  } {
    const nimi = EperusteetService.requireLocale(unit?.nimi, lang, "tutkinnonOsa.nimi");
    const tutkinnonOsaId =
      typeof unit?.id === "number" ? unit.id : unit?.id != null ? Number(unit.id) : null;
    const koodiArvo = typeof unit?.koodiArvo === "string" ? unit.koodiArvo : null;
    const laajuus =
      typeof viite?.laajuus === "number"
        ? viite.laajuus
        : viite?.laajuus != null
          ? Number(viite.laajuus)
          : null;
    const jarjestys =
      typeof viite?.jarjestys === "number"
        ? viite.jarjestys
        : viite?.jarjestys != null
          ? Number(viite.jarjestys)
          : null;
    const osoittamistavatRaw = unit?.ammattitaidonOsoittamistavat;
    const osoittamistavat =
      osoittamistavatRaw && typeof osoittamistavatRaw === "object"
        ? (osoittamistavatRaw[lang] ??
          osoittamistavatRaw.fi ??
          osoittamistavatRaw.sv ??
          osoittamistavatRaw.en ??
          null)
        : null;
    const kohdealueetRaw = (unit?.ammattitaitovaatimukset2019?.kohdealueet ??
      unit?.ammattitaitovaatimukset?.kohdealueet ??
      []) as any[];
    const ammattitaitovaatimustenKohdealueet = Array.isArray(kohdealueetRaw)
      ? kohdealueetRaw
          .map((ka: any) => {
            const kuvaus = ka?.kuvaus;
            if (!kuvaus || typeof kuvaus !== "object") return null;
            const v =
              (kuvaus as any)[lang] ??
              (kuvaus as any).fi ??
              (kuvaus as any).sv ??
              (kuvaus as any).en ??
              null;
            return typeof v === "string" ? v.trim() : null;
          })
          .filter((s: any): s is string => typeof s === "string" && s.length > 0)
      : [];
    return {
      tutkinnonOsaId,
      koodiArvo,
      nimi,
      laajuus,
      jarjestys,
      ammattitaidonOsoittamistavat: typeof osoittamistavat === "string" ? osoittamistavat : null,
      ammattitaitovaatimustenKohdealueet,
    };
  }

  /** Map a single "oma" tutkinnon osa from a totsu JSON item */
  private static mapOmaTutkinnonOsa(
    item: any,
    lang: Lang,
  ): {
    tutkinnonOsaId: number | null;
    koodiArvo: string | null;
    nimi: string;
    laajuus: number | null;
    jarjestys: null;
    ammattitaidonOsoittamistavat: null;
    ammattitaitovaatimustenKohdealueet: string[];
  } | null {
    if (item?.tosa?.tyyppi !== "oma") return null;

    const nimiObj = item?.tekstiKappale?.nimi;
    if (!nimiObj || typeof nimiObj !== "object") return null;
    const nimi =
      (nimiObj as any)[lang] ??
      (nimiObj as any).fi ??
      (nimiObj as any).sv ??
      (nimiObj as any).en ??
      null;
    if (typeof nimi !== "string" || !nimi.trim()) return null;

    const tutkinnonOsaId =
      typeof item?.id === "number" ? item.id : item?.id != null ? Number(item.id) : null;
    const rawKoodi = item?.koodiArvo ?? item?.tosa?.omatutkinnonosa?.koodi;
    const koodiArvo =
      typeof rawKoodi === "string" ? rawKoodi : rawKoodi != null ? String(rawKoodi) : null;
    const laajuusRaw = item?.tosa?.omatutkinnonosa?.laajuus;
    const laajuus =
      typeof laajuusRaw === "number" ? laajuusRaw : laajuusRaw != null ? Number(laajuusRaw) : null;

    const kohdealueetRaw = (item?.tosa?.omatutkinnonosa?.ammattitaitovaatimukset?.kohdealueet ??
      []) as any[];
    const ammattitaitovaatimustenKohdealueet = Array.isArray(kohdealueetRaw)
      ? kohdealueetRaw
          .map((ka: any) => {
            const kuvaus = ka?.kuvaus;
            if (!kuvaus || typeof kuvaus !== "object") return null;
            const v =
              (kuvaus as any)[lang] ??
              (kuvaus as any).fi ??
              (kuvaus as any).sv ??
              (kuvaus as any).en ??
              null;
            return typeof v === "string" ? v.trim() : null;
          })
          .filter((s: any): s is string => typeof s === "string" && s.length > 0)
      : [];

    return {
      tutkinnonOsaId,
      koodiArvo,
      nimi: nimi.trim(),
      laajuus,
      jarjestys: null,
      ammattitaidonOsoittamistavat: null,
      ammattitaitovaatimustenKohdealueet,
    };
  }

  private static findSuoritustapaWithRakenne(data: any) {
    const list: any[] = Array.isArray(data?.suoritustavat) ? data.suoritustavat : [];
    const reformi = list.find((s) => s && s.suoritustapakoodi === "reformi" && s.rakenne);
    if (reformi) return reformi;
    const anyWithRakenne = list.find((s) => s && s.rakenne);
    return anyWithRakenne ?? null;
  }

  private static tryGetNodeName(node: any, lang: Lang): string | null {
    const n = node?.nimi;
    if (!n || typeof n !== "object") return null;
    const v = (n as any)[lang];
    return typeof v === "string" ? v : null;
  }

  private static findRakenneNodeByAnyLocalizedName(node: any, expectedNames: string[]): any | null {
    if (!node || typeof node !== "object") return null;
    const n = node?.nimi;
    if (n && typeof n === "object") {
      const candidates = [n?.fi, n?.sv, n?.en].filter((x) => typeof x === "string");
      if (candidates.some((c) => expectedNames.includes(c as string))) return node;
    }
    const children: any[] = Array.isArray(node?.osat) ? node.osat : [];
    for (const child of children) {
      const found = EperusteetService.findRakenneNodeByAnyLocalizedName(child, expectedNames);
      if (found) return found;
    }
    return null;
  }

  private static collectViiteIdsFromNode(node: any, acc: Array<string | number>) {
    if (!node || typeof node !== "object") return;
    const viiteId = (node as any)?._tutkinnonOsaViite;
    if (viiteId != null) acc.push(viiteId);
    const children: any[] = Array.isArray(node?.osat) ? node.osat : [];
    for (const child of children) EperusteetService.collectViiteIdsFromNode(child, acc);
  }

  private static getLaajuusFromMuodostumisSaanto(node: any): number | null {
    const laajuus = node?.muodostumisSaanto?.laajuus ?? {};
    const min = laajuus?.minimi;
    const max = laajuus?.maksimi;
    if (typeof min === "number") return min;
    if (typeof max === "number") return max;
    return null;
  }

  private static getLaajuusRange(node: any): { min: number | null; max: number | null } {
    const laajuus = node?.muodostumisSaanto?.laajuus ?? {};
    const min = typeof laajuus?.minimi === "number" ? laajuus.minimi : null;
    const max = typeof laajuus?.maksimi === "number" ? laajuus.maksimi : null;
    return { min, max };
  }

  private static mapRakenneNode(
    node: any,
    lang: Lang,
    viiteById: Map<string, any>,
    osaById: Map<string, any>,
    excludedPartIds: Set<string>,
  ): any {
    if (!node || typeof node !== "object") return null;
    const maybeViiteId = (node as any)?._tutkinnonOsaViite;
    if (maybeViiteId != null) {
      const viite = viiteById.get(maybeViiteId + "");
      const unitId = (viite?._tutkinnonOsa ?? viite?.tutkinnonOsa) + "";
      const unitObj = osaById.get(unitId);
      if (!viite || !unitObj) return null;
      const summary = EperusteetService.mapTutkinnonOsaSummary(unitObj, viite, lang);
      if (summary.koodiArvo != null && excludedPartIds.has(summary.koodiArvo)) return null;
      return { type: "unit", ...summary };
    }
    const { min, max } = EperusteetService.getLaajuusRange(node);
    const name = EperusteetService.tryGetNodeName(node, lang) ?? null;
    const children: any[] = Array.isArray(node?.osat) ? node.osat : [];
    const mappedChildren = children
      .map((c) => EperusteetService.mapRakenneNode(c, lang, viiteById, osaById, excludedPartIds))
      .filter(Boolean);
    if (mappedChildren.length === 0) return null;
    return {
      type: "group",
      nimi: name,
      laajuusMin: min,
      laajuusMax: max,
      osat: mappedChildren,
    };
  }

  /**
   * Palauttaa tutkinnon yksityiskohtaiset tiedot yhdistelemällä perusteen,
   * mahdollisen TOTSU-aineiston ja tutkintokonfiguraation.
   *
   * Funktio muodostaa yhden yhtenäisen näkymän tutkinnosta:
   * - perustiedot ja tutkintonimikkeet
   * - tutkinnon kokonaislaajuus ja laajuusyksikkö
   * - puumainen `rakenne`, jossa solmut ovat joko ryhmiä tai tutkinnon osia
   * - mahdolliset "omat tutkinnon osat" TOTSU-aineistosta lisättynä rakenteeseen
   *
   * Konfiguraation `excludedPartIds`-lista suodatetaan pois ennen lopullisen
   * rakenteen palauttamista. Kehityksessä data luetaan `app/eperusteet`-hakemistosta
   * ja tuotannossa `data/eperusteet`-hakemistosta.
   *
   * @param id Tutkinnon peruste-id, jolla välimuistitettu JSON-tiedosto haetaan
   * @param lang Ensisijainen kieli lokalisoitujen kenttien lukemiseen
   * @returns Tutkinnon yhdistetty kuvaus, jota käytetään mm. haastattelun suunnittelussa
   *          ja raportoinnissa
   * @throws Heittää, jos peruste- tai totsu-tiedostoa ei löydy, JSON on virheellinen tai
   *         pakollinen lokalisoitu kenttä puuttuu
   */
  static async getTutkintoDetails(id: string, lang: Lang): Promise<any> {
    const data = await EperusteetService.readEperusteetFile(id);

    const config = await lataaTutkintoKonfiguraatio();
    const qConfig = config.find((q) => q.id === id);
    const excludedPartIds = new Set<string>(
      Array.isArray(qConfig?.excludedPartIds) ? qConfig.excludedPartIds.map(String) : [],
    );

    const base = EperusteetService.mapTutkinto(data, lang);

    const tutkintonimikkeet = Array.isArray(data?.tutkintonimikkeet)
      ? data.tutkintonimikkeet.map((t: any, i: number) => ({
          id: (t?.tutkintonimikeArvo ?? t?.tutkintonimike?.arvo ?? "") + "",
          nimi: EperusteetService.requireLocale(t?.nimi, lang, `tutkintonimikkeet[${i}].nimi`),
        }))
      : [];

    const suoritustapa = EperusteetService.findSuoritustapaWithRakenne(data);
    const rakenne = suoritustapa?.rakenne ?? null;
    const unit =
      (suoritustapa?.laajuusYksikko as string) ?? (data?.laajuusYksikko as string) ?? null;
    const totalLaajuus = rakenne
      ? EperusteetService.getLaajuusFromMuodostumisSaanto(rakenne)
      : null;

    const viitteetArr: any[] = Array.isArray(data?.tutkinnonOsaViitteet)
      ? data.tutkinnonOsaViitteet
      : Array.isArray(suoritustapa?.tutkinnonOsaViitteet)
        ? suoritustapa.tutkinnonOsaViitteet
        : [];
    const osatArr: any[] = Array.isArray(data?.tutkinnonOsat)
      ? data.tutkinnonOsat
      : Array.isArray(suoritustapa?.tutkinnonOsat)
        ? suoritustapa.tutkinnonOsat
        : [];
    const viiteById = new Map<string, any>();
    for (const v of viitteetArr) {
      if (v == null) continue;
      const key = (v.id != null ? v.id : v?._id) + "";
      if (key) viiteById.set(key, v);
    }
    const osaById = new Map<string, any>();
    for (const u of osatArr) {
      if (u == null) continue;
      const key = (u.id != null ? u.id : u?._id) + "";
      if (key) osaById.set(key, u);
    }

    const rakenneTree = rakenne
      ? EperusteetService.mapRakenneNode(rakenne, lang, viiteById, osaById, excludedPartIds)
      : null;

    if (qConfig?.totsuId && rakenneTree) {
      const totsuData = await EperusteetService.readEperusteetFile(qConfig.totsuId);
      const totsuOsat: any[] = Array.isArray(totsuData?.tutkinnonOsat)
        ? totsuData.tutkinnonOsat
        : [];
      const omaUnits = totsuOsat
        .map((item: any) => EperusteetService.mapOmaTutkinnonOsa(item, lang))
        .filter(
          (u): u is NonNullable<ReturnType<typeof EperusteetService.mapOmaTutkinnonOsa>> =>
            u !== null,
        )
        .filter((u) => u.koodiArvo == null || !excludedPartIds.has(u.koodiArvo));

      if (omaUnits.length > 0) {
        const omaGroupNames: Record<Lang, string> = {
          fi: "Omat tutkinnon osat",
          sv: "Egna examensdelar",
          en: "Custom qualification units",
        };
        const omaTotalLaajuus = omaUnits.reduce((sum, u) => sum + (u.laajuus ?? 0), 0) || null;
        const omaGroup = {
          type: "group",
          nimi: omaGroupNames[lang] ?? omaGroupNames.fi,
          laajuusMin: omaTotalLaajuus,
          laajuusMax: null,
          osat: omaUnits.map((u) => ({ type: "unit", ...u })),
        };
        if (Array.isArray(rakenneTree.osat)) {
          rakenneTree.osat.push(omaGroup);
        }
      }
    }

    return {
      id: base.id,
      nimi: base.nimi,
      tutkintonimikkeet,
      laajuus: totalLaajuus,
      laajuusYksikko: unit,
      rakenne: rakenneTree,
    };
  }
}
