import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  applyCustomRemarkSafe,
  checkTcpPing,
  extractHostPortFromKey,
} from "@/lib/serverGeoHealth";

export async function GET(
  _request: Request,
  { params }: { params: { token: string } }
) {
  try {
    const cleanToken = decodeURIComponent(params.token || "")
      .split("#")[0]
      .trim();

    if (!cleanToken) {
      return new NextResponse("Invalid token", { status: 403 });
    }

    const usersSnap = await adminDb
      .collection("users")
      .where("accessKeyToken", "==", cleanToken)
      .limit(1)
      .get();

    if (usersSnap.empty) {
      return new NextResponse("Invalid or revoked key", { status: 403 });
    }

    const userDoc = usersSnap.docs[0];
    const userData = userDoc.data();
    const isExpired =
      (userData.expireAt || 0) < Date.now() || userData.isActive === false;

    if (isExpired) {
      return new NextResponse("Subscription expired", { status: 403 });
    }

    const allV2raySnap = await adminDb
      .collection("servers")
      .where("category", "==", "v2ray")
      .get();

    const allowedServers = allV2raySnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((s) => userData.isPremium || s.tier === "trial");

    if (!allowedServers.length) {
      return new NextResponse("No servers available", { status: 404 });
    }

    // 1. Check user's currently selected server first
    let chosenServer = allowedServers.find(
      (s) => s.id === userData.selectedV2rayServerId
    );

    if (chosenServer) {
      const parsed = extractHostPortFromKey(chosenServer.key || "");
      const probe = parsed
        ? await checkTcpPing(parsed.host, parsed.port, 2500)
        : { alive: false, ping: 9999 };

      if (!probe.alive) {
        chosenServer = undefined; // Trigger auto-failover
      }
    }

    // 2. Auto-failover to a working server if selected one is dead or unset
    if (!chosenServer) {
      for (const candidate of allowedServers) {
        const parsed = extractHostPortFromKey(candidate.key || "");
        if (!parsed) continue;
        const probe = await checkTcpPing(parsed.host, parsed.port, 2500);
        if (probe.alive) {
          chosenServer = candidate;
          await userDoc.ref.update({ selectedV2rayServerId: candidate.id });
          break;
        }
      }
    }

    // Fallback to first allowed server if all probes timed out
    if (!chosenServer) {
      chosenServer = allowedServers[0];
    }

    // Build output list (put chosenServer at top, followed by remaining allowed servers)
    const orderedServers = [
      chosenServer,
      ...allowedServers.filter((s) => s.id !== chosenServer!.id),
    ];

    const formattedKeys = orderedServers
      .map((srv) => {
        const flag = srv.flag || "🇺🇸";
        return applyCustomRemarkSafe(
          String(srv.key || ""),
          `${flag} Join Telegram @kmmrvpn`
        );
      })
      .filter(Boolean)
      .join("\n");

    const base64Body = Buffer.from(formattedKeys, "utf-8").toString("base64");

    return new NextResponse(base64Body, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "Profile-Title": "K-MMR VPN",
        "Subscription-Userinfo": `expire=${Math.floor(
          (userData.expireAt || Date.now()) / 1000
        )}`,
      },
    });
  } catch (error) {
    console.error("V2Ray Sub Error:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
