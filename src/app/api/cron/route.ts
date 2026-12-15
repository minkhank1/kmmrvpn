import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  applyCustomRemarkSafe,
  checkKeysBatchRealDelay,
  extractHostPortFromKey,
  lookupGeoByHost,
} from "@/lib/serverGeoHealth";

function extractRawKeysFromText(text: string): string[] {
  const matches = text.match(
    /(?:vless|vmess|trojan|ss):\/\/[^\s"'<>]+/gi
  );
  if (!matches) return [];
  return [...new Set(matches.map((m) => m.trim()))];
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cronSecret = process.env.CRON_SECRET || "";
    const reqSecret =
      searchParams.get("key") ||
      request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      "";

    if (cronSecret && reqSecret !== cronSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // 1. Clean existing dead servers first using Real Delay
    const existingSnap = await adminDb.collection("servers").get();
    const existingDocs = existingSnap.docs;
    const existingHostPorts = new Set<string>();

    if (existingDocs.length > 0) {
      const existingKeys = existingDocs.map((d) => String(d.data()?.key || ""));
      const healthResults = await checkKeysBatchRealDelay(existingKeys);
      const batch = adminDb.batch();

      existingDocs.forEach((d, idx) => {
        const keyStr = String(d.data()?.key || "");
        const parsed = extractHostPortFromKey(keyStr);
        if (!healthResults[idx]?.alive) {
          batch.delete(d.ref);
        } else {
          batch.update(d.ref, { ping: healthResults[idx].ping });
          if (parsed) existingHostPorts.add(`${parsed.host}:${parsed.port}`);
        }
      });
      await batch.commit();
    }

    // 2. Auto-scrape new keys from configured sources (settings/global -> autoSources)
    const sysSnap = await adminDb.collection("settings").doc("global").get();
    const autoSources: string[] = Array.isArray(sysSnap.data()?.autoSources)
      ? sysSnap.data()!.autoSources
      : [];

    let candidateKeys: string[] = [];
    for (const srcUrl of autoSources) {
      try {
        const res = await fetch(srcUrl, {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) continue;
        let bodyText = await res.text();
        // Decode if base64 subscription
        if (!/(?:vless|vmess|trojan|ss):\/\//i.test(bodyText)) {
          try {
            bodyText = Buffer.from(bodyText.trim(), "base64").toString("utf-8");
          } catch {}
        }
        candidateKeys.push(...extractRawKeysFromText(bodyText));
      } catch {}
    }

    // Deduplicate and limit batch size (max 25 per run to stay well within Vercel timeout)
    const uniqueCandidates = [...new Set(candidateKeys)]
      .filter((k) => {
        const p = extractHostPortFromKey(k);
        return p && !existingHostPorts.has(`${p.host}:${p.port}`);
      })
      .slice(0, 25);

    let addedCount = 0;
    if (uniqueCandidates.length > 0) {
      const probeResults = await checkKeysBatchRealDelay(uniqueCandidates);

      for (let i = 0; i < uniqueCandidates.length; i++) {
        if (!probeResults[i]?.alive) continue; // Only add REAL WORKING servers

        const rawKey = uniqueCandidates[i];
        const parsed = extractHostPortFromKey(rawKey);
        if (!parsed) continue;

        const geo = await lookupGeoByHost(parsed.host);
        const flag = geo?.flag || "🌐";
        const country = geo?.country || "Server";
        const category = rawKey.toLowerCase().startsWith("ss://")
          ? "outline"
          : "v2ray";
        const cleanKey = applyCustomRemarkSafe(
          rawKey,
          `${flag} Join Telegram @kmmrvpn`
        );

        await adminDb.collection("servers").add({
          name: `${flag} ${country}`,
          category,
          tier: "trial",
          key: cleanKey,
          flag,
          country,
          ping: probeResults[i].ping,
          createdAt: Date.now(),
        });

        existingHostPorts.add(`${parsed.host}:${parsed.port}`);
        addedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      checkedExisting: existingDocs.length,
      autoAddedWorking: addedCount,
    });
  } catch (error) {
    console.error("Cron Error:", error);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
