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

import type React from "react";
import { createContext, useContext } from "react";

const CspNonceContext = createContext<string | null>(null);
export function CspProvider({
  nonce,
  children,
}: {
  nonce: string | null;
  children: React.ReactNode;
}) {
  return <CspNonceContext.Provider value={nonce}>{children}</CspNonceContext.Provider>;
}
export function useCspNonce(): string | null {
  const ctx = useContext(CspNonceContext);
  if (ctx) return ctx;
  if (typeof document !== "undefined") {
    const el = document.querySelector('meta[name="csp-nonce"]') as HTMLMetaElement | null;
    if (el?.content) return el.content;
  }
  if (typeof window !== "undefined") {
    const cspNonce = (window as Window & { __cspNonce?: string }).__cspNonce;
    if (cspNonce) return cspNonce;
  }
  return null;
}
