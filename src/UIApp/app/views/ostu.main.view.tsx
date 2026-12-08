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
import CloseRounded from "@mui/icons-material/CloseRounded";
import LogoutIcon from "@mui/icons-material/Logout";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import type {
  IstunnonTila,
  IstunnonTilaUpsertRequest,
  Kieli,
  KoulutusTyyppi,
  OpiskelijaProfiiliInput,
  TallennetutEsitiedot,
  TutkinnotResponse,
} from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import { logger } from "@ostu/utils";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { getIstuntoFn, saveIstuntoFn } from "~/api/serverFns/istunto";
import { getTutkinnotFn } from "~/api/serverFns/tutkinnot";
import { MOCK_ENTRA_UPN } from "~/auth/mockUser";
import AccessibilityLink from "~/components/accessibility.link";
import ConfirmationDialog from "~/components/dialogs/confirmation.dialog";
import LopetaLuoRaporttiDialog from "~/components/dialogs/lopeta.luo.raportti.dialog";
import PalaaEsitietoihinDialog from "~/components/dialogs/palaa.esitietoihin.dialog";
import TallennaKyselyDialog from "~/components/dialogs/tallenna.kysely.dialog";
import EsitaytonIlmoitus from "~/components/feedback/esitaytto.ilmoitus";
import TallennuksenTilaIndikaattori, {
  type TallennuksenTila,
} from "~/components/feedback/tallennuksen.tila";
import NavigationButtons from "~/components/navigation/NavigationButtons";
import HandheldProgressStrip from "~/components/progress/HandheldProgressStrip";
import ProgressIndicator, { type IndicatorStage } from "~/components/progress/progress.indicator";
import { tallennaKieli } from "~/i18n/tallennaKieli";
import { useTopBar } from "~/layout/topbar.context";
import { PIN_THRESHOLD_QUERY } from "~/theme/createAppTheme";
import { View } from "~/types/view";
import AloitaKyselyView from "~/views/subviews/aloita.kysely.view";
import AloitusView from "~/views/subviews/aloitus.view";
import OpintopolkuHakuView from "~/views/subviews/esitiedot/opintopolku.haku.view";
import TutkintoView from "~/views/subviews/esitiedot/tutkinto.view";
import OmatTiedotView, {
  type LuonnosState,
  type RaporttiState,
} from "~/views/subviews/omat.tiedot.view";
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
import YhteenvetoView from "./subviews/yhteenveto.view";

/**
 * Autotallennuksen väli. Muutokset kirjoitetaan enintään tämän tiheydellä,
 * jotta lomakkeen täyttämisestä ei synny kirjoitusta joka näppäinpainalluksesta.
 *
 * Kyseessä on väli (throttle), ei viive (debounce): ajastinta ei nollata
 * muutoksista, joten myös yhtäjaksoinen kirjoittaminen tallentuu säännöllisesti
 * — debouncella pitkä väli tarkoittaisi, ettei tauotta täyttävä opiskelija
 * tallentuisi lainkaan. Väli ei siksi myöskään ole ainoa turvaverkko: vaiheen
 * vaihtuminen ja poistuminen flushaavat odottavat muutokset heti.
 */
const AUTOTALLENNUS_VALI_MS = 10_000;

type StageDef = {
  title: string;
  views: View[];
  steps: Array<{
    label: string;
    views: View[];
    subViews?: View[];
  }>;
};
/**
 * Omat tiedot -näkymän alkutila. Sekä tutkinto-/osaamisalanimet
 * (`LocalizedString`) että päivämäärät (raaka ISO) välitetään lokalisoimattomina
 * ja muotoillaan vasta näkymässä aktiivisella UI-kielellä (`i18n.language`),
 * jotta ne vastaavat aina näkyvää kieltä myös kielen vaihtuessa asiakaspuolella
 * — eikä kielen vaihto vaadi loaderin revalidointia.
 */
export type OmatTiedotData = {
  luonnos: LuonnosState | null;
  raportti: RaporttiState | null;
};

const selectionToViews: Partial<Record<KoulutusTyyppi, View[]>> = {
  ammatillinenKoulutus: [View.AmmattiOpinnot],
  lukio: [View.LukioOpinnot],
  yliopisto: [View.YliopistoOpinnot],
  ammattikorkeakoulu: [View.AmmattiKorkeakouluOpinnot],
};

