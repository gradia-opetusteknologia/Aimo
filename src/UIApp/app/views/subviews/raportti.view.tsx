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

import PictureAsPdfRounded from "@mui/icons-material/PictureAsPdfRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import {
  Box,
  Button,
  CircularProgress,
  Container,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import {
  type Kieli,
  type LocalizedString,
  type OsaamisTaso,
  type RaporttiData,
  type RaporttiOsaAlue,
  type RaporttiOsaaminenKohta,
  type RaporttiOsaaminenKohtaGroupType,
  type RaporttiOsaaminenKohtaUnitType,
  type RaporttiResponse,
  type RaporttiYtoTiedot,
  resolveLocalizedString,
} from "@ostu/models";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { getRaporttiOmaFn, getRaporttiPdfFn, muodostaRaporttiFn } from "~/api/serverFns/raportti";
import ErrorState from "~/components/ErrorState";
import type { TallennuksenTila } from "~/components/feedback/tallennuksen.tila";
import { Dot, DoubleDot, OutlineDot } from "~/components/skill/SkillDots";
import { ThemedCircularProgress } from "~/components/ThemedCircularProgress";
import { OSTU_DOT_GEOMETRY } from "~/theme/theme.tokens";
import type { ViewProps } from "~/types/view.props";
import {
  haeMuotoillutHarrastukset,
  haeMuotoillutKortit,
  haeMuotoillutOpinnot,
  haeMuotoillutUlkomaanOpinnot,
  haeMuotoiltuPeruskoulu,
  haeMuotoiltuTyokokemus,
  haeMuotoiltuUlkomaanPeruskoulu,
  type MuotoiltuOsaaminenKohta,
  muotoileUnitAnalyysiRivit,
} from "~/utils/aiempiOsaaminenFormatter";
import { useFeatureFlags } from "~/utils/featureFlags";
import { muotoileYtoHuomautus } from "~/utils/ytoFormatter";

const bodyMediumSx = { fontSize: "0.875rem", lineHeight: "1.25rem", letterSpacing: "0.25px" };
const bodySmallSx = { fontSize: "0.75rem", lineHeight: "1rem", letterSpacing: "0.4px" };
const ryhmaOtsikkoSx = { fontSize: "1.125rem", lineHeight: "1.75rem", fontWeight: 700 };
const titleSmallSx = {
  fontSize: "0.875rem",
  lineHeight: "1.25rem",
  letterSpacing: "0.1px",
  fontWeight: 500,
};
const headlineLargeSx = {
  fontSize: "2rem",
  lineHeight: "2.5rem",
  letterSpacing: "0px",
  fontWeight: 400,
};
const headlineMediumSx = {
  fontSize: "1.75rem",
  lineHeight: "2.25rem",
  letterSpacing: "0px",
  fontWeight: 400,
};
const labelLargeSx = {
  fontSize: "0.875rem",
  lineHeight: "1.25rem",
  letterSpacing: "0.1px",
  fontWeight: 500,
};
/**
 * Muunna base64-koodattu PDF-tavujono blob-URLiksi, jotta selain voi avata
 * sen uudessa välilehdessä. Apuri kapseloi tavujenkäsittelyn yhdellä tavalla
 * ja vapauttaa muistia oikein (vrt. `URL.revokeObjectURL`).
 */
