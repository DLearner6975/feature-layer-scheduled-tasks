import type { NextRequest } from "next/server";

import { executeSyncRequest } from "@/lib/sync/http";
import { isSyncMode } from "@/lib/sync/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type SyncRouteContext = {
  params: Promise<{
    mode: string;
  }>;
};

async function resolveMode(context: SyncRouteContext) {
  const { mode } = await context.params;

  if (!isSyncMode(mode)) {
    throw new Error("Unsupported sync mode. Use full or reconcile.");
  }

  return mode;
}

export async function GET(request: NextRequest, context: SyncRouteContext) {
  try {
    const mode = await resolveMode(context);
    return executeSyncRequest(request, mode);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid sync mode.";

    return Response.json({ error: message }, { status: 404 });
  }
}

export async function POST(request: NextRequest, context: SyncRouteContext) {
  return GET(request, context);
}
