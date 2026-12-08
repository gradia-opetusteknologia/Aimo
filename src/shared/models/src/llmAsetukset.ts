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

import { z } from "zod";

/**
 * LLM (OpenAI) -asetusten tiedonsiirtomalli UIAppin ja ProcessingAppin välillä.
 * Korvaa aiemmat käynnistysaikaiset ympäristömuuttujat
 * (`OPENAI_ENDPOINT`, `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL`, `OPENAI_THINK_MODEL`,
 * `LLM_TIMEOUT_MULTIPLIER`): asetukset tallennetaan ProcessingAppin tietokantaan
 * ja luetaan sieltä LLM-kutsuja muodostettaessa. Env-arvoja käytetään ensimmäisen
 * käynnistyksen siemenenä; `OPENAI_ENDPOINT` myös tuotannossa (Azure Foundry).
 */

/**
 * Sallitut reasoning effort -tasot (OpenAI). `null` (ks. nullable-kentät)
 * tarkoittaa, ettei `reasoning`-parametria lähetetä lainkaan — tämä on tarpeen
 * ei-päättelevillä chat-malleilla.
 */
export const LLM_REASONING_EFFORTS = ["minimal", "low", "medium", "high"] as const;
export const LlmReasoningEffort = z.enum(LLM_REASONING_EFFORTS);
export type LlmReasoningEffort = z.infer<typeof LlmReasoningEffort>;

/** Aikakatkaisukertoimen sallittu vaihteluväli (sama kuin aiempi `LLM_TIMEOUT_MULTIPLIER`). */
export const LLM_TIMEOUT_MULTIPLIER_MIN = 0.7;
export const LLM_TIMEOUT_MULTIPLIER_MAX = 3.0;
export const LLM_TIMEOUT_MULTIPLIER_DEFAULT = 1.0;

/**
 * Kiinteät testipromptit testinapeille. Erilliset chat- ja think-promptit, jotta
 * testi vastaa paremmin sovelluksen todellista käyttöä: chat tuottaa luontevaa
 * suomenkielistä haastatteludialogia, think tekee jäsenneltyä päättelyä (JSON).
 * Nämä EIVÄT ole sovelluksen oikeita prompteja vaan edustavia testitapauksia.
 * Jaettu malli, jotta UI voi näyttää täsmälleen saman promptin kuin palvelin ajaa.
 */
export const LLM_TEST_PROMPT_CHAT = [
  "Olet ammatillisen koulutuksen osaamisen tunnistamisen haastatteluavustaja, joka esittää opiskelijalle kysymyksiä hänen osaamisensa selvittämiseksi.",
  "Konteksti:",
  "- Tutkinto: ravintola- ja catering-alan perustutkinto, osaamisala: kokki.",
  "- Käsiteltävä aihe: asiakaspalvelu ja tilausten vastaanotto.",
  '- Opiskelija kertoi aiemmin: "Olen ollut kaksi kesää töissä ravintolan keittiössä, vastasin salaattipöydästä ja astiahuollosta ja autoin välillä linjastolla lounasruuhkassa."',
  "Tehtävä: Generoi yksi uusi, luonteva ja avoin haastattelukysymys suomeksi, joka syventää ymmärrystä opiskelijan asiakaspalveluosaamisesta ja kannustaa häntä kertomaan konkreettisista tilanteista.",
  "Älä toista aiemmin kysyttyä, äläkä esitä useaa kysymystä kerralla. Palauta vain itse kysymys, enintään kaksi virkettä, ilman johdantoa tai selityksiä.",
].join("\n");

export const LLM_TEST_PROMPT_THINK = [
  "Olet ammatillisen tutkinnon osaamisen tunnistamisen analyysimoottori. Analysoi opiskelijan vastaus suhteessa kysymykseen.",
  'Kysymys: "Kerro, miten varmistat työturvallisuuden käyttäessäsi keittiön koneita ja teräviä työvälineitä."',
  'Opiskelijan vastaus: "No yleensä mä vaan katon ettei oo ketään lähellä ja yritän olla varovainen. Kerran sormi meni vähän, mutta ei mitään vakavaa."',
  "Päättele huolellisesti:",
  "1) Osoittaako vastaus systemaattista työturvallisuusosaamista vai lähinnä arkista varovaisuutta? Perustele lyhyesti.",
  "2) Mitkä konkreettiset työturvallisuuskäytännöt vastauksesta puuttuvat?",
  '3) Päätä tunnistustaso yhdellä arvolla: "osaamista", "jonkin_verran_osaamista" tai "ei_tunnistettu".',
  'Palauta vastaus PELKKÄNÄ JSON-objektina muodossa {"perustelu": string, "puuttuvat": string[], "taso": string}. Älä lisää mitään muuta tekstiä.',
].join("\n");

