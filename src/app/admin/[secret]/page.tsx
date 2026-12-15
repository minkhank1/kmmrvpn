"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import {
  Shield,
  Lock,
  Server,
  Users,
  Package,
  Send,
  Settings,
  Plus,
  Layers,
  Activity,
  Trash2,
  Edit3,
  Search,
  RefreshCw,
  Copy,
  Check,
  X,
  Bot,
  CalendarPlus,
  UserX,
  Link as LinkIcon,
  Clock,
  UserPlus,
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
  addedBy?: "admin" | "bot";
  createdAt?: number;
}

interface UserProfile {
  tgId: string;
  name: string;
  username?: string;
  isPremium: boolean;
  isActive: boolean;
  expireAt: number;
  lastActiveAt?: number;
}

interface PackageItem {
  id: string;
  name: string;
  days: number;
  price: number;
  badge?: string;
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

export default function SecretAdminVaultPage() {
  const params = useParams();
  const urlSecret = String(params?.secret || "");

  const [passcode, setPasscode] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState("");
  const [loading, setLoading] = useState(false);

  const [section, setSection] = useState<"servers" | "users" | "packages" | "broadcast" | "settings">("servers");
  const [servers, setServers] = useState<ServerItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [liveSubUrl, setLiveSubUrl] = useState("");
  const [copiedSub, setCopiedSub] = useState(false);

  // Server Filters & Modals
  const [srvSearch, setSrvSearch] = useState("");
  const [srvFilter, setSrvFilter] = useState("all");
  const [showServerModal, setShowServerModal] = useState(false);
  const [addMode, setAddMode] = useState<"single" | "bulk">("single");
  const [editingSrv, setEditingSrv] = useState<ServerItem | null>(null);
  const [srvKey, setSrvKey] = useState("");
  const [srvName, setSrvName] = useState("");
  const [srvCountry, setSrvCountry] = useState("");
  const [srvFlag, setSrvFlag] = useState("");
  const [srvCategory, setSrvCategory] = useState<"outline" | "v2ray">("v2ray");
  const [srvTier, setSrvTier] = useState<"trial" | "premium">("trial");
  const [srvPing, setSrvPing] = useState(80);
  const [bulkKeys, setBulkKeys] = useState("");
  const [bulkTier, setBulkTier] = useState<"trial" | "premium">("premium");

  // Users Filters & Edit Modal
  const [userSearch, setUserSearch] = useState("");
  const [userCat, setUserCat] = useState<"all" | "online" | "vip" | "trial">("all");
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editUserName, setEditUserName] = useState("");
  const [editUserExpire, setEditUserExpire] = useState(Date.now());
  const [editUserVip, setEditUserVip] = useState(false);
  const [editUserActive, setEditUserActive] = useState(true);

