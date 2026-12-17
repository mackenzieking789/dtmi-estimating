// Shared agreement model + pricing math, ported from the approved prototype.
// Months are 0-11 in the UI state and 1-12 in the database.

export type Freq = "M" | "Q" | "S" | "A" | "C";
export type Task = { taskId: string | null; n: string; f: Freq; h: number; m: number[]; mat: string; custom?: boolean };
export type Unit = { tag: string; model: string; serial: string };
export type Asset = { uid: string; type: string; units: Unit[]; tasks: Task[] };
export type Coverage = "pm" | "pm_labor" | "full";
export type Billing = "Monthly" | "Quarterly" | "Annually";

export type Agreement = {
  id: string | null;
  num: string;
  status: "draft" | "sent" | "signed" | "expired" | "lost";
  sentAt: string | null;
  clonedFrom: string | null;
  ownerName: string;
  cust: { name: string; site: string; addr: string; contact: string; email: string; phone: string };
  start: string;
  term: number;
  billing: Billing;
  exp: number;
  coverage: Coverage;
  laborCost: number;
  lMargin: number;
  mMargin: number;
  escal: number;
  yrs: number[];
  breakout: boolean;
  custom: { d: string; c: number }[];
  extra: { d: string; h: number }[];
  mc: Record<string, number | undefined>;
  mq: Record<string, number>;
  assets: Asset[];
};

export type CatalogTask = { id: string; description: string; frequency: string; default_months: number[]; hours_per_unit: number; materials: string | null };
export type Catalog = Record<string, { name: string; tasks: CatalogTask[] }>;
export type PricingDefaults = { labor_cost: number; labor_margin_pct: number; materials_margin_pct: number; escalation_pct: number; quote_valid_days: number };

export const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
export const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const FN: Record<Exclude<Freq, "C">, string> = { M: "Monthly", Q: "Quarterly", S: "Semi-annual", A: "Annual" };
export const DEFM: Record<Exclude<Freq, "C">, number[]> = { M: MONTHS, Q: [2, 5, 8, 11], S: [3, 9], A: [3] };
export const PER: Record<Billing, number> = { Monthly: 12, Quarterly: 4, Annually: 1 };
export const COV: Record<Coverage, { n: string; d: string; up: number }> = {
  pm: { n: "Preventive maintenance", d: "Scheduled tasks only. Repairs quoted separately.", up: 0 },
  pm_labor: { n: "PM plus repair labor", d: "Scheduled tasks plus labor on covered repairs. Parts billed.", up: 0 },
  full: { n: "Full coverage", d: "Scheduled tasks, repair labor and covered parts.", up: 0 },
};

const DB_FREQ: Record<string, Freq> = { monthly: "M", quarterly: "Q", semiannual: "S", annual: "A" };
const TO_DB_FREQ: Record<Freq, string | null> = { M: "monthly", Q: "quarterly", S: "semiannual", A: "annual", C: null };

export const fOf = (m: number[]): Freq => (({ 12: "M", 4: "Q", 2: "S", 1: "A" }) as Record<number, Freq>)[m.length] || "C";
export const fLabel = (k: Task) => (k.f === "C" ? `${k.m.length}x a year` : FN[k.f]);
export const fWhen = (k: Task) =>
  k.f === "M" ? "Monthly" : `${fLabel(k)}${k.m.length ? " (" + [...k.m].sort((a, b) => a - b).map((i) => MN[i]).join(", ") + ")" : ""}`;
export const pr = (cost: number, margin: number) => cost / (1 - Math.min(margin, 95) / 100);
export const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
export const fmtD = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

let uidN = 1;
export const uid = () => "a" + Date.now().toString(36) + uidN++;
export const blankUnit = (): Unit => ({ tag: "", model: "", serial: "" });

export function stdTasks(cat: Catalog, type: string): Task[] {
  return (cat[type]?.tasks ?? []).map((t) => {
    const f = DB_FREQ[t.frequency] ?? "A";
    const m = t.default_months?.length ? t.default_months.map((x) => x - 1) : [...DEFM[f as Exclude<Freq, "C">]];
    return { taskId: t.id, n: t.description, f: fOf(m) === "C" ? "C" : f, h: Number(t.hours_per_unit), m, mat: t.materials ?? "" };
  });
}

