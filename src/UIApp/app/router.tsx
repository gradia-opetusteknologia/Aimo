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

import { createRouter } from "@tanstack/react-router";
import { CANONICAL_ADMIN_PATH_PREFIX, getAdminPathPrefix } from "~/admin/adminPathPrefix";
import { routeTree } from "./routeTree.gen";

/**
 * Selain-URL → reitittimen sisäinen URL. Hallintapuun reitit on paistettu
 * kiinteään kanoniseen polkuun ("/hallinta"); kun julkinen prefiksi on jokin muu,
 * `"/<prefix>"` kartoitetaan kanoniseen polkuun (jotta paistettu reitti matchaa)
 * ja suora `"/hallinta"`-kutsu kartoitetaan etusivulle "/", jolloin kanoninen
 * polku ei paljasta hallintapuuta silloin kun se on siirretty muualle.
 *
 * HUOM: piilotus tehdään kartoittamalla "/" (EI reitittömään sentinel-polkuun),
 * koska TanStack kanonisoi selain-URL:n `output(input(url))`-muotoon ja tekee
 * näkyvän redirectin jos ne eroavat. `output("/") === "/"`, joten selain
 * redirectataan siististi etusivulle (vrt. `/$`-catch-all). Oletustapauksessa
 * (prefiksi == kanoninen) ei tehdä mitään.
 */
function rewriteInput(url: URL): URL | undefined {
  const pub = getAdminPathPrefix();
  if (pub === CANONICAL_ADMIN_PATH_PREFIX) return undefined;
  const canon = `/${CANONICAL_ADMIN_PATH_PREFIX}`;
  const pubSeg = `/${pub}`;
  if (url.pathname === pubSeg || url.pathname.startsWith(`${pubSeg}/`)) {
    url.pathname = canon + url.pathname.slice(pubSeg.length);
    return url;
  }
  if (url.pathname === canon || url.pathname.startsWith(`${canon}/`)) {
    url.pathname = "/";
    return url;
  }
  return undefined;
}

/**
 * Reitittimen sisäinen URL → selain-URL. Kanoninen "/hallinta" muunnetaan
 * takaisin julkiseksi prefiksiksi linkkejä ja historiaa varten (TanStack `Link`
 * `to` käyttää sisäistä kanonista polkua).
 */
function rewriteOutput(url: URL): URL | undefined {
  const pub = getAdminPathPrefix();
  if (pub === CANONICAL_ADMIN_PATH_PREFIX) return undefined;
  const canon = `/${CANONICAL_ADMIN_PATH_PREFIX}`;
  if (url.pathname === canon || url.pathname.startsWith(`${canon}/`)) {
    url.pathname = `/${pub}${url.pathname.slice(canon.length)}`;
    return url;
  }
  return undefined;
}

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    // Julkinen, AJONAIKAINEN hallintaprefiksi (`AIMO_ADMIN_PATH_PREFIX`) kytketään
    // kiinteään kanoniseen reittiin (`/hallinta`) kaksisuuntaisella rewritella.
    // Oletustapauksessa (prefiksi == kanoninen) molemmat funktiot ovat no-op.
    rewrite: {
      input: ({ url }) => rewriteInput(url),
      output: ({ url }) => rewriteOutput(url),
    },
    // Virhe- ja 404-näkymät tulevat reittikohtaisista errorComponent/__root
    // -määrityksistä; pidetään oletukset minimaalisina.
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
