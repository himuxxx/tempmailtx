// lib/providers.js — 4 providers, normalized account/message contract
import { req, rand, sanitize } from "./http";
import { simpleParser } from "mailparser";

// ---- GuerrillaMail ----
async function gmCreate(local) {
  const base = "https://api.guerrillamail.com/ajax.php";
  let r = await req(`${base}?f=get_email_address`);
  let sid = r.sid_token;
  let email = r.email_addr;
  const s = sanitize(local);
  if (s) {
    r = await req(
      `${base}?f=set_email_user&email_user=${encodeURIComponent(
        s
      )}&sid_token=${encodeURIComponent(sid)}`
    );
    sid = r.sid_token || sid;
    email = r.email_addr || email;
  }
  return { provider: "guerrillamail", address: email, token: sid };
}

async function gmList(acc) {
  const r = await req(
    `https://api.guerrillamail.com/ajax.php?f=get_email_list&offset=0&sid_token=${encodeURIComponent(
      acc.token
    )}`
  );
  return (r.list || []).map((m) => ({
    id: m.mail_id,
    from: m.mail_from || "?",
    subject: m.mail_subject || "(no subject)",
    date: m.mail_date || "",
    seen: !!parseInt(m.mail_read || "0", 10),
  }));
}

async function gmFull(acc, id) {
  const r = await req(
    `https://api.guerrillamail.com/ajax.php?f=fetch_email&email_id=${encodeURIComponent(
      id
    )}&sid_token=${encodeURIComponent(acc.token)}`
  );
  const body = r.mail_body || "";
  const isHtml =
    (r.content_type || "").toLowerCase().includes("html") ||
    /<(html|body|div|p|table)\b/i.test(body);
  return {
    id: r.mail_id || id,
    from: r.mail_from || "?",
    subject: r.mail_subject || "(no subject)",
    date: r.mail_date || "",
    text: isHtml ? "" : body,
    html: isHtml ? body : "",
  };
}

// ---- Maildrop ----
async function maildropCreate(local) {
  const localPart = sanitize(local) || rand();
  let alt = null;
  try {
    const r = await req("https://api.maildrop.cc/graphql", {
      method: "POST",
      body: {
        query:
          'query($m: String!) { ping(message: "ok") altinbox(mailbox: $m) }',
        variables: { m: localPart },
      },
    });
    alt = r?.data?.altinbox || null;
  } catch {}
  return {
    provider: "maildrop",
    address: `${localPart}@maildrop.cc`,
    alt: alt ? `${alt}@maildrop.cc` : null,
  };
}

async function maildropList(acc) {
  const mailbox = acc.address.split("@")[0];
  const r = await req("https://api.maildrop.cc/graphql", {
    method: "POST",
    body: {
      query:
        "query($m: String!) { inbox(mailbox: $m) { id headerfrom subject date } }",
      variables: { m: mailbox },
    },
  });
  if (r.errors) throw new Error(r.errors[0].message);
  return (r.data?.inbox || []).map((m) => ({
    id: m.id,
    from: m.headerfrom || "?",
    subject: m.subject || "(no subject)",
    date: m.date || "",
    seen: false,
  }));
}

async function maildropFull(acc, id) {
  const mailbox = acc.address.split("@")[0];
  const r = await req("https://api.maildrop.cc/graphql", {
    method: "POST",
    body: {
      query:
        "query($m: String!, $id: String!) { message(mailbox: $m, id: $id) { id headerfrom subject date data html } }",
      variables: { m: mailbox, id: String(id) },
    },
  });
  if (r.errors) throw new Error(r.errors[0].message);
  const m = r.data?.message;
  if (!m) throw new Error("maildrop: message not found");
  let text = "";
  let html = (m.html || "").trim();
  if (m.data) {
    try {
      const parsed = await simpleParser(m.data);
      text = parsed.text || "";
      if (!html && parsed.html) html = parsed.html;
    } catch {}
  }
  return {
    id: m.id || id,
    from: m.headerfrom || "?",
    subject: m.subject || "(no subject)",
    date: m.date || "",
    text,
    html,
  };
}

