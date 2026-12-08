/* Build 46 in the real app in Chrome: the AI tool buttons on every page, the
 * Slides as a landscape PDF (PDF and Share), the Market Data card on Setup,
 * and a company box checking its figures by itself against the published
 * statements. BEL is Tejas's real reply; the fetched file is TEST data. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));
const A = BEL.companies[0].financials.annual.find((r) => /FY26/.test(r.period));
const FILE = { symbol: 'BEL', updatedAt: '2026-12-07T01:20:00Z', rows: [], sources: {
  screener: { basis: 'consolidated', url: 'https://www.screener.in/company/BEL/consolidated/', annual: [{ period: 'FY26', revenue: A.revenue, netProfit: A.netProfit, totalDebt: 65 }] },
  groww: { url: 'https://groww.in/stocks/bharat-electronics-ltd', bases: { consolidated: [{ period: 'FY26', netProfit: A.netProfit }] } } } };
const STATUS = { at: '2026-12-07T01:30:00Z', tried: 3, written: 3, known: 3, failed: [], sources: { nse: { ok: 0, failed: 3 }, screener: { ok: 3, failed: 0 }, groww: { ok: 2, failed: 1 } } };

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errs = [], alerts = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', async (d) => { alerts.push(d.message()); await d.accept(); });
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/assets.upstox.com/**', (r) => r.abort('failed'));
/* Playwright tries the newest route first, so the catch-all goes in first. */
await p.route('**/data/filings/*.json*', (r) => r.fulfill({ status: 404, body: '' }));
await p.route('**/data/filings/BEL.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FILE) }));
await p.route('**/data/filings/_status.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUS) }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQLib && window.IPOTools);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); navigator.canShare = () => false;
  window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });

console.log('\nAI tool buttons, every page');
for (const row of ['#toolRow', '#toolRowCo', '#toolRowSolo']) {
  const got = await p.evaluate(async (row) => {
    window.__opened = [];
    const btns = [...document.querySelectorAll(row + ' [data-tool]')];
    for (const x of btns) { x.click(); await new Promise((r) => setTimeout(r, 1100)); }
    return window.__opened.slice();
  }, row);
  ok(row + ': all four tools open, with no prompt built yet', got.length === 4 && got.some((u) => /claude\.ai/.test(u)) && got.some((u) => /gemini\.google/.test(u)) && got.some((u) => /chatgpt\.com/.test(u)), got.join(' '));
}
const withPrompt = await p.evaluate(async () => { window.__opened = []; LAST_PROMPT = 'TEST prompt'; let copied = null;
  navigator.clipboard.writeText = (t) => { copied = t; return Promise.resolve(); };
  document.querySelector('#toolRowSolo [data-tool="claude"]').click(); await new Promise((r) => setTimeout(r, 300)); return { copied, opened: window.__opened.slice() }; });
ok('with a prompt: copied, then the tool opens (Solo)', withPrompt.copied === 'TEST prompt' && withPrompt.opened.length === 1);
const refused = await p.evaluate(async () => { window.__opened = []; navigator.clipboard.writeText = () => Promise.reject(new Error('no'));
  document.querySelector('#toolRowSolo [data-tool="gemini"]').click(); await new Promise((r) => setTimeout(r, 300)); return window.__opened.slice(); });
ok('a refused copy still opens the tool', refused.length === 1, refused.join());
const android = await p.evaluate(async () => { let went = null; IPOTools.setGo((u) => { went = u; });
  const ua = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent');
  Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 14)', configurable: true });
  document.querySelector('#toolRowSolo [data-tool="chatgpt"]').click(); await new Promise((r) => setTimeout(r, 1000));
  delete navigator.userAgent; return went; });
