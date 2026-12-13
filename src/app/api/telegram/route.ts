import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const CHANNEL_ID = process.env.TELEGRAM_CHANNEL_ID!;
const MINI_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://kmmrvpn-two.vercel.app/";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // A. Telegram Bot Webhook Update (/start command)
    if (body.message) {
      const chatId = body.message.chat?.id;
      const text = (body.message.text || "").trim();
      const firstName = body.message.from?.first_name || "User";

      if (chatId && text.startsWith("/start")) {
        const welcomeText =
          `မင်္ဂလာပါ <b>${firstName}</b> 👋\n\n` +
          `🛡️ <b>K-MMR VPN</b> မှ ကြိုဆိုပါတယ်။\n` +
          `• မြန်နှုန်းမြင့် Outline နှင့် V2Ray Server များ\n` +
          `• User အသစ်များအတွက် <b>၃ ရက် Free Trial</b>\n\n` +
          `အောက်ပါ ခလုတ်ကို နှိပ်ပြီး VPN စတင်အသုံးပြုနိုင်ပါပြီ 👇`;

        await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: welcomeText,
            parse_mode: "HTML",
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: "🚀 Open K-MMR VPN",
                    web_app: { url: MINI_APP_URL },
                  },
                ],
              ],
            },
          }),
        });
      }
      return NextResponse.json({ ok: true });
    }

    // B. Internal Mini App API Actions
    const { action } = body;

    if (action === "check_sub") {
      const { tgId } = body;
      if (!tgId) {
        return NextResponse.json({ isSubscribed: false }, { status: 400 });
      }

      const url = `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(
        CHANNEL_ID
      )}&user_id=${encodeURIComponent(tgId)}`;

      const res = await fetch(url);
      const data = await res.json();

      if (data.ok && data.result) {
        const status = data.result.status;
        const isMember = ["creator", "administrator", "member"].includes(status);
        return NextResponse.json({ isSubscribed: isMember, status });
      }

      return NextResponse.json({ isSubscribed: false, error: data.description });
    }

    if (action === "send_message") {
      const { targetTgId, messageText, buttonText, buttonUrl } = body;

      if (!messageText) {
        return NextResponse.json({ error: "Message text required" }, { status: 400 });
      }

      let targetIds: string[] = [];
      if (targetTgId === "ALL") {
        const usersSnap = await adminDb.collection("users").get();
        usersSnap.forEach((doc) => targetIds.push(doc.id));
      } else {
        targetIds = [String(targetTgId).trim()];
      }

      let replyMarkup: any = undefined;
      if (buttonText && buttonUrl) {
        const cleanUrl = buttonUrl.trim();
        const isTelegramLink =
          cleanUrl.startsWith("https://t.me/") || cleanUrl.startsWith("tg://");

        const inlineButton = isTelegramLink
          ? { text: buttonText, url: cleanUrl }
          : { text: buttonText, web_app: { url: cleanUrl } };

        replyMarkup = {
          inline_keyboard: [[inlineButton]],
        };
      }

      let sentCount = 0;
      for (const chatId of targetIds) {
        const payload: any = {
          chat_id: chatId,
          text: messageText,
          parse_mode: "HTML",
        };
        if (replyMarkup) payload.reply_markup = replyMarkup;

        const sendRes = await fetch(
          `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        const sendData = await sendRes.json();
        if (sendData.ok) sentCount++;
      }

      return NextResponse.json({ success: true, sentCount });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Telegram API Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
