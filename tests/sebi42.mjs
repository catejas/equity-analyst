/* Build 42: the SEBI disclosures, the filings fetcher, and the Scenario
 * drivers on real replies. BEL is Tejas's real reply of 27-11-2026; the
 * publisher, declarations and XBRL are TEST values. */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
import { buildReport } from '../src/core/report.js';
import * as SC from '../src/core/scenario.js';
import { xbrlLinks, mergeRows, fetchSymbol } from '../tools/fetch-filings.mjs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const bel = () => JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js') };
let PUB = {}, DECL = {};
w.eqPublisher = () => PUB;
w.eqConflicts = (s) => DECL[s] || null;
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const txt = (h) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const d0 = bel(), b0 = buildReport(d0);
const P = { meta: { sector: d0.run.sector }, report: b0.report, warnings: b0.warnings, companyIndex: 0, standalone: true };

console.log('\nNot registered, nothing declared');
let t = txt(sb.window.EQDocs.buildCompany(P, 'en'));
ok('the report says, up front, it is not from a SEBI-registered Research Analyst', /Not a SEBI-registered Research Analyst\. Prepared for education/.test(t));
ok('the disclosures say so too, and flag what is not declared', /Not registered with SEBI as a Research Analyst/.test(t) && /Not declared/.test(t) && /Analyst not named/.test(t));
ok('ratings are defined with horizon and benchmark (Reg. 20(2))', /Rating key \(Reg\. 20\(2\)\).{0,80}Buy: target more than 15% above/.test(t) && /Horizon twelve months/.test(t));
ok('use of AI tools is stated (Reg. 19(vii))', /Use of AI tools \(Reg\. 19\(vii\)\)/.test(t) && /AI research tool gathered/.test(t));
ok('the dealing window (Reg. 16) and the standard warning', /30 days before to 5 days after/.test(t) && /Investment in securities market are subject to market risks/.test(t));

console.log('\nRegistered, with declarations');
PUB = { name: 'TEST Analyst', entity: 'TEST & Associates', raNumber: 'INH000012345', raasb: 'RAASB-TEST', email: 'test@example.com', grievance: 'TEST officer, grievance@example.com' };
DECL = { BEL: { ownership: 'none', compensation: 'no', officer: 'no', marketMaking: 'no', declaredAt: '2026-12-07T00:00:00Z' } };
t = txt(sb.window.EQDocs.buildCompany(P, 'en'));
ok('no "not registered" banner', !/Not a SEBI-registered Research Analyst/.test(t));
ok('registration, RAASB membership and the SEBI guarantee warning are printed', /registration INH000012345; RAASB membership RAASB-TEST/.test(t) && /Registration granted by SEBI, membership of the RAASB and certification from NISM in no way guarantee/.test(t));
ok('the declarations are printed (holding, compensation, officer, market making)', /Neither the analyst nor associates held/.test(t) && /None received from the company/.test(t) && /has not served the company/.test(t) && /No market making/.test(t) && !/Not declared/.test(t));
const note = txt(sb.window.EQDocs.buildResultNote(P, 'en')), tear = txt(sb.window.EQDocs.buildTearSheetDoc(P, 'en'));
ok('the result note and the tear sheet carry the disclosures', /Disclosures/i.test(note) && /INH000012345/.test(note) && /INH000012345/.test(tear));
ok('no NaN or undefined', !/\bNaN\b|\bundefined\b/.test(t + note + tear));

console.log('\nThe Scenario page on a real reply');
const bv = SC.baseValues(bel().companies[0]);
ok('the sliders start where the research did, as fractions', bv.volumeCagr === 0.06 && bv.discountRate === 0.115 && bv.terminalGrowth === 0.06, JSON.stringify(bv));
const ov = SC.applyOverrides(bel().companies[0], { volumeCagr: 0.12 });
const vb = buildReport(Object.assign(bel(), { companies: [bel().companies[0]] })).report.full[0].model.valuation.perShare;
const vo = buildReport(Object.assign(bel(), { companies: [ov] })).report.full[0].model.valuation.perShare;
ok('an override reaches the valuation (volume growth 6% → 12% raises the DCF value)', vo > vb, `${vb} → ${vo}`);

console.log('\nThe filings fetcher (TEST answers)');
const listing = { data: [{ symbol: 'BEL', consolidated: 'Consolidated', toDate: '30-Sep-2026', xbrl: 'https://nsearchives.nseindia.com/corporate/xbrl/BEL_Q2.xml' },
  { symbol: 'BEL', consolidated: 'Non-Consolidated', toDate: '30-Sep-2026', xbrl: 'https://nsearchives.nseindia.com/corporate/xbrl/BEL_Q2_SA.xml' }] };
const links = xbrlLinks(listing);
ok('XBRL links are found whatever the field names, with consolidated told apart', links.length === 2 && links[0].consolidated === true && links[1].consolidated === false, JSON.stringify(links));
const x = (rev) => `<xbrli:xbrl xmlns:xbrli="x" xmlns:in-capmkt="y"><xbrli:context id="Q"><xbrli:entity><xbrli:identifier scheme="s">BEL</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>2026-07-01</xbrli:startDate><xbrli:endDate>2026-09-30</xbrli:endDate></xbrli:period></xbrli:context><in-capmkt:RevenueFromOperations contextRef="Q" unitRef="INR" decimals="-5">${rev}</in-capmkt:RevenueFromOperations></xbrli:xbrl>`;
const session = { json: async () => listing, text: async (u) => (/SA\.xml$/.test(u) ? x(72909000000) : x(73277000000)) };
const out = await fetchSymbol('BEL', { session, pause: 0 });
ok('the fetcher reads both files and keeps the consolidated figure', out.rows.length === 1 && out.rows[0].period === 'Q2FY27' && out.rows[0].revenue === 7327.7 && out.rows[0].basis === 'consolidated', JSON.stringify(out.rows));
ok('a file already read is not downloaded again', (await fetchSymbol('BEL', { session: { json: async () => listing, text: async () => { throw new Error('should not download'); } }, previous: out, pause: 0 })).rows.length === 1);
ok('mergeRows orders newest first', mergeRows([{ consolidated: true, rows: [{ period: 'FY25', revenue: 1 }, { period: 'Q1FY27', revenue: 2 }] }]).map((r) => r.period).join() === 'Q1FY27,FY25');

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
