import { NextResponse } from "next/server";
import { mapSavedLeadRow } from "@/app/api/pipeline/route";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { isValidPipelineStatus } from "@/lib/radar/billing";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const userCtx = await getCurrentUserContext();

  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!userCtx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to update pipeline leads.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: {
    status?: unknown;
    lastReplyDraft?: unknown;
    notes?: unknown;
    mentionedProduct?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body.status !== undefined) {
    if (!isValidPipelineStatus(body.status)) {
      return NextResponse.json(
        { error: "Invalid pipeline status." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    updates.status = body.status;
  }

  if (body.lastReplyDraft !== undefined) {
    updates.last_reply_draft =
      typeof body.lastReplyDraft === "string" ? body.lastReplyDraft : null;
  }

  if (body.notes !== undefined) {
    if (body.notes === null) {
      updates.notes = null;
    } else if (typeof body.notes === "string") {
      updates.notes = body.notes.trim().slice(0, 600) || null;
    } else {
      return NextResponse.json(
        { error: "notes must be a string or null." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  if (typeof body.mentionedProduct === "boolean") {
    updates.mentioned_product = body.mentionedProduct;
  }

  const client =
    createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!client) {
    return NextResponse.json(
      { error: "Supabase is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  let { data, error } = await client
    .from("saved_leads")
    .update(updates)
    .eq("id", id)
    .eq("user_id", userCtx.user.id)
    .select("*")
    .maybeSingle();

  if (
    error &&
    typeof updates.mentioned_product === "boolean" &&
    error.message.includes("mentioned_product")
  ) {
    const fallbackUpdates = { ...updates };
    delete fallbackUpdates.mentioned_product;
    const retryRes = await client
      .from("saved_leads")
      .update(fallbackUpdates)
      .eq("id", id)
      .eq("user_id", userCtx.user.id)
      .select("*")
      .maybeSingle();
    data = retryRes.data;
    error = retryRes.error;
  }

  if (error) {
    return NextResponse.json(
      { error: "Unable to update saved lead." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Saved lead not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { lead: mapSavedLeadRow(data as Parameters<typeof mapSavedLeadRow>[0]) },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const userCtx = await getCurrentUserContext();

  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const client =
    createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!client) {
    return NextResponse.json(
      { error: "Supabase is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data, error } = await client
    .from("saved_leads")
    .delete()
    .eq("id", id)
    .eq("user_id", userCtx.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Unable to remove saved lead." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Saved lead not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { deleted: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
