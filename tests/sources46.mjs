/* Build 46: the readers for published statements (Screener.in, Groww), the
 * polite-fetching rules, the job's choice of companies, and the cross-check
 * of the research against them. Pages are TEST pages in the sites' shape;
 * BEL is Tejas's real reply of 27-11-2026, set against TEST source figures. */
import fs from 'node:fs';
import { ROOT, REAL } from './_paths.mjs';
import * as S from '../tools/sources.mjs';
import * as F from '../src/core/filings.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const page = (f) => fs.readFileSync(ROOT + '/tests/fixtures/sources/' + f, 'utf8');

console.log('\nReading Screener.in');
const sc = S.parseScreener(page('screener-TEST.html'), { basis: 'consolidated' });
const fy26 = sc.annual.find((r) => r.period === 'FY26');
ok('name, three years, newest first; TTM and a half-year balance sheet left out', sc.name === 'Test Company Ltd' && sc.annual.map((r) => r.period).join() === 'FY26,FY25,FY24', sc.annual.map((r) => r.period).join());
ok('profit and loss read under the app’s names', fy26.revenue === 10000 && fy26.ebitda === 2000 && fy26.netProfit === 1500 && fy26.epsDiluted === 7.5 && fy26.profitBeforeTax === 2000);
ok('equity is capital plus reserves; borrowings; total assets', fy26.shareholdersEquity === 8000 && fy26.totalDebt === 300 && fy26.totalAssets === 11000);
ok('a negative cash flow with a thousands comma', fy26.cashFromOperations === -1470);
ok('quarters named on the Indian year (Sep 2026 = Q2FY27)', sc.quarterly.map((q) => q.period).join() === 'Q2FY27,Q1FY27' && sc.quarterly[0].netProfit === 450);
ok('periods: Mar is the year end; Dec 2025 is Q3FY26', S.periodOf('Mar 2026') === 'FY26' && S.periodOf('Sep 2026') === null && S.periodOf('Dec 2025', { quarter: true }) === 'Q3FY26');

console.log('\nReading Groww');
const g = S.parseGroww(page('groww-TEST.html'));
ok('consolidated and standalone; revenue is total income', g && g.bases.consolidated.length === 3 && g.bases.consolidated[0].totalIncome === 10150 && g.bases.standalone[0].totalIncome === 9000 && g.isin === 'INE000T01010');
ok('a page without the data block reads as nothing', S.parseGroww('<html></html>') === null);
ok('page names from registered names', S.growwSlugs('Bharat Electronics Limited')[0] === 'bharat-electronics-ltd' && S.growwSlugs('Larsen & Toubro Limited').includes('larsen-and-toubro-ltd'));

console.log('\nrobots.txt');
const rr = S.robotsRules('User-agent: Googlebot\nDisallow: /x\n\nUser-agent: *\nUser-agent: other\nDisallow: /*?q=\nDisallow: /v1/api/\n# Disallow: /company/\n');
ok('only the * group, comments ignored', rr.join() === '/*?q=,/v1/api/', rr.join());
ok('wildcards: /company/BEL/ allowed; ?q= and /v1/api/ refused', S.robotsAllows(rr, '/company/BEL/') && !S.robotsAllows(rr, '/screen/?q=1') && !S.robotsAllows(rr, '/v1/api/stocks'));

console.log('\nPolite fetching (a fake network)');
const calls = [];
const fake = async (url) => { calls.push(url); if (url.endsWith('/robots.txt')) return { status: 200, text: async () => 'User-agent: *\nDisallow: /private/' };
  if (url.includes('slow.example')) { const e = new Error('t'); e.name = 'TimeoutError'; throw e; }
  return { status: 200, text: async () => 'fine' }; };
