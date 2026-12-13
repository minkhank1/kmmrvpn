import net from "node:net";

export function extractHostPort(rawKey: string): { host: string; port: number } | null {
  try {
    const trimmed = rawKey.trim();
    const withoutPrefix = trimmed.replace(/^(ss|vless|trojan):\/\//i, "");
    const [mainPart] = withoutPrefix.split("#");
    const [beforeQuery] = mainPart.split("?");
    const atIndex = beforeQuery.lastIndexOf("@");
    const hostPortPart = atIndex !== -1 ? beforeQuery.slice(atIndex + 1) : beforeQuery;

    const colonIndex = hostPortPart.lastIndexOf(":");
    if (colonIndex === -1) return null;

    const host = hostPortPart.slice(0, colonIndex).replace(/^\[|\]$/g, "");
    const port = parseInt(hostPortPart.slice(colonIndex + 1), 10);
    if (!host || isNaN(port)) return null;

    return { host, port };
  } catch {
    return null;
  }
}

export function checkTcpHealth(
  host: string,
  port: number,
  timeoutMs = 2000
): Promise<{ alive: boolean; latency: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();

    const finish = (alive: boolean) => {
      socket.destroy();
      resolve({ alive, latency: alive ? Date.now() - start : 9999 });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));

    socket.connect(port, host);
  });
}

export async function isServerKeyAlive(rawKey: string): Promise<{ alive: boolean; latency: number }> {
  const target = extractHostPort(rawKey);
  if (!target) return { alive: false, latency: 9999 };
  return checkTcpHealth(target.host, target.port, 2000);
}
