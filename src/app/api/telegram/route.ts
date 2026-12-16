import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const FORCE_CHANNEL = process.env.FORCE_JOIN_CHANNEL || "@Farah_VPN";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body;

    // 1. Check Channel Subscription
    if (action === "check_sub") {
      const tgId = String(body.tgId || "").trim();
      if (!tgId || !BOT_TOKEN) {
        return NextResponse.json({ isSubscribed: false });
      }

      const sysSnap = await adminDb.collection("settings").doc("global").get();
      const channelSetting = sysSnap.exists ? String(sysSnap.data()?.channelLink || "") : "";
      let chatId = FORCE_CHANNEL;
      if (channelSetting.includes("t.me/") && !channelSetting.includes("+")) {
        const slug = channelSetting.split("t.me/")[1]?.split("/")[0]?.split("?")[0];
        if (slug) chatId = `@${slug}`;
      }

      const url = `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(
        chatId
      )}&user_id=${encodeURIComponent(tgId)}`;
      const res = await fetch(url);
      const data = await res.json();
      const status = data?.result?.status;
      const isSubscribed = ["creator", "administrator", "member"].includes(status);

      return NextResponse.json({ isSubscribed });
    }

    // 2. Send Bot Message (Text or Photo + Inline WebApp / URL Button)
    if (action === "send_message") {
      if (!BOT_TOKEN) {
        return NextResponse.json(
          { success: false, error: "TELEGRAM_BOT_TOKEN မထည့်ရသေးပါ။" },
          { status: 500 }
        );
      }

      const targetTgId = String(body.targetTgId || "").trim();
      const messageText = String(body.messageText || "").trim();
      const imageUrl = String(body.imageUrl || "").trim();
      const buttonText = String(body.buttonText || "").trim();
      const buttonUrl = String(body.buttonUrl || "").trim();

      if (!messageText && !imageUrl) {
        return NextResponse.json(
          { success: false, error: "စာသား သို့မဟုတ် ပုံ ထည့်သွင်းပါ။" },
          { status: 400 }
        );
      }

      let recipientIds: string[] = [];
      if (targetTgId.toUpperCase() === "ALL") {
        const usersSnap = await adminDb.collection("users").get();
        recipientIds = usersSnap.docs
          .map((d) => String(d.data().tgId || d.id))
          .filter(Boolean);
      } else {
        recipientIds = targetTgId
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean);
      }

      const replyMarkup =
        buttonText && buttonUrl
          ? {
              inline_keyboard: [
                [
                  buttonUrl.startsWith("https://")
                    ? { text: buttonText, web_app: { url: buttonUrl } }
                    : { text: buttonText, url: buttonUrl },
                ],
              ],
            }
          : undefined;

      let sentCount = 0;
      let failedCount = 0;

      for (const chatId of recipientIds) {
        try {
          let tgRes: Response;

          if (imageUrl) {
            // Support Data URL (uploaded file) or HTTPS Image URL
            if (imageUrl.startsWith("data:image/")) {
              const matches = imageUrl.match(/^data:(image\/\w+);base64,(.+)$/);
              if (matches) {
                const mime = matches[1];
                const ext = mime.split("/")[1] || "jpg";
                const buffer = Buffer.from(matches[2], "base64");
                const formData = new FormData();
                formData.append("chat_id", chatId);
                formData.append("photo", new Blob([buffer], { type: mime }), `broadcast.${ext}`);
                if (messageText) formData.append("caption", messageText);
                if (replyMarkup) formData.append("reply_markup", JSON.stringify(replyMarkup));

                tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, {
                  method: "POST",
                  body: formData,
                });
              } else {
                failedCount++;
                continue;
              }
            } else {
              tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  chat_id: chatId,
                  photo: imageUrl,
                  caption: messageText,
                  reply_markup: replyMarkup,
                }),
              });
            }
          } else {
            tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                text: messageText,
                reply_markup: replyMarkup,
              }),
            });
          }

          const tgJson = await tgRes.json();
          if (tgJson.ok) sentCount++;
          else failedCount++;
        } catch {
          failedCount++;
        }
      }

      return NextResponse.json({ success: true, sentCount, failedCount });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    console.error("Telegram API Error:", e);
    return NextResponse.json({ error: "Server Error" }, { status: 500 });
  }
}
