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
import type { LoaderFunctionArgs } from "react-router";

export async function action({ request }: LoaderFunctionArgs) {
  try {
    const contentType = request.headers.get("Content-Type") || "";
    let lng: unknown;
    if (contentType.includes("application/json")) {
      const body = await request.json().catch(() => ({}) as any);
      lng = body?.lng;
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      lng = form.get("lng");
    }
    const value = typeof lng === "string" ? lng : "";
    const parsed = Kieli.safeParse(value);
    if (!parsed.success) {
      logger.warn("set-locale.action: invalid language", value);
      return new Response(JSON.stringify({ error: "Invalid language" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: true, lng: value }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error: any) {
    logger.error("set-locale.action failed:", error?.message, error);
    return new Response(JSON.stringify({ error: error?.message || "Kielen asetus epäonnistui" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
