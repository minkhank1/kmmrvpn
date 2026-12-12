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

    const serversSnap = await adminDb
      .collection("servers")
      .where("category", "==", "v2ray")
      .get();

    const keys: string[] = [];
    serversSnap.forEach((doc) => {
      const s = doc.data();
      if (!s.key) return;
      if (userData.isPremium || s.tier === "trial") {
        keys.push(s.key.trim());
      }
    });

    if (keys.length === 0) {
      return NextResponse.json(
        { error: "No active servers available" },
        { status: 404 }
      );
    }

    const base64Payload = Buffer.from(keys.join("\n")).toString("base64");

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
