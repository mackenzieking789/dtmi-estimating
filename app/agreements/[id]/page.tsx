import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadCatalog, loadMe } from "@/lib/catalog";
import { AGREEMENT_SELECT, fromDb } from "@/lib/agreement";
import { Header } from "../../header";
import { Builder } from "../builder";

export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [me, { catalog, order, terms }, { data }] = await Promise.all([
    loadMe(supabase),
    loadCatalog(supabase),
    supabase.from("agreements").select(AGREEMENT_SELECT).eq("id", id).maybeSingle(),
  ]);
  if (!data) notFound();
  const owner = data.profiles as { full_name?: string; email?: string } | null;
  const initial = fromDb(data, owner?.full_name || owner?.email || me.name);

  return (
    <>
      <Header name={me.name} />
      <Builder initial={initial} catalog={catalog} order={order} terms={terms} />
    </>
  );
}
