"use client";

import React, { useEffect, useState, useCallback } from "react";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  arrayUnion,
  arrayRemove,
  writeBatch,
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
  Trash2,
  Edit3,
  ChevronDown,
  ChevronUp,
  Search,
  ExternalLink,
  Crown,
  RefreshCw,
  MessageCircle,
  Lock,
  Send,
  UserPlus,
  CheckCircle2,
  Link as LinkIcon,
  CalendarPlus,
  UserX,
  AlertTriangle,
  Bot,
  Layers,
  Clock,
  Activity,
  Plus,
  X,
  Globe,
} from "lucide-react";
import {
  parseSingleServerKey,
  extractAllKeysFromText,
  getCanonicalKeyBase,
} from "@/lib/keyParser";

interface ServerItem {
  id: string;
  name: string;
  country: string;
  flag: string;
  category: "outline" | "v2ray";
  tier: "trial" | "premium";
  key: string;
  ping: number;
  addedBy?: "admin" | "bot";
  createdAt: number;
}

interface PackageItem {
  id: string;
  name: string;
  days: number;
  price: number;
  badge?: string;
}

interface UserProfile {
  tgId: string;
  name: string;
  username?: string;
  isPremium: boolean;
  isActive: boolean;
  expireAt: number;
  lastActiveAt?: number;
  accessKeyToken: string;
  keyResetHistory?: number[];
  selectedOutlineServerId?: string;
  selectedV2rayServerId?: string;
}

const SUPER_ADMIN_ID = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "8856358014";

function generateRandomToken() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let res = "kmmr_";
  for (let i = 0; i < 14; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
  return res;
}

function toSafeDateInputValue(ts: number | undefined): string {
  const validTs = typeof ts === "number" && !isNaN(ts) && ts > 0 ? ts : Date.now();
  const d = new Date(validTs);
  return isNaN(d.getTime()) ? new Date().toISOString().split("T")[0] : d.toISOString().split("T")[0];
}

function formatLastSeen(lastActiveAt?: number): { online: boolean; label: string } {
  if (!lastActiveAt || isNaN(lastActiveAt)) return { online: false, label: "Offline" };
  const diffMs = Date.now() - lastActiveAt;
  if (diffMs < 5 * 60 * 1000) return { online: true, label: "Online" };
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return { online: false, label: `${mins}m ago` };
  const hours = Math.floor(mins / 60);
  if (hours < 24) return { online: false, label: `${hours}h ago` };
  return { online: false, label: `${Math.floor(hours / 24)}d ago` };
}

