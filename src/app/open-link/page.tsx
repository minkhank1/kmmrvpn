"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ExternalLink, KeyRound, Copy, Check, ArrowLeft, Download } from "lucide-react";

function OpenLinkContent() {
  const searchParams = useSearchParams();
  const rawUrl = searchParams.get("url") || "";
  const typeParam = (searchParams.get("type") || "").toLowerCase();
  const nameParam = searchParams.get("name") || "K-MMR VPN";

  const [copied, setCopied] = useState(false);
  const [autoTriggered, setAutoTriggered] = useState(false);

  // Determine whether this is V2Ray (kmmrv2) or Outline
  const isV2ray =
    typeParam === "v2ray" ||
    rawUrl.startsWith("kmmrv2://") ||
    rawUrl.startsWith("vless://") ||
    rawUrl.startsWith("v2rayng://") ||
    rawUrl.startsWith("vmess://") ||
    rawUrl.startsWith("trojan://");

  // Build final deep link
  const buildDeepLink = (input: string): string => {
    const clean = input.trim();
    if (!clean) return "";

    if (isV2ray) {
      // Already formatted as kmmrv2://install-config?...
      if (clean.startsWith("kmmrv2://")) return clean;
      // Wrap subscription URL or config link into kmmrv2://install-config
      return `kmmrv2://install-config?url=${encodeURIComponent(clean)}&name=${encodeURIComponent(
        nameParam
      )}`;
    }

    // Outline (ss:// or ssconf://)
    return clean;
  };

  const deepLink = buildDeepLink(rawUrl);

  const handleCopyKey = async () => {
    if (!rawUrl) return;
    try {
      await navigator.clipboard.writeText(rawUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback for older mobile browsers
      const ta = document.createElement("textarea");
      ta.value = rawUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const triggerOpenApp = () => {
    if (!deepLink) return;
    handleCopyKey();
    window.location.href = deepLink;
  };

  // Auto-copy & Auto-redirect when page opens in external browser
  useEffect(() => {
    if (!deepLink || autoTriggered) return;
    setAutoTriggered(true);
    handleCopyKey();

    const timer = setTimeout(() => {
      window.location.href = deepLink;
    }, 600);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLink]);

  const appName = isV2ray ? "K-MMR V2Ray" : "Outline";

  return (
    <div className="min-h-screen bg-[#0b1120] text-white flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#151e32] border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-gradient-to-b from-[#1e3a5f] to-[#151e32] px-6 pt-8 pb-6 text-center space-y-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-extrabold tracking-wide text-cyan-400">
              K-MMR VPN
            </span>
            <span className="text-[10px] px-2.5 py-1 rounded-full bg-white/10 text-slate-200 font-semibold">
              {isV2ray ? "V2RAY" : "OUTLINE"}
            </span>
          </div>

          <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-900/60 border border-cyan-500/30 flex items-center justify-center shadow-lg">
            <KeyRound className="w-8 h-8 text-cyan-400" />
          </div>

          <h1 className="text-xl font-bold text-white">
            {appName} ထဲသို့ Key ထည့်ပါ
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            သင့်ဖုန်းတွင် {appName} ကို ထည့်သွင်းထားပါ။ အလိုအလျောက် မပွင့်ပါက
            အောက်ပါ ခလုတ်ကို နှိပ်၍ သင့် Key ကို ထည့်သွင်းနိုင်ပါသည်။
          </p>
        </div>

        {/* Body */}
        <div className="bg-white text-slate-900 p-5 space-y-4">
          <button
            type="button"
            onClick={triggerOpenApp}
            className="w-full py-3.5 px-4 rounded-xl bg-[#007bff] hover:bg-blue-600 active:scale-[0.98] transition text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{appName} တွင် ဖွင့်ရန်</span>
          </button>

          <button
            type="button"
            onClick={handleCopyKey}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 border border-slate-200"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Key ကို Copy ကူးပြီးပါပြီ!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Key ကို ထပ်မံ Copy ကူးရန်</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            Key ကို Copy ယူပြီးပါပြီ။ {appName} မှာ Key ထည့်ဖို့ မပေါ်လာရင်
            ညာဘက်အပေါ်ထောင့်က <span className="font-bold">+</span> ခလုတ်ကိုနှိပ်ပြီး Paste လုပ်ပါ။
          </p>

          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 text-center">
              {appName} မသွင်းရသေးဘူးလား?
            </p>
            <a
              href="https://t.me/kmmrvpn/3"
              target="_blank"
              rel="noreferrer"
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" />
              <span>Telegram မှ Download လုပ်ရန်</span>
            </a>

            <a
              href="https://t.me/kmmrvpn"
              className="w-full py-2 text-xs font-bold text-sky-600 flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Telegram သို့ ပြန်သွားရန်</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OpenLinkPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0b1120] text-cyan-400 flex items-center justify-center text-sm font-bold">
          Loading...
        </div>
      }
    >
      <OpenLinkContent />
    </Suspense>
  );
}
