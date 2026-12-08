/* Which financial-data sources answer GitHub's servers? Honest requests only:
 * our own User-Agent, no browser disguise, and a path is fetched only when the
 * site's robots.txt allows it. Prints one line per source. Run by the
 * "Filed results" workflow with mode=probe. */
const UA = 'EquityAnalyst/1.0 (academic research tool; +https://github.com/catejas/equity-analyst)';
const T = 20000;
const get = async (url, accept = '*/*') => {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, signal: AbortSignal.timeout(T), redirect: 'follow' });
    const body = await r.text();
    return { status: r.status, ms: Date.now() - t0, len: body.length, head: body.slice(0, 160).replace(/\s+/g, ' '), body };
  } catch (e) { return { status: e.name === 'TimeoutError' ? 'timeout' : 'error ' + (e.cause?.code || e.message), ms: Date.now() - t0, len: 0, head: '', body: '' }; }
};
const robotsCache = {};
async function allowed(url) {
  const u = new URL(url);
  if (!(u.origin in robotsCache)) {
    const r = await get(u.origin + '/robots.txt', 'text/plain');
    const rules = []; let on = false;
    for (const line of (typeof r.status === 'number' && r.status < 400 ? r.body : '').split(/\r?\n/)) {
      const [k, ...v] = line.split(':'); const key = (k || '').trim().toLowerCase(), val = v.join(':').trim();
      if (key === 'user-agent') on = val === '*';
      else if (on && key === 'disallow' && val) rules.push(val);
    }
    robotsCache[u.origin] = { rules, status: r.status };
  }
  const p = u.pathname + u.search;
  /* Google's rules: * matches anything, $ anchors the end; otherwise a prefix. */
  const rx = (d) => new RegExp('^' + d.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
  const hit = robotsCache[u.origin].rules.find((d) => rx(d).test(p));
  return { ok: !hit, rule: hit || null, robots: robotsCache[u.origin].status };
}
const now = Math.floor(Date.now() / 1000), five = now - 6 * 365 * 86400;
const yf = (sym, types) => `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${sym}?type=${types}&period1=${five}&period2=${now}`;
const PROBES = [
  ['NSE API (results list)', 'https://www.nseindia.com/api/corporates-financial-results?index=equities&symbol=BEL&period=Annual', 'application/json'],
  ['NSE archives', 'https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv', 'text/csv'],
  ['BSE API (company header)', 'https://api.bseindia.com/BseIndiaAPI/api/ComHeader/w?quotetype=EQ&scripcode=500049&seriesid=', 'application/json'],
  ['BSE API (results announcements)', 'https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w?pageno=1&strCat=Result&strPrevDate=20250101&strScrip=500049&strSearch=P&strToDate=20261207&strType=C&subcategory=-1', 'application/json'],
  ['Yahoo Finance (annual statements)', yf('BEL.NS', 'annualTotalRevenue,annualNetIncome,annualEBITDA,annualDilutedEPS,annualStockholdersEquity,annualTotalDebt'), 'application/json'],
  ['Screener.in (company page)', 'https://www.screener.in/company/BEL/consolidated/', 'text/html'],
  ['Moneycontrol (financials page)', 'https://www.moneycontrol.com/financials/bharatelectronics/profit-lossVI/BE03', 'text/html'],
  ['Groww (stock page)', 'https://groww.in/stocks/bharat-electronics-ltd', 'text/html'],
  ['ICICI Direct (stock page)', 'https://www.icicidirect.com/stocks/bharat-electronics-ltd-share-price', 'text/html'],
  ['Screener.in (company export page)', 'https://www.screener.in/company/BEL/', 'text/html'],
  ['Groww (financials JSON?)', 'https://groww.in/v1/api/stocks_data/v1/company/search_id/bharat-electronics-ltd?page=0&size=10', 'application/json'],
  ['Sharekhan (stock page)', 'https://www.sharekhan.com/stock-market/bharat-electronics-ltd/BEL', 'text/html'],
];
for (const [name, url, acc] of PROBES) {
  const a = await allowed(url);
  if (!a.ok) { console.log(`${name}: robots.txt disallows (${a.rule}) — not fetched`); continue; }
  const r = await get(url, acc);
  const looksData = /revenue|totalRevenue|Net Profit|"Table"|NSE Symbol|SYMBOL/i.test(r.body);
  console.log(`${name}: ${r.status} in ${r.ms} ms, ${r.len} bytes${looksData ? ', has figures' : ''} (robots ${a.robots}) | ${r.head}`);
}

/* mode dump: print each answering page gzipped and base64'd between markers,
   so the page structure can be studied without fetching from elsewhere. */
if (process.env.PROBE_DUMP) {
  const { gzipSync } = await import('node:zlib');
  const pages = [['screener', 'https://www.screener.in/company/BEL/consolidated/'], ['screener-pnb', 'https://www.screener.in/company/PNB/consolidated/'],
    ['moneycontrol', 'https://www.moneycontrol.com/financials/bharatelectronics/profit-lossVI/BE03'],
    ['groww', 'https://groww.in/stocks/bharat-electronics-ltd'], ['icici', 'https://www.icicidirect.com/stocks/bharat-electronics-ltd-share-price']];
  for (const [k, u] of pages) {
    if (!(await allowed(u)).ok) continue;
    const r = await get(u, 'text/html');
    const b64 = gzipSync(Buffer.from(r.body)).toString('base64');
    console.log(`=====BEGIN ${k} ${r.status}=====`);
    for (let i = 0; i < b64.length; i += 4000) console.log(b64.slice(i, i + 4000));
    console.log(`=====END ${k}=====`);
    await new Promise((s) => setTimeout(s, 1500));
  }
}

/* Build 49: check the app's Upstox index names against Upstox's own published
 * instruments file (the public download its API documentation points to). */
try {
  const { createGunzip } = await import('node:zlib');
  const { Readable } = await import('node:stream');
  const url = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const chunks = [];
  for await (const ch of Readable.fromWeb(res.body).pipe(createGunzip())) chunks.push(ch);
  const all = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const idx = all.filter((x) => x.segment === 'NSE_INDEX').map((x) => x.instrument_key.replace(/^NSE_INDEX\|/, ''));
  const src = (await import('node:fs')).readFileSync(new URL('../src/core/finder.js', import.meta.url), 'utf8');
  const block = /const UPSTOX_INDEX = \{([\s\S]*?)\};/.exec(src)[1];
  const wanted = [...block.matchAll(/:\s*'([^']+)'/g)].map((m) => m[1]);
  const have = new Set(idx);
  console.log(`UPSTOX INDEX CHECK: ${idx.length} NSE indices published by Upstox`);
  for (const w of wanted) {
    const near = have.has(w) ? '' : ' — nearest: ' + idx.filter((x) => x.toLowerCase().split(/\s+/).some((t) => t.length > 3 && w.toLowerCase().includes(t))).slice(0, 4).join(' | ');
    console.log(`  ${have.has(w) ? 'ok     ' : 'MISSING'} ${w}${near}`);
  }
  console.log('UPSTOX INDEX NAMES: ' + idx.slice().sort().join(' | '));
} catch (e) { console.log('UPSTOX INDEX CHECK failed: ' + e.message); }
