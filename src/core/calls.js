/* Build 42. The record of every call the app has made on a company — its
 * rating, target and the price on the day — kept on the device across every
 * version of the research (the library keeps only two), so the reports can
 * print a rating and target history and the app can keep score.
 *
 * A call is { symbol, name, at, researchedAt, rating, target, price, bear, bull,
 * upsidePct, version }. Ratings follow the bands of build 37: Buy above +15%,
 * Hold −5% to +15%, Reduce −15% to −5%, Sell below −15%.
 */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const r2 = (v) => (isNum(v) ? Math.round(v * 100) / 100 : null);

import { withPublished, seasonAlert } from './season.js';

export const BANDS = [['Buy', 15], ['Hold', -5], ['Reduce', -15], ['Sell', -Infinity]];
export function ratingFor(upsidePct) {
  if (!isNum(upsidePct)) return null;
  return upsidePct > 15 ? 'Buy' : upsidePct >= -5 ? 'Hold' : upsidePct >= -15 ? 'Reduce' : 'Sell';
}
export const symKey = (s) => S(s).toUpperCase().replace(/\.(NS|BO)$/, '');

/* The call a company's research makes: the probability-weighted target of its
 * three cases, against the price it was researched at. */
export function callOf(c, { at = new Date(), version = null, researchedAt = null } = {}) {
  if (!c) return null;
  const v = c.valuation || {};
  /* The report has "scenarios"; the reply has "bear", "base", "bull". */
  const raw = arr(v.scenarios).length ? arr(v.scenarios)
    : ['bear', 'base', 'bull'].map((k) => (v[k] && typeof v[k] === 'object' ? { scenario: k, ...v[k] } : null)).filter(Boolean);
  const sc = raw.filter((x) => x && isNum(x.fairValue));
  const byName = Object.fromEntries(sc.map((x) => [S(x.scenario).toLowerCase(), x.fairValue]));
  const ps = sc.map((x) => (isNum(x.probability) ? x.probability : null));
  let target = null;
  if (sc.length && ps.every(isNum)) {
    const tot = ps.reduce((a, b) => a + b, 0);
    if (tot > 0) target = sc.reduce((s, x, i) => s + x.fairValue * ps[i], 0) / tot;
  } else if (isNum(byName.base)) target = byName.base;
  const price = isNum(v.currentPrice) ? v.currentPrice : null;
  if (!isNum(target) || !isNum(price) || price <= 0) return null;
  const up = (target / price - 1) * 100;
  return { symbol: symKey(c.symbol), name: S(c.name) || symKey(c.symbol), at: new Date(at).toISOString(),
    researchedAt: researchedAt || S(v.priceAsOf) || null, rating: ratingFor(up), target: r2(target), price: r2(price),
    bear: r2(byName.bear), bull: r2(byName.bull), upsidePct: r2(up), version };
}

/* Adds a call, once: the same company with the same target and price on the
 * same research date is the same call. Newest last, at most 60 per company. */
export function recordCall(log, call) {
  const list = arr(log).slice();
  if (!call) return list;
  const same = list.find((x) => x.symbol === call.symbol && x.target === call.target && x.price === call.price && S(x.researchedAt) === S(call.researchedAt));
  /* Build 45: a call recorded before it carried estimates takes them now. */
  if (same) { if (!same.estimates && call.estimates) list[list.indexOf(same)] = { ...same, estimates: call.estimates }; return list; }
  list.push(call);
  const mine = list.filter((x) => x.symbol === call.symbol);
  if (mine.length > 60) { const drop = mine[0]; return list.filter((x) => x !== drop); }
  return list;
}
/* Build 45: how our own estimates moved, version to version. Each call that
   carries the model's forecast (estimates: [{ fy, eps, ... }]) is a row; the
   change is against the previous call's figure for the same year. */
export function estimateTrail(log, symbol) {
  const h = history(log, symbol).filter((x) => Array.isArray(x.estimates) && x.estimates.length);
  if (!h.length) return { available: false, rows: [], years: [] };
  const years = [...new Set(h.flatMap((x) => x.estimates.map((e) => e.fy)))].sort().slice(-3);
  const rows = h.map((x, i) => {
    const prev = h[i - 1];
    const cells = years.map((fy) => {
      const e = x.estimates.find((y) => y.fy === fy), p = prev && prev.estimates.find((y) => y.fy === fy);
      const eps = e && isNum(e.eps) ? e.eps : null, was = p && isNum(p.eps) ? p.eps : null;
      return { fy, eps, changePct: isNum(eps) && isNum(was) && was !== 0 ? r2((eps / was - 1) * 100) : null };
    });
    return { at: x.at, rating: x.rating, target: x.target, cells };
  });
  const first = rows[0], last = rows[rows.length - 1];
  const drift = years.map((fy, j) => { const a = first.cells[j].eps, b = last.cells[j].eps; return { fy, changePct: rows.length > 1 && isNum(a) && isNum(b) && a !== 0 ? r2((b / a - 1) * 100) : null }; });
  return { available: true, years, rows, drift };
}

