-- Payment proof for newspaper ad requests. Run AFTER 20261229_newspaper_ad_requests.sql. Safe to re-run.
-- Rows created before this migration (if any) get payment_amount 0, an empty reference/proof and 'pending_verification';
-- new rows must supply all three (the defaults are dropped below).
alter table public.newspaper_ad_requests
  add column if not exists payment_amount         numeric(12,2) not null default 0,
  add column if not exists payment_method         text,
  add column if not exists transaction_ref        text not null default '',
  add column if not exists payment_date           date,
  add column if not exists payment_screenshot_url text not null default '',
  add column if not exists payment_status         text not null default 'pending_verification',
  add column if not exists payment_verified_at    timestamptz,
  add column if not exists payment_note           text;

alter table public.newspaper_ad_requests
  alter column payment_amount drop default,
  alter column transaction_ref drop default,
  alter column payment_screenshot_url drop default;

alter table public.newspaper_ad_requests drop constraint if exists newspaper_ad_requests_pay_status_chk;
alter table public.newspaper_ad_requests add constraint newspaper_ad_requests_pay_status_chk
  check (payment_status in ('pending_verification','verified','rejected'));
alter table public.newspaper_ad_requests drop constraint if exists newspaper_ad_requests_pay_method_chk;
alter table public.newspaper_ad_requests add constraint newspaper_ad_requests_pay_method_chk
  check (payment_method is null or payment_method in ('UPI','Bank Transfer / NEFT / IMPS'));
alter table public.newspaper_ad_requests drop constraint if exists newspaper_ad_requests_pay_amount_chk;
alter table public.newspaper_ad_requests add constraint newspaper_ad_requests_pay_amount_chk check (payment_amount >= 0);

create index if not exists newspaper_ad_requests_pay_status_idx on public.newspaper_ad_requests (payment_status);
