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

import AddIcon from "@mui/icons-material/Add";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditIcon from "@mui/icons-material/Edit";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRightIcon from "@mui/icons-material/KeyboardArrowRight";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import RefreshIcon from "@mui/icons-material/Refresh";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  IconButton,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import type {
  AdminProfiiliListItem,
  AdminTutkintoListItem,
  Kieli,
  LahdePaivitysTarkistus,
  LocalizedString,
  ProfiiliDetail,
  TutkintoPaivitysTarkistus,
  TutkintoTila,
} from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  eperusteetApiPerusteUrl,
  eperusteetApiTotsuUrl,
  eperusteetWebPerusteUrl,
  eperusteetWebTotsuUrl,
} from "~/admin/eperusteetWebUrls";
import { TutkintoTyyppiChip } from "~/admin/TutkintoTyyppiChip";
import { invokeServerFn } from "~/api/fetchUtils";
import {
  checkTutkintoPaivityksetAdminFn,
  deleteProfiiliAdminFn,
  deleteTutkintoAdminFn,
  getProfiiliAdminFn,
  getProfiilinKayttoAdminFn,
  getTutkinnonKayttoAdminFn,
  getTutkintoPohjaAdminFn,
  jarjestaProfiilitAdminFn,
  listTutkinnotAdminFn,
} from "~/api/serverFns/adminTutkinnot";
import { isAdmin } from "~/auth/authUtils";
import ErrorState from "~/components/ErrorState";
import { useSnackbar } from "~/components/feedback/snackbar.context";
import DegreeWizard from "~/views/admin/DegreeWizard";
import PaivitysDiffDialog from "~/views/admin/PaivitysDiffDialog";
import TutkintoWizard, { type WizardMode } from "~/views/admin/TutkintoWizard";

type LoadResult = { ok: true; items: AdminTutkintoListItem[] } | { ok: false };

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** SSR-loader: lue tutkintolista ProcessingAppista. Tarkistaa `Admin`-roolin. */
const getTutkinnotFn = createServerFn({ method: "GET" }).handler(async (): Promise<LoadResult> => {
  const request = getRequest();
  if (!isAdmin(request)) throw forbidden();
  try {
    const { entraHeaders } = await import("~/auth/serverAuth");
    const { listaaTutkinnot } = await import("../../../server/tutkinnotAdmin.server");
    return { ok: true, items: await listaaTutkinnot(entraHeaders(request)) };
  } catch (e) {
    logger.warn(
      `Tutkinnot (admin): haku ProcessingAppista epäonnistui: ${(e as Error)?.message ?? e}`,
    );
    return { ok: false };
  }
});

export const Route = createFileRoute("/hallinta/tutkinnot")({
  loader: () => getTutkinnotFn(),
  component: AdminTutkinnotPage,
});

type DeleteTutkintoTarget = { kind: "tutkinto"; item: AdminTutkintoListItem };
type DeleteProfiiliTarget = {
  kind: "profiili";
  tutkinto: AdminTutkintoListItem;
  profiili: AdminProfiiliListItem;
};
type DeleteTarget = DeleteTutkintoTarget | DeleteProfiiliTarget;

