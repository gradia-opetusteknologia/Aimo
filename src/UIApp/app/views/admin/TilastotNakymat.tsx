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
 * Hallintanäkymän tilastojen esitysrakenteet (taulukot/kortit) kolmelle
 * hakutyypille. Pelkkää esitystä; data ja tila ovat reittikomponentissa.
 */

import {
  Alert,
  Box,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type {
  HaastatteluTilastoRivi,
  Kieli,
  LocalizedString,
  TilastoOsaRyhma,
  TilastoProfiili,
  TutkinnonOsaTilasto,
  TutkintoKayttajamaaraRivi,
  TutkintoYhteenveto,
} from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";

type Tr = (key: string, values?: Record<string, unknown>) => string;

/** Lokalisoi nimi valitulle kielelle; tyhjälle palautetaan annettu fallback. */
const nimiTeksti = (nimi: LocalizedString | null, lang: Kieli, fallback: string) =>
  resolveLocalizedString(nimi, lang) || fallback;

/**
 * Profiilin näyttöteksti "Nimi · ID 12", poistetulle lisäksi merkintä. Tunniste
 * näytetään aina, jotta sen voi välittää raportointirajapinnan käyttäjälle.
 */
export function profiiliTeksti(p: TilastoProfiili, lang: Kieli, tr: Tr): string {
  const tunniste = tr("profiiliId", { id: p.profiiliId });
  const nimi = resolveLocalizedString(p.nimi, lang);
  const perus = nimi ? `${nimi} · ${tunniste}` : tunniste;
  return p.poistettu ? `${perus} ${tr("poistettu")}` : perus;
}

/** Luku tai viiva, kun tieto puuttuu (`null`). */
const lukuTaiViiva = (n: number | null) => n ?? "—";

/** Pieni avain–arvo-tilastokortti. */
function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, minWidth: 160, flex: "1 1 160px" }}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {label}
      </Typography>
      <Typography variant="h4" component="p" sx={{ mt: 0.5 }}>
        {value}
      </Typography>
    </Paper>
  );
}