/** LLM-asetukset luettaessa (ProcessingApp -> UIApp). */
export const LlmAsetukset = z.object({
  endpoint: z.string(),
  apiKey: z.string(),
  chatModel: z.string(),
  chatReasoningEffort: LlmReasoningEffort.nullable(),
  thinkModel: z.string(),
  thinkReasoningEffort: LlmReasoningEffort.nullable(),
  timeoutMultiplier: z.number(),
  /**
   * `true`, kun API-avain on piilotettu ympäristöasetuksella
   * (`OPENAI_HIDE_API_KEY`). Tällöin `apiKey` on aina tyhjä eikä avainta lähetetä
   * selaimelle lainkaan (ei näy muokkaustilassa eikä verkkoliikenteessä).
   */
  apiKeyHidden: z.boolean().optional(),
  /**
   * Vain piilotustilassa relevantti: kertoo onko tietokantaan tallennettu avain
   * olemassa, jotta UI voi erottaa "avain asetettu (piilotettu)" tilasta "ei
   * avainta". Itse avainta ei koskaan paljasteta.
   */
  apiKeySet: z.boolean().optional(),
  /**
   * Vain piilotustilassa: palvelimella laskettu peitetty esikatselu muotoa
   * `xxxx....yyyy` (vain neljä ensimmäistä ja viimeistä merkkiä), jonka UI voi
   * näyttää näkymätilassa. Ei sisällä koko avainta.
   */
  apiKeyMasked: z.string().optional(),
});
export type LlmAsetukset = z.infer<typeof LlmAsetukset>;

/**
 * OpenAI-yhteensopivan base-URL:n polun pitää päättyä `/v1` tai `/v1/`.
 * Tyhjä on sallittu (keskeneräinen tallennus). Azure AI Foundryn kanoninen
 * muoto on `https://{tili}.cognitiveservices.azure.com/openai/v1/`.
 */
const LLM_ENDPOINT_V1_SUFFIX = /\/v1\/?$/;

/** True, jos osoite on tyhjä tai päättyy `/v1` / `/v1/`. */
export function isValidLlmEndpoint(value: string): boolean {
  const s = value.trim();
  if (s === "") return true;
  return LLM_ENDPOINT_V1_SUFFIX.test(s);
}

/**
 * Kanonisoi trailing slashin: `.../v1` → `.../v1/`. Tyhjä pysyy tyhjänä;
 * muotoa, joka ei pääty `/v1`:een, ei muuteta.
 */
export function normalizeLlmEndpoint(value: string): string {
  const s = value.trim();
  if (s.endsWith("/v1")) return `${s}/`;
  return s;
}

/**
 * Bootin backfill: kirjoita env-osoite tietokantaan, kun tallennettu arvo on
 * tyhjä tai ei pääty `/v1` / `/v1/` (vanha Foundry-URL ilman v1-polkua).
 * Kelvollista `/v1`-osoitetta ei ylikirjoiteta.
 */
export function shouldBackfillLlmEndpoint(stored: string): boolean {
  return !isValidLlmEndpoint(stored) || stored.trim() === "";
}

/**
 * LLM-asetusten tallennuspyyntö (UIApp -> ProcessingApp). Sama muoto kuin luku;
 * merkkijonokentät trimmataan ja aikakatkaisukerroin rajataan sallittuun väliin.
 * `endpoint` pitää (jos ei-tyhjä) päättyä `/v1` tai `/v1/`; tallennus normalisoi
 * muotoon `/v1/`.
 */
