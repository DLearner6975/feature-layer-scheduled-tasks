import type { NextRequest } from "next/server";

import { executeSyncRequest, parseRequestedMode } from "@/lib/sync/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    const mode = await parseRequestedMode(request);
    return executeSyncRequest(request, mode);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid sync request.";

    return Response.json({ error: message }, { status: 400 });
  }
}