export function history(log, symbol) {
  const k = symKey(symbol);
  return arr(log).filter((x) => x && x.symbol === k).sort((a, b) => S(a.at).localeCompare(S(b.at)));
}
/* What changed from one call to the next. */
export function changes(log, symbol) {
  const h = history(log, symbol);
  return h.map((x, i) => {
    const p = h[i - 1];
    return { ...x, change: !p ? 'initiated' : p.rating !== x.rating ? `${p.rating} → ${x.rating}`
      : x.target > p.target ? 'target raised' : x.target < p.target ? 'target cut' : 'reiterated',
      targetChangePct: p && p.target ? r2((x.target / p.target - 1) * 100) : null };
  });
}

/* Keeping score. A call is judged on the price since it was made: the latest
 * live price, or the price at the next call where there is no live price.
 * Right: a Buy that rose, a Sell or Reduce that fell, a Hold within ±10%.
 * Target reached: the price has touched the target in the call's direction. */
export function trackRecord(log, live = {}, { now = new Date() } = {}) {
  const rows = [];
  const bySym = {};
  arr(log).forEach((x) => { if (x && x.symbol) (bySym[x.symbol] = bySym[x.symbol] || []).push(x); });
  for (const [sym, list] of Object.entries(bySym)) {
    list.sort((a, b) => S(a.at).localeCompare(S(b.at)));
    list.forEach((x, i) => {
      const lp = live[sym] && isNum(live[sym].price) ? live[sym].price : null;
      const next = list[i + 1];
      const later = lp != null ? lp : next ? next.price : null;
      if (!isNum(later) || !isNum(x.price) || x.price <= 0) return;
      const ret = (later / x.price - 1) * 100;
      const days = Math.max(0, Math.round((new Date(now) - new Date(x.at)) / 864e5));
      const right = x.rating === 'Buy' ? ret > 0 : (x.rating === 'Sell' || x.rating === 'Reduce') ? ret < 0 : Math.abs(ret) <= 10;
      const reached = x.rating === 'Buy' || x.rating === 'Hold' ? later >= x.target : later <= x.target;
      rows.push({ symbol: sym, name: x.name, at: x.at, rating: x.rating, price: x.price, target: x.target,
        now: r2(later), basis: lp != null ? 'live price' : 'price at the next call', returnPct: r2(ret), days, right, reached });
    });
  }
  const n = rows.length;
  const buys = rows.filter((r) => r.rating === 'Buy');
  return { rows, calls: n, right: rows.filter((r) => r.right).length, hitRatePct: n ? r2((rows.filter((r) => r.right).length / n) * 100) : null,
    reached: rows.filter((r) => r.reached).length,
    avgBuyReturnPct: buys.length ? r2(buys.reduce((s, r) => s + r.returnPct, 0) / buys.length) : null };
}

/* What needs attention, on opening the app: the price at or past the target,
 * below the bear case, results due within a week. */
export function alerts(companies, live = {}, { now = new Date() } = {}) {
  const out = [];
  for (const c of arr(companies)) {
    const call = callOf(c); if (!call) continue;
    const lp = live[call.symbol] && isNum(live[call.symbol].price) ? live[call.symbol].price : null;
    if (lp != null) {
      if ((call.rating === 'Buy' || call.rating === 'Hold') && lp >= call.target)
        out.push({ symbol: call.symbol, name: call.name, level: 'amber', what: `At ₹${r2(lp)}, past the target of ₹${call.target}: review the rating.` });
      if (isNum(call.bear) && lp <= call.bear)
        out.push({ symbol: call.symbol, name: call.name, level: 'red', what: `At ₹${r2(lp)}, below the bear case of ₹${call.bear}: the thesis needs checking.` });
    }
    /* Build 49: a quarter the daily job has seen published, that the
       research does not have yet. It replaces the "came out, bring the
       figures" reminder for that quarter. */
    let sa = null;
    try { sa = seasonAlert(c, resultNote(withPublished(c))); } catch { sa = null; }
    if (sa) out.push({ symbol: call.symbol, name: call.name, level: 'amber', kind: 'season', quarter: sa.quarter, what: sa.what });
    const nr = c.nextResults && S(c.nextResults.date);
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(nr) || /^(\d{4})-(\d{2})-(\d{2})/.exec(nr);
    if (m) {
      const d = m[3].length === 4 ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      const days = Math.round((d - new Date(now)) / 864e5);
      if (days >= 0 && days <= 7) out.push({ symbol: call.symbol, name: call.name, level: 'amber',
        what: `${S(c.nextResults.quarter) || 'Results'} due ${days === 0 ? 'today' : 'in ' + days + ' day' + (days === 1 ? '' : 's')}: make the result preview.` });
      else if (days < 0 && days >= -10 && !(sa && sa.quarter === S(c.nextResults.quarter).toUpperCase().replace(/\s+/g, ''))) out.push({ symbol: call.symbol, name: call.name, level: 'amber',
        what: `${S(c.nextResults.quarter) || 'Results'} came out ${-days} day${days === -1 ? '' : 's'} ago: bring the filed figures and make the result review.` });
    }
  }
  return out;
}

