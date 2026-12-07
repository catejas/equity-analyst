/* Build 42. Fetches each company's filed results from the exchange and keeps
 * them in this repository, where the app can read them from any phone.
 *
 * Why here and not in the app: NSE and BSE do not answer a browser on another
 * site (no CORS), and NSE turns away requests without its own cookies. A
 * GitHub Action runs this weekly (and on demand), on GitHub's machines, and
 * commits data/filings/<SYMBOL>.json. The app then reads that file from the
 * same site it is served from, or from raw.githubusercontent.com.
 *
 * What it does, per symbol:
 *   1. asks NSE's filings API for the company's financial results, under the
 *      older "Financial Results" listing and the "Integrated Filing –
 *      Financials" listing that holds results from the quarter ended March
 *      2025 onwards;
 *   2. takes every XBRL link it finds in the answers (the field names differ
 *      between the two listings, so it looks for any value ending in .xml);
 *   3. downloads each XBRL file it has not read before and parses it with the
 *      app's own reader (src/core/filings.js), consolidated before standalone;
 *   4. writes the rows, the source links and the date.
 *
 * Symbols: data/filings/watch.txt (one per line; add yours there) plus the
 * Nifty 500 list from NSE's archives. Polite: one request at a time, a pause
 * between them, and a file is refreshed only when it is more than 20 days old
 * or a results season is on.
 *
 * Run by hand:  node tools/fetch-filings.mjs [SYMBOL ...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseXbrl } from '../src/core/filings.js';
import { UA as SOURCES_UA, politeClient, fetchCompany } from './sources.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'filings');
/* Build 46: the job says who it is; it does not pose as a browser. */
const UA = SOURCES_UA;
const PAUSE_MS = Number(process.env.FILINGS_PAUSE_MS || 1200);
const MAX_SYMBOLS = Number(process.env.FILINGS_MAX || 200);
const MAX_AGE_DAYS = Number(process.env.FILINGS_MAX_AGE_DAYS || 7);
const MAX_FILES = 12;

export const NSE_LISTINGS = [
  (s) => `https://www.nseindia.com/api/integrated-filing-results?index=equities&symbol=${encodeURIComponent(s)}&type=Integrated%20Filing-%20Financials`,
  (s) => `https://www.nseindia.com/api/corporates-financial-results?index=equities&symbol=${encodeURIComponent(s)}&period=Quarterly`,
  (s) => `https://www.nseindia.com/api/corporates-financial-results?index=equities&symbol=${encodeURIComponent(s)}&period=Annual`,
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* NSE's front door can hold a connection open that it never answers; no
   request waits longer than this. */
const TIMEOUT_MS = Number(process.env.FILINGS_TIMEOUT_MS || 25000);
const timed = (opts = {}) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { ...opts, signal: AbortSignal.timeout(TIMEOUT_MS) } : opts);

/* Every XBRL link in an answer, with what the answer says about it. */
export function xbrlLinks(json) {
  const out = [];
  const seen = new Set();
  const walk = (v, ctx) => {
    if (Array.isArray(v)) { v.forEach((x) => walk(x, x && typeof x === 'object' ? x : ctx)); return; }
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) walk(v[k], v); return; }
    if (typeof v === 'string' && /^https?:\/\/\S+\.xml(\?|$)/i.test(v.trim()) && !seen.has(v.trim())) {
      seen.add(v.trim());
      const blob = JSON.stringify(ctx || {}).toLowerCase();
      out.push({ url: v.trim(), consolidated: /non-?consolidated|standalone/.test(blob) ? false : /consolidated/.test(blob) ? true : null,
        to: (ctx && (ctx.toDate || ctx.to_date || ctx.periodEnd || ctx.qe_Date || ctx.date)) || null });
    }
  };
  walk(json, null);
  return out;
}

/* Rows from several XBRL files: per period, consolidated wins over standalone. */
export function mergeRows(files) {
  const by = {};
  for (const f of files) for (const r of f.rows || []) {
    const cur = by[r.period];
    const rank = f.consolidated === true ? 2 : f.consolidated === null ? 1 : 0;
    if (!cur || rank > cur.rank) by[r.period] = { rank, row: { ...r, basis: f.consolidated === false ? 'standalone' : f.consolidated ? 'consolidated' : undefined } };
  }
  const key = (p) => { const m = /^(?:Q(\d))?FY(\d{2})$/.exec(p); return m ? Number(m[2]) * 10 + (m[1] ? Number(m[1]) : 5) : 0; };
  return Object.values(by).map((x) => x.row).sort((a, b) => key(b.period) - key(a.period));
}

