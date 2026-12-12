"use client";

import React, { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
} from "firebase/firestore";
import {
  Home,
  Server,
  Shield,
  Copy,
  Check,
  Share2,
  Settings,
  Plus,
  Trash2,
  Edit3,
  ChevronDown,
  ChevronUp,
  Search,
  Calendar,
  UserCheck,
  ExternalLink,
  Crown,
} from "lucide-react";

interface ServerItem {
  id: string;
  name: string;
  country: string;
  flag: string;
  category: "outline" | "v2ray";
  key: string;
  ping?: number;
  createdAt: number;
}

interface UserProfile {
  tgId: string;
  name: string;
  username?: string;
  isPremium: boolean;
  isActive: boolean;
  expireAt: number;
  selectedOutlineServerId?: string;
  selectedV2rayServerId?: string;
}

const ADMIN_TG_ID = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "";

function parseKeyInfo(rawKey: string) {
  const trimmed = rawKey.trim();
  const category: "outline" | "v2ray" = trimmed.startsWith("ss://")
    ? "outline"
    : "v2ray";
  let tag = "";
  if (trimmed.includes("#")) {
    try {
      tag = decodeURIComponent(trimmed.split("#")[1]);
    } catch {
      tag = trimmed.split("#")[1];
    }
  }

  const flagMatch = tag.match(/[\uD83C][\uDDE6-\uDDFF][\uD83C][\uDDE6-\uDDFF]/);
  const flag = flagMatch ? flagMatch[0] : "🌐";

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

  const country = flagMap[flag] || "Global Server";
  return { category, flag, country, tag };
}

