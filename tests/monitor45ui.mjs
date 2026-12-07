/* Build 45 in the real app in Chrome: the results calendar on the coverage
 * card and its .ics download, and the call recorded with the model's
 * estimates. BEL is Tejas's real reply; its results date is a TEST value. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));
/* Results in four days from whenever the test runs. */
const soon = new Date(Date.now() + 4 * 864e5);
const dd = (d) => String(d.getUTCDate()).padStart(2, '0') + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + d.getUTCFullYear();
BEL.companies[0].nextResults = { quarter: 'Q3FY27', date: dd(soon), source: 'TEST' };

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const alerts = [], errs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', async (d) => { alerts.push(d.message()); await d.accept(); });
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/assets.upstox.com/**', (r) => r.abort('failed'));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQ.quant && window.EQLib);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); navigator.canShare = () => false; });
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(600);
await p.click('#btnSoloImport'); await p.waitForTimeout(300);
await p.fill('#importText', JSON.stringify(BEL));
await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(1500);

await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(600);
const cov = await p.evaluate(() => (document.getElementById('coverageBox') || {}).innerText || '');
ok('the coverage card has the results calendar, BEL in four days, preview next', /Results calendar/.test(cov) && /in 4 days/.test(cov) && /make the result preview/.test(cov), (cov.match(/Results calendar[\s\S]{0,160}/) || [''])[0].replace(/\s+/g, ' '));
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }).catch(() => null), p.click('#btnIcs')]);
const ics = dl ? fs.readFileSync(await dl.path(), 'utf8') : '';
const ymd = soon.toISOString().slice(0, 10).replace(/-/g, '');
ok('Add to my calendar downloads an .ics with BEL’s date', dl && /\.ics$/.test(dl.suggestedFilename()) && ics.includes('DTSTART;VALUE=DATE:' + ymd) && /Q3FY27 results/.test(ics), dl && dl.suggestedFilename());

const call = await p.evaluate(() => (window.allCalls() || []).filter((x) => x.symbol === 'BEL').slice(-1)[0]);
ok('the call is recorded with the model’s three years of estimates', call && Array.isArray(call.estimates) && call.estimates.length === 3 && call.estimates[0].fy === 'FY27', JSON.stringify(call && call.estimates));
const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('eq.calls') || '[]').some((x) => x.symbol === 'BEL' && Array.isArray(x.estimates)));
ok('and kept on the device', stored);

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
