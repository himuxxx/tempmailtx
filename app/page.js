"use client";
import { useState, useEffect, useCallback, useRef } from "react";

const PROVIDERS = [
  { id: "mail.tm", name: "Mail.tm", desc: "Private JWT · rotating domains" },
  {
    id: "guerrillamail",
    name: "GuerrillaMail",
    desc: "11 alias domains · sharklasers/grr.la",
  },
  { id: "maildrop", name: "Maildrop", desc: "GraphQL · maildrop.cc + altinbox" },
  { id: "temp-mail.io", name: "Temp-Mail.io", desc: "Fresh rotating domains · instant" },
  { id: "inboxes", name: "Inboxes.com", desc: "18 domains · @blondmail/@getnada" },
];

const STORAGE_KEY = "temp_mail_web_account_v1";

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

export default function Home() {
  const [provider, setProvider] = useState("mail.tm");
  const [local, setLocal] = useState("");
  const [account, setAccount] = useState(null);
  const [messages, setMessages] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState("");
  const pollRef = useRef(null);
  const accountRef = useRef(null);

  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const acc = JSON.parse(raw);
        if (acc?.address && acc?.provider) {
          setAccount(acc);
          setProvider(acc.provider);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const remaining = account
    ? Math.max(0, account.ttl - Math.floor((now - account.created_at) / 1000))
    : 0;

  const fetchMessages = useCallback(async (acc) => {
    if (!acc) return;
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: acc }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setMessages(data.messages || []);
    } catch {
      /* silent poll failure */
    }
  }, []);

  useEffect(() => {
    if (!account) return;
    fetchMessages(account);
    pollRef.current = setInterval(() => {
      if (remaining > 0) fetchMessages(account);
    }, 4000);
    return () => clearInterval(pollRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, fetchMessages]);

  const handleCreate = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, local: local.trim() || undefined }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      const acc = data.account;
      setAccount(acc);
      setMessages([]);
      setSelected(null);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(acc));
    } catch (e) {
      setError(e.message || "Failed to create inbox");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenMessage = async (m) => {
    setSelected({ ...m, _loading: true });
    try {
      const res = await fetch("/api/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, id: m.id }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setSelected(data.message);
    } catch (e) {
      setSelected({ ...m, _error: e.message });
    }
  };

  const handleDelete = () => {
    setAccount(null);
    setMessages([]);
    setSelected(null);
    setError("");
    localStorage.removeItem(STORAGE_KEY);
  };

  const copy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    } catch {}
  };

  const fmtTime = (sec) => {
    if (sec <= 0) return "expired";
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const timerClass =
    remaining <= 60 ? "low" : remaining <= 300 ? "mid" : "";

  return (
    <div className="app">
      <header className="header">
        <div className="logo">
          <span className="logo-mark">◆</span>
          <span className="logo-text">
            temp<span className="accent">mail</span>
          </span>
        </div>
        <p className="tagline">
          disposable inboxes · otp &amp; link extraction · 5 providers
        </p>
      </header>

      {!account ? (
        <main>
          <section className="providers">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                className={`provider-card ${provider === p.id ? "active" : ""}`}
                onClick={() => setProvider(p.id)}
              >
                <div className="provider-name">{p.name}</div>
                <div className="provider-desc">{p.desc}</div>
              </button>
            ))}
          </section>

          <section className="create-row">
            <input
              className="input"
              placeholder="optional custom name (part before @)"
              value={local}
              onChange={(e) => setLocal(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !loading && handleCreate()}
              spellCheck={false}
              autoComplete="off"
            />
            <button
              className="btn-primary"
              onClick={handleCreate}
              disabled={loading}
            >
              {loading ? "creating..." : "generate inbox"}
            </button>
          </section>

          {error && <div className="error">{error}</div>}
        </main>
      ) : (
        <main>
          <section className="address-card">
            <div className="address-header">
              <span className="provider-badge">
                {account.provider_name || account.provider}
              </span>
              <span className={`timer ${timerClass}`}>
                {fmtTime(remaining)}
              </span>
            </div>

            <div className="address-line">
              <code className="address">{account.address}</code>
              <button
                className="btn-copy"
                onClick={() => copy(account.address, "addr")}
              >
                {copied === "addr" ? "copied" : "copy"}
              </button>
            </div>

            {account.alt && (
              <div className="alt-line">
                <span className="dim">alt:</span>
                <code>{account.alt}</code>
                <button
                  className="btn-copy"
                  onClick={() => copy(account.alt, "alt")}
                >
                  {copied === "alt" ? "copied" : "copy"}
                </button>
              </div>
            )}

            <div className="address-actions">
              <button
                className="btn-ghost"
                onClick={() => fetchMessages(account)}
              >
                refresh
              </button>
              <button
                className="btn-ghost danger"
                onClick={handleDelete}
              >
                delete inbox
              </button>
            </div>
          </section>

          <section className="messages">
            <div className="messages-header">
              <span>
                inbox · {messages.length} message
                {messages.length !== 1 ? "s" : ""}
              </span>
              <span className="dim">auto-refresh 4s</span>
            </div>

            {messages.length === 0 ? (
              <div className="empty">
                <div className="empty-icon">📭</div>
                <div>waiting for mail...</div>
                <div className="dim small">
                  send something to {account.address}
                </div>
              </div>
            ) : (
              <div className="message-list">
                {messages.map((m) => (
                  <button
                    key={m.id}
                    className={`message-item ${m.seen ? "" : "unread"}`}
                    onClick={() => handleOpenMessage(m)}
                  >
                    <div className="message-top">
                      <span className="message-from">{m.from}</span>
                      <span className="message-date">{m.date}</span>
                    </div>
                    <div className="message-subject">{m.subject}</div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </main>
      )}

      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {selected._loading ? (
              <div className="loading">loading message...</div>
            ) : selected._error ? (
              <div className="error">{selected._error}</div>
            ) : (
              <>
                <div className="modal-header">
                  <div>
                    <div className="modal-subject">{selected.subject}</div>
                    <div className="modal-meta">
                      from <span className="accent">{selected.from}</span> ·{" "}
                      {selected.date}
                    </div>
                  </div>
                  <button
                    className="btn-close"
                    onClick={() => setSelected(null)}
                  >
                    ×
                  </button>
                </div>

                {selected.otps?.length > 0 && (
                  <div className="otp-box">
                    <div className="otp-label">verification code</div>
                    <div className="otp-codes">
                      {selected.otps.map((o, i) => (
                        <button
                          key={i}
                          className="otp-code"
                          onClick={() => copy(o, "otp" + i)}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                    {copied?.startsWith("otp") && (
                      <div className="copied-note">copied</div>
                    )}
                  </div>
                )}

                {selected.links?.length > 0 && (
                  <div className="links-box">
                    <div className="links-label">links</div>
                    {selected.links.slice(0, 10).map((l, i) => (
                      <a
                        key={i}
                        className="link-item"
                        href={l}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {l}
                      </a>
                    ))}
                  </div>
                )}

                <div className="modal-body">
                  {selected.text || stripHtml(selected.html) || "(empty body)"}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
