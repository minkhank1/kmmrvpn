import net from "net";

export interface ServerHostPort {
  host: string;
  port: number;
}

const COUNTRY_CODE_TO_FLAG: Record<string, string> = {
  SG: "🇸🇬",
  JP: "🇯🇵",
  KR: "🇰🇷",
  HK: "🇭🇰",
  US: "🇺🇸",
  DE: "🇩🇪",
  GB: "🇬🇧",
  TH: "🇹🇭",
  MY: "🇲🇾",
  IN: "🇮🇳",
  NL: "🇳🇱",
  FR: "🇫🇷",
  TW: "🇹🇼",
  VN: "🇻🇳",
  ID: "🇮🇩",
  LK: "🇱🇰",
  CA: "🇨🇦",
  AU: "🇦🇺",
  RU: "🇷🇺",
  TR: "🇹🇷",
  AE: "🇦🇪",
  CH: "🇨🇭",
  SE: "🇸🇪",
  FI: "🇫🇮",
  PL: "🇵🇱",
  BR: "🇧🇷",
};

function codeToFlagEmoji(countryCode: string): string {
  const code = countryCode.toUpperCase().trim();
  if (COUNTRY_CODE_TO_FLAG[code]) return COUNTRY_CODE_TO_FLAG[code];
  if (code.length === 2 && /^[A-Z]{2}$/.test(code)) {
    return String.fromCodePoint(
      ...code.split("").map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
    );
  }
  return "🌐";
}

function safeDecodeBase64(b64: string): string {
  try {
    const normalized = b64.replace(/-/g, "+").replace(/_/g, "/");
    return Buffer.from(normalized, "base64").toString("utf-8");
  } catch {
    return "";
  }
}

export function extractHostPortFromKey(rawKey: string): ServerHostPort | null {
  try {
    const trimmed = rawKey.trim();
    const hashIdx = trimmed.indexOf("#");
    const baseUri = hashIdx !== -1 ? trimmed.slice(0, hashIdx) : trimmed;

    if (baseUri.toLowerCase().startsWith("vmess://")) {
      const decoded = safeDecodeBase64(baseUri.slice(8));
      const obj = JSON.parse(decoded);
      if (obj.add && obj.port) {
        return { host: String(obj.add).trim(), port: Number(obj.port) };
      }
      return null;
    }

    if (baseUri.toLowerCase().startsWith("ss://")) {
      const withoutScheme = baseUri.slice(5);
      const qIdx = withoutScheme.indexOf("?");
      const cleanPart = qIdx !== -1 ? withoutScheme.slice(0, qIdx) : withoutScheme;
      const atIdx = cleanPart.indexOf("@");
      let hostPortPart = "";
      if (atIdx !== -1) {
        hostPortPart = cleanPart.slice(atIdx + 1);
      } else {
        const decoded = safeDecodeBase64(cleanPart);
        const decAt = decoded.indexOf("@");
        if (decAt !== -1) hostPortPart = decoded.slice(decAt + 1);
      }
      const colonIdx = hostPortPart.lastIndexOf(":");
      if (colonIdx !== -1) {
        const host = hostPortPart.slice(0, colonIdx).replace(/^\[|\]$/g, "");
        const port = Number(hostPortPart.slice(colonIdx + 1));
        if (host && port > 0) return { host, port };
      }
      return null;
    }

    // vless:// or trojan://
    const url = new URL(baseUri);
    if (url.hostname) {
      return {
        host: url.hostname.replace(/^\[|\]$/g, ""),
        port: Number(url.port) || 443,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function lookupGeoByHost(
  host: string
): Promise<{ flag: string; country: string } | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(host)}?fields=status,country,countryCode`,
      { signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status === "success" && data.country && data.countryCode) {
      return {
        flag: codeToFlagEmoji(data.countryCode),
        country: data.country,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function checkTcpPing(
  host: string,
  port: number,
  timeoutMs = 3500
): Promise<{ alive: boolean; ping: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (alive: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ alive, ping: alive ? Math.max(15, Date.now() - start) : 9999 });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));

    try {
      socket.connect(port, host);
    } catch {
      finish(false);
    }
  });
}
