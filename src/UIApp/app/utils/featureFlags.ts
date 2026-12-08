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

import { useLocation } from "@tanstack/react-router";
import { useMemo } from "react";

export interface FeatureFlags {
  showStudentProfiles: boolean;
  showReplySuggestions: boolean;
  showAnswerAnalysis: boolean;
  allowRegenerateReport: boolean;
  showRelatedLabel: boolean;
  // Dev-only: näyttää Opintopolku-haussa pikavalinnat valmiille
  // testiprofiileille (samat synteettiset fikstuurit kuin yksikkötesteissä).
  showOpintopolkuFixtures: boolean;
  // Näyttää tutkinnonvalintalistassa kehittäjän apuvälineet: "Lataa uudelleen"
  // sekä valitun tutkinnon ePerusteet-/TOTSU-linkit. Opiskelijalle piilossa.
  showTutkinnotTools: boolean;
  // Näyttää pääkäyttäjän tutkinnon päivitys-diff-dialogissa
  // skenaariovalitsimen, jolla palvelimen diff-viestejä voi simuloida (kaikki
  // diff- ja virhetapaukset ilman oikeaa ePerusteet-hakua).
  showTutkinnotDiffFixtures: boolean;
}
function envToBool(value: unknown): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === "true";
}
/**
 * Ympäristön mukaiset oletukset apuvälinelipuille. Liput ovat AJONAIKAISIA, joten
 * sama image toimii kaikissa ympäristöissä:
 *  - Palvelimella (SSR) luetaan suoraan `process.env.HELPER_*`:stä (Bun lataa
 *    `.env`:n automaattisesti; tuotannossa Container App -ympäristömuuttujat).
 *  - Selaimessa luetaan palvelimen injektoima `window.__OSTU_FEATURE_FLAGS__`
 *    (ks. `__root.tsx`), joka on peräisin samoista env-muuttujista → SSR ja
 *    client tuottavat saman tuloksen (ei hydraatio-eroa).
 * Määrittelemätön muuttuja tarkoittaa aina `false`.
 */
function getEnvDefaults(): FeatureFlags {
  if (typeof window === "undefined") {
    const e = (typeof process !== "undefined" ? process.env : {}) as Record<
      string,
      string | undefined
    >;
    return {
      showStudentProfiles: envToBool(e.HELPER_SHOW_STUDENT_PROFILES),
      showReplySuggestions: envToBool(e.HELPER_SHOW_REPLY_SUGGESTIONS),
      showAnswerAnalysis: envToBool(e.HELPER_SHOW_ANSWER_ANALYSIS),
      allowRegenerateReport: envToBool(e.HELPER_ALLOW_REGENERATE_REPORT),
      showRelatedLabel: envToBool(e.HELPER_SHOW_RELATED_LABEL),
      showOpintopolkuFixtures: envToBool(e.HELPER_SHOW_OPINTOPOLKU_FIXTURES),
      showTutkinnotTools: envToBool(e.HELPER_SHOW_TUTKINNOT_TOOLS),
      showTutkinnotDiffFixtures: envToBool(e.HELPER_SHOW_TUTKINNOT_DIFF_FIXTURES),
    };
  }
  const injectedWindow = window as unknown as {
    __OSTU_FEATURE_FLAGS__?: Partial<FeatureFlags>;
  };
  const injected: Partial<FeatureFlags> = injectedWindow.__OSTU_FEATURE_FLAGS__ ?? {};
  return {
    showStudentProfiles: injected.showStudentProfiles ?? false,
    showReplySuggestions: injected.showReplySuggestions ?? false,
    showAnswerAnalysis: injected.showAnswerAnalysis ?? false,
    allowRegenerateReport: injected.allowRegenerateReport ?? false,
    showRelatedLabel: injected.showRelatedLabel ?? false,
    showOpintopolkuFixtures: injected.showOpintopolkuFixtures ?? false,
    showTutkinnotTools: injected.showTutkinnotTools ?? false,
    showTutkinnotDiffFixtures: injected.showTutkinnotDiffFixtures ?? false,
  };
}
/**
 * Ajonaikainen URL-override: `?helpers=on` pakottaa kaikki apuvälineliput päälle
 * ja `?helpers=off` pois (sekä SSR:ssä että clientissä). Ilman parametria
 * käytetään ympäristön oletuksia.
 */
