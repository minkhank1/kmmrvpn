"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";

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

export default function SecretAdminDashboard() {
  const params = useParams();
  const urlSecret = String(params?.secret || "");

  const [passcode, setPasscode] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [authError, setAuthError] = useState("");
  const [loading, setLoading] = useState(false);

  const [servers, setServers] = useState<ServerItem[]>([]);
  const [liveSubUrl, setLiveSubUrl] = useState("");
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "v2ray" | "outline" | "trial" | "vip">("all");

  // Add Modal State
  const [showAdd, setShowAdd] = useState(false);
  const [rawKeys, setRawKeys] = useState("");
  const [addCat, setAddCat] = useState<"v2ray" | "outline">("v2ray");
  const [addTier, setAddTier] = useState<"trial" | "vip">("trial");
  const [customName, setCustomName] = useState("");

  // Edit Modal State
  const [editing, setEditing] = useState<ServerItem | null>(null);

  useEffect(() => {
    const savedPass = sessionStorage.getItem("kmmr_admin_pass");
    if (savedPass) {
      setPasscode(savedPass);
      fetchData(savedPass);
    }
  }, []);

  async function fetchData(pass: string) {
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
      setLiveSubUrl(data.liveSubUrl || "");
      sessionStorage.setItem("kmmr_admin_pass", pass);
      setUnlocked(true);
    } catch {
      setAuthError("ချိတ်ဆက်မှု အဆင်မပြေပါ။");
    }
    setLoading(false);
  }

  async function postAction(payload: any) {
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
      } else {
        await fetchData(passcode);
        return data;
      }
    } catch {
      alert("Server Error ဖြစ်နေပါသည်။");
    }
    setLoading(false);
    return null;
  }

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchData(passcode);
          }}
          className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
        >
          <div className="text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center mx-auto mb-3 text-xl">
              🔐
            </div>
            <h1 className="text-lg font-bold">K-MMR Admin Vault</h1>
            <p className="text-xs text-slate-400 mt-1">ဆက်လက်ဝင်ရောက်ရန် Admin PIN ရိုက်ထည့်ပါ</p>
          </div>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Admin Passcode / PIN"
            className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-center tracking-widest text-sm focus:border-indigo-500 outline-none"
            required
          />
          {authError && <p className="text-xs text-rose-400 text-center">{authError}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-sm transition"
          >
            {loading ? "စစ်ဆေးနေသည်..." : "Unlock Dashboard"}
          </button>
        </form>
      </div>
    );
  }

  const filteredServers = servers.filter((s) => {
    if (filterTab === "v2ray" && s.category !== "v2ray") return false;
    if (filterTab === "outline" && s.category !== "outline") return false;
    if (filterTab === "trial" && s.tier !== "trial") return false;
    if (filterTab === "vip" && s.tier !== "vip") return false;
    if (search && !`${s.name} ${s.key}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900/90 border border-slate-800 p-5 rounded-2xl">
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <span>⚡</span> K-MMR VPN Pro Control Center
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              စုစုပေါင်း Server: <b className="text-indigo-400">{servers.length}</b> ခု
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowAdd(true)}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
            >
              ➕ Add Servers (Auto-Verify)
            </button>
            <button
              onClick={() => {
                if (!liveSubUrl) return;
                navigator.clipboard.writeText(liveSubUrl);
                alert("✅ Live Admin Subscription URL ကို Copy ကူးပြီးပါပြီ!");
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-cyan-300"
            >
              🔗 Copy Live Sub URL
            </button>
            <button
              onClick={async () => {
                if (!confirm("Server အားလုံးကို Real Delay စစ်ပြီး သေနေတာတွေ ဖျက်မလား?")) return;
                const res = await postAction({ action: "cleanup_dead" });
                if (res) alert(`✅ စစ်ဆေးပြီး: ${res.alive} ခု အလုပ်လုပ်သည် | ${res.removed} ခု ဖျက်ပြီးပါပြီ။`);
              }}
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-xs font-semibold text-amber-300"
            >
              🧹 Dead Server ဖျက်မည်
            </button>
            <button
              onClick={async () => {
                if (!confirm("⚠️ သတိပေးချက်: ထည့်ထားသမျှ Server အားလုံးကို အပြီးတိုင် ဖျက်ပစ်မှာ သေချာပါသလား?")) return;
                const res = await postAction({ action: "delete_all_servers" });
                if (res) alert(`🗑️ Server (${res.deletedCount}) ခုလုံးကို ဖျက်ပြီးပါပြီ။`);
              }}
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-semibold text-rose-300"
            >
              🗑️ All Server Delete
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3 rounded-2xl">
          <div className="flex flex-wrap gap-1.5">
            {(["all", "v2ray", "outline", "trial", "vip"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilterTab(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase transition ${
                  filterTab === tab
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Server နာမည် သို့မဟုတ် IP ရှာရန်..."
            className="w-full sm:w-64 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs outline-none focus:border-indigo-500"
          />
        </div>

        {/* Pro Server List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredServers.map((srv) => (
            <div
              key={srv.id}
              className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-white truncate">{srv.name}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-800 text-cyan-400">
                    {srv.category}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      srv.tier === "vip"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {srv.tier}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-mono truncate mt-1">{srv.key}</p>
                <div className="text-[11px] text-slate-400 mt-1">
                  Ping:{" "}
                  <span className={(srv.ping || 999) < 300 ? "text-emerald-400 font-bold" : "text-amber-400"}>
                    {srv.ping && srv.ping < 9000 ? `${srv.ping} ms` : "Untested"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setEditing(srv)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 text-xs font-medium text-slate-200 transition"
                >
                  Edit
                </button>
                <button
                  onClick={async () => {
                    if (!confirm(`"${srv.name}" ကို ဖျက်မလား?`)) return;
                    await postAction({ action: "delete_server", id: srv.id });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-600 text-xs font-medium text-rose-300 hover:text-white transition"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Modal */}
        {showAdd && (
          <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
            <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold">➕ Server အသစ်ထည့်ရန် (Real Delay စစ်ပြီးမှ ထည့်ပါမည်)</h2>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={addCat}
                  onChange={(e) => setAddCat(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="v2ray">Protocol: V2Ray</option>
                  <option value="outline">Protocol: Outline (SS)</option>
                </select>
                <select
                  value={addTier}
                  onChange={(e) => setAddTier(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="trial">Plan: Free Trial</option>
                  <option value="vip">Plan: VIP Only</option>
                </select>
              </div>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Custom Name (မထည့်ပါက နိုင်ငံအလံ အလိုအလျောက် တပ်ပေးမည်)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <textarea
                rows={6}
                value={rawKeys}
                onChange={(e) => setRawKeys(e.target.value)}
                placeholder="vless://, vmess://, ss://, trojan:// လင့်ခ်များကို တစ်ကြောင်းလျှင် တစ်ခုစီ ထည့်ပါ..."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs"
                >
                  Cancel
                </button>
                <button
                  disabled={loading}
                  onClick={async () => {
                    const res = await postAction({
                      action: "add_servers",
                      rawKeys,
                      category: addCat,
                      tier: addTier,
                      customName,
                    });
                    if (res) {
                      alert(`✅ အလုပ်လုပ်သော ${res.added} ခု ထည့်ပြီးပါပြီ (Dead ${res.skipped} ခု ပယ်ချခဲ့သည်)။`);
                      setRawKeys("");
                      setCustomName("");
                      setShowAdd(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold"
                >
                  {loading ? "စစ်ဆေးနေသည်..." : "Verify & Add"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editing && (
          <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
            <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold">✏️ Edit Server</h2>
              <input
                type="text"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value as any })}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="v2ray">V2Ray</option>
                  <option value="outline">Outline</option>
                </select>
                <select
                  value={editing.tier}
                  onChange={(e) => setEditing({ ...editing, tier: e.target.value as any })}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                >
                  <option value="trial">Free Trial</option>
                  <option value="vip">VIP Only</option>
                </select>
              </div>
              <textarea
                rows={4}
                value={editing.key}
                onChange={(e) => setEditing({ ...editing, key: e.target.value })}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs"
                >
                  Cancel
                </button>
                <button
                  disabled={loading}
                  onClick={async () => {
                    const res = await postAction({
                      action: "edit_server",
                      id: editing.id,
                      name: editing.name,
                      category: editing.category,
                      tier: editing.tier,
                      key: editing.key,
                    });
                    if (res) setEditing(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
