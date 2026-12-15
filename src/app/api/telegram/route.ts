import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || "").trim();

async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: any
) {
  if (!BOT_TOKEN) return;
  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      }),
    });
  } catch (e) {
    console.error("Send Telegram Message Error:", e);
  }
}

/**
 * Env Variable (TELEGRAM_CHANNEL_ID) နှင့် Firestore settings/global -> channelLink
 * နှစ်ခုလုံးမှ စစ်ဆေးရမည့် Channel Target ID / @username များကို စုစည်းပေးခြင်း
 */
async function resolveChannelTargets(): Promise<string[]> {
  const targets: string[] = [];
  const envChannel = (process.env.TELEGRAM_CHANNEL_ID || "").trim();
  if (envChannel) {
    targets.push(envChannel);
  }

  try {
    const sysSnap = await adminDb.collection("settings").doc("global").get();
    const savedLink = String(sysSnap.data()?.channelLink || "").trim();

    if (savedLink) {
      // Private invite link (https://t.me/+xxxx) မဟုတ်မှသာ @username ထုတ်ယူမည်
      if (!savedLink.includes("/+") && !savedLink.includes("joinchat")) {
        const extracted = savedLink
          .replace(/^https?:\/\/(t\.me|telegram\.me)\/(s\/)?/i, "")
          .replace(/^@/, "")
          .split("/")[0]
          .split("?")[0]
          .trim();

        if (extracted) {
          const formatted = /^-?\d+$/.test(extracted)
            ? extracted
            : `@${extracted}`;
          if (!targets.includes(formatted)) {
            targets.push(formatted);
          }
        }
      }
    }
  } catch (e) {
    console.error("Resolve Channel Targets Error:", e);
  }

  return targets;
}

/**
 * User တစ်ဦး Channel Join ထားခြင်း ရှိ/မရှိ စစ်ဆေးပေးသည့် Helper
 */
async function verifyUserChannelMembership(tgId: string): Promise<{
  isSubscribed: boolean;
  status?: string;
  checkedTarget?: string;
  error?: string;
}> {
  if (!BOT_TOKEN) {
    return { isSubscribed: false, error: "TELEGRAM_BOT_TOKEN မသတ်မှတ်ရသေးပါ။" };
  }

  const targets = await resolveChannelTargets();
  if (!targets.length) {
    return {
      isSubscribed: false,
      error: "TELEGRAM_CHANNEL_ID သို့မဟုတ် Channel Link မသတ်မှတ်ရသေးပါ။",
    };
  }

  let lastError = "";
  for (const chatId of targets) {
    try {
      const url = `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(
        chatId
      )}&user_id=${encodeURIComponent(tgId)}`;

      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();

      if (data.ok && data.result) {
        const status = String(data.result.status || "");
        const isMember = [
          "creator",
          "administrator",
          "member",
          "restricted",
        ].includes(status);

        if (isMember) {
          return { isSubscribed: true, status, checkedTarget: chatId };
        }
        lastError = `User status in ${chatId}: ${status}`;
      } else {
        lastError = `${chatId}: ${data.description || "getChatMember failed"}`;
      }
    } catch (err: any) {
      lastError = err?.message || "Network error checking channel";
    }
  }

  return { isSubscribed: false, error: lastError };
}

/**
 * POST Handler:
 * 1. Mini App Frontend မှ { action: "check_sub", tgId } ခေါ်ဆိုခြင်း
 * 2. Telegram Bot Webhook Update များ လက်ခံခြင်း
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    // ---------------------------------------------------------
    // A. Mini App Channel Join Verification
    // ---------------------------------------------------------
    if (body?.action === "check_sub") {
      const tgId = String(body.tgId || "").trim();
      if (!tgId) {
        return NextResponse.json(
          { isSubscribed: false, error: "Missing tgId" },
          { status: 400 }
        );
      }

      const result = await verifyUserChannelMembership(tgId);
      return NextResponse.json(result);
    }

    // ---------------------------------------------------------
    // B. Telegram Bot Webhook Updates (/start, /stats, etc.)
    // ---------------------------------------------------------
    const message = body?.message;
    if (message && message.chat && message.from) {
      const chatId = message.chat.id;
      const fromId = String(message.from.id);
      const text = String(message.text || "").trim();
      const firstName = message.from.first_name || "User";
      const username = message.from.username || "";

      // Log / Upsert bot user for accurate user counting
      await adminDb
        .collection("bot_users")
        .doc(fromId)
        .set(
          {
            tgId: fromId,
            firstName,
            username,
            lastActiveAt: Date.now(),
          },
          { merge: true }
        );

      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || "https://kmmrvpn-two.vercel.app";

      const sysSnap = await adminDb.collection("settings").doc("global").get();
      const channelLink =
        sysSnap.data()?.channelLink || "https://t.me/kmmrvpn";

      if (text.startsWith("/start")) {
        const welcomeText =
          `👋 မင်္ဂလာပါ <b>${firstName}</b>!\n\n` +
          `🚀 <b>K-MMR VPN</b> မှ ကြိုဆိုပါတယ်။\n` +
          `• မြန်နှုန်းမြင့် V2Ray & Outline Server များ\n` +
          `• 3-Day Free Trial နှင့် VIP Plan များ\n` +
          `• Auto-Switch Server Failover စနစ်\n\n` +
          `အသုံးပြုရန် အောက်ပါ <b>Open K-MMR VPN</b> ခလုတ်ကို နှိပ်ပါ 👇`;

        await sendTelegramMessage(chatId, welcomeText, {
          inline_keyboard: [
            [
              {
                text: "🚀 Open K-MMR VPN",
                web_app: { url: appUrl },
              },
            ],
            [
              {
                text: "📢 Join Official Channel",
                url: channelLink,
              },
            ],
          ],
        });
      } else if (text === "/stats") {
        const adminIds = (process.env.ADMIN_TG_IDS || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        if (adminIds.includes(fromId)) {
          const [botUsersSnap, appUsersSnap, serversSnap] = await Promise.all([
            adminDb.collection("bot_users").get(),
            adminDb.collection("users").get(),
            adminDb.collection("servers").get(),
          ]);

          await sendTelegramMessage(
            chatId,
            `📊 <b>K-MMR VPN Bot Stats</b>\n\n` +
              `🤖 Bot Users: <b>${botUsersSnap.size}</b>\n` +
              `📱 Mini App Users: <b>${appUsersSnap.size}</b>\n` +
              `🌐 Active Servers: <b>${serversSnap.size}</b>`
          );
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Telegram API Route Error:", error);
    return NextResponse.json(
      { ok: false, isSubscribed: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}

/**
 * GET Handler: Browser သို့မဟုတ် URL Query မှ တိုက်ရိုက် စစ်ဆေးလိုပါက
 * ဥပမာ: /api/telegram?tgId=123456789
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tgId = (searchParams.get("tgId") || "").trim();

  if (!tgId) {
    return NextResponse.json({ status: "Telegram API Active" });
  }

  const result = await verifyUserChannelMembership(tgId);
  return NextResponse.json(result);
}
