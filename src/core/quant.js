/* Build 45. Factor scores: where the company stands among its own peers on
 * value, quality and growth, as a percentile (100 = best in the group).
 *
 * The peers are the research's peer table. The company's own row is taken
 * from that table when it is there (BEL lists itself), and otherwise worked
 * out from its reported accounts and price. A metric is ranked only when at
 * least three companies in the group report it, so a score never rests on a
 * comparison of two. Momentum is the company's own returns: the research
 * does not give the peers', so it is shown, not ranked. */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const S = (v) => (v == null ? '' : String(v));
const arr = (v) => (Array.isArray(v) ? v : []);
const r1 = (x) => Math.round(x * 10) / 10;

/* higher: true when a larger number is better. */
export const METRICS = {
  value:   [['pe', 'P/E', false], ['pb', 'P/B', false], ['evEbitda', 'EV/EBITDA', false]],
  quality: [['roe', 'ROE', true], ['roa', 'ROA', true], ['ebitdaMargin', 'EBITDA margin', true], ['nim', 'NIM', true], ['gnpa', 'Gross NPA', false]],
  growth:  [['revGrowth', 'Revenue growth', true], ['advancesGrowth', 'Advances growth', true]],
};
export const FACTOR_NAMES = { value: 'Value', quality: 'Quality', growth: 'Growth' };

const key = (x) => S(x).toUpperCase().replace(/\.(NS|BO)$/, '').replace(/[^A-Z0-9]/g, '');
const ordered = (fin) => arr(fin && fin.annual).filter((r) => r && r.period).slice().sort((a, b) => (S(a.period) < S(b.period) ? -1 : 1));

/* The company's own row, from its peer-table entry or its accounts. */
export function selfRow(c) {
  const peers = arr(c && c.peers);
  const nm = key(c && c.name), sy = key(c && c.symbol);
  const hit = peers.find((p) => (sy && key(p.symbol) === sy) || (nm && key(p.name) === nm));
  const rows = ordered(c && c.financials), last = rows[rows.length - 1], prev = rows[rows.length - 2];
  const price = c && c.valuation && c.valuation.currentPrice;
  const own = {};
  if (last) {
    const eps = isNum(last.epsDiluted) ? last.epsDiluted : last.epsBasic;
    if (isNum(price) && isNum(eps) && eps > 0) own.pe = r1(price / eps);
    if (isNum(price) && isNum(last.shareholdersEquity) && isNum(last.sharesOutstanding) && last.sharesOutstanding > 0 && last.shareholdersEquity > 0)
      own.pb = Math.round(price / (last.shareholdersEquity / last.sharesOutstanding) * 100) / 100;
    const eq = prev && isNum(prev.shareholdersEquity) && isNum(last.shareholdersEquity) ? (prev.shareholdersEquity + last.shareholdersEquity) / 2 : last.shareholdersEquity;
    if (isNum(last.netProfit) && isNum(eq) && eq > 0) own.roe = r1(last.netProfit / eq * 100);
    if (prev && isNum(last.revenue) && isNum(prev.revenue) && prev.revenue > 0) own.revGrowth = r1((last.revenue / prev.revenue - 1) * 100);
  }
  const base = { name: S(c && c.name) || S(c && c.symbol), symbol: S(c && c.symbol), self: true };
  /* The peer table's figures win; the accounts fill what it leaves out. */
  return Object.assign(base, own, hit ? Object.fromEntries(Object.entries(hit).filter(([, v]) => isNum(v))) : {});
}

/* Percentile of v among vals, 100 = best. Ties share the average rank. */
function pct(v, vals, higher) {
  const n = vals.length;
  if (n < 2) return null;
  const better = vals.filter((x) => (higher ? x > v : x < v)).length;
  const same = vals.filter((x) => x === v).length - 1;
  return Math.round((1 - (better + same / 2) / (n - 1)) * 100);
}

export function factorScores(c, { minCount = 3 } = {}) {
  if (!c) return { available: false, reason: 'No company.' };
  const me = selfRow(c);
  const others = arr(c.peers).filter((p) => p && p.listed !== false)
    .filter((p) => !((me.symbol && key(p.symbol) === key(me.symbol)) || key(p.name) === key(me.name)));
  const group = [me].concat(others.map((p) => Object.assign({ name: S(p.name), symbol: S(p.symbol) }, Object.fromEntries(Object.entries(p).filter(([, v]) => isNum(v))))));
  if (group.length < minCount) return { available: false, reason: 'Fewer than ' + minCount + ' companies in the peer table.' };
  /* A multiple of zero or below is not a cheap stock; it is a loss. */
  const usable = (m, v) => isNum(v) && (['pe', 'pb', 'evEbitda'].includes(m) ? v > 0 : true);
  const ranked = [], skipped = [];
  const scores = group.map(() => ({}));
  for (const [factor, list] of Object.entries(METRICS)) {
    for (const [m, label, higher] of list) {
      const have = group.map((g, i) => [i, g[m]]).filter(([, v]) => usable(m, v));
      if (have.length < minCount) { if (have.length) skipped.push(label); continue; }
      ranked.push({ factor, metric: m, label, higher, count: have.length });
      const vals = have.map(([, v]) => v);
      for (const [i, v] of have) (scores[i][factor] = scores[i][factor] || []).push(pct(v, vals, higher));
    }
  }
  if (!ranked.length) return { available: false, reason: 'No metric is reported by ' + minCount + ' or more companies in the peer table.' };
  const avg = (xs) => (xs && xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const rows = group.map((g, i) => {
    const f = { value: avg(scores[i].value), quality: avg(scores[i].quality), growth: avg(scores[i].growth) };
    const have = Object.values(f).filter(isNum);
    return { name: g.name, symbol: g.symbol, self: !!g.self, ...f, composite: have.length ? avg(have) : null,
      metrics: Object.fromEntries(ranked.map((r) => [r.metric, isNum(g[r.metric]) ? g[r.metric] : null])) };
  });
  const mine = rows[0];
  const order = rows.filter((r) => isNum(r.composite)).slice().sort((a, b) => b.composite - a.composite);
  const pos = order.indexOf(mine) + 1;
  const perf = (c.snapshot && c.snapshot.performance) || {};
  const momentum = ['m1', 'm3', 'm6', 'm12'].filter((k) => isNum(perf[k])).map((k) => ({ period: { m1: '1 month', m3: '3 months', m6: '6 months', m12: '12 months' }[k], returnPct: perf[k] }));
  const strongest = ['value', 'quality', 'growth'].filter((k) => isNum(mine[k])).sort((a, b) => mine[b] - mine[a]);
  return { available: true, rows, ranked, skipped: [...new Set(skipped)], count: group.length,
    position: pos || null, of: order.length, strongest: strongest[0] || null, weakest: strongest[strongest.length - 1] || null,
    momentum, momentumBenchmark: S(perf.benchmark) || null, evidence: 'CALCULATION' };
}
