-- DTMI Service Agreements: initial schema (from draft v0.4)
-- Catalog (asset types, checklist tasks, clauses, pricing defaults) is admin-maintained.
-- Agreements SNAPSHOT catalog values so editing the catalog never rewrites old quotes.

create type public.agreement_status as enum ('draft', 'sent', 'signed', 'expired', 'lost');
create type public.task_frequency  as enum ('monthly', 'quarterly', 'semiannual', 'annual');
create type public.coverage_level  as enum ('pm', 'pm_labor', 'full');

-- ---------- People ----------
create table public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  full_name   text not null default '',
  email       text,
  role        text not null default 'rep' check (role in ('rep', 'manager', 'admin')),
  created_at  timestamptz not null default now()
);

-- New auth users get a profile automatically (role 'rep').
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role helpers (security definer so policies don't recurse into profiles RLS)
create function public.current_role_name() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_role_name() in ('manager', 'admin'), false)
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_role_name() = 'admin', false)
$$;

-- ---------- Catalog ----------
create table public.asset_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  category    text,
  active      boolean not null default true,
  sort_order  int not null default 0
);

create table public.checklist_tasks (
  id             uuid primary key default gen_random_uuid(),
  asset_type_id  uuid not null references public.asset_types on delete cascade,
  description    text not null,
  frequency      public.task_frequency not null,
  default_months smallint[] not null default '{}',
  hours_per_unit numeric(6,2) not null,
  materials      text,
  default_on     boolean not null default true,
  sort_order     int not null default 0
);
create index on public.checklist_tasks (asset_type_id);

create table public.clauses (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  title       text not null,
  body        text not null,
  version     int not null default 1,
  active      boolean not null default true,
  sort_order  int not null default 0
);

create table public.pricing_defaults (
  id                   int primary key default 1 check (id = 1),
  labor_cost           numeric(10,2) not null,
  labor_margin_pct     numeric(5,2)  not null check (labor_margin_pct < 100),
  materials_margin_pct numeric(5,2)  not null check (materials_margin_pct < 100),
  escalation_pct       numeric(5,2)  not null default 0,
  quote_valid_days     int not null default 30
);
-- Placeholder numbers; change in the table editor or admin screen.
insert into public.pricing_defaults (labor_cost, labor_margin_pct, materials_margin_pct)
values (65, 45, 25);

create table public.material_prices (
  name       text primary key,
  unit_cost  numeric(10,2) not null
);

-- ---------- Customers ----------
create table public.customers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  crm_id     text,
  created_by uuid references public.profiles default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.sites (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null references public.customers on delete cascade,
  name          text not null,
  address       text,
  contact_name  text,
  contact_email text,
  contact_phone text
);
create index on public.sites (customer_id);

-- ---------- Agreements ----------
create sequence public.quote_number_seq;

