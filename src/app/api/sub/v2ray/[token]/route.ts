import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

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
      return NextResponse.json(
        { error: "Invalid or revoked key" },
        { status: 403 }
      );
    }

    const userData = usersSnap.docs[0].data();
    const isExpired =
      !userData.isActive || Number(userData.expireAt || 0) < Date.now();

    if (isExpired) {
      return NextResponse.json(
        { error: "Invalid or revoked key" },
        { status: 403 }
      );
    }

    const selectedServerId = userData.selectedV2rayServerId;
    let targetKey = "";

    // 1. User ကိုယ်တိုင် ရွေးချယ်ထားသော V2Ray Server ရှိပါက စစ်ဆေးခြင်း
    if (selectedServerId) {
      const serverDoc = await adminDb
        .collection("servers")
        .doc(selectedServerId)
        .get();

      if (serverDoc.exists) {
        const sData = serverDoc.data();
        if (
          sData?.category === "v2ray" &&
          sData?.key &&
          (userData.isPremium || sData?.tier === "trial")
        ) {
          targetKey = sData.key.trim();
        }
      }
    }

    // 2. Server မရွေးရသေးပါက Default အဖြစ် Free Trial Server ကိုသာ အလိုအလျောက် ယူခြင်း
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
      return NextResponse.json(
        { error: "No active servers available" },
        { status: 404 }
      );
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
