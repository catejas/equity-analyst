/* Build 43 in the real app in Chrome: an event brought back with Import, the
 * Event Note, Slides and Web rows, the web version download, and the model
 * portfolio on the coverage card. BEL is Tejas's real reply; the event TEST. */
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
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQ.peers && window.EQLib);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); navigator.canShare = () => false; });
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(600);
await p.click('#btnSoloImport'); await p.waitForTimeout(300);
await p.fill('#importText', JSON.stringify(BEL));
await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(1500);

const rows = async () => p.evaluate(() => [...document.querySelectorAll('#soloDocs .docrow .dn')].map((x) => x.textContent));
let r0 = await rows();
ok('Slides offered; no Event Note before an event', r0.includes('Slides (5)') && !r0.includes('Event Note'), r0.join(', '));

await p.click('#tab-solo .event-btn'); await p.waitForTimeout(800);
ok('the event prompt is copied and the gold box armed', alerts.some((a) => /Event note prompt copied/.test(a)) && await p.evaluate(() => document.getElementById('toolRowSolo').classList.contains('armed')));
const reply = '```json\n' + JSON.stringify({ event: { symbol: 'BEL', date: '01-12-2026', type: 'order', headline: 'TEST order of ₹2,000 crore', whatHappened: 'TEST.', impact: { epsPct: 4 }, changesTheCase: 'partly' } }) + '\n```';
await p.click('#btnSoloImport'); await p.fill('#importText', reply); await p.click('#btnDoImport'); await p.waitForTimeout(900);
r0 = await rows();
ok('imported, the Event Note appears beside the report', alerts.some((a) => /Event saved for Bharat Electronics/.test(a)) && r0.includes('Event Note'), r0.join(', '));

const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }).catch(() => null), p.click('#soloDocs [data-doc="solo:report"][data-act="web"]')]);
const html = dl ? fs.readFileSync(await dl.path(), 'utf8') : '';
ok('Web gives the report as one responsive page (.html)', dl && /\.html$/.test(dl.suggestedFilename()) && /<main class="reader">/.test(html) && /width=device-width/.test(html), dl && dl.suggestedFilename());
const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }).catch(() => null), p.click('#soloDocs [data-doc="solo:deck"][data-act="make"]')]);
const deck = dl2 ? fs.readFileSync(await dl2.path(), 'utf8') : '';
ok('Slides download as a five-slide page', dl2 && (deck.match(/<section class="sl/g) || []).length === 5, dl2 && dl2.suggestedFilename());

await p.click('nav button[data-tab="company"]'); await p.waitForTimeout(500);
const cov = await p.evaluate(() => (document.getElementById('coverageBox') || {}).innerText || '');
ok('the coverage card has the model portfolio, with BEL at the 25% cap and the rest in cash', /Model portfolio/.test(cov) && /Bharat Electronics Ltd\s+Hold\s+\+9\.65%\s+25%/.test(cov) && /Cash\s+75%/.test(cov), cov.replace(/\s+/g, ' ').slice(200, 460));
/* SEBI Reg. 16: within five days of a report, the card says not to deal. */
await p.evaluate(() => { CALLS.push(Object.assign({}, CALLS[0], { at: new Date().toISOString(), price: 400 })); renderCoverage(); });
const cov2 = await p.evaluate(() => document.getElementById('coverageBox').innerText);
ok('and, within five days of a report, the dealing window', /No dealing in it until \d{2}-\d{2}-\d{4} \(5 days after the report; SEBI Reg\. 16\)/.test(cov2), (cov2.match(/No dealing[^\n]*/) || [''])[0]);

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
