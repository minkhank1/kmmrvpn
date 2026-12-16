"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { db } from "@/lib/firebase";
import { collection, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { Lock, Shield, LogOut } from "lucide-react";
import AdminPanel, {
  ServerItem,
  PackageItem,
  UserProfile,
} from "@/components/AdminPanel";

const SUPER_ADMIN_ID = process.env.NEXT_PUBLIC_ADMIN_TG_ID || "8856358014";

export default function SecretAdminWebPage() {
  const params = useParams();
  const secretParam = String(params?.secret || "").trim();
  const expectedSecret = (process.env.NEXT_PUBLIC_ADMIN_URL_SECRET || "kmmr-admin-9x72").trim();

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [checkingPass, setCheckingPass] = useState(false);
  const [authError, setAuthError] = useState("");
  const [domain, setDomain] = useState("");

  const [servers, setServers] = useState<ServerItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [adminIds, setAdminIds] = useState<string[]>([SUPER_ADMIN_ID]);
  const [adminUsername, setAdminUsername] = useState("Farah_VPN");
  const [channelLink, setChannelLink] = useState("https://t.me/Farah_VPN");
  const [githubRepoUrl, setGithubRepoUrl] = useState("");
  const [sourceChannelUsername, setSourceChannelUsername] = useState("");
  const [scrapeIntervalHours, setScrapeIntervalHours] = useState<number>(6);
  const [lastScrapeAt, setLastScrapeAt] = useState<number>(0);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setDomain(window.location.host);
      if (sessionStorage.getItem("kmmr_admin_unlocked") === "true") {
        setIsUnlocked(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!isUnlocked) return;

    const unsubSys = onSnapshot(doc(db, "settings", "global"), (snap) => {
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
      }
    });

    const unsubServers = onSnapshot(
      query(collection(db, "servers"), orderBy("createdAt", "desc")),
      (snap) => {
        setServers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServerItem, "id">) }))
        );
      }
    );

    const unsubPkgs = onSnapshot(collection(db, "packages"), (snap) => {
      setPackages(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PackageItem, "id">) }))
          .sort((a, b) => a.days - b.days)
      );
    });

    const unsubUsers = onSnapshot(collection(db, "users"), (snap) => {
      setAllUsers(snap.docs.map((d) => d.data() as UserProfile));
    });

    return () => {
      unsubSys();
      unsubServers();
      unsubPkgs();
      unsubUsers();
    };
  }, [isUnlocked]);

  if (secretParam !== expectedSecret) {
    return (
      <div className="min-h-screen bg-[#070b14] text-white flex flex-col items-center justify-center p-6 text-center">
        <Lock className="w-10 h-10 text-rose-400 mb-3" />
        <h1 className="text-lg font-bold text-rose-400">404 - Page Not Found</h1>
      </div>
    );
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingPass(true);
    setAuthError("");
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passcode: passcodeInput.trim(),
          secret: secretParam,
        }),
      });
      const data = await res.json();
      if (data.success) {
        sessionStorage.setItem("kmmr_admin_unlocked", "true");
        setIsUnlocked(true);
        setAuthError("");
      } else {
        setAuthError(data.error || "Admin Passcode မှားယွင်းနေပါသည်။");
      }
    } catch {
      setAuthError("ချိတ်ဆက်မှု အခက်အခဲရှိနေပါသည်။ ထပ်မံကြိုးစားပါ။");
    } finally {
      setCheckingPass(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem("kmmr_admin_unlocked");
    setIsUnlocked(false);
    setPasscodeInput("");
  };

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-[#0b1120] text-white flex items-center justify-center p-6">
        <form
          onSubmit={handleLogin}
          className="bg-[#151e32] border border-slate-800 rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
              <Shield className="w-6 h-6 text-cyan-400" />
            </div>
            <div>
              <h1 className="font-bold text-base text-white">K-MMR Admin Vault</h1>
              <p className="text-[11px] text-cyan-400">Browser Management Console</p>
            </div>
          </div>

          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Admin Passcode ရိုက်ထည့်ပါ..."
            className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-3 text-sm text-white outline-none focus:border-cyan-500"
            required
          />

          {authError && <p className="text-xs text-rose-400">{authError}</p>}

          <button
            type="submit"
            disabled={checkingPass}
            className="w-full py-3 rounded-xl bg-[#2aa8ff] text-slate-950 font-bold text-sm"
          >
            {checkingPass ? "စစ်ဆေးနေသည်..." : "Admin Panel ဖွင့်မည်"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1120] text-white pb-12 max-w-md mx-auto shadow-2xl">
      <div className="bg-gradient-to-b from-[#132a5e] to-[#0b1120] pt-5 pb-4 px-5 rounded-b-3xl border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
            <Shield className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="font-bold text-base text-white">K-MMR VPN Admin</h1>
            <p className="text-[10px] text-cyan-400">WEB CONTROL DASHBOARD</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-bold flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Logout</span>
        </button>
      </div>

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
        onLogout={handleLogout}
      />
    </div>
  );
}
