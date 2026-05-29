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
import { Container, CssBaseline, ThemeProvider } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { RouterContextProvider } from "react-router";
import {
  data,
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
} from "react-router";
import type { Route } from "./+types/root";
import {
  type AccessibilityStatementData,
  accessibilityStatementContext,
  type CustomThemeConfig,
  cspNonceContext,
  ostuBotThemeConfigContext,
} from "./context";
import { useCspNonce } from "./csp";
import { createEmotionCache } from "./emotion";
import { TopBar } from "./layout/TopBar";
import { TopBarProvider } from "./layout/topbar.context";
import { getLocale, i18nextMiddleware } from "./middleware/i18next";
import { createAppTheme } from "./theme";

export const middleware = [i18nextMiddleware];
export async function loader({ context }: Route.LoaderArgs) {
  const locale = getLocale(context);
  let cspNonce: string | null = null;
  let themeConfig: CustomThemeConfig | null = null;
  let accessibilityStatement: AccessibilityStatementData | null = null;
  try {
    const ctx = context as unknown as RouterContextProvider;
    const val = ctx?.get?.(cspNonceContext);
    if (typeof val === "string" && val.length > 0) cspNonce = val;
    const themeVal = ctx?.get?.(ostuBotThemeConfigContext);
    if (themeVal && typeof themeVal === "object") {
      themeConfig = themeVal as CustomThemeConfig;
    }
    const accessibilityVal = ctx?.get?.(accessibilityStatementContext);
    if (accessibilityVal && typeof accessibilityVal === "object") {
      accessibilityStatement = accessibilityVal as AccessibilityStatementData;
    }
  } catch {}
  const featureFlags: Partial<
    Record<
      | "showStudentProfiles"
      | "showReplySuggestions"
      | "showAnswerAnalysis"
      | "allowRegenerateReport"
      | "showRelatedLabel",
      boolean
    >
  > = {};
  const envToBool = (v: string | undefined) =>
    typeof v === "string" ? v.trim().toLowerCase() === "true" : false;
  if (process.env.VITE_SHOW_STUDENT_PROFILES !== undefined)
    featureFlags.showStudentProfiles = envToBool(process.env.VITE_SHOW_STUDENT_PROFILES);
  if (process.env.VITE_SHOW_REPLY_SUGGESTIONS !== undefined)
    featureFlags.showReplySuggestions = envToBool(process.env.VITE_SHOW_REPLY_SUGGESTIONS);
  if (process.env.VITE_SHOW_ANSWER_ANALYSIS !== undefined)
    featureFlags.showAnswerAnalysis = envToBool(process.env.VITE_SHOW_ANSWER_ANALYSIS);
  if (process.env.VITE_ALLOW_REGENERATE_REPORT !== undefined)
    featureFlags.allowRegenerateReport = envToBool(process.env.VITE_ALLOW_REGENERATE_REPORT);
  if (process.env.VITE_SHOW_RELATED_LABEL !== undefined)
    featureFlags.showRelatedLabel = envToBool(process.env.VITE_SHOW_RELATED_LABEL);
  return data({ locale, cspNonce, featureFlags, themeConfig, accessibilityStatement });
}
export function meta({}: Route.MetaArgs) {
  return [{ title: "Aimo" }];
}
export default function App() {
  const { locale, cspNonce, featureFlags, themeConfig, accessibilityStatement } =
    useLoaderData<typeof loader>();
  const { i18n } = useTranslation();
  const serverOrContextNonce = cspNonce ?? useCspNonce();
  const isProd =
    import.meta.env.PROD ||
    (typeof process !== "undefined" && process.env?.NODE_ENV === "production");
  const nonce = isProd ? (serverOrContextNonce ?? undefined) : undefined;
  const emotionCache = createEmotionCache(nonce);
  const currentLang = i18n.language || locale || "fi";
  return (
    <html lang={currentLang} dir={i18n.dir(currentLang)}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {themeConfig?.logo?.favicon && <link rel="icon" href={themeConfig.logo.favicon} />}
        {nonce ? <meta name="csp-nonce" content={nonce} /> : null}
        <Meta />
        <Links />

        <meta name="emotion-insertion-point" content="" />
      </head>
      <body>
        <CacheProvider value={emotionCache}>
          <ThemeProvider theme={createAppTheme({ themeConfig })}>
            <CssBaseline />
            <TopBarProvider>
              <TopBar
                logoSrc={themeConfig?.logo?.topbar}
                backgroundColor={themeConfig?.topBarBackgroundColor}
                textColor={themeConfig?.topBarTextColor}
              />
              <Container
                maxWidth="lg"
                sx={{
                  py: 4,
                }}
              >
                <Outlet />
              </Container>
            </TopBarProvider>
          </ThemeProvider>
        </CacheProvider>
        <ScrollRestoration nonce={nonce ?? undefined} />

        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `window.__OSTU_FEATURE_FLAGS__=${JSON.stringify(featureFlags)};window.__OSTU_ACCESSIBILITY_STATEMENT__=${JSON.stringify(accessibilityStatement)};`,
          }}
        />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Hups!";
  let details = "Tapahtui odottamaton virhe.";
  let stack: string | undefined;
  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Virhe";
    details =
      error.status === 404 ? "Pyydettyä sivua ei löytynyt." : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }
  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
