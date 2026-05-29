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

import ChevronLeft from "@mui/icons-material/ChevronLeft";
import CloseIcon from "@mui/icons-material/Close";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import type { KoulutusTyyppi, OpiskelijaProfiiliInput, TutkinnotResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { clientFetch } from "~/api/fetchUtils";
import AccessibilityLink from "~/components/accessibility.link";
import LopetaKyselyDialog from "~/components/dialogs/lopeta.kysely.dialog";
import LopetaLuoRaporttiDialog from "~/components/dialogs/lopeta.luo.raportti.dialog";
import PalaaEsitietoihinDialog from "~/components/dialogs/palaa.esitietoihin.dialog";
import NavigationButtons from "~/components/navigation/NavigationButtons";
import HandheldProgressStrip from "~/components/progress/HandheldProgressStrip";
import ProgressIndicator, { type IndicatorStage } from "~/components/progress/progress.indicator";
import { useTopBar } from "~/layout/topbar.context";
import { PIN_THRESHOLD_QUERY } from "~/theme/createAppTheme";
import { View } from "~/types/view";
import { useFeatureFlags } from "~/utils/featureFlags";
import TutkintoView from "~/views/subviews/esitiedot/tutkinto.view";
import AloitusView from "./subviews/aloitus.view";
import AmmattiOpinnotView from "./subviews/esitiedot/ammatti.opinnot.view";
import AmmattikorkeaOpinnotView from "./subviews/esitiedot/ammattikorkea.opinnot.view";
import LuvatKortitView from "./subviews/esitiedot/kortit.kurssit.view";
import LukioOpinnotView from "./subviews/esitiedot/lukio.opinnot.view";
import OpinnotView from "./subviews/esitiedot/opinnot.view";
import TyökokemusValintaView from "./subviews/esitiedot/työkokemus.valinta.view";
import TyökokemusView from "./subviews/esitiedot/työkokemus.view";
import YliopistoOpinnotView from "./subviews/esitiedot/yliopisto.opinnot.view";
import HaastatteluView from "./subviews/haastattelu.view";
import RaporttiView from "./subviews/raportti.view";
import TietojaView from "./subviews/tietoja.view";
import YhteenvetoView from "./subviews/yhteenveto.view";

type StageDef = {
  title: string;
  views: View[];
  steps?: Array<{
    label: string;
    views: View[];
    subViews?: View[];
  }>;
};
export default function OstuMainView({ buildInfo }: { buildInfo?: string }) {
  const { t } = useTranslation();
  const belowPinThreshold = useMediaQuery(PIN_THRESHOLD_QUERY);
  const [selectedJatkoOpinnot, setSelectedJatkoOpinnot] = useState<KoulutusTyyppi[]>([]);
  const selectionToViews: Partial<Record<KoulutusTyyppi, View[]>> = {
    ammatillinenKoulutus: [View.AmmattiOpinnot],
    lukio: [View.LukioOpinnot],
    yliopisto: [View.YliopistoOpinnot],
    ammattikorkeakoulu: [View.AmmattiKorkeakouluOpinnot],
  };
  const dynaamisetOpintoNakymat = useMemo(
    () => selectedJatkoOpinnot.flatMap((t) => selectionToViews[t] ?? []),
    [selectedJatkoOpinnot],
  );
  const [onTyokokemusta, setOnTyokokemusta] = useState<boolean | null>(null);
  const [loadingTutkinnot, setLoadingTutkinnot] = useState(false);
  const [tutkintoError, setTutkintoError] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState(View.Koti);
  const { setTitle, setActions } = useTopBar();
  const mainContentRef = useRef<HTMLDivElement>(null);
  const [tutkintoTiedot, setTutkintoData] = useState<TutkinnotResponse>([]);
  const [valittuTutkintoId, setValittuTutkintoId] = useState<number | null>(null);
  const EMPTY_PROFILE: OpiskelijaProfiiliInput = {
    opinnot: {
      perusKoulu: { valmistumisvuosi: null },
      koulutukset: [],
    },
    opinnotUlkomailla: { opinnot: [] },
    luvatJaKortit: { items: [] },
    tyokokemus: [],
  };
  const [opiskelijaProfiili, setOpiskelijaProfiili] =
    useState<OpiskelijaProfiiliInput>(EMPTY_PROFILE);
  const efektiivinenOnTyokokemusta =
    onTyokokemusta ?? ((opiskelijaProfiili.tyokokemus?.length ?? 0) > 0 ? true : null);
  const views = useMemo(
    () => [
      View.Koti,
      View.Landing,
      View.Tutkinto,
      View.Opinnot,
      ...dynaamisetOpintoNakymat,
      View.LuvatKortit,
      View.TyokokemusValinta,
      ...(efektiivinenOnTyokokemusta ? [View.Tyokokemus] : []),
      View.Yhteenveto,
      View.Haastattelu,
      View.Raportti,
    ],
    [dynaamisetOpintoNakymat, efektiivinenOnTyokokemusta],
  );
  const [isCurrentViewValid, setIsCurrentViewValid] = useState<boolean>(false);
  const [triggerValidation, setTriggerValidation] = useState(0);
  const [haastatteluAskelIndeksi, setHaastatteluAskelIndeksi] = useState<number>(0);
  const [naytaHaastatteluEtenema, setNaytaHaastatteluEtenema] = useState<boolean>(false);
  const [haastatteluValmis, setHaastatteluValmis] = useState<boolean>(false);
  const [haastatteluAiheet, setHaastatteluAiheet] = useState<string[]>([]);
  const [openSurveyExit, setOpenSurveyExit] = useState<boolean>(false);
  const [openBackToPreInfo, setOpenBackToPreInfo] = useState<boolean>(false);
  const [openCreateReport, setOpenCreateReport] = useState<boolean>(false);
  const [pendingSurveyExit, setPendingSurveyExit] = useState<boolean>(false);
  const [pendingBackToPreInfo, setPendingBackToPreInfo] = useState<boolean>(false);
  const [pendingCreateReport, setPendingCreateReport] = useState<boolean>(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  useEffect(() => {
    if (currentView === View.Koti) {
      setActions(null);
      setTitle("Aimo");
      return;
    }
    if (currentView === View.Landing) {
      setTitle("Aimo");
      setActions(
        <Button
          variant="text"
          size="medium"
          data-ostu="topbar"
          onClick={() => handleViewChange(View.Koti)}
          color="inherit"
          startIcon={<ChevronLeft />}
          disableRipple
          aria-label={t("nav.back")}
        />,
      );
      return;
    }
    if (valittuTutkintoId && currentView > View.Tutkinto) {
      setTitle("Aimo / " + tutkintoTiedot?.find((t) => t.id === valittuTutkintoId)?.nimi);
    } else {
      setTitle("Aimo");
    }
    const isInterviewLoading = currentView === View.Haastattelu && !naytaHaastatteluEtenema;
    if (isInterviewLoading) {
      setActions(null);
      return;
    }
    if (currentView >= View.Tutkinto) {
      setActions(
        <Button
          variant="text"
          size="medium"
          data-ostu="topbar"
          onClick={() => {
            if (currentView >= View.Tutkinto) {
              setOpenSurveyExit(true);
            } else {
              handleReset();
            }
          }}
          color="inherit"
          startIcon={<CloseIcon />}
          disableRipple
          aria-label={t("nav.exit")}
        >
          {t("nav.exit")}
        </Button>,
      );
    } else {
      setActions(null);
    }
  }, [
    currentView,
    setActions,
    setTitle,
    valittuTutkintoId,
    naytaHaastatteluEtenema,
    t,
    tutkintoTiedot,
  ]);
  useEffect(() => {
    const scrollEl = document.getElementById("app-scroll");
    if (scrollEl) scrollEl.scrollTop = 0;
    const raf = requestAnimationFrame(() => {
      const heading = mainContentRef.current?.querySelector<HTMLElement>(
        "h1, h2, [role='heading']",
      );
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.style.outline = "none";
        heading.focus({ preventScroll: true });
      } else {
        mainContentRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [currentView]);
  function handleReset() {
    setCurrentView(View.Koti);
    setValittuTutkintoId(null);
    setSelectedJatkoOpinnot([]);
    setOnTyokokemusta(null);
    setOpiskelijaProfiili(EMPTY_PROFILE);
    setHaastatteluAskelIndeksi(0);
    setHaastatteluValmis(false);
    setNaytaHaastatteluEtenema(false);
    setIsCurrentViewValid(false);
    setThreadId(null);
  }
  function nollaaHaastatteluEtenema() {
    setHaastatteluAskelIndeksi(0);
    setHaastatteluValmis(false);
    setNaytaHaastatteluEtenema(false);
  }
  function renderoiNakyma() {
    switch (currentView) {
      case View.Koti:
        return <AloitusView onStart={async () => await handleStart()} />;
      case View.Landing:
        return <TietojaView onStart={() => handleViewChange(View.Tutkinto)} />;
      case View.Tutkinto:
        return (
          <TutkintoView
            loading={loadingTutkinnot}
            error={!!tutkintoError}
            onRetry={() => lataaTutkinnot()}
            tutkintoTiedot={tutkintoTiedot}
            valittuTutkintoId={valittuTutkintoId}
            onSelect={(id) => setValittuTutkintoId(id)}
            onStart={() => handleViewChange(View.Yhteenveto)}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
            onQuickStart={(p) => {
              setOpiskelijaProfiili(p);
              handleViewChange(View.Yhteenveto);
            }}
            onQuickStartToForm={(p) => {
              setOpiskelijaProfiili(p);
              handleViewChange(View.Opinnot);
            }}
          />
        );
      case View.Opinnot:
        return (
          <OpinnotView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
            onJatkoOpinnotChange={(opts) => setSelectedJatkoOpinnot(opts)}
            initialJatkoOpinnot={selectedJatkoOpinnot}
          />
        );
      case View.AmmattiOpinnot:
        return (
          <AmmattiOpinnotView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
          />
        );
      case View.AmmattiKorkeakouluOpinnot:
        return (
          <AmmattikorkeaOpinnotView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
          />
        );
      case View.YliopistoOpinnot:
        return (
          <YliopistoOpinnotView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
          />
        );
      case View.LukioOpinnot:
        return (
          <LukioOpinnotView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
          />
        );
      case View.LuvatKortit:
        return (
          <LuvatKortitView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
          />
        );
      case View.TyokokemusValinta:
        return (
          <TyökokemusValintaView
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
            onSelectionChange={(has) => {
              setOnTyokokemusta(has);
              if (!has) {
                setOpiskelijaProfiili((prev) => ({ ...prev, tyokokemus: [] }));
              }
            }}
            initialHas={efektiivinenOnTyokokemusta}
          />
        );
      case View.Tyokokemus:
        return (
          <TyökokemusView
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            triggerValidation={triggerValidation}
          />
        );
      case View.Yhteenveto:
        return (
          <YhteenvetoView
            tutkintoId={valittuTutkintoId}
            opiskelijaProfiili={opiskelijaProfiili}
            onValidityChange={setIsCurrentViewValid}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            tutkintoName={
              valittuTutkintoId
                ? tutkintoTiedot?.find((t) => t.id === valittuTutkintoId)?.nimi
                : undefined
            }
          />
        );
      case View.Haastattelu:
        return (
          <HaastatteluView
            tutkintoId={valittuTutkintoId}
            opiskelijaProfiili={opiskelijaProfiili}
            threadId={threadId}
            onThreadIdChange={(id) => setThreadId(id)}
            onValidityChange={setIsCurrentViewValid}
            onProgressStepChange={(idx) => setHaastatteluAskelIndeksi(idx)}
            onProgressVisibilityChange={(v) => setNaytaHaastatteluEtenema(v)}
            onProgressCompletedChange={(done) => setHaastatteluValmis(done)}
            onTopicsChange={(topics) => setHaastatteluAiheet(topics)}
          />
        );
      case View.Raportti:
        return <RaporttiView threadId={threadId} onReset={() => setOpenSurveyExit(true)} />;
    }
  }
  useEffect(() => {
    if (!(currentView >= View.Tutkinto)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || "").toLowerCase();
      const isRefresh = key === "f5" || (key === "r" && (e.ctrlKey || e.metaKey));
      if (isRefresh) {
        e.preventDefault();
        setOpenSurveyExit(true);
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [currentView]);
  async function lataaTutkinnot() {
    setLoadingTutkinnot(true);
    setTutkintoError(null);
    try {
      const res = await clientFetch("/api/tutkinnot");
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `HTTP ${res.status}`);
      }
      const data: TutkinnotResponse = await res.json();
      setTutkintoData(data);
    } catch (e: any) {
      logger.error("Tutkintojen haku epäonnistui:", e);
      setTutkintoError(e?.message || "error");
    } finally {
      setLoadingTutkinnot(false);
    }
  }
  async function handleStart() {
    handleViewChange(View.Landing);
    await lataaTutkinnot();
  }
  function isNextButtonVisible() {
    return currentView >= View.Tutkinto && currentView < View.Raportti;
  }
  function isPreviousButtonVisible() {
    return currentView >= View.Tutkinto && currentView < View.Raportti;
  }
  function handleViewChange(view: View) {
    setIsCurrentViewValid(false);
    setTriggerValidation(0);
    setCurrentView(view);
  }
  useEffect(() => {
    if (!views.includes(currentView)) {
      setCurrentView(View.Opinnot);
    }
  }, [views, currentView]);
  useEffect(() => {
    const content = document.getElementById("app-scroll") ?? document.getElementById("app-content");
    if (content) content.scrollTop = 0;
  }, [currentView, naytaHaastatteluEtenema]);
  useEffect(() => {
    if (belowPinThreshold) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [currentView, naytaHaastatteluEtenema, belowPinThreshold]);
  useEffect(() => {
    if (belowPinThreshold) return;
    const content = document.getElementById("app-content");
    const top = document.getElementById("app-topbar");
    const bottom = document.getElementById("app-bottombar");
    if (!content) return;
    const measure = () => {
      const topH = top?.getBoundingClientRect().height ?? 0;
      const botH = bottom?.getBoundingClientRect().height ?? 0;
      content.style.top = `${topH}px`;
      content.style.bottom = `${botH}px`;
      content.style.paddingBottom = "0px";
    };
    measure();
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });
  const STAGE_FLOW: StageDef[] = [
    {
      title: "Esitiedot",
      views: [
        View.Tutkinto,
        View.Opinnot,
        ...dynaamisetOpintoNakymat,
        View.LuvatKortit,
        View.TyokokemusValinta,
        View.Tyokokemus,
        View.Yhteenveto,
      ],
      steps: [
        { label: "Aloitus", views: [View.Tutkinto] },
        { label: "Opinnot", views: [View.Opinnot], subViews: [View.Opinnot, ...dynaamisetOpintoNakymat] },
        { label: "LuvatKortit", views: [View.LuvatKortit] },
        { label: "Työkokemus", views: [View.TyokokemusValinta, View.Tyokokemus, View.Yhteenveto] },
      ],
    },
    {
      title: "Haastattelu",
      views: [View.Haastattelu],
      steps: haastatteluAiheet.map((label) => ({ label, views: [] })),
    },
  ];
  function deriveStage(view: View): IndicatorStage {
    if (STAGE_FLOW[0].views.includes(view)) {
      const steps = STAGE_FLOW[0].steps!.map((s) => s.label);
      let stepIndex = 0;
      if ([View.Tutkinto].includes(view)) {
        stepIndex = 0;
      } else if ([View.Opinnot, ...dynaamisetOpintoNakymat].includes(view)) {
        stepIndex = 1;
      } else if ([View.LuvatKortit].includes(view)) {
        stepIndex = 2;
      } else if ([View.TyokokemusValinta, View.Tyokokemus].includes(view)) {
        stepIndex = 3;
      } else if (view === View.Yhteenveto) {
        stepIndex = 4;
      }
      return {
        stageIndex: 1,
        stageCount: 2,
        stageTitle: "Esitiedot",
        steps,
        stepIndex,
        emphasizeActiveLabel: view !== View.Yhteenveto,
        completeToNext: view === View.Yhteenveto,
      };
    }
    const steps = STAGE_FLOW[1].steps!.map((s) => s.label);
    return {
      stageIndex: 2,
      stageCount: 2,
      stageTitle: "Haastattelu",
      steps,
      stepIndex: haastatteluValmis ? steps.length : haastatteluAskelIndeksi,
      emphasizeActiveLabel: !haastatteluValmis,
      completeToNext: haastatteluValmis,
    };
  }
  const currentStage: IndicatorStage = useMemo(
    () => deriveStage(currentView),
    [currentView, dynaamisetOpintoNakymat, haastatteluAskelIndeksi, haastatteluValmis, haastatteluAiheet],
  );
  const shouldShowProgressBase = currentView >= View.Tutkinto && currentView < View.Raportti;
  const shouldShowProgress =
    shouldShowProgressBase &&
    !(currentView === View.Haastattelu && !naytaHaastatteluEtenema) &&
    !loadingTutkinnot;
  const isInterviewLoading = currentView === View.Haastattelu && !naytaHaastatteluEtenema;
  const theme = useTheme();
  const isWideForVerticalIndicator = useMediaQuery(theme.breakpoints.up("desktop"));
  const contentSidePadding = shouldShowProgress && isWideForVerticalIndicator ? "180px" : 0;
  const showLandingBar = currentView === View.Koti || currentView === View.Landing;
  const buildLabel = currentView === View.Koti ? formatBuildLabel(buildInfo) : null;
  const landingBottomBar = showLandingBar ? (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        py: { handheld: 1.5, desktop: 2 },
        px: { handheld: 2, desktop: 4 },
        position: belowPinThreshold ? "sticky" : "fixed",
        bottom: 0,
        left: belowPinThreshold ? undefined : 0,
        right: belowPinThreshold ? undefined : 0,
        zIndex: (theme) => theme.zIndex.appBar - 1,
        pointerEvents: "none",
      }}
    >
      <Box sx={{ pointerEvents: "auto" }}>
        <AccessibilityLink />
      </Box>
      {buildLabel && (
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            opacity: 0.6,
            letterSpacing: 0.2,
            pointerEvents: "auto",
          }}
        >
          {buildLabel}
        </Typography>
      )}
    </Box>
  ) : null;

  const navButtons = (
    <NavigationButtons
      showPrevious={
        isPreviousButtonVisible() && currentView !== View.Haastattelu && !isInterviewLoading
      }
      showNext={isNextButtonVisible() && !isInterviewLoading}
      disableNext={currentView === View.Haastattelu && !isCurrentViewValid}
      previousLabel={currentView === View.Haastattelu ? undefined : undefined}
      nextLabel={currentView === View.Haastattelu ? t("nav.report") : undefined}
      onPrevious={() => handleViewChange(views[views.indexOf(currentView) - 1])}
      onNext={() => {
        if (currentView === View.Haastattelu) {
          setOpenCreateReport(true);
        } else if (isCurrentViewValid) {
          handleViewChange(views[views.indexOf(currentView) + 1]);
        } else {
          setTriggerValidation((n) => n + 1);
        }
      }}
      extraLeft={
        currentView === View.Haastattelu && !isInterviewLoading ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
            <Button
              variant="text"
              onClick={() => setOpenBackToPreInfo(true)}
              startIcon={<ChevronLeft />}
              sx={{ color: "primary.main" }}
            >
              {t("dialogs.backToPreInfo.navButton")}
            </Button>
          </Box>
        ) : undefined
      }
      fullBleed={!belowPinThreshold}
      fixed={!belowPinThreshold}
    />
  );
  return (
    <>
      {shouldShowProgress && isWideForVerticalIndicator && (
        <ProgressIndicator
          stage={currentStage}
          allStageTitles={["Esitiedot", "Haastattelu"]}
          translateStepLabels={currentView !== View.Haastattelu}
        />
      )}

      <Box
        id="app-content"
        sx={
          belowPinThreshold
            ? {
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
              }
            : {
                position: "fixed",
                top: "64px",
                bottom: 0,
                left: 0,
                right: 0,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
              }
        }
      >
        {shouldShowProgress && (
          <>
            {!isWideForVerticalIndicator && currentView !== View.Yhteenveto && (
              <HandheldProgressStrip
                stage={currentStage}
                translateStepLabels={currentView !== View.Haastattelu}
              />
            )}
            {currentView === View.Haastattelu && haastatteluAiheet.length === 0 && (
              <Box sx={{ px: 2, pt: 1 }}>
                <Typography variant="body" color="error">
                  {t("haastattelu.topicError")}
                </Typography>
              </Box>
            )}
          </>
        )}

        <Box
          id="app-scroll"
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            scrollbarGutter: "stable both-edges",
          }}
        >
          <Box
            sx={{
              maxWidth: 1200,
              mx: "auto",
              minHeight: "100%",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <Box
              ref={mainContentRef}
              component="main"
              aria-label={t("nav.main_content") as string}
              tabIndex={-1}
              sx={{
                pt: 2,
                pb: 0,
                px: 2,
                pl: contentSidePadding || 2,
                pr: contentSidePadding || 2,
                outline: "none",
                ...([View.Koti, View.Landing, View.Haastattelu].includes(currentView)
                  ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }
                  : {}),
              }}
            >
              {renderoiNakyma()}

              <LopetaKyselyDialog
                open={openSurveyExit}
                onClose={() => setOpenSurveyExit(false)}
                onConfirm={() => {
                  setOpenSurveyExit(false);
                  setPendingSurveyExit(true);
                }}
                onExited={() => {
                  if (pendingSurveyExit) {
                    setPendingSurveyExit(false);
                    handleReset();
                  }
                }}
              />

              <PalaaEsitietoihinDialog
                open={openBackToPreInfo}
                onClose={() => setOpenBackToPreInfo(false)}
                onConfirm={() => {
                  setOpenBackToPreInfo(false);
                  setPendingBackToPreInfo(true);
                }}
                onExited={() => {
                  if (pendingBackToPreInfo) {
                    setPendingBackToPreInfo(false);
                    nollaaHaastatteluEtenema();
                    handleViewChange(View.Yhteenveto);
                  }
                }}
              />

              <LopetaLuoRaporttiDialog
                open={openCreateReport}
                onClose={() => setOpenCreateReport(false)}
                onConfirm={() => {
                  setOpenCreateReport(false);
                  setPendingCreateReport(true);
                }}
                onExited={() => {
                  if (pendingCreateReport) {
                    setPendingCreateReport(false);
                    handleViewChange(View.Raportti);
                  }
                }}
              />
            </Box>

            {belowPinThreshold && landingBottomBar}
            {belowPinThreshold && navButtons}
          </Box>
        </Box>
      </Box>

      {!belowPinThreshold && landingBottomBar}
      {!belowPinThreshold && navButtons}
    </>
  );
}
function formatBuildLabel(buildInfo?: string): string | null {
  if (!buildInfo) return null;
  if (buildInfo === "dev build") return "dev build";
  const d = new Date(buildInfo);
  if (isNaN(d.getTime())) return null;
  const day = d.getUTCDate();
  const month = d.getUTCMonth() + 1;
  const year = d.getUTCFullYear();
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `v ${pad(day)}.${pad(month)}.${year} ${pad(hours)}:${pad(minutes)}Z`;
}