export const mkAsset = (cat: Catalog, type: string): Asset => ({ uid: uid(), type, units: [blankUnit()], tasks: stdTasks(cat, type) });

export function blankAgreement(d: PricingDefaults, ownerName: string): Agreement {
  return {
    id: null, num: "", status: "draft", sentAt: null, clonedFrom: null, ownerName,
    cust: { name: "", site: "", addr: "", contact: "", email: "", phone: "" },
    start: "", term: 3, billing: "Quarterly", exp: d.quote_valid_days, coverage: "pm",
    laborCost: Number(d.labor_cost), lMargin: Number(d.labor_margin_pct), mMargin: Number(d.materials_margin_pct),
    escal: Number(d.escalation_pct), yrs: [], breakout: true, custom: [], extra: [], mc: {}, mq: {}, assets: [],
  };
}

export type MatLine = { key: string; name: string; type: string; auto: number; qty: number; over: boolean; cost: number | undefined; total: number };

export function matLines(a: Agreement): MatLine[] {
  const L: Record<string, { key: string; name: string; type: string; auto: number }> = {};
  a.assets.forEach((x) => {
    const q = x.units.length;
    x.tasks.forEach((k) =>
      String(k.mat || "").split(",").map((v) => v.trim()).filter(Boolean).forEach((v) => {
        const key = x.type + "|" + v.toLowerCase();
        (L[key] = L[key] || { key, name: cap(v.toLowerCase()), type: x.type, auto: 0 }).auto += q * k.m.length;
      }),
    );
  });
  return Object.values(L).map((l) => {
    const qty = a.mq[l.key] > 0 ? a.mq[l.key] : l.auto;
    const c = a.mc[l.key];
    return { ...l, qty, over: a.mq[l.key] > 0, cost: c, total: qty * (Number(c) || 0) };
  });
}

export function calc(a: Agreement) {
  let hrs = 0;
  const mo = MONTHS.map(() => 0);
  a.assets.forEach((x) => {
    const q = x.units.length;
    x.tasks.forEach((k) => {
      const h = k.h * q;
      hrs += h * k.m.length;
      k.m.forEach((m) => (mo[m] += h));
    });
  });
  const xh = a.extra.reduce((p, x) => p + (Number(x.h) || 0), 0);
  const mh = hrs;
  hrs += xh;
  const lCost = hrs * a.laborCost;
  const lMarked = pr(lCost, a.lMargin);
  const covA = lMarked * COV[a.coverage].up;
  const lPrice = lMarked + covA;
  const ml = matLines(a);
  const std = ml.reduce((p, l) => p + l.total, 0);
  const missing = ml.filter((l) => !(Number(l.cost) > 0)).length;
  const cust = a.custom.reduce((p, c) => p + (Number(c.c) || 0), 0);
  const mCost = std + cust;
  const mk = 1 / (1 - Math.min(a.mMargin, 95) / 100);
  const mPrice = mCost * mk;
  const calcY1 = lPrice + mPrice;
  const years = Array.from({ length: a.term }, (_, i) => {
    const auto = calcY1 * Math.pow(1 + a.escal / 100, i);
    const m = a.yrs[i];
    return { auto, val: m > 0 ? m : auto, man: m > 0 };
  });
  const y1 = years[0].val;
  const cost = lCost + mCost;
  return {
    ml, missing, hrs, mh, xh, lCost, lMarked, covA, lPrice, std, cust, mCost, mPrice, mk, calcY1, years, y1, cost,
    margin: y1 ? (y1 - cost) / y1 : 0, total: years.reduce((p, c) => p + c.val, 0), mo,
  };
}

export const unitsDone = (a: Agreement) => {
  let d = 0, n = 0;
  a.assets.forEach((x) => x.units.forEach((u) => { n++; if (u.model.trim() && u.serial.trim()) d++; }));
  return { d, n };
};

