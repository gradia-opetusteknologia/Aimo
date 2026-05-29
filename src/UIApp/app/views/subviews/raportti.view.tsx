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

import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import PictureAsPdfRounded from "@mui/icons-material/PictureAsPdfRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import { Box, Button, Container, Divider, Stack, Typography, useTheme } from "@mui/material";
import type {
  OsaamisTaso,
  RaporttiData,
  RaporttiOsaaminenKohta,
  RaporttiOsaaminenKohtaGroupType,
  RaporttiOsaaminenKohtaUnitType,
  RaporttiResponse,
} from "@ostu/models";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { clientFetch } from "~/api/fetchUtils";
import ErrorState from "~/components/ErrorState";
import { Dot, DoubleDot, OutlineDot } from "~/components/skill/SkillDots";
import { ThemedCircularProgress } from "~/components/ThemedCircularProgress";
import type { ViewProps } from "~/types/view.props";
import {
  type MuotoiltuOsaaminenKohta,
  haeMuotoillutKortit,
  haeMuotoiltuUlkomaanPeruskoulu,
  haeMuotoillutUlkomaanOpinnot,
  haeMuotoillutHarrastukset,
  haeMuotoiltuPeruskoulu,
  haeMuotoillutOpinnot,
  haeMuotoiltuTyokokemus,
} from "~/utils/aiempiOsaaminenFormatter";
import { useFeatureFlags } from "~/utils/featureFlags";

