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

import { Box, Chip, Container, Stack, Typography, useTheme } from "@mui/material";
import type { OpiskelijaProfiili, OpiskelijaProfiiliInput } from "@ostu/models";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { tarkistaOpiskelijaFn } from "~/api/serverFns/yhteenveto";
import ErrorState from "~/components/ErrorState";
import { ThemedCircularProgress } from "~/components/ThemedCircularProgress";
import type { YhteenvetoViewProps } from "~/types/view.props";
import {
  haeMuotoillutKortit,
  haeMuotoillutOpinnot,
  haeMuotoillutUlkomaanOpinnot,
  haeMuotoiltuPeruskoulu,
  haeMuotoiltuTyokokemus,
  haeMuotoiltuUlkomaanPeruskoulu,
  liittyyLabel,
  type MuotoiltuOsaaminenKohta,
  type TFunc,
} from "~/utils/aiempiOsaaminenFormatter";
import { useFeatureFlags } from "~/utils/featureFlags";

function FormattedItem({
  item,
  idx,
  showRelated,
  t,
}: {
  item: MuotoiltuOsaaminenKohta;
  idx: number;
  showRelated: boolean;
  t: TFunc;
}) {
  const summaryBodySx = { fontSize: "0.75rem", lineHeight: "1rem", letterSpacing: "0.4px" };
  const liittyyChipSx = (value?: string) => {
    const chipBase = {
      fontSize: "0.75rem",
      lineHeight: "1rem",
      letterSpacing: "0.4px",
      fontWeight: 500,
      height: "1.5rem",
      "& .MuiChip-label": {
        px: 1,
      },
    };
    switch (value) {
      case "liittyy":
        return { ...chipBase, borderStyle: "dashed", borderColor: "green", color: "green" };
      case "saattaa_liittya":
        return { ...chipBase, borderStyle: "dashed", borderColor: "orange", color: "orange" };
      default:
        return { ...chipBase, borderStyle: "dashed", borderColor: "red", color: "red" };
    }
  };
  return (
    <Stack component="li" direction="row" alignItems="baseline" spacing={1}>
      <Typography
        variant="body2"
        sx={{
          width: "1.5rem",
          flexShrink: 0,
          textAlign: "right",
          fontVariantNumeric: "tabular-nums",
          ...summaryBodySx,
        }}
      >
        {idx + 1}.
      </Typography>
      <Stack spacing={0.25} sx={{ flex: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="body2" sx={summaryBodySx}>
            {item.title}
          </Typography>
          {showRelated && item.liittyyTutkintoon && (
            <Chip
              size="small"
              label={liittyyLabel(item.liittyyTutkintoon, t)}
              variant="outlined"
              sx={liittyyChipSx(item.liittyyTutkintoon)}
            />
          )}
        </Stack>
        {item.lines.map((line, lIdx) => (
          <Typography
            // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
            key={lIdx}
            variant="body2"
            color="text.secondary"
            sx={summaryBodySx}
          >
            {line}
          </Typography>
        ))}
        {item.lahde === "opintopolku" && (
          <Typography variant="body2" color="text.secondary" sx={summaryBodySx}>
            {t("opintopolku.reportSource")}
          </Typography>
        )}
      </Stack>
    </Stack>
  );
}
export default function YhteenvetoView({
  tutkintoId,
  opiskelijaProfiili,
  onValidityChange,
  setOpiskelijaProfiili,
  tutkintoName,
  osaamisalaName,
  tutkintonimikeName,
}: YhteenvetoViewProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { showRelatedLabel } = useFeatureFlags();
  const SHOW_RELATED_LABEL = showRelatedLabel;
  const itemTextIndent = "1.625rem";
  const summaryTitleSx = {
    fontSize: "1rem",
    lineHeight: "1.5rem",
    letterSpacing: "0.15px",
    fontWeight: 550,
  };
  const summarySectionTitleSx = {
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    letterSpacing: "0.1px",
    fontWeight: 550,
    mb: 1,
  };
  const summaryBodySx = { fontSize: "0.75rem", lineHeight: "1rem", letterSpacing: "0.4px" };
  const leadBodySx = { fontSize: "0.875rem", lineHeight: "1.25rem", letterSpacing: "0.25px" };
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [checkedProfile, setCheckedProfile] = useState<OpiskelijaProfiiliInput | null>(null);
  const hasFetchedRef = useRef(false);
  const runCheck = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      onValidityChange?.(false);
      const res = await invokeServerFn(tarkistaOpiskelijaFn, {
        data: JSON.stringify({ tutkinto_id: tutkintoId, opiskelijaProfiili }),
      });
      if (!res.ok) {
        // Taustapalvelu palauttaa `{ error, field }` -rungon, jonka BFF välittää
        // sellaisenaan. Ilman sitä asiakasraportit jäisivät pelkän statuskoodin
        // varaan, joten runko logitetaan ennen geneerisen virheen heittämistä.
        const bodyText = await res.text().catch(() => "");
        console.error("tarkistaOpiskelija: HTTP", res.status, bodyText);
        throw new Error(`HTTP ${res.status}`);
      }
      const data: OpiskelijaProfiili = await res.json();
      setCheckedProfile(data);
      setOpiskelijaProfiili?.(data);
      onValidityChange?.(true);
    } catch (e: unknown) {
      setError((e instanceof Error && e.message) || "Tuntematon virhe");
      setCheckedProfile(opiskelijaProfiili);
      onValidityChange?.(false);
    } finally {
      setLoading(false);
    }
  }, [tutkintoId, opiskelijaProfiili, onValidityChange, setOpiskelijaProfiili]);
  useEffect(() => {
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    if (tutkintoId) {
      runCheck();
    } else {
      setCheckedProfile(opiskelijaProfiili);
      setOpiskelijaProfiili?.(opiskelijaProfiili);
      setLoading(false);
      onValidityChange?.(true);
    }
  }, [tutkintoId, opiskelijaProfiili, runCheck, setOpiskelijaProfiili, onValidityChange]);
  const profile = checkedProfile ?? opiskelijaProfiili;
  const kenttametatiedot = profile?.kenttametatiedot;
  const muotoiltuPeruskoulu = haeMuotoiltuPeruskoulu(
    profile?.opinnot?.perusKoulu,
    t,
    kenttametatiedot,
  );
  const ulkomaanPeruskoulu = haeMuotoiltuUlkomaanPeruskoulu(profile?.opinnot?.perusKoulu, t);
  const muotoillutOpinnot = haeMuotoillutOpinnot(
    profile?.opinnot?.koulutukset ?? [],
    t,
    kenttametatiedot,
  );
  const ulkomaanOpinnot = haeMuotoillutUlkomaanOpinnot(profile?.opinnotUlkomailla, t);
  const hasForeignStudies =
    ((profile?.opinnotUlkomailla?.suorittanut && ulkomaanOpinnot.length > 0) ||
      ulkomaanPeruskoulu) ??
    false;
  const muotoiltuTyokokemus = haeMuotoiltuTyokokemus(profile?.tyokokemus ?? [], t);
  const muotoillutKortit = haeMuotoillutKortit(profile?.luvatJaKortit?.items ?? [], t);
  if (loading) {
    return (
      <Container maxWidth="lg" sx={{ py: 6 }} role="status" aria-live="polite">
        <Stack spacing={2} alignItems="center">
          <Typography variant="subPageTitle" component="h1">
            {t("yhteenveto.loading")}
          </Typography>
          <ThemedCircularProgress />
        </Stack>
      </Container>
    );
  }
  if (error) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <ErrorState message={t("yhteenveto.loadError")} onRetry={runCheck} />
      </Container>
    );
  }
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Typography variant="subPageTitle" component="h1">
          {t("yhteenveto.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={leadBodySx}>
          {t("yhteenveto.lead")}
        </Typography>

        <Box
          sx={{
            border: `1px solid ${theme.palette.outlineVariant}`,
            borderRadius: "12px",
            backgroundColor: theme.palette.surfaceAlt,
            p: 2,
          }}
        >
          <Typography variant="h4" component="h2" sx={{ ...summaryTitleSx, mb: 1 }}>
            {t("yhteenveto.cardTitle")}
          </Typography>
          <Stack spacing={2}>
            <div>
              <Typography variant="h4" component="h3" sx={summarySectionTitleSx}>
                {t("yhteenveto.basicInfo")}
              </Typography>
              <Stack
                component="ul"
                sx={{ listStyle: "none", m: 0, p: 0, ml: itemTextIndent }}
                spacing={0.75}
              >
                <Box component="li">
                  {tutkintoName ? (
                    <Typography variant="body2" sx={summaryBodySx}>
                      {t("yhteenveto.degree")}: {tutkintoName}
                    </Typography>
                  ) : (
                    <Typography variant="body2" color="text.secondary" sx={summaryBodySx}>
                      {t("yhteenveto.empty.degree")}
                    </Typography>
                  )}
                </Box>
                {osaamisalaName && (
                  <Box component="li">
                    <Typography variant="body2" sx={summaryBodySx}>
                      {t("yhteenveto.osaamisala")}: {osaamisalaName}
                    </Typography>
                  </Box>
                )}
                {tutkintonimikeName && (
                  <Box component="li">
                    <Typography variant="body2" sx={summaryBodySx}>
                      {t("yhteenveto.tutkintonimike")}: {tutkintonimikeName}
                    </Typography>
                  </Box>
                )}
              </Stack>
            </div>

            <div>
              <Typography variant="h4" component="h3" sx={summarySectionTitleSx}>
                {t("yhteenveto.opinnot")}
              </Typography>
              {muotoiltuPeruskoulu || muotoillutOpinnot.length > 0 ? (
                <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                  {muotoiltuPeruskoulu && (
                    <FormattedItem
                      item={muotoiltuPeruskoulu}
                      idx={0}
                      showRelated={SHOW_RELATED_LABEL}
                      t={t}
                    />
                  )}
                  {muotoillutOpinnot.map((item, idx) => (
                    <FormattedItem
                      // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                      key={idx}
                      item={item}
                      idx={muotoiltuPeruskoulu ? idx + 1 : idx}
                      showRelated={SHOW_RELATED_LABEL}
                      t={t}
                    />
                  ))}
                </Stack>
              ) : (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ ml: itemTextIndent, ...summaryBodySx }}
                >
                  {t("yhteenveto.empty.opinnot")}
                </Typography>
              )}
            </div>

            {hasForeignStudies && (
              <div>
                <Typography variant="h4" component="h3" sx={summarySectionTitleSx}>
                  {t("opinnot.ulkomailla.sectionTitle")}
                </Typography>
                <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                  {ulkomaanPeruskoulu && (
                    <FormattedItem
                      item={ulkomaanPeruskoulu}
                      idx={0}
                      showRelated={SHOW_RELATED_LABEL}
                      t={t}
                    />
                  )}
                  {ulkomaanOpinnot.map((item, idx) => (
                    <FormattedItem
                      // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                      key={idx}
                      item={item}
                      idx={ulkomaanPeruskoulu ? idx + 1 : idx}
                      showRelated={SHOW_RELATED_LABEL}
                      t={t}
                    />
                  ))}
                </Stack>
              </div>
            )}

            <div>
              <Typography variant="h4" component="h3" sx={summarySectionTitleSx}>
                {t("kortit.heading")}
              </Typography>
              {muotoillutKortit.length > 0 ? (
                <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                  {muotoillutKortit.map((item, idx) => (
                    <FormattedItem
                      // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                      key={idx}
                      item={item}
                      idx={idx}
                      showRelated={SHOW_RELATED_LABEL}
                      t={t}
                    />
                  ))}
                </Stack>
              ) : (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ ml: itemTextIndent, ...summaryBodySx }}
                >
                  {t("yhteenveto.empty.kortit")}
                </Typography>
              )}
            </div>

            <div>
              <Typography variant="h4" component="h3" sx={summarySectionTitleSx}>
                {t("yhteenveto.tyokokemus")}
              </Typography>
              {muotoiltuTyokokemus.length > 0 ? (
                <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={2}>
                  {muotoiltuTyokokemus.map((item, idx) => (
                    <FormattedItem
                      // biome-ignore lint/suspicious/noArrayIndexKey: vain luettava, muotoiltu lista
                      key={idx}
                      item={item}
                      idx={idx}
                      showRelated={SHOW_RELATED_LABEL}
                      t={t}
                    />
                  ))}
                </Stack>
              ) : (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ ml: itemTextIndent, ...summaryBodySx }}
                >
                  {t("yhteenveto.empty.tyokokemus")}
                </Typography>
              )}
            </div>
          </Stack>
        </Box>
      </Stack>
    </Container>
  );
}
