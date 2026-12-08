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
 * Kartoittaa, miten ePerusteet kytkee tutkintonimikkeet osaamisaloihin kaikissa
 * voimassa olevissa ja tulevissa ammatillisissa perusteissa (PT, AT, EAT).
 * Kulkee saman ketjun kuin tutkinnon lisäys (haku, karsinta, kytkentä), joten
 * raportti kertoo, missä tutkinnoissa pääkäyttäjä joutuu karsimaan monistettuja
 * nimikkeitä käsin, ja paljastaa rakenteet, joita kytkentä ei vielä tunne.
 *
 * Hakee dataa ePerusteetista eikä siksi kuulu yksikkötesteihin.
 *
 *   bun run kartoita:nimikkeet [raportti.md]
 */

import { writeFile } from "node:fs/promises";
import type { Koulutustyyppi } from "@ostu/models";
import { haePerusteRaw, haeTutkintoKatalogi } from "../app/services/eperusteetHakuService";
import {
  deriveNimikeOsaamisalaFromRakenne,
  findSuoritustapaWithRakenne,
  mapTutkintonimikkeetWithOsaamisala,
  parseOsaamisalat,
} from "../app/services/eperusteetService";
import { trimPerusteData } from "../app/services/eperusteetTrim";
import { isRecord } from "../app/services/eperusteetTyypit";

const TYYPIT: Koulutustyyppi[] = ["perustutkinto", "ammattitutkinto", "erikoisammattitutkinto"];
const SIVUKOKO = 100;
const RINNAKKAISUUS = 4;

type Luokka =
  | "kaikki kytketty"
  | "osittain kytketty"
  | "ei kytköstä"
  | "yksi osaamisala"
  | "ei osaamisaloja"
  | "ei nimikkeitä"
  | "virhe";

const LUOKAT: Luokka[] = [
  "kaikki kytketty",
  "osittain kytketty",
  "ei kytköstä",
  "yksi osaamisala",
  "ei osaamisaloja",
  "ei nimikkeitä",
  "virhe",
];

/** Luokat, joissa wizard monistaa nimikkeitä ja pääkäyttäjä joutuu karsimaan. */
const KARSITTAVAT: Luokka[] = ["osittain kytketty", "ei kytköstä"];

interface Peruste {
  id: string;
  nimi: string;
  diaarinumero: string;
}

interface Tulos extends Peruste {
  luokka: Luokka;
  osaamisaloja: number;
  koodistosta: number;
  rakenteesta: number;
  kytkemattomat: string[];
  /** Kytkemättömät nimikkeet, joiden nimi esiintyy rakennepuun juuren kuvauksessa. */
  kuvauksessa: string[];
  virhe?: string;
}

