import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

// Expired သို့မဟုတ် Revoked ဖြစ်သွားပါက V2Ray App ထဲတွင် အစားထိုးဝင်သွားမည့် အလုပ်မလုပ်သော Fake Key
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

    // 1. Token ဖြင့် User ရှာဖွေခြင်း
    const usersSnap = await adminDb
      .collection("users")
      .where("accessKeyToken", "==", token)
      .limit(1)
      .get();

    if (usersSnap.empty) {
      return getExpiredDummyResponse();
    }

    const userData = usersSnap.docs[0].data();
    const isExpired =
      !userData.isActive || Number(userData.expireAt || 0) < Date.now();

    // 2. သက်တမ်းကုန်နေပါက Fake Key ပြန်ပေး၍ App ထဲမှ Key အဟောင်းကို ဖျက်ပစ်စေခြင်း
    if (isExpired) {
      return getExpiredDummyResponse();
    }

    // 3. User ရွေးချယ်ထားသော V2Ray Server ကို စစ်ဆေးခြင်း
    const selectedServerId = userData.selectedV2rayServerId;
    let targetKey = "";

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

    // 4. Server မရွေးရသေးပါက Default Free Trial Server (၁) ခုကိုသာ ယူခြင်း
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
