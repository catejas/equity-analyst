/* Build 45: residual income, factor scores against peers, our own estimate
 * trail and the results calendar. BEL is Tejas's real reply of 27-11-2026;
 * the small cases and dates are TEST values worked by hand. */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
import { residualIncome } from '../src/core/valuation.js';
import * as Q from '../src/core/quant.js';
import * as CL from '../src/core/calls.js';
import { buildReport, estimatesOf } from '../src/core/report.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const bel = () => JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

console.log('\nResidual income, by hand');
/* Book 100, EPS 15 then 16.5, payout 40%, k 12%, g 5%.
   Y1: RI 15 - 12 = 3, PV 2.678571; book 109.
   Y2: RI 16.5 - 13.08 = 3.42, PV 2.726403; TV 3.42 x 1.05 / 0.07 / 1.2544 = 40.896046.
   Value 100 + 5.404974 + 40.896046 = 146.30. */
const ri = residualIncome({ bookPerShare: 100, epsPath: [15, 16.5], payout: 0.4, costOfEquity: 12, terminalGrowth: 5, price: 120 });
ok('the value is book + PV of residuals + terminal (₹146.30)', ri.available && ri.value === 146.3 && ri.rows[1].openingBook === 109 && ri.rows[1].residual === 3.42, JSON.stringify({ v: ri.value, r: ri.rows }));
ok('percent and fraction rates agree; upside against the price', residualIncome({ bookPerShare: 100, epsPath: [15, 16.5], payout: 0.4, costOfEquity: 0.12, terminalGrowth: 0.05 }).value === 146.3 && ri.upsidePct === 21.9);
ok('no payout, no value (the book cannot be grown on a guess)', residualIncome({ bookPerShare: 100, epsPath: [15], payout: null, costOfEquity: 12, terminalGrowth: 5 }).available === false);
ok('cost of equity at or below growth is refused', residualIncome({ bookPerShare: 100, epsPath: [15], payout: 0.3, costOfEquity: 5, terminalGrowth: 5 }).available === false);

const d0 = bel(), rep = buildReport(d0).report.full[0], rbel = rep.model.residualIncome;
const a = d0.companies[0].financials.annual.slice().sort((x, y) => (x.period < y.period ? -1 : 1));
const pays = a.slice(-3).map((r) => r.dividendPerShare / r.epsDiluted), wantPay = Math.round(pays.reduce((s, x) => s + x, 0) / 3 * 10000) / 100;
ok('BEL: book from FY26 equity over shares, payout the three-year average', rbel.available && rbel.bookPerShare === Math.round(a[a.length - 1].shareholdersEquity / a[a.length - 1].sharesOutstanding * 100) / 100 && rbel.payoutPct === wantPay, `book ${rbel.bookPerShare}, payout ${rbel.payoutPct} vs ${wantPay}`);
ok('BEL: EPS are the driver model’s, years named FY27E on', rbel.rows[0].year === 'FY27E' && rbel.rows.length === rep.model.model.years.length, rbel.rows.map((r) => r.year + ' ' + r.eps).join(', '));
const sum = Math.round((rbel.bookPerShare + rbel.rows.reduce((s, r) => s + r.presentValue, 0) + rbel.terminal) * 100) / 100;
ok('BEL: the parts add to the value (within rounding)', Math.abs(sum - rbel.value) <= 0.05, `${sum} vs ${rbel.value}`);

console.log('\nFactor scores');
const fs1 = Q.factorScores({ name: 'Self Co', symbol: 'SELF', valuation: { currentPrice: 100 },
  peers: [{ name: 'Self Co', symbol: 'SELF', pe: 20, roe: 18 }, { name: 'A', symbol: 'A', pe: 10, roe: 12 }, { name: 'B', symbol: 'B', pe: 30, roe: 24 }, { name: 'C', symbol: 'C', pe: 40, pb: 3 }] });
ok('own row from the peer table; P/E middle of four is 67, ROE middle of three is 50', fs1.available && fs1.rows[0].self && fs1.rows[0].value === 67 && fs1.rows[0].quality === 50, JSON.stringify(fs1.rows.map((r) => [r.name, r.value, r.quality])));
ok('a metric fewer than three report is not ranked, and is said', !fs1.ranked.some((r) => r.metric === 'pb') && fs1.skipped.includes('P/B'));
ok('cheapest is 100 on value; dearest 0', fs1.rows.find((r) => r.name === 'A').value === 100 && fs1.rows.find((r) => r.name === 'C').value === 0);
ok('a loss-making P/E (negative) is left out, not called cheap', Q.factorScores({ name: 'X', symbol: 'X', peers: [{ name: 'X', symbol: 'X', pe: 15 }, { name: 'L', pe: -5 }, { name: 'M', pe: 20 }, { name: 'N', pe: 25 }] }).ranked[0].count === 3);
const fb = rep.factors;
ok('BEL: six companies; P/E and ROE ranked; BEL second of six', fb.available && fb.count === 6 && fb.ranked.map((r) => r.metric).join() === 'pe,roe' && fb.position === 2, JSON.stringify(fb.rows.map((r) => [r.symbol, r.composite])));
ok('BEL: momentum shown, not ranked', fb.momentum.length >= 2 && fb.momentum.every((m) => typeof m.returnPct === 'number'));

