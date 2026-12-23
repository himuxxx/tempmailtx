"use client";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";

const PROVIDERS = [
  {
    id: "guerrillamail",
    name: "GuerrillaMail",
    short: "Guerrilla",
    desc: "11 alias domains · sharklasers / grr.la",
    ttlLabel: "60m",
  },
  {
    id: "maildrop",
    name: "Maildrop",
    short: "Maildrop",
    desc: "GraphQL · maildrop.cc + altinbox",
    ttlLabel: "60m",
  },
  {
    id: "temp-mail.io",
    name: "Temp-Mail.io",
    short: "Temp-Mail",
    desc: "Fresh rotating domains · instant",
    ttlLabel: "60m",
  },
  {
    id: "inboxes",
    name: "Inboxes.com",
    short: "Inboxes",
    desc: "18 domains · @blondmail / @getnada",
    ttlLabel: "60m",
  },
];

const STORAGE_KEY = "temp_mail_web_accounts_v2";
const LEGACY_KEY = "temp_mail_web_account_v1";
const DEFAULT_PROVIDER = "guerrillamail";

function providerName(id) {
  return PROVIDERS.find((p) => p.id === id)?.name || id;
}

function remainingSec(acc, now) {
  if (!acc) return 0;
  const ttl = Number(acc.ttl) || 3600;
  return Math.max(0, ttl - Math.floor((now - Number(acc.created_at || 0)) / 1000));
}

function isActive(acc, now) {
  return !!acc && remainingSec(acc, now) > 0;
}

function fmtTimer(sec) {
  if (sec <= 0) return "00:00";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<(head|script|style|title)\b[^>]*>.*?<\/\1>/gis, "")
    .replace(/<!--.*?-->/gs, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .trim();
}

function loadStore() {
  if (typeof window === "undefined") {
    return { accounts: {}, selected: DEFAULT_PROVIDER };
  }
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const accounts = {};
      const src = parsed?.accounts || {};
      for (const p of PROVIDERS) {
        const acc = src[p.id];
        if (acc?.address && isActive(acc, Date.now())) {
          accounts[p.id] = acc;
        }
      }
      const selected = PROVIDERS.some((p) => p.id === parsed?.selected)
        ? parsed.selected
        : DEFAULT_PROVIDER;
      return { accounts, selected };
    }
    const rawV1 = localStorage.getItem(LEGACY_KEY);
    if (rawV1) {
      const acc = JSON.parse(rawV1);
      if (
        acc?.address &&
        acc?.provider &&
        PROVIDERS.some((p) => p.id === acc.provider) &&
        isActive(acc, Date.now())
      ) {
        return { accounts: { [acc.provider]: acc }, selected: acc.provider };
      }
    }
  } catch {}
  return { accounts: {}, selected: DEFAULT_PROVIDER };
}

function persistStore(accounts, selected) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ accounts, selected }));
    localStorage.removeItem(LEGACY_KEY);
  } catch {}
}

export default function Home() {
  const [hydrated, setHydrated] = useState(false);
  const [accounts, setAccounts] = useState({});
  const [provider, setProvider] = useState(DEFAULT_PROVIDER);
  const [messages, setMessages] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [localName, setLocalName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [listLoading, setListLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMsg, setSelectedMsg] = useState(null);
  const [htmlTab, setHtmlTab] = useState("text");
  const [filter, setFilter] = useState("all");
  const [createModal, setCreateModal] = useState(null);
  const [modalError, setModalError] = useState("");
  const [toast, setToast] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");
  const reqSeq = useRef(0);
  const toastTimer = useRef(null);

  const showToast = useCallback((text, tone = "success") => {
    setToast({ text, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    const { accounts: accs, selected } = loadStore();
    setAccounts(accs);
    setProvider(selected);
    setHydrated(true);
    persistStore(accs, selected);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setSelectedMsg(null);
        setCreateModal(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const providerMeta = useMemo(
    () => PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0],
    [provider]
  );

  const currentAccount = accounts[provider] || null;
  const currentActive = hydrated && isActive(currentAccount, now);
  const remaining = currentActive ? remainingSec(currentAccount, now) : 0;
  const ttlTotal = Number(currentAccount?.ttl) || 3600;
  const progressPct = currentActive
    ? Math.max(0, Math.min(100, (remaining / ttlTotal) * 100))
    : 0;

  const fetchMessages = useCallback(async (acc, { silent = false } = {}) => {
    if (!acc) return;
    const seq = ++reqSeq.current;
    if (!silent) setListLoading(true);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: acc }),
      });
      const data = await res.json();
      if (seq !== reqSeq.current) return;
      if (data.error) {
        if (!silent) setError(data.error);
        return;
      }
      setMessages(data.messages || []);
      setError("");
    } catch {
      if (seq === reqSeq.current && !silent) {
        setError("Failed to fetch messages");
      }
    } finally {
      if (seq === reqSeq.current && !silent) setListLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const acc = accounts[provider];
    if (!acc || !isActive(acc, Date.now())) {
      setMessages([]);
      return;
    }
    setMessages([]);
    fetchMessages(acc);
    const iv = setInterval(() => {
      if (isActive(acc, Date.now())) fetchMessages(acc, { silent: true });
    }, 4000);
    return () => clearInterval(iv);
  }, [hydrated, provider, accounts, fetchMessages]);

  const createInbox = async (pid, customLocal, { fromModal = false } = {}) => {
    setCreating(true);
    if (fromModal) setModalError("");
    else setError("");
    try {
      const res = await fetch("/api/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: pid,
          local: customLocal?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      const acc = data.account;
      setAccounts((prev) => {
        const next = { ...prev, [pid]: acc };
        persistStore(next, pid);
        return next;
      });
      setProvider(pid);
      setLocalName("");
      setFilter("all");
      if (fromModal) setCreateModal(null);
      showToast(`${providerName(pid)} inbox ready`, "success");
    } catch (e) {
      const
