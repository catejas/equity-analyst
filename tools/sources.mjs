/* Build 46. Readers for the published financial statements the filings job can
 * reach from GitHub's servers, and the polite fetching they share.
 *
 * Probed from GitHub on 07-12-2026 (tools/probe-sources.mjs):
 *   - NSE API and archives: no answer in 20 s.
 *   - BSE API: 403 Access Denied.
 *   - Yahoo Finance: robots.txt disallows the data path.
 *   - Moneycontrol, ICICI Direct: answer, but the statements load by script
 *     after the page opens, so a plain request carries no figures.
 *   - Sharekhan: answers, no statements in the page.
 *   - Screener.in: answers; quarterly results, ten years of profit and loss,
 *     balance sheet and cash flow, consolidated and standalone.
 *   - Groww: answers; five years of revenue, profit and net worth,
 *     consolidated and standalone, in the page's own data.
 *
 * Rules kept here, not left to each caller:
 *   - say who we are (no browser disguise);
 *   - fetch a path only when the site's robots.txt allows it;
 *   - one request at a time to a host, with a pause between;
 *   - give up on a request after a timeout, and on a source after it has
 *     failed several times in a row (it is not answering today).
 *
 * These are aggregators, not the company's filing. The app shows them beside
 * the research as a cross-check; only an exchange filing replaces a figure. */

export const UA = 'EquityAnalyst/1.0 (academic research tool; +https://github.com/catejas/equity-analyst)';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- numbers and periods ---------- */

/* "1,23,456" / "-1,470" / "25%" / "" -> number or null. */
export function num(s) {
  const t = String(s ?? '').replace(/&nbsp;| /g, '').replace(/,/g, '').replace(/%$/, '').trim();
  if (!t || t === '-' || t === '--') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/* "Mar 2026" -> FY26; "Sep 2026" as a quarter -> Q2FY27 (Indian April-March year). */
export function periodOf(label, { quarter = false } = {}) {
  const m = /([A-Za-z]{3})[a-z]*\s*'?(\d{2,4})/.exec(String(label || ''));
  if (!m) return null;
  const mo = MON[m[1].toLowerCase()]; if (!mo) return null;
  let y = Number(m[2]); if (y < 100) y += 2000;
  const fy = mo >= 4 ? y + 1 : y;
  const yy = String(fy).slice(-2);
  if (!quarter) return mo === 3 ? 'FY' + yy : null;
  const q = mo >= 4 && mo <= 6 ? 1 : mo <= 9 && mo >= 7 ? 2 : mo >= 10 ? 3 : 4;
  return 'Q' + q + 'FY' + yy;
}

const strip = (h) => String(h).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&#x27;/g, "'").replace(/\s+/g, ' ').trim();

/* ---------- Screener.in ---------- */

/* Row label (as shown) -> field. A lender's page says Revenue for interest
   earned and Interest for interest expended; a company's page says Sales. */
const SCREENER_ROWS = {
  'sales': 'revenue', 'revenue': 'revenue', 'expenses': 'expenses', 'operating profit': 'ebitda', 'financing profit': 'financingProfit',
  'other income': 'otherIncome', 'interest': 'interestExpense', 'depreciation': 'depreciation', 'profit before tax': 'profitBeforeTax',
  'tax %': 'taxPct', 'net profit': 'netProfit', 'eps in rs': 'epsDiluted', 'dividend payout %': 'payoutPct',
  'equity capital': 'shareCapital', 'reserves': 'reserves', 'borrowings': 'totalDebt', 'borrowing': 'totalDebt', 'deposits': 'deposits',
  'other liabilities': 'otherLiabilities', 'total liabilities': 'totalLiabilities', 'fixed assets': 'fixedAssets', 'cwip': 'cwip',
  'investments': 'investments', 'other assets': 'otherAssets', 'total assets': 'totalAssets',
  'cash from operating activity': 'cashFromOperations', 'cash from investing activity': 'cashFromInvesting',
  'cash from financing activity': 'cashFromFinancing', 'net cash flow': 'netCashFlow', 'free cash flow': 'freeCashFlow',
};

function screenerTable(html, id, { quarter = false } = {}) {
  const sec = new RegExp('<section[^>]*id="' + id + '"[\\s\\S]*?</section>').exec(html);
  if (!sec) return [];
  const t = sec[0];
  const th = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => strip(m[1]));
  const periods = th.map((h) => periodOf(h, { quarter }));
  const byP = {};
  for (const tr of t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const tds = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (tds.length < 2) continue;
    const label = strip(tds[0]).replace(/\s*\+\s*$/, '').toLowerCase();
    const f = SCREENER_ROWS[label];
    if (!f) continue;
    tds.forEach((cell, i) => {
      const p = periods[i]; if (!i || !p) return;
      const v = num(strip(cell)); if (!isNum(v)) return;
      (byP[p] = byP[p] || { period: p })[f] = v;
    });
  }
  return Object.values(byP).map((r) => {
    /* What the app's reconciler names: equity is capital plus reserves; a
       lender's Revenue is its interest earned. */
    if (isNum(r.shareCapital) && isNum(r.reserves)) r.shareholdersEquity = Math.round((r.shareCapital + r.reserves) * 100) / 100;
    if (isNum(r.profitBeforeTax) && isNum(r.taxPct)) r.tax = Math.round(r.profitBeforeTax * r.taxPct) / 100;
    if (isNum(r.financingProfit) && isNum(r.revenue)) r.interestIncome = r.revenue;
    return r;
  });
}

