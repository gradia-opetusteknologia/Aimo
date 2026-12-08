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

import { Box, Button, Typography } from "@mui/material";
import type {
  IstunnonTila,
  KayttajaProfiili,
  Kieli,
  LocalizedString,
  RaporttiMeta,
  TallennetutEsitiedot,
  TutkinnotResponse,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { processingAppFetch, redirectToLogin } from "~/api/fetchUtils";
import { GetAzureUsername, hasAppAccess, logAuthDecision } from "~/auth/authUtils";
import { entraHeaders, getEntraIdentity } from "~/auth/serverAuth";
import { getRequestI18n, getRequestLocale } from "~/i18n/requestI18n";
import OstuMainView, { type OmatTiedotData } from "~/views/ostu.main.view";

// IstunnonTila sisältää vapaamuotoisia JSON-kenttiä (`z.unknown()`), jotka
// TanStackin server-fn -serialisointivalidointi hylkää `unknown`-tyyppisinä.
// Tyypitetään ne JSON-turvallisiksi; arvot ovat aina JSON:ia (peräisin
// ProcessingAppin JSON-vastauksista). SerializableDraft on rakenteellisesti
// yhteensopiva `IstunnonTila`:n kanssa (JsonValue ⊆ unknown).
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type SerializableDraft = Omit<
  IstunnonTila,
  "esitietolomake" | "suunnitelma" | "historia" | "tunnistetutOsaamiset"
> & {
  esitietolomake?: JsonValue | null;
  suunnitelma?: JsonValue | null;
  historia?: JsonValue | null;
  tunnistetutOsaamiset?: JsonValue | null;
};

/**
 * Kuten `SerializableDraft`: `TallennetutEsitiedot.esitiedot` on
 * `OpiskelijaProfiili`, jonka vapaamuotoiset haarat eivät läpäise server-fn
 * -serialisoinnin tyyppitarkistusta sellaisenaan.
 */
type SerializableEsitiedot = {
  esitiedot: JsonValue;
  tutkintoId: number | null;
  paivitettyAt: string;
};

type HomeData =
  | { kind: "forbidden" }
  | {
      kind: "ok";
      buildInfo: string | null;
      upn: string | null;
      omatTiedot: OmatTiedotData;
      /**
       * True, jos Omat tiedot -datan (luonnos/raportti) haku epäonnistui
       * (esim. ProcessingApp alhaalla / saavuttamaton). Erottaa "haku
       * epäonnistui" -tilan "ei sisältöä" -tilasta, jottei Omat tiedot
       * -näkymää ohiteta hiljaisesti silloin kun emme tosiasiassa tiedä,
       * onko käyttäjällä tallennettua työtä.
       */
      omatTiedotLoadError: boolean;
      draft: SerializableDraft | null;
      kyselyKieli: Kieli | null;
      /**
       * Aiemmasta kyselystä muistetut esitiedot, joilla uusi kysely
       * esitäytetään. `null` kun käyttäjä ei ole vielä tehnyt yhtään kyselyä
       * tai tallennettu sisältö on vanhentunutta skeemaversiota.
       */
      tallennetutEsitiedot: SerializableEsitiedot | null;
    };

function buildLoginUrl(request: Request): string {
  const url = new URL(request.url);
  const target = `${url.pathname}${url.search}` || "/";
  return `/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(target)}`;
}

function readRetentionDays(envName: string, fallback: number): number {
  const raw = process.env[envName];
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

/**
 * Hae ProcessingAppin sisäinen resurssi. 204 tarkoittaa "ei sisältöä" ja
 * palauttaa `null`.
 *
 * `kriittinen`-haussa virhestatus heitetään, jotta kutsuja merkitsee Omat
 * tiedot -datan epäonnistuneeksi: luonnoksen tai raportin virhe ei saa näyttää
 * samalta kuin sen puuttuminen, muuten raporttikortti katoaa hiljaa eikä uuden
 * kyselyn aloitus varoita aiemman raportin korvaamisesta.
 */
async function fetchInternal<T>(
  path: string,
  headers: Record<string, string>,
  { kriittinen = false }: { kriittinen?: boolean } = {},
): Promise<T | null> {
  const res = await processingAppFetch(path, { method: "GET", headers });
  if (res.status === 204) return null;
  if (!res.ok) {
    logger.warn(`home.loader: ${path} returned ${res.status}`);
    if (kriittinen) throw new Error(`${path} returned ${res.status}`);
    return null;
  }
  return (await res.json()) as T;
}

const getHomeData = createServerFn({ method: "GET" }).handler(async (): Promise<HomeData> => {
  const request = getRequest();
  // Vaaditaan kirjautuminen ja `User`/`Admin`-rooli.
  logAuthDecision(request, "home.loader");
  const id = getEntraIdentity(request);
  if (!id) {
    // Tunnistautumaton (esim. istunto vanheni): ohjaa kirjautumaan.
    throw redirect({ href: buildLoginUrl(request) });
  }
  if (!hasAppAccess(request)) {
    // Tunnistautunut, mutta ei User/Admin-roolia → näytä "ei oikeutta".
    return { kind: "forbidden" };
  }

  const isDev = process.env.NODE_ENV !== "production";
  const buildInfo = isDev
    ? "dev build"
    : [process.env.APP_VERSION, process.env.BUILD_TIMESTAMP].filter(Boolean).join(" \u00b7 ") ||
      null;
  const ssrLocale = (getRequestLocale() || "fi") as Kieli;
  let upn = GetAzureUsername(request);

  const headers = entraHeaders(request);
  const omatTiedot: OmatTiedotData = { luonnos: null, raportti: null };
  let draft: SerializableDraft | null = null;
  let kyselyKieli: Kieli | null = null;
  let omatTiedotLoadError = false;
  let tallennetutEsitiedot: SerializableEsitiedot | null = null;

  if (headers["x-entra-oid"]) {
    try {
      const [profiili, istunto, raportti, esitiedot] = await Promise.all([
        fetchInternal<KayttajaProfiili>("/api/internal/kayttaja/oma", headers),
        fetchInternal<IstunnonTila>("/api/internal/istunnot/oma", headers, { kriittinen: true }),
        fetchInternal<RaporttiMeta>("/api/internal/raportit/oma", headers, { kriittinen: true }),
        fetchInternal<TallennetutEsitiedot>("/api/internal/kayttaja/esitiedot", headers),
      ]);
      draft = istunto as SerializableDraft | null;
      tallennetutEsitiedot = esitiedot as SerializableEsitiedot | null;

      if (profiili) {
        if (profiili.entraUpn) upn = profiili.entraUpn;
        kyselyKieli = profiili.kyselyKieli ?? null;
        // SSR-oletuskieli tallennetusta `ui_kieli`:stä. Muutetaan
        // pyyntökohtainen i18n-instanssi → SSR renderöityy oikealla kielellä.
        // HUOM: Omat tiedot -korttien nimiä ei resolvoida tällä kielellä vaan
        // ne välitetään `LocalizedString`-muodossa selaimeen, joten kielen
        // vaihto ei vaadi loaderin revalidointia (eikä uusia ProcessingApp-
        // kutsuja).
        if (profiili.uiKieli && profiili.uiKieli !== ssrLocale) {
          try {
            await getRequestI18n()?.changeLanguage(profiili.uiKieli);
          } catch (langErr) {
            logger.warn("home.loader: ui_kieli changeLanguage epäonnistui", langErr);
          }
        }
      }

      if (istunto) {
        const sessionDays = readRetentionDays("AIMO_SESSION_RETENTION_DAYS", 180);
        let tutkintoNimi: LocalizedString | null = null;
        // Jos pääkäyttäjä on poistanut istunnon tutkinnon, keskeneräistä kyselyä
        // ei voi enää jatkaa (haastattelun aloitus/raportointi hylkää poistetun
        // tutkinto_id:n). Piilotetaan tällöin koko luonnoskortti ja nollataan
        // draft, jottei Omat tiedot -näkymään jää umpikujaan johtavaa "Jatka"-
        // polkua. Piilotetaan vain kun tutkintolista tosiasiassa latautui
        // (ei-null) eikä tutkintoa löydy — hetkellinen hakuvirhe (null) ei saa
        // piilottaa validia luonnosta.
        let tutkintoPoistettu = false;
        // Valitun osaamisalan nimi luonnoskortille, jos istuntoon on
        // tallennettu osaamisalakoodi ja se löytyy valitun profiilin
        // osaamisaloista. Puuttuu, jos osaamisalaa ei ole valittu.
        let osaamisalaNimi: LocalizedString | null = null;
        if (istunto.tutkintoId) {
          const tutkinnot = await fetchInternal<TutkinnotResponse>(
            "/api/internal/tutkinnot",
            headers,
          );
          const match = tutkinnot?.find((tk) => tk.id === istunto.tutkintoId);
          // Profiilit ovat tutkinnon alla; osaamisalat luetaan valitusta
          // profiilista. Jos pääkäyttäjä on poistanut tutkinnon TAI valitun
          // profiilin, luonnosta ei voi enää jatkaa → piilotetaan kortti.
          const profiili =
            istunto.profiiliId != null
              ? match?.profiilit?.find((p) => p.id === istunto.profiiliId)
              : undefined;
          if (tutkinnot && !match) {
            tutkintoPoistettu = true;
          } else if (tutkinnot && match && istunto.profiiliId != null && !profiili) {
            tutkintoPoistettu = true;
          } else {
            tutkintoNimi = match?.nimi ?? null;
            if (istunto.osaamisalaKoodi) {
              const oa = profiili?.osaamisalat?.find(
                (o) => String(o.koodiarvo) === String(istunto.osaamisalaKoodi),
              );
              if (oa) osaamisalaNimi = oa.nimi ?? null;
            }
          }
        }
        if (tutkintoPoistettu) {
          draft = null;
        } else {
          omatTiedot.luonnos = {
            tutkinto: tutkintoNimi,
            osaamisala: osaamisalaNimi,
            paivitetty: istunto.updatedAt,
            poistuu: addDaysIso(istunto.updatedAt, sessionDays),
          };
        }
      }

      if (raportti) {
        const reportDays = readRetentionDays("AIMO_REPORT_RETENTION_DAYS", 180);
        // Raportin tutkinto ja kohdeosaamisala luetaan tallennetusta
        // raporttidatasta (sama kenttä jota web-näkymä ja PDF käyttävät).
        // Osaamisala puuttuu, jos raporttia ei ole kohdennettu osaamisalaan.
        omatTiedot.raportti = {
          tutkinto: raportti.raporttiData?.tutkinto?.nimi ?? null,
          osaamisala: raportti.raporttiData?.tutkinto?.osaamisala ?? null,
          alkuperainenKieli: raportti.alkuperainenKieli,
          luotu: raportti.valmistunutAt,
          poistuu: addDaysIso(raportti.valmistunutAt, reportDays),
        };
      }
    } catch (e) {
      // ProcessingApp saavuttamaton/aikakatkaistu: emme voi tietää onko
      // käyttäjällä luonnosta/raporttia. Merkitään virhe, jottei Omat tiedot
      // -näkymää ohiteta (ks. ostu.main.view: onOmatTiedotSisaltoa).
      logger.error("home.loader: alkutilan haku epäonnistui", (e as Error)?.message);
      omatTiedotLoadError = true;
    }
  }

  return {
    kind: "ok",
    buildInfo,
    upn: upn ?? null,
    omatTiedot,
    omatTiedotLoadError,
    draft,
    kyselyKieli,
    tallennetutEsitiedot,
  };
});

export const Route = createFileRoute("/")({
  loader: () => getHomeData(),
  component: Home,
  errorComponent: HomeErrorComponent,
});

function Home() {
  const data = Route.useLoaderData();
  const { t } = useTranslation();

  if (data.kind === "forbidden") {
    return (
      <Box sx={{ maxWidth: 600, mx: "auto", py: 6, textAlign: "center" }}>
        <Typography variant="h4" component="h1" gutterBottom>
          {t("errors.forbidden.title")}
        </Typography>
        <Typography sx={{ mb: 4, color: "text.secondary" }}>
          {t("errors.forbidden.body")}
        </Typography>
        <Button variant="contained" href="/logout">
          {t("userMenu.logout")}
        </Button>
      </Box>
    );
  }

  return (
    <OstuMainView
      buildInfo={data.buildInfo ?? undefined}
      initialUpn={data.upn ?? undefined}
      initialOmatTiedot={data.omatTiedot}
      initialOmatTiedotLoadError={data.omatTiedotLoadError}
      initialDraft={data.draft}
      initialKyselyKieli={data.kyselyKieli}
      initialTallennetutEsitiedot={data.tallennetutEsitiedot}
    />
  );
}

function HomeErrorComponent({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const status =
    error && typeof error === "object" && "status" in error
      ? (error as { status?: number }).status
      : undefined;
  const isUnauthorized = status === 401;
  useEffect(() => {
    if (isUnauthorized) redirectToLogin();
  }, [isUnauthorized]);

  if (isUnauthorized) {
    return (
      <Box sx={{ maxWidth: 600, mx: "auto", py: 6, textAlign: "center" }}>
        <Typography variant="h4" component="h1" gutterBottom>
          {t("errors.unauthorized.title", "Kirjaudutaan…")}
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>
          {t(
            "errors.unauthorized.body",
            "Istunto on vanhentunut. Sinut ohjataan kirjautumaan uudelleen.",
          )}
        </Typography>
      </Box>
    );
  }

  const title = status === 404 ? t("errors.notFound.title") : t("errors.generic.title");
  const body = status === 404 ? t("errors.notFound.body") : t("errors.generic.body");

  let detail: string | undefined;
  if (import.meta.env.DEV && error instanceof Error) detail = error.stack ?? error.message;

  return (
    <Box sx={{ maxWidth: 600, mx: "auto", py: 6, textAlign: "center" }}>
      <Typography variant="h4" component="h1" gutterBottom>
        {title}
      </Typography>
      <Typography sx={{ mb: 4, color: "text.secondary" }}>{body}</Typography>
      <Button variant="contained" component={Link} to="/">
        {t("errors.backToHome")}
      </Button>
      {detail && (
        <Box
          component="pre"
          sx={{
            mt: 4,
            p: 2,
            textAlign: "left",
            overflowX: "auto",
            bgcolor: "grey.100",
            borderRadius: 1,
          }}
        >
          <code>{detail}</code>
        </Box>
      )}
    </Box>
  );
}
