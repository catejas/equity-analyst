/* Build 50: the reader's own portfolio. Holdings are recorded as dated buys
 * and sells (quantity and price), kept on the device. The app works out for
 * each holding and the whole: quantity, average cost, value at the latest
 * price, gain (realised and unrealised), the money-weighted annual return
 * (XIRR), the weight, and where it sits against the model portfolio and the
 * research's call. Not advice: a record of the reader's own decisions. */

const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const sym = (s) => S(s).toUpperCase().replace(/\.(NS|BO)$/, '').replace(/[^A-Z0-9&_-]/g, '');
const day = (d) => { const t = d instanceof Date ? d : new Date(/^\d{4}-\d{2}-\d{2}$/.test(S(d)) ? S(d) + 'T00:00:00Z' : d); return isNaN(t) ? null : t; };

/* A transaction as typed: symbol, side, quantity, price, date. Returns the
 * cleaned record, or a reason it cannot be kept. */
export function cleanTxn(t) {
  const s = sym(t && t.symbol), side = /^s/i.test(S(t && t.side)) ? 'sell' : 'buy';
  const qty = Number(t && t.qty), price = Number(t && t.price), d = day(t && t.date);
  if (!s) return { ok: false, why: 'Type an NSE symbol.' };
  if (!(qty > 0) || !Number.isFinite(qty)) return { ok: false, why: 'The quantity must be more than zero.' };
  if (!(price > 0) || !Number.isFinite(price)) return { ok: false, why: 'The price must be more than zero.' };
  if (!d) return { ok: false, why: 'The date is not a date.' };
  if (d > new Date(Date.now() + 864e5)) return { ok: false, why: 'The date is in the future.' };
  return { ok: true, txn: { id: S(t.id) || 't' + d.getTime() + '-' + Math.random().toString(36).slice(2, 7), symbol: s, side, qty, price, date: d.toISOString().slice(0, 10), charges: isNum(Number(t.charges)) && Number(t.charges) > 0 ? Number(t.charges) : 0 } };
}

/* Average cost: a buy adds its cost (with charges); a sell takes shares out at
 * the average cost, and the difference is the realised gain. A sell of more
 * than is held is flagged, never allowed to go short. */
export function positions(txns) {
  const by = {};
  const list = arr(txns).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const t of list) {
    const p = by[t.symbol] || (by[t.symbol] = { symbol: t.symbol, qty: 0, cost: 0, realised: 0, flows: [], oversold: false, first: t.date, txns: 0 });
    p.txns++;
    if (t.side === 'buy') {
      const amt = t.qty * t.price + (t.charges || 0);
      p.qty += t.qty; p.cost += amt; p.flows.push({ date: t.date, amount: -amt });
    } else {
      const q = Math.min(t.qty, p.qty);
      if (t.qty > p.qty + 1e-9) p.oversold = true;
      const avg = p.qty > 0 ? p.cost / p.qty : 0;
      const proceeds = q * t.price - (t.charges || 0);
      p.realised += proceeds - q * avg; p.cost -= q * avg; p.qty -= q;
      p.flows.push({ date: t.date, amount: proceeds });
    }
  }
  return Object.values(by).map((p) => ({ ...p, qty: r2(p.qty), cost: r2(p.cost), avgCost: p.qty > 0 ? r2(p.cost / p.qty) : null, realised: r2(p.realised) }));
}

/* XIRR: the annual rate r at which the dated flows sum to zero
 * (Σ amount / (1 + r)^(days/365) = 0). Bisection, which always converges
 * when the flows change sign; null when they do not, or the span is too
 * short to annualise honestly (under 30 days). */
export function xirr(flows) {
  const f = arr(flows).filter((x) => isNum(x.amount) && x.amount !== 0 && day(x.date)).map((x) => ({ t: day(x.date).getTime(), a: x.amount }));
  if (f.length < 2 || !f.some((x) => x.a < 0) || !f.some((x) => x.a > 0)) return null;
  const t0 = Math.min(...f.map((x) => x.t)), span = (Math.max(...f.map((x) => x.t)) - t0) / 864e5;
  if (span < 30) return null;
  const npv = (r) => f.reduce((s, x) => s + x.a / Math.pow(1 + r, (x.t - t0) / 864e5 / 365), 0);
  let lo = -0.9999, hi = 10, vlo = npv(lo), vhi = npv(hi);
  if (vlo * vhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, v = npv(mid);
    if (Math.abs(v) < 1e-7) { lo = hi = mid; break; }
    if (vlo * v < 0) { hi = mid; vhi = v; } else { lo = mid; vlo = v; }
  }
  return r2(((lo + hi) / 2) * 100);
}

