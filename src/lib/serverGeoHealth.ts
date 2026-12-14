import net from "net";
import tls from "tls";

export interface ServerHostPort {
  host: string;
  port: number;
  isTls?: boolean;
  sni?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z0-9-]{2,}$/i;

const SS_CIPHERS = new Set([
  "none", "table", "rc4", "rc4-md5",
  "aes-128-cfb", "aes-192-cfb", "aes-256-cfb",
  "aes-128-ctr", "aes-192-ctr", "aes-256-ctr",
  "bf-cfb", "camellia-128-cfb", "camellia-192-cfb", "camellia-256-cfb",
  "cast5-cfb", "des-cfb", "idea-cfb", "rc2-cfb", "seed-cfb",
  "salsa20", "chacha20", "chacha20-ietf", "chacha20-ietf-poly1305", "xchacha20-ietf-poly1305",
  "aes-128-gcm", "aes-192-gcm", "aes-256-gcm",
  "2022-blake3-aes-128-gcm", "2022-blake3-aes-256-gcm", "2022-blake3-chacha20-poly1305",
]);

const COUNTRY_CODE_TO_FLAG: Record<string, string> = {
  SG: "🇸🇬", JP: "🇯🇵", KR: "🇰🇷", HK: "🇭🇰", US: "🇺🇸", DE: "🇩🇪",
  GB: "🇬🇧", TH: "🇹🇭", MY: "🇲🇾", IN: "🇮🇳", NL: "🇳🇱", FR: "🇫🇷",
  TW: "🇹🇼", VN: "🇻🇳", ID: "🇮🇩", LK: "🇱🇰", CA: "🇨🇦", AU: "🇦🇺",
  RU: "🇷🇺", TR: "🇹🇷", AE: "🇦🇪", CH: "🇨🇭", SE: "🇸🇪", FI: "🇫🇮",
  PL: "🇵🇱", BR: "🇧🇷",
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
    const normalized = b64.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    return Buffer.from(normalized, "base64").toString("utf-8");
  } catch {
    return "";
  }
}

function isIPv4(h: string): boolean {
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  return !!m && m.slice(1).every((x) => Number(x) <= 255);
}

function isIPv6(h: string): boolean {
  return h.includes(":") && /^[0-9a-f:.]+$/i.test(h);
}

function isIP(h: string): boolean {
  return isIPv4(h) || isIPv6(h);
}

