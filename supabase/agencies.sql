-- Agency approval and offer percentages. Safe to re-run in the Supabase SQL editor.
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