create table public.agreements (
  id                   uuid primary key default gen_random_uuid(),
  quote_number         text not null unique
                       default ('SAQ-' || lpad(nextval('public.quote_number_seq')::text, 5, '0')),
  buildops_sa_number   text,
  owner_id             uuid not null default auth.uid() references public.profiles,
  site_id              uuid references public.sites,
  status               public.agreement_status not null default 'draft',
  cloned_from          uuid references public.agreements on delete set null,
  start_date           date,
  term_years           int not null default 1 check (term_years between 1 and 10),
  billing              text not null default 'quarterly',
  coverage             public.coverage_level not null default 'pm',
  quote_valid_days     int not null default 30,
  sent_at              timestamptz,
  labor_cost           numeric(10,2) not null,
  labor_margin_pct     numeric(5,2) not null check (labor_margin_pct < 100),
  materials_margin_pct numeric(5,2) not null check (materials_margin_pct < 100),
  escalation_pct       numeric(5,2) not null default 0,
  show_breakout        boolean not null default true,
  year1_price          numeric(12,2),
  terms_version        int,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index on public.agreements (owner_id);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create trigger agreements_touch before update on public.agreements
  for each row execute function public.touch_updated_at();

create table public.agreement_assets (
  id             uuid primary key default gen_random_uuid(),
  agreement_id   uuid not null references public.agreements on delete cascade,
  asset_type_id  uuid not null references public.asset_types,
  qty            int not null default 1 check (qty > 0),
  sort_order     int not null default 0
);
create index on public.agreement_assets (agreement_id);

create table public.agreement_units (
  id                 uuid primary key default gen_random_uuid(),
  agreement_asset_id uuid not null references public.agreement_assets on delete cascade,
  tag                text,
  model              text,
  serial             text,
  sort_order         int not null default 0
);
create index on public.agreement_units (agreement_asset_id);

create table public.agreement_asset_tasks (
  id                 uuid primary key default gen_random_uuid(),
  agreement_asset_id uuid not null references public.agreement_assets on delete cascade,
  task_id            uuid references public.checklist_tasks on delete set null,
  description        text not null,
  frequency          public.task_frequency,
  months             smallint[] not null,
  hours_per_unit     numeric(6,2) not null,
  materials          text,
  sort_order         int not null default 0
);
create index on public.agreement_asset_tasks (agreement_asset_id);

create table public.agreement_materials (
  agreement_id  uuid not null references public.agreements on delete cascade,
  asset_type_id uuid not null references public.asset_types,
  name          text not null,
  qty_auto      numeric(10,2) not null,
  qty_override  numeric(10,2),
  unit_cost     numeric(10,2),
  primary key (agreement_id, asset_type_id, name)
);

create table public.agreement_custom_items (
  id            uuid primary key default gen_random_uuid(),
  agreement_id  uuid not null references public.agreements on delete cascade,
  description   text not null,
  cost          numeric(12,2) not null default 0,
  sort_order    int not null default 0
);
create index on public.agreement_custom_items (agreement_id);

create table public.agreement_extra_labor (
  id             uuid primary key default gen_random_uuid(),
  agreement_id   uuid not null references public.agreements on delete cascade,
  description    text not null,
  hours_per_year numeric(8,2) not null default 0,
  sort_order     int not null default 0
);
create index on public.agreement_extra_labor (agreement_id);

create table public.agreement_years (
  agreement_id  uuid not null references public.agreements on delete cascade,
  year_number   int not null check (year_number >= 1),
  manual_amount numeric(12,2),
  primary key (agreement_id, year_number)
);

-- ---------- Row level security ----------
create function public.can_access_agreement(a_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agreements a
    where a.id = a_id and (a.owner_id = auth.uid() or public.is_manager())
  )
$$;

create function public.can_access_agreement_asset(aa_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agreement_assets aa
    where aa.id = aa_id and public.can_access_agreement(aa.agreement_id)
  )
$$;

alter table public.profiles               enable row level security;
alter table public.asset_types            enable row level security;
alter table public.checklist_tasks        enable row level security;
alter table public.clauses                enable row level security;
alter table public.pricing_defaults       enable row level security;
alter table public.material_prices        enable row level security;
alter table public.customers              enable row level security;
alter table public.sites                  enable row level security;
alter table public.agreements             enable row level security;
alter table public.agreement_assets       enable row level security;
alter table public.agreement_units        enable row level security;
alter table public.agreement_asset_tasks  enable row level security;
alter table public.agreement_materials    enable row level security;
alter table public.agreement_custom_items enable row level security;
alter table public.agreement_extra_labor  enable row level security;
alter table public.agreement_years        enable row level security;

-- Profiles: everyone signed in can see names (for "owner" columns); edit own name; admins manage roles.
create policy "read profiles" on public.profiles for select to authenticated using (true);
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and role = public.current_role_name());
create policy "admin manages profiles" on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Catalog: everyone signed in reads; admins write.
do $$
declare t text;
begin
  foreach t in array array['asset_types','checklist_tasks','clauses','pricing_defaults','material_prices'] loop
    execute format('create policy "read catalog" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "admin writes catalog" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- Customers and sites are shared across reps.
create policy "read customers" on public.customers for select to authenticated using (true);
create policy "add customers" on public.customers for insert to authenticated with check (true);
create policy "edit customers" on public.customers for update to authenticated
  using (created_by = (select auth.uid()) or public.is_manager());
create policy "read sites" on public.sites for select to authenticated using (true);
create policy "add sites" on public.sites for insert to authenticated with check (true);
create policy "edit sites" on public.sites for update to authenticated using (true);

-- Agreements: reps see/edit their own; managers and admins see/edit all.
create policy "own or manager" on public.agreements for all to authenticated
  using (owner_id = (select auth.uid()) or public.is_manager())
  with check (owner_id = (select auth.uid()) or public.is_manager());

do $$
declare t text;
begin
  foreach t in array array['agreement_assets','agreement_materials','agreement_custom_items','agreement_extra_labor','agreement_years'] loop
    execute format('create policy "via agreement" on public.%I for all to authenticated using (public.can_access_agreement(agreement_id)) with check (public.can_access_agreement(agreement_id))', t);
  end loop;
  foreach t in array array['agreement_units','agreement_asset_tasks'] loop
    execute format('create policy "via agreement asset" on public.%I for all to authenticated using (public.can_access_agreement_asset(agreement_asset_id)) with check (public.can_access_agreement_asset(agreement_asset_id))', t);
  end loop;
end $$;

grant usage on sequence public.quote_number_seq to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------- Clone an agreement (new SAQ number, owned by the caller, status draft) ----------
create function public.clone_agreement(src uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
  r record;
  new_asset uuid;
begin
  if not public.can_access_agreement(src) then
    raise exception 'not allowed';
  end if;

  insert into public.agreements (owner_id, site_id, cloned_from, start_date, term_years, billing, coverage,
    quote_valid_days, labor_cost, labor_margin_pct, materials_margin_pct, escalation_pct,
    show_breakout, year1_price, terms_version)
  select auth.uid(), site_id, id, start_date, term_years, billing, coverage,
    quote_valid_days, labor_cost, labor_margin_pct, materials_margin_pct, escalation_pct,
    show_breakout, year1_price, terms_version
  from public.agreements where id = src
  returning id into new_id;

  for r in select * from public.agreement_assets where agreement_id = src loop
    insert into public.agreement_assets (agreement_id, asset_type_id, qty, sort_order)
    values (new_id, r.asset_type_id, r.qty, r.sort_order) returning id into new_asset;

    insert into public.agreement_asset_tasks (agreement_asset_id, task_id, description, frequency, months,
      hours_per_unit, materials, sort_order)
    select new_asset, task_id, description, frequency, months, hours_per_unit, materials, sort_order
    from public.agreement_asset_tasks where agreement_asset_id = r.id;
    -- units (tag/model/serial) are site-specific, so they are not cloned
  end loop;

  insert into public.agreement_materials (agreement_id, asset_type_id, name, qty_auto, qty_override, unit_cost)
  select new_id, asset_type_id, name, qty_auto, qty_override, unit_cost
  from public.agreement_materials where agreement_id = src;

  insert into public.agreement_custom_items (agreement_id, description, cost, sort_order)
  select new_id, description, cost, sort_order from public.agreement_custom_items where agreement_id = src;

  insert into public.agreement_extra_labor (agreement_id, description, hours_per_year, sort_order)
  select new_id, description, hours_per_year, sort_order from public.agreement_extra_labor where agreement_id = src;

  insert into public.agreement_years (agreement_id, year_number, manual_amount)
  select new_id, year_number, manual_amount from public.agreement_years where agreement_id = src;

  return new_id;
end $$;

revoke execute on function public.clone_agreement(uuid) from public, anon;
grant execute on function public.clone_agreement(uuid) to authenticated;