ok('on Android the app is opened by intent, with the website as fallback', /^intent:\/\/chatgpt\.com\/#Intent;scheme=https;package=com\.openai\.chatgpt/.test(android || ''), android);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });

console.log('\nImport BEL; the company box checks itself');
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(600);
await p.click('#btnSoloImport'); await p.waitForTimeout(300);
await p.fill('#importText', JSON.stringify(BEL));
await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(4500);
const box = await p.evaluate(() => document.getElementById('tab-solo').innerText);
ok('the box reports the published statements, and BEL’s zero borrowings', /Published statements \(Screener\.in, Groww\)/.test(box) && /research differs on 1/.test(box) && /Check Figures/.test(box), (box.match(/Published statements[^\n]{0,120}/) || [''])[0]);
const stored = await p.evaluate(() => { const r = window.EQLib.all().find((x) => x.data && x.data.companies && x.data.companies[0].symbol === 'BEL'); return r && r.data.companies[0].crossCheck; });
ok('kept with the research; the research figures are not changed', stored && stored.differ === 1 && stored.rows.find((r) => r.field === 'totalDebt').research === 0);

console.log('\nSlides as a PDF');
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }).catch(() => null), p.click('#soloDocs [data-doc="solo:deck"][data-act="share"]')]);
const pdf = dl ? fs.readFileSync(await dl.path()) : Buffer.alloc(0);
if (process.env.SAVE_PDF && pdf.length) fs.writeFileSync(process.env.SAVE_PDF, pdf);
const txt = pdf.toString('latin1');
const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(txt);
ok('Share makes a .pdf, not a web page', dl && /\.pdf$/.test(dl.suggestedFilename()) && txt.startsWith('%PDF'), dl && dl.suggestedFilename());
ok('landscape pages, five of them', mb && Number(mb[1]) > Number(mb[2]) && (txt.match(/\/Type\s*\/Page[^s]/g) || []).length === 5, mb && mb.slice(1).join(' x '));
await p.click('#soloDocs [data-doc="solo:deck"][data-act="make"]'); await p.waitForTimeout(2500);
const pv = await p.evaluate(() => { const f = document.getElementById('pvFrame'); return { title: (document.getElementById('pvTitle') || {}).textContent || '', slides: f && f.contentDocument ? f.contentDocument.querySelectorAll('.sl.page').length : 0 }; });
ok('PDF opens the preview with the five slides, named .pdf', /\.pdf$/.test(pv.title) && pv.slides === 5, JSON.stringify(pv));

console.log('\nMarket Data on Setup');
await p.click('#pvBack'); await p.waitForTimeout(400);
await p.click('nav button[data-tab="setup"]'); await p.waitForTimeout(600);
await p.click('#btnFetchStatus'); await p.waitForTimeout(800);
const st = await p.evaluate(() => document.getElementById('marketStatus').innerText);
ok('the last run, and which sources answered', /Last run/.test(st) && /Screener\.in: 3 answered/.test(st) && /NSE: 3 not/.test(st), st.replace(/\s+/g, ' '));
alerts.length = 0;
await p.evaluate(() => { window.__opened = []; });
await p.click('#btnFetchNow'); await p.waitForTimeout(500);
const op = await p.evaluate(() => window.__opened.slice());
ok('Fetch now without a token: opens the workflow page, with the symbols copied', op.some((u) => /github\.com\/catejas\/equity-analyst\/actions\/workflows\/filings\.yml/.test(u)) && /BEL/.test(alerts.join(' ')));
let dispatched = null;
await p.route('https://api.github.com/**', async (r) => { dispatched = { url: r.request().url(), auth: r.request().headers()['authorization'], body: r.request().postData() }; await r.fulfill({ status: 204, body: '' }); });
await p.evaluate(() => { document.getElementById('ghTokenInput').closest('details').open = true; });
await p.fill('#ghTokenInput', 'github_pat_TEST0000000000000000000000'); await p.click('#btnGhSave'); await p.waitForTimeout(200);
await p.click('#btnFetchNow'); await p.waitForTimeout(800);
/* Since build 50 the job is also asked for each company's listed peers (BEL's research lists five). */
ok('with a token: the job is started from the phone for every company and its peers', dispatched && /actions\/workflows\/filings\.yml\/dispatches$/.test(dispatched.url) && dispatched.auth === 'Bearer github_pat_TEST0000000000000000000000' && JSON.parse(dispatched.body).inputs.symbols === 'ASTRAMICRO BDL BEL DATAPATTNS HAL MAZDOCK', dispatched && dispatched.body);
const bk = await p.evaluate(() => JSON.stringify(backupObject().settings));
ok('the token never goes into a backup', !/github_pat_/.test(bk));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
