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

    let selectedServerId = userData.selectedOutlineServerId;
    let rawKey = "";

    // 1. User ကိုယ်တိုင် ရွေးချယ်ထားသော Server ရှိပါက စစ်ဆေးခြင်း
    if (selectedServerId) {
      const serverDoc = await adminDb.collection("servers").doc(selectedServerId).get();
      if (serverDoc.exists) {
        const sData = serverDoc.data();
        if (
          sData?.category === "outline" &&
          (userData.isPremium || sData?.tier === "trial")
        ) {
          rawKey = sData?.key || "";
        }
      }
    }

    // 2. Server မရွေးရသေးပါက Default အဖြစ် Free Trial Server ကိုသာ အလိုအလျောက် ယူခြင်း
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
      return NextResponse.json(
        { error: "No available Outline server" },
        { status: 404 }
      );
    }

    const withoutPrefix = rawKey.slice(5);
    const [mainPart] = withoutPrefix.split("#");
    const [credentialsPart, serverPart] = mainPart.split("@");

    if (!credentialsPart || !serverPart) {
      return NextResponse.json(
        { error: "Invalid Shadowsocks key format" },
        { status: 400 }
      );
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
      {
        server: host,
        server_port: port,
        password: password,
        method: method,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Outline Sub Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
