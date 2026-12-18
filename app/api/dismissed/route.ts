import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  dismissLeadUrlForUser,
  getDismissedUrlsForUser,
  undismissLeadUrlForUser,
} from "@/lib/radar/dismissed";

export const dynamic = "force-dynamic";

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET() {
  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Please sign in to view dismissed leads." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const urls = await getDismissedUrlsForUser(userCtx.user.id);
  return NextResponse.json(
    { urls: Array.from(urls) },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Please sign in to dismiss leads." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: { url?: unknown; host?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl || !isValidHttpUrl(rawUrl)) {
    return NextResponse.json(
      { error: "Provide a valid thread URL to dismiss." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const host =
    typeof body.host === "string" && body.host.trim()
      ? body.host.trim().slice(0, 120)
      : null;

  const normalizedUrl = await dismissLeadUrlForUser(
    userCtx.user.id,
    rawUrl,
    host
  );

  return NextResponse.json(
    { dismissed: true, normalizedUrl },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(request: NextRequest) {
  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Please sign in to restore dismissed leads." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawUrl = request.nextUrl.searchParams.get("url")?.trim() ?? "";
  if (!rawUrl) {
    try {
      const body = (await request.json()) as { url?: unknown };
      if (typeof body.url === "string") {
        rawUrl = body.url.trim();
      }
    } catch {
      // Ignore empty/non-JSON DELETE body
    }
  }
  if (!rawUrl || !isValidHttpUrl(rawUrl)) {
    return NextResponse.json(
      { error: "Provide a valid thread URL to restore." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const normalizedUrl = await undismissLeadUrlForUser(userCtx.user.id, rawUrl);

  return NextResponse.json(
    { restored: true, normalizedUrl },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
