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

import { CacheProvider } from "@emotion/react";
import robotoVariableUrl from "@fontsource-variable/roboto/index.css?url";
import { Container, CssBaseline, ThemeProvider } from "@mui/material";
import { createRootRoute, HeadContent, Outlet, Scripts, useLocation } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getAdminPathPrefix, isAdminPathname } from "~/admin/adminPathPrefix";
import {
  getEperusteetApiUrl,
  getEperusteetWebUrl,
  getTotsuApiUrl,
  getTotsuWebUrl,
} from "~/admin/eperusteetWebUrls";
import { redirectToLogin } from "~/api/fetchUtils";
import appCss from "~/app.css?url";
import { GetAzureUsername, isAdmin } from "~/auth/authUtils";
import { SnackbarProvider } from "~/components/feedback/snackbar.context";
import type { AccessibilityStatementData, CustomThemeConfig } from "~/context";
import { useCspNonce } from "~/csp";
import { createEmotionCache } from "~/emotion";
import { getRequestLocale, getRequestNonce } from "~/i18n/requestI18n";
import { TopBar } from "~/layout/TopBar";
import { TopBarProvider } from "~/layout/topbar.context";
import { createAppTheme } from "~/theme";

type FeatureFlagKey =
  | "showStudentProfiles"
  | "showReplySuggestions"
  | "showAnswerAnalysis"
  | "allowRegenerateReport"
  | "showRelatedLabel"
  | "showOpintopolkuFixtures"
  | "showTutkinnotTools"
  | "showTutkinnotDiffFixtures";

type RootData = {
  locale: string;
  cspNonce: string | null;
  featureFlags: Partial<Record<FeatureFlagKey, boolean>>;
  themeConfig: CustomThemeConfig | null;
  accessibilityStatement: AccessibilityStatementData | null;
  adminPathPrefix: string;
  adminLinkHref: string | null;
  /** Kirjautuneen käyttäjän `EntraUpn` yläpalkin käyttäjävalikkoon. */
  upn: string | null;
  /** ePerusteet-/TOTSU-julkisten katselusivujen base-URL:t (hallinta-UI:n linkit). */
  eperusteetWebUrl: string;
  totsuWebUrl: string;
  /** ePerusteet-/TOTSU-koneluettavien rajapintojen base-URL:t (hallinta-UI:n lukutila). */
  eperusteetApiUrl: string;
  totsuApiUrl: string;
};

/**
 * Palvelinpuolen juuridatat: CSP nonce (ALS), ajonaikainen teema/saavutettavuus-
 * seloste (tiedostot), ominaisuusliput (env) ja pääkäyttäjälle näytettävä
 * hallintalinkki. Ajetaan SSR:ssä inline ja client-navigoinneissa RPC:nä.
 */
const getRootData = createServerFn({ method: "GET" }).handler(async (): Promise<RootData> => {
  const { getTheme } = await import("../../server/theme.server");
  const { getAccessibilityStatement } = await import("../../server/accessibilityStatement.server");
  const request = getRequest();

  const cspNonce = getRequestNonce() ?? null;
  // Teema ja saavutettavuusseloste luetaan prosessitason välimuistista (ei
  // DB-yhteyttä, ei per-pyyntö-hakua). Molemmat palauttavat aina arvon
  // (tuore/vanhentunut/tyhjä), eivätkä koskaan heitä.
  const themeConfig = await getTheme();
  const accessibilityStatement = await getAccessibilityStatement();

  // Ominaisuusliput luetaan AJONAIKAISESTI `process.env.HELPER_*`:stä (Bun lataa
  // `.env`:n; tuotannossa Container App -ympäristömuuttujat), joten sama image
  // toimii kaikissa ympäristöissä. Määrittelemätön muuttuja = false. Arvot
  // injektoidaan clientille (`window.__OSTU_FEATURE_FLAGS__`), ks. alla.
  const envToBool = (v: string | undefined) =>
    typeof v === "string" ? v.trim().toLowerCase() === "true" : false;
  const featureFlags: Record<FeatureFlagKey, boolean> = {
    showStudentProfiles: envToBool(process.env.HELPER_SHOW_STUDENT_PROFILES),
    showReplySuggestions: envToBool(process.env.HELPER_SHOW_REPLY_SUGGESTIONS),
    showAnswerAnalysis: envToBool(process.env.HELPER_SHOW_ANSWER_ANALYSIS),
    allowRegenerateReport: envToBool(process.env.HELPER_ALLOW_REGENERATE_REPORT),
    showRelatedLabel: envToBool(process.env.HELPER_SHOW_RELATED_LABEL),
    showOpintopolkuFixtures: envToBool(process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES),
    showTutkinnotTools: envToBool(process.env.HELPER_SHOW_TUTKINNOT_TOOLS),
    showTutkinnotDiffFixtures: envToBool(process.env.HELPER_SHOW_TUTKINNOT_DIFF_FIXTURES),
  };

  // Hallintalinkki yläpalkkiin vain pääkäyttäjille (Easy Auth -roolit).
  const adminPathPrefix = getAdminPathPrefix();
  const adminLinkHref = isAdmin(request) ? `/${adminPathPrefix}` : null;

  // Kirjautuneen käyttäjän näytettävä tunniste yläpalkin käyttäjävalikkoon.
  // Luetaan jo juuriloaderissa (SSR), jotta käyttäjänimi renderöityy heti
  // palvelinpuolella eikä vasta asiakaspuolen efektissä.
  const upn = GetAzureUsername(request);

  return {
    locale: getRequestLocale(),
    cspNonce,
    featureFlags,
    themeConfig,
    accessibilityStatement,
    adminPathPrefix,
    adminLinkHref,
    upn,
    eperusteetWebUrl: getEperusteetWebUrl(),
    totsuWebUrl: getTotsuWebUrl(),
    eperusteetApiUrl: getEperusteetApiUrl(),
    totsuApiUrl: getTotsuApiUrl(),
  };
});