function isPrivateOrLocalHost(h: string): boolean {
  if (!h) return true;
  if (/^(localhost|0\.0\.0\.0|127\.|::1$)/i.test(h)) return true;
  if (isIPv4(h)) {
    const parts = h.split(".").map(Number);
    const [a, b] = parts;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  if (isIPv6(h)) {
    const low = h.toLowerCase();
    if (
      low.startsWith("fc") ||
      low.startsWith("fd") ||
      low.startsWith("fe8") ||
      low.startsWith("fe9") ||
      low.startsWith("fea") ||
      low.startsWith("feb")
    ) {
      return true;
    }
  }
  return false;
}

function isValidHostAndPort(host: string, port: number): boolean {
  if (!host || isPrivateOrLocalHost(host)) return false;
  if (!isIP(host) && !DOMAIN_RE.test(host)) return false;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  return true;
}

export function extractHostPortFromKey(rawKey: string): ServerHostPort | null {
  try {
    const trimmed = rawKey.trim();
    const hashIdx = trimmed.indexOf("#");
    const baseUri = hashIdx !== -1 ? trimmed.slice(0, hashIdx) : trimmed;
    const lower = baseUri.toLowerCase();

    // 1. VMess
    if (lower.startsWith("vmess://")) {
      const decoded = safeDecodeBase64(baseUri.slice(8));
      const obj = JSON.parse(decoded);
      const host = String(obj.add || "").trim().replace(/^\[|\]$/g, "");
      const port = Number(obj.port);
      const id = String(obj.id || "").trim();
      if (!isValidHostAndPort(host, port)) return null;
      if (!UUID_RE.test(id)) return null;
      const isTls = String(obj.tls || "").toLowerCase() === "tls";
      const sni = String(obj.sni || obj.host || host).trim();
      return { host, port, isTls, sni };
    }

    // 2. Shadowsocks (ss://)
    if (lower.startsWith("ss://")) {
      const withoutScheme = baseUri.slice(5);
      const qIdx = withoutScheme.indexOf("?");
      const cleanPart = qIdx !== -1 ? withoutScheme.slice(0, qIdx) : withoutScheme;
      const atIdx = cleanPart.indexOf("@");
      let authPart = "";
      let hostPortPart = "";

      if (atIdx !== -1) {
        const rawAuth = cleanPart.slice(0, atIdx);
        hostPortPart = cleanPart.slice(atIdx + 1);
        authPart = rawAuth.includes(":") ? rawAuth : safeDecodeBase64(decodeURIComponent(rawAuth));
      } else {
        const decoded = safeDecodeBase64(cleanPart);
        const decAt = decoded.lastIndexOf("@");
        if (decAt !== -1) {
          authPart = decoded.slice(0, decAt);
          hostPortPart = decoded.slice(decAt + 1);
        }
      }

      const colonIdx = authPart.indexOf(":");
      const method = colonIdx !== -1 ? authPart.slice(0, colonIdx).toLowerCase().trim() : "";
      const password = colonIdx !== -1 ? authPart.slice(colonIdx + 1) : "";
      if (!method || !SS_CIPHERS.has(method) || !password) return null;

      const hpColon = hostPortPart.lastIndexOf(":");
      if (hpColon === -1) return null;
      const host = hostPortPart.slice(0, hpColon).trim().replace(/^\[|\]$/g, "");
      const port = Number(hostPortPart.slice(hpColon + 1));
      if (!isValidHostAndPort(host, port)) return null;

      return { host, port, isTls: false };
    }

    // 3. VLESS / Trojan
    if (lower.startsWith("vless://") || lower.startsWith("trojan://")) {
      const url = new URL(baseUri);
      const host = url.hostname.replace(/^\[|\]$/g, "");
      const port = Number(url.port) || 443;
      const id = decodeURIComponent(url.username || "").trim();

      if (!isValidHostAndPort(host, port)) return null;
      if (lower.startsWith("vless://") && !UUID_RE.test(id)) return null;
      if (lower.startsWith("trojan://") && !id) return null;

      const sec = (url.searchParams.get("security") || "").toLowerCase();
      const isTls =
        lower.startsWith("trojan://") || sec === "tls" || sec === "reality" || port === 443;
      const sni =
        url.searchParams.get("sni") ||
        url.searchParams.get("peer") ||
        url.searchParams.get("host") ||
        host;

      return { host, port, isTls, sni };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Cloudflare DNS-over-HTTPS (DoH) ဖြင့် Domain ရှိ/မရှိ စစ်ဆေးခြင်း
 */
async function checkDomainDns(host: string): Promise<"ok" | "dead" | "unknown"> {
  if (isIP(host)) return "ok";
  try {
    for (const type of ["A", "AAAA"]) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        {
          headers: { accept: "application/dns-json" },
          signal: controller.signal,
          cache: "no-store",
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      // Status 3 = NXDOMAIN (Domain လုံးဝမရှိတော့ပါ)
      if (data.Status === 3) return "dead";
      if (data.Status === 0 && Array.isArray(data.Answer)) {
        const hasRecord = data.Answer.some((a: any) => a.type === 1 || a.type === 28);
        if (hasRecord) return "ok";
      }
    }
    return "dead";
  } catch {
    return "unknown";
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

function singleTcpConnect(
  host: string,
  port: number,
  timeoutMs: number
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

function singleTlsProbe(
  host: string,
  port: number,
  sni: string,
  timeoutMs: number
): Promise<{ alive: boolean; ping: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let settled = false;

    const finish = (alive: boolean, sock?: tls.TLSSocket) => {
      if (settled) return;
      settled = true;
      if (sock) sock.destroy();
      resolve({ alive, ping: alive ? Math.max(15, Date.now() - start) : 9999 });
    };

    try {
      const socket = tls.connect(
        {
          host,
          port,
          servername: isIP(sni) ? undefined : sni,
          rejectUnauthorized: false,
          timeout: timeoutMs,
        },
        () => finish(true, socket)
      );

      socket.setTimeout(timeoutMs);
      socket.once("timeout", () => finish(false, socket));
      socket.once("error", () => finish(false, socket));
    } catch {
      finish(false);
    }
  });
}

/**
 * Dual-Probe Health Check:
 * 1. Domain ဖြစ်ပါက Cloudflare DoH DNS ဖြင့် အရင်စစ်မည်
 * 2. Port 443/TLS ဖြစ်ပါက TLS Handshake ဖြင့် စစ်ပြီး မရပါက TCP Fallback စစ်မည်
 * 3. အောင်မြင်ပါက 2 ကြိမ်တိုင်းပြီး အကောင်းဆုံး Ping (ms) ကို ပြန်ပေးမည်
 */
export async function checkTcpPing(
  host: string,
  port: number,
  timeoutMs = 3500
): Promise<{ alive: boolean; ping: number }> {
  // 1. DNS Check for domain hosts
  if (!isIP(host)) {
    const dnsState = await checkDomainDns(host);
    if (dnsState === "dead") {
      return { alive: false, ping: 9999 };
    }
  }

  const useTlsFirst = port === 443 || port === 8443 || port === 2053 || port === 2083 || port === 2087 || port === 2096;

  const probeOnce = async () => {
    if (useTlsFirst) {
      const tlsRes = await singleTlsProbe(host, port, host, timeoutMs);
      if (tlsRes.alive) return tlsRes;
    }
    return singleTcpConnect(host, port, timeoutMs);
  };

  // First probe
  const first = await probeOnce();
  if (!first.alive) {
    return { alive: false, ping: 9999 };
  }

  // Second probe to get accurate minimum latency (just like mehdirzfx sub-checker)
  const second = await probeOnce();
  const bestPing = second.alive ? Math.min(first.ping, second.ping) : first.ping;

  return { alive: true, ping: bestPing };
}
