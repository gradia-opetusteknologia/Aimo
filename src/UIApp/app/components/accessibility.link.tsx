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

import AccessibilityNewIcon from "@mui/icons-material/AccessibilityNew";
import CloseIcon from "@mui/icons-material/Close";
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  IconButton,
  Typography,
  useTheme,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AccessibilityStatementData } from "~/context";

declare global {
  interface Window {
    __OSTU_ACCESSIBILITY_STATEMENT__?: AccessibilityStatementData | null;
  }
}
function getStatementHtml(lng: string): string | null {
  const statement = typeof window !== "undefined" ? window.__OSTU_ACCESSIBILITY_STATEMENT__ : null;
  if (!statement) return null;
  return statement[lng] ?? statement.fi ?? null;
}
export default function AccessibilityLink() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const html = open ? getStatementHtml(i18n.language || "fi") : null;
  return (
    <>
      <Button
        variant="text"
        size="small"
        startIcon={<AccessibilityNewIcon />}
        onClick={() => setOpen(true)}
        sx={{ color: "text.secondary", textTransform: "none" }}
      >
        {t("accessibility.link")}
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth="md"
        fullWidth
        aria-labelledby="accessibility-dialog-title"
        slotProps={{
          paper: {
            sx: {
              borderRadius: "8px",
              backgroundColor: theme.palette.surfaceAlt,
              minHeight: "60vh",
            },
          },
        }}
      >
        <IconButton
          aria-label={t("accessibility.close")}
          onClick={() => setOpen(false)}
          sx={{ position: "absolute", top: 8, right: 8, zIndex: 1 }}
        >
          <CloseIcon />
        </IconButton>
        <DialogContent sx={{ pt: 3, pb: 4 }}>
          {html ? (
            <Box
              sx={{
                "& h1": {
                  fontSize: "1.5rem",
                  fontWeight: 700,
                  lineHeight: 1.3,
                  mt: 0,
                  mb: 2,
                  pr: 5,
                },
                "& h2": {
                  fontSize: "1.2rem",
                  fontWeight: 600,
                  lineHeight: 1.4,
                  mt: 3,
                  mb: 1,
                },
                "& h3": {
                  fontSize: "1.1rem",
                  fontWeight: 600,
                  lineHeight: 1.4,
                  mt: 2,
                  mb: 0.5,
                },
                "& h4": {
                  fontSize: "1.0rem",
                  fontWeight: 600,
                  lineHeight: 1.4,
                  mt: 1.5,
                  mb: 0.5,
                },
                "& p": { typography: "body1", my: 1 },
                "& ul": { pl: 3 },
                "& li": { typography: "body1", mb: 0.5 },
              }}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: palvelimella tallennettaessa sanitoitu seloste-HTML
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <Typography color="error">{t("accessibility.loadError")}</Typography>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
