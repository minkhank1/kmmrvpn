import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export async function POST(request: Request) {
  try {
    const { tgId, packageId, txInput } = await request.json();
    const cleanTx = String(txInput || "").replace(/\D/g, "");

    if (!tgId || !packageId || cleanTx.length < 6) {
      return NextResponse.json(
        { success: false, error: "Transaction ID နောက်ဆုံး ၆ လုံး အနည်းဆုံး ထည့်ပါ။" },
        { status: 400 }
      );
    }

    const txLast6 = cleanTx.slice(-6);

    // 1. Get selected package price & days
    const pkgSnap = await adminDb.collection("packages").doc(packageId).get();
    if (!pkgSnap.exists) {
      return NextResponse.json({ success: false, error: "Package မတွေ့ပါ။" }, { status: 404 });
    }
    const pkg = pkgSnap.data() || {};
    const requiredAmount = Number(pkg.price) || 0;
    const pkgDays = Number(pkg.days) || 30;
    const pkgName = String(pkg.name || `${pkgDays} Days VIP`);

    // 2. Search matching unused payment
    const paySnap = await adminDb
      .collection("incoming_payments")
      .where("txLast6", "==", txLast6)
      .where("used", "==", false)
      .get();

    if (paySnap.empty) {
      return NextResponse.json(
        {
          success: false,
          error:
            "ဤ Transaction ID ဖြင့် ငွေဝင်မှတ်တမ်း မတွေ့သေးပါ။ (သို့မဟုတ် အသုံးပြုပြီးသား ဖြစ်နိုင်ပါသည်)",
        },
        { status: 404 }
      );
    }

    const matchedDoc = paySnap.docs.find((d) => Number(d.data().amount) >= requiredAmount);
    if (!matchedDoc) {
      return NextResponse.json(
        {
          success: false,
          error: `လွှဲငွေပမာဏ မလုံလောက်ပါ။ ${requiredAmount.toLocaleString()} ကျပ် လွှဲရန် လိုအပ်ပါသည်။`,
        },
        { status: 400 }
      );
    }

    // 3. Mark payment as used & upgrade user to VIP
    await matchedDoc.ref.update({
      used: true,
      usedByTgId: String(tgId),
      usedAt: Date.now(),
      packageId,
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

    // 4. Notify Admin via Telegram Bot
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const adminId = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "8856358014";
    if (botToken && adminId) {
      const msg =
        `✅ <b>Auto Payment Approved!</b>\n\n` +
        `👤 User ID: <code>${tgId}</code>\n` +
        `📦 Package: ${pkgName}\n` +
        `💰 Amount: ${Number(matchedDoc.data().amount).toLocaleString()} Ks\n` +
        `🧾 TxID: <code>${txLast6}</code>`;
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: adminId, text: msg, parse_mode: "HTML" }),
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: `🎉 ${pkgName} အတွက် VIP သက်တမ်း +${pkgDays} ရက် အလိုအလျောက် ဖွင့်ပေးပြီးပါပြီ!`,
      newExpireAt,
    });
  } catch (err) {
    console.error("Verify Payment Error:", err);
    return NextResponse.json({ success: false, error: "စစ်ဆေးရာတွင် အမှားအယွင်းရှိနေပါသည်။" }, { status: 500 });
  }
}
