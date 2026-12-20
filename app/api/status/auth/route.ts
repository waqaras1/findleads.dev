import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  STATUS_COOKIE_NAME,
  STATUS_SESSION_TTL_SEC,
  checkStatusRateLimit,
  clearStatusAuthFailures,
  createStatusSessionToken,
  getClientIpFromHeaders,
  recordStatusAuthFailure,
  verifyStatusPin,
  verifyStatusSessionToken,
} from "@/lib/status/auth";

export const dynamic = "force-dynamic";

function getClientIp(request: Request): string {
  const fromHeaders = getClientIpFromHeaders(request.headers);
  if (fromHeaders && fromHeaders !== "unknown") return fromHeaders;
  return "unknown";
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(STATUS_COOKIE_NAME)?.value;
  return NextResponse.json(
    { authenticated: verifyStatusSessionToken(token) },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const limit = checkStatusRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        authenticated: false,
        error: "Too many failed attempts. Try again later.",
        retryAfterSec: limit.retryAfterSec,
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSec),
        },
      }
    );
  }

  let body: { pin?: unknown };
  try {
    body = (await request.json()) as { pin?: unknown };
  } catch {
    return NextResponse.json(
      { authenticated: false, error: "Invalid request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const pin = typeof body.pin === "string" ? body.pin : "";
  if (!verifyStatusPin(pin)) {
    const failure = recordStatusAuthFailure(ip);
    if (failure.locked) {
      return NextResponse.json(
        {
          authenticated: false,
          error: "Too many failed attempts. Try again later.",
          retryAfterSec: failure.retryAfterSec,
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(failure.retryAfterSec),
          },
        }
      );
    }
    return NextResponse.json(
      {
        authenticated: false,
        error: "Incorrect PIN.",
        attemptsRemaining: failure.remaining,
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  clearStatusAuthFailures(ip);
  const token = createStatusSessionToken();
  const response = NextResponse.json(
    { authenticated: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
  response.cookies.set(STATUS_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATUS_SESSION_TTL_SEC,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json(
    { authenticated: false },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
  response.cookies.set(STATUS_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
