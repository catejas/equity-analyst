/* Build 49: results season. The daily job's real BEL file of 08-12-2026, and
 * Tejas's real BEL reply of 27-11-2026. The Q3FY27 row is TEST values: the
 * quarter has not been published at the time of writing. */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
import * as SE from '../src/core/season.js';
import * as CL from '../src/core/calls.js';
import { buildReport } from '../src/core/report.js';
import { instrumentKeyFor } from '../src/core/prices.js';
import { parseScreener } from '../tools/sources.mjs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const bel = () => JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));
const FILE = () => JSON.parse(fs.readFileSync(ROOT + '/tests/fixtures/sources/filings-BEL-08-12-2026.json', 'utf8'));
/* TEST Q3FY27: revenue 8,100, net profit 1,800 crore; EPS 2.46. */
const Q3 = { period: 'Q3FY27', revenue: 8100, expenses: 5900, ebitda: 2200, otherIncome: 120, interestExpense: 2, depreciation: 150, profitBeforeTax: 2168, tax: 368, netProfit: 1800, epsDiluted: 2.46 };
const withQ3 = () => { const f = FILE(); f.sources.screener.bases.consolidated.quarterly.unshift(Q3); return f; };

console.log('\nQuarters in order');
ok('fiscal order, not text order', SE.qKey('Q2FY27') > SE.qKey('Q4FY26') && SE.qKey('q1 fy27') === SE.qKey('Q1FY27') && SE.qKey('FY26') === null);
const pub = SE.publishedQuarters(bel(), FILE());
ok('the real file: 13 quarters on the research’s basis, newest Q2FY27', pub.basis === 'consolidated' && pub.rows.length === 13 && pub.rows[0].period === 'Q2FY27' && pub.rows[1].period === 'Q1FY27' && pub.rows[2].period === 'Q4FY26', pub.rows.slice(0, 4).map((r) => r.period).join(', '));
ok('Q2FY27 published as the research has it (₹7,328 vs ₹7,327.7 Crs)', Math.abs(pub.rows[0].revenue - 7327.7) < 1 && pub.source === 'Screener.in');
ok('nothing new for BEL today: the research already has Q2FY27', SE.seasonNote(bel(), FILE()) === null);

console.log('\nA quarter the research does not have (TEST Q3FY27)');
const now = new Date('2027-01-28T10:00:00Z');
const sn = SE.seasonNote(bel(), withQ3(), { now });
ok('found, newest first, marked as published', sn && sn.quarters.length === 1 && sn.quarters[0].period === 'Q3FY27' && sn.quarters[0].published === 'Screener.in' && sn.researchLatest === 'Q2FY27', JSON.stringify(sn && sn.quarters[0]));
const lakh = bel(); lakh.run.reporting.unit = 'lakh';
ok('in the research’s unit (lakh: × 100)', SE.seasonNote(lakh, withQ3()).quarters[0].revenue === 810000 && SE.seasonNote(lakh, withQ3()).quarters[0].epsDiluted === 2.46);
const d = bel(); d.companies[0].publishedQuarters = sn;
const c0 = JSON.stringify(d.companies[0].financials.quarterly);
const rn = buildReport(d).report.full[0].resultNote;
ok('the research’s own quarters are untouched', JSON.stringify(d.companies[0].financials.quarterly) === c0);
const q3fy26 = d.companies[0].financials.quarterly.find((q) => q.period === 'Q3FY26');
const yoy = Math.round((8100 / q3fy26.revenue - 1) * 10000) / 100;
ok('the Result Note reviews Q3FY27, labelled published, against Q3FY26 and Q2FY27', rn.available && rn.quarter === 'Q3FY27' && rn.published === 'Screener.in' && rn.yoyQuarter === 'Q3FY26' && rn.qoqQuarter === 'Q2FY27'
  && rn.lines.find((l) => l.key === 'revenue').yoyPct === yoy, JSON.stringify({ q: rn.quarter, yoy: rn.lines.find((l) => l.key === 'revenue').yoyPct, want: yoy }));
ok('and the next quarter is Q4FY27', rn.next.quarter === 'Q4FY27');

console.log('\nThe alert');
const cA = JSON.parse(JSON.stringify(d.companies[0]));
cA.nextResults = { quarter: 'Q3FY27', date: '24-01-2027' };
const al = CL.alerts([cA], {}, { now });
const sa = al.find((a) => a.kind === 'season');
ok('one season alert, with the growth on a year ago', sa && sa.quarter === 'Q3FY27' && /Q3FY27 results published \(Screener\.in\)/.test(sa.what) && /revenue \+\d/.test(sa.what) && /Result Note/.test(sa.what), sa && sa.what);
ok('the "came out, bring the figures" reminder for the same quarter is not repeated', !al.some((a) => /came out/.test(a.what)), al.map((a) => a.what).join(' | '));
ok('no alert without a new quarter', !CL.alerts([bel().companies[0]], {}, { now }).some((a) => a.kind === 'season'));

console.log('\nIn the Result Note');
const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js'), calls: CL };
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const txt = (h) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const b = buildReport(d);
const note = txt(sb.window.EQDocs.buildResultNote({ meta: {}, report: b.report, warnings: b.warnings, companyIndex: 0, standalone: true }, 'en'));
ok('the quarter is headed as published, with a note that it is a cross-check', /Q3FY27 \(published, Screener\.in\)/.test(note) && /Q3FY27 is not in the research yet/.test(note), (note.match(/Q3FY27.{0,120}/) || [''])[0]);
ok('no NaN or undefined', !/\bNaN\b|\bundefined\b/.test(note));

console.log('\nHousekeeping');
const m = JSON.parse(fs.readFileSync(ROOT + '/data/nse-instruments.json', 'utf8')).map;
ok('CAREERP reads as Career Point’s current listing, CPCAP (INE521J01018)', instrumentKeyFor('CAREERP', m) === 'NSE_EQ|INE521J01018' && instrumentKeyFor('ZOMATO', m) === 'NSE_EQ|INE758T01015');
ok('provider.js is gone', !fs.existsSync(ROOT + '/src/data/provider.js'));
const ps = parseScreener(fs.readFileSync(ROOT + '/tests/fixtures/sources/screener-TEST.html', 'utf8'));
ok('the fetcher sorts quarters by fiscal quarter', ps.quarterly.every((q, i, a) => i === 0 || SE.qKey(a[i - 1].period) > SE.qKey(q.period)), ps.quarterly.map((q) => q.period).join(', '));
const fsrc = fs.readFileSync(ROOT + '/src/core/finder.js', 'utf8');
ok('the two Upstox index names in Upstox’s own case', fsrc.includes("'NIFTY CONSR DURBL'") && fsrc.includes("'NIFTY IND DIGITAL'") && !/'Nifty Consr Durbl'|'Nifty Ind Digital'/.test(fsrc));
ok('season.js is precached', fs.readFileSync(ROOT + '/sw.js', 'utf8').includes("'./src/core/season.js'"));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
