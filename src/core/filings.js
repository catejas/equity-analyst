/* Build 40. The company's own filed figures, set against the research tool's.
 *
 * Tejas, 07-12-2026 ("Fix all"), on the gap analysis: apart from prices and
 * the rupee, every figure came from the AI tool's reply. A research house's
 * figures come from the filings and are reconciled. Here:
 *
 *  - parseFiled() reads what the person brings from the exchange: the XBRL
 *    results file NSE and BSE publish (Ind-AS taxonomy), a CSV (one row per
 *    period, or one row per line item with periods across, as Screener and
 *    most spreadsheets export), or JSON in the payload's own shape;
 *  - reconcile() sets each filed figure against the research's for the same
 *    period, and marks it agrees (within 1%), differs, or not in the research;
 *  - applyFiled() writes the filed figure over the research's — the filing
 *    wins — and keeps what was replaced, so the report can say so;
 *  - verifyPrompt() / readSecondSource() ask a second research tool for the
 *    ten figures that drive the target, independently, and compare;
 *  - senseChecks() catches figures that are impossible on their face.
 *
 * Nothing here fetches: the files are the person's, and the exchange sites do
 * not answer a phone browser reliably.
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const S = (v) => (v == null ? '' : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const r2 = (v) => (isNum(v) ? Math.round(v * 100) / 100 : v);

/* The money unit the payload uses, as a divisor from rupees. */
export const UNIT_DIVISOR = { crore: 1e7, lakh: 1e5, million: 1e6, billion: 1e9, thousand: 1e3, '': 1 };
export function divisorOf(payload) {
  const u = S(payload?.run?.reporting?.unit).toLowerCase();
  const map = { cr: 'crore', crore: 'crore', crores: 'crore', lakh: 'lakh', lakhs: 'lakh', lac: 'lakh', lacs: 'lakh',
    million: 'million', mn: 'million', billion: 'billion', bn: 'billion', thousand: 'thousand', absolute: '', units: '' };
  return UNIT_DIVISOR[map[u] ?? 'crore'];
}

/* The figures compared, with their names. EPS and per-share figures are in
 * rupees whatever the money unit. */
export const FIELDS = [
  ['revenue', 'Revenue from operations'],
  ['otherIncome', 'Other income'],
  ['interestIncome', 'Interest earned'],
  ['employeeCost', 'Employee cost'],
  ['interestExpense', 'Finance cost'],
  ['depreciation', 'Depreciation'],
  ['exceptionalItems', 'Exceptional items'],
  ['profitBeforeTax', 'Profit before tax'],
  ['tax', 'Tax'],
  ['netProfit', 'Net profit'],
  ['epsBasic', 'EPS, basic (₹)', true],
  ['epsDiluted', 'EPS, diluted (₹)', true],
  ['totalAssets', 'Total assets'],
  ['shareholdersEquity', 'Shareholders’ equity'],
  ['shareCapital', 'Share capital'],
  ['totalDebt', 'Borrowings'],
  ['cashAndEquivalents', 'Cash and equivalents'],
  ['inventory', 'Inventory'],
  ['receivables', 'Receivables'],
  ['cashFromOperations', 'Cash from operations'],
  ['capitalExpenditure', 'Capital expenditure'],
];
const PER_SHARE = new Set(FIELDS.filter((f) => f[2]).map((f) => f[0]));
export const FIELD_NAME = Object.fromEntries(FIELDS.map((f) => [f[0], f[1]]));

/* XBRL element names (Ind-AS, NSE/BSE "in-capmkt" results taxonomy and the
 * MCA Ind-AS taxonomy), first match wins. */
