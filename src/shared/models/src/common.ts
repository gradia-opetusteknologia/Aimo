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

import { z } from "zod";

export const ErrorResponse = z.object({
  error: z.string(),
  field: z.string().optional(),
  lang: z.string().optional(),
  available: z.array(z.string()).optional(),
  allowed_ids: z.array(z.number()).optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
export const SuccessResponse = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    data: dataSchema,
    success: z.literal(true),
  });
export const Pagination = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(100),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type Pagination = z.infer<typeof Pagination>;
export const PaginatedResponse = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    data: z.array(dataSchema),
    pagination: Pagination,
  });
export const ApiStatus = z.enum(["success", "error", "pending"]);
export type ApiStatus = z.infer<typeof ApiStatus>;
export const Timestamp = z.object({
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime().optional(),
});
export type Timestamp = z.infer<typeof Timestamp>;
