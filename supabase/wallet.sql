-- Wallet, studio pricing and premium-template unlocks. Safe to re-run in the Supabase SQL editor.
-- RLS is ON with NO policies everywhere below: only the server's service-role client (the /api/wallet routes, the dispatch route and the admin API) reads or writes.

-- ── Balances and the passbook ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.user_wallets (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  balance_paise bigint not null default 0 check (balance_paise >= 0),   -- never negative
  updated_at    timestamptz not null default now()
);
create table if not exists public.wallet_transactions (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  type                text not null check (type in ('credit', 'debit', 'refund')),
  amount_paise        bigint not null check (amount_paise > 0),
  balance_after_paise bigint not null check (balance_after_paise >= 0),
  category            text not null check (category in ('topup', 'card_dispatch', 'video_dispatch', 'premium_unlock', 'newspaper_ad', 'admin_adjustment')),
  reference_id        text,
  description         text not null default '',
  created_at          timestamptz not null default now()
);
create index if not exists wallet_transactions_user_idx on public.wallet_transactions (user_id, created_at desc);
-- One transaction per (user, type, category, reference): paying the same booking twice, or refunding the same dispatch twice, can't double-apply.
create unique index if not exists wallet_transactions_ref_uniq on public.wallet_transactions (user_id, type, category, reference_id) where reference_id is not null;
alter table public.user_wallets enable row level security;
alter table public.wallet_transactions enable row level security;

-- ── Admin-set studio prices (a single row) and premium unlocks ────────────────────────────────────────────────────────────
create table if not exists public.studio_pricing_settings (
  id                          int primary key default 1 check (id = 1),
  image_card_paise            int not null default 100  check (image_card_paise >= 0),    -- ₹1 per image card sent
  video_greeting_paise        int not null default 200  check (video_greeting_paise >= 0), -- ₹2 per video greeting sent
  default_premium_unlock_paise int not null default 2900 check (default_premium_unlock_paise >= 0), -- ₹29 one-time unlock
  updated_at                  timestamptz not null default now()
);
insert into public.studio_pricing_settings (id) values (1) on conflict (id) do nothing;
alter table public.studio_pricing_settings enable row level security;

create table if not exists public.user_unlocked_templates (
  user_id     uuid not null references auth.users (id) on delete cascade,
  template_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, template_id)
);
alter table public.user_unlocked_templates enable row level security;

-- Per-template overrides: premium = null keeps the template's built-in default; unlock_price_paise = null uses the default unlock price.
alter table public.invitation_template_settings add column if not exists premium boolean;
alter table public.invitation_template_settings add column if not exists unlock_price_paise int check (unlock_price_paise >= 0);
alter table public.custom_templates add column if not exists premium boolean not null default false;
alter table public.custom_templates add column if not exists unlock_price_paise int check (unlock_price_paise >= 0);

-- ── Atomic money movement ────────────────────────────────────────────────────────────────────────────────────────────────
-- Locks the wallet row, refuses to go below zero, and writes the passbook line in the same transaction.
-- ok=false with code 'insufficient_funds' / 'invalid_amount' / 'invalid_type'; ok=true with code 'duplicate' when this reference was already applied.
create or replace function public.wallet_apply(p_user uuid, p_type text, p_amount bigint, p_category text, p_ref text, p_desc text)
returns table (ok boolean, code text, balance_paise bigint, tx_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  cur bigint; new_bal bigint; tid uuid; dup record;
begin
  if p_type not in ('credit', 'debit', 'refund') then return query select false, 'invalid_type'::text, 0::bigint, null::uuid; return; end if;
  if p_amount is null or p_amount <= 0 then return query select false, 'invalid_amount'::text, 0::bigint, null::uuid; return; end if;
  insert into public.user_wallets (user_id, balance_paise) values (p_user, 0) on conflict (user_id) do nothing;
  select w.balance_paise into cur from public.user_wallets w where w.user_id = p_user for update;   -- serialises every operation on this wallet
  if p_ref is not null then
    select t.id, t.balance_after_paise into dup from public.wallet_transactions t
      where t.user_id = p_user and t.type = p_type and t.category = p_category and t.reference_id = p_ref limit 1;
    if found then return query select true, 'duplicate'::text, cur, dup.id; return; end if;
  end if;
  new_bal := case when p_type = 'debit' then cur - p_amount else cur + p_amount end;
  if new_bal < 0 then return query select false, 'insufficient_funds'::text, cur, null::uuid; return; end if;
  update public.user_wallets set balance_paise = new_bal, updated_at = now() where user_id = p_user;
  insert into public.wallet_transactions (user_id, type, amount_paise, balance_after_paise, category, reference_id, description)
    values (p_user, p_type, p_amount, new_bal, p_category, p_ref, coalesce(p_desc, '')) returning id into tid;
  return query select true, 'ok'::text, new_bal, tid;
end $$;

-- One-time premium unlock: debit the wallet and record the unlock in a single transaction (a free template, price 0, just records the unlock).
-- Extra code 'already_unlocked' (ok=true) when the user already owns it.
create or replace function public.wallet_unlock_template(p_user uuid, p_template text, p_price bigint, p_desc text)
returns table (ok boolean, code text, balance_paise bigint, tx_id uuid)
language plpgsql security definer set search_path = public as $$
declare r record; cur bigint;
begin
  insert into public.user_wallets (user_id, balance_paise) values (p_user, 0) on conflict (user_id) do nothing;
  select w.balance_paise into cur from public.user_wallets w where w.user_id = p_user for update;
  if exists (select 1 from public.user_unlocked_templates u where u.user_id = p_user and u.template_id = p_template) then
    return query select true, 'already_unlocked'::text, cur, null::uuid; return;
  end if;
  if p_price > 0 then
    select * into r from public.wallet_apply(p_user, 'debit', p_price, 'premium_unlock', p_template, p_desc);
    if not r.ok then return query select r.ok, r.code, r.balance_paise, r.tx_id; return; end if;
    cur := r.balance_paise;
  else r.tx_id := null; end if;
  insert into public.user_unlocked_templates (user_id, template_id) values (p_user, p_template) on conflict do nothing;
  return query select true, 'ok'::text, cur, r.tx_id;
end $$;

revoke all on function public.wallet_apply(uuid, text, bigint, text, text, text) from public, anon, authenticated;
revoke all on function public.wallet_unlock_template(uuid, text, bigint, text) from public, anon, authenticated;
grant execute on function public.wallet_apply(uuid, text, bigint, text, text, text) to service_role;
grant execute on function public.wallet_unlock_template(uuid, text, bigint, text) to service_role;
NOTIFY pgrst, 'reload schema';
