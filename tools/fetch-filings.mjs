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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'filings');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const PAUSE_MS = Number(process.env.FILINGS_PAUSE_MS || 1200);
const MAX_SYMBOLS = Number(process.env.FILINGS_MAX || 600);
const MAX_AGE_DAYS = Number(process.env.FILINGS_MAX_AGE_DAYS || 20);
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

async function nifty500(session) {
  try {
    const r = await fetch('https://archives.nseindia.com/content/indices/ind_nifty500list.csv', timed({ headers: { 'User-Agent': UA } }));
    const t = await r.text();
    return t.split(/\r?\n/).slice(1).map((l) => (l.split(',')[2] || '').trim()).filter(Boolean);
  } catch { return []; }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const argv = process.argv.slice(2).map((s) => s.toUpperCase());
  const watchFile = path.join(OUT, 'watch.txt');
  const watch = fs.existsSync(watchFile) ? fs.readFileSync(watchFile, 'utf8').split(/\r?\n/).map((s) => s.trim().toUpperCase()).filter((s) => s && !s.startsWith('#')) : [];
  const session = await nseSession();
  const list = argv.length ? argv : [...new Set([...watch, ...(await nifty500(session))])].slice(0, MAX_SYMBOLS);
  const status = { at: new Date().toISOString(), tried: 0, written: 0, failed: [] };
  for (const sym of list) {
    const file = path.join(OUT, sym.replace(/[^A-Z0-9&_-]/g, '') + '.json');
    let prev = null; try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    if (!argv.length && prev && (Date.now() - Date.parse(prev.updatedAt)) < MAX_AGE_DAYS * 864e5 && !watch.includes(sym)) continue;
    status.tried++;
    try {
      const out = await fetchSymbol(sym, { session, previous: prev, log: console.log });
      if (out.rows.length) { fs.writeFileSync(file, JSON.stringify(out)); status.written++; console.log(`${sym}: ${out.rows.length} period(s) saved`); }
      else { status.failed.push(sym + ': ' + (out.errors[0] || 'no XBRL found')); console.log(`${sym}: nothing saved — ${out.errors.slice(0, 3).join(' | ') || 'no XBRL found'}`); }
    } catch (e) { status.failed.push(sym + ': ' + (e.message || e)); }
  }
  fs.writeFileSync(path.join(OUT, '_status.json'), JSON.stringify(status, null, 1));
  console.log(`tried ${status.tried}, written ${status.written}, failed ${status.failed.length}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