function base64ToBlobUrl(b64: string): string {
  const binaryString = window.atob(b64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  return URL.createObjectURL(blob);
}

function FormattedItem({ item, idx }: { item: MuotoiltuOsaaminenKohta; idx: number }) {
  const { t } = useTranslation();
  return (
    <Stack component="li" direction="row" alignItems="baseline" spacing={1}>
      <Typography
        variant="body2"
        sx={{
          width: "1.5rem",
          flexShrink: 0,
          textAlign: "right",
          fontVariantNumeric: "tabular-nums",
          ...bodySmallSx,
        }}
      >
        {idx + 1}.
      </Typography>
      <Box sx={{ flex: 1 }}>
        <Typography variant="body2" sx={bodySmallSx}>
          {item.title}
        </Typography>
        {item.lines.map((line, lIdx) => (
          <Typography
            // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
            key={lIdx}
            variant="body2"
            color="text.secondary"
            sx={bodySmallSx}
          >
            {line}
          </Typography>
        ))}
        {item.lahde === "opintopolku" && (
          <Typography variant="body2" color="text.secondary" sx={bodySmallSx}>
            {t("opintopolku.reportSource")}
          </Typography>
        )}
      </Box>
    </Stack>
  );
}
interface RaporttiViewProps extends ViewProps {
  threadId: string | null;
  /**
   * Kun `true`, raportti ladataan tallennetusta `raportit`-rivistä
   * (`getRaporttiOmaFn`) ilman LangGraph-säiettä. Käytetään, kun
   * raportti avataan Omat tiedot -näkymästä.
   */
  storedMode?: boolean;
  /**
   * Kuittaa yläpalkkiin, että valmistunut raportti on tallennettu.
   * Kutsutaan vain live-raportilla: `storedMode` avaa jo tallennetun raportin,
   * jolloin mitään ei kirjoiteta eikä kuittaukselle ole katetta.
   */
  onTallennuksenTila?: (tila: TallennuksenTila) => void;
}
function osaamisTasoDot(taso: OsaamisTaso) {
  switch (taso) {
    case "osaamista":
      return DoubleDot;
    case "jonkin_verran_osaamista":
      return Dot;
    default:
      return OutlineDot;
  }
}
function osaamisTasoLabel(taso: OsaamisTaso, t: (key: string) => string): string {
  switch (taso) {
    case "osaamista":
      return t("raporttiPdf.legend.osaamista");
    case "jonkin_verran_osaamista":
      return t("raporttiPdf.legend.jonkinVerran");
    default:
      return t("raporttiPdf.legend.eiTunnistettu");
  }
}
/**
 * Pallosarakkeen leveys: pallot ja niiden perässä tila tähdelle. Tila varataan
 * myös tähdettömiltä riveiltä, jotta osa-alueiden nimet pysyvät samassa
 * linjassa riippumatta siitä, onko rivillä tähteä.
 */
const palloSarakeSx = {
  display: "flex",
  alignItems: "center",
  height: "1.5rem",
  width: `${OSTU_DOT_GEOMETRY.width + 10}px`,
  flexShrink: 0,
};
/**
 * OPH-liitteiden "osaamisen vastaavuus puuttuu" -tähti. Tähti kuuluu pallojen
 * perään, ja se on pelkkä visuaalinen merkki: ruudunlukija saa selitteen
 * {@link TaydennysSelite}-komponentista osa-alueen nimen jäljestä, jossa se on
 * ymmärrettävässä lukujärjestyksessä.
 */
function TaydennysTahti() {
  return (
    <Box component="span" aria-hidden="true" sx={{ pl: "3px", lineHeight: 1 }}>
      *
    </Box>
  );
}
/** Tähden selite ruudunlukijalle; ei näy visuaalisesti. */
function TaydennysSelite() {
  const { t } = useTranslation();
  return (
    <Box component="span" sx={visuallyHidden}>
      {` (${t("raporttiPdf.yto.taydennysSelite")})`}
    </Box>
  );
}
/**
 * Yhteisen tutkinnon osan osa-alue: oma pallonsa, laajuutensa ja
 * sääntöperustelunsa. Osa-alueet eivät ole tutkinnon osia, joten ne eivät saa
 * omaa otsikkotasoa eivätkä näy raportin lukumäärissä.
 */
function OsaAlueRivi({
  osaAlue,
  resolveLocalized,
}: {
  osaAlue: RaporttiOsaAlue;
  resolveLocalized: (value: LocalizedString | null | undefined) => string;
}) {
  const { t } = useTranslation();
  const DotComp = osaamisTasoDot(osaAlue.taso);
  const peruste = resolveLocalized(osaAlue.peruste);
  return (
    <Box
      component="li"
      sx={{ display: "flex", gap: 1.5, mt: 1, alignItems: "flex-start", listStyle: "none" }}
    >
      <Box sx={palloSarakeSx}>
        <DotComp label={osaamisTasoLabel(osaAlue.taso, t)} />
        {osaAlue.taydennysMerkinta && <TaydennysTahti />}
      </Box>
      <Box sx={{ flex: 1 }}>
        <Typography variant="body2" sx={{ lineHeight: "1.5rem" }}>
          {resolveLocalized(osaAlue.nimi)}
          {osaAlue.laajuus ? `, ${osaAlue.laajuus} osp` : ""}
          {osaAlue.taydennysMerkinta && <TaydennysSelite />}
        </Typography>
        {peruste && (
          <Typography variant="body2" color="text.secondary">
            {peruste}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
function OsaaminenKohta({
  node,
  level = 4,
  resolveLocalized,
}: {
  node: RaporttiOsaaminenKohta;
  level?: number;
  resolveLocalized: (value: LocalizedString | null | undefined) => string;
}) {
  const { t } = useTranslation();
  const headingLevel = Math.min(level, 6);
  const headingTag = `h${headingLevel}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
  if ((node as RaporttiOsaaminenKohtaGroupType).type === "group") {
    const group = node as RaporttiOsaaminenKohtaGroupType;
    const groupNimi = resolveLocalized(group.nimi);
    return (
      <Box component="li" sx={{ mt: 2, mb: 1, listStyle: "none" }}>
        {groupNimi && (
          // Otsikkotaso seuraa sisäkkäisyyttä, mutta koko ei: teeman h5/h6 ovat
          // leipätekstiä pienempiä, jolloin ryhmäotsikot jäisivät osien nimiä pienemmiksi.
          <Typography component={headingTag} sx={{ ...ryhmaOtsikkoSx, mb: 0.5 }}>
            {groupNimi}
            {group.laajuusMin || group.laajuusMax
              ? ` | ${group.laajuusMin ?? ""}${group.laajuusMax ? `-${group.laajuusMax}` : ""} osp`
              : ""}
          </Typography>
        )}
        {group.kuvaus && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {group.kuvaus}
          </Typography>
        )}
        {group.ytoTunnistamatta && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t("raporttiPdf.yto.tunnistamattaHuomautus")}
          </Typography>
        )}
        <Box component="ul" sx={{ m: 0, p: 0, ml: 2 }}>
          {group.osat?.map((child, idx) => (
            <OsaaminenKohta
              // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava raporttirakenne, ei uudelleenjärjestystä
              key={idx}
              node={child}
              level={level + 1}
              resolveLocalized={resolveLocalized}
            />
          ))}
        </Box>
      </Box>
    );
  }
  const unit = node as RaporttiOsaaminenKohtaUnitType;
  const unitNimi = resolveLocalized(unit.nimi);
  const DotComp = osaamisTasoDot(unit.taso);
  return (
    <Box
      component="li"
      sx={{ display: "flex", gap: 1.5, mt: 1.5, alignItems: "flex-start", listStyle: "none" }}
    >
      <Box sx={palloSarakeSx}>
        <DotComp label={osaamisTasoLabel(unit.taso, t)} />
        {unit.taydennysMerkinta && <TaydennysTahti />}
      </Box>
      <Box sx={{ flex: 1 }}>
        <Typography variant="body1" sx={{ lineHeight: "1.5rem" }}>
          {unitNimi}
          {unit.laajuus ? `, ${unit.laajuus} osp` : ""}
          {unit.taydennysMerkinta && <TaydennysSelite />}
        </Typography>
        {muotoileUnitAnalyysiRivit(unit.analyysi, t, resolveLocalized).map((rivi) => (
          <Typography
            key={rivi}
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.5, whiteSpace: "pre-wrap" }}
          >
            {rivi}
          </Typography>
        ))}
        {unit.osaAlueet?.length ? (
          <Box component="ul" sx={{ m: 0, mt: 0.5, p: 0, ml: 2, listStyle: "none" }}>
            {unit.osaAlueet.map((osaAlue) => (
              <OsaAlueRivi key={osaAlue.id} osaAlue={osaAlue} resolveLocalized={resolveLocalized} />
            ))}
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
/**
 * Raportin loppuun tuleva YTO-huomautus: mistä Opintopolku-lähteistä yhteisten
 * tutkinnon osien tunnistus tehtiin ja mitä tähti tarkoittaa (11.8.2026
 * linjaus: diaarinumero näkyviin vuosiluvun rinnalle).
 */
function YtoHuomautus({ yto }: { yto: RaporttiYtoTiedot }) {
  const { t } = useTranslation();
  const { lahdeRivi, tahtiRivi } = muotoileYtoHuomautus(yto, t);
  if (!lahdeRivi && !tahtiRivi) return null;
  return (
    <Box sx={{ mt: 3 }}>
      {lahdeRivi && (
        <Typography variant="body2" color="text.secondary">
          {lahdeRivi}
        </Typography>
      )}
      {tahtiRivi && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {tahtiRivi}
        </Typography>
      )}
    </Box>
  );
}
export default function RaporttiView({
  threadId,
  storedMode = false,
  onTallennuksenTila,
}: RaporttiViewProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const ov = theme.palette.outlineVariant;
  /**
   * Oppilaitoksen brändilogo raportin otsikkolohkoon.
   * Luetaan juurireitin loaderista, joka tarjoaa `themeConfig`-asetukset.
   */
  const rootData = getRouteApi("__root__").useLoaderData() as
    | { themeConfig?: { logo?: { report?: string } } | null }
    | undefined;
  const reportLogo = rootData?.themeConfig?.logo?.report;
  const cardSx = {
    p: 2,
    backgroundColor: theme.palette.surfaceAlt,
    borderRadius: "12px",
    border: `1px solid ${ov}`,
  };
  const { allowRegenerateReport } = useFeatureFlags();
  const [raporttiFetch, setRaporttiFetch] = useState(false);
  const [raporttiLoading, setRaporttiLoading] = useState(false);
  const [raporttiError, setRaporttiError] = useState<string | null>(null);
  const [raporttiData, setRaporttiData] = useState<RaporttiResponse | null>(null);
  /**
   * Näytä latausindikaattori vasta pienen viiveen jälkeen, jottei nopeasti
   * latautuva (esim. tallennettu) raportti vilauta turhaa "odota"-paneelia.
   * Vrt. tutkinnon valinta -sivun viivästetty spinneri.
   */
  const [showSlowLoading, setShowSlowLoading] = useState(false);
  /**
   * Tosi niin kauan kuin tallennetun raportin (storedMode) PDF:iä haetaan
   * taustalla tietokantaan tallennetuista kieliversioista. Tällöin "Avaa PDF"
   * -painikkeessa näytetään pieni spinneri, kunnes valitun kielen PDF on valmis.
   */
  const [pdfsLoading, setPdfsLoading] = useState(false);
  /**
   * Monotonisesti kasvava avain käynnissä oleville `doFetch`-kutsuille.
   * Jokainen kutsu saa oman tokenin ja päivittää tiloja vain, jos sen oma
   * token on yhä uusin. Tämä suojaa kahdelta sudenkuopalta:
   *  - HMR/StrictMode aiheuttama komponentin uudelleenmount + päällekkäiset
   *    pyynnöt, joiden vastausjärjestys ei ole deterministinen.
   *  - Käyttäjä klikkaa "Luo raportti uudestaan" tai "Yritä uudelleen" ennen
   *    edellisen pyynnön valmistumista; tällöin vain viimeisin vastaus saa
   *    asettaa lopulliset tilat.
   * Lisäksi `abortRef` tallentaa edellisen kutsun AbortControllerin, jotta
   * uusi kutsu peruuttaa vanhan eikä Promise jää selaimeen roikkumaan.
   */
  const fetchTokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  /**
   * PDF-versiot blob-URLeina kieltäin (`fi` / `sv` / `en`). UIApp:n
   * `muodostaRaporttiFn`-server-funktio rendaa kaikki kolme kieltä rinnakkain
   * raportin ensilatauksen yhteydessä, jolloin "Avaa PDF" -painike vaihtaa kielen
   * välittömästi ilman uutta verkkokutsua. Sekä ePerusteet-otsikot että LLM:n
   * tuottamat tekstit (yhteenveto, harrastukset, tutkinnon osien analyysit)
   * tallennetaan raporttiin kolmikielisinä (`LocalizedString`), joten jokainen
   * kieliversio resolvoidaan valitulle kielelle.
   */
  const [pdfUrls, setPdfUrls] = useState<Partial<Record<Kieli, string>>>({});
  /**
   * Käyttäjän PDF-kielivalinta. Oletuksena `null`, kunnes
   * raportti on ladattu — silloin asetetaan `alkuperainenKieli`.
   */
  const [pdfKieli, setPdfKieli] = useState<Kieli | null>(null);
  async function doFetch() {
    // Peruuta mahdollinen aiempi pyyntö ja varaa tälle kutsulle uusi token.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const token = ++fetchTokenRef.current;
    const isLatest = () => token === fetchTokenRef.current;

    try {
      setRaporttiLoading(true);
      setRaporttiError(null);
      // Tyhjennä mahdollinen aiempi raportti, jotta uudelleenlatauksessa
      // (esim. "Luo raportti uudestaan") näkymä palaa latausnäkymään.
      setRaporttiData(null);
      let res: Response;
      if (storedMode) {
        // Avaa tallennettu raportti ilman LangGraph-säiettä.
        res = await invokeServerFn(getRaporttiOmaFn, { signal: controller.signal });
      } else {
        if (!threadId) {
          if (isLatest()) setRaporttiError("thread_id_missing");
          return;
        }
        res = await invokeServerFn(muodostaRaporttiFn, {
          headers: { "x-thread-id": threadId },
          signal: controller.signal,
        });
      }
      if (!isLatest()) return;
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        console.error("raportti doFetch: HTTP", res.status, bodyText);
        throw new Error(`HTTP ${res.status}`);
      }
      const data: RaporttiResponse & {
        pdfBase64?: Partial<Record<Kieli, string>>;
      } = await res.json();
      if (!isLatest()) return;
      setRaporttiData(data);
      setPdfKieli(data.alkuperainenKieli ?? "fi");

      if (storedMode) {
        // Tallennetun raportin PDF:t ovat jo tietokannassa: näytä raportti heti
        // ja hae PDF:t taustalla, jottei valmiille raportille näytetä turhaa
        // "odota raporttia luodaan" -paneelia.
        void prefetchStoredPdfs(controller, isLatest);
      } else {
        // Palvelin tallentaa raportin sen muodostamisen yhteydessä, joten
        // valmis näkymä tarkoittaa myös valmista tallennusta — kuitataan se
        // yläpalkissa samalla tavalla kuin esitiedot ja haastattelu.
        onTallennuksenTila?.("tallennettu");
        // Live-raportti: kaikki kolme kieliversiota tulevat valmiina base64:na.
        const seuraavatUrlit: Partial<Record<Kieli, string>> = {};
        if (data.pdfBase64) {
          for (const lang of ["fi", "sv", "en"] as const) {
            const b64 = data.pdfBase64[lang];
            if (b64) {
              seuraavatUrlit[lang] = base64ToBlobUrl(b64);
            }
          }
        }
        // Vapauta vanhat blob-URLit ennen uusien asettamista.
        setPdfUrls((vanhat) => {
          for (const url of Object.values(vanhat)) {
            if (url) URL.revokeObjectURL(url);
          }
          return seuraavatUrlit;
        });
      }
    } catch (e: unknown) {
      // Ohita aborttiin päättynyt pyyntö ja vanhentuneet pyynnöt — älä
      // ylikirjoita uudemman pyynnön tilaa. Selainten `DOMException` perii `Error`in.
      const virhe = e instanceof Error ? e : null;
      if (virhe?.name === "AbortError") return;
      if (!isLatest()) return;
      console.error("raportti doFetch failed:", e);
      setRaporttiError(virhe?.message || "error");
    } finally {
      if (isLatest()) {
        setRaporttiLoading(false);
      }
    }
  }

  /**
   * Hae tallennetun raportin PDF:t (fi/sv/en) taustalla UIApp:n BFF-reitiltä,
   * joka lukee ne tietokantaan tallennetuista kieliversioista. Kukin kieli
   * haetaan rinnakkain ja muunnetaan blob-URLiksi. Vain viimeisimmän latauksen
   * tulokset otetaan käyttöön (token-/abort-suojaus kuten doFetchissä); yhden
   * kielen epäonnistuminen ei kaada muita.
   */
  async function prefetchStoredPdfs(controller: AbortController, isLatest: () => boolean) {
    setPdfsLoading(true);
    const luodut: Partial<Record<Kieli, string>> = {};
    try {
      await Promise.all(
        (["fi", "sv", "en"] as const).map(async (lang) => {
          try {
            const res = await invokeServerFn(getRaporttiPdfFn, {
              data: { kieli: lang },
              signal: controller.signal,
            });
            if (!res.ok) return;
            const blob = await res.blob();
            luodut[lang] = URL.createObjectURL(blob);
          } catch {
            // Ohita yksittäisen kielen virhe; painike pysyy disabloituna sille.
          }
        }),
      );
      if (!isLatest() || controller.signal.aborted) {
        for (const url of Object.values(luodut)) {
          if (url) URL.revokeObjectURL(url);
        }
        return;
      }
      setPdfUrls((vanhat) => {
        for (const url of Object.values(vanhat)) {
          if (url) URL.revokeObjectURL(url);
        }
        return luodut;
      });
    } finally {
      if (isLatest()) setPdfsLoading(false);
    }
  }

  /**
   * Avaa esirenderoitu PDF valitulla kielellä uudessa välilehdessä.
   * Ei tee verkkokutsua: kaikki kolme kieliversiota generoidaan kerralla
   * `doFetch`-kutsun yhteydessä.
   */
  function avaaPdfKielella(kieli: Kieli) {
    const url = pdfUrls[kieli];
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: raportti haetaan kerran mountissa; raporttiFetch-lippu estää tuplahaun
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (!raporttiFetch) {
        setRaporttiFetch(true);
        doFetch();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
  // Vapauta blob-URLit ja peruuta mahdollinen kesken oleva pyyntö, kun
  // komponentti puretaan. `pdfUrls`-päivityksissä vanhat URLit vapautetaan jo
  // `setPdfUrls`-kutsun yhteydessä doFetch-funktiossa, joten täällä
  // tarvitsee siivota vain viimeisin snapshot — se luetaan refistä, koska
  // mount-efektin sulkeuma näkisi vain ensimmäisen renderöinnin tyhjän arvon.
  const pdfUrlsRef = useRef(pdfUrls);
  pdfUrlsRef.current = pdfUrls;
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const url of Object.values(pdfUrlsRef.current)) {
        if (url) URL.revokeObjectURL(url);
      }
    };
  }, []);
  // Näytä latausindikaattori vasta ~400 ms viiveellä: nopeasti latautuva
  // raportti ei tällöin vilauta "odota"-paneelia, mutta hidas lataus saa
  // selkeän indikaattorin (vrt. tutkinnon valinta -sivu).
  useEffect(() => {
    if (!raporttiLoading) {
      setShowSlowLoading(false);
      return;
    }
    const id = setTimeout(() => setShowSlowLoading(true), 400);
    return () => clearTimeout(id);
  }, [raporttiLoading]);
  // Renderöi raportti heti kun data on saatavilla; PDF:t voivat latautua
  // taustalla (storedMode).
  if (!raporttiData && !raporttiError) {
    // Älä vilauta latauspaneelia nopeissa latauksissa.
    if (!showSlowLoading) {
      return <Container maxWidth="lg" sx={{ py: 6 }} role="status" aria-busy="true" />;
    }
    return (
      <Container maxWidth="lg" sx={{ py: 6 }} role="status" aria-live="polite">
        <Stack spacing={2} alignItems="center">
          <Typography variant="subPageTitle" component="h1">
            {storedMode ? t("raportti.loading.titleStored") : t("raportti.loading.title")}
          </Typography>
          {!storedMode && (
            <Typography variant="body" color="text.secondary">
              {t("raportti.loading.note")}
            </Typography>
          )}
          <ThemedCircularProgress />
        </Stack>
      </Container>
    );
  }
  if (raporttiError) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <ErrorState message={t("raportti.loadError")} onRetry={doFetch} />
      </Container>
    );
  }
  const report = raporttiData?.raportti as RaporttiData;
  /**
   * Web-näkymässä lokalisoitujen kenttien resolvointi käyttää käyttöliittymän
   * nykyistä i18n-kieltä, ei PDF:n kielivalintaa. Näin web-näkymässä
   * ePerusteet-sisältö seuraa käyttäjän selauskieltä ja PDF-painike tarjoaa
   * erillisen valinnan PDF:n tulostuskielelle.
   */
  const uiKieli = (i18n.language?.slice(0, 2) || "fi") as Kieli;
  const alkuperainenKieli = raporttiData?.alkuperainenKieli ?? "fi";
  const valittuPdfKieli = pdfKieli ?? alkuperainenKieli;
  const valittuPdfValmis = Boolean(pdfUrls[valittuPdfKieli]);
  const resolveLocalizedUi = (value: LocalizedString | null | undefined) =>
    resolveLocalizedString(value, uiKieli, alkuperainenKieli);
  const tutkintoNimi = resolveLocalizedUi(
    raporttiData?.tutkinto?.nimi as LocalizedString | undefined,
  );
  const osaamisalaNimi = resolveLocalizedUi(
    raporttiData?.tutkinto?.osaamisala as LocalizedString | undefined,
  );
  /**
   * Tutkinnolla on osaamisaloja, mutta opiskelija valitsi "Ei vielä
   * valittu". Raportti merkitsee valinnan puuttumisen ja kertoo, miksi kaikkien
   * osaamisalojen pakolliset osat näkyvät. Vanhoista tallennetuista raporteista
   * kenttä puuttuu, jolloin merkintää ei näytetä.
   */
  const osaamisalaEiValittu = Boolean(raporttiData?.tutkinto?.osaamisalaEiValittu);
  const valittuTutkintonimike = resolveLocalizedUi(
    raporttiData?.tutkinto?.valittuTutkintonimike as LocalizedString | undefined,
  );
  const muotoiltuPeruskoulu = haeMuotoiltuPeruskoulu(
    report?.aiempiOsaaminen?.opinnot?.perusKoulu,
    t,
    report?.aiempiOsaaminen?.kenttametatiedot,
  );
  const ulkomaanPeruskoulu = haeMuotoiltuUlkomaanPeruskoulu(
    report?.aiempiOsaaminen?.opinnot?.perusKoulu,
    t,
  );
  const muotoillutOpinnot = haeMuotoillutOpinnot(
    report?.aiempiOsaaminen?.opinnot?.koulutukset ?? [],
    t,
    report?.aiempiOsaaminen?.kenttametatiedot,
  );
  const ulkomaanOpinnot = haeMuotoillutUlkomaanOpinnot(
    report?.aiempiOsaaminen?.opinnotUlkomailla,
    t,
  );
  const muotoiltuTyokokemus = haeMuotoiltuTyokokemus(report?.aiempiOsaaminen?.tyokokemus ?? [], t);
  const muotoillutKortit = haeMuotoillutKortit(
    report?.aiempiOsaaminen?.luvatJaKortit?.items ?? [],
    t,
  );
  const muotoillutHarrastukset = haeMuotoillutHarrastukset(
    report?.aiempiOsaaminen?.vapaaAikaJaHarrastukset ?? [],
    t,
    resolveLocalizedUi,
  );
  const osaaminenCounts = report?.osaaminenSuhteessaTutkintoon?.lukumaarat || {
    osaamista: (report?.osaaminenSuhteessaTutkintoon?.tasot?.osaamista || []).length,
    jonkin_verran_osaamista: (
      report?.osaaminenSuhteessaTutkintoon?.tasot?.jonkin_verran_osaamista || []
    ).length,
    ei_tunnistettu: (report?.osaaminenSuhteessaTutkintoon?.tasot?.ei_tunnistettu || []).length,
  };
  const itemTextIndent = "1.625rem";
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={2} sx={{ mb: 4 }}>
        <Typography variant="subPageTitle" component="h1">
          {t("raporttiPdf.title")}
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={bodyMediumSx}>
          {t("raportti.done.reminder")}
        </Typography>

        {/*
         * "Avaa tiedostona" -osio:
         * otsikko + kielivalitsin + "Avaa PDF" -painike yhtenä loogisena ryhmänä.
         * Käytetään sovelluksen olemassa olevia MUI-tyylejä; pikselitarkkuus ei
         * ole tavoite, vaan semantiikan ja luettavuuden noudattaminen.
         */}
        <Stack spacing={1} alignItems="flex-start">
          <Typography sx={{ ...labelLargeSx, color: "text.primary" }}>
            {t("raportti.pdf.avaaTiedostonaTitle")}
          </Typography>
          <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap" alignItems="center">
            <FormControl size="small" sx={{ minWidth: 180 }}>
              <InputLabel id="raportti-pdf-kieli-label">{t("raportti.pdf.kieliLabel")}</InputLabel>
              <Select
                labelId="raportti-pdf-kieli-label"
                id="raportti-pdf-kieli"
                label={t("raportti.pdf.kieliLabel")}
                value={valittuPdfKieli}
                onChange={(e) => setPdfKieli(e.target.value as Kieli)}
              >
                <MenuItem value="fi">{t("raportti.pdf.kieliOptions.fi")}</MenuItem>
                <MenuItem value="sv">{t("raportti.pdf.kieliOptions.sv")}</MenuItem>
                <MenuItem value="en">{t("raportti.pdf.kieliOptions.en")}</MenuItem>
              </Select>
            </FormControl>
            <Button
              variant="outlined"
              startIcon={
                pdfsLoading && !valittuPdfValmis ? (
                  <CircularProgress size={18} color="inherit" />
                ) : (
                  <PictureAsPdfRounded />
                )
              }
              onClick={() => avaaPdfKielella(valittuPdfKieli)}
              disabled={!valittuPdfValmis}
              sx={{
                borderColor: ov,
                color: "text.secondary",
                borderRadius: "100px",
                px: 3,
                py: 2,
                ...labelLargeSx,
              }}
            >
              {t("raportti.done.openReport")}
            </Button>
            {allowRegenerateReport && !storedMode && (
              <Button
                onClick={() => doFetch()}
                variant="outlined"
                sx={{ color: "red", borderColor: "red", borderStyle: "dashed" }}
                startIcon={<RefreshRounded />}
              >
                {t("raportti.regenerate")}
              </Button>
            )}
          </Stack>
        </Stack>
        {pdfKieli && pdfKieli !== alkuperainenKieli && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ ...bodyMediumSx, fontStyle: "italic" }}
          >
            {t("raportti.pdf.alkuperaisenKielenHuomautus", {
              alkuperainenKieli: t(`raportti.pdf.kieliOptions.${alkuperainenKieli}`),
            })}
          </Typography>
        )}
      </Stack>

      <Divider sx={{ mb: 4 }} />

      <Stack spacing={2}>
        <Stack spacing={2}>
          <Typography component="h2" sx={headlineLargeSx}>
            {t("raporttiPdf.ostuRaporttiTitle")}
          </Typography>
          {/*
           * Otsikkolohkon metatiedot: Oppilaitos (+ brändilogo),
           * Tutkinto ja Osaamisala. Osaamisala-rivi jätetään pois, jos tutkinnolla ei
           * ole osaamisaloja tai osaamisalaa ei ole valittu.
           */}
          <Stack spacing={1}>
            {reportLogo && (
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography sx={bodySmallSx}>{t("raporttiPdf.first.org")}:</Typography>
                <Box
                  component="img"
                  src={reportLogo}
                  alt=""
                  sx={{ height: "1rem", width: "auto" }}
                />
              </Stack>
            )}
            <Typography sx={bodySmallSx}>
              {t("raporttiPdf.header.degree")}: {tutkintoNimi}
            </Typography>
            {(osaamisalaNimi || osaamisalaEiValittu) && (
              <Typography sx={bodySmallSx}>
                {t("raporttiPdf.header.osaamisala")}:{" "}
                {osaamisalaNimi || t("raporttiPdf.header.osaamisalaEiValittu")}
              </Typography>
            )}
            {valittuTutkintonimike && (
              <Typography sx={bodySmallSx}>
                {t("raporttiPdf.header.tutkintonimike")}: {valittuTutkintonimike}
              </Typography>
            )}
          </Stack>
          <Stack spacing={1}>
            <Typography color="#71787D" sx={bodyMediumSx}>
              {t("raporttiPdf.disclaimer")}
            </Typography>
            <Typography color="#71787D" sx={bodyMediumSx}>
              {t("raporttiPdf.aiNote")}
            </Typography>
          </Stack>
        </Stack>

        <Box sx={{ pt: 4 }}>
          <Typography component="h2" sx={{ ...headlineMediumSx, mb: 2 }}>
            1. {t("raporttiPdf.sections.summary")}
          </Typography>

          <Box sx={cardSx}>
            <Typography sx={{ ...bodyMediumSx, whiteSpace: "pre-wrap" }}>
              {resolveLocalizedUi(report?.yhteenveto)}
            </Typography>
          </Box>

          <Stack spacing={0} sx={{ mt: 1 }}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                py: 0.75,
                borderBottom: `1px solid ${ov}`,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <DoubleDot label={t("raporttiPdf.legend.osaamista")} />
                <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.osaamista")}</Typography>
              </Box>
              <Typography sx={bodyMediumSx}>
                {osaaminenCounts.osaamista} {t("raporttiPdf.legend.unit")}
              </Typography>
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                py: 0.75,
                borderBottom: `1px solid ${ov}`,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Dot label={t("raporttiPdf.legend.jonkinVerran")} />
                <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.jonkinVerran")}</Typography>
              </Box>
              <Typography sx={bodyMediumSx}>
                {osaaminenCounts.jonkin_verran_osaamista} {t("raporttiPdf.legend.unit")}
              </Typography>
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                py: 0.75,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <OutlineDot label={t("raporttiPdf.legend.eiTunnistettu")} />
                <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.eiTunnistettu")}</Typography>
              </Box>
              <Typography sx={bodyMediumSx}>
                {osaaminenCounts.ei_tunnistettu} {t("raporttiPdf.legend.unit")}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <Box sx={{ pt: 4 }}>
          <Typography component="h2" sx={{ ...headlineMediumSx, mb: 2 }}>
            2. {t("raporttiPdf.sections.aiempi")}
          </Typography>
          <Box sx={cardSx}>
            <Stack spacing={2}>
              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("yhteenveto.opinnot")}
                </Typography>
                {muotoiltuPeruskoulu || muotoillutOpinnot.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoiltuPeruskoulu && <FormattedItem item={muotoiltuPeruskoulu} idx={0} />}
                    {muotoillutOpinnot.map((item, idx) => (
                      <FormattedItem
                        // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                        key={idx}
                        item={item}
                        idx={muotoiltuPeruskoulu ? idx + 1 : idx}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("yhteenveto.empty.opinnot")}
                  </Typography>
                )}
              </Box>

              {(ulkomaanPeruskoulu || ulkomaanOpinnot.length > 0) && (
                <Box>
                  <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                    {t("opinnot.ulkomailla.sectionTitle")}
                  </Typography>
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {ulkomaanPeruskoulu && <FormattedItem item={ulkomaanPeruskoulu} idx={0} />}
                    {ulkomaanOpinnot.map((item, idx) => (
                      <FormattedItem
                        // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                        key={idx}
                        item={item}
                        idx={ulkomaanPeruskoulu ? idx + 1 : idx}
                      />
                    ))}
                  </Stack>
                </Box>
              )}

              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("kortit.heading")}
                </Typography>
                {muotoillutKortit.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoillutKortit.map((item, idx) => (
                      <FormattedItem
                        // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                        key={idx}
                        item={item}
                        idx={idx}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("yhteenveto.empty.kortit")}
                  </Typography>
                )}
              </Box>

              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("yhteenveto.tyokokemus")}
                </Typography>
                {muotoiltuTyokokemus.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoiltuTyokokemus.map((item, idx) => (
                      <FormattedItem
                        // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                        key={idx}
                        item={item}
                        idx={idx}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("yhteenveto.empty.tyokokemus")}
                  </Typography>
                )}
              </Box>

              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("raporttiPdf.hobbies.title")}
                </Typography>
                {muotoillutHarrastukset.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoillutHarrastukset.map((item, idx) => (
                      <FormattedItem
                        // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                        key={idx}
                        item={item}
                        idx={idx}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("raporttiPdf.hobbies.empty")}
                  </Typography>
                )}
              </Box>
            </Stack>
          </Box>
        </Box>

        <Box sx={{ pt: 4 }}>
          <Typography component="h2" sx={{ ...headlineMediumSx, mb: 2 }}>
            3. {t("raporttiPdf.sections.compared")}
          </Typography>

          {osaamisalaEiValittu && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t("raporttiPdf.osaamisalaEiValittuHuomautus")}
            </Typography>
          )}

          <Box
            component="ul"
            sx={{
              ...cardSx,
              display: "flex",
              flexWrap: "wrap",
              gap: 4,
              justifyContent: "space-between",
              listStyle: "none",
              m: 0,
              mb: 3,
            }}
          >
            <Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <DoubleDot label={t("raporttiPdf.legend.osaamista")} />
              <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.osaamista")}</Typography>
            </Box>
            <Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Dot label={t("raporttiPdf.legend.jonkinVerran")} />
              <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.jonkinVerran")}</Typography>
            </Box>
            <Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <OutlineDot label={t("raporttiPdf.legend.eiTunnistettu")} />
              <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.eiTunnistettu")}</Typography>
            </Box>
          </Box>

          <Typography
            component="h3"
            color="text.secondary"
            sx={{ mb: 2, fontWeight: 550, textTransform: "uppercase", ...bodyMediumSx }}
          >
            {tutkintoNimi} | {raporttiData?.tutkinto?.laajuus}{" "}
            {raporttiData?.tutkinto?.laajuusYksikko ?? "osp"}
          </Typography>

          {report?.osaaminenSuhteessaTutkintoon?.rakenne ? (
            <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
              <OsaaminenKohta
                node={report.osaaminenSuhteessaTutkintoon.rakenne}
                level={4}
                resolveLocalized={resolveLocalizedUi}
              />
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("raporttiPdf.structureMissing")}
            </Typography>
          )}

          {report?.osaaminenSuhteessaTutkintoon?.yto && (
            <YtoHuomautus yto={report.osaaminenSuhteessaTutkintoon.yto} />
          )}
        </Box>
      </Stack>
    </Container>
  );
}