console.log('\nOur estimate trail');
const es = estimatesOf(bel().companies[0]);
ok('the model’s first three years, named', Array.isArray(es) && es.length === 3 && es[0].fy === 'FY27' && typeof es[0].eps === 'number', JSON.stringify(es));
let log = [];
const c1 = { ...CL.callOf(bel().companies[0], { at: new Date('2026-11-27T00:00:00Z') }) };
log = CL.recordCall(log, c1);
ok('a call recorded before it carried estimates takes them later', CL.recordCall(log, { ...c1, estimates: es })[0].estimates.length === 3);
log = CL.recordCall([], { ...c1, estimates: es });
const v2 = bel().companies[0]; v2.valuation.base.fairValue = 470;
const c2 = { ...CL.callOf(v2, { at: new Date('2026-12-05T00:00:00Z') }), estimates: es.map((y) => ({ ...y, eps: Math.round(y.eps * 1.1 * 100) / 100 })) };
log = CL.recordCall(log, c2);
const tr = CL.estimateTrail(log, 'BEL');
ok('two versions: EPS up about 10% a year, against the version before', tr.available && tr.rows.length === 2 && tr.rows[1].cells.every((k) => Math.abs(k.changePct - 10) < 0.2) && tr.rows[0].cells.every((k) => k.changePct === null), JSON.stringify(tr.rows[1].cells));
ok('and the drift since the first version', tr.drift.every((d) => Math.abs(d.changePct - 10) < 0.2));

console.log('\nResults calendar');
const now = new Date('2026-12-07T10:00:00Z');
const cos = [{ symbol: 'AAA', name: 'Aaa Ltd', nextResults: { quarter: 'Q3FY27', date: '12-12-2026', source: 'NSE board meeting intimation' } },
  { symbol: 'BBB', name: 'Bbb Ltd', nextResults: { quarter: 'Q2FY27', date: '01-12-2026' } },
  { symbol: 'CCC', name: 'Ccc Ltd', nextResults: { quarter: 'Q3FY27', date: '2027-02-10' } },
  { symbol: 'DDD', name: 'Ddd Ltd', nextResults: { quarter: 'Q2FY27', date: '01-10-2026' } }, { symbol: 'EEE', name: 'No date' }];
const rc = CL.resultsCalendar(cos, { now });
ok('soonest first; a result out six days ago stays for its review; older and undated left out', rc.map((r) => r.symbol).join() === 'BBB,AAA,CCC' && rc[0].step === 'review' && rc[1].step === 'preview' && rc[1].days === 5 && rc[2].step === 'wait', JSON.stringify(rc.map((r) => [r.symbol, r.days, r.step])));
const ics = CL.icsOf(rc, { now });
ok('the .ics: one all-day event per upcoming date, with a two-day reminder', (ics.match(/BEGIN:VEVENT/g) || []).length === 2 && /DTSTART;VALUE=DATE:20261212\r\nDTEND;VALUE=DATE:20261213/.test(ics) && /TRIGGER:-P2D/.test(ics) && /SUMMARY:Aaa Ltd Q3FY27 results/.test(ics) && /^BEGIN:VCALENDAR\r\n/.test(ics) && /END:VCALENDAR\r\n$/.test(ics));
ok('commas and semicolons escaped', CL.icsOf([{ ...rc[1], source: 'a, b; c' }], { now }).includes('Date from a\\, b\\; c.'));

console.log('\nIn the documents');
const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js'), calls: CL };
w.allCalls = () => log;
w.callsFor = (s) => CL.history(log, s);
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const txt = (h) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const b0 = buildReport(bel());
const P = { meta: { sector: b0.report.meta && b0.report.meta.sector }, report: b0.report, warnings: b0.warnings, companyIndex: 0, standalone: true };
const full = txt(sb.window.EQDocs.buildCompany(P, 'en'));
ok('the report: residual income section with its sum', /Value On What The Book Earns: Residual Income/i.test(full) && new RegExp('₹' + rbel.value.toFixed(2)).test(full) && /FY27E/.test(full), (full.match(/Residual Income.{0,240}/i) || [''])[0]);
const ffh = sb.window.EQDocs.buildCompany(P, 'en');
ok('the football field carries a residual-income bar', />Residual income</.test(ffh), (ffh.match(/Residual income[^<]{0,40}/g) || []).join(' | '));
ok('the report: factor scores against peers, BEL 2 of 6', /Factor Scores Against Peers/i.test(full) && /ranks 2 of 6/.test(full) && /Momentum, not ranked/.test(full));
ok('the report and the result note: how our estimates moved', /How Our Estimates Moved/i.test(full) && /EPS FY27E/.test(full) && /\(\+10\.0%\)/.test(full)
  && /How Our Estimates Moved/i.test(txt(sb.window.EQDocs.buildResultNote(P, 'en'))));
ok('build 48: the trail is drawn, one line a year, joining the two versions', /our EPS estimates, version by version/.test(full) && /FY27E/.test(full) && /FY28E/.test(full));
ok('build 48: the risk-and-reward chart beside the football field', /risk and reward from ₹/.test(full) && /Weighted target/.test(full));
ok('no NaN or undefined', !/\bNaN\b|\bundefined\b/.test(full));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
