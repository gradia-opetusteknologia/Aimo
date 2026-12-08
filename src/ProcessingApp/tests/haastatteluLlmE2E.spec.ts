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

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { logger } from "@ostu/utils";
import { expect, test } from "@playwright/test";
import { runLLMWithRetry } from "../app/langgraph/llm";

const KIELI = "fi";

type Viesti = {
  id: string;
  date: string;
  role: "assistant" | "user";
  aihe: string;
  viesti: string;

  status?: string;
};

const OUTDIR = path.join(process.cwd(), "test-output");

function ensureOutdir() {
  fs.mkdirSync(OUTDIR, { recursive: true });
}

function appendLog(filename: string, text: string) {
  fs.appendFileSync(path.join(OUTDIR, filename), `${text}\n`, { encoding: "utf8", flush: true });
}

function buildLogFilename(mode: ReplyMode): string {
  const iso = new Date().toISOString().replace(/[:]/g, "-");
  return `conversation-${mode}-${iso}.log`;
}

async function initLog(filename: string, mode: ReplyMode) {
  const startedAt = new Date().toISOString();
  const port = String(process.env.PORT || "3000");
  const baseURL = `http://localhost:${port}`;
  const header = [
    "# OSTU LLM E2E Conversation Log",
    `StartedAt: ${startedAt}`,
    `ReplyMode: ${mode}`,
    `Kieli: ${KIELI}`,
    `BaseURL: ${baseURL}`,
    "",
  ].join("\n");

  ensureOutdir();
  fs.writeFileSync(path.join(OUTDIR, filename), `${header}\n`, { encoding: "utf8", flush: true });
}

const ReplyMode = {
  Professional: "professional",
  Unprofessional: "unprofessional",
} as const;
type ReplyMode = (typeof ReplyMode)[keyof typeof ReplyMode];

type BehaviorKind = "normal" | "ask" | "partial";

function pickBehavior(): BehaviorKind {
  const r = Math.random();
  if (r < 0.6) return "normal";
  if (r < 0.8) return "ask";
  return "partial";
}

const NON_EMPTY_RULE =
  " Vastauksen pitää olla asiallinen ja kysymykseen liittyvä. Vastaus ei saa olla tyhjä. Palauta vähintään yksi lause, sana tai merkki.";

function buildPrompt(previousQuestion: string, mode: ReplyMode, behavior: BehaviorKind): string {
  if (mode === ReplyMode.Professional) {
    if (behavior === "normal") {
      return (
        `Vastaa kielellä ${KIELI}. Vastaa suoraan realistisesti ja ammattimaisesti kysymykseen: "${previousQuestion}". Vastaa maksimissaan kolmella virkkeellä ilman rivivaihtoja.` +
        NON_EMPTY_RULE
      );
    } else if (behavior === "ask") {
      return (
        `Vastaa kielellä ${KIELI}. Älä vastaa sisältöön, vaan esitä lyhyt ja tarkentava kysymys aiheesta: "${previousQuestion}". Enintään yksi virke, ilman rivivaihtoja.` +
        NON_EMPTY_RULE
      );
    } else if (behavior === "partial") {
      return (
        `Vastaa kielellä ${KIELI}. Vastaa lyhyesti ja asiallisesti, mutta älä vastaa kaikkeen, jotta avustaja voisi pyytää tarkennusta, kysymykseen: "${previousQuestion}". Enintään 1–2 virkettä, ilman rivivaihtoja.` +
        NON_EMPTY_RULE
      );
    }
  } else if (mode === ReplyMode.Unprofessional) {
    if (behavior === "normal") {
      return (
        `Vastaa kielellä ${KIELI}. Vastaa rennosti ja ripauksella huumoria kysymykseen: "${previousQuestion}". Vastaa maksimissaan kahdella virkkeellä ilman rivivaihtoja.` +
        NON_EMPTY_RULE
      );
    } else if (behavior === "ask") {
      return (
        `Vastaa kielellä ${KIELI}. Älä vastaa sisältöön, vaan kysy rennosti lyhyt tarkentava kysymys aiheesta: "${previousQuestion}". Enintään yksi virke, ilman rivivaihtoja.` +
        NON_EMPTY_RULE
      );
    } else if (behavior === "partial") {
      return (
        `Vastaa kielellä ${KIELI}. Vastaa rennosti hyvin lyhyesti, jätä vastaus hieman kesken, jotta avustaja voi kysyä jatkokysymyksen, kysymykseen: "${previousQuestion}". Enintään yksi virke, ilman rivivaihtoja.` +
        NON_EMPTY_RULE
      );
    }
  }

  return (
    `Vastaa kielellä ${KIELI}. Vastaa suoraan realistisesti ja ammattimaisesti kysymykseen: "${previousQuestion}". Vastaa maksimissaan kolmella virkkeellä ilman rivivaihtoja.` +
    NON_EMPTY_RULE
  );
}

