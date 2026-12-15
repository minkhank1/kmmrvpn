import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  extractHostPortFromKey,
  lookupGeoByHost,
  checkKeysBatchRealDelay,
  applyCustomRemarkSafe,
} from "@/lib/serverGeoHealth";

function verifyAdminAuth(request: Request) {
  const secretHeader = request.headers.get("x-admin-secret") || "";
  const passHeader = request.headers.get("x-admin-pass") || "";

  const validSecret = (process.env.ADMIN_URL_SECRET || "kmmr-admin-9x72").trim();
  const validPass = (process.env.ADMIN_PASSCODE || "202699").trim();

  return secretHeader === validSecret && passHeader === validPass;
}

export async function GET(request: Request) {
  if (!verifyAdminAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const [serversSnap, usersSnap] = await Promise.all([
      adminDb.collection("servers").get(),
      adminDb.collection("users").get(),
    ]);

    const servers = serversSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const users = usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const origin = new URL(request.url).origin;
    const exportKey =
      process.env.ADMIN_SECRET || (process.env.TELEGRAM_BOT_TOKEN || "").slice(0, 16);
    const liveSubUrl = `${origin}/api/admin/export?key=${encodeURIComponent(exportKey)}`;

    return NextResponse.json({ servers, users, liveSubUrl });
  } catch (e) {
    console.error("Admin Manage GET Error:", e);
    return NextResponse.json({ error: "Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { action } = body;

    // 1. Add Server (Single or Bulk) with Real Delay Verification
    if (action === "add_servers") {
      const rawLines = String(body.rawKeys || "")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => /^(vless|vmess|trojan|ss):\/\//i.test(l));

      if (!rawLines.length) {
        return NextResponse.json({ error: "Valid Server Key မတွေ့ပါ။" }, { status: 400 });
      }

      const category = body.category === "outline" ? "outline" : "v2ray";
      const tier = body.tier === "vip" ? "vip" : "trial";
      const checkResults = await checkKeysBatchRealDelay(rawLines);

      let added = 0;
      let skipped = 0;

      for (let i = 0; i < rawLines.length; i++) {
        if (!checkResults[i]?.alive) {
          skipped++;
          continue;
        }
        const parsed = extractHostPortFromKey(rawLines[i]);
        const geo = parsed ? await lookupGeoByHost(parsed.host) : null;
        const flag = geo?.flag || "🌐";
        const country = geo?.country || "Server";
        const cleanKey = applyCustomRemarkSafe(rawLines[i], `${flag} Join Telegram @kmmrvpn`);

        await adminDb.collection("servers").add({
          name: body.customName?.trim() || `${flag} ${country}`,
          category,
          tier,
          key: cleanKey,
          flag,
          country,
          ping: checkResults[i].ping,
          createdAt: Date.now(),
        });
        added++;
      }

      return NextResponse.json({ success: true, added, skipped });
    }

    // 2. Edit Existing Server
    if (action === "edit_server") {
      const { id, name, category, tier, key } = body;
      if (!id || !key) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

      const parsed = extractHostPortFromKey(key);
      const geo = parsed ? await lookupGeoByHost(parsed.host) : null;
      const flag = geo?.flag || "🌐";
      const cleanKey = applyCustomRemarkSafe(key, `${flag} Join Telegram @kmmrvpn`);

      await adminDb.collection("servers").doc(id).update({
        name: String(name || "").trim() || `${flag} Server`,
        category: category === "outline" ? "outline" : "v2ray",
        tier: tier === "vip" ? "vip" : "trial",
        key: cleanKey,
        flag,
      });

      return NextResponse.json({ success: true });
    }

    // 3. Delete Single Server
    if (action === "delete_server") {
      await adminDb.collection("servers").doc(body.id).delete();
      return NextResponse.json({ success: true });
    }

    // 4. Delete ALL Servers
    if (action === "delete_all_servers") {
      const snap = await adminDb.collection("servers").get();
      const batch = adminDb.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      return NextResponse.json({ success: true, deletedCount: snap.size });
    }

    // 5. Real-Delay Dead Server Remover
    if (action === "cleanup_dead") {
      const snap = await adminDb.collection("servers").get();
      const docs = snap.docs;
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
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    console.error("Admin Manage POST Error:", e);
    return NextResponse.json({ error: "Action failed" }, { status: 500 });
  }
}
