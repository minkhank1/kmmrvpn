import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export async function GET(
  request: Request,
  { params }: { params: { token: string } }
) {
  try {
    const token = params.token;
    const usersSnap = await adminDb
      .collection("users")
      .where("accessKeyToken", "==", token)
      .limit(1)
      .get();

    const expiredDummy = Buffer.from(
      "vless://00000000-0000-0000-0000-000000000000@127.0.0.1:443#⛔_သက်တမ်းကုန်ဆုံးပါပြီ_K-MMR_VPN",
      "utf-8"
    ).toString("base64");

    if (usersSnap.empty) {
      return new NextResponse(expiredDummy, { status: 200 });
    }

    const userData = usersSnap.docs[0].data();
    const now = Date.now();

    if (!userData.isActive || (userData.expireAt && userData.expireAt < now)) {
      return new NextResponse(expiredDummy, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Profile-Title": "K-MMR VPN (Expired)",
          "Profile-Update-Interval": "1",
        },
      });
    }

    let serverId = userData.selectedV2rayServerId;
    let serverDoc = serverId
      ? await adminDb.collection("servers").doc(serverId).get()
      : null;

    if (serverDoc && serverDoc.exists) {
      const sData = serverDoc.data()!;
      if (sData.tier === "premium" && !userData.isPremium) {
        serverDoc = null;
      }
    }

    if (!serverDoc || !serverDoc.exists) {
      let q = adminDb
        .collection("servers")
        .where("category", "==", "v2ray");
      if (!userData.isPremium) {
        q = q.where("tier", "==", "trial");
      }
      const fallbackSnap = await q.limit(1).get();
      if (fallbackSnap.empty) {
        return new NextResponse(expiredDummy, { status: 200 });
      }
      serverDoc = fallbackSnap.docs[0];
    }

    const serverData = serverDoc.data()!;
    const base64Config = Buffer.from(serverData.key.trim(), "utf-8").toString("base64");

    return new NextResponse(base64Config, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Profile-Title": "K-MMR VPN",
        "Profile-Update-Interval": "1",
      },
    });
  } catch (error) {
    console.error("V2Ray API Error:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
