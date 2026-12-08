/* Build 50 in the real app in Chrome: the portfolio card. Tejas's real BEL
 * reply; holdings and prices are TEST values. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('eq.foldTest', 'on'); } catch (e) {} });
const p = await ctx.newPage();
const errs = [], dialogs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/data/filings/**', (r) => r.fulfill({ status: 404, body: '' }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQLib && window.portAdd && window.EQ.portfolio);
await p.evaluate(() => window.EQLib.ready);
await p.click('nav button[data-tab="solo"]'); await p.click('#soloCoBox > h2');
await p.click('#btnSoloImport'); await p.fill('#importText', JSON.stringify(BEL)); await p.click('#btnDoImport'); await p.waitForTimeout(400); await p.click('#btnSaveImport'); await p.waitForTimeout(2000);
/* TEST prices: BEL ₹420, SBIN ₹900, priced as the app's price source would. */
await p.evaluate(() => { window.watchPrice = (s) => { const px = { BEL: 420, SBIN: 900 }[s]; if (px) { LIVE[s] = { price: px, day: new Date().toISOString().slice(0, 10) }; } return Promise.resolve(px || null); }; });

console.log('\nThe card');
await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(500);
ok('folded by default, with a line saying what it is for', await p.evaluate(() => { const c = document.getElementById('portBox'); return c.classList.contains('folded') && /Record what you hold/.test(c.querySelector('.fold-sum').textContent); }));
await p.click('#portBox > h2'); await p.waitForTimeout(200);
const add = async (sym, side, qty, price, date) => {
  await p.fill('#ptSym', sym); await p.selectOption('#ptSide', side); await p.fill('#ptQty', String(qty)); await p.fill('#ptPrice', price == null ? '' : String(price)); await p.fill('#ptDate', date);
  await p.click('#btnPortAdd'); await p.waitForTimeout(300);
};
await add('BEL', 'buy', 100, 300, '2025-06-01');
await add('BEL', 'buy', 100, 350, '2025-12-01');
await add('BEL', 'sell', 50, 400, '2026-06-01');
await add('sbin', 'buy', 10, null, '2026-11-02');
const st = await p.evaluate(() => ({ list: PORT_LIST(), stored: JSON.parse(localStorage.getItem('eq.portfolio') || '[]').length, txt: document.getElementById('portBox').innerText }));
ok('four transactions kept on the device; a blank price takes today’s', st.list.length === 4 && st.stored === 4 && st.list[3].symbol === 'SBIN' && st.list[3].price === 900, JSON.stringify(st.list[3]));
const row = await p.evaluate(() => [...document.querySelectorAll('#portBox .porttbl tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')));
ok('BEL: 150 at ₹325, worth ₹63,000, gain ₹14,250 (+29.2%)', row.some((r) => /^BEL ?150 at ₹325\.00 · Hold/.test(r) && /₹63,000/.test(r) && /₹14,250/.test(r) && /\+29\.2%/.test(r)), row.join(' || '));
ok('a total row with the realised ₹3,750 noted', /Total/.test(row[row.length - 1]) && /₹72,000/.test(row[row.length - 1]) && /Realised gains to date: ₹3,750/.test(st.txt), row[row.length - 1]);
ok('SBIN is flagged as held but not researched; BEL’s weight over 25%', /SBIN: Held, but not researched/.test(st.txt) && /BEL: 87\.5% of the portfolio/.test(st.txt));
ok('the folded line shows worth, gain and XIRR', /Worth ₹72,000 · \+\d+\.\d% on cost · XIRR \d+\.\d%/.test(await p.evaluate(() => document.querySelector('#portBox .fold-sum').textContent)));

console.log('\nWhat is refused, and corrected');
dialogs.length = 0;
await add('BEL', 'buy', 0, 300, '2026-01-01');
ok('a quantity of nothing is refused with a reason', dialogs.some((m) => /quantity must be more than zero/.test(m)) && await p.evaluate(() => PORT_LIST().length) === 4);
await p.evaluate(() => setFold('port:txns', true)); await p.waitForTimeout(100);
await p.evaluate(() => [...document.querySelectorAll('#portBox .port-del')].find((x) => x.closest('tr').innerText.includes('SBIN')).click()); await p.waitForTimeout(200);
ok('a transaction is deleted after confirming', await p.evaluate(() => PORT_LIST().length) === 3 && dialogs.some((m) => /Delete this transaction: bought 10 SBIN/.test(m)));
const dl = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#btnPortCsv')]);
const csv = dl[0] ? fs.readFileSync(await dl[0].path(), 'utf8') : '';
ok('the transactions download as a CSV', /^Date,Symbol,Side,Quantity,Price,Charges\r\n2025-06-01,BEL,buy,100,300,0/.test(csv), csv.slice(0, 80));
ok('Fetch Now would ask for the holdings too', await p.evaluate(() => allSymbols().includes('BEL')));
ok('kept in a backup', await p.evaluate(() => !!backupObject().settings['eq.portfolio']));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
