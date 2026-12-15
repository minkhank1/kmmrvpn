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
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    return Buffer.from(padded, "base64").toString("utf-8");
  } catch {
    return "";
  }
}

export function applyCustomRemarkSafe(rawKey: string, remarkText: string): string {
  const trimmed = rawKey.trim();
  const hashIdx = trimmed.indexOf("#");
  const baseUri = hashIdx !== -1 ? trimmed.slice(0, hashIdx) : trimmed;
  const lower = baseUri.toLowerCase();
  const encodedRemark = encodeURIComponent(remarkText);

  if (lower.startsWith("vmess://")) {
    try {
      const obj = JSON.parse(safeDecodeBase64(baseUri.slice(8)));
      obj.ps = remarkText;
      return `vmess://${Buffer.from(JSON.stringify(obj), "utf-8").toString("base64")}`;
    } catch {
      return baseUri;
    }
  }

  if (lower.startsWith("ss://")) {
    try {
      const withoutScheme = baseUri.slice(5);
      const qIdx = withoutScheme.indexOf("?");
      const queryPart = qIdx !== -1 ? withoutScheme.slice(qIdx) : "";
      const mainPart = qIdx !== -1 ? withoutScheme.slice(0, qIdx) : withoutScheme;

      if (!mainPart.includes("@")) {
        const decoded = safeDecodeBase64(mainPart);
        const atIdx = decoded.lastIndexOf("@");
        if (atIdx !== -1) {
          const userInfo = decoded.slice(0, atIdx);
          const hostPort = decoded.slice(atIdx + 1);
          const sip002User = Buffer.from(userInfo, "utf-8").toString("base64");
          return `ss://${sip002User}@${hostPort}${queryPart}#${encodedRemark}`;
        }
      }
      return `${baseUri}#${encodedRemark}`;
    } catch {
      return `${baseUri}#${encodedRemark}`;
    }
  }

  return `${baseUri}#${encodedRemark}`;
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

function isValidHostAndPort(host: string, port: number): boolean {
  if (!host) return false;
  if (/^(localhost|0\.0\.0\.0|127\.|::1$)/i.test(host)) return false;
  if (isIPv4(host)) {
    const [a, b] = host.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return false;
    }
  }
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

    if (lower.startsWith("vmess://")) {
      const obj = JSON.parse(safeDecodeBase64(baseUri.slice(8)));
      const host = String(obj.add || "").trim().replace(/^\[|\]$/g, "");
      const port = Number(obj.port);
      const id = String(obj.id || "").trim();
      if (!isValidHostAndPort(host, port) || !UUID_RE.test(id)) return null;
      return { host, port, isTls: String(obj.tls || "").toLowerCase() === "tls", sni: obj.sni || obj.host || host };
    }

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

    if (lower.startsWith("vless://") || lower.startsWith("trojan://")) {
      const url = new URL(baseUri);
      const host = url.hostname.replace(/^\[|\]$/g, "");
      const port = Number(url.port) || 443;
      const id = decodeURIComponent(url.username || "").trim();
      if (!isValidHostAndPort(host, port)) return null;
      if (lower.startsWith("vless://") && !UUID_RE.test(id)) return null;
      if (lower.startsWith("trojan://") && !id) return null;
      const sec = (url.searchParams.get("security") || "").toLowerCase();
      return {
        host,
        port,
        isTls: lower.startsWith("trojan://") || sec === "tls" || sec === "reality" || port === 443,
        sni: url.searchParams.get("sni") || url.searchParams.get("host") || host,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function lookupGeoByHost(host: string): Promise<{ flag: string; country: string } | null> {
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
      return { flag: codeToFlagEmoji(data.countryCode), country: data.country };
    }
    return null;
  } catch {
    return null;
  }
}

async function checkDomainDns(host: string): Promise<"ok" | "dead" | "unknown"> {
  if (isIP(host)) return "ok";
  try {
    for (const type of ["A", "AAAA"]) {
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(3000), cache: "no-store" }
      );
      if (!res.ok) continue;
      const data = await res.json();
      if (data.Status === 3) return "dead";
      if (data.Status === 0 && Array.isArray(data.Answer) && data.Answer.some((a: any) => a.type === 1 || a.type === 28)) {
        return "ok";
      }
    }
    return "dead";
  } catch {
    return "unknown";
  }
}

function singleTcpConnect(host: string, port: number, timeoutMs: number): Promise<{ alive: boolean; ping: number }> {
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
    try { socket.connect(port, host); } catch { finish(false); }
  });
}

function singleTlsProbe(host: string, port: number, timeoutMs: number): Promise<{ alive: boolean; ping: number }> {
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
        { host, port, servername: isIP(host) ? undefined : host, rejectUnauthorized: false, timeout: timeoutMs },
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

export async function checkTcpPing(host: string, port: number, timeoutMs = 3500): Promise<{ alive: boolean; ping: number }> {
  if (!isIP(host)) {
    const dnsState = await checkDomainDns(host);
    if (dnsState === "dead") return { alive: false, ping: 9999 };
  }
  const useTls = [443, 8443, 2053, 2083, 2087, 2096].includes(port);
  const probeOnce = async () => {
    if (useTls) {
      const tlsRes = await singleTlsProbe(host, port, timeoutMs);
      if (tlsRes.alive) return tlsRes;
    }
    return singleTcpConnect(host, port, timeoutMs);
  };
  const first = await probeOnce();
  if (!first.alive) return { alive: false, ping: 9999 };
  const second = await probeOnce();
  return { alive: true, ping: second.alive ? Math.min(first.ping, second.ping) : first.ping };
}

/**
 * Real Delay Batch Tester:
 * Uses Hugging Face Space (HF_CHECKER_URL) for real Sing-box/Xray tunnel check.
 * Falls back automatically to Dual-Probe TCP/TLS check if HF_CHECKER_URL is offline/asleep.
 */
export async function checkKeysBatchRealDelay(keys: string[]): Promise<{ alive: boolean; ping: number }[]> {
  if (!keys.length) return [];
  const hfUrl = (process.env.HF_CHECKER_URL || "").trim().replace(/\/$/, "");
  const hfSecret = (process.env.HF_CHECKER_SECRET || "kmmr-check-2026").trim();

  if (hfUrl) {
    try {
      const res = await fetch(`${hfUrl}/check-batch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-checker-secret": hfSecret,
        },
        body: JSON.stringify({ keys }),
        signal: AbortSignal.timeout(18000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.results) && data.results.length === keys.length) {
          return data.results;
        }
      }
    } catch (e) {
      console.warn("HF Real Delay Checker unavailable, using Dual-Probe fallback:", e);
    }
  }

  // Fallback to Dual-Probe
  return Promise.all(
    keys.map(async (k) => {
      const parsed = extractHostPortFromKey(k);
      if (!parsed) return { alive: false, ping: 9999 };
      return checkTcpPing(parsed.host, parsed.port);
    })
  );
}မ
