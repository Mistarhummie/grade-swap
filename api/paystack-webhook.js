// POST /api/paystack-webhook
// Paystack calls this when a payment succeeds. Set this URL in Paystack:
// Settings → API Keys & Webhooks → Live Webhook URL = https://gradeswap.vercel.app/api/paystack-webhook
import { configured, json, rest, validSignature, fulfil } from "./_lib.js";

export async function POST(request) {
  if (!configured()) return json({ error: "not configured" }, 503);
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-paystack-signature"))) return json({ error: "bad signature" }, 401);

  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "bad body" }, 400); }
  if (event?.event === "charge.success" && event.data?.currency === "KES") {
    const reference = String(event.data.reference || "");
    const [payment] = await rest(`payments?reference=eq.${encodeURIComponent(reference)}&select=*`);
    if (payment) await fulfil(payment, event.data.amount);
  }
  return json({ received: true });
}
