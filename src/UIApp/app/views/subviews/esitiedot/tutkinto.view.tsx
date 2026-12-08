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

import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import SearchIcon from "@mui/icons-material/Search";
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import type { Kieli, LocalizedString, OpiskelijaProfiili, TutkinnotResponse } from "@ostu/models";
import {
  OpiskelijaProfiili as OpiskelijaProfiiliSchema,
  resolveLocalizedString,
} from "@ostu/models";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import { eperusteetWebPerusteUrl, eperusteetWebTotsuUrl } from "~/admin/eperusteetWebUrls";
import ErrorState from "~/components/ErrorState";
import { ThemedCircularProgress } from "~/components/ThemedCircularProgress";
import {
  fieldsetFormControlSx,
  focusFirstError,
  shakeErrorElements,
  type ViewProps,
} from "~/types/view.props";
import { useFeatureFlags } from "~/utils/featureFlags";
import { TEST_PROFILES } from "~/views/subviews/esitiedot/utils/testProfiles";

/**
 * Muotoile perusteen `voimaantulo`-aikamerkki (epoch ms) muotoon `pp.kk.vvvv`.
 * Käytetään pelkkää suomalaista formaattia kielestä riippumatta, koska kyseessä
 * on Suomen viranomaislähde (Opetushallitus) ja tutkintokortin päivämäärä
 * näytetään aina samassa muodossa. Palauttaa tyhjän merkkijonon, jos aikamerkki
 * on `null` tai virheellinen.
 */
