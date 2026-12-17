import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

function parseShadowsocksForOutlineJson(ssUri: string) {
  try {
    const clean = ssUri.trim().split("#")[0];
    const withoutProto = clean.replace(/^ss:\/\//i, "");
    const atIdx = withoutProto.lastIndexOf("@");
    if (atIdx === -1) return null;

    const userInfoRaw = decodeURIComponent(withoutProto.slice(0, atIdx));
    const hostPortRaw = withoutProto.slice(atIdx + 1).split("?")[0].split("/")[0];
    const colonIdx = hostPortRaw.lastIndexOf(":");
    if (colonIdx === -1) return null;

    const server = hostPortRaw.slice(0, colonIdx).replace(/^\[|\]$/g, "");
    const server_port = Number(hostPortRaw.slice(colonIdx + 1));

    let decodedUser = userInfoRaw;
    if (!userInfoRaw.includes(":")) {
      // Base64 URL-safe char များကို standard Base64 ပြန်ပြောင်းခြင်း
      const normalized = userInfoRaw.replace(/-/g, "+").replace(/_/g, "/");
      decodedUser = Buffer.from(normalized, "base64").toString("utf-8");
    }
    const methodSep = decodedUser.indexOf(":");
    if (methodSep === -1) return null;

    const method = decodedUser.slice(0, methodSep).trim();
    const password = decodedUser.slice(methodSep + 1).trim();

    if (!server || !server_port || !method || !password) return null;

    return {
      server,
      server_port,
      password,
      method,
    };
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const noCacheHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
  };

  try {
    const userSnap = await adminDb
      .collection("users")
      .where("accessKeyToken", "==", token)
      .limit(1)
      .get();

    if (userSnap.empty) {
      return NextResponse.json(
        {
          error: {
            message: "⛔ Invalid Key — Key အသစ်ပြန်ထုတ်ပြီး ထည့်သွင်းပါ (K-MMR VPN)",
          },
        },
        { status: 200, headers: noCacheHeaders }
      );
    }

    const user = userSnap.docs[0].data();
    const isExpired = (Number(user.expireAt) || 0) < Date.now() || !user.isActive;

    if (isExpired) {
      return NextResponse.json(
        {
          error: {
            message: "⛔ သက်တမ်းကုန်ဆုံးပါသည် — K-MMR VPN Mini App တွင် သက်တမ်းပြန်တိုးပါ။",
          },
        },
        { status: 200, headers: noCacheHeaders }
      );
    }

    const srvSnap = await adminDb
      .collection("servers")
      .where("category", "==", "outline")
      .get();

    const allowedServers = srvSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((s) => user.isPremium || s.tier === "trial");

    if (allowedServers.length === 0) {
      return NextResponse.json(
        { error: { message: "လက်ရှိ Outline Server မရှိသေးပါ။" } },
        { status: 200, headers: noCacheHeaders }
      );
    }

    const chosen =
      allowedServers.find((s) => s.id === user.selectedOutlineServerId) ||
      allowedServers[0];

    const outlineConfig = parseShadowsocksForOutlineJson(chosen.key);

    if (!outlineConfig) {
      return NextResponse.json(
        { error: { message: "Server Key Format မှားယွင်းနေပါသည်။" } },
        { status: 200, headers: noCacheHeaders }
      );
    }

    return NextResponse.json(outlineConfig, { status: 200, headers: noCacheHeaders });
  } catch (e) {
    console.error("Outline Sub Error:", e);
    return NextResponse.json(
      { error: { message: "Server ချိတ်ဆက်မှု အခက်အခဲရှိနေပါသည်။" } },
      { status: 500, headers: noCacheHeaders }
    );
  }
}
