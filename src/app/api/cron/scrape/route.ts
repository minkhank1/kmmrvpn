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
  return Array.from(new Set(matches.map((m) => m.trim())));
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

    const existingSnap = await adminDb.collection("servers").get();
    const existingHostPorts = new Set<string>();
    existingSnap.docs.forEach((d) => {
      const p = extractHostPortFromKey(String(d.data()?.key || ""));
      if (p) existingHostPorts.add(`${p.host}:${p.port}`);
    });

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
        if (!/(?:vless|vmess|trojan|ss):\/\//i.test(bodyText)) {
          try {
            bodyText = Buffer.from(bodyText.trim(), "base64").toString("utf-8");
          } catch {}
        }
        candidateKeys.push(...extractRawKeysFromText(bodyText));
      } catch {}
    }

    const uniqueCandidates = Array.from(new Set(candidateKeys))
      .filter((k) => {
        const p = extractHostPortFromKey(k);
        return p && !existingHostPorts.has(`${p.host}:${p.port}`);
      })
      .slice(0, 25);

    let addedCount = 0;
    if (uniqueCandidates.length > 0) {
      const probeResults = await checkKeysBatchRealDelay(uniqueCandidates);

      for (let i = 0; i < uniqueCandidates.length; i++) {
        if (!probeResults[i]?.alive) continue;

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
      scanned: uniqueCandidates.length,
      addedWorking: addedCount,
    });
  } catch (error) {
    console.error("Scrape Cron Error:", error);
    return NextResponse.json({ error: "Scrape failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
