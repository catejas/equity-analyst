/* Build 49 in the real app in Chrome: the daily check reads the published
 * statements, a quarter the research lacks raises an alert on the coverage
 * card, the Result Note opens from it, and the update prompt is one tap away.
 * BEL is Tejas's real reply and the job's real file of 08-12-2026; the Q3FY27
 * row is TEST values. */
import { REAL, ROOT } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));
const FILE = JSON.parse(fs.readFileSync(ROOT + '/tests/fixtures/sources/filings-BEL-08-12-2026.json', 'utf8'));
FILE.sources.screener.bases.consolidated.quarterly.unshift({ period: 'Q3FY27', revenue: 8100, expenses: 5900, ebitda: 2200, otherIncome: 120, interestExpense: 2,
  depreciation: 150, profitBeforeTax: 2168, tax: 368, netProfit: 1800, epsDiluted: 2.46 });

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const errs = [], dialogs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/data/filings/**', (r) => r.fulfill({ status: 404, body: '' }));
await p.route('**/data/filings/BEL.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FILE) }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQLib && window.seasonSweep);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });

await p.click('nav button[data-tab="solo"]');
await p.click('#btnSoloImport'); await p.fill('#importText', JSON.stringify(BEL)); await p.click('#btnDoImport'); await p.waitForTimeout(400); await p.click('#btnSaveImport'); await p.waitForTimeout(2500);
const before = await p.evaluate(() => { const r = window.EQLib.all().find((x) => x.data && x.data.companies && x.data.companies[0].symbol === 'BEL'); return JSON.stringify(r.data.companies[0].financials.quarterly); });

console.log('\nThe daily check');
ok('does not run by itself under test unless asked', await p.evaluate(() => !localStorage.getItem('eq.seasonDay')));
const n = await p.evaluate(() => window.seasonSweep(true));
await p.waitForTimeout(500);
const rec = await p.evaluate(() => { const r = window.EQLib.all().find((x) => x.data && x.data.companies && x.data.companies[0].symbol === 'BEL'); const c = r.data.companies[0];
  return { pq: c.publishedQuarters, q: JSON.stringify(c.financials.quarterly), day: localStorage.getItem('eq.seasonDay') }; });
ok('read every company once, and noted the day', n >= 1 && rec.day === new Date().toISOString().slice(0, 10), String(n));
ok('Q3FY27 noted as published, the research’s quarters untouched', rec.pq && rec.pq.quarters[0].period === 'Q3FY27' && rec.pq.source === 'Screener.in' && rec.q === before);

console.log('\nThe coverage card');
await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(600);
const li = await p.evaluate(() => { const l = [...document.querySelectorAll('#coverageBox .covalerts li')].find((x) => /Q3FY27/.test(x.textContent)); return l ? { t: l.innerText, btns: [...l.querySelectorAll('button')].map((x) => x.textContent) } : null; });
ok('an alert for the published quarter, with its growth', li && /Q3FY27 results published \(Screener\.in\): revenue \+13\.2% on a year ago/.test(li.t), li && li.t);
ok('with Result Note and Copy Update Prompt buttons', li && li.btns.join('|') === 'Result Note|Copy Update Prompt', li && li.btns.join('|'));
await p.evaluate(() => [...document.querySelectorAll('#coverageBox .covalerts li')].find((x) => /Q3FY27/.test(x.textContent)).querySelector('[data-doc]').click());
await p.waitForTimeout(3000);
const pv = await p.evaluate(() => { const pv = document.getElementById('preview'); const f = pv && pv.querySelector('iframe'); return { shown: pv && !pv.classList.contains('hidden'), html: f ? (f.srcdoc || '') : '' }; });
ok('Result Note opens on BEL’s Q3FY27, marked published', pv.shown && /Result Note/.test(pv.html) && /Q3FY27 \(published, Screener\.in\)/.test(pv.html) && /Bharat Electronics/.test(pv.html), pv.shown + ' ' + pv.html.length);
await p.evaluate(() => { try { history.back(); } catch (e) {} }); await p.waitForTimeout(600);
await p.evaluate(() => { const pv = document.getElementById('preview'); if (pv && !pv.classList.contains('hidden')) pv.classList.add('hidden'); });
dialogs.length = 0;
await p.evaluate(() => [...document.querySelectorAll('#coverageBox .covalerts li')].find((x) => /Q3FY27/.test(x.textContent)).querySelector('.season-upd').click());
await p.waitForTimeout(600);
ok('Copy Update Prompt delivers BEL’s update prompt', dialogs.some((m) => /Update prompt copied for Bharat Electronics/.test(m)), dialogs.join(' | ').slice(0, 160));

console.log('\nThe same reply pasted again');
await p.click('nav button[data-tab="solo"]');
const v0 = await p.evaluate(() => window.EQLib.all().length);
await p.click('#btnSoloImport'); await p.fill('#importText', JSON.stringify(BEL)); await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.evaluate(() => { const s = document.getElementById('btnSaveImport'); if (s && !s.disabled && s.offsetParent) s.click(); }); await p.waitForTimeout(1500);
ok('is not saved as a new version (the app’s own notes are ignored)', await p.evaluate(() => window.EQLib.all().length) === v0);

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