function readQueryExtra(searchOverride?: string): Partial<FeatureFlags> {
  if (typeof searchOverride !== "string" && typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(
      typeof searchOverride === "string" ? searchOverride : window.location.search,
    );
    const helpers = params.get("helpers")?.trim().toLowerCase();
    if (helpers === "off") {
      return {
        showStudentProfiles: false,
        showReplySuggestions: false,
        showAnswerAnalysis: false,
        allowRegenerateReport: false,
        showRelatedLabel: false,
        showOpintopolkuFixtures: false,
        showTutkinnotTools: false,
        showTutkinnotDiffFixtures: false,
      };
    }
    if (helpers === "on") {
      return {
        showStudentProfiles: true,
        showReplySuggestions: true,
        showAnswerAnalysis: true,
        allowRegenerateReport: true,
        showRelatedLabel: true,
        showOpintopolkuFixtures: true,
        showTutkinnotTools: true,
        showTutkinnotDiffFixtures: true,
      };
    }
    return {};
  } catch {
    return {};
  }
}
export function useFeatureFlags(): FeatureFlags {
  // TanStackin `ParsedLocation.searchStr` on raaka query-merkkijono (esim.
  // "?helpers=on"), jonka `readQueryExtra` osaa jäsentää URLSearchParamsilla.
  const searchStr = useLocation({ select: (l) => l.searchStr });
  return useMemo(() => {
    const envDefaults = getEnvDefaults();
    const extra = readQueryExtra(searchStr);
    return {
      showStudentProfiles: extra.showStudentProfiles ?? envDefaults.showStudentProfiles,
      showReplySuggestions: extra.showReplySuggestions ?? envDefaults.showReplySuggestions,
      showAnswerAnalysis: extra.showAnswerAnalysis ?? envDefaults.showAnswerAnalysis,
      allowRegenerateReport: extra.allowRegenerateReport ?? envDefaults.allowRegenerateReport,
      showRelatedLabel: extra.showRelatedLabel ?? envDefaults.showRelatedLabel,
      showOpintopolkuFixtures: extra.showOpintopolkuFixtures ?? envDefaults.showOpintopolkuFixtures,
      showTutkinnotTools: extra.showTutkinnotTools ?? envDefaults.showTutkinnotTools,
      showTutkinnotDiffFixtures:
        extra.showTutkinnotDiffFixtures ?? envDefaults.showTutkinnotDiffFixtures,
    };
  }, [searchStr]);
}
export function featureFlagsSnapshot(): FeatureFlags {
  const envDefaults = getEnvDefaults();
  const extra = readQueryExtra();
  return {
    showStudentProfiles: extra.showStudentProfiles ?? envDefaults.showStudentProfiles,
    showReplySuggestions: extra.showReplySuggestions ?? envDefaults.showReplySuggestions,
    showAnswerAnalysis: extra.showAnswerAnalysis ?? envDefaults.showAnswerAnalysis,
    allowRegenerateReport: extra.allowRegenerateReport ?? envDefaults.allowRegenerateReport,
    showRelatedLabel: extra.showRelatedLabel ?? envDefaults.showRelatedLabel,
    showOpintopolkuFixtures: extra.showOpintopolkuFixtures ?? envDefaults.showOpintopolkuFixtures,
    showTutkinnotTools: extra.showTutkinnotTools ?? envDefaults.showTutkinnotTools,
    showTutkinnotDiffFixtures:
      extra.showTutkinnotDiffFixtures ?? envDefaults.showTutkinnotDiffFixtures,
  };
}
