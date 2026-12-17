-- Move RLS helper functions out of the API-exposed public schema so they can't be
-- called via /rest/v1/rpc. Policies reference them by OID, so they keep working.
create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.current_role_name() set schema private;
alter function public.is_manager() set schema private;
alter function public.is_admin() set schema private;
alter function public.can_access_agreement(uuid) set schema private;
alter function public.can_access_agreement_asset(uuid) set schema private;

create or replace function private.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.current_role_name() in ('manager', 'admin'), false)
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.current_role_name() = 'admin', false)
$$;

create or replace function private.can_access_agreement(a_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agreements a
    where a.id = a_id and (a.owner_id = auth.uid() or private.is_manager())
  )
$$;

create or replace function private.can_access_agreement_asset(aa_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agreement_assets aa
    where aa.id = aa_id and private.can_access_agreement(aa.agreement_id)
  )
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

create or replace function public.clone_agreement(src uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
  r record;
  new_asset uuid;
begin
  if not private.can_access_agreement(src) then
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