  // Packages
  const [pkgName, setPkgName] = useState("");
  const [pkgDays, setPkgDays] = useState(30);
  const [pkgPrice, setPkgPrice] = useState(5000);
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);

  // Broadcast
  const [msgTarget, setMsgTarget] = useState("ALL");
  const [msgBody, setMsgBody] = useState("");
  const [msgBtnText, setMsgBtnText] = useState("🚀 K-MMR VPN ဖွင့်မည်");
  const [msgBtnUrl, setMsgBtnUrl] = useState("https://kmmrvpn-two.vercel.app/");

  // Settings
  const [channelLink, setChannelLink] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [sourceChannel, setSourceChannel] = useState("");
  const [scrapeHours, setScrapeHours] = useState(6);
  const [adminIds, setAdminIds] = useState<string[]>([]);
  const [newAdminId, setNewAdminId] = useState("");

  useEffect(() => {
    const saved = sessionStorage.getItem("kmmr_admin_pass");
    if (saved) {
      setPasscode(saved);
      fetchAll(saved);
    }
  }, []);

  async function fetchAll(pass: string) {
    setLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/admin/manage", {
        headers: {
          "x-admin-secret": urlSecret,
          "x-admin-pass": pass,
        },
      });
      if (!res.ok) {
        setUnlocked(false);
        sessionStorage.removeItem("kmmr_admin_pass");
        setAuthError("Secret URL သို့မဟုတ် Admin PIN မှားယွင်းနေပါသည်။");
        setLoading(false);
        return;
      }
      const data = await res.json();
      setServers(data.servers || []);
      setUsers(data.users || []);
      setPackages(data.packages || []);
      setLiveSubUrl(data.liveSubUrl || "");
      if (data.settings) {
        setChannelLink(data.settings.channelLink || "");
        setAdminUsername(data.settings.adminUsername || "");
        setSourceChannel(data.settings.sourceChannelUsername || "");
        setScrapeHours(Number(data.settings.scrapeIntervalHours || 6));
        setAdminIds(Array.isArray(data.settings.adminIds) ? data.settings.adminIds : []);
      }
      sessionStorage.setItem("kmmr_admin_pass", pass);
      setUnlocked(true);
    } catch {
      setAuthError("ချိတ်ဆက်မှု အဆင်မပြေပါ။");
    }
    setLoading(false);
  }

  async function runAction(payload: any) {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": urlSecret,
          "x-admin-pass": passcode,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "လုပ်ဆောင်မှု မအောင်မြင်ပါ။");
        setLoading(false);
        return null;
      }
      await fetchAll(passcode);
      return data;
    } catch {
      alert("Server Error ဖြစ်နေပါသည်။");
      setLoading(false);
      return null;
    }
  }

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-[#0b1120] text-white flex items-center justify-center p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchAll(passcode);
          }}
          className="w-full max-w-sm bg-[#151e32] border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">K-MMR Admin Vault</h1>
            <p className="text-xs text-slate-400 mt-1">Admin Passcode / PIN ရိုက်ထည့်ပါ</p>
          </div>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="••••••"
            className="w-full px-4 py-3 rounded-2xl bg-[#0b1120] border border-slate-700 text-center tracking-widest text-sm text-white outline-none focus:border-[#2aa8ff]"
            required
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-2xl bg-[#2aa8ff] hover:bg-cyan-400 text-slate-950 font-bold text-sm transition"
          >
            {loading ? "စစ်ဆေးနေသည်..." : "Unlock Admin Panel"}
          </button>
        </form>
      </div>
    );
  }

  const filteredServers = servers.filter((s) => {
    if (srvSearch.trim()) {
      const q = srvSearch.toLowerCase();
      if (!`${s.name} ${s.country} ${s.key}`.toLowerCase().includes(q)) return false;
    }
    if (srvFilter === "all") return true;
    if (srvFilter === "bot") return s.addedBy === "bot";
    if (srvFilter === "premium" || srvFilter === "trial") return s.tier === srvFilter;
    if (srvFilter === "outline" || srvFilter === "v2ray") return s.category === srvFilter;
    return s.country === srvFilter;
  });

  const onlineCount = users.filter((u) => formatLastSeen(u.lastActiveAt).online).length;
  const vipCount = users.filter((u) => u.isPremium).length;
  const trialCount = users.filter((u) => !u.isPremium).length;

  const filteredUsers = users.filter((u) => {
    if (userSearch.trim() && !`${u.name} ${u.tgId}`.toLowerCase().includes(userSearch.toLowerCase())) return false;
    if (userCat === "online") return formatLastSeen(u.lastActiveAt).online;
    if (userCat === "vip") return u.isPremium;
    if (userCat === "trial") return !u.isPremium;
    return true;
  });

  return (
    <div className="min-h-screen bg-[#0b1120] text-white pb-12">
      {/* Top Header */}
      <div className="bg-gradient-to-b from-[#132a5e] to-[#0b1120] border-b border-slate-800/80 px-4 py-5">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
              <Shield className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="font-bold text-lg text-white">K-MMR VPN Control Center</h1>
              <p className="text-xs text-cyan-400">
                Servers: <b>{servers.length}</b> • Users: <b>{users.length}</b> • VIP: <b>{vipCount}</b>
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              if (!liveSubUrl) return;
              navigator.clipboard.writeText(liveSubUrl);
              setCopiedSub(true);
              setTimeout(() => setCopiedSub(false), 2000);
            }}
            className="px-3.5 py-2 rounded-xl bg-[#151e32] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-cyan-400 flex items-center gap-1.5"
          >
            {copiedSub ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copiedSub ? "Live Sub Copied!" : "Copy Live Sub URL"}</span>
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 mt-4 space-y-4">
        {/* Section Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { id: "servers", label: "Servers", icon: Server },
            { id: "users", label: "Users", icon: Users },
            { id: "packages", label: "Packages", icon: Package },
            { id: "broadcast", label: "Bot Msg", icon: Send },
            { id: "settings", label: "Settings", icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setSection(tab.id as any)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition ${
                  section === tab.id
                    ? "bg-[#2aa8ff] text-slate-950"
                    : "bg-[#151e32] text-slate-400 border border-slate-800 hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 1. SERVERS */}
        {section === "servers" && (
          <div className="space-y-3">
            {/* Clean Action Toolbar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                onClick={() => {
                  setEditingSrv(null);
                  setAddMode("single");
                  setSrvKey("");
                  setSrvName("");
                  setSrvCountry("");
                  setSrvFlag("");
                  setShowServerModal(true);
                }}
                className="py-2.5 px-3 rounded-xl bg-[#2aa8ff] hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add Server</span>
              </button>

              <button
                onClick={() => {
                  setEditingSrv(null);
                  setAddMode("bulk");
                  setBulkKeys("");
                  setShowServerModal(true);
                }}
                className="py-2.5 px-3 rounded-xl bg-[#151e32] hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Layers className="w-4 h-4" />
                <span>Bulk Add</span>
              </button>

              <button
                disabled={loading}
                onClick={async () => {
                  if (!confirm("Server အားလုံးကို စစ်ဆေးပြီး Dead Server တွေ ဖျက်မလား?")) return;
                  const res = await runAction({ action: "cleanup_dead" });
                  if (res) alert(`✅ Alive: ${res.alive} ခု | 🧹 Dead ဖျက်ပြီး: ${res.removed} ခု`);
                }}
                className="py-2.5 px-3 rounded-xl bg-[#151e32] hover:bg-slate-800 border border-amber-500/30 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                <span>Dead Server ဖျက်မည်</span>
              </button>

              <button
                disabled={loading}
                onClick={async () => {
                  if (!confirm(`⚠️ Server (${servers.length}) ခုလုံးကို အပြီးတိုင် ဖျက်ပစ်မှာ သေချာပါသလား?`)) return;
                  const res = await runAction({ action: "delete_all_servers" });
                  if (res) alert(`🗑️ Server (${res.deletedCount}) ခုလုံး ဖျက်ပြီးပါပြီ။`);
                }}
                className="py-2.5 px-3 rounded-xl bg-[#151e32] hover:bg-rose-950/50 border border-rose-500/30 text-rose-400 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>All Server Delete</span>
              </button>
            </div>

            {/* Search & Filter */}
            <div className="bg-[#151e32] p-3 rounded-2xl border border-slate-800 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={srvSearch}
                  onChange={(e) => setSrvSearch(e.target.value)}
                  placeholder="Server နာမည်၊ နိုင်ငံ သို့မဟုတ် IP ရှာရန်..."
                  className="w-full bg-[#0b1120] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-[#2aa8ff]"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {["all", "outline", "v2ray", "trial", "premium", "bot", ...Array.from(new Set(servers.map((s) => s.country).filter(Boolean)))].map((f) => (
                  <button
                    key={f}
                    onClick={() => setSrvFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 uppercase ${
                      srvFilter === f ? "bg-[#2aa8ff] text-slate-950" : "bg-[#0b1120] text-slate-400"
                    }`}
                  >
                    {f === "bot" ? "🤖 Bot" : f === "premium" ? "VIP" : f}
                  </button>
                ))}
              </div>
            </div>

            {/* Server Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredServers.map((srv) => (
                <div key={srv.id} className="bg-[#151e32] p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-white truncate">
                        {srv.flag || "🌐"} {srv.name}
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
                      <span className="text-[10px] text-emerald-400 font-semibold">{srv.ping || 80}ms</span>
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
                      onClick={() => {
                        setEditingSrv(srv);
                        setAddMode("single");
                        setSrvKey(srv.key);
                        setSrvName(srv.name);
                        setSrvCountry(srv.country || "");
                        setSrvFlag(srv.flag || "🌐");
                        setSrvCategory(srv.category);
                        setSrvTier(srv.tier || "trial");
                        setSrvPing(srv.ping || 80);
                        setShowServerModal(true);
                      }}
                      className="p-2 rounded-xl bg-slate-800 text-cyan-400 hover:bg-[#2aa8ff] hover:text-slate-950 transition"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm(`"${srv.name}" ကို ဖျက်မလား?`)) return;
                        await runAction({ action: "delete_server", id: srv.id });
                      }}
                      className="p-2 rounded-xl bg-slate-800 text-rose-400 hover:bg-rose-500 hover:text-white transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. USERS */}
        {section === "users" && (
          <div className="space-y-3">
            <div className="bg-[#151e32] p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between gap-2">
              <div className="text-xs">
                <p className="font-bold text-slate-200 flex items-center gap-1.5">
                  <UserX className="w-4 h-4 text-rose-400" />
                  <span>မသုံးတာကြာသူများ ရှင်းလင်းရန်</span>
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">Expired User ဟောင်းများ ဖျက်မည်</p>
              </div>
              <div className="flex gap-1.5">
                {[30, 60].map((d) => (
                  <button
                    key={d}
                    onClick={async () => {
                      if (!confirm(`${d} ရက်ကျော် မသုံးသူ User များကို ဖျက်မည်လား?`)) return;
                      const res = await runAction({ action: "cleanup_users", days: d });
                      if (res) alert(`✅ User (${res.removedCount}) ဦး ရှင်းလင်းပြီးပါပြီ။`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold"
                  >
                    &gt;{d}d
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <div className="grid grid-cols-4 gap-1 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
                {[
                  { id: "all", label: `All (${users.length})`, cls: "bg-[#2aa8ff] text-slate-950" },
                  { id: "online", label: `Online (${onlineCount})`, cls: "bg-emerald-400 text-slate-950" },
                  { id: "vip", label: `VIP (${vipCount})`, cls: "bg-amber-400 text-slate-950" },
                  { id: "trial", label: `Trial (${trialCount})`, cls: "bg-sky-400 text-slate-950" },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setUserCat(t.id as any)}
                    className={`py-1.5 rounded-lg text-[11px] font-bold ${userCat === t.id ? t.cls : "text-slate-400"}`}
                  >
                    {t.label}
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
                  className="w-full bg-[#0b1120] border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {filteredUsers.map((u) => {
                  const uExp = (u.expireAt || 0) < Date.now() || !u.isActive;
                  const st = formatLastSeen(u.lastActiveAt);
                  return (
                    <div key={u.tgId} className="bg-[#0b1120] p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold">{u.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                              st.online ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {st.label}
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
                        <p className={`text-[10px] ${uExp ? "text-rose-400" : "text-emerald-400"}`}>
                          Exp: {new Date(u.expireAt || Date.now()).toLocaleDateString("en-GB")} {uExp && "(Expired)"}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setEditingUser(u);
                          setEditUserName(u.name);
                          setEditUserExpire(u.expireAt || Date.now());
                          setEditUserVip(u.isPremium);
                          setEditUserActive(u.isActive);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-cyan-400 text-xs font-bold"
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

        {/* 3. PACKAGES */}
        {section === "packages" && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await runAction({
                  action: "save_package",
                  id: editingPkg?.id,
                  name: pkgName,
                  days: Number(pkgDays),
                  price: Number(pkgPrice),
                });
                setEditingPkg(null);
                setPkgName("");
                setPkgDays(30);
                setPkgPrice(5000);
              }}
              className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3"
            >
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
              <button type="submit" className="w-full py-2.5 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs">
                Save Package
              </button>
            </form>

            <div className="space-y-2">
              {packages.map((p) => (
                <div key={p.id} className="bg-[#151e32] p-3.5 rounded-xl border border-slate-800 flex items-center justify-between">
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
                    <button
                      onClick={() => confirm("Package ဖျက်မလား?") && runAction({ action: "delete_package", id: p.id })}
                      className="p-2 text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. BROADCAST */}
        {section === "broadcast" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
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
            }}
            className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3"
          >
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Send className="w-4 h-4 text-cyan-400" />
              <span>Bot မှ User များထံ Message ပို့ရန်</span>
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
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs">
              Message ပေးပို့မည်
            </button>
          </form>
        )}

        {/* 5. SETTINGS */}
        {section === "settings" && (
          <div className="space-y-4">
            <div className="bg-[#151e32] p-4 rounded-2xl border border-purple-500/30 space-y-3">
              <h3 className="font-bold text-sm text-purple-300 flex items-center gap-2">
                <Bot className="w-4 h-4" />
                <span>Channel မှ Server Auto-Grab Settings</span>
              </h3>
              <input
                type="text"
                value={sourceChannel}
                onChange={(e) => setSourceChannel(e.target.value)}
                placeholder="https://t.me/s/Farah_VPN (သို့) @Farah_VPN"
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              />
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-purple-400 shrink-0" />
                <select
                  value={scrapeHours}
                  onChange={(e) => setScrapeHours(Number(e.target.value))}
                  className="flex-1 bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                >
                  {[1, 3, 4, 6, 8, 12, 24].map((h) => (
                    <option key={h} value={h}>
                      {h} နာရီခြား တစ်ခါ
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    runAction({
                      action: "save_settings",
                      sourceChannelUsername: sourceChannel.trim(),
                      scrapeIntervalHours: scrapeHours,
                    }).then(() => alert("✅ Auto-Grab Settings သိမ်းပြီးပါပြီ!"))
                  }
                  className="flex-1 py-2.5 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs"
                >
                  Save Auto-Grab
                </button>
                <button
                  onClick={async () => {
                    const r = await fetch("/api/cron/scrape?force=true");
                    const d = await r.json();
                    alert(`🤖 စစ်ဆေးပြီး: ${d.addedCount ?? d.addedWorking ?? 0} ခု ထည့်ပြီးပါပြီ။`);
                    await fetchAll(passcode);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-purple-500 text-white font-bold text-xs"
                >
                  အခုစစ်မည်
                </button>
              </div>
            </div>

            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <LinkIcon className="w-4 h-4 text-cyan-400" />
                <span>Force-Join Channel & Admin Username</span>
              </h3>
              <input
                type="url"
                value={channelLink}
                onChange={(e) => setChannelLink(e.target.value)}
                placeholder="https://t.me/Farah_VPN"
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                placeholder="Farah_VPN"
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              />
              <button
                onClick={() =>
                  runAction({
                    action: "save_settings",
                    channelLink: channelLink.trim(),
                    adminUsername: adminUsername.trim().replace("@", ""),
                  }).then(() => alert("✅ Global Settings သိမ်းပြီးပါပြီ!"))
                }
                className="w-full py-2.5 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs"
              >
                Save Settings
              </button>
            </div>

            <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-cyan-400" />
                <span>Admin IDs စီမံရန်</span>
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newAdminId}
                  onChange={(e) => setNewAdminId(e.target.value)}
                  placeholder="Telegram User ID"
                  className="flex-1 bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                />
                <button
                  onClick={() => {
                    if (!newAdminId.trim()) return;
                    runAction({ action: "add_admin", tgId: newAdminId.trim() });
                    setNewAdminId("");
                  }}
                  className="px-4 py-2 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs"
                >
                  Add
                </button>
              </div>
              <div className="space-y-1.5">
                {adminIds.map((id) => (
                  <div key={id} className="flex items-center justify-between bg-[#0b1120] p-2.5 rounded-xl border border-slate-800 text-xs font-mono">
                    <span>ID: {id}</span>
                    <button onClick={() => runAction({ action: "remove_admin", tgId: id })} className="text-rose-400">
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clean Server Add / Edit Modal */}
      {showServerModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-md space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editingSrv ? "✏️ Server ပြင်ဆင်ရန်" : addMode === "single" ? "➕ Server အသစ်ထည့်ရန်" : "📦 Bulk Server ထည့်ရန်"}
              </h3>
              <button onClick={() => setShowServerModal(false)} className="p-1.5 rounded-lg bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            {addMode === "single" ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await runAction({
                    action: editingSrv ? "edit_server" : "add_servers",
                    id: editingSrv?.id,
                    rawKeys: srvKey,
                    key: srvKey,
                    name: srvName,
                    country: srvCountry,
                    flag: srvFlag,
                    category: srvCategory,
                    tier: srvTier,
                    ping: srvPing,
                  });
                  if (res) {
                    if (!editingSrv && res.skipped > 0 && res.added === 0) {
                      alert("⚠️ ထည့်လိုက်သော Server သည် Dead ဖြစ်နေ၍ ပယ်ချလိုက်ပါသည်။");
                    }
                    setShowServerModal(false);
                  }
                }}
                className="space-y-3"
              >
                <textarea
                  rows={3}
                  value={srvKey}
                  onChange={(e) => setSrvKey(e.target.value)}
                  placeholder="ss://, vless://, vmess://, trojan://..."
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-white"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={srvCategory}
                    onChange={(e) => setSrvCategory(e.target.value as any)}
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  >
                    <option value="outline">Outline</option>
                    <option value="v2ray">V2Ray</option>
                  </select>
                  <select
                    value={srvTier}
                    onChange={(e) => setSrvTier(e.target.value as any)}
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  >
                    <option value="trial">Trial (Free)</option>
                    <option value="premium">VIP (Premium)</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={srvFlag}
                    onChange={(e) => setSrvFlag(e.target.value)}
                    placeholder="Flag (Auto)"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white text-center"
                  />
                  <input
                    type="text"
                    value={srvCountry}
                    onChange={(e) => setSrvCountry(e.target.value)}
                    placeholder="Country (Auto)"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    value={srvPing}
                    onChange={(e) => setSrvPing(Number(e.target.value))}
                    placeholder="Ping"
                    className="bg-[#0b1120] border border-slate-700 rounded-xl p-2 text-xs text-white"
                  />
                </div>
                <input
                  type="text"
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  placeholder="Server Name (မထည့်ပါက နိုင်ငံအလံ Auto တပ်မည်)"
                  className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowServerModal(false)} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold">
                    Cancel
                  </button>
                  <button type="submit" disabled={loading} className="flex-1 py-2.5 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-xs">
                    {loading ? "စစ်ဆေးနေသည်..." : editingSrv ? "Save Changes" : "Verify & Add"}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await runAction({
                    action: "add_servers",
                    rawKeys: bulkKeys,
                    tier: bulkTier,
                  });
                  if (res) {
                    alert(`✅ အလုပ်လုပ်သော ${res.added} ခု ထည့်ပြီးပါပြီ (Dead ${res.skipped} ခု ပယ်ချခဲ့သည်)။`);
                    setShowServerModal(false);
                  }
                }}
                className="space-y-3"
              >
                <textarea
                  rows={5}
                  value={bulkKeys}
                  onChange={(e) => setBulkKeys(e.target.value)}
                  placeholder="vless://, vmess://, ss:// လင့်ခ်များစွာကို Paste ချပါ..."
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
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowServerModal(false)} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold">
                    Cancel
                  </button>
                  <button type="submit" disabled={loading} className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">
                    {loading ? "စစ်ဆေးနေသည်..." : "Verify & Bulk Add"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* User Edit Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-[#151e32] border border-slate-700 rounded-2xl p-5 w-full max-w-sm space-y-4">
            <h3 className="font-bold text-base">User ပြင်ဆင်ရန် ({editingUser.tgId})</h3>
            <input
              type="text"
              value={editUserName}
              onChange={(e) => setEditUserName(e.target.value)}
              className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
            />
            <div>
              <input
                type="date"
                value={toSafeDateInputValue(editUserExpire)}
                onChange={(e) => {
                  const p = new Date(`${e.target.value}T23:59:59`).getTime();
                  if (!isNaN(p)) setEditUserExpire(p);
                }}
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white mb-2"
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
                    onClick={() => {
                      const base = editUserExpire > Date.now() ? editUserExpire : Date.now();
                      setEditUserExpire(base + d * 86400000);
                      setEditUserActive(true);
                      if (d >= 7) setEditUserVip(true);
                    }}
                    className="py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-bold text-[11px]"
                  >
                    +{d} ရက်
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={editUserVip} onChange={(e) => setEditUserVip(e.target.checked)} />
                <span className="font-semibold text-amber-400">VIP Member</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={editUserActive} onChange={(e) => setEditUserActive(e.target.checked)} />
                <span className="font-semibold text-emerald-400">Account Active</span>
              </label>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setEditingUser(null)} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={async () => {
                  await runAction({
                    action: "edit_user",
                    tgId: editingUser.tgId,
                    name: editUserName,
                    isPremium: editUserVip,
                    isActive: editUserActive,
                    expireAt: editUserExpire,
                  });
                  setEditingUser(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#2aa8ff] text-slate-950 text-xs font-bold"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
