-- Newspaper Ad Requests: Akshaya centres submit an ad request, an admin approves / rejects / marks it published.
-- Safe to re-run in the Supabase SQL editor.
create table if not exists public.newspaper_ad_requests (
  id                   uuid primary key default gen_random_uuid(),
  submitted_by_user_id uuid not null,                 -- the Akshaya user's auth.users id (taken from the verified session, never from the form)
  akshaya_centre_name  text not null,
  contact_phone        text not null,
  newspaper_name       text not null,                 -- e.g. Malayala Manorama, Mathrubhumi, Deshabhimani
  edition              text not null,                 -- e.g. Kochi, Kozhikode, Thrissur, All Kerala
  ad_category          text not null,                 -- Classified | Display | Obituary | Notice
  publish_date         date not null,
  ad_matter            text not null,
  artwork_url          text,                          -- public Storage URL of an attached image / PDF
  estimated_amount     numeric(12,2),
  status               text not null default 'pending',
  admin_note           text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint newspaper_ad_requests_status_chk   check (status in ('pending','approved','rejected','published')),
  constraint newspaper_ad_requests_category_chk check (ad_category in ('Classified','Display','Obituary','Notice')),
  constraint newspaper_ad_requests_amount_chk   check (estimated_amount is null or estimated_amount >= 0)
);

create index if not exists newspaper_ad_requests_status_created_idx on public.newspaper_ad_requests (status, created_at desc);
create index if not exists newspaper_ad_requests_user_idx on public.newspaper_ad_requests (submitted_by_user_id);

-- Keep updated_at current on every change.
create or replace function public.newspaper_ad_requests_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists newspaper_ad_requests_touch on public.newspaper_ad_requests;
create trigger newspaper_ad_requests_touch before update on public.newspaper_ad_requests
  for each row execute function public.newspaper_ad_requests_touch();

-- RLS on with NO policies: the browser key can't read or write anything. Every read / write goes through the
-- server's service-role key in /api/newspaper-requests and /api/admin/newspaper-requests (which check the session and role).
alter table public.newspaper_ad_requests enable row level security;
