import type { NextRequest } from "next/server";

import { getCronSecret } from "@/lib/env";

import { SyncAlreadyRunningError } from "./errors";
import { runSyncJob } from "./run-sync";
import { isSyncMode, type SyncMode } from "./types";

function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get("authorization");
  return authHeader === `Bearer ${getCronSecret()}`;
}

function resolveTriggeredBy(request: NextRequest): string {
  const userAgent = request.headers.get("user-agent");

  if (userAgent?.toLowerCase().includes("vercel")) {
    return "vercel-cron";
  }

  return request.method === "POST" ? "manual" : "scheduler";
}

export async function executeSyncRequest(
  request: NextRequest,
  mode: SyncMode,
) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runSyncJob(mode, resolveTriggeredBy(request));
    return Response.json(summary, { status: 200 });
  } catch (error) {
    if (error instanceof SyncAlreadyRunningError) {
      return Response.json({ error: error.message }, { status: 409 });
    }

    const message =
      error instanceof Error ? error.message : "Unexpected sync failure.";

    return Response.json({ error: message }, { status: 500 });
  }
}

export async function parseRequestedMode(
  request: NextRequest,
): Promise<SyncMode> {
  const rawBody = await request.text();
  const body = rawBody ? ((JSON.parse(rawBody) as { mode?: string }) ?? null) : null;
  const requestedMode = body?.mode ?? "incremental";

  if (!isSyncMode(requestedMode)) {
    throw new Error(
      "Mode must be incremental, reconcile, or full.",
    );
  }

  return requestedMode;
}
