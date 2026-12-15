import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { checkKeysBatchRealDelay } from "@/lib/serverGeoHealth";

export async function POST(request: Request) {
  try {
    let body: any = {};
    try {
      body = await request.json();
    } catch {}

    // 1. VIP User Auto-Switch Fastest Server
    if (body?.tgId && body?.protocol) {
      const tgId = String(body.tgId);
      const protocol = body.protocol === "v2ray" ? "v2ray" : "outline";

      const userSnap = await adminDb.collection("users").doc(tgId).get();
      if (!userSnap.exists || !userSnap.data()?.isPremium) {
        return NextResponse.json(
          { success: false, error: "VIP Member များသာ အသုံးပြုနိုင်ပါသည်။" },
          { status: 403 }
        );
      }

      const srvSnap = await adminDb
        .collection("servers")
        .where("category", "==", protocol)
        .get();

      const candidates = srvSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as any),
      }));

      if (!candidates.length) {
        return NextResponse.json({
          success: false,
          error: "စစ်ဆေးရန် Server မရှိပါ။",
        });
      }

      const results = await checkKeysBatchRealDelay(
        candidates.map((c) => String(c.key || ""))
      );

      let bestIdx = -1;
      let bestPing = 9999;

      results.forEach((r, idx) => {
        if (r.alive && r.ping < bestPing) {
          bestPing = r.ping;
          bestIdx = idx;
        }
      });

      if (bestIdx === -1) {
        return NextResponse.json({
          success: false,
          error: "လက်ရှိအလုပ်လုပ်နေသော Server မတွေ့ပါ။",
        });
      }

      const bestServer = candidates[bestIdx];
      const field =
        protocol === "outline"
          ? "selectedOutlineServerId"
          : "selectedV2rayServerId";

      await adminDb
        .collection("users")
        .doc(tgId)
        .update({ [field]: bestServer.id });

      await adminDb
        .collection("servers")
        .doc(bestServer.id)
        .update({ ping: bestPing });

      return NextResponse.json({
        success: true,
        server: {
          id: bestServer.id,
          name: bestServer.name,
          flag: bestServer.flag || "🌐",
          latency: bestPing,
        },
      });
    }

    // 2. Cleanup Dead Servers
    const snap = await adminDb.collection("servers").get();
    const docs = snap.docs;

    if (!docs.length) {
      return NextResponse.json({
        success: true,
        total: 0,
        removed: 0,
        removedCount: 0,
        alive: 0,
        aliveCount: 0,
      });
    }

    const keys = docs.map((d) => String(d.data()?.key || ""));
    const results = await checkKeysBatchRealDelay(keys);

    const batch = adminDb.batch();
    let removed = 0;

    docs.forEach((d, idx) => {
      const res = results[idx];
      if (!res || !res.alive) {
        batch.delete(d.ref);
        removed++;
      } else {
        batch.update(d.ref, { ping: res.ping });
      }
    });

    await batch.commit();
    const alive = docs.length - removed;

    return NextResponse.json({
      success: true,
      total: docs.length,
      removed,
      removedCount: removed,
      alive,
      aliveCount: alive,
    });
  } catch (error) {
    console.error("Health API Error:", error);
    return NextResponse.json(
      { success: false, error: "Health check failed" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return POST(request);
}
