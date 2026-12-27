import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export const maxDuration = 60; // Vercel timeout ကို ၆၀ စက္ကန့်အထိ တိုးပေးရန်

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
    if (!geminiApiKey) {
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

    // 2. Analyze receipt silently on backend (No "AI" mentioned to user)
    const cleanBase64 = String(imageBase64).replace(/^data:image\/\w+;base64,/, "");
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

        const modelsToTry = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
    let geminiRes: Response | null = null;
    let lastStatus = 500;

    for (const model of modelsToTry) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout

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
                        mime_type: mimeType || "image/jpeg",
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
          geminiRes = res;
          break;
        }
        if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
          geminiRes = res;
          break;
        }
      } catch (e) {
        console.error(`Model ${model} error/timeout:`, e);
      }
    }


    if (!geminiRes || !geminiRes.ok) {
      return NextResponse.json(
        {
          success: false,
          error: `ပြေစာ စစ်ဆေးရာတွင် အခက်အခဲရှိနေပါသည်။ (${lastStatus}) ခေတ္တစောင့်ပြီး ပြန်လည်တင်ပေးပါ။`,
        },
        { status: 500 }
      );
    }
    

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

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
      parsed = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { success: false, error: "ပြေစာပုံကို ဖတ်၍မရပါ။ ကြည်လင်သော Screenshot ပြန်တင်ပေးပါ။" },
        { status: 400 }
      );
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const adminId = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "8856358014";

    // Helper: Send receipt photo directly to Admin Telegram
    const sendPhotoToAdmin = async (caption: string) => {
      if (!botToken || !adminId) return;
      try {
        const buffer = Buffer.from(cleanBase64, "base64");
        const blob = new Blob([buffer], { type: mimeType || "image/jpeg" });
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

    // 3. Check if receipt looks edited / suspicious -> Hold for manual review
    if (parsed.isEditedOrSuspicious) {
      await sendPhotoToAdmin(
        `⚠️ <b>Suspicious Receipt Detected (Held)</b>\n\n` +
          `👤 User ID: <code>${tgId}</code>\n` +
          `📦 Package: ${pkgName}\n` +
          `💰 Amount: ${amount.toLocaleString()} Ks\n` +
          `🧾 TxID: <code>${txId}</code>\n` +
          `📝 Note: ${parsed.note || "-"}\n` +
          `🕒 Time: ${parsed.dateTime || "N/A"}`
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

    // 4. Strict Receiver Name & Phone Last 4 Digits Check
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
          `🧾 TxID: <code>${txId}</code>`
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

    // 5. Strict Note Check: Must contain "မုန့်ဖိုး"
    const requiredNote = (process.env.PAYMENT_REQUIRED_NOTE || "မုန့်ဖိုး").trim();
    const gotNote = (parsed.note || "").trim();

    if (!gotNote.includes(requiredNote)) {
      await sendPhotoToAdmin(
        `⚠️ <b>Note Mismatch (Held)</b>\n\n` +
          `👤 User ID: <code>${tgId}</code>\n` +
          `📦 Package: ${pkgName}\n` +
          `💰 Amount: ${amount.toLocaleString()} Ks\n` +
          `📝 Note in Slip: ${gotNote || "(မပါပါ)"}\n` +
          `🧾 TxID: <code>${txId}</code>`
      );
      return NextResponse.json(
        {
          success: false,
          error:
            'ငွေလွှဲပြေစာ၏ Note တွင် "မုန့်ဖိုး" ဟု ရေးသားထားခြင်း မရှိပါ။ Admin ထံ ဆက်သွယ်ပေးပါ။',
        },
        { status: 400 }
      );
    }

    // 6. Check amount
    if (amount < requiredAmount) {
      return NextResponse.json(
        {
          success: false,
          error: `လွှဲငွေပမာဏ မလုံလောက်ပါ။ ပြေစာတွင် ${amount.toLocaleString()} Ks သာ တွေ့ရပါသည်။ (${requiredAmount.toLocaleString()} Ks လွှဲရန် လိုအပ်ပါသည်)`,
        },
        { status: 400 }
      );
    }

    // 7. Check duplicate Transaction ID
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

    // 8. Save verified slip & upgrade user to VIP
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

    // 9. Notify Admin with Receipt Photo
    await sendPhotoToAdmin(
      `✅ <b>Auto Payment Approved!</b>\n\n` +
        `👤 User ID: <code>${tgId}</code>\n` +
        `📦 Package: ${pkgName}\n` +
        `💰 Amount: ${amount.toLocaleString()} Ks (${parsed.app || "Pay"})\n` +
        `👥 Receiver: ${parsed.receiverName} (${parsed.receiverPhone})\n` +
        `📝 Note: ${gotNote}\n` +
        `🧾 TxID: <code>${txId}</code>\n` +
        `🕒 Time: ${parsed.dateTime || "N/A"}`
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
