// Shared helpers for the GradeSwap payment functions (Vercel, Node runtime, no packages).
// Files starting with "_" in /api are not public endpoints.
import { createHmac, timingSafeEqual } from "node:crypto";

// Keep these fee rules in step with config.js (the browser only shows them; the server decides).
export const UNLOCK_FEE = 30;
export function postingFee(price) {
  const p = Number(price) || 0;
  if (p <= 500) return 20;
  if (p <= 1000) return 30;
  if (p <= 1500) return 40;
  return 50;
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY; // secret: set in Vercel only
const PUBLIC_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const PAYSTACK_KEY = process.env.PAYSTACK_SECRET_KEY;      // secret: set in Vercel only

export function configured() {
  return Boolean(SUPABASE_URL && SERVICE_KEY && PUBLIC_KEY && PAYSTACK_KEY);
}

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Who is calling? Checks the visitor's Supabase sign-in token.
export async function currentUser(request) {
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLIC_KEY, authorization: auth } });
  return r.ok ? r.json() : null;
}

// Database access with the service role (bypasses row-level security; server only).
export async function rest(path, { method = "GET", body, prefer } = {}) {
  const headers = { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}`, "content-type": "application/json" };
  if (prefer) headers.prefer = prefer;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (!r.ok) throw new Error(`Database ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

export function kenyanPhone(input) {
  const d = String(input || "").replace(/[\s-]/g, "");
  const m = d.match(/^(?:\+?254|0)([17]\d{8})$/);
  return m ? "254" + m[1] : null;
}

export async function paystack(path, { method = "GET", body } = {}) {
  const r = await fetch(`https://api.paystack.co${path}`, {
    method,
    headers: { authorization: `Bearer ${PAYSTACK_KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok && data.status !== false, data };
}

export function validSignature(raw, signature) {
  if (!signature) return false;
  const expected = createHmac("sha512", PAYSTACK_KEY).update(raw).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && timingSafeEqual(a, b);
}

// Mark a payment as paid and give the person what they paid for. Safe to run more than once.
export async function fulfil(payment, paidAmountSubunits) {
  if (payment.status === "success") return true;
  if (Number(paidAmountSubunits) < payment.amount * 100) {
    await rest(`payments?id=eq.${payment.id}`, { method: "PATCH", body: { status: "failed" } });
    return false;
  }
  if (payment.purpose === "listing") {
    await rest(`listings?id=eq.${payment.listing_id}&status=eq.pending`, { method: "PATCH", body: { status: "available", created_at: new Date().toISOString() } });
  } else {
    await rest("contact_unlocks?on_conflict=listing_id,buyer_id", {
      method: "POST", body: { listing_id: payment.listing_id, buyer_id: payment.user_id }, prefer: "resolution=ignore-duplicates"
    });
  }
  await rest(`payments?id=eq.${payment.id}`, { method: "PATCH", body: { status: "success", paid_at: new Date().toISOString() } });
  return true;
}
