-- Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.
-- Lead content is private and stored only in Supabase.
create table if not exists public.sales_pipelines (
  guid uuid primary key,
  owner_guid uuid not null,
  record jsonb not null
);

create table if not exists public.sales_leads (
  guid uuid primary key,
  owner_guid uuid not null,
  pipeline_guid uuid not null references public.sales_pipelines(guid),
  record jsonb not null
);

create index if not exists sales_leads_pipeline_idx on public.sales_leads(pipeline_guid);
create index if not exists sales_leads_owner_idx on public.sales_leads(owner_guid);

create table if not exists public.sales_messages (
  guid uuid primary key,
  pipeline_guid uuid not null references public.sales_pipelines(guid),
  record jsonb not null
);

create index if not exists sales_messages_pipeline_idx on public.sales_messages(pipeline_guid);

create table if not exists public.sales_idempotency (
  owner_guid uuid not null,
  request_key uuid not null,
  pipeline_guid uuid not null references public.sales_pipelines(guid),
  primary key (owner_guid, request_key)
);

create table if not exists public.sales_creation_intents (
  owner_guid uuid not null,
  request_key uuid not null,
  record jsonb not null,
  primary key (owner_guid, request_key)
);

alter table public.sales_pipelines enable row level security;
alter table public.sales_leads enable row level security;
alter table public.sales_messages enable row level security;
alter table public.sales_idempotency enable row level security;
alter table public.sales_creation_intents enable row level security;

create policy "owners read own sales pipelines" on public.sales_pipelines for select using (owner_guid = auth.uid());
create policy "owners write own sales pipelines" on public.sales_pipelines for all using (owner_guid = auth.uid()) with check (owner_guid = auth.uid());
create policy "owners read own sales leads" on public.sales_leads for select using (owner_guid = auth.uid());
create policy "owners write own sales leads" on public.sales_leads for all using (owner_guid = auth.uid()) with check (owner_guid = auth.uid());