const XBRL = {
  revenue: ['RevenueFromOperations'],
  otherIncome: ['OtherIncome'],
  interestIncome: ['InterestEarned', 'RevenueFromInterest'],
  employeeCost: ['EmployeeBenefitExpense'],
  interestExpense: ['FinanceCosts', 'InterestExpended'],
  depreciation: ['DepreciationDepletionAndAmortisationExpense', 'DepreciationAndAmortisationExpense'],
  exceptionalItems: ['ExceptionalItemsBeforeTax', 'ExceptionalItems'],
  profitBeforeTax: ['ProfitBeforeTax', 'ProfitLossBeforeTax'],
  tax: ['TaxExpense', 'IncomeTaxExpenseContinuingOperations'],
  netProfit: ['ProfitOrLossAttributableToOwnersOfParent', 'ProfitLossAttributableToOwnersOfParent', 'ProfitLossForPeriod', 'ProfitLoss'],
  epsBasic: ['BasicEarningsLossPerShareFromContinuingAndDiscontinuedOperations', 'BasicEarningsLossPerShareFromContinuingOperations', 'BasicEarningsPerShare'],
  epsDiluted: ['DilutedEarningsLossPerShareFromContinuingAndDiscontinuedOperations', 'DilutedEarningsLossPerShareFromContinuingOperations', 'DilutedEarningsPerShare'],
  totalAssets: ['Assets'],
  shareholdersEquity: ['EquityAttributableToOwnersOfParent', 'Equity'],
  shareCapital: ['PaidUpValueOfEquityShareCapital', 'EquityShareCapital'],
  totalDebt: ['Borrowings'],
  cashAndEquivalents: ['CashAndCashEquivalents'],
  inventory: ['Inventories'],
  receivables: ['TradeReceivables', 'CurrentTradeReceivables'],
  cashFromOperations: ['CashFlowsFromUsedInOperatingActivities', 'NetCashFlowsFromUsedInOperatingActivities'],
  capitalExpenditure: ['PurchaseOfPropertyPlantAndEquipment'],
};
const XBRL_SUM = { totalDebt: [['NoncurrentBorrowings', 'CurrentBorrowings']], receivables: [['NoncurrentTradeReceivables', 'CurrentTradeReceivables']] };

/* "FY26", "Q2FY27" — the payload's own labels. India's year ends in March. */
export function fyOf(dateStr) {
  const m = /^(\d{4})-(\d{2})/.exec(S(dateStr)); if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]);
  return mo >= 4 ? y + 1 : y;
}
export function periodLabel(start, end) {
  const fy = fyOf(end); if (!fy) return null;
  const yy = String(fy % 100).padStart(2, '0');
  if (!start) return 'FY' + yy;                       // an instant: the year it closes
  const months = Math.round((Date.parse(end) - Date.parse(start)) / (30.44 * 864e5));
  if (months >= 11) return 'FY' + yy;
  if (months >= 2 && months <= 4) {
    const mo = Number(S(end).slice(5, 7));
    const q = { 6: 1, 7: 1, 9: 2, 10: 2, 12: 3, 1: 3, 3: 4, 4: 4 }[mo];
    return q ? 'Q' + q + 'FY' + yy : null;
  }
  return null;                                          // half-years and nine months are not compared
}
/* Any period label a person or a site writes, read as the payload's. */
export function normPeriod(label) {
  let t = S(label).toUpperCase().replace(/[\s'’_.-]+/g, ' ').trim();
  let m;
  if ((m = /^Q([1-4]) ?FY ?(\d{2,4})$/.exec(t))) return 'Q' + m[1] + 'FY' + m[2].slice(-2);
  if ((m = /^FY ?(\d{2,4})(?: ?[AE])?$/.exec(t))) return 'FY' + m[1].slice(-2);
  if ((m = /^(\d{4}) ?(\d{2,4})$/.exec(t))) return 'FY' + m[2].slice(-2);          // 2024-25
  const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
  if ((m = /^([A-Z]{3})[A-Z]* ?(\d{2,4})$/.exec(t)) && MON[m[1]]) {
    const y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
    const mo = MON[m[1]];
    const fy = mo >= 4 ? y + 1 : y;
    if (mo === 3) return 'FY' + String(fy % 100).padStart(2, '0');
    return null;
  }
  return null;
}

/* ---------------------------------------------------------------- XBRL -- */

export function parseXbrl(xml, { divisor = 1e7 } = {}) {
  const text = String(xml || '');
  const ctx = {};
  const ctxRe = /<(?:[\w-]+:)?context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?context>/g;
  let m;
  while ((m = ctxRe.exec(text))) {
    const body = m[2];
    if (/explicitMember|typedMember/.test(body)) continue;    // a dimension: a segment, not the company
    const st = /<(?:[\w-]+:)?startDate>([^<]+)</.exec(body);
    const en = /<(?:[\w-]+:)?endDate>([^<]+)</.exec(body);
    const ins = /<(?:[\w-]+:)?instant>([^<]+)</.exec(body);
    const label = en ? periodLabel(S(st && st[1]), S(en[1])) : ins ? periodLabel(null, S(ins[1])) : null;
    if (label) ctx[m[1]] = label;
  }
  const facts = {};
  const factRe = /<([\w-]+):([A-Za-z]+)\b([^>]*?)\bcontextRef="([^"]+)"([^>]*)>([^<]*)<\/\1:\2>/g;
  while ((m = factRe.exec(text))) {
    const name = m[2], period = ctx[m[4]], raw = S(m[6]);
    if (!period || raw === '') continue;
    const v = Number(raw.replace(/,/g, ''));
    if (!isNum(v)) continue;
    (facts[period] = facts[period] || {})[name] = v;
  }
  const rows = [];
  for (const period of Object.keys(facts)) {
    const f = facts[period], row = { period };
    for (const [field, names] of Object.entries(XBRL)) {
      let v = null;
      for (const nm of names) if (isNum(f[nm])) { v = f[nm]; break; }
      if (v == null && XBRL_SUM[field]) for (const parts of XBRL_SUM[field]) {
        if (parts.some((p) => isNum(f[p]))) v = parts.reduce((s, p) => s + (isNum(f[p]) ? f[p] : 0), 0);
      }
      if (v == null) continue;
      if (field === 'capitalExpenditure') v = Math.abs(v);
      row[field] = PER_SHARE.has(field) ? r2(v) : r2(v / divisor);
    }
    if (Object.keys(row).length > 1) rows.push(row);
  }
  return rows;
}

