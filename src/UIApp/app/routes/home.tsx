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

import { useTranslation } from "react-i18next";
import { data, href, Link, useLoaderData } from "react-router";
import OstuMainView from "~/views/ostu.main.view";
import type { Route } from "./+types/home";

export async function loader({}: Route.LoaderArgs) {
  const isDev = process.env.NODE_ENV !== "production";
  const buildInfo = isDev ? "dev build" : process.env.BUILD_TIMESTAMP || null;
  return data({ buildInfo });
}
export default function Home() {
  const { buildInfo } = useLoaderData<typeof loader>();
  return <OstuMainView buildInfo={buildInfo ?? undefined} />;
}
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const { t } = useTranslation();
  let message = "Unknown error";
  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === "string") {
    message = error;
  } else if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as any).message === "string"
  ) {
    message = (error as any).message;
  }
  return (
    <div>
      <h1>Error title</h1>
      <p>Error message:</p>
      <pre>{message}</pre>
      <Link to={href("/")}>Go to root</Link>
    </div>
  );
}
