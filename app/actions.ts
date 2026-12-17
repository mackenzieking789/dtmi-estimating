"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signIn(_prev: string | null, form: FormData): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) return "That email and password didn't match. Try again or ask an admin to reset it.";
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createAgreement() {
  const supabase = await createClient();
  const { data: d, error: e1 } = await supabase.from("pricing_defaults").select("*").single();
  if (e1 || !d) throw new Error("Pricing defaults are missing.");
  const { data, error } = await supabase
    .from("agreements")
    .insert({
      labor_cost: d.labor_cost,
      labor_margin_pct: d.labor_margin_pct,
      materials_margin_pct: d.materials_margin_pct,
      escalation_pct: d.escalation_pct,
      quote_valid_days: d.quote_valid_days,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/agreements/${data.id}`);
}

export async function cloneAgreement(form: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clone_agreement", { src: String(form.get("id")) });
  if (error) throw new Error(error.message);
  redirect(`/agreements/${data}`);
}
