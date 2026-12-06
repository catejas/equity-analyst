/* Build 41: the model in Excel, and the model running on real replies.
 * BEL's and PNB's real replies sent their model rates as percentages; the
 * driver model refused them, so it never ran on a real company. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { REAL } from './_paths.mjs';
import { buildReport } from '../src/core/report.js';
import { companyWorkbook } from '../src/core/workbook.js';
import { normaliseModelRates } from '../src/core/model.js';
import { justifiedPb } from '../src/core/valuation.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const rd = (f) => JSON.parse(fs.readFileSync(REAL + '/' + f, 'utf8'));

/* The parts of a stored zip. */
function unzip(u8) {
  const out = {}; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let p = 0;
  while (p + 30 < u8.length && dv.getUint32(p, true) === 0x04034b50) {
    const size = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), xl = dv.getUint16(p + 28, true);
    const name = new TextDecoder().decode(u8.slice(p + 30, p + 30 + nl));
    out[name] = new TextDecoder().decode(u8.slice(p + 30 + nl + xl, p + 30 + nl + xl + size));
    p += 30 + nl + xl + size;
  }
  return out;
}

console.log('\nThe model runs on the real replies');
ok('percent rates are read as percent', normaliseModelRates({ financing: { taxRate: 25.17 }, sectors: [{ volumeCagr: 13, realisationCagr: 0.3 }] }).model.sectors[0].realisationCagr === 0.003);
ok('fraction rates are left alone', normaliseModelRates({ financing: { taxRate: 0.25 }, sectors: [{ volumeCagr: 0.13 }] }).model.financing.taxRate === 0.25);
const bel = buildReport(rd('bel-company-27-11-2026.json')).report.full[0];
ok('BEL: the driver model runs and its checks pass', bel.model.model.available && bel.model.model.checks.every((x) => x.ok), bel.model.model.reason || '');
ok('BEL: the DCF values the forecast, with its cash counted (equity above EV)', bel.model.valuation.available && bel.model.valuation.equityValue > bel.model.valuation.enterpriseValue, JSON.stringify({ ev: bel.model.valuation.enterpriseValue, eq: bel.model.valuation.equityValue, ps: bel.model.valuation.perShare }));
const pnb = buildReport(rd('pnb-merged-16-11-2026.json')).report.full[0];
ok('PNB: no DCF for a lender, but a justified P/B on its book', !pnb.model.valuation.available && pnb.model.justifiedPb.available && pnb.model.justifiedPb.bookPerShare === 124.12, JSON.stringify(pnb.model.justifiedPb && { pb: pnb.model.justifiedPb.pb, v: pnb.model.justifiedPb.value }));
const jp = justifiedPb({ roe: 15, costOfEquity: 13, growth: 5, bookPerShare: 100 });
ok('justified P/B arithmetic: (15−5)/(13−5) = 1.25×, ₹125', jp.pb === 1.25 && jp.value === 125);

console.log('\nThe workbook');
for (const [nm, c, want] of [['BEL', bel, ['Summary', 'History', 'Forecast', 'DCF', 'Sensitivity', 'Checks']], ['PNB', pnb, ['Summary', 'History', 'Sensitivity', 'Checks']]]) {
  const u8 = companyWorkbook(c, { unit: 'INR crore', asOf: new Date('2026-12-07') });
  const parts = unzip(u8);
  const wb = parts['xl/workbook.xml'] || '';
  const names = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  ok(`${nm}: sheets ${want.join(', ')}`, names.join() === want.join(), names.join());
  let wellFormed = true;
  for (const [k, xml] of Object.entries(parts)) if (/\.xml$|\.rels$/.test(k)) { const doc = new JSDOM(xml, { contentType: 'text/xml' }).window.document; if (doc.querySelector('parsererror')) wellFormed = false; }
  ok(`${nm}: every part is well-formed XML`, wellFormed);
  const all = Object.values(parts).join('');
  ok(`${nm}: the target and rating are formulas`, /SUMPRODUCT\(B7:B9,C7:C9\)/.test(all) && /IF\(B11&gt;0\.15,&quot;Buy&quot;/.test(all));
  if (nm === 'BEL') ok('BEL: the DCF is live (discount factors, terminal value, per share)', /1\/\(1\+\$B\$2\)\^/.test(all) && /\(B2-B3\)/.test(all) && /Forecast!B13/.test(all));
  if (nm === 'PNB') ok('PNB: the justified P/B is a formula', /\(B\d+-B\d+\)\/\(B\d+-B\d+\)/.test(all));
  fs.writeFileSync(`/tmp/wb41-${nm}.xlsx`, u8);
}

/* Recalculated by a real spreadsheet program, where one is installed. */
let soffice = null; try { soffice = execFileSync('which', ['soffice']).toString().trim(); } catch {}
if (soffice) {
  fs.rmSync('/tmp/wb41-out', { recursive: true, force: true });
  try { execFileSync(soffice, ['--headless', '--convert-to', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,4', '--outdir', '/tmp/wb41-out', '/tmp/wb41-BEL.xlsx'], { stdio: 'ignore', timeout: 120000 }); } catch {}
  const f = fs.existsSync('/tmp/wb41-out') ? fs.readdirSync('/tmp/wb41-out').find((x) => /DCF/.test(x)) : null;
  const t = f ? fs.readFileSync('/tmp/wb41-out/' + f, 'utf8') : '';
  const m = /Value per share[^,]*,"?([\d.]+)/.exec(t);
  ok('LibreOffice recalculates the DCF to the report’s value per share', m && Math.abs(Number(m[1]) - bel.model.valuation.perShare) < 0.5, (m && m[1]) + ' vs ' + bel.model.valuation.perShare);
} else console.log('  (no LibreOffice here: recalculation not checked)');

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
