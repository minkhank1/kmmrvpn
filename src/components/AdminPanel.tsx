"use client";

import React, { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  arrayUnion,
  arrayRemove,
  writeBatch,
} from "firebase/firestore";
import {
  Trash2,
  Edit3,
  Search,
  ExternalLink,
  RefreshCw,
  Send,
  UserPlus,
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
  GitBranch,
  Image as ImageIcon,
  LogOut,
  Copy,
  Check,
  Rss,
} from "lucide-react";
import {
  parseSingleServerKey,
  extractAllKeysFromText,
  getCanonicalKeyBase,
} from "@/lib/keyParser";

export interface ServerItem {
  id: string;
  name: string;
  country: string;
  flag: string;
  category: "outline" | "v2ray";
  tier: "trial" | "premium";
  key: string;
  ping: number;
  addedBy?: "admin" | "bot" | "github";
  createdAt: number;
}

export interface PackageItem {
  id: string;
  name: string;
  days: number;
  price: number;
  badge?: string;
}

export interface UserProfile {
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
  autoSwitch?: boolean;
}

interface AdminPanelProps {
  servers: ServerItem[];
  packages: PackageItem[];
  allUsers: UserProfile[];
  adminIds: string[];
  superAdminId: string;
  domain: string;
  initialChannelLink: string;
  initialAdminUsername: string;
  initialGithubRepoUrl: string;
  initialSourceChannel: string;
  initialScrapeHours: number;
  lastScrapeAt: number;
  onLogout?: () => void;
}

// Default Constants to prevent blank inputs on re-renders or empty Firestore fields
const DEFAULT_CHANNEL_LINK = "https://t.me/kmmrvpn";
const DEFAULT_ADMIN_USERNAME = "l0l_ll0ll";
const DEFAULT_SOURCE_CHANNEL = "@Farah_VPN";
const DEFAULT_SCRAPE_HOURS = 3;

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

