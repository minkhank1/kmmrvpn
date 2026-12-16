import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { checkKeysBatchRealDelay } from "@/lib/serverGeoHealth";

function parseShadowsocksForOutlineJson(ssUri: string, customName: string) {
  try {
    const clean = ssUri.trim().split("#")[0];
    const withoutProto = clean.replace(/^ss:\/\//i, "");
    const atIdx = withoutProto.lastIndexOf("@");
    if (atIdx === -1) return null;

    const userInfoRaw = withoutProto.slice(0, atIdx);
    const hostPortRaw = withoutProto.slice(atIdx + 1).split("?")[0].split("/")[0];
    const colonIdx = hostPortRaw.lastIndexOf(":");
    if (colonIdx === -1) return null;

    const server = hostPortRaw.slice(0, colonIdx).replace(/^\[|\]$/g, "");
    const server_port = Number(hostPortRaw.slice(colonIdx + 1));

    let decodedUser = userInfoRaw;
    if (!userInfoRaw.includes(":")) {
      decodedUser = Buffer.from(userInfoRaw, "base64").toString("utf-8");
    }
    const methodSep = decodedUser.indexOf(":");
    if (methodSep === -1) return null;

    const method = decodedUser.slice(0, methodSep);
    const password = decodedUser.slice(methodSep + 1);

    return {
      server,
      server_port,
      password,
      method,
      prefix: "",
      name: customName,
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

    const userDoc = userSnap.docs[0];
    const user = userDoc.data();
    const isExpired = (Number(user.expireAt) || 0) < Date.now() || !user.isActive;

    // 1. Expired Fake Key / Message for Outline Client
    if (isExpired) {
      return NextResponse.json(
        {
          server: "127.0.0.1",
          server_port: 443,
          password: "expired-kmmr-vpn",
          method: "chacha20-ietf-poly1305",
          name: "⛔ သက်တမ်းကုန်ဆုံးပါသည် (K-MMR VPN)",
          error: {
            message: "⛔ သက်တမ်းကုန်ဆုံးပါသည် — Telegram Mini App တွင် သက်တမ်းပြန်တိုးပါ။",
          },
        },
        { status: 200, headers: noCacheHeaders }
      );
    }

    // 2. Fetch Outline Servers allowed for this user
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

    let chosen =
      allowedServers.find((s) => s.id === user.selectedOutlineServerId) ||
      allowedServers[0];

    // 3. Auto-Switch & Delete Dead Server if enabled (default: true)
    const autoSwitchEnabled = user.autoSwitch !== false;
    if (autoSwitchEnabled && chosen) {
      const [firstCheck] = await checkKeysBatchRealDelay([chosen.key]);
      if (!firstCheck || !firstCheck.alive) {
        const failedCountry = chosen.country;
        const failedId = chosen.id;

        // Delete dead server from Firestore
        await adminDb.collection("servers").doc(failedId).delete().catch(() => {});

        const remaining = allowedServers.filter((s) => s.id !== failedId);
        // Priority 1: Same country servers first, Priority 2: Other countries
        const sameCountry = remaining.filter((s) => s.country === failedCountry);
        const otherCountry = remaining.filter((s) => s.country !== failedCountry);
        const orderedCandidates = [...sameCountry, ...otherCountry];

        if (orderedCandidates.length > 0) {
          const checks = await checkKeysBatchRealDelay(
            orderedCandidates.map((c) => c.key)
          );
          let replacement = null;
          for (let i = 0; i < orderedCandidates.length; i++) {
            if (checks[i]?.alive) {
              replacement = orderedCandidates[i];
              break;
            } else {
              // Also clean up dead candidate
              await adminDb
                .collection("servers")
                .doc(orderedCandidates[i].id)
                .delete()
                .catch(() => {});
            }
          }

          if (replacement) {
            chosen = replacement;
            await userDoc.ref.update({ selectedOutlineServerId: replacement.id });
          }
        }
      }
    }

    const outlineConfig = parseShadowsocksForOutlineJson(
      chosen.key,
      `${chosen.flag || "🌐"} ${chosen.name} (K-MMR VPN)`
    );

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
