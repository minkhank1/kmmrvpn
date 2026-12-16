import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { applyCustomRemarkSafe } from "@/lib/serverGeoHealth";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const key = (searchParams.get("key") || "").trim();
    const format = (searchParams.get("format") || "base64").toLowerCase();

    // Accept ADMIN_SECRET, NEXT_PUBLIC_ADMIN_EXPORT_KEY, Bot Token prefix, or fallback default
    const allowedSecrets = [
      process.env.ADMIN_SECRET,
      process.env.NEXT_PUBLIC_ADMIN_EXPORT_KEY,
      process.env.NEXT_PUBLIC_ADMIN_SECRET,
      process.env.TELEGRAM_BOT_TOKEN ? process.env.TELEGRAM_BOT_TOKEN.slice(0, 16) : "",
      "kmmr-live-export",
    ]
      .map((s) => (s || "").trim())
      .filter(Boolean);

    if (!key || !allowedSecrets.includes(key)) {
      return new NextResponse("Unauthorized", {
        status: 403,
        headers: CORS_HEADERS,
      });
    }

    const snap = await adminDb.collection("servers").get();
    const rawLines = snap.docs
      .map((d) => {
        const s = d.data();
        const rawKey = String(s?.key || "").trim();
        if (!rawKey) return "";
        const label = `${s.flag || "🌐"} ${s.name || s.country} [${(s.tier || "trial").toUpperCase()}]`;
        return applyCustomRemarkSafe(rawKey, label);
      })
      .filter(Boolean)
      .join("\n");

    const responseBody =
      format === "raw" ? rawLines : Buffer.from(rawLines).toString("base64");

    return new NextResponse(responseBody, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "Profile-Title": "K-MMR Admin All Servers",
        "Profile-Update-Interval": "1",
      },
    });
  } catch (error) {
    console.error("Admin Sub Export Error:", error);
    return new NextResponse("Internal Server Error", {
      status: 500,
      headers: CORS_HEADERS,
    });
  }
}