/* The coverage table: one row per company, its latest call and where it stands. */
export function coverage(companies, live = {}) {
  return arr(companies).map((c) => {
    const call = callOf(c); if (!call) return null;
    const lp = live[call.symbol] && isNum(live[call.symbol].price) ? live[call.symbol].price : null;
    const up = lp != null ? (call.target / lp - 1) * 100 : call.upsidePct;
    return { symbol: call.symbol, name: call.name, rating: call.rating, target: call.target, price: lp != null ? r2(lp) : call.price,
      priceBasis: lp != null ? 'live' : 'at research', upsidePct: r2(up), ratingNow: ratingFor(up),
      nextResults: c.nextResults && S(c.nextResults.date) ? S(c.nextResults.date) : null };
  }).filter(Boolean).sort((a, b) => (b.upsidePct ?? -1e9) - (a.upsidePct ?? -1e9));
}

/* ---------------------------------------------------- results notes -- */

const qKey = (p) => { const m = /^Q([1-4])FY(\d{2})$/.exec(S(p).toUpperCase().replace(/\s+/g, '')); return m ? Number(m[2]) * 10 + Number(m[1]) : null; };
const prevYearQ = (p) => { const m = /^Q([1-4])FY(\d{2})$/.exec(S(p).toUpperCase().replace(/\s+/g, '')); return m ? `Q${m[1]}FY${String(Number(m[2]) - 1).padStart(2, '0')}` : null; };
const nextQ = (p) => { const m = /^Q([1-4])FY(\d{2})$/.exec(S(p).toUpperCase().replace(/\s+/g, '')); if (!m) return null; const q = +m[1], y = +m[2]; return q === 4 ? `Q1FY${String(y + 1).padStart(2, '0')}` : `Q${q + 1}FY${String(y).padStart(2, '0')}`; };

/* Our estimate for a quarter: the forecast year's figure times that quarter's
 * share of the same year a year earlier (the company's own seasonality). */
export function quarterEstimate(c, quarter, forecastYear) {
  const q = arr(c?.financials?.quarterly);
  const find = (p) => q.find((x) => S(x.period).toUpperCase().replace(/\s+/g, '') === p);
  const ly = prevYearQ(quarter); if (!ly) return null;
  const fyLy = 'FY' + ly.slice(-2);
  const sameQ = find(ly);
  const lyQs = q.filter((x) => S(x.period).toUpperCase().endsWith(fyLy));
  const out = {};
  for (const k of ['revenue', 'ebitda', 'netProfit']) {
    const tot = lyQs.length === 4 && lyQs.every((x) => isNum(x[k])) ? lyQs.reduce((s, x) => s + x[k], 0) : null;
    const share = sameQ && isNum(sameQ[k]) && tot ? sameQ[k] / tot : 0.25;
    const fy = forecastYear && isNum(forecastYear[k]) ? forecastYear[k] : null;
    out[k] = fy != null ? r2(fy * share) : null;
    out[k + 'Basis'] = sameQ && tot ? `${Math.round(share * 1000) / 10}% of the year, as in ${ly}` : 'a quarter of the year (no full year of quarters to read seasonality from)';
    out.seasonal = !!(sameQ && tot) || out.seasonal === true;
  }
  return out;
}

/* The result review: the latest reported quarter against the same quarter a
 * year ago, the quarter before, our estimate and consensus where given. The
 * preview: the next quarter's estimate. */
