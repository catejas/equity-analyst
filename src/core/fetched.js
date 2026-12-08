/* Build 50: less work for the research tool. The daily job's published
 * statements (Screener.in) already hold what the research is most often asked
 * for again: a bellwether's latest quarter and its EPS history for the Sector
 * Finder, and a peer's returns and margins for the company report. Where the
 * research left such a figure out, the app fills it from the published
 * statements and says so; it never replaces a figure the research gave.
 * Only an exchange filing replaces a research figure (build 40). */
import { sortQuarters, qKey } from './season.js';

const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const fyKey = (p) => { const m = /^FY(\d{2})$/.exec(S(p).toUpperCase().replace(/\s+/g, '')); return m ? Number(m[1]) : null; };

/* One basis of a company's published statements: consolidated unless asked
 * otherwise (the Finder asks consolidated), falling back to what there is. */
export function basisOf(file, basis = 'consolidated') {
  const sc = file && file.sources && file.sources.screener;
  if (!sc) return null;
  const b = sc.bases && (sc.bases[basis] || sc.bases[Object.keys(sc.bases)[0]]);
  const annual = arr(b ? b.annual : sc.annual).filter((r) => fyKey(r.period) != null).slice().sort((x, y) => fyKey(y.period) - fyKey(x.period));
  return { source: S(sc.source) || 'Screener.in', basis: b ? (sc.bases[basis] ? basis : Object.keys(sc.bases)[0]) : S(sc.basis),
    lender: !!(b ? b.lender : sc.lender), annual, quarterly: sortQuarters(b ? b.quarterly : sc.quarterly), url: b ? b.url : sc.url, at: file.updatedAt || null };
}

/* The latest full year, read the way the peer table reads it. */
export function annualFacts(file, basis) {
  const p = basisOf(file, basis); if (!p || !p.annual.length) return null;
  const [a, b] = p.annual;
  const growth = b && isNum(a.revenue) && isNum(b.revenue) && b.revenue > 0 ? r2((a.revenue / b.revenue - 1) * 100) : null;
  const eq = (r) => (r && isNum(r.shareholdersEquity) ? r.shareholdersEquity : r && isNum(r.shareCapital) && isNum(r.reserves) ? r.shareCapital + r.reserves : null);
  const eqA = eq(a), eqB = eq(b);
  const avgEq = isNum(eqA) && isNum(eqB) ? (eqA + eqB) / 2 : eqA;
  return { fy: S(a.period), source: p.source, basis: p.basis,
    revGrowth: growth,
    ebitdaMargin: !p.lender && isNum(a.ebitda) && isNum(a.revenue) && a.revenue > 0 ? r2(a.ebitda / a.revenue * 100) : null,
    roe: isNum(a.netProfit) && isNum(avgEq) && avgEq > 0 ? r2(a.netProfit / avgEq * 100) : null,
    epsDiluted: isNum(a.epsDiluted) ? a.epsDiluted : null };
}

/* Peer rows: fill what the research left out, and record what was filled. */
const PEER_FIELDS = [['roe', 'roe'], ['revGrowth', 'revGrowth'], ['ebitdaMargin', 'ebitdaMargin']];
export function fillPeers(peers, files) {
  const out = [], filled = [];
  for (const row of arr(peers)) {
    const sym = S(row && row.symbol).toUpperCase().replace(/\.(NS|BO)$/, '');
    const f = sym && files ? files[sym] : null;
    const facts = f ? (f.sources ? annualFacts(f) : f) : null;
    if (!facts) { out.push(row); continue; }
    const r = Object.assign({}, row), got = [];
    for (const [k, fk] of PEER_FIELDS) if (!isNum(r[k]) && isNum(facts[fk])) { r[k] = facts[fk]; got.push(k); }
    if (got.length) { r.filledFrom = { source: facts.source, fy: facts.fy, basis: facts.basis, fields: got }; filled.push({ symbol: sym, fields: got }); }
    out.push(r);
  }
  return { peers: out, filled };
}

/* A Finder bellwether: the latest quarter against the same quarter a year
 * earlier, and the EPS of each year with the trailing twelve months. */
export function bellwetherFacts(file) {
  const p = basisOf(file, 'consolidated'); if (!p) return null;
  const q = p.quarterly[0];
  const ly = q ? p.quarterly.find((x) => qKey(x.period) === qKey(q.period) - 4) : null;
  const quarter = q && ly && isNum(q.revenue) && isNum(ly.revenue) && isNum(q.netProfit) && isNum(ly.netProfit)
    ? { period: q.period.replace(/^(Q\d)(FY\d{2})$/, '$1 $2'), revenue: q.revenue, revenuePrev: ly.revenue, profit: q.netProfit, profitPrev: ly.netProfit } : null;
  const eps = p.annual.filter((r) => isNum(r.epsDiluted)).slice(0, 6).map((r) => ({ fy: S(r.period), eps: r.epsDiluted })).reverse();
  const last4 = p.quarterly.slice(0, 4);
  const epsTtm = last4.length === 4 && last4.every((x) => isNum(x.epsDiluted)) && qKey(last4[0].period) - qKey(last4[3].period) === 3
    ? r2(last4.reduce((s, x) => s + x.epsDiluted, 0)) : null;
  return { source: p.source, at: p.at, quarter, eps, epsTtm };
}

/* The whole screen: every bellwether missing its quarter or with fewer than
 * three years of EPS is filled from its published statements, where the job
 * has them. Returns a copy; the reply itself is left as it was sent. */
export function fillFinder(payload, files) {
  const d = JSON.parse(JSON.stringify(payload || {}));
  const filled = [];
  for (const s of arr(d.sectors)) for (const b of arr(s && s.bellwethers)) {
    const sym = S(b && b.symbol).toUpperCase().replace(/\.(NS|BO)$/, '');
    const f = sym && files ? files[sym] : null; if (!f) continue;
    const x = bellwetherFacts(f); if (!x) continue;
    const got = [];
    const q = b.quarter && typeof b.quarter === 'object' ? b.quarter : null;
    const qOk = q && isNum(q.revenue) && isNum(q.revenuePrev) && isNum(q.profit) && isNum(q.profitPrev);
    if (!qOk && x.quarter) { b.quarter = Object.assign({}, x.quarter, { source: x.source + ' (published statements, filled by the app)' }); got.push('quarter'); }
    const epsN = arr(b.eps).filter((e) => e && isNum(e.eps)).length;
    if (epsN < 3 && x.eps.length >= 3) { b.eps = x.eps; b.epsSource = x.source + ' (published statements, filled by the app)'; got.push('eps'); }
    if (!isNum(b.epsTtm) && isNum(x.epsTtm)) { b.epsTtm = x.epsTtm; got.push('epsTtm'); }
    if (got.length) { b.filledFrom = { source: x.source, at: x.at, fields: got }; filled.push({ sector: S(s.name || s.sector), symbol: sym, fields: got }); }
  }
  return { payload: d, filled };
}

/* Every symbol a screen names as a bellwether, for the job to fetch. */
export function bellwetherSymbols(payload) {
  const out = new Set();
  for (const s of arr(payload && payload.sectors)) for (const b of arr(s && s.bellwethers)) {
    const sym = S(b && b.symbol).toUpperCase().replace(/\.(NS|BO)$/, '').replace(/[^A-Z0-9&_-]/g, '');
    if (sym) out.add(sym);
  }
  return [...out].sort();
}
