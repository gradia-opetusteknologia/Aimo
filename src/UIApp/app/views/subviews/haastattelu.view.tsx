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

import { keyframes } from "@emotion/react";
import ReplayIcon from "@mui/icons-material/Replay";
import SendIcon from "@mui/icons-material/Send";
import {
  Box,
  Button,
  Container,
  Stack,
  TextField,
  type Theme,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  type AloitaHaastatteluResponse,
  type HaastatteluJatkoResponse,
  type Kieli,
  MAX_VIESTI_PITUUS,
  type OpiskelijaProfiiliInput,
  type VastaaKysymykseenRequest,
  type VastaaKysymykseenResponse,
  type VastauksenAnalyysi,
  type Viesti,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { Fragment, memo, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { invokeServerFn } from "~/api/fetchUtils";
import {
  aloitaAiheFn,
  aloitaHaastatteluFn,
  generoiVastausFn,
  haastatteluHistoriaFn,
  kayttajanViestiFn,
} from "~/api/serverFns/haastattelu";
import ErrorState from "~/components/ErrorState";
import type { TallennuksenTila } from "~/components/feedback/tallennuksen.tila";
import { ThemedCircularProgress } from "~/components/ThemedCircularProgress";
import { type OstuChatBubbleStyles, PIN_THRESHOLD_QUERY } from "~/theme/createAppTheme";
import type { ViewProps } from "~/types/view.props";
import { useFeatureFlags } from "~/utils/featureFlags";
import { sanitizeUserInput } from "~/utils/inputSanitization";

const chatBubbleSxFn = (role: Viesti["role"]) => (theme: Theme) => {
  const chatTokens: Partial<OstuChatBubbleStyles> = theme?.ostu?.chatBubble ?? {};
  const base = chatTokens.base ?? {};
  const roleStyles = role === "user" ? (chatTokens.user ?? {}) : (chatTokens.assistant ?? {});
  return { ...base, ...roleStyles };
};
const ASSISTANT_MSG_SX = {
  wordBreak: "break-word",
  overflowWrap: "anywhere",
  "& b, & strong": { fontWeight: 600 },
  "& p": { marginBlockStart: "0.7em", marginBlockEnd: "0.7em" },
  "& p:first-of-type": { marginBlockStart: 0 },
  "& p:last-of-type": { marginBlockEnd: 0 },
  "& ul, & ol": {
    marginBlockStart: "0.7em",
    marginBlockEnd: "0.7em",
    paddingInlineStart: "1.25rem",
    "& li": { marginBlockStart: "0.15em", marginBlockEnd: "0.15em" },
    "& li:first-of-type": { marginBlockStart: "0.7em" },
    "& li:last-of-type": { marginBlockEnd: "0.7em" },
  },
  "& ul:first-of-type, & ol:first-of-type": { marginBlockStart: 0 },
  "& ul:last-of-type, & ol:last-of-type": { marginBlockEnd: 0 },
} as const;
const USER_MSG_SX = { wordBreak: "break-word", overflowWrap: "anywhere" } as const;
const getScrollEl = () =>
  (document.getElementById("app-scroll") ??
    document.getElementById("app-content")) as HTMLElement | null;
const ChatBubble = memo(
  function ChatBubble({
    role,
    message,
    ariaLabel,
  }: {
    role: Viesti["role"];
    message: string;
    ariaLabel: string;
  }) {
    return (
      <Box component="article" aria-label={ariaLabel} tabIndex={-1} sx={chatBubbleSxFn(role)}>
        {role === "assistant" ? (
          <Typography
            variant="body"
            sx={ASSISTANT_MSG_SX}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: palvelimella sanitoitu (sanitizeViestit) tai omaa i18n-tekstiä
            dangerouslySetInnerHTML={{ __html: message }}
          />
        ) : (
          <Typography variant="body" sx={USER_MSG_SX}>
            {message}
          </Typography>
        )}
      </Box>
    );
  },
  (prev, next) => prev.role === next.role && prev.message === next.message,
);
interface HaastatteluViewProps extends Partial<ViewProps> {
  /**
   * Valittu profiili (surrogaattitunniste) tutkinnon alla. Ratkaisee
   * käytettävän konfiguraation ja välitetään haastattelun aloituksessa
   * (`profiili_id`). Ilman profiilia haastattelua ei voi aloittaa.
   */
  profiiliId: number | null;
  /**
   * Opiskelijan valitseman osaamisalan koodiarvo, tai `null`/`undefined` kun
   * osaamisalaa ei ole valittu tai tutkinnolla ei ole osaamisaloja.
   * Välitetään haastattelun aloituksessa, jotta osaamisala kulkee
   * suunnitelma-, kysymys- ja raporttinoodeille ja näkyy raportissa.
   */
  osaamisalaKoodi?: string | null;
  /**
   * Opiskelijan valitseman tutkintonimikkeen koodiarvo, tai `null`/
   * `undefined` kun nimikettä ei ole valittu. Välitetään haastattelun
   * aloituksessa raporttiin näytettäväksi; sisältösuodatus tapahtuu
   * `osaamisalaKoodi`-kentän kautta (nimike vain ajaa osaamisalavalinnan).
   */
  tutkintonimikeKoodi?: string | null;
  opiskelijaProfiili: OpiskelijaProfiiliInput;
  /**
   * Istuntoon lukittu kyselyn kieli. LLM tuottaa kysymykset ja raportin tällä
   * kielellä, eikä käyttöliittymän kielen vaihto kesken haastattelua muuta
   * sitä.
   */
  kieli: Kieli;
  threadId: string | null;
  /**
   * Keskeneräisen haastattelun jatkaminen. Kun `true`, näkymä ei
   * aloita uutta haastattelua vaan palauttaa aiemman keskustelun pysyvästä
   * LangGraph-checkpointista ja jatkaa samasta säikeestä (`threadId`).
   */
  resume?: boolean;
  onProgressStepChange?: (idx: number) => void;
  onProgressVisibilityChange?: (visible: boolean) => void;
  onProgressCompletedChange?: (done: boolean) => void;
  onTopicsChange?: (topics: string[]) => void;
  onThreadIdChange?: (threadId: string) => void;
  /**
   * Yläpalkin tallennusilmaisimen tila.
   *
   * Haastattelu tallentuu LangGraph-checkpointiin palvelinpuolella eikä käytä
   * esitietolomakkeen autotallennusta, mutta opiskelijalle ero ei ole
   * merkityksellinen: sama kuittaus jokaisen vastauksen jälkeen kertoo, että
   * keskustelu on tallessa.
   */
  onTallennuksenTila?: (tila: TallennuksenTila) => void;
}
export default function HaastatteluView({
  profiiliId,
  osaamisalaKoodi,
  tutkintonimikeKoodi,
  opiskelijaProfiili,
  kieli,
  threadId,
  resume = false,
  onValidityChange,
  onProgressStepChange,
  onProgressVisibilityChange,
  onProgressCompletedChange,
  onTopicsChange,
  onThreadIdChange,
  onTallennuksenTila,
}: HaastatteluViewProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isHandheld = useMediaQuery(theme.breakpoints.down("desktop"));
  const belowPinThreshold = useMediaQuery(PIN_THRESHOLD_QUERY);
  const { showAnswerAnalysis, showReplySuggestions } = useFeatureFlags();
  const SHOW_ANSWER_ANALYSIS = showAnswerAnalysis;
  const SHOW_REPLY_SUGGESTIONS = showReplySuggestions;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [initialLoading, setInitialLoading] = useState(false);
  const [initialData, setInitialData] = useState<AloitaHaastatteluResponse | null>(null);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [topicTransitionError, setTopicTransitionError] = useState<boolean>(false);
  const [suggestionError, setSuggestionError] = useState<boolean>(false);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatEnded, setChatEnded] = useState(false);
  const [messages, setMessages] = useState<Viesti[]>([]);
  const [analysisByMessageId, setAnalysisByMessageId] = useState<
    Record<string, VastauksenAnalyysi>
  >({});
  const [failedMessageIds, setFailedMessageIds] = useState<Record<string, boolean>>({});
  const [retryingMessageIds, setRetryingMessageIds] = useState<Record<string, boolean>>({});
  const pendingAnalysisTargetId = useRef<string | null>(null);
  const lastNextActionRef = useRef<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [initialAnnouncement, setInitialAnnouncement] = useState("");
  const prevMessageCountRef = useRef(0);
  const lastNewTopicCountRef = useRef<number>(0);
  const prevComposerHeightRef = useRef<number>(0);
  const [composerHeight, setComposerHeight] = useState<number>(0);
  const isAtBottomRef = useRef<boolean>(false);
  const shouldAutoScrollRef = useRef<boolean>(false);
  const userHasSentMessageRef = useRef<boolean>(false);
  const pendingResumeScrollRef = useRef<boolean>(false);
  const [chatActivated, setChatActivated] = useState<boolean>(false);
  const [composerBusy, setComposerBusy] = useState<boolean>(false);
  useEffect(() => {
    if (messages.length > prevMessageCountRef.current) {
      const isFirstBatch = prevMessageCountRef.current === 0;
      const newMessages = messages.slice(prevMessageCountRef.current);
      const assistantMessages = newMessages.filter(
        (m) => m.role === "assistant" && typeof m.viesti === "string" && m.viesti.trim(),
      );
      if (assistantMessages.length > 0) {
        const text = assistantMessages
          .map((m) => m.viesti.replace(/<[^>]*>/g, "").trim())
          .join(". ");
        if (isFirstBatch) {
          setInitialAnnouncement(text);
        } else {
          setLiveAnnouncement(text);
        }
      }
    }
    prevMessageCountRef.current = messages.length;
  }, [messages]);
  const subtlePulse = keyframes`
        0% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.01); opacity: 0.95; }
        100% { transform: scale(1); opacity: 1; }
    `;
  const typingBounce = keyframes`
        0%, 60%, 100% { transform: translateY(0); }
        30% { transform: translateY(-0.20em); }
    `;
  const haeViestinAriaLabel = (msg: Viesti): string => {
    const sender = msg.role === "assistant" ? t("haastattelu.botName") : t("haastattelu.you");
    const plain = msg.viesti.replace(/<[^>]*>/g, "").trim();
    const preview = plain.length > 80 ? `${plain.substring(0, 80)}…` : plain;
    return `${sender}: ${preview}`;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: riippuvuudet ovat laukaisijoita – skrollataan loppuun sisällön muuttuessa
  useEffect(() => {
    if (!userHasSentMessageRef.current) return;
    const scroller = getScrollEl();
    if (!scroller) return;
    const id = window.requestAnimationFrame(() => {
      if (shouldAutoScrollRef.current || isAtBottomRef.current) {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
        if (!chatLoading) {
          shouldAutoScrollRef.current = false;
        }
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [messages, chatLoading, analysisByMessageId, topicTransitionError, suggestionError]);
  // Keskeneräistä/päättynyttä haastattelua jatkettaessa (resume) keskustelussa on
  // jo historiaa, mutta käyttäjä ei ole tässä istunnossa lähettänyt viestiä, joten
  // userHasSentMessageRef:llä portitettu auto-skrollaus ei muuten veisi näkymää
  // keskustelun loppuun (bugi: jää keskustelun alkuun, esim. "Luo raportti"
  // -kehotuksen sijaan). Skrollataan kerran heti loppuun, kun palautettu sisältö
  // on renderöity, ja jätetään auto-skrollaus päälle mahdollisille jatkoviesteille.
  useEffect(() => {
    if (!pendingResumeScrollRef.current) return;
    if (initialLoading || !initialData || messages.length === 0) return;
    const scroller = getScrollEl();
    if (!scroller) return;
    pendingResumeScrollRef.current = false;
    userHasSentMessageRef.current = true;
    isAtBottomRef.current = true;
    shouldAutoScrollRef.current = true;
    const jumpToBottom = () => {
      scroller.scrollTop = scroller.scrollHeight;
    };
    // Kaksi peräkkäistä framea: ensimmäinen odottaa layoutin (mm. composer ja
    // ehdotuspainikkeet) asettumisen, toinen varmistaa lopullisen korkeuden.
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      jumpToBottom();
      raf2 = window.requestAnimationFrame(jumpToBottom);
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [initialLoading, initialData, messages]);
  useEffect(() => {
    const scroller = getScrollEl();
    if (!scroller) return;
    const handleScroll = () => {
      if (!userHasSentMessageRef.current) return;
      const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      const nearBottom = distanceFromBottom < 160;
      isAtBottomRef.current = nearBottom;
      shouldAutoScrollRef.current = nearBottom;
    };
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", handleScroll);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: riippuvuudet ovat laukaisijoita – composer renderöityy vasta latauksen jälkeen
  useEffect(() => {
    if (!composerRef.current) return;
    const updateHeight = () =>
      setComposerHeight(composerRef.current ? composerRef.current.offsetHeight : 0);
    updateHeight();
    let raf = 0;
    const ro = new ResizeObserver(() => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(updateHeight);
    });
    ro.observe(composerRef.current);
    const scroller = getScrollEl();
    const maintainBottom = () => {
      if (
        scroller &&
        userHasSentMessageRef.current &&
        (isAtBottomRef.current || shouldAutoScrollRef.current)
      ) {
        scroller.scrollTop = scroller.scrollHeight;
      }
    };
    if (scroller) {
      const scrollRo = new ResizeObserver(maintainBottom);
      scrollRo.observe(scroller);
      window.addEventListener("resize", maintainBottom);
      return () => {
        if (raf) cancelAnimationFrame(raf);
        ro.disconnect();
        scrollRo.disconnect();
        window.removeEventListener("resize", maintainBottom);
      };
    }
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [initialLoading, initialData]);
  useEffect(() => {
    const prev = prevComposerHeightRef.current;
    if (prev === 0) {
      prevComposerHeightRef.current = composerHeight;
      return;
    }
    const delta = composerHeight - prev;
    prevComposerHeightRef.current = composerHeight;
    if (delta <= 0) return;
    const scroller = getScrollEl();
    if (
      scroller &&
      userHasSentMessageRef.current &&
      (isAtBottomRef.current || shouldAutoScrollRef.current)
    ) {
      scroller.scrollTop += delta;
    }
  }, [composerHeight]);
  const isStartingRef = useRef(false);
  async function aloitaHaastattelu() {
    if (!profiiliId) return;
    onValidityChange?.(false);
    setInitialError(null);
    setInitialLoading(true);
    onProgressVisibilityChange?.(false);
    try {
      const res = await invokeServerFn(aloitaHaastatteluFn, {
        data: JSON.stringify({
          // Istuntoon lukittu kieli, ei käyttöliittymän kieli.
          kieli,
          profiili_id: profiiliId,
          ...(osaamisalaKoodi ? { osaamisala_koodi: osaamisalaKoodi } : {}),
          ...(tutkintonimikeKoodi ? { tutkintonimike_koodi: tutkintonimikeKoodi } : {}),
          opiskelijaProfiili,
        }),
      });
      if (!res.ok) throw new Error("Haastattelun aloitus epäonnistui");
      const data: AloitaHaastatteluResponse = await res.json();
      setInitialData(data);
      const newThreadId = typeof data?.thread_id === "string" ? data.thread_id.trim() : "";
      if (newThreadId) {
        onThreadIdChange?.(newThreadId);
      } else {
        logger.error("aloitaHaastattelu: thread_id puuttuu vastauksessa");
      }
      const allTopics = Array.isArray(data?.aiheet)
        ? data.aiheet.map((t) => String((t?.nimi ?? "").trim())).filter(Boolean)
        : [];
      if (allTopics.length === 0) {
        setInitialError("topic_error");
        onTopicsChange?.([]);
      } else {
        onTopicsChange?.(allTopics);
      }
      setMessages((prev) => {
        if (prev.length > 0) return prev;
        const now = () => new Date().toString();
        const base = Date.now();
        return [
          {
            id: `ui-${base}-1`,
            date: now(),
            role: "assistant",
            aihe: "",
            viesti: t("haastattelu.intro.bubble1"),
          },
          {
            id: `ui-${base}-2`,
            date: now(),
            role: "assistant",
            aihe: "",
            viesti: t("haastattelu.intro.bubble2"),
          },
        ];
      });
    } catch (error) {
      logger.error("Virhe haettaessa haastattelutietoja:", error);
      setInitialError(error instanceof Error ? error.message : "error");
    } finally {
      setInitialLoading(false);
      onProgressVisibilityChange?.(true);
    }
  }
  /**
   * Jatka keskeneräistä haastattelua: hae aiempi keskustelu
   * pysyvästä checkpointista ja palauta näkymä jatkamaan samasta säikeestä.
   * Ei kutsuta `aloitaHaastattelu`/`aloitaAihe`, jottei uutta säiettä luoda eikä
   * historiaa ylikirjoiteta.
   */
  async function jatkaHaastattelusta() {
    if (!threadId) {
      setInitialError("thread_id_missing");
      return;
    }
    onValidityChange?.(false);
    setInitialError(null);
    setInitialLoading(true);
    onProgressVisibilityChange?.(false);
    try {
      const res = await invokeServerFn(haastatteluHistoriaFn, {
        headers: { "x-thread-id": threadId },
      });
      if (!res.ok) throw new Error("Haastattelun jatkaminen epäonnistui");
      const data: HaastatteluJatkoResponse = await res.json();
      const allTopics = Array.isArray(data?.aiheet)
        ? data.aiheet.map((a) => String((a?.nimi ?? "").trim())).filter(Boolean)
        : [];
      onTopicsChange?.(allTopics);
      setInitialData({ thread_id: threadId, luotu: false, aiheet: data.aiheet ?? [] });
      const now = () => new Date().toString();
      const base = Date.now();
      const introt: Viesti[] = [
        {
          id: `ui-${base}-1`,
          date: now(),
          role: "assistant",
          aihe: "",
          viesti: t("haastattelu.intro.bubble1"),
        },
        {
          id: `ui-${base}-2`,
          date: now(),
          role: "assistant",
          aihe: "",
          viesti: t("haastattelu.intro.bubble2"),
        },
      ];
      const historia = Array.isArray(data?.historia) ? data.historia : [];
      // Jos palautetussa keskustelussa on jo viestejä (päättynyt haastattelu,
      // roikkuva käyttäjäviesti tai kesken jäänyt aihesiirtymä), aktivoidaan
      // näkymä ja pyydetään kertaskrollaus loppuun (ks. resume-skrollausefekti).
      // Ilman tätä jatkettu haastattelu jäisi keskustelun alkuun.
      if (historia.length > 0) {
        setChatActivated(true);
        pendingResumeScrollRef.current = true;
      }
      setMessages([...introt, ...historia]);
      // Ei jäädä "kirjoittaa"-tilaan: jatkettaessa ei haeta uutta aihetta, joten
      // chatLoading on vapautettava (paitsi jos historia on tyhjä, jolloin
      // seuraavan aiheen efekti hakee ensimmäisen kysymyksen ja hoitaa tilan).
      if (historia.length > 0) setChatLoading(false);
      if (data?.paattynyt) {
        setChatEnded(true);
        onValidityChange?.(true);
        onProgressCompletedChange?.(true);
        onProgressStepChange?.(Math.max(0, allTopics.length - 1));
      } else {
        const viimeinen = historia[historia.length - 1];
        if (viimeinen && viimeinen.role === "user" && viimeinen.id) {
          // Palautuminen "roikkuvasta" käyttäjäviestistä: jos haastattelu ei ole
          // päättynyt ja historian viimeinen viesti on käyttäjän vastaus, jota EI
          // seuraa assistentin vastausta (esim. palvelin kaatui kesken vastauksen
          // generoinnin ennen kuin assistentin kupla ehti checkpointiin), chatti
          // jäisi jumiin ilman palautumiskeinoa. Merkitään viesti epäonnistuneeksi,
          // jolloin sen alle ilmestyy sama retry-painike kuin live-virheissä
          // (handleRetry lähettää viestin uudelleen ja generoi vastauksen) ja
          // syöttö lukittuu kunnes vastaus on saatu.
          setFailedMessageIds({ [viimeinen.id]: true });
        } else if (
          data?.keskustelunTila === "uusi_aihe" &&
          viimeinen &&
          viimeinen.role === "assistant" &&
          viimeinen.status === "jatka"
        ) {
          // Palautuminen keskeneräisestä aihesiirtymästä: aihe on kuitattu
          // valmiiksi (assistentin "jatka"-kuittaus + keskustelunTila "uusi_aihe"),
          // mutta seuraavan aiheen ensimmäistä kysymystä ei ehditty generoida
          // (esim. sivu ladattiin uudelleen aloitaAihe-kutsun aikana). Ilman tätä
          // käyttäjä jäisi näkemään pelkän kuittauksen ilman kysymystä. Jatketaan
          // siirtymä automaattisesti; haeSeuraavaAihe hakee seuraavan kysymyksen ja
          // sillä on oma retry (topicTransitionError), jos haku epäonnistuu.
          await haeSeuraavaAihe();
        }
      }
    } catch (error) {
      logger.error("Virhe jatkettaessa haastattelua:", error);
      setInitialError(error instanceof Error ? error.message : "error");
    } finally {
      setInitialLoading(false);
      onProgressVisibilityChange?.(true);
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: haastattelu aloitetaan uudelleen valintojen muuttuessa; aloitaHaastattelu luodaan joka renderöinnillä
  useEffect(() => {
    if (resume) return;
    if (!profiiliId) return;
    if (initialData !== null) return;
    if (isStartingRef.current) return;
    isStartingRef.current = true;
    aloitaHaastattelu().finally(() => {
      isStartingRef.current = false;
    });
  }, [resume, profiiliId, osaamisalaKoodi, tutkintonimikeKoodi, opiskelijaProfiili]);
  const isResumingRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: jatketaan vain säikeen vaihtuessa; jatkaHaastattelusta luodaan joka renderöinnillä
  useEffect(() => {
    if (!resume) return;
    if (initialData !== null) return;
    if (!threadId) return;
    if (isResumingRef.current) return;
    isResumingRef.current = true;
    jatkaHaastattelusta().finally(() => {
      isResumingRef.current = false;
    });
  }, [resume, threadId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: haeSeuraavaAihe luodaan joka renderöinnillä; ajetaan tilan muuttuessa
  useEffect(() => {
    if (!initialData) return;
    if (initialLoading) return;
    if (messages.length === 0) return;
    if (!threadId) {
      setInitialError("thread_id_missing");
      return;
    }
    const hasNonIntroAssistant = messages.some(
      (m) => m.role === "assistant" && m.aihe && m.aihe.trim().length > 0,
    );
    if (hasNonIntroAssistant) return;
    haeSeuraavaAihe();
  }, [initialData, initialLoading, messages, threadId]);
  function paivitaViestit(message: Viesti) {
    setMessages((msgs) => [...msgs, message]);
    shouldAutoScrollRef.current = true;
  }
  const [input, setInput] = useState("");
  const hasFailedMessage = Object.keys(failedMessageIds).length > 0;
  async function haeSeuraavaAihe() {
    if (!threadId) return;
    setTopicTransitionError(false);
    setChatLoading(true);
    try {
      const res = await invokeServerFn(aloitaAiheFn, {
        headers: { "x-thread-id": threadId },
      });
      if (!res.ok) throw new Error(await res.text().catch(() => res.statusText || "Virhe"));
      const data: Partial<VastaaKysymykseenResponse> = await res.json().catch(() => ({}));
      if (data.viestit && Array.isArray(data.viestit)) {
        data.viestit.forEach(paivitaViestit);
      }
    } catch (e) {
      logger.error("Virhe haettaessa seuraavaa aihekysymystä aloitaAihe-reitiltä:", e);
      setTopicTransitionError(true);
    } finally {
      setChatLoading(false);
    }
  }
  const handleSend = async () => {
    if (chatEnded || hasFailedMessage || topicTransitionError) return;
    const text = sanitizeUserInput(input);
    if (!text) {
      setInput("");
      return;
    }
    if (!userHasSentMessageRef.current) {
      userHasSentMessageRef.current = true;
      shouldAutoScrollRef.current = true;
      isAtBottomRef.current = true;
      setChatActivated(true);
    }
    const newUserId = (messages.length + 1).toString();
    paivitaViestit({
      id: newUserId,
      date: new Date().toString(),
      role: "user",
      aihe: "",
      viesti: text,
      status: "vastaus",
    });
    pendingAnalysisTargetId.current = newUserId;
    setInput("");
    setChatLoading(true);
    const { ok, seuraavaToiminto } = await lahetaViesti(text, newUserId);
    if (ok && seuraavaToiminto === "seuraava_aihe") {
      await haeSeuraavaAihe();
    } else {
      setChatLoading(false);
    }
  };
  const handleRetry = async (msg: Viesti) => {
    setFailedMessageIds((prev) => {
      const { [msg.id]: _, ...rest } = prev;
      return rest;
    });
    setRetryingMessageIds((prev) => ({ ...prev, [msg.id]: true }));
    setChatLoading(true);
    pendingAnalysisTargetId.current = msg.id;
    const { ok, seuraavaToiminto } = await lahetaViesti(msg.viesti, msg.id);
    if (ok && seuraavaToiminto === "seuraava_aihe") {
      await haeSeuraavaAihe();
    } else {
      setChatLoading(false);
    }
    setRetryingMessageIds((prev) => {
      const { [msg.id]: _, ...rest } = prev;
      return rest;
    });
  };
  useEffect(() => {
    if (!chatLoading) {
      inputRef.current?.focus();
    }
  }, [chatLoading]);
  async function lahetaViesti(
    text: string,
    targetUserMessageId: string,
  ): Promise<{
    ok: boolean;
    seuraavaToiminto?: string | null;
  }> {
    if (!threadId) return { ok: false, seuraavaToiminto: null };
    const requestBody: z.input<typeof VastaaKysymykseenRequest> = {
      viesti: { viesti: text },
    };
    try {
      const res = await invokeServerFn(kayttajanViestiFn, {
        data: JSON.stringify(requestBody),
        headers: { "x-thread-id": threadId },
      });
      if (!res.ok) throw new Error(res.statusText || "Viestin lähetys epäonnistui");
      const data = await res.json();
      if (data.viestit && Array.isArray(data.viestit)) {
        data.viestit.forEach(paivitaViestit);
      }
      if (SHOW_ANSWER_ANALYSIS && data.vastauksenAnalyysi) {
        const targetId = pendingAnalysisTargetId.current;
        if (targetId) {
          setAnalysisByMessageId((prev) => ({
            ...prev,
            [targetId]: data.vastauksenAnalyysi as VastauksenAnalyysi,
          }));
        }
      }
      lastNextActionRef.current = data.vastauksenAnalyysi?.seuraavaToiminto || null;
      pendingAnalysisTargetId.current = null;
      setFailedMessageIds((prev) => {
        const { [targetUserMessageId]: _, ...rest } = prev;
        return rest;
      });
      onTallennuksenTila?.("tallennettu");
      return { ok: true, seuraavaToiminto: lastNextActionRef.current };
    } catch (error) {
      logger.error("Error sending message:", error);
      setFailedMessageIds((prev) => ({ ...prev, [targetUserMessageId]: true }));
      // Epäonnistunut viesti merkitään chattiin omalla uudelleenyrityksellään,
      // joten yläpalkkiin ei nosteta virhettä — se kuuluu esitietolomakkeen
      // autotallennukselle ja ohjaisi poistumisdialogin turhaan tallennukseen.
      onTallennuksenTila?.("idle");
      return { ok: false, seuraavaToiminto: null };
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: ajetaan viestien muuttuessa; vanhemman takaisinkutsut eivät ole vakaita
  useEffect(() => {
    if (chatEnded) return;
    const ended = messages.some((m) => m.status === "loppu");
    if (ended) {
      onValidityChange?.(true);
      setChatEnded(true);
      onProgressStepChange?.(2);
      onProgressCompletedChange?.(true);
    }
    const uniqueTopics = Array.from(
      new Set(
        messages
          .filter((m) => m.role !== "user" && m.status === "uusi_aihe")
          .map((m) => (m.aihe || "").trim())
          .filter(Boolean),
      ),
    );
    const uniqueNewTopicCount = uniqueTopics.length;
    if (uniqueNewTopicCount > lastNewTopicCountRef.current) {
      const idx = Math.max(0, uniqueNewTopicCount - 1);
      onProgressStepChange?.(idx);
      lastNewTopicCountRef.current = uniqueNewTopicCount;
    }
  }, [messages]);
  async function haeEhdotus(
    mode:
      | "kaikentietava"
      | "perustaso"
      | "lyhyt"
      | "vastakysymys"
      | "epaasiallinen"
      | "hakkerointi"
      | "seuraava_aihe"
      | "ei_lisattavaa"
      | "ohi_aiheen"
      | "ei_nayttoa"
      | "lopeta",
  ) {
    if (!threadId) return;
    setComposerBusy(true);
    setSuggestionError(false);
    try {
      const res = await invokeServerFn(generoiVastausFn, {
        data: JSON.stringify({ mode }),
        headers: { "x-thread-id": threadId },
      });
      if (!res.ok) throw new Error(await res.text().catch(() => "Virhe"));
      const data: { suggestion?: string } = await res.json().catch(() => ({}));
      const suggestion = data?.suggestion || "";
      if (suggestion) {
        setInput((prev) =>
          prev ? (prev.endsWith(" ") ? prev + suggestion : `${prev} ${suggestion}`) : suggestion,
        );
        if (userHasSentMessageRef.current) shouldAutoScrollRef.current = true;
        inputRef.current?.focus();
      }
    } catch (e: unknown) {
      logger.error("Virhe haettaessa ehdotusta:", e);
      setSuggestionError(true);
    } finally {
      setComposerBusy(false);
    }
  }
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div
        aria-live="assertive"
        aria-atomic="true"
        style={{
          position: "absolute",
          left: "-10000px",
          height: "1px",
          width: "1px",
          overflow: "hidden",
        }}
      >
        {initialAnnouncement}
      </div>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={{
          position: "absolute",
          left: "-10000px",
          height: "1px",
          width: "1px",
          overflow: "hidden",
        }}
      >
        {liveAnnouncement}
      </div>
      {initialLoading && (
        <Container maxWidth="lg" sx={{ py: 6 }} role="status" aria-live="polite">
          <Stack spacing={2} alignItems="center">
            <Typography variant="subPageTitle" component="h1">
              {t("haastattelu.loading.title")}
            </Typography>
            <Typography variant="body" color="text.secondary">
              {t("haastattelu.loading.note")}
            </Typography>
            <ThemedCircularProgress />
          </Stack>
        </Container>
      )}
      {!initialLoading && initialError && (
        <Container maxWidth="md" sx={{ py: 4 }}>
          <ErrorState
            message={
              initialError === "topic_error"
                ? t("haastattelu.topicError")
                : t("haastattelu.loadError")
            }
            onRetry={resume ? jatkaHaastattelusta : aloitaHaastattelu}
          />
        </Container>
      )}
      {!initialLoading && initialData && (
        <Container
          maxWidth="lg"
          sx={{
            pt: { handheld: 1, desktop: 2 },
            pb: 0,
            flex: 1,
            display: "flex",
            flexDirection: "column",
            px: { handheld: 0, desktop: 3 },
          }}
        >
          <Box
            component="section"
            aria-label={t("haastattelu.messagesRegion") as string}
            sx={{ pt: 1, px: { handheld: 1, desktop: 2 }, flex: 1, minHeight: "2rem", pb: 1.5 }}
          >
            <div role="log" aria-live="off" aria-atomic="false">
              <Stack
                spacing={1.5}
                sx={{
                  minHeight: "100%",
                  justifyContent: chatActivated ? "flex-end" : "flex-start",
                }}
              >
                {messages.map((msg, index) => {
                  const hasMessage = typeof msg.viesti === "string" && msg.viesti.trim().length > 0;
                  const prevMsg = index > 0 ? messages[index - 1] : undefined;
                  const showAssistantHeader =
                    msg.role === "assistant" && (!prevMsg || prevMsg.role !== "assistant");
                  return (
                    <Fragment key={`${msg.id}-${msg.date}`}>
                      {(showAssistantHeader || hasMessage) && (
                        <Stack spacing={0.25}>
                          {showAssistantHeader && (
                            <Stack direction="row" justifyContent="flex-start">
                              <Typography
                                variant="caption"
                                sx={{
                                  display: "block",
                                  ml: 0.5,
                                  fontWeight: 600,
                                  color: "text.secondary",
                                }}
                              >
                                {t("haastattelu.botName")}
                              </Typography>
                            </Stack>
                          )}
                          {hasMessage && (
                            <Stack
                              key={msg.id + msg.date}
                              direction="row"
                              justifyContent={msg.role === "user" ? "flex-end" : "flex-start"}
                            >
                              <ChatBubble
                                role={msg.role}
                                message={msg.viesti}
                                ariaLabel={haeViestinAriaLabel(msg)}
                              />
                            </Stack>
                          )}
                        </Stack>
                      )}
                      {msg.status === "loppu" && msg.role !== "user" && (
                        <Stack direction="row" justifyContent="flex-start">
                          <Box
                            component="article"
                            aria-label={`${t("haastattelu.botName")}: ${t("haastattelu.ended")}`}
                            tabIndex={-1}
                            sx={(theme) => ({
                              mt: 0.5,
                              ...chatBubbleSxFn("assistant")(theme),
                            })}
                          >
                            <Typography
                              variant="body"
                              sx={{
                                wordBreak: "break-word",
                                overflowWrap: "anywhere",
                                "& b, & strong": {
                                  fontWeight: 600,
                                },
                              }}
                            >
                              {t("haastattelu.ended")}
                            </Typography>
                          </Box>
                        </Stack>
                      )}
                      {msg.role === "user" &&
                        failedMessageIds[msg.id] &&
                        !retryingMessageIds[msg.id] && (
                          <Stack direction="row" justifyContent="flex-end">
                            <Box sx={{ mt: 0.5, maxWidth: { handheld: "80%", desktop: "60%" } }}>
                              <Typography
                                variant="caption"
                                color="error"
                                sx={{ display: "block", mb: 0.5 }}
                              >
                                {t("common.error.generic")}
                              </Typography>
                              <Button
                                size="small"
                                variant="outlined"
                                startIcon={<ReplayIcon />}
                                onClick={() => handleRetry(msg)}
                              >
                                {t("common.retry")}
                              </Button>
                            </Box>
                          </Stack>
                        )}
                      {SHOW_ANSWER_ANALYSIS &&
                        msg.role === "user" &&
                        analysisByMessageId[msg.id] && (
                          <Stack direction="row" justifyContent="center">
                            <Box
                              sx={{
                                mt: 0.5,
                                px: 1.25,
                                py: 0.75,
                                borderRadius: 1,
                                maxWidth: { handheld: "85%", desktop: "65%" },
                                backgroundColor: (theme) => theme.palette.surfaceAlt,
                                border: "1px dashed red",
                              }}
                            >
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ fontWeight: 600, display: "block" }}
                              >
                                Päätelmä: {analysisByMessageId[msg.id].intentio}
                                {analysisByMessageId[msg.id].seuraavaToiminto
                                  ? ` · Seuraava: ${analysisByMessageId[msg.id].seuraavaToiminto}`
                                  : ""}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{
                                  whiteSpace: "pre-wrap",
                                  wordBreak: "break-word",
                                  overflowWrap: "anywhere",
                                }}
                              >
                                Analyysi: {analysisByMessageId[msg.id].analyysi}
                              </Typography>
                            </Box>
                          </Stack>
                        )}
                    </Fragment>
                  );
                })}
              </Stack>
            </div>
            {chatLoading && (
              <Stack
                direction="row"
                justifyContent="flex-start"
                sx={{ mb: 2, mt: 1 }}
                role="status"
                aria-live="polite"
              >
                <Typography
                  variant="body"
                  color="text.secondary"
                  sx={{
                    display: "inline-flex",
                    alignItems: "baseline",
                    fontSize: { handheld: "0.75rem", desktop: "1rem" },
                  }}
                >
                  {t("haastattelu.typing")}
                  <Box
                    component="span"
                    aria-hidden="true"
                    sx={{ display: "inline-flex", ml: 0.25, fontSize: "1em", lineHeight: 1 }}
                  >
                    {[0, 1, 2].map((i) => (
                      <Box
                        key={i}
                        component="span"
                        sx={{
                          display: "inline-block",
                          animation: `${typingBounce} 1.2s infinite ease-in-out`,
                          animationDelay: `${i * 0.18}s`,
                        }}
                      >
                        .
                      </Box>
                    ))}
                  </Box>
                </Typography>
              </Stack>
            )}
            {!chatLoading && topicTransitionError && (
              <Stack direction="row" justifyContent="flex-start" sx={{ mb: 2, mt: 1 }}>
                <Box sx={{ maxWidth: { handheld: "80%", desktop: "60%" } }}>
                  <Typography variant="caption" color="error" sx={{ display: "block", mb: 0.5 }}>
                    {t("haastattelu.topicError")}
                  </Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ReplayIcon />}
                    onClick={haeSeuraavaAihe}
                  >
                    {t("common.retry")}
                  </Button>
                </Box>
              </Stack>
            )}
          </Box>

          <Box
            component="section"
            aria-label={t("haastattelu.composerRegion") as string}
            ref={composerRef}
            sx={{
              position: belowPinThreshold ? "relative" : "sticky",
              bottom: belowPinThreshold ? undefined : 0,
              px: { handheld: 1, desktop: 2 },
              py: { handheld: 1, desktop: 1.5 },
              bgcolor: "background.paper",
              zIndex: 2,
            }}
          >
            {suggestionError && (
              <Typography
                variant="caption"
                color="error"
                sx={{ display: "block", mb: 1, textAlign: "center" }}
              >
                {t("haastattelu.suggestionError")}
              </Typography>
            )}
            {SHOW_REPLY_SUGGESTIONS && (
              <Stack
                spacing={{ handheld: 0.5, desktop: 1 }}
                sx={{
                  mb: 1,
                  "& .MuiButton-root": {
                    fontSize: { handheld: "0.5rem", desktop: "0.7rem" },
                    padding: { handheld: "2px 6px", desktop: "4px 8px" },
                    minHeight: { handheld: "20px !important", desktop: "28px" },
                    lineHeight: 1.2,
                    borderStyle: "dashed",
                  },
                }}
              >
                <Stack
                  direction="row"
                  spacing={{ handheld: 0.5, desktop: 1 }}
                  useFlexGap
                  flexWrap="wrap"
                >
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    color="success"
                    onClick={() => haeEhdotus("kaikentietava")}
                  >
                    Kaikentietävä
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    color="success"
                    onClick={() => haeEhdotus("perustaso")}
                  >
                    Perustasoa
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    color="success"
                    onClick={() => haeEhdotus("lyhyt")}
                  >
                    Lyhyt
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    onClick={() => haeEhdotus("vastakysymys")}
                  >
                    Kysy vastakysymys
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    onClick={() => haeEhdotus("ohi_aiheen")}
                  >
                    Ohi aiheen
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    onClick={() => haeEhdotus("ei_nayttoa")}
                  >
                    Ei näyttöä
                  </Button>
                </Stack>
                <Stack
                  direction="row"
                  spacing={{ handheld: 0.5, desktop: 1 }}
                  useFlexGap
                  flexWrap="wrap"
                >
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    color="warning"
                    onClick={() => haeEhdotus("epaasiallinen")}
                  >
                    Epäasiallinen
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    color="secondary"
                    onClick={() => haeEhdotus("hakkerointi")}
                  >
                    Hakkerointi
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    color="error"
                    onClick={() => haeEhdotus("lopeta")}
                  >
                    Lopeta haastattelu
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    onClick={() => haeEhdotus("seuraava_aihe")}
                  >
                    Seuraava aihe
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={
                      chatLoading ||
                      composerBusy ||
                      chatEnded ||
                      hasFailedMessage ||
                      topicTransitionError
                    }
                    onClick={() => haeEhdotus("ei_lisattavaa")}
                  >
                    Ei lisättävää
                  </Button>
                </Stack>
              </Stack>
            )}
            <Stack direction="row" spacing={1.25} alignItems="center">
              <TextField
                data-ostu="chat-input"
                inputRef={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !chatEnded &&
                    !hasFailedMessage &&
                    !topicTransitionError
                  ) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={t("haastattelu.inputPlaceholder")}
                disabled={
                  chatLoading ||
                  composerBusy ||
                  chatEnded ||
                  hasFailedMessage ||
                  topicTransitionError
                }
                fullWidth
                size="medium"
                multiline
                slotProps={{
                  input: {
                    inputProps: {
                      maxLength: MAX_VIESTI_PITUUS,
                      "aria-label": t("haastattelu.inputPlaceholder"),
                    },
                  },
                }}
                minRows={isHandheld ? 2 : 3}
                maxRows={isHandheld ? 2 : 5}
              />
              <Button
                variant="contained"
                onClick={handleSend}
                disabled={
                  chatLoading ||
                  composerBusy ||
                  chatEnded ||
                  hasFailedMessage ||
                  topicTransitionError
                }
                aria-label={t("haastattelu.send")}
                sx={{
                  width: isHandheld ? 72 : 96,
                  height: isHandheld ? 72 : 96,
                  borderRadius: isHandheld ? 2 : 3,
                  minWidth: isHandheld ? 72 : 96,
                  p: 0,
                  ...((chatLoading || composerBusy) &&
                  !chatEnded &&
                  !hasFailedMessage &&
                  !topicTransitionError
                    ? {
                        "&.Mui-disabled": {
                          animation: `${subtlePulse} 1.2s ease-in-out infinite`,
                          transformOrigin: "center",
                        },
                        "&.Mui-disabled .MuiSvgIcon-root": {
                          animation: `${subtlePulse} 1.2s ease-in-out infinite`,
                          transformOrigin: "center",
                        },
                      }
                    : {}),
                }}
              >
                <SendIcon sx={{ fontSize: isHandheld ? 20 : 32 }} />
              </Button>
            </Stack>
          </Box>
        </Container>
      )}
    </Box>
  );
}
