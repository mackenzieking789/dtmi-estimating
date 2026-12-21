-- Builder support: customer details snapshotted on the agreement, an atomic save
-- function, and a PLACEHOLDER catalog (from the prototype) until the service team's
-- checklist workbook is filled in.

alter table public.agreements
  add column customer_name text not null default '',
  add column site_name     text not null default '',
  add column site_address  text not null default '',
  add column contact_name  text not null default '',
  add column contact_email text not null default '',
  add column contact_phone text not null default '';
alter table public.agreements alter column billing set default 'Quarterly';
alter table public.agreements alter column term_years set default 3;

-- Save the whole builder state in one transaction. Runs as the caller, so RLS applies.
-- p.id null = new agreement (gets the next SAQ number). Children are replaced wholesale.
create function public.save_agreement(p jsonb)
returns table (id uuid, quote_number text)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  a_id uuid := nullif(p->>'id', '')::uuid;
  x jsonb; u jsonb; k jsonb;
  aa_id uuid;
  i int; j int;
begin
  if a_id is null then
    insert into public.agreements (labor_cost, labor_margin_pct, materials_margin_pct)
    values ((p->>'labor_cost')::numeric, (p->>'labor_margin_pct')::numeric, (p->>'materials_margin_pct')::numeric)
    returning agreements.id into a_id;
  end if;

  update public.agreements a set
    customer_name        = coalesce(p->>'customer_name', ''),
    site_name            = coalesce(p->>'site_name', ''),
    site_address         = coalesce(p->>'site_address', ''),
    contact_name         = coalesce(p->>'contact_name', ''),
    contact_email        = coalesce(p->>'contact_email', ''),
    contact_phone        = coalesce(p->>'contact_phone', ''),
    start_date           = nullif(p->>'start_date', '')::date,
    term_years           = (p->>'term_years')::int,
    billing              = p->>'billing',
    coverage             = (p->>'coverage')::public.coverage_level,
    quote_valid_days     = (p->>'quote_valid_days')::int,
    labor_cost           = (p->>'labor_cost')::numeric,
    labor_margin_pct     = (p->>'labor_margin_pct')::numeric,
    materials_margin_pct = (p->>'materials_margin_pct')::numeric,
    escalation_pct       = (p->>'escalation_pct')::numeric,
    show_breakout        = (p->>'show_breakout')::boolean,
    year1_price          = (p->>'year1_price')::numeric,
    cloned_from          = coalesce(a.cloned_from, nullif(p->>'cloned_from', '')::uuid),
    status               = coalesce(nullif(p->>'status', '')::public.agreement_status, a.status),
    sent_at              = case when p->>'status' = 'sent' then coalesce(a.sent_at, now()) else a.sent_at end
  where a.id = a_id;
  if not found then raise exception 'agreement not found or not allowed'; end if;

  delete from public.agreement_assets       where agreement_id = a_id;
  delete from public.agreement_materials    where agreement_id = a_id;
  delete from public.agreement_custom_items where agreement_id = a_id;
  delete from public.agreement_extra_labor  where agreement_id = a_id;
  delete from public.agreement_years        where agreement_id = a_id;

  i := 0;
  for x in select * from jsonb_array_elements(coalesce(p->'assets', '[]')) loop
    insert into public.agreement_assets (agreement_id, asset_type_id, qty, sort_order)
    values (a_id, (x->>'asset_type_id')::uuid, greatest(jsonb_array_length(x->'units'), 1), i)
    returning agreement_assets.id into aa_id;
    j := 0;
    for u in select * from jsonb_array_elements(coalesce(x->'units', '[]')) loop
      insert into public.agreement_units (agreement_asset_id, tag, model, serial, sort_order)
      values (aa_id, u->>'tag', u->>'model', u->>'serial', j);
      j := j + 1;
    end loop;
    j := 0;
    for k in select * from jsonb_array_elements(coalesce(x->'tasks', '[]')) loop
      insert into public.agreement_asset_tasks (agreement_asset_id, task_id, description, frequency, months,
        hours_per_unit, materials, sort_order)
      values (aa_id, nullif(k->>'task_id', '')::uuid, coalesce(k->>'description', ''),
        nullif(k->>'frequency', '')::public.task_frequency,
        coalesce((select array_agg(v::smallint) from jsonb_array_elements_text(k->'months') v), '{}'),
        coalesce((k->>'hours_per_unit')::numeric, 0), k->>'materials', j);
      j := j + 1;
    end loop;
    i := i + 1;
  end loop;

  insert into public.agreement_materials (agreement_id, asset_type_id, name, qty_auto, qty_override, unit_cost)
  select a_id, (m->>'asset_type_id')::uuid, m->>'name', (m->>'qty_auto')::numeric,
         nullif(m->>'qty_override', '')::numeric, nullif(m->>'unit_cost', '')::numeric
  from jsonb_array_elements(coalesce(p->'materials', '[]')) m;

  insert into public.agreement_custom_items (agreement_id, description, cost, sort_order)
  select a_id, coalesce(c->>'description', ''), coalesce((c->>'cost')::numeric, 0), (ord - 1)::int
  from jsonb_array_elements(coalesce(p->'custom', '[]')) with ordinality as t(c, ord);

  insert into public.agreement_extra_labor (agreement_id, description, hours_per_year, sort_order)
  select a_id, coalesce(e->>'description', ''), coalesce((e->>'hours_per_year')::numeric, 0), (ord - 1)::int
  from jsonb_array_elements(coalesce(p->'extra', '[]')) with ordinality as t(e, ord);

  insert into public.agreement_years (agreement_id, year_number, manual_amount)
  select a_id, (y->>'year_number')::int, (y->>'manual_amount')::numeric
  from jsonb_array_elements(coalesce(p->'years', '[]')) y
  where (y->>'manual_amount')::numeric > 0;

  return query select a.id, a.quote_number from public.agreements a where a.id = a_id;
