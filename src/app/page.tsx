"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
} from "firebase/firestore";
import {
  Home,
  Server,
  Package,
  Shield,
  Copy,
  Check,
  Share2,
  Settings,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Crown,
  RefreshCw,
  MessageCircle,
  Lock,
  CheckCircle2,
  Zap,
  PlayCircle,
  Gift,
} from "lucide-react";
import AdminPanel, {
  ServerItem,
  PackageItem,
  UserProfile,
} from "@/components/AdminPanel";

const SUPER_ADMIN_ID = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "8856358014";
const ADSGRAM_BLOCK_ID = "66141";
const DIRECT_AD_LINK = "https://araplhn.org/4/2df26d9ad4770b2420242e887a66424c";
const VIP_TEMP_UNLOCK_MS = 15 * 60 * 1000; // 15 minutes cooldown / temp unlock

function generateRandomToken() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let res = "kmmr_";
  for (let i = 0; i < 14; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
  return res;
}

// 320x50 Banner Component (Only shown to Trial Users in Servers Tab)
function AdBanner320x50() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.innerHTML = "";

    const iframe = document.createElement("iframe");
    iframe.width = "320";
    iframe.height = "50";
    iframe.style.border = "0";
    iframe.style.overflow = "hidden";
    iframe.scrolling = "no";
    el.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <body style="margin:0;padding:0;display:flex;justify-content:center;align-items:center;background:transparent;">
            <script type="text/javascript">
              atOptions = {
                'key' : 'a02aac04e47f643f84e385f2d0a11ab1',
                'format' : 'iframe',
                'height' : 50,
                'width' : 320,
                'params' : {}
              };
            <\/script>
            <script data-cfasync="false" src="https://bauval.org/22/a02aac04e47f643f84e385f2d0a11ab1"><\/script>
          </body>
        </html>
      `);
      doc.close();
    }
  }, []);

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div
        ref={containerRef}
        className="w-[320px] h-[50px] rounded-lg overflow-hidden bg-slate-900/60 border border-slate-800/80 flex items-center justify-center"
      />
      <a
        href={DIRECT_AD_LINK}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[10px] text-slate-500 mt-1 hover:text-cyan-400 transition"
      >
        Sponsored Ad
      </a>
    </div>
  );
}

export default function KMMRVPNApp() {
  const [isTelegramEnv, setIsTelegramEnv] = useState<boolean | null>(null);
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);
  const [checkingSub, setCheckingSub] = useState(false);
  const [subCheckError, setSubCheckError] = useState("");

  const [activeTab, setActiveTab] = useState<"home" | "servers" | "packages" | "admin">("home");
  const [protocol, setProtocol] = useState<"outline" | "v2ray">("outline");
  const [tgUser, setTgUser] = useState<{ id: string; name: string; username?: string } | null>(
    null
  );
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [servers, setServers] = useState<ServerItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  // Global Settings
  const [adminIds, setAdminIds] = useState<string[]>([SUPER_ADMIN_ID]);
  const [adminUsername, setAdminUsername] = useState("Farah_VPN");
  const [channelLink, setChannelLink] = useState("https://t.me/Farah_VPN");
  const [githubRepoUrl, setGithubRepoUrl] = useState("");
  const [sourceChannelUsername, setSourceChannelUsername] = useState("");
  const [scrapeIntervalHours, setScrapeIntervalHours] = useState<number>(6);
  const [lastScrapeAt, setLastScrapeAt] = useState<number>(0);

  const [copied, setCopied] = useState(false);
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [selectedPkgId, setSelectedPkgId] = useState<string>("");
  const [autoSwitching, setAutoSwitching] = useState(false);

  // Payment Modal & Slip Upload States
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [slipUploading, setSlipUploading] = useState(false);

  // Key Regenerate Confirmation Modal State
  const [showResetKeyModal, setShowResetKeyModal] = useState(false);
  const [resettingKey, setResettingKey] = useState(false);

  // Adsgram Reward States
  const [watchingAd, setWatchingAd] = useState(false);
  const [vipModalServer, setVipModalServer] = useState<ServerItem | null>(null);
  const [lastAdUnlockAt, setLastAdUnlockAt] = useState<number>(0);

  const isAdmin = tgUser ? adminIds.includes(tgUser.id) : false;

  useEffect(() => {
    if (typeof window !== "undefined") {
      setDomain(window.location.host);
      const savedUnlock = Number(localStorage.getItem("kmmr_vip_ad_unlock_at") || 0);
      if (savedUnlock) setLastAdUnlockAt(savedUnlock);

      const tg = (window as any).Telegram?.WebApp;
      if (tg && tg.initData && tg.initData.length > 0 && tg.initDataUnsafe?.user) {
        tg.ready();
        tg.expand();
        const user = tg.initDataUnsafe.user;
        setTgUser({
          id: String(user.id),
          name: [user.first_name, user.last_name].filter(Boolean).join(" ") || "User",
          username: user.username,
        });
        setIsTelegramEnv(true);
      } else {
        setIsTelegramEnv(false);
      }
    }
  }, []);

  useEffect(() => {
    const sysRef = doc(db, "settings", "global");
    const unsub = onSnapshot(sysRef, async (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const list = data.adminIds || [SUPER_ADMIN_ID];
        if (!list.includes(SUPER_ADMIN_ID)) list.push(SUPER_ADMIN_ID);
        setAdminIds(list);
        if (data.adminUsername) setAdminUsername(data.adminUsername);
        if (data.channelLink) setChannelLink(data.channelLink);
        if (data.githubRepoUrl !== undefined) setGithubRepoUrl(data.githubRepoUrl);
        if (data.sourceChannelUsername !== undefined)
          setSourceChannelUsername(data.sourceChannelUsername);
        if (data.scrapeIntervalHours) setScrapeIntervalHours(Number(data.scrapeIntervalHours));
        if (data.lastScrapeAt) setLastScrapeAt(Number(data.lastScrapeAt));
      } else {
        await setDoc(sysRef, {
          adminIds: [SUPER_ADMIN_ID],
          adminUsername: "Farah_VPN",
          channelLink: "https://t.me/Farah_VPN",
          githubRepoUrl: "",
          sourceChannelUsername: "",
          scrapeIntervalHours: 6,
          lastScrapeAt: 0,
        });
      }
    });
    return () => unsub();
  }, []);

  const verifyChannelSubscription = useCallback(async (uid: string, silent = false) => {
    if (!silent) setCheckingSub(true);
    setSubCheckError("");
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_sub", tgId: uid }),
      });
      const data = await res.json();
      if (data.isSubscribed) {
        setIsSubscribed(true);
      } else {
        setIsSubscribed(false);
        if (!silent)
          setSubCheckError("Channel Join မလုပ်ရသေးပါ (သို့) ခေတ္တစောင့်ပြီး ထပ်စစ်ကြည့်ပါ။");
      }
    } catch {
      setIsSubscribed(false);
      if (!silent) setSubCheckError("ချိတ်ဆက်မှု အခက်အခဲရှိနေပါသည်။ ထပ်မံကြိုးစားပါ။");
    } finally {
      if (!silent) setCheckingSub(false);
    }
  }, []);

  useEffect(() => {
    if (!tgUser || !isTelegramEnv) return;
    if (adminIds.includes(tgUser.id)) {
      setIsSubscribed(true);
      return;
    }
    verifyChannelSubscription(tgUser.id);
  }, [tgUser, isTelegramEnv, adminIds, verifyChannelSubscription]);

  useEffect(() => {
    if (isSubscribed !== false || !tgUser) return;
    const handleReturn = () => {
      if (document.visibilityState === "visible") {
        setTimeout(() => verifyChannelSubscription(tgUser.id, false), 800);
      }
    };
    const interval = setInterval(() => verifyChannelSubscription(tgUser.id, true), 3500);
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("focus", handleReturn);
    };
  }, [isSubscribed, tgUser, verifyChannelSubscription]);

  // User Profile: Check ONCE with getDoc so opening Mini App NEVER overwrites an existing key
  useEffect(() => {
    if (!tgUser || !isTelegramEnv) return;
    const userRef = doc(db, "users", tgUser.id);

    const ensureUserProfileOnce = async () => {
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const newProfile: UserProfile = {
            tgId: tgUser.id,
            name: tgUser.name,
            username: tgUser.username || "",
            isPremium: adminIds.includes(tgUser.id),
            isActive: true,
            expireAt: Date.now() + 3 * 24 * 60 * 60 * 1000,
            lastActiveAt: Date.now(),
            accessKeyToken: generateRandomToken(),
            keyResetHistory: [],
            autoSwitch: true,
          };
          await setDoc(userRef, newProfile);
        } else {
          const existing = snap.data() as UserProfile;
          if (!existing.accessKeyToken) {
            await setDoc(
              userRef,
              { accessKeyToken: generateRandomToken(), lastActiveAt: Date.now() },
              { merge: true }
            );
          } else {
            await setDoc(userRef, { lastActiveAt: Date.now() }, { merge: true });
          }
        }
      } catch (err) {
        console.error("Ensure user profile error:", err);
      }
    };

    ensureUserProfileOnce();

    // Read-only live listener (NEVER generates or overwrites accessKeyToken)
    const unsub = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        setUserProfile(snap.data() as UserProfile);
      }
    });

    const heartbeat = setInterval(
      () => setDoc(userRef, { lastActiveAt: Date.now() }, { merge: true }).catch(() => {}),
      120000
    );
    return () => {
      unsub();
      clearInterval(heartbeat);
    };
  }, [tgUser, isTelegramEnv, adminIds]);

  useEffect(() => {
    if (!isTelegramEnv) return;
    const unsub = onSnapshot(
      query(collection(db, "servers"), orderBy("createdAt", "desc")),
      (snap) => {
        setServers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServerItem, "id">) }))
        );
      }
    );
    return () => unsub();
  }, [isTelegramEnv]);

  useEffect(() => {
    if (!isTelegramEnv) return;
    const unsub = onSnapshot(collection(db, "packages"), async (snap) => {
      if (snap.empty) {
        const defaults = [
          { name: "၁ လစာ Package", days: 30, price: 5000, badge: "" },
          { name: "၂ လစာ Package", days: 60, price: 9000, badge: "လူကြိုက်အများဆုံး" },
          { name: "၃ လစာ Package", days: 90, price: 13000, badge: "အတန်ဆုံး" },
        ];
        for (const p of defaults) await addDoc(collection(db, "packages"), p);
      } else {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PackageItem, "id">) }))
          .sort((a, b) => a.days - b.days);
        setPackages(list);
        if (!selectedPkgId && list.length > 0) setSelectedPkgId(list[0].id);
      }
    });
    return () => unsub();
  }, [isTelegramEnv, selectedPkgId]);

  useEffect(() => {
    if (!isAdmin) return;
    return onSnapshot(collection(db, "users"), (snap) => {
      setAllUsers(snap.docs.map((d) => d.data() as UserProfile));
    });
  }, [isAdmin]);

  // Helper: Show Adsgram Rewarded Video (with Direct Link fallback)
  const triggerAdsgramReward = async (): Promise<boolean> => {
    setWatchingAd(true);
    try {
      const Adsgram = (window as any).Adsgram;
      if (Adsgram && typeof Adsgram.init === "function") {
        const AdController = Adsgram.init({ blockId: ADSGRAM_BLOCK_ID });
        const result = await AdController.show();
        return Boolean(result?.done);
      } else {
        // Fallback: Open direct link if Adsgram SDK is blocked/unavailable
        const tg = (window as any).Telegram?.WebApp;
        if (tg?.openLink) tg.openLink(DIRECT_AD_LINK);
        else window.open(DIRECT_AD_LINK, "_blank");
        return true;
      }
    } catch (err) {
      console.warn("Adsgram error:", err);
      return false;
    } finally {
      setWatchingAd(false);
    }
  };

  if (isTelegramEnv === null) {
    return (
      <div className="min-h-screen bg-[#0b1120] flex items-center justify-center text-cyan-400">
        Loading...
      </div>
    );
  }

  if (isTelegramEnv === false) {
    return (
      <div className="min-h-screen bg-[#070b14] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center mb-4">
          <Lock className="w-8 h-8 text-rose-400" />
        </div>
        <h1 className="text-xl font-bold text-rose-400">403 - Access Restricted</h1>
        <p className="text-sm text-slate-400 mt-2 max-w-xs">
          ဤစနစ်ကို Web Browser မှ တိုက်ရိုက်ဝင်ရောက်ခွင့် ပိတ်ပင်ထားပါသည်။ Telegram Bot
          မှတစ်ဆင့်သာ ဝင်ရောက်အသုံးပြုပါ။
        </p>
      </div>
    );
  }

  if (isSubscribed === false) {
    const handleJoinChannel = () => {
      const tg = (window as any).Telegram?.WebApp;
      if (tg && tg.openTelegramLink && channelLink.includes("t.me"))
        tg.openTelegramLink(channelLink);
      else window.open(channelLink, "_blank");
    };
    return (
      <div className="min-h-screen bg-[#0b1120] text-white flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center mb-4">
          <Shield className="w-8 h-8 text-cyan-400" />
        </div>
        <h1 className="text-xl font-bold text-white">
          K-MMR VPN Channel Join ရန်လိုအပ်ပါသည်
        </h1>
        <p className="text-sm text-slate-400 mt-2 leading-relaxed">
          Free VPN (၃ ရက်စာ) အသုံးပြုနိုင်ရန် ကျွန်ုပ်တို့၏ Official Telegram Channel ကို Join
          ပြုလုပ်ပေးပါ။ Join ပြီးပါက အလိုအလျောက် ပွင့်သွားပါမည်။
        </p>
        {subCheckError && (
          <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 mt-3">
            {subCheckError}
          </p>
        )}
        <div className="w-full space-y-3 mt-6">
          <button
            onClick={handleJoinChannel}
            className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
          >
            <span>1. Channel သို့ Join ပြုလုပ်ရန်</span>
            <ExternalLink className="w-4 h-4" />
          </button>
          <button
            onClick={() => tgUser && verifyChannelSubscription(tgUser.id, false)}
            disabled={checkingSub}
            className="w-full py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-cyan-400 font-bold text-sm border border-slate-700 flex items-center justify-center gap-2"
          >
            {checkingSub && <RefreshCw className="w-4 h-4 animate-spin" />}
            <span>
              {checkingSub
                ? "အလိုအလျောက် စစ်ဆေးနေပါသည်..."
                : "2. Join ပြီးပါပြီ (ပြန်လည်စစ်ဆေးမည်)"}
            </span>
          </button>
        </div>
      </div>
    );
  }

  const isExpired = userProfile ? userProfile.expireAt < Date.now() || !userProfile.isActive : false;
  const daysLeft = userProfile
    ? Math.max(0, Math.ceil((userProfile.expireAt - Date.now()) / 86400000))
    : 0;
  const filteredServers = servers.filter((s) => s.category === protocol);
  const selectedServerId =
    protocol === "outline"
      ? userProfile?.selectedOutlineServerId
      : userProfile?.selectedV2rayServerId;

  // Check if Trial user currently has a 15-min VIP unlock active
  const isVipTempUnlocked = Date.now() - lastAdUnlockAt < VIP_TEMP_UNLOCK_MS;
  const unlockMinsLeft = Math.max(
    0,
    Math.ceil((VIP_TEMP_UNLOCK_MS - (Date.now() - lastAdUnlockAt)) / 60000)
  );

  // Daily +1 Day Free Extend cooldown check
  const lastAdClaimAt = Number((userProfile as any)?.lastAdClaimAt || 0);
  const canClaimDailyAd = Date.now() - lastAdClaimAt >= 24 * 60 * 60 * 1000;

  const availableUserServers = filteredServers.filter(
    (s) => userProfile?.isPremium || s.tier === "trial" || isVipTempUnlocked
  );
  const trialServers = filteredServers.filter((s) => s.tier === "trial");
  const currentServer =
    availableUserServers.find((s) => s.id === selectedServerId) || trialServers[0];

  const token = userProfile?.accessKeyToken || "";
  const dynamicKey =
    protocol === "outline"
      ? `ssconf://${domain}/api/sub/outline/${token}#K-MMR-VPN`
      : `https://${domain}/api/sub/v2ray/${token}`;

  const oneWeekAgo = Date.now() - 7 * 86400000;
  const recentResets = (userProfile?.keyResetHistory || []).filter((ts) => ts > oneWeekAgo);
  const resetsRemaining = Math.max(0, 3 - recentResets.length);
  const autoSwitchEnabled = userProfile?.autoSwitch !== false;

  const selectedPkg = packages.find((p) => p.id === selectedPkgId) || packages[0];

  const handleCopyPayPhone = () => {
    navigator.clipboard.writeText("09666587618").catch(() => {});
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

    const handleUploadPaymentSlip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !tgUser || !selectedPkg) return;
    setSlipUploading(true);
    try {
      // 1. Compress image via Canvas (max width 1024px, JPEG 0.75) so it never hits Vercel 4.5MB limit
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("ပုံဖတ်၍ မရပါ။"));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("ပုံဖော်မှု မမှန်ကန်ပါ။"));
          img.onload = () => {
            const canvas = document.createElement("canvas");
            const maxW = 1024;
            const scale = img.width > maxW ? maxW / img.width : 1;
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(String(reader.result || ""));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.75));
          };
          img.src = String(reader.result || "");
        };
        reader.readAsDataURL(file);
      });

      // 2. Send compressed JPEG to Backend API
      const res = await fetch("/api/payment/verify-slip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tgId: tgUser.id,
          packageId: selectedPkg.id,
          imageBase64: base64,
          mimeType: "image/jpeg",
        }),
      });

      // 3. Safely read response (shows real error instead of generic message)
      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        alert(`Server Error (${res.status}): ပြေစာစစ်ဆေးသည့် API ချိတ်ဆက်မှု မအောင်မြင်ပါ။`);
        return;
      }

      if (data.success) {
        alert(data.message);
        setShowPaymentModal(false);
        setActiveTab("home");
      } else {
        alert(data.error || "စစ်ဆေးမှု မအောင်မြင်ပါ။");
      }
    } catch (err: any) {
      alert(err?.message || "ပုံပေးပို့ရာတွင် အခက်အခဲရှိနေပါသည်။ ထပ်မံကြိုးစားပါ။");
    } finally {
      setSlipUploading(false);
      e.target.value = "";
    }
  };

  const confirmAndRegenerateKey = async () => {
    if (!tgUser || !userProfile || isExpired || resetsRemaining <= 0) return;
    setResettingKey(true);
    try {
      const newToken = generateRandomToken();
      await updateDoc(doc(db, "users", tgUser.id), {
        accessKeyToken: newToken,
        keyResetHistory: [...recentResets, Date.now()],
      });
      setShowResetKeyModal(false);
      alert(
        "✅ Key အသစ် ထုတ်ယူပြီးပါပြီ!\n\n⚠️ Key အဟောင်း ပျက်ပြယ်သွားပါပြီ။ Outline သို့မဟုတ် V2Ray App တွင် Key အသစ်ကို ပြန်လည်ထည့်သွင်း (Change) ပေးပါ။"
      );
    } finally {
      setResettingKey(false);
    }
  };

  // Watch Ad to Extend Trial by +1 Day (once every 24h)
  const handleExtendTrialWithAd = async () => {
    if (!tgUser || !userProfile || watchingAd) return;
    if (!canClaimDailyAd) {
      return alert("⏳ ယနေ့အတွက် +1 ရက် တိုးပြီးပါပြီ။ မနက်ဖြန်မှ ပြန်လည်ကြိုးစားပါ။");
    }
    const ok = await triggerAdsgramReward();
    if (!ok) {
      return alert("ကြော်ငြာကြည့်ရှုမှု မပြီးဆုံးသေးပါ။ ကျေးဇူးပြု၍ အဆုံးထိ ကြည့်ရှုပေးပါ။");
    }
    const baseExpire = userProfile.expireAt > Date.now() ? userProfile.expireAt : Date.now();
    await setDoc(
      doc(db, "users", tgUser.id),
      {
        expireAt: baseExpire + 24 * 60 * 60 * 1000,
        isActive: true,
        lastAdClaimAt: Date.now(),
      },
      { merge: true }
    );
    alert("🎉 ဂုဏ်ယူပါတယ်! Free Trial သက်တမ်း +၁ ရက် တိုးပေးပြီးပါပြီ။");
  };

  // Watch Ad from VIP Server Modal to unlock for 15 minutes
  const handleWatchAdForVipServer = async () => {
    if (!tgUser || !vipModalServer || watchingAd) return;
    const ok = await triggerAdsgramReward();
    if (!ok) {
      return alert("ကြော်ငြာကြည့်ရှုမှု မပြီးဆုံးသေးပါ။ ကျေးဇူးပြု၍ ထပ်မံကြိုးစားပါ။");
    }
    const now = Date.now();
    setLastAdUnlockAt(now);
    if (typeof window !== "undefined") {
      localStorage.setItem("kmmr_vip_ad_unlock_at", String(now));
    }
    const chosen = vipModalServer;
    setVipModalServer(null);
    await updateDoc(doc(db, "users", tgUser.id), {
      [chosen.category === "outline" ? "selectedOutlineServerId" : "selectedV2rayServerId"]:
        chosen.id,
    });
    setActiveTab("home");
    alert(
      `🎉 ${chosen.flag} ${chosen.name} (VIP) ကို ၁၅ မိနစ်စာ အခမဲ့ ဖွင့်လှစ်ပြီးပါပြီ!\n\n` +
        (chosen.category === "outline"
          ? "Outline App တွင် Disconnect နှိပ်ပြီး Connect ပြန်နှိပ်ပါ။"
          : "V2Ray App တွင် Subscription Update နှိပ်ပြီး ပြန်ချိတ်ဆက်ပါ။")
    );
  };

  const handleToggleAutoSwitch = async () => {
    if (!tgUser || !userProfile) return;
    await updateDoc(doc(db, "users", tgUser.id), {
      autoSwitch: !autoSwitchEnabled,
    });
  };

  const handleSelectServer = async (server: ServerItem) => {
    if (!tgUser || !userProfile) return;
    if (server.tier === "premium" && !userProfile.isPremium && !isVipTempUnlocked) {
      setVipModalServer(server);
      return;
    }
    await updateDoc(doc(db, "users", tgUser.id), {
      [server.category === "outline" ? "selectedOutlineServerId" : "selectedV2rayServerId"]:
        server.id,
    });
    setActiveTab("home");
    alert(
      `✅ ${server.flag} ${server.name} သို့ ပြောင်းလဲပြီးပါပြီ!\n\n` +
        (server.category === "outline"
          ? "Outline App တွင် Disconnect နှိပ်ပြီး Connect ပြန်နှိပ်ရုံဖြင့် Server အသစ်ချိတ်ဆက်သွားပါမည် (App ပိတ်စရာမလိုပါ)။"
          : "V2Ray App တွင် Subscription Update နှိပ်ပြီး ပြန်ချိတ်ဆက်ပါ။")
    );
  };

  const handleCopyKey = () => {
    if (isExpired) return alert("သက်တမ်းကုန်ဆုံးနေပါသည်။");
    navigator.clipboard.writeText(dynamicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareToTelegramChat = () => {
    if (isExpired) return alert("သက်တမ်းကုန်ဆုံးနေပါသည်။");
    const shareText = `🚀 K-MMR VPN (${protocol.toUpperCase()}) Access Key:\n\n${dynamicKey}`;
    const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(
      dynamicKey
    )}&text=${encodeURIComponent(shareText)}`;

    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(tgShareUrl);
    } else {
      window.open(tgShareUrl, "_blank");
    }
  };

  const handleOpenExternalBridge = () => {
    if (isExpired) return alert("သက်တမ်းကုန်ဆုံးနေပါသည်။");

    // 1. Copy key immediately as backup
    navigator.clipboard.writeText(dynamicKey).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);

    // 2. Build deep link depending on protocol
    const targetDeepLink =
      protocol === "outline"
        ? dynamicKey
        : `kmmrv2://install-config?url=${encodeURIComponent(dynamicKey)}&name=${encodeURIComponent(
            "K-MMR VPN"
          )}`;

    const baseUrl =
      typeof window !== "undefined"
        ? window.location.origin
        : `https://${domain || "kmmrvpn-two.vercel.app"}`;

    const bridgeUrl = `${baseUrl}/open-link?type=${protocol}&name=${encodeURIComponent(
      "K-MMR VPN"
    )}&url=${encodeURIComponent(targetDeepLink)}`;

    // 3. Force open in external browser (Chrome/Brave/Safari)
    const tg = (window as any).Telegram?.WebApp;
    if (tg && typeof tg.openLink === "function") {
      tg.openLink(bridgeUrl);
    } else {
      window.open(bridgeUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handleContactAdmin = (customText: string) => {
    const tg = (window as any).Telegram?.WebApp;
    const url = `https://t.me/${adminUsername.replace("@", "")}?text=${encodeURIComponent(
      customText
    )}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  };

  const groupedByCountry = filteredServers.reduce((acc, srv) => {
    if (!acc[srv.country]) acc[srv.country] = [];
    acc[srv.country].push(srv);
    return acc;
  }, {} as Record<string, ServerItem[]>);

  return (
    <div className="min-h-screen bg-[#0b1120] text-white pb-24 max-w-md mx-auto relative shadow-2xl">
      {/* Top Header */}
      <div className="bg-gradient-to-b from-[#132a5e] via-[#0f1d3e] to-[#0b1120] pt-5 pb-6 px-5 rounded-b-3xl border-b border-slate-800/80">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shadow-lg shadow-cyan-500/10">
              <Shield className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="font-bold text-lg tracking-wide text-white">K-MMR VPN</h1>
              <p className="text-[11px] text-cyan-400 font-medium">
                DYNAMIC CLOUD • HIGH-SPEED
              </p>
            </div>
          </div>

          {isAdmin && (
            <button
              onClick={() => setActiveTab(activeTab === "admin" ? "home" : "admin")}
              className={`p-2.5 rounded-xl border transition ${
                activeTab === "admin"
                  ? "bg-cyan-500 text-slate-950 border-cyan-400"
                  : "bg-slate-800/80 text-cyan-400 border-slate-700"
              }`}
            >
              <Settings className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3.5 bg-slate-900/70 backdrop-blur p-3.5 rounded-2xl border border-slate-800/80">
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-lg font-bold shadow-md">
            {userProfile?.name?.charAt(0).toUpperCase() || "U"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-slate-400">မင်္ဂလာပါ</p>
            <h2 className="font-bold text-base truncate">{userProfile?.name}</h2>
            <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <Crown className="w-3.5 h-3.5" />
              <span>{userProfile?.isPremium ? "VIP Premium" : "Free Trial (3 Days)"}</span>
            </div>
          </div>
          <div className="text-right text-xs text-slate-400">
            <span>ID: {tgUser?.id}</span>
          </div>
        </div>
      </div>

      {/* TAB 1: HOME */}
      {activeTab === "home" && (
        <div className="px-5 mt-4 space-y-5">
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#151e32] rounded-2xl border border-slate-800">
            <button
              onClick={() => setProtocol("outline")}
              className={`py-2.5 rounded-xl text-sm font-semibold transition ${
                protocol === "outline" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"
              }`}
            >
              Outline VPN
            </button>
            <button
              onClick={() => setProtocol("v2ray")}
              className={`py-2.5 rounded-xl text-sm font-semibold transition ${
                protocol === "v2ray" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"
              }`}
            >
              V2Ray (VLESS)
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                ချိတ်ဆက်ထားသော SERVER
              </p>
              {userProfile?.isPremium && (
                <button
                  disabled={autoSwitching}
                  onClick={async () => {
                    if (!tgUser) return;
                    setAutoSwitching(true);
                    try {
                      const res = await fetch("/api/health", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ tgId: tgUser.id, protocol }),
                      });
                      const data = await res.json();
                      if (data.success && data.server) {
                        alert(
                          `⚡ အမြန်ဆုံး Server (${data.server.flag} ${data.server.name} - ${data.server.latency}ms) သို့ ပြောင်းလဲပြီးပါပြီ!`
                        );
                      } else {
                        alert(data.error || "လက်ရှိ Server က အကောင်းဆုံး ဖြစ်နေပါသည်။");
                      }
                    } finally {
                      setAutoSwitching(false);
                    }
                  }}
                  className="text-[11px] font-bold text-amber-400 hover:text-amber-300"
                >
                  {autoSwitching ? "⏳ စစ်နေသည်..." : "⚡ Auto-Switch (VIP)"}
                </button>
              )}
            </div>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <span className="text-3xl">{currentServer?.flag || "🌐"}</span>
                <div>
                  <h3 className="font-bold text-base">
                    {currentServer ? currentServer.name : "Server မရွေးရသေးပါ"}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                    <span
                      className={
                        currentServer?.tier === "premium"
                          ? "text-amber-400 font-semibold"
                          : "text-cyan-400"
                      }
                    >
                      {currentServer?.tier === "premium" ? "Premium" : "Trial"}
                    </span>
                    <span>•</span>
                    <span className="text-emerald-400 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
                      {currentServer?.ping || 80} ms
                    </span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setActiveTab("servers")}
                className="px-3.5 py-2 rounded-xl bg-slate-800 text-cyan-400 text-xs font-semibold border border-slate-700"
              >
                ပြောင်းမည်
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              လက်ရှိ PACKAGE & သက်တမ်း
            </p>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base">
                    {isExpired
                      ? "သက်တမ်းကုန်ဆုံးနေပါသည်"
                      : userProfile?.isPremium
                      ? "VIP Unlimited Plan"
                      : "Free Trial Plan (3 Days)"}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Exp:{" "}
                    {userProfile
                      ? new Date(userProfile.expireAt).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "..."}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    isExpired ? "bg-rose-500/20 text-rose-400" : "bg-cyan-500/15 text-cyan-400"
                  }`}
                >
                  {isExpired ? "Expired" : `${daysLeft} ရက် ကျန်`}
                </span>
              </div>

              {/* Watch Ad to Extend Trial by +1 Day (Trial Users Only) */}
              {!userProfile?.isPremium && (
                <button
                  type="button"
                  disabled={watchingAd || !canClaimDailyAd}
                  onClick={handleExtendTrialWithAd}
                  className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
                    canClaimDailyAd
                      ? "bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25"
                      : "bg-slate-800/80 border border-slate-700 text-slate-500 cursor-not-allowed"
                  }`}
                >
                  <Gift className="w-4 h-4" />
                  <span>
                    {watchingAd
                      ? "ကြော်ငြာ ဖွင့်နေပါသည်..."
                      : canClaimDailyAd
                      ? "ကြော်ငြာကြည့်ပြီး +၁ ရက် အခမဲ့ တိုးမည်"
                      : "ယနေ့အတွက် +၁ ရက် တိုးပြီးပါပြီ (၂၄ နာရီစောင့်ပါ)"}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                သင်၏ ACCESS KEY
              </p>
              <button
                onClick={() => setShowResetKeyModal(true)}
                disabled={isExpired || resetsRemaining <= 0}
                className={`flex items-center gap-1 text-[11px] font-medium ${
                  isExpired || resetsRemaining <= 0
                    ? "text-slate-600 cursor-not-allowed opacity-60"
                    : "text-amber-400"
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>
                  {isExpired ? "ပိတ်ထားသည်" : `Key အသစ်ထုတ်မည် (${resetsRemaining}/3)`}
                </span>
              </button>
            </div>

            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              {isExpired ? (
                <div className="bg-rose-500/10 border border-rose-500/30 p-3.5 rounded-xl text-center space-y-2">
                  <p className="text-xs text-rose-400 font-semibold">
                    ⛔ သက်တမ်းကုန်ဆုံးသွားပါသဖြင့် Key ကို ပိတ်ထားပါသည်။
                  </p>
                  <button
                    onClick={() => setActiveTab("packages")}
                    className="px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-bold"
                  >
                    သက်တမ်းပြန်တိုးရန်
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2 bg-[#0b1120] p-3 rounded-xl border border-slate-800">
                    <code className="text-xs text-slate-300 break-all font-mono leading-relaxed">
                      {dynamicKey}
                    </code>
                    <button
                      onClick={handleCopyKey}
                      className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-medium text-cyan-400"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{copied ? "ကူးပြီး" : "ကူးယူမည်"}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={handleShareToTelegramChat}
                      className="flex items-center gap-1.5 text-xs text-cyan-400 font-medium"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Key မျှဝေမည် (TG Chat)</span>
                    </button>
                    <button
                      onClick={() =>
                        handleContactAdmin(
                          `မင်္ဂလာပါ Admin၊ VPN Key စစ်ဆေးပေးပါခင်ဗျာ။ (ID: ${tgUser?.id})`
                        )
                      }
                      className="flex items-center gap-1.5 text-xs text-rose-400 font-medium"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Admin ဆက်သွယ်ရန်</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {!isExpired && (
            <button
              onClick={handleOpenExternalBridge}
              className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <span>
                {protocol === "outline"
                  ? "Outline တွင် Key ထည့်မည်"
                  : "V2Ray (K-MMR) တွင် Key ထည့်မည်"}
              </span>
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* TAB 2: SERVERS */}
      {activeTab === "servers" && (
        <div className="px-5 mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">ဆာဗာများ</h2>
            <div className="flex gap-1.5 bg-[#151e32] p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setProtocol("outline")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  protocol === "outline" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"
                }`}
              >
                Outline
              </button>
              <button
                onClick={() => setProtocol("v2ray")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  protocol === "v2ray" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"
                }`}
              >
                V2Ray
              </button>
            </div>
          </div>

          {/* 15-min VIP Unlock Active Status Badge */}
          {!userProfile?.isPremium && isVipTempUnlocked && (
            <div className="bg-amber-500/15 border border-amber-500/40 px-3.5 py-2 rounded-xl text-xs text-amber-300 flex items-center justify-between">
              <span className="font-semibold">🎉 VIP Server ခဏဖွင့်ထားသည်</span>
              <span className="font-bold">{unlockMinsLeft} မိနစ် ကျန်</span>
            </div>
          )}

          {/* Auto-Switch On/Off Toggle Card */}
          <div className="bg-[#151e32] p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 mt-0.5">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">
                  Auto-Switch (ချိတ်မရလျှင် အလိုအလျောက်ပြောင်းစနစ်)
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">
                  ရွေးထားသော Server ချိတ်မရပါက ထိုနိုင်ငံထဲမှ အကောင်းဆုံး Server သို့
                  အလိုအလျောက် ပြောင်းပေးပါမည်။
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleAutoSwitch}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition ${
                autoSwitchEnabled
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                  : "bg-slate-800 text-slate-400 border border-slate-700"
              }`}
            >
              {autoSwitchEnabled ? "ဖွင့်ထားသည်" : "ပိတ်ထားသည်"}
            </button>
          </div>

          <div className="space-y-2.5">
            {Object.entries(groupedByCountry).map(([country, list]) => {
              const isExpanded = expandedCountry === country;
              return (
                <div
                  key={country}
                  className="bg-[#151e32] rounded-2xl border border-slate-800 overflow-hidden"
                >
                  <button
                    onClick={() => setExpandedCountry(isExpanded ? null : country)}
                    className="w-full p-4 flex items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-3.5">
                      <span className="text-3xl">{list[0].flag}</span>
                      <div>
                        <h3 className="font-bold text-base">{country}</h3>
                        <p className="text-xs text-slate-400">Server {list.length} ခု</p>
                      </div>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-slate-400" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-800/80 bg-[#0f172a] divide-y divide-slate-800/60">
                      {list.map((srv) => {
                        const active = srv.id === currentServer?.id;
                        const locked =
                          srv.tier === "premium" && !userProfile?.isPremium && !isVipTempUnlocked;
                        return (
                          <button
                            key={srv.id}
                            onClick={() => handleSelectServer(srv)}
                            className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-800/50 transition"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                              <div className="text-left">
                                <p className="text-sm font-medium flex items-center gap-1.5">
                                  <span>{srv.name}</span>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                      srv.tier === "premium"
                                        ? "bg-amber-500/20 text-amber-400"
                                        : "bg-cyan-500/20 text-cyan-400"
                                    }`}
                                  >
                                    {srv.tier === "premium" ? "VIP" : "TRIAL"}
                                  </span>
                                </p>
                                <p className="text-[11px] text-emerald-400">{srv.ping || 80} ms</p>
                              </div>
                            </div>
                            <span
                              className={`text-xs px-2.5 py-1 rounded-lg font-semibold ${
                                locked
                                  ? "bg-amber-500/20 text-amber-400"
                                  : active
                                  ? "bg-cyan-500/20 text-cyan-400"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {locked ? "🔒 VIP / Ad" : active ? "လက်ရှိ" : "ချိတ်ဆက်မည်"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 320x50 Banner at the bottom of Servers List (Above Bottom Nav) for Trial Users */}
          <div className="pt-2">
            <AdBanner320x50 />
          </div>
        </div>
      )}

      {/* TAB 3: PACKAGES */}
      {activeTab === "packages" && (
        <div className="px-5 mt-4 space-y-4">
          <h2 className="text-xl font-bold">ပက်ကေ့ချ်များ</h2>
          <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-2 text-xs text-slate-300">
            <p className="text-slate-400 font-semibold mb-1">PACKAGE တိုင်းတွင် ပါဝင်သည်များ:</p>
            <p className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="w-4 h-4" />{" "}
              <span>မြန်နှုန်းမြင့် VIP Premium Server များ</span>
            </p>
            <p className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="w-4 h-4" />{" "}
              <span>ကြော်ငြာလုံးဝမပါ (No Ads)</span>
            </p>
            <p className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="w-4 h-4" />{" "}
              <span>Data အကန့်အသတ်မရှိ (Unlimited Bandwidth)</span>
            </p>
            <p className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="w-4 h-4" /> <span>24/7 Admin Customer Service</span>
            </p>
          </div>

          <div className="space-y-3">
            {packages.map((pkg) => {
              const isSelected = pkg.id === selectedPkg?.id;
              return (
                <div
                  key={pkg.id}
                  onClick={() => setSelectedPkgId(pkg.id)}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${
                    isSelected
                      ? "bg-[#152542] border-[#2aa8ff] shadow-lg shadow-cyan-500/10"
                      : "bg-[#151e32] border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base">{pkg.name}</h3>
                      {pkg.badge && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-400 font-semibold">
                          {pkg.badge}
                        </span>
                      )}
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        isSelected ? "border-[#2aa8ff] bg-[#2aa8ff]" : "border-slate-600"
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-slate-950 font-bold" />}
                    </div>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    သက်တမ်း {pkg.days} ရက် • VIP Servers • No Ads
                  </p>
                  <p className="text-lg font-bold text-white mt-2">
                    {pkg.price.toLocaleString()} ကျပ်
                  </p>
                </div>
              );
            })}
          </div>

          {selectedPkg && (
            <button
              onClick={() => setShowPaymentModal(true)}
              className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <span>
                ဝယ်ယူမည် {selectedPkg.name} • {selectedPkg.price.toLocaleString()} ကျပ်
              </span>
            </button>
          )}
        </div>
      )}

      {/* TAB 4: ADMIN PANEL */}
      {activeTab === "admin" && isAdmin && (
        <AdminPanel
          servers={servers}
          packages={packages}
          allUsers={allUsers}
          adminIds={adminIds}
          superAdminId={SUPER_ADMIN_ID}
          domain={domain}
          initialChannelLink={channelLink}
          initialAdminUsername={adminUsername}
          initialGithubRepoUrl={githubRepoUrl}
          initialSourceChannel={sourceChannelUsername}
          initialScrapeHours={scrapeIntervalHours}
          lastScrapeAt={lastScrapeAt}
        />
      )}

      {/* Payment Details & Slip Upload Modal */}
      {showPaymentModal && selectedPkg && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-white">ငွေလွှဲပေးချေရန်</h3>
                <p className="text-xs text-cyan-400 mt-0.5">
                  {selectedPkg.name} • {selectedPkg.price.toLocaleString()} ကျပ်
                </p>
              </div>
                            <button
                type="button"
                disabled={slipUploading}
                onClick={() => setShowPaymentModal(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ပိတ်မည်
              </button>

            </div>

            <div className="bg-[#0b1120] border border-slate-800 rounded-xl p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">KBZPay / WavePay</span>
                <button
                  type="button"
                  onClick={handleCopyPayPhone}
                  className="flex items-center gap-1.5 font-mono font-bold text-cyan-400 bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 rounded-lg"
                >
                  <span>09666587618</span>
                  {copiedPhone ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="flex items-center justify-between border-t border-slate-800 pt-2">
                <span className="text-slate-400">Receiver Name</span>
                <span className="font-bold text-white">Phoe La Min</span>
              </div>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 text-xs text-amber-200 leading-relaxed space-y-1">
              <p className="font-bold text-amber-400">⚠️ အရေးကြီးသတိပေးချက်:</p>
              <p>
                ငွေလွှဲသည့်အခါ <strong>Note</strong> နေရာတွင် VPN ဝယ်ယူရန်၊ သက်တမ်းတိုးရန်ဟု{" "}
                <strong>လုံးဝ မရေးဘဲ</strong>{" "}
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold">
                  Pocket Money
                </span>{" "}
                ဟုသာ ရေးပေးပါ။
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <label
                className={`w-full py-3.5 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer ${
                  slipUploading ? "opacity-60 pointer-events-none" : ""
                }`}
              >
                <span>
                  {slipUploading
                    ? "⏳ ငွေလွှဲပြေစာ စစ်ဆေးနေပါသည်..."
                    : "ငွေလွှဲပြေစာ (Screenshot) တင်၍ Auto VIP ယူမည်"}
                </span>
                                <input
                  type="file"
                  accept="image/*"
                  disabled={slipUploading}
                  onChange={handleUploadPaymentSlip}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  handleContactAdmin(
                    `မင်္ဂလာပါ Admin၊ K-MMR VPN အတွက် "${selectedPkg.name}" (${selectedPkg.price.toLocaleString()} ကျပ်) Package ဝယ်ယူချင်ပါတယ်ခင်ဗျာ။\n\nMy ID: ${tgUser?.id}`
                  )
                }
                className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-300 font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5 text-cyan-400" />
                <span>Admin ထံ တိုက်ရိုက်ဆက်သွယ်ရန်</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIP Server Choice Modal: Buy VIP or Watch Ad for 15-Min Unlock */}
      {vipModalServer && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-5">
          <div className="bg-[#151e32] border border-amber-500/40 rounded-2xl p-5 w-full max-w-sm space-y-4">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto mb-2">
                <Crown className="w-6 h-6 text-amber-400" />
              </div>
              <h3 className="font-bold text-base text-white">
                {vipModalServer.flag} {vipModalServer.name} (VIP)
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                ဤ Server ကို အသုံးပြုရန် VIP Member ဝယ်ယူနိုင်သလို၊ ကြော်ငြာခဏကြည့်ပြီး{" "}
                <strong className="text-amber-300">၁၅ မိနစ်စာ အခမဲ့</strong> စမ်းသပ်အသုံးပြုနိုင်ပါသည်။
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={watchingAd}
                onClick={handleWatchAdForVipServer}
                className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center justify-center gap-2"
              >
                <PlayCircle className="w-4 h-4" />
                <span>
                  {watchingAd
                    ? "ကြော်ငြာ ဖွင့်နေပါသည်..."
                    : "ကြော်ငြာကြည့်ပြီး ၁၅ မိနစ် သုံးမည်"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVipModalServer(null);
                  setActiveTab("packages");
                }}
                className="w-full py-3 rounded-xl bg-[#2aa8ff] text-slate-950 text-xs font-bold"
              >
                VIP Package ဝယ်ယူမည် (No Ads)
              </button>
              <button
                type="button"
                onClick={() => setVipModalServer(null)}
                className="w-full py-2.5 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
              >
                မလုပ်တော့ပါ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Key Regenerate Warning & Confirmation Modal */}
      {showResetKeyModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-5">
          <div className="bg-[#151e32] border border-amber-500/40 rounded-2xl p-5 w-full max-w-sm space-y-4">
            <h3 className="font-bold text-base text-amber-400">
              ⚠️ Key အသစ်ထုတ်ယူမည်လား?
            </h3>
            <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
              <p>
                • Key အသစ်ကို <strong className="text-white">တစ်ပတ်လျှင် (၃) ကြိမ်</strong>{" "}
                သာ ထုတ်ယူခွင့်ရှိပါသည်။ (ယခုကျန်ရှိ: {resetsRemaining}/3 ကြိမ်)
              </p>
              <p>
                • Key အသစ်ထုတ်လိုက်ပါက <strong className="text-rose-400">Key အဟောင်း ချက်ချင်း ပျက်ပြယ်သွားပါမည်။</strong>
              </p>
              <p>
                • Key အသစ်ထုတ်ပြီးပါက{" "}
                <strong className="text-cyan-400">Outline သို့မဟုတ် V2Ray App</strong> တွင် Key
                အသစ်ကို ပြန်လည်ထည့်သွင်း (Change) ပေးရန် လိုအပ်ပါသည်။
              </p>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetKeyModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
              >
                မလုပ်တော့ပါ
              </button>
              <button
                type="button"
                disabled={resettingKey}
                onClick={confirmAndRegenerateKey}
                className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold"
              >
                {resettingKey ? "ထုတ်နေသည်..." : "အတည်ပြု ထုတ်ယူမည်"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar */}
      <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-[#0f172a]/95 backdrop-blur border-t border-slate-800 flex justify-around py-2.5 px-4 z-40">
        <button
          onClick={() => setActiveTab("home")}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${
            activeTab === "home" ? "text-[#2aa8ff]" : "text-slate-400"
          }`}
        >
          <Home className="w-5 h-5" />
          <span>ပင်မ</span>
        </button>
        <button
          onClick={() => setActiveTab("servers")}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${
            activeTab === "servers" ? "text-[#2aa8ff]" : "text-slate-400"
          }`}
        >
          <Server className="w-5 h-5" />
          <span>ဆာဗာများ</span>
        </button>
        <button
          onClick={() => setActiveTab("packages")}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${
            activeTab === "packages" ? "text-[#2aa8ff]" : "text-slate-400"
          }`}
        >
          <Package className="w-5 h-5" />
          <span>ပက်ကေ့ချ်များ</span>
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveTab("admin")}
            className={`flex flex-col items-center gap-1 text-xs font-medium ${
              activeTab === "admin" ? "text-[#2aa8ff]" : "text-slate-400"
            }`}
          >
            <Settings className="w-5 h-5" />
            <span>Admin</span>
          </button>
        )}
      </div>      
            {/* Full-Screen Loading Overlay (Blocks all clicks during verification) */}
      {slipUploading && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[999] flex flex-col items-center justify-center p-6 text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-[#151e32] border border-cyan-500/40 rounded-2xl p-6 w-full max-w-xs flex flex-col items-center gap-4 shadow-2xl shadow-cyan-500/10">
            <div className="w-12 h-12 rounded-full border-4 border-slate-700 border-t-cyan-400 animate-spin" />
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-white">
                ငွေလွှဲပြေစာ စစ်ဆေးနေပါသည်...
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                ခေတ္တစောင့်ဆိုင်းပေးပါ။ စစ်ဆေးနေစဉ်အတွင်း App ကို မပိတ်ပါနှင့်။
              </p>
            </div>
          </div>
        </div>
      )}      
    </div>
  );
}
