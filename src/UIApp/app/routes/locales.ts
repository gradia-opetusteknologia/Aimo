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

import { Kieli } from "@ostu/models";
import { logger } from "@ostu/utils";
import { cacheHeader } from "pretty-cache-header";
import { data } from "react-router";
import { z } from "zod";
import resources from "~/locales";
import type { Route } from "./+types/locales";

type Lang = keyof typeof resources;

export async function loader({ params }: Route.LoaderArgs) {
  const parsedLang = Kieli.safeParse(params.lng);
  if (!parsedLang.success) {
    logger.warn("locales.loader: invalid language", params.lng);
    return data(
      { error: "Invalid language" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const lang = parsedLang.data as Lang;
  const namespaces = resources[lang];
  type NamespaceKey = Extract<keyof typeof namespaces, string>;
  const NamespaceSchema = z.custom<NamespaceKey>(
    (v): v is NamespaceKey => typeof v === "string" && v in namespaces,
    { message: "Invalid namespace" },
  );
  const parsedNs = NamespaceSchema.safeParse(params.ns);
  if (!parsedNs.success) {
    logger.warn("locales.loader: invalid namespace", params.ns);
    return data(
      { error: "Invalid namespace" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const ns = parsedNs.data;
  const headers = new Headers();
  if (process.env.NODE_ENV === "production") {
    headers.set(
      "Cache-Control",
      cacheHeader({
        maxAge: "2h",
        sMaxage: "4h",
        staleWhileRevalidate: "12h",
        staleIfError: "2d",
      }),
    );
  } else {
    headers.set("Cache-Control", "no-store");
  }
  return data(namespaces[ns], { headers });
}
