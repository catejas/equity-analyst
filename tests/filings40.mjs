/* Build 40: filed figures, the second source, sense checks, and the two
 * follow-up rules (repeated items last; deep items that do not apply). The
 * XBRL below is a TEST file in the NSE results taxonomy's shape, with BEL's
 * FY26 figures in rupees and one figure (net profit) set apart on purpose. */
import fs from 'node:fs';
import { REAL } from './_paths.mjs';
import * as F from '../src/core/filings.js';
import { buildReport } from '../src/core/report.js';
import * as finder from '../src/core/finder.js';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT } from './_paths.mjs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const bel = () => JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

console.log('\nPeriods');
ok('a year to 31 March is FY26', F.periodLabel('2025-04-01', '2026-03-31') === 'FY26');
ok('a quarter to 30 September 2026 is Q2FY27', F.periodLabel('2026-07-01', '2026-09-30') === 'Q2FY27');
ok('labels people write are read', ['FY26', 'FY 2026', 'Mar 2026', 'Mar-26', '2025-26', 'Q2 FY27'].map(F.normPeriod).join() === 'FY26,FY26,FY26,FY26,FY26,Q2FY27',
  ['FY26', 'FY 2026', 'Mar 2026', 'Mar-26', '2025-26', 'Q2 FY27'].map(F.normPeriod).join());

console.log('\nXBRL');
const xbrl = `<?xml version="1.0"?><xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:in-capmkt="x" xmlns:xbrldi="y">
<xbrli:context id="FourD"><xbrli:entity><xbrli:identifier scheme="x">BEL</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>2025-04-01</xbrli:startDate><xbrli:endDate>2026-03-31</xbrli:endDate></xbrli:period></xbrli:context>
<xbrli:context id="OneI"><xbrli:entity><xbrli:identifier scheme="x">BEL</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:instant>2026-03-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:context id="Seg1"><xbrli:entity><xbrli:identifier scheme="x">BEL</xbrli:identifier><xbrli:segment><xbrldi:explicitMember dimension="a">b</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:startDate>2025-04-01</xbrli:startDate><xbrli:endDate>2026-03-31</xbrli:endDate></xbrli:period></xbrli:context>
<in-capmkt:RevenueFromOperations contextRef="FourD" unitRef="INR" decimals="-5">276101100000</in-capmkt:RevenueFromOperations>
<in-capmkt:RevenueFromOperations contextRef="Seg1" unitRef="INR" decimals="-5">99</in-capmkt:RevenueFromOperations>
<in-capmkt:OtherIncome contextRef="FourD" unitRef="INR" decimals="-5">5660300000</in-capmkt:OtherIncome>
<in-capmkt:ProfitBeforeTax contextRef="FourD" unitRef="INR" decimals="-5">80529600000</in-capmkt:ProfitBeforeTax>
<in-capmkt:ProfitLossForPeriod contextRef="FourD" unitRef="INR" decimals="-5">64000000000</in-capmkt:ProfitLossForPeriod>
<in-capmkt:DilutedEarningsLossPerShareFromContinuingOperations contextRef="FourD" unitRef="INRPerShare" decimals="2">8.29</in-capmkt:DilutedEarningsLossPerShareFromContinuingOperations>
<in-capmkt:Assets contextRef="OneI" unitRef="INR" decimals="-5">445375200000</in-capmkt:Assets>
</xbrli:xbrl>`;
const d0 = bel();
const px = F.parseFiled(xbrl, d0, 'BEL-FY26.xml');
const row = px.rows.find((r) => r.period === 'FY26') || {};
ok('read as XBRL, one year', px.kind === 'XBRL' && px.rows.length === 1, JSON.stringify(px.rows));
ok('rupees become crore, EPS stays in rupees', row.revenue === 27610.11 && row.epsDiluted === 8.29 && row.totalAssets === 44537.52, JSON.stringify(row));
ok('a segment (dimension) figure is not taken for the company', row.revenue !== 99 / 1e7);

