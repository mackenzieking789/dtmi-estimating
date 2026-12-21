import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadMe } from "@/lib/catalog";
import { money } from "@/lib/agreement";
import { Header } from "./header";

const FILTERS = ["all", "draft", "sent", "signed", "expired"] as const;

const ago = (s: string) => {
  const d = Math.round((Date.now() - new Date(s).getTime()) / 864e5);
  return d < 1 ? "Today" : d < 2 ? "Yesterday" : d < 45 ? `${d} days ago` : new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export default async function Landing({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  const { f = "all", q = "" } = await searchParams;
  const supabase = await createClient();
  const me = await loadMe(supabase);
  const isManager = me.role === "manager" || me.role === "admin";

  const { data } = await supabase
    .from("agreements")
    .select("id, quote_number, status, year1_price, term_years, updated_at, owner_id, customer_name, site_name, profiles(full_name), agreement_assets(agreement_units(model, serial))")
    .order("updated_at", { ascending: false });
  const all = data ?? [];
  const sum = (s: string[]) => all.filter((a) => s.includes(a.status)).reduce((p, a) => p + Number(a.year1_price || 0), 0);
  const count = (s: string) => all.filter((a) => a.status === s).length;
  const needle = q.toLowerCase();
  const rows = all.filter((a) =>
    (f === "all" || a.status === f) &&
    (!needle || `${a.customer_name} ${a.site_name} ${a.quote_number}`.toLowerCase().includes(needle)));
  const first = me.name.split(" ")[0];
  const href = (nf: string) => `/?f=${nf}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <>
      <Header name={me.name} />
      <main className="wrap">
        <div className="top">
          <div>
            <p className="hint" style={{ margin: "0 0 6px" }}>Welcome back, {first}</p>
            <h1>{isManager ? "All service agreements" : "Your service agreements"}</h1>
          </div>
          <Link href="/agreements/new" className="btn" style={{ fontSize: 16, minHeight: 48 }}>+ New service agreement</Link>
        </div>

        <div className="kpis">
          <div className="kpi on"><small>Signed, annual value</small><b>{money(sum(["signed"]))}</b></div>
          <div className="kpi"><small>Open pipeline, year 1</small><b>{money(sum(["sent", "draft"]))}</b></div>
          <div className="kpi"><small>Drafts</small><b>{count("draft")}</b></div>
          <div className="kpi"><small>Awaiting signature</small><b>{count("sent")}</b></div>
        </div>

        <div className="panel">
          <form className="filters" action="/">
            <input type="hidden" name="f" value={f} />
            <input name="q" type="search" placeholder="Search customer, site or quote number" defaultValue={q} aria-label="Search agreements" />
            <div className="chips">
              {FILTERS.map((x) => (
                <Link key={x} href={href(x)} className={`chip ${f === x ? "on" : ""}`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none", color: "inherit" }}>
                  {x[0].toUpperCase() + x.slice(1)}
                </Link>
              ))}
            </div>
          </form>
          {rows.length ? (
            <div className="scroll">
              <table className="stack">
                <thead>
                  <tr><th>Customer and site</th><th>Quote</th>{isManager && <th>Rep</th>}<th>Status</th><th className="num">Year 1</th><th>Term</th><th>Equipment data</th><th>Updated</th><th /></tr>
                </thead>
                <tbody>
                  {rows.map((a) => {
                    const units = (a.agreement_assets ?? []).flatMap((x) => x.agreement_units ?? []);
                    const done = units.filter((u) => u.model?.trim() && u.serial?.trim()).length;
                    const owner = a.profiles as unknown as { full_name?: string } | null;
                    return (
                      <tr key={a.id}>
                        <td data-l="Customer and site" className="cust"><b>{a.customer_name || "Untitled customer"}</b><small>{a.site_name}</small></td>
                        <td data-l="Quote">{a.quote_number}</td>
                        {isManager && <td data-l="Rep">{owner?.full_name ?? ""}</td>}
                        <td data-l="Status"><span className={`badge ${a.status}`}>{a.status[0].toUpperCase() + a.status.slice(1)}</span></td>
                        <td data-l="Year 1" className="num">{money(Number(a.year1_price || 0))}</td>
                        <td data-l="Term">{a.term_years} yr</td>
                        <td data-l="Equipment data"><span className={`pill ${done === units.length && units.length ? "ok" : ""}`}>{done} of {units.length} units</span></td>
                        <td data-l="Updated">{ago(a.updated_at)}</td>
                        <td className="acts">
                          <Link href={`/agreements/${a.id}`} className="lnk">Edit</Link>
                          <Link href={`/agreements/new?from=${a.id}`} className="lnk">Clone</Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">{all.length ? "No agreements match. Try another filter, or start a new one." : "No agreements yet. Start one with “+ New service agreement”."}</div>
          )}
        </div>
        <p className="note">Equipment data counts units with both model and serial. Checklists and pricing defaults are placeholders until the service team&apos;s checklists are loaded.</p>
      </main>
    </>
  );
}
