// lib/http.js — shared fetch wrapper for temp mail provider APIs
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export async function req(url, opts = {}) {
  const { method = "GET", headers = {}, body } = opts;
  const h = { "User-Agent": UA, Accept: "application/json", ...headers };
  let payload;
  if (body !== undefined) {
    payload = typeof body === "string" ? body : JSON.stringify(body);
    if (!h["Content-Type"]) h["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    method,
    headers: h,
    body: payload,
    cache: "no-store",
  });
  const raw = await res.text();
  let data;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { __raw__: raw };
  }
  if (!res.ok) {
    const det =
      typeof data === "string"
        ? data
        : JSON.stringify(data).slice(0, 200);
    throw new Error(`[${res.status}] ${det}`);
  }
  return data;
}

export const rand = (n = 10) =>
  Array.from(
    { length: n },
    () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]
  ).join("");

export const sanitize = (s) => {
  if (!s) return null;
  const v = String(s).toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return v || null;
};