console.log('\nReconciled with BEL\'s research');
const rec = F.reconcile(d0.companies[0], px.rows);
ok('revenue, PBT, other income, EPS and assets agree', rec.agree === 5, JSON.stringify(rec.rows.map((r) => r.field + ':' + r.status)));
const np = rec.rows.find((r) => r.field === 'netProfit');
ok('net profit differs (6,400 filed against 6,062.26)', np && np.status === 'differs' && np.filed === 6400, JSON.stringify(np));
const chk = F.applyFiled(d0, px, { now: new Date('2026-12-07T10:00:00Z') });
const fy26 = d0.companies[0].financials.annual.find((r) => r.period === 'FY26');
ok('the filing wins: net profit is now 6,400', fy26.netProfit === 6400 && fy26.filed === true);
ok('the check is kept on the company, with what it replaced', d0.companies[0].filedCheck.length === 1 && chk.rows.some((r) => r.field === 'netProfit' && r.ai === 6062.26));
const rpt = buildReport(d0).report;
const rc = (rpt.full || [])[0] || {};
ok('the report carries the check and the sense checks', !!(rc.filedCheck && rc.filedCheck[0].differ === 1 && Array.isArray(rc.senseChecks)));

const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js') };
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const built = buildReport(d0);
const txt = sb.window.EQDocs.buildCompany({ meta: { sector: d0.run.sector, analysis_datetime: new Date().toISOString() }, report: built.report, warnings: built.warnings, companyIndex: 0, standalone: true }, 'en')
  .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok("the company report has \"How the figures were checked\", with the difference", /How the figures were checked/i.test(txt) && /1 differs and the filed figure is used/.test(txt) && /Every reported figure passed the sense checks/.test(txt),
  (txt.match(/How the figures were checked.{0,400}/i) || [txt.slice(-300)])[0]);
ok('and no NaN or undefined', !/\bNaN\b|\bundefined\b/.test(txt));

console.log('\nCSV, both ways round');
const csvA = 'Period,Revenue,Net profit,EPS\nFY26,27610.11,6062.26,8.29\nFY25,"23,024",5321,7.28';
const ca = F.parseCsv(csvA);
ok('periods down: two years, commas in numbers read', ca.length === 2 && ca[1].revenue === 23024 && ca[0].epsBasic === 8.29, JSON.stringify(ca));
const csvB = 'Particulars (Rs. Lakhs),Mar 2026,Mar 2025\nRevenue from operations,2761011,2302400\nNet profit,606226,532100\nEPS,8.29,7.28';
const cb = F.parseCsv(csvB, { divisor: 1e7 });
ok('periods across, in lakhs: converted to crore', cb.length === 2 && cb.find((r) => r.period === 'FY26').revenue === 27610.11 && cb.find((r) => r.period === 'FY26').epsBasic === 8.29, JSON.stringify(cb));

console.log('\nThe second source');
const d1 = bel(), c1 = d1.companies[0];
const vp = F.verifyPrompt(c1, d1);
ok('the prompt asks for the driving figures, independently, in one json block', /Independent check of Bharat Electronics/.test(vp) && /Revenue from operations, FY26/.test(vp) && /```json/.test(vp) && /secondSource/.test(vp));
const ss = F.readSecondSource(c1, { secondSource: { symbol: 'BEL', tool: 'Gemini', figures: [
  { period: 'FY26', field: 'revenue', value: 27610, source: 'Annual report FY26', date: '30-05-2026' },
  { period: 'FY26', field: 'netProfit', value: 5600, source: 'NSE results' },
  { period: 'FY26', field: 'totalDebt', value: null, note: 'not stated' } ] } });
ok('agreements, differences and gaps are told apart', ss.agree === 1 && ss.differ === 1 && ss.rows[2].status === 'not found', JSON.stringify(ss.rows.map((r) => r.status)));
ok('a second-source reply is recognised', F.isSecondSource({ secondSource: { figures: [] } }) && !F.isSecondSource(d1));

console.log('\nSense checks');
ok('none on BEL as researched (no false alarms)', F.senseChecks(bel().companies[0]).length === 0);
const bad = bel().companies[0];
bad.financials.annual[0].epsDiluted = 82.9;                     // unit slip
bad.financials.annual[0].tax = 6000;                            // 75% tax
const sc = F.senseChecks(bad);
ok('an EPS ten times profit ÷ shares is caught', sc.some((x) => x.what === 'EPS does not tie'), JSON.stringify(sc));
ok('a 75% tax rate is caught', sc.some((x) => /^Tax rate/.test(x.what)));

console.log('\nFollow-ups');
ok('Budget is not asked of a lender; still asked of Power', finder.notApplicable('Non-banking finance', 'budget') && !finder.notApplicable('Power and utilities', 'budget'));
ok('global share not asked of Banking; asked of Chemicals', finder.notApplicable('Banking', 'global') && !finder.notApplicable('Chemicals', 'global'));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
