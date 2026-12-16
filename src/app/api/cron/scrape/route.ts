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
    return clean
      .replace("https://t.me/", "https://t.me/s/")
      .replace("https://t.me/s/s/", "https://t.me/s/");
  }
  const username = clean.replace(/^@/, "").split("/")[0];
  return username ? `https://t.me/s/${username}` : null;
}

function normalizeGithubRawUrl(input: string): string | null {
  const clean = input.trim();
  if (!clean) return null;
  if (clean.includes("raw.githubusercontent.com")) return clean;
  if (clean.includes("github.com") && clean.includes("/blob/")) {
    return clean
      .replace("https://github.com/", "https://raw.githubusercontent.com/")
      .replace("/blob/", "/");
  }
  return clean;
}

/**
 * Re-assign Trial / VIP tiers per country for Bot servers:
 * - 1 server in country => VIP
 * - 2 to 10 servers in country => 1 Trial, rest VIP
 * - > 10 servers in country => 2 Trial, rest VIP
 */
async function rebalanceCountryTiers() {
  const allSnap = await adminDb.collection("servers").get();
  const byCountry: Record<string, FirebaseFirestore.QueryDocumentSnapshot[]> = {};

  allSnap.docs.forEach((docSnap) => {
    const data = docSnap.data();
    const country = String(data.country || "Server");
    if (!byCountry[country]) byCountry[country] = [];
    byCountry[country].push(docSnap);
  });

  const batch = adminDb.batch();
  let hasUpdates = false;

  for (const country of Object.keys(byCountry)) {
    const docs = byCountry[country].sort(
      (a, b) => (Number(a.data().ping) || 999) - (Number(b.data().ping) || 999)
    );
    const total = docs.length;
    const botDocs = docs.filter((d) => d.data().addedBy === "bot");
    if (botDocs.length === 0) continue;

    let desiredTrials = 0;
    if (total >= 2 && total <= 10) desiredTrials = 1;
    else if (total > 10) desiredTrials = 2;

    // Count existing manual admin trial servers in this country
    const manualTrials = docs.filter(
      (d) => d.data().addedBy !== "bot" && d.data().tier === "trial"
    ).length;
    let remainingTrialSlots = Math.max(0, desiredTrials - manualTrials);

    for (const d of botDocs) {
      const targetTier = remainingTrialSlots > 0 ? "trial" : "premium";
      if (remainingTrialSlots > 0) remainingTrialSlots--;
      if (d.data().tier !== targetTier) {
        batch.update(d.ref, { tier: targetTier });
        hasUpdates = true;
      }
    }
  }

  if (hasUpdates) {
    await batch.commit();
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const force = searchParams.get("force") === "true";
    const sourceFilter = searchParams.get("source") || "all"; // "all" | "channel" | "github"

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

    let combinedRawText = "";
    let scannedSources = 0;

    // 1. Fetch from Telegram Public Channel
    if (sourceFilter === "all" || sourceFilter === "channel") {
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
    }

    // 2. Fetch from GitHub Subscription URL
    if (sourceFilter === "all" || sourceFilter === "github") {
      const rawGithubUrl = normalizeGithubRawUrl(githubRepoUrl);
      if (rawGithubUrl) {
        try {
          const res = await fetch(rawGithubUrl, { cache: "no-store" });
          if (res.ok) {
            let text = await res.text();
            if (
              !/(vless|vmess|trojan|ss):\/\//i.test(text) &&
              /^[A-Za-z0-9+/=\s]+$/.test(text.trim())
            ) {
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
    }

    if (scannedSources === 0) {
      return NextResponse.json({
        success: false,
        message: "စစ်ဆေးရန် Channel Link သို့မဟုတ် GitHub Subscription URL မရှိသေးပါ။",
      });
    }

    // 3. Extract Keys & Filter Duplicates against existing servers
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

    // Check up to 35 newest unique keys (skip dead servers)
    const candidates = uniqueNewItems.slice(-35);
    const candidateKeys = candidates.map((c) => c.formattedKey);
    const healthResults =
      candidateKeys.length > 0 ? await checkKeysBatchRealDelay(candidateKeys) : [];

    const currentBatchId = String(Date.now());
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
      const cleanKey = applyCustomRemarkSafe(
        item.formattedKey,
        `${flag} Join Telegram @kmmrvpn`
      );

      await adminDb.collection("servers").add({
        name: `${country} #${countryCounts[country]}`,
        country,
        flag,
        category: item.category,
        tier: "premium", // Will be rebalanced immediately below
        key: cleanKey,
        ping: check.ping || 80,
        addedBy: "bot",
        scrapeBatchId: currentBatchId,
        createdAt: Date.now() + i,
      });
      addedCount++;
    }

    // 4. Rolling 2-Batch Retention for Bot Servers (Keep only latest 2 batches, delete older batches)
    let deletedOldBatchServers = 0;
    if (addedCount > 0) {
      const updatedBotSnap = await adminDb
        .collection("servers")
        .where("addedBy", "==", "bot")
        .get();

      const batchIds = Array.from(
        new Set(
          updatedBotSnap.docs.map((d) =>
            String(d.data().scrapeBatchId || d.data().createdAt || "0")
          )
        )
      ).sort((a, b) => Number(b) - Number(a)); // Newest first

      // Keep top 2 latest batches (e.g. Batch 3 and Batch 2), delete Batch 1 and older
      if (batchIds.length > 2) {
        const keepSet = new Set(batchIds.slice(0, 2));
        const delBatch = adminDb.batch();
        updatedBotSnap.docs.forEach((docSnap) => {
          const bId = String(docSnap.data().scrapeBatchId || docSnap.data().createdAt || "0");
          if (!keepSet.has(bId)) {
            delBatch.delete(docSnap.ref);
            deletedOldBatchServers++;
          }
        });
        if (deletedOldBatchServers > 0) {
          await delBatch.commit();
        }
      }
    }

    // 5. Rebalance Trial vs VIP per country rules
    await rebalanceCountryTiers();

    const nowTs = Date.now();
    await sysRef.set({ lastScrapeAt: nowTs }, { merge: true });

    return NextResponse.json({
      success: true,
      scannedPosts: extracted.length,
      addedCount,
      deletedOldBatchServers,
      lastScrapeAt: nowTs,
    });
  } catch (e) {
    console.error("Cron Scrape Error:", e);
    return NextResponse.json(
      { success: false, message: "Server စစ်ဆေးရာတွင် အမှားအယွင်းရှိနေပါသည်။" },
      { status: 500 }
    );
  }
}
