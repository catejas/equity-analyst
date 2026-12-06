/* Build 41. The company's model as an Excel workbook, from the report the app
 * already built: history, the driver forecast, a live DCF whose discount
 * rate and growth can be changed in the sheet, the probability-weighted
 * target and its rating, the sensitivity grids and the checks. Every cell the
 * app computed carries its value too, so a viewer that does not recalculate
 * still shows the numbers. */
import { makeXlsx, ref } from './xlsx.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const r2 = (v) => (isNum(v) ? Math.round(v * 100) / 100 : null);
const frac = (x) => (isNum(x) && Math.abs(x) > 1 ? x / 100 : x);
const H = (v) => ({ v, s: 'h' });
const B = (v) => ({ v, s: 'b' });
const N = (v) => (isNum(v) ? { v: r2(v), s: 'n' } : null);
const NOTE = (v) => ({ v, s: 'i' });

const fyKey = (p) => { const m = /FY(\d{2,4})/.exec(S(p)); return m ? Number(m[1].slice(-2)) : 0; };

export function companyWorkbook(c, { unit = 'INR crore', asOf = new Date() } = {}) {
  const sheets = [];
  const name = S(c.name) || S(c.symbol);
  const v = c.valuation || {};
  const price = isNum(v.currentPrice) ? v.currentPrice : null;

  /* ---- Summary: the target as a formula of the three cases ---- */
  const sc = arr(v.scenarios).filter((x) => x && isNum(x.fairValue));
  const sum = [
    [B(name + ' (' + S(c.symbol) + ')')],
    [NOTE('Equity Analyst model export · ' + asOf.toISOString().slice(0, 10) + ' · money in ' + unit + ', per-share figures in ₹')],
    [],
    ['Price (₹)', price != null ? { v: price, s: 'n' } : null, NOTE(S(v.priceAsOf))],
    [],
    [H('Case'), H('Fair value (₹)'), H('Probability'), H('Assumptions')],
  ];
  const first = sum.length;
  sc.forEach((x) => sum.push([S(x.scenario), { v: x.fairValue, s: 'n' }, { v: isNum(x.probability) ? x.probability : 0, s: 'p' }, S(x.assumptions)]));
  const last = sum.length - 1;
  const tv = sc.reduce((s, x) => s + x.fairValue * (isNum(x.probability) ? x.probability : 0), 0);
  const tRow = sum.length;
  sum.push([B('Target (probability-weighted)'), { f: `SUMPRODUCT(B${first + 1}:B${last + 1},C${first + 1}:C${last + 1})`, v: r2(tv), s: 'bn' }]);
  const up = price ? tv / price - 1 : null;
  sum.push([B('Upside'), price ? { f: `B${tRow + 1}/B4-1`, v: up, s: 'bp' } : null]);
  sum.push([B('Rating by the bands'), price ? { f: `IF(B${tRow + 2}>0.15,"Buy",IF(B${tRow + 2}>=-0.05,"Hold",IF(B${tRow + 2}>=-0.15,"Reduce","Sell")))`,
    v: up > 0.15 ? 'Buy' : up >= -0.05 ? 'Hold' : up >= -0.15 ? 'Reduce' : 'Sell', s: 'b' } : null]);
  sum.push([NOTE('Bands: Buy above +15%, Hold −5% to +15%, Reduce −15% to −5%, Sell below −15%. Change a fair value or a probability and the target and rating follow.')]);
  sheets.push({ name: 'Summary', rows: sum, widths: [30, 16, 12, 90] });

  /* ---- History ---- */
  const ann = arr(c.financials && c.financials.annual).filter((r) => r && S(r.period)).slice().sort((a, b) => fyKey(a.period) - fyKey(b.period));
  if (ann.length) {
    const lines = [['Revenue', 'revenue'], ['EBITDA', 'ebitda'], ['Net profit', 'netProfit'], ['EPS, diluted (₹)', 'epsDiluted'],
      ['Shareholders’ equity', 'shareholdersEquity'], ['Total debt', 'totalDebt'], ['Cash', 'cashAndEquivalents'],
      ['Cash from operations', 'cashFromOperations'], ['Capital expenditure', 'capitalExpenditure']];
    const rows = [[H(unit)].concat(ann.map((r) => H(S(r.period) + (r.filed ? ' (filed)' : ''))))];
    const at = {};
    lines.forEach(([label, k]) => { at[k] = rows.length; rows.push([label].concat(ann.map((r) => N(r[k])))); });
    const col = (i) => ref(i + 1, 0).replace(/\d+$/, '');
    const fx = (label, make, style) => rows.push([B(label)].concat(ann.map((r, i) => make(i))).map((x, j) => (j && x ? { ...x, s: style } : x)));
    fx('EBITDA margin', (i) => (isNum(ann[i].ebitda) && isNum(ann[i].revenue) && ann[i].revenue ? { f: `${col(i)}${at.ebitda + 1}/${col(i)}${at.revenue + 1}`, v: ann[i].ebitda / ann[i].revenue } : null), 'p');
    fx('Profit growth', (i) => (i && isNum(ann[i].netProfit) && isNum(ann[i - 1].netProfit) && ann[i - 1].netProfit ? { f: `${col(i)}${at.netProfit + 1}/${col(i - 1)}${at.netProfit + 1}-1`, v: ann[i].netProfit / ann[i - 1].netProfit - 1 } : null), 'p');
    fx('Return on equity', (i) => (i && isNum(ann[i].netProfit) && isNum(ann[i].shareholdersEquity) && isNum(ann[i - 1].shareholdersEquity)
      ? { f: `${col(i)}${at.netProfit + 1}/AVERAGE(${col(i - 1)}${at.shareholdersEquity + 1},${col(i)}${at.shareholdersEquity + 1})`, v: ann[i].netProfit / ((ann[i].shareholdersEquity + ann[i - 1].shareholdersEquity) / 2) } : null), 'p');
    fx('Free cash flow', (i) => (isNum(ann[i].cashFromOperations) && isNum(ann[i].capitalExpenditure) ? { f: `${col(i)}${at.cashFromOperations + 1}-ABS(${col(i)}${at.capitalExpenditure + 1})`, v: ann[i].cashFromOperations - Math.abs(ann[i].capitalExpenditure) } : null), 'n');
    sheets.push({ name: 'History', rows, widths: [28].concat(ann.map(() => 14)), freeze: 1 });
  }

  /* ---- Forecast from the driver model ---- */
  const mo = c.model || {}, built = mo.model || {}, years = arr(built.years);
  const lastFy = ann.length ? fyKey(ann[ann.length - 1].period) : null;
  const fyName = (i) => (lastFy ? 'FY' + String(lastFy + i + 1).padStart(2, '0') + 'E' : 'Year ' + (i + 1));
  let fcffRow = null;
  if (built.available && years.length && built.projectionsUsable !== false) {
    const rows = [[H(unit)].concat(years.map((_, i) => H(fyName(i))))];
    const L = [['Revenue', 'revenue'], ['EBITDA', 'ebitda'], ['Depreciation', 'depreciation'], ['EBIT', 'ebit'], ['Interest', 'interest'],
      ['Profit before tax', 'pbt'], ['Tax', 'tax'], ['Net profit', 'pat'], ['EPS, diluted (₹)', 'epsDiluted'], ['Change in working capital', 'changeInWorkingCapital'],
      ['Capital expenditure', 'capex'], ['Free cash flow to the firm', 'fcff'], ['Net debt', 'netDebt']];
    const at = {};
    L.forEach(([label, k]) => { at[k] = rows.length; rows.push([k === 'fcff' ? B(label) : label].concat(years.map((y) => N(y[k])))); });
    const col = (i) => ref(i + 1, 0).replace(/\d+$/, '');
    rows.push([B('EBITDA margin')].concat(years.map((y, i) => (isNum(y.ebitda) && y.revenue ? { f: `${col(i)}${at.ebitda + 1}/${col(i)}${at.revenue + 1}`, v: y.ebitda / y.revenue, s: 'p' } : null))));
    rows.push([B('Revenue growth')].concat(years.map((y, i) => (i && years[i - 1].revenue ? { f: `${col(i)}${at.revenue + 1}/${col(i - 1)}${at.revenue + 1}-1`, v: y.revenue / years[i - 1].revenue - 1, s: 'p' } : null))));
    rows.push([]);
    rows.push([H('Drivers (as the research set them)')]);
    const d = mo.drivers || {};
    arr(d.sectors).forEach((s) => {
      rows.push([S(s.name)]);
      rows.push(['  Volume growth a year', { v: frac(s.volumeCagr), s: 'p' }]);
      rows.push(['  Realisation growth a year', { v: frac(s.realisationCagr), s: 'p' }]);
      rows.push(['  Gross margin', { v: frac(Array.isArray(s.grossMargin) ? s.grossMargin[0] : s.grossMargin), s: 'p' }]);
    });
    if (d.workingCapital) rows.push(['Receivable / inventory / payable days', N(d.workingCapital.receivableDays), N(d.workingCapital.inventoryDays), N(d.workingCapital.payableDays)]);
    if (d.financing) rows.push(['Tax rate', { v: frac(d.financing.taxRate), s: 'p' }]);
    rows.push([NOTE('The forecast is the app’s driver model, run on these drivers; its checks (balance, cash, roll-forwards) are on the Checks sheet.')]);
    fcffRow = at.fcff;
    sheets.push({ name: 'Forecast', rows, widths: [34].concat(years.map(() => 14)), freeze: 1 });
  }

  /* ---- DCF, live ---- */
  const val = mo.valuation;
  if (fcffRow != null && val && val.available) {
    const r = frac(v.discountRate), g = frac(v.terminalGrowth);
    const nd = isNum(mo.drivers?.financing?.openingDebt) ? mo.drivers.financing.openingDebt - (mo.drivers.financing.openingCash || 0) : 0;
    const shares = built.dilutedShares;
    const rows = [
      [B('Discounted cash flow — change the inputs in column B')],
      ['Discount rate (WACC)', { v: r, s: 'p' }],
      ['Terminal growth', { v: g, s: 'p' }],
      ['Net debt (' + unit + ')', { v: r2(nd), s: 'n' }],
      ['Diluted shares (crore)', { v: shares, s: 'n' }],
      ['Price (₹)', price != null ? { v: price, s: 'n' } : null],
      [],
      [H('Year'), H('FCFF'), H('Discount factor'), H('Present value')],
    ];
    const start = rows.length;
    let pvSum = 0;
    years.forEach((y, i) => {
      const n = i + 1, row = rows.length + 1;
      const df = 1 / Math.pow(1 + r, n - 0.5); pvSum += y.fcff * df;
      rows.push([fyName(i), { f: `Forecast!${ref(i + 1, fcffRow)}`, v: r2(y.fcff), s: 'n' },
        { f: `1/(1+$B$2)^(${n}-0.5)`, v: df, s: 'n' }, { f: `B${row}*C${row}`, v: r2(y.fcff * df), s: 'n' }]);
    });
    const end = rows.length;
    const lastF = years[years.length - 1].fcff, N_ = years.length;
    const tvv = lastF * (1 + g) / (r - g), pvtv = tvv / Math.pow(1 + r, N_ - 0.5);
    const ev = pvSum + pvtv, eq = ev - nd, ps = eq / shares;
    rows.push([]);
    const tR = rows.length + 1;
    rows.push(['Terminal value', { f: `B${end}*(1+B3)/(B2-B3)`, v: r2(tvv), s: 'n' }]);
    rows.push(['Present value of terminal value', { f: `B${tR}/(1+B2)^(${N_}-0.5)`, v: r2(pvtv), s: 'n' }]);
    rows.push([B('Enterprise value'), { f: `SUM(D${start + 1}:D${end})+B${tR + 1}`, v: r2(ev), s: 'bn' }]);
    rows.push(['Less net debt', { f: 'B4', v: r2(nd), s: 'n' }]);
    rows.push([B('Equity value'), { f: `B${tR + 2}-B${tR + 3}`, v: r2(eq), s: 'bn' }]);
    rows.push([B('Value per share (₹)'), { f: `B${tR + 4}/B5`, v: r2(ps), s: 'bn' }]);
    if (price != null) rows.push(['Upside', { f: `B${tR + 5}/B6-1`, v: ps / price - 1, s: 'p' }]);
    rows.push(['Terminal value share of EV', { f: `B${tR + 1}/B${tR + 2}`, v: pvtv / ev, s: 'p' }]);
    rows.push([NOTE('Mid-year discounting, as in the report (₹' + r2(val.perShare) + ' a share).')]);
    sheets.push({ name: 'DCF', rows, widths: [34, 16, 16, 16] });
  }

  /* ---- Sensitivity ---- */
  const sens = [];
  const grid = mo.rateGrid;
  if (grid && grid.available) {
    sens.push([B('Value per share (₹): terminal growth down, discount rate across')]);
    sens.push([H('Growth \\ rate')].concat(arr(grid.discountRates).map((x) => H((Math.round(x * 1000) / 10) + '%'))));
    arr(grid.rows).forEach((row) => sens.push([{ v: row.terminalGrowth, s: 'p' }].concat(arr(row.cells).map((x) => N(x.value)))));
    sens.push([]);
  }
  const jpb = mo.justifiedPb;
  if (jpb && jpb.available) {
    sens.push([B('Lender: justified P/B value (₹): ROE down, cost of equity across')]);
    sens.push([H('ROE \\ COE')].concat(arr(jpb.gridCoe).map((k) => H(k + '%'))));
    arr(jpb.grid).forEach((row) => sens.push([{ v: row.roe / 100, s: 'p' }].concat(arr(row.values).map(N))));
    sens.push([]);
    sens.push(['Book per share (₹)', { v: jpb.bookPerShare, s: 'n' }]);
    sens.push(['ROE', { v: jpb.roePct / 100, s: 'p' }]);
    sens.push(['Cost of equity', { v: jpb.costOfEquityPct / 100, s: 'p' }]);
    sens.push(['Growth', { v: jpb.growthPct / 100, s: 'p' }]);
    const b0 = sens.length - 3;
    sens.push([B('Justified P/B'), { f: `(B${b0 + 1}-B${b0 + 3})/(B${b0 + 2}-B${b0 + 3})`, v: jpb.pb, s: 'bn' }]);
    sens.push([B('Value per share (₹)'), { f: `B${sens.length}*B${b0}`, v: jpb.value, s: 'bn' }]);
  }
  const ds = mo.sensitivity;
  if (ds && arr(ds.results).length) {
    sens.push([]);
    sens.push([B('One driver at a time')]);
    sens.push([H('Driver moved'), H('Terminal-year EPS (₹)'), H('EPS change'), H('5-year FCFF change')]);
    arr(ds.results).filter((x) => !x.error).forEach((x) => sens.push([S(x.driver) + ' ' + S(x.change), N(x.terminalEps),
      isNum(x.epsDeltaPct) ? { v: x.epsDeltaPct / 100, s: 'p' } : null, isNum(x.fcffDeltaPct) ? { v: x.fcffDeltaPct / 100, s: 'p' } : null]));
  }
  if (sens.length) sheets.push({ name: 'Sensitivity', rows: sens, widths: [40, 16, 16, 16, 16, 16] });

  /* ---- Checks ---- */
  const ck = [[H('Check'), H('Result')]];
  arr(built.checks).forEach((x) => ck.push([S(x.name), x.ok ? 'passes' : 'FAILS']));
  const fc = arr(c.filedCheck).slice(-1)[0];
  if (fc) {
    ck.push([]); ck.push([B('Against the filing: ' + S(fc.source))]);
    ck.push([H('Period'), H('Figure'), H('Research'), H('Filed'), H('Difference')]);
    arr(fc.rows).forEach((x) => ck.push([x.period, x.name, N(x.ai), N(x.filed), isNum(x.diffPct) ? { v: x.diffPct / 100, s: 'p' } : 'added']));
  }
  arr(c.senseChecks).forEach((x, i) => { if (!i) { ck.push([]); ck.push([B('Sense checks failed')]); } ck.push([x.period, x.what, x.why]); });
  sheets.push({ name: 'Checks', rows: ck, widths: [48, 30, 16, 16, 14] });

  return makeXlsx(sheets);
}