export default function KMMRVPNApp() {
  const [isTelegramEnv, setIsTelegramEnv] = useState<boolean | null>(null);
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);
  const [checkingSub, setCheckingSub] = useState(false);
  const [subCheckError, setSubCheckError] = useState("");

  const [activeTab, setActiveTab] = useState<"home" | "servers" | "packages" | "admin">("home");
  const [protocol, setProtocol] = useState<"outline" | "v2ray">("outline");
  const [tgUser, setTgUser] = useState<{ id: string; name: string; username?: string } | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [servers, setServers] = useState<ServerItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [adminIds, setAdminIds] = useState<string[]>([SUPER_ADMIN_ID]);
  const [adminUsername, setAdminUsername] = useState("Farah_VPN");
  const [channelLink, setChannelLink] = useState("https://t.me/Farah_VPN");

  const [copied, setCopied] = useState(false);
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [selectedPkgId, setSelectedPkgId] = useState<string>("");
  const [autoSwitching, setAutoSwitching] = useState(false);

  // Admin UI States (Clean & Modal-Driven)
  const [adminSection, setAdminSection] = useState<"servers" | "users" | "packages" | "broadcast" | "settings">("servers");
  const [adminServerFilter, setAdminServerFilter] = useState<string>("all");
  const [adminServerSearch, setAdminServerSearch] = useState<string>("");
  const [adminUserCategory, setAdminUserCategory] = useState<"all" | "vip" | "trial" | "online">("all");
  const [cleaningUsers, setCleaningUsers] = useState(false);
  const [cleaningDeadServers, setCleaningDeadServers] = useState(false);
  const [deletingAllServers, setDeletingAllServers] = useState(false);

  // Server Add / Edit Modal States
  const [showServerModal, setShowServerModal] = useState(false);
  const [serverAddMode, setServerAddMode] = useState<"single" | "bulk">("single");
  const [editingServer, setEditingServer] = useState<ServerItem | null>(null);
  const [newKeyInput, setNewKeyInput] = useState("");
  const [newServerName, setNewServerName] = useState("");
  const [newServerCountry, setNewServerCountry] = useState("Singapore");
  const [newServerFlag, setNewServerFlag] = useState("🇸🇬");
  const [newServerCategory, setNewServerCategory] = useState<"outline" | "v2ray">("outline");
  const [newServerTier, setNewServerTier] = useState<"trial" | "premium">("trial");
  const [newServerPing, setNewServerPing] = useState<number>(80);

  const [bulkKeysText, setBulkKeysText] = useState("");
  const [bulkTier, setBulkTier] = useState<"trial" | "premium">("premium");
  const [bulkAdding, setBulkAdding] = useState(false);

  // User Edit Modal States
  const [userSearch, setUserSearch] = useState("");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editExpireTimestamp, setEditExpireTimestamp] = useState<number>(Date.now());
  const [editIsPremium, setEditIsPremium] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);

  // Package States
  const [pkgName, setPkgName] = useState("");
  const [pkgDays, setPkgDays] = useState(30);
  const [pkgPrice, setPkgPrice] = useState(5000);
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);

  // Broadcast States
  const [msgTarget, setMsgTarget] = useState("ALL");
  const [msgBody, setMsgBody] = useState("");
  const [msgBtnText, setMsgBtnText] = useState("🚀 K-MMR VPN ဖွင့်မည်");
  const [msgBtnUrl, setMsgBtnUrl] = useState("https://kmmrvpn-two.vercel.app/");
  const [sendingMsg, setSendingMsg] = useState(false);

  // Settings States
  const [newAdminIdInput, setNewAdminIdInput] = useState("");
  const [editChannelLinkInput, setEditChannelLinkInput] = useState("");
  const [editAdminUserInput, setEditAdminUserInput] = useState("");
  const [sourceChannelInput, setSourceChannelInput] = useState("");
  const [scrapeIntervalHours, setScrapeIntervalHours] = useState<number>(6);
  const [lastScrapeAt, setLastScrapeAt] = useState<number>(0);
  const [scrapingNow, setScrapingNow] = useState(false);
  const [savingScraperSettings, setSavingScraperSettings] = useState(false);

  const isAdmin = tgUser ? adminIds.includes(tgUser.id) : false;

  useEffect(() => {
    if (typeof window !== "undefined") {
      setDomain(window.location.host);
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
        if (data.adminUsername) {
          setAdminUsername(data.adminUsername);
          setEditAdminUserInput(data.adminUsername);
        }
        if (data.channelLink) {
          setChannelLink(data.channelLink);
          setEditChannelLinkInput(data.channelLink);
        }
        if (data.sourceChannelUsername !== undefined) setSourceChannelInput(data.sourceChannelUsername);
        if (data.scrapeIntervalHours) setScrapeIntervalHours(Number(data.scrapeIntervalHours));
        if (data.lastScrapeAt) setLastScrapeAt(Number(data.lastScrapeAt));
      } else {
        await setDoc(sysRef, {
          adminIds: [SUPER_ADMIN_ID],
          adminUsername: "Farah_VPN",
          channelLink: "https://t.me/Farah_VPN",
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
        if (!silent) setSubCheckError("Channel Join မလုပ်ရသေးပါ (သို့) ခေတ္တစောင့်ပြီး ထပ်စစ်ကြည့်ပါ။");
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

  useEffect(() => {
    if (!tgUser || !isTelegramEnv) return;
    const userRef = doc(db, "users", tgUser.id);
    const unsub = onSnapshot(userRef, async (snap) => {
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        if (!data.accessKeyToken) {
          await updateDoc(userRef, { accessKeyToken: generateRandomToken(), lastActiveAt: Date.now() });
        }
        setUserProfile(data);
      } else {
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
        };
        await setDoc(userRef, newProfile);
        setUserProfile(newProfile);
      }
    });
    updateDoc(userRef, { lastActiveAt: Date.now() }).catch(() => {});
    const heartbeat = setInterval(() => updateDoc(userRef, { lastActiveAt: Date.now() }).catch(() => {}), 120000);
    return () => {
      unsub();
      clearInterval(heartbeat);
    };
  }, [tgUser, isTelegramEnv]);

  useEffect(() => {
    if (!isTelegramEnv) return;
    const unsub = onSnapshot(query(collection(db, "servers"), orderBy("createdAt", "desc")), (snap) => {
      setServers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServerItem, "id">) })));
    });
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
  }, [isTelegramEnv]);

  useEffect(() => {
    if (!isAdmin) return;
    return onSnapshot(collection(db, "users"), (snap) => {
      setAllUsers(snap.docs.map((d) => d.data() as UserProfile));
    });
  }, [isAdmin]);

  if (isTelegramEnv === null) {
    return <div className="min-h-screen bg-[#0b1120] flex items-center justify-center text-cyan-400">Loading...</div>;
  }

  if (isTelegramEnv === false) {
    return (
      <div className="min-h-screen bg-[#070b14] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center mb-4">
          <Lock className="w-8 h-8 text-rose-400" />
        </div>
        <h1 className="text-xl font-bold text-rose-400">403 - Access Restricted</h1>
        <p className="text-sm text-slate-400 mt-2 max-w-xs">
          ဤစနစ်ကို Web Browser မှ တိုက်ရိုက်ဝင်ရောက်ခွင့် ပိတ်ပင်ထားပါသည်။ Telegram Bot မှတစ်ဆင့်သာ ဝင်ရောက်အသုံးပြုပါ။
        </p>
      </div>
    );
  }

  if (isSubscribed === false) {
    const handleJoinChannel = () => {
      const tg = (window as any).Telegram?.WebApp;
      if (tg && tg.openTelegramLink && channelLink.includes("t.me")) tg.openTelegramLink(channelLink);
      else window.open(channelLink, "_blank");
    };
    return (
      <div className="min-h-screen bg-[#0b1120] text-white flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center mb-4">
          <Shield className="w-8 h-8 text-cyan-400" />
        </div>
        <h1 className="text-xl font-bold text-white">K-MMR VPN Channel Join ရန်လိုအပ်ပါသည်</h1>
        <p className="text-sm text-slate-400 mt-2 leading-relaxed">
          Free VPN (၃ ရက်စာ) အသုံးပြုနိုင်ရန် ကျွန်ုပ်တို့၏ Official Telegram Channel ကို Join ပြုလုပ်ပေးပါ။ Join ပြီးပါက အလိုအလျောက် ပွင့်သွားပါမည်။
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
            <span>{checkingSub ? "အလိုအလျောက် စစ်ဆေးနေပါသည်..." : "2. Join ပြီးပါပြီ (ပြန်လည်စစ်ဆေးမည်)"}</span>
          </button>
        </div>
      </div>
    );
  }

  const isExpired = userProfile ? userProfile.expireAt < Date.now() || !userProfile.isActive : false;
  const daysLeft = userProfile ? Math.max(0, Math.ceil((userProfile.expireAt - Date.now()) / 86400000)) : 0;
  const filteredServers = servers.filter((s) => s.category === protocol);
  const selectedServerId = protocol === "outline" ? userProfile?.selectedOutlineServerId : userProfile?.selectedV2rayServerId;
  const availableUserServers = filteredServers.filter((s) => userProfile?.isPremium || s.tier === "trial");
  const trialServers = filteredServers.filter((s) => s.tier === "trial");
  const currentServer = availableUserServers.find((s) => s.id === selectedServerId) || trialServers[0];

  const token = userProfile?.accessKeyToken || "";
  const dynamicKey =
    protocol === "outline"
      ? `ssconf://${domain}/api/sub/outline/${token}#K-MMR-VPN`
      : `https://${domain}/api/sub/v2ray/${token}`;

  const oneWeekAgo = Date.now() - 7 * 86400000;
  const recentResets = (userProfile?.keyResetHistory || []).filter((ts) => ts > oneWeekAgo);
  const resetsRemaining = Math.max(0, 3 - recentResets.length);

  const handleRegenerateKey = async () => {
    if (!tgUser || !userProfile || isExpired || resetsRemaining <= 0) return;
    if (!confirm(`Key အသစ်ထုတ်ပါက Key အဟောင်း ပျက်သွားပါမည်။ ဆက်လုပ်မလား? (${resetsRemaining}/3 ကျန်)`)) return;
    await updateDoc(doc(db, "users", tgUser.id), {
      accessKeyToken: generateRandomToken(),
      keyResetHistory: [...recentResets, Date.now()],
    });
    alert("Key အသစ် ထုတ်ယူပြီးပါပြီ။");
  };

  const handleSelectServer = async (server: ServerItem) => {
    if (!tgUser || !userProfile) return;
    if (server.tier === "premium" && !userProfile.isPremium) {
      alert("ဤ Server သည် VIP Member များအတွက်သာ ဖြစ်ပါသည်။");
      setActiveTab("packages");
      return;
    }
    await updateDoc(doc(db, "users", tgUser.id), {
      [server.category === "outline" ? "selectedOutlineServerId" : "selectedV2rayServerId"]: server.id,
    });
    setActiveTab("home");
  };

  const handleCopyKey = () => {
    if (isExpired) return alert("သက်တမ်းကုန်ဆုံးနေပါသည်။");
    navigator.clipboard.writeText(dynamicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenOutlineApp = () => {
    if (isExpired) return alert("သက်တမ်းကုန်ဆုံးနေပါသည်။");
    navigator.clipboard.writeText(dynamicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openLink) {
      try {
        tg.openLink(dynamicKey);
      } catch {}
    }
    alert("✅ Key ကို Copy ကူးပြီးပါပြီ! Outline App ဖွင့်ပြီး Paste ချ၍ Add လုပ်ပါ။");
  };

  const handleContactAdmin = (customText: string) => {
    const tg = (window as any).Telegram?.WebApp;
    const url = `https://t.me/${adminUsername.replace("@", "")}?text=${encodeURIComponent(customText)}`;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  };

  const existingDuplicateServer = newKeyInput.trim()
    ? servers.find((s) => s.id !== editingServer?.id && getCanonicalKeyBase(s.key) === getCanonicalKeyBase(newKeyInput))
    : undefined;

  const closeServerModal = () => {
    setShowServerModal(false);
    setEditingServer(null);
    setNewKeyInput("");
    setNewServerName("");
    setNewServerCountry("Singapore");
    setNewServerFlag("🇸🇬");
    setNewServerPing(80);
    setBulkKeysText("");
  };

  const openAddServerModal = (mode: "single" | "bulk" = "single") => {
    setEditingServer(null);
    setServerAddMode(mode);
    setNewKeyInput("");
    setNewServerName("");
    setNewServerCountry("Singapore");
    setNewServerFlag("🇸🇬");
    setNewServerPing(80);
    setShowServerModal(true);
  };

  const startEditServer = (srv: ServerItem) => {
    setServerAddMode("single");
    setEditingServer(srv);
    setNewKeyInput(srv.key);
    setNewServerName(srv.name);
    setNewServerCountry(srv.country);
    setNewServerFlag(srv.flag);
    setNewServerCategory(srv.category);
    setNewServerTier(srv.tier || "trial");
    setNewServerPing(srv.ping || 80);
    setShowServerModal(true);
  };

  const handleKeyPasteAutoFill = (val: string) => {
    const parsed = parseSingleServerKey(val);
    if (parsed) {
      setNewKeyInput(parsed.formattedKey);
      setNewServerCategory(parsed.category);
      setNewServerFlag(parsed.flag);
      setNewServerCountry(parsed.country);
      if (!editingServer) {
        const count = servers.filter((s) => s.country === parsed.country).length;
        setNewServerName(`${parsed.country} #${count + 1}`);
      }
    } else {
      setNewKeyInput(val);
    }
  };

  const handleSaveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyInput.trim() || existingDuplicateServer) return;
    const parsed = parseSingleServerKey(newKeyInput);
    const payload = {
      name: newServerName.trim(),
      country: newServerCountry.trim(),
      flag: newServerFlag.trim(),
      category: newServerCategory,
      tier: newServerTier,
      key: parsed ? parsed.formattedKey : newKeyInput.trim(),
      ping: Number(newServerPing) || 80,
      addedBy: editingServer?.addedBy || "admin",
    };
    if (editingServer) {
      await updateDoc(doc(db, "servers", editingServer.id), payload);
      alert("✅ Server ပြင်ဆင်ပြီးပါပြီ!");
    } else {
      await addDoc(collection(db, "servers"), { ...payload, createdAt: Date.now() });
      alert("✅ Server အသစ်ထည့်သွင်းပြီးပါပြီ!");
    }
    closeServerModal();
  };

  const handleBulkAddServers = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedList = extractAllKeysFromText(bulkKeysText);
    if (parsedList.length === 0) return alert("Server Link (ss://, vless://, vmess://) မတွေ့ပါ။");
    setBulkAdding(true);
    try {
      const existingBases = new Set(servers.map((s) => getCanonicalKeyBase(s.key)));
      const countryCounts: Record<string, number> = {};
      servers.forEach((s) => (countryCounts[s.country] = (countryCounts[s.country] || 0) + 1));
      let added = 0;
      let skipped = 0;
      for (const item of parsedList) {
        if (existingBases.has(item.canonicalBase)) {
          skipped++;
          continue;
        }
        existingBases.add(item.canonicalBase);
        countryCounts[item.country] = (countryCounts[item.country] || 0) + 1;
        await addDoc(collection(db, "servers"), {
          name: `${item.country} #${countryCounts[item.country]}`,
          country: item.country,
          flag: item.flag,
          category: item.category,
          tier: bulkTier,
          key: item.formattedKey,
          ping: 80,
          addedBy: "admin",
          createdAt: Date.now(),
        });
        added++;
      }
      closeServerModal();
      alert(`✅ Bulk Add ပြီးပါပြီ!\n• အသစ်ထည့်ပြီး: ${added} ခု\n• ထပ်နေ၍ ကျော်လိုက်သည်: ${skipped} ခု`);
    } finally {
      setBulkAdding(false);
    }
  };

  const handleCleanupDeadServers = async () => {
    if (servers.length === 0) return alert("စစ်ဆေးရန် Server မရှိသေးပါ။");
    if (!confirm(`လက်ရှိ Server (${servers.length}) ခုလုံးကို ချိတ်ဆက်စစ်ဆေးပြီး Dead Server များကို ဖျက်ပစ်မည်လား?`)) return;
    setCleaningDeadServers(true);
    try {
      const res = await fetch("/api/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cleanup_dead" }),
      });
      const data = await res.json();
      if (data.success) {
        alert(
          `🧹 Dead Server စစ်ဆေးမှု ပြီးဆုံးပါပြီ!\n\n` +
            `• စုစုပေါင်းစစ်ဆေးပြီး: ${data.total} ခု\n` +
            `• အသုံးပြု၍ရဆဲ (Alive): ${data.aliveCount ?? data.alive} ခု\n` +
            `• Dead ဖြစ်၍ ဖျက်လိုက်သည်: ${data.removedCount ?? data.removed} ခု`
        );
      } else {
        alert(data.error || "စစ်ဆေးမှု မအောင်မြင်ပါ။");
      }
    } catch {
      alert("Server များ စစ်ဆေးရာတွင် အမှားအယွင်းရှိနေပါသည်။");
    } finally {
      setCleaningDeadServers(false);
    }
  };

  const handleDeleteAllServers = async () => {
    if (servers.length === 0) return alert("ဖျက်ရန် Server မရှိပါ။");
    if (!confirm(`⚠️ သတိပေးချက်: ထည့်ထားသမျှ Server (${servers.length}) ခုလုံးကို အပြီးတိုင် ဖျက်ပစ်မှာ သေချာပါသလား?`)) return;
    setDeletingAllServers(true);
    try {
      const batch = writeBatch(db);
      servers.forEach((s) => batch.delete(doc(db, "servers", s.id)));
      await batch.commit();
      alert(`🗑️ Server (${servers.length}) ခုလုံးကို ဖျက်ပြီးပါပြီ။`);
    } catch {
      alert("Server များ ဖျက်ရာတွင် အဆင်မပြေပါ။");
    } finally {
      setDeletingAllServers(false);
    }
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingPkg) {
      await updateDoc(doc(db, "packages", editingPkg.id), {
        name: pkgName,
        days: Number(pkgDays),
        price: Number(pkgPrice),
      });
      setEditingPkg(null);
    } else {
      await addDoc(collection(db, "packages"), { name: pkgName, days: Number(pkgDays), price: Number(pkgPrice) });
    }
    setPkgName("");
    setPkgDays(30);
    setPkgPrice(5000);
    alert("Package သိမ်းဆည်းပြီးပါပြီ!");
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_message",
          targetTgId: msgTarget,
          messageText: msgBody,
          buttonText: msgBtnText.trim(),
          buttonUrl: msgBtnUrl.trim(),
        }),
      });
      const data = await res.json();
      alert(`Message ပေးပို့ပြီးပါပြီ! (${data.sentCount || 0} ဦး)`);
      setMsgBody("");
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSaveScraperSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingScraperSettings(true);
    try {
      await updateDoc(doc(db, "settings", "global"), {
        sourceChannelUsername: sourceChannelInput.trim(),
        scrapeIntervalHours: Number(scrapeIntervalHours) || 6,
      });
      alert("✅ Channel Link နှင့် နာရီခြား Post ယူချိန်ကို သိမ်းဆည်းပြီးပါပြီ!");
    } finally {
      setSavingScraperSettings(false);
    }
  };

  const handleRunChannelScrapeNow = async () => {
    if (!sourceChannelInput.trim()) return alert("Channel Link / Username အရင်ထည့်ပါ။");
    setScrapingNow(true);
    try {
      await updateDoc(doc(db, "settings", "global"), {
        sourceChannelUsername: sourceChannelInput.trim(),
        scrapeIntervalHours: Number(scrapeIntervalHours) || 6,
      });
      const res = await fetch("/api/cron/scrape?force=true");
      const data = await res.json();
      if (data.success) {
        alert(
          `🤖 Channel စစ်ဆေးပြီးပါပြီ!\n• စစ်ဆေးပြီး: ${data.scannedPosts ?? data.scanned ?? 0} ခု\n• Server အသစ်ထည့်ပြီး: ${data.addedCount ?? data.addedWorking ?? 0} ခု`
        );
      } else {
        alert(data.message || "Channel စစ်ဆေးမှု မအောင်မြင်ပါ။");
      }
    } finally {
      setScrapingNow(false);
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateDoc(doc(db, "settings", "global"), {
      channelLink: editChannelLinkInput.trim(),
      adminUsername: editAdminUserInput.trim().replace("@", ""),
    });
    alert("Settings များကို သိမ်းဆည်းပြီးပါပြီ!");
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditIsPremium(u.isPremium);
    setEditIsActive(u.isActive);
    setEditExpireTimestamp(typeof u.expireAt === "number" && !isNaN(u.expireAt) ? u.expireAt : Date.now());
  };

  const handleQuickAddDays = (daysToAdd: number) => {
    const base = editExpireTimestamp > Date.now() ? editExpireTimestamp : Date.now();
    setEditExpireTimestamp(base + daysToAdd * 86400000);
    setEditIsActive(true);
    if (daysToAdd >= 7) setEditIsPremium(true);
  };

  const handleSaveUserEdit = async () => {
    if (!editingUser) return;
    await updateDoc(doc(db, "users", editingUser.tgId), {
      name: editName,
      isPremium: editIsPremium,
      isActive: editIsActive,
      expireAt: editExpireTimestamp,
    });
    setEditingUser(null);
    alert("User အချက်အလက် ပြင်ဆင်ပြီးပါပြီ!");
  };

  const handleCleanupInactiveUsers = async (inactiveDays: number) => {
    const cutoff = Date.now() - inactiveDays * 86400000;
    const stale = allUsers.filter(
      (u) => !adminIds.includes(u.tgId) && (u.lastActiveAt || u.expireAt || 0) < cutoff && (u.expireAt || 0) < cutoff
    );
    if (stale.length === 0) return alert(`${inactiveDays} ရက်ကျော် မသုံးသူ မရှိပါ။`);
    if (!confirm(`User (${stale.length}) ဦးကို ဖျက်ပစ်မည်မှာ သေချာပါသလား?`)) return;
    setCleaningUsers(true);
    try {
      await Promise.all(stale.map((u) => deleteDoc(doc(db, "users", u.tgId))));
      alert(`✅ User (${stale.length}) ဦးကို ရှင်းလင်းပြီးပါပြီ!`);
    } finally {
      setCleaningUsers(false);
    }
  };

  const groupedByCountry = filteredServers.reduce((acc, srv) => {
    if (!acc[srv.country]) acc[srv.country] = [];
    acc[srv.country].push(srv);
    return acc;
  }, {} as Record<string, ServerItem[]>);

  const adminFilteredServers = servers.filter((s) => {
    if (adminServerSearch.trim()) {
      const q = adminServerSearch.toLowerCase();
      if (!`${s.name} ${s.country} ${s.key}`.toLowerCase().includes(q)) return false;
    }
    if (adminServerFilter === "all") return true;
    if (adminServerFilter === "bot") return s.addedBy === "bot";
    if (adminServerFilter === "premium" || adminServerFilter === "trial") return s.tier === adminServerFilter;
    if (adminServerFilter === "outline" || adminServerFilter === "v2ray") return s.category === adminServerFilter;
    return s.country === adminServerFilter;
  });

  const vipCount = allUsers.filter((u) => u.isPremium).length;
  const trialCount = allUsers.filter((u) => !u.isPremium).length;
  const onlineCount = allUsers.filter((u) => formatLastSeen(u.lastActiveAt).online).length;

  const filteredAdminUsers = allUsers.filter((u) => {
    const match = u.name.toLowerCase().includes(userSearch.toLowerCase()) || u.tgId.includes(userSearch);
    if (!match) return false;
    if (adminUserCategory === "vip") return u.isPremium;
    if (adminUserCategory === "trial") return !u.isPremium;
    if (adminUserCategory === "online") return formatLastSeen(u.lastActiveAt).online;
    return true;
  });

  const selectedPkg = packages.find((p) => p.id === selectedPkgId) || packages[0];

  return (
    <div className="min-h-screen bg-[#0b1120] text-white pb-24 max-w-md mx-auto relative shadow-2xl">
      {/* Top Header */}
      <div className="bg-gradient-to-b from-[#132a5e] to-[#0b1120] pt-5 pb-6 px-5 rounded-b-3xl border-b border-slate-800/80">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
              <Shield className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="font-bold text-lg tracking-wide text-white">K-MMR VPN</h1>
              <p className="text-[11px] text-cyan-400 font-medium">SECURE • HIGH-SPEED</p>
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

        <div className="flex items-center gap-3.5 bg-slate-900/60 p-3.5 rounded-2xl border border-slate-800/80">
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-lg font-bold">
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
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">ချိတ်ဆက်ထားသော SERVER</p>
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
                        alert(`⚡ အမြန်ဆုံး Server (${data.server.flag} ${data.server.name} - ${data.server.latency}ms) သို့ ပြောင်းလဲပြီးပါပြီ!`);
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
                  <h3 className="font-bold text-base">{currentServer ? currentServer.name : "Server မရွေးရသေးပါ"}</h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                    <span className={currentServer?.tier === "premium" ? "text-amber-400 font-semibold" : "text-cyan-400"}>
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
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">လက်ရှိ PACKAGE & သက်တမ်း</p>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  {isExpired ? "သက်တမ်းကုန်ဆုံးနေပါသည်" : userProfile?.isPremium ? "VIP Unlimited Plan" : "Free Trial Plan (3 Days)"}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Exp:{" "}
                  {userProfile
                    ? new Date(userProfile.expireAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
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
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">သင်၏ ACCESS KEY</p>
              <button
                onClick={handleRegenerateKey}
                disabled={isExpired || resetsRemaining <= 0}
                className={`flex items-center gap-1 text-[11px] font-medium ${
                  isExpired || resetsRemaining <= 0 ? "text-slate-600 cursor-not-allowed opacity-60" : "text-amber-400"
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isExpired ? "ပိတ်ထားသည်" : `Key အသစ်ထုတ်မည် (${resetsRemaining}/3)`}</span>
              </button>
            </div>

            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              {isExpired ? (
                <div className="bg-rose-500/10 border border-rose-500/30 p-3.5 rounded-xl text-center space-y-2">
                  <p className="text-xs text-rose-400 font-semibold">⛔ သက်တမ်းကုန်ဆုံးသွားပါသဖြင့် Key ကို ပိတ်ထားပါသည်။</p>
                  <button onClick={() => setActiveTab("packages")} className="px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-bold">
                    သက်တမ်းပြန်တိုးရန်
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2 bg-[#0b1120] p-3 rounded-xl border border-slate-800">
                    <code className="text-xs text-slate-300 break-all font-mono leading-relaxed">{dynamicKey}</code>
                    <button
                      onClick={handleCopyKey}
                      className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-medium text-cyan-400"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? "ကူးပြီး" : "ကူးယူမည်"}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(dynamicKey);
                        alert("Key ကို Copy ကူးပြီးပါပြီ!");
                      }}
                      className="flex items-center gap-1.5 text-xs text-cyan-400 font-medium"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Key မျှဝေမည်</span>
                    </button>
                    <button
                      onClick={() => handleContactAdmin(`မင်္ဂလာပါ Admin၊ VPN Key စစ်ဆေးပေးပါခင်ဗျာ။ (ID: ${tgUser?.id})`)}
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
              onClick={protocol === "outline" ? handleOpenOutlineApp : handleCopyKey}
              className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <span>{protocol === "outline" ? "Outline တွင် Key ထည့်မည်" : "V2Ray Subscription Link ကူးယူမည်"}</span>
              {protocol === "outline" ? <ExternalLink className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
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
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${protocol === "outline" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"}`}
              >
                Outline
              </button>
              <button
                onClick={() => setProtocol("v2ray")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${protocol === "v2ray" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"}`}
              >
                V2Ray
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {Object.entries(groupedByCountry).map(([country, list]) => {
              const isExpanded = expandedCountry === country;
              return (
                <div key={country} className="bg-[#151e32] rounded-2xl border border-slate-800 overflow-hidden">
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
                    {isExpanded ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-800/80 bg-[#0f172a] divide-y divide-slate-800/60">
                      {list.map((srv) => {
                        const active = srv.id === currentServer?.id;
                        const locked = srv.tier === "premium" && !userProfile?.isPremium;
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
                                      srv.tier === "premium" ? "bg-amber-500/20 text-amber-400" : "bg-cyan-500/20 text-cyan-400"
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
                                locked ? "bg-amber-500/20 text-amber-400" : active ? "bg-cyan-500/20 text-cyan-400" : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {locked ? "🔒 VIP Only" : active ? "လက်ရှိ" : "ချိတ်ဆက်မည်"}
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
        </div>
      )}

      {/* TAB 3: PACKAGES */}
      {activeTab === "packages" && (
        <div className="px-5 mt-4 space-y-4">
          <h2 className="text-xl font-bold">ပက်ကေ့ချ်များ</h2>
          <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-2 text-xs text-slate-300">
            <p className="text-slate-400 font-semibold mb-1">PACKAGE တိုင်းတွင် ပါဝင်သည်များ:</p>
            <p className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="w-4 h-4" /> <span>မြန်နှုန်းမြင့် VIP Premium Server များ</span>
            </p>
            <p className="flex items-center gap-2 text-cyan-400">
              <CheckCircle2 className="w-4 h-4" /> <span>Data အကန့်အသတ်မရှိ (Unlimited Bandwidth)</span>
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
                    isSelected ? "bg-[#152542] border-[#2aa8ff] shadow-lg shadow-cyan-500/10" : "bg-[#151e32] border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base">{pkg.name}</h3>
                      {pkg.badge && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-400 font-semibold">{pkg.badge}</span>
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
                  <p className="text-xs text-slate-400 mt-1">သက်တမ်း {pkg.days} ရက် • VIP Servers</p>
                  <p className="text-lg font-bold text-white mt-2">{pkg.price.toLocaleString()} ကျပ်</p>
                </div>
              );
            })}
          </div>

          {selectedPkg && (
            <button
              onClick={() =>
                handleContactAdmin(
                  `မင်္ဂလာပါ Admin၊ K-MMR VPN အတွက် "${selectedPkg.name}" (${selectedPkg.price.toLocaleString()} ကျပ်) Package ဝယ်ယူချင်ပါတယ်ခင်ဗျာ။\n\nMy ID: ${tgUser?.id}`
                )
              }
              className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
            >
              <span>
                ဝယ်ယူမည် {selectedPkg.name} • {selectedPkg.price.toLocaleString()} ကျပ်
              </span>
            </button>
          )}
        </div>
      )}

      {/* TAB 4: ADMIN PANEL (Clean & Clutter-Free) */}
      {activeTab === "admin" && isAdmin && (
        <div className="px-5 mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-cyan-400">Admin Control Panel</h2>
            <span className="text-[11px] bg-[#151e32] border border-slate-800 px-2.5 py-1 rounded-full text-slate-300">
              {servers.length} Servers • {allUsers.length} Users
            </span>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              { id: "servers", label: "Servers" },
              { id: "users", label: "Users" },
              { id: "packages", label: "Packages" },
              { id: "broadcast", label: "Bot Msg" },
              { id: "settings", label: "Links & Bot Auto" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setAdminSection(item.id as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 ${
                  adminSection === item.id ? "bg-[#2aa8ff] text-slate-950" : "bg-[#151e32] text-slate-400 border border-slate-800"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* 1. SERVERS (Clean Action Toolbar + Search + Compact Cards) */}
          {adminSection === "servers" && (
            <div className="space-y-3">
              {/* Primary Add Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openAddServerModal("single")}
                  className="py-2.5 px-3 rounded-xl bg-[#2aa8ff] hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Server အသစ်ထည့်မည်</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddServerModal("bulk")}
                  className="py-2.5 px-3 rounded-xl bg-[#151e32] hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Layers className="w-4 h-4" />
                  <span>အများကြီး ထည့်မည်</span>
                </button>
              </div>

              {/* Cleanup & Bulk Delete Bar */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={cleaningDeadServers}
                  onClick={handleCleanupDeadServers}
                  className="py-2 px-2.5 rounded-xl bg-[#151e32] border border-amber-500/30 text-amber-300 font-semibold text-[11px] flex items-center justify-center gap-1.5"
                >
                  {cleaningDeadServers ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                  <span>{cleaningDeadServers ? "စစ်နေသည်..." : "🧹 Dead Server ဖျက်မည်"}</span>
                </button>
                <button
                  type="button"
                  disabled={deletingAllServers}
                  onClick={handleDeleteAllServers}
                  className="py-2 px-2.5 rounded-xl bg-[#151e32] border border-rose-500/30 text-rose-400 font-semibold text-[11px] flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingAllServers ? "ဖျက်နေသည်..." : "🗑️ All Server Delete"}</span>
                </button>
              </div>

              {/* Search & Filter */}
              <div className="bg-[#151e32] p-2.5 rounded-2xl border border-slate-800 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={adminServerSearch}
                    onChange={(e) => setAdminServerSearch(e.target.value)}
                    placeholder="Server နာမည်၊ နိုင်ငံ သို့မဟုတ် IP ရှာရန်..."
                    className="w-full bg-[#0b1120] border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {["all", "outline", "v2ray", "trial", "premium", "bot", ...Array.from(new Set(servers.map((s) => s.country)))].map((f) => (
                    <button
                      key={f}
                      onClick={() => setAdminServerFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 uppercase ${
                        adminServerFilter === f ? "bg-[#2aa8ff] text-slate-950" : "bg-[#0b1120] text-slate-400"
                      }`}
                    >
                      {f === "bot" ? "🤖 Bot" : f === "premium" ? "VIP" : f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Server List */}
              <div className="space-y-2">
                {adminFilteredServers.map((srv) => (
                  <div key={srv.id} className="bg-[#151e32] p-3 rounded-2xl border border-slate-800 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">
                          {srv.flag} {srv.name}
                        </span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                            srv.tier === "premium" ? "bg-amber-500/20 text-amber-300" : "bg-cyan-500/20 text-cyan-300"
                          }`}
                        >
                          {srv.tier === "premium" ? "VIP" : "TRIAL"}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 uppercase font-semibold">
                          {srv.category}
                        </span>
                        <span className="text-[10px] text-emerald-400 font-semibold">{srv.ping}ms</span>
                        {srv.addedBy === "bot" && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold">
                            <Bot className="w-2.5 h-2.5" />
                            AUTO
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 font-mono truncate mt-1">{srv.key}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => startEditServer(srv)}
                        className="p-2 rounded-xl bg-slate-800/80 text-cyan-400 hover:bg-cyan-500 hover:text-slate-950 transition"
                        title="Edit Server"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => confirm(`"${srv.name}" ကို ဖျက်မည်လား?`) && deleteDoc(doc(db, "servers", srv.id))}
                        className="p-2 rounded-xl bg-slate-800/80 text-rose-400 hover:bg-rose-500 hover:text-white transition"
                        title="Delete Server"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}

                {adminFilteredServers.length === 0 && (
                  <div className="text-center py-8 bg-[#151e32] rounded-2xl border border-slate-800 text-xs text-slate-400">
                    ကိုက်ညီသော Server မတွေ့ပါ။
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. USERS */}
          {adminSection === "users" && (
            <div className="space-y-3">
              <div className="bg-[#151e32] p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between gap-2">
                <div className="text-xs">
                  <p className="font-bold text-slate-200 flex items-center gap-1.5">
                    <UserX className="w-4 h-4 text-rose-400" />
                    <span>မသုံးတာကြာသူများ ရှင်းလင်းရန်</span>
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Expired User ဟောင်းများ ဖျက်မည်</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    disabled={cleaningUsers}
                    onClick={() => handleCleanupInactiveUsers(30)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-bold"
                  >
                    &gt;30d
                  </button>
                  <button
                    disabled={cleaningUsers}
                    onClick={() => handleCleanupInactiveUsers(60)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-bold"
                  >
                    &gt;60d
                  </button>
                </div>
              </div>

              <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <div className="grid grid-cols-4 gap-1 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
                  {[
                    { id: "all", label: `All (${allUsers.length})`, activeCls: "bg-cyan-500 text-slate-950" },
                    { id: "online", label: `Online (${onlineCount})`, activeCls: "bg-emerald-400 text-slate-950" },
                    { id: "vip", label: `VIP (${vipCount})`, activeCls: "bg-amber-400 text-slate-950" },
                    { id: "trial", label: `Trial (${trialCount})`, activeCls: "bg-sky-400 text-slate-950" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setAdminUserCategory(tab.id as any)}
                      className={`py-1.5 rounded-lg text-[10px] font-bold transition ${
                        adminUserCategory === tab.id ? tab.activeCls : "text-slate-400"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="User Name သို့မဟုတ် ID ရှာရန်..."
                    className="w-full bg-[#0b1120] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {filteredAdminUsers.map((u) => {
                    const uExpired = (u.expireAt || 0) < Date.now() || !u.isActive;
                    const status = formatLastSeen(u.lastActiveAt);
                    return (
                      <div key={u.tgId} className="bg-[#0b1120] p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold">{u.name}</span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                                status.online ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${status.online ? "bg-emerald-400" : "bg-slate-500"}`} />
                              {status.label}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                u.isPremium ? "bg-amber-500/20 text-amber-400" : "bg-sky-500/20 text-sky-400"
                              }`}
                            >
                              {u.isPremium ? "VIP" : "TRIAL"}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">ID: {u.tgId}</p>
                          <p className={`text-[10px] ${uExpired ? "text-rose-400" : "text-emerald-400"}`}>
                            Exp: {new Date(u.expireAt || Date.now()).toLocaleDateString("en-GB")} {uExpired && "(Expired)"}
                          </p>
                        </div>
                        <button onClick={() => openEditUserModal(u)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-cyan-400 text-xs font-bold">
                          Edit
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. PACKAGES */}
          {adminSection === "packages" && (
            <div className="space-y-4">
              <form onSubmit={handleSavePackage} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="font-bold text-sm">{editingPkg ? "Package ပြင်ဆင်ရန်" : "Package အသစ်ထည့်ရန်"}</h3>
                <input
                  type="text"
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  placeholder="Package Name"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={pkgDays}
                    onChange={(e) => setPkgDays(Number(e.target.value))}
                    placeholder="Days (30)"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                    required
                  />
                  <input
                    type="number"
                    value={pkgPrice}
                    onChange={(e) => setPkgPrice(Number(e.target.value))}
                    placeholder="Price (5000)"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                    required
                  />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs">
                  Save Package
                </button>
              </form>
              <div className="space-y-2">
                {packages.map((p) => (
                  <div key={p.id} className="bg-[#151e32] p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold">{p.name}</p>
                      <p className="text-[11px] text-cyan-400">
                        {p.days} ရက် • {p.price.toLocaleString()} ကျပ်
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => {
                          setEditingPkg(p);
                          setPkgName(p.name);
                          setPkgDays(p.days);
                          setPkgPrice(p.price);
                        }}
                        className="p-2 text-cyan-400"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button onClick={() => deleteDoc(doc(db, "packages", p.id))} className="p-2 text-rose-400">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. BROADCAST */}
          {adminSection === "broadcast" && (
            <form onSubmit={handleSendBroadcast} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Send className="w-4 h-4 text-cyan-400" />
                <span>Bot မှ User များထံ Message & Mini App Button ပို့ရန်</span>
              </h3>
              <input
                type="text"
                value={msgTarget}
                onChange={(e) => setMsgTarget(e.target.value)}
                placeholder="ALL သို့မဟုတ် User ID"
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                required
              />
              <textarea
                rows={3}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="ပေးပို့လိုသော စာသား ရေးပါ..."
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={msgBtnText}
                  onChange={(e) => setMsgBtnText(e.target.value)}
                  placeholder="Button စာသား"
                  className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                />
                <input
                  type="url"
                  value={msgBtnUrl}
                  onChange={(e) => setMsgBtnUrl(e.target.value)}
                  placeholder="https://kmmrvpn-two.vercel.app/"
                  className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                />
              </div>
              <button type="submit" disabled={sendingMsg} className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs">
                {sendingMsg ? "ပေးပို့နေပါသည်..." : "Message ပေးပို့မည်"}
              </button>
            </form>
          )}

          {/* 5. SETTINGS */}
          {adminSection === "settings" && (
            <div className="space-y-4">
              {/* Web Admin Vault Info Box */}
              <div className="bg-[#151e32] p-4 rounded-2xl border border-cyan-500/30 space-y-2">
                <h3 className="font-bold text-sm text-cyan-300 flex items-center gap-2">
                  <Globe className="w-4 h-4" />
                  <span>Browser Secret Admin Vault</span>
                </h3>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  ကွန်ပျူတာ (သို့) Browser မှတစ်ဆင့် Full-Screen စီမံလိုပါက အောက်ပါ လမ်းကြောင်းဖြင့် ဝင်ရောက်နိုင်ပါသည်-
                </p>
                <div className="bg-[#0b1120] p-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
                  <code className="text-[11px] text-cyan-400 truncate">
                    https://{domain}/admin/&lt;ADMIN_URL_SECRET&gt;
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`https://${domain}/admin/`);
                      alert("Admin Base URL ကို Copy ကူးပြီးပါပြီ (နောက်တွင် ADMIN_URL_SECRET ထည့်ဖွင့်ပါ)။");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 text-[10px] font-bold text-white shrink-0"
                  >
                    Copy Base
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveScraperSettings} className="bg-[#151e32] p-4 rounded-2xl border border-purple-500/30 space-y-3">
                <h3 className="font-bold text-sm text-purple-300 flex items-center gap-2">
                  <Bot className="w-4 h-4" />
                  <span>Channel မှ Server Auto-Grab (နာရီခြား Edit လုပ်ရန်)</span>
                </h3>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Server ယူမည့် Public Channel Link / Username</label>
                  <input
                    type="text"
                    value={sourceChannelInput}
                    onChange={(e) => setSourceChannelInput(e.target.value)}
                    placeholder="https://t.me/s/Farah_VPN (သို့) @Farah_VPN"
                    className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 flex items-center gap-1 mb-1">
                    <Clock className="w-3.5 h-3.5 text-purple-400" />
                    <span>ဘယ်နှစ်နာရီခြား တစ်ခါ Post ယူမလဲ?</span>
                  </label>
                  <select
                    value={scrapeIntervalHours}
                    onChange={(e) => setScrapeIntervalHours(Number(e.target.value))}
                    className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  >
                    <option value={1}>၁ နာရီခြား တစ်ခါ (တစ်ရက် ၂၄ ကြိမ်)</option>
                    <option value={3}>၃ နာရီခြား တစ်ခါ (တစ်ရက် ၈ ကြိမ်)</option>
                    <option value={4}>၄ နာရီခြား တစ်ခါ (တစ်ရက် ၆ ကြိမ်)</option>
                    <option value={6}>၆ နာရီခြား တစ်ခါ (တစ်ရက် ၄ ကြိမ်)</option>
                    <option value={8}>၈ နာရီခြား တစ်ခါ (တစ်ရက် ၃ ကြိမ်)</option>
                    <option value={12}>၁၂ နာရီခြား တစ်ခါ (တစ်ရက် ၂ ကြိမ်)</option>
                    <option value={24}>၂၄ နာရီခြား တစ်ခါ (တစ်ရက် ၁ ကြိမ်)</option>
                  </select>
                </div>
                {lastScrapeAt > 0 && (
                  <p className="text-[10px] text-slate-400">
                    နောက်ဆုံး စစ်ဆေးခဲ့သည့်အချိန်: {new Date(lastScrapeAt).toLocaleString()}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={savingScraperSettings}
                    className="flex-1 py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                  >
                    {savingScraperSettings ? "Saving..." : "Save Channel & Hours"}
                  </button>
                  <button
                    type="button"
                    disabled={scrapingNow}
                    onClick={handleRunChannelScrapeNow}
                    className="px-4 py-2.5 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-bold text-xs shrink-0"
                  >
                    {scrapingNow ? "စစ်နေသည်..." : "အခုစစ်မည်"}
                  </button>
                </div>
              </form>

              <form onSubmit={handleSaveGlobalSettings} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <LinkIcon className="w-4 h-4 text-cyan-400" />
                  <span>Force-Join Channel Link & Admin Username</span>
                </h3>
                <input
                  type="url"
                  value={editChannelLinkInput}
                  onChange={(e) => setEditChannelLinkInput(e.target.value)}
                  placeholder="https://t.me/+AbCdEfGhIjK..."
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  required
                />
                <input
                  type="text"
                  value={editAdminUserInput}
                  onChange={(e) => setEditAdminUserInput(e.target.value)}
                  placeholder="Farah_VPN"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  required
                />
                <button type="submit" className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs">
                  Save Settings
                </button>
              </form>

              <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-cyan-400" />
                  <span>Admin အသစ်ထပ်တိုးရန်</span>
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newAdminIdInput}
                    onChange={(e) => setNewAdminIdInput(e.target.value)}
                    placeholder="Telegram User ID"
                    className="flex-1 bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  />
                  <button
                    onClick={async () => {
                      if (!newAdminIdInput.trim()) return;
                      await updateDoc(doc(db, "settings", "global"), { adminIds: arrayUnion(newAdminIdInput.trim()) });
                      setNewAdminIdInput("");
                      alert("Admin အသစ် ထည့်သွင်းပြီးပါပြီ!");
                    }}
                    className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-2 pt-2">
                  {adminIds.map((id) => (
                    <div key={id} className="flex items-center justify-between bg-[#0b1120] p-2.5 rounded-xl border border-slate-800">
                      <span className="text-xs font-mono">
                        ID: {id} {id === SUPER_ADMIN_ID && "(Owner)"}
                      </span>
                      {id !== SUPER_ADMIN_ID && (
                        <button
                          onClick={() => updateDoc(doc(db, "settings", "global"), { adminIds: arrayRemove(id) })}
                          className="text-rose-400 text-xs"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Clean Server Add / Edit Modal */}
      {showServerModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-white">
                {editingServer
                  ? "✏️ Server ပြင်ဆင်ရန်"
                  : serverAddMode === "single"
                  ? "➕ Server အသစ်ထည့်ရန်"
                  : "📦 Bulk Server ထည့်ရန်"}
              </h3>
              <button onClick={closeServerModal} className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingServer && (
              <div className="grid grid-cols-2 gap-1.5 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setServerAddMode("single")}
                  className={`py-1.5 rounded-lg text-xs font-bold ${
                    serverAddMode === "single" ? "bg-[#2aa8ff] text-slate-950" : "text-slate-400"
                  }`}
                >
                  တစ်ခုချင်း
                </button>
                <button
                  type="button"
                  onClick={() => setServerAddMode("bulk")}
                  className={`py-1.5 rounded-lg text-xs font-bold ${
                    serverAddMode === "bulk" ? "bg-amber-400 text-slate-950" : "text-slate-400"
                  }`}
                >
                  အများကြီး (Bulk)
                </button>
              </div>
            )}

            {serverAddMode === "single" ? (
              <form onSubmit={handleSaveServer} autoComplete="off" className="space-y-3">
                <textarea
                  rows={3}
                  autoComplete="off"
                  value={newKeyInput}
                  onChange={(e) => handleKeyPasteAutoFill(e.target.value)}
                  placeholder="ss://... သို့မဟုတ် vless://..."
                  className={`w-full bg-[#0b1120] border rounded-xl p-2.5 text-xs font-mono text-white ${
                    existingDuplicateServer ? "border-rose-500" : "border-slate-700"
                  }`}
                  required
                />
                {existingDuplicateServer && (
                  <div className="bg-rose-500/15 border border-rose-500/40 rounded-xl p-2.5 flex items-start gap-2 text-rose-300 text-xs">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">⚠️ ထည့်ပြီးသား Server ဖြစ်နေပါသည်!</p>
                      <p className="text-[11px] mt-0.5">
                        {existingDuplicateServer.flag} {existingDuplicateServer.name}
                      </p>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newServerCategory}
                    onChange={(e) => setNewServerCategory(e.target.value as any)}
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  >
                    <option value="outline">Outline</option>
                    <option value="v2ray">V2Ray</option>
                  </select>
                  <select
                    value={newServerTier}
                    onChange={(e) => setNewServerTier(e.target.value as any)}
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  >
                    <option value="trial">Trial (Free)</option>
                    <option value="premium">VIP (Premium)</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newServerFlag}
                    onChange={(e) => setNewServerFlag(e.target.value)}
                    placeholder="🇸🇬"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white text-center"
                  />
                  <input
                    type="text"
                    value={newServerCountry}
                    onChange={(e) => setNewServerCountry(e.target.value)}
                    placeholder="Country"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                    required
                  />
                  <input
                    type="number"
                    value={newServerPing}
                    onChange={(e) => setNewServerPing(Number(e.target.value))}
                    placeholder="80"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  />
                </div>
                <input
                  type="text"
                  value={newServerName}
                  onChange={(e) => setNewServerName(e.target.value)}
                  placeholder="Server Name (e.g. Singapore #1)"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  required
                />
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={closeServerModal} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(existingDuplicateServer)}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs ${
                      existingDuplicateServer ? "bg-slate-700 text-slate-400" : "bg-[#2aa8ff] text-slate-950"
                    }`}
                  >
                    {editingServer ? "Save Changes" : "Add Server"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleBulkAddServers} autoComplete="off" className="space-y-3">
                <textarea
                  rows={5}
                  value={bulkKeysText}
                  onChange={(e) => setBulkKeysText(e.target.value)}
                  placeholder="vless://... သို့မဟုတ် ss://... Link များစွာကို တစ်ခါတည်း Paste ချပါ..."
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-white"
                  required
                />
                <select
                  value={bulkTier}
                  onChange={(e) => setBulkTier(e.target.value as any)}
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                >
                  <option value="premium">VIP Server (Premium)</option>
                  <option value="trial">Trial Server (Free)</option>
                </select>
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={closeServerModal} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold">
                    Cancel
                  </button>
                  <button type="submit" disabled={bulkAdding} className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">
                    {bulkAdding ? "ထည့်နေသည်..." : "Auto ခွဲထည့်မည်"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* User Edit Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-4">
            <h3 className="font-bold text-base">User ပြင်ဆင်ရန် ({editingUser.tgId})</h3>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
            />
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-slate-400">Expire Date</label>
                <span className="text-xs font-bold text-cyan-400">
                  {new Date(editExpireTimestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </span>
              </div>
              <input
                type="date"
                value={toSafeDateInputValue(editExpireTimestamp)}
                onChange={(e) => {
                  const p = new Date(`${e.target.value}T23:59:59`).getTime();
                  if (!isNaN(p)) setEditExpireTimestamp(p);
                }}
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white mb-2.5"
              />
              <p className="text-[11px] text-slate-400 flex items-center gap-1 mb-1.5">
                <CalendarPlus className="w-3.5 h-3.5 text-cyan-400" />
                <span>Quick Add Days:</span>
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {[7, 30, 60, 90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleQuickAddDays(d)}
                    className="py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-bold text-[11px]"
                  >
                    +{d} ရက်
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editIsPremium} onChange={(e) => setEditIsPremium(e.target.checked)} />
                <span className="font-semibold text-amber-400">VIP Member</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editIsActive} onChange={(e) => setEditIsActive(e.target.checked)} />
                <span className="font-semibold text-emerald-400">Account Active</span>
              </label>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={() => setEditingUser(null)} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold">
                Cancel
              </button>
              <button onClick={handleSaveUserEdit} className="flex-1 py-2.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold">
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar */}
      <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-[#0f172a]/95 backdrop-blur border-t border-slate-800 flex justify-around py-2.5 px-4 z-40">
        <button
          onClick={() => setActiveTab("home")}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${activeTab === "home" ? "text-[#2aa8ff]" : "text-slate-400"}`}
        >
          <Home className="w-5 h-5" />
          <span>ပင်မ</span>
        </button>
        <button
          onClick={() => setActiveTab("servers")}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${activeTab === "servers" ? "text-[#2aa8ff]" : "text-slate-400"}`}
        >
          <Server className="w-5 h-5" />
          <span>ဆာဗာများ</span>
        </button>
        <button
          onClick={() => setActiveTab("packages")}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${activeTab === "packages" ? "text-[#2aa8ff]" : "text-slate-400"}`}
        >
          <Package className="w-5 h-5" />
          <span>ပက်ကေ့ချ်များ</span>
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveTab("admin")}
            className={`flex flex-col items-center gap-1 text-xs font-medium ${activeTab === "admin" ? "text-[#2aa8ff]" : "text-slate-400"}`}
          >
            <Settings className="w-5 h-5" />
            <span>Admin</span>
          </button>
        )}
      </div>
    </div>
  );
}