function normalisoi(s: string): string {
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function haeKatalogi(): Promise<Peruste[]> {
  const out: Peruste[] = [];
  for (let sivu = 0; sivu < 100; sivu++) {
    const res = await haeTutkintoKatalogi({ sivu, sivukoko: SIVUKOKO, tyypit: TYYPIT }, new Set());
    for (const i of res.items) {
      out.push({ id: i.id, nimi: i.nimi?.fi ?? i.id, diaarinumero: i.diaarinumero ?? "" });
    }
    // ePerusteet rajaa sivukoon itse (50), joten sivutus lasketaan palautetulla koolla.
    const haettu = (sivu + 1) * (res.sivukoko || SIVUKOKO);
    if (res.items.length === 0 || haettu >= res.kokonaismaara) break;
  }
  return out;
}

async function kartoita(p: Peruste): Promise<Tulos> {
  const pohja: Tulos = {
    ...p,
    luokka: "virhe",
    osaamisaloja: 0,
    koodistosta: 0,
    rakenteesta: 0,
    kytkemattomat: [],
    kuvauksessa: [],
  };
  try {
    const raw = await haePerusteRaw(p.id);
    const data = trimPerusteData(raw);
    const osaamisalat = parseOsaamisalat(data);
    const tutkintonimikkeet = isRecord(data) ? data.tutkintonimikkeet : undefined;
    const lahde: Array<{ osaamisalaArvo?: unknown; tutkintonimikeArvo?: unknown }> = Array.isArray(
      tutkintonimikkeet,
    )
      ? tutkintonimikkeet
      : [];
    const nimikkeet = mapTutkintonimikkeetWithOsaamisala(data);
    const johdetut = deriveNimikeOsaamisalaFromRakenne(data);

    const arvot = new Set(nimikkeet.map((n) => n.tutkintonimikeArvo));
    const koodistosta = new Set(
      lahde
        .filter((t) => t?.osaamisalaArvo != null && t.osaamisalaArvo !== "")
        .map((t) => String(t.tutkintonimikeArvo)),
    );
    const kytkemattomat = nimikkeet
      .filter((n) => n.osaamisalaKoodi == null)
      .map((n) => n.nimi.fi ?? n.tutkintonimikeArvo);

    const juurenKuvausObj = findSuoritustapaWithRakenne(raw)?.rakenne?.kuvaus;
    const juurenKuvaus = isRecord(juurenKuvausObj) ? juurenKuvausObj.fi : undefined;
    const kuvaus = typeof juurenKuvaus === "string" ? normalisoi(juurenKuvaus) : "";
    const kuvauksessa = kuvaus ? kytkemattomat.filter((n) => kuvaus.includes(normalisoi(n))) : [];

    let luokka: Luokka;
    if (arvot.size === 0) luokka = "ei nimikkeitä";
    else if (osaamisalat.length === 0) luokka = "ei osaamisaloja";
    else if (osaamisalat.length === 1) luokka = "yksi osaamisala";
    else if (kytkemattomat.length === 0) luokka = "kaikki kytketty";
    else if (kytkemattomat.length < arvot.size) luokka = "osittain kytketty";
    else luokka = "ei kytköstä";

    return {
      ...pohja,
      luokka,
      osaamisaloja: osaamisalat.length,
      koodistosta: koodistosta.size,
      rakenteesta: [...johdetut.keys()].filter((a) => !koodistosta.has(a)).length,
      kytkemattomat,
      kuvauksessa,
    };
  } catch (e) {
    return { ...pohja, virhe: (e as Error)?.message ?? String(e) };
  }
}

async function ajaRinnakkain<T, R>(syote: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(syote.length);
  let seuraava = 0;
  let valmiit = 0;
  const tyolaiset = Array.from({ length: n }, async () => {
    while (seuraava < syote.length) {
      const i = seuraava++;
      out[i] = await f(syote[i]);
      valmiit++;
      if (valmiit % 25 === 0) process.stderr.write(`  ${valmiit}/${syote.length}\n`);
    }
  });
  await Promise.all(tyolaiset);
  return out;
}

function solu(s: string): string {
  return s.replace(/\|/g, "\\|");
}

function raportti(tulokset: Tulos[]): string {
  const pvm = new Date().toISOString().slice(0, 10);
  const rivit: string[] = [
    `# Tutkintonimikkeiden osaamisalakytkökset ePerusteissa (${pvm})`,
    "",
    `Kartoitettu ${tulokset.length} voimassa olevaa tai tulevaa ammatillista perustetta.`,
    "",
    "| Luokka | Perusteita |",
    "| --- | --- |",
  ];
  for (const l of LUOKAT) {
    const n = tulokset.filter((t) => t.luokka === l).length;
    if (n > 0) rivit.push(`| ${l} | ${n} |`);
  }

  const karsittavat = tulokset
    .filter((t) => KARSITTAVAT.includes(t.luokka))
    .sort((a, b) => a.nimi.localeCompare(b.nimi, "fi"));
  rivit.push(
    "",
    "## Tutkinnot, joissa nimikkeet on karsittava käsin",
    "",
    "Kytkemättömät nimikkeet näkyvät profiilin luonnissa useamman osaamisalan alla.",
    "Sarake *Kuvauksessa* kertoo, montako niistä mainitaan tutkinnon rakenteen",
    "kuvaustekstissä (kytkös olisi luettavissa vain tekstistä).",
    "",
    "| Tutkinto | Diaarinumero | Luokka | Osaamisaloja | Kytkemättömät nimikkeet | Kuvauksessa |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  for (const t of karsittavat) {
    const nimikkeet = solu(t.kytkemattomat.join(", "));
    rivit.push(
      `| ${solu(t.nimi)} | ${t.diaarinumero} | ${t.luokka} | ${t.osaamisaloja} | ${nimikkeet} | ${t.kuvauksessa.length}/${t.kytkemattomat.length} |`,
    );
  }

  const kytketyt = tulokset.filter((t) => t.luokka === "kaikki kytketty");
  if (kytketyt.length > 0) {
    const vainKoodisto = kytketyt.filter((t) => t.rakenteesta === 0).length;
    const vainRakenne = kytketyt.filter((t) => t.koodistosta === 0).length;
    rivit.push(
      "",
      "## Kytkennän lähde kokonaan kytketyissä",
      "",
      "| Lähde | Perusteita |",
      "| --- | --- |",
      `| vain nimikkeen tiedot (koodisto) | ${vainKoodisto} |`,
      `| vain rakennepuu | ${vainRakenne} |`,
      `| molemmat | ${kytketyt.length - vainKoodisto - vainRakenne} |`,
    );
  }

  const virheet = tulokset.filter((t) => t.luokka === "virhe");
  if (virheet.length > 0) {
    rivit.push("", "## Hakuvirheet", "");
    for (const t of virheet) rivit.push(`- ${t.nimi} (${t.id}): ${t.virhe}`);
  }
  return `${rivit.join("\n")}\n`;
}

const katalogi = await haeKatalogi();
process.stderr.write(`Kartoitetaan ${katalogi.length} perustetta...\n`);
const tulokset = await ajaRinnakkain(katalogi, RINNAKKAISUUS, kartoita);
const md = raportti(tulokset);
const tiedosto = process.argv[2];
if (tiedosto) {
  await writeFile(tiedosto, md, "utf-8");
  process.stderr.write(`Raportti kirjoitettu: ${tiedosto}\n`);
} else {
  process.stdout.write(md);
}
