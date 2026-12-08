/* Build 50 in the real app in Chrome: peers' published figures fill the
 * peer table, and the Finder's bellwethers are filled from their published
 * statements after a screen is saved. Real BEL and SBIN files of 08-12-2026,
 * Tejas's real BEL reply and 22-11 screen; HAL's file is BEL's relabelled
 * (TEST). */
import { REAL, ROOT } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const BEL = rd(REAL + '/bel-company-27-11-2026.json'), FB = rd(REAL + '/finder-22-11-2026-base.json');
const BELF = rd(ROOT + '/tests/fixtures/sources/filings-BEL-08-12-2026.json'), SBINF = rd(ROOT + '/tests/fixtures/sources/filings-SBIN-08-12-2026.json');
const HALF = JSON.parse(JSON.stringify(BELF)); HALF.symbol = 'HAL';

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { try { localStorage.setItem('eq.fillTest', 'on'); } catch (e) {} });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', (d) => d.accept());
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
const asked = [];
await p.route('**/data/filings/**', (r) => { asked.push(r.request().url().split('/').pop().split('?')[0]); r.fulfill({ status: 404, body: '' }); });
const serve = (name, obj) => p.route(`**/data/filings/${name}.json*`, (r) => { asked.push(name + '.json'); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(obj) }); });
await serve('BEL', BELF); await serve('HAL', HALF); await serve('SBIN', SBINF);
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQLib && window.finderFillPublished && window.EQ.fetched);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });

console.log('\nPeers');
await p.click('nav button[data-tab="solo"]');
await p.click('#btnSoloImport'); await p.fill('#importText', JSON.stringify(BEL)); await p.click('#btnDoImport'); await p.waitForTimeout(400); await p.click('#btnSaveImport'); await p.waitForTimeout(2500);
const id = await p.evaluate(() => window.EQLib.all().find((x) => x.data && x.data.companies && x.data.companies[0].symbol === 'BEL').id);
const got = await p.evaluate((id) => window.getFiled(id, { silent: true }), id);
const pp = await p.evaluate((id) => window.EQLib.all().find((x) => x.id === id).data.companies[0].publishedPeers, id);
ok('the peers’ published files are read; HAL’s year noted, the rest asked for', pp && pp.facts.HAL && pp.facts.HAL.fy === 'FY26' && Object.keys(pp.facts).length === 1 && asked.includes('MAZDOCK.json'), JSON.stringify(pp && Object.keys(pp.facts)) + ' asked ' + asked.length);
const doc = await p.evaluate((id) => { const r = window.EQLib.all().find((x) => x.id === id); const bb = EQ.buildReport(r.data);
  return EQDocs.buildCompany({ meta: {}, report: bb.report, warnings: bb.warnings, companyIndex: 0, standalone: true }, 'en').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }, id);
ok('the report’s peer table fills HAL and says so', /worked out by the app: Hindustan Aeronautics \(revenue growth, EBITDA margin\)/.test(doc));
ok('the research is not saved again because of it', await p.evaluate(() => window.EQLib.all().filter((x) => x.data && x.data.companies && x.data.companies[0].symbol === 'BEL').length) === 1);
ok('Fetch Now would ask for the peers too', await p.evaluate(() => { const s = allSymbols(); return s.includes('HAL') && s.includes('MAZDOCK') && s.includes('BEL'); }));

console.log('\nThe Sector Finder');
await p.click('nav button[data-tab="sector"]');
await p.evaluate((o) => { document.getElementById('btnFinderImport').click(); document.getElementById('importText').value = '```json\n' + JSON.stringify(o) + '\n```'; }, FB);
await p.click('#btnDoImport'); await p.waitForTimeout(800); await p.click('#btnSaveImport');
await p.waitForFunction(() => { const r = window.EQLib.all().find((x) => x.kind === 'finder'); return r && r.data.publishedFill; }, null, { timeout: 30000 }).catch(() => {});
const fr = await p.evaluate(() => { const r = window.EQLib.all().find((x) => x.kind === 'finder'); const s = r.data.sectors.find((x) => x.name === 'Banking').bellwethers.find((x) => x.symbol === 'SBIN');
  return { pf: r.data.publishedFill, q: s.quarter, eps: (s.eps || []).length, ttm: s.epsTtm }; });
ok('SBIN filled in the saved screen: quarter, six years of EPS, trailing EPS', fr.pf && fr.pf.filled.some((x) => x.symbol === 'SBIN') && fr.q && fr.q.revenue === 141073 && fr.eps === 6 && fr.ttm === 97.96, JSON.stringify(fr.pf && fr.pf.filled));
await p.waitForTimeout(500);
ok('the Finder says what was filled', /bellwether company filled by the app from published statements/.test(await p.evaluate(() => document.getElementById('finderAge').innerText)));
ok('Fetch Now would ask for every bellwether', await p.evaluate(() => allSymbols().length) >= 59);

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