// ---------- database <-> state ----------
/* eslint-disable @typescript-eslint/no-explicit-any */
export function fromDb(row: any, ownerName: string): Agreement {
  const assets: Asset[] = [...(row.agreement_assets ?? [])]
    .sort((p: any, q: any) => p.sort_order - q.sort_order)
    .map((x: any) => ({
      uid: uid(),
      type: x.asset_type_id,
      units: [...(x.agreement_units ?? [])].sort((p: any, q: any) => p.sort_order - q.sort_order)
        .map((u: any) => ({ tag: u.tag ?? "", model: u.model ?? "", serial: u.serial ?? "" })),
      tasks: [...(x.agreement_asset_tasks ?? [])].sort((p: any, q: any) => p.sort_order - q.sort_order).map((k: any) => {
        const m = (k.months ?? []).map((v: number) => v - 1);
        return { taskId: k.task_id, n: k.description, f: fOf(m), h: Number(k.hours_per_unit), m, mat: k.materials ?? "", custom: !k.task_id };
      }),
    }));
  assets.forEach((x) => { if (!x.units.length) x.units = [blankUnit()]; });
  const mc: Agreement["mc"] = {}, mq: Agreement["mq"] = {};
  (row.agreement_materials ?? []).forEach((m: any) => {
    const key = m.asset_type_id + "|" + m.name;
    if (m.unit_cost != null) mc[key] = Number(m.unit_cost);
    if (m.qty_override != null) mq[key] = Number(m.qty_override);
  });
  const yrs: number[] = [];
  (row.agreement_years ?? []).forEach((y: any) => (yrs[y.year_number - 1] = Number(y.manual_amount)));
  return {
    id: row.id, num: row.quote_number, status: row.status, sentAt: row.sent_at, clonedFrom: row.cloned_from, ownerName,
    cust: { name: row.customer_name, site: row.site_name, addr: row.site_address, contact: row.contact_name, email: row.contact_email, phone: row.contact_phone },
    start: row.start_date ?? "", term: row.term_years, billing: (row.billing in PER ? row.billing : "Quarterly") as Billing,
    exp: row.quote_valid_days, coverage: row.coverage, laborCost: Number(row.labor_cost), lMargin: Number(row.labor_margin_pct),
    mMargin: Number(row.materials_margin_pct), escal: Number(row.escalation_pct), yrs: Array.from(yrs, (v) => v || 0), breakout: row.show_breakout,
    custom: [...(row.agreement_custom_items ?? [])].sort((p: any, q: any) => p.sort_order - q.sort_order).map((c: any) => ({ d: c.description, c: Number(c.cost) })),
    extra: [...(row.agreement_extra_labor ?? [])].sort((p: any, q: any) => p.sort_order - q.sort_order).map((e: any) => ({ d: e.description, h: Number(e.hours_per_year) })),
    mc, mq, assets,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const AGREEMENT_SELECT =
  "*, agreement_assets(*, agreement_units(*), agreement_asset_tasks(*)), agreement_materials(*), agreement_custom_items(*), agreement_extra_labor(*), agreement_years(*), profiles(full_name, email)";

export function toPayload(a: Agreement, status?: string) {
  const c = calc(a);
  return {
    id: a.id, status: status ?? "", cloned_from: a.clonedFrom,
    customer_name: a.cust.name, site_name: a.cust.site, site_address: a.cust.addr,
    contact_name: a.cust.contact, contact_email: a.cust.email, contact_phone: a.cust.phone,
    start_date: a.start, term_years: a.term, billing: a.billing, coverage: a.coverage, quote_valid_days: a.exp,
    labor_cost: a.laborCost, labor_margin_pct: a.lMargin, materials_margin_pct: a.mMargin, escalation_pct: a.escal,
    show_breakout: a.breakout, year1_price: Math.round(c.y1 * 100) / 100,
    assets: a.assets.map((x) => ({
      asset_type_id: x.type,
      units: x.units,
      tasks: x.tasks.map((k) => ({
        task_id: k.taskId, description: k.n, frequency: TO_DB_FREQ[k.f], months: k.m.map((m) => m + 1), hours_per_unit: k.h, materials: k.mat,
      })),
    })),
    materials: c.ml.map((l) => ({
      asset_type_id: l.type, name: l.name.toLowerCase(), qty_auto: l.auto,
      qty_override: l.over ? l.qty : null, unit_cost: l.cost ?? null,
    })),
    custom: a.custom.map((m) => ({ description: m.d, cost: m.c })),
    extra: a.extra.map((m) => ({ description: m.d, hours_per_year: m.h })),
    years: a.yrs.slice(0, a.term).map((v, i) => ({ year_number: i + 1, manual_amount: v || null })),
  };
}