end $$;

revoke execute on function public.save_agreement(jsonb) from public, anon;
grant execute on function public.save_agreement(jsonb) to authenticated;

-- ---------- PLACEHOLDER catalog (prototype values; replace with service team's workbook) ----------
insert into public.asset_types (name, category, sort_order) values
  ('Air-cooled chiller',  'Chillers', 1),
  ('Water-cooled chiller','Chillers', 2),
  ('Rooftop unit',        'Packaged', 3),
  ('Air handling unit',   'Air side', 4),
  ('Cooling tower',       'Heat rejection', 5),
  ('Boiler',              'Heating', 6),
  ('VRF outdoor unit',    'VRF', 7),
  ('Pump',                'Hydronic', 8);

insert into public.checklist_tasks (asset_type_id, description, frequency, default_months, hours_per_unit, materials, sort_order)
select t.id, v.d, v.f::public.task_frequency, v.m::smallint[], v.h, nullif(v.mat, ''), v.o
from (values
  ('Air-cooled chiller','Operational check, log pressures and temps','monthly','{1,2,3,4,5,6,7,8,9,10,11,12}',0.75,'',1),
  ('Air-cooled chiller','Refrigerant leak test','quarterly','{3,6,9,12}',1,'',2),
  ('Air-cooled chiller','Clean condenser coils','semiannual','{4,10}',2,'coil cleaner',3),
  ('Air-cooled chiller','Electrical: tighten connections, inspect contactors','annual','{4}',1.5,'',4),
  ('Air-cooled chiller','Compressor oil analysis','annual','{4}',0.5,'oil sample kit',5),
  ('Water-cooled chiller','Operational check, log pressures and temps','monthly','{1,2,3,4,5,6,7,8,9,10,11,12}',1,'',1),
  ('Water-cooled chiller','Refrigerant leak test','quarterly','{3,6,9,12}',1,'',2),
  ('Water-cooled chiller','Brush condenser tubes','annual','{4}',6,'tube brushes',3),
  ('Water-cooled chiller','Compressor oil analysis','annual','{4}',0.5,'oil sample kit',4),
  ('Water-cooled chiller','Electrical inspection','annual','{4}',1.5,'',5),
  ('Rooftop unit','Replace filters','quarterly','{3,6,9,12}',0.5,'filters',1),
  ('Rooftop unit','Inspect and adjust belts','quarterly','{3,6,9,12}',0.25,'belts',2),
  ('Rooftop unit','Check refrigerant circuit and operation','semiannual','{4,10}',0.75,'',3),
  ('Rooftop unit','Inspect economizer and dampers','semiannual','{4,10}',0.5,'',4),
  ('Rooftop unit','Clean condenser and evaporator coils','annual','{4}',1,'coil cleaner',5),
  ('Rooftop unit','Heat section and gas train inspection','annual','{4}',0.75,'',6),
  ('Air handling unit','Replace filters','quarterly','{3,6,9,12}',0.75,'filters',1),
  ('Air handling unit','Lubricate bearings, inspect belts','quarterly','{3,6,9,12}',0.5,'belts, grease',2),
  ('Air handling unit','Clean and treat drain pan','semiannual','{4,10}',0.5,'pan tablets',3),
  ('Air handling unit','Inspect and clean coils','annual','{4}',1.5,'coil cleaner',4),
  ('Air handling unit','VFD inspection','annual','{4}',0.5,'',5),
  ('Cooling tower','Inspect basin, fill and nozzles','monthly','{1,2,3,4,5,6,7,8,9,10,11,12}',0.5,'',1),
  ('Cooling tower','Gearbox oil level and fan check','quarterly','{3,6,9,12}',0.5,'gear oil',2),
  ('Cooling tower','Drain and clean basin','semiannual','{4,10}',3,'',3),
  ('Boiler','Safety and operating controls test','semiannual','{4,10}',1,'',1),
  ('Boiler','Combustion analysis and tune-up','annual','{4}',1.5,'gaskets',2),
  ('Boiler','Burner and ignition inspection','annual','{4}',1,'',3),
  ('VRF outdoor unit','Operational check and diagnostics','quarterly','{3,6,9,12}',0.75,'',1),
  ('VRF outdoor unit','Refrigerant leak check','semiannual','{4,10}',0.5,'',2),
  ('VRF outdoor unit','Clean outdoor coil','annual','{4}',1,'coil cleaner',3),
  ('Pump','Inspect seals and bearings','quarterly','{3,6,9,12}',0.25,'',1),
  ('Pump','Lubricate','quarterly','{3,6,9,12}',0.25,'grease',2),
  ('Pump','Alignment and vibration check','annual','{4}',0.75,'',3)
) as v(type, d, f, m, h, mat, o)
join public.asset_types t on t.name = v.type;

-- Match the placeholder pricing leadership saw in the prototype.
update public.pricing_defaults set labor_cost = 62, labor_margin_pct = 45, materials_margin_pct = 20;
