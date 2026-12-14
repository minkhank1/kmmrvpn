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
    const secret = searchParams.get("key") || "";
    const format = (searchParams.get("format") || "raw").toLowerCase();
    const category = (searchParams.get("category") || "all").toLowerCase();

    // Admin Secret စစ်ဆေးခြင်း (Vercel Env ထဲက ADMIN_SECRET သို့မဟုတ် BOT_TOKEN ၏ အစ 16 လုံး)
    const validSecret =
      process.env.ADMIN_SECRET ||
      (process.env.TELEGRAM_BOT_TOKEN || "").slice(0, 16);

    if (!validSecret || secret !== validSecret) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid Admin Key" },
        { status: 403, headers: CORS_HEADERS }
      );
    }

    const snap = await adminDb.collection("servers").get();
    let servers = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as {
        name?: string;
        category?: string;
        tier?: string;
        key?: string;
        ping?: number;
        country?: string;
        flag?: string;
      }),
    }));

    if (category === "v2ray" || category === "outline") {
      servers = servers.filter((s) => (s.category || "").toLowerCase() === category);
    }

    // JSON Format ဖြင့် လိုချင်ပါက
    if (format === "json") {
      return NextResponse.json(
        {
          total: servers.length,
          exportedAt: new Date().toISOString(),
          servers: servers.map((s) => ({
            id: s.id,
            name: s.name || "",
            category: s.category || "v2ray",
            tier: s.tier || "trial",
            country: s.country || "",
            ping: s.ping || 0,
            key: (s.key || "").trim(),
          })),
        },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // Base64 Format ဖြင့် လိုချင်ပါက (?format=base64)
    const rawLines = servers
      .map((s) => (s.key || "").trim())
      .filter(Boolean)
      .join("\n");

    if (format === "base64") {
      const encoded = Buffer.from(rawLines, "utf-8").toString("base64");
      return new NextResponse(encoded, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    // Default: Raw Text (တစ်ကြောင်းလျှင် Key တစ်ခု)
    return new NextResponse(rawLines, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Admin Export Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
