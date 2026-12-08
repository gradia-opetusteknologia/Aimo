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

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

/**
 * Hallintapaneelin alasivun paikanpitäjä: näyttää sivun otsikon ja huomautuksen
 * siitä, että varsinainen sisältö toteutetaan myöhemmin. Käytetään, kunnes
 * kunkin sivun toiminnallisuus toteutetaan (Tehtävä #4:n jatko-osat). Otsikko
 * annetaan valmiiksi käännettynä, jotta `t()`-avaimet pysyvät literaaleina
 * (tyyppiturvallisina) kutsuvissa sivuissa.
 */
export default function AdminPagePlaceholder({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <Box>
      <Typography
        variant="mainPageTitle"
        component="h1"
        sx={{ fontSize: { handheld: 28, desktop: 36 } }}
      >
        {title}
      </Typography>
      <Typography variant="body" component="p" sx={{ mt: 2, color: "text.secondary" }}>
        {t("admin.placeholder.body")}
      </Typography>
    </Box>
  );
}
