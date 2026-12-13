import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { extractHostPortFromKey, checkTcpPing } from "@/lib/serverGeoHealth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body;

    // 1. Admin Manual Action: Scan all servers & remove dead ones
    if (action === "cleanup_dead") {
      const serversSnap = await adminDb.collection("servers").get();
      if (serversSnap.empty) {
        return NextResponse.json({ success: true, total: 0, removedCount: 0, aliveCount: 0 });
      }

      let removedCount = 0;
      let aliveCount = 0;

      const checks = serversSnap.docs.map(async (docSnap) => {
        const data = docSnap.data();
        const hp = extractHostPortFromKey(data.key || "");

        // If key format is invalid/unparseable, remove it
        if (!hp) {
          await docSnap.ref.delete();
          removedCount++;
          return;
        }

        const result = await checkTcpPing(hp.host, hp.port, 3500);
        if (!result.alive) {
          await docSnap.ref.delete();
          removedCount++;
        } else {
          await docSnap.ref.update({ ping: result.ping });
          aliveCount++;
        }
      });

      await Promise.all(checks);

      return NextResponse.json({
        success: true,
        total: serversSnap.size,
        removedCount,
        aliveCount,
      });
    }

    // 2. VIP User Auto-Switch to Fastest Server
    const { tgId, protocol } = body;
    if (!tgId || !protocol) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
    }

    const userSnap = await adminDb.collection("users").doc(String(tgId)).get();
    if (!userSnap.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const userData = userSnap.data()!;
    if (!userData.isPremium) {
      return NextResponse.json({ error: "VIP Only" }, { status: 403 });
    }

    const serversSnap = await adminDb
      .collection("servers")
      .where("category", "==", protocol)
      .get();

    if (serversSnap.empty) {
      return NextResponse.json({ error: "No servers available" }, { status: 404 });
    }

    let bestServer: any = null;
    let lowestPing = 99999;

    await Promise.all(
      serversSnap.docs.map(async (docSnap) => {
        const srv = { id: docSnap.id, ...docSnap.data() } as any;
        const hp = extractHostPortFromKey(srv.key || "");
        if (!hp) return;
        const res = await checkTcpPing(hp.host, hp.port, 3000);
        if (res.alive && res.ping < lowestPing) {
          lowestPing = res.ping;
          bestServer = { ...srv, latency: res.ping };
        }
      })
    );

    if (!bestServer) {
      return NextResponse.json(
        { error: "လက်ရှိအချိန်တွင် ချိတ်ဆက်နိုင်သော Server မတွေ့ပါ။" },
        { status: 404 }
      );
    }

    await adminDb
      .collection("users")
      .doc(String(tgId))
      .update({
        [protocol === "outline" ? "selectedOutlineServerId" : "selectedV2rayServerId"]:
          bestServer.id,
      });

    return NextResponse.json({
      success: true,
      server: bestServer,
    });
  } catch (error) {
    console.error("Health API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
