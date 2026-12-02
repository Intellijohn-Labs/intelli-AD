-- app_settings: small admin-managed key/value settings. Today it holds the AI provider choice under key 'ai_config'
-- ({ provider, model, temperature, imageModel }), written from /admin/settings/ai and read by the AI routes and Robo Assistant.
-- Safe to re-run in the Supabase SQL editor; on a project that already has the table this changes nothing except re-asserting the policy.
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- If the table was created earlier by hand without these columns, add what is missing.
alter table public.app_settings add column if not exists value jsonb not null default '{}'::jsonb;
alter table public.app_settings add column if not exists updated_at timestamptz not null default now();

alter table public.app_settings enable row level security;

-- Readable with the public key (the booking pages read non-secret settings such as the AI provider/model name).
-- NEVER store API keys or other secrets here: those live in public.app_secrets, which has RLS on and no policies.
drop policy if exists "settings are public" on public.app_settings;
create policy "settings are public" on public.app_settings for select to anon, authenticated using (true);

-- No insert/update/delete policy: writes happen only through the server's service-role key (admin routes).
