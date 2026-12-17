import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { money, shortDate } from "@/lib/format";
import { Header } from "./header";
import { cloneAgreement, createAgreement } from "./actions";

export default async function Landing() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub as string;

  const [{ data: me }, { data: rows }] = await Promise.all([
    supabase.from("profiles").select("full_name, email, role").eq("id", userId).single(),
    supabase
      .from("agreements")
      .select("id, quote_number, status, year1_price, updated_at, owner_id, sites(name, customers(name)), profiles(full_name)")
      .order("updated_at", { ascending: false }),
  ]);

  const list = rows ?? [];
  const mine = list.filter((r) => r.owner_id === userId);
  const isManager = me?.role === "manager" || me?.role === "admin";
  const count = (s: string) => mine.filter((r) => r.status === s).length;

  return (
    <>
      <Header name={me?.full_name || me?.email || "Signed in"} />
      <main className="wrap">
        <div className="top">
          <h1>{isManager ? "All service agreements" : "Your service agreements"}</h1>
          <form action={createAgreement}>
            <button className="btn">+ New service agreement</button>
          </form>
        </div>

        <div className="kpis">
          <div className="kpi on"><b>{mine.length}</b><small>Your agreements</small></div>
          <div className="kpi"><b>{count("draft")}</b><small>Drafts</small></div>
          <div className="kpi"><b>{count("sent")}</b><small>Sent</small></div>
          <div className="kpi"><b>{count("signed")}</b><small>Signed</small></div>
        </div>

        <div className="panel">
          {list.length === 0 ? (
            <p className="empty">No agreements yet. Start one with “+ New service agreement”.</p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Quote</th>
                    <th>Customer / site</th>
                    {isManager && <th>Rep</th>}
                    <th>Status</th>
                    <th className="num">Year 1</th>
                    <th>Updated</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const site = r.sites as any;
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const owner = r.profiles as any;
                    return (
                      <tr key={r.id}>
                        <td><Link href={`/agreements/${r.id}`} className="lnk">{r.quote_number}</Link></td>
                        <td className="cust">
                          <b>{site?.customers?.name ?? "No customer yet"}</b>
                          <small>{site?.name ?? ""}</small>
                        </td>
                        {isManager && <td>{owner?.full_name ?? ""}</td>}
                        <td><span className={`badge ${r.status}`}>{r.status}</span></td>
                        <td className="num">{money(r.year1_price)}</td>
                        <td>{shortDate(r.updated_at)}</td>
                        <td className="acts">
                          <Link href={`/agreements/${r.id}`} className="lnk">Edit</Link>
                          <form action={cloneAgreement} className="inline">
                            <input type="hidden" name="id" value={r.id} />
                            <button className="lnk">Clone</button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
