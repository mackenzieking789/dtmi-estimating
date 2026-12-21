"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  type Agreement, type Asset, type Billing, type Catalog, type Coverage, type Freq, type Task,
  COV, DEFM, FN, MN, MONTHS, PER, blankUnit, calc, fOf, fWhen, fmtD, mkAsset, money, pr, stdTasks, toPayload, unitsDone,
} from "@/lib/agreement";
import { saveAgreement } from "./actions";

const STEPS = ["Customer", "Equipment", "Pricing"];
const num = (v: string) => Number(v) || 0;

export function Builder({ initial, catalog, order, terms }: { initial: Agreement; catalog: Catalog; order: string[]; terms: string[] }) {
  const router = useRouter();
  const [a, setA] = useState<Agreement>(initial);
  const [step, setStep] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "units" | "word">(null);
  const [dirty, setDirty] = useState(false);
  const [saving, startSave] = useTransition();
  const [addType, setAddType] = useState(order[0] ?? "");

  const c = useMemo(() => calc(a), [a]);
  const typeName = (id: string) => catalog[id]?.name ?? "Equipment";

  // Mutate a deep copy, so handlers read like the prototype.
  const up = (fn: (d: Agreement) => void) => {
    setA((prev) => { const d = structuredClone(prev); fn(d); return d; });
    setDirty(true);
  };
  const upAsset = (uidv: string, fn: (x: Asset) => void) => up((d) => { const x = d.assets.find((v) => v.uid === uidv); if (x) fn(x); });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = (status?: "sent") =>
    startSave(async () => {
      const r = await saveAgreement(toPayload(a, status));
      if (!r.ok) { setToast("Couldn't save: " + r.error); return; }
      setDirty(false);
      const wasNew = !a.id;
      setA((p) => ({ ...p, id: r.id, num: r.num, status: status ?? p.status, sentAt: status === "sent" ? p.sentAt ?? new Date().toISOString() : p.sentAt }));
      setToast(status === "sent" ? `${r.num} marked as sent and signed by ${a.ownerName}` : `Draft saved as ${r.num}`);
      if (wasNew) router.replace(`/agreements/${r.id}`, { scroll: false });
      else router.refresh();
    });

  const markSent = () => {
    const u = unitsDone(a);
    if (u.d < u.n) setDialog("units");
    else save("sent");
  };

  const nav = (
    <div className="nav2">
      {step ? <button className="btn ghost" type="button" onClick={() => setStep(step - 1)}>Back</button> : <span />}
      {step < STEPS.length - 1
        ? <button className="btn" type="button" onClick={() => setStep(step + 1)}>Next: {STEPS[step + 1]}</button>
        : <button className="btn" type="button" onClick={() => save()} disabled={saving}>Save draft</button>}
    </div>
  );

  const custField = (k: keyof Agreement["cust"], label: string, type = "text") => (
    <label>{label}<input type={type} value={a.cust[k]} onChange={(e) => up((d) => { d.cust[k] = e.target.value; })} /></label>
  );

  return (
    <main className="wrap">
      <div className="bhead">
        <div>
          <Link href="/" className="lnk" style={{ paddingLeft: 0 }}>← All agreements</Link>
          <h1>{a.cust.name || "New service agreement"}</h1>
        </div>
        <div className="r">
          <button className="btn ghost" type="button" onClick={() => setDialog("word")}>Export to Word</button>
          <button className="btn ghost" type="button" onClick={markSent} disabled={saving}>Mark as sent</button>
          <button className="btn" type="button" onClick={() => save()} disabled={saving}>{saving ? "Saving…" : "Save draft"}</button>
        </div>
      </div>

      <div className="steps" role="tablist">
        {STEPS.map((s, i) => (
          <button key={s} type="button" role="tab" aria-selected={step === i} className={`step ${step === i ? "on" : ""}`} onClick={() => setStep(i)}>
            <em>{i + 1}</em>{s}
          </button>
        ))}
      </div>

      <div className="grid">
        <div className="panel" id="form">
          {step === 0 && (
            <>
              <div className="sec">
                <h3>Customer and site</h3>
                <div className="f2">{custField("name", "Customer")}{custField("site", "Site or building")}</div>
                {custField("addr", "Site address")}
                <div className="f2">{custField("contact", "Contact name")}{custField("email", "Contact email", "email")}{custField("phone", "Contact phone", "tel")}</div>
                <h3>Agreement</h3>
                <div className="f2">
                  <label>Quote number<input value={a.num || "Assigned on first save"} readOnly /></label>
                  <label>Start date<input type="date" value={a.start} onChange={(e) => up((d) => { d.start = e.target.value; })} /></label>
                  <label>Term
                    <select value={a.term} onChange={(e) => up((d) => { d.term = num(e.target.value); d.yrs = d.yrs.slice(0, d.term); })}>
                      {[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{y} year{y > 1 ? "s" : ""}</option>)}
                    </select>
                  </label>
                  <label>Billing
                    <select value={a.billing} onChange={(e) => up((d) => { d.billing = e.target.value as Billing; })}>
                      {Object.keys(PER).map((b) => <option key={b}>{b}</option>)}
                    </select>
                  </label>
                  <label>Days until quote expires<input type="number" min={1} step={1} value={a.exp} onChange={(e) => up((d) => { d.exp = num(e.target.value); })} /></label>
                </div>
                <p className="hint" style={{ margin: 0 }}>SAQ numbers are quote numbers. BuildOps assigns the real SA number once the agreement is approved and entered.</p>
              </div>
              {nav}
            </>
          )}

          {step === 1 && (
            <>
              <div className="sec">
                <h3>Equipment and checklists</h3>
                <p className="hint" style={{ margin: 0 }}>Each equipment type brings its standard checklist. Remove tasks or add custom ones for this customer only. Frequency picks default months; click months to choose exactly when each task happens. Model and serial for every unit, please: ops reads this table.</p>
                <div className="addrow">
                  <select value={addType} onChange={(e) => setAddType(e.target.value)} aria-label="Equipment type">
                    {order.map((id) => <option key={id} value={id}>{catalog[id].name}</option>)}
                  </select>
                  <button className="btn" type="button" onClick={() => up((d) => { d.assets.push(mkAsset(catalog, addType)); })}>+ Add equipment</button>
                </div>
                {!a.assets.length && <div className="empty" style={{ padding: 24 }}>No equipment yet. Add the first piece above.</div>}
                {a.assets.map((x) => <AssetCard key={x.uid} x={x} name={typeName(x.type)} upAsset={upAsset} remove={() => up((d) => { d.assets = d.assets.filter((v) => v.uid !== x.uid); })} reset={() => upAsset(x.uid, (v) => { v.tasks = stdTasks(catalog, v.type); })} />)}
              </div>
              {nav}
            </>
          )}

          {step === 2 && (
            <>
              <div className="sec">
                <h3>Coverage level</h3>
                <div className="cov">
                  {(Object.entries(COV) as [Coverage, (typeof COV)[Coverage]][]).map(([k, v]) => (
                    <label key={k}>
                      <input type="radio" name="cov" checked={a.coverage === k} onChange={() => up((d) => { d.coverage = k; })} />
                      <span><b>{v.n}</b><small>{v.d}</small></span>
                    </label>
                  ))}
                </div>

                <h3>Labor</h3>
                <div className="f2">
                  <label>Internal labor cost ($/hr)<input type="number" min={0} value={a.laborCost} onChange={(e) => up((d) => { d.laborCost = num(e.target.value); })} /></label>
                  <label>Labor margin (%)<input type="number" min={0} max={90} step={1} value={a.lMargin} onChange={(e) => up((d) => { d.lMargin = num(e.target.value); })} /></label>
                </div>
                <h4 style={{ margin: 0 }}>Additional labor</h4>
                <p className="hint" style={{ margin: 0 }}>Labor on top of the maintenance tasks, like startup support or a yearly controls review. Uses the same cost and margin.</p>
                <div>
                  {a.extra.map((m, i) => (
                    <div className="cr" style={{ marginBottom: 8 }} key={i}>
                      <input value={m.d} placeholder="Description" aria-label="Labor description" onChange={(e) => up((d) => { d.extra[i].d = e.target.value; })} />
                      <input type="number" min={0} step={0.5} value={m.h || ""} placeholder="Hours per year" aria-label="Hours per year" onChange={(e) => up((d) => { d.extra[i].h = num(e.target.value); })} />
                      <button className="x" type="button" aria-label="Remove labor line" onClick={() => up((d) => { d.extra.splice(i, 1); })}>×</button>
                    </div>
                  ))}
                  <button className="lnk" type="button" style={{ paddingLeft: 0 }} onClick={() => up((d) => { d.extra.push({ d: "", h: 0 }); })}>+ Add labor line</button>
                </div>

                <h3>Materials from the checklist</h3>
                <p className="hint" style={{ margin: 0 }}>Loaded from the materials on each task. Quantity is units × times a year; change it if a unit takes more than one (like 4 filters). Enter your unit cost.</p>
                {c.ml.length ? (
                  <div className="scroll">
                    <table className="mt stack">
                      <thead><tr><th>Material</th><th>Equipment</th><th className="num">Qty / yr</th><th className="num">Unit cost</th><th className="num">Total</th></tr></thead>
                      <tbody>
                        {c.ml.map((l) => (
                          <tr key={l.key}>
                            <td data-l="Material"><b>{l.name}</b></td>
                            <td data-l="Equipment">{typeName(l.type)}</td>
                            <td data-l="Qty / yr" className="num"><input type="number" min={0} value={l.over ? l.qty : ""} placeholder={String(l.auto)} aria-label={`${l.name} quantity`} onChange={(e) => up((d) => { d.mq[l.key] = num(e.target.value); })} /></td>
                            <td data-l="Unit cost" className="num"><input type="number" min={0} step={0.01} value={l.cost ?? ""} placeholder="Needs cost" className={Number(l.cost) > 0 ? "" : "need"} aria-label={`${l.name} unit cost`} onChange={(e) => up((d) => { d.mc[l.key] = e.target.value === "" ? undefined : num(e.target.value); })} /></td>
                            <td data-l="Total" className="num">{money(l.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="hint" style={{ margin: 0 }}>No materials on the checklist yet. Add them on the Equipment step.</p>}

                <h3>Custom materials and costs</h3>
                <p className="hint" style={{ margin: 0 }}>Anything else, at your cost: rentals, subcontractors, water treatment, lifts.</p>
                <div>
                  {a.custom.map((m, i) => (
                    <div className="cr" style={{ marginBottom: 8 }} key={i}>
                      <input value={m.d} placeholder="Description" aria-label="Item description" onChange={(e) => up((d) => { d.custom[i].d = e.target.value; })} />
                      <input type="number" min={0} value={m.c || ""} placeholder="Cost" aria-label="Item cost" onChange={(e) => up((d) => { d.custom[i].c = num(e.target.value); })} />
                      <button className="x" type="button" aria-label="Remove item" onClick={() => up((d) => { d.custom.splice(i, 1); })}>×</button>
                    </div>
                  ))}
                  <button className="lnk" type="button" style={{ paddingLeft: 0 }} onClick={() => up((d) => { d.custom.push({ d: "", c: 0 }); })}>+ Add custom material or cost</button>
                </div>
                <label>Materials margin (%)<input type="number" min={0} max={90} step={1} value={a.mMargin} onChange={(e) => up((d) => { d.mMargin = num(e.target.value); })} /></label>

                <div className="int">
                  <h4>Internal cost and margin <span>Never shown on the quote</span></h4>
                  <div className="ir"><span>Labor: {c.hrs.toFixed(1)} hrs{c.xh ? ` (${c.mh.toFixed(1)} maintenance + ${c.xh.toFixed(1)} additional)` : ""} × {money(a.laborCost)}</span><b>{money(c.lCost)}</b></div>
                  <div className="ir"><span>Labor price at {a.lMargin}% margin (billed {money(pr(a.laborCost, a.lMargin))}/hr)</span><b>{money(c.lMarked)}</b></div>
                  {c.missing > 0 && <div className="ir" style={{ color: "#b45309" }}><span>{c.missing} checklist material{c.missing > 1 ? "s" : ""} still need{c.missing > 1 ? "" : "s"} a cost</span><b /></div>}
                  <div className="ir"><span>Materials cost: checklist {money(c.std)}{c.cust ? ` + custom ${money(c.cust)}` : ""}</span><b>{money(c.mCost)}</b></div>
                  <div className="ir"><span>Materials price at {a.mMargin}% margin</span><b>{money(c.mPrice)}</b></div>
                  <div className="ir t"><span>Calculated year 1 price</span><b>{money(c.calcY1)}</b></div>
                  <div className="ir"><span>Total cost / gross margin{c.years[0].man ? " (on manual year 1)" : ""}</span><b>{money(c.cost)} / {(c.margin * 100).toFixed(1)}%</b></div>
                </div>

                <h3>Price by year</h3>
                {a.term > 1 ? (
                  <>
                    <label>Annual escalation (%)<input type="number" step={0.1} min={0} value={a.escal} onChange={(e) => up((d) => { d.escal = num(e.target.value); })} /></label>
                    <p className="hint" style={{ margin: 0 }}>Type a billing amount to override any year. Leave blank to use the escalation.</p>
                    <div>
                      {c.years.map((y, i) => (
                        <div className="yr" style={{ marginTop: 8 }} key={i}>
                          <b>Year {i + 1}</b>
                          <span className="hint">Calculated {money(y.auto)}</span>
                          <input type="number" min={0} value={a.yrs[i] > 0 ? a.yrs[i] : ""} placeholder={String(Math.round(y.auto))} aria-label={`Year ${i + 1} billing amount`} onChange={(e) => up((d) => { d.yrs[i] = num(e.target.value); for (let j = 0; j < d.yrs.length; j++) d.yrs[j] = d.yrs[j] || 0; })} />
                          <span className="man">{y.man ? "Manual" : ""}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : <p className="hint" style={{ margin: 0 }}>Single-year agreement. Pick a 2 to 5 year term to set escalation or type yearly amounts.</p>}

                <h3>How the price shows on the quote</h3>
                <div className="seg">
                  <label><input type="radio" name="bo" checked={a.breakout} onChange={() => up((d) => { d.breakout = true; })} />Labor and materials</label>
                  <label><input type="radio" name="bo" checked={!a.breakout} onChange={() => up((d) => { d.breakout = false; })} />Grand total only</label>
                </div>
              </div>
              {nav}
            </>
          )}
        </div>

        <div className="side">
          <div className="sum">
            <div className="big"><small>Year 1 price</small><b>{money(c.y1)}</b></div>
            <div><small>{a.billing === "Annually" ? "Annual" : a.billing} invoice</small><b>{money(c.y1 / PER[a.billing])}</b></div>
            <div><small>Margin (internal)</small><b>{(c.margin * 100).toFixed(1)}%</b></div>
          </div>
          <Preview a={a} c={c} typeName={typeName} terms={terms} />
        </div>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      {dialog && (
        <div className="dlg" onClick={(e) => { if (e.target === e.currentTarget) setDialog(null); }}>
          <div role="dialog" aria-modal="true">
            {dialog === "units" ? (
              <>
                <h3>Equipment data is incomplete</h3>
                <p style={{ margin: 0 }}>{unitsDone(a).n - unitsDone(a).d} of {unitsDone(a).n} units are missing a model or serial number. Ops needs these on every agreement.</p>
                <div className="r">
                  <button className="btn ghost" type="button" onClick={() => { setDialog(null); save("sent"); }}>Send anyway</button>
                  <button className="btn" type="button" autoFocus onClick={() => { setDialog(null); setStep(1); }}>Fill them in</button>
                </div>
              </>
            ) : (
              <>
                <h3>Word export is phase 2</h3>
                <p style={{ margin: 0 }}>This button will fill your Word template with everything in the preview, so the team can still edit special cases in Word before it goes out.</p>
                <div className="r"><button className="btn" type="button" autoFocus onClick={() => setDialog(null)}>Got it</button></div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function MonthGrid({ k, onToggle }: { k: Task; onToggle: (m: number) => void }) {
  return (
    <div className="mg" role="group" aria-label="Months">
      {[0, 1, 2, 3].map((q) => (
        <div className="qg" key={q}>
          <small>Q{q + 1}</small>
          <div>
            {[0, 1, 2].map((j) => {
              const m = q * 3 + j, on = k.m.includes(m);
              return <button key={m} type="button" className={`mb ${on ? "on" : ""}`} aria-pressed={on} onClick={() => onToggle(m)}>{MN[m]}</button>;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function AssetCard({ x, name, upAsset, remove, reset }: { x: Asset; name: string; upAsset: (id: string, fn: (x: Asset) => void) => void; remove: () => void; reset: () => void }) {
  const n = x.units.length;
  const done = x.units.filter((u) => u.model.trim() && u.serial.trim()).length;
  const [qtyText, setQtyText] = useState(String(n));
  useEffect(() => setQtyText(String(n)), [n]);
  const setQty = (v: string) => {
    setQtyText(v);
    const q = Math.min(200, Math.max(1, parseInt(v) || 0));
    if (!parseInt(v)) return;
    upAsset(x.uid, (d) => { d.units = d.units.slice(0, q); while (d.units.length < q) d.units.push(blankUnit()); });
  };
  return (
    <div className="asset">
      <div className="ah">
        <h4>{name}</h4>
        <label>Qty<input type="number" min={1} max={200} value={qtyText} onChange={(e) => setQty(e.target.value)} /></label>
        <button className="x" type="button" title="Remove" aria-label={`Remove ${name}`} onClick={remove}>×</button>
      </div>
      <details className="units" open={done < n && n <= 8 ? true : undefined}>
        <summary>Units <span className={`pill ${done === n ? "ok" : ""}`}>{done} of {n} with model and serial</span></summary>
        <div className="scroll">
          <table className="ut">
            <thead><tr><th>#</th><th>Tag</th><th>Model</th><th>Serial</th></tr></thead>
            <tbody>
              {x.units.map((u, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  {(["tag", "model", "serial"] as const).map((f) => (
                    <td key={f}><input value={u[f]} aria-label={`Unit ${i + 1} ${f}`} onChange={(e) => upAsset(x.uid, (d) => { d.units[i][f] = e.target.value; })} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="tasks">
        <div className="task th"><span>Task, materials and months</span><span>Frequency</span><span>Hours per unit</span><span /></div>
        {x.tasks.map((k, i) => (
          <div className="task" key={i}>
            <div className="tn">
              {k.custom
                ? <input type="text" value={k.n} placeholder="Describe the task" aria-label="Custom task" onChange={(e) => upAsset(x.uid, (d) => { d.tasks[i].n = e.target.value; })} />
                : <span>{k.n}</span>}
              <label className="mlab">
                <span>Materials</span>
                <input type="text" className="mi" value={k.mat} placeholder="None. Add materials, comma separated" onChange={(e) => upAsset(x.uid, (d) => { d.tasks[i].mat = e.target.value; })} />
              </label>
            </div>
            <select value={k.f} aria-label="Frequency" onChange={(e) => upAsset(x.uid, (d) => { const f = e.target.value as Exclude<Freq, "C">; d.tasks[i].f = f; d.tasks[i].m = [...DEFM[f]]; })}>
              {(Object.keys(FN) as Exclude<Freq, "C">[]).map((f) => <option key={f} value={f}>{FN[f]}</option>)}
              {k.f === "C" && <option value="C" disabled>{k.m.length}x a year</option>}
            </select>
            <input type="number" step={0.25} min={0} value={k.h} aria-label="Hours per unit" onChange={(e) => upAsset(x.uid, (d) => { d.tasks[i].h = Math.max(0, num(e.target.value)); })} />
            <button className="x" type="button" aria-label="Remove task" title="Remove task" onClick={() => upAsset(x.uid, (d) => { d.tasks.splice(i, 1); })}>×</button>
            <MonthGrid k={k} onToggle={(m) => upAsset(x.uid, (d) => { const t = d.tasks[i]; t.m = t.m.includes(m) ? t.m.filter((v) => v !== m) : [...t.m, m].sort((p, q) => p - q); t.f = fOf(t.m); })} />
          </div>
        ))}
      </div>
      <div className="tl">
        <button className="lnk" type="button" onClick={() => upAsset(x.uid, (d) => { d.tasks.push({ taskId: null, n: "", f: "A", h: 1, m: [...DEFM.A], mat: "", custom: true }); })}>+ Add custom task</button>
        <button className="lnk" type="button" style={{ color: "var(--mut)" }} onClick={reset}>Reset to standard checklist</button>
      </div>
    </div>
  );
}

function Preview({ a, c, typeName, terms }: { a: Agreement; c: ReturnType<typeof calc>; typeName: (id: string) => string; terms: string[] }) {
  const pk = Math.max(...c.mo, 1);
  const startD = a.start ? new Date(a.start + "T12:00") : null;
  const prep = a.sentAt ? new Date(a.sentAt) : new Date();
  const exp = new Date(prep);
  exp.setDate(exp.getDate() + (Number(a.exp) || 0));
  const sm = (startD || new Date()).getMonth();
  const ord = MONTHS.map((i) => (sm + i) % 12);
  const per = PER[a.billing];
  const u = unitsDone(a);
  const ph = (v: string, p: string) => (v ? v : <span className="ph">{p}</span>);
  const name = a.ownerName;
  return (
    <div className="paper">
      <div className="dh">
        <div>
          <img src="/logo.png" alt="Daikin TMI" className="doclogo" />
          <h2>Service Agreement</h2>
          <small>Quote {ph(a.num, "number assigned on save")}</small>
          <span className="valid">Valid until {fmtD(exp)}</span>
        </div>
        <small style={{ textAlign: "right" }}>Prepared {fmtD(prep)}<br />by {name}</small>
      </div>
      <div className="two">
        <div><small>Customer</small><b>{ph(a.cust.name, "Customer name")}</b><br />{ph(a.cust.site, "Site")}<br />{ph(a.cust.addr, "Address")}</div>
        <div><small>Contact</small>{ph(a.cust.contact, "Contact")}<br />{ph(a.cust.email, "Email")}<br />{ph(a.cust.phone, "Phone")}</div>
        <div><small>Term</small>{a.term} year{a.term > 1 ? "s" : ""} from {startD ? fmtD(startD) : <span className="ph">start date</span>}</div>
        <div><small>Coverage</small>{COV[a.coverage].n}, billed {a.billing.toLowerCase()}</div>
      </div>

      <h3>Covered equipment</h3>
      {u.n ? (
        <div className="scroll">
          <table>
            <thead><tr><th>Equipment</th><th>Tag</th><th>Model</th><th>Serial</th></tr></thead>
            <tbody>
              {a.assets.flatMap((x) => x.units.map((v, i) => (
                <tr key={x.uid + i}><td>{typeName(x.type)}</td><td>{ph(v.tag, "")}</td><td>{v.model || <em className="tbg">To be gathered onsite</em>}</td><td>{v.serial || <em className="tbg">To be gathered onsite</em>}</td></tr>
              )))}
            </tbody>
          </table>
        </div>
      ) : <p className="ph">Add equipment to build the scope.</p>}

      {a.assets.length > 0 && (
        <>
          <h3>Maintenance checklist</h3>
          {a.assets.map((x) => (
            <table style={{ marginBottom: 12 }} key={x.uid}>
              <thead><tr><th>{typeName(x.type)} ({x.units.length})</th><th style={{ width: "38%" }}>Frequency and months</th></tr></thead>
              <tbody>
                {x.tasks.length
                  ? [...x.tasks].sort((p, q) => q.m.length - p.m.length).map((k, i) => <tr key={i}><td>{ph(k.n, "Custom task")}</td><td>{fWhen(k)}</td></tr>)
                  : <tr><td colSpan={2} className="ph">No tasks</td></tr>}
              </tbody>
            </table>
          ))}
          <h3>Maintenance calendar, year 1</h3>
          <div className="months">
            {ord.map((i) => {
              const h = c.mo[i];
              return <div className="mo" key={i}><i className={h === pk && h > 0 ? "pk" : ""} style={{ height: `${Math.round((h / pk) * 100)}%` }} />{MN[i]}</div>;
            })}
          </div>
          <p className="ftk">Taller bars mean more scheduled maintenance that month.</p>
        </>
      )}

      <h3>Pricing</h3>
      <div className="scroll">
        <table>
          <tbody>
            {a.breakout && (
              <>
                <tr><td>Scheduled maintenance labor</td><td className="num">{money(pr(c.mh * a.laborCost, a.lMargin))}</td></tr>
                {a.extra.filter((x) => Number(x.h) > 0).map((x, i) => <tr key={"x" + i}><td>{ph(x.d, "Additional labor")}</td><td className="num">{money(pr(x.h * a.laborCost, a.lMargin))}</td></tr>)}
                {c.ml.length > 0 && <tr><td>Maintenance materials ({[...new Set(c.ml.map((l) => l.name.toLowerCase()))].join(", ")})</td><td className="num">{money(c.std * c.mk)}</td></tr>}
                {a.custom.map((m, i) => <tr key={"c" + i}><td>{ph(m.d, "Custom item")}</td><td className="num">{money((Number(m.c) || 0) * c.mk)}</td></tr>)}
                {c.years[0].man && <tr><td>Adjustment</td><td className="num">{c.y1 - c.calcY1 < 0 ? "-" : ""}{money(Math.abs(c.y1 - c.calcY1))}</td></tr>}
              </>
            )}
            <tr className="tot"><td>Annual service agreement price{a.term > 1 ? ", year 1" : ""}</td><td className="num">{money(c.y1)}</td></tr>
            {a.term === 1 && <tr><td>Billed {a.billing.toLowerCase()}</td><td className="num">{money(c.y1 / per)}{per > 1 ? " per invoice" : ""}</td></tr>}
          </tbody>
        </table>
      </div>
      {a.term > 1 && (
        <table style={{ marginTop: 8 }}>
          <thead><tr><th>Year</th><th className="num">Annual</th>{per > 1 && <th className="num">Per {a.billing === "Monthly" ? "month" : "quarter"}</th>}</tr></thead>
          <tbody>
            {c.years.map((y, i) => <tr key={i}><td>Year {i + 1}</td><td className="num">{money(y.val)}</td>{per > 1 && <td className="num">{money(y.val / per)}</td>}</tr>)}
            <tr className="tot"><td>Contract total</td><td className="num">{money(c.total)}</td>{per > 1 && <td />}</tr>
          </tbody>
        </table>
      )}

      <h3>Acceptance</h3>
      <div className="two" style={{ marginTop: 10, alignItems: "end" }}>
        <div><div className="sig" /><div className="sg"><b>Customer signature</b><br />Name and title: ____________________<br />Date: ____________________</div></div>
        <div><div className="sig">{name}</div><div className="sg"><b>{name}</b>, Account manager<br />Signed electronically<br />Date: {fmtD(prep)}</div></div>
      </div>
      <h3>Terms &amp; Conditions of Sale</h3>
      {terms.length ? (
        <ol className="terms">
          {terms.map((t, i) => <li key={i}>{t.split("\n\n").map((para, j) => <p key={j}>{para}</p>)}</li>)}
        </ol>
      ) : <div className="tc">Standard terms and conditions are missing. Ask an admin to load them.</div>}
    </div>
  );
}