export const LlmAsetuksetUpdate = z.object({
  endpoint: z
    .string()
    .trim()
    .refine(isValidLlmEndpoint, { message: "endpoint must end with /v1 or /v1/" })
    .transform(normalizeLlmEndpoint),
  apiKey: z.string().trim(),
  chatModel: z.string().trim(),
  chatReasoningEffort: LlmReasoningEffort.nullable(),
  thinkModel: z.string().trim(),
  thinkReasoningEffort: LlmReasoningEffort.nullable(),
  timeoutMultiplier: z.number().min(LLM_TIMEOUT_MULTIPLIER_MIN).max(LLM_TIMEOUT_MULTIPLIER_MAX),
});
export type LlmAsetuksetUpdate = z.infer<typeof LlmAsetuksetUpdate>;

/** Testikohde: `chat`- vai `think`-malli. */
export const LLM_TEST_TARGETS = ["chat", "think"] as const;
export const LlmTestTarget = z.enum(LLM_TEST_TARGETS);
export type LlmTestTarget = z.infer<typeof LlmTestTarget>;

/** Testikohteen mukainen kiinteä promptti. */
export const LLM_TEST_PROMPTS: Record<LlmTestTarget, string> = {
  chat: LLM_TEST_PROMPT_CHAT,
  think: LLM_TEST_PROMPT_THINK,
};

/**
 * Testipyyntö: testattava kohde + lomakkeen (mahdollisesti tallentamattomat)
 * asetukset. Testi ajetaan näillä arvoilla, jotta pääkäyttäjä voi kokeilla
 * muutoksia ennen tallennusta.
 */
export const LlmTestRequest = z.object({
  target: LlmTestTarget,
  config: LlmAsetuksetUpdate,
});
export type LlmTestRequest = z.infer<typeof LlmTestRequest>;

/**
 * Testikutsun tunnetut virhekoodit. UI kääntää nämä; `error` on tekninen
 * varaviesti (esim. SDK:n alkuperäinen teksti tuntemattomille virheille).
 */
export const LLM_TEST_ERROR_CODES = ["missing_api_key"] as const;
export const LlmTestErrorCode = z.enum(LLM_TEST_ERROR_CODES);
export type LlmTestErrorCode = z.infer<typeof LlmTestErrorCode>;

/** Testivastaus: ajettu promptti, vastaus, OpenAI-kutsun kesto (ms) ja käytetty malli. */
export const LlmTestResponse = z.object({
  ok: z.boolean(),
  prompt: z.string(),
  response: z.string(),
  elapsedMs: z.number(),
  model: z.string(),
  error: z.string().optional(),
  errorCode: LlmTestErrorCode.optional(),
});
export type LlmTestResponse = z.infer<typeof LlmTestResponse>;

/**
 * Sisäänrakennetut oletusmallit ja -päättelytasot. Käytetään, kun
 * `OPENAI_*`-ympäristömuuttujia ei ole asetettu (LLM-asetukset hallitaan
 * nykyään tietokannan kautta). Pääkäyttäjä voi muuttaa nämä hallinta-UI:ssa.
 */
export const DEFAULT_LLM_CHAT_MODEL = "gpt-5.4";
export const DEFAULT_LLM_THINK_MODEL = "gpt-5.4";
export const DEFAULT_LLM_CHAT_REASONING_EFFORT: LlmReasoningEffort = "minimal";
export const DEFAULT_LLM_THINK_REASONING_EFFORT: LlmReasoningEffort = "low";

/**
 * Oletusasetukset – paluuarvo kun riviä ei ole DB:ssä ja siemen, kun
 * `OPENAI_*`-envejä ei ole asetettu. Mallit ja päättelytasot ovat järkeviä
 * oletuksia; `endpoint`/`apiKey` jäävät tyhjiksi, koska salaisuuksille ei ole
 * oletusta — pääkäyttäjä täyttää ne hallinta-UI:ssa.
 */
export const DEFAULT_LLM_ASETUKSET: LlmAsetukset = {
  endpoint: "",
  apiKey: "",
  chatModel: DEFAULT_LLM_CHAT_MODEL,
  chatReasoningEffort: DEFAULT_LLM_CHAT_REASONING_EFFORT,
  thinkModel: DEFAULT_LLM_THINK_MODEL,
  thinkReasoningEffort: DEFAULT_LLM_THINK_REASONING_EFFORT,
  timeoutMultiplier: LLM_TIMEOUT_MULTIPLIER_DEFAULT,
};
