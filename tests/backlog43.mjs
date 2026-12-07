/* Build 43: peers on one year, commodity links, the model portfolio, the
 * event note, the slides and the web version. BEL is Tejas's real reply;
 * peer years, commodity shares and the event are TEST values. */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
import * as PE from '../src/core/peers.js';
import { buildReport } from '../src/core/report.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const bel = () => JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

console.log('\nPeers on the April–March year');
ok('a December year: 0.75 of the year before and 0.25 of the year after', PE.calendarise(100, 120, 12) === 105);
ok('a June year: 0.25 and 0.75', PE.calendarise(100, 120, 6) === 115);
ok('a March year is itself', PE.calendarise(100, 120, 3) === 120);
const pc = PE.comparability(bel().companies[0].peers);
ok('BEL’s real peer table: figures dated months apart are flagged', pc.flags.some((f) => /days from the others/.test(f.what)), pc.flags.map((f) => f.name + ': ' + f.what).join(' | '));
const pc2 = PE.comparability([{ name: 'A', asOf: '01-11-2026', fyEndMonth: 3 }, { name: 'Global Co', asOf: '01-11-2026', fyEndMonth: 12, price: 210, epsByYear: { CY25: 10, CY26: 14 } }]);
ok('a December-year peer gets an EPS and P/E on the March year', pc2.calendarised[0].eps === 11 && pc2.calendarised[0].pe === 19.09, JSON.stringify(pc2.calendarised));

console.log('\nCommodity links');
const c1 = bel().companies[0];
c1.commodityLinks = [{ commodity: 'Electronic components', shareOfCostPct: 40, passThrough: 'contract escalation clauses, partial' }];
const ci = PE.commodityImpact(c1);
const fy = c1.financials.annual.find((r) => r.period === ci.period);
const want = Math.round(-(fy.revenue - fy.ebitda) * 0.4 * 0.1 * 100) / 100;
ok('a 10% rise in an input that is 40% of costs: EBITDA falls by 4% of costs', ci.rows[0].ebitdaChange === want, `${ci.rows[0].ebitdaChange} vs ${want} (${ci.rows[0].ebitdaChangePct}%)`);

console.log('\nModel portfolio');
const mp = PE.modelPortfolio([
  { symbol: 'A', name: 'A', rating: 'Buy', upsidePct: 60 }, { symbol: 'B', name: 'B', rating: 'Buy', upsidePct: 20 },
  { symbol: 'C', name: 'C', rating: 'Hold', upsidePct: 8 }, { symbol: 'D', name: 'D', rating: 'Sell', upsidePct: -30 },
  { symbol: 'E', name: 'E', rating: 'Buy', upsidePct: 30, avgDailyValueCr: 0.05 }]);
const w = Object.fromEntries(mp.rows.map((r) => [r.symbol, r.weightPct]));
ok('Sell left out; none above 25%; total with cash is 100%', !('D' in w) && Math.max(...Object.values(w)) <= 25.0001 && Math.abs(Object.values(w).reduce((a, b) => a + b, 0) + mp.cashPct - 100) < 0.05, JSON.stringify(w) + ' cash ' + mp.cashPct);
ok('a thinly traded company is capped by liquidity', mp.rows.find((r) => r.symbol === 'E').liquidityCapped === true && w.E <= 5);

console.log('\nThe event');
const ep = PE.eventPrompt(bel().companies[0], 'order for QRSAM worth about ₹30,000 crore');
ok('the prompt names the company and the event, and asks for one json block', /Event note: Bharat Electronics/.test(ep) && /QRSAM/.test(ep) && /"event"/.test(ep) && /```json/.test(ep));
ok('an event reply is recognised', PE.isEvent({ event: { headline: 'x' } }) && !PE.isEvent({ event: {} }));

console.log('\nDocuments');
const wdw = new JSDOM('<!doctype html><body></body>').window;
wdw.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js') };
const sb = { window: wdw, document: wdw.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const txt = (h) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const d = bel();
d.companies[0].commodityLinks = c1.commodityLinks;
d.companies[0].events = [{ symbol: 'BEL', date: '01-12-2026', type: 'order', headline: 'TEST order of ₹2,000 crore', whatHappened: 'TEST order.', sizeCr: 2000, shareOfRevenuePct: 7,
  impact: { revenuePct: 3, ebitdaPct: 3.5, epsPct: 4, years: 'FY27-FY28', reasoning: 'TEST.' }, changesTheCase: 'partly', why: 'TEST.', sources: [{ title: 'TEST filing', publisher: 'NSE', date: '01-12-2026' }] }];
const b = buildReport(d);
const P = { meta: { sector: d.run.sector }, report: b.report, warnings: b.warnings, companyIndex: 0, standalone: true };
const full = txt(sb.window.EQDocs.buildCompany(P, 'en'));
ok('the company report: comparability under the peers, and the inputs section', /Comparability:/.test(full) && /Inputs and Their Prices/i.test(full) && /Electronic components/.test(full));
const evn = txt(sb.window.EQDocs.buildEventNote(P, 'en'));
ok('the event note: what happened, what it changes, sources, the footnote', /Event Note/.test(evn) && /TEST order of ₹2,000 crore/.test(evn) && /What It Changes/i.test(evn) && /\+4\.0%|\+4%/.test(evn) && /academic study and private circulation/.test(evn) && !/\bNaN\b|\bundefined\b/.test(evn), evn.slice(0, 160));
const deck = sb.window.EQDocs.buildDeck(P, 'en');
ok('five slides, landscape for print', (deck.match(/<section class="sl/g) || []).length === 5 && /size:A4 landscape/.test(deck) && !/\bNaN\b|\bundefined\b/.test(txt(deck)));
const web = sb.window.EQDocs.buildCompany(Object.assign({}, P, { reader: true }), 'en');
ok('the web version: one fluid page, no A4 sheets, phone viewport', /<main class="reader">/.test(web) && /width=device-width/.test(web) && !/class="page[ "]/.test(web), web.length + ' chars');

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
