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

import { useMemo } from "react";
import { useLocation } from "react-router";

export interface FeatureFlags {
  showStudentProfiles: boolean;
  showReplySuggestions: boolean;
  showAnswerAnalysis: boolean;
  allowRegenerateReport: boolean;
  showRelatedLabel: boolean;
}
function parseBooleanEnv(value: unknown): boolean {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return v === "true";
}
function getEnvDefaults(): FeatureFlags {
  const injected: Partial<FeatureFlags> =
    (typeof window !== "undefined" && (window as any).__OSTU_FEATURE_FLAGS__) || {};
  const fallback: FeatureFlags = {
    showStudentProfiles: parseBooleanEnv((import.meta as any)?.env?.VITE_SHOW_STUDENT_PROFILES),
    showReplySuggestions: parseBooleanEnv((import.meta as any)?.env?.VITE_SHOW_REPLY_SUGGESTIONS),
    showAnswerAnalysis: parseBooleanEnv((import.meta as any)?.env?.VITE_SHOW_ANSWER_ANALYSIS),
    allowRegenerateReport: parseBooleanEnv((import.meta as any)?.env?.VITE_ALLOW_REGENERATE_REPORT),
    showRelatedLabel: parseBooleanEnv((import.meta as any)?.env?.VITE_SHOW_RELATED_LABEL),
  };
  return {
    showStudentProfiles: injected.showStudentProfiles ?? fallback.showStudentProfiles,
    showReplySuggestions: injected.showReplySuggestions ?? fallback.showReplySuggestions,
    showAnswerAnalysis: injected.showAnswerAnalysis ?? fallback.showAnswerAnalysis,
    allowRegenerateReport: injected.allowRegenerateReport ?? fallback.allowRegenerateReport,
    showRelatedLabel: injected.showRelatedLabel ?? fallback.showRelatedLabel,
  };
}
function readQueryExtra(searchOverride?: string): Partial<FeatureFlags> {
  if (typeof searchOverride !== "string" && typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(
      typeof searchOverride === "string" ? searchOverride : window.location.search,
    );
    if (params.has("noextra")) {
      return {
        showStudentProfiles: false,
        showReplySuggestions: false,
        showAnswerAnalysis: false,
        allowRegenerateReport: false,
        showRelatedLabel: false,
      };
    }
    if (params.has("extra")) {
      return {
        showStudentProfiles: true,
        showReplySuggestions: true,
        showAnswerAnalysis: true,
        allowRegenerateReport: true,
        showRelatedLabel: true,
      };
    }
    return {};
  } catch {
    return {};
  }
}
export function useFeatureFlags(): FeatureFlags {
  const location = useLocation();
  return useMemo(() => {
    const envDefaults = getEnvDefaults();
    const extra = readQueryExtra(location?.search);
    return {
      showStudentProfiles: extra.showStudentProfiles ?? envDefaults.showStudentProfiles,
      showReplySuggestions: extra.showReplySuggestions ?? envDefaults.showReplySuggestions,
      showAnswerAnalysis: extra.showAnswerAnalysis ?? envDefaults.showAnswerAnalysis,
      allowRegenerateReport: extra.allowRegenerateReport ?? envDefaults.allowRegenerateReport,
      showRelatedLabel: extra.showRelatedLabel ?? envDefaults.showRelatedLabel,
    };
  }, [location?.search]);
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
  };
}