export default function AdminPanel({
  servers,
  packages,
  allUsers,
  adminIds,
  superAdminId,
  domain,
  initialChannelLink,
  initialAdminUsername,
  initialGithubRepoUrl,
  initialSourceChannel,
  initialScrapeHours,
  lastScrapeAt,
  onLogout,
}: AdminPanelProps) {
  const [adminSection, setAdminSection] = useState<
    "servers" | "users" | "packages" | "broadcast" | "settings"
  >("servers");
  const [adminServerFilter, setAdminServerFilter] = useState<string>("all");
  const [adminServerSearch, setAdminServerSearch] = useState<string>("");
  const [adminUserCategory, setAdminUserCategory] = useState<"all" | "vip" | "trial" | "online">("all");
  const [cleaningUsers, setCleaningUsers] = useState(false);
  const [cleaningDeadServers, setCleaningDeadServers] = useState(false);
  const [deletingAllServers, setDeletingAllServers] = useState(false);
  const [copiedSubType, setCopiedSubType] = useState<"sub" | "raw" | null>(null);

  // Admin Live Subscription URL
  const exportKey = (
    process.env.NEXT_PUBLIC_ADMIN_EXPORT_KEY ||
    process.env.NEXT_PUBLIC_ADMIN_SECRET ||
    "kmmr-live-export"
  ).trim();
  const baseHost = domain || (typeof window !== "undefined" ? window.location.host : "kmmrvpn-two.vercel.app");
  const adminLiveSubUrl = `https://${baseHost}/api/admin/export?key=${encodeURIComponent(exportKey)}`;
  const adminLiveRawUrl = `${adminLiveSubUrl}&format=raw`;

  const handleCopyLiveSub = (type: "sub" | "raw") => {
    const targetUrl = type === "sub" ? adminLiveSubUrl : adminLiveRawUrl;
    navigator.clipboard.writeText(targetUrl);
    setCopiedSubType(type);
    setTimeout(() => setCopiedSubType(null), 2000);
  };

  // Server Modal States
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
  const [bulkTier, setBulkTier] = useState<"auto" | "trial" | "premium">("auto");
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

  // Broadcast States (with Photo support)
  const [msgTarget, setMsgTarget] = useState("ALL");
  const [msgBody, setMsgBody] = useState("");
  const [msgImageUrl, setMsgImageUrl] = useState("");
  const [msgBtnText, setMsgBtnText] = useState("🚀 K-MMR VPN ဖွင့်မည်");
  const [msgBtnUrl, setMsgBtnUrl] = useState("https://kmmrvpn-two.vercel.app/");
  const [sendingMsg, setSendingMsg] = useState(false);

  // Settings States with Safe Defaults
  const [newAdminIdInput, setNewAdminIdInput] = useState("");
  const [editChannelLinkInput, setEditChannelLinkInput] = useState(
    initialChannelLink || DEFAULT_CHANNEL_LINK
  );
  const [editAdminUserInput, setEditAdminUserInput] = useState(
    initialAdminUsername || DEFAULT_ADMIN_USERNAME
  );
  const [githubRepoInput, setGithubRepoInput] = useState(initialGithubRepoUrl || "");
  const [savingGithubRepo, setSavingGithubRepo] = useState(false);
  const [syncingGithubNow, setSyncingGithubNow] = useState(false);
  const [sourceChannelInput, setSourceChannelInput] = useState(
    initialSourceChannel || DEFAULT_SOURCE_CHANNEL
  );
  const [scrapeIntervalHours, setScrapeIntervalHours] = useState<number>(
    initialScrapeHours || DEFAULT_SCRAPE_HOURS
  );
  const [scrapingNow, setScrapingNow] = useState(false);
  const [savingScraperSettings, setSavingScraperSettings] = useState(false);
  const [localLastScrapeAt, setLocalLastScrapeAt] = useState<number>(lastScrapeAt || 0);

  // Sync Firestore settings to inputs safely (NEVER overwrite with empty string)
  useEffect(() => {
    if (initialChannelLink && initialChannelLink.trim()) {
      setEditChannelLinkInput(initialChannelLink);
    }
  }, [initialChannelLink]);

  useEffect(() => {
    if (initialAdminUsername && initialAdminUsername.trim()) {
      setEditAdminUserInput(initialAdminUsername);
    }
  }, [initialAdminUsername]);

  useEffect(() => {
    if (initialGithubRepoUrl && initialGithubRepoUrl.trim()) {
      setGithubRepoInput(initialGithubRepoUrl);
    }
  }, [initialGithubRepoUrl]);

  useEffect(() => {
    if (initialSourceChannel && initialSourceChannel.trim()) {
      setSourceChannelInput(initialSourceChannel);
    }
  }, [initialSourceChannel]);

  useEffect(() => {
    if (initialScrapeHours && initialScrapeHours > 0) {
      setScrapeIntervalHours(initialScrapeHours);
    }
  }, [initialScrapeHours]);

  const effectiveLastScrape = Math.max(lastScrapeAt || 0, localLastScrapeAt || 0);

  const existingDuplicateServer = newKeyInput.trim()
    ? servers.find(
        (s) =>
          s.id !== editingServer?.id &&
          getCanonicalKeyBase(s.key) === getCanonicalKeyBase(newKeyInput)
      )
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
    const finalKey =
      editingServer && newKeyInput.trim() === editingServer.key.trim()
        ? editingServer.key
        : parsed
        ? parsed.formattedKey
        : newKeyInput.trim();

    const payload = {
      name: newServerName.trim(),
      country: newServerCountry.trim(),
      flag: newServerFlag.trim(),
      category: newServerCategory,
      tier: newServerTier,
      key: finalKey,
      ping: Number(newServerPing) || 80,
      addedBy: editingServer?.addedBy || "admin",
    };

    try {
      if (editingServer) {
        await updateDoc(doc(db, "servers", editingServer.id), payload);
        alert("✅ Server အချက်အလက် ပြင်ဆင်ပြီးပါပြီ!");
      } else {
        await addDoc(collection(db, "servers"), { ...payload, createdAt: Date.now() });
        alert("✅ Server အသစ်ထည့်သွင်းပြီးပါပြီ!");
      }
      closeServerModal();
    } catch (err) {
      console.error(err);
      alert("Server သိမ်းဆည်းရာတွင် အခက်အခဲရှိနေပါသည်။");
    }
  };

  const handleQuickToggleTier = async (srv: ServerItem) => {
    const nextTier = srv.tier === "premium" ? "trial" : "premium";
    await updateDoc(doc(db, "servers", srv.id), { tier: nextTier });
  };

  const handleBulkAddServers = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedList = extractAllKeysFromText(bulkKeysText);
    if (parsedList.length === 0)
      return alert("Server Link (ss://, vless://, vmess://) မတွေ့ပါ။");
    setBulkAdding(true);
    try {
      const existingBases = new Set(servers.map((s) => getCanonicalKeyBase(s.key)));
      const countryCounts: Record<string, number> = {};
      servers.forEach((s) => (countryCounts[s.country] = (countryCounts[s.country] || 0) + 1));

      const uniqueNew = [];
      for (const item of parsedList) {
        if (existingBases.has(item.canonicalBase)) continue;
        existingBases.add(item.canonicalBase);
        uniqueNew.push(item);
      }

      const skipped = parsedList.length - uniqueNew.length;

      // Group separately by Country + Category (outline vs v2ray)
      const byGroup: Record<string, typeof uniqueNew> = {};
      uniqueNew.forEach((item) => {
        const groupKey = `${item.country}__${item.category}`;
        if (!byGroup[groupKey]) byGroup[groupKey] = [];
        byGroup[groupKey].push(item);
      });

      let added = 0;
      for (const groupKey of Object.keys(byGroup)) {
        const items = byGroup[groupKey];
        const [country, category] = groupKey.split("__");

        const existingInGroup = servers.filter(
          (s) => s.country === country && s.category === category
        ).length;
        const totalInGroup = existingInGroup + items.length;

        // Rule per (country + category): 1 => VIP, 2-10 => 1 Trial, >10 => 2 Trial
        let desiredTrials = 0;
        if (totalInGroup >= 2 && totalInGroup <= 10) desiredTrials = 1;
        else if (totalInGroup > 10) desiredTrials = 2;

        const existingTrials = servers.filter(
          (s) => s.country === country && s.category === category && s.tier === "trial"
        ).length;
        let remainingTrialSlots = Math.max(0, desiredTrials - existingTrials);

        for (const item of items) {
          countryCounts[country] = (countryCounts[country] || 0) + 1;
          let assignedTier: "trial" | "premium" = "premium";
          if (bulkTier === "auto") {
            if (remainingTrialSlots > 0) {
              assignedTier = "trial";
              remainingTrialSlots--;
            } else {
              assignedTier = "premium";
            }
          } else {
            assignedTier = bulkTier;
          }

          await addDoc(collection(db, "servers"), {
            name: `${item.country} #${countryCounts[country]}`,
            country: item.country,
            flag: item.flag,
            category: item.category,
            tier: assignedTier,
            key: item.formattedKey,
            ping: 80,
            addedBy: "admin",
            createdAt: Date.now() + added,
          });
          added++;
        }
      }
      closeServerModal();
      alert(
        `✅ Bulk Add ပြီးပါပြီ!\n• အသစ်ထည့်ပြီး: ${added} ခု\n• ထပ်နေ၍ ကျော်လိုက်သည်: ${skipped} ခု`
      );
    } finally {
      setBulkAdding(false);
    }
  };

  const handleCleanupDeadServers = async () => {
    if (servers.length === 0) return alert("စစ်ဆေးရန် Server မရှိသေးပါ။");
    if (
      !confirm(
        `လက်ရှိ Server (${servers.length}) ခုလုံးကို ချိတ်ဆက်စစ်ဆေးပြီး Dead Server များကို ဖျက်ပစ်မည်လား?`
      )
    )
      return;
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
    if (
      !confirm(
        `⚠️ သတိပေးချက်: ထည့်ထားသမျှ Server (${servers.length}) ခုလုံးကို အပြီးတိုင် ဖျက်ပစ်မှာ သေချာပါသလား?`
      )
    )
      return;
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

  const handleSelectBroadcastImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setMsgImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim() && !msgImageUrl.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_message",
          targetTgId: msgTarget,
          messageText: msgBody,
          imageUrl: msgImageUrl.trim(),
          buttonText: msgBtnText.trim(),
          buttonUrl: msgBtnUrl.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert(
          `✅ Message ပေးပို့ပြီးပါပြီ!\n• အောင်မြင်: ${data.sentCount || 0} ဦး\n• မအောင်မြင်: ${
            data.failedCount || 0
          } ဦး`
        );
        setMsgBody("");
        setMsgImageUrl("");
      } else {
        alert(data.error || "Message ပေးပို့မှု မအောင်မြင်ပါ။");
      }
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSaveGithubRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGithubRepo(true);
    try {
      await setDoc(
        doc(db, "settings", "global"),
        { githubRepoUrl: githubRepoInput.trim() },
        { merge: true }
      );
      alert("✅ GitHub Subscription URL ကို သိမ်းဆည်းပြီးပါပြီ!");
    } finally {
      setSavingGithubRepo(false);
    }
  };

  const handleSyncGithubNow = async () => {
    if (!githubRepoInput.trim()) return alert("GitHub Subscription URL အရင်ထည့်ပါ။");
    setSyncingGithubNow(true);
    try {
      await setDoc(
        doc(db, "settings", "global"),
        { githubRepoUrl: githubRepoInput.trim() },
        { merge: true }
      );
      const res = await fetch("/api/cron/scrape?force=true&source=github");
      const data = await res.json();
      if (data.lastScrapeAt) setLocalLastScrapeAt(data.lastScrapeAt);
      if (data.success) {
        alert(
          `✅ GitHub Subscription မှ Server ထည့်သွင်းပြီးပါပြီ!\n• စစ်ဆေးပြီး: ${
            data.scannedPosts ?? 0
          } ခု\n• Server အသစ်ထည့်ပြီး: ${data.addedCount ?? 0} ခု`
        );
      } else {
        alert(data.message || "GitHub Sync မအောင်မြင်ပါ။");
      }
    } catch {
      alert("GitHub Sync လုပ်ဆောင်ရာတွင် အခက်အခဲရှိနေပါသည်။");
    } finally {
      setSyncingGithubNow(false);
    }
  };

  const handleSaveScraperSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingScraperSettings(true);
    try {
      const channelToSave = sourceChannelInput.trim() || DEFAULT_SOURCE_CHANNEL;
      const hoursToSave = Number(scrapeIntervalHours) || DEFAULT_SCRAPE_HOURS;
      await setDoc(
        doc(db, "settings", "global"),
        {
          sourceChannelUsername: channelToSave,
          scrapeIntervalHours: hoursToSave,
        },
        { merge: true }
      );
      setSourceChannelInput(channelToSave);
      setScrapeIntervalHours(hoursToSave);
      alert("✅ Channel Link နှင့် နာရီခြား Post ယူချိန်ကို သိမ်းဆည်းပြီးပါပြီ!");
    } finally {
      setSavingScraperSettings(false);
    }
  };

  const handleRunChannelScrapeNow = async () => {
    const channelToUse = sourceChannelInput.trim() || DEFAULT_SOURCE_CHANNEL;
    const hoursToUse = Number(scrapeIntervalHours) || DEFAULT_SCRAPE_HOURS;
    if (!channelToUse) return alert("Channel Link / Username အရင်ထည့်ပါ။");
    setScrapingNow(true);
    try {
      await setDoc(
        doc(db, "settings", "global"),
        {
          sourceChannelUsername: channelToUse,
          scrapeIntervalHours: hoursToUse,
        },
        { merge: true }
      );
      const res = await fetch("/api/cron/scrape?force=true&source=channel");
      const data = await res.json();
      if (data.lastScrapeAt) setLocalLastScrapeAt(data.lastScrapeAt);
      if (data.success) {
        alert(
          `🤖 Channel စစ်ဆေးပြီးပါပြီ!\n• စစ်ဆေးပြီး: ${
            data.scannedPosts ?? 0
          } ခု\n• Server အသစ်ထည့်ပြီး: ${data.addedCount ?? 0} ခု\n• အဟောင်း Batch ဖျက်ပြီး: ${
            data.deletedOldBatchServers ?? 0
          } ခု`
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
    const channelLinkToSave = editChannelLinkInput.trim() || DEFAULT_CHANNEL_LINK;
    const adminUserToSave =
      editAdminUserInput.trim().replace("@", "") || DEFAULT_ADMIN_USERNAME;
    await setDoc(
      doc(db, "settings", "global"),
      {
        channelLink: channelLinkToSave,
        adminUsername: adminUserToSave,
      },
      { merge: true }
    );
    setEditChannelLinkInput(channelLinkToSave);
    setEditAdminUserInput(adminUserToSave);
    alert("Settings များကို သိမ်းဆည်းပြီးပါပြီ!");
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditIsPremium(u.isPremium);
    setEditIsActive(u.isActive);
    setEditExpireTimestamp(
      typeof u.expireAt === "number" && !isNaN(u.expireAt) ? u.expireAt : Date.now()
    );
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
      (u) =>
        !adminIds.includes(u.tgId) &&
        (u.lastActiveAt || u.expireAt || 0) < cutoff &&
        (u.expireAt || 0) < cutoff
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

  // Dynamic Filter Categories with Counts
  const countryNames = Array.from(new Set(servers.map((s) => s.country)));
  const serverCategoryTabs = [
    { id: "all", label: `ALL (${servers.length})` },
    {
      id: "outline",
      label: `OUTLINE (${servers.filter((s) => s.category === "outline").length})`,
    },
    {
      id: "v2ray",
      label: `V2RAY (${servers.filter((s) => s.category === "v2ray").length})`,
    },
    {
      id: "trial",
      label: `TRIAL (${servers.filter((s) => s.tier === "trial").length})`,
    },
    {
      id: "premium",
      label: `VIP (${servers.filter((s) => s.tier === "premium").length})`,
    },
    {
      id: "bot",
      label: `🤖 BOT (${servers.filter((s) => s.addedBy === "bot").length})`,
    },
    {
      id: "github",
      label: `GITHUB (${servers.filter((s) => s.addedBy === "github").length})`,
    },
    ...countryNames.map((c) => ({
      id: c,
      label: `${c} (${servers.filter((s) => s.country === c).length})`,
    })),
  ];

  const adminFilteredServers = servers.filter((s) => {
    if (adminServerSearch.trim()) {
      const q = adminServerSearch.toLowerCase();
      if (!`${s.name} ${s.country} ${s.key}`.toLowerCase().includes(q)) return false;
    }
    if (adminServerFilter === "all") return true;
    if (adminServerFilter === "bot") return s.addedBy === "bot";
    if (adminServerFilter === "github") return s.addedBy === "github";
    if (adminServerFilter === "premium" || adminServerFilter === "trial")
      return s.tier === adminServerFilter;
    if (adminServerFilter === "outline" || adminServerFilter === "v2ray")
      return s.category === adminServerFilter;
    return s.country === adminServerFilter;
  });

  const vipCount = allUsers.filter((u) => u.isPremium).length;
  const trialCount = allUsers.filter((u) => !u.isPremium).length;
  const onlineCount = allUsers.filter((u) => formatLastSeen(u.lastActiveAt).online).length;

  const filteredAdminUsers = allUsers.filter((u) => {
    const match =
      u.name.toLowerCase().includes(userSearch.toLowerCase()) || u.tgId.includes(userSearch);
    if (!match) return false;
    if (adminUserCategory === "vip") return u.isPremium;
    if (adminUserCategory === "trial") return !u.isPremium;
    if (adminUserCategory === "online") return formatLastSeen(u.lastActiveAt).online;
    return true;
  });

  return (
    <div className="px-5 mt-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-cyan-400">Admin Control Panel</h2>
        <div className="flex items-center gap-2">
          <span className="text-[11px] bg-[#151e32] border border-slate-800 px-2.5 py-1 rounded-full text-slate-300">
            {servers.length} Servers • {allUsers.length} Users
          </span>
          {onLogout && (
            <button
              onClick={onLogout}
              className="px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-400 text-[11px] font-bold flex items-center gap-1"
            >
              <LogOut className="w-3 h-3" />
              <span>Logout</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { id: "servers", label: `Servers (${servers.length})` },
          { id: "users", label: `Users (${allUsers.length})` },
          { id: "packages", label: "Packages" },
          { id: "broadcast", label: "Bot Msg" },
          { id: "settings", label: "GitHub, Channel & Links" },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setAdminSection(item.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 ${
              adminSection === item.id
                ? "bg-[#2aa8ff] text-slate-950"
                : "bg-[#151e32] text-slate-400 border border-slate-800"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 1. SERVERS */}
      {adminSection === "servers" && (
        <div className="space-y-3">
          {/* Admin Live Subscription URL Card */}
          <div className="bg-[#151e32] p-3.5 rounded-2xl border border-cyan-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                <Rss className="w-3.5 h-3.5 text-cyan-400" />
                <span>Admin Live Subscription URL (All Servers)</span>
              </span>
              <span className="text-[10px] text-slate-400">V2Ray Import</span>
            </div>
            <div className="bg-[#0b1120] p-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
              <code className="text-[11px] text-slate-300 font-mono truncate">
                {adminLiveSubUrl}
              </code>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyLiveSub("sub")}
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold flex items-center gap-1"
                >
                  {copiedSubType === "sub" ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedSubType === "sub" ? "Copied" : "Sub URL"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyLiveSub("raw")}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1"
                >
                  {copiedSubType === "raw" ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedSubType === "raw" ? "Copied" : "Raw"}</span>
                </button>
              </div>
            </div>
          </div>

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

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={cleaningDeadServers}
              onClick={handleCleanupDeadServers}
              className="py-2 px-2.5 rounded-xl bg-[#151e32] border border-amber-500/30 text-amber-300 font-semibold text-[11px] flex items-center justify-center gap-1.5"
            >
              {cleaningDeadServers ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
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
              {serverCategoryTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setAdminServerFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 uppercase ${
                    adminServerFilter === tab.id
                      ? "bg-[#2aa8ff] text-slate-950"
                      : "bg-[#0b1120] text-slate-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {adminFilteredServers.map((srv) => (
              <div
                key={srv.id}
                className="bg-[#151e32] p-3 rounded-2xl border border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-bold text-white truncate">
                      {srv.flag} {srv.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleQuickToggleTier(srv)}
                      title="နှိပ်ပြီး VIP / TRIAL ပြောင်းရန်"
                      className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase cursor-pointer ${
                        srv.tier === "premium"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                      }`}
                    >
                      {srv.tier === "premium" ? "VIP ⇄" : "TRIAL ⇄"}
                    </button>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 uppercase font-semibold">
                      {srv.category}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-semibold">{srv.ping}ms</span>
                    {srv.addedBy === "bot" && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold">
                        <Bot className="w-2.5 h-2.5" />
                        BOT
                      </span>
                    )}
                    {srv.addedBy === "github" && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                        <GitBranch className="w-2.5 h-2.5" />
                        GITHUB
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 font-mono truncate mt-1">{srv.key}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => startEditServer(srv)}
                    className="p-2 rounded-xl bg-slate-800/80 text-cyan-400 hover:bg-cyan-500 hover:text-slate-950 transition"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() =>
                      confirm(`"${srv.name}" ကို ဖျက်မည်လား?`) &&
                      deleteDoc(doc(db, "servers", srv.id))
                    }
                    className="p-2 rounded-xl bg-slate-800/80 text-rose-400 hover:bg-rose-500 hover:text-white transition"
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
              {[30, 60].map((d) => (
                <button
                  key={d}
                  disabled={cleaningUsers}
                  onClick={() => handleCleanupInactiveUsers(d)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-bold"
                >
                  &gt;{d}d
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3">
            <div className="grid grid-cols-4 gap-1 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
              {[
                {
                  id: "all",
                  label: `All (${allUsers.length})`,
                  activeCls: "bg-cyan-500 text-slate-950",
                },
                {
                  id: "online",
                  label: `Online (${onlineCount})`,
                  activeCls: "bg-emerald-400 text-slate-950",
                },
                {
                  id: "vip",
                  label: `VIP (${vipCount})`,
                  activeCls: "bg-amber-400 text-slate-950",
                },
                {
                  id: "trial",
                  label: `Trial (${trialCount})`,
                  activeCls: "bg-sky-400 text-slate-950",
                },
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
                  <div
                    key={u.tgId}
                    className="bg-[#0b1120] p-3 rounded-xl border border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold">{u.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                            status.online
                              ? "bg-emerald-500/20 text-emerald-400"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              status.online ? "bg-emerald-400" : "bg-slate-500"
                            }`}
                          />
                          {status.label}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            u.isPremium
                              ? "bg-amber-500/20 text-amber-400"
                              : "bg-sky-500/20 text-sky-400"
                          }`}
                        >
                          {u.isPremium ? "VIP" : "TRIAL"}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1">ID: {u.tgId}</p>
                      <p className={`text-[10px] ${uExpired ? "text-rose-400" : "text-emerald-400"}`}>
                        Exp: {new Date(u.expireAt || Date.now()).toLocaleDateString("en-GB")}{" "}
                        {uExpired && "(Expired)"}
                      </p>
                    </div>
                    <button
                      onClick={() => openEditUserModal(u)}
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
      {adminSection === "packages" && (
        <div className="space-y-4">
          <form
            onSubmit={handleSavePackage}
            className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3"
          >
            <h3 className="font-bold text-sm">
              {editingPkg ? "Package ပြင်ဆင်ရန်" : "Package အသစ်ထည့်ရန်"}
            </h3>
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
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
            >
              Save Package
            </button>
          </form>
          <div className="space-y-2">
            {packages.map((p) => (
              <div
                key={p.id}
                className="bg-[#151e32] p-3 rounded-xl border border-slate-800 flex items-center justify-between"
              >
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
                    onClick={() => deleteDoc(doc(db, "packages", p.id))}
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

      {/* 4. BOT MESSAGE (With Photo Upload / URL Support) */}
      {adminSection === "broadcast" && (
        <form
          onSubmit={handleSendBroadcast}
          className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3"
        >
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Send className="w-4 h-4 text-cyan-400" />
            <span>Bot မှ User များထံ Message & ပုံ ပို့ရန်</span>
          </h3>
          <input
            type="text"
            value={msgTarget}
            onChange={(e) => setMsgTarget(e.target.value)}
            placeholder="ALL သို့မဟုတ် User ID (ဥပမာ 8856358014)"
            className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
            required
          />
          <textarea
            rows={3}
            value={msgBody}
            onChange={(e) => setMsgBody(e.target.value)}
            placeholder="ပေးပို့လိုသော စာသား ရေးပါ..."
            className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
          />

          <div className="bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                <span>ပုံထည့်ပို့ရန် (Optional)</span>
              </span>
              <label className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 text-[11px] font-bold cursor-pointer">
                <span>📁 ပုံရွေးမည်</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleSelectBroadcastImage}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={msgImageUrl.startsWith("data:") ? "Uploaded Image Attached" : msgImageUrl}
              onChange={(e) => setMsgImageUrl(e.target.value)}
              placeholder="သို့မဟုတ် Image URL (https://...) ထည့်ပါ"
              className="w-full bg-[#151e32] border border-slate-800 rounded-lg p-2 text-[11px] text-white"
            />
            {msgImageUrl && (
              <div className="relative inline-block">
                <img
                  src={msgImageUrl}
                  alt="Preview"
                  className="max-h-28 rounded-lg border border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setMsgImageUrl("")}
                  className="absolute -top-2 -right-2 bg-rose-500 text-white rounded-full p-1"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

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
          <button
            type="submit"
            disabled={sendingMsg}
            className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
          >
            {sendingMsg ? "ပေးပို့နေပါသည်..." : "Message ပေးပို့မည်"}
          </button>
        </form>
      )}

      {/* 5. SETTINGS */}
      {adminSection === "settings" && (
        <div className="space-y-4">
          {/* GitHub Subscription URL Box */}
          <form
            onSubmit={handleSaveGithubRepo}
            className="bg-[#151e32] p-4 rounded-2xl border border-emerald-500/30 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-emerald-300 flex items-center gap-2">
                <GitBranch className="w-4 h-4" />
                <span>GitHub Subscription URL မှ Server ထည့်ရန်</span>
              </h3>
              {githubRepoInput && (
                <a
                  href={githubRepoInput}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-cyan-400 flex items-center gap-1 font-semibold"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">
                GitHub Raw / Subscription URL
              </label>
              <input
                type="url"
                value={githubRepoInput}
                onChange={(e) => setGithubRepoInput(e.target.value)}
                placeholder="https://raw.githubusercontent.com/user/repo/main/sub.txt"
                className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white font-mono"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingGithubRepo}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 border border-emerald-500/40 text-emerald-300 font-bold text-xs"
              >
                {savingGithubRepo ? "Saving..." : "Save URL"}
              </button>
              <button
                type="button"
                disabled={syncingGithubNow}
                onClick={handleSyncGithubNow}
                className="flex-1 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs"
              >
                {syncingGithubNow ? "ထည့်နေသည်..." : "📥 GitHub မှ Server ထည့်မည်"}
              </button>
            </div>
          </form>

          {/* Channel Auto-Grab Settings */}
          <form
            onSubmit={handleSaveScraperSettings}
            className="bg-[#151e32] p-4 rounded-2xl border border-purple-500/30 space-y-3"
          >
            <h3 className="font-bold text-sm text-purple-300 flex items-center gap-2">
              <Bot className="w-4 h-4" />
              <span>Channel မှ Server Auto-Grab (နာရီခြား Edit လုပ်ရန်)</span>
            </h3>
            <div>
              <label className="text-xs text-slate-400 block mb-1">
                Server ယူမည့် Public Channel Link / Username
              </label>
              <input
                type="text"
                value={sourceChannelInput}
                onChange={(e) => setSourceChannelInput(e.target.value)}
                placeholder="@Farah_VPN"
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
            <div className="bg-[#0b1120] border border-slate-800 rounded-xl px-3 py-2 text-[11px] text-cyan-300">
              🕒 နောက်ဆုံး Bot Server ထည့်ပြီး စစ်ဆေးခဲ့သည့်အချိန်:{" "}
              <span className="font-bold text-white">
                {effectiveLastScrape > 0
                  ? new Date(effectiveLastScrape).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })
                  : "မစစ်ဆေးရသေးပါ"}
              </span>
            </div>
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

          {/* Browser Secret Admin Vault Info */}
          <div className="bg-[#151e32] p-4 rounded-2xl border border-cyan-500/30 space-y-2">
            <h3 className="font-bold text-sm text-cyan-300 flex items-center gap-2">
              <Globe className="w-4 h-4" />
              <span>Browser Secret Admin Vault</span>
            </h3>
            <div className="bg-[#0b1120] p-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
              <code className="text-[11px] text-cyan-400 truncate">
                https://{baseHost}/admin/&lt;ADMIN_URL_SECRET&gt;
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`https://${baseHost}/admin/`);
                  alert("Admin Base URL ကို Copy ကူးပြီးပါပြီ။");
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-[10px] font-bold text-white shrink-0"
              >
                Copy Base
              </button>
            </div>
          </div>

          {/* Force-Join Channel & Admin Username */}
          <form
            onSubmit={handleSaveGlobalSettings}
            className="bg-[#151e32] p-4 rounded-2xl border border-slate-800 space-y-3"
          >
            <h3 className="font-bold text-sm flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-cyan-400" />
              <span>Force-Join Channel Link & Admin Username</span>
            </h3>
            <input
              type="url"
              value={editChannelLinkInput}
              onChange={(e) => setEditChannelLinkInput(e.target.value)}
              placeholder="https://t.me/kmmrvpn"
              className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              required
            />
            <input
              type="text"
              value={editAdminUserInput}
              onChange={(e) => setEditAdminUserInput(e.target.value)}
              placeholder="l0l_ll0ll"
              className="w-full bg-[#0b1120] border border-slate-700 rounded-xl p-2.5 text-xs text-white"
              required
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
            >
              Save Settings
            </button>
          </form>

          {/* Admin IDs */}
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
                <div
                  key={id}
                  className="flex items-center justify-between bg-[#0b1120] p-2.5 rounded-xl border border-slate-800"
                >
                  <span className="text-xs font-mono">
                    ID: {id} {id === superAdminId && "(Owner)"}
                  </span>
                  {id !== superAdminId && (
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

      {/* Server Add / Edit Modal */}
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
              <button
                onClick={closeServerModal}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingServer && (
              <div className="grid grid-cols-2 gap-1.5 bg-[#0b1120] p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setServerAddMode("single")}
                  className={`py-1.5 rounded-lg text-xs font-bold ${
                    serverAddMode === "single"
                      ? "bg-[#2aa8ff] text-slate-950"
                      : "text-slate-400"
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
                  <button
                    type="button"
                    onClick={closeServerModal}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(existingDuplicateServer)}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs ${
                      existingDuplicateServer
                        ? "bg-slate-700 text-slate-400"
                        : "bg-[#2aa8ff] text-slate-950"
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
                  <option value="auto">🤖 Auto ခွဲမည် (Country + Outline/V2Ray အလိုက် Trial / VIP)</option>
                  <option value="premium">VIP Server (Premium)</option>
                  <option value="trial">Trial Server (Free)</option>
                </select>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeServerModal}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={bulkAdding}
                    className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
                  >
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
                  {new Date(editExpireTimestamp).toLocaleDateString("en-GB", {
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
    </div>
  );
}
