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

import CloseIcon from "@mui/icons-material/Close";
import IconButton from "@mui/material/IconButton";
import Snackbar from "@mui/material/Snackbar";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

type SnackbarSeverity = "info" | "success" | "warning" | "error";

export type SnackbarOptions = {
  durationMs?: number;
  severity?: SnackbarSeverity;
  /**
   * Mahdolliset arvot välitetään i18n:n t()-kutsuun, ks. AppSnackbar-toteutus.
   */
  values?: Record<string, unknown>;
};

type SnackbarContextValue = {
  /**
   * Näytä snackbar. `messageKey` voi olla i18n-avain (esim. "snackbar.foo")
   * tai vapaa teksti — jos avainta ei löydy käännöksistä, näytetään raakana.
   */
  show: (messageKey: string, options?: SnackbarOptions) => void;
};

const SnackbarContext = createContext<SnackbarContextValue | undefined>(undefined);

type SnackEntry = {
  key: number;
  message: string;
  duration: number;
};

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [entry, setEntry] = useState<SnackEntry | null>(null);
  const counter = useRef(0);

  const show = useCallback(
    (messageKey: string, options?: SnackbarOptions) => {
      counter.current += 1;
      const translated = t(messageKey, {
        defaultValue: messageKey,
        ...(options?.values ?? {}),
      });
      setEntry({
        key: counter.current,
        message: typeof translated === "string" ? translated : messageKey,
        duration: options?.durationMs ?? 4000,
      });
    },
    [t],
  );

  const value = useMemo<SnackbarContextValue>(() => ({ show }), [show]);

  const handleClose = (_e: unknown, reason?: string) => {
    if (reason === "clickaway") return;
    setEntry(null);
  };

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      <Snackbar
        key={entry?.key}
        open={Boolean(entry)}
        autoHideDuration={entry?.duration ?? 4000}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        message={entry?.message}
        action={
          <IconButton
            size="small"
            aria-label="Sulje"
            color="inherit"
            onClick={() => setEntry(null)}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        }
      />
    </SnackbarContext.Provider>
  );
}

export function useSnackbar() {
  const ctx = useContext(SnackbarContext);
  if (!ctx) {
    // UI-only / testikäyttö: ei kaadeta sovellusta, jos provideria ei ole.
    return {
      show: (_messageKey: string, _options?: SnackbarOptions) => {
        if (typeof console !== "undefined") {
          console.warn("useSnackbar(): SnackbarProvider not mounted");
        }
      },
    } satisfies SnackbarContextValue;
  }
  return ctx;
}
