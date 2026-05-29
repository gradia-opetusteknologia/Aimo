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

import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import type { OpiskelijaProfiili, TutkinnotResponse } from "@ostu/models";
import { OpiskelijaProfiili as OpiskelijaProfiiliSchema } from "@ostu/models";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import ErrorState from "~/components/ErrorState";
import { ThemedCircularProgress } from "~/components/ThemedCircularProgress";
import {
  fieldsetFormControlSx,
  focusFirstError,
  shakeErrorElements,
  type ViewProps,
} from "~/types/view.props";
import { useFeatureFlags } from "~/utils/featureFlags";
import { TEST_PROFILES } from "~/views/subviews/esitiedot/utils/testProfiles";

interface TutkintoViewProps extends ViewProps {
  tutkintoTiedot?: TutkinnotResponse;
  valittuTutkintoId: number | null;
  onSelect: (id: number) => void;
  onQuickStart?: (profile: OpiskelijaProfiili) => void;
  onQuickStartToForm?: (profile: OpiskelijaProfiili) => void;
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  triggerValidation?: number;
}
export default function TutkintoView({
  tutkintoTiedot,
  loading,
  error,
  onRetry,
  valittuTutkintoId,
  onSelect,
  onValidityChange,
  onQuickStart,
  onQuickStartToForm,
  triggerValidation,
}: TutkintoViewProps) {
  const { t } = useTranslation();
  const { showStudentProfiles } = useFeatureFlags();
  const [showSelectionError, setShowSelectionError] = useState(false);
  const handleRadioChange = (id: number | null) => {
    if (id !== null) {
      onSelect(id);
      onValidityChange?.(true);
      setShowSelectionError(false);
    }
  };
  useEffect(() => {
    onValidityChange?.(!!valittuTutkintoId);
  }, [onValidityChange, valittuTutkintoId]);
  useEffect(() => {
    if (triggerValidation && !valittuTutkintoId) {
      setShowSelectionError(true);
      requestAnimationFrame(() => {
        shakeErrorElements();
        focusFirstError();
      });
    }
  }, [triggerValidation, valittuTutkintoId]);
  const SHOW_STUDENT_PROFILES = showStudentProfiles;
  type OpiskelijaProfiiliInput = z.input<typeof OpiskelijaProfiiliSchema>;
  const [selectedProfile, setSelectedProfile] = useState<OpiskelijaProfiiliInput | null>(null);
  const [selectedProfileLabel, setSelectedProfileLabel] = useState<string | null>(null);
  const [profiiliJsonTeksti, setProfileJsonText] = useState<string>("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const parseAndValidateProfile = (): OpiskelijaProfiili | null => {
    if (!valittuTutkintoId) {
      onValidityChange?.(false);
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(profiiliJsonTeksti);
      const validated = (OpiskelijaProfiiliSchema as any).safeParse
        ? (OpiskelijaProfiiliSchema as any).safeParse(parsed)
        : { success: true, data: parsed };
      if (!validated.success) {
        const msgs =
          validated.error?.errors?.map((e: { message: string }) => e.message).join(", ") ||
          "Virheellinen profiili";
        setJsonError(msgs);
        return null;
      }
      setJsonError(null);
      return validated.data as OpiskelijaProfiili;
    } catch (e: unknown) {
      setJsonError(e instanceof Error ? e.message : "JSON-virhe");
      return null;
    }
  };
  if (loading) {
    return (
      <Container maxWidth="lg" sx={{ py: 6 }}>
        <Stack spacing={2} alignItems="center">
          <Typography variant="subPageTitle" component="h1">
            {t("tutkinto.loading")}
          </Typography>
          <ThemedCircularProgress />
        </Stack>
      </Container>
    );
  }
  if (error) {
    return (
      <Container maxWidth="md" sx={{ py: 2 }}>
        <ErrorState message={t("tutkinto.loadError")} onRetry={onRetry} />
      </Container>
    );
  }
  return (
    <Box
      sx={{
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        py: 6,
        gap: SHOW_STUDENT_PROFILES ? 8 : 0,
      }}
    >
      <Container maxWidth="md">
        <Stack spacing={4} alignItems="center" sx={{ width: "100%" }}>
          <Box sx={{ width: "100%", maxWidth: 854, mx: "auto" }}>
            <Typography variant="subPageTitle" component="h1" sx={{ mb: 2 }}>
              {t("tutkinto.heading")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              * = {t("common.required")}
            </Typography>
            <FormControl
              component="fieldset"
              {...(showSelectionError && { "data-error-shake": true })}
              sx={fieldsetFormControlSx(showSelectionError)}
              required
              error={showSelectionError}
            >
              <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
                {t("tutkinto.select")}
                <span style={visuallyHidden}> ({t("common.required")})</span>
              </FormLabel>
              <RadioGroup
                aria-required="true"
                name="tutkinto"
                value={valittuTutkintoId ?? ""}
                sx={{ alignItems: "flex-start" }}
              >
                <Stack spacing={2}>
                  {tutkintoTiedot?.map((tutkinto) => (
                    <FormControlLabel
                      key={tutkinto.id}
                      value={tutkinto.id ?? ""}
                      control={<Radio />}
                      onChange={() => handleRadioChange(tutkinto.id)}
                      label={
                        <Box>
                          <Typography>{tutkinto.nimi}</Typography>
                          {tutkinto.tutkintonimikkeet && tutkinto.tutkintonimikkeet.length > 0 && (
                            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                              {tutkinto.tutkintonimikkeet.map((n) => n.nimi).join(", ")}
                            </Typography>
                          )}
                        </Box>
                      }
                    />
                  ))}
                </Stack>
              </RadioGroup>
              {showSelectionError && (
                <FormHelperText error role="alert">
                  {t("tutkinto.errors.required")}
                </FormHelperText>
              )}
            </FormControl>
          </Box>
        </Stack>
      </Container>

      {SHOW_STUDENT_PROFILES && (
        <Box
          sx={{
            width: "100vw",
            ml: "calc(50% - 50vw)",
            mr: "calc(50% - 50vw)",
            py: 0,
          }}
        >
          <Box sx={{ width: "100%", maxWidth: 1000, mx: "auto", px: 3 }}>
            <Card variant="outlined" sx={{ borderStyle: "dashed", borderColor: "red" }}>
              <CardContent>
                <Typography variant="h4" display="block">
                  Testaa valmiilla profiililla
                </Typography>
                <Typography variant="body" display="block" sx={{ mt: 0.5, mb: 3 }}>
                  Valitse tutkinto ensin, sitten aloita haastattelu valitulla profiililla.
                </Typography>
                <Stack
                  direction={{ handheld: "column", desktop: "row" }}
                  spacing={1}
                  useFlexGap
                  flexWrap="wrap"
                >
                  {TEST_PROFILES.map((p) => (
                    <Button
                      key={p.id}
                      variant={
                        selectedProfileLabel === `${p.id}: ${p.label}` ? "contained" : "outlined"
                      }
                      size="small"
                      onClick={() => {
                        setSelectedProfile(p.profile);
                        setSelectedProfileLabel(`${p.id}: ${p.label}`);
                        setProfileJsonText(JSON.stringify(p.profile, null, 2));
                        setJsonError(null);
                      }}
                      disabled={!valittuTutkintoId}
                      sx={{
                        textTransform: "none",
                        minWidth: 0,
                        px: 1.5,
                        py: 0.25,
                        fontSize: { handheld: "0.75rem", desktop: "1rem" },
                        borderRadius: 12,
                      }}
                      aria-label={`Valitse profiili: ${p.id}: ${p.label}`}
                    >
                      {`${p.id}: ${p.label}`}
                    </Button>
                  ))}
                </Stack>

                {!!selectedProfile && (
                  <Box sx={{ mt: 2 }}>
                    <Typography variant="body" component="p" sx={{ fontWeight: 700, mb: 1 }}>
                      Valittu profiili{selectedProfileLabel ? `: ${selectedProfileLabel}` : ""}
                    </Typography>
                    <TextField
                      value={profiiliJsonTeksti}
                      onChange={(e) => {
                        setProfileJsonText(e.target.value);
                        setJsonError(null);
                      }}
                      multiline
                      minRows={8}
                      fullWidth
                      error={!!jsonError}
                      helperText={jsonError ?? ""}
                      slotProps={{
                        input: {
                          inputProps: { maxLength: 2048 },
                          style: {
                            fontFamily:
                              'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                          },
                          spellCheck: false,
                        },
                      }}
                    />
                    <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap", gap: 1 }}>
                      <Button
                        variant="contained"
                        size="small"
                        onClick={() => {
                          const profile = parseAndValidateProfile();
                          if (!profile) return;
                          onQuickStart?.(profile);
                        }}
                        disabled={!valittuTutkintoId}
                        sx={{ fontSize: { handheld: "1rem", desktop: "1.25rem" } }}
                      >
                        Siirry yhteenvetoon
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        onClick={() => {
                          const profile = parseAndValidateProfile();
                          if (!profile) return;
                          onQuickStartToForm?.(profile);
                        }}
                        disabled={!valittuTutkintoId}
                        sx={{ fontSize: { handheld: "1rem", desktop: "1.25rem" } }}
                      >
                        Siirry lomakkeelle
                      </Button>
                      <Button
                        variant="text"
                        size="small"
                        onClick={() => {
                          setSelectedProfile(null);
                          setSelectedProfileLabel(null);
                          setProfileJsonText("");
                          setJsonError(null);
                        }}
                        sx={{ fontSize: { handheld: "1rem", desktop: "1.25rem" } }}
                      >
                        Tyhjennä valinta
                      </Button>
                    </Stack>
                  </Box>
                )}
              </CardContent>
            </Card>
          </Box>
        </Box>
      )}
    </Box>
  );
}