/** Tutkintojen käyttäjämäärät osaamisaloittain ja profiileittain. */
export function KayttajamaaratView({
  data,
  tr,
  lang,
}: {
  data: TutkintoKayttajamaaraRivi[];
  tr: Tr;
  lang: Kieli;
}) {
  if (data.length === 0) return <Alert severity="info">{tr("notFound")}</Alert>;
  const yhteensa = data.reduce((s, r) => s + r.kayttajaMaara, 0);
  return (
    <Stack spacing={2}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {tr("km.yhteensa", { count: yhteensa })}
      </Typography>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{tr("km.tutkinto")}</TableCell>
              <TableCell align="right">{tr("km.kayttajamaara")}</TableCell>
              <TableCell>{tr("km.osaamisalat")}</TableCell>
              <TableCell>{tr("km.profiilit")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((r) => (
              <TableRow key={r.tutkintoId}>
                <TableCell>
                  {nimiTeksti(r.nimi, lang, tr("tunnisteFallback", { id: r.tutkintoId }))}
                </TableCell>
                <TableCell align="right">{r.kayttajaMaara}</TableCell>
                <TableCell>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {r.osaamisalat.map((o) => (
                      <Chip
                        key={o.koodi}
                        size="small"
                        label={`${nimiTeksti(o.nimi, lang, o.koodi)}: ${o.kayttajaMaara}`}
                      />
                    ))}
                    {r.osaamisalaTuntematon > 0 && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={`${tr("km.eiOsaamisalaa")}: ${r.osaamisalaTuntematon}`}
                      />
                    )}
                    {r.osaamisalat.length === 0 && r.osaamisalaTuntematon === 0 && "—"}
                  </Stack>
                </TableCell>
                <TableCell>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {r.profiilit.map((p) => (
                      <Chip
                        key={p.profiiliId}
                        size="small"
                        label={`${profiiliTeksti(p, lang, tr)}: ${p.kayttajaMaara}`}
                      />
                    ))}
                    {r.profiiliTuntematon > 0 && r.profiilit.length > 0 && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={`${tr("km.eiProfiilia")}: ${r.profiiliTuntematon}`}
                      />
                    )}
                    {r.profiilit.length === 0 && "—"}
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}

interface OsaRyhma {
  avain: string;
  ryhma: TilastoOsaRyhma;
  osaamisalaKoodi: string | null;
  osaamisalaNimi: LocalizedString | null;
  osat: TutkinnonOsaTilasto[];
}

/**
 * Pilkkoo valmiiksi järjestetyt tutkinnon osat peräkkäisiksi väliotsikkoryhmiksi.
 * Palvelin lajittelee rivit ryhmittäin; tässä ei järjestetä uudelleen.
 */
function ryhmitteleOsat(osat: TutkinnonOsaTilasto[]): OsaRyhma[] {
  const ryhmat: OsaRyhma[] = [];
  for (const u of osat) {
    const ryhma = u.ryhma;
    const koodi = ryhma === "osaamisala_pakollinen" ? u.osaamisalaKoodi : null;
    const avain = `${ryhma}:${koodi ?? ""}`;
    const viimeisin = ryhmat[ryhmat.length - 1];
    if (viimeisin?.avain === avain) {
      viimeisin.osat.push(u);
    } else {
      ryhmat.push({
        avain,
        ryhma,
        osaamisalaKoodi: koodi,
        osaamisalaNimi: u.osaamisalaNimi,
        osat: [u],
      });
    }
  }
  return ryhmat;
}

/** Tutkinnon koostetut tilastot (yhteenveto). */
export function YhteenvetoView({
  data,
  tr,
  lang,
}: {
  data: TutkintoYhteenveto;
  tr: Tr;
  lang: Kieli;
}) {
  const k = data.kayttajaMaarat;
  const o = data.tunnistettuOsaaminen.yhteensa;
  const tunnistustapaPuuttuu = data.tunnistettuOsaaminen.tunnistustapaPuuttuu;
  const ty = data.opiskelijoidenTaustatiedot.tyokokemusVuosina;
  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h2" sx={{ mb: data.profiili ? 0.5 : 1 }}>
          {nimiTeksti(data.nimi, lang, tr("tunnisteFallback", { id: data.tutkintoId }))}
        </Typography>
        {data.profiili && (
          <Typography variant="body2" sx={{ mb: 1, color: "text.secondary" }}>
            {tr("profiiliRajaus", { profiili: profiiliTeksti(data.profiili, lang, tr) })}
          </Typography>
        )}
        {k.aloitetutHaastattelut === 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {tr("notFound")}
          </Alert>
        )}
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          <StatCard label={tr("yv.aloitetut")} value={k.aloitetutHaastattelut} />
          <StatCard label={tr("yv.valmistuneet")} value={k.valmistuneetRaportit} />
          <StatCard label={tr("yv.osaamista")} value={o.osaamista} />
          <StatCard label={tr("yv.jonkinVerran")} value={o.jonkinVerranOsaamista} />
          <StatCard label={tr("yv.eiTunnistettu")} value={o.eiTunnistettu} />
        </Stack>
      </Box>

      <Box>
        <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
          {tr("yv.kielet")}
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {Object.entries(k.kielet).map(([kieli, n]) => (
            <Chip key={kieli} label={`${kieli.toUpperCase()}: ${n}`} />
          ))}
          {Object.keys(k.kielet).length === 0 && "—"}
        </Stack>
      </Box>

      <Box>
        <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
          {tr("yv.tyokokemus")}
        </Typography>
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
          <StatCard
            label={tr("yv.keskiarvo")}
            value={ty.keskiarvo != null ? `${ty.keskiarvo} ${tr("yv.vuotta")}` : "—"}
          />
          <StatCard
            label={tr("yv.mediaani")}
            value={ty.mediaani != null ? `${ty.mediaani} ${tr("yv.vuotta")}` : "—"}
          />
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {Object.entries(ty.jakauma).map(([bucket, n]) => (
            <Chip key={bucket} variant="outlined" label={`${bucket}: ${n}`} />
          ))}
        </Stack>
      </Box>

      <Box>
        <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
          {tr("yv.tutkinnonOsat")}
        </Typography>
        {tunnistustapaPuuttuu > 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {tr("yv.tunnistustapaPuuttuu", { count: tunnistustapaPuuttuu })}
          </Alert>
        )}
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-describedby="tilasto-tunnistusperuste-selite">
            <TableHead>
              <TableRow>
                <TableCell>{tr("yv.osa")}</TableCell>
                <TableCell align="right">{tr("yv.osaamista")}</TableCell>
                <TableCell align="right">{tr("yv.jonkinVerran")}</TableCell>
                <TableCell align="right">{tr("yv.eiTunnistettu")}</TableCell>
                <TableCell align="right">{tr("yv.peruste.tyokokemus")}</TableCell>
                <TableCell align="right">{tr("yv.peruste.opinnot")}</TableCell>
                <TableCell align="right">{tr("yv.peruste.harrastukset")}</TableCell>
              </TableRow>
            </TableHead>
            {ryhmitteleOsat(data.tutkinnonOsat).map((ryhma) => (
              <TableBody key={ryhma.avain}>
                <TableRow>
                  <TableCell
                    component="th"
                    scope="rowgroup"
                    colSpan={7}
                    sx={{ fontWeight: "bold", bgcolor: "action.hover" }}
                  >
                    {ryhma.ryhma === "osaamisala_pakollinen"
                      ? tr("yv.ryhma.osaamisala_pakollinen", {
                          osaamisala: nimiTeksti(
                            ryhma.osaamisalaNimi,
                            lang,
                            ryhma.osaamisalaKoodi ?? "",
                          ),
                        })
                      : tr(`yv.ryhma.${ryhma.ryhma}`)}
                  </TableCell>
                </TableRow>
                {ryhma.osat.map((u) => (
                  <TableRow key={u.tutkinnonOsaId}>
                    <TableCell>
                      {nimiTeksti(u.nimi, lang, tr("tunnisteFallback", { id: u.tutkinnonOsaId }))}
                    </TableCell>
                    <TableCell align="right">{u.osaamista}</TableCell>
                    <TableCell align="right">{u.jonkinVerranOsaamista}</TableCell>
                    <TableCell align="right">{u.eiTunnistettu}</TableCell>
                    <TableCell align="right">
                      {lukuTaiViiva(u.tunnistettuTyokokemuksella)}
                    </TableCell>
                    <TableCell align="right">{lukuTaiViiva(u.tunnistettuOpinnoilla)}</TableCell>
                    <TableCell align="right">{lukuTaiViiva(u.tunnistettuHarrastuksilla)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            ))}
            {data.tutkinnonOsat.length === 0 && (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={7}>{tr("empty")}</TableCell>
                </TableRow>
              </TableBody>
            )}
          </Table>
        </TableContainer>
        <Typography
          id="tilasto-osat-selite"
          variant="caption"
          component="p"
          sx={{ mt: 1, color: "text.secondary" }}
        >
          {tr("yv.perusteSelite")}
        </Typography>
      </Box>
    </Stack>
  );
}

const kyllaEi = (v: boolean, tr: Tr) => (v ? tr("ha.kylla") : "—");

/** Kuten `kyllaEi`, mutta puuttuva tieto (`null`) erotetaan kielteisestä. */
const kyllaEiTaiPuuttuu = (v: boolean | null, tr: Tr) =>
  v == null ? tr("ha.eiTietoa") : kyllaEi(v, tr);

/**
 * Anonyymit haastattelukohtaiset rivit (raakadata). Profiilin nimi haetaan
 * tutkintolistan `profiilit`-kentästä; tuntemattomalle näytetään tunniste.
 */
export function HaastattelutView({
  data,
  profiilit,
  tr,
  lang,
}: {
  data: HaastatteluTilastoRivi[];
  profiilit: TilastoProfiili[];
  tr: Tr;
  lang: Kieli;
}) {
  if (data.length === 0) return <Alert severity="info">{tr("notFound")}</Alert>;
  const profiiliSarake = (id: number | null) => {
    if (id == null) return "—";
    const p = profiilit.find((x) => x.profiiliId === id);
    return p ? profiiliTeksti(p, lang, tr) : tr("profiiliId", { id });
  };
  return (
    <Stack spacing={2}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {tr("ha.rivienMaara", { count: data.length })}
      </Typography>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{tr("ha.pvm")}</TableCell>
              <TableCell>{tr("ha.kieli")}</TableCell>
              <TableCell>{tr("ha.profiili")}</TableCell>
              <TableCell>{tr("ha.osaamisala")}</TableCell>
              <TableCell align="right">{tr("ha.tyokokemus")}</TableCell>
              <TableCell align="right">{tr("yv.osaamista")}</TableCell>
              <TableCell align="right">{tr("yv.jonkinVerran")}</TableCell>
              <TableCell align="right">{tr("yv.eiTunnistettu")}</TableCell>
              <TableCell align="center">{tr("yv.peruste.tyokokemus")}</TableCell>
              <TableCell align="center">{tr("yv.peruste.opinnot")}</TableCell>
              <TableCell align="center">{tr("yv.peruste.harrastukset")}</TableCell>
              <TableCell align="center">{tr("ha.ulkomaanOpinnot")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.pvm}</TableCell>
                <TableCell>{r.kieli.toUpperCase()}</TableCell>
                <TableCell>{profiiliSarake(r.profiiliId)}</TableCell>
                <TableCell>
                  {r.osaamisalaKoodi ? nimiTeksti(r.osaamisalaNimi, lang, r.osaamisalaKoodi) : "—"}
                </TableCell>
                <TableCell align="right">{r.tyokokemusVuosia ?? "—"}</TableCell>
                <TableCell align="right">{r.osatOsaamista.length}</TableCell>
                <TableCell align="right">{r.osatJonkinVerran.length}</TableCell>
                <TableCell align="right">{r.osatEiTunnistettu.length}</TableCell>
                <TableCell align="center">
                  {kyllaEiTaiPuuttuu(r.tunnistettuTyokokemuksella, tr)}
                </TableCell>
                <TableCell align="center">
                  {kyllaEiTaiPuuttuu(r.tunnistettuOpinnoilla, tr)}
                </TableCell>
                <TableCell align="center">
                  {kyllaEiTaiPuuttuu(r.tunnistettuHarrastuksilla, tr)}
                </TableCell>
                <TableCell align="center">{kyllaEi(r.ulkomaanOpinnot, tr)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
