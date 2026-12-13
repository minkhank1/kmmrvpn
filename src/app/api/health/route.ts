import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { isServerKeyAlive } from "@/lib/serverHealth";

export async function POST(request: Request) {
  try {
    const { tgId, protocol } = await request.json();
    if (!tgId || !protocol) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
    }

    const userRef = adminDb.collection("users").doc(String(tgId));
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const userData = userSnap.data()!;
    if (!userData.isPremium) {
      return NextResponse.json({ error: "VIP Only Feature" }, { status: 403 });
    }

    const serversSnap = await adminDb
      .collection("servers")
      .where("category", "==", protocol)
      .get();

    const candidates = serversSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as { name: string; key: string; tier: string; flag: string }),
    }));

    // Check all candidate servers concurrently
    const results = await Promise.all(
      candidates.map(async (srv) => {
        const health = await isServerKeyAlive(srv.key);
        return { ...srv, ...health };
      })
    );

    // Filter alive servers, preferring VIP tier first, sorted by fastest latency
    const aliveServers = results
      .filter((r) => r.alive)
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier === "premium" ? -1 : 1;
        return a.latency - b.latency;
      });

    if (aliveServers.length === 0) {
      return NextResponse.json(
        { success: false, message: "လက်ရှိ Online ဖြစ်နေသော Server မတွေ့ပါ။" },
        { status: 200 }
      );
    }

    const bestServer = aliveServers[0];
    if (protocol === "outline") {
      await userRef.update({ selectedOutlineServerId: bestServer.id });
    } else {
      await userRef.update({ selectedV2rayServerId: bestServer.id });
    }

    return NextResponse.json({
      success: true,
      server: {
        id: bestServer.id,
        name: bestServer.name,
        flag: bestServer.flag,
        latency: bestServer.latency,
      },
    });
  } catch (error) {
    console.error("Auto Switch Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
