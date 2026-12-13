import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { isServerKeyAlive } from "@/lib/serverHealth";

function getExpiredDummyResponse() {
  const dummyLabel = encodeURIComponent("⛔ သက်တမ်းကုန်ဆုံးပါပြီ - Join @kmmrvpn");
  const deadVlessKey = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443?encryption=none&security=none&type=tcp#${dummyLabel}`;
  const base64Dummy = Buffer.from(deadVlessKey).toString("base64");

  return new NextResponse(base64Dummy, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Profile-Update-Interval": "1",
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    const usersSnap = await adminDb
      .collection("users")
      .where("accessKeyToken", "==", token)
      .limit(1)
      .get();

    if (usersSnap.empty) {
      return getExpiredDummyResponse();
    }

    const userDoc = usersSnap.docs[0];
    const userData = userDoc.data();
    const isExpired =
      !userData.isActive || Number(userData.expireAt || 0) < Date.now();

    if (isExpired) {
      return getExpiredDummyResponse();
    }

    const selectedServerId = userData.selectedV2rayServerId;
    let targetKey = "";

    // 1. Check user's selected server
    if (selectedServerId) {
      const serverDoc = await adminDb.collection("servers").doc(selectedServerId).get();
      if (serverDoc.exists) {
        const sData = serverDoc.data();
        if (
          sData?.category === "v2ray" &&
          sData?.key &&
          (userData.isPremium || sData?.tier === "trial")
        ) {
          if (userData.isPremium) {
            const health = await isServerKeyAlive(sData.key);
            if (health.alive) {
              targetKey = sData.key.trim();
            }
          } else {
            targetKey = sData.key.trim();
          }
        }
      }
    }

    // 2. VIP Auto-Failover: If selected server is down, automatically switch to an alive VIP server
    if (!targetKey && userData.isPremium) {
      const vipSnap = await adminDb
        .collection("servers")
        .where("category", "==", "v2ray")
        .where("tier", "==", "premium")
        .get();

      for (const doc of vipSnap.docs) {
        const s = doc.data();
        if (!s.key) continue;
        const health = await isServerKeyAlive(s.key);
        if (health.alive) {
          targetKey = s.key.trim();
          await userDoc.ref.update({ selectedV2rayServerId: doc.id });
          break;
        }
      }
    }

    // 3. Default fallback to Free Trial Server
    if (!targetKey) {
      const trialSnap = await adminDb
        .collection("servers")
        .where("category", "==", "v2ray")
        .where("tier", "==", "trial")
        .limit(1)
        .get();

      if (!trialSnap.empty) {
        targetKey = (trialSnap.docs[0].data().key || "").trim();
      }
    }

    if (!targetKey) {
      return getExpiredDummyResponse();
    }

    const base64Payload = Buffer.from(targetKey).toString("base64");

    return new NextResponse(base64Payload, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Profile-Update-Interval": "1",
      },
    });
  } catch (error) {
    console.error("V2Ray Sub Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
