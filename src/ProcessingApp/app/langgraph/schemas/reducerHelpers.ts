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

import { Annotation } from "@langchain/langgraph";

export type Reducer<T> = (left: T, right: T) => T;

export const replaceReducer =
  <T>(): Reducer<T> =>
  (_left, right) =>
    right;

export const appendReducer =
  <T>(): Reducer<T[]> =>
  (left, right) => [...left, ...right];

export const uniqueAppendReducer =
  <T>(keyFn: (item: T) => string): Reducer<T[]> =>
  (left, right) => {
    const seen = new Set<string>();
    const pickUnique = (arr: T[]) =>
      arr.filter((item) => {
        const key = keyFn(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    return pickUnique(left).concat(pickUnique(right));
  };

export const mergeShallowReducer =
  <T extends Record<string, unknown>>(): Reducer<T> =>
  (left, right) => ({ ...left, ...right });

export const annotReplaceWith = <T>(defaultValue: () => T) =>
  Annotation<T>({ reducer: replaceReducer<T>(), default: defaultValue });

export const annotAppendWithDefault = <T>(defaultValue: () => T[]) =>
  Annotation<T[]>({ reducer: appendReducer<T>(), default: defaultValue });

export const annotUniqueAppendWithDefault = <T>(
  keyFn: (item: T) => string,
  defaultValue: () => T[],
) => Annotation<T[]>({ reducer: uniqueAppendReducer<T>(keyFn), default: defaultValue });

export const annotMergeShallowWithDefault = <T extends Record<string, unknown>>(
  defaultValue: () => T,
) => Annotation<T>({ reducer: mergeShallowReducer<T>(), default: defaultValue });
