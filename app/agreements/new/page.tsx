import { createClient } from "@/lib/supabase/server";
import { loadCatalog, loadMe } from "@/lib/catalog";
import { AGREEMENT_SELECT, blankAgreement, fromDb } from "@/lib/agreement";
import { Header } from "../../header";
import { Builder } from "../builder";

// New agreement, or a copy of an existing one (?from=<id>). Nothing is saved, and no
// SAQ number is used, until the rep clicks Save.
export default async function NewAgreement({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const supabase = await createClient();
  const [me, { catalog, order, defaults, terms }] = await Promise.all([loadMe(supabase), loadCatalog(supabase)]);

  let initial = blankAgreement(defaults, me.name);
  if (from) {
    const { data } = await supabase.from("agreements").select(AGREEMENT_SELECT).eq("id", from).maybeSingle();
    if (data) {
      const src = fromDb(data, me.name);
      initial = {
        ...src, id: null, num: "", status: "draft", sentAt: null, start: "", clonedFrom: src.id,
        cust: { ...src.cust, name: src.cust.name ? src.cust.name + " (copy)" : "" },
      };
    }
  }

  return (
    <>
      <Header name={me.name} />
      <Builder initial={initial} catalog={catalog} order={order} terms={terms} />
    </>
  );
}
