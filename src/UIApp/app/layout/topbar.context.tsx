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

import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

type TopBarContextValue = {
  title: ReactNode;
  actions: ReactNode;
  setTitle: (title: ReactNode) => void;
  setActions: (actions: ReactNode) => void;
};
const TopBarContext = createContext<TopBarContextValue | undefined>(undefined);
export function TopBarProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<ReactNode>(null);
  const [actions, setActions] = useState<ReactNode>(null);
  const value = useMemo(() => ({ title, actions, setTitle, setActions }), [title, actions]);
  return <TopBarContext.Provider value={value}>{children}</TopBarContext.Provider>;
}
export function useTopBar() {
  const ctx = useContext(TopBarContext);
  if (!ctx) throw new Error("useTopBar must be used within TopBarProvider");
  return ctx;
}
