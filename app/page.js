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
      const msg = e.message || "Failed to create inbox";
      if (fromModal) setModalError(msg);
      else setError(msg);
    } finally {
      setCreating(false);
    }
  };

  const deleteInbox = (pid) => {
    setAccounts((prev) => {
      const next = { ...prev };
      delete next[pid];
      persistStore(next, provider);
      return next;
    });
    setMessages([]);
    setSelectedMsg(null);
    showToast("Inbox deleted", "info");
  };

  const switchProvider = (pid) => {
    if (pid === provider) return;
    setProvider(pid);
    setMessages([]);
    setSelectedMsg(null);
    setError("");
    setFilter("all");
    reqSeq.current++;
  };

  const openMessage = async (m) => {
    setMessages((prev) =>
      prev.map((x) => (x.id === m.id ? { ...x, seen: true } : x))
    );
    setSelectedMsg({ ...m, _loading: true });
    setHtmlTab("text");
    const acc = accounts[provider];
    if (!acc) return;
    try {
      const res = await fetch("/api/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: acc, id: m.id }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      const msg = data.message;
      setSelectedMsg(msg);
      if (!msg.text && msg.html) setHtmlTab("html");
    } catch (e) {
      setSelectedMsg({ ...m, _error: e.message || "Failed to load message" });
    }
  };

  const copy = async (text, key, label = "Copied") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    showToast(label, "success");
    setTimeout(() => {
      setCopiedKey((k) => (k === key ? "" : k));
    }, 1500);
  };

  const handleRefresh = async () => {
    const acc = accounts[provider];
    if (!acc || refreshing) return;
    setRefreshing(true);
    await fetchMessages(acc);
    setRefreshing(false);
  };

  const unreadCount = useMemo(
    () => messages.filter((m) => !m.seen).length,
    [messages]
  );

  const visibleMessages = useMemo(
    () => (filter === "unread" ? messages.filter((m) => !m.seen) : messages),
    [messages, filter]
  );

  const timerClass = remaining <= 60 ? "low" : remaining <= 300 ? "mid" : "";

  if (!hydrated) {
    return (
      <div className="app">
        <div className="boot">
          <span className="boot-dot" />
          loading workspace...
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand" onClick={() => setSelectedMsg(null)}>
          <span className="brand-mark">◆</span>
          <span className="brand-name">
            temp<span className="accent">mail</span>
          </span>
          <span className="brand-tag">4 providers · otp &amp; links</span>
        </div>

        <div className="nav-right">
          <div className="provider-pills" role="tablist" aria-label="Providers">
            {PROVIDERS.map((p) => {
              const live = isActive(accounts[p.id], now);
              return (
                <button
                  key={p.id}
                  className={`pill ${provider === p.id ? "active" : ""}`}
                  onClick={() => switchProvider(p.id)}
                  title={p.name}
                >
                  {live && <span className="pill-dot" />}
                  {p.short}
                </button>
              );
            })}
          </div>
          <button
            className="btn-new"
            onClick={() => {
              setModalError("");
              setCreateModal({ provider, local: "" });
            }}
          >
            + new inbox
          </button>
        </div>
      </header>

      {!currentActive ? (
        <main className="main">
          {currentAccount && !currentActive && (
            <div className="notice notice-warn">
              Previous {providerMeta.name} address expired. Generate a fresh one below.
            </div>
          )}

          <section className="hero">
            <div className="hero-eyebrow">
              <span className="live-dot" /> {providerMeta.name} ·{" "}
              {providerMeta.ttlLabel}
            </div>
            <h1 className="hero-title">
              Disposable inbox, <span className="accent">zero friction.</span>
            </h1>
            <p className="hero-sub">
              Pick a provider, generate an address, and watch OTP codes &amp;
              action links get extracted automatically.
            </p>
          </section>

          <section className="provider-grid">
            {PROVIDERS.map((p) => {
              const live = isActive(accounts[p.id], now);
              const selected = provider === p.id;
              return (
                <button
                  key={p.id}
                  className={`provider-card ${selected ? "selected" : ""}`}
                  onClick={() => switchProvider(p.id)}
                >
                  <div className="provider-card-top">
                    <span className="provider-card-name">{p.name}</span>
                    {live && <span className="badge-live">live</span>}
                  </div>
                  <div className="provider-card-desc">{p.desc}</div>
                  <div className="provider-card-foot">
                    <span>ttl {p.ttlLabel}</span>
                    {selected && (
                      <span className="provider-card-check">selected</span>
                    )}
                  </div>
                </button>
              );
            })}
          </section>

          <section className="create-panel">
            <div className="create-panel-head">
              <div className="create-panel-title">
                Generate {providerMeta.name} inbox
              </div>
              <div className="create-panel-sub">
                optional custom name (part before @) — leave empty for random
              </div>
            </div>

            <div className="create-row">
              <div className="input-wrap">
                <span className="input-prefix">@</span>
                <input
                  className="input"
                  placeholder="random"
                  value={localName}
                  onChange={(e) => setLocalName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !creating) {
                      createInbox(provider, localName);
                    }
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  disabled={creating}
                />
              </div>
              <button
                className="btn-primary"
                onClick={() => createInbox(provider, localName)}
                disabled={creating}
              >
                {creating ? "generating..." : "generate inbox"}
              </button>
            </div>

            {error && <div className="alert">{error}</div>}
          </section>

          <section className="feature-row">
            <div className="feature-chip">⚡ instant address</div>
            <div className="feature-chip">🔐 otp auto-extract</div>
            <div className="feature-chip">🔗 action link rank</div>
            <div className="feature-chip">🔄 4s auto-refresh</div>
          </section>
        </main>
      ) : (
        <main className="main">
          <section className="address-card">
            <div className="address-top">
              <div className="address-badges">
                <span className="provider-badge">
                  {currentAccount.provider_name || providerMeta.name}
                </span>
                <span className="live-badge">
                  <span className="live-dot" /> live
                </span>
              </div>
              <div className={`timer ${timerClass}`}>
                <span className="timer-label">expires in</span>
                {fmtTimer(remaining)}
              </div>
            </div>

            <div className="address-row">
              <code className="address">{currentAccount.address}</code>
              <button
                className="btn-copy"
                onClick={() =>
                  copy(currentAccount.address, "addr", "Address copied")
                }
              >
                {copiedKey === "addr" ? "copied ✓" : "copy"}
              </button>
            </div>

            {currentAccount.alt && (
              <div className="alt-row">
                <span className="alt-label">alt address</span>
                <code className="alt-code">{currentAccount.alt}</code>
                <button
                  className="btn-copy small"
                  onClick={() =>
                    copy(currentAccount.alt, "alt", "Alt address copied")
                  }
                >
                  {copiedKey === "alt" ? "copied ✓" : "copy"}
                </button>
              </div>
            )}

            <div className="timer-track" aria-hidden="true">
              <div
                className={`timer-fill ${timerClass}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="address-actions">
              <button
                className="btn-ghost"
                onClick={() => {
                  setModalError("");
                  setCreateModal({ provider, local: "" });
                }}
              >
                + new address
              </button>
              <button
                className="btn-ghost"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                {refreshing ? "refreshing..." : "refresh"}
              </button>
              <button
                className="btn-ghost danger"
                onClick={() => deleteInbox(provider)}
              >
                delete inbox
              </button>
            </div>
          </section>

          <section className="inbox-section">
            <div className="inbox-head">
              <div className="inbox-head-left">
                <span className="inbox-title">inbox</span>
                <span className="count-badge">{messages.length}</span>
                {unreadCount > 0 && (
                  <span className="unread-badge">{unreadCount} new</span>
                )}
              </div>
              <div className="inbox-head-right">
                <div className="filter-tabs">
                  <button
                    className={`filter-tab ${filter === "all" ? "active" : ""}`}
                    onClick={() => setFilter("all")}
                  >
                    all
                  </button>
                  <button
                    className={`filter-tab ${filter === "unread" ? "active" : ""}`}
                    onClick={() => setFilter("unread")}
                  >
                    unread {unreadCount > 0 ? `(${unreadCount})` : ""}
                  </button>
                </div>
                <span className="refresh-note">
                  <span className="pulse-dot" /> auto 4s
                </span>
              </div>
            </div>

            {listLoading ? (
              <div className="empty-box">
                <div className="spinner" />
                <div className="dim">fetching messages...</div>
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="empty-box">
                <div className="empty-icon">📭</div>
                <div className="empty-title">
                  {filter === "unread"
                    ? "No unread messages"
                    : "Waiting for incoming mail..."}
                </div>
                <div className="empty-sub">
                  {filter === "unread" ? (
                    "Switch to All to see read messages."
                  ) : (
                    <>
                      Send email to{" "}
                      <code className="inline-code">
                        {currentAccount.address}
                      </code>{" "}
                      — codes &amp; links appear automatically.
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="message-list">
                {visibleMessages.map((m) => {
                  const isWelcome = /welcome to guerrilla mail/i.test(
                    m.subject || ""
                  );
                  return (
                    <button
                      key={m.id}
                      className={`message-card ${m.seen ? "" : "unread"} ${
                        isWelcome ? "welcome" : ""
                      }`}
                      onClick={() => openMessage(m)}
                    >
                      <div className="msg-avatar">
                        {(m.from || "?").trim().charAt(0).toUpperCase() || "?"}
                      </div>
                      <div className="msg-main">
                        <div className="msg-top">
                          <span className="msg-from">{m.from || "unknown"}</span>
                          {isWelcome && <span className="msg-tag">system</span>}
                          <span className="msg-date">{m.date || ""}</span>
                        </div>
                        <div className="msg-subject">
                          {m.subject || "(no subject)"}
                        </div>
                      </div>
                      {!m.seen && <span className="msg-unread-dot" />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      )}

      <footer className="footer">
        tempmail web · stateless · accounts stay in your browser
      </footer>

      {createModal && (
        <div
          className="modal-backdrop"
          onClick={() => !creating && setCreateModal(null)}
        >
          <div
            className="modal modal-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <div className="modal-eyebrow">new inbox</div>
                <div className="modal-title">Generate a fresh address</div>
              </div>
              <button
                className="btn-close"
                onClick={() => !creating && setCreateModal(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="modal-provider-grid">
              {PROVIDERS.map((p) => {
                const sel = createModal.provider === p.id;
                const live = isActive(accounts[p.id], now);
                return (
                  <button
                    key={p.id}
                    className={`modal-provider ${sel ? "selected" : ""}`}
                    onClick={() =>
                      setCreateModal((s) => ({ ...s, provider: p.id }))
                    }
                    disabled={creating}
                  >
                    <div className="modal-provider-name">
                      {p.name} {live && <span className="mini-live">live</span>}
                    </div>
                    <div className="modal-provider-desc">{p.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="modal-field">
              <label className="field-label" htmlFor="modal-local">
                custom name <span className="dim">(optional — part before @)</span>
              </label>
              <input
                id="modal-local"
                className="input"
                placeholder="leave empty for random"
                value={createModal.local}
                onChange={(e) =>
                  setCreateModal((s) => ({ ...s, local: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !creating) {
                    createInbox(createModal.provider, createModal.local, {
                      fromModal: true,
                    });
                  }
                }}
                spellCheck={false}
                autoComplete="off"
                disabled={creating}
                autoFocus
              />
            </div>

            {isActive(accounts[createModal.provider], now) && (
              <div className="modal-note">
                This replaces your current {providerName(createModal.provider)}{" "}
                address.
              </div>
            )}

            {modalError && <div className="alert">{modalError}</div>}

            <div className="modal-actions">
              <button
                className="btn-ghost"
                onClick={() => setCreateModal(null)}
                disabled={creating}
              >
                cancel
              </button>
              <button
                className="btn-primary"
                onClick={() =>
                  createInbox(createModal.provider, createModal.local, {
                    fromModal: true,
                  })
                }
                disabled={creating}
              >
                {creating
                  ? "generating..."
                  : createModal.local.trim()
                  ? `create "${createModal.local.trim()}"`
                  : "generate random inbox"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedMsg && (
        <div className="modal-backdrop" onClick={() => setSelectedMsg(null)}>
          <div
            className="modal modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedMsg._loading ? (
              <div className="modal-loading">
                <div className="spinner" />
                <div className="dim">loading message...</div>
              </div>
            ) : selectedMsg._error ? (
              <>
                <div className="modal-head">
                  <div className="modal-title">Could not open message</div>
                  <button
                    className="btn-close"
                    onClick={() => setSelectedMsg(null)}
                  >
                    ×
                  </button>
                </div>
                <div className="alert">{selectedMsg._error}</div>
              </>
            ) : (
              <>
                <div className="modal-head">
                  <div className="modal-head-main">
                    <div className="modal-subject">
                      {selectedMsg.subject || "(no subject)"}
                    </div>
                    <div className="modal-meta">
                      from <span className="accent">{selectedMsg.from || "?"}</span>
                      {selectedMsg.date ? (
                        <span className="dim"> · {selectedMsg.date}</span>
                      ) : null}
                    </div>
                  </div>
                  <button
                    className="btn-close"
                    onClick={() => setSelectedMsg(null)}
                    aria-label="Close"
                  >
                    ×
                  </button>
                </div>

                {selectedMsg.otps?.length > 0 && (
                  <div className="otp-panel">
                    <div className="otp-panel-head">
                      <span className="otp-panel-label">verification code</span>
                      <span className="otp-panel-hint">click to copy</span>
                    </div>
                    <div className="otp-codes">
                      {selectedMsg.otps.map((o, i) => {
                        const key = `otp-${i}`;
                        return (
                          <button
                            key={key}
                            className={`otp-chip ${
                              copiedKey === key ? "copied" : ""
                            }`}
                            onClick={() => copy(o, key, "OTP copied")}
                          >
                            <span>{o}</span>
                            <span className="otp-chip-icon">
                              {copiedKey === key ? "✓" : "copy"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedMsg.links?.length > 0 && (
                  <div className="links-panel">
                    <div className="links-panel-label">action links</div>
                    <div className="links-list">
                      {selectedMsg.links.slice(0, 12).map((l, i) => {
                        let host = "";
                        try {
                          host = new URL(l).hostname;
                        } catch {}
                        return (
                          <a
                            key={i}
                            className="link-row"
                            href={l}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span className="link-host">{host || "link"}</span>
                            <span className="link-url">{l}</span>
                            <span className="link-arrow">↗</span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="message-body-head">
                  <div className="body-tabs">
                    <button
                      className={`body-tab ${
                        htmlTab === "text" ? "active" : ""
                      }`}
                      onClick={() => setHtmlTab("text")}
                    >
                      text
                    </button>
                    {selectedMsg.html ? (
                      <button
                        className={`body-tab ${
                          htmlTab === "html" ? "active" : ""
                        }`}
                        onClick={() => setHtmlTab("html")}
                      >
                        html
                      </button>
                    ) : null}
                  </div>
                  <button
                    className="btn-copy small"
                    onClick={() =>
                      copy(
                        selectedMsg.text ||
                          stripHtml(selectedMsg.html) ||
                          "",
                        "body",
                        "Body copied"
                      )
                    }
                  >
                    {copiedKey === "body" ? "copied ✓" : "copy body"}
                  </button>
                </div>

                {htmlTab === "html" && selectedMsg.html ? (
                  <iframe
                    className="html-frame"
                    title="email html preview"
                    sandbox=""
                    srcDoc={selectedMsg.html}
                  />
                ) : (
                  <pre className="message-text">
                    {selectedMsg.text ||
                      stripHtml(selectedMsg.html) ||
                      "(empty body)"}
                  </pre>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.tone}`}>
          <span className="toast-mark">◆</span>
          {toast.text}
        </div>
      )}
    </div>
  );
}
