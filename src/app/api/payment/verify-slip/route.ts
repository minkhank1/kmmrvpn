import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { tgId, packageId, imageBase64, mimeType } = await request.json();

    if (!tgId || !packageId || !imageBase64) {
      return NextResponse.json(
        { success: false, error: "ငွေလွှဲပြေစာ (Screenshot) ပုံကို ရွေးချယ်ပေးပါ။" },
        { status: 400 }
      );
    }

    const geminiApiKey = process.env.GEMINI_API_KEY;
    const groqApiKey = process.env.GROQ_API_KEY;
    const openRouterKey = process.env.OPENROUTER_API_KEY;

    if (!geminiApiKey && !groqApiKey && !openRouterKey) {
      return NextResponse.json(
        { success: false, error: "ငွေပေးချေမှု စစ်ဆေးရေးစနစ် ခေတ္တပြင်ဆင်နေပါသည်။" },
        { status: 500 }
      );
    }

    // 1. Get selected package info from Firestore
    const pkgSnap = await adminDb.collection("packages").doc(packageId).get();
    if (!pkgSnap.exists) {
      return NextResponse.json({ success: false, error: "Package မတွေ့ပါ။" }, { status: 404 });
    }
    const pkg = pkgSnap.data() || {};
    const requiredAmount = Number(pkg.price) || 0;
    const pkgDays = Number(pkg.days) || 30;
    const pkgName = String(pkg.name || `${pkgDays} Days VIP`);

    const cleanBase64 = String(imageBase64).replace(/^data:image\/\w+;base64,/, "");
    const safeMime = mimeType || "image/jpeg";
    const prompt = `Analyze this Myanmar mobile payment receipt (KBZPay, WavePay, AYA Pay, CB Pay, etc.).
Extract the following fields and return ONLY valid JSON with no markdown or extra text:
{
  "isReceipt": boolean,
  "status": "success" | "failed" | "unknown",
  "amount": number,
  "transactionId": "string (digits only, empty if not found)",
  "receiverName": "string",
  "receiverPhone": "string",
  "note": "string (the note/remark/description field on the receipt, exact text including Burmese if present)",
  "dateTime": "string",
  "isEditedOrSuspicious": boolean,
  "app": "string (KBZPay, WavePay, etc.)"
}`;

    let rawText = "";
    let usedProvider = "";
    let lastStatus = 500;
    const errors: string[] = [];

    // ---------------------------------------------------------
    // 1. Gemini API (Primary)
    // ---------------------------------------------------------
    if (geminiApiKey) {
      const geminiModels = ["gemini-3.6-flash", "gemini-flash-latest"];
      for (const model of geminiModels) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 7000);
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: prompt },
                      {
                        inline_data: {
                          mime_type: safeMime,
                          data: cleanBase64,
                        },
                      },
                    ],
                  },
                ],
                generationConfig: {
                  responseMimeType: "application/json",
                  temperature: 0.1,
                },
              }),
            }
          );
          clearTimeout(timeoutId);
          lastStatus = res.status;
          if (res.ok) {
            const data = await res.json();
            const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) {
              rawText = text;
              usedProvider = model;
              break;
            }
          } else {
            errors.push(`${model}:${res.status}`);
          }
        } catch (e) {
          console.error(`Gemini ${model} error:`, e);
          errors.push(`${model}:timeout/err`);
        }
      }
    }

    // ---------------------------------------------------------
    // 2. OpenRouter Free Vision API (Backup 2)
    // ---------------------------------------------------------
    if (!rawText && openRouterKey) {
      const openRouterModels = [
        "google/gemma-4-31b-it:free",
        "google/gemma-4-26b-a4b-it:free",
      ];
      for (const model of openRouterModels) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 9000);
          const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${openRouterKey}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              model,
              temperature: 0.1,
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: prompt },
                    {
                      type: "image_url",
                      image_url: {
                        url: `data:${safeMime};base64,${cleanBase64}`,
                      },
                    },
                  ],
                },
              ],
            }),
          });
          clearTimeout(timeoutId);
          lastStatus = res.status;
          if (res.ok) {
            const data = await res.json();
            const text = data?.choices?.[0]?.message?.content;
            if (text) {
              rawText = text;
              usedProvider = `openrouter:${model}`;
              break;
            }
          } else {
            errors.push(`${model}:${res.status}`);
          }
        } catch (e) {
          console.error(`OpenRouter ${model} error:`, e);
          errors.push(`${model}:timeout/err`);
        }
      }
    }


    // ---------------------------------------------------------
    // 3. Groq Vision API (Backup 1)
    // ---------------------------------------------------------
    if (!rawText && groqApiKey) {
      const groqModels = ["qwen/qwen3.8-27b"];
      for (const model of groqModels) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 7000);
          const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${groqApiKey}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              model,
              temperature: 0.1,
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: prompt },
                    {
                      type: "image_url",
                      image_url: {
                        url: `data:${safeMime};base64,${cleanBase64}`,
                      },
                    },
                  ],
                },
              ],
            }),
          });
          clearTimeout(timeoutId);
          lastStatus = res.status;
          if (res.ok) {
            const data = await res.json();
            const text = data?.choices?.[0]?.message?.content;
            if (text) {
              rawText = text;
              usedProvider = `groq:${model}`;
              break;
            }
          } else {
            errors.push(`${model}:${res.status}`);
          }
        } catch (e) {
          console.error(`Groq ${model} error:`, e);
          errors.push(`${model}:timeout/err`);
        }
      }
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const adminId = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "8856358014";

    const sendPhotoToAdmin = async (caption: string) => {
      if (!botToken || !adminId) return;
      try {
        const buffer = Buffer.from(cleanBase64, "base64");
        const blob = new Blob([buffer], { type: safeMime });
        const formData = new FormData();
        formData.append("chat_id", adminId);
        formData.append("photo", blob, "receipt.jpg");
        formData.append("caption", caption);
        formData.append("parse_mode", "HTML");

        await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
          method: "POST",
          body: formData,
        });
      } catch {}
    };

    // ---------------------------------------------------------
    // 4. Final Fallback: Telegram Admin sendPhoto
    // ---------------------------------------------------------
    if (!rawText) {
      await sendPhotoToAdmin(
        `📩 <b>Manual Review Needed</b>\n\n` +
          `👤 User ID: <code>${tgId}</code>\n` +
          `📦 Package: ${pkgName}\n` +
          `💰 Expected: ${requiredAmount.toLocaleString()} Ks\n` +
          `🛠 Debug: <code>${errors.join(" | ") || lastStatus}</code>`
      );
      return NextResponse.json({
        success: true,
        message:
          "✅ ငွေလွှဲပြေစာကို လက်ခံရရှိပါပြီ။ စစ်ဆေးအတည်ပြုပြီး မကြာမီ VIP ဖွင့်ပေးပါမည်။",
      });
    }

    const cleanedJson = rawText
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .trim();

    let parsed: {
      isReceipt?: boolean;
      status?: string;
      amount?: number;
      transactionId?: string;
      receiverName?: string;
      receiverPhone?: string;
      note?: string;
      dateTime?: string;
      isEditedOrSuspicious?: boolean;
      app?: string;
    } = {};

    try {
      parsed = JSON.parse(cleanedJson);
    } catch {
      return NextResponse.json(
        { success: false, error: "ပြေစာပုံကို ဖတ်၍မရပါ။ ကြည်လင်သော Screenshot ပြန်တင်ပေးပါ။" },
        { status: 400 }
      );
    }

    if (!parsed.isReceipt || parsed.status !== "success") {
      return NextResponse.json(
        {
          success: false,
          error: "အောင်မြင်ပြီးသော ငွေလွှဲပြေစာ (Successful Receipt) မဟုတ်ပါ။",
        },
        { status: 400 }
      );
    }

    const amount = Math.abs(Number(parsed.amount) || 0);
    const txId = String(parsed.transactionId || "").replace(/\D/g, "");

    if (!txId || txId.length < 6) {
      return NextResponse.json(
        {
          success: false,
          error: "Transaction ID ကို ပြေစာတွင် မတွေ့ပါ။ အချက်အလက် အပြည့်အစုံပါသော ပုံတင်ပေးပါ။",
        },
        { status: 400 }
      );
    }

    // Suspicious / Edited check
    if (parsed.isEditedOrSuspicious) {
      await sendPhotoToAdmin(
        `⚠️ <b>Suspicious Receipt Detected (Held)</b>\n\n` +
          `👤 User ID: <code>${tgId}</code>\n` +
          `📦 Package: ${pkgName}\n` +
          `💰 Amount: ${amount.toLocaleString()} Ks\n` +
          `🧾 TxID: <code>${txId}</code>\n` +
          `📝 Note: ${parsed.note || "-"}\n` +
          `🕒 Time: ${parsed.dateTime || "N/A"}\n` +
          `⚙️ Engine: ${usedProvider}`
      );
      return NextResponse.json(
        {
          success: false,
          error:
            "ငွေလွှဲပြေစာကို Admin ဘက်မှ ထပ်မံအတည်ပြု စစ်ဆေးပေးနေပါသည်။ ခေတ္တစောင့်ဆိုင်းပေးပါ (သို့မဟုတ်) Admin ထံ ဆက်သွယ်ပါ။",
        },
        { status: 400 }
      );
    }

    // Receiver Name & Last 4 digits check
    const expectedName = (process.env.PAYMENT_RECEIVER_NAME || "Phoe La Min")
      .trim()
      .toLowerCase();
    const expectedLast4 = (process.env.PAYMENT_RECEIVER_PHONE_LAST4 || "7618").replace(/\D/g, "");
    const gotName = (parsed.receiverName || "").trim().toLowerCase();
    const gotPhone = (parsed.receiverPhone || "").replace(/\D/g, "");

    const nameMatches = Boolean(gotName) && gotName.includes(expectedName);
    const phoneMatches = Boolean(gotPhone) && gotPhone.endsWith(expectedLast4);

    if (!nameMatches || !phoneMatches) {
      await sendPhotoToAdmin(
        `⚠️ <b>Receiver Mismatch (Held)</b>\n\n` +
          `👤 User ID: <code>${tgId}</code>\n` +
          `📦 Package: ${pkgName}\n` +
          `💰 Amount: ${amount.toLocaleString()} Ks\n` +
          `👥 Receiver in Slip: ${parsed.receiverName || "-"} (${parsed.receiverPhone || "-"})\n` +
          `📝 Note: ${parsed.note || "-"}\n` +
          `🧾 TxID: <code>${txId}</code>\n` +
          `⚙️ Engine: ${usedProvider}`
      );
      return NextResponse.json(
        {
          success: false,
          error:
            "ငွေလက်ခံသူ အမည် (Phoe La Min) သို့မဟုတ် ဖုန်းနံပါတ် (09666587618) မကိုက်ညီပါ။ မှန်ကန်သော ပြေစာကို ပြန်လည်တင်ပေးပါ။",
        },
        { status: 400 }
      );
    }

        // Note check ("Pocket Money")
    const requiredNote = (process.env.PAYMENT_REQUIRED_NOTE || "Pocket Money")
      .trim()
      .toLowerCase();
    const gotNote = (parsed.note || "").trim();
    const gotNoteLower = gotNote.toLowerCase();

    if (!gotNoteLower.includes(requiredNote)) {
      await sendPhotoToAdmin(
        `⚠️ <b>Note Mismatch (Held)</b>\n\n` +
          `👤 User ID: <code>${tgId}</code>\n` +
          `📦 Package: ${pkgName}\n` +
          `💰 Amount: ${amount.toLocaleString()} Ks\n` +
          `📝 Note in Slip: ${gotNote || "(မပါပါ)"}\n` +
          `🧾 TxID: <code>${txId}</code>\n` +
          `⚙️ Engine: ${usedProvider}`
      );
      return NextResponse.json(
        {
          success: false,
          error:
            'ငွေလွှဲပြေစာ၏ Note တွင် "Pocket Money" ဟု ရေးသားထားခြင်း မရှိပါ။ Admin ထံ ဆက်သွယ်ပေးပါ။',
        },
        { status: 400 }
      );
    }


    // Amount check
    if (amount < requiredAmount) {
      return NextResponse.json(
        {
          success: false,
          error: `လွှဲငွေပမာဏ မလုံလောက်ပါ။ ပြေစာတွင် ${amount.toLocaleString()} Ks သာ တွေ့ရပါသည်။ (${requiredAmount.toLocaleString()} Ks လွှဲရန် လိုအပ်ပါသည်)`,
        },
        { status: 400 }
      );
    }

    // Duplicate Transaction ID check
    const paymentRef = adminDb.collection("verified_slips").doc(txId);
    const existingSlip = await paymentRef.get();
    if (existingSlip.exists) {
      return NextResponse.json(
        {
          success: false,
          error: "ဤ Transaction ID (ငွေလွှဲပြေစာ) ကို အသုံးပြုပြီးသား ဖြစ်နေပါသည်။",
        },
        { status: 409 }
      );
    }

    // Save verified slip & upgrade user to VIP
    await paymentRef.set({
      txId,
      amount,
      app: parsed.app || "Unknown",
      receiverName: parsed.receiverName || "",
      receiverPhone: parsed.receiverPhone || "",
      note: gotNote,
      dateTime: parsed.dateTime || "",
      tgId: String(tgId),
      packageId,
      pkgName,
      provider: usedProvider,
      verifiedAt: Date.now(),
    });

    const userRef = adminDb.collection("users").doc(String(tgId));
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const currentExpire = Number(userData.expireAt) || 0;
    const baseTime = currentExpire > Date.now() ? currentExpire : Date.now();
    const newExpireAt = baseTime + pkgDays * 86400000;

    await userRef.set(
      {
        isPremium: true,
        isActive: true,
        expireAt: newExpireAt,
        lastPaymentAt: Date.now(),
      },
      { merge: true }
    );

    // Notify Admin with Receipt Photo
    await sendPhotoToAdmin(
      `✅ <b>Auto Payment Approved!</b>\n\n` +
        `👤 User ID: <code>${tgId}</code>\n` +
        `📦 Package: ${pkgName}\n` +
        `💰 Amount: ${amount.toLocaleString()} Ks (${parsed.app || "Pay"})\n` +
        `👥 Receiver: ${parsed.receiverName} (${parsed.receiverPhone})\n` +
        `📝 Note: ${gotNote}\n` +
        `🧾 TxID: <code>${txId}</code>\n` +
        `🕒 Time: ${parsed.dateTime || "N/A"}\n` +
        `⚙️ Engine: ${usedProvider}`
    );

    return NextResponse.json({
      success: true,
      message: `🎉 ${pkgName} အတွက် VIP သက်တမ်း +${pkgDays} ရက် အလိုအလျောက် ဖွင့်ပေးပြီးပါပြီ!`,
      newExpireAt,
    });
  } catch (err) {
    console.error("Verify Slip Error:", err);
    return NextResponse.json(
      { success: false, error: "စစ်ဆေးရာတွင် အမှားအယွင်းရှိနေပါသည်။" },
      { status: 500 }
    );
  }
}
