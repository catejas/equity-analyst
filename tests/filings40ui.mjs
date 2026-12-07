/* Build 40 in the real app in Chrome: the "Figures checked" box on a company
 * researched on its own (BEL, Tejas's real reply of 27-11-2026), the filed
 * figures read from a CSV (TEST figures: net profit set apart on purpose),
 * and a second research tool's reply brought back with Import. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 430, height: 900 } })).newPage();
const alerts = [], errs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', async (d) => { alerts.push(d.message()); await d.accept(); });
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/assets.upstox.com/**', (r) => r.abort('failed'));
/* Since build 46 the box checks itself against data/filings; this suite is about the unchecked state. */
await p.route('**/data/filings/**', (r) => r.fulfill({ status: 404, body: '' }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(1500);
await p.waitForFunction(() => window.EQ && window.EQ.filings && window.EQLib);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(300);
await p.click('#btnSoloImport');
await p.fill('#importText', JSON.stringify(BEL));
await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(1500);

const box = () => p.evaluate(() => { const el = document.querySelector('#tab-solo .depth.chk'); return el ? el.innerText.replace(/\s+/g, ' ') : ''; });
let t = await box();
ok('the company box shows "Figures checked", not yet checked, with both buttons', /Figures checked/i.test(t) && /Not yet checked against/.test(t) && /Filed Figures/.test(t) && /Second Source/.test(t), t.slice(0, 160));

console.log('\nFiled figures');
const id = await p.evaluate(() => { const r = window.EQLib.all().filter((x) => /^C\|/.test(recLine(x))).slice(-1)[0]; return r && r.id; });
const csv = 'Period,Revenue,Net profit,EPS\nFY26,27610.11,6400,8.29\nFY25,23768.75,5322.68,7.28';
const chk = await p.evaluate(([i, c]) => applyFiledText(i, c, 'bel-results.csv'), [id, csv]);
await p.waitForTimeout(500);
t = await box();
ok('read and reconciled: one figure differs', chk && chk.differ === 1, JSON.stringify(chk && { a: chk.agree, d: chk.differ, n: chk.added }));
ok('the box now says the filing differs and the filed figure is used', /filing differs/.test(t) && /filed figure used/.test(t), t.slice(0, 200));
const np = await p.evaluate((i) => window.EQLib.all().find((r) => r.id === i).data.companies[0].financials.annual.find((r) => r.period === 'FY26').netProfit, id);
ok('the saved research now carries the filed net profit', np === 6400, np);

console.log('\nThe second source');
await p.click('.second-btn'); await p.waitForTimeout(900);
ok('the prompt is copied and the gold tool box armed', alerts.some((a) => /Second-source prompt copied/.test(a)) && await p.evaluate(() => document.getElementById('toolRowSolo').classList.contains('armed')));
const reply = '```json\n' + JSON.stringify({ secondSource: { symbol: 'BEL', tool: 'TEST tool', figures: [
  { period: 'FY26', field: 'revenue', value: 27600, source: 'TEST annual report' },
  { period: 'FY26', field: 'netProfit', value: 6000, source: 'TEST results' }] } }) + '\n```';
await p.click('#btnSoloImport');
await p.fill('#importText', reply);
await p.click('#btnDoImport'); await p.waitForTimeout(900);
t = await box();
ok('brought back with Import, it is set beside the research', /Second source: 1 agree, 1 differ/.test(t), t.slice(0, 260));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