async function craftUserReply(previousQuestion: string, mode: ReplyMode): Promise<string> {
  const behavior = pickBehavior();
  const prompt = buildPrompt(previousQuestion, mode, behavior);
  try {
    const res = await runLLMWithRetry({
      prompt,
      timeoutMs: 10_000,
      responseType: "text",
      model: "chat",
      tag: "llm_spec_craftUserReply",
    });
    const content = typeof res === "string" ? res.trim() : "";
    const answer = content || "djkdjskdjsa skjdsjk sdksd";
    return answer;
  } catch (err) {
    const msg = String((err as any)?.message || "");
    const status = (err as any)?.status;
    const filtered = status === 400 || /content (?:management|filter(?:ed|ing)?|policy)/i.test(msg);
    if (filtered) {
      logger.warn("LLM content filtered in test; using safe fallback reply");

      return "En ymmärrä kysymystä ja voin kertoa tarkemmin jos täsmennät kysymystä.";
    }
    throw err;
  }
}

test.describe("LLM E2E @llm", () => {
  /**
   * Sisäiset reitit vaativat UIApp:n välittämän Entra-identiteetin:
   * säiekohtaiset reitit (`aloitaAihe`, `kayttajanViesti`, `raportti`) hylkäävät
   * pyynnön 401:llä ilman `x-entra-oid`-otsaketta.
   */
  const baseHeaders = {
    "Content-Type": "application/json",
    "x-entra-oid": "00000000-0000-0000-0000-0000000000e2",
    "x-entra-upn": "llm.e2e@example.test",
  } as Record<string, string>;

  /**
   * Haastattelu aloitetaan pääkäyttäjän konfiguroimalla profiililla, joten
   * profiilitunniste luetaan ajonaikaisesti opiskelijan tutkintolistalta.
   * Kovakoodattu peruste-id ei kelpaisi: ePerusteet vanhentaa perusteversiot,
   * ja vanhentuneet suodattuvat listalta, jolloin lista vaihtuu ilman
   * koodimuutosta.
   */
  async function haeProfiiliId(request: any): Promise<string> {
    const r = await request.get("/api/internal/tutkinnot");
    expect(r.ok()).toBeTruthy();
    const tutkinnot = (await r.json()) as { profiilit?: { id: number }[] }[];
    const profiiliId = tutkinnot.flatMap((t) => t.profiilit ?? [])[0]?.id;
    expect(
      profiiliId,
      "Yhtään tutkintoprofiilia ei ole konfiguroitu — lisää tutkinto ja profiili hallinta-UI:ssa ennen LLM-testien ajoa.",
    ).toBeTruthy();
    return String(profiiliId);
  }

  const envMode = String(process.env.REPLY_MODE || "").toLowerCase();
  const runPro =
    envMode === "" || envMode === "both" || envMode === "all" || envMode.startsWith("pro");
  const runUnpro =
    envMode === "" || envMode === "both" || envMode === "all" || envMode.startsWith("unpro");

  async function aloitaHaastattelu(request: any, logFile: string) {
    const profiiliId = await haeProfiiliId(request);
    const payload = {
      kieli: KIELI,
      profiili_id: profiiliId,
      opiskelijaProfiili: {
        opinnot: {
          perusKoulu: { status: "valmistunut", valmistumisvuosi: 2023 },
          koulutukset: [
            {
              tyyppi: "lukio",
              tutkintoTaiPaaine: "",
              valmistui: false,
              valmistumisvuosi: null,
              aloittamisvuosi: 2023,
              lopettamisvuosi: null,
              suorituksenOsuus: "noin_puolet",
            },
          ],
        },
        opinnotUlkomailla: {
          suorittanut: true,
          opinnot: [{ tyyppi: "muu", kuvaus: "Kävin vuoden kokin opintoja Espanjassa" }],
        },
        luvatJaKortit: {
          items: [{ id: "muu", kuvaus: "sipulinkuorintatutkinto" }, { id: "hygieniapassi" }],
        },
        tyokokemus: [
          {
            tehtava: "Myyjä",
            tyonantaja: "Prisma",
            alkuKuukausi: 6,
            alkuVuosi: 2023,
            loppuKuukausi: 8,
            loppuVuosi: 2023,
            tyoaikamuoto: "kokoaikainen",
          },
          {
            tehtava: "Ravintolatyöntekijä",
            tyonantaja: "Ravintola Herkkumaha",
            alkuKuukausi: 6,
            alkuVuosi: 2024,
            loppuKuukausi: 8,
            loppuVuosi: 2024,
            tyoaikamuoto: "osa_aikainen",
          },
        ],
      },
    };

    appendLog(logFile, `---------------- OPISKELIJAPROFIILI ----------------`);
    appendLog(logFile, JSON.stringify(payload.opiskelijaProfiili, null, 2));
    appendLog(logFile, "");

    let tarkistettuProfiili: any = payload.opiskelijaProfiili;
    try {
      const tr = await request.post("/api/internal/tarkistaOpiskelija", {
        headers: baseHeaders,
        data: { tutkinto_id: payload.profiili_id, opiskelijaProfiili: payload.opiskelijaProfiili },
      });
      if (!tr.ok()) {
        const status = tr.status();
        const body = await tr.text().catch(() => "");
        appendLog(logFile, `HTTP_ERROR(tarkista): status=${status} body=${body}`);
      } else {
        tarkistettuProfiili = await tr.json();
        appendLog(logFile, `---------------- TARKISTETTU OPISKELIJAPROFIILI ----------------`);
        appendLog(logFile, JSON.stringify(tarkistettuProfiili, null, 2));
        appendLog(logFile, "");
      }
    } catch (err) {
      appendLog(logFile, `EXCEPTION(tarkista): ${String((err as any)?.message || err)}`);
    }
    payload.opiskelijaProfiili = tarkistettuProfiili;
    const r = await request.post("/api/internal/aloitaHaastattelu", {
      headers: baseHeaders,
      data: payload,
    });
    if (!r.ok()) {
      const status = r.status();
      const body = await r.text().catch(() => "");
      appendLog(logFile, `HTTP_ERROR(start): status=${status} body=${body}`);
    }
    expect(r.ok()).toBeTruthy();
    const json = await r.json();

    expect(json.thread_id).toBeTruthy();
    expect(typeof json.luotu).toBe("boolean");
    expect(Array.isArray(json.aiheet)).toBeTruthy();
    return json as { thread_id: string; luotu: boolean; aiheet: any[] };
  }

  async function startTopic(
    request: any,
    threadId: string,
    logFile: string,
  ): Promise<{ viestit: Viesti[] }> {
    const r = await request.post("/api/internal/aloitaAihe", {
      headers: { ...baseHeaders, "X-Thread-Id": threadId },
      data: {},
    });
    if (!r.ok()) {
      const status = r.status();
      const body = await r.text().catch(() => "");
      appendLog(logFile, `HTTP_ERROR(startTopic): status=${status} body=${body}`);
    }
    expect(r.ok()).toBeTruthy();
    const json = await r.json();
    const msgs: Viesti[] = json.viestit || [];
    return { viestit: msgs };
  }

  async function replyOnce(
    request: any,
    threadId: string,
    userText: string,
    logFile: string,
  ): Promise<{
    viestit: Viesti[];
    analyysi?: { intentio: string; analyysi: string; aihe?: string; seuraavaToiminto?: string };
  }> {
    const r = await request.post("/api/internal/kayttajanViesti", {
      headers: { ...baseHeaders, "X-Thread-Id": threadId },
      data: { viesti: userText },
    });
    if (!r.ok()) {
      const status = r.status();
      const body = await r.text().catch(() => "");
      appendLog(logFile, `HTTP_ERROR(reply): status=${status} body=${body}`);
    }
    expect(r.ok()).toBeTruthy();
    const json = await r.json();
    appendLog(logFile, `USER: ${userText}`);
    const msgs: Viesti[] = json.viestit || [];
    const analyysi = json.vastauksenAnalyysi
      ? {
          intentio: String(json.vastauksenAnalyysi.intentio || ""),
          analyysi: String(json.vastauksenAnalyysi.analyysi || ""),
          aihe: json.vastauksenAnalyysi.aihe ? String(json.vastauksenAnalyysi.aihe) : undefined,
          seuraavaToiminto: json.vastauksenAnalyysi.seuraavaToiminto
            ? String(json.vastauksenAnalyysi.seuraavaToiminto)
            : undefined,
        }
      : undefined;
    return { viestit: msgs as Viesti[], analyysi };
  }

  function logAssistantWithCounter(
    logFile: string,
    status: string,
    aihe: string,
    viesti: string,
    questionCount: number,
    startedNewTopic: boolean,
  ) {
    if (startedNewTopic) {
      appendLog(logFile, `---------------- NEW TOPIC: ${aihe || "(untitled)"} ----------------`);
    }
    appendLog(logFile, "");
    appendLog(logFile, `ASSISTANT [${status}] (${aihe || ""}) [Q=${questionCount}]: ${viesti}`);
  }

  async function requestReport(request: any, threadId: string, logFile: string) {
    appendLog(logFile, "");
    appendLog(logFile, `---------------- REPORT ----------------`);
    const r = await request.post("/api/internal/raportti", {
      headers: { ...baseHeaders, "X-Thread-Id": threadId },
      data: {},
    });
    if (!r.ok()) {
      const status = r.status();
      const body = await r.text().catch(() => "");
      appendLog(logFile, `HTTP_ERROR(report): status=${status} body=${body}`);
    }
    expect(r.ok()).toBeTruthy();
    const json = await r.json();

    appendLog(logFile, JSON.stringify(json, null, 2));
    expect(json.raportti).toBeTruthy();
    return json.raportti;
  }

  async function runConversation(request: any, mode: ReplyMode) {
    const logFile = buildLogFilename(mode);
    await initLog(logFile, mode);
    const start = await aloitaHaastattelu(request, logFile);
    appendLog(logFile, `START: ${JSON.stringify(start, null, 2)}`);
    const threadId = start.thread_id;

    const first = await startTopic(request, threadId, logFile);
    const firstMsg = first.viestit[first.viestit.length - 1];

    let lastQuestion = firstMsg?.viesti || "";
    let lastStatus = firstMsg?.status || "";
    let reachedEnd = lastStatus === "loppu";
    let newQuestionCount = 0;

    if (lastStatus === "uusi_aihe") {
      newQuestionCount = 1;
    }
    logAssistantWithCounter(
      logFile,
      lastStatus || "",
      firstMsg?.aihe || "",
      lastQuestion,
      newQuestionCount,
      lastStatus === "uusi_aihe",
    );

    for (let i = 0; i < 150; i++) {
      if (lastStatus === "loppu") {
        reachedEnd = true;
        break;
      }
      const user = await craftUserReply(lastQuestion, mode);

      await new Promise((resolve) => setTimeout(resolve, 100));
      const { viestit: replies, analyysi } = await replyOnce(request, threadId, user, logFile);

      const startedNewTopicInReply = replies.some((m) => m.status === "uusi_aihe");

      if (startedNewTopicInReply) {
        newQuestionCount = 1;
      }
      if (analyysi) {
        appendLog(
          logFile,
          `ANALYSIS: intentio=${analyysi.intentio}${analyysi.seuraavaToiminto ? ` next=${analyysi.seuraavaToiminto}` : ""}${analyysi.aihe ? ` aihe=${analyysi.aihe}` : ""}`,
        );
        appendLog(logFile, `ANALYSIS_TEXT: ${analyysi.analyysi}`);

        if (analyysi.seuraavaToiminto === "esita_uusi" && !startedNewTopicInReply) {
          newQuestionCount += 1;
        }
      }

      const last = replies[replies.length - 1];

      logAssistantWithCounter(
        logFile,
        String(last?.status || lastStatus),
        String(last?.aihe || ""),
        String(last?.viesti || lastQuestion),
        newQuestionCount,
        startedNewTopicInReply,
      );
      lastQuestion = last?.viesti || lastQuestion;
      lastStatus = last?.status || lastStatus;
      if (lastStatus === "loppu") {
        appendLog(logFile, "");
        appendLog(logFile, `---------------- END ----------------`);
        reachedEnd = true;
        break;
      }

      if (analyysi?.seuraavaToiminto === "seuraava_aihe") {
        const next = await startTopic(request, threadId, logFile);
        const nextMsg = next.viestit[next.viestit.length - 1];
        if (!nextMsg) {
          appendLog(logFile, "NO_MESSAGE_FROM_STARTTOPIC");
          break;
        }
        const nextStatus = nextMsg.status || "";
        const nextTopic = nextMsg.aihe || "";

        if (nextStatus === "uusi_aihe") {
          newQuestionCount = 1;
        }

        logAssistantWithCounter(
          logFile,
          nextStatus,
          nextTopic,
          nextMsg.viesti || "",
          newQuestionCount,
          nextStatus === "uusi_aihe",
        );

        lastQuestion = nextMsg.viesti || lastQuestion;
        lastStatus = nextStatus;

        if (lastStatus === "loppu") {
          appendLog(logFile, "");
          appendLog(logFile, `---------------- END ----------------`);
          reachedEnd = true;
          break;
        }
      }
    }

    expect(reachedEnd).toBeTruthy();

    const report = await requestReport(request, threadId, logFile);
    if (typeof report === "string") {
      expect(report.length).toBeGreaterThan(0);
    } else {
      expect(report).toBeTruthy();
      expect(typeof report).toBe("object");
    }
    appendLog(logFile, "");
    appendLog(logFile, "End of test run");
  }

  if (runPro && !runUnpro) {
    test("Professional path reaches end and generates report", async ({ request }) => {
      test.setTimeout(30 * 60 * 1000);
      await runConversation(request, ReplyMode.Professional);
    });
  } else if (runUnpro && !runPro) {
    test("Unprofessional path still navigates and generates report", async ({ request }) => {
      test.setTimeout(30 * 60 * 1000);
      await runConversation(request, ReplyMode.Unprofessional);
    });
  } else {
    test("Professional path reaches end and generates report", async ({ request }) => {
      test.setTimeout(30 * 60 * 1000);
      await runConversation(request, ReplyMode.Professional);
    });
    test("Unprofessional path still navigates and generates report", async ({ request }) => {
      test.setTimeout(30 * 60 * 1000);
      await runConversation(request, ReplyMode.Unprofessional);
    });
  }
});