export function parseScreener(html, { basis = null } = {}) {
  const h = String(html || '');
  const name = strip((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h) || [])[1] || '') || null;
  const merge = (a, b) => { const m = {}; for (const r of a.concat(b)) m[r.period] = Object.assign(m[r.period] || {}, r); return Object.values(m); };
  const annual = merge(merge(screenerTable(h, 'profit-loss'), screenerTable(h, 'balance-sheet')), screenerTable(h, 'cash-flow'))
    .sort((a, b) => (a.period < b.period ? 1 : -1));
  /* Newest first by fiscal quarter, not as text (as text Q4FY26 sorts above Q2FY27). */
  const qk = (p) => { const m = /^Q([1-4])FY(\d{2})$/.exec(String(p || '')); return m ? Number(m[2]) * 4 + Number(m[1]) : -1; };
  const quarterly = screenerTable(h, 'quarters', { quarter: true }).sort((a, b) => qk(b.period) - qk(a.period));
  const lender = annual.some((r) => isNum(r.financingProfit));
  return { source: 'Screener.in', name, basis, lender, unit: 'crore', annual, quarterly };
}

/* ---------- Groww ---------- */

const GROWW_ROWS = { revenue: 'totalIncome', profit: 'netProfit', 'net worth': 'shareholdersEquity' };

export function parseGroww(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(String(html || ''));
  if (!m) return null;
  let d; try { d = JSON.parse(m[1]); } catch { return null; }
  const sd = d?.props?.pageProps?.stockData; if (!sd) return null;
  const v2 = sd.financialStatementV2 || {};
  const out = { source: 'Groww', name: sd.header?.displayName || null, isin: sd.header?.isin || null, unit: 'crore', bases: {} };
  for (const [basis, rows] of Object.entries(v2)) {
    const byP = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      const f = GROWW_ROWS[String(r.title || '').toLowerCase()]; if (!f) continue;
      for (const [y, v] of Object.entries(r.yearly || {})) {
        if (!isNum(v) || !/^\d{4}$/.test(y)) continue;
        const p = 'FY' + y.slice(-2);
        (byP[p] = byP[p] || { period: p })[f] = v;
      }
    }
    out.bases[basis.toLowerCase()] = Object.values(byP).sort((a, b) => (a.period < b.period ? 1 : -1));
  }
  return Object.keys(out.bases).length ? out : null;
}

/* The page address Groww gives a company, from its registered name:
   "Bharat Electronics Limited" -> bharat-electronics-ltd. Two spellings of
   "&" are tried by the caller. */
