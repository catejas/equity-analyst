/* Build 50: figures the research left out, filled from the published
 * statements the daily job fetches. Real files for BEL and SBIN of
 * 08-12-2026, Tejas's real BEL reply and his real 22-11 Finder screen. The
 * HAL file is BEL's figures relabelled, as a TEST stand-in for a peer. */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
import * as F from '../src/core/fetched.js';
import * as FD from '../src/core/finder.js';
import { buildReport } from '../src/core/report.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const BELF = rd(ROOT + '/tests/fixtures/sources/filings-BEL-08-12-2026.json');
const SBINF = rd(ROOT + '/tests/fixtures/sources/filings-SBIN-08-12-2026.json');
const bel = () => rd(REAL + '/bel-company-27-11-2026.json');

console.log('\nA year read from the published statements');
const af = F.annualFacts(BELF);
const own = bel().companies[0].peers.find((x) => x.symbol === 'BEL');
ok('BEL FY26 as the research has it: ROE, revenue growth, EBITDA margin', af.fy === 'FY26' && af.roe === own.roe && af.revGrowth === own.revGrowth && Math.abs(af.ebitdaMargin - own.ebitdaMargin) < 0.1, JSON.stringify(af));
const sf = F.annualFacts(SBINF);
ok('a lender has no EBITDA margin', sf.ebitdaMargin === null && typeof sf.roe === 'number');

console.log('\nPeers');
const HAL = JSON.parse(JSON.stringify(BELF)); HAL.symbol = 'HAL';
const d = bel(); const c = d.companies[0];
const halRow = c.peers.find((x) => x.symbol === 'HAL');
const r = F.fillPeers(c.peers, { HAL: F.annualFacts(HAL) });
const halNew = r.peers.find((x) => x.symbol === 'HAL');
ok('HAL’s missing revenue growth and margin are filled; its own ROE kept', halNew.roe === halRow.roe && halNew.revGrowth === af.revGrowth && halNew.ebitdaMargin === af.ebitdaMargin
  && halNew.filledFrom.fields.join() === 'revGrowth,ebitdaMargin' && halNew.filledFrom.source === 'Screener.in', JSON.stringify(halNew.filledFrom));
ok('the research’s rows are not changed in place', !('filledFrom' in halRow) && halRow.revGrowth === undefined);
ok('a peer with no published file is left as sent', JSON.stringify(r.peers.find((x) => x.symbol === 'BEL')) === JSON.stringify(own));
c.publishedPeers = { at: '2026-12-08T08:00:00Z', facts: { HAL: F.annualFacts(HAL) } };
const rep = buildReport(d).report;
const rp = rep.full[0].peers.find((x) => x.symbol === 'HAL');
ok('the report uses the filled row', rp.revGrowth === af.revGrowth && rp.filledFrom);

const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js') };
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const html = sb.window.EQDocs.buildCompany({ meta: {}, report: rep, warnings: [], companyIndex: 0, standalone: true }, 'en');
const txt = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok('the peer table marks filled figures and says where they came from', /<sup>p<\/sup>/.test(html) && /Not in the research; from the published statements \(Screener\.in, FY26, consolidated\), worked out by the app: Hindustan Aeronautics \(revenue growth, EBITDA margin\)/.test(txt),
  (txt.match(/p Not in the research.{0,160}/) || [''])[0]);

console.log('\nThe Sector Finder');
const bf = F.bellwetherFacts(SBINF);
ok('SBIN: Q2 FY27 against Q2 FY26, six years of EPS, trailing EPS from four quarters', bf.quarter.period === 'Q2 FY27' && bf.quarter.revenue === 141073 && bf.quarter.revenuePrev === 127903
  && bf.quarter.profit === 26218 && bf.quarter.profitPrev === 21861 && bf.eps.length === 6 && bf.eps[5].fy === 'FY26' && bf.epsTtm === 97.96, JSON.stringify(bf.quarter));
const screen = rd(REAL + '/finder-22-11-2026-base.json');
const before = JSON.stringify(screen);
const ff = F.fillFinder(screen, { SBIN: SBINF });
const sbin = ff.payload.sectors.find((s) => s.name === 'Banking').bellwethers.find((b) => b.symbol === 'SBIN');
ok('SBIN filled in the Banking sector, marked', ff.filled.length === 1 && ff.filled[0].fields.join() === 'quarter,eps,epsTtm' && /published statements, filled by the app/.test(sbin.quarter.source) && sbin.filledFrom.source === 'Screener.in', JSON.stringify(ff.filled));
ok('the reply itself is untouched', JSON.stringify(screen) === before);
const kept = JSON.parse(JSON.stringify(screen)); const kb = kept.sectors.find((s) => s.name === 'Banking').bellwethers.find((b) => b.symbol === 'SBIN');
kb.quarter = { period: 'Q2 FY27', revenue: 1, revenuePrev: 1, profit: 1, profitPrev: 1 }; kb.eps = [{ fy: 'FY24', eps: 1 }, { fy: 'FY25', eps: 1 }, { fy: 'FY26', eps: 1 }]; kb.epsTtm = 1;
ok('figures the reply gave are never replaced', F.fillFinder(kept, { SBIN: SBINF }).filled.length === 0);
const biz = (p) => FD.companyBusiness(p.sectors.find((s) => s.name === 'Banking'));
const b0 = biz(screen), b1 = biz(ff.payload);
ok('the Banking sector now counts SBIN in its quarter', !b0.of.includes('SBIN') && b1.of.includes('SBIN'), b0.of.join() + ' → ' + b1.of.join());
ok('SBIN can now be priced for its P/E history (three or more years of EPS)', !FD.canPrice(screen.sectors.find((s) => s.name === 'Banking').bellwethers.find((b) => b.symbol === 'SBIN')) && FD.canPrice(sbin));
ok('the symbols a screen names, for the job', F.bellwetherSymbols(screen).includes('SBIN') && F.bellwetherSymbols(screen).length === 59, String(F.bellwetherSymbols(screen).length));
ok('fetched.js is precached', fs.readFileSync(ROOT + '/sw.js', 'utf8').includes("'./src/core/fetched.js'"));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
