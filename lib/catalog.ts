import type { Catalog, PricingDefaults } from "./agreement";
import type { createClient } from "./supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export async function loadCatalog(supabase: Client) {
  const [{ data: types }, { data: tasks }, { data: defaults }, { data: clauses }] = await Promise.all([
    supabase.from("asset_types").select("id, name").eq("active", true).order("sort_order").order("name"),
    supabase.from("checklist_tasks").select("id, asset_type_id, description, frequency, default_months, hours_per_unit, materials, default_on, sort_order").order("sort_order"),
    supabase.from("pricing_defaults").select("*").single(),
    supabase.from("clauses").select("code, body").eq("active", true).order("sort_order"),
  ]);
  const catalog: Catalog = {};
  const order: string[] = [];
  (types ?? []).forEach((t) => { catalog[t.id] = { name: t.name, tasks: [] }; order.push(t.id); });
  (tasks ?? []).forEach((k) => { if (k.default_on) catalog[k.asset_type_id]?.tasks.push(k); });
  return { catalog, order, defaults: defaults as PricingDefaults, terms: (clauses ?? []).map((c) => c.body as string) };
}

export async function loadMe(supabase: Client) {
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims.sub as string;
  const { data } = await supabase.from("profiles").select("full_name, email, role").eq("id", id).single();
  return { id, name: data?.full_name || data?.email || "Account manager", role: data?.role ?? "rep" };
}
