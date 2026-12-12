import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const CHANNEL_ID = "-1005731669949";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // 1. Handle Telegram Bot Webhook (/start command)
    if (body.message) {
      const chatId = body.message.chat.id;
      const text = body.message.text || "";
      const host = request.headers.get("host");
      const webAppUrl = `https://${host}`;

      if (text.startsWith("/start")) {
        await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: "🛡️ *K-MMR VPN မှ ကြိုဆိုပါတယ်!*\n\nမြန်နှုန်းမြင့် လုံခြုံစိတ်ချရသော VPN ဝန်ဆောင်မှုကို အောက်ပါ ခလုတ်မှတစ်ဆင့် အသုံးပြုနိုင်ပါပြီ။",
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [
                [{ text: "🚀 Open K-MMR VPN", web_app: { url: webAppUrl } }],
              ],
            },
          }),
        });
      }
      return NextResponse.json({ ok: true });
    }

    // 2. Check Channel Subscription
    if (body.action === "check_sub") {
      const { tgId } = body;
      const res = await fetch(
        `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${CHANNEL_ID}&user_id=${tgId}`
      );
      const data = await res.json();
      const status = data?.result?.status;
      const isSubscribed = ["member", "administrator", "creator"].includes(status);
      return NextResponse.json({ isSubscribed });
    }

    // 3. Admin Broadcast / Direct Message with Button
    if (body.action === "send_message") {
      const { targetTgId, messageText, buttonText, buttonUrl } = body;
      let targets: string[] = [];

      if (targetTgId === "ALL") {
        const snap = await adminDb.collection("users").get();
        targets = snap.docs.map((d) => d.id);
      } else {
        targets = [targetTgId];
      }

      const replyMarkup =
        buttonText && buttonUrl
          ? {
              inline_keyboard: [[{ text: buttonText, url: buttonUrl }]],
            }
          : undefined;

      let sentCount = 0;
      for (const uid of targets) {
        const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: uid,
            text: messageText,
            parse_mode: "HTML",
            reply_markup: replyMarkup,
          }),
        });
        const jr = await r.json();
        if (jr.ok) sentCount++;
      }

      return NextResponse.json({ success: true, sentCount });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Telegram API Error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
