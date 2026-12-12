import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export async function GET(
  request: Request,
  { params }: { params: { tgId: string } }
) {
  try {
    const tgId = params.tgId;
    const userDoc = await adminDb.collection("users").doc(tgId).get();

    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const userData = userDoc.data()!;
    const now = Date.now();

    if (!userData.isActive || (userData.expireAt && userData.expireAt < now)) {
      return NextResponse.json(
        { error: "Subscription expired or inactive" },
        { status: 403 }
      );
    }

    let serverId = userData.selectedOutlineServerId;
    let serverDoc = serverId
      ? await adminDb.collection("servers").doc(serverId).get()
      : null;

    if (!serverDoc || !serverDoc.exists) {
      const fallbackSnap = await adminDb
        .collection("servers")
        .where("category", "==", "outline")
        .limit(1)
        .get();
      if (fallbackSnap.empty) {
        return NextResponse.json({ error: "No Outline servers available" }, { status: 404 });
      }
      serverDoc = fallbackSnap.docs[0];
    }

    const serverData = serverDoc.data()!;
    const rawKey: string = serverData.key; // ss://BASE64@IP:PORT#TAG

    // Parse ss:// key into Outline ssconf JSON format
    const withoutPrefix = rawKey.replace("ss://", "");
    const [mainPart, tagPart] = withoutPrefix.split("#");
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
      prefix: "",
      tag: tagPart ? decodeURIComponent(tagPart) : `K-MMR VPN - ${serverData.country}`,
    });
  } catch (error) {
    console.error("Outline API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
