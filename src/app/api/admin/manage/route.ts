import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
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
    const [serversSnap, usersSnap, pkgsSnap, sysSnap] = await Promise.all([
      adminDb.collection("servers").get(),
      adminDb.collection("users").get(),
      adminDb.collection("packages").get(),
      adminDb.collection("settings").doc("global").get(),
    ]);

    const servers = serversSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const users = usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const packages = pkgsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .sort((a, b) => (a.days || 0) - (b.days || 0));

    const origin = new URL(request.url).origin;
    const exportKey =
      process.env.ADMIN_SECRET || (process.env.TELEGRAM_BOT_TOKEN || "").slice(0, 16);
    const liveSubUrl = `${origin}/api/admin/export?key=${encodeURIComponent(exportKey)}`;

    return NextResponse.json({
      servers,
      users,
      packages,
      settings: sysSnap.exists ? sysSnap.data() : {},
      liveSubUrl,
    });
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

    if (action === "add_servers") {
      const rawLines = String(body.rawKeys || "")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => /^(vless|vmess|trojan|ss):\/\//i.test(l));

      if (!rawLines.length) {
        return NextResponse.json({ error: "Valid Server Key မတွေ့ပါ။" }, { status: 400 });
      }

      const tier = body.tier === "premium" || body.tier === "vip" ? "premium" : "trial";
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
        const flag = String(body.flag || "").trim() || geo?.flag || "🌐";
        const country = String(body.country || "").trim() || geo?.country || "Server";
        const category =
          body.category === "outline" || rawLines[i].toLowerCase().startsWith("ss://")
            ? "outline"
            : "v2ray";
        const cleanKey = applyCustomRemarkSafe(rawLines[i], `${flag} Join Telegram @kmmrvpn`);

        await adminDb.collection("servers").add({
          name: String(body.name || "").trim() || `${country} #${added + 1}`,
          category,
          tier,
          key: cleanKey,
          flag,
          country,
          ping: checkResults[i].ping,
          addedBy: "admin",
          createdAt: Date.now(),
        });
        added++;
      }

      return NextResponse.json({ success: true, added, skipped });
    }

    if (action === "edit_server") {
      const { id, name, category, tier, key, country, flag, ping } = body;
      if (!id || !key) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

      const parsed = extractHostPortFromKey(key);
      const geo = parsed ? await lookupGeoByHost(parsed.host) : null;
      const finalFlag = String(flag || "").trim() || geo?.flag || "🌐";
      const finalCountry = String(country || "").trim() || geo?.country || "Server";
      const cleanKey = applyCustomRemarkSafe(key, `${finalFlag} Join Telegram @kmmrvpn`);

      await adminDb.collection("servers").doc(id).update({
        name: String(name || "").trim() || `${finalCountry} Server`,
        country: finalCountry,
        flag: finalFlag,
        category: category === "outline" ? "outline" : "v2ray",
        tier: tier === "premium" || tier === "vip" ? "premium" : "trial",
        key: cleanKey,
        ping: Number(ping) || 80,
      });

      return NextResponse.json({ success: true });
    }

    if (action === "delete_server") {
      await adminDb.collection("servers").doc(body.id).delete();
      return NextResponse.json({ success: true });
    }

    if (action === "delete_all_servers") {
      const snap = await adminDb.collection("servers").get();
      const batch = adminDb.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      return NextResponse.json({ success: true, deletedCount: snap.size });
    }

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

    if (action === "edit_user") {
      await adminDb.collection("users").doc(String(body.tgId)).update({
        name: String(body.name || "User"),
        isPremium: Boolean(body.isPremium),
        isActive: Boolean(body.isActive),
        expireAt: Number(body.expireAt) || Date.now(),
      });
      return NextResponse.json({ success: true });
    }

    if (action === "cleanup_users") {
      const cutoff = Date.now() - (Number(body.days) || 30) * 86400000;
      const snap = await adminDb.collection("users").get();
      const batch = adminDb.batch();
      let removedCount = 0;
      snap.docs.forEach((d) => {
        const u = d.data();
        const last = u.lastActiveAt || u.expireAt || 0;
        if (last < cutoff && (u.expireAt || 0) < cutoff) {
          batch.delete(d.ref);
          removedCount++;
        }
      });
      await batch.commit();
      return NextResponse.json({ success: true, removedCount });
    }

    if (action === "save_package") {
      const payload = {
        name: String(body.name || "").trim(),
        days: Number(body.days) || 30,
        price: Number(body.price) || 5000,
      };
      if (body.id) {
        await adminDb.collection("packages").doc(body.id).update(payload);
      } else {
        await adminDb.collection("packages").add(payload);
      }
      return NextResponse.json({ success: true });
    }

    if (action === "delete_package") {
      await adminDb.collection("packages").doc(body.id).delete();
      return NextResponse.json({ success: true });
    }

    if (action === "save_settings") {
      const updateData: Record<string, any> = {};
      if (body.githubRepoUrl !== undefined) updateData.githubRepoUrl = body.githubRepoUrl;
      if (body.channelLink !== undefined) updateData.channelLink = body.channelLink;
      if (body.adminUsername !== undefined) updateData.adminUsername = body.adminUsername;
      if (body.sourceChannelUsername !== undefined) updateData.sourceChannelUsername = body.sourceChannelUsername;
      if (body.scrapeIntervalHours !== undefined) updateData.scrapeIntervalHours = Number(body.scrapeIntervalHours);
      await adminDb.collection("settings").doc("global").set(updateData, { merge: true });
      return NextResponse.json({ success: true });
    }

    if (action === "add_admin") {
      await adminDb.collection("settings").doc("global").set(
        { adminIds: FieldValue.arrayUnion(String(body.tgId)) },
        { merge: true }
      );
      return NextResponse.json({ success: true });
    }

    if (action === "remove_admin") {
      await adminDb.collection("settings").doc("global").update({
        adminIds: FieldValue.arrayRemove(String(body.tgId)),
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    console.error("Admin Manage POST Error:", e);
    return NextResponse.json({ error: "Action failed" }, { status: 500 });
  }
}