/* A session with NSE: its home page sets the cookies the API asks for. */
export async function nseSession(fetchFn = fetch) {
  let cookie = '';
  try {
    const r = await fetchFn('https://www.nseindia.com/', timed({ headers: { 'User-Agent': UA, Accept: 'text/html' } }));
    const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
    cookie = sc.filter(Boolean).map((c) => c.split(';')[0]).join('; ');
    console.log(`NSE home page: HTTP ${r.status}, ${cookie ? cookie.split('; ').length + ' cookie(s)' : 'no cookies'}`);
  } catch (e) { console.log('NSE home page: ' + (e.name === 'TimeoutError' ? 'no answer in ' + TIMEOUT_MS / 1000 + ' s' : (e.message || e))); }
  const headers = { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', Referer: 'https://www.nseindia.com/companies-listing/corporate-filings-financial-results', Cookie: cookie };
  return {
    json: async (url) => { const r = await fetchFn(url, timed({ headers })); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
    text: async (url) => { const r = await fetchFn(url, timed({ headers: { ...headers, Accept: 'application/xml,text/xml,*/*' } })); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); },
  };
}

export async function fetchSymbol(symbol, { session, previous = null, pause = PAUSE_MS, log = () => {} } = {}) {
  const links = [];
  const errors = [];
  for (const make of NSE_LISTINGS) {
    try { links.push(...xbrlLinks(await session.json(make(symbol)))); } catch (e) { errors.push(e && e.name === 'TimeoutError' ? 'no answer from NSE in ' + TIMEOUT_MS / 1000 + ' s' : String(e.message || e)); }
    await sleep(pause);
  }
  const done = new Map((previous?.files || []).map((f) => [f.url, f]));
  const uniq = [...new Map(links.map((l) => [l.url, l])).values()];
  /* Newest first where the listing says; at most MAX_FILES new downloads. */
  const files = [];
  for (const l of uniq) {
    if (done.has(l.url)) { files.push(done.get(l.url)); continue; }
    if (files.filter((f) => !done.has(f.url)).length >= MAX_FILES) break;
    try {
      const xml = await session.text(l.url);
      const rows = parseXbrl(xml, { divisor: 1e7 });
      files.push({ url: l.url, consolidated: l.consolidated, rows });
      log(`  ${symbol}: ${rows.length} period(s) from ${l.url.split('/').pop()}`);
    } catch (e) { errors.push(l.url + ': ' + (e.message || e)); }
    await sleep(pause);
  }
  return { symbol, source: 'NSE', unit: 'crore', updatedAt: new Date().toISOString(), rows: mergeRows(files),
    files: files.map((f) => ({ url: f.url, consolidated: f.consolidated, rows: f.rows })), errors: errors.slice(0, 10) };
}

/* Build 46: every source, every day.
 *
 * Symbols: the ones asked for (the app's "Fetch now" sends every company it
 * holds), which are then added to watch.txt so they stay fresh; watch.txt;
 * and every company already in data/filings. Each run refreshes those whose
 * file is more than MAX_AGE_DAYS old, oldest first, up to MAX_SYMBOLS.
 *
 * Per company: NSE's filings (an exchange filing, which the app lets win)
 * until NSE has failed three times this run; then Screener.in and Groww as
 * independent cross-checks (tools/sources.mjs). */
function namesBook() {
  try { return Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'nse-instruments.json'), 'utf8')).names); } catch { return {}; }
}
const clean = (s) => String(s || '').toUpperCase().replace(/\.(NS|BO)$/, '').replace(/[^A-Z0-9&_-]/g, '');

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const asked = process.argv.slice(2).concat(String(process.env.SYMBOLS || '').split(/[\s,]+/)).map(clean).filter(Boolean);
  const watchFile = path.join(OUT, 'watch.txt');
  const watchText = fs.existsSync(watchFile) ? fs.readFileSync(watchFile, 'utf8') : '';
  const watch = watchText.split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#')).map(clean);
  const newOnes = asked.filter((x) => !watch.includes(x));
  if (newOnes.length) fs.writeFileSync(watchFile, watchText.replace(/\s*$/, '\n') + newOnes.join('\n') + '\n');
  const held = fs.readdirSync(OUT).filter((f) => /^[A-Z0-9&_-]+\.json$/.test(f)).map((f) => f.slice(0, -5));
  const ageOf = (sym) => { try { return Date.now() - Date.parse(JSON.parse(fs.readFileSync(path.join(OUT, sym + '.json'), 'utf8')).updatedAt); } catch { return Infinity; } };
  const universe = [...new Set([...asked, ...watch, ...held])];
  const due = universe.filter((x) => asked.includes(x) || ageOf(x) > MAX_AGE_DAYS * 864e5)
    .sort((a, b) => (asked.includes(b) - asked.includes(a)) || (ageOf(b) - ageOf(a))).slice(0, MAX_SYMBOLS);
  console.log(`${universe.length} companies known, ${due.length} due: ${due.slice(0, 20).join(' ')}${due.length > 20 ? ' …' : ''}`);

  const names = namesBook();
  const client = politeClient({ log: console.log, pauseMs: Number(process.env.FILINGS_PAUSE_MS || 1500) });
  let session = null, nseFails = 0;
  const status = { at: new Date().toISOString(), tried: 0, written: 0, failed: [], sources: { nse: { ok: 0, failed: 0 }, screener: { ok: 0, failed: 0 }, groww: { ok: 0, failed: 0 } } };
  for (const sym of due) {
    status.tried++;
    const file = path.join(OUT, sym + '.json');
    let prev = null; try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    const out = { symbol: sym, name: names[sym] || prev?.name || null, unit: 'crore', updatedAt: new Date().toISOString(),
      rows: prev?.rows || [], files: prev?.files || [], sources: {}, errors: [] };
    /* NSE: an exchange filing, when NSE answers. */
    if (nseFails < 3) {
      try {
        session = session || await nseSession();
        const n = await fetchSymbol(sym, { session, previous: prev, log: console.log });
        if (n.rows.length) { out.rows = n.rows; out.files = n.files; out.source = 'NSE'; status.sources.nse.ok++; nseFails = 0; }
        else { nseFails++; status.sources.nse.failed++; out.errors.push('NSE: ' + (n.errors[0] || 'no XBRL found')); }
      } catch (e) { nseFails++; status.sources.nse.failed++; out.errors.push('NSE: ' + (e.message || e)); }
      if (nseFails >= 3) console.log('NSE has not answered three times running; not asked again this run.');
    } else out.errors.push('NSE: not asked this run (it was not answering)');
    /* The published statements, for the cross-check. */
    const c = await fetchCompany(sym, { client, name: out.name, log: console.log });
    out.sources = c.sources; out.errors.push(...c.errors);
    /* A page that did not answer this run keeps last run's copy, marked with
       when it was fetched, rather than dropping out of the cross-check. */
    const was = prev?.sources || {}, wasAt = prev?.updatedAt || null;
    if (!out.sources.groww && was.groww) out.sources.groww = Object.assign({}, was.groww, { fetchedAt: was.groww.fetchedAt || wasAt });
    if (was.screener && was.screener.bases) {
      if (!out.sources.screener) out.sources.screener = Object.assign({}, was.screener, { fetchedAt: was.screener.fetchedAt || wasAt });
      else for (const [b, v] of Object.entries(was.screener.bases)) if (!out.sources.screener.bases[b]) out.sources.screener.bases[b] = Object.assign({}, v, { fetchedAt: v.fetchedAt || wasAt });
    }
    out.name = out.name || c.sources.screener?.name || c.sources.groww?.name || null;
    for (const k of ['screener', 'groww']) status.sources[k][c.sources[k] ? 'ok' : 'failed']++;
    if (out.rows.length || Object.keys(out.sources).length) { fs.writeFileSync(file, JSON.stringify(out)); status.written++; }
    else status.failed.push(sym + ': ' + (out.errors.slice(0, 2).join('; ') || 'nothing found'));
  }
  status.known = universe.length;
  fs.writeFileSync(path.join(OUT, '_status.json'), JSON.stringify(status, null, 1));
  console.log(`tried ${status.tried}, written ${status.written}, failed ${status.failed.length}; ` + Object.entries(status.sources).map(([k, v]) => `${k} ${v.ok} ok / ${v.failed} failed`).join(', '));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
