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

import { logger } from "@ostu/utils";
import { tallennaRaporttiPdf } from "../../../services/interviewsService";

export async function action({ request }: { request: Request }) {
  try {
    const threadId = request.headers.get("x-thread-id")?.trim();
    if (!threadId) {
      return new Response(JSON.stringify({ error: "Puuttuva x-thread-id -otsake" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    logger.info(`[${threadId}] tallennaRaporttiPdf-endpointtia kutsuttu`);

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/pdf")) {
      return new Response(JSON.stringify({ error: "Odotettiin Content-Type: application/pdf" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const arrayBuffer = await request.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return new Response(JSON.stringify({ error: "Tyhjä PDF-runko" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const pdfBuffer = Buffer.from(arrayBuffer);
    await tallennaRaporttiPdf(threadId, pdfBuffer);
    logger.debug(`[${threadId}] Raportti-PDF tallennettu (${pdfBuffer.byteLength} tavua)`);

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("tallennaRaporttiPdf.action epäonnistui:", (error as Error)?.message);
    return new Response(JSON.stringify({ error: "Palvelimen sisäinen virhe" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