export const Route = createRootRoute({
  head: () => ({
    meta: [{ title: "Aimo" }],
    links: [
      // Roboto variable -fontti yhtenä <link rel="stylesheet"> -tagina, jotta
      // SSR ja client tuottavat identtisen HTML:n (ei hydraatio-mismatchia).
      { rel: "stylesheet", href: robotoVariableUrl },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  loader: () => getRootData(),
  component: RootComponent,
  errorComponent: RootErrorComponent,
});

function RootComponent() {
  const {
    locale,
    cspNonce,
    featureFlags,
    themeConfig,
    accessibilityStatement,
    adminPathPrefix,
    adminLinkHref,
    upn,
    eperusteetWebUrl,
    totsuWebUrl,
    eperusteetApiUrl,
    totsuApiUrl,
  } = Route.useLoaderData();
  const { i18n } = useTranslation();
  const location = useLocation();

  // Hallintapuun reitit tuovat oman koko sivun kromin (teema, yläpalkki,
  // sivupalkki) AdminLayoutissa, joten ohitetaan opiskelijan TopBar + Container.
  // Tunnistus huomioi sekä kanonisen sisäisen polun että julkisen prefiksin
  // (ks. router-rewrite, `app/router.tsx`).
  const isAdminPath = isAdminPathname(location.pathname, adminPathPrefix);

  const contextNonce = useCspNonce();
  const isProd =
    import.meta.env.PROD ||
    (typeof process !== "undefined" && process.env?.NODE_ENV === "production");
  const nonce = isProd ? (cspNonce ?? contextNonce ?? undefined) : undefined;
  const emotionCache = createEmotionCache(nonce);
  const currentLang = i18n.language || locale || "fi";

  return (
    <html lang={currentLang} dir={i18n.dir(currentLang)}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {themeConfig?.logo?.favicon && <link rel="icon" href={themeConfig.logo.favicon} />}
        {nonce ? <meta name="csp-nonce" content={nonce} /> : null}
        <HeadContent />
        <meta name="emotion-insertion-point" content="" />
      </head>
      <body>
        <CacheProvider value={emotionCache}>
          <ThemeProvider theme={createAppTheme({ themeConfig })}>
            <CssBaseline />
            <TopBarProvider>
              <SnackbarProvider>
                {isAdminPath ? (
                  <Outlet />
                ) : (
                  <>
                    <TopBar
                      logoSrc={themeConfig?.logo?.topbar}
                      backgroundColor={themeConfig?.topBarBackgroundColor}
                      textColor={themeConfig?.topBarTextColor}
                      adminLinkHref={adminLinkHref ?? undefined}
                      upn={upn ?? undefined}
                    />
                    <Container maxWidth="lg" sx={{ py: 4 }}>
                      <Outlet />
                    </Container>
                  </>
                )}
              </SnackbarProvider>
            </TopBarProvider>
          </ThemeProvider>
        </CacheProvider>

        <script
          nonce={nonce}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: serialisoidut, palvelimella tuotetut liput/seloste/prefiksi
          dangerouslySetInnerHTML={{
            // `__AIMO_ADMIN_PATH_PREFIX__` luetaan client-puolen router-rewritessä
            // (`app/router.tsx`) ennen hydraatiota. Inline-skripti suoritetaan ennen
            // moduuliskriptejä (`<Scripts />`), joten arvo on saatavilla ajoissa.
            __html: `window.__OSTU_FEATURE_FLAGS__=${JSON.stringify(featureFlags)};window.__OSTU_ACCESSIBILITY_STATEMENT__=${JSON.stringify(accessibilityStatement)};window.__AIMO_ADMIN_PATH_PREFIX__=${JSON.stringify(adminPathPrefix)};window.__AIMO_EPERUSTEET_WEB_URL__=${JSON.stringify(eperusteetWebUrl)};window.__AIMO_EPERUSTEET_TOTSU_WEB_URL__=${JSON.stringify(totsuWebUrl)};window.__AIMO_EPERUSTEET_API_URL__=${JSON.stringify(eperusteetApiUrl)};window.__AIMO_EPERUSTEET_TOTSU_API_URL__=${JSON.stringify(totsuApiUrl)};`,
          }}
        />
        <Scripts />
      </body>
    </html>
  );
}

function RootErrorComponent({ error }: { error: unknown }) {
  // 401 kesken navigaation (istunto vanheni): ohjataan ylätason navigaationa
  // kirjautumiseen, kuten invokeServerFn tekee server-funktiokutsuille.
  const status =
    error && typeof error === "object" && "status" in error
      ? (error as { status?: number }).status
      : undefined;
  const isUnauthorized = status === 401;
  useEffect(() => {
    if (isUnauthorized) redirectToLogin();
  }, [isUnauthorized]);

  let message = "Hups!";
  let details = "Tapahtui odottamaton virhe.";
  if (isUnauthorized) {
    message = "Kirjaudutaan…";
    details = "Istunto on vanhentunut. Sinut ohjataan kirjautumaan uudelleen.";
  } else if (status === 404) {
    message = "404";
    details = "Pyydettyä sivua ei löytynyt.";
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
  }

  return (
    <html lang="fi">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <HeadContent />
      </head>
      <body>
        <main className="pt-16 p-4 container mx-auto">
          <h1>{message}</h1>
          <p>{details}</p>
        </main>
        <Scripts />
      </body>
    </html>
  );
}
