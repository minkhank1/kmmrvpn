import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const secret = searchParams.get("secret") || "";
    const expectedSecret = process.env.PAYMENT_WEBHOOK_SECRET || "";

    if (!expectedSecret || secret !== expectedSecret) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const rawText = String(body.text || body.message || "").trim();
    const appName = String(body.app || "Payment").trim();

    if (!rawText) {
      return NextResponse.json({ success: false, error: "Empty notification" }, { status: 400 });
    }

    // Extract Amount (supports e.g. "5,000 Ks", "5000 MMK", "5,000.00")
    const amountMatch = rawText.replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)\s*(?:ks|mmk|kyat)?/i);
    const amount = amountMatch ? Math.floor(Number(amountMatch[1])) : 0;

    // Extract Transaction ID (last 6-20 digits)
    const txMatches = rawText.match(/\d{6,20}/g);
    const fullTxId = txMatches ? txMatches[txMatches.length - 1] : "";
    const txLast6 = fullTxId ? fullTxId.slice(-6) : "";

    if (!txLast6 || amount <= 0) {
      // Save unparsed raw log for debugging in Firestore
      await adminDb.collection("payment_logs").add({
        appName,
        rawText,
        parsed: false,
        createdAt: Date.now(),
      });
      return NextResponse.json({
        success: true,
        parsed: false,
        message: "Saved raw log (could not parse amount/txId)",
      });
    }

    // Save to incoming_payments using fullTxId (or txLast6) to prevent duplicates
    const docId = fullTxId || `${txLast6}_${amount}`;
    await adminDb.collection("incoming_payments").doc(docId).set(
      {
        appName,
        rawText,
        amount,
        fullTxId,
        txLast6,
        used: false,
        createdAt: Date.now(),
      },
      { merge: true }
    );

    return NextResponse.json({
      success: true,
      parsed: true,
      amount,
      txLast6,
    });
  } catch (err) {
    console.error("Payment Webhook Error:", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
