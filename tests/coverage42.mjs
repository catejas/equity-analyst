/* Build 42: the record of calls, the track record, alerts, the coverage
 * table, the result note and the tear sheet. BEL is Tejas's real reply of
 * 27-11-2026; the later calls and prices are TEST values. */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
import * as K from '../src/core/calls.js';
import { buildReport } from '../src/core/report.js';
import { buildResearchPrompt } from '../src/core/prompt-builder.js';
import { completeness } from '../src/core/completeness.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const bel = () => JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

console.log('\nThe call');
const c0 = bel().companies[0];
const call = K.callOf(c0, { at: new Date('2026-11-27') });
ok('BEL: target ₹437.50 (320×.25 + 440×.5 + 550×.25), price ₹399, +9.65%, Hold', call.target === 437.5 && call.price === 399 && call.upsidePct === 9.65 && call.rating === 'Hold', JSON.stringify(call));
ok('the bands: +16% Buy, +15% Hold, −5% Hold, −6% Reduce, −16% Sell', [16, 15, -5, -6, -16].map(K.ratingFor).join() === 'Buy,Hold,Hold,Reduce,Sell');

console.log('\nThe record and the track record');
let log = K.recordCall([], call);
log = K.recordCall(log, call);
ok('the same call is recorded once', log.length === 1);
const later = { ...call, at: '2027-01-15T00:00:00Z', researchedAt: '15-01-2027', price: 470, target: 600, upsidePct: 27.66, rating: 'Buy' };
log = K.recordCall(log, later);
const ch = K.changes(log, 'BEL');
ok('the history reads Initiated, then Hold → Buy', ch.map((x) => x.change).join() === 'initiated,Hold → Buy', ch.map((x) => x.change).join());
const tr = K.trackRecord(log, { BEL: { price: 520 } }, { now: new Date('2027-02-01') });
ok('two calls scored on the live price: the Hold is wrong (+30%), the Buy right', tr.calls === 2 && tr.right === 1 && tr.rows[0].right === false && tr.rows[1].right === true, JSON.stringify(tr.rows.map((r) => [r.rating, r.returnPct, r.right])));
ok('the Hold’s target of ₹437.50 counts as reached at ₹520', tr.rows[0].reached === true);

console.log('\nAlerts and coverage');
const c1 = bel().companies[0];
c1.nextResults = { quarter: 'Q3FY27', date: '20-01-2027' };
const al = K.alerts([c1], { BEL: { price: 300 } }, { now: new Date('2027-01-16') });
ok('below the bear case of ₹320, and results due in 4 days', al.some((a) => /below the bear case/.test(a.what)) && al.some((a) => /due in 4 days/.test(a.what)), al.map((a) => a.what).join(' | '));
const cv = K.coverage([c1], { BEL: { price: 380 } });
ok('the coverage row: live price, upside recomputed, rating now Buy', cv[0].priceBasis === 'live' && cv[0].upsidePct === 15.13 && cv[0].ratingNow === 'Buy', JSON.stringify(cv[0]));

console.log('\nThe result note');
const rpt = buildReport(bel()).report.full[0];
const rn = rpt.resultNote;
ok('BEL: Q2FY27 against Q1FY27, next quarter Q3FY27', rn.available && rn.quarter === 'Q2FY27' && rn.qoqQuarter === 'Q1FY27' && rn.next.quarter === 'Q3FY27', JSON.stringify({ q: rn.quarter, n: rn.next && rn.next.quarter }));
ok('no verdict on a quarter-of-the-year guess (no seasonality to read)', /not judged/.test(rn.verdict));
const c2 = bel().companies[0];
c2.nextResults = { quarter: 'Q2FY27', consensus: { netProfit: 1400 } };
const rn2 = K.resultNote(c2, {});
ok('against consensus of 1,400, a net profit of 1,540.4 is a beat (+10%)', rn2.verdict === 'beat' && rn2.verdictOn === 'consensus', rn2.verdict + ' ' + JSON.stringify(rn2.lines.find((l) => l.key === 'netProfit')));

console.log('\nThe prompt and the depth check');
const pr = buildResearchPrompt({ sector: 'Defence and aerospace' });
ok('the prompt asks for guidance, next results, credit, ownership detail, BRSR, risks to the call', ['"guidance"', '"nextResults"', '"creditRating"', '"ownershipDetail"', '"esgBrsr"', '"risksToCall"'].every((k) => pr.includes(k)));
const dp = completeness(bel());
const labels = dp.missing.map((x) => x.label);
ok('the depth check asks for them on BEL', ['Guidance given and delivered', 'Next results: date and consensus', 'Credit rating', 'Risks to our call, each way'].every((l) => labels.includes(l)), labels.filter((l) => /Guidance|Next results|Credit|Ownership in|ESG|Risks to/.test(l)).join('; '));

console.log('\nThe documents');
const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js') };
w.callsFor = (s) => K.history(log, s);
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const d3 = bel(); d3.companies[0].guidance = [{ said: '20-05-2025', item: 'Revenue growth FY26', target: '15%', outcome: '16%', status: 'met' }, { said: '20-05-2026', item: 'Margin FY27', target: '27%', outcome: '', status: 'pending' }];
d3.companies[0].risksToCall = { upside: [{ risk: 'QRSAM order early', valuePerShare: 520 }], downside: [{ risk: 'Margin falls to 25%', valuePerShare: 330 }] };
const b3 = buildReport(d3);
const P = { meta: { sector: d3.run.sector }, report: b3.report, warnings: b3.warnings, companyIndex: 0, standalone: true };
const txt = (h) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const full = txt(sb.window.EQDocs.buildCompany(P, 'en'));
ok('the company report: rating history, results, risks to our call, guidance', /Rating and Target History/i.test(full) && /Hold → Buy/.test(full) && /Results: the Latest Quarter and the Next/i.test(full) && /Risks to Our Call/i.test(full) && /met 1 and missed 0/.test(full), '');
ok('no NaN or undefined in it', !/\bNaN\b|\bundefined\b/.test(full));
const note = txt(sb.window.EQDocs.buildResultNote(P, 'en'));
ok('the result note builds: the call, the quarter, the next quarter', /Result Note/.test(note) && /Hold · target ₹437\.50/.test(note) && /Q2FY27/.test(note) && /Next: Q3FY27/.test(note) && !/\bNaN\b|\bundefined\b/.test(note), note.slice(0, 200));
const tear = txt(sb.window.EQDocs.buildTearSheetDoc(P, 'en'));
ok('the tear sheet builds', /Tear Sheet/.test(tear) && /Key Figures/i.test(tear) && !/\bNaN\b|\bundefined\b/.test(tear));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
