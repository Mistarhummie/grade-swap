// GET /api/pay-status?reference=gs_...
// The page asks this every few seconds after the PIN prompt. If the webhook hasn't arrived yet,
// it checks with Paystack directly, so a slow webhook never leaves a parent waiting.
import { configured, json, currentUser, rest, paystack, fulfil } from "./_lib.js";

export async function GET(request) {
  if (!configured()) return json({ error: "Payments aren't switched on yet." }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "Please sign in first." }, 401);
  const reference = new URL(request.url).searchParams.get("reference") || "";
  if (!/^gs_[0-9a-f]{32}$/.test(reference)) return json({ error: "Bad request." }, 400);

  const [payment] = await rest(`payments?reference=eq.${reference}&select=*`);
  if (!payment || payment.user_id !== user.id) return json({ error: "Payment not found." }, 404);
  if (payment.status !== "pending") return json({ status: payment.status });

  const { ok, data } = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  const tx = data?.data;
  if (ok && tx?.status === "success" && tx.currency === "KES") {
    return json({ status: (await fulfil(payment, tx.amount)) ? "success" : "failed" });
  }
  if (ok && ["failed", "abandoned", "reversed"].includes(tx?.status)) {
    await rest(`payments?id=eq.${payment.id}`, { method: "PATCH", body: { status: "failed" } });
    return json({ status: "failed", message: tx.gateway_response || "The payment didn't go through." });
  }
  return json({ status: "pending" });
}
