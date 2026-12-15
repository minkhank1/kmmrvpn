import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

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

    const validSecret = (
      process.env.ADMIN_SECRET ||
      (process.env.TELEGRAM_BOT_TOKEN || "").slice(0, 16)
    ).trim();

    if (!validSecret || key !== validSecret) {
      return new NextResponse("Unauthorized", {
        status: 403,
        headers: CORS_HEADERS,
      });
    }

    const snap = await adminDb.collection("servers").get();
    const rawLines = snap.docs
      .map((d) => String(d.data()?.key || "").trim())
      .filter(Boolean)
      .join("\n");

    return new NextResponse(rawLines, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Profile-Title": "K-MMR Admin All Servers",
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
