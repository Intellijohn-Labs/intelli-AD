-- IntelliAd: bookings table, artwork bucket and Row Level Security. Safe to re-run in the Supabase SQL editor.
-- The live project already has a `bookings` table with these columns, so the create is a no-op there.

create table if not exists public.bookings (
  id               uuid primary key default gen_random_uuid(),
  booking_ref      text not null unique,
  created_at       timestamptz not null default now(),
  ad_type          text not null,
  category         text,
  publication      text not null,
  editions         jsonb not null default '{}'::jsonb,
  release_date     date,
  ad_text          text,
  artwork_url      text,
  dimensions       jsonb not null default '{}'::jsonb,
  enhancements     jsonb not null default '{}'::jsonb,
  pricing          jsonb not null default '{}'::jsonb,
  customer_details jsonb not null default '{}'::jsonb,
  status           text not null default 'pending_payment'
);

-- Partner (Akshaya / agency) bookings carry customer_details.agency = { code, name, ... }.
create index if not exists bookings_agency_idx on public.bookings ((customer_details #>> '{agency,code}'), created_at desc);

alter table public.bookings enable row level security;

-- The browser (anon key) may only INSERT. No select / update / delete policy for anon, so customer names, phones and
-- addresses are never readable with the public key. Partner dashboards read through /api/agency/bookings, which uses
-- the server-only service-role key.
drop policy if exists "anon can insert bookings" on public.bookings;
create policy "anon can insert bookings" on public.bookings
  for insert to anon, authenticated
  with check (status = 'pending_payment' and booking_ref like 'INT-%');
-- Only the server (service-role key, via /api/wallet/pay after the wallet is really debited) may set status = 'confirmed'.
-- The browser also gets no UPDATE/DELETE on bookings. The agency bill columns are guarded further down (after agencies' alter table).
revoke update, delete on public.bookings from anon, authenticated;

-- Artwork bucket: public read (the photo is printed in the paper); uploads limited by size and type.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ad-artworks', 'ad-artworks', true, 52428800,
        array['image/jpeg', 'image/png', 'image/svg+xml', 'image/tiff', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "anon can upload artwork" on storage.objects;
create policy "anon can upload artwork" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'ad-artworks');

-- Check there is no leftover policy that lets the public key READ bookings (this must return no rows for anon / public):
--   select policyname, roles, cmd, qual from pg_policies where tablename = 'bookings';

-- ── Partner approval (Supabase Auth) ───────────────────────────────────────────
-- Anyone can register asking to be a partner: sign-up stores role/center_code/agency_name in user_metadata, which the
-- user controls. Partner access follows app_metadata.role, which only you can set. Approve a partner by email:
--   update auth.users
--      set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "akshaya"}'::jsonb   -- or "agency"
--    where email = 'partner@example.com';
-- The user signs out and in again to pick up the new role. To revoke: remove the "role" key from raw_app_meta_data.

-- ── Publication rates (admin-managed rate card) ────────────────────────────────────────────────────────────────────
-- The booking calculator reads these rows (public read). Only a user whose app_metadata.role is 'admin' may write.
-- edition / category may be 'all' to cover every edition / category; the most specific match wins.
create table if not exists public.publication_rates (
  id uuid primary key default gen_random_uuid(),
  newspaper_name text not null,
  edition text not null default 'all',
  category text not null default 'all',
  ad_type text not null check (ad_type in ('classified-text', 'classified-display', 'commercial-display')),
  base_rate numeric(12,2) not null default 0 check (base_rate >= 0),
  extra_line_rate numeric(12,2) not null default 0 check (extra_line_rate >= 0),
  sq_cm_rate numeric(12,2) not null default 0 check (sq_cm_rate >= 0),
  color_surcharge_percent numeric(6,2) not null default 0 check (color_surcharge_percent between 0 and 500),
  updated_at timestamptz not null default now(),
  unique (newspaper_name, edition, category, ad_type)
);

alter table public.publication_rates enable row level security;

drop policy if exists "rates are public" on public.publication_rates;
create policy "rates are public" on public.publication_rates for select to anon, authenticated using (true);

drop policy if exists "admins insert rates" on public.publication_rates;
create policy "admins insert rates" on public.publication_rates for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admins update rates" on public.publication_rates;
create policy "admins update rates" on public.publication_rates for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admins delete rates" on public.publication_rates;
create policy "admins delete rates" on public.publication_rates for delete to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Make someone an admin (they sign out and in again to pick it up):
--   update auth.users
--      set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
--    where email = 'you@example.com';

-- ── Card settings per rate row (minimums, cut-off, GST) and publication settings ────────────────────────────────────
-- ad_type values stay 'classified-text' | 'classified-display' | 'commercial-display' (the app also accepts underscores in uploads).
-- Blank min_lines / min_sq_cm / cutoff_* mean "use the publication's standard setting".
alter table public.publication_rates add column if not exists min_lines integer check (min_lines is null or min_lines between 1 and 50);
alter table public.publication_rates add column if not exists min_sq_cm numeric(8,2) check (min_sq_cm is null or min_sq_cm > 0);
alter table public.publication_rates add column if not exists cutoff_days integer check (cutoff_days is null or cutoff_days between 0 and 30);
alter table public.publication_rates add column if not exists cutoff_time text check (cutoff_time is null or cutoff_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
-- true = the entered rates already include GST (5%, see GST_RATE in lib/pricing.ts) (cards say "incl. GST"; the calculator backs GST out before adding it once).
alter table public.publication_rates add column if not exists gst_included boolean not null default false;

-- Per-newspaper settings read by the booking flow: print_days = weekdays it prints (0 = Sunday … 6 = Saturday; null = every
-- day, so the release-date picker disables the other days); enabled_editions = editions shown for booking (null = all).
-- (If this table already exists with newspaper_name as PRIMARY KEY, that is equivalent to NOT NULL UNIQUE: nothing to change.)
create table if not exists public.newspaper_settings (
  newspaper_name text not null unique,
  print_days integer[] default null check (print_days is null or print_days <@ array[0,1,2,3,4,5,6]),
  enabled_editions text[] default null,
  updated_at timestamptz not null default now()
);
alter table public.newspaper_settings enable row level security;
drop policy if exists "settings are public" on public.newspaper_settings;
create policy "settings are public" on public.newspaper_settings for select to anon, authenticated using (true);
-- Writes happen only through the admin server action (service-role key); no insert/update/delete policy for anon or authenticated.

-- ── Ad enhancement charges (classified text): flat extra cost per booking line ──────────────────────────────────────
-- bold first line / heading, tick mark (✔) at the beginning, border box. 0 = free.
ALTER TABLE public.publication_rates ADD COLUMN IF NOT EXISTS bold_heading_rate NUMERIC DEFAULT 0;
ALTER TABLE public.publication_rates ADD COLUMN IF NOT EXISTS tick_rate NUMERIC DEFAULT 0;
ALTER TABLE public.publication_rates ADD COLUMN IF NOT EXISTS border_rate NUMERIC DEFAULT 0;

-- ── Multi-date / repeat insertions ─────────────────────────────────────────────────────────────────────────────────
-- release_date stays the first insertion date; insertion_dates lists all of them; multi_day_discount is the ₹ saved.
alter table public.bookings add column if not exists insertion_dates date[] not null default '{}';
alter table public.bookings add column if not exists multi_day_discount numeric(12,2) not null default 0;

-- ── Promotional banners (login page carousel), managed in /admin/banners ───────────────────────────────────────────
create table if not exists public.promotional_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  link_url text,
  image_url text not null,
  storage_path text not null,           -- object path inside the promo-banners bucket (used to clean up on delete)
  placement text not null default 'login_page',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.promotional_banners enable row level security;
-- Visitors (not signed in) see active banners only; all writes go through admin-only server actions (service role).
drop policy if exists "active banners are public" on public.promotional_banners;
create policy "active banners are public" on public.promotional_banners for select to anon, authenticated using (is_active);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('promo-banners', 'promo-banners', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Public read; only admins (app_metadata.role = 'admin') may upload from the browser. Deletes run server-side.
drop policy if exists "admins upload banners" on storage.objects;
create policy "admins upload banners" on storage.objects for insert to authenticated
  with check (bucket_id = 'promo-banners' and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Banner placements: 'login_page' (login card carousel) and 'home_top' (home page right-to-left marquee).
alter table public.promotional_banners drop constraint if exists promotional_banners_placement_check;
alter table public.promotional_banners add constraint promotional_banners_placement_check check (placement in ('login_page', 'home_top'));

-- Banner titles are optional (an untitled banner is stored with an empty title).
alter table public.promotional_banners alter column title drop not null;
alter table public.promotional_banners alter column title set default '';

-- AI provider API keys entered from /admin/settings/ai. RLS is ON with NO policies, so only the server-side
-- service-role client can read or write it (app_settings is publicly readable, so keys must never live there).
create table if not exists public.app_secrets (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;


-- ── Imported tariff extras (page premiums, combo packages, add-on %, import records) ───────────────────────────────
-- Written by the admin "Upload Rate Card PDF" importer. The calculator reads it (public read); only admins write.
-- Without this table the calculator uses the base publication_rates only, and "Purge legacy rates" refuses to run.
create table if not exists public.publication_extras (
  id uuid primary key default gen_random_uuid(),
  newspaper_name text not null,
  kind text not null check (kind in ('page_premium', 'combo', 'addon', 'import_meta')),
  name text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (newspaper_name, kind, name)
);
alter table public.publication_extras enable row level security;
drop policy if exists "extras are public" on public.publication_extras;
create policy "extras are public" on public.publication_extras for select to anon, authenticated using (true);
drop policy if exists "admins insert extras" on public.publication_extras;
create policy "admins insert extras" on public.publication_extras for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admins update extras" on public.publication_extras;
create policy "admins update extras" on public.publication_extras for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
drop policy if exists "admins delete extras" on public.publication_extras;
create policy "admins delete extras" on public.publication_extras for delete to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Exact printed colour rate (₹/cm²) so a colour ad is priced at precisely what the card prints, not a rounded percentage over B/W.
alter table public.publication_rates add column if not exists color_sq_cm_rate numeric(12,2) check (color_sq_cm_rate is null or color_sq_cm_rate >= 0);

-- Per-word classified text (cards like Malayala Manorama's): word rates, caps rate, heading rate per line, minimum words.
alter table public.publication_rates add column if not exists word_rate numeric(12,2) check (word_rate is null or word_rate >= 0);
alter table public.publication_rates add column if not exists eng_word_rate numeric(12,2) check (eng_word_rate is null or eng_word_rate >= 0);
alter table public.publication_rates add column if not exists caps_word_rate numeric(12,2) check (caps_word_rate is null or caps_word_rate >= 0);
alter table public.publication_rates add column if not exists heading_line_rate numeric(12,2) check (heading_line_rate is null or heading_line_rate >= 0);
alter table public.publication_rates add column if not exists min_words integer check (min_words is null or min_words >= 0);

-- ── Wedding & Event Invitations (/wedding-cards) ───────────────────────────────
-- Run once. The studio works without these tables (it falls back to this browser's storage), but guests on other
-- devices can only open the shared invite link once the tables, function and bucket below exist.
create table if not exists public.wedding_invitations (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  owner_id     uuid default auth.uid(),
  template_id  text not null,
  data         jsonb not null default '{}'::jsonb   -- couple details, copy, photo + video URLs (no guest list)
);
create table if not exists public.wedding_guests (
  id             uuid primary key default gen_random_uuid(),
  invitation_id  uuid references public.wedding_invitations(id) on delete cascade,
  owner_id       uuid default auth.uid(),
  name           text not null,
  place          text,
  phone          text,
  status         text not null default 'pending' check (status in ('pending', 'sent')),
  sent_at        timestamptz,
  created_at     timestamptz not null default now()
);
alter table public.wedding_invitations enable row level security;
alter table public.wedding_guests enable row level security;

drop policy if exists "anyone can create invitations" on public.wedding_invitations;
create policy "anyone can create invitations" on public.wedding_invitations for insert to anon, authenticated with check (true);
drop policy if exists "owners read invitations" on public.wedding_invitations;
create policy "owners read invitations" on public.wedding_invitations for select to authenticated using (owner_id = auth.uid());
drop policy if exists "owners manage guests" on public.wedding_guests;
create policy "owners manage guests" on public.wedding_guests for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Guests open /wedding-cards/invite/<id>: one invitation by its unguessable id, never a listing.
create or replace function public.get_wedding_invitation(p_id uuid) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('template_id', template_id, 'data', data) from public.wedding_invitations where id = p_id
$$;
revoke all on function public.get_wedding_invitation(uuid) from public;
grant execute on function public.get_wedding_invitation(uuid) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wedding-media', 'wedding-media', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "anon can upload wedding media" on storage.objects;
create policy "anon can upload wedding media" on storage.objects for insert to anon, authenticated with check (bucket_id = 'wedding-media');
-- ── Invitation dispatch queue (Waau Panel WhatsApp) ─────────────────────────────
-- Written only by /api/invitations/waau-dispatch with the service-role key. RLS is on with NO policies, so browsers can never read or write it.
create table if not exists public.invitation_dispatches (
  id             uuid primary key default gen_random_uuid(),
  invitation_id  uuid references public.wedding_invitations(id) on delete set null,
  created_by     uuid,
  guest_name     text not null,
  guest_place    text not null default '',
  phone          text not null,
  message        text not null,
  invite_url     text not null default '',
  asset_url      text,
  asset_type     text,
  status         text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  provider_ref   text,
  error          text,
  created_at     timestamptz not null default now(),
  sent_at        timestamptz,
  updated_at     timestamptz not null default now()
);
alter table public.invitation_dispatches enable row level security;
create index if not exists invitation_dispatches_status_idx on public.invitation_dispatches (status, created_at);
-- Personalised card images / GIFs (uploaded by the server only; public so the WhatsApp provider can fetch the media URL).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invitation-cards', 'invitation-cards', true, 16777216, array['image/jpeg', 'image/png', 'image/gif', 'video/mp4'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
NOTIFY pgrst, 'reload schema';


-- ── Invitation card template controls, managed in /admin/invitations ───────────────────────────────────────────────
-- One row per template the admin has touched (no row = enabled). "deleted" is a soft delete so it can be restored.
-- RLS is ON with NO policies: only the server-side service-role client (the status route and the admin API) can read
-- or write it; browsers get the hidden ids from GET /api/invitations/templates/status.
create table if not exists public.invitation_template_settings (
  template_id text primary key,
  enabled boolean not null default true,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.invitation_template_settings enable row level security;


-- ── n8n orchestration: richer delivery results written by POST /api/invitations/waau-status ─────────────────────
-- n8n (or any worker) reports each WhatsApp message as it completes. provider_response keeps the provider's raw reply,
-- error_message the human-readable failure; the older "error" column is kept in sync for existing queries.
alter table public.invitation_dispatches add column if not exists provider_response jsonb;
alter table public.invitation_dispatches add column if not exists error_message text;
NOTIFY pgrst, 'reload schema';


-- ── Per-number cooldown lookups (max 2 invitations per number per rolling 24 hours) ───────────────────────────────────────
create index if not exists invitation_dispatches_phone_idx on public.invitation_dispatches (phone, created_at desc);


-- ── Video greetings (Greeting Cards mode): MP4s up to 16 MB in the invitation-cards bucket, plus the poster frame sent as the fallback image ─────────
-- The bucket statement above now allows video/mp4 and 16 MB (re-run it); poster_url keeps each video dispatch's JPEG frame for retries.
alter table public.invitation_dispatches add column if not exists poster_url text;
NOTIFY pgrst, 'reload schema';

-- ── Company templates (admin-uploaded invitation / greeting designs) ─────────────────────────────────────────────
-- Same SQL as supabase/custom_templates.sql.
-- Safe to re-run in the Supabase SQL editor.
create table if not exists public.custom_templates (
  id                      uuid primary key default gen_random_uuid(),
  title                   text not null,
  description             text not null default '',
  kind                    text not null check (kind in ('invitation', 'greeting')),
  category                text not null default 'custom' check (category in ('wedding', 'birthday', 'housewarming', 'baby', 'events', 'inauguration', 'festival', 'custom')),
  media_type              text not null check (media_type in ('image', 'video')),
  media_url               text not null,
  storage_path            text not null,            -- object path in the company-templates bucket (used to clean up on delete)
  default_greeting_format text not null default '',  -- e.g. 'Dear {Name}, {Place}' or 'To: {Name} & Family'
  is_active               boolean not null default true,
  created_at              timestamptz not null default now()
);
create index if not exists custom_templates_list_idx on public.custom_templates (kind, is_active, created_at desc);
-- RLS ON with NO policies: only the server's service-role client (GET /api/templates and /api/admin/templates) reads or writes this table.
alter table public.custom_templates enable row level security;

-- Public bucket (clients' browsers load the artwork / clip by URL); objects are written only by the server through signed upload URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-templates', 'company-templates', true, 16777216, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
NOTIFY pgrst, 'reload schema';


-- ── Dispatch Log cleanup: "Clear Log" / row Delete only HIDE entries (the 24-hour per-number cooldown still counts them) ──────────
alter table public.invitation_dispatches add column if not exists hidden_at timestamptz;
create index if not exists invitation_dispatches_visible_idx on public.invitation_dispatches (created_by, created_at desc) where hidden_at is null;
NOTIFY pgrst, 'reload schema';

-- ── Wallet, studio pricing and premium unlocks ───────────────────────────────────────────────────────────────────
-- Same SQL as supabase/wallet.sql (run supabase/custom_templates.sql and the invitation_template_settings block above first).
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

-- ── Agency approval and offer percentages ─────────────────────────────────────────────────────────────────────────
-- Same SQL as supabase/agencies.sql.
-- RLS is ON with NO policies: only the server's service-role client (the agency, booking and admin APIs) reads or writes these tables.

create table if not exists public.agency_accounts (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid unique references auth.users (id) on delete set null,   -- linked at registration, or on first login when only the email matched
  agency_name          text not null default '',
  contact_name         text not null default '',
  email                text not null,
  phone                text not null default '',
  district_or_place    text not null default '',
  status               text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  custom_offer_percent numeric(5,2) check (custom_offer_percent is null or (custom_offer_percent >= 0 and custom_offer_percent <= 100)),  -- null = use the default below
  approved_at          timestamptz,
  created_at           timestamptz not null default now()
);
create unique index if not exists agency_accounts_email_uniq on public.agency_accounts (lower(email));
create index if not exists agency_accounts_status_idx on public.agency_accounts (status, created_at desc);
alter table public.agency_accounts enable row level security;

create table if not exists public.agency_settings (
  id                    int primary key default 1 check (id = 1),
  default_offer_percent numeric(5,2) not null default 0 check (default_offer_percent >= 0 and default_offer_percent <= 100),
  updated_at            timestamptz not null default now()
);
insert into public.agency_settings (id) values (1) on conflict (id) do nothing;
alter table public.agency_settings enable row level security;

-- Registering as an agency / Akshaya centre creates a PENDING record automatically (works even before the email is confirmed).
-- Nothing is granted until an admin approves it in /admin/agencies.
create or replace function public.handle_agency_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if meta ->> 'role' in ('agency', 'akshaya') and coalesce(new.email, '') <> '' then
    insert into public.agency_accounts (user_id, agency_name, contact_name, email, phone, district_or_place, status)
    values (new.id, coalesce(meta ->> 'agency_name', ''), coalesce(meta ->> 'full_name', ''), lower(new.email), coalesce(meta ->> 'phone', new.phone, ''),
            coalesce(meta ->> 'district', meta ->> 'place', meta ->> 'center_code', ''), 'pending')
    on conflict (lower(email)) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created_agency on auth.users;
create trigger on_auth_user_created_agency after insert on auth.users for each row execute function public.handle_agency_signup();

-- The offer the server applied to each booking (never taken from the browser). Amounts are in rupees.
alter table public.bookings add column if not exists agency_id uuid;
alter table public.bookings add column if not exists agency_offer_percent numeric(5,2);
alter table public.bookings add column if not exists gross_amount numeric(12,2);
alter table public.bookings add column if not exists agency_discount_amount numeric(12,2);
alter table public.bookings add column if not exists final_payable_amount numeric(12,2);
create index if not exists bookings_agency_id_idx on public.bookings (agency_id, created_at desc) where agency_id is not null;
NOTIFY pgrst, 'reload schema';

-- ── Bookings insert policy, hardened (see supabase/migrations/20261202_bookings_rls_hardening.sql) ─────────────────────
-- Now that the agency bill columns exist, the browser may not pre-fill them either: only the server writes agency_id, offer % and amounts.
drop policy if exists "anon can insert bookings" on public.bookings;
create policy "anon can insert bookings" on public.bookings
  for insert to anon, authenticated
  with check (status = 'pending_payment' and booking_ref like 'INT-%' and agency_id is null and agency_offer_percent is null and gross_amount is null and agency_discount_amount is null and final_payable_amount is null);
