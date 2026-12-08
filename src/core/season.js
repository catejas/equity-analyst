/* Build 49: results season. The daily filings job brings each company's
 * published quarterly results (Screener.in, on the research's own basis).
 * When a quarter appears that the research does not have, the app:
 *   - notes it on the company (`publishedQuarters`, kept apart from the
 *     research's own figures, which it never changes);
 *   - lets the Result Note review it against our estimate and the quarters
 *     before (the published quarter is labelled as published, not filed);
 *   - raises an alert on the Companies page with the Result Note and the
 *     update prompt one tap away.
 * Published statements remain a cross-check: only an exchange filing
 * replaces a research figure (build 40). */
import { divisorOf } from './filings.js';

const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const norm = (p) => S(p).toUpperCase().replace(/\s+/g, '');

/* Q1FY27 → 27*4+1. Quarters sort by this, never as text (Q4FY26 > Q2FY27 as text). */
export function qKey(p) {
  const m = /^Q([1-4])FY(\d{2})$/.exec(norm(p));
  return m ? Number(m[2]) * 4 + Number(m[1]) : null;
}
export function sortQuarters(rows) {
  return arr(rows).filter((x) => qKey(x && x.period) != null).slice().sort((a, b) => qKey(b.period) - qKey(a.period));
}
const LINES = ['revenue', 'expenses', 'ebitda', 'otherIncome', 'interestExpense', 'depreciation', 'profitBeforeTax', 'tax', 'netProfit', 'epsDiluted'];

/* The published quarters on the research's own basis, in the research's unit. */
export function publishedQuarters(payloadOrCompany, file, { index = 0 } = {}) {
  const payload = payloadOrCompany?.companies ? payloadOrCompany : null;
  const c = payload ? payload.companies[index] : payloadOrCompany;
  const sc = file && file.sources && file.sources.screener;
  if (!c || !sc) return { basis: null, rows: [] };
  const basis = /standalone/i.test(S(payload?.run?.reporting?.basis) + ' ' + S(c?.financials?.basis)) ? 'standalone' : 'consolidated';
  const b = sc.bases && sc.bases[basis] ? sc.bases[basis] : null;
  const rows = b ? arr(b.quarterly) : (S(sc.basis) === basis ? arr(sc.quarterly) : []);
  const toUnit = 1e7 / (payload ? divisorOf(payload) : 1e7);
  const out = sortQuarters(rows).map((q) => {
    const o = { period: norm(q.period) };
    for (const k of LINES) if (isNum(q[k])) o[k] = k === 'epsDiluted' ? q[k] : r2(q[k] * toUnit);
    return o;
  });
  return { basis, rows: out, url: b ? b.url : sc.url, source: S(sc.source) || 'Screener.in', lender: !!(b ? b.lender : sc.lender) };
}

/* The quarters published that the research does not have, newest first. */
export function newQuarters(payloadOrCompany, file, opts = {}) {
  const payload = payloadOrCompany?.companies ? payloadOrCompany : null;
  const c = payload ? payload.companies[opts.index || 0] : payloadOrCompany;
  const pub = publishedQuarters(payloadOrCompany, file, opts);
  const own = sortQuarters(c && c.financials && c.financials.quarterly);
  const top = own.length ? qKey(own[0].period) : null;
  const rows = pub.rows.filter((q) => top == null || qKey(q.period) > top);
  return { ...pub, researchLatest: own.length ? norm(own[0].period) : null, rows };
}

/* What the app keeps on the company: the new quarters, where they came from
 * and when. Null when there is nothing new. */
export function seasonNote(payloadOrCompany, file, { index = 0, now = new Date() } = {}) {
  const n = newQuarters(payloadOrCompany, file, { index });
  if (!n.rows.length) return null;
  return { source: n.source, basis: n.basis, url: n.url || null, fetchedAt: file.updatedAt || null, checkedAt: new Date(now).toISOString(),
    researchLatest: n.researchLatest, quarters: n.rows.map((q) => Object.assign({ published: n.source }, q)) };
}

/* The research's quarters with the published new ones put in front, each
 * marked, for the result note. The research's own rows are not touched. */
export function withPublished(c) {
  const pq = c && c.publishedQuarters && arr(c.publishedQuarters.quarters);
  if (!pq || !pq.length) return c;
  const own = arr(c.financials && c.financials.quarterly);
  const have = {}; own.forEach((q) => { have[norm(q.period)] = 1; });
  const add = pq.filter((q) => !have[norm(q.period)]);
  if (!add.length) return c;
  return Object.assign({}, c, { financials: Object.assign({}, c.financials, { quarterly: add.concat(own) }) });
}

/* One line for the alert: the quarter, its growth on a year ago, and the
 * verdict when our estimate could be read. */
export function seasonAlert(c, rn) {
  const pq = c && c.publishedQuarters; if (!pq || !arr(pq.quarters).length) return null;
  const q = arr(pq.quarters)[0];
  const lines = rn && rn.available && rn.quarter === q.period ? rn.lines : [];
  const np = lines.find((l) => l.key === 'netProfit'), rv = lines.find((l) => l.key === 'revenue');
  const pc = (v) => (v == null ? null : (v >= 0 ? '+' : '') + (Math.round(v * 10) / 10) + '%');
  const bits = [];
  if (rv && rv.yoyPct != null) bits.push('revenue ' + pc(rv.yoyPct) + ' on a year ago');
  if (np && np.yoyPct != null) bits.push('net profit ' + pc(np.yoyPct));
  const verdict = rn && rn.available && rn.quarter === q.period && /beat|miss|in line/.test(rn.verdict) ? rn.verdict : null;
  return { quarter: q.period, source: pq.source, more: arr(pq.quarters).length - 1, verdict,
    what: `${q.period} results published (${pq.source})${bits.length ? ': ' + bits.join(', ') : ''}${verdict ? '; ' + verdict + ' against ' + rn.verdictOn : ''}. The Result Note reviews it; update the research to take it in.` };
}
