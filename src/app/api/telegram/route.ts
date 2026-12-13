import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const CHANNEL_ID = process.env.TELEGRAM_CHANNEL_ID!;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body;

    // 1. Check Channel Membership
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

    // 2. Send Message (Broadcast or Single User) with Mini App WebApp Button Support
    if (action === "send_message") {
      const { targetTgId, messageText, buttonText, buttonUrl } = body;

      if (!messageText) {
        return NextResponse.json({ error: "Message text required" }, { status: 400 });
      }

      let targetIds: string[] = [];

      if (targetTgId === "ALL") {
        const usersSnap = await adminDb.collection("users").get();
        usersSnap.forEach((doc) => {
          targetIds.push(doc.id);
        });
      } else {
        targetIds = [String(targetTgId).trim()];
      }

      // If buttonUrl is a web app domain (not t.me), use web_app button so it opens as Telegram Mini App!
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
        if (replyMarkup) {
          payload.reply_markup = replyMarkup;
        }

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
