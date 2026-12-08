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

import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import { Box, Button, Card, CardContent, CircularProgress, Stack, Typography } from "@mui/material";
import type { TuontiRivi } from "@ostu/models";
import { useTranslation } from "react-i18next";

export type OpintopolkuStatus =
  | { kind: "idle" }
  | { kind: "loading" }
  | {
      kind: "success";
      rivit: TuontiRivi[];
      ohitetut?: string[];
    }
  | { kind: "error"; viesti: string };

export type OpintopolkuStatusCardProps = {
  status: OpintopolkuStatus;
  onCancel?: () => void;
};

/** Yhden tunnistetun rivin tila-/osuustekstin lokalisointi. */
function useRiviTekstit() {
  const { t } = useTranslation();
  const koulutustyyppiLabel = (k: TuontiRivi["koulutustyyppi"]): string =>
    t(`opintopolku.koulutustyyppi.${k}`);
  const tilaTeksti = (rivi: TuontiRivi): string => {
    if (rivi.tila === "valmistunut") return t("opintopolku.riviTila.valmistunut");
    if (rivi.tila === "keskeytynyt") return t("opintopolku.riviTila.keskeytynyt");
    if (rivi.suorituksenOsuus) {
      return t(`opintopolku.suorituksenOsuus.${rivi.suorituksenOsuus}`);
    }
    if (rivi.tila === "osittain") return t("opintopolku.riviTila.osittain");
    if (rivi.tila === "kesken") return t("opintopolku.riviTila.kesken");
    return "";
  };
  return { koulutustyyppiLabel, tilaTeksti };
}

export default function OpintopolkuStatusCard({ status, onCancel }: OpintopolkuStatusCardProps) {
  const { t } = useTranslation();
  const { koulutustyyppiLabel, tilaTeksti } = useRiviTekstit();

  if (status.kind === "idle") {
    return null;
  }

  if (status.kind === "loading") {
    return (
      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" spacing={2} alignItems="center">
            <CircularProgress size={20} />
            <Typography variant="body">{t("opintopolku.status.loading")}</Typography>
            <Box sx={{ flex: 1 }} />
            {onCancel && (
              <Button variant="text" onClick={onCancel}>
                {t("opintopolku.cancel")}
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (status.kind === "error") {
    return (
      <Card
        variant="outlined"
        sx={(theme) => ({
          borderRadius: 3,
          backgroundColor: theme.palette.error.main,
          color: theme.palette.error.contrastText,
          borderColor: theme.palette.error.main,
        })}
      >
        <CardContent>
          <Stack direction="row" spacing={2} alignItems="flex-start">
            <ErrorOutlineIcon sx={{ mt: 0.25 }} />
            <Stack spacing={1} sx={{ flex: 1 }}>
              <Typography variant="h4" component="h3">
                {t("opintopolku.status.error.title")}
              </Typography>
              <Typography variant="body">{status.viesti}</Typography>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  const ohitetut = status.ohitetut ?? [];

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} alignItems="center">
            <CheckCircleIcon color="success" />
            <Typography variant="h4" component="h3">
              {t("opintopolku.status.success.title")}
            </Typography>
          </Stack>
          <Typography variant="body" sx={{ color: "text.secondary" }}>
            {t("opintopolku.status.success.subTitle")}
          </Typography>
          <Stack component="ol" spacing={1.5} sx={{ pl: 3, m: 0 }}>
            {status.rivit.map((rivi) => (
              <Box
                component="li"
                key={`${rivi.koulutustyyppi}-${rivi.tutkintoNimi ?? ""}-${rivi.vuodet ?? ""}-${rivi.tila ?? ""}`}
              >
                <Typography variant="body" sx={{ fontWeight: 600 }}>
                  {koulutustyyppiLabel(rivi.koulutustyyppi)}
                  {rivi.vuodet ? `, ${rivi.vuodet}` : ""}
                </Typography>
                {rivi.tutkintoNimi && <Typography variant="body">{rivi.tutkintoNimi}</Typography>}
                {tilaTeksti(rivi) && (
                  <Typography variant="body" sx={{ color: "text.secondary" }}>
                    {tilaTeksti(rivi)}
                  </Typography>
                )}
              </Box>
            ))}
          </Stack>
          {ohitetut.length > 0 && (
            <Typography variant="body" sx={{ color: "text.secondary" }}>
              {t("opintopolku.status.success.skipped", { lista: ohitetut.join(", ") })}
            </Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
