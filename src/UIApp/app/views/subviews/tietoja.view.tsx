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

import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { ViewProps } from "~/types/view.props";

export default function TietojaView({ onStart }: ViewProps) {
  const { t } = useTranslation();
  return (
    <Container
      maxWidth="md"
      sx={{
        py: { handheld: 4, desktop: 8 },
        display: "flex",
        alignItems: "center",
        flex: 1,
        minHeight: 0,
      }}
    >
      <Stack
        spacing={12}
        sx={{
          textAlign: "left",
          maxWidth: 854,
          mx: "auto",
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <Typography>{t("tietoja.p1")}</Typography>
          <Typography>{t("tietoja.p2")}</Typography>
          <Typography>{t("tietoja.p3")}</Typography>
          <Typography>{t("tietoja.p4")}</Typography>
        </Box>

        <Box textAlign="center">
          <Button
            variant="contained"
            size="large"
            onClick={onStart}
            aria-label={t("tietoja.start")}
            sx={{ minWidth: 0 }}
          >
            {t("tietoja.start")}
          </Button>
        </Box>
      </Stack>
    </Container>
  );
}