export default function OstuMainView({
  buildInfo,
  initialUpn,
  initialOmatTiedot,
  initialOmatTiedotLoadError = false,
  initialDraft = null,
  initialKyselyKieli = null,
  initialTallennetutEsitiedot = null,
}: {
  buildInfo?: string;
  /** Kirjautuneen käyttäjän `EntraUpn`; kehityksessä fallback mockiin. */
  initialUpn?: string;
  /** Omat tiedot -korttien alkutila. */
  initialOmatTiedot?: OmatTiedotData;
  /**
   * True, jos Omat tiedot -datan haku epäonnistui loaderissa (esim.
   * ProcessingApp alhaalla). Tällöin näkymää ei ohiteta, vaan näytetään
   * virhe + "Yritä uudelleen".
   */
  initialOmatTiedotLoadError?: boolean;
  /** Keskeneräinen istunto luonnoksesta jatkamista varten. */
  initialDraft?: IstunnonTila | null;
  /** Käyttäjän tallennettu kyselyn/raportin oletuskieli (`kysely_kieli`). */
  initialKyselyKieli?: Kieli | null;
  /**
   * Aiemmasta kyselystä muistetut esitiedot. Uusi kysely esitäytetään näillä,
   * jotta opiskelijan ei tarvitse syöttää opintojaan ja työkokemustaan
   * uudelleen. `liittyyTutkintoon`-merkinnät eivät sisälly: ne lasketaan aina
   * kohdetutkinnon perusteella Yhteenveto-sivulla.
   */
  initialTallennetutEsitiedot?:
    | (Omit<TallennetutEsitiedot, "esitiedot"> & { esitiedot: unknown })
    | null;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const uiKieli = (i18n.language?.slice(0, 2) || "fi") as Kieli;
  const belowPinThreshold = useMediaQuery(PIN_THRESHOLD_QUERY);
  const [selectedJatkoOpinnot, setSelectedJatkoOpinnot] = useState<KoulutusTyyppi[]>([]);
  const dynaamisetOpintoNakymat = useMemo(
    () => selectedJatkoOpinnot.flatMap((t) => selectionToViews[t] ?? []),
    [selectedJatkoOpinnot],
  );
  /**
   * Päättele valmiista profiilista, mitkä dynaamiset opintonäkymät kuuluvat
   * `views`-listaan. Ilman tätä vartiointiefekti (`views.includes`) pompauttaisi
   * esitäytetyn tai luonnoksesta palautetun näkymän pois, koska Opinnot-vaiheen
   * valintoja ei ole klikattu tällä istunnolla.
   */
  function paatteleJatkoOpinnot(profiili: OpiskelijaProfiiliInput | undefined): KoulutusTyyppi[] {
    const validTyypit = Object.keys(selectionToViews) as KoulutusTyyppi[];
    return Array.from(
      new Set(
        (profiili?.opinnot?.koulutukset ?? [])
          .map((k) => k?.tyyppi)
          .filter(
            (tt): tt is KoulutusTyyppi =>
              typeof tt === "string" && (validTyypit as string[]).includes(tt),
          ),
      ),
    );
  }
  const [loadingTutkinnot, setLoadingTutkinnot] = useState(false);
  const [tutkintoError, setTutkintoError] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState(View.Aloitus);
  const { setTitle, setActions } = useTopBar();
  const mainContentRef = useRef<HTMLDivElement>(null);
  const [tutkintoTiedot, setTutkintoData] = useState<TutkinnotResponse>([]);
  const [valittuTutkintoId, setValittuTutkintoId] = useState<number | null>(null);
  // Valittu profiili tutkinnon alla; ratkaisee käytettävän konfiguraation
  // (osaamisalat/nimikkeet/TOTSU). Nollataan kun tutkinto vaihtuu.
  const [valittuProfiiliId, setValittuProfiiliId] = useState<number | null>(null);
  const [valittuOsaamisalaKoodi, setValittuOsaamisalaKoodi] = useState<string | null>(null);
  // Opiskelijan valitsema tutkintonimike (osaamisala, nimike) -parina.
  // Nollataan kun tutkinto vaihtuu; nimikevalinta ajaa osaamisalan.
  const [valittuTutkintonimike, setValittuTutkintonimike] = useState<{
    tutkintonimikeArvo: string;
    osaamisalaKoodi: string | null;
  } | null>(null);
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
  /**
   * Tutkinto, joka esivalitaan uuteen kyselyyn. Odottaa tutkintoluettelon
   * latautumista: esivalinta tehdään vain jos tutkinto on yhä opiskelijalle
   * tarjottavien joukossa. Nollataan heti esivalinnan jälkeen, jottei
   * se palautuisi käyttäjän vaihdettua tutkintoa.
   */
  const [esivalittavaTutkintoId, setEsivalittavaTutkintoId] = useState<number | null>(null);
  /**
   * Näytetäänkö esitietovaiheessa ilmoitus siitä, että lomake on esitäytetty
   * aiemmin annetuilla esitiedoilla. Ilman ilmoitusta esitäyttö tapahtuu
   * hiljaisesti, eikä opiskelija huomaa tarkistaa vanhentuneita tietoja.
   * Asetetaan `handleStart`issa ja nollataan, kun ilmoitus suljetaan tai kun
   * kysely vaihtuu toiseen (luonnoksesta jatkaminen, paluu alkuun).
   */
  const [esitaytettyAiemmista, setEsitaytettyAiemmista] = useState(false);
  /**
   * Oma opintopolku -datasta tunnistettu osaamisala-koodi esivalintaa varten.
   * Poimitaan profiilin `opinnot.koulutukset`-listalta ensimmäinen
   * `ammatillinenKoulutus`, jolla on `osaamisala`-kenttä asetettuna (eli
   * opiskelija on valinnut tietyn osaamisalan). Koski-tuonti täyttää tämän
   * kentän automaattisesti silloin kun lähteenä on Oma opintopolku;
   * manuaalisessa esitietolomakkeen täytössä kenttä jää tyhjäksi eikä
   * esivalintaa tarvita.
   */
  const opintopolkuOsaamisalaKoodi = useMemo<string | null>(() => {
    const koulutukset = opiskelijaProfiili.opinnot?.koulutukset ?? [];
    for (const k of koulutukset) {
      if (k?.tyyppi !== "ammatillinenKoulutus") continue;
      const koodi = (k as { osaamisala?: { koodiarvo?: string } }).osaamisala?.koodiarvo;
      if (typeof koodi === "string" && koodi.length > 0) return koodi;
    }
    return null;
  }, [opiskelijaProfiili]);
  /**
   * Työkokemusvalinnan tila. Vastaus luetaan profiilista, jotta se säilyy
   * tallennuksen yli. Ennen kentän käyttöönottoa tallennetuissa profiileissa
   * sitä ei ole, jolloin turvaudutaan päättelyyn: rivejä on → vastaus oli
   * "Kyllä". Tyhjä lista jää tulkitsematta, koska se ei erota "ei
   * työkokemusta" -vastausta vastaamatta jättämisestä.
   */
  const efektiivinenOnTyokokemusta =
    opiskelijaProfiili.onTyokokemusta ??
    ((opiskelijaProfiili.tyokokemus?.length ?? 0) > 0 ? true : null);
  // Valittu tutkinto ja sen alta valittu profiili. Osaamisalat ja
  // tutkintonimikkeet luetaan profiilista, koska sama peruste voi tarjota eri
  // profiileilla eri karsinnan.
  const valittuTutkintoData = useMemo(
    () => tutkintoTiedot?.find((t) => t.id === valittuTutkintoId),
    [tutkintoTiedot, valittuTutkintoId],
  );
  const valittuProfiiliData = useMemo(
    () =>
      valittuProfiiliId != null
        ? valittuTutkintoData?.profiilit?.find((p) => p.id === valittuProfiiliId)
        : undefined,
    [valittuTutkintoData, valittuProfiiliId],
  );
  const views = useMemo(
    () => [
      View.Aloitus,
      View.OmatTiedot,
      View.AloitaKysely,
      View.Tutkinto,
      View.OpintopolkuHaku,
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
  // Kun keskeneräinen haastattelu avataan Omat tiedot -näkymästä,
  // haastattelunäkymä palauttaa aiemman keskustelun eikä aloita uutta säiettä.
  const [haastatteluResume, setHaastatteluResume] = useState<boolean>(false);
  const [openSurveyExit, setOpenSurveyExit] = useState<boolean>(false);
  const [openBackToPreInfo, setOpenBackToPreInfo] = useState<boolean>(false);
  const [openCreateReport, setOpenCreateReport] = useState<boolean>(false);
  const [pendingSurveyExit, setPendingSurveyExit] = useState<boolean>(false);
  const [pendingBackToPreInfo, setPendingBackToPreInfo] = useState<boolean>(false);
  const [pendingCreateReport, setPendingCreateReport] = useState<boolean>(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  // Kyselyn ja raportin kieli lukittuu "Aloita"-painalluksella ja on
  // erillinen käyttöliittymän kielestä. Tästä tilasta se välitetään
  // haastattelun aloitukseen (LLM tuottaa sisällön tällä kielellä) ja
  // tallentuu `istunnon_tila.kieli`:in. `null` = kyselyä ei ole aloitettu.
  // UI-kielen vaihto kesken kyselyn ei kosketa tätä.
  const [kyselyKieli, setKyselyKieli] = useState<Kieli | null>(null);
  // Kirjautunut käyttäjä ja Omat tiedot -korttien tila.
  const upn = initialUpn || MOCK_ENTRA_UPN;
  const luonnosKortti = initialOmatTiedot?.luonnos ?? null;
  const raporttiKortti = initialOmatTiedot?.raportti ?? null;
  // Omat tiedot -näkymässä on käyttäjälle merkityksellistä sisältöä vain, kun
  // tallennettu luonnos tai aiempi raportti on olemassa. Muuten sivu näyttäisi
  // vain yksittäisen "Aloita uusi kysely" -painikkeen, joten se ohitetaan
  // kokonaan ja käyttäjä siirtyy suoraan kyselyn aloitukseen.
  //
  // Poikkeus: jos Omat tiedot -datan haku epäonnistui (esim. ProcessingApp
  // alhaalla), emme tiedä onko käyttäjällä luonnosta/raporttia. Tällöin
  // näkymää EI saa ohittaa hiljaisesti — muuten mahdollinen tallennettu työ
  // jäisi käyttäjän ulottumattomiin ja hänet ohjattaisiin rikkinäiseen
  // kyselyn aloitukseen. Näytetään sen sijaan virhe + "Yritä uudelleen".
  const onOmatTiedotSisaltoa = Boolean(
    luonnosKortti || raporttiKortti || initialOmatTiedotLoadError,
  );
  // Optimistisen lukon versionumero käyttäjän istunnolle.
  const [istuntoVersion, setIstuntoVersion] = useState<number | undefined>(initialDraft?.version);
  const [openSaveFailed, setOpenSaveFailed] = useState<boolean>(false);
  /**
   * Autotallennuksen tila yläpalkin tilatekstiä varten. Ilman näkyvää
   * tilaa opiskelija ei voi luottaa siihen, että työ on todella tallessa —
   * eksplisiittinen Tallenna-painike hoiti tämän aiemmin.
   */
  const [tallennuksenTila, setTallennuksenTila] = useState<TallennuksenTila>("idle");
  /**
   * Kuittauksen uudelleennäytön avain. Peräkkäiset tallennukset päätyvät samaan
   * tilaan, joten ilman kasvavaa avainta indikaattori ei tietäisi, että kuittaus
   * on näytettävä uudelleen.
   */
  const [tallennusKuittaus, setTallennusKuittaus] = useState<number>(0);
  /** Aseta yläpalkin tallennustila ja nosta kuittaus näkyviin. */
  function naytaTallennuksenTila(tila: TallennuksenTila) {
    setTallennuksenTila(tila);
    setTallennusKuittaus((n) => n + 1);
  }
  const [autotallennusPaalla, setAutotallennusPaalla] = useState<boolean>(false);
  /** Kirjoittamattomia muutoksia — tarkistetaan poistuttaessa. */
  const tallentamattomiaRef = useRef<boolean>(false);
  const tallennusKaynnissaRef = useRef<boolean>(false);
  /** Odottava välitallennus; `null` kun ajastinta ei ole käynnissä. */
  const autotallennusAjastinRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Muutosten juokseva numero. Tallennus vie palvelimelle sen tilan, joka
   * vallitsi kirjoituksen alkaessa, joten kesken kirjoituksen tehdyt muutokset
   * eivät ole mukana. Laskurin avulla ne tunnistetaan eikä niitä merkitä
   * tallennetuiksi — muuten poistumisen flush ohittaisi ne ja viimeiset
   * näppäilyt katoaisivat.
   */
  const muutosLaskuriRef = useRef<number>(0);
  /**
   * Viimeksi onnistuneesti tallennetun sisällön allekirjoitus.
   *
   * Osa esitietonäkymistä kirjoittaa profiilin uudelleen jo kiinnittyessään
   * (esim. `OpinnotView` normalisoi kenttänsä), jolloin syntyy uusi objekti
   * ilman yhtään käyttäjän muutosta. Autotallennus seuraa objektin
   * identiteettiä, joten ilman sisältövertailua jokainen tällainen
   * uudelleenkirjoitus tuottaisi turhan kirjoituksen ja "Tallennettu"-
   * kuittauksen.
   */
  const viimeksiTallennettuRef = useRef<string | null>(null);
  /**
   * Tämä kysely on uusi ja korvaa käyttäjän aiemman luonnoksen.
   * Välitetään ensimmäiseen onnistuneeseen tallennukseen asti, jotta palvelin
   * erottaa korvaavan kyselyn vanhan luonnoksen päivityksestä: istuntoja on
   * yksi per käyttäjä, joten molemmat kirjoittuvat samaan riviin. Ilman tätä
   * eri kielellä aloitettu vanha luonnos hylkäisi tallennuksen kielilukolla
   * eikä uusi kysely tallentuisi koskaan.
   */
  const uusiKyselyRef = useRef<boolean>(false);
  // Kun raportti avataan Omat tiedot -näkymästä, ladataan tallennettu
  // raportti ilman LangGraph-säiettä.
  const [raporttiStoredMode, setRaporttiStoredMode] = useState<boolean>(false);

  /**
   * Tallennuspyynnön sisältö nykyisestä tilasta, ilman kirjoituksen
   * ohjauskenttiä (`version`, `uusiKysely`). Erillinen funktio siksi, että
   * samasta rungosta johdetaan sekä lähetettävä pyyntö että allekirjoitus,
   * jolla tunnistetaan onko sisältö jo tallessa.
   */
  function rakennaTallennettavaSisalto(): Omit<
    IstunnonTilaUpsertRequest,
    "version" | "uusiKysely"
  > {
    return {
      vaihe: currentView >= View.Haastattelu ? "haastattelu" : "esitietolomake",
      // Istuntoon lukittu kyselyn kieli, EI käyttöliittymän kieli.
      // Fallback UI-kieleen kattaa vain teoreettisen tilanteen, jossa istunto
      // tallentuisi ennen kielen lukitusta.
      kieli: kyselyKieli ?? uiKieli,
      tutkintoId: valittuTutkintoId ?? null,
      profiiliId: valittuProfiiliId ?? null,
      osaamisalaKoodi: valittuOsaamisalaKoodi ?? null,
      tutkintonimikeKoodi: valittuTutkintonimike?.tutkintonimikeArvo ?? null,
      // Tallenna viimeksi avoinna ollut esitietolomakkeen sivu
      // `View`-enumin nimenä, jotta luonnoksesta jatkaminen palaa samaan
      // vaiheeseen (kestää enumin uudelleenjärjestelyn, toisin kuin numeroarvo).
      esitietolomakeSivu: View[currentView],
      esitietolomake: opiskelijaProfiili,
    };
  }

  /**
   * Tallentaa keskeneräisen istunnon. Kokoaa nykyisestä tilasta
   * `IstunnonTilaUpsertRequest`-rungon ja kutsuu `saveIstuntoFn`-server-funktiota.
   * Palauttaa `true`, kun tallennus onnistui.
   *
   * Kutsutaan autotallennuksesta, joten funktio ei näytä käyttäjälle palautetta
   * — tallennuksen tila viestitään yläpalkin tilatekstillä ja virhetilanne vasta
   * poistuttaessa.
   */
  async function handleSave(versioOhitus?: number): Promise<boolean> {
    const sisalto = rakennaTallennettavaSisalto();
    const allekirjoitus = JSON.stringify(sisalto);
    const body: IstunnonTilaUpsertRequest = {
      ...sisalto,
      version: versioOhitus ?? istuntoVersion,
      uusiKysely: uusiKyselyRef.current || undefined,
    };
    try {
      const res = await invokeServerFn(saveIstuntoFn, { data: JSON.stringify(body) });
      if (res.ok) {
        const saved = await res.json().catch(() => null);
        if (saved && typeof saved.version === "number") {
          setIstuntoVersion(saved.version);
        }
        // Uusi kysely on nyt korvannut vanhan luonnoksen, joten kieli- ja
        // versiolukot palaavat voimaan seuraavista tallennuksista lähtien.
        uusiKyselyRef.current = false;
        viimeksiTallennettuRef.current = allekirjoitus;
        return true;
      }
      const virhe = await res.json().catch(() => null);
      // Versioristiriita tarkoittaa, että istuntoa on muutettu muualta
      // (tyypillisesti toinen välilehti). Autotallennus kirjoittaa usein, joten
      // konflikti on realistinen eikä siitä saa valittaa käyttäjälle: haetaan
      // tuore versio ja yritetään kerran uudelleen. Vain kerran, jottei
      // kahden välilehden kilpailusta synny loputonta silmukkaa.
      //
      // Uudelleenyritys tehdään vain versioristiriidasta. Myös kielilukko
      // vastaa 409:llä, mutta tuore versionumero ei korjaa sitä —
      // ilman koodin tarkistusta jokainen autotallennus lähettäisi kaksi
      // varmasti hylättävää pyyntöä.
      if (virhe?.koodi === "versioristiriita" && versioOhitus === undefined) {
        const tuoreVersio = await haeTuoreVersio();
        if (tuoreVersio !== null) return handleSave(tuoreVersio);
      }
      logger.warn("Istunnon tallennus epäonnistui:", res.status, virhe?.koodi ?? "");
      return false;
    } catch (e) {
      logger.error("Istunnon tallennus epäonnistui:", e);
      return false;
    }
  }

  /** Hae istunnon nykyinen versionumero palvelimelta versioristiriidan uudelleenyritykseen. */
  async function haeTuoreVersio(): Promise<number | null> {
    try {
      const res = await invokeServerFn(getIstuntoFn);
      if (!res.ok) return null;
      const istunto = await res.json().catch(() => null);
      return typeof istunto?.version === "number" ? istunto.version : null;
    } catch {
      return null;
    }
  }

  // Vältä vanhentunut closure: yläpalkin painikkeet ja ajastimet rakennetaan
  // effekteissä, joten ne kutsuvat aina tuoreinta tallennusfunktiota refin kautta.
  const handleSaveRef = useRef<(versioOhitus?: number) => Promise<boolean>>(async () => false);
  handleSaveRef.current = handleSave;

  /**
   * Suorita autotallennus ja päivitä yläpalkin tilateksti.
   *
   * Vain yksi tallennus kerrallaan: jos edellinen on yhä kesken, merkitään
   * muutokset odottaviksi ja ajastin hoitaa ne seuraavalla kierroksella.
   * Ilman tätä hidas verkko voisi saada vastaukset saapumaan väärässä
   * järjestyksessä, jolloin vanhempi sisältö ylikirjoittaisi uudemman.
   */
  async function suoritaAutotallennus(): Promise<boolean> {
    if (tallennusKaynnissaRef.current) return false;
    tallennusKaynnissaRef.current = true;
    const laskuriAlussa = muutosLaskuriRef.current;
    try {
      const ok = await handleSaveRef.current();
      if (ok) {
        // Kirjoituksen aikana tulleet muutokset eivät päässeet mukaan, joten
        // lippu jää päälle ja ne tallentuvat seuraavalla kierroksella.
        tallentamattomiaRef.current = muutosLaskuriRef.current !== laskuriAlussa;
        naytaTallennuksenTila("tallennettu");
      } else {
        naytaTallennuksenTila("virhe");
      }
      return ok;
    } finally {
      tallennusKaynnissaRef.current = false;
    }
  }
  const suoritaAutotallennusRef = useRef<() => Promise<boolean>>(async () => false);
  suoritaAutotallennusRef.current = suoritaAutotallennus;

  /**
   * Aktivoi autotallennus, kun opiskelija on ohittanut Tutkinto-vaiheen.
   *
   * Tutkinto on istunnon ankkuritieto, joten ennen sen valintaa
   * tallennus loisi nimettömän luonnoskortin Omat tiedot -näkymään. Käytännössä
   * ensimmäinen tallennus osuu siis heti Tutkinto-vaiheen jälkeen.
   */
  useEffect(() => {
    if (currentView > View.Tutkinto && currentView < View.Haastattelu) {
      setAutotallennusPaalla(true);
    }
  }, [currentView]);

  /**
   * Nollaa tilateksti raporttinäkymään siirryttäessä. Haastattelun viimeinen
   * kuittaus olisi muuten yhä tilassa, jolloin yläpalkki näyttäisi
   * "Tallennettu"-tekstin heti — ennen kuin raportti on valmis ja tallennettu.
   */
  useEffect(() => {
    if (currentView === View.Raportti) {
      setTallennuksenTila("idle");
    }
  }, [currentView]);

  /**
   * Autotallennus esitietovaiheessa.
   *
   * Viive kokoaa peräkkäiset näppäinpainallukset yhdeksi kirjoitukseksi.
   * Näkymän vaihtuminen on mukana riippuvuuksissa, joten vaiheesta toiseen
   * siirtyminen tallentaa myös `esitietolomakeSivu`n — sen varassa luonnoksesta
   * jatkaminen palaa oikeaan vaiheeseen.
   *
   * Riippuvuuslista on tarkoituksella laajempi kuin efektin runko lukee: se
   * määrittää, mikä tilamuutos käynnistää tallennuksen. Tallennettava sisältö
   * luetaan tuoreena refin takaa, joten arvoja ei käytetä suoraan.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: riippuvuudet ovat tallennuksen laukaisijoita, ei efektin lukemia arvoja
  useEffect(() => {
    if (!autotallennusPaalla) return;
    if (currentView < View.Tutkinto || currentView >= View.Haastattelu) return;
    if (valittuTutkintoId == null) return;
    // Näkymä on voinut kirjoittaa profiilin uudelleen ilman käyttäjän muutosta
    // (esim. `OpinnotView` normalisoi kenttänsä kiinnittyessään), jolloin
    // objekti on uusi mutta sisältö sama. Vertailu estää turhan kirjoituksen ja
    // yläpalkkiin ilmestyvän kuittauksen työstä, jota ei tehty.
    if (JSON.stringify(rakennaTallennettavaSisalto()) === viimeksiTallennettuRef.current) return;
    tallentamattomiaRef.current = true;
    muutosLaskuriRef.current += 1;
    // Ajastinta EI nollata eikä pureta muutoksen yhteydessä: se saa käydä
    // loppuun kerran käynnistettyään. Cleanupissa purkaminen tekisi tästä
    // debouncen, jolloin tauotta täyttävä opiskelija ei tallentuisi koskaan.
    if (autotallennusAjastinRef.current !== null) return;
    autotallennusAjastinRef.current = setTimeout(() => {
      autotallennusAjastinRef.current = null;
      void suoritaAutotallennusRef.current();
    }, AUTOTALLENNUS_VALI_MS);
  }, [
    autotallennusPaalla,
    currentView,
    valittuTutkintoId,
    valittuProfiiliId,
    valittuOsaamisalaKoodi,
    valittuTutkintonimike,
    opiskelijaProfiili,
  ]);

  /**
   * Jatka tallennetusta luonnoksesta. Palauttaa profiilin, tutkinnon ja kielen
   * istunnosta ja siirtyy oikeaan vaiheeseen.
   */
  async function jatkaLuonnoksesta() {
    const d = initialDraft;
    if (!d) {
      await handleStart();
      return;
    }
    // Palauta luonnokseen lukittu kyselyn kieli (`istunnon_tila.kieli`), jotta
    // haastattelu jatkuu samalla kielellä kuin se aloitettiin.
    // Käyttöliittymän kieltä EI vaihdeta eikä käyttäjän tallennettuja oletuksia
    // (ui_kieli / kysely_kieli) muuteta — valinnat ovat erillisiä.
    setKyselyKieli(d.kieli ?? null);
    // Luonnoksesta jatkaminen päivittää olemassa olevaa istuntoa, joten kieli-
    // ja versiolukot ovat voimassa heti ensimmäisestä tallennuksesta.
    uusiKyselyRef.current = false;
    // Luonnoksesta jatkaminen ei ole esitäyttöä: tutkinto tulee luonnoksesta
    // sellaisenaan, joten esivalintaa ei tehdä eikä esitäytöstä ilmoiteta.
    setEsivalittavaTutkintoId(null);
    setEsitaytettyAiemmista(false);
    const profiili = d.esitietolomake as OpiskelijaProfiiliInput | undefined;
    if (profiili) {
      setOpiskelijaProfiili(profiili);
    }
    if (typeof d.tutkintoId === "number") setValittuTutkintoId(d.tutkintoId);
    setValittuProfiiliId(typeof d.profiiliId === "number" ? d.profiiliId : null);
    setValittuOsaamisalaKoodi(d.osaamisalaKoodi ?? null);
    // Palauta tutkintonimike-pari luonnoksesta (osaamisala + arvo).
    setValittuTutkintonimike(
      d.tutkintonimikeKoodi
        ? { tutkintonimikeArvo: d.tutkintonimikeKoodi, osaamisalaKoodi: d.osaamisalaKoodi ?? null }
        : null,
    );
    setIstuntoVersion(d.version);
    // Navigoidaan heti oikeaan vaiheeseen ja ladataan tutkintoluettelo taustalla:
    // navigointi ei saa jäädä jumiin, jos tutkintojen haku (getTutkinnotFn) on
    // hidas/saavuttamaton.
    if (d.vaihe === "haastattelu" && d.threadId) {
      setHaastatteluResume(true);
      setThreadId(d.threadId);
      handleViewChange(View.Haastattelu);
    } else {
      setHaastatteluResume(false);
      // Palaa esitietolomakkeen viimeksi avoinna olleeseen sivuun. Johdetaan
      // ensin valitut jatko-opinnot tallennetusta profiilista, jotta dynaamiset
      // opintonäkymät ovat mukana `views`-listassa eikä vartiointiefekti
      // (views.includes) pompauta syvälinkitettyä näkymää pois.
      setSelectedJatkoOpinnot(paatteleJatkoOpinnot(profiili));
      const sivu = d.esitietolomakeSivu;
      const target =
        sivu && sivu in View ? (View[sivu as keyof typeof View] as View) : View.Tutkinto;
      handleViewChange(target);
    }
    void lataaTutkinnot();
  }

  /** Avaa aiemmin tallennettu raportti. */
  function avaaTallennettuRaportti() {
    setRaporttiStoredMode(true);
    setThreadId(null);
    handleViewChange(View.Raportti);
  }

  /**
   * Raporttinäkymän yläpalkin "Poistu"-painikkeen toiminta. Raportti on
   * tallennettu automaattisesti ja avattavissa uudelleen Omat tiedot
   * -näkymästä, joten poistuminen ei vaadi vahvistusta kummassakaan
   * moodissa. Kyselyn tila nollataan, jottei juuri päättynyt kysely jää
   * seuraavan aloituksen pohjaksi; `handleReset` myös lataa Omat tiedot
   * -kortit uudelleen, jolloin tuore raportti näkyy kortilla.
   */
  function handleReportExit() {
    handleReset();
    setCurrentView(View.OmatTiedot);
  }
  const handleReportExitRef = useRef<() => void>(() => {});
  handleReportExitRef.current = handleReportExit;

  /**
   * "Poistu"-toiminnon portti esitieto-/haastatteluvaiheessa. Tutkinto on
   * istunnon ankkuritieto: ilman valittua tutkintoa istunnosta ei
   * synny tallennuskelpoista luonnosta, joten poistumisvahvistus olisi turha.
   * Tällöin poistutaan suoraan; muuten varmistetaan dialogilla.
   */
  const requestSurveyExit = () => {
    if (valittuTutkintoId == null) {
      handleReset();
      return;
    }
    setOpenSurveyExit(true);
  };

  /**
   * Kirjoita odottavat muutokset heti ja peru ajastettu välitallennus.
   *
   * Autotallennus kirjoittaa vain 10 sekunnin välein, joten viime hetken muutos
   * voi olla yhä ajastimessa, kun opiskelija siirtyy seuraavaan vaiheeseen tai
   * painaa "Poistu". Kutsujalle kerrotaan, onnistuiko tallennus —
   * epäonnistuminen poistuttaessa johtaa Tallennus epäonnistui -dialogiin, jotta työ ei
   * katoa hiljaisesti.
   */
  async function flushTallennus(): Promise<boolean> {
    peruutaAjastettuTallennus();
    if (!tallentamattomiaRef.current && tallennuksenTila !== "virhe") return true;
    return suoritaAutotallennusRef.current();
  }
  const flushTallennusRef = useRef<() => Promise<boolean>>(async () => true);
  flushTallennusRef.current = flushTallennus;

  /** Peru odottava välitallennus, kun se on juuri korvattu tai kysely päättyy. */
  function peruutaAjastettuTallennus() {
    if (autotallennusAjastinRef.current !== null) {
      clearTimeout(autotallennusAjastinRef.current);
      autotallennusAjastinRef.current = null;
    }
  }

  // Ajastin elää efektin cleanupin ulkopuolella (ks. throttle-efekti), joten se
  // on purettava erikseen, ettei irronnut komponentti yritä tallentaa. Cleanup
  // käsittelee refiä suoraan eikä kutsu `peruutaAjastettuTallennus`ta, jottei
  // efekti saisi riippuvuutta joka renderillä vaihtuvaan funktioon.
  useEffect(() => {
    return () => {
      if (autotallennusAjastinRef.current !== null) {
        clearTimeout(autotallennusAjastinRef.current);
        autotallennusAjastinRef.current = null;
      }
    };
  }, []);
  // Refin kautta, jotta sekä yläpalkin nappi (effektissä rakennettu) että
  // näppäimistökäsittelijä (oma effekti) kutsuvat aina tuoreinta closurea.
  const requestSurveyExitRef = useRef<() => void>(() => {});
  requestSurveyExitRef.current = requestSurveyExit;

  // biome-ignore lint/correctness/useExhaustiveDependencies: handleViewChange luodaan joka renderöinnillä; napit rakennetaan uudelleen listattujen arvojen muuttuessa
  useEffect(() => {
    // Yläpalkin oikean reunan käyttäjävalikko (UserMenu) renderöidään suoraan
    // TopBarissa juuriloaderin `upn`-arvosta (SSR), joten sitä ei aseteta enää
    // tästä asiakaspuolen efektistä.

    // Aloitus: ei vasemman puolen toimintoja, vain UserMenu oikealla.
    if (currentView === View.Aloitus) {
      setActions(null);
      setTitle("Aimo");
      return;
    }
    // OmatTiedot: takaisin-painike ("<") yläpalkin vasemmassa reunassa, jolla
    // pääsee etusivulle (Aloitus). UserMenu pysyy oikealla.
    if (currentView === View.OmatTiedot) {
      setTitle("Aimo");
      setActions(
        <Button
          variant="text"
          size="medium"
          data-ostu="topbar"
          onClick={() => handleViewChange(View.Aloitus)}
          color="inherit"
          startIcon={<ChevronLeft />}
          disableRipple
          aria-label={t("nav.back")}
        />,
      );
      return;
    }
    if (currentView === View.AloitaKysely) {
      setTitle("Aimo");
      setActions(
        <Button
          variant="text"
          size="medium"
          data-ostu="topbar"
          onClick={() => handleViewChange(onOmatTiedotSisaltoa ? View.OmatTiedot : View.Aloitus)}
          color="inherit"
          startIcon={<ChevronLeft />}
          disableRipple
          aria-label={t("nav.back")}
        />,
      );
      return;
    }
    if (valittuTutkintoId && currentView > View.Tutkinto) {
      const tutkintoNimiLocalized = tutkintoTiedot?.find(
        (tutkinto) => tutkinto.id === valittuTutkintoId,
      )?.nimi;
      const otsikko = resolveLocalizedString(tutkintoNimiLocalized, uiKieli, "fi");
      setTitle(`Aimo / ${otsikko || ""}`);
    } else {
      setTitle("Aimo");
    }
    const isInterviewLoading = currentView === View.Haastattelu && !naytaHaastatteluEtenema;
    if (isInterviewLoading) {
      // Haastattelun lataus käynnissä — ei Poistu/Tallenna -painikkeita,
      // mutta UserMenu jää näkyviin (asetettu effektin alussa).
      setActions(null);
      return;
    }
    if (currentView >= View.Tutkinto && currentView < View.Raportti) {
      // Yläpalkin vasen reuna: "Poistu" ja sen vieressä
      // autotallennuksen tilateksti. UserMenu pidetään aina oikealla.
      //
      // Erillistä "Tallenna"-painiketta ei ole: esitietolomake tallentuu
      // automaattisesti, kuten haastattelukin. Tilateksti korvaa painikkeen
      // antaman varmistuksen siitä, että työ on tallessa.
      setActions(
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Button
            variant="text"
            size="medium"
            data-ostu="topbar"
            onClick={() => requestSurveyExitRef.current()}
            color="inherit"
            startIcon={<LogoutIcon />}
            disableRipple
            aria-label={t("nav.exit")}
          >
            {t("nav.exit")}
          </Button>
          <TallennuksenTilaIndikaattori tila={tallennuksenTila} kuittausAvain={tallennusKuittaus} />
        </Box>,
      );
    } else if (currentView === View.Raportti) {
      // Raporttinäkymän yläpalkin vasemmassa reunassa on
      // "Poistu"-painike (UserMenu pysyy aina oikealla). Raportti on jo
      // tallennettu automaattisesti, joten "Tallenna"-painiketta ei näytetä —
      // sen sijaan valmistunut raportti kuittaa tallennuksen samaan paikkaan
      // kuin esitieto- ja haastatteluvaiheessa.
      setActions(
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Button
            variant="text"
            size="medium"
            data-ostu="topbar"
            onClick={() => handleReportExitRef.current()}
            color="inherit"
            startIcon={<CloseRounded />}
            disableRipple
            aria-label={t("nav.exit")}
          >
            {t("nav.exit")}
          </Button>
          <TallennuksenTilaIndikaattori tila={tallennuksenTila} kuittausAvain={tallennusKuittaus} />
        </Box>,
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
    uiKieli,
    onOmatTiedotSisaltoa,
    tallennuksenTila,
    tallennusKuittaus,
  ]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: currentView on laukaisija – vieritys ylös ja fokus otsikkoon näkymän vaihtuessa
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
    setCurrentView(View.Aloitus);
    setKyselyKieli(null);
    setValittuTutkintoId(null);
    setValittuProfiiliId(null);
    setValittuOsaamisalaKoodi(null);
    setSelectedJatkoOpinnot([]);
    setOpiskelijaProfiili(EMPTY_PROFILE);
    setHaastatteluAskelIndeksi(0);
    setHaastatteluValmis(false);
    setNaytaHaastatteluEtenema(false);
    setIsCurrentViewValid(false);
    setThreadId(null);
    setHaastatteluResume(false);
    setRaporttiStoredMode(false);
    // Autotallennus koskee vain käynnissä olevaa kyselyä: ilman nollausta
    // seuraava kysely alkaisi "tallennettu"-tilatekstillä ja ajastin voisi
    // kirjoittaa aloitusnäkymässä. Odottava välitallennus on purettava
    // erikseen — muuten se kirjoittaisi juuri tyhjennetyn lomakkeen istuntoon.
    peruutaAjastettuTallennus();
    setAutotallennusPaalla(false);
    setTallennuksenTila("idle");
    setEsivalittavaTutkintoId(null);
    setEsitaytettyAiemmista(false);
    tallentamattomiaRef.current = false;
    // Lippu kuuluu kyselyn elinkaareen: aloitusnäkymään palattaessa seuraava
    // kysely asettaa sen itse (`handleStart`) tai jättää pois (luonnoksesta
    // jatkaminen). Jäänyt `true` ohittaisi lukot väärässä tilanteessa.
    uusiKyselyRef.current = false;
    viimeksiTallennettuRef.current = null;
    // Päivitä Omat tiedot -tila (luonnos/raportti) palatessa aloitusnäkymään,
    // jotta juuri tallennettu luonnos tai luotu raportti otetaan huomioon, kun
    // päätetään ohitetaanko Omat tiedot -näkymä seuraavalla aloituskerralla.
    router.invalidate();
  }
  function nollaaHaastatteluEtenema() {
    setHaastatteluAskelIndeksi(0);
    setHaastatteluValmis(false);
    setNaytaHaastatteluEtenema(false);
  }
  function renderoiNakyma() {
    switch (currentView) {
      case View.Aloitus:
        return (
          <AloitusView
            upn={upn}
            onStart={() => {
              if (onOmatTiedotSisaltoa) {
                handleViewChange(View.OmatTiedot);
              } else {
                void handleStart();
              }
            }}
          />
        );
      case View.OmatTiedot:
        return (
          <OmatTiedotView
            onAloita={async () => await handleStart()}
            luonnos={luonnosKortti}
            raportti={raporttiKortti}
            loadError={initialOmatTiedotLoadError}
            onRetry={() => router.invalidate()}
            onJatkaLuonnoksesta={() => {
              void jatkaLuonnoksesta();
            }}
            onAvaaRaportti={() => avaaTallennettuRaportti()}
          />
        );
      case View.AloitaKysely:
        return (
          <AloitaKyselyView
            defaultLanguage={initialKyselyKieli ?? undefined}
            onAloita={(surveyLanguage) => {
              // Kyselyn ja raportin kieli lukittuu tällä painalluksella.
              // Kieli on erillinen käyttöliittymän kielestä, joten
              // käyttöliittymän kieltä EI vaihdeta — lukittu arvo kuljetetaan
              // tilassa haastattelun aloitukseen ja `istunnon_tila.kieli`:in.
              setKyselyKieli(surveyLanguage);
              // Persistointi tehdään fire-and-forget — verkkokutsu EI saa estää
              // navigointia eikä jumittaa UI:ta, jos ProcessingApp on
              // hidas/saavuttamaton. Kirjoittaa vain `kysely_kieli`:n (kielen
              // oletus seuraavalle kyselylle); `ui_kieli` säilyy ennallaan.
              void tallennaKieli(surveyLanguage, "kysely");
              // Navigoidaan heti tutkintonäkymään ja annetaan sen oman tilan
              // (loading/error/onRetry) hoitaa haun. Aiempi `await lataaTutkinnot()`
              // ennen navigointia esti siirtymisen, jolloin 504/timeoutilla UI jäi
              // edelliseen näkymään (regressio).
              handleViewChange(View.Tutkinto);
              void lataaTutkinnot();
            }}
          />
        );
      case View.Tutkinto:
        return (
          <TutkintoView
            loading={loadingTutkinnot}
            error={!!tutkintoError}
            onRetry={() => {
              // Tutkintojen uudelleenlataus tyhjentää kaikki tutkintoon
              // sidotut valinnat (tutkinto/profiili/osaamisala/nimike), jottei
              // jää viittauksia mahdollisesti muuttuneeseen/poistuneeseen dataan.
              setValittuTutkintoId(null);
              setValittuProfiiliId(null);
              setValittuOsaamisalaKoodi(null);
              setValittuTutkintonimike(null);
              void lataaTutkinnot();
            }}
            tutkintoTiedot={tutkintoTiedot}
            valittuTutkintoId={valittuTutkintoId}
            onSelect={(id) => {
              setValittuTutkintoId(id);
              setValittuProfiiliId(null);
              setValittuOsaamisalaKoodi(null);
              setValittuTutkintonimike(null);
            }}
            valittuProfiiliId={valittuProfiiliId}
            onProfiiliSelect={(id) => setValittuProfiiliId(id)}
            valittuOsaamisalaKoodi={valittuOsaamisalaKoodi}
            onOsaamisalaSelect={(koodi) => setValittuOsaamisalaKoodi(koodi)}
            valittuTutkintonimike={valittuTutkintonimike}
            onTutkintonimikeSelect={(v) => setValittuTutkintonimike(v)}
            opintopolkuOsaamisalaKoodi={opintopolkuOsaamisalaKoodi}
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
      case View.OpintopolkuHaku:
        return (
          <OpintopolkuHakuView
            onValidityChange={setIsCurrentViewValid}
            opiskelijaProfiili={opiskelijaProfiili}
            setOpiskelijaProfiili={setOpiskelijaProfiili}
            valittuTutkintoId={valittuTutkintoId}
            valittuOsaamisalaKoodi={valittuOsaamisalaKoodi}
            setValittuOsaamisalaKoodi={setValittuOsaamisalaKoodi}
            setSelectedJatkoOpinnot={setSelectedJatkoOpinnot}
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
              setOpiskelijaProfiili((prev) => ({
                ...prev,
                onTyokokemusta: has,
                tyokokemus: has ? prev.tyokokemus : [],
              }));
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
                ? resolveLocalizedString(
                    tutkintoTiedot?.find((tutkinto) => tutkinto.id === valittuTutkintoId)?.nimi,
                    uiKieli,
                    "fi",
                  ) || undefined
                : undefined
            }
            osaamisalaName={
              valittuOsaamisalaKoodi
                ? resolveLocalizedString(
                    valittuProfiiliData?.osaamisalat?.find(
                      (osaamisala) =>
                        String(osaamisala.koodiarvo) === String(valittuOsaamisalaKoodi),
                    )?.nimi,
                    uiKieli,
                    "fi",
                  ) || undefined
                : undefined
            }
            tutkintonimikeName={
              valittuTutkintonimike
                ? resolveLocalizedString(
                    valittuProfiiliData?.tutkintonimikkeet?.find(
                      (n) =>
                        n.tutkintonimikeArvo === valittuTutkintonimike.tutkintonimikeArvo &&
                        String(n.osaamisalaKoodi ?? "") ===
                          String(valittuTutkintonimike.osaamisalaKoodi ?? ""),
                    )?.nimi,
                    uiKieli,
                    "fi",
                  ) || undefined
                : undefined
            }
          />
        );
      case View.Haastattelu:
        return (
          <HaastatteluView
            // Haastattelu tuotetaan istuntoon lukitulla
            // kielellä riippumatta käyttöliittymän kielestä.
            kieli={kyselyKieli ?? uiKieli}
            profiiliId={valittuProfiiliId}
            osaamisalaKoodi={valittuOsaamisalaKoodi}
            tutkintonimikeKoodi={valittuTutkintonimike?.tutkintonimikeArvo ?? null}
            opiskelijaProfiili={opiskelijaProfiili}
            threadId={threadId}
            resume={haastatteluResume}
            onThreadIdChange={(id) => setThreadId(id)}
            onValidityChange={setIsCurrentViewValid}
            onProgressStepChange={(idx) => setHaastatteluAskelIndeksi(idx)}
            onProgressVisibilityChange={(v) => setNaytaHaastatteluEtenema(v)}
            onProgressCompletedChange={(done) => setHaastatteluValmis(done)}
            onTopicsChange={(topics) => setHaastatteluAiheet(topics)}
            onTallennuksenTila={naytaTallennuksenTila}
          />
        );
      case View.Raportti:
        return (
          <RaporttiView
            threadId={threadId}
            storedMode={raporttiStoredMode}
            onTallennuksenTila={naytaTallennuksenTila}
          />
        );
    }
  }
  useEffect(() => {
    // Raporttinäkymästä voi poistua tai sen voi ladata uudelleen varoituksetta:
    // raportti on tallennettu automaattisesti ja avattavissa uudelleen
    // Omat tiedot -näkymästä.
    if (!(currentView >= View.Tutkinto) || currentView === View.Raportti) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || "").toLowerCase();
      const isRefresh = key === "f5" || (key === "r" && (e.ctrlKey || e.metaKey));
      if (isRefresh) {
        e.preventDefault();
        requestSurveyExitRef.current();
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
  /**
   * Esivalitse aiemmassa kyselyssä käytetty tutkinto, kun tutkintoluettelo on
   * saapunut.
   *
   * Luettelo on jo suodatettu opiskelijalle näytettäviin
   * tutkintoihin, joten pelkkä `find` riittää kelpoisuustarkistukseksi: poistettu,
   * vanhentunut tai uudella perusteversiolla korvattu tutkinto ei löydy, jolloin
   * valinta jää tyhjäksi ja opiskelija valitsee tutkinnon itse. Tästä ei
   * ilmoiteta erikseen.
   *
   * Esivalintaa ei voi tehdä `handleStart`issa, koska `lataaTutkinnot` on
   * tarkoituksella ei-blokkaava — luettelo saapuu vasta navigoinnin jälkeen.
   */
  useEffect(() => {
    if (esivalittavaTutkintoId == null || tutkintoTiedot.length === 0) return;
    const loytyy = tutkintoTiedot.some((tutkinto) => tutkinto.id === esivalittavaTutkintoId);
    if (loytyy) setValittuTutkintoId(esivalittavaTutkintoId);
    setEsivalittavaTutkintoId(null);
  }, [esivalittavaTutkintoId, tutkintoTiedot]);

  async function lataaTutkinnot() {
    setLoadingTutkinnot(true);
    setTutkintoError(null);
    try {
      const res = await invokeServerFn(getTutkinnotFn);
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `HTTP ${res.status}`);
      }
      const data: TutkinnotResponse = await res.json();
      setTutkintoData(data);
    } catch (e: unknown) {
      logger.error("Tutkintojen haku epäonnistui:", e);
      setTutkintoError((e instanceof Error && e.message) || "error");
    } finally {
      setLoadingTutkinnot(false);
    }
  }
  async function handleStart() {
    // Tuore kysely aloitetaan aina uutena haastatteluna (ei jatketa luonnosta).
    setHaastatteluResume(false);
    // Tämä kysely korvaa mahdollisen aiemman luonnoksen. Käyttäjä on jo
    // vahvistanut korvaamisen "Korvaa luonnos" -dialogissa, joten palvelimen
    // kieli- ja versiolukot eivät koske ensimmäistä tallennusta.
    uusiKyselyRef.current = true;
    // Edellisen kyselyn allekirjoitus ei kerro mitään tämän tilasta: esitäytetty
    // sisältö voi olla identtinen, mutta se on silti kirjoitettava uuteen
    // istuntoon.
    viimeksiTallennettuRef.current = null;

    // Esitäytä aiemmin annetuilla esitiedoilla, jotta opiskelijan ei tarvitse
    // syöttää opintojaan ja työkokemustaan uudelleen. Tutkintovalintaa ei
    // aseteta tässä: se esivalitaan vasta kun tutkintoluettelo on latautunut ja
    // tutkinto löytyy yhä siitä (ks. esivalinnan efekti alempana). Profiili,
    // osaamisala ja tutkintonimike valitaan aina uudelleen.
    const muistetut = initialTallennetutEsitiedot;
    if (muistetut?.esitiedot) {
      const profiili = muistetut.esitiedot as OpiskelijaProfiiliInput;
      setOpiskelijaProfiili(profiili);
      setSelectedJatkoOpinnot(paatteleJatkoOpinnot(profiili));
      setEsivalittavaTutkintoId(muistetut.tutkintoId ?? null);
      setEsitaytettyAiemmista(true);
    } else {
      setOpiskelijaProfiili(EMPTY_PROFILE);
      setSelectedJatkoOpinnot([]);
      setEsivalittavaTutkintoId(null);
      setEsitaytettyAiemmista(false);
    }
    setValittuTutkintoId(null);
    setValittuProfiiliId(null);
    setValittuOsaamisalaKoodi(null);
    setValittuTutkintonimike(null);

    handleViewChange(View.AloitaKysely);
    // Esiladataan tutkintoluettelo taustalla (ei estä navigointia); varsinainen
    // lataus + virhe/retry hoidetaan Tutkinto-näkymässä, johon siirrytään
    // AloitaKysely-näkymän "Aloita"-painalluksella.
    void lataaTutkinnot();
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
    // Omat tiedot -kortit (luonnos/raportti) tulevat home-loaderista
    // SSR:n yhteydessä. SPA ei muuten lataa niitä uudelleen, joten samassa
    // istunnossa juuri luotu raportti tai tallennettu luonnos ei näkyisi ilman
    // koko sivun uudelleenlatausta. Revalidoidaan loader, kun palataan Omat tiedot
    // -näkymään, jotta tuore tila näkyy heti.
    if (view === View.OmatTiedot) {
      router.invalidate();
    }
  }
  useEffect(() => {
    if (!views.includes(currentView)) {
      setCurrentView(View.Opinnot);
    }
  }, [views, currentView]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: riippuvuudet ovat laukaisijoita – vieritys ylös näkymän tai etenemäpalkin vaihtuessa
  useEffect(() => {
    const content = document.getElementById("app-scroll") ?? document.getElementById("app-content");
    if (content) content.scrollTop = 0;
  }, [currentView, naytaHaastatteluEtenema]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: riippuvuudet ovat laukaisijoita – overflow palautetaan ja asetetaan uudelleen asettelun vaihtuessa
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
        View.OpintopolkuHaku,
        View.Opinnot,
        ...dynaamisetOpintoNakymat,
        View.LuvatKortit,
        View.TyokokemusValinta,
        View.Tyokokemus,
        View.Yhteenveto,
      ],
      steps: [
        {
          label: "SuoritettavaTutkinto",
          views: [View.Tutkinto],
          subViews: [View.Tutkinto],
        },
        {
          label: "Opinnot",
          views: [View.Opinnot],
          subViews: [View.OpintopolkuHaku, View.Opinnot, ...dynaamisetOpintoNakymat],
        },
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
      const steps = STAGE_FLOW[0].steps.map((s) => s.label);
      let stepIndex = 0;
      if (view === View.Tutkinto) {
        stepIndex = 0;
      } else if ([View.OpintopolkuHaku, View.Opinnot, ...dynaamisetOpintoNakymat].includes(view)) {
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
    const steps = STAGE_FLOW[1].steps.map((s) => s.label);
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: deriveStage luodaan joka renderöinnillä ja lukee vain listattuja arvoja
  const currentStage: IndicatorStage = useMemo(
    () => deriveStage(currentView),
    [
      currentView,
      dynaamisetOpintoNakymat,
      haastatteluAskelIndeksi,
      haastatteluValmis,
      haastatteluAiheet,
    ],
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
  const showLandingBar =
    currentView === View.Aloitus ||
    currentView === View.OmatTiedot ||
    currentView === View.AloitaKysely;
  const buildLabel = currentView === View.Aloitus ? formatBuildLabel(buildInfo) : null;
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
          // Vaiheen vaihtuminen flushaa odottavat muutokset heti, jottei
          // autotallennuksen 10 sekunnin väli jätä juuri täytettyä sivua
          // kirjoittamatta, jos opiskelija poistuu siirtymän jälkeen.
          //
          // Yhteenvedosta eteenpäin tämä on myös esitietojen tallennuksen turvaverkko:
          // haastattelun aloitus (aloitaHaastattelu) persistoi esitiedot vasta
          // onnistuneen LLM-kutsun jälkeen, joten ilman tätä keskeneräinen työ
          // katoaisi, jos aloitus epäonnistuu tai aikakatkeaa. Flush tehdään
          // ennen `handleViewChangea`, joten se osuu vielä
          // "esitietolomake"-vaiheeseen (currentView = Yhteenveto).
          const yhteenvedosta = currentView === View.Yhteenveto;
          void (async () => {
            await flushTallennusRef.current();
            if (yhteenvedosta) {
              // Haastatteluvaiheessa istunnon versiota kasvattaa palvelinpuoli
              // (aloitus + reaaliaikatallennus), joten nollataan client-puolen
              // versio, ettei haastattelun aikainen Poistu lähetä vanhentunutta
              // versiota ja törmää 409:ään.
              setIstuntoVersion(undefined);
            }
          })();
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
                ...([View.Aloitus, View.OmatTiedot, View.AloitaKysely, View.Haastattelu].includes(
                  currentView,
                )
                  ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }
                  : {}),
              }}
            >
              {/* Esitäytön ilmoitus koskee koko esitietovaihetta, joten se
                  renderöidään näkymien ulkopuolella — muuten sama palkki pitäisi
                  toistaa jokaisessa esitietoalinäkymässä erikseen. Opintopolku-
                  haussa on jo oma info-palkki hakupäivästä, eikä kahta
                  allekkaista Alertia kannata näyttää. */}
              {esitaytettyAiemmista &&
                STAGE_FLOW[0].views.includes(currentView) &&
                currentView !== View.OpintopolkuHaku && (
                  <EsitaytonIlmoitus
                    paivitetty={initialTallennetutEsitiedot?.paivitettyAt}
                    onClose={() => setEsitaytettyAiemmista(false)}
                  />
                )}

              {renderoiNakyma()}

              <TallennaKyselyDialog
                open={openSurveyExit}
                onClose={() => setOpenSurveyExit(false)}
                onExit={async () => {
                  // Kysely on jo tallentunut automaattisesti, joten dialogi
                  // vain vahvistaa poistumisen. Flushataan silti ajastimessa
                  // odottavat muutokset; jos kirjoitus epäonnistuu, näytetään
                  // Tallennus epäonnistui -dialogi eikä poistuta hiljaisesti.
                  const ok = await flushTallennus();
                  setOpenSurveyExit(false);
                  if (ok) {
                    setPendingSurveyExit(true);
                  } else {
                    setOpenSaveFailed(true);
                  }
                }}
                onExited={() => {
                  if (pendingSurveyExit) {
                    setPendingSurveyExit(false);
                    handleReset();
                  }
                }}
              />

              <ConfirmationDialog
                open={openSaveFailed}
                onClose={() => setOpenSaveFailed(false)}
                onConfirm={async () => {
                  // "Yritä uudelleen" — onnistuessa poistutaan.
                  const ok = await suoritaAutotallennusRef.current();
                  setOpenSaveFailed(false);
                  if (ok) setPendingSurveyExit(true);
                }}
                onTertiary={() => {
                  // "Poistu tallentamatta".
                  setOpenSaveFailed(false);
                  setPendingSurveyExit(true);
                }}
                onExited={() => {
                  if (pendingSurveyExit) {
                    setPendingSurveyExit(false);
                    handleReset();
                  }
                }}
                title={t("dialogs.tallennusEpaonnistui.title")}
                bodyLines={[t("dialogs.tallennusEpaonnistui.text")]}
                cancelLabel={t("dialogs.common.cancel")}
                tertiaryLabel={t("dialogs.tallennusEpaonnistui.exitWithoutSave")}
                confirmLabel={t("dialogs.tallennusEpaonnistui.retry")}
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
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getUTCDate();
  const month = d.getUTCMonth() + 1;
  const year = d.getUTCFullYear();
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `v ${pad(day)}.${pad(month)}.${year} ${pad(hours)}:${pad(minutes)}Z`;
}
