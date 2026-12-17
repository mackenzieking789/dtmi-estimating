import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { shortDate } from "@/lib/format";
import { Header } from "../../header";

export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const [{ data: me }, { data: a }] = await Promise.all([
    supabase.from("profiles").select("full_name, email").eq("id", claims?.claims.sub as string).single(),
    supabase.from("agreements").select("*").eq("id", id).maybeSingle(),
  ]);
  if (!a) notFound();

  return (
    <>
      <Header name={me?.full_name || me?.email || "Signed in"} />
      <main className="wrap">
        <div className="top">
          <div>
            <Link href="/" className="lnk">← All agreements</Link>
            <h1>{a.quote_number}</h1>
          </div>
          <span className={`badge ${a.status}`}>{a.status}</span>
        </div>
        <div className="panel" style={{ padding: 24 }}>
          <p>Created {shortDate(a.created_at)}. Labor cost ${a.labor_cost}/hr, labor margin {a.labor_margin_pct}%, materials margin {a.materials_margin_pct}%.</p>
          <p className="hint">The full builder (customer, equipment, checklists, pricing, quote) is being ported from the prototype next.</p>
        </div>
      </main>
    </>
  );
}
