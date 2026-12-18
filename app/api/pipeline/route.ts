import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { isValidPipelineStatus } from "@/lib/radar/billing";
import {
  type IntentType,
  isPlatform,
  type Platform,
  type PipelineStatus,
  type SavedLead,
} from "@/lib/radar/types";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface SavedLeadRow {
  id: string;
  scan_id: string | null;
  lead_id: string;
  platform: Platform;
  community: string;
  title: string;
  snippet: string | null;
  url: string;
  score: number | string;
  intent_type: IntentType;
  status: PipelineStatus;
  last_reply_draft: string | null;
  notes?: string | null;
  mentioned_product?: boolean;
  contact_email?: string | null;
  research_dossier_id?: string | null;
  created_at: string;
  updated_at: string;
}

export function mapSavedLeadRow(row: SavedLeadRow): SavedLead {
  return {
    id: row.id,
    scanId: row.scan_id,
    leadId: row.lead_id,
    platform: row.platform,
    community: row.community,
    title: row.title,
    snippet: row.snippet,
    url: row.url,
    score: Number(row.score),
    intentType: row.intent_type,
    status: row.status,
    lastReplyDraft: row.last_reply_draft,
    notes: row.notes ?? null,
    mentionedProduct: row.mentioned_product !== false,
    contactEmail: row.contact_email ?? null,
    researchDossierId: row.research_dossier_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isValidPlatform(value: unknown): value is Platform {
  return isPlatform(value);
}

export async function GET() {
  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Sign in required to access saved pipeline." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const client =
    createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!client) {
    return NextResponse.json(
      { leads: [], isPro: userCtx.isPro },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data, error } = await client
    .from("saved_leads")
    .select("*")
    .eq("user_id", userCtx.user.id)
    .order("updated_at", { ascending: false });

  if (error || !data) {
    return NextResponse.json(
      { error: "Unable to load saved pipeline." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const leads = (data as unknown as SavedLeadRow[]).map(mapSavedLeadRow);
  return NextResponse.json(
    { leads, isPro: userCtx.isPro },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Sign in required to save leads." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!userCtx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to save leads to your pipeline.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const leadId = typeof body.leadId === "string" ? body.leadId.trim() : "";
  const community =
    typeof body.community === "string" ? body.community.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const url = typeof body.url === "string" ? body.url.trim() : "";
  const intentType =
    typeof body.intentType === "string" ? body.intentType.trim() : "";
  const score = Number(body.score);

  if (
    !leadId ||
    !isValidPlatform(body.platform) ||
    !community ||
    !title ||
    !url ||
    !intentType ||
    !Number.isFinite(score)
  ) {
    return NextResponse.json(
      { error: "Missing required lead fields." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const status: PipelineStatus =
    body.status === undefined
      ? "new"
      : isValidPipelineStatus(body.status)
        ? body.status
        : "new";

  if (body.status !== undefined && !isValidPipelineStatus(body.status)) {
    return NextResponse.json(
      { error: "Invalid pipeline status." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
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

  const nowIso = new Date().toISOString();
  const notesValue =
    typeof body.notes === "string"
      ? body.notes.trim().slice(0, 600) || null
      : undefined;

  const upsertPayload: Record<string, unknown> = {
    user_id: userCtx.user.id,
    scan_id: typeof body.scanId === "string" ? body.scanId : null,
    lead_id: leadId,
    platform: body.platform,
    community,
    title,
    snippet: typeof body.snippet === "string" ? body.snippet : null,
    url,
    score: Math.round(score * 10) / 10,
    intent_type: intentType,
    status,
    last_reply_draft:
      typeof body.lastReplyDraft === "string" ? body.lastReplyDraft : null,
    updated_at: nowIso,
  };
  if (notesValue !== undefined) {
    upsertPayload.notes = notesValue;
  }
  if (typeof body.mentionedProduct === "boolean") {
    upsertPayload.mentioned_product = body.mentionedProduct;
  }
  if (typeof body.contactEmail === "string" && body.contactEmail.trim()) {
    upsertPayload.contact_email = body.contactEmail.trim().slice(0, 120);
  }
  if (
    typeof body.researchDossierId === "string" &&
    /^[0-9a-f-]{36}$/i.test(body.researchDossierId.trim())
  ) {
    upsertPayload.research_dossier_id = body.researchDossierId.trim();
  }

  let { data, error } = await client
    .from("saved_leads")
    .upsert(upsertPayload, { onConflict: "user_id,url" })
    .select("*")
    .single();

  if (
    error &&
    (error.message.includes("mentioned_product") ||
      error.message.includes("contact_email") ||
      error.message.includes("research_dossier_id"))
  ) {
    const fallbackPayload = { ...upsertPayload };
    delete fallbackPayload.mentioned_product;
    delete fallbackPayload.contact_email;
    delete fallbackPayload.research_dossier_id;
    const retryRes = await client
      .from("saved_leads")
      .upsert(fallbackPayload, { onConflict: "user_id,url" })
      .select("*")
      .single();
    data = retryRes.data;
    error = retryRes.error;
  }

  if (error || !data) {
    return NextResponse.json(
      { error: "Unable to save lead to pipeline." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { lead: mapSavedLeadRow(data as unknown as SavedLeadRow) },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