const bodyMediumSx = { fontSize: "0.875rem", lineHeight: "1.25rem", letterSpacing: "0.25px" };
const bodySmallSx = { fontSize: "0.75rem", lineHeight: "1rem", letterSpacing: "0.4px" };
const titleSmallSx = {
  fontSize: "0.875rem",
  lineHeight: "1.25rem",
  letterSpacing: "0.1px",
  fontWeight: 500,
};
const headlineLargeSx = {
  fontSize: "2rem",
  lineHeight: "2.5rem",
  letterSpacing: "0px",
  fontWeight: 400,
};
const headlineMediumSx = {
  fontSize: "1.75rem",
  lineHeight: "2.25rem",
  letterSpacing: "0px",
  fontWeight: 400,
};
const labelLargeSx = {
  fontSize: "0.875rem",
  lineHeight: "1.25rem",
  letterSpacing: "0.1px",
  fontWeight: 500,
};
function FormattedItem({ item, idx }: { item: MuotoiltuOsaaminenKohta; idx: number }) {
  return (
    <Stack component="li" direction="row" alignItems="baseline" spacing={1}>
      <Typography
        variant="body2"
        sx={{
          width: "1.5rem",
          flexShrink: 0,
          textAlign: "right",
          fontVariantNumeric: "tabular-nums",
          ...bodySmallSx,
        }}
      >
        {idx + 1}.
      </Typography>
      <Box sx={{ flex: 1 }}>
        <Typography variant="body2" sx={bodySmallSx}>
          {item.title}
        </Typography>
        {item.lines.map((line, lIdx) => (
          <Typography key={lIdx} variant="body2" color="text.secondary" sx={bodySmallSx}>
            {line}
          </Typography>
        ))}
      </Box>
    </Stack>
  );
}
interface RaporttiViewProps extends ViewProps {
  threadId: string | null;
  onReset: () => void;
}
function osaamisTasoDot(taso: OsaamisTaso) {
  switch (taso) {
    case "osaamista":
      return DoubleDot;
    case "jonkin_verran_osaamista":
      return Dot;
    case "ei_tunnistettu":
    default:
      return OutlineDot;
  }
}
function OsaaminenKohta({ node, level = 4 }: { node: RaporttiOsaaminenKohta; level?: number }) {
  const { t } = useTranslation();
  const headingLevel = Math.min(level, 6);
  const headingTag = `h${headingLevel}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
  const headingVariant = headingTag;
  if ((node as RaporttiOsaaminenKohtaGroupType).type === "group") {
    const group = node as RaporttiOsaaminenKohtaGroupType;
    return (
      <Box component="li" sx={{ mt: 2, mb: 1, listStyle: "none" }}>
        {group.nimi && (
          <Typography
            variant={headingVariant}
            component={headingTag}
            sx={{ fontWeight: 700, mb: 0.5 }}
          >
            {group.nimi}
            {group.laajuusMin || group.laajuusMax
              ? ` | ${group.laajuusMin ?? ""}${group.laajuusMax ? `-${group.laajuusMax}` : ""} osp`
              : ""}
          </Typography>
        )}
        {group.kuvaus && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {group.kuvaus}
          </Typography>
        )}
        <Box component="ul" sx={{ m: 0, p: 0, ml: 2 }}>
          {group.osat?.map((child, idx) => (
            <OsaaminenKohta key={idx} node={child} level={level + 1} />
          ))}
        </Box>
      </Box>
    );
  }
  const unit = node as RaporttiOsaaminenKohtaUnitType;
  const DotComp = osaamisTasoDot(unit.taso);
  const label = (t: any) => {
    switch (unit.taso) {
      case "osaamista":
        return t("raporttiPdf.legend.osaamista");
      case "jonkin_verran_osaamista":
        return t("raporttiPdf.legend.jonkinVerran");
      case "ei_tunnistettu":
      default:
        return t("raporttiPdf.legend.eiTunnistettu");
    }
  };
  return (
    <Box
      component="li"
      sx={{ display: "flex", gap: 1.5, mt: 1.5, alignItems: "flex-start", listStyle: "none" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", height: "1.5rem" }}>
        <DotComp label={label(t)} />
      </Box>
      <Box sx={{ flex: 1 }}>
        <Typography variant="body1" sx={{ lineHeight: "1.5rem" }}>
          {unit.nimi}
          {unit.laajuus ? `, ${unit.laajuus} osp` : ""}
        </Typography>
        {unit.analyysi && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.5, whiteSpace: "pre-wrap" }}
          >
            {unit.analyysi}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
export default function RaporttiView({ threadId, onReset }: RaporttiViewProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const ov = (theme as any).palette.outlineVariant;
  const cardSx = {
    p: 2,
    backgroundColor: (theme as any).palette.surfaceAlt,
    borderRadius: "12px",
    border: `1px solid ${ov}`,
  };
  const { allowRegenerateReport } = useFeatureFlags();
  const [raporttiFetch, setRaporttiFetch] = useState(false);
  const [raporttiLoading, setRaporttiLoading] = useState(false);
  const [raporttiReady, setRaporttiReady] = useState(false);
  const [raporttiError, setRaporttiError] = useState<string | null>(null);
  const [raporttiData, setRaporttiData] = useState<RaporttiResponse | null>(null);
  const [raporttiUrl, setReportUrl] = useState<string | null>(null);
  async function doFetch() {
    try {
      setRaporttiLoading(true);
      setRaporttiError(null);
      if (!threadId) {
        setRaporttiError("thread_id_missing");
        return;
      }
      const headers: Record<string, string> = {
        "x-thread-id": threadId,
        Accept: "application/json",
      };
      const res = await clientFetch("/api/raportti", { method: "POST", headers });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: RaporttiResponse & {
        pdfBase64?: string;
      } = await res.json();
      setRaporttiData(data);
      if (data.pdfBase64) {
        const binaryString = window.atob(data.pdfBase64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        setReportUrl(url);
      }
      setRaporttiReady(true);
    } catch (e: any) {
      setRaporttiError(e?.message || "error");
    } finally {
      setRaporttiLoading(false);
    }
  }
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (!raporttiFetch) {
        setRaporttiFetch(true);
        doFetch();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    return () => {
      if (raporttiUrl) {
        URL.revokeObjectURL(raporttiUrl);
      }
    };
  }, [raporttiUrl]);
  if (raporttiLoading || (!raporttiReady && !raporttiError)) {
    return (
      <Container maxWidth="lg" sx={{ py: 6 }} role="status" aria-live="polite">
        <Stack spacing={2} alignItems="center">
          <Typography variant="subPageTitle" component="h1">
            {t("raportti.loading.title")}
          </Typography>
          <Typography variant="body" color="text.secondary">
            {t("raportti.loading.note")}
          </Typography>
          <ThemedCircularProgress />
        </Stack>
      </Container>
    );
  }
  if (raporttiError) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <ErrorState message={t("raportti.loadError")} onRetry={doFetch} />
      </Container>
    );
  }
  const report = raporttiData?.raportti as RaporttiData;
  const tutkintoNimi = raporttiData?.tutkinto?.nimi ?? "";
  const muotoiltuPeruskoulu = haeMuotoiltuPeruskoulu(
    report?.aiempiOsaaminen?.opinnot?.perusKoulu,
    t,
  );
  const ulkomaanPeruskoulu = haeMuotoiltuUlkomaanPeruskoulu(
    report?.aiempiOsaaminen?.opinnot?.perusKoulu,
    t,
  );
  const muotoillutOpinnot = haeMuotoillutOpinnot(
    report?.aiempiOsaaminen?.opinnot?.koulutukset ?? [],
    t,
  );
  const ulkomaanOpinnot = haeMuotoillutUlkomaanOpinnot(report?.aiempiOsaaminen?.opinnotUlkomailla, t);
  const muotoiltuTyokokemus = haeMuotoiltuTyokokemus(report?.aiempiOsaaminen?.tyokokemus ?? [], t);
  const muotoillutKortit = haeMuotoillutKortit(report?.aiempiOsaaminen?.luvatJaKortit?.items ?? [], t);
  const muotoillutHarrastukset = haeMuotoillutHarrastukset(
    report?.aiempiOsaaminen?.vapaaAikaJaHarrastukset ?? [],
    t,
  );
  const osaaminenCounts = report?.osaaminenSuhteessaTutkintoon?.lukumaarat || {
    osaamista: (report?.osaaminenSuhteessaTutkintoon?.tasot?.osaamista || []).length,
    jonkin_verran_osaamista: (
      report?.osaaminenSuhteessaTutkintoon?.tasot?.jonkin_verran_osaamista || []
    ).length,
    ei_tunnistettu: (report?.osaaminenSuhteessaTutkintoon?.tasot?.ei_tunnistettu || []).length,
  };
  const itemTextIndent = "1.625rem";
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={2} sx={{ mb: 4 }}>
        <Typography variant="subPageTitle" component="h1">
          {t("raporttiPdf.title")}
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={bodyMediumSx}>
          {t("raportti.done.reminder")}
        </Typography>

        <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
          <Button
            variant="outlined"
            startIcon={<PictureAsPdfRounded />}
            component="a"
            href={raporttiUrl || ""}
            target="_blank"
            rel="noopener noreferrer"
            disabled={!raporttiUrl}
            sx={{
              borderColor: ov,
              color: "text.secondary",
              borderRadius: "100px",
              px: 3,
              py: 2,
              ...labelLargeSx,
            }}
          >
            {t("raportti.done.openReport")}
          </Button>
          {allowRegenerateReport && (
            <Button
              onClick={() => doFetch()}
              variant="outlined"
              sx={{ color: "red", borderColor: "red", borderStyle: "dashed" }}
              startIcon={<RefreshRounded />}
            >
              {t("raportti.regenerate")}
            </Button>
          )}
        </Stack>

        <Stack spacing={1}>
          <Typography variant="body2" color="text.secondary" sx={bodyMediumSx}>
            {t("raportti.done.newReport")}
          </Typography>
          <Box>
            <Button variant="text" size="small" startIcon={<ArrowBackRounded />} onClick={onReset}>
              {t("raportti.back")}
            </Button>
          </Box>
        </Stack>
      </Stack>

      <Divider sx={{ mb: 4 }} />

      <Stack spacing={2}>
        <Stack spacing={2}>
          <Typography component="h2" sx={headlineLargeSx}>
            {t("raporttiPdf.ostuRaporttiTitle")}
          </Typography>
          <Typography sx={labelLargeSx}>{t("raporttiPdf.header.subtitle")}</Typography>
          <Stack spacing={1}>
            <Typography color="#71787D" sx={bodyMediumSx}>
              {t("raporttiPdf.disclaimer")}
            </Typography>
            <Typography color="#71787D" sx={bodyMediumSx}>
              {t("raporttiPdf.aiNote")}
            </Typography>
          </Stack>
        </Stack>

        <Box sx={{ pt: 4 }}>
          <Typography component="h2" sx={{ ...headlineMediumSx, mb: 2 }}>
            1. {t("raporttiPdf.sections.summary")}
          </Typography>

          <Box sx={cardSx}>
            <Typography sx={{ ...bodyMediumSx, whiteSpace: "pre-wrap" }}>
              {report?.yhteenveto}
            </Typography>
          </Box>

          <Stack spacing={0} sx={{ mt: 1 }}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                py: 0.75,
                borderBottom: `1px solid ${ov}`,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <DoubleDot label={t("raporttiPdf.legend.osaamista")} />
                <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.osaamista")}</Typography>
              </Box>
              <Typography sx={bodyMediumSx}>
                {osaaminenCounts.osaamista} {t("raporttiPdf.legend.unit")}
              </Typography>
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                py: 0.75,
                borderBottom: `1px solid ${ov}`,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Dot label={t("raporttiPdf.legend.jonkinVerran")} />
                <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.jonkinVerran")}</Typography>
              </Box>
              <Typography sx={bodyMediumSx}>
                {osaaminenCounts.jonkin_verran_osaamista} {t("raporttiPdf.legend.unit")}
              </Typography>
            </Box>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                py: 0.75,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <OutlineDot label={t("raporttiPdf.legend.eiTunnistettu")} />
                <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.eiTunnistettu")}</Typography>
              </Box>
              <Typography sx={bodyMediumSx}>
                {osaaminenCounts.ei_tunnistettu} {t("raporttiPdf.legend.unit")}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <Box sx={{ pt: 4 }}>
          <Typography component="h2" sx={{ ...headlineMediumSx, mb: 2 }}>
            2. {t("raporttiPdf.sections.aiempi")}
          </Typography>
          <Box sx={cardSx}>
            <Stack spacing={2}>
              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("yhteenveto.opinnot")}
                </Typography>
                {muotoiltuPeruskoulu || muotoillutOpinnot.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoiltuPeruskoulu && <FormattedItem item={muotoiltuPeruskoulu} idx={0} />}
                    {muotoillutOpinnot.map((item, idx) => (
                      <FormattedItem
                        key={idx}
                        item={item}
                        idx={muotoiltuPeruskoulu ? idx + 1 : idx}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("yhteenveto.empty.opinnot")}
                  </Typography>
                )}
              </Box>

              {(ulkomaanPeruskoulu || ulkomaanOpinnot.length > 0) && (
                <Box>
                  <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                    {t("opinnot.ulkomailla.sectionTitle")}
                  </Typography>
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {ulkomaanPeruskoulu && <FormattedItem item={ulkomaanPeruskoulu} idx={0} />}
                    {ulkomaanOpinnot.map((item, idx) => (
                      <FormattedItem
                        key={idx}
                        item={item}
                        idx={ulkomaanPeruskoulu ? idx + 1 : idx}
                      />
                    ))}
                  </Stack>
                </Box>
              )}

              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("kortit.heading")}
                </Typography>
                {muotoillutKortit.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoillutKortit.map((item, idx) => (
                      <FormattedItem key={idx} item={item} idx={idx} />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("yhteenveto.empty.kortit")}
                  </Typography>
                )}
              </Box>

              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("yhteenveto.tyokokemus")}
                </Typography>
                {muotoiltuTyokokemus.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoiltuTyokokemus.map((item, idx) => (
                      <FormattedItem key={idx} item={item} idx={idx} />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("yhteenveto.empty.tyokokemus")}
                  </Typography>
                )}
              </Box>

              <Box>
                <Typography component="h3" sx={{ ...titleSmallSx, mb: 0.5 }}>
                  {t("raporttiPdf.hobbies.title")}
                </Typography>
                {muotoillutHarrastukset.length > 0 ? (
                  <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} spacing={1.5}>
                    {muotoillutHarrastukset.map((item, idx) => (
                      <FormattedItem key={idx} item={item} idx={idx} />
                    ))}
                  </Stack>
                ) : (
                  <Typography color="text.secondary" sx={{ ml: itemTextIndent, ...bodySmallSx }}>
                    {t("raporttiPdf.hobbies.empty")}
                  </Typography>
                )}
              </Box>
            </Stack>
          </Box>
        </Box>

        <Box sx={{ pt: 4 }}>
          <Typography component="h2" sx={{ ...headlineMediumSx, mb: 2 }}>
            3. {t("raporttiPdf.sections.compared")}
          </Typography>

          <Box
            component="ul"
            sx={{
              ...cardSx,
              display: "flex",
              flexWrap: "wrap",
              gap: 4,
              justifyContent: "space-between",
              listStyle: "none",
              m: 0,
              mb: 3,
            }}
          >
            <Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <DoubleDot label={t("raporttiPdf.legend.osaamista")} />
              <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.osaamista")}</Typography>
            </Box>
            <Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Dot label={t("raporttiPdf.legend.jonkinVerran")} />
              <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.jonkinVerran")}</Typography>
            </Box>
            <Box component="li" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <OutlineDot label={t("raporttiPdf.legend.eiTunnistettu")} />
              <Typography sx={bodyMediumSx}>= {t("raporttiPdf.legend.eiTunnistettu")}</Typography>
            </Box>
          </Box>

          <Typography
            component="h3"
            color="text.secondary"
            sx={{ mb: 2, fontWeight: 550, textTransform: "uppercase", ...bodyMediumSx }}
          >
            {tutkintoNimi} | {raporttiData?.tutkinto?.laajuus}{" "}
            {raporttiData?.tutkinto?.laajuusYksikko ?? "osp"}
          </Typography>

          {report?.osaaminenSuhteessaTutkintoon?.rakenne ? (
            <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
              <OsaaminenKohta node={report.osaaminenSuhteessaTutkintoon.rakenne} level={4} />
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("raporttiPdf.structureMissing")}
            </Typography>
          )}
        </Box>
      </Stack>
    </Container>
  );
}
