// lib/extract.js — OTP + link extraction, ported from the CLI tool
const ACTION_RE =
  /(verify|confirm|activate|token=|code=|auth|login|signin|reset|magic|otp|callback|accept)/i;
const NOISE_RE =
  /(facebook\.com|twitter\.com|x\.com|instagram\.com|linkedin\.com|youtube\.com|tiktok\.com|unsubscribe|privacy|terms)/i;

export function extractLinks(...texts) {
  const seen = [];
  const add = (u) => {
    if (!u) return;
    u = u.trim().replace(/&amp;/g, "&");
    if (!/^https?:\/\//i.test(u)) return;
    u = u.replace(/[.,);"'<>]+$/, "");
    if (u && !seen.includes(u)) seen.push(u);
  };

  for (const t of texts) {
    if (!t) continue;
    const re = /href\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(t))) add(m[1]);
  }
  for (const t of texts) {
    if (!t) continue;
    const stripped = t.replace(/href\s*=\s*["'][^"']+["']/gi, " ");
    const re = /https?:\/\/[^\s<>"')\]]+/gi;
    let m;
    while ((m = re.exec(stripped))) add(m[0]);
  }

  const prio = (u) => (ACTION_RE.test(u) ? 0 : NOISE_RE.test(u) ? 2 : 1);
  return seen.sort((a, b) => prio(a) - prio(b));
}

const OTP_KW_RE =
  /\b(?:otp|code|pin|passcode|token|verify|verification|security|confirm(?:ation)?|2fa|mfa|login|one[- ]time)\b/gi;
const SPACED_RE = /\b(\d(?:\s+\d){3,7})\b/g;
const PLAIN_RE = /\b(\d{4,8})\b/g;
const HYPHEN_RE = /\b([A-Z0-9]{2,4}-\d{3,5}|\d{3,4}-\d{3,4})\b/g;
const ALNUM_RE =
  /\b((?=[A-Z0-9]{5,10}\b)(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,10})\b/g;
const URL_RE = /https?:\/\/\S+/gi;
const EMAIL_RE = /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi;
const DATETIME_RE =
  /\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[:.]\d{2}(?:[:.]\d{2})?)\b/g;

function runAll(re, text, fn) {
  const r = new RegExp(re.source, "g");
  let m;
  while ((m = r.exec(text))) fn(m);
}

export function extractOtps(subject, ...texts) {
  const combined = [subject, ...texts].filter(Boolean).join("\n");
  if (!combined.trim()) return [];
  const cleaned = combined
    .replace(URL_RE, " ")
    .replace(EMAIL_RE, " ")
    .replace(DATETIME_RE, " ");

  const seen = [];
  const add = (val) => {
    val = val.replace(/\s+/g, "").trim();
    if (!val || seen.includes(val)) return;
    if (/^\d{4}$/.test(val) && +val >= 1990 && +val <= 2035) {
      const re = new RegExp(
        `(copyright|©|since|all rights reserved.{0,15})${val}\\b`,
        "i"
      );
      if (re.test(cleaned)) return;
    }
    seen.push(val);
  };

  runAll(OTP_KW_RE, cleaned, (km) => {
    const after = cleaned.slice(km.index + km[0].length, km.index + km[0].length + 50);
    for (const re of [SPACED_RE, HYPHEN_RE, PLAIN_RE, ALNUM_RE])
      runAll(re, after, (m) => add(m[1]));
    const before = cleaned.slice(Math.max(0, km.index - 35), km.index);
    for (const re of [SPACED_RE, HYPHEN_RE, PLAIN_RE])
      runAll(re, before, (m) => add(m[1]));
  });

  runAll(SPACED_RE, cleaned, (m) => add(m[1]));

  if (!seen.length) {
    runAll(PLAIN_RE, cleaned, (m) => {
      const t = m[1];
      if (t.length === 4 && +t >= 1990 && +t <= 2035) return;
      add(t);
    });
  }
  return seen.slice(0, 5);
}

export function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<(head|script|style|title)\b[^>]*>.*?<\/\1>/gis, "")
    .replace(/<!--.*?-->/gs, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|section|article)>/gi, "\n")
    .replace(/<\/(td|th)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