// ---- Temp-Mail.io ----
async function tmioCreate(local) {
  const base = "https://api.internal.temp-mail.io/api/v3";
  const doms = await req(`${base}/domains`);
  const domains = (doms.domains || []).map((d) => d.name).filter(Boolean);
  if (!domains.length) throw new Error("temp-mail.io: no domains");
  const name = sanitize(local) || rand();
  const dom = domains[Math.floor(Math.random() * domains.length)];
  const r = await req(`${base}/email/new`, {
    method: "POST",
    body: { name, domain: dom },
  });
  if (!r.email) throw new Error("temp-mail.io: create failed");
  return { provider: "temp-mail.io", address: r.email, token: r.token };
}

async function tmioList(acc) {
  const r = await req(
    `https://api.internal.temp-mail.io/api/v3/email/${encodeURIComponent(
      acc.address
    )}/messages`
  );
  const list = Array.isArray(r) ? r : [];
  return list.map((m) => ({
    id: m.id,
    from: m.from || "?",
    subject: m.subject || "(no subject)",
    date: m.created_at || "",
    seen: false,
  }));
}

async function tmioFull(acc, id) {
  const r = await req(
    `https://api.internal.temp-mail.io/api/v3/email/${encodeURIComponent(
      acc.address
    )}/messages`
  );
  const list = Array.isArray(r) ? r : [];
  const m = list.find((x) => String(x.id) === String(id));
  if (!m) throw new Error("temp-mail.io: message not found");
  return {
    id: m.id,
    from: m.from || "?",
    subject: m.subject || "(no subject)",
    date: m.created_at || "",
    text: m.body_text || "",
    html: m.body_html || "",
  };
}

// ---- Inboxes.com ----
async function inboxesCreate(local) {
  const r = await req("https://inboxes.com/api/v2/domain");
  const domains = (r.domains || []).map((d) => d.qdn).filter(Boolean);
  if (!domains.length) throw new Error("inboxes: no domains");
  const addr = `${sanitize(local) || rand()}@${
    domains[Math.floor(Math.random() * domains.length)]
  }`;
  return { provider: "inboxes", address: addr };
}

async function inboxesList(acc) {
  const r = await req(
    `https://inboxes.com/api/v2/inbox/${encodeURIComponent(acc.address)}`
  );
  return (r.msgs || []).map((m) => ({
    id: m.uid || m.id,
    from: m.f || "?",
    subject: m.s || "(no subject)",
    date: m.cr || "",
    seen: !!m.ru,
  }));
}

async function inboxesFull(acc, id) {
  const r = await req(
    `https://inboxes.com/api/v2/message/${encodeURIComponent(id)}`
  );
  return {
    id: r.uid || id,
    from: r.f || "?",
    subject: r.s || "(no subject)",
    date: r.cr || "",
    text: r.text || "",
    html: r.html || r.short_html || "",
  };
}

// ---- registry ----
export const PROVIDERS = {
  guerrillamail: {
    name: "GuerrillaMail",
    desc: "11 alias domains · sharklasers/grr.la",
    ttl: 60 * 60,
    create: gmCreate,
    list: gmList,
    full: gmFull,
  },
  maildrop: {
    name: "Maildrop",
    desc: "GraphQL · maildrop.cc + altinbox",
    ttl: 60 * 60,
    create: maildropCreate,
    list: maildropList,
    full: maildropFull,
  },
  "temp-mail.io": {
    name: "Temp-Mail.io",
    desc: "Fresh rotating domains · instant",
    ttl: 60 * 60,
    create: tmioCreate,
    list: tmioList,
    full: tmioFull,
  },
  inboxes: {
    name: "Inboxes.com",
    desc: "18 domains · @blondmail/@getnada/etc",
    ttl: 60 * 60,
    create: inboxesCreate,
    list: inboxesList,
    full: inboxesFull,
  },
};

export async function createInbox(providerId, local) {
  const p = PROVIDERS[providerId];
  if (!p) throw new Error("unknown provider");
  const acc = await p.create(local);
  return {
    ...acc,
    provider: providerId,
    provider_name: p.name,
    created_at: Date.now(),
    ttl: p.ttl,
  };
}

export async function listMessages(acc) {
  const p = PROVIDERS[acc.provider];
  if (!p) throw new Error("unknown provider");
  return p.list(acc);
}

export async function getMessage(acc, id) {
  const p = PROVIDERS[acc.provider];
  if (!p) throw new Error("unknown provider");
  return p.full(acc, id);
}
