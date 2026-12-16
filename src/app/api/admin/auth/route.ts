import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const inputPass = String(body.passcode || "").trim();
    const inputSecret = String(body.secret || "").trim();

    const expectedSecret = (
      process.env.ADMIN_URL_SECRET ||
      process.env.NEXT_PUBLIC_ADMIN_URL_SECRET ||
      "kmmr-admin-9x72"
    ).trim();

    const expectedPass = (
      process.env.ADMIN_PASSCODE ||
      process.env.NEXT_PUBLIC_ADMIN_PASSCODE ||
      "202699"
    ).trim();

    if (inputSecret && inputSecret !== expectedSecret) {
      return NextResponse.json(
        { success: false, error: "Admin URL Secret မှားယွင်းနေပါသည်။" },
        { status: 403 }
      );
    }

    if (inputPass === expectedPass) {
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: "Admin Passcode မှားယွင်းနေပါသည်။" },
      { status: 401 }
    );
  } catch {
    return NextResponse.json(
      { success: false, error: "Server Error" },
      { status: 500 }
    );
  }
}
