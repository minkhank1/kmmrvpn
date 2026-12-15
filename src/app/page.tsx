"use client";

import React, { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";

interface ServerItem {
  id: string;
  name: string;
  category: "v2ray" | "outline";
  tier: "trial" | "vip";
  key: string;
  flag?: string;
  country?: string;
  ping?: number;
}

interface UserProfile {
  tgId: string;
  firstName: string;
  username?: string;
  accessKeyToken: string;
  isPremium: boolean;
  isActive: boolean;
  expireAt: number;
  selectedV2rayServerId?: string;
  selectedOutlineServerId?: string;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        initDataUnsafe?: {
          user?: {
            id: number;
            first_name?: string;
            username?: string;
          };
        };
        openTelegramLink?: (url: string) => void;
        openLink?: (url: string) => void;
      };
    };
  }
}

function generateToken(len = 24): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

export default function KmmrVpnMiniApp() {
  const [loading, setLoading] = useState(true);
  const [tgUser, setTgUser] = useState<{ id: string; firstName: string; username: string } | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [subError, setSubError] = useState<string>("");
  const [checkingSub, setCheckingSub] = useState<boolean>(false);

  const [servers, setServers] = useState<ServerItem[]>([]);
  const [activeTab, setActiveTab] = useState<"home" | "servers" | "vip" | "admin">("home");
  const [protocolTab, setProtocolTab] = useState<"v2ray" | "outline">("v2ray");

  // Settings & Admin
  const [channelLink, setChannelLink] = useState("https://t.me/kmmrvpn");
  const [adminContact, setAdminContact] = useState("https://t.me/t_me_a_z");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);

  // Quick Add in Mini App Admin
  const [quickKeys, setQuickKeys] = useState("");
  const [quickCat, setQuickCat] = useState<"v2ray" | "outline">("v2ray");
  const [quickTier, setQuickTier] = useState<"trial" | "vip">("trial");

  useEffect(() => {
    const wa = window.Telegram?.WebApp;
    if (wa) {
      wa.ready();
      wa.expand();
    }

    const u = wa?.initDataUnsafe?.user;
    const currentUser = u
      ? {
          id: String(u.id),
          firstName: u.first_name || "User",
          username: u.username || "",
        }
      : {
          id: "demo_user_2026",
          firstName: "Guest User",
          username: "",
        };

    setTgUser(currentUser);
    initApp(currentUser);
  }, []);

  async function initApp(u: { id: string; firstName: string; username: string }) {
    setLoading(true);
    try {
      // 1. Load Global Settings
      const sysSnap = await getDoc(doc(db, "settings", "global"));
      if (sysSnap.exists()) {
        const sys = sysSnap.data();
        if (sys.channelLink) setChannelLink(sys.channelLink);
        if (sys.adminContact) setAdminContact(sys.adminContact);
        const adminList: string[] = Array.isArray(sys.adminIds) ? sys.adminIds.map(String) : [];
        if (adminList.includes(u.id)) setIsAdmin(true);
      }

      // 2. Check Channel Subscription
      if (u.id !== "demo_user_2026") {
        await verifyChannelJoin(u.id);
      } else {
        setIsSubscribed(true);
      }

      // 3. Load or Create User Profile (3-Day Free Trial)
      const userRef = doc(db, "users", u.id);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        setUserProfile(userSnap.data() as UserProfile);
      } else {
        const newProfile: UserProfile = {
          tgId: u.id,
          firstName: u.firstName,
          username: u.username,
          accessKeyToken: generateToken(24),
          isPremium: false,
          isActive: true,
          expireAt: Date.now() + 3 * 24 * 60 * 60 * 1000,
        };
        await setDoc(userRef, newProfile);
        setUserProfile(newProfile);
      }

      // 4. Load Servers
      await reloadServers();
    } catch (e) {
      console.error("Init error:", e);
    }
    setLoading(false);
  }

  async function reloadServers() {
    const snap = await getDocs(collection(db, "servers"));
    const list: ServerItem[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ServerItem, "id">),
    }));
    setServers(list);
  }

  async function verifyChannelJoin(tgId: string) {
    setCheckingSub(true);
    setSubError("");
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_sub", tgId }),
      });
      const data = await res.json();
      if (data.isSubscribed) {
        setIsSubscribed(true);
      } else {
        setIsSubscribed(false);
        setSubError(data.error || "Channel Join မလုပ်ရသေးပါ။");
      }
    } catch {
      setSubError("စစ်ဆေးမှု မအောင်မြင်ပါ။ ထပ်မံကြိုးစားပါ။");
    }
    setCheckingSub(false);
  }

  async function handleSelectServer(srv: ServerItem) {
    if (!userProfile || !tgUser) return;
    if (srv.tier === "vip" && !userProfile.isPremium) {
      alert("🔒 ဤ Server သည် VIP Member များအတွက်သာ ဖြစ်ပါသည်။");
      setActiveTab("vip");
      return;
    }

    const field =
      srv.category === "v2ray" ? "selectedV2rayServerId" : "selectedOutlineServerId";
    await updateDoc(doc(db, "users", tgUser.id), { [field]: srv.id });
    setUserProfile({ ...userProfile, [field]: srv.id });
    alert(`✅ ${srv.name} ကို ရွေးချယ်ပြီးပါပြီ! App ထဲတွင် Subscription ကို Update လုပ်ပါ။`);
  }

  function getSubUrl(type: "v2ray" | "outline") {
    if (!userProfile) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "https://kmmrvpn-two.vercel.app";
    return `${origin}/api/sub/${type}/${userProfile.accessKeyToken}`;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-400">K-MMR VPN ချိတ်ဆက်နေပါသည်...</p>
      </div>
    );
  }

  // Channel Join Gate Screen
  if (!isSubscribed && tgUser) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-2xl flex items-center justify-center mx-auto">
            📢
          </div>
          <h1 className="text-lg font-bold">Official Channel Join ပါ</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            K-MMR VPN အခမဲ့ Server များ အသုံးပြုနိုင်ရန် ကျွန်ုပ်တို့၏ Telegram Channel ကို အရင် Join ပေးပါ။
          </p>
          {subError && (
            <p className="text-[11px] text-rose-400 bg-rose-950/50 border border-rose-800/50 rounded-xl p-2">
              {subError}
            </p>
          )}
          <div className="space-y-2.5 pt-2">
            <button
              onClick={() => {
                if (window.Telegram?.WebApp?.openTelegramLink) {
                  window.Telegram.WebApp.openTelegramLink(channelLink);
                } else {
                  window.open(channelLink, "_blank");
                }
              }}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-sm transition"
            >
              1. Join Channel
            </button>
            <button
              disabled={checkingSub}
              onClick={() => verifyChannelJoin(tgUser.id)}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-semibold text-sm transition"
            >
              {checkingSub ? "စစ်ဆေးနေသည်..." : "2. Join ပြီးပါပြီ (Verify)"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isExpired = (userProfile?.expireAt || 0) < Date.now();
  const daysLeft = Math.max(
    0,
    Math.ceil(((userProfile?.expireAt || 0) - Date.now()) / (1000 * 60 * 60 * 24))
  );

  const visibleServers = servers.filter((s) => s.category === protocolTab);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24">
      {/* Top Header */}
      <div className="bg-slate-900/90 border-b border-slate-800 px-4 py-4 flex items-center justify-between sticky top-0 z-20 backdrop-blur">
        <div>
          <h1 className="text-base font-bold text-white flex items-center gap-1.5">
            <span>🛡️</span> K-MMR VPN
          </h1>
          <p className="text-[11px] text-slate-400">မင်္ဂလာပါ, {tgUser?.firstName}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
              userProfile?.isPremium
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
            }`}
          >
            {userProfile?.isPremium ? "👑 VIP PLAN" : "🎁 FREE TRIAL"}
          </span>
        </div>
      </div>

      <div className="max-w-lg mx-auto p-4 space-y-4">
        {/* HOME TAB */}
        {activeTab === "home" && (
          <>
            {/* Status Card */}
            <div className="bg-gradient-to-br from-indigo-900/50 via-slate-900 to-slate-900 border border-indigo-500/30 rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-400">လက်ရှိ အခြေအနေ</p>
                  <h2 className="text-lg font-bold text-white mt-0.5">
                    {isExpired ? "⛔ သက်တမ်းကုန်ဆုံးပါပြီ" : `✅ Active (${daysLeft} ရက်ကျန်)`}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-400">Servers</p>
                  <p className="text-lg font-bold text-cyan-400">{servers.length}</p>
                </div>
              </div>

              {/* Subscription Copy Boxes */}
              <div className="space-y-2.5 pt-1">
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-indigo-400">⚡ V2Ray Subscription URL</p>
                    <p className="text-[11px] text-slate-500 truncate font-mono mt-0.5">
                      {getSubUrl("v2ray")}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(getSubUrl("v2ray"));
                      alert("✅ V2Ray Subscription Link ကို Copy ကူးပြီးပါပြီ!");
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold shrink-0"
                  >
                    Copy
                  </button>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-cyan-400">🌐 Outline Access Key URL</p>
                    <p className="text-[11px] text-slate-500 truncate font-mono mt-0.5">
                      {getSubUrl("outline")}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(getSubUrl("outline"));
                      alert("✅ Outline Subscription Link ကို Copy ကူးပြီးပါပြီ!");
                    }}
                    className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold shrink-0"
                  >
                    Copy
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Guide */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-slate-300">📌 အသုံးပြုနည်း အကျဉ်း</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                1. အပေါ်မှ <b>V2Ray</b> သို့မဟုတ် <b>Outline</b> Subscription Link ကို Copy ကူးပါ။<br />
                2. <b>v2rayNG / Hiddify / Outline</b> App ထဲတွင် Import from Clipboard ဖြင့် ထည့်ပါ။<br />
                3. လိုင်းနှေးပါက <b>Servers</b> Tab ထဲတွင် အခြားနိုင်ငံ Server ပြောင်းရွေးနိုင်ပါသည်။
              </p>
            </div>
          </>
        )}

        {/* SERVERS TAB */}
        {activeTab === "servers" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
              <button
                onClick={() => setProtocolTab("v2ray")}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  protocolTab === "v2ray" ? "bg-indigo-600 text-white" : "text-slate-400"
                }`}
              >
                V2Ray Servers
              </button>
              <button
                onClick={() => setProtocolTab("outline")}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  protocolTab === "outline" ? "bg-cyan-600 text-white" : "text-slate-400"
                }`}
              >
                Outline Servers
              </button>
            </div>

            <div className="space-y-2.5">
              {visibleServers.map((srv) => {
                const isSelected =
                  srv.category === "v2ray"
                    ? userProfile?.selectedV2rayServerId === srv.id
                    : userProfile?.selectedOutlineServerId === srv.id;

                return (
                  <div
                    key={srv.id}
                    onClick={() => handleSelectServer(srv)}
                    className={`p-4 rounded-2xl border flex items-center justify-between cursor-pointer transition ${
                      isSelected
                        ? "bg-indigo-950/40 border-indigo-500"
                        : "bg-slate-900 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-white">{srv.name}</span>
                        {srv.tier === "vip" && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">
                            VIP
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Ping: {srv.ping && srv.ping < 9000 ? `${srv.ping} ms` : "Fast"}
                      </p>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        isSelected
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {isSelected ? "Selected" : "Select"}
                    </span>
                  </div>
                );
              })}

              {visibleServers.length === 0 && (
                <p className="text-center text-xs text-slate-500 py-8">
                  Server မရှိသေးပါ။
                </p>
              )}
            </div>
          </div>
        )}

        {/* VIP TAB */}
        {activeTab === "vip" && (
          <div className="bg-slate-900 border border-amber-500/30 rounded-3xl p-5 space-y-4">
            <div className="text-center space-y-1">
              <span className="text-3xl">👑</span>
              <h2 className="text-lg font-bold text-amber-300">K-MMR VIP Membership</h2>
              <p className="text-xs text-slate-400">
                လူသုံးနည်းပြီး မြန်နှုန်းမြင့် VIP Dedicated Server များ သီးသန့်အသုံးပြုရန်
              </p>
            </div>
            <ul className="text-xs text-slate-300 space-y-2 bg-slate-950/70 p-4 rounded-2xl border border-slate-800">
              <li>✅ VIP သီးသန့် Singapore / Japan / US Server များ</li>
              <li>✅ Auto-Failover လိုင်းကျပါက အလိုအလျောက် Server ပြောင်းပေးခြင်း</li>
              <li>✅ Gaming & 4K Streaming Low Ping</li>
            </ul>
            <button
              onClick={() => {
                if (window.Telegram?.WebApp?.openTelegramLink) {
                  window.Telegram.WebApp.openTelegramLink(adminContact);
                } else {
                  window.open(adminContact, "_blank");
                }
              }}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition"
            >
              💬 Admin ထံ VIP ဝယ်ယူရန် ဆက်သွယ်မည်
            </button>
          </div>
        )}

        {/* ADMIN TAB (Updated: No Copy JSON, Added Dead Cleaner & Delete All) */}
        {activeTab === "admin" && isAdmin && (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-white">🛠️ Admin Quick Controls</h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={adminBusy}
                  onClick={async () => {
                    if (!confirm("Server အားလုံးကို စစ်ဆေးပြီး Dead Server တွေ ဖျက်မလား?")) return;
                    setAdminBusy(true);
                    try {
                      const res = await fetch("/api/health", { method: "POST" });
                      const data = await res.json();
                      alert(`✅ စစ်ဆေးပြီး: ${data.alive} ခု အလုပ်လုပ်သည် | ${data.removed} ခု ဖျက်ပြီးပါပြီ။`);
                      await reloadServers();
                    } catch {
                      alert("စစ်ဆေးမှု မအောင်မြင်ပါ။");
                    }
                    setAdminBusy(false);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-semibold"
                >
                  {adminBusy ? "စစ်နေသည်..." : "🧹 Dead Server ဖျက်မည်"}
                </button>

                <button
                  disabled={adminBusy}
                  onClick={async () => {
                    if (!confirm("⚠️ Server အားလုံးကို အပြီးတိုင် ဖျက်ပစ်မှာ သေချာပါသလား?")) return;
                    setAdminBusy(true);
                    try {
                      const snap = await getDocs(collection(db, "servers"));
                      const batch = writeBatch(db);
                      snap.docs.forEach((d) => batch.delete(d.ref));
                      await batch.commit();
                      await reloadServers();
                      alert("🗑️ Server အားလုံး ဖျက်ပြီးပါပြီ။");
                    } catch {
                      alert("ဖျက်မရပါ။");
                    }
                    setAdminBusy(false);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300 text-xs font-semibold"
                >
                  🗑️ All Server Delete
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                💡 Server အသေးစိတ် Edit / Manage လုပ်ရန် Browser မှ <b>/admin/[secret]</b> Web Vault ကို အသုံးပြုပါ။
              </p>
            </div>

            {/* Quick Add Server */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-300">➕ Quick Add Server</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={quickCat}
                  onChange={(e) => setQuickCat(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="v2ray">V2Ray</option>
                  <option value="outline">Outline</option>
                </select>
                <select
                  value={quickTier}
                  onChange={(e) => setQuickTier(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="trial">Free Trial</option>
                  <option value="vip">VIP Only</option>
                </select>
              </div>
              <textarea
                rows={4}
                value={quickKeys}
                onChange={(e) => setQuickKeys(e.target.value)}
                placeholder="vless://, vmess://, ss:// လင့်ခ်များ ထည့်ပါ..."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono"
              />
              <button
                disabled={adminBusy}
                onClick={async () => {
                  const lines = quickKeys
                    .split("\n")
                    .map((l) => l.trim())
                    .filter((l) => /^(vless|vmess|trojan|ss):\/\//i.test(l));
                  if (!lines.length) return alert("Valid Key ထည့်ပါ။");
                  setAdminBusy(true);
                  for (const line of lines) {
                    await addDoc(collection(db, "servers"), {
                      name: "🌐 Server",
                      category: quickCat,
                      tier: quickTier,
                      key: line,
                      flag: "🌐",
                      createdAt: Date.now(),
                    });
                  }
                  setQuickKeys("");
                  await reloadServers();
                  setAdminBusy(false);
                  alert(`✅ ${lines.length} ခု ထည့်ပြီးပါပြီ။`);
                }}
                className="w-full py-2.5 rounded-xl bg-indigo-600 text-xs font-semibold"
              >
                Add Servers
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Navigation */}
      <div className="fixed bottom-0 inset-x-0 bg-slate-900/95 border-t border-slate-800 backdrop-blur px-2 py-2 flex justify-around z-30">
        <button
          onClick={() => setActiveTab("home")}
          className={`flex flex-col items-center text-[11px] px-3 py-1 rounded-xl ${
            activeTab === "home" ? "text-indigo-400 font-bold" : "text-slate-400"
          }`}
        >
          <span>🏠</span>
          <span>Home</span>
        </button>
        <button
          onClick={() => setActiveTab("servers")}
          className={`flex flex-col items-center text-[11px] px-3 py-1 rounded-xl ${
            activeTab === "servers" ? "text-indigo-400 font-bold" : "text-slate-400"
          }`}
        >
          <span>🌐</span>
          <span>Servers</span>
        </button>
        <button
          onClick={() => setActiveTab("vip")}
          className={`flex flex-col items-center text-[11px] px-3 py-1 rounded-xl ${
            activeTab === "vip" ? "text-amber-400 font-bold" : "text-slate-400"
          }`}
        >
          <span>👑</span>
          <span>VIP</span>
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveTab("admin")}
            className={`flex flex-col items-center text-[11px] px-3 py-1 rounded-xl ${
              activeTab === "admin" ? "text-rose-400 font-bold" : "text-slate-400"
            }`}
          >
            <span>⚙️</span>
            <span>Admin</span>
          </button>
        )}
      </div>
    </div>
  );
}