export function growwSlugs(name) {
  const base = String(name || '').toLowerCase().replace(/\blimited\b/g, 'ltd').replace(/\./g, '').replace(/'/g, '');
  const a = base.replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const b = base.replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return [...new Set([a, b, a.endsWith('-ltd') ? a : a + '-ltd'])].filter(Boolean);
}

/* ---------- robots.txt and polite fetching ---------- */

export function robotsRules(text) {
  /* Groups: one or more User-agent lines, then their rules. Ours is the "*"
     group (we have no group of our own). */
  const groups = []; let g = null, inAgents = false;
  for (const line of String(text || '').split(/\r?\n/)) {
    const i = line.replace(/#.*/, '').indexOf(':'); if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase(), val = line.replace(/#.*/, '').slice(i + 1).trim();
    if (key === 'user-agent') { if (!inAgents) { g = { agents: [], disallow: [] }; groups.push(g); } g.agents.push(val.toLowerCase()); inAgents = true; }
    else { inAgents = false; if (g && key === 'disallow' && val) g.disallow.push(val); }
  }
  return groups.filter((x) => x.agents.includes('*')).flatMap((x) => x.disallow);
}
export function robotsAllows(rules, pathAndQuery) {
  const rx = (d) => new RegExp('^' + d.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*'));
  return !rules.some((d) => rx(d).test(pathAndQuery));
}

export function politeClient({ fetchFn = fetch, timeoutMs = 20000, pauseMs = 1500, failLimit = 4, log = () => {} } = {}) {
  const robots = {}, last = {}, fails = {};
  const raw = async (url, accept) => {
    const r = await fetchFn(url, { headers: { 'User-Agent': UA, Accept: accept }, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
    return { status: r.status, text: await r.text() };
  };
  return {
    down: (host) => (fails[host] || 0) >= failLimit,
    async get(url, accept = 'text/html') {
      const u = new URL(url), host = u.host;
      if ((fails[host] || 0) >= failLimit) return { status: 'skipped', text: '', why: host + ' did not answer ' + failLimit + ' times in a row; not asked again this run' };
      if (!(host in robots)) {
        try { const r = await raw(u.origin + '/robots.txt', 'text/plain'); robots[host] = r.status < 400 ? robotsRules(r.text) : []; }
        catch { robots[host] = []; }
      }
      if (!robotsAllows(robots[host], u.pathname + u.search)) return { status: 'robots', text: '', why: 'robots.txt disallows ' + u.pathname };
      const wait = (last[host] || 0) + pauseMs - Date.now(); if (wait > 0) await sleep(wait);
      last[host] = Date.now();
      try {
        const r = await raw(url, accept);
        if (r.status >= 500 || r.status === 403 || r.status === 429) fails[host] = (fails[host] || 0) + 1; else fails[host] = 0;
        return { status: r.status, text: r.text, why: r.status >= 400 ? 'HTTP ' + r.status : null };
      } catch (e) {
        fails[host] = (fails[host] || 0) + 1;
        const why = e && e.name === 'TimeoutError' ? 'no answer in ' + timeoutMs / 1000 + ' s' : String(e?.cause?.code || e?.message || e);
        log(`  ${host}: ${why}`);
        return { status: 'error', text: '', why };
      }
    },
  };
}

/* ---------- one company from every source ---------- */

export async function fetchCompany(symbol, { client, name = null, log = () => {} } = {}) {
  const sources = {}, errors = [];
  /* Screener: both pages, so the research is compared on its own basis
     (PNB's research is standalone; BEL's consolidated). A company without
     subsidiaries has only the standalone page. */
  const bases = {};
  for (const [basis, path] of [['consolidated', `/company/${encodeURIComponent(symbol)}/consolidated/`], ['standalone', `/company/${encodeURIComponent(symbol)}/`]]) {
    const r = await client.get('https://www.screener.in' + path);
    if (r.status === 200) {
      const p = parseScreener(r.text, { basis });
      if (p.annual.length) { bases[basis] = { url: 'https://www.screener.in' + path, annual: p.annual, quarterly: p.quarterly, lender: p.lender }; name = name || p.name; }
    } else errors.push('Screener ' + basis + ': ' + (r.why || r.status));
  }
  const first = bases.consolidated || bases.standalone;
  if (first) sources.screener = { source: 'Screener.in', name, unit: 'crore', basis: bases.consolidated ? 'consolidated' : 'standalone',
    url: first.url, lender: first.lender, annual: first.annual, quarterly: first.quarterly, bases };
  /* Groww: the page named for the company. */
  for (const slug of growwSlugs(name)) {
    const url = 'https://groww.in/stocks/' + slug;
    const r = await client.get(url);
    if (r.status === 200) {
      const g = parseGroww(r.text);
      if (g) { sources.groww = Object.assign(g, { url }); break; }
    } else if (r.status !== 404) { errors.push('Groww: ' + (r.why || r.status)); break; }
  }
  if (!sources.groww && name) errors.push('Groww: no page found for "' + name + '"');
  log(`  ${symbol}: ${Object.keys(sources).join(', ') || 'no source'}${errors.length ? ' (' + errors.slice(0, 2).join('; ') + ')' : ''}`);
  return { sources, errors };
}
