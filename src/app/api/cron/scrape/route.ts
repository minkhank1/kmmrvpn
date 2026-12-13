import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { extractAllKeysFromText, getCanonicalKeyBase } from "@/lib/keyParser";
import { extractHostPortFromKey, lookupGeoByHost } from "@/lib/serverGeoHealth";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const isForce = searchParams.get("force") === "true";

    const settingsRef = adminDb.collection("settings").doc("global");
    const settingsSnap = await settingsRef.get();
    const settingsData = settingsSnap.data() || {};

    const sourceChannel = settingsData.sourceChannelUsername || "";
    const intervalHours = Number(settingsData.scrapeIntervalHours) || 6;
    const lastScrapeAt = Number(settingsData.lastScrapeAt) || 0;

    if (!sourceChannel) {
      return NextResponse.json(
        { success: false, message: "Source Channel Link / Username မသတ်မှတ်ရသေးပါ။" },
        { status: 200 }
      );
    }

    const intervalMs = intervalHours * 60 * 60 * 1000;
    if (!isForce && lastScrapeAt > 0 && Date.now() - lastScrapeAt < intervalMs - 5 * 60 * 1000) {
      const nextRunMins = Math.ceil((intervalMs - (Date.now() - lastScrapeAt)) / 60000);
      return NextResponse.json({
        success: true,
        skipped: true,
        message: `သတ်မှတ်ထားသော ${intervalHours} နာရီ မပြည့်သေးပါ (နောက်ထပ် ${nextRunMins} မိနစ်အကြာတွင် စစ်ပါမည်)။`,
      });
    }

    const cleanUsername = sourceChannel
      .replace(/^https?:\/\/(t\.me|telegram\.me)\/(s\/)?/i, "")
      .replace(/^@/, "")
      .split("/")[0]
      .split("?")[0]
      .trim();

    if (!cleanUsername || cleanUsername.startsWith("+")) {
      return NextResponse.json(
        {
          success: false,
          message: "Public Channel Username သို့မဟုတ် https://t.me/channelname ဖြစ်ရန်လိုအပ်ပါသည်။",
        },
        { status: 400 }
      );
    }

    const webPreviewUrl = `https://t.me/s/${cleanUsername}`;
    const res = await fetch(webPreviewUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { success: false, message: "Channel ကို ဖတ်၍မရပါ။ Public Channel ဖြစ်ကြောင်း စစ်ဆေးပါ။" },
        { status: 400 }
      );
    }

    const html = await res.text();
    const messageBlocks = html.split('class="tgme_widget_message_wrap');
    if (messageBlocks.length <= 1) {
      return NextResponse.json(
        { success: false, message: "Channel ထဲတွင် ပို့စ်မတွေ့ပါ (သို့) Private Channel ဖြစ်နေပါသည်။" },
        { status: 400 }
      );
    }

    const latest3Blocks = messageBlocks.slice(-3);
    const combinedText = latest3Blocks
      .map((block) =>
        block
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<[^>]+>/g, " ")
          .replace(/&amp;/g, "&")
      )
      .join("\n");

    const parsedKeys = extractAllKeysFromText(combinedText);

    // 1. Delete previous bot-imported servers
    const existingServersSnap = await adminDb.collection("servers").get();
    const deletePromises: Promise<any>[] = [];
    const manualKeyBases = new Set<string>();

    existingServersSnap.forEach((doc) => {
      const data = doc.data();
      if (data.addedBy === "bot") {
        deletePromises.push(doc.ref.delete());
      } else if (data.key) {
        manualKeyBases.add(getCanonicalKeyBase(data.key));
      }
    });

    await Promise.all(deletePromises);

    // 2. GeoIP cache so same host doesn't query twice
    const geoCache = new Map<string, { flag: string; country: string } | null>();
    let addedCount = 0;
    const countryCounters: Record<string, number> = {};

    for (const item of parsedKeys) {
      if (manualKeyBases.has(item.canonicalBase)) continue;
      manualKeyBases.add(item.canonicalBase);

      let finalFlag = item.flag;
      let finalCountry = item.country;
      let finalKey = item.formattedKey;

      // If flag/country wasn't found in link text/base64, lookup IP/Domain location
      if (finalCountry === "Global Server" || finalFlag === "🌐") {
        const hp = extractHostPortFromKey(item.canonicalBase);
        if (hp?.host) {
          if (!geoCache.has(hp.host)) {
            geoCache.set(hp.host, await lookupGeoByHost(hp.host));
          }
          const geo = geoCache.get(hp.host);
          if (geo) {
            finalFlag = geo.flag;
            finalCountry = geo.country;
            const hashIdx = finalKey.indexOf("#");
            const baseOnly = hashIdx !== -1 ? finalKey.slice(0, hashIdx) : finalKey;
            finalKey = `${baseOnly}#${encodeURIComponent(
              `${finalFlag} Join Telegram @kmmrvpn ${finalFlag}`
            )}`;
          }
        }
      }

      countryCounters[finalCountry] = (countryCounters[finalCountry] || 0) + 1;
      const serverName = `${finalCountry} VIP #${countryCounters[finalCountry]}`;

      await adminDb.collection("servers").add({
        name: serverName,
        country: finalCountry,
        flag: finalFlag,
        category: item.category,
        tier: "premium",
        key: finalKey,
        ping: 75,
        addedBy: "bot",
        createdAt: Date.now(),
      });
      addedCount++;
    }

    await settingsRef.update({ lastScrapeAt: Date.now() });

    return NextResponse.json({
      success: true,
      scannedPosts: latest3Blocks.length,
      addedCount,
    });
  } catch (error) {
    console.error("Channel Scrape Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
