-- Bookings RLS hardening. Safe to re-run in the Supabase SQL editor.
--
-- Before: the public (browser) key could INSERT a booking already marked 'confirmed'. A booking becomes confirmed only after the wallet is
-- really debited, and that happens on the server (POST /api/wallet/pay, service-role key, which bypasses RLS). So the browser may now only create
-- 'pending_payment' rows, and may not pre-fill the server-computed bill columns (agency_id, agency_offer_percent, gross_amount,
-- agency_discount_amount, final_payable_amount) that /api/bookings/finalize and /api/wallet/pay write.
-- The browser also has no UPDATE or DELETE on bookings, so it can never flip a row to confirmed / paid afterwards.
-- (The table has no payment_status column: payment state is the `status` column, plus customer_details.paidWith / walletTx set by the server.)

alter table public.bookings enable row level security;

-- Defence in depth: even if a permissive policy is ever added by mistake, anon/authenticated hold no UPDATE/DELETE privilege.
revoke update, delete on public.bookings from anon, authenticated;

drop policy if exists "anon can insert bookings" on public.bookings;

do $$
declare
  guard text := '';
begin
  -- The server-bill columns only exist once supabase/agencies.sql has run; guard them only when present.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bookings' and column_name = 'agency_id') then
    guard := ' and agency_id is null and agency_offer_percent is null and gross_amount is null and agency_discount_amount is null and final_payable_amount is null';
  end if;
  execute 'create policy "anon can insert bookings" on public.bookings for insert to anon, authenticated '
       || 'with check (status = ''pending_payment'' and booking_ref like ''INT-%''' || guard || ')';
end $$;

-- Verify (expect one INSERT policy whose check contains status = 'pending_payment', and no other bookings policies for anon):
--   select policyname, roles, cmd, with_check from pg_policies where tablename = 'bookings';
