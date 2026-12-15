import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { checkKeysBatchRealDelay } from "@/lib/serverGeoHealth";

export async function POST() {
  try {
    const snap = await adminDb.collection("servers").get();
    const docs = snap.docs;

    if (!docs.length) {
      return NextResponse.json({
        success: true,
        total: 0,
        removed: 0,
        alive: 0,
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

    return NextResponse.json({
      success: true,
      total: docs.length,
      removed,
      alive: docs.length - removed,
    });
  } catch (error) {
    console.error("Health Cleanup Error:", error);
    return NextResponse.json(
      { success: false, error: "Health check failed" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return POST();
}