/* The whole: each holding at its latest price, and the portfolio. prices:
 * { SYMBOL: { price, asOf } }. calls: { SYMBOL: { rating, target, bear } }
 * from the research. model: { SYMBOL: weightPct } from the model portfolio. */
export function summary(txns, prices = {}, { now = new Date(), calls = {}, model = null } = {}) {
  const today = new Date(now).toISOString().slice(0, 10);
  const pos = positions(txns);
  const rows = pos.map((p) => {
    const lp = prices[p.symbol] && isNum(prices[p.symbol].price) ? prices[p.symbol].price : null;
    const value = p.qty > 0 && lp != null ? r2(p.qty * lp) : p.qty > 0 ? null : 0;
    const unrealised = value != null && p.qty > 0 ? r2(value - p.cost) : p.qty > 0 ? null : 0;
    const flows = p.flows.concat(value ? [{ date: today, amount: value }] : []);
    return { symbol: p.symbol, qty: p.qty, avgCost: p.avgCost, invested: p.cost, price: lp, priceAsOf: lp != null ? (prices[p.symbol].asOf || null) : null,
      value, unrealised, unrealisedPct: unrealised != null && p.cost > 0 ? r2(unrealised / p.cost * 100) : null, realised: p.realised,
      xirrPct: value == null && p.qty > 0 ? null : xirr(flows), oversold: p.oversold, open: p.qty > 0, call: calls[p.symbol] || null };
  });
  const open = rows.filter((r) => r.open);
  const priced = open.filter((r) => r.value != null);
  const value = r2(priced.reduce((s, r) => s + r.value, 0));
  open.forEach((r) => { r.weightPct = r.value != null && value > 0 ? r2(r.value / value * 100) : null; r.modelPct = model && isNum(model[r.symbol]) ? model[r.symbol] : model ? 0 : null; });
  const allFlows = pos.flatMap((p) => p.flows).concat(value && priced.length === open.length ? [{ date: today, amount: value }] : []);
  const invested = r2(open.reduce((s, r) => s + r.invested, 0));
  const tot = { value, invested, unrealised: priced.length === open.length ? r2(value - invested) : null, realised: r2(rows.reduce((s, r) => s + r.realised, 0)),
    xirrPct: priced.length === open.length ? xirr(allFlows) : null, holdings: open.length, unpriced: open.length - priced.length };
  tot.unrealisedPct = tot.unrealised != null && invested > 0 ? r2(tot.unrealised / invested * 100) : null;
  return { rows: rows.sort((a, b) => (b.value || 0) - (a.value || 0)), total: tot, alerts: alertsOf(open, value) };
}

/* What a holder would want to know today, from the research and the weights. */
function alertsOf(open, value) {
  const out = [];
  for (const r of open) {
    const c = r.call, lp = r.price;
    if (c && (c.rating === 'Reduce' || c.rating === 'Sell')) out.push({ symbol: r.symbol, level: 'red', what: `The research rates it ${c.rating}${isNum(c.target) ? ', target ₹' + c.target : ''}.` });
    if (c && lp != null && isNum(c.bear) && lp <= c.bear) out.push({ symbol: r.symbol, level: 'red', what: `At ₹${r2(lp)}, below the research's bear case of ₹${c.bear}.` });
    if (c && lp != null && isNum(c.target) && lp >= c.target) out.push({ symbol: r.symbol, level: 'amber', what: `At ₹${r2(lp)}, at or past the research's target of ₹${c.target}.` });
    if (isNum(r.weightPct) && r.weightPct > 25) out.push({ symbol: r.symbol, level: 'amber', what: `${r.weightPct}% of the portfolio in one company (the model portfolio caps one at 25%).` });
    if (!c) out.push({ symbol: r.symbol, level: 'info', what: 'Held, but not researched in the app yet.' });
    if (r.oversold) out.push({ symbol: r.symbol, level: 'amber', what: 'More shares sold than were bought: check the transactions.' });
  }
  return out;
}

/* A CSV of the transactions, for the reader's own records. */
export function csvOf(txns) {
  const rows = [['Date', 'Symbol', 'Side', 'Quantity', 'Price', 'Charges']].concat(arr(txns).slice().sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((t) => [t.date, t.symbol, t.side, t.qty, t.price, t.charges || 0]));
  return rows.map((r) => r.map((x) => (/[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : String(x))).join(',')).join('\r\n') + '\r\n';
}