const cl = S.politeClient({ fetchFn: fake, pauseMs: 0, failLimit: 2 });
const a1 = await cl.get('https://ok.example/page'), a2 = await cl.get('https://ok.example/private/x');
ok('robots.txt read once per site; a disallowed path is not fetched', a1.status === 200 && a2.status === 'robots' && calls.filter((u) => u.includes('ok.example/robots.txt')).length === 1 && !calls.includes('https://ok.example/private/x'));
await cl.get('https://slow.example/a'); await cl.get('https://slow.example/b'); const a5 = await cl.get('https://slow.example/c');
ok('a site that times out twice is not asked again this run', a5.status === 'skipped' && calls.filter((u) => u.startsWith('https://slow.example/') && !u.endsWith('robots.txt')).length === 2);
ok('it says who it is (no browser disguise)', /^EquityAnalyst\//.test(S.UA) && !/Mozilla|Chrome|Safari/.test(S.UA));
const jobSrc = fs.readFileSync(ROOT + '/tools/fetch-filings.mjs', 'utf8');
ok('the NSE part of the job uses the same identity', /const UA = SOURCES_UA/.test(jobSrc) && !/Chrome\/1\d\d/.test(jobSrc));

console.log('\nOne company from every source (fake network)');
const sitePages = { 'https://www.screener.in/company/TESTCO/consolidated/': page('screener-TEST.html'), 'https://groww.in/stocks/test-company-ltd': page('groww-TEST.html') };
const fake2 = async (url) => ({ status: url.endsWith('robots.txt') ? 404 : sitePages[url] ? 200 : 404, text: async () => sitePages[url] || '' });
const fc = await S.fetchCompany('TESTCO', { client: S.politeClient({ fetchFn: fake2, pauseMs: 0 }), name: 'Test Company Limited' });
ok('Screener consolidated and Groww by the registered name', fc.sources.screener && fc.sources.screener.basis === 'consolidated' && fc.sources.groww && fc.sources.groww.url.endsWith('test-company-ltd'), Object.keys(fc.sources).join());

console.log('\nThe cross-check (BEL research against TEST source figures)');
const P = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));
const A = P.companies[0].financials.annual.find((r) => /FY26/.test(r.period));
const file = { updatedAt: '2026-12-07T01:20:00Z', sources: {
  screener: { basis: 'consolidated', url: 'https://www.screener.in/company/BEL/consolidated/', annual: [{ period: 'FY26', revenue: A.revenue, netProfit: Math.round(A.netProfit * 1.1), epsDiluted: A.epsDiluted, shareholdersEquity: A.shareholdersEquity * 1.05, totalDebt: 65 }] },
  groww: { url: 'https://groww.in/stocks/bharat-electronics-ltd', bases: { consolidated: [{ period: 'FY26', totalIncome: A.revenue + A.otherIncome, netProfit: Math.round(A.netProfit * 1.1), shareholdersEquity: A.shareholdersEquity * 0.95 }], standalone: [] } } } };
const x = F.crossSources(P, file, { now: new Date('2026-12-07T09:00:00Z') });
const row = (f) => x.rows.find((r) => r.period === 'FY26' && r.field === f);
ok('revenue agrees; total income against revenue + other income', row('revenue').status === 'agrees' && row('totalIncome').status === 'agrees');
ok('both sources 10% above the research on profit: the research differs', row('netProfit').status === 'research differs' && Math.abs(row('netProfit').diffPct + 9.09) < 0.1, JSON.stringify(row('netProfit')));
ok('the sources 10% apart on equity: not judged', row('shareholdersEquity').status === 'sources differ');
ok('BEL’s research says no borrowings; the source says ₹65 Crs', row('totalDebt').status === 'research differs');
ok('counts: compared excludes what is not judged', x.compared === x.agree + x.differ && x.sourcesDiffer === 1 && x.sources.map((s) => s.name).join() === 'Screener.in,Groww');
ok('only periods the research has are compared', x.rows.every((r) => r.period === 'FY26'));
const Pl = JSON.parse(JSON.stringify(P)); Pl.run.reporting = Object.assign({}, Pl.run.reporting, { unit: 'lakh' });
ok('a research reported in lakh: the sources’ crore are converted', F.crossSources(Pl, file).rows.find((r) => r.field === 'revenue').sources.screener === Math.round(A.revenue * 100 * 100) / 100);

console.log('\nThe job');
const wf = fs.readFileSync(ROOT + '/.github/workflows/filings.yml', 'utf8');
ok('runs every day, and by hand with symbols', /cron: '17 1 \* \* \*'/.test(wf) && /workflow_dispatch/.test(wf) && /symbols:/.test(wf));
ok('the job asks NSE no more after three failures, and fetches the published statements', /nseFails < 3/.test(jobSrc) && /fetchCompany\(sym/.test(jobSrc));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
