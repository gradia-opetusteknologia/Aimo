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

import createCache from "@emotion/cache";

export function createEmotionCache(nonce?: string) {
  let resolvedNonce: string | undefined = nonce;
  let insertionPoint: HTMLElement | undefined;
  if (typeof document !== "undefined") {
    const cspMeta = document.querySelector('meta[name="csp-nonce"]') as HTMLMetaElement | null;
    if (!resolvedNonce && cspMeta?.content) resolvedNonce = cspMeta.content;
    const cspWindow = window as Window & { __cspNonce?: string };
    if (!resolvedNonce && cspWindow?.__cspNonce) resolvedNonce = cspWindow.__cspNonce;
    const metaTag = document.querySelector(
      'meta[name="emotion-insertion-point"]',
    ) as HTMLElement | null;
    insertionPoint = metaTag ?? undefined;
  }
  return createCache({ key: "mui", nonce: resolvedNonce, insertionPoint });
}
