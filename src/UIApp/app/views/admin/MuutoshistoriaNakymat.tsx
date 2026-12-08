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

/**
 * Hallintanäkymän muutoshistorian esitysrakenne (taulukko laajennettavin
 * rivein). Pelkkää esitystä; data ja tila ovat reittikomponentissa.
 */

import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Box,
  Chip,
  Collapse,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type { KonfiguraatioMuutosRivi } from "@ostu/models";
import { useState } from "react";

type Tr = (key: string, values?: Record<string, unknown>) => string;

/** Muotoile ISO-aikaleima luettavaksi paikalliseksi päivämääräksi + kelloajaksi. */
function muotoileAika(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Esitä arvo (JSONB) luettavana tekstinä; tyhjä arvo viivana. */
function arvoTeksti(arvo: unknown): string {
  if (arvo == null) return "—";
  if (typeof arvo === "string") return arvo;
  return JSON.stringify(arvo, null, 2);
}

/** Yhden muutosrivin laajennettava esitys (vanha/uusi arvo). */
function MuutosRivi({
  rivi,
  tr,
  lang,
  kohdealueLabel,
}: {
  rivi: KonfiguraatioMuutosRivi;
  tr: Tr;
  lang: string;
  kohdealueLabel: (k: string) => string;
}) {
  const [auki, setAuki] = useState(false);
  const onTietoja = rivi.vanhaArvo != null || rivi.uusiArvo != null;

  return (
    <>
      <TableRow
        hover={onTietoja}
        onClick={onTietoja ? () => setAuki((v) => !v) : undefined}
        sx={onTietoja ? { cursor: "pointer" } : undefined}
      >
        <TableCell sx={{ whiteSpace: "nowrap" }}>{muotoileAika(rivi.muutosaika, lang)}</TableCell>
        <TableCell>
          <Chip size="small" label={kohdealueLabel(rivi.kohdealue)} />
        </TableCell>
        <TableCell>{rivi.kuvaus ?? "—"}</TableCell>
        <TableCell sx={{ whiteSpace: "nowrap" }}>{rivi.tekijaEntraUpn ?? "—"}</TableCell>
        <TableCell padding="checkbox">
          {onTietoja && (
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                setAuki((v) => !v);
              }}
              aria-label={auki ? tr("piilotaTiedot") : tr("naytaTiedot")}
            >
              {auki ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            </IconButton>
          )}
        </TableCell>
      </TableRow>
      {onTietoja && (
        <TableRow>
          <TableCell colSpan={5} sx={{ py: 0, borderBottom: auki ? undefined : "none" }}>
            <Collapse in={auki} timeout="auto" unmountOnExit>
              <Box sx={{ display: "flex", gap: 3, flexWrap: "wrap", py: 2 }}>
                <Box sx={{ flex: "1 1 280px", minWidth: 240 }}>
                  <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.5 }}>
                    {tr("vanhaArvo")}
                  </Typography>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderRadius: 1,
                      fontSize: 13,
                      overflowX: "auto",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {arvoTeksti(rivi.vanhaArvo)}
                  </Box>
                </Box>
                <Box sx={{ flex: "1 1 280px", minWidth: 240 }}>
                  <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.5 }}>
                    {tr("uusiArvo")}
                  </Typography>
                  <Box
                    component="pre"
                    sx={{
                      m: 0,
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderRadius: 1,
                      fontSize: 13,
                      overflowX: "auto",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {arvoTeksti(rivi.uusiArvo)}
                  </Box>
                </Box>
              </Box>
            </Collapse>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

/** Muutoshistorian taulukko (uusin ensin). */
export function MuutoshistoriaTaulukko({
  rivit,
  tr,
  lang,
  kohdealueLabel,
}: {
  rivit: KonfiguraatioMuutosRivi[];
  tr: Tr;
  lang: string;
  kohdealueLabel: (k: string) => string;
}) {
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{tr("columns.aika")}</TableCell>
            <TableCell>{tr("columns.kohdealue")}</TableCell>
            <TableCell>{tr("columns.kuvaus")}</TableCell>
            <TableCell>{tr("columns.tekija")}</TableCell>
            <TableCell padding="checkbox" />
          </TableRow>
        </TableHead>
        <TableBody>
          {rivit.map((rivi) => (
            <MuutosRivi
              key={rivi.id}
              rivi={rivi}
              tr={tr}
              lang={lang}
              kohdealueLabel={kohdealueLabel}
            />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
