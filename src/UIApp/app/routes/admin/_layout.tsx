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

import Box from "@mui/material/Box";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { KayttajaProfiili, Kieli } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useTranslation } from "react-i18next";
import { processingAppFetch } from "~/api/fetchUtils";
import { GetAzureUsername, isAdmin } from "~/auth/authUtils";
import { MOCK_ENTRA_UPN } from "~/auth/mockUser";
import { entraHeaders } from "~/auth/serverAuth";
import { getRequestI18n, getRequestLocale } from "~/i18n/requestI18n";
import { ensureAdminTranslations } from "~/locales/admin";
import AdminSidebar from "~/views/admin/AdminSidebar";
import AdminTopBar from "~/views/admin/AdminTopBar";
import { createAdminTheme } from "~/views/admin/adminTheme";

const adminTheme = createAdminTheme();

/**
 * Hallintapuun layout-loaderin palvelinfunktio. Tarkistaa
 * `Admin`-roolin (palauttaa `authorized:false` muutoin → loader ohjaa etusivulle),
 * liittää admin-käännökset per-request-instanssiin SSR:ää varten ja ratkaisee
 * UI-kielen käyttäjän `ui_kieli`:stä.
 */
const getAdminLayoutData = createServerFn({ method: "GET" }).handler(async () => {
  const request = getRequest();
  // Roolittomalle tunnistautuneelle: ei paljasteta hallintapuun olemassaoloa.
  // Itse ohjaus tehdään reitin loaderissa (`redirect`), koska TanStack Startissa
  // server-funktiosta heitetty `notFound()` ei välity luotettavasti
  // `notFoundComponent`:iin SSR-/suoranavigoinnissa → näkyi palvelinvirheenä.
  if (!isAdmin(request)) {
    return { authorized: false as const };
  }
  const upn = GetAzureUsername(request) ?? MOCK_ENTRA_UPN;

  const i18n = getRequestI18n();
  if (i18n) ensureAdminTranslations(i18n);

  let locale = (getRequestLocale() || "fi") as Kieli;
  const headers = entraHeaders(request);
  if (headers["x-entra-oid"]) {
    try {
      const res = await processingAppFetch("/api/internal/kayttaja/oma", {
        method: "GET",
        headers,
      });
      if (res.ok) {
        const profiili = (await res.json()) as KayttajaProfiili;
        if (profiili?.uiKieli && profiili.uiKieli !== locale) {
          await getRequestI18n()?.changeLanguage(profiili.uiKieli);
          locale = profiili.uiKieli;
        }
      }
    } catch (e) {
      logger.warn("admin._layout.loader: ui_kieli-haku epäonnistui", (e as Error)?.message);
    }
  }

  return { authorized: true as const, upn, locale };
});

export const Route = createFileRoute("/hallinta")({
  loader: async () => {
    const data = await getAdminLayoutData();
    // Roolittomalle ohjaus etusivulle — sama käytös kuin tuntemattomilla poluilla
    // (`/$`-catch-all), joten hallintapuun olemassaoloa ei paljasteta. `redirect()`
    // välittyy luotettavasti sekä SSR:ssä että client-navigoinnissa (toisin kuin
    // `notFound()`, ks. server-funktion kommentti).
    if (!data.authorized) {
      throw redirect({ to: "/" });
    }
    return data;
  },
  component: AdminLayout,
  errorComponent: AdminErrorComponent,
  notFoundComponent: AdminNotFound,
});

function AdminLayout() {
  const { upn } = Route.useLoaderData();
  // Selainpuolella admin-käännökset eivät ole i18next-singletonissa; liitetään
  // ne ennen lapsikomponenttien renderöintiä (idempotentti).
  const { i18n } = useTranslation();
  ensureAdminTranslations(i18n);
  return (
    <ThemeProvider theme={adminTheme}>
      <CssBaseline />
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        <AdminTopBar upn={upn} />
        <Box sx={{ display: "flex", flex: 1, minHeight: 0 }}>
          <AdminSidebar />
          <Box
            component="main"
            sx={{ flex: 1, minWidth: 0, overflowY: "auto", p: { handheld: 2, desktop: 4 } }}
          >
            <Box sx={{ maxWidth: 1160, mx: "auto" }}>
              <Outlet />
            </Box>
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
}

/** Neutraali 404-näkymä: ei paljasteta hallintapuun olemassaoloa. */
function AdminNotFound() {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        p: 4,
        textAlign: "center",
      }}
    >
      <Typography component="h1" sx={{ fontSize: 48, fontWeight: 400 }}>
        404
      </Typography>
      <Typography sx={{ mt: 1 }}>Pyydettyä sivua ei löytynyt.</Typography>
    </Box>
  );
}

function AdminErrorComponent({ error }: { error: unknown }) {
  const status =
    error && typeof error === "object" && "status" in error
      ? (error as { status?: number }).status
      : undefined;
  const notFoundError = status === 404;
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        p: 4,
        textAlign: "center",
      }}
    >
      <Typography component="h1" sx={{ fontSize: 48, fontWeight: 400 }}>
        {notFoundError ? "404" : "Virhe"}
      </Typography>
      <Typography sx={{ mt: 1 }}>
        {notFoundError ? "Pyydettyä sivua ei löytynyt." : "Tapahtui odottamaton virhe."}
      </Typography>
    </Box>
  );
}
