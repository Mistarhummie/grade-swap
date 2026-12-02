// POST /api/pay  { purpose: "listing" | "unlock", listing_id, phone }
// Sends an M-Pesa PIN prompt (STK push) through Paystack for the posting fee or the unlock fee.
import { randomUUID } from "node:crypto";
import { configured, json, currentUser, rest, kenyanPhone, paystack, postingFee, UNLOCK_FEE } from "./_lib.js";

export async function POST(request) {
  if (!configured()) return json({ error: "Payments aren't switched on yet." }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "Please sign in first." }, 401);

  let input;
  try { input = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  const { purpose, listing_id } = input || {};
  const phone = kenyanPhone(input?.phone);
  if (!phone) return json({ error: "Enter a Safaricom M-Pesa number, e.g. 0712 345 678." }, 400);
  if (!["listing", "unlock"].includes(purpose) || !/^[0-9a-f-]{36}$/i.test(String(listing_id))) return json({ error: "Bad request." }, 400);

  const [listing] = await rest(`listings?id=eq.${listing_id}&select=id,seller_id,price,status,title`);
  if (!listing) return json({ error: "This book isn't available." }, 404);

  let amount;
  if (purpose === "listing") {
    if (listing.seller_id !== user.id) return json({ error: "This isn't your listing." }, 403);
    if (listing.status !== "pending") return json({ error: "This listing is already published." }, 409);
    amount = postingFee(listing.price);
  } else {
    if (listing.seller_id === user.id) return json({ error: "This is your own listing." }, 400);
    if (!["available", "reserved"].includes(listing.status)) return json({ error: "This book is no longer available." }, 409);
    const done = await rest(`contact_unlocks?listing_id=eq.${listing_id}&buyer_id=eq.${user.id}&select=listing_id`);
    if (done.length) return json({ status: "success", already: true });
    amount = UNLOCK_FEE;
  }

  const reference = "gs_" + randomUUID().replace(/-/g, "");
  await rest("payments", { method: "POST", body: { reference, user_id: user.id, purpose, listing_id, amount, phone } });

  const { ok, data } = await paystack("/charge", {
    method: "POST",
    body: {
      amount: amount * 100, // Paystack takes the amount in cents
      email: user.email,
      currency: "KES",
      reference,
      mobile_money: { phone, provider: "mpesa" },
      metadata: { purpose, listing_id, user_id: user.id }
    }
  });
  if (!ok || data?.data?.status === "failed") {
    await rest(`payments?reference=eq.${reference}`, { method: "PATCH", body: { status: "failed" } });
    return json({ error: data?.data?.gateway_response || data?.message || "M-Pesa didn't accept the request. Try again." }, 502);
  }
  return json({ reference, amount, status: "pending", message: data?.data?.display_text || "Check your phone and enter your M-Pesa PIN." });
}