function formatVoimaantulo(epochMs: number | null | undefined): string {
  if (epochMs == null || !Number.isFinite(epochMs)) return "";
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * Sentinel-arvo osaamisala-dropdownin "Ei vielä valittu" -valinnalle.
 * Tyhjä alkutila käyttää arvoa "" ja varsinainen "Ei vielä valittu" tätä
 * sentinel-arvoa, jotta MUI Selectin `onChange` laukeaa myös silloin kun
 * käyttäjä valitsee "Ei vielä valittu". Muuten value pysyisi tyhjänä (""), MUI
 * tulkitsisi valinnan ei-muutokseksi (`value === newValue`) eikä laukaisisi
 * `onChange`:a → kenttä jäisi tyhjäksi. Sentinel ei koskaan poistu
 * komponentista: parentille välitetään aina `null`.
 */
const OSAAMISALA_EI_VALITTU = "__ei_viela_valittu__";

/**
 * Sentinel-arvo tutkintonimike-dropdownin "Ei vielä valittu" -valinnalle. Sama
 * logiikka kuin {@link OSAAMISALA_EI_VALITTU}: erottaa alustamattoman tilan ("")
 * aidosta "Ei vielä valittu" -valinnasta.
 */
const TUTKINTONIMIKE_EI_VALITTU = "__nimike_ei_viela_valittu__";

/** Komposiittiavain (osaamisala, nimike) -parille opiskelijan valinnassa. */
function tutkintonimikeKey(osaamisalaKoodi: string | null, tutkintonimikeArvo: string): string {
  return `${osaamisalaKoodi ?? ""}:${tutkintonimikeArvo}`;
}

interface TutkintoViewProps extends ViewProps {
  tutkintoTiedot?: TutkinnotResponse;
  valittuTutkintoId: number | null;
  onSelect: (id: number) => void;
  /** Valitun profiilin id tutkinnon alla, tai null kun ei valittu. */
  valittuProfiiliId?: number | null;
  onProfiiliSelect?: (id: number | null) => void;
  onQuickStart?: (profile: OpiskelijaProfiili) => void;
  onQuickStartToForm?: (profile: OpiskelijaProfiili) => void;
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  triggerValidation?: number;
  /** UI-only: valittu osaamisala (koodi) tai null kun "Ei vielä valittu". */
  valittuOsaamisalaKoodi?: string | null;
  onOsaamisalaSelect?: (koodi: string | null) => void;
  /**
   * Valittu tutkintonimike (osaamisala, nimike) -parina tai null.
   * Kun tutkinnolla on tarjolla tutkintonimikkeitä, opiskelija valitsee nimikkeen
   * omasta pudotusvalikostaan. Jos nimike on kytketty osaamisalaan, valinta ajaa
   * osaamisalavalinnan automaattisesti ja erillinen osaamisaladropdown piilotetaan.
   */
  valittuTutkintonimike?: { tutkintonimikeArvo: string; osaamisalaKoodi: string | null } | null;
  onTutkintonimikeSelect?: (
    valinta: { tutkintonimikeArvo: string; osaamisalaKoodi: string | null } | null,
  ) => void;
  /**
   * Opintopolku-datasta tunnistettu osaamisala-koodi (Koski / Oma opintopolku).
   * Kun annettu ja kyseinen osaamisala löytyy valitun tutkinnon
   * osaamisalalistalta, dropdown esivalitsee sen automaattisesti. Esivalinta ei
   * lukitse osaamisalaa — käyttäjä voi vaihtaa sen tai valita "Ei vielä valittu".
   */
  opintopolkuOsaamisalaKoodi?: string | null;
}
export default function TutkintoView({
  tutkintoTiedot,
  loading,
  error,
  onRetry,
  valittuTutkintoId,
  onSelect,
  valittuProfiiliId = null,
  onProfiiliSelect,
  onValidityChange,
  onQuickStart,
  onQuickStartToForm,
  triggerValidation,
  valittuOsaamisalaKoodi = null,
  onOsaamisalaSelect,
  valittuTutkintonimike = null,
  onTutkintonimikeSelect,
  opintopolkuOsaamisalaKoodi = null,
}: TutkintoViewProps) {
  const { t, i18n } = useTranslation();
  /**
   * Tutkintovalitsimen näytön kieli seuraa käyttöliittymän nykyistä i18n-kieltä.
   * Resolvoidaan `LocalizedString`-arvot tähän kieleen ja käytetään suomea
   * fallback-kielenä, kuten muuallakin sovelluksessa.
   */
  const uiKieli = (i18n.language?.slice(0, 2) || "fi") as Kieli;
  const resolveTutkintoNimi = (value: LocalizedString | null | undefined) =>
    resolveLocalizedString(value, uiKieli, "fi");
  const { showStudentProfiles, showTutkinnotTools } = useFeatureFlags();
  const [showSelectionError, setShowSelectionError] = useState(false);
  // Näytetäänkö pakollisen profiilivalinnan virhe (useita profiileja, ei valittu).
  const [showProfiiliError, setShowProfiiliError] = useState(false);
  const [searchTerm, setSearchTerm] = useState<string>("");
  /**
   * "Ei vielä valittu" on aito valinta dropdownissa, ei
   * lähtötila. Tällä flagilla erotetaan "käyttäjä ei ole vielä avannut
   * dropdownia" (touched=false → kenttä tyhjänä, Seuraava disabloitu) vs.
   * "käyttäjä valitsi Ei vielä valittu" (touched=true, koodi=null → kenttä
   * näyttää 'Ei vielä valittu', Seuraava enabloitu). Resetoituu kun tutkinto
   * vaihtuu, jotta käyttäjä joutuu tekemään uuden valinnan.
   */
  const [osaamisalaTouched, setOsaamisalaTouched] = useState(false);
  const [showOsaamisalaError, setShowOsaamisalaError] = useState(false);
  // Onko opiskelija tehnyt eksplisiittisen tutkintonimikevalinnan.
  const [nimikeTouched, setNimikeTouched] = useState(false);
  const [showNimikeError, setShowNimikeError] = useState(false);
  const handleRadioChange = (id: number | null) => {
    if (id !== null) {
      onSelect(id);
      setShowSelectionError(false);
      // Nollaa profiili- ja osaamisalavalinnat kun käyttäjä vaihtaa tutkintoa:
      // sekä parent-state että local touched-flagit, jotta käyttäjä
      // joutuu tekemään uudet eksplisiittiset valinnat uudelle tutkinnolle.
      onProfiiliSelect?.(null);
      onOsaamisalaSelect?.(null);
      onTutkintonimikeSelect?.(null);
      setShowProfiiliError(false);
      setOsaamisalaTouched(false);
      setShowOsaamisalaError(false);
      setNimikeTouched(false);
      setShowNimikeError(false);
    }
  };
  const filteredTutkinnot = useMemo(() => {
    const list = tutkintoTiedot ?? [];
    const resolve = (v: LocalizedString | null | undefined) =>
      resolveLocalizedString(v, uiKieli, "fi");
    const q = searchTerm.trim().toLowerCase();
    // Haku osuu nimeen, perusteen id:hen ja tutkintonimikkeisiin — kukin
    // kenttä (ja jokainen tutkintonimike) tarkistetaan erikseen, jottei haku
    // osu vahingossa yhdistetyn merkkijonon sanarajojen yli.
    const matches = !q
      ? list
      : list.filter((tutkinto) => {
          if (resolve(tutkinto.nimi).toLowerCase().includes(q)) return true;
          if (tutkinto.id != null && String(tutkinto.id).includes(q)) return true;
          if (tutkinto.diaarinumero?.toLowerCase().includes(q)) return true;
          // Nimikkeet ovat tutkinnon profiileissa; haku osuu mihin tahansa
          // profiilin tutkintonimikkeeseen.
          return (tutkinto.profiilit ?? []).some((p) =>
            (p.tutkintonimikkeet ?? []).some((n) => resolve(n.nimi).toLowerCase().includes(q)),
          );
        });
    // Näytä tutkinnot aakkosjärjestyksessä (a→ö) näytön kielen mukaan.
    // Kopioidaan ennen sorttausta, jottei props-listaa mutatoida.
    return [...matches].sort((a, b) => resolve(a.nimi).localeCompare(resolve(b.nimi), uiKieli));
  }, [tutkintoTiedot, searchTerm, uiKieli]);
  /**
   * Valittu tutkinto profiileineen. Data tulee `getTutkinnotFn`-server-funktiolta,
   * joka hakee sen ProcessingAppin `/api/internal/tutkinnot`-reitiltä
   * (LocalizedString-nimet).
   */
  const valittuTutkinto =
    valittuTutkintoId != null
      ? (tutkintoTiedot ?? []).find((t) => t.id === valittuTutkintoId)
      : undefined;
  const profiilit = valittuTutkinto?.profiilit ?? [];
  // Opiskelija valitsee tutkinnon alta käytettävän profiilin. Jos profiileja on
  // vain yksi, se valitaan automaattisesti (ks. esivalintaefekti alla).
  const valittuProfiili =
    valittuProfiiliId != null ? profiilit.find((p) => p.id === valittuProfiiliId) : undefined;
  // Osaamisalat ja tutkintonimikkeet luetaan valitusta profiilista eikä
  // tutkinnosta: sama peruste voi tarjota eri profiileilla eri karsinnan.
  const osaamisalat = valittuProfiili?.osaamisalat ?? [];
  /**
   * Osaamisala-pudotusvalikossa on valittavaa, kun valitulla profiililla on
   * osaamisaloja. Vain tällöin kenttä on aktiivinen ja vaatii eksplisiittisen
   * valinnan.
   */
  const osaamisalaValintaKaytossa = osaamisalat.length > 0;
  const onOsaamisaloja = osaamisalat.length > 0;
  // Profiilivalinta on pakollinen vain kun profiileja on enemmän kuin yksi;
  // yhden profiilin tapauksessa se esivalitaan eikä käyttäjältä kysytä.
  const profiiliValintaKaytossa = profiilit.length > 1;
  /**
   * **Osaamisala rajaa tutkintonimikkeet**, ei päinvastoin. Opiskelija valitsee
   * ensin osaamisalan, ja tutkintonimike-pudotusvalikko näyttää vain valittuun
   * osaamisalaan kytketyt nimikkeet (sekä mahdolliset osaamisalattomat).
   * Osaamisalattomalle tutkinnolle (litteä tapaus) näytetään koko nimikelista
   * heti.
   */
  const naytettavatNimikkeet = useMemo(() => {
    const kaikki = valittuProfiili?.tutkintonimikkeet ?? [];
    if (kaikki.length === 0) return [];
    // Litteä tapaus: ei osaamisaloja → koko lista valittavissa.
    if (!onOsaamisaloja) return kaikki;
    // Osaamisaloja on, mutta opiskelija ei ole vielä lukinnut osaamisalaa
    // (null = "Ei vielä valittu") → ei nimikkeitä tarjolla.
    if (valittuOsaamisalaKoodi == null) return [];
    return kaikki.filter(
      (n) => n.osaamisalaKoodi === valittuOsaamisalaKoodi || n.osaamisalaKoodi == null,
    );
  }, [valittuProfiili, onOsaamisaloja, valittuOsaamisalaKoodi]);
  /**
   * Kenttien näkyvyys (UX-yksinkertaistus): osaamisala- ja tutkintonimike-kentät
   * näytetään vain kun niissä on aidosti valittavaa. Näin esim. "Ei vielä
   * valittu" -osaamisala piilottaa tutkintonimikekentän kokonaan (sitä ei
   * tarvitse täyttää), eikä litteille/osaamisalattomille tutkinnoille tai ennen
   * profiilivalintaa näytetä turhia lukittuja kenttiä.
   */
  const naytaOsaamisalaKentta = osaamisalaValintaKaytossa;
  const naytaNimikeKentta = naytettavatNimikkeet.length > 0;
  /**
   * Koko sivu on valid vasta kun (a) tutkinto on valittu, (b) jos
   * osaamisalavalinta on käytössä, käyttäjä on tehnyt eksplisiittisen valinnan
   * (myös "Ei vielä valittu" käy), ja (c) jos tutkintonimike-kenttä näytetään,
   * myös nimike on valittu. Ainoan vaihtoehdon tapauksessa osaamisala/nimike
   * esivalitaan automaattisesti (ks. esivalintaefektit alla), jolloin valinta on
   * jo tehty eikä käyttäjältä kysytä.
   */
  const nimikeRequired = naytaNimikeKentta;
  const isProfiiliValid = !profiiliValintaKaytossa || valittuProfiiliId != null;
  const isOsaamisalaValid = !osaamisalaValintaKaytossa || osaamisalaTouched;
  const isNimikeValid = !nimikeRequired || nimikeTouched;
  const isViewValid = !!valittuTutkintoId && isProfiiliValid && isOsaamisalaValid && isNimikeValid;
  useEffect(() => {
    onValidityChange?.(isViewValid);
  }, [onValidityChange, isViewValid]);
  // Esivalitse ainoa profiili automaattisesti, jottei käyttäjältä kysytä turhaa
  // valintaa yhden profiilin tutkinnoille.
  useEffect(() => {
    if (valittuTutkintoId == null) return;
    if (valittuProfiiliId != null) return;
    if (profiilit.length === 1) onProfiiliSelect?.(profiilit[0].id);
  }, [valittuTutkintoId, valittuProfiiliId, profiilit, onProfiiliSelect]);
  // Esivalitse ainoa osaamisala automaattisesti (UX): jos profiililla on vain
  // yksi osaamisala, opiskelijalta ei kysytä erikseen. Ei ylikirjoita käyttäjän
  // tekemää valintaa eikä "Ei vielä valittu" -valintaa (osaamisalaTouched).
  useEffect(() => {
    if (valittuProfiiliId == null) return;
    if (osaamisalaTouched) return;
    if (valittuOsaamisalaKoodi != null) return;
    if (osaamisalat.length === 1) {
      onOsaamisalaSelect?.(osaamisalat[0].koodiarvo);
      setOsaamisalaTouched(true);
    }
  }, [
    valittuProfiiliId,
    osaamisalaTouched,
    valittuOsaamisalaKoodi,
    osaamisalat,
    onOsaamisalaSelect,
  ]);
  // Esivalitse ainoa tutkintonimike automaattisesti (UX): kun tarjolla on tasan
  // yksi nimike (esim. yksi osaamisala → yksi nimike), valinta tehdään puolesta.
  // Merkitään kenttä samalla kosketetuksi (kuten osaamisala-esivalinnassa), jotta
  // `isNimikeValid` muuttuu heti todeksi eikä jää odottamaan parent-prop:n
  // round-trippiä — muuten "Seuraava"-painike voisi jäädä lukkoon.
  useEffect(() => {
    if (valittuTutkintonimike != null) return;
    if (nimikeTouched) return;
    if (naytettavatNimikkeet.length === 1) {
      const n = naytettavatNimikkeet[0];
      onTutkintonimikeSelect?.({
        tutkintonimikeArvo: n.tutkintonimikeArvo,
        osaamisalaKoodi: n.osaamisalaKoodi,
      });
      setNimikeTouched(true);
    }
  }, [valittuTutkintonimike, nimikeTouched, naytettavatNimikkeet, onTutkintonimikeSelect]);
  /**
   * Kun valittu tutkinto vaihtuu tai opintopolku-koodi annetaan, ja
   * koodi vastaa jotain valitun tutkinnon osaamisalaa, esivalitsemme sen
   * automaattisesti ja merkitsemme käyttäjän tehneen valinnan (touched=true),
   * jotta `Seuraava`-nappi enabloituu ilman ylimääräistä klikkausta. Esivalinta
   * **ei lukitse** valintaa — käyttäjä voi vaihtaa toisen osaamisalan tai
   * valita "Ei vielä valittu".
   *
   * Ajetaan vain kun (a) parent ei vielä ole asettanut osaamisalaa eikä
   * käyttäjä ole koskenut dropdowniin, ja (b) opintopolku-koodi löytyy
   * tarjottavien osaamisalojen joukosta (pääkäyttäjän osaamisalarajauksen
   * jälkeen).
   */
  useEffect(() => {
    if (!opintopolkuOsaamisalaKoodi) return;
    if (osaamisalaTouched) return;
    if (valittuOsaamisalaKoodi != null) return;
    if (osaamisalat.length === 0) return;
    const match = osaamisalat.find((o) => o.koodiarvo === opintopolkuOsaamisalaKoodi);
    if (!match) return;
    onOsaamisalaSelect?.(match.koodiarvo);
    setOsaamisalaTouched(true);
  }, [
    opintopolkuOsaamisalaKoodi,
    osaamisalat,
    valittuOsaamisalaKoodi,
    osaamisalaTouched,
    onOsaamisalaSelect,
  ]);
  /**
   * Kun tutkintonimike on jo valittuna parentin tilassa (esim. luonnoksen
   * palautus), merkitään kenttä kosketetuksi, jottei pakollinen nimikevalinta
   * jää lukitsemaan "Seuraava"-painiketta pelkän palautuksen takia. Osaamisalan
   * vaihtuessa nimike nollataan (arvo null) → tämä efekti ei aseta touched-tilaa.
   */
  useEffect(() => {
    if (valittuTutkintonimike != null) setNimikeTouched(true);
  }, [valittuTutkintonimike]);
  useEffect(() => {
    if (!triggerValidation) return;
    if (!valittuTutkintoId) {
      setShowSelectionError(true);
    }
    if (valittuTutkintoId && !isProfiiliValid) setShowProfiiliError(true);
    if (valittuTutkintoId && !isOsaamisalaValid) setShowOsaamisalaError(true);
    if (valittuTutkintoId && !isNimikeValid) setShowNimikeError(true);
    requestAnimationFrame(() => {
      shakeErrorElements();
      focusFirstError();
    });
  }, [triggerValidation, valittuTutkintoId, isProfiiliValid, isOsaamisalaValid, isNimikeValid]);
  /**
   * Tutkintolista on rajattu maksimikorkeuteen ja vieritetään (ks. lista-Stack
   * alla). Kun käyttäjä valitsee tutkinnon, kortti laajenee profiili-,
   * osaamisala- ja tutkintonimikevalikoilla ja voi jäädä osittain vieritysalueen
   * alapuolelle. Vieritetään valittu kortti näkyviin, jotta koko valinta-alue on
   * tavoitettavissa ilman manuaalista vieritystä. `block: "start"` kiinnittää
   * kortin yläreunan näkyviin, jolloin sen alla olevat valikot paljastuvat.
   */
  const selectedCardRef = useRef<HTMLLabelElement | null>(null);
  useEffect(() => {
    if (valittuTutkintoId == null) return;
    const el = selectedCardRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(raf);
  }, [valittuTutkintoId]);
  const SHOW_STUDENT_PROFILES = showStudentProfiles;
  type OpiskelijaProfiiliInput = z.input<typeof OpiskelijaProfiiliSchema>;
  const [selectedProfile, setSelectedProfile] = useState<OpiskelijaProfiiliInput | null>(null);
  const [selectedProfileLabel, setSelectedProfileLabel] = useState<string | null>(null);
  const [profiiliJsonTeksti, setProfileJsonText] = useState<string>("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const parseAndValidateProfile = (): OpiskelijaProfiili | null => {
    if (!valittuTutkintoId) {
      onValidityChange?.(false);
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(profiiliJsonTeksti);
      const validated = OpiskelijaProfiiliSchema.safeParse(parsed);
      if (!validated.success) {
        setJsonError("Virheellinen profiili");
        return null;
      }
      setJsonError(null);
      return validated.data;
    } catch (e: unknown) {
      setJsonError(e instanceof Error ? e.message : "JSON-virhe");
      return null;
    }
  };
  /**
   * Yhteinen sx select-kentille. Tausta asetetaan reunan piirtävälle
   * `.MuiOutlinedInput-root`-elementille, jolloin täyttö noudattaa reunaviivan
   * pyöristystä (teeman 12px). Lisäksi suljetaan outline-fieldsetin
   * label-loven yläsiirtymä (oletus top: -5px) ja legend: koska kentillä ei ole
   * kelluvaa labelia, ilman tätä reunan pyöristetyt yläkulmat jäisivät ~5px
   * taustan kulmien yläpuolelle eivätkä osuisi kohdakkain.
   */
  const selectFieldSx = {
    "& .MuiOutlinedInput-root": {
      backgroundColor: "background.paper",
    },
    "& .MuiOutlinedInput-notchedOutline": {
      top: 0,
    },
    "& .MuiOutlinedInput-notchedOutline legend": {
      display: "none",
    },
  } as const;
  /**
   * Osaamisala-pudotusvalikko renderöitynä valitun tutkintokortin
   * sisälle. Renderöidään vain kun valitulla profiililla on osaamisaloja
   * ({@link naytaOsaamisalaKentta}); muutoin kenttää ei näytetä lainkaan.
   */
  const renderOsaamisalaField = () => {
    // Arvon valinta: valittu osaamisala → koodiarvo; "Ei vielä valittu" →
    // sentinel; alkutila → "" (placeholder näytetään renderValuessa).
    const selectValue =
      valittuOsaamisalaKoodi != null
        ? valittuOsaamisalaKoodi
        : osaamisalaTouched
          ? OSAAMISALA_EI_VALITTU
          : "";
    const showError = showOsaamisalaError && !osaamisalaTouched;
    return (
      <FormControl fullWidth error={showError} {...(showError && { "data-error-shake": true })}>
        <FormLabel
          htmlFor="osaamisala-select"
          error={showError}
          sx={{
            typography: "h4",
            mb: 1.5,
            display: "block",
            color: showError ? "error.main" : "text.primary",
            "&.Mui-focused": { color: showError ? "error.main" : "text.primary" },
          }}
        >
          {t("tutkinto.osaamisalaHeading")}
        </FormLabel>
        <TextField
          id="osaamisala-select"
          select
          fullWidth
          error={showError}
          value={selectValue}
          onChange={(e) => {
            setOsaamisalaTouched(true);
            setShowOsaamisalaError(false);
            // Osaamisala rajaa nimikkeet: kun osaamisala vaihtuu, aiempi
            // nimikevalinta ei välttämättä enää kuulu uuteen osaamisalaan →
            // nollataan se ja pakotetaan uusi valinta.
            onTutkintonimikeSelect?.(null);
            setNimikeTouched(false);
            setShowNimikeError(false);
            const v = e.target.value;
            // Sentinel tai tyhjä = "Ei vielä valittu" → null. Mikä
            // tahansa muu arvo on osaamisalan koodiarvo.
            onOsaamisalaSelect?.(v === OSAAMISALA_EI_VALITTU || v === "" ? null : String(v));
          }}
          SelectProps={{
            // Tyhjä alkutila näyttää vaimennetun placeholderin; sentinel = "Ei
            // vielä valittu"; muu = osaamisalan nimi (+ mahdollinen nimike).
            displayEmpty: true,
            renderValue: (val: unknown) => {
              if (val === OSAAMISALA_EI_VALITTU) return t("tutkinto.osaamisalaNotYet");
              if (val === "" || val == null) {
                return (
                  <Box component="span" sx={{ color: "text.secondary" }}>
                    {t("tutkinto.osaamisalaPlaceholder")}
                  </Box>
                );
              }
              const found = osaamisalat.find((o) => o.koodiarvo === String(val));
              if (!found) return String(val);
              const nimi = resolveLocalizedString(found.nimi, uiKieli, "fi");
              return found.tutkintonimike ? `${nimi} (${found.tutkintonimike})` : nimi;
            },
          }}
          sx={selectFieldSx}
        >
          <MenuItem value={OSAAMISALA_EI_VALITTU}>{t("tutkinto.osaamisalaNotYet")}</MenuItem>
          {osaamisalat.map((o) => {
            // Koodiarvo = Opetushallituksen Koodistopalvelun `osaamisala`-koodi.
            // Tutkintonimike-suffix lisätään, jos `Osaamisala.tutkintonimike` on
            // täytetty (perusteen tutkintonimike on kytketty osaamisalaan).
            const nimi = resolveLocalizedString(o.nimi, uiKieli, "fi");
            const label = o.tutkintonimike ? `${nimi} (${o.tutkintonimike})` : nimi;
            return (
              <MenuItem key={o.koodiarvo} value={o.koodiarvo}>
                {label}
              </MenuItem>
            );
          })}
        </TextField>
        {showError && (
          <FormHelperText error role="alert">
            {t("tutkinto.errors.osaamisalaRequired")}
          </FormHelperText>
        )}
      </FormControl>
    );
  };
  /**
   * Tutkintonimike-pudotusvalikko renderöitynä valitun tutkintokortin
   * sisälle, osaamisala-valinnan alisteisena. Renderöidään vain kun tarjolla on
   * valittuun osaamisalaan kytkettyjä nimikkeitä ({@link naytaNimikeKentta}) —
   * jos osaamisala on "Ei vielä valittu", kenttää ei näytetä lainkaan eikä sitä
   * tarvitse täyttää.
   */
  const renderTutkintonimikeField = () => {
    // "Ei vielä valittu" -vaihtoehto näytetään vain litteässä (osaamisalattomassa)
    // tapauksessa kun nimikkeitä on useampi; muuten nimike on aito pakollinen
    // valinta tai ainoa vaihtoehto on jo esivalittu.
    const naytaEiValittu = !onOsaamisaloja && naytettavatNimikkeet.length > 1;
    const valittuKey =
      valittuTutkintonimike != null
        ? tutkintonimikeKey(
            valittuTutkintonimike.osaamisalaKoodi,
            valittuTutkintonimike.tutkintonimikeArvo,
          )
        : null;
    const selectValue =
      valittuKey != null
        ? valittuKey
        : nimikeTouched && naytaEiValittu
          ? TUTKINTONIMIKE_EI_VALITTU
          : "";
    const showError = showNimikeError && !nimikeTouched;
    const valitseParista = (key: string | null) => {
      setNimikeTouched(true);
      setShowNimikeError(false);
      if (key == null || key === "" || key === TUTKINTONIMIKE_EI_VALITTU) {
        onTutkintonimikeSelect?.(null);
        return;
      }
      const found = naytettavatNimikkeet.find(
        (n) => tutkintonimikeKey(n.osaamisalaKoodi, n.tutkintonimikeArvo) === key,
      );
      if (!found) return;
      onTutkintonimikeSelect?.({
        tutkintonimikeArvo: found.tutkintonimikeArvo,
        osaamisalaKoodi: found.osaamisalaKoodi,
      });
    };
    return (
      <FormControl fullWidth error={showError} {...(showError && { "data-error-shake": true })}>
        <FormLabel
          htmlFor="tutkintonimike-select"
          error={showError}
          sx={{
            typography: "h4",
            mb: 1.5,
            display: "block",
            color: showError ? "error.main" : "text.primary",
            "&.Mui-focused": { color: showError ? "error.main" : "text.primary" },
          }}
        >
          {t("tutkinto.tutkintonimikeHeading")}
        </FormLabel>
        <TextField
          id="tutkintonimike-select"
          select
          fullWidth
          error={showError}
          value={selectValue}
          onChange={(e) => valitseParista(String(e.target.value))}
          SelectProps={{
            displayEmpty: true,
            renderValue: (val: unknown) => {
              if (val === TUTKINTONIMIKE_EI_VALITTU) return t("tutkinto.tutkintonimikeNotYet");
              if (val === "" || val == null) {
                return (
                  <Box component="span" sx={{ color: "text.secondary" }}>
                    {t("tutkinto.tutkintonimikePlaceholder")}
                  </Box>
                );
              }
              const found = naytettavatNimikkeet.find(
                (n) => tutkintonimikeKey(n.osaamisalaKoodi, n.tutkintonimikeArvo) === String(val),
              );
              return found ? resolveLocalizedString(found.nimi, uiKieli, "fi") : "";
            },
          }}
          sx={selectFieldSx}
        >
          {naytaEiValittu && (
            <MenuItem value={TUTKINTONIMIKE_EI_VALITTU}>
              {t("tutkinto.tutkintonimikeNotYet")}
            </MenuItem>
          )}
          {naytettavatNimikkeet.map((n) => {
            const key = tutkintonimikeKey(n.osaamisalaKoodi, n.tutkintonimikeArvo);
            return (
              <MenuItem key={key} value={key}>
                {resolveLocalizedString(n.nimi, uiKieli, "fi")}
              </MenuItem>
            );
          })}
        </TextField>
        {showError && (
          <FormHelperText error role="alert">
            {t("tutkinto.errors.tutkintonimikeRequired")}
          </FormHelperText>
        )}
      </FormControl>
    );
  };
  if (loading) {
    return (
      <Container maxWidth="lg" sx={{ py: 6 }}>
        <Stack spacing={2} alignItems="center">
          <Typography variant="subPageTitle" component="h1">
            {t("tutkinto.loading")}
          </Typography>
          <ThemedCircularProgress />
        </Stack>
      </Container>
    );
  }
  if (error) {
    return (
      <Container maxWidth="md" sx={{ py: 2 }}>
        <ErrorState message={t("tutkinto.loadError")} onRetry={onRetry} />
      </Container>
    );
  }
  // Lataus onnistui, mutta yhtään opiskelijalle valittavissa olevaa tutkintoa ei
  // ole määritelty (pääkäyttäjä ei ole konfiguroinut tutkintoja). Tämä ei ole
  // virhe vaan tyhjä tila: hakukenttä ja tyhjä valintalista olisivat
  // harhaanjohtavia, joten näytetään selkeä ohje olla yhteydessä ylläpitoon.
  if ((tutkintoTiedot ?? []).length === 0) {
    return (
      <Container maxWidth="md" sx={{ py: 6 }}>
        <Stack spacing={2} alignItems="center">
          <Typography variant="subPageTitle" component="h1">
            {t("preInformation.basicInfoTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ textAlign: "center" }}>
            {t("tutkinto.noneConfigured")}
          </Typography>
        </Stack>
      </Container>
    );
  }
  return (
    <Box
      sx={{
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        py: 6,
        gap: SHOW_STUDENT_PROFILES ? 8 : 0,
      }}
    >
      <Container maxWidth="md">
        <Stack spacing={4} alignItems="center" sx={{ width: "100%" }}>
          <Box sx={{ width: "100%", maxWidth: 854, mx: "auto" }}>
            <Typography variant="subPageTitle" component="h1" sx={{ mb: 2 }}>
              {t("preInformation.basicInfoTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              * = {t("common.required")}
            </Typography>
            <TextField
              fullWidth
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              label={t("tutkinto.search")}
              placeholder={t("tutkinto.searchPlaceholder")}
              sx={{
                mb: 3,
                "& .MuiOutlinedInput-root": { borderRadius: 0.5 },
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              }}
            />
            <FormControl
              component="fieldset"
              {...(showSelectionError && { "data-error-shake": true })}
              sx={fieldsetFormControlSx(showSelectionError)}
              required
              error={showSelectionError}
            >
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                spacing={1}
                sx={{ mb: 1.5 }}
              >
                <FormLabel component="legend" required sx={{ typography: "h4" }}>
                  {t("tutkinto.select")}
                  <span style={visuallyHidden}> ({t("common.required")})</span>
                </FormLabel>
                {showTutkinnotTools && (
                  <Tooltip title={t("tutkinto.reload")}>
                    <span>
                      <IconButton
                        onClick={() => onRetry?.()}
                        disabled={loading}
                        aria-label={t("tutkinto.reload")}
                        size="small"
                      >
                        <RefreshRoundedIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                )}
              </Stack>
              <RadioGroup
                aria-required="true"
                name="tutkinto"
                value={valittuTutkintoId ?? ""}
                sx={{ alignItems: "stretch", width: "100%" }}
              >
                {/* Lista rajataan maksimikorkeuteen ja vieritetään, jotta sivun
                    korkeus pysyy hillittynä myös pitkillä tutkintolistoilla
                    (UX-palaute). `pr` jättää tilaa vierityspalkille, jotta se ei
                    peitä korttien reunoja. Kun tutkinto on valittu, kortti
                    laajenee dropdowneilla → poistetaan sisäinen korkeusrajoitus,
                    jotta käyttäjä ei jää jumiin pieneen vieritysalueeseen vaan
                    koko valinta-alue mahtuu näkyviin ja sivu vierittyy normaalisti. */}
                <Stack
                  spacing={1.5}
                  sx={
                    valittuTutkintoId == null
                      ? {
                          maxHeight: { handheld: 440, desktop: 600 },
                          overflowY: "auto",
                          pr: 1,
                        }
                      : undefined
                  }
                >
                  {filteredTutkinnot.map((tutkinto) => {
                    // Voimaantulo luetaan suoraan perusteen
                    // `voimassaoloAlkaa`-kentästä (epoch ms) → muotoillaan
                    // `pp.kk.vvvv`. Datalähde on yhtenäisesti ePerusteet-cache.
                    const voimaantulo = formatVoimaantulo(tutkinto.voimaantulo);
                    const isSelected = valittuTutkintoId === tutkinto.id;
                    // Tunniste-suffiksi: ensisijaisesti diaarinumero, ja jos sitä
                    // ei ole, palataan perusteen id:hen (haku osuu molempiin).
                    const tunniste =
                      tutkinto.diaarinumero ?? (tutkinto.id != null ? String(tutkinto.id) : "");
                    // Ihmisluettava ePerusteet-verkkosivu (uusi välilehti).
                    // ePerusteet-linkki perustuu perusteen id:hen. TOTSU on nyt
                    // tutkintotason jaettua dataa (sama kaikille profiileille),
                    // joten myös TOTSU-linkki on tutkintokohtainen (ei
                    // profiilikohtainen) ja näytetään perusteen linkin vieressä.
                    const perusteUrl =
                      tutkinto.id != null
                        ? eperusteetWebPerusteUrl(String(tutkinto.id), uiKieli)
                        : null;
                    // TOTSU on tutkintotason jaettua dataa: linkki näytetään
                    // kun tutkinnolle on määritetty toteuttamissuunnitelma.
                    const totsuUrl = tutkinto.totsuId
                      ? eperusteetWebTotsuUrl(tutkinto.totsuId, uiKieli)
                      : null;
                    return (
                      <FormControlLabel
                        key={tutkinto.id}
                        ref={isSelected ? selectedCardRef : undefined}
                        value={tutkinto.id ?? ""}
                        control={<Radio />}
                        labelPlacement="start"
                        onChange={() => handleRadioChange(tutkinto.id)}
                        label={
                          <Box sx={{ minWidth: 0 }}>
                            {/* Otsikkorivi: tutkinnon nimi + voimaantulo vasemmalla.
                                ePerusteet-/TOTSU-linkit (HELPER_SHOW_TUTKINNOT_TOOLS)
                                pelkkinä ikoneina kortin oikeassa yläkulmassa. */}
                            <Box
                              sx={{
                                display: "flex",
                                alignItems: "flex-start",
                                justifyContent: "space-between",
                                gap: 1,
                              }}
                            >
                              <Box sx={{ minWidth: 0 }}>
                                <Typography>
                                  {resolveTutkintoNimi(tutkinto.nimi)}
                                  {tunniste ? ` (${tunniste})` : ""}
                                </Typography>
                                {voimaantulo && (
                                  <Typography
                                    color="text.secondary"
                                    sx={{ mt: 0.25 }}
                                    variant="body2"
                                  >
                                    {t("tutkinto.voimaantulo", { date: voimaantulo })}
                                  </Typography>
                                )}
                              </Box>
                              {showTutkinnotTools && isSelected && (perusteUrl || totsuUrl) && (
                                <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                                  {perusteUrl && (
                                    <Tooltip title={t("tutkinto.avaaEperusteet")}>
                                      <IconButton
                                        size="small"
                                        aria-label={t("tutkinto.avaaEperusteet")}
                                        onClick={(e) => {
                                          // Estä radion valinta linkkiä klikatessa ja
                                          // avaa sivu itse uuteen välilehteen.
                                          e.preventDefault();
                                          e.stopPropagation();
                                          window.open(perusteUrl, "_blank", "noopener,noreferrer");
                                        }}
                                        onMouseDown={(e) => e.stopPropagation()}
                                      >
                                        <OpenInNewIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                  {totsuUrl && (
                                    <Tooltip title={t("tutkinto.avaaTotsu")}>
                                      <IconButton
                                        size="small"
                                        aria-label={t("tutkinto.avaaTotsu")}
                                        onClick={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          window.open(totsuUrl, "_blank", "noopener,noreferrer");
                                        }}
                                        onMouseDown={(e) => e.stopPropagation()}
                                      >
                                        <OpenInNewIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                </Stack>
                              )}
                            </Box>
                            {/* Profiili-, osaamisala- ja tutkintonimikevalinnat
                                valitun (vihreän) tutkintokortin sisällä.
                                Pysäytetään klikkien kuplinta, jottei kortin
                                radio-label kaappaa valikon klikkauksia. */}
                            {isSelected && (
                              <Stack
                                spacing={3}
                                onClick={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                sx={{ mt: 2 }}
                              >
                                {/* Profiilivalinta näytetään vain kun profiileja
                                    on enemmän kuin yksi; ainoa profiili
                                    esivalitaan automaattisesti eikä sitä kysytä. */}
                                {profiiliValintaKaytossa && (
                                  <Box {...(showProfiiliError && { "data-error-shake": true })}>
                                    <FormLabel
                                      htmlFor="profiili-select"
                                      error={showProfiiliError}
                                      // Estä ulomman pakollisen FormControlin
                                      // (tutkintovalinta) periytyvä tähti — tähti on
                                      // jo otsikkotekstissä.
                                      required={false}
                                      sx={{
                                        typography: "h4",
                                        mb: 1.5,
                                        display: "block",
                                        color: showProfiiliError ? "error.main" : "text.primary",
                                        "&.Mui-focused": {
                                          color: showProfiiliError ? "error.main" : "text.primary",
                                        },
                                      }}
                                    >
                                      {t("tutkinto.profiiliHeading")}
                                    </FormLabel>
                                    <TextField
                                      id="profiili-select"
                                      select
                                      fullWidth
                                      error={showProfiiliError}
                                      value={
                                        valittuProfiiliId != null ? String(valittuProfiiliId) : ""
                                      }
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        onProfiiliSelect?.(v === "" ? null : Number(v));
                                        setShowProfiiliError(false);
                                        // Profiilin vaihto nollaa osaamisala-/nimikevalinnat.
                                        onOsaamisalaSelect?.(null);
                                        onTutkintonimikeSelect?.(null);
                                        setOsaamisalaTouched(false);
                                        setNimikeTouched(false);
                                        setShowOsaamisalaError(false);
                                        setShowNimikeError(false);
                                      }}
                                      SelectProps={{
                                        displayEmpty: true,
                                        renderValue: (val: unknown) => {
                                          if (val === "" || val == null) {
                                            return (
                                              <Box
                                                component="span"
                                                sx={{ color: "text.secondary" }}
                                              >
                                                {t("tutkinto.profiiliPlaceholder")}
                                              </Box>
                                            );
                                          }
                                          const found = profiilit.find(
                                            (p) => String(p.id) === String(val),
                                          );
                                          return found
                                            ? resolveLocalizedString(found.nimi, uiKieli, "fi")
                                            : "";
                                        },
                                      }}
                                      sx={selectFieldSx}
                                    >
                                      {profiilit.map((p) => (
                                        <MenuItem key={p.id} value={String(p.id)}>
                                          {resolveLocalizedString(p.nimi, uiKieli, "fi")}
                                        </MenuItem>
                                      ))}
                                    </TextField>
                                    {showProfiiliError && (
                                      <FormHelperText error role="alert">
                                        {t("tutkinto.errors.profiiliRequired")}
                                      </FormHelperText>
                                    )}
                                  </Box>
                                )}
                                {naytaOsaamisalaKentta && renderOsaamisalaField()}
                                {naytaNimikeKentta && renderTutkintonimikeField()}
                              </Stack>
                            )}
                          </Box>
                        }
                        sx={(theme) => ({
                          width: "100%",
                          m: 0,
                          px: 2,
                          py: 1.25,
                          borderRadius: 1,
                          border: `1px solid ${
                            isSelected ? theme.palette.primary.main : theme.palette.outlineVariant
                          }`,
                          backgroundColor: isSelected
                            ? theme.palette.secondaryContainer
                            : theme.palette.background.paper,
                          justifyContent: "space-between",
                          alignItems: "center",
                          transition: theme.transitions.create(
                            ["background-color", "border-color"],
                            { duration: theme.transitions.duration.shortest },
                          ),
                          "&:hover": {
                            backgroundColor: isSelected
                              ? theme.palette.secondaryContainer
                              : theme.palette.action.hover,
                          },
                          "& .MuiFormControlLabel-label": {
                            flex: 1,
                            minWidth: 0,
                          },
                        })}
                      />
                    );
                  })}
                  {filteredTutkinnot.length === 0 && (
                    <Typography color="text.secondary">{t("tutkinto.noMatches")}</Typography>
                  )}
                </Stack>
              </RadioGroup>
              {showSelectionError && (
                <FormHelperText error role="alert">
                  {t("tutkinto.errors.required")}
                </FormHelperText>
              )}
            </FormControl>
          </Box>
        </Stack>
      </Container>

      {SHOW_STUDENT_PROFILES && (
        <Box
          sx={{
            width: "100vw",
            ml: "calc(50% - 50vw)",
            mr: "calc(50% - 50vw)",
            py: 0,
          }}
        >
          <Box sx={{ width: "100%", maxWidth: 1000, mx: "auto", px: 3 }}>
            <Card variant="outlined" sx={{ borderStyle: "dashed", borderColor: "red" }}>
              <CardContent>
                <Typography variant="h4" display="block">
                  Testaa valmiilla profiililla
                </Typography>
                <Typography variant="body" display="block" sx={{ mt: 0.5, mb: 3 }}>
                  Valitse tutkinto ensin, sitten aloita haastattelu valitulla profiililla.
                </Typography>
                <Stack
                  direction={{ handheld: "column", desktop: "row" }}
                  spacing={1}
                  useFlexGap
                  flexWrap="wrap"
                >
                  {TEST_PROFILES.map((p) => (
                    <Button
                      key={p.id}
                      variant={
                        selectedProfileLabel === `${p.id}: ${p.label}` ? "contained" : "outlined"
                      }
                      size="small"
                      onClick={() => {
                        setSelectedProfile(p.profile);
                        setSelectedProfileLabel(`${p.id}: ${p.label}`);
                        setProfileJsonText(JSON.stringify(p.profile, null, 2));
                        setJsonError(null);
                      }}
                      disabled={!valittuTutkintoId}
                      sx={{
                        textTransform: "none",
                        minWidth: 0,
                        px: 1.5,
                        py: 0.25,
                        fontSize: { handheld: "0.75rem", desktop: "1rem" },
                        borderRadius: 12,
                      }}
                      aria-label={`Valitse profiili: ${p.id}: ${p.label}`}
                    >
                      {`${p.id}: ${p.label}`}
                    </Button>
                  ))}
                </Stack>

                {!!selectedProfile && (
                  <Box sx={{ mt: 2 }}>
                    <Typography variant="body" component="p" sx={{ fontWeight: 700, mb: 1 }}>
                      Valittu profiili{selectedProfileLabel ? `: ${selectedProfileLabel}` : ""}
                    </Typography>
                    <TextField
                      value={profiiliJsonTeksti}
                      onChange={(e) => {
                        setProfileJsonText(e.target.value);
                        setJsonError(null);
                      }}
                      multiline
                      minRows={8}
                      fullWidth
                      error={!!jsonError}
                      helperText={jsonError ?? ""}
                      slotProps={{
                        input: {
                          inputProps: { maxLength: 2048 },
                          style: {
                            fontFamily:
                              'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                          },
                          spellCheck: false,
                        },
                      }}
                    />
                    <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap", gap: 1 }}>
                      <Button
                        variant="contained"
                        size="small"
                        onClick={() => {
                          const profile = parseAndValidateProfile();
                          if (!profile) return;
                          onQuickStart?.(profile);
                        }}
                        disabled={!valittuTutkintoId}
                        sx={{ fontSize: { handheld: "1rem", desktop: "1.25rem" } }}
                      >
                        Siirry yhteenvetoon
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        onClick={() => {
                          const profile = parseAndValidateProfile();
                          if (!profile) return;
                          onQuickStartToForm?.(profile);
                        }}
                        disabled={!valittuTutkintoId}
                        sx={{ fontSize: { handheld: "1rem", desktop: "1.25rem" } }}
                      >
                        Siirry lomakkeelle
                      </Button>
                      <Button
                        variant="text"
                        size="small"
                        onClick={() => {
                          setSelectedProfile(null);
                          setSelectedProfileLabel(null);
                          setProfileJsonText("");
                          setJsonError(null);
                        }}
                        sx={{ fontSize: { handheld: "1rem", desktop: "1.25rem" } }}
                      >
                        Tyhjennä valinta
                      </Button>
                    </Stack>
                  </Box>
                )}
              </CardContent>
            </Card>
          </Box>
        </Box>
      )}
    </Box>
  );
}
