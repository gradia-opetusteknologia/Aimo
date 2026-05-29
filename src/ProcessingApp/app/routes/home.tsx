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

import { database } from "~/database/context";
import * as schema from "~/database/schema";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [{ title: "OSTU MVP" }, { name: "description", content: "Welcome to the OSTU MVP app." }];
}

export async function action({ request }: Route.ActionArgs) {}

export async function loader({ context, request }: Route.LoaderArgs) {}

export default function Home({ actionData, loaderData }: Route.ComponentProps) {
  return (
    <div className="container mx-auto p-4">
      <h1 className="text-2xl font-bold mb-4">PROCESSING APP</h1>
    </div>
  );
}
