import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { isServerKeyAlive } from "@/lib/serverHealth";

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
      return NextResponse.json({ error: "Invalid or revoked key" }, { status: 403 });
    }

    const userDoc = usersSnap.docs[0];
    const userData = userDoc.data();
    const isExpired =
      !userData.isActive || Number(userData.expireAt || 0) < Date.now();

    if (isExpired) {
      return NextResponse.json({ error: "Invalid or revoked key" }, { status: 403 });
    }

    let selectedServerId = userData.selectedOutlineServerId;
    let rawKey = "";

    // 1. Check user's selected server first
    if (selectedServerId) {
      const serverDoc = await adminDb.collection("servers").doc(selectedServerId).get();
      if (serverDoc.exists) {
        const sData = serverDoc.data();
        if (
          sData?.category === "outline" &&
          sData?.key &&
          (userData.isPremium || sData?.tier === "trial")
        ) {
          if (userData.isPremium) {
            const health = await isServerKeyAlive(sData.key);
            if (health.alive) {
              rawKey = sData.key;
            }
          } else {
            rawKey = sData.key;
          }
        }
      }
    }

    // 2. VIP Auto-Failover: If selected server is down, find an alive VIP server
    if (!rawKey && userData.isPremium) {
      const vipSnap = await adminDb
        .collection("servers")
        .where("category", "==", "outline")
        .where("tier", "==", "premium")
        .get();

      for (const doc of vipSnap.docs) {
        const s = doc.data();
        if (!s.key) continue;
        const health = await isServerKeyAlive(s.key);
        if (health.alive) {
          rawKey = s.key;
          await userDoc.ref.update({ selectedOutlineServerId: doc.id });
          break;
        }
      }
    }

    // 3. Default fallback to Free Trial Server
    if (!rawKey) {
      const trialSnap = await adminDb
        .collection("servers")
        .where("category", "==", "outline")
        .where("tier", "==", "trial")
        .limit(1)
        .get();

      if (!trialSnap.empty) {
        rawKey = trialSnap.docs[0].data().key || "";
      }
    }

    if (!rawKey || !rawKey.startsWith("ss://")) {
      return NextResponse.json({ error: "No available Outline server" }, { status: 404 });
    }

    const withoutPrefix = rawKey.slice(5);
    const [mainPart] = withoutPrefix.split("#");
    const [credentialsPart, serverPart] = mainPart.split("@");

    if (!credentialsPart || !serverPart) {
      return NextResponse.json({ error: "Invalid Shadowsocks key format" }, { status: 400 });
    }

    const [host, portStr] = serverPart.split(":");
    const port = parseInt(portStr, 10);

    let decodedCreds = credentialsPart;
    try {
      decodedCreds = Buffer.from(credentialsPart, "base64").toString("utf-8");
    } catch {
      // Plain text fallback
    }

    const colonIndex = decodedCreds.indexOf(":");
    const method = decodedCreds.slice(0, colonIndex);
    const password = decodedCreds.slice(colonIndex + 1);

    return NextResponse.json(
      { server: host, server_port: port, password, method },
      { status: 200 }
    );
  } catch (error) {
    console.error("Outline Sub Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