function AdminTutkinnotPage() {
  const { t, i18n } = useTranslation();
  const { show } = useSnackbar();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.tutkinnot.${key}`, values);
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;
  const loc = (s: LocalizedString | null | undefined) => resolveLocalizedString(s, lang);

  const loaded = Route.useLoaderData();

  const [items, setItems] = useState<AdminTutkintoListItem[]>(loaded.ok ? loaded.items : []);
  const [loadError, setLoadError] = useState(!loaded.ok);
  const [busy, setBusy] = useState(false);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardMode, setWizardMode] = useState<WizardMode>("create");
  // Muokkauksessa muokattavan profiilin id; luonnissa null.
  const [editProfiiliId, setEditProfiiliId] = useState<number | null>(null);
  // Uutta profiilia lisättäessä: tutkinto (peruste), jonka alle profiili luodaan.
  const [wizardTutkintoId, setWizardTutkintoId] = useState<string | null>(null);

  // Tutkinnon (perusteen + TOTSU) luonti-wizard.
  const [degreeWizardOpen, setDegreeWizardOpen] = useState(false);
  // ePerusteet-päivityksen diff-dialogin kohde (tutkinto).
  const [diffTarget, setDiffTarget] = useState<AdminTutkintoListItem | null>(null);

  // Avoinna olevat tutkintorivit (näyttää profiililistan).
  const [expandedTutkinto, setExpandedTutkinto] = useState<Set<string>>(new Set());
  // Avoinna oleva profiilin lukutilanäkymä (profiiliId). `null` = ei avattu.
  const [expandedProfiili, setExpandedProfiili] = useState<number | null>(null);
  // Kasvaa joka listapäivityksessä; pakottaa avoinna olevan lukutilanäkymän
  // hakemaan tuoreet tiedot.
  const [detailNonce, setDetailNonce] = useState(0);

  const toggleTutkinto = (id: string) =>
    setExpandedTutkinto((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleProfiili = (profiiliId: number) =>
    setExpandedProfiili((prev) => (prev === profiiliId ? null : profiiliId));

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteUsage, setDeleteUsage] = useState<number | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);

  const openDeleteTutkinto = (item: AdminTutkintoListItem) => {
    setDeleteTarget({ kind: "tutkinto", item });
    setDeleteUsage(null);
    setUsageLoading(true);
    void (async () => {
      try {
        const res = await invokeServerFn(getTutkinnonKayttoAdminFn, {
          data: JSON.stringify({ tutkintoId: item.id }),
        });
        if (res.ok) {
          const { keskenerasia } = (await res.json()) as { keskenerasia?: number };
          setDeleteUsage(typeof keskenerasia === "number" ? keskenerasia : 0);
        } else {
          setDeleteUsage(0);
        }
      } catch {
        setDeleteUsage(0);
      } finally {
        setUsageLoading(false);
      }
    })();
  };

  const openDeleteProfiili = (tutkinto: AdminTutkintoListItem, profiili: AdminProfiiliListItem) => {
    setDeleteTarget({ kind: "profiili", tutkinto, profiili });
    setDeleteUsage(null);
    setUsageLoading(true);
    void (async () => {
      try {
        const res = await invokeServerFn(getProfiilinKayttoAdminFn, {
          data: JSON.stringify({ profiiliId: profiili.profiiliId }),
        });
        if (res.ok) {
          const { keskenerasia } = (await res.json()) as { keskenerasia?: number };
          setDeleteUsage(typeof keskenerasia === "number" ? keskenerasia : 0);
        } else {
          setDeleteUsage(0);
        }
      } catch {
        setDeleteUsage(0);
      } finally {
        setUsageLoading(false);
      }
    })();
  };

  const closeDelete = () => {
    setDeleteTarget(null);
    setDeleteUsage(null);
    setUsageLoading(false);
  };

  const refreshList = async () => {
    setBusy(true);
    try {
      const res = await invokeServerFn(listTutkinnotAdminFn);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { items: fresh } = (await res.json()) as { items: AdminTutkintoListItem[] };
      setItems(fresh);
      setLoadError(false);
      setDetailNonce((n) => n + 1);
    } catch {
      setLoadError(true);
      show(tp("toast.loadError"), { severity: "error" });
    } finally {
      setBusy(false);
    }
  };

  // Lisää kokonaan uusi tutkinto (peruste + TOTSU). Profiilit lisätään erikseen.
  const handleAddTutkinto = () => {
    setDegreeWizardOpen(true);
  };

  const handleDegreeCreated = async (tutkintoId: string) => {
    setDegreeWizardOpen(false);
    show(tp("toast.tutkintoCreated"), { severity: "success" });
    await refreshList();
    setExpandedTutkinto((prev) => new Set(prev).add(tutkintoId));
  };

  // Lisää uusi profiili olemassa olevaan tutkintoon (peruste tutkinnon tasolla).
  const handleAddProfiili = (tutkinto: AdminTutkintoListItem) => {
    setWizardMode("create");
    setEditProfiiliId(null);
    setWizardTutkintoId(tutkinto.id);
    setWizardOpen(true);
  };

  const handleEditProfiili = (profiiliId: number) => {
    setWizardMode("edit");
    setEditProfiiliId(profiiliId);
    setWizardTutkintoId(null);
    setWizardOpen(true);
  };

  // Kloonaus avaa uuden profiilin wizardin lähdeprofiilin asetuksilla
  // esitäytettynä; mitään ei tallenneta ennen kuin käyttäjä hyväksyy wizardin.
  const handleCloneProfiili = (profiiliId: number) => {
    setWizardMode("clone");
    setEditProfiiliId(profiiliId);
    setWizardTutkintoId(null);
    setWizardOpen(true);
  };

  // Siirrä profiili listassa ylös/alas. Päivittää paikallisen listan
  // optimistisesti ja tallentaa uuden järjestyksen palvelimelle; virheen
  // sattuessa palautetaan tuore lista palvelimelta.
  const handleReorderProfiili = async (
    tutkinto: AdminTutkintoListItem,
    profiiliId: number,
    dir: "up" | "down",
  ) => {
    const ids = tutkinto.profiilit.map((p) => p.profiiliId);
    const idx = ids.indexOf(profiiliId);
    if (idx < 0) return;
    const swapWith = dir === "up" ? idx - 1 : idx + 1;
    if (swapWith < 0 || swapWith >= ids.length) return;
    const next = [...ids];
    [next[idx], next[swapWith]] = [next[swapWith], next[idx]];

    setItems((prev) =>
      prev.map((t) =>
        t.id === tutkinto.id
          ? {
              ...t,
              profiilit: next
                .map((id) => t.profiilit.find((p) => p.profiiliId === id))
                .filter((p): p is AdminProfiiliListItem => p != null),
            }
          : t,
      ),
    );

    try {
      const res = await invokeServerFn(jarjestaProfiilitAdminFn, {
        data: JSON.stringify({ tutkintoId: tutkinto.id, jarjestys: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      show(tp("toast.reorderError"), { severity: "error" });
      await refreshList();
    }
  };

  const handleWizardSaved = async (saved: ProfiiliDetail) => {
    // Sekä luonti että kloonaus luovat uuden profiilin (kloonaus = create).
    const wasCreate = wizardMode !== "edit";
    setWizardOpen(false);
    show(tp(wasCreate ? "toast.created" : "toast.saved"), { severity: "success" });
    await refreshList();
    if (wasCreate) {
      setExpandedTutkinto((prev) => new Set(prev).add(saved.id));
      if (saved.profiiliId != null) setExpandedProfiili(saved.profiiliId);
    }
  };

  const handleDiffApplied = async () => {
    setDiffTarget(null);
    show(tp("diffDialog.refreshSuccess"), { severity: "success" });
    await refreshList();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === "tutkinto") {
        const res = await invokeServerFn(deleteTutkintoAdminFn, {
          data: JSON.stringify({ tutkintoId: deleteTarget.item.id }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        const res = await invokeServerFn(deleteProfiiliAdminFn, {
          data: JSON.stringify({ profiiliId: deleteTarget.profiili.profiiliId }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
      show(tp("toast.deleted"), { severity: "success" });
      closeDelete();
      await refreshList();
    } catch {
      show(tp("toast.deleteError"), { severity: "error" });
    } finally {
      setDeleting(false);
    }
  };

  const deleteDialogNimi =
    deleteTarget == null
      ? ""
      : deleteTarget.kind === "tutkinto"
        ? loc(deleteTarget.item.nimi)
        : loc(deleteTarget.profiili.nimi);

  return (
    <Box>
      <Typography
        variant="mainPageTitle"
        component="h1"
        sx={{ fontSize: { handheld: 28, desktop: 36 } }}
      >
        {tp("title")}
      </Typography>
      <Typography variant="body" component="p" sx={{ mt: 1, color: "text.secondary" }}>
        {tp("description")}
      </Typography>

      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        flexWrap="wrap"
        useFlexGap
        sx={{ mt: 2, mb: 3 }}
      >
        <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddTutkinto}>
          {tp("addButton")}
        </Button>
        <Button
          variant="outlined"
          startIcon={busy ? <CircularProgress size={18} /> : <RefreshIcon />}
          onClick={refreshList}
          disabled={busy}
        >
          {tp("refreshList")}
        </Button>
      </Stack>

      <Divider sx={{ mb: 2 }} />

      {loadError ? (
        <ErrorState message={tp("loadError")} />
      ) : items.length === 0 ? (
        <Alert severity="info">{tp("empty")}</Alert>
      ) : (
        <Box sx={{ overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 40 }} />
                <TableCell>{tp("columns.nimi")}</TableCell>
                <TableCell>{tp("columns.diaarinumero")}</TableCell>
                <TableCell>{tp("columns.tila")}</TableCell>
                <TableCell>{tp("columns.totsu")}</TableCell>
                <TableCell>{tp("columns.profiilit")}</TableCell>
                <TableCell align="right">{tp("columns.actions")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => {
                const open = expandedTutkinto.has(item.id);
                return (
                  <Fragment key={item.id}>
                    <TableRow
                      hover
                      selected={open}
                      onClick={() => toggleTutkinto(item.id)}
                      sx={{
                        cursor: "pointer",
                        "& > *": { borderBottom: open ? "unset" : undefined },
                      }}
                    >
                      <TableCell sx={{ width: 40 }}>
                        <IconButton size="small">
                          {open ? (
                            <KeyboardArrowDownIcon fontSize="small" />
                          ) : (
                            <KeyboardArrowRightIcon fontSize="small" />
                          )}
                        </IconButton>
                      </TableCell>
                      <TableCell>
                        <Typography sx={{ fontWeight: 500 }}>{loc(item.nimi)}</Typography>
                      </TableCell>
                      <TableCell>{item.diaarinumero ?? "—"}</TableCell>
                      <TableCell>
                        <TilaChip tila={item.tila} tp={tp} />
                      </TableCell>
                      <TableCell>
                        {item.totsuId ? (
                          <Tooltip title={loc(item.totsuNimi) || tp("totsuYes")}>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 500, whiteSpace: "nowrap" }}
                            >
                              {middleTruncate(loc(item.totsuNimi), 36) || tp("totsuYes")}
                            </Typography>
                          </Tooltip>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={item.profiilit.length} />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        <Stack
                          direction="row"
                          spacing={0.25}
                          justifyContent="flex-end"
                          flexWrap="nowrap"
                        >
                          <Tooltip title={tp("addProfiili")}>
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddProfiili(item);
                              }}
                            >
                              <AddIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={tp("refreshDegree")}>
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDiffTarget(item);
                              }}
                            >
                              <RefreshIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={tp("deleteTutkinto")}>
                            <IconButton
                              size="small"
                              color="error"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDeleteTutkinto(item);
                              }}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        sx={{ py: 0, borderBottom: open ? undefined : "none" }}
                      >
                        <Collapse in={open} timeout="auto" unmountOnExit>
                          <TutkintoDetailView
                            tutkinto={item}
                            lang={lang}
                            tp={tp}
                            loc={loc}
                            refreshKey={detailNonce}
                          />
                          <ProfiiliLista
                            tutkinto={item}
                            tp={tp}
                            loc={loc}
                            expandedProfiili={expandedProfiili}
                            onToggleProfiili={toggleProfiili}
                            onEdit={handleEditProfiili}
                            onClone={handleCloneProfiili}
                            onReorder={(profiiliId, dir) =>
                              handleReorderProfiili(item, profiiliId, dir)
                            }
                            onDelete={(p) => openDeleteProfiili(item, p)}
                            refreshKey={detailNonce}
                          />
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      )}

      <TutkintoWizard
        open={wizardOpen}
        mode={wizardMode}
        editProfiiliId={editProfiiliId}
        tutkintoId={wizardTutkintoId}
        onClose={() => setWizardOpen(false)}
        onSaved={handleWizardSaved}
      />

      <DegreeWizard
        open={degreeWizardOpen}
        onClose={() => setDegreeWizardOpen(false)}
        onCreated={handleDegreeCreated}
      />

      <PaivitysDiffDialog
        open={Boolean(diffTarget)}
        tutkinto={diffTarget}
        onClose={() => setDiffTarget(null)}
        onApplied={handleDiffApplied}
      />

      <Dialog open={Boolean(deleteTarget)} onClose={deleting ? undefined : closeDelete}>
        <DialogTitle>
          {deleteTarget?.kind === "tutkinto"
            ? tp("deleteDialog.titleTutkinto")
            : tp("deleteDialog.titleProfiili")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {deleteTarget?.kind === "tutkinto"
              ? tp("deleteDialog.bodyTutkinto", { nimi: deleteDialogNimi })
              : tp("deleteDialog.bodyProfiili", { nimi: deleteDialogNimi })}
          </DialogContentText>
          {usageLoading ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 2 }}>
              <CircularProgress size={16} />
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {tp("deleteDialog.checkingUsage")}
              </Typography>
            </Box>
          ) : (
            deleteUsage != null &&
            deleteUsage > 0 && (
              <DialogContentText sx={{ mt: 2, color: "warning.main" }}>
                {tp("deleteDialog.warningInUse", { keskenerasia: deleteUsage })}
              </DialogContentText>
            )
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDelete} disabled={deleting}>
            {tp("deleteDialog.cancel")}
          </Button>
          <Button color="error" variant="contained" onClick={handleDelete} disabled={deleting}>
            {deleting ? <CircularProgress size={20} /> : tp("deleteDialog.confirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

/** Tutkinnon alla avautuva profiililista; jokainen profiili on edelleen avattavissa. */
function ProfiiliLista({
  tutkinto,
  tp,
  loc,
  expandedProfiili,
  onToggleProfiili,
  onEdit,
  onClone,
  onReorder,
  onDelete,
  refreshKey,
}: {
  tutkinto: AdminTutkintoListItem;
  tp: (key: string, values?: Record<string, unknown>) => string;
  loc: (s: LocalizedString | null | undefined) => string;
  expandedProfiili: number | null;
  onToggleProfiili: (profiiliId: number) => void;
  onEdit: (profiiliId: number) => void;
  onClone: (profiiliId: number) => void;
  onReorder: (profiiliId: number, dir: "up" | "down") => void;
  onDelete: (profiili: AdminProfiiliListItem) => void;
  refreshKey: number;
}) {
  if (tutkinto.profiilit.length === 0) {
    return (
      <Box sx={{ py: 2, pl: 6 }}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {tp("noProfiilit")}
        </Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ pl: { xs: 1, md: 5 }, py: 1, bgcolor: "action.hover" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 40 }} />
            <TableCell>{tp("columns.profiilinNimi")}</TableCell>
            <TableCell align="right">{tp("columns.actions")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tutkinto.profiilit.map((profiili, index, arr) => {
            const expanded = expandedProfiili === profiili.profiiliId;
            const isFirst = index === 0;
            const isLast = index === arr.length - 1;
            return (
              <Fragment key={profiili.profiiliId}>
                <TableRow
                  hover
                  selected={expanded}
                  onClick={() => onToggleProfiili(profiili.profiiliId)}
                  sx={{
                    cursor: "pointer",
                    "& > *": { borderBottom: expanded ? "unset" : undefined },
                  }}
                >
                  <TableCell sx={{ width: 40 }}>
                    <Tooltip title={tp(expanded ? "hideDetails" : "viewDetails")}>
                      <IconButton
                        size="small"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleProfiili(profiili.profiiliId);
                        }}
                      >
                        {expanded ? (
                          <KeyboardArrowDownIcon fontSize="small" />
                        ) : (
                          <KeyboardArrowRightIcon fontSize="small" />
                        )}
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ fontWeight: 500 }}>{loc(profiili.nimi)}</Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {tp("profiiliId", { id: profiili.profiiliId })}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    <Stack
                      direction="row"
                      spacing={0.25}
                      justifyContent="flex-end"
                      flexWrap="nowrap"
                    >
                      <Tooltip title={tp("moveUp")}>
                        <span>
                          <IconButton
                            size="small"
                            disabled={isFirst}
                            onClick={(e) => {
                              e.stopPropagation();
                              onReorder(profiili.profiiliId, "up");
                            }}
                          >
                            <ArrowUpwardIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={tp("moveDown")}>
                        <span>
                          <IconButton
                            size="small"
                            disabled={isLast}
                            onClick={(e) => {
                              e.stopPropagation();
                              onReorder(profiili.profiiliId, "down");
                            }}
                          >
                            <ArrowDownwardIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={tp("edit")}>
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(profiili.profiiliId);
                          }}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={tp("clone")}>
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClone(profiili.profiiliId);
                          }}
                        >
                          <ContentCopyIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={tp("delete")}>
                        <IconButton
                          size="small"
                          color="error"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(profiili);
                          }}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell
                    colSpan={3}
                    sx={{ py: 0, borderBottom: expanded ? undefined : "none" }}
                  >
                    <Collapse in={expanded} timeout="auto" unmountOnExit>
                      <ProfiiliDetailView
                        profiiliId={profiili.profiiliId}
                        tp={tp}
                        loc={loc}
                        refreshKey={refreshKey}
                      />
                    </Collapse>
                  </TableCell>
                </TableRow>
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
}

function TilaChip({
  tila,
  tp,
}: {
  tila: TutkintoTila;
  tp: (key: string, values?: Record<string, unknown>) => string;
}) {
  const color = tila === "aktiivinen" ? "success" : tila === "vanhentunut" ? "warning" : "default";
  return (
    <Chip
      size="small"
      color={color as "success" | "warning" | "default"}
      label={tp(`tila.${tila}`)}
    />
  );
}

/** Muotoile epoch-ms muotoon `pp.kk.vvvv`. Tyhjä jos arvo puuttuu. */
function formatPvm(epochMs: number | null | undefined): string {
  if (epochMs == null || !Number.isFinite(epochMs)) return "";
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * Muotoile voimassaolo `alku – loppu` -väliksi. Puuttuva pää näytetään tyhjänä
 * (yhtenäinen `TutkintoWizard`in `voimassaVali`-näytön kanssa: ei `—`-merkkiä).
 */
function voimassaoloRange(
  alkaa: number | null | undefined,
  loppuu: number | null | undefined,
): string {
  return `${formatPvm(alkaa)} – ${formatPvm(loppuu)}`;
}

/** Muotoile OPH:n epoch-ms-aikaleima muotoon `pp.kk.vvvv hh.mm`. */
function formatEpochPvmAika(epochMs: number | null | undefined): string {
  if (epochMs == null || !Number.isFinite(epochMs)) return "";
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

/**
 * Lyhennä merkkijono keskeltä (alku…loppu) annettuun enimmäispituuteen, jotta
 * pitkät nimet mahtuvat kapeaan sarakkeeseen. Koko nimi näytetään tooltipissa.
 */
function middleTruncate(s: string, max = 22): string {
  if (!s || s.length <= max) return s;
  const keep = max - 1;
  const front = Math.ceil(keep / 2);
  const back = Math.floor(keep / 2);
  return `${s.slice(0, front)}…${s.slice(s.length - back)}`;
}

function PaivitysTarkistusChip({
  tp,
  tarkistus,
  loading,
}: {
  tp: (key: string, values?: Record<string, unknown>) => string;
  tarkistus: LahdePaivitysTarkistus | null | undefined;
  loading?: boolean;
}) {
  if (loading) return <Chip size="small" label={tp("detail.paivitysTarkistetaan")} />;
  if (!tarkistus) return null;
  if (tarkistus.virhe) {
    return <Chip size="small" color="warning" label={tp("detail.paivitysTarkistusVirhe")} />;
  }
  if (tarkistus.paivitysSaatavilla === true) {
    return <Chip size="small" color="warning" label={tp("detail.paivitysSaatavilla")} />;
  }
  if (tarkistus.paivitysSaatavilla === false) {
    return <Chip size="small" color="success" label={tp("detail.ajantasainen")} />;
  }
  return null;
}

/**
 * Tutkintorivin alla avautuva tutkintotason näkymä: perusteen ja
 * toteuttamissuunnitelman (TOTSU) jaetut tiedot. Nämä ovat tutkintotason dataa,
 * jaettu kaikkien profiilien kesken — ei profiilikohtaisia. Hakee tutkinnon
 * tallennetun datan (getTutkintoPohja) ja tarkistaa ePerusteet-päivitysten
 * saatavuuden. Ei muokkausta.
 */
function TutkintoDetailView({
  tutkinto,
  lang,
  tp,
  loc,
  refreshKey,
}: {
  tutkinto: AdminTutkintoListItem;
  lang: Kieli;
  tp: (key: string, values?: Record<string, unknown>) => string;
  loc: (s: LocalizedString | null | undefined) => string;
  refreshKey: number;
}) {
  const [detail, setDetail] = useState<ProfiiliDetail | null>(null);
  const [paivitysTarkistus, setPaivitysTarkistus] = useState<TutkintoPaivitysTarkistus | null>(
    null,
  );
  const [paivitysLoading, setPaivitysLoading] = useState(false);
  const [paivitysError, setPaivitysError] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey pakottaa tietojen uudelleenhaun listapäivityksessä
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await invokeServerFn(getTutkintoPohjaAdminFn, {
          data: JSON.stringify({ tutkintoId: tutkinto.id }),
        });
        if (res.ok) {
          const { detail: d } = (await res.json()) as { detail: ProfiiliDetail };
          if (!cancelled) setDetail(d);
        } else if (!cancelled) {
          setDetail(null);
        }
      } catch {
        if (!cancelled) setDetail(null);
      }

      if (!cancelled) {
        setPaivitysTarkistus(null);
        setPaivitysError(false);
        setPaivitysLoading(true);
      }
      try {
        const tarkistusRes = await invokeServerFn(checkTutkintoPaivityksetAdminFn, {
          data: JSON.stringify({ tutkintoId: tutkinto.id }),
        });
        if (!tarkistusRes.ok) throw new Error(`HTTP ${tarkistusRes.status}`);
        const { tarkistus } = (await tarkistusRes.json()) as {
          tarkistus: TutkintoPaivitysTarkistus;
        };
        if (!cancelled) setPaivitysTarkistus(tarkistus);
      } catch {
        if (!cancelled) setPaivitysError(true);
      } finally {
        if (!cancelled) setPaivitysLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tutkinto.id, refreshKey]);

  // Perustiedot listadatasta; TOTSU-kentät (organisaatio/voimassa) pohjadatasta.
  const voimassa = voimassaoloRange(tutkinto.voimassaoloAlkaa, tutkinto.voimassaoloLoppuu);
  const totsuVoimassa = voimassaoloRange(detail?.totsuVoimaantulo, detail?.totsuVoimassaoloLoppuu);
  const totsuOrganisaatio = loc(detail?.totsuOrganisaatio);
  const hakuVirhe = detail?.hakuVirhe ?? tutkinto.hakuVirhe;

  const perusteTarkistus = paivitysTarkistus?.peruste ?? null;
  const totsuTarkistus = paivitysTarkistus?.totsu ?? null;
  const perusteUusin = formatEpochPvmAika(perusteTarkistus?.uusinLahdePaivitettyAt);
  const totsuUusin = formatEpochPvmAika(totsuTarkistus?.uusinLahdePaivitettyAt);

  return (
    <Box sx={{ my: 1 }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems="stretch">
        {/* Vasen laatikko: tutkinto (peruste) — jaettu tutkintotason tieto */}
        <Box
          sx={{
            flex: tutkinto.totsuId ? 3 : 1,
            minWidth: 0,
            p: 2,
            bgcolor: "background.paper",
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
          }}
        >
          <Typography variant="overline" sx={{ color: "text.secondary" }}>
            {tp("detail.tutkintoHeader")}
          </Typography>
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            flexWrap="wrap"
            useFlexGap
            sx={{ mb: 1.5 }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 600, wordBreak: "break-word" }}>
              {loc(tutkinto.nimi)}
            </Typography>
            <TutkintoTyyppiChip koulutustyyppi={tutkinto.koulutustyyppi} />
          </Stack>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              columnGap: 3,
              rowGap: 1,
            }}
          >
            <DetailField label={tp("detail.id")} value={tutkinto.id} mono />
            <DetailField label={tp("detail.diaarinumero")} value={tutkinto.diaarinumero ?? "—"} />
            <LabeledBox label={tp("detail.tila")}>
              <TilaChip tila={tutkinto.tila} tp={tp} />
            </LabeledBox>
            <DetailField label={tp("detail.voimassa")} value={voimassa} />
            <LabeledBox label={tp("detail.lahdePaivitetty")}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="body2">
                  {formatEpochPvmAika(tutkinto.perusteLahdePaivitettyAt) ??
                    tp("detail.lahdePaivitettyNever")}
                </Typography>
                <PaivitysTarkistusChip
                  tp={tp}
                  tarkistus={perusteTarkistus}
                  loading={paivitysLoading}
                />
              </Stack>
              {perusteTarkistus?.paivitysSaatavilla === true && perusteUusin && (
                <Typography variant="caption" sx={{ color: "warning.main" }}>
                  {tp("detail.saatavillaVersio", { aika: perusteUusin })}
                </Typography>
              )}
            </LabeledBox>
          </Box>

          {hakuVirhe && (
            <Typography variant="caption" sx={{ color: "error.main", display: "block", mt: 1 }}>
              {hakuVirhe}
            </Typography>
          )}
          {paivitysError && (
            <Typography variant="caption" sx={{ color: "warning.main", display: "block", mt: 1.5 }}>
              {tp("detail.checkUpdatesError")}
            </Typography>
          )}

          <Stack spacing={1} sx={{ mt: 1.5 }}>
            <DetailLink
              label={tp("detail.webUrl")}
              href={eperusteetWebPerusteUrl(tutkinto.id, lang)}
            />
            <DetailLink label={tp("detail.apiUrl")} href={eperusteetApiPerusteUrl(tutkinto.id)} />
          </Stack>
        </Box>

        {/* Oikea laatikko: toteuttamissuunnitelma (TOTSU), jos valittu */}
        {tutkinto.totsuId && (
          <Box
            sx={{
              flex: { xs: "0 0 100%", md: 2 },
              minWidth: 0,
              p: 2,
              bgcolor: "background.paper",
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              alignSelf: "flex-start",
            }}
          >
            <Typography variant="overline" sx={{ color: "text.secondary" }}>
              {tp("detail.totsu")}
            </Typography>
            <Typography
              variant="subtitle1"
              sx={{ fontWeight: 600, mb: 1.5, wordBreak: "break-word" }}
            >
              {loc(tutkinto.totsuNimi) || tp("totsuYes")}
            </Typography>

            <Stack spacing={1}>
              {totsuOrganisaatio && (
                <DetailField label={tp("detail.oppilaitos")} value={totsuOrganisaatio} />
              )}
              <DetailField label={tp("detail.id")} value={tutkinto.totsuId} mono />
              <DetailField label={tp("detail.voimassa")} value={totsuVoimassa} />
              <LabeledBox label={tp("detail.lahdePaivitetty")}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography variant="body2">
                    {formatEpochPvmAika(tutkinto.totsuLahdePaivitettyAt) ??
                      tp("detail.lahdePaivitettyNever")}
                  </Typography>
                  <PaivitysTarkistusChip
                    tp={tp}
                    tarkistus={totsuTarkistus}
                    loading={paivitysLoading}
                  />
                </Stack>
                {totsuTarkistus?.paivitysSaatavilla === true && totsuUusin && (
                  <Typography variant="caption" sx={{ color: "warning.main" }}>
                    {tp("detail.saatavillaVersio", { aika: totsuUusin })}
                  </Typography>
                )}
              </LabeledBox>
              <DetailLink
                label={tp("detail.webUrl")}
                href={eperusteetWebTotsuUrl(tutkinto.totsuId, lang)}
              />
              <DetailLink
                label={tp("detail.apiUrl")}
                href={eperusteetApiTotsuUrl(tutkinto.totsuId)}
              />
            </Stack>
          </Box>
        )}
      </Stack>
    </Box>
  );
}

/**
 * Profiilin alle avautuva lukutilanäkymä: hakee profiilin täydet tiedot ja
 * näyttää profiilin nimen sekä osaamisala-/nimike-/osavalinnat. Tutkinnon ja
 * TOTSUn jaetut tiedot näytetään tutkintotasolla ({@link TutkintoDetailView}).
 */
function ProfiiliDetailView({
  profiiliId,
  tp,
  loc,
  refreshKey,
}: {
  profiiliId: number;
  tp: (key: string, values?: Record<string, unknown>) => string;
  loc: (s: LocalizedString | null | undefined) => string;
  refreshKey: number;
}) {
  const [detail, setDetail] = useState<ProfiiliDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey pakottaa tietojen uudelleenhaun listapäivityksessä
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const res = await invokeServerFn(getProfiiliAdminFn, {
          data: JSON.stringify({ profiiliId }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { detail: d } = (await res.json()) as { detail: ProfiiliDetail };
        if (!cancelled) setDetail(d);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profiiliId, refreshKey]);

  if (loading) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 2 }}>
        <CircularProgress size={18} />
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {tp("detail.loading")}
        </Typography>
      </Box>
    );
  }
  if (error || !detail) {
    return (
      <Typography variant="body2" sx={{ color: "error.main", py: 2 }}>
        {tp("detail.loadError")}
      </Typography>
    );
  }

  const osaamisalatYht = detail.osaamisalat.length;
  const osaamisalatKaytossa = detail.osaamisalat.filter((o) => o.kaytossa).length;
  const osaamisalaValittu = new Set(
    detail.osaamisalat.filter((o) => o.kaytossa).map((o) => o.koodiArvo),
  );

  const tutkintonimikkeetYht = detail.tutkintonimikkeet.length;
  const tutkintonimikkeetKaytossa = detail.tutkintonimikkeet.filter((t) => t.kaytossa).length;

  const nimikkeetByOsaamisala = new Map<string, typeof detail.tutkintonimikkeet>();
  const litteatNimikkeet: typeof detail.tutkintonimikkeet = [];
  for (const n of detail.tutkintonimikkeet) {
    if (n.osaamisalaKoodi == null) {
      litteatNimikkeet.push(n);
      continue;
    }
    const lista = nimikkeetByOsaamisala.get(n.osaamisalaKoodi) ?? [];
    lista.push(n);
    nimikkeetByOsaamisala.set(n.osaamisalaKoodi, lista);
  }

  const osatYht = detail.ryhmat.reduce((sum, r) => sum + r.osat.length, 0);
  const osatKaytossa = detail.ryhmat.reduce(
    (sum, r) => sum + r.osat.filter((o) => o.kaytossa).length,
    0,
  );

  return (
    <Box sx={{ my: 1 }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems="stretch">
        {/* Vasen laatikko: tutkinto (peruste) + profiilin valinnat */}
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            p: 2,
            bgcolor: "background.paper",
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
          }}
        >
          <Typography variant="overline" sx={{ color: "text.secondary" }}>
            {tp("detail.profiiliHeader")}
          </Typography>
          <Typography
            variant="subtitle1"
            sx={{ fontWeight: 600, mb: 1.5, wordBreak: "break-word" }}
          >
            {loc(detail.profiilinNimi)}
          </Typography>

          <Divider sx={{ my: 1.5 }} />

          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
            {tp("detail.osaamisalat")}
            {osaamisalatYht > 0 && (
              <Typography
                component="span"
                variant="caption"
                sx={{ color: "text.secondary", ml: 1 }}
              >
                {tp("detail.partsSelected", {
                  valittu: osaamisalatKaytossa,
                  yhteensa: osaamisalatYht,
                })}
              </Typography>
            )}
          </Typography>
          {osaamisalatYht === 0 ? (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {tp("detail.noOsaamisalat")}
            </Typography>
          ) : (
            <Stack spacing={0.25}>
              {detail.osaamisalat.map((o) => {
                const omatNimikkeet = nimikkeetByOsaamisala.get(o.koodiArvo) ?? [];
                return (
                  <Box key={o.koodiArvo}>
                    <NimiRivi nimi={loc(o.nimi)} kaytossa={o.kaytossa} id={o.koodiArvo} />
                    {omatNimikkeet.length > 0 && (
                      <Stack spacing={0.25} sx={{ ml: 3 }}>
                        {omatNimikkeet.map((t) => (
                          <NimiRivi
                            key={t.id}
                            nimi={loc(t.nimi)}
                            kaytossa={o.kaytossa && t.kaytossa}
                            id={t.tutkintonimikeArvo}
                          />
                        ))}
                      </Stack>
                    )}
                  </Box>
                );
              })}
            </Stack>
          )}

          <Divider sx={{ my: 1.5 }} />

          {(() => {
            const nakyvatNimikkeet =
              osaamisalatYht === 0 ? detail.tutkintonimikkeet : litteatNimikkeet;
            const nakyvatKaytossa = nakyvatNimikkeet.filter((t) => t.kaytossa).length;
            if (osaamisalatYht > 0 && nakyvatNimikkeet.length === 0) return null;
            return (
              <>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                  {tp("detail.tutkintonimikkeet")}
                  {tutkintonimikkeetYht > 0 && (
                    <Typography
                      component="span"
                      variant="caption"
                      sx={{ color: "text.secondary", ml: 1 }}
                    >
                      {tp("detail.partsSelected", {
                        valittu: osaamisalatYht === 0 ? tutkintonimikkeetKaytossa : nakyvatKaytossa,
                        yhteensa:
                          osaamisalatYht === 0 ? tutkintonimikkeetYht : nakyvatNimikkeet.length,
                      })}
                    </Typography>
                  )}
                </Typography>
                {tutkintonimikkeetYht === 0 ? (
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {tp("detail.noTutkintonimikkeet")}
                  </Typography>
                ) : (
                  <Stack spacing={0.25}>
                    {nakyvatNimikkeet.map((t) => (
                      <NimiRivi
                        key={t.id}
                        nimi={loc(t.nimi)}
                        kaytossa={t.kaytossa}
                        id={t.tutkintonimikeArvo}
                      />
                    ))}
                  </Stack>
                )}
                <Divider sx={{ my: 1.5 }} />
              </>
            );
          })()}

          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
            {tp("detail.osat")}
            {osatYht > 0 && (
              <Typography
                component="span"
                variant="caption"
                sx={{ color: "text.secondary", ml: 1 }}
              >
                {tp("detail.partsSelected", { valittu: osatKaytossa, yhteensa: osatYht })}
              </Typography>
            )}
          </Typography>
          <Stack spacing={1.5}>
            {detail.ryhmat.map((ryhma) => {
              const valittu = ryhma.osat.filter((o) => o.kaytossa).length;
              const osaamisalaPois =
                ryhma.pakollisuus === "osaamisala_pakollinen" &&
                ryhma.osaamisalaKoodi != null &&
                !osaamisalaValittu.has(ryhma.osaamisalaKoodi);
              return (
                <Box
                  key={`${ryhma.pakollisuus}:${ryhma.osaamisalaKoodi ?? ""}:${loc(ryhma.nimi)}`}
                  sx={{ opacity: osaamisalaPois ? 0.6 : 1 }}
                >
                  <Stack direction="row" spacing={1} alignItems="baseline" flexWrap="wrap">
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {loc(ryhma.nimi)}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {osaamisalaPois
                        ? tp("wizard.osaamisalaEiValittu")
                        : tp("detail.partsSelected", { valittu, yhteensa: ryhma.osat.length })}
                    </Typography>
                  </Stack>
                  <Stack spacing={0.25} sx={{ mt: 0.5, ml: 1 }}>
                    {ryhma.osat.map((osa) => (
                      <NimiRivi
                        key={osa.koodiArvo}
                        nimi={loc(osa.nimi)}
                        kaytossa={osa.kaytossa}
                        id={osa.koodiArvo}
                      />
                    ))}
                  </Stack>
                </Box>
              );
            })}
          </Stack>

          <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 1.5 }}>
            {tp("detail.legend")}
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}

/** Pieni metakenttä: pikku-otsikko (caption) ja vapaa sisältö allekkain. */
function LabeledBox({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
        {label}
      </Typography>
      {children}
    </Box>
  );
}

function DetailField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <LabeledBox label={label}>
      <Typography
        variant="body2"
        sx={{ fontFamily: mono ? "monospace" : undefined, wordBreak: "break-word" }}
      >
        {value}
      </Typography>
    </LabeledBox>
  );
}

/** Metakenttä joka on klikattava linkki (avautuu uuteen välilehteen). */
function DetailLink({ label, href }: { label: string; href: string }) {
  return (
    <LabeledBox label={label}>
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.5,
          fontSize: "0.8125rem",
          wordBreak: "break-all",
        }}
      >
        {href}
        <OpenInNewIcon sx={{ fontSize: 14, flexShrink: 0 }} />
      </Link>
    </LabeledBox>
  );
}

/**
 * Yksi nimirivi: käytössä = normaali, piilotettu = himmennetty + yliviivattu.
 * Tunniste (`id`, esim. koodiArvo) näytetään suluissa pienemmällä fontilla.
 */
function NimiRivi({ nimi, kaytossa, id }: { nimi: string; kaytossa: boolean; id?: string }) {
  return (
    <Typography
      variant="body2"
      sx={{
        color: kaytossa ? "text.primary" : "text.disabled",
        textDecoration: kaytossa ? "none" : "line-through",
      }}
    >
      {nimi}
      {id && (
        <Typography component="span" variant="caption" sx={{ color: "text.secondary", ml: 0.75 }}>
          ({id})
        </Typography>
      )}
    </Typography>
  );
}
