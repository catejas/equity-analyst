/* Build 43. Peers compared like with like, inputs linked to their commodity
 * prices, and a model portfolio from the covered companies.
 *
 * Peers. A peer whose year ends in December (or June) is not on the same
 * twelve months as an Indian company's March year, and peer figures arrive
 * dated weeks or months apart, some trailing (TTM), some for a financial
 * year. calendarise() puts a figure on the March year; comparability() says
 * what in a peer table is not like with like.
 */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const r2 = (v) => (isNum(v) ? Math.round(v * 100) / 100 : null);

/* A company whose year ends in month m: its two years ending in year Y-1 and
 * year Y, weighted by the months each shares with April (Y-1) – March (Y). */
export function calendarise(prevYear, thisYear, fyEndMonth = 3) {
  const m = Number(fyEndMonth);
  if (!(m >= 1 && m <= 12)) return null;
  const k = (m - 3 + 12) % 12;                    // months the year-end falls after March
  if (k === 0) return isNum(thisYear) ? thisYear : null;
  if (!isNum(prevYear) || !isNum(thisYear)) return null;
  return r2((k / 12) * prevYear + ((12 - k) / 12) * thisYear);
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function dateOf(s) {
  const t = S(s);
  let m = /(\d{1,2})[-/ ](\d{1,2})[-/ ](\d{4})/.exec(t);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  m = /(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = /(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ](\d{4})/.exec(t);
  if (m && MON[m[2].toLowerCase()]) return Date.UTC(+m[3], MON[m[2].toLowerCase()] - 1, +m[1]);
  return null;
}
export function basisOf(p) {
  const t = (S(p.asOf) + ' ' + S(p.source) + ' ' + S(p.note) + ' ' + S(p.basis)).toUpperCase();
  return /\bTTM\b|TRAILING/.test(t) ? 'TTM' : /\bCY\d{2}/.test(t) ? 'CY' : /\bFY\d{2}/.test(t) ? 'FY' : '';
}

/* What in a peer table is not like with like. */
export function comparability(peers, { maxDays = 90 } = {}) {
  const ps = arr(peers).filter((p) => p && S(p.name));
  const dated = ps.map((p) => ({ p, d: dateOf(p.asOf) })).filter((x) => x.d != null);
  const sorted = dated.map((x) => x.d).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const flags = [];
  for (const { p, d } of dated) {
    const days = Math.round(Math.abs(d - median) / 864e5);
    if (days > maxDays) flags.push({ name: S(p.name), what: `figures dated ${S(p.asOf)}, ${days} days from the others` });
  }
  const bases = [...new Set(ps.map(basisOf).filter(Boolean))];
  if (bases.length > 1) flags.push({ name: 'the table', what: `mixes ${bases.join(' and ')} figures` });
  const calendarised = [];
  for (const p of ps) {
    const m = Number(p.fyEndMonth);
    if (m && m !== 3) {
      flags.push({ name: S(p.name), what: `year ends in month ${m}; its figures are put on the April–March year where it gave two years` });
      const e = p.epsByYear && typeof p.epsByYear === 'object' ? p.epsByYear : null;
      if (e) {
        const ys = Object.keys(e).filter((k) => isNum(e[k])).sort();
        if (ys.length >= 2) {
          const cal = calendarise(e[ys[ys.length - 2]], e[ys[ys.length - 1]], m);
          calendarised.push({ name: S(p.name), eps: cal, from: ys.slice(-2), pe: isNum(p.price) && cal ? r2(p.price / cal) : null });
        }
      }
    }
  }
  return { flags, calendarised, dated: dated.length, of: ps.length };
}

/* Commodity links. Each key input with its share of costs gives the change
 * in EBITDA from a 10% move in its price, all else equal. */
export function commodityImpact(c, { move = 0.1 } = {}) {
  const links = arr(c?.commodityLinks).filter((x) => x && S(x.commodity) && isNum(x.shareOfCostPct));
  if (!links.length) return null;
  const ann = arr(c?.financials?.annual).filter((r) => r && isNum(r.revenue)).slice().sort((a, b) => S(b.period).localeCompare(S(a.period)));
  const last = ann[0];
  if (!last) return null;
  const ebitda = isNum(last.ebitda) ? last.ebitda : null;
  const costs = isNum(ebitda) ? last.revenue - ebitda : null;
  return {
    period: S(last.period), move,
    rows: links.map((x) => {
      const hit = isNum(costs) ? costs * (x.shareOfCostPct / 100) * move : null;
      return { commodity: S(x.commodity), shareOfCostPct: x.shareOfCostPct, price: isNum(x.price) ? x.price : null, unit: S(x.unit),
        passThrough: S(x.passThrough), ebitdaChange: r2(hit == null ? null : -hit),
        ebitdaChangePct: hit != null && ebitda ? r2((-hit / ebitda) * 100) : null, source: S(x.source) };
    }),
  };
}

/* A model portfolio from the covered companies rated Buy or Hold with
 * upside: weight in proportion to upside over volatility, at most 25% each,
 * and no more than a position the market can take in five days at a fifth
 * of the average daily value. */
export function modelPortfolio(rows, { capital = 1e7, maxWeight = 0.25, minUpside = 5 } = {}) {
  const pool = arr(rows).filter((r) => r && (r.rating === 'Buy' || r.rating === 'Hold') && isNum(r.upsidePct) && r.upsidePct >= minUpside);
  if (!pool.length) return { rows: [], cash: 1, capital };
  const score = pool.map((r) => r.upsidePct / Math.max(15, isNum(r.volatilityPct) ? r.volatilityPct : 30));
  const tot = score.reduce((a, b) => a + b, 0);
  let w = score.map((s) => s / tot);
  /* Cap, and hand what is cut to the rest, a few times over. */
  for (let i = 0; i < 6; i++) {
    const over = w.map((x) => Math.max(0, x - maxWeight)), cut = over.reduce((a, b) => a + b, 0);
    if (cut < 1e-9) break;
    w = w.map((x) => Math.min(x, maxWeight));
    const room = w.map((x) => (x < maxWeight ? maxWeight - x : 0)), roomTot = room.reduce((a, b) => a + b, 0);
    if (roomTot <= 0) break;
    w = w.map((x, j) => x + cut * (room[j] / roomTot));
  }
  const out = pool.map((r, j) => {
    const cap = isNum(r.avgDailyValueCr) ? (r.avgDailyValueCr * 1e7 * 0.2 * 5) / capital : null;
    const weight = isNum(cap) ? Math.min(w[j], cap) : w[j];
    return { symbol: r.symbol, name: r.name, rating: r.rating, upsidePct: r.upsidePct, weightPct: r2(weight * 100),
      liquidityCapped: isNum(cap) && cap < w[j] };
  });
  const used = out.reduce((s, r) => s + r.weightPct, 0);
  return { rows: out.sort((a, b) => b.weightPct - a.weightPct), cashPct: r2(Math.max(0, 100 - used)), capital,
    rule: 'Weight in proportion to upside over volatility; at most 25% in one company; no more than five days at a fifth of its average daily traded value.' };
}

/* Build 43. The event note: one event (an order, an acquisition, a rule
 * change, a management exit) and what it does to the call. */
export function eventPrompt(c, what = '') {
  const name = S(c?.name) || S(c?.symbol);
  return [
    `Event note: ${name} (${S(c?.symbol)}).`,
    '',
    what ? `The event: ${what}` : 'Find the most important event for this company in the last 30 days: an order, an acquisition or sale, a capacity start, a regulatory or policy change, a management change, a rating action or a legal outcome.',
    '',
    'Report it from the exchange filing or the company’s own release first, then reputable press. Give its size in INR crore and its share of revenue or order book, what it changes in the next two years’ revenue, EBITDA and EPS (in percent, your best estimate with the reasoning), and whether it changes the investment case.',
    '',
    'Reply with ONE fenced json block and nothing after it:',
    '```json',
    JSON.stringify({ event: { symbol: S(c?.symbol), date: 'DD-MM-YYYY', type: 'order | acquisition | capacity | policy | management | rating | legal | other',
      headline: '', whatHappened: '', sizeCr: 0, shareOfRevenuePct: 0,
      impact: { revenuePct: 0, ebitdaPct: 0, epsPct: 0, years: 'FY27-FY28', reasoning: '' },
      changesTheCase: 'yes | no | partly', why: '', sources: [{ title: '', publisher: '', date: '', url: '' }] } }),
    '```',
  ].join('\n');
}
export function isEvent(obj) { return !!(obj && typeof obj === 'object' && obj.event && typeof obj.event === 'object' && S(obj.event.headline)); }
