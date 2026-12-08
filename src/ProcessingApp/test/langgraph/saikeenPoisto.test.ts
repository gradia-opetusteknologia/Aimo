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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { poistaSaie } from "../../app/langgraph/saikeenPoisto";

const { deleteThread } = vi.hoisted(() => ({ deleteThread: vi.fn(async (_id: string) => {}) }));
vi.mock("../../app/langgraph/checkpointer", () => ({
  initCheckpointer: async () => ({ deleteThread }),
  forceRefreshCheckpointer: async () => {},
}));

beforeEach(() => {
  deleteThread.mockReset();
});

describe("poistaSaie", () => {
  it("poistaa säikeen välitilan checkpointerista", async () => {
    await poistaSaie("t-1");
    expect(deleteThread).toHaveBeenCalledExactlyOnceWith("t-1");
  });

  it("tyhjä tunniste ei kutsu checkpointeria", async () => {
    for (const id of [null, undefined, "", "   "]) await poistaSaie(id);
    expect(deleteThread).not.toHaveBeenCalled();
  });

  it("poiston virhe ei kaada kutsujaa", async () => {
    deleteThread.mockRejectedValueOnce(new Error("yhteys katkesi"));
    await expect(poistaSaie("t-virhe")).resolves.toBeUndefined();
  });
});