export default function KMMRVPNApp() {
  const [activeTab, setActiveTab] = useState<"home" | "servers" | "admin">("home");
  const [protocol, setProtocol] = useState<"outline" | "v2ray">("outline");
  const [tgUser, setTgUser] = useState<{ id: string; name: string; username?: string } | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [servers, setServers] = useState<ServerItem[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [copied, setCopied] = useState(false);
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const [domain, setDomain] = useState("");

  // Admin States
  const [newKeyInput, setNewKeyInput] = useState("");
  const [newServerName, setNewServerName] = useState("");
  const [newServerCountry, setNewServerCountry] = useState("");
  const [newServerFlag, setNewServerFlag] = useState("🇸🇬");
  const [newServerCategory, setNewServerCategory] = useState<"outline" | "v2ray">("outline");
  const [userSearch, setUserSearch] = useState("");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editExpireDate, setEditExpireDate] = useState("");
  const [editIsPremium, setEditIsPremium] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);

  const isAdmin = tgUser?.id === ADMIN_TG_ID;

  useEffect(() => {
    if (typeof window !== "undefined") {
      setDomain(window.location.host);
      const tg = (window as any).Telegram?.WebApp;
      if (tg) {
        tg.ready();
        tg.expand();
        const user = tg.initDataUnsafe?.user;
        if (user) {
          setTgUser({
            id: String(user.id),
            name: [user.first_name, user.last_name].filter(Boolean).join(" ") || "User",
            username: user.username,
          });
          return;
        }
      }
      // Fallback for browser testing
      setTgUser({
        id: ADMIN_TG_ID || "8856358014",
        name: "Admin Preview",
      });
    }
  }, []);

  // Load or Create User Profile
  useEffect(() => {
    if (!tgUser) return;
    const userRef = doc(db, "users", tgUser.id);

    const unsub = onSnapshot(userRef, async (snap) => {
      if (snap.exists()) {
        setUserProfile(snap.data() as UserProfile);
      } else {
        const defaultExpire = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days free trial
        const newProfile: UserProfile = {
          tgId: tgUser.id,
          name: tgUser.name,
          username: tgUser.username || "",
          isPremium: tgUser.id === ADMIN_TG_ID,
          isActive: true,
          expireAt: defaultExpire,
        };
        await setDoc(userRef, newProfile);
        setUserProfile(newProfile);
      }
    });

    return () => unsub();
  }, [tgUser]);

  // Load Servers
  useEffect(() => {
    const q = query(collection(db, "servers"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snapshot) => {
      const list: ServerItem[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServerItem, "id">),
      }));
      setServers(list);
    });
    return () => unsub();
  }, []);

  // Load All Users if Admin
  useEffect(() => {
    if (!isAdmin) return;
    const unsub = onSnapshot(collection(db, "users"), (snapshot) => {
      const list: UserProfile[] = snapshot.docs.map((d) => d.data() as UserProfile);
      setAllUsers(list);
    });
    return () => unsub();
  }, [isAdmin]);

  const filteredServers = servers.filter((s) => s.category === protocol);
  const selectedServerId =
    protocol === "outline"
      ? userProfile?.selectedOutlineServerId
      : userProfile?.selectedV2rayServerId;

  const currentServer =
    filteredServers.find((s) => s.id === selectedServerId) || filteredServers[0];

  const dynamicKey =
    protocol === "outline"
      ? `ssconf://${domain}/api/sub/outline/${tgUser?.id}#K-MMR-VPN`
      : `https://${domain}/api/sub/v2ray/${tgUser?.id}`;

  const handleSelectServer = async (server: ServerItem) => {
    if (!tgUser) return;
    const userRef = doc(db, "users", tgUser.id);
    if (server.category === "outline") {
      await updateDoc(userRef, { selectedOutlineServerId: server.id });
    } else {
      await updateDoc(userRef, { selectedV2rayServerId: server.id });
    }
    setActiveTab("home");
  };

  const handleCopyKey = () => {
    navigator.clipboard.writeText(dynamicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareKey = () => {
    const tg = (window as any).Telegram?.WebApp;
    const text = `🔐 K-MMR VPN Access Key (${protocol.toUpperCase()}):\n${dynamicKey}`;
    if (tg) {
      tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(dynamicKey)}&text=${encodeURIComponent("K-MMR VPN Access Key")}`);
    } else {
      navigator.clipboard.writeText(text);
      alert("Key copied for sharing!");
    }
  };

  const handleKeyPasteAutoFill = (val: string) => {
    setNewKeyInput(val);
    if (val.startsWith("ss://") || val.startsWith("vless://") || val.startsWith("vmess://")) {
      const parsed = parseKeyInfo(val);
      setNewServerCategory(parsed.category);
      setNewServerFlag(parsed.flag);
      setNewServerCountry(parsed.country);
      if (!newServerName) {
        setNewServerName(`${parsed.country} #${Math.floor(100 + Math.random() * 900)}`);
      }
    }
  };

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyInput.trim()) return;
    await addDoc(collection(db, "servers"), {
      name: newServerName.trim() || `${newServerCountry} Node`,
      country: newServerCountry.trim() || "Singapore",
      flag: newServerFlag.trim() || "🇸🇬",
      category: newServerCategory,
      key: newKeyInput.trim(),
      ping: Math.floor(45 + Math.random() * 55),
      createdAt: Date.now(),
    });
    setNewKeyInput("");
    setNewServerName("");
    alert("Server added successfully!");
  };

  const handleDeleteServer = async (id: string) => {
    if (confirm("Are you sure you want to delete this server?")) {
      await deleteDoc(doc(db, "servers", id));
    }
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditIsPremium(u.isPremium);
    setEditIsActive(u.isActive);
    const d = new Date(u.expireAt || Date.now());
    setEditExpireDate(d.toISOString().split("T")[0]);
  };

  const handleSaveUserEdit = async () => {
    if (!editingUser) return;
    const newExpireTimestamp = new Date(editExpireDate + "T23:59:59").getTime();
    await updateDoc(doc(db, "users", editingUser.tgId), {
      name: editName,
      isPremium: editIsPremium,
      isActive: editIsActive,
      expireAt: newExpireTimestamp,
    });
    setEditingUser(null);
    alert("User updated!");
  };

  const quickExtendDays = (days: number) => {
    const current = editExpireDate ? new Date(editExpireDate).getTime() : Date.now();
    const base = Math.max(current, Date.now());
    const updated = new Date(base + days * 24 * 60 * 60 * 1000);
    setEditExpireDate(updated.toISOString().split("T")[0]);
  };

  const daysLeft = userProfile
    ? Math.max(0, Math.ceil((userProfile.expireAt - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;
  const isExpired = userProfile ? userProfile.expireAt < Date.now() || !userProfile.isActive : false;

  // Group servers by country
  const groupedByCountry = filteredServers.reduce((acc, srv) => {
    if (!acc[srv.country]) acc[srv.country] = [];
    acc[srv.country].push(srv);
    return acc;
  }, {} as Record<string, ServerItem[]>);

  return (
    <div className="min-h-screen bg-[#0b1120] text-white pb-24 max-w-md mx-auto relative shadow-2xl">
      {/* Top Header Banner */}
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
              title="Admin Panel"
            >
              <Settings className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* User Profile Row */}
        <div className="flex items-center gap-3.5 bg-slate-900/60 p-3.5 rounded-2xl border border-slate-800/80">
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-lg font-bold shadow-md">
            {userProfile?.name?.charAt(0).toUpperCase() || "U"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-slate-400">မင်္ဂလာပါ</p>
            <h2 className="font-bold text-base truncate">{userProfile?.name || "Loading..."}</h2>
            <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <Crown className="w-3.5 h-3.5" />
              <span>{userProfile?.isPremium ? "VIP Member" : "Standard User"}</span>
            </div>
          </div>
          <div className="text-right text-xs text-slate-400">
            <span>ID: {tgUser?.id}</span>
          </div>
        </div>
      </div>

      {/* MAIN HOME TAB */}
      {activeTab === "home" && (
        <div className="px-5 mt-4 space-y-5">
          {/* Category Switcher (Outline vs V2Ray) */}
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#151e32] rounded-2xl border border-slate-800">
            <button
              onClick={() => setProtocol("outline")}
              className={`py-2.5 rounded-xl text-sm font-semibold transition ${
                protocol === "outline"
                  ? "bg-[#2aa8ff] text-slate-950 shadow-lg"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Outline VPN
            </button>
            <button
              onClick={() => setProtocol("v2ray")}
              className={`py-2.5 rounded-xl text-sm font-semibold transition ${
                protocol === "v2ray"
                  ? "bg-[#2aa8ff] text-slate-950 shadow-lg"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              V2Ray (VLESS)
            </button>
          </div>

          {/* Connected Server Card */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              ချိတ်ဆက်ထားသော SERVER ({protocol.toUpperCase()})
            </p>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <span className="text-3xl">{currentServer?.flag || "🌐"}</span>
                <div>
                  <h3 className="font-bold text-base">
                    {currentServer ? currentServer.name : "Server မရှိသေးပါ"}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                    <span>{currentServer?.country || "Select Server"}</span>
                    <span>•</span>
                    <span className="text-emerald-400 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
                      {currentServer?.ping || 68} ms
                    </span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setActiveTab("servers")}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-semibold border border-slate-700 transition"
              >
                ပြောင်းမည်
              </button>
            </div>
          </div>

          {/* Subscription / Expire Date Card (No GB limit) */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              လက်ရှိ အသုံးပြုခွင့် သက်တမ်း
            </p>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base text-white">
                    {isExpired ? "သက်တမ်းကုန်ဆုံးနေပါသည်" : "Unlimited Data Plan"}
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
                    isExpired
                      ? "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                      : "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30"
                  }`}
                >
                  {isExpired ? "Expired" : `${daysLeft} ရက် ကျန်`}
                </span>
              </div>

              {/* Status Bar */}
              <div className="w-full bg-slate-800 h-2 rounded-full mt-3.5 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    isExpired ? "bg-rose-500 w-full" : "bg-[#2aa8ff]"
                  }`}
                  style={{ width: isExpired ? "100%" : `${Math.min(100, (daysLeft / 30) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between items-center mt-2 text-xs">
                <span className="text-cyan-400 font-medium">Unlimited Bandwidth (Free)</span>
                <span className="text-slate-400">Auto-Switch Enabled</span>
              </div>
            </div>
          </div>

          {/* Dynamic Access Key Card */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              သင်၏ ACCESS KEY (Server ပြောင်းလည်း Key ပြောင်းရန်မလိုပါ)
            </p>
            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-2 bg-[#0b1120] p-3 rounded-xl border border-slate-800">
                <code className="text-xs text-slate-300 break-all font-mono leading-relaxed">
                  {dynamicKey}
                </code>
                <button
                  onClick={handleCopyKey}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-cyan-400 transition"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? "ကူးပြီး" : "ကူးယူမည်"}</span>
                </button>
              </div>

              <button
                onClick={handleShareKey}
                className="flex items-center gap-2 text-xs text-cyan-400 hover:text-cyan-300 font-medium pt-1"
              >
                <Share2 className="w-4 h-4" />
                <span>Key မျှဝေမည်</span>
              </button>
            </div>
          </div>

          {/* Main Action Button */}
          {protocol === "outline" ? (
            <a
              href={dynamicKey}
              className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] hover:bg-[#1e96eb] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition"
            >
              <span>Outline တွင် Key ထည့်မည်</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <button
              onClick={handleCopyKey}
              className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] hover:bg-[#1e96eb] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition"
            >
              <span>V2Ray Subscription Link ကူးယူမည်</span>
              <Copy className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* SERVERS TAB */}
      {activeTab === "servers" && (
        <div className="px-5 mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">ဆာဗာများ ({protocol.toUpperCase()})</h2>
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

          <p className="text-xs text-amber-400 font-semibold tracking-wider">
            AVAILABLE LOCATIONS
          </p>

          {Object.keys(groupedByCountry).length === 0 ? (
            <div className="bg-[#151e32] p-6 rounded-2xl text-center text-sm text-slate-400 border border-slate-800">
              {protocol.toUpperCase()} Server များ မထည့်ရသေးပါ။
            </div>
          ) : (
            <div className="space-y-2.5">
              {Object.entries(groupedByCountry).map(([country, list]) => {
                const isExpanded = expandedCountry === country;
                const hasSelected = list.some((s) => s.id === currentServer?.id);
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
                      <div className="flex items-center gap-2">
                        {hasSelected && (
                          <span className="text-xs text-cyan-400 font-semibold">လက်ရှိ</span>
                        )}
                        {isExpanded ? (
                          <ChevronUp className="w-5 h-5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-800/80 bg-[#0f172a] divide-y divide-slate-800/60">
                        {list.map((srv) => {
                          const active = srv.id === currentServer?.id;
                          return (
                            <button
                              key={srv.id}
                              onClick={() => handleSelectServer(srv)}
                              className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-800/50 transition"
                            >
                              <div className="flex items-center gap-3">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full ${
                                    active ? "bg-cyan-400" : "bg-emerald-400"
                                  }`}
                                />
                                <span className="text-sm font-medium">{srv.name}</span>
                              </div>
                              <span
                                className={`text-xs px-2.5 py-1 rounded-lg font-semibold ${
                                  active
                                    ? "bg-cyan-500/20 text-cyan-400"
                                    : "bg-slate-800 text-slate-300"
                                }`}
                              >
                                {active ? "ရွေးထားသည်" : "ချိတ်ဆက်မည်"}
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
          )}
        </div>
      )}

      {/* ADMIN PANEL TAB */}
      {activeTab === "admin" && isAdmin && (
        <div className="px-5 mt-4 space-y-6">
          <h2 className="text-xl font-bold text-cyan-400">Admin Control Panel</h2>

          {/* Add New Server Form */}
          <form
            onSubmit={handleAddServer}
            className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3"
          >
            <h3 className="font-bold text-sm flex items-center gap-2 text-white">
              <Plus className="w-4 h-4 text-cyan-400" />
              <span>Server အသစ်ထည့်ရန် (ss:// သို့မဟုတ် vless://)</span>
            </h3>

            <div>
              <label className="text-xs text-slate-400 block mb-1">
                VPN Key Paste ချပါ (Auto Detect လုပ်ပေးပါမည်)
              </label>
              <textarea
                rows={3}
                value={newKeyInput}
                onChange={(e) => handleKeyPasteAutoFill(e.target.value)}
                placeholder="ss://... သို့မဟုတ် vless://..."
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Category</label>
                <select
                  value={newServerCategory}
                  onChange={(e) => setNewServerCategory(e.target.value as any)}
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                >
                  <option value="outline">Outline (ss://)</option>
                  <option value="v2ray">V2Ray (vless/vmess)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Flag Emoji</label>
                <input
                  type="text"
                  value={newServerFlag}
                  onChange={(e) => setNewServerFlag(e.target.value)}
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Country Name</label>
                <input
                  type="text"
                  value={newServerCountry}
                  onChange={(e) => setNewServerCountry(e.target.value)}
                  placeholder="Singapore"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Server Label</label>
                <input
                  type="text"
                  value={newServerName}
                  onChange={(e) => setNewServerName(e.target.value)}
                  placeholder="Singapore #101"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition"
            >
              Server ထည့်သွင်းမည်
            </button>
          </form>

          {/* Manage Existing Servers */}
          <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="font-bold text-sm text-white">
              လက်ရှိ Server များ ({servers.length} ခု)
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {servers.map((srv) => (
                <div
                  key={srv.id}
                  className="flex items-center justify-between bg-[#0b1120] p-2.5 rounded-xl border border-slate-800"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">
                      {srv.flag} {srv.name} ({srv.category.toUpperCase()})
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">{srv.key}</p>
                  </div>
                  <button
                    onClick={() => handleDeleteServer(srv.id)}
                    className="p-2 text-rose-400 hover:bg-rose-500/10 rounded-lg ml-2"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Manage Users & Expire Dates */}
          <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-cyan-400" />
              <span>User စီမံခန့်ခွဲမှု ({allUsers.length} ဦး)</span>
            </h3>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="User Name သို့မဟုတ် TG ID ဖြင့်ရှာပါ..."
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white"
              />
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {allUsers
                .filter(
                  (u) =>
                    u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
                    u.tgId.includes(userSearch)
                )
                .map((u) => {
                  const expired = u.expireAt < Date.now() || !u.isActive;
                  return (
                    <div
                      key={u.tgId}
                      className="bg-[#0b1120] p-3 rounded-xl border border-slate-800 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-bold">
                          {u.name}{" "}
                          {u.isPremium && <span className="text-amber-400">(VIP)</span>}
                        </p>
                        <p className="text-[11px] text-slate-400">ID: {u.tgId}</p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            expired ? "text-rose-400" : "text-emerald-400"
                          }`}
                        >
                          Exp: {new Date(u.expireAt).toLocaleDateString("en-GB")}
                        </p>
                      </div>
                      <button
                        onClick={() => openEditUserModal(u)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-semibold flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-4">
            <h3 className="font-bold text-base text-white">
              User ပြင်ဆင်ရန် (ID: {editingUser.tgId})
            </h3>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Display Name</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                <span>Expire Date သတ်မှတ်ရန်</span>
              </label>
              <input
                type="date"
                value={editExpireDate}
                onChange={(e) => setEditExpireDate(e.target.value)}
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              />
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => quickExtendDays(7)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-cyan-400"
                >
                  +7 ရက်
                </button>
                <button
                  type="button"
                  onClick={() => quickExtendDays(30)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-cyan-400"
                >
                  +30 ရက်
                </button>
                <button
                  type="button"
                  onClick={() => quickExtendDays(90)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-cyan-400"
                >
                  +90 ရက်
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={editIsPremium}
                  onChange={(e) => setEditIsPremium(e.target.checked)}
                />
                <span>VIP Badge ပေးမည်</span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                />
                <span>Account Active</span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setEditingUser(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                onClick={handleSaveUserEdit}
                className="flex-1 py-2.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold"
              >
                သိမ်းဆည်းမည်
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
