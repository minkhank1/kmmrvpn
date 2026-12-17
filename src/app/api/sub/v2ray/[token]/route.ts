import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { checkKeysBatchRealDelay, applyCustomRemarkSafe } from "@/lib/serverGeoHealth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const noCacheHeaders = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
    "Profile-Update-Interval": "1",
  };

  try {
    const userSnap = await adminDb
      .collection("users")
      .where("accessKeyToken", "==", token)
      .limit(1)
      .get();

    if (userSnap.empty) {
      const invalidFake = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443?security=none&type=tcp#${encodeURIComponent(
        "⛔ Key ပျက်ပြယ်သွားပါပြီ - Key အသစ်ပြန်ထုတ်ပါ"
      )}`;
      return new NextResponse(Buffer.from(invalidFake).toString("base64"), {
        status: 200,
        headers: noCacheHeaders,
      });
    }

    const userDoc = userSnap.docs[0];
    const user = userDoc.data();
    const isExpired = (Number(user.expireAt) || 0) < Date.now() || !user.isActive;

    // 1. Expired Fake Key for V2Ray Client
    if (isExpired) {
      const expiredFake = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443?security=none&type=tcp#${encodeURIComponent(
        "⛔ သက်တမ်းကုန်ဆုံးပါသည် (K-MMR VPN)"
      )}`;
      return new NextResponse(Buffer.from(expiredFake).toString("base64"), {
        status: 200,
        headers: noCacheHeaders,
      });
    }

    // 2. Fetch V2Ray Servers allowed for this user
    const srvSnap = await adminDb
      .collection("servers")
      .where("category", "==", "v2ray")
      .get();

    const allowedServers = srvSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((s) => user.isPremium || s.tier === "trial");

    if (allowedServers.length === 0) {
      const emptyFake = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443?security=none&type=tcp#${encodeURIComponent(
        "⚠️ လက်ရှိ V2Ray Server မရှိသေးပါ"
      )}`;
      return new NextResponse(Buffer.from(emptyFake).toString("base64"), {
        status: 200,
        headers: noCacheHeaders,
      });
    }

    // Only pick the SINGLE selected server (not all servers)
    let chosen =
      allowedServers.find((s) => s.id === user.selectedV2rayServerId) ||
      allowedServers[0];

    // 3. Auto-Switch & Delete Dead Server if enabled
    const autoSwitchEnabled = user.autoSwitch !== false;
    if (autoSwitchEnabled && chosen) {
      const [firstCheck] = await checkKeysBatchRealDelay([chosen.key]);
      if (!firstCheck || !firstCheck.alive) {
        const failedCountry = chosen.country;
        const failedId = chosen.id;

        // Delete dead server from Firestore
        await adminDb.collection("servers").doc(failedId).delete().catch(() => {});

        const remaining = allowedServers.filter((s) => s.id !== failedId);
        // Priority 1: Same country first, Priority 2: Other countries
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
              await adminDb
                .collection("servers")
                .doc(orderedCandidates[i].id)
                .delete()
                .catch(() => {});
            }
          }

          if (replacement) {
            chosen = replacement;
            await userDoc.ref.update({ selectedV2rayServerId: replacement.id });
          }
        }
      }
    }

    // Return ONLY the single selected server key
    const singleKeyLine = applyCustomRemarkSafe(
      chosen.key,
      `${chosen.flag || "🌐"} ${chosen.name} | @kmmrvpn`
    );

    // user.expireAt (milliseconds) ကို seconds သို့ ပြောင်းခြင်း
    const expireSeconds = Math.floor((Number(user.expireAt) || Date.now()) / 1000);

    // 1000 GB (1 TB)
    const totalBytes = 1000 * 1024 * 1024 * 1024;

    const headers = {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      // V2Box / v2rayNG မှာ Data နဲ့ သက်တမ်း ပြပေးမည့် Header
      "Subscription-Userinfo": `upload=0; download=0; total=${totalBytes}; expire=${expireSeconds}`,
      // Subscription နာမည်ကို K-MMR VPN လို့ ပေါ်စေချင်ရင်
      "Profile-Title": `base64:${Buffer.from("K-MMR VPN").toString("base64")}`,
      // နာရီဘယ်လောက်ခြားတစ်ခါ auto-update လုပ်မလဲ
      "Profile-Update-Interval": "12",
    };

    return new NextResponse(Buffer.from(singleKeyLine).toString("base64"), {
      status: 200,
      headers,
    });
  } catch (e) {
    console.error("V2Ray Sub Error:", e);
    const errFake = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443?security=none&type=tcp#${encodeURIComponent(
      "⚠️ Server ချိတ်ဆက်မှု အခက်အခဲရှိနေပါသည်"
    )}`;
    return new NextResponse(Buffer.from(errFake).toString("base64"), {
      status: 200,
      headers: noCacheHeaders,
    });
  }
}