export function resultNote(c, { forecast = null, now = new Date() } = {}) {
  const q = arr(c?.financials?.quarterly).filter((x) => qKey(x.period) != null).slice().sort((a, b) => qKey(b.period) - qKey(a.period));
  if (!q.length) return { available: false, reason: 'No quarterly results in the research.' };
  const latest = q[0];
  const P = S(latest.period).toUpperCase().replace(/\s+/g, '');
  const yoy = q.find((x) => S(x.period).toUpperCase().replace(/\s+/g, '') === prevYearQ(P));
  const qoq = q[1] && qKey(q[1].period) === qKey(P) - (P[1] === '1' ? 7 : 1) ? q[1] : q[1];
  const fyNo = Number(P.slice(-2));
  const fYear = (k) => arr(forecast).find((y) => y && y.fy === k) || null;
  const est = quarterEstimate(c, P, fYear('FY' + String(fyNo).padStart(2, '0')));
  const cons = c?.nextResults && S(c.nextResults.quarter).toUpperCase().replace(/\s+/g, '') === P ? c.nextResults.consensus || null : c?.lastResultsConsensus || null;
  const lines = ['revenue', 'ebitda', 'netProfit', 'epsDiluted'].map((k) => {
    const a = isNum(latest[k]) ? latest[k] : null;
    const pc = (x) => (isNum(a) && x && isNum(x[k]) && x[k] !== 0 ? r2((a / x[k] - 1) * 100) : null);
    /* An estimate is shown only where the company's own quarterly pattern
       could be read; a quarter of the year is no estimate. */
    const e = est && est.seasonal && isNum(est[k]) ? est[k] : null;
    const cn = cons && isNum(cons[k === 'epsDiluted' ? 'eps' : k]) ? cons[k === 'epsDiluted' ? 'eps' : k] : null;
    return { key: k, actual: a, yoyPct: pc(yoy), qoqPct: pc(qoq), estimate: e, vsEstimatePct: isNum(a) && isNum(e) && e ? r2((a / e - 1) * 100) : null,
      consensus: cn, vsConsensusPct: isNum(a) && isNum(cn) && cn ? r2((a / cn - 1) * 100) : null };
  }).filter((l) => l.actual != null);
  const np = lines.find((l) => l.key === 'netProfit');
  /* Judged on consensus where the research gave it; on our estimate only when
     the company's own seasonality could be read, since a quarter of the year
     is no estimate for a business whose fourth quarter is its largest. */
  const ref = np && (np.vsConsensusPct ?? (est && est.seasonal ? np.vsEstimatePct : null));
  const verdict = ref == null ? 'not judged (no estimate for the quarter)' : ref > 5 ? 'beat' : ref < -5 ? 'miss' : 'in line';
  const n = nextQ(P);
  const nyNo = Number(n.slice(-2));
  const preview = quarterEstimate(c, n, fYear('FY' + String(nyNo).padStart(2, '0')));
  return { available: true, quarter: P, filed: !!latest.filed, published: latest.published || null, lines, verdict, verdictOn: np && np.vsConsensusPct != null ? 'consensus' : 'our estimate',
    yoyQuarter: yoy ? S(yoy.period) : null, qoqQuarter: qoq ? S(qoq.period) : null, next: { quarter: n, estimate: preview,
      date: c?.nextResults && S(c.nextResults.date) || null, consensus: c?.nextResults && c.nextResults.consensus || null } };
}

/* Build 45: the results calendar. Every covered company's next results date,
 * soonest first, from ten days ago on (a result just out still needs its
 * review), and the same dates as an iCalendar file for the phone's calendar. */
function dateOfResults(s) {
  const t = S(s);
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(t) || /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (!m) return null;
  return m[3].length === 4 ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}
export function resultsCalendar(companies, { now = new Date() } = {}) {
  const today = new Date(now); today.setUTCHours(0, 0, 0, 0);
  const seen = new Set(), rows = [];
  for (const c of arr(companies)) {
    const nr = c && c.nextResults; const d = nr && dateOfResults(nr.date);
    const sym = symKey(c && c.symbol);
    if (!d || seen.has(sym)) continue;
    seen.add(sym);
    const days = Math.round((d - today) / 864e5);
    if (days < -10) continue;
    rows.push({ symbol: sym, name: S(c.name) || sym, quarter: S(nr.quarter) || 'Results', date: d.toISOString().slice(0, 10), days,
      consensus: nr.consensus || null, source: S(nr.source) || null,
      step: days < 0 ? 'review' : days <= 7 ? 'preview' : 'wait' });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}
export function icsOf(rows, { now = new Date() } = {}) {
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const esc = (s) => S(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const day = (iso) => iso.replace(/-/g, '');
  const next = (iso) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ''); };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Equity Analyst//Results calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const r of arr(rows).filter((x) => x.days >= 0)) {
    lines.push('BEGIN:VEVENT', 'UID:' + r.symbol + '-' + day(r.date) + '@equity-analyst', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + day(r.date), 'DTEND;VALUE=DATE:' + next(r.date),
      'SUMMARY:' + esc(r.name + ' ' + r.quarter + ' results'),
      'DESCRIPTION:' + esc('Board meeting for ' + r.quarter + ' results. Before: make the result preview. After: bring the filed figures and make the result review.' + (r.source ? ' Date from ' + r.source + '.' : '')),
      'BEGIN:VALARM', 'TRIGGER:-P2D', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(r.name + ' results in two days'), 'END:VALARM',
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
