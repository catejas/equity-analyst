/* Build 48 in the real app in Chrome, with the real folded default: the
 * heading rule (& for and, to in lowercase), the Scenario, Score and Sectors
 * redesign Tejas approved, the watchlist, the accounting-quality rank, and the
 * risk-reward chart in the report. BEL and the 22-11 Finder screen are his
 * real replies; prices are TEST values. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));
const FB = JSON.parse(fs.readFileSync(REAL + '/finder-22-11-2026-base.json', 'utf8'));

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { try { localStorage.setItem('eq.foldTest', 'on'); } catch (e) {} });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', (d) => d.accept());
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/data/filings/**', (r) => r.fulfill({ status: 404, body: '' }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQLib && window.headCase);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });
const vis = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); return !!e && e.checkVisibility({ contentVisibilityAuto: true }) && e.getBoundingClientRect().height > 0; }, sel);

console.log('\nThe heading rule');
const hc = await p.evaluate(() => [headCase('data and privacy'), headCase('how to install application'), headCase('to the point'), headCase('company and ISIN library')]);
ok('and → &, to stays lowercase (not first), acronyms kept', hc.join(' | ') === 'Data & Privacy | How to Install Application | To The Point | Company & ISIN Library', hc.join(' | '));
await p.click('nav button[data-tab="setup"]'); await p.waitForTimeout(300);
const sh = await p.evaluate(() => [...document.querySelectorAll('#tab-setup > .card > h2')].map((h) => h.textContent.trim()).join(' | '));
ok('Setup reads Company & ISIN Library, Data & Privacy, How to Install Application', /Company & ISIN Library \| Data & Privacy \| API Key \| How to Install Application/.test(sh), sh);

console.log('\nData in');
await p.evaluate((o) => { document.getElementById('btnFinderImport').click(); document.getElementById('importText').value = '```json\n' + JSON.stringify(o) + '\n```'; }, FB);
await p.click('#btnDoImport'); await p.waitForTimeout(800); await p.click('#btnSaveImport'); await p.waitForTimeout(3000);
await p.click('nav button[data-tab="solo"]'); await p.click('#soloCoBox > h2');
await p.click('#btnSoloImport'); await p.fill('#importText', JSON.stringify(BEL)); await p.click('#btnDoImport'); await p.waitForTimeout(400); await p.click('#btnSaveImport'); await p.waitForTimeout(2000);

console.log('\nSectors');
await p.click('nav button[data-tab="sector"]'); await p.waitForTimeout(600);
ok('Top 3 sector boxes fold to a line with the score', await p.evaluate(() => { const c = document.querySelector('#secBoxes .card[data-srank="1"]'); return c && c.classList.contains('folded') && /Scored \d+\.\d of 100/.test(c.querySelector('.fold-sum').textContent); }));
ok('Weights and Track Record in one fold, Your Review', await p.evaluate(() => { const d = document.querySelector('#finderReview details.fold'); return d && /Your Review/.test(d.querySelector('summary').textContent) && !!d.querySelector('#fwBox'); }));
ok('a row’s notes sit behind its i', await p.evaluate(() => { const i = document.querySelector('#finderTable .finfo'); if (!i) return false; const tr = i.closest('tr'); const n = tr.querySelector('.fnote'); const hid = getComputedStyle(n).display === 'none'; i.click(); return hid && getComputedStyle(n).display !== 'none'; }));
ok('the version picker is one small line', await p.evaluate(() => !!document.querySelector('.verline #finderVer')));

console.log('\nScenario');
await p.click('nav button[data-tab="scenario"]'); await p.waitForTimeout(600);
ok('the value bar sits above the sliders, sticky', await p.evaluate(() => { const bar = document.getElementById('scnResult'), dr = document.getElementById('scnDrivers'); return bar.compareDocumentPosition(dr) & Node.DOCUMENT_POSITION_FOLLOWING && getComputedStyle(bar).position === 'sticky' && /₹\d/.test(bar.textContent); }));
ok('presets in one row: Research, Bear, Bull; Research marked', await p.evaluate(() => [...document.querySelectorAll('.scn-presets .btn')].map((x) => x.textContent + (x.classList.contains('on') ? '*' : '')).join(',')) === 'Research*,Bear,Bull');
ok('drivers in two folds, Operating and Valuation, closed', await p.evaluate(() => { const f = [...document.querySelectorAll('#scnDrivers details.fold')]; return f.length === 2 && /Operating/.test(f[0].textContent) && /Valuation/.test(f[1].querySelector('summary').textContent) && f.every((d) => !d.open); }));
const v0 = await p.evaluate(() => document.querySelector('#scnResult .sv').textContent);
await p.click('#btnScnBull'); await p.waitForTimeout(400);
const v1 = await p.evaluate(() => ({ sv: document.querySelector('#scnResult .sv').textContent, on: document.querySelector('.scn-presets .on').textContent, chg: document.getElementById('scnChanged').innerText }));
ok('Bull raises the value and lists what changed', parseFloat(v1.sv.replace(/[^\d.]/g, '')) > parseFloat(v0.replace(/[^\d.]/g, '')) && v1.on === 'Bull' && /What You Changed/i.test(v1.chg) && /Volume growth/i.test(v1.chg), v0 + ' → ' + v1.sv);
await p.evaluate(() => setFold('scn:val', true)); await p.waitForTimeout(150);
const live = await p.evaluate(async () => { const r = document.querySelector('.scn-range[data-drv="discountRate"]'); const before = document.querySelector('#scnResult .sv').textContent;
  r.value = String(Number(r.value) + 2); r.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((x) => setTimeout(x, 120)); return { before, after: document.querySelector('#scnResult .sv').textContent }; });
ok('the value follows a slider while it moves', live.before !== live.after, live.before + ' → ' + live.after);
ok('each driver’s help is behind its i', await p.evaluate(() => { const row = document.querySelector('.scn-drv'); const h = row.querySelector('.scn-help'); const was = getComputedStyle(h).display; row.querySelector('.scn-i').click(); return was === 'none' && getComputedStyle(h).display !== 'none'; }));

console.log('\nScore');
await p.click('nav button[data-tab="score"]'); await p.waitForTimeout(600);
ok('Company is the one picker; the sector study sits in a closed fold', await vis('#scCompany') && !(await vis('#scSector')) && /researched independently/.test(await p.evaluate(() => document.getElementById('scStudyName').textContent)));
const tl = await p.evaluate(() => [...document.querySelectorAll('#scTiles .t')].map((t) => t.innerText.replace(/\s+/g, ' ')));
ok('four tiles, the first the rating and target', tl.length === 4 && /Rating & Target (Buy|Hold|Reduce|Sell) ₹\d+ vs ₹\d+/.test(tl[0]), tl[0]);
ok('the explanation and the Score Card report are folded', await p.evaluate(() => ['sc:about', 'sc:docs'].every((k) => { const d = document.querySelector(`details[data-fold="${k}"]`); return d && !d.open; })));

console.log('\nWatchlist and accounting quality');
await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(500);
await p.evaluate(() => { window.watchPrice = (sym) => Promise.resolve(sym === 'HAL' ? 4321.5 : null); });
await p.evaluate(() => setFold('watch', true)); await p.waitForTimeout(150);
await p.fill('#watchSym', 'hal'); await p.click('#btnWatchAdd'); await p.waitForTimeout(500);
const wl = await p.evaluate(() => ({ list: WATCH_LIST(), box: document.getElementById('watchBox').innerText }));
ok('a symbol is added, with its name and the price when added', wl.list.length === 1 && wl.list[0].symbol === 'HAL' && wl.list[0].price === 4321.5 && /Hindustan Aeronautics/i.test(wl.list[0].name || ''), JSON.stringify(wl.list[0]));
ok('kept on the device, and sent with Fetch Now', await p.evaluate(() => JSON.parse(localStorage.getItem('eq.watch')).length === 1 && allSymbols().includes('HAL')));
await p.click('#watchBox .watch-go'); await p.waitForTimeout(500);
ok('Research takes it to Solo with the name filled', await p.evaluate(() => !document.getElementById('tab-solo').classList.contains('hidden') && /Hindustan Aeronautics|HAL/.test(document.getElementById('soloCo').value)));
await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(500);
const acq = await p.evaluate(() => { const d = document.querySelector('details[data-fold="cov:acq"]'); if (!d) return ''; d.open = true; return d.innerText; });
ok('the coverage card ranks accounting quality', /Accounting Quality Rank/i.test(acq) && /Bharat Electronics/.test(acq) && /\/100/.test(acq), acq.replace(/\s+/g, ' ').slice(0, 160));

console.log('\nRisk and reward in the report');
const rr = await p.evaluate(() => { const r = window.EQLib.all().find((x) => x.data && x.data.companies && x.data.companies[0].symbol === 'BEL');
  const b = EQ.buildReport(r.data); const h = EQDocs.buildCompany({ meta: {}, report: b.report, warnings: b.warnings, companyIndex: 0, standalone: true }, 'en');
  const i = h.indexOf('risk and reward'); return i < 0 ? '' : h.slice(i, i + 4000).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); });
ok('each case as a move from the price, with its probability, and the weighted target', /Bear \(25%\)/.test(rr) && /Bull \(25%\)/.test(rr) && /Weighted target/.test(rr) && /-19\.8%/.test(rr) && /\+37\.8%/.test(rr) && /1\.9× as far up/.test(rr), rr.slice(0, 200));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
