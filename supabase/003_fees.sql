-- GradeSwap update 003: posting fee per book and a fee to unlock a seller's phone number.
-- Run once in Supabase: SQL Editor → New query → paste → Run (after 002_chat_meetups.sql).

-- 1. Listings wait in 'pending' until the seller pays the posting fee
alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings add constraint listings_status_check check (status in ('pending', 'available', 'reserved', 'sold'));
alter table public.listings alter column status set default 'pending';
alter table public.listings add column if not exists posting_fee integer check (posting_fee between 0 and 1000);

-- Pending listings are visible only to their seller
drop policy if exists "Anyone can view listings" on public.listings;
create policy "Anyone can view listings" on public.listings
  for select using (status <> 'pending' or seller_id = auth.uid());

-- New listings always start as pending
drop policy if exists "Sellers add their own listings" on public.listings;
create policy "Sellers add their own listings" on public.listings
  for insert to authenticated with check (seller_id = auth.uid() and status = 'pending');

-- Only the payment server (service role) can publish a pending listing
create or replace function public.guard_listing_status() returns trigger
language plpgsql as $$
begin
  -- the payment server runs as service_role; you in the SQL Editor run as postgres
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then
    if old.status = 'pending' and new.status <> 'pending' then
      raise exception 'Pay the posting fee to publish this listing';
    end if;
    if old.status <> 'pending' and new.status = 'pending' then
      raise exception 'A published listing cannot go back to pending';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists listings_guard_status on public.listings;
create trigger listings_guard_status before update on public.listings
  for each row execute function public.guard_listing_status();

-- 2. Seller agrees their number can be shown to buyers who unlock it
alter table public.seller_contacts add column if not exists share_consent boolean not null default false;

-- 3. Payments (written only by the payment server; people can read their own)
create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  reference   text not null unique,
  user_id     uuid not null references auth.users(id) on delete cascade,
  purpose     text not null check (purpose in ('listing', 'unlock')),
  listing_id  uuid not null references public.listings(id) on delete cascade,
  amount      integer not null check (amount > 0),
  phone       text not null,
  status      text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
alter table public.payments enable row level security;
drop policy if exists "People read their own payments" on public.payments;
create policy "People read their own payments" on public.payments
  for select to authenticated using (user_id = auth.uid());
grant select on public.payments to authenticated;

-- 4. Which buyers have unlocked which seller's number
create table if not exists public.contact_unlocks (
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id   uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listing_id, buyer_id)
);
alter table public.contact_unlocks enable row level security;
drop policy if exists "Buyers see their unlocks" on public.contact_unlocks;
create policy "Buyers see their unlocks" on public.contact_unlocks
  for select to authenticated using (buyer_id = auth.uid());
grant select on public.contact_unlocks to authenticated;

-- 5. Give a buyer the seller's number only after they've unlocked it
create or replace function public.get_seller_contact(p_listing uuid)
returns table (name text, phone text)
language sql stable security definer set search_path = public as $$
  select split_part(coalesce(c.display_name, l.seller_name, 'Seller'), ' ', 1), c.phone
  from public.listings l
  join public.seller_contacts c on c.user_id = l.seller_id and c.share_consent
  where l.id = p_listing
    and (l.seller_id = auth.uid()
         or exists (select 1 from public.contact_unlocks u where u.listing_id = l.id and u.buyer_id = auth.uid()));
$$;
revoke all on function public.get_seller_contact(uuid) from public, anon;
grant execute on function public.get_seller_contact(uuid) to authenticated;