/* ----------------------------------------------------------------- CSV -- */

const ALIASES = [
  ['revenue', /^(revenue from operations|revenue|sales|net sales|total revenue from operations|income from operations)$/],
  ['otherIncome', /^other income$/],
  ['interestIncome', /^(interest earned|interest income)$/],
  ['employeeCost', /^(employee (benefit )?(cost|expenses?)|employee benefits expense)$/],
  ['interestExpense', /^(finance costs?|interest|interest expended|interest expense)$/],
  ['depreciation', /^(depreciation( and amorti[sz]ation)?( expense)?)$/],
  ['exceptionalItems', /^exceptional items?$/],
  ['profitBeforeTax', /^(profit before tax|pbt)$/],
  ['tax', /^(tax|tax expense|total tax expense)$/],
  ['netProfit', /^(net profit|pat|profit after tax|profit for the (period|year)|profit attributable to owners)$/],
  ['epsBasic', /^(eps|eps in rs|basic eps|eps basic)( \(.*\))?$/],
  ['epsDiluted', /^(diluted eps|eps diluted)( \(.*\))?$/],
  ['totalAssets', /^total assets$/],
  ['shareholdersEquity', /^(total equity|shareholders'? equity|net worth|equity attributable to owners)$/],
  ['shareCapital', /^(equity capital|share capital|equity share capital)$/],
  ['totalDebt', /^(borrowings|total debt|debt)$/],
  ['cashAndEquivalents', /^(cash and (cash )?equivalents|cash & bank|cash)$/],
  ['inventory', /^(inventor(y|ies))$/],
  ['receivables', /^(trade receivables|receivables|debtors)$/],
  ['cashFromOperations', /^(cash from operating activity|cash from operations|net cash from operating activities)$/],
  ['capitalExpenditure', /^(capex|capital expenditure|purchase of fixed assets|purchase of property,? plant and equipment)$/],
];
function fieldOf(name) {
  const t = S(name).toLowerCase().replace(/[+*:]/g, '').replace(/\s+/g, ' ').trim();
  if (FIELD_NAME[S(name)]) return S(name);
  if (Object.prototype.hasOwnProperty.call(XBRL, S(name))) return S(name);
  for (const [f, re] of ALIASES) if (re.test(t)) return f;
  return null;
}
function splitCsv(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}
const numOf = (s) => {
  let t = S(s).replace(/[₹,\s%]/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (t === '' || t === '-' || t === '—') return null;
  const v = Number(t); return isNum(v) ? (neg ? -v : v) : null;
};
function unitScale(text, divisor) {
  const t = S(text).toLowerCase();
  const from = /crore|\bcr\b/.test(t) ? 1e7 : /lakh|lac/.test(t) ? 1e5 : /million|\bmn\b/.test(t) ? 1e6 : /billion|\bbn\b/.test(t) ? 1e9 : null;
  return from ? from / divisor : 1;
}
export function parseCsv(text, { divisor = 1e7 } = {}) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = splitCsv(lines[0]);
  const scale = unitScale(lines[0], divisor);
  const rows = [];
  /* Periods down the first column, line items across. */
  if (/^period$/i.test(head[0]) || head.slice(1).some((h) => fieldOf(h))) {
    const cols = head.map(fieldOf);
    for (const l of lines.slice(1)) {
      const c = splitCsv(l); const p = normPeriod(c[0]); if (!p) continue;
      const row = { period: p };
      cols.forEach((f, i) => { if (i && f) { const v = numOf(c[i]); if (v != null) row[f] = PER_SHARE.has(f) ? r2(v) : r2(v * scale); } });
      if (Object.keys(row).length > 1) rows.push(row);
    }
    return rows;
  }
  /* Line items down, periods across. */
  const periods = head.map((h, i) => (i ? normPeriod(h) : null));
  const byP = {};
  for (const l of lines.slice(1)) {
    const c = splitCsv(l); const f = fieldOf(c[0]); if (!f) continue;
    periods.forEach((p, i) => { if (!p) return; const v = numOf(c[i]); if (v == null) return;
      (byP[p] = byP[p] || { period: p })[f] = PER_SHARE.has(f) ? r2(v) : r2(v * scale); });
  }
  return Object.values(byP).filter((r) => Object.keys(r).length > 1);
}

/* What was brought: XBRL, CSV, or JSON rows. */
export function parseFiled(text, payload, name = '') {
  const t = String(text || '');
  const divisor = divisorOf(payload);
  let rows = [], kind = '';
  if (/<(?:[\w-]+:)?xbrl\b|contextRef=/.test(t)) { rows = parseXbrl(t, { divisor }); kind = 'XBRL'; }
  else if (/^\s*[[{]/.test(t)) {
    try {
      const j = JSON.parse(t);
      const list = Array.isArray(j) ? j : arr(j.filed || j.rows || j.annual).concat(arr(j.quarterly));
      rows = list.map((r) => {
        const p = normPeriod(r.period); if (!p) return null;
        const o = { period: p };
        for (const [k, v] of Object.entries(r)) { const f = fieldOf(k); if (f && isNum(v)) o[f] = v; }
        return Object.keys(o).length > 1 ? o : null;
      }).filter(Boolean);
      kind = 'JSON';
    } catch { rows = []; }
  } else { rows = parseCsv(t, { divisor }); kind = 'CSV'; }
  return { kind, name: S(name), rows };
}

/* ------------------------------------------------------- reconciliation -- */

export const TOLERANCE_PCT = 1;
function rowsOf(c) {
  const f = c?.financials || {};
  return { annual: arr(f.annual), quarterly: arr(f.quarterly) };
}
function findRow(c, period) {
  const { annual, quarterly } = rowsOf(c);
  return (/^Q/.test(period) ? quarterly : annual).find((r) => normPeriod(r?.period) === period) || null;
}
export function diffPct(ai, filed) {
  if (!isNum(ai) || !isNum(filed)) return null;
  if (filed === 0) return ai === 0 ? 0 : 100;
  return r2(((ai - filed) / Math.abs(filed)) * 100);
}
export function reconcile(c, filedRows) {
  const rows = [];
  for (const fr of arr(filedRows)) {
    const ai = findRow(c, fr.period);
    for (const [field] of FIELDS) {
      if (!isNum(fr[field])) continue;
      const a = ai ? ai[field] : null;
      const d = diffPct(a, fr[field]);
      rows.push({ period: fr.period, field, name: FIELD_NAME[field], ai: isNum(a) ? a : null, filed: fr[field],
        diffPct: d, status: !isNum(a) ? 'new' : Math.abs(d) <= TOLERANCE_PCT ? 'agrees' : 'differs' });
    }
  }
  const compared = rows.filter((r) => r.status !== 'new');
  return { rows, compared: compared.length, agree: compared.filter((r) => r.status === 'agrees').length,
    differ: compared.filter((r) => r.status === 'differs').length, added: rows.filter((r) => r.status === 'new').length };
}

/* The filing wins. The research's figure is kept on the check, so the report
 * says what was replaced. A filed period the research did not have is added. */
export function applyFiled(payload, filed, { now = new Date(), index = 0 } = {}) {
  const c = payload?.companies?.[index]; if (!c) return null;
  const rec = reconcile(c, filed.rows);
  c.financials = c.financials || {};
  for (const fr of arr(filed.rows)) {
    const q = /^Q/.test(fr.period);
    const list = c.financials[q ? 'quarterly' : 'annual'] = arr(c.financials[q ? 'quarterly' : 'annual']);
    let row = list.find((r) => normPeriod(r?.period) === fr.period);
    if (!row) { row = { period: fr.period, basis: S(payload?.run?.reporting?.basis) || undefined }; list.push(row); }
    for (const [field] of FIELDS) if (isNum(fr[field])) row[field] = fr[field];
    row.filed = true;
  }
  /* Newest first, as the schema has them. */
  const key = (p) => { const m = /^(?:Q(\d))?FY(\d{2})$/.exec(S(p)); return m ? Number(m[2]) * 10 + (m[1] ? Number(m[1]) : 5) : 0; };
  for (const k of ['annual', 'quarterly']) if (Array.isArray(c.financials[k])) c.financials[k].sort((a, b) => key(normPeriod(b.period)) - key(normPeriod(a.period)));
  const check = { at: now.toISOString(), source: filed.kind + (filed.name ? ' · ' + filed.name : ''),
    periods: [...new Set(arr(filed.rows).map((r) => r.period))], ...rec };
  c.filedCheck = arr(c.filedCheck).filter((x) => !(x && x.source === check.source)).concat([check]).slice(-6);
  return check;
}

/* ----------------------------------------------------- the second source -- */

/* The ten figures that drive the target: revenue, EBITDA and net profit for
 * the last reported year and the next two, net debt and the share count. */
export function drivingFigures(c) {
  const a = rowsOf(c).annual.slice().sort((x, y) => S(y.period).localeCompare(S(x.period)))[0];
  const last = a ? normPeriod(a.period) : null;
  const out = [];
  if (last) for (const f of ['revenue', 'ebitda', 'netProfit', 'epsDiluted', 'totalDebt', 'cashAndEquivalents', 'sharesOutstanding'])
    out.push({ period: last, field: f });
  const fy = last ? Number(last.slice(2)) : null;
  if (fy) for (const k of [1, 2]) out.push({ period: 'FY' + String(fy + k).padStart(2, '0') + 'E', field: 'consensusEps' });
  return out;
}
const SECOND_NAME = { ebitda: 'EBITDA', sharesOutstanding: 'Shares outstanding (crore)', consensusEps: 'Consensus EPS (₹)' };
export function verifyPrompt(c, payload) {
  const figs = drivingFigures(c);
  const unit = S(payload?.run?.reporting?.unit) || 'crore';
  const name = S(c?.name) || S(c?.symbol);
  return [
    `Independent check of ${name} (${S(c?.symbol)}, ${S(c?.exchange) || 'NSE'}).`,
    '',
    `Look up each figure below yourself, from the company's filed results, annual report or the exchange (NSE or BSE) — not from any earlier answer. Money in INR ${unit}, ${S(payload?.run?.reporting?.basis) || 'consolidated'}; EPS in rupees; shares in crore.`,
    '',
    ...figs.map((f, i) => `${i + 1}. ${FIELD_NAME[f.field] || SECOND_NAME[f.field] || f.field}, ${f.period}`),
    '',
    'For each give the value, the document it is from and its date, and the link. Write a figure you cannot find as null and say why in "note". Do not estimate.',
    '',
    'Reply with ONE fenced json block and nothing else after it, in this shape:',
    '```json',
    JSON.stringify({ secondSource: { symbol: S(c?.symbol), tool: 'the name of the tool answering', figures: [{ period: figs[0]?.period || 'FY26', field: figs[0]?.field || 'revenue', value: 0, source: 'document', date: 'DD-MM-YYYY', url: 'https://', note: '' }] } }),
    '```',
  ].join('\n');
}
export function isSecondSource(obj) { return !!(obj && typeof obj === 'object' && obj.secondSource && Array.isArray(obj.secondSource.figures)); }
export function readSecondSource(c, obj, { now = new Date() } = {}) {
  const ss = obj.secondSource;
  const rows = arr(ss.figures).map((f) => {
    const p = S(f.period).replace(/E$/i, '');
    const period = normPeriod(p) || S(f.period);
    let ai = null;
    if (f.field === 'consensusEps') {
      /* The research's own consensus EPS, where it gave one by year. */
      const ce = c?.consensus?.eps;
      if (ce && typeof ce === 'object') { const v = ce[S(f.period)] ?? ce[period]; if (isNum(v)) ai = v; }
    } else {
      const r = findRow(c, period);
      if (r) ai = f.field === 'sharesOutstanding' ? (isNum(r.sharesOutstanding) ? r.sharesOutstanding : null) : (isNum(r[f.field]) ? r[f.field] : null);
    }
    const v = isNum(f.value) ? f.value : null;
    const d = diffPct(ai, v);
    return { period: S(f.period), field: S(f.field), name: FIELD_NAME[f.field] || SECOND_NAME[f.field] || S(f.field), ai, second: v,
      diffPct: d, status: v == null ? 'not found' : ai == null ? 'no research figure' : Math.abs(d) <= 2 ? 'agrees' : 'differs',
      source: S(f.source), date: S(f.date), url: S(f.url), note: S(f.note) };
  });
  return { at: now.toISOString(), tool: S(ss.tool), rows,
    agree: rows.filter((r) => r.status === 'agrees').length, differ: rows.filter((r) => r.status === 'differs').length };
}

/* --------------------------------------------------------- sense checks -- */

/* Figures impossible on their face. Each finding names the period and why. */
export function senseChecks(c, { lender = false } = {}) {
  const out = [];
  const { annual, quarterly } = rowsOf(c);
  const ca = JSON.stringify(c?.corporateActions || '').toLowerCase();
  const capitalEvent = /split|bonus|rights|qip|issue|buyback|merger|amalgamation|allot/.test(ca);
  const add = (period, what, why) => out.push({ period: S(period), what, why });
  const rows = annual.concat(quarterly);
  for (const r of rows) {
    if (!r) continue;
    const rev = lender ? (isNum(r.interestIncome) ? r.interestIncome : r.revenue) : r.revenue;
    if (isNum(rev) && rev < 0) add(r.period, 'Revenue below zero', 'Revenue cannot be negative.');
    if (!lender && isNum(r.netProfit) && isNum(rev) && rev > 0 && r.netProfit > rev * 1.0 && !(isNum(r.exceptionalItems) && r.exceptionalItems > 0) && !(isNum(r.otherIncome) && r.netProfit <= rev + r.otherIncome))
      add(r.period, 'Profit above revenue', 'Net profit exceeds revenue with no exceptional gain or other income to explain it.');
    if (!lender && isNum(r.ebitda) && isNum(rev) && rev > 0) {
      const m = (r.ebitda / rev) * 100;
      if (m > 90 || m < -100) add(r.period, 'EBITDA margin ' + Math.round(m) + '%', 'Outside any operating business’s range; check the unit or the line.');
    }
    if (isNum(r.profitBeforeTax) && r.profitBeforeTax > 0 && isNum(r.tax)) {
      const t = (r.tax / r.profitBeforeTax) * 100;
      if (t < -5 || t > 50) add(r.period, 'Tax rate ' + Math.round(t) + '%', 'Effective tax outside 0–50% of profit before tax.');
    }
    if (isNum(r.profitBeforeTax) && isNum(r.tax) && isNum(r.netProfit)) {
      const exp = r.profitBeforeTax - r.tax - (isNum(r.minorityInterest) ? r.minorityInterest : 0);
      const gap = Math.abs(exp - r.netProfit) / Math.max(1, Math.abs(r.netProfit));
      if (gap > 0.1 && Math.abs(exp - r.netProfit) > 1) add(r.period, 'Profit does not tie', 'Profit before tax less tax is ' + r2(exp) + ', net profit is ' + r2(r.netProfit) + '.');
    }
    if (isNum(r.epsDiluted) && isNum(r.netProfit) && isNum(r.sharesOutstanding) && r.sharesOutstanding > 0 && !/^Q/.test(S(r.period))) {
      const e = r.netProfit / r.sharesOutstanding;
      if (Math.abs(e - r.epsDiluted) / Math.max(0.01, Math.abs(r.epsDiluted)) > 0.15)
        add(r.period, 'EPS does not tie', 'Net profit ÷ shares gives ₹' + r2(e) + ' against EPS of ₹' + r2(r.epsDiluted) + ' (unit or share count).');
    }
    if (isNum(r.totalAssets) && isNum(r.shareholdersEquity) && isNum(r.totalLiabilities) && r.totalAssets > 0) {
      const g = Math.abs(r.totalAssets - r.shareholdersEquity - r.totalLiabilities - (isNum(r.minorityInterest) ? r.minorityInterest : 0)) / r.totalAssets;
      if (g > 0.02) add(r.period, 'Balance sheet does not balance', 'Assets differ from equity plus liabilities by ' + r2(g * 100) + '%.');
    }
  }
  const byYear = annual.filter((r) => isNum(r?.sharesOutstanding)).sort((a, b) => S(a.period).localeCompare(S(b.period)));
  for (let i = 1; i < byYear.length; i++) {
    const a = byYear[i - 1].sharesOutstanding, b = byYear[i].sharesOutstanding;
    if (a > 0 && Math.abs(b / a - 1) > 0.1 && !capitalEvent)
      add(byYear[i].period, 'Share count moved ' + Math.round((b / a - 1) * 100) + '%', 'No split, bonus or issue is recorded in the corporate actions.');
  }
  return out;
}

/* ===================== Build 46: published statements as a cross-check =====================
 * The filings job (tools/fetch-filings.mjs) saves Screener.in's and Groww's
 * published statements beside NSE's filing. Those are aggregators: they are
 * set beside the research, never written over it. A figure is:
 *   - agrees:          the research is within CROSS_TOL of every source;
 *   - research differs: the sources agree with each other and the research is
 *                       outside them (the one to look at);
 *   - sources differ:  the sources disagree among themselves (a basis or a
 *                       restatement; the research is not judged on it);
 * Money is in crore in the sources and converted to the research's unit. */
export const CROSS_TOL = 2;
const CROSS_FIELDS = [
  ['revenue', 'Revenue from operations', ['screener:revenue']],
  ['totalIncome', 'Total income', ['groww:totalIncome']],
  ['ebitda', 'EBITDA (operating profit)', ['screener:ebitda']],
  ['profitBeforeTax', 'Profit before tax', ['screener:profitBeforeTax']],
  ['netProfit', 'Net profit', ['screener:netProfit', 'groww:netProfit']],
  ['epsDiluted', 'EPS (₹)', ['screener:epsDiluted']],
  ['shareholdersEquity', 'Shareholders’ equity', ['screener:shareholdersEquity', 'groww:shareholdersEquity']],
  ['totalAssets', 'Total assets', ['screener:totalAssets']],
  ['totalDebt', 'Borrowings', ['screener:totalDebt']],
  ['cashFromOperations', 'Cash from operations', ['screener:cashFromOperations']],
];
export const SOURCE_NAMES = { screener: 'Screener.in', groww: 'Groww', nse: 'NSE filing' };

export function crossSources(payloadOrCompany, file, { index = 0, now = new Date() } = {}) {
  const payload = payloadOrCompany?.companies ? payloadOrCompany : null;
  const c = payload ? payload.companies[index] : payloadOrCompany;
  if (!c || !file || !file.sources) return null;
  const toUnit = 1e7 / (payload ? divisorOf(payload) : 1e7);
  const basis = /standalone/i.test(S(payload?.run?.reporting?.basis) + ' ' + S(c?.financials?.basis)) ? 'standalone' : 'consolidated';
  const src = {};
  /* Build 46: like with like. Screener's page on the research's own basis
     when the job fetched it; otherwise the one it has, named as such. */
  const sc = file.sources.screener;
  if (sc) { const sb = sc.bases && sc.bases[basis] ? sc.bases[basis] : null;
    src.screener = sb ? { rows: arr(sb.annual), basis, url: sb.url } : { rows: arr(sc.annual), basis: sc.basis, url: sc.url }; }
  if (file.sources.groww) {
    const g = file.sources.groww.bases || {};
    const b = g[basis] ? basis : Object.keys(g)[0];
    if (b) src.groww = { rows: arr(g[b]), basis: b, url: file.sources.groww.url };
  }
  const names = Object.keys(src);
  if (!names.length) return null;
  const periods = [...new Set(names.flatMap((k) => src[k].rows.map((r) => r.period)))].filter((p) => findRow(c, p)).sort().reverse().slice(0, 3);
  const rows = [];
  for (const p of periods) {
    const ai = findRow(c, p);
    for (const [field, name, from] of CROSS_FIELDS) {
      const perShare = field === 'epsDiluted';
      let research = ai ? ai[field] : null;
      if (field === 'totalIncome' && ai && isNum(ai.revenue)) research = ai.revenue + (isNum(ai.otherIncome) ? ai.otherIncome : 0);
      if (field === 'epsDiluted' && ai && !isNum(research) && isNum(ai.epsBasic)) research = ai.epsBasic;
      const vals = {};
      for (const f of from) {
        const [k, key] = f.split(':'); const r = src[k] && src[k].rows.find((x) => x.period === p);
        if (r && isNum(r[key])) vals[k] = r2(perShare ? r[key] : r[key] * toUnit);
      }
      const vs = Object.values(vals);
      if (!vs.length) continue;
      const sorted = vs.slice().sort((a, b) => a - b), mid = sorted[Math.floor(sorted.length / 2)];
      const spread = vs.length > 1 ? Math.max(...vs.map((v) => Math.abs(diffPct(v, mid) || 0))) : 0;
      const d = isNum(research) ? diffPct(research, mid) : null;
      const status = !isNum(research) ? 'missing'
        : spread > CROSS_TOL ? 'sources differ'
        : Math.abs(d) <= CROSS_TOL ? 'agrees' : 'research differs';
      rows.push({ period: p, field, name, research: isNum(research) ? research : null, sources: vals, diffPct: d, spread: r2(spread), status });
    }
  }
  const judged = rows.filter((r) => r.status === 'agrees' || r.status === 'research differs');
  return { at: now.toISOString(), fetchedAt: file.updatedAt || null, basis,
    sources: names.map((k) => ({ key: k, name: SOURCE_NAMES[k], basis: src[k].basis, url: src[k].url })),
    rows, compared: judged.length, agree: judged.filter((r) => r.status === 'agrees').length,
    differ: judged.filter((r) => r.status === 'research differs').length,
    sourcesDiffer: rows.filter((r) => r.status === 'sources differ').length, missing: rows.filter((r) => r.status === 'missing').length };
}
