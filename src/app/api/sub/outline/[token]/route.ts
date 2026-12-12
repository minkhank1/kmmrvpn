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

    if (usersSnap.empty) {
      return NextResponse.json({ error: "Invalid or revoked key" }, { status: 404 });
    }

    const userData = usersSnap.docs[0].data();
    const now = Date.now();

    // Expired or Inactive -> Hide/Block Key
    if (!userData.isActive || (userData.expireAt && userData.expireAt < now)) {
      return NextResponse.json(
        { error: "Subscription expired. Key suspended." },
        { status: 403 }
      );
    }

    let serverId = userData.selectedOutlineServerId;
    let serverDoc = serverId
      ? await adminDb.collection("servers").doc(serverId).get()
      : null;

    // Verify tier permission (Free user cannot use premium server)
    if (serverDoc && serverDoc.exists) {
      const sData = serverDoc.data()!;
      if (sData.tier === "premium" && !userData.isPremium) {
        serverDoc = null; // Force fallback to trial server
      }
    }

    if (!serverDoc || !serverDoc.exists) {
      let q = adminDb
        .collection("servers")
        .where("category", "==", "outline");
      if (!userData.isPremium) {
        q = q.where("tier", "==", "trial");
      }
      const fallbackSnap = await q.limit(1).get();
      if (fallbackSnap.empty) {
        return NextResponse.json({ error: "No available servers" }, { status: 404 });
      }
      serverDoc = fallbackSnap.docs[0];
    }

    const serverData = serverDoc.data()!;
    const rawKey: string = serverData.key.trim();

    const withoutPrefix = rawKey.replace("ss://", "");
    const [mainPart] = withoutPrefix.split("#");
    const [encodedUserInfo, hostPort] = mainPart.split("@");
    const [server, portStr] = hostPort.split(":");

    const decoded = Buffer.from(decodeURIComponent(encodedUserInfo), "base64").toString("utf-8");
    const colonIndex = decoded.indexOf(":");
    const method = decoded.substring(0, colonIndex);
    const password = decoded.substring(colonIndex + 1);

    return NextResponse.json({
      server,
      server_port: parseInt(portStr, 10),
      password,
      method,
    });
  } catch (error) {
    console.error("Outline API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
