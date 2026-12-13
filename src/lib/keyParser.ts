export interface ParsedServerKey {
  formattedKey: string;
  canonicalBase: string;
  category: "outline" | "v2ray";
  flag: string;
  country: string;
  suggestedName: string;
}

const FLAG_TO_COUNTRY: Record<string, string> = {
  "🇸🇬": "Singapore",
  "🇱🇰": "Sri Lanka",
  "🇹🇭": "Thailand",
  "🇯🇵": "Japan",
  "🇲🇾": "Malaysia",
  "🇺🇸": "United States",
  "🇩🇪": "Germany",
  "🇬🇧": "United Kingdom",
  "🇭🇰": "Hong Kong",
  "🇮🇳": "India",
  "🇰🇷": "South Korea",
  "🇳🇱": "Netherlands",
  "🇫🇷": "France",
  "🇨🇦": "Canada",
  "🇦🇺": "Australia",
  "🇹🇼": "Taiwan",
  "🇻🇳": "Vietnam",
  "🇮🇩": "Indonesia",
  "🇷🇺": "Russia",
  "🇹🇷": "Turkey",
  "🇦🇪": "UAE",
  "🇨🇭": "Switzerland",
  "🇸🇪": "Sweden",
  "🇫🇮": "Finland",
};

const KEYWORD_TO_FLAG: { keywords: string[]; flag: string; country: string }[] = [
  { keywords: ["singapore", "sg", "sgp"], flag: "🇸🇬", country: "Singapore" },
  { keywords: ["japan", "jp", "jpn", "tokyo", "osaka"], flag: "🇯🇵", country: "Japan" },
  { keywords: ["korea", "kr", "kor", "seoul"], flag: "🇰🇷", country: "South Korea" },
  { keywords: ["hong kong", "hongkong", "hk", "hkg"], flag: "🇭🇰", country: "Hong Kong" },
  { keywords: ["usa", "united states", "us", "america", "los angeles", "new york", "dallas", "san jose", "seattle", "ashburn"], flag: "🇺🇸", country: "United States" },
  { keywords: ["germany", "de", "deu", "frankfurt"], flag: "🇩🇪", country: "Germany" },
  { keywords: ["uk", "united kingdom", "gb", "london"], flag: "🇬🇧", country: "United Kingdom" },
  { keywords: ["thailand", "th", "bangkok"], flag: "🇹🇭", country: "Thailand" },
  { keywords: ["malaysia", "my", "kuala"], flag: "🇲🇾", country: "Malaysia" },
  { keywords: ["india", "in", "mumbai", "bangalore"], flag: "🇮🇳", country: "India" },
  { keywords: ["netherlands", "nl", "amsterdam"], flag: "🇳🇱", country: "Netherlands" },
  { keywords: ["france", "fr", "paris"], flag: "🇫🇷", country: "France" },
  { keywords: ["taiwan", "tw", "taipei"], flag: "🇹🇼", country: "Taiwan" },
  { keywords: ["vietnam", "vn", "hanoi", "ho chi minh"], flag: "🇻🇳", country: "Vietnam" },
  { keywords: ["indonesia", "id", "jakarta"], flag: "🇮🇩", country: "Indonesia" },
  { keywords: ["sri lanka", "lk", "colombo"], flag: "🇱🇰", country: "Sri Lanka" },
  { keywords: ["canada", "ca", "toronto", "montreal"], flag: "🇨🇦", country: "Canada" },
  { keywords: ["australia", "au", "sydney", "melbourne"], flag: "🇦🇺", country: "Australia" },
  { keywords: ["russia", "ru", "moscow"], flag: "🇷🇺", country: "Russia" },
  { keywords: ["turkey", "tr", "istanbul"], flag: "🇹🇷", country: "Turkey" },
];

function safeDecodeBase64(b64: string): string {
  try {
    const normalized = b64.replace(/-/g, "+").replace(/_/g, "/");
    if (typeof window !== "undefined") {
      return decodeURIComponent(escape(atob(normalized)));
    }
    return Buffer.from(normalized, "base64").toString("utf-8");
  } catch {
    return "";
  }
}

export function getCanonicalKeyBase(rawKey: string): string {
  const trimmed = rawKey.trim();
  const hashIdx = trimmed.indexOf("#");
  return (hashIdx !== -1 ? trimmed.slice(0, hashIdx) : trimmed).trim();
}

