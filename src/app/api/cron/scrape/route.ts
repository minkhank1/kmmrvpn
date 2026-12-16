import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { extractAllKeysFromText, getCanonicalKeyBase } from "@/lib/keyParser";
import {
  extractHostPortFromKey,
  lookupGeoByHost,
  checkKeysBatchRealDelay,
  applyCustomRemarkSafe,
} from "@/lib/serverGeoHealth";

function normalizeChannelWebUrl(input: string): string | null {
  const clean = input.trim();
  if (!clean) return null;
  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean.replace("https://t.me/", "https://t.me/s/").replace("https://t.me/s/s/", "https://t.me/s/");
  }
  const username = clean.replace(/^@/, "").split("/")[0];
  return username ? `https://t.me/s/${username}` : null;
}

function normalizeGithubRawUrl(input: string): string | null {
  const clean = input.trim();
  if (!clean) return null;
  if (clean.includes("raw.githubusercontent.com")) return clean;
  // Convert https://github.com/user/repo/blob/main/file.txt -> raw URL
  if (clean.includes("github.com") && clean.includes("/blob/")) {
    return clean
      .replace("https://github.com/", "https://raw.githubusercontent.com/")
      .replace("/blob/", "/");
  }
  return clean;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const force = searchParams.get("force") === "true";

    const sysRef = adminDb.collection("settings").doc("global");
    const sysSnap = await sysRef.get();
    const settings = sysSnap.exists ? sysSnap.data() || {} : {};

    const sourceChannel = String(settings.sourceChannelUsername || "").trim();
    const githubRepoUrl = String(settings.githubRepoUrl || "").trim();
    const intervalHours = Number(settings.scrapeIntervalHours) || 6;
    const lastScrapeAt = Number(settings.lastScrapeAt) || 0;

    if (!force && Date.now() - lastScrapeAt < intervalHours * 3600 * 1000) {
      return NextResponse.json({
        success: true,
        skipped: true,
        message: "စစ်ဆေးရမည့် အချိန်မရောက်သေးပါ။",
      });
    }

    if (!sourceChannel && !githubRepoUrl) {
      return NextResponse.json({
        success: false,
        message: "Telegram Channel Link သို့မဟုတ် GitHub Link အရင်ထည့်သွင်းပါ။",
      });
    }

    let combinedRawText = "";
    let scannedSources = 0;

    // 1. Fetch from Telegram Public Channel
    const channelUrl = normalizeChannelWebUrl(sourceChannel);
    if (channelUrl) {
      try {
        const res = await fetch(channelUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36",
          },
          cache: "no-store",
        });
        if (res.ok) {
          const html = await res.text();
          // Decode common HTML entities in Telegram web preview
          const decoded = html
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/<br\s*\/?>/gi, "\n");
          combinedRawText += "\n" + decoded;
          scannedSources++;
        }
      } catch (err) {
        console.error("Channel fetch error:", err);
      }
    }

    // 2. Fetch from GitHub Raw / Subscription Link
    const rawGithubUrl = normalizeGithubRawUrl(githubRepoUrl);
    if (rawGithubUrl) {
      try {
        const res = await fetch(rawGithubUrl, { cache: "no-store" });
        if (res.ok) {
          let text = await res.text();
          // Support Base64 encoded subscription files
          if (!/(vless|vmess|trojan|ss):\/\//i.test(text) && /^[A-Za-z0-9+/=\s]+$/.test(text.trim())) {
            try {
              text = Buffer.from(text.trim(), "base64").toString("utf-8");
            } catch {}
          }
          combinedRawText += "\n" + text;
          scannedSources++;
        }
      } catch (err) {
        console.error("GitHub fetch error:", err);
      }
    }

    // 3. Extract Keys & Filter Duplicates
    const extracted = extractAllKeysFromText(combinedRawText);
    const existingSnap = await adminDb.collection("servers").get();
    const existingBases = new Set(
      existingSnap.docs.map((d) => getCanonicalKeyBase(String(d.data()?.key || "")))
    );

    const countryCounts: Record<string, number> = {};
    existingSnap.docs.forEach((d) => {
      const c = String(d.data()?.country || "Server");
      countryCounts[c] = (countryCounts[c] || 0) + 1;
    });

    const uniqueNewItems = [];
    for (const item of extracted) {
      if (!existingBases.has(item.canonicalBase)) {
        existingBases.add(item.canonicalBase);
        uniqueNewItems.push(item);
      }
    }

    // Check up to 35 newest unique keys per run to avoid Vercel timeout
    const candidates = uniqueNewItems.slice(-35);
    const candidateKeys = candidates.map((c) => c.formattedKey);
    const healthResults =
      candidateKeys.length > 0 ? await checkKeysBatchRealDelay(candidateKeys) : [];

    let addedCount = 0;
    for (let i = 0; i < candidates.length; i++) {
      const check = healthResults[i];
      if (!check || !check.alive) continue;

      const item = candidates[i];
      const parsed = extractHostPortFromKey(item.formattedKey);
      const geo = parsed ? await lookupGeoByHost(parsed.host) : null;
      const flag = geo?.flag || item.flag || "🌐";
      const country = geo?.country || item.country || "Server";

      countryCounts[country] = (countryCounts[country] || 0) + 1;
      const cleanKey = applyCustomRemarkSafe(item.formattedKey, `${flag} Join Telegram @kmmrvpn`);

      await adminDb.collection("servers").add({
        name: `${country} #${countryCounts[country]}`,
        country,
        flag,
        category: item.category,
        tier: "trial",
        key: cleanKey,
        ping: check.ping || 80,
        addedBy: "bot",
        createdAt: Date.now(),
      });
      addedCount++;
    }

    await sysRef.set({ lastScrapeAt: Date.now() }, { merge: true });

    return NextResponse.json({
      success: true,
      scannedPosts: extracted.length,
      addedCount,
      scannedSources,
    });
  } catch (e) {
    console.error("Cron Scrape Error:", e);
    return NextResponse.json(
      { success: false, message: "Server စစ်ဆေးရာတွင် အမှားအယွင်းရှိနေပါသည်။" },
      { status: 500 }
    );
  }
}
