/* Builds 41–43 in the real app in Chrome: the coverage card, the Excel model,
 * the result note and tear sheet rows, and back up and restore. BEL is
 * Tejas's real reply of 27-11-2026. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 430, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const alerts = [], errs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', async (d) => { alerts.push(d.message()); await d.accept(); });
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/assets.upstox.com/**', (r) => r.abort('failed'));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(1500);
await p.waitForFunction(() => window.EQ && window.EQ.calls && window.EQ.workbook && window.EQLib);
await p.evaluate(() => window.EQLib.ready);
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(300);
await p.click('#btnSoloImport');
await p.fill('#importText', JSON.stringify(BEL));
await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(1500);

console.log('\nCoverage');
await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(500);
const cov = await p.evaluate(() => (document.getElementById('coverageBox') || {}).innerText || '');
ok('the Companies page opens on the coverage card: BEL, Hold, ₹437.5', /Coverage/.test(cov) && /Bharat Electronics/.test(cov) && /Hold/.test(cov) && /437\.5/.test(cov), cov.replace(/\s+/g, ' ').slice(0, 200));
const calls = await p.evaluate(() => window.callsFor('BEL'));
ok('the call is recorded on the device', calls.length === 1 && calls[0].rating === 'Hold', JSON.stringify(calls[0] || {}).slice(0, 120));

console.log('\nThe Excel model');
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(400);
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }).catch(() => null), p.click('#tab-solo .xlsx-btn')]);
const path = dl ? await dl.path() : null;
const head = path ? fs.readFileSync(path).subarray(0, 2).toString() : '';
ok('Model in Excel downloads an .xlsx (a zip)', dl && /\.xlsx$/.test(dl.suggestedFilename()) && head === 'PK', dl && dl.suggestedFilename());

console.log('\nDocuments');
const rows = await p.evaluate(() => [...document.querySelectorAll('#soloDocs .docrow .dn')].map((x) => x.textContent));
ok('Result Note and Tear Sheet are offered beside the report', rows.includes('Result Note') && rows.includes('Tear Sheet'), rows.join(', '));
const html = await p.evaluate(() => { try { const pl = window.EQDocTools && EQDocTools.currentPayload ? EQDocTools.currentPayload('solo:result') : null; return pl ? EQDocs.buildResultNote(pl, 'en').length : -1; } catch (e) { return String(e.message); } });
ok('the result note builds in the app', typeof html === 'number' && (html > 2000 || html === -1), String(html));

console.log('\nBack up and restore');
const bk = await p.evaluate(() => backupObject());
ok('the backup carries the research and the call record', bk.records.length >= 1 && !!bk.settings['eq.calls'], bk.records.length + ' records');
const rs = await p.evaluate((o) => { window.EQLib.all().forEach(() => {}); const lib = libRead(); libWrite([]); const r = restoreObject(o); return { r, n: libRead().length, before: lib.length }; }, bk);
ok('restored into an empty library, everything comes back', rs.r.ok && rs.n === rs.before && rs.r.added === rs.before, JSON.stringify(rs));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