export function parseSingleServerKey(rawKey: string, indexSuffix?: number): ParsedServerKey | null {
  const trimmed = rawKey.trim();
  if (!/^(ss|vless|vmess|trojan):\/\//i.test(trimmed)) return null;

  const category: "outline" | "v2ray" = trimmed.toLowerCase().startsWith("ss://")
    ? "outline"
    : "v2ray";

  const hashIndex = trimmed.indexOf("#");
  const baseUri = hashIndex !== -1 ? trimmed.slice(0, hashIndex) : trimmed;
  let decodedTag = "";

  if (hashIndex !== -1) {
    const rawFragment = trimmed.slice(hashIndex + 1);
    try {
      decodedTag = decodeURIComponent(rawFragment);
    } catch {
      decodedTag = rawFragment;
    }
  }

  // Decode vmess:// base64 JSON payload to extract ps/add
  let searchPool = decodedTag;
  if (trimmed.toLowerCase().startsWith("vmess://")) {
    const jsonStr = safeDecodeBase64(baseUri.slice(8));
    if (jsonStr) {
      try {
        const obj = JSON.parse(jsonStr);
        if (obj.ps) {
          decodedTag = String(obj.ps);
          searchPool += ` ${obj.ps}`;
        }
        if (obj.add) searchPool += ` ${obj.add}`;
      } catch {
        // Ignore
      }
    }
  }

  // Decode ss:// base64 userinfo/host if needed
  if (trimmed.toLowerCase().startsWith("ss://")) {
    const withoutScheme = baseUri.slice(5);
    const atIdx = withoutScheme.indexOf("@");
    if (atIdx === -1) {
      const decodedFull = safeDecodeBase64(withoutScheme);
      if (decodedFull) searchPool += ` ${decodedFull}`;
    } else {
      searchPool += ` ${withoutScheme.slice(atIdx + 1)}`;
    }
  }

  // 1. Extract regional indicator flag emojis (e.g., 🇰🇷, 🇸🇬)
  const flags = searchPool.match(/[\uD83C][\uDDE6-\uDDFF][\uD83C][\uDDE6-\uDDFF]/g) || [];
  let primaryFlag = flags[0] || "";
  let country = primaryFlag ? FLAG_TO_COUNTRY[primaryFlag] || "" : "";

  // 2. Fallback: Detect country from keywords in tag/host if flag emoji is missing
  if (!primaryFlag || !country) {
    const lowerPool = searchPool.toLowerCase();
    for (const item of KEYWORD_TO_FLAG) {
      if (
        item.keywords.some((kw) =>
          new RegExp(`(?:^|[^a-z0-9])${kw}(?:$|[^a-z0-9])`, "i").test(lowerPool)
        )
      ) {
        primaryFlag = primaryFlag || item.flag;
        country = country || item.country;
        break;
      }
    }
  }

  if (!primaryFlag) primaryFlag = "🌐";
  if (!country) country = "Global Server";

  // Rewrite # fragment keeping flags if present
  let newLabel = "Join Telegram @kmmrvpn";
  if (flags.length >= 2) {
    newLabel = `${flags[0]} Join Telegram @kmmrvpn ${flags[flags.length - 1]}`;
  } else if (primaryFlag !== "🌐") {
    newLabel = `${primaryFlag} Join Telegram @kmmrvpn ${primaryFlag}`;
  }

  const formattedKey = `${baseUri}#${encodeURIComponent(newLabel)}`;
  const num = indexSuffix ?? Math.floor(10 + Math.random() * 90);
  const suggestedName = `${country} #${num}`;

  return {
    formattedKey,
    canonicalBase: baseUri,
    category,
    flag: primaryFlag,
    country,
    suggestedName,
  };
}

export function extractAllKeysFromText(bulkText: string): ParsedServerKey[] {
  const regex = /(?:ss|vless|vmess|trojan):\/\/[^\s"'<>]+/gi;
  const matches = bulkText.match(regex) || [];
  const results: ParsedServerKey[] = [];
  const seenBases = new Set<string>();

  matches.forEach((raw, idx) => {
    const parsed = parseSingleServerKey(raw, idx + 1);
    if (parsed && !seenBases.has(parsed.canonicalBase)) {
      seenBases.add(parsed.canonicalBase);
      results.push(parsed);
    }
  });

  return results;
}
