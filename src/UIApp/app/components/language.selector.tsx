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

import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";

export default function LanguageSelector({
  value,
  onLanguageChange,
}: {
  value: string | undefined;
  onLanguageChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div role="group" aria-label="Kielen valinta / Val av språk / Language selection">
      <FormControl>
        <FormLabel
          id="lng-label"
          sx={(theme) => ({
            ...theme.typography.h4,
          })}
        >
          <span lang="fi">Kieli</span> / <span lang="sv">Språk</span> /{" "}
          <span lang="en">Language</span>
        </FormLabel>
        <RadioGroup
          value={value ?? ""}
          onChange={onLanguageChange}
          aria-labelledby="lng-label"
          name="lng"
          sx={{
            mt: 2,
            alignItems: "flex-start",
            width: "fit-content",
            mx: "auto",
            gap: { handheld: 0.5, desktop: 1.5 },
          }}
        >
          <FormControlLabel
            value="fi"
            control={<Radio />}
            label={<span lang="fi">Suomeksi</span>}
          />
          <FormControlLabel
            value="sv"
            control={<Radio />}
            label={<span lang="sv">På svenska</span>}
          />
          <FormControlLabel
            value="en"
            control={<Radio />}
            label={<span lang="en">In English</span>}
          />
        </RadioGroup>
      </FormControl>
    </div>
  );
}
