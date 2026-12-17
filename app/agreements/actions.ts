"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type SaveResult = { ok: true; id: string; num: string } | { ok: false; error: string };

export async function saveAgreement(payload: unknown): Promise<SaveResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_agreement", { p: payload }).single<{ id: string; quote_number: string }>();
  if (error || !data) return { ok: false, error: error?.message ?? "Save failed" };
  revalidatePath("/");
  revalidatePath(`/agreements/${data.id}`);
  return { ok: true, id: data.id, num: data.quote_number };
}
