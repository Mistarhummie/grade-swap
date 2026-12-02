# GradeSwap

**Last year's books. This year's savings.**

GradeSwap is a Kenyan marketplace for used school books, like Jiji but only for school books. Parents list last year's books with photos, buyers search by grade, school and area, chat with sellers for free, and meet in a public place. The book's price is paid straight to the seller.

**How GradeSwap earns:**

| Fee | Who pays | Amount |
| --- | --- | --- |
| Posting fee, per book | Seller | KES 20 (book up to KES 500), 30 (up to 1,000), 40 (up to 1,500), 50 (above) |
| Unlock seller's phone number, per book | Buyer | KES 30 |

Both are paid by M-Pesa PIN prompt through **Paystack**. A new listing stays hidden until its posting fee is paid. Phone numbers are hidden in chat, so unlocking is the only way to get a seller's number. To change the fees, edit `postingFee` and `UNLOCK_FEE` in `api/_lib.js` (the real amounts) and in `assets/app.js` / `config.js` (what the page shows).

## What's in the app

| Page | What it does |
| --- | --- |
| **Browse** (`#/`) | Latest books, search by title or publisher, filter by grade, school and area |
| **Book** (`#/book/<id>`) | Photos, price, details, free **Chat with seller**, and **Unlock number · KES 30** |
| **Sell** (`#/sell`) | Google sign-in, list a book with up to 4 photos and consent to share the number with unlocking buyers, then pay the posting fee to publish |
| **My listings** (`#/my`) | Pay for unpaid listings, mark books Available / Reserved / Sold, or delete them |
| **Chats** (`#/chats`, `#/chat/<id>`) | In-app chat between buyer and seller, live updates, unread dot, phone numbers hidden for safety |
| **Meetups** (in chat) | Suggest a busy public place and time with an optional map pin; "I'm here" shares your location once, with Google Maps directions |
| **Near me** (Browse) | Sorts books by distance; sellers can add an approximate location (rounded to about 1 km) |
| **How it works** (`#/how`) | Buying, selling, fees and FAQs |

Until Supabase is connected, the site runs in **preview mode** with sample listings, so you can click through everything.

## Files

```
index.html           page shell, header, footer, logo
assets/style.css     GradeSwap brand styles (Montserrat, navy, amber, coral)
assets/app.js        the app: pages, search, sign-in, listings, buy requests
config.js            your Supabase keys, WhatsApp number and seller share
supabase/schema.sql  database tables, security rules and photo storage
supabase/002_chat_meetups.sql  chat, meetups and approximate locations
supabase/003_fees.sql  posting fee, unlock fee, payments
api/pay.js           starts an M-Pesa PIN prompt (Paystack)
api/pay-status.js    checks a payment and applies it
api/paystack-webhook.js  Paystack's confirmation of each payment
api/_lib.js          fee rules and shared helpers
favicon.svg          app icon
```

No build step and no packages to install: plain HTML, CSS and JavaScript, plus three small Vercel functions in `api/` for payments.

## Go live (all free)

### 1. Create the database (Supabase)

1. Go to **supabase.com** → **Start your project** → sign in with GitHub.
2. **New project**: name it `gradeswap`, set a database password (save it), region **closest to Kenya** (e.g. Frankfurt or Cape Town if offered).
3. When it's ready, open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, and click **Run**. Then do the same with `supabase/002_chat_meetups.sql` and `supabase/003_fees.sql`, in that order.
4. Open **Project Settings → API Keys**. Copy the **Project URL** and the **publishable** key (or legacy **anon public** key) into `config.js`. Never use the secret / service_role key on the website.

### 2. Turn on Google sign-in

1. In Supabase: **Authentication → Sign In / Providers → Google** → turn it on. Copy the **Callback URL** shown there.
2. Go to **console.cloud.google.com** → create a project called `GradeSwap`.
3. **APIs & Services → OAuth consent screen**: External, app name GradeSwap, your email, then publish it.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**: type **Web application**. Under **Authorised redirect URIs** paste the Supabase Callback URL.
5. Copy the **Client ID** and **Client secret** back into Supabase's Google provider and save.
6. In Supabase: **Authentication → URL Configuration**: set **Site URL** to your live site address (e.g. `https://gradeswap.co.ke`) and add it under **Redirect URLs** too.

### 3. Put the site online (Vercel)

Import this repository at **vercel.com/new**. No build command; the output directory is the repository root. Every push to `main` updates the live site.

### 4. Turn on payments (Paystack)

1. Sign up at **paystack.com** with Kenya as the country, and complete compliance as a **Starter Business** (National ID or passport, plus your personal bank or M-Pesa account for payouts). Make sure M-PESA is enabled for your business.
2. In Paystack: **Settings → API Keys & Webhooks**. Set **Live Webhook URL** to `https://gradeswap.vercel.app/api/paystack-webhook`.
3. In Vercel: **gradeswap → Settings → Environment Variables**, add for Production:
   - `PAYSTACK_SECRET_KEY`: your Paystack **live secret key** (starts `sk_live_`)
   - `SUPABASE_SERVICE_ROLE_KEY`: from Supabase **Project Settings → API Keys → Secret keys** (starts `sb_secret_`)
   - `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are already set.
4. Redeploy (Vercel → Deployments → ⋯ → Redeploy). Never paste the secret keys into `config.js` or anywhere public.

To test first, use Paystack's **test secret key** (`sk_test_…`) and test webhook URL, then switch to the live key.

### 5. Set your WhatsApp number

In `config.js`, set `WHATSAPP_NUMBER` to your WhatsApp Business number (e.g. `254712345678`).

## Day to day

- **Payments:** Supabase **Table Editor → payments** shows every fee: who paid, for which book, the amount and status. Paystack's dashboard shows the money and your payouts.
- **Listings:** `pending` = posting fee not paid yet (hidden), `available`, `reserved`, `sold`.
- **Unlocks:** `contact_unlocks` lists which buyer unlocked which seller.
- If a parent says they paid but nothing happened, find their payment in Paystack and in `payments`. A late M-Pesa confirmation is still applied automatically when Paystack's webhook arrives.

## Next steps

- School book lists: upload a school's list once, and buyers see which books are available
- Seller verification (M-Pesa name check + ID selfie) and ratings after each sale
- Featured listings for sellers who want to sell faster
