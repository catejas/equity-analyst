/* Build 42 in the real app in Chrome: the publisher form, a company's
 * declarations, and "Get filed figures from NSE" reading data/filings (served
 * here from a TEST file through a route). BEL is Tejas's real reply. */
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
await p.route('**/data/filings/BEL.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json',
  body: JSON.stringify({ symbol: 'BEL', updatedAt: '2026-12-06T01:17:00Z', rows: [{ period: 'FY26', revenue: 27610.11, netProfit: 6400, epsDiluted: 8.29 }] }) }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(1500);
await p.waitForFunction(() => window.EQ && window.EQ.filings && window.EQLib);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });

console.log('\nPublisher');
await p.click('nav button[data-tab="setup"]'); await p.waitForTimeout(300);
await p.fill('#pubName', 'TEST Analyst'); await p.fill('#pubRa', 'INH000012345');
await p.click('#btnPubSave');
const pub = await p.evaluate(() => [window.eqPublisher(), document.getElementById('pubMsg').textContent]);
ok('saved, and recognised as a SEBI registration', pub[0].raNumber === 'INH000012345' && /carry your SEBI registration/.test(pub[1]), pub[1]);

console.log('\nA company');
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(300);
await p.click('#btnSoloImport');
await p.fill('#importText', JSON.stringify(BEL));
await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(1500);
const box = await p.evaluate(() => (document.querySelector('#tab-solo .depth.chk') || {}).innerText || '');
ok('its box asks for the disclosures, not yet declared', /Disclosures for BEL/.test(box) && /not declared/.test(box), box.replace(/\s+/g, ' ').slice(0, 200));
await p.selectOption('#tab-solo select.decl[data-f="ownership"]', 'below1');
const decl = await p.evaluate(() => window.eqConflicts('BEL'));
ok('a declaration is kept', decl && decl.ownership === 'below1' && !!decl.declaredAt, JSON.stringify(decl));

console.log('\nFiled figures from NSE');
await p.click('#tab-solo .getfiled-btn'); await p.waitForTimeout(1200);
const np = await p.evaluate(() => { const r = window.EQLib.all().filter((x) => /^C\|/.test(recLine(x))).slice(-1)[0]; return r.data.companies[0].financials.annual.find((y) => y.period === 'FY26').netProfit; });
ok('read from data/filings, reconciled, and the filing wins', np === 6400 && alerts.some((a) => /Filed results from NSE \(fetched 06-12-2026/.test(a) && /1 differ/.test(a)), alerts.slice(-1)[0]);

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
