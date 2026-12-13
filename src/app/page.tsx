"use client";

import React, { useEffect, useState } from "react";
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
} from "lucide-react";

interface ServerItem {
  id: string;
  name: string;
  country: string;
  flag: string;
  category: "outline" | "v2ray";
  tier: "trial" | "premium";
  key: string;
  ping: number;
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
  for (let i = 0; i < 14; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

// Normalize key without #tag to detect exact duplicate servers
function getCanonicalKeyBase(rawKey: string): string {
  const trimmed = rawKey.trim();
  const hashIdx = trimmed.indexOf("#");
  return (hashIdx !== -1 ? trimmed.slice(0, hashIdx) : trimmed).trim();
}

function toSafeDateInputValue(ts: number | undefined): string {
  const validTs = typeof ts === "number" && !isNaN(ts) && ts > 0 ? ts : Date.now();
  const d = new Date(validTs);
  if (isNaN(d.getTime())) return new Date().toISOString().split("T")[0];
  return d.toISOString().split("T")[0];
}

function formatLastSeen(lastActiveAt?: number): { online: boolean; label: string } {
  if (!lastActiveAt || isNaN(lastActiveAt)) {
    return { online: false, label: "Offline" };
  }
  const diffMs = Date.now() - lastActiveAt;
  if (diffMs < 5 * 60 * 1000) {
    return { online: true, label: "Online" };
  }
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return { online: false, label: `${mins}m ago` };
  const hours = Math.floor(mins / 60);
  if (hours < 24) return { online: false, label: `${hours}h ago` };
  const days = Math.floor(hours / 24);
  return { online: false, label: `${days}d ago` };
}

function formatAndParseKey(rawKey: string) {
  const trimmed = rawKey.trim();
  const category: "outline" | "v2ray" = trimmed.startsWith("ss://")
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

  const flags = decodedTag.match(/[\uD83C][\uDDE6-\uDDFF][\uD83C][\uDDE6-\uDDFF]/g) || [];
  const primaryFlag = flags[0] || "🇸🇬";

  let newLabel = "Join Telegram @kmmrvpn";
  if (flags.length >= 2) {
    newLabel = `${flags[0]} Join Telegram @kmmrvpn ${flags[flags.length - 1]}`;
  } else if (flags.length === 1) {
    newLabel = `${flags[0]} Join Telegram @kmmrvpn ${flags[0]}`;
  }

  const formattedKey = `${baseUri}#${encodeURIComponent(newLabel)}`;

  const flagMap: Record<string, string> = {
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
  };

  const country = flagMap[primaryFlag] || "Global Server";
  return { formattedKey, category, flag: primaryFlag, country };
}

export default function KMMRVPNApp() {
  const [isTelegramEnv, setIsTelegramEnv] = useState<boolean | null>(null);
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);
  const [checkingSub, setCheckingSub] = useState(false);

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

  // Admin Sub-tabs & States
  const [adminSection, setAdminSection] = useState<"servers" | "users" | "packages" | "broadcast" | "settings">("servers");
  const [adminServerFilter, setAdminServerFilter] = useState<string>("all");
  const [adminUserCategory, setAdminUserCategory] = useState<"all" | "vip" | "trial" | "online">("all");
  const [cleaningUsers, setCleaningUsers] = useState(false);

  // Add/Edit Server
  const [editingServer, setEditingServer] = useState<ServerItem | null>(null);
  const [newKeyInput, setNewKeyInput] = useState("");
  const [newServerName, setNewServerName] = useState("");
  const [newServerCountry, setNewServerCountry] = useState("Singapore");
  const [newServerFlag, setNewServerFlag] = useState("🇸🇬");
  const [newServerCategory, setNewServerCategory] = useState<"outline" | "v2ray">("outline");
  const [newServerTier, setNewServerTier] = useState<"trial" | "premium">("trial");
  const [newServerPing, setNewServerPing] = useState<number>(80);

  // Edit User
  const [userSearch, setUserSearch] = useState("");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editExpireTimestamp, setEditExpireTimestamp] = useState<number>(Date.now());
  const [editIsPremium, setEditIsPremium] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);

  // Packages Admin
  const [pkgName, setPkgName] = useState("");
  const [pkgDays, setPkgDays] = useState(30);
  const [pkgPrice, setPkgPrice] = useState(5000);
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);

  // Broadcast Admin
  const [msgTarget, setMsgTarget] = useState("ALL");
  const [msgBody, setMsgBody] = useState("");
  const [msgBtnText, setMsgBtnText] = useState("🚀 K-MMR VPN ဖွင့်မည်");
  const [msgBtnUrl, setMsgBtnUrl] = useState("https://kmmrvpn-two.vercel.app/");
  const [sendingMsg, setSendingMsg] = useState(false);

  // Global Settings & Admins Management
  const [newAdminIdInput, setNewAdminIdInput] = useState("");
  const [editChannelLinkInput, setEditChannelLinkInput] = useState("");
  const [editAdminUserInput, setEditAdminUserInput] = useState("");

  const isAdmin = tgUser ? adminIds.includes(tgUser.id) : false;

  // 1. Strict Telegram WebApp Environment Verification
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

  // 2. Load System Settings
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
      } else {
        await setDoc(sysRef, {
          adminIds: [SUPER_ADMIN_ID],
          adminUsername: "Farah_VPN",
          channelLink: "https://t.me/Farah_VPN",
        });
      }
    });
    return () => unsub();
  }, []);

  // 3. Check Channel Subscription
  const verifyChannelSubscription = async (uid: string) => {
    setCheckingSub(true);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_sub", tgId: uid }),
      });
      const data = await res.json();
      setIsSubscribed(Boolean(data.isSubscribed));
    } catch {
      setIsSubscribed(false);
    } finally {
      setCheckingSub(false);
    }
  };

  useEffect(() => {
    if (tgUser && isTelegramEnv) {
      if (adminIds.includes(tgUser.id)) {
        setIsSubscribed(true);
      } else {
        verifyChannelSubscription(tgUser.id);
      }
    }
  }, [tgUser, isTelegramEnv, adminIds]);

  // 4. Auto-Create New User (3-Day Free Trial) & Heartbeat lastActiveAt
  useEffect(() => {
    if (!tgUser || !isTelegramEnv) return;
    const userRef = doc(db, "users", tgUser.id);

    const unsub = onSnapshot(userRef, async (snap) => {
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        if (!data.accessKeyToken) {
          await updateDoc(userRef, {
            accessKeyToken: generateRandomToken(),
            lastActiveAt: Date.now(),
          });
        }
        setUserProfile(data);
      } else {
        const threeDaysTrialExpire = Date.now() + 3 * 24 * 60 * 60 * 1000;
        const autoToken = generateRandomToken();
        const newProfile: UserProfile = {
          tgId: tgUser.id,
          name: tgUser.name,
          username: tgUser.username || "",
          isPremium: adminIds.includes(tgUser.id),
          isActive: true,
          expireAt: threeDaysTrialExpire,
          lastActiveAt: Date.now(),
          accessKeyToken: autoToken,
          keyResetHistory: [],
        };
        await setDoc(userRef, newProfile);
        setUserProfile(newProfile);
      }
    });

    updateDoc(userRef, { lastActiveAt: Date.now() }).catch(() => {});
    const heartbeat = setInterval(() => {
      updateDoc(userRef, { lastActiveAt: Date.now() }).catch(() => {});
    }, 2 * 60 * 1000);

    return () => {
      unsub();
      clearInterval(heartbeat);
    };
  }, [tgUser, isTelegramEnv]);

  // 5. Load Servers
  useEffect(() => {
    if (!isTelegramEnv) return;
    const q = query(collection(db, "servers"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snapshot) => {
      const list: ServerItem[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServerItem, "id">),
      }));
      setServers(list);
    });
    return () => unsub();
  }, [isTelegramEnv]);

  // 6. Load Packages
  useEffect(() => {
    if (!isTelegramEnv) return;
    const unsub = onSnapshot(collection(db, "packages"), async (snapshot) => {
      if (snapshot.empty) {
        const defaults = [
          { name: "၁ လစာ Package", days: 30, price: 5000, badge: "" },
          { name: "၂ လစာ Package", days: 60, price: 9000, badge: "လူကြိုက်အများဆုံး" },
          { name: "၃ လစာ Package", days: 90, price: 13000, badge: "အတန်ဆုံး" },
        ];
        for (const p of defaults) {
          await addDoc(collection(db, "packages"), p);
        }
      } else {
        const list: PackageItem[] = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PackageItem, "id">) }))
          .sort((a, b) => a.days - b.days);
        setPackages(list);
        if (!selectedPkgId && list.length > 0) {
          setSelectedPkgId(list[0].id);
        }
      }
    });
    return () => unsub();
  }, [isTelegramEnv]);

  // 7. Load All Users for Admin
  useEffect(() => {
    if (!isAdmin) return;
    const unsub = onSnapshot(collection(db, "users"), (snapshot) => {
      const list: UserProfile[] = snapshot.docs.map((d) => d.data() as UserProfile);
      setAllUsers(list);
    });
    return () => unsub();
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
      if (tg && tg.openTelegramLink && channelLink.includes("t.me")) {
        tg.openTelegramLink(channelLink);
      } else {
        window.open(channelLink, "_blank");
      }
    };

    return (
      <div className="min-h-screen bg-[#0b1120] text-white flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center mb-4">
          <Shield className="w-8 h-8 text-cyan-400" />
        </div>
        <h1 className="text-xl font-bold text-white">K-MMR VPN Channel Join ရန်လိုအပ်ပါသည်</h1>
        <p className="text-sm text-slate-400 mt-2 leading-relaxed">
          Free VPN (၃ ရက်စာ) အသုံးပြုနိုင်ရန် ကျွန်ုပ်တို့၏ Official Telegram Channel ကို အရင်ဆုံး Subscribe (Join) ပြုလုပ်ပေးပါ။
        </p>
        <div className="w-full space-y-3 mt-6">
          <button
            onClick={handleJoinChannel}
            className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
          >
            <span>1. Channel သို့ Join ပြုလုပ်ရန်</span>
            <ExternalLink className="w-4 h-4" />
          </button>
          <button
            onClick={() => tgUser && verifyChannelSubscription(tgUser.id)}
            disabled={checkingSub}
            className="w-full py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-cyan-400 font-bold text-sm border border-slate-700"
          >
            {checkingSub ? "စစ်ဆေးနေပါသည်..." : "2. Join ပြီးပါပြီ (ပြန်လည်စစ်ဆေးမည်)"}
          </button>
        </div>
      </div>
    );
  }

  const isExpired = userProfile ? userProfile.expireAt < Date.now() || !userProfile.isActive : false;
  const daysLeft = userProfile
    ? Math.max(0, Math.ceil((userProfile.expireAt - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;

  const filteredServers = servers.filter((s) => s.category === protocol);
  const selectedServerId =
    protocol === "outline"
      ? userProfile?.selectedOutlineServerId
      : userProfile?.selectedV2rayServerId;

  const availableUserServers = filteredServers.filter(
    (s) => userProfile?.isPremium || s.tier === "trial"
  );
  const trialServers = filteredServers.filter((s) => s.tier === "trial");
  const currentServer =
    availableUserServers.find((s) => s.id === selectedServerId) || trialServers[0];

  const token = userProfile?.accessKeyToken || "";
  const dynamicKey =
    protocol === "outline"
      ? `ssconf://${domain}/api/sub/outline/${token}#K-MMR-VPN`
      : `https://${domain}/api/sub/v2ray/${token}`;

  const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentResets = (userProfile?.keyResetHistory || []).filter((ts) => ts > oneWeekAgo);
  const resetsRemaining = Math.max(0, 3 - recentResets.length);

  const handleRegenerateKey = async () => {
    if (!tgUser || !userProfile || isExpired) return;
    if (resetsRemaining <= 0) {
      alert("တစ်ပတ်အတွင်း Key အသစ်ထုတ်ယူခွင့် (၃) ကြိမ် ပြည့်သွားပါပြီ။");
      return;
    }
    if (!confirm(`Key အသစ်ထုတ်ပါက Key အဟောင်း ပျက်သွားပါမည်။ ဆက်လုပ်မလား? (ယခုအပတ် ${resetsRemaining} ကြိမ် ကျန်ပါသေးသည်)`)) {
      return;
    }
    const updatedHistory = [...recentResets, Date.now()];
    await updateDoc(doc(db, "users", tgUser.id), {
      accessKeyToken: generateRandomToken(),
      keyResetHistory: updatedHistory,
    });
    alert("Key အသစ် ထုတ်ယူပြီးပါပြီ။ Key အဟောင်းကို ဖျက်သိမ်းလိုက်ပါပြီ။");
  };

  const handleSelectServer = async (server: ServerItem) => {
    if (!tgUser || !userProfile) return;
    if (server.tier === "premium" && !userProfile.isPremium) {
      alert("ဤ Server သည် VIP Member များအတွက်သာ ဖြစ်ပါသည်။ Package ဝယ်ယူပြီး အသုံးပြုနိုင်ပါသည်။");
      setActiveTab("packages");
      return;
    }
    const userRef = doc(db, "users", tgUser.id);
    if (server.category === "outline") {
      await updateDoc(userRef, { selectedOutlineServerId: server.id });
    } else {
      await updateDoc(userRef, { selectedV2rayServerId: server.id });
    }
    setActiveTab("home");
  };

  const handleCopyKey = () => {
    if (isExpired) {
      alert("သက်တမ်းကုန်ဆုံးနေပါသဖြင့် Key အသုံးပြု၍ မရပါ။");
      return;
    }
    navigator.clipboard.writeText(dynamicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenOutlineApp = () => {
    if (isExpired) {
      alert("သက်တမ်းကုန်ဆုံးနေပါသဖြင့် Key အသုံးပြု၍ မရပါ။");
      return;
    }
    navigator.clipboard.writeText(dynamicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);

    const tg = (window as any).Telegram?.WebApp;
    if (tg && tg.openLink) {
      try {
        tg.openLink(dynamicKey);
      } catch {
        // Fallback already copied
      }
    }
    alert("✅ Key ကို Copy ကူးပြီးပါပြီ!\n\nOutline App ကို ဖွင့်လိုက်ပါက Auto Detect ပေါ်လာပါမည် (သို့မဟုတ် '+' နှိပ်ပြီး Paste ချ၍ Add လုပ်ပါ)။");
  };

  const handleContactAdmin = (customText: string) => {
    const tg = (window as any).Telegram?.WebApp;
    const url = `https://t.me/${adminUsername.replace("@", "")}?text=${encodeURIComponent(customText)}`;
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink(url);
    } else {
      window.open(url, "_blank");
    }
  };

  // Duplicate server detector (compares canonical URI without #tag)
  const existingDuplicateServer = newKeyInput.trim()
    ? servers.find(
        (s) =>
          s.id !== editingServer?.id &&
          getCanonicalKeyBase(s.key) === getCanonicalKeyBase(newKeyInput)
      )
    : undefined;

  // Admin Server Handlers
  const handleKeyPasteAutoFill = (val: string) => {
    if (val.startsWith("ss://") || val.startsWith("vless://") || val.startsWith("vmess://")) {
      const parsed = formatAndParseKey(val);
      setNewKeyInput(parsed.formattedKey);
      setNewServerCategory(parsed.category);
      setNewServerFlag(parsed.flag);
      setNewServerCountry(parsed.country);
      if (!newServerName) {
        setNewServerName(`${parsed.country} #${Math.floor(100 + Math.random() * 900)}`);
      }
    } else {
      setNewKeyInput(val);
    }
  };

  const handleSaveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyInput.trim()) return;

    // Prevent duplicate server entry
    if (existingDuplicateServer) {
      alert(
        `⚠️ ဤ Server သည် ထည့်ပြီးသား ဖြစ်နေပါသည်!\n\nServer အမည်: ${existingDuplicateServer.flag} ${existingDuplicateServer.name} [${existingDuplicateServer.tier.toUpperCase()}]`
      );
      return;
    }

    const parsed = formatAndParseKey(newKeyInput);
    const payload = {
      name: newServerName.trim(),
      country: newServerCountry.trim(),
      flag: newServerFlag.trim(),
      category: newServerCategory,
      tier: newServerTier,
      key: parsed.formattedKey,
      ping: Number(newServerPing) || 80,
    };

    if (editingServer) {
      await updateDoc(doc(db, "servers", editingServer.id), payload);
      setEditingServer(null);
      alert("Server ပြင်ဆင်ပြီးပါပြီ!");
    } else {
      await addDoc(collection(db, "servers"), {
        ...payload,
        createdAt: Date.now(),
      });
      alert("Server အသစ်ထည့်သွင်းပြီးပါပြီ!");
    }
    setNewKeyInput("");
    setNewServerName("");
  };

  const startEditServer = (srv: ServerItem) => {
    setEditingServer(srv);
    setNewKeyInput(srv.key);
    setNewServerName(srv.name);
    setNewServerCountry(srv.country);
    setNewServerFlag(srv.flag);
    setNewServerCategory(srv.category);
    setNewServerTier(srv.tier || "trial");
    setNewServerPing(srv.ping || 80);
  };

  const handleDeleteServer = async (id: string) => {
    if (confirm("ဤ Server ကို ဖျက်မည်မှာ သေချာပါသလား?")) {
      await deleteDoc(doc(db, "servers", id));
    }
  };

  // Admin Package Handlers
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
      await addDoc(collection(db, "packages"), {
        name: pkgName,
        days: Number(pkgDays),
        price: Number(pkgPrice),
      });
    }
    setPkgName("");
    setPkgDays(30);
    setPkgPrice(5000);
    alert("Package သိမ်းဆည်းပြီးပါပြီ!");
  };

  // Admin Broadcast Handler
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
      alert(`Message ပေးပို့ပြီးပါပြီ! (စုစုပေါင်း ${data.sentCount || 0} ဦးထံ ရောက်ရှိသည်)`);
      setMsgBody("");
    } catch {
      alert("ပေးပို့မှု မအောင်မြင်ပါ။");
    } finally {
      setSendingMsg(false);
    }
  };

  // Admin Global Settings Save
  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateDoc(doc(db, "settings", "global"), {
      channelLink: editChannelLinkInput.trim(),
      adminUsername: editAdminUserInput.trim().replace("@", ""),
    });
    alert("Channel Link နှင့် Admin Username ကို သိမ်းဆည်းပြီးပါပြီ!");
  };

  // Admin User Edit & Quick Extend
  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditIsPremium(u.isPremium);
    setEditIsActive(u.isActive);
    const validExpire = typeof u.expireAt === "number" && !isNaN(u.expireAt) ? u.expireAt : Date.now();
    setEditExpireTimestamp(validExpire);
  };

  const handleQuickAddDays = (daysToAdd: number) => {
    const safeCurrent =
      typeof editExpireTimestamp === "number" && !isNaN(editExpireTimestamp)
        ? editExpireTimestamp
        : Date.now();
    const baseTime = safeCurrent > Date.now() ? safeCurrent : Date.now();
    const updatedTime = baseTime + daysToAdd * 24 * 60 * 60 * 1000;
    setEditExpireTimestamp(updatedTime);
    setEditIsActive(true);
    if (daysToAdd >= 7) {
      setEditIsPremium(true);
    }
  };

  const handleSaveUserEdit = async () => {
    if (!editingUser) return;
    const finalExpire =
      typeof editExpireTimestamp === "number" && !isNaN(editExpireTimestamp)
        ? editExpireTimestamp
        : Date.now();
    await updateDoc(doc(db, "users", editingUser.tgId), {
      name: editName,
      isPremium: editIsPremium,
      isActive: editIsActive,
      expireAt: finalExpire,
    });
    setEditingUser(null);
    alert("User အချက်အလက်နှင့် သက်တမ်းကို ပြင်ဆင်ပြီးပါပြီ!");
  };

  // Cleanup Inactive Users
  const handleCleanupInactiveUsers = async (inactiveDays: number) => {
    const cutoff = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;
    const staleUsers = allUsers.filter((u) => {
      if (adminIds.includes(u.tgId)) return false;
      const lastSeen = u.lastActiveAt || u.expireAt || 0;
      const expired = (u.expireAt || 0) < cutoff;
      return lastSeen < cutoff && expired;
    });

    if (staleUsers.length === 0) {
      alert(`ရက်ပေါင်း ${inactiveDays} ကျော် မသုံးဘဲ သက်တမ်းကုန်နေသော User မရှိပါ။`);
      return;
    }

    if (
      !confirm(
        `ရက်ပေါင်း ${inactiveDays} ကျော် မသုံးဘဲ သက်တမ်းကုန်နေသော User (${staleUsers.length}) ဦးကို Server ဝန်ပေါ့စေရန် အပြီးဖျက်ပစ်မည်မှာ သေချာပါသလား?`
      )
    ) {
      return;
    }

    setCleaningUsers(true);
    try {
      await Promise.all(staleUsers.map((u) => deleteDoc(doc(db, "users", u.tgId))));
      alert(`✅ မသုံးတာကြာသော User (${staleUsers.length}) ဦးကို ရှင်းလင်းဖျက်သိမ်းပြီးပါပြီ!`);
    } catch {
      alert("ရှင်းလင်းမှု မအောင်မြင်ပါ။");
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
    if (adminServerFilter === "all") return true;
    if (adminServerFilter === "premium" || adminServerFilter === "trial") return s.tier === adminServerFilter;
    if (adminServerFilter === "outline" || adminServerFilter === "v2ray") return s.category === adminServerFilter;
    return s.country === adminServerFilter;
  });

  const vipCount = allUsers.filter((u) => u.isPremium).length;
  const trialCount = allUsers.filter((u) => !u.isPremium).length;
  const onlineCount = allUsers.filter((u) => formatLastSeen(u.lastActiveAt).online).length;

  const filteredAdminUsers = allUsers.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.tgId.includes(userSearch);
    if (!matchesSearch) return false;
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

        {/* User Info Card */}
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
          {/* Outline vs V2Ray Switcher */}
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

          {/* Selected Server */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                ချိတ်ဆက်ထားသော SERVER
              </p>
              {userProfile?.isPremium && (
                <button
                  onClick={async () => {
                    if (!tgUser) return;
                    const res = await fetch("/api/health", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ tgId: tgUser.id, protocol }),
                    });
                    const data = await res.json();
                    if (data.success) {
                      alert(`⚡ အမြန်ဆုံး Server (${data.server.flag} ${data.server.name} - ${data.server.latency}ms) သို့ ပြောင်းလဲပြီးပါပြီ!`);
                    } else {
                      alert(data.message || "ပြောင်းလဲ၍ မရပါ။");
                    }
                  }}
                  className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1"
                >
                  <span>⚡ Auto-Switch (VIP)</span>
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

          {/* Subscription Expire Card */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              လက်ရှိ PACKAGE & သက်တမ်း
            </p>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800">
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
            </div>
          </div>

          {/* Dynamic Access Key */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                သင်၏ ACCESS KEY
              </p>
              <button
                onClick={handleRegenerateKey}
                disabled={isExpired || resetsRemaining <= 0}
                className={`flex items-center gap-1 text-[11px] font-medium ${
                  isExpired || resetsRemaining <= 0
                    ? "text-slate-600 cursor-not-allowed opacity-60"
                    : "text-amber-400 hover:text-amber-300"
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>
                  {isExpired
                    ? "Key အသစ်ထုတ်မည် (ပိတ်ထားသည်)"
                    : `Key အသစ်ထုတ်မည် (${resetsRemaining}/3 ကျန်)`}
                </span>
              </button>
            </div>

            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              {isExpired ? (
                <div className="bg-rose-500/10 border border-rose-500/30 p-3.5 rounded-xl text-center space-y-2">
                  <p className="text-xs text-rose-400 font-semibold">
                    ⛔ သက်တမ်းကုန်ဆုံးသွားပါသဖြင့် သင့် Key ကို ယာယီပိတ်ထားပါသည်။
                  </p>
                  <code className="block text-[11px] text-rose-300/80 font-mono bg-black/40 py-1.5 px-2 rounded">
                    {`{"error":"Invalid or revoked key"}`}
                  </code>
                  <button
                    onClick={() => setActiveTab("packages")}
                    className="mt-1 px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-bold"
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
                      onClick={() =>
                        handleContactAdmin(
                          `မင်္ဂလာပါ Admin၊ ကျွန်တော့် VPN Key အသုံးပြုမရဖြစ်နေလို့ ကူညီစစ်ဆေးပေးပါခင်ဗျာ။ (User ID: ${tgUser?.id})`
                        )
                      }
                      className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 font-medium"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Key သုံးမရပါက Admin ဆက်သွယ်ရန်</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Primary Action Button */}
          {!isExpired && (
            protocol === "outline" ? (
              <button
                onClick={handleOpenOutlineApp}
                className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
              >
                <span>Outline တွင် Key ထည့်မည်</span>
                <ExternalLink className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={handleCopyKey}
                className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
              >
                <span>V2Ray Subscription Link ကူးယူမည်</span>
                <Copy className="w-4 h-4" />
              </button>
            )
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
                                  {srv.tier === "premium" ? (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold">
                                      VIP
                                    </span>
                                  ) : (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 font-bold">
                                      TRIAL
                                    </span>
                                  )}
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
                  <p className="text-xs text-slate-400 mt-1">သက်တမ်း {pkg.days} ရက် • VIP Servers</p>
                  <p className="text-lg font-bold text-white mt-2">
                    {pkg.price.toLocaleString()} ကျပ်
                  </p>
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

      {/* TAB 4: ADMIN PANEL */}
      {activeTab === "admin" && isAdmin && (
        <div className="px-5 mt-4 space-y-5">
          <h2 className="text-xl font-bold text-cyan-400">Admin Control Panel</h2>

          {/* Admin Sub-Menu */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {[
              { id: "servers", label: "Servers" },
              { id: "users", label: "Users" },
              { id: "packages", label: "Packages" },
              { id: "broadcast", label: "Bot Msg" },
              { id: "settings", label: "Links & Admins" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setAdminSection(item.id as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 ${
                  adminSection === item.id
                    ? "bg-cyan-500 text-slate-950"
                    : "bg-[#151e32] text-slate-400 border border-slate-800"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* 1. SERVERS MANAGEMENT (With Duplicate Warning & Protection) */}
          {adminSection === "servers" && (
            <div className="space-y-4">
              <form onSubmit={handleSaveServer} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="font-bold text-sm text-white">
                  {editingServer ? "✏️ Server ပြင်ဆင်ရန်" : "➕ Server အသစ်ထည့်ရန်"}
                </h3>
                <textarea
                  rows={2}
                  value={newKeyInput}
                  onChange={(e) => handleKeyPasteAutoFill(e.target.value)}
                  placeholder="ss://... သို့မဟုတ် vless://... (Paste ချလိုက်ပါက # Tag ကို Auto ပြင်ပေးပါမည်)"
                  className={`w-full bg-[#0b1120] border rounded-xl p-2.5 text-xs font-mono text-white ${
                    existingDuplicateServer ? "border-rose-500" : "border-slate-700"
                  }`}
                  required
                />

                {/* Duplicate Server Alert Banner */}
                {existingDuplicateServer && (
                  <div className="bg-rose-500/15 border border-rose-500/40 rounded-xl p-2.5 flex items-start gap-2 text-rose-300 text-xs">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">⚠️ ဤ Server သည် ထည့်ပြီးသား ဖြစ်နေပါသည်!</p>
                      <p className="text-[11px] text-rose-300/90 mt-0.5">
                        ရှိပြီးသား အမည်: {existingDuplicateServer.flag} {existingDuplicateServer.name} (
                        {existingDuplicateServer.tier.toUpperCase()})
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
                    <option value="trial">Trial Server (Free)</option>
                    <option value="premium">Premium Server (VIP)</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newServerFlag}
                    onChange={(e) => setNewServerFlag(e.target.value)}
                    placeholder="🇸🇬"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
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
                    placeholder="80 ms"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  />
                </div>
                <input
                  type="text"
                  value={newServerName}
                  onChange={(e) => setNewServerName(e.target.value)}
                  placeholder="Server Name (e.g. South Korea #1)"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  required
                />
                <div className="flex gap-2">
                  {editingServer && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingServer(null);
                        setNewKeyInput("");
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={Boolean(existingDuplicateServer)}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs ${
                      existingDuplicateServer
                        ? "bg-slate-700 text-slate-400 cursor-not-allowed"
                        : "bg-cyan-500 text-slate-950"
                    }`}
                  >
                    {existingDuplicateServer
                      ? "ထည့်ပြီးသား Server ဖြစ်ပါသည်"
                      : editingServer
                      ? "Update Server"
                      : "Add Server"}
                  </button>
                </div>
              </form>

              {/* Category Filter Tabs */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {["all", "premium", "trial", "outline", "v2ray", ...Array.from(new Set(servers.map((s) => s.country)))].map(
                  (f) => (
                    <button
                      key={f}
                      onClick={() => setAdminServerFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 uppercase ${
                        adminServerFilter === f ? "bg-amber-400 text-slate-950" : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {f}
                    </button>
                  )
                )}
              </div>

              <div className="space-y-2">
                {adminFilteredServers.map((srv) => (
                  <div key={srv.id} className="bg-[#151e32] p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold">
                        {srv.flag} {srv.name}{" "}
                        <span className="text-[10px] text-amber-400 uppercase">[{srv.tier}]</span>{" "}
                        <span className="text-[10px] text-cyan-400 uppercase">[{srv.category}]</span>
                      </p>
                      <p className="text-[10px] text-slate-400 truncate mt-0.5">{decodeURIComponent(srv.key)}</p>
                    </div>
                    <div className="flex items-center gap-1 ml-2">
                      <button onClick={() => startEditServer(srv)} className="p-2 text-cyan-400 hover:bg-slate-800 rounded-lg">
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDeleteServer(srv.id)} className="p-2 text-rose-400 hover:bg-slate-800 rounded-lg">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. USERS MANAGEMENT */}
          {adminSection === "users" && (
            <div className="space-y-3">
              {/* Inactive Users Cleanup Bar */}
              <div className="bg-[#151e32] p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between gap-2">
                <div className="text-xs">
                  <p className="font-bold text-slate-200 flex items-center gap-1.5">
                    <UserX className="w-4 h-4 text-rose-400" />
                    <span>မသုံးတာကြာသူများ ရှင်းလင်းရန်</span>
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Server ဝန်ပေါ့စေရန် Expired User ဟောင်းများ ဖျက်မည်</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    disabled={cleaningUsers}
                    onClick={() => handleCleanupInactiveUsers(30)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[11px] font-bold"
                  >
                    &gt;30d ဖျက်မည်
                  </button>
                  <button
                    disabled={cleaningUsers}
                    onClick={() => handleCleanupInactiveUsers(60)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[11px] font-bold"
                  >
                    &gt;60d ဖျက်မည်
                  </button>
                </div>
              </div>

              <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <div className="grid grid-cols-4 gap-1 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
                  <button
                    onClick={() => setAdminUserCategory("all")}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition ${
                      adminUserCategory === "all" ? "bg-cyan-500 text-slate-950" : "text-slate-400"
                    }`}
                  >
                    All ({allUsers.length})
                  </button>
                  <button
                    onClick={() => setAdminUserCategory("online")}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition ${
                      adminUserCategory === "online" ? "bg-emerald-400 text-slate-950" : "text-slate-400"
                    }`}
                  >
                    Online ({onlineCount})
                  </button>
                  <button
                    onClick={() => setAdminUserCategory("vip")}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition ${
                      adminUserCategory === "vip" ? "bg-amber-400 text-slate-950" : "text-slate-400"
                    }`}
                  >
                    VIP ({vipCount})
                  </button>
                  <button
                    onClick={() => setAdminUserCategory("trial")}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition ${
                      adminUserCategory === "trial" ? "bg-sky-400 text-slate-950" : "text-slate-400"
                    }`}
                  >
                    Trial ({trialCount})
                  </button>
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
                            {status.online ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400 font-medium">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                {status.label}
                              </span>
                            )}
                            {u.isPremium ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold">
                                VIP
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 font-bold">
                                TRIAL
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">ID: {u.tgId}</p>
                          <p className={`text-[10px] ${uExpired ? "text-rose-400" : "text-emerald-400"}`}>
                            Exp: {new Date(u.expireAt || Date.now()).toLocaleDateString("en-GB")} {uExpired && "(Expired)"}
                          </p>
                        </div>
                        <button
                          onClick={() => openEditUserModal(u)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-cyan-400 text-xs font-bold shrink-0"
                        >
                          Edit
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. PACKAGES MANAGEMENT */}
          {adminSection === "packages" && (
            <div className="space-y-4">
              <form onSubmit={handleSavePackage} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="font-bold text-sm">{editingPkg ? "Package ပြင်ဆင်ရန်" : "Package အသစ်ထည့်ရန်"}</h3>
                <input
                  type="text"
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  placeholder="Package Name (ဥပမာ - ၁ လစာ Package)"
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

          {/* 4. BOT BROADCAST MESSAGE (Opens URL as Mini App!) */}
          {adminSection === "broadcast" && (
            <form onSubmit={handleSendBroadcast} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Send className="w-4 h-4 text-cyan-400" />
                <span>Bot မှ User များထံ Message & Mini App Button ပို့ရန်</span>
              </h3>
              <div>
                <label className="text-xs text-slate-400 block mb-1">ပေးပို့မည့်သူ (ALL သို့မဟုတ် User ID)</label>
                <input
                  type="text"
                  value={msgTarget}
                  onChange={(e) => setMsgTarget(e.target.value)}
                  placeholder="ALL (User အားလုံး) သို့မဟုတ် 8856358014"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  required
                />
              </div>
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
              <p className="text-[10px] text-cyan-400/90">
                💡 မှတ်ချက်: Link နေရာတွင် <code>https://kmmrvpn-two.vercel.app/</code> ထည့်ပို့ပါက Browser မပွင့်ဘဲ Telegram Mini App အဖြစ် တိုက်ရိုက်ပွင့်ပါမည်။
              </p>
              <button
                type="submit"
                disabled={sendingMsg}
                className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
              >
                {sendingMsg ? "ပေးပို့နေပါသည်..." : "Message ပေးပို့မည်"}
              </button>
            </form>
          )}

          {/* 5. LINKS & MANAGE ADMINS */}
          {adminSection === "settings" && (
            <div className="space-y-4">
              <form onSubmit={handleSaveGlobalSettings} className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <LinkIcon className="w-4 h-4 text-cyan-400" />
                  <span>Channel Link & Admin Contact ပြင်ဆင်ရန်</span>
                </h3>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">
                    Telegram Channel Invite Link (Join ရန် Link အစစ်)
                  </label>
                  <input
                    type="url"
                    value={editChannelLinkInput}
                    onChange={(e) => setEditChannelLinkInput(e.target.value)}
                    placeholder="https://t.me/+AbCdEfGhIjK..."
                    className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">
                    Admin Support Username (@ မပါဘဲ ရေးပါ)
                  </label>
                  <input
                    type="text"
                    value={editAdminUserInput}
                    onChange={(e) => setEditAdminUserInput(e.target.value)}
                    placeholder="Farah_VPN"
                    className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                    required
                  />
                </div>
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
                    placeholder="Telegram User ID ထည့်ပါ"
                    className="flex-1 bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                  />
                  <button
                    onClick={async () => {
                      if (!newAdminIdInput.trim()) return;
                      await updateDoc(doc(db, "settings", "global"), {
                        adminIds: arrayUnion(newAdminIdInput.trim()),
                      });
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
                          onClick={() =>
                            updateDoc(doc(db, "settings", "global"), {
                              adminIds: arrayRemove(id),
                            })
                          }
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

      {/* User Edit Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-4">
            <h3 className="font-bold text-base">User ပြင်ဆင်ရန် ({editingUser.tgId})</h3>

            <div>
              <label className="text-xs text-slate-400 block mb-1">အမည် (Name)</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-slate-400">သက်တမ်းကုန်မည့်ရက် (Expire Date)</label>
                <span className="text-xs font-bold text-cyan-400">
                  {new Date(
                    typeof editExpireTimestamp === "number" && !isNaN(editExpireTimestamp)
                      ? editExpireTimestamp
                      : Date.now()
                  ).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>

              <input
                type="date"
                value={toSafeDateInputValue(editExpireTimestamp)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setEditExpireTimestamp(Date.now());
                    return;
                  }
                  const parsed = new Date(`${val}T23:59:59`).getTime();
                  if (!isNaN(parsed)) {
                    setEditExpireTimestamp(parsed);
                  }
                }}
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white mb-2.5"
              />

              {/* Quick Extend Buttons */}
              <div className="space-y-1.5">
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  <CalendarPlus className="w-3.5 h-3.5 text-cyan-400" />
                  <span>သက်တမ်း အလွယ်တကူ ထပ်တိုးရန် (Quick Add):</span>
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: "+7 ရက်", days: 7 },
                    { label: "+30 ရက်", days: 30 },
                    { label: "+60 ရက်", days: 60 },
                    { label: "+90 ရက်", days: 90 },
                  ].map((btn) => (
                    <button
                      key={btn.days}
                      type="button"
                      onClick={() => handleQuickAddDays(btn.days)}
                      className="py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 font-bold text-[11px] transition"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editIsPremium}
                  onChange={(e) => setEditIsPremium(e.target.checked)}
                />
                <span className="font-semibold text-amber-400">VIP Member</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                />
                <span className="font-semibold text-emerald-400">Account Active</span>
              </label>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setEditingUser(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveUserEdit}
                className="flex-1 py-2.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold"
              >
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
    </div>
  );
}
