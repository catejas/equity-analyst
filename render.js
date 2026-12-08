/* ============================================================================
   Equity Analyst — document renderer  v3.1
     buildReport(p,lang)    10-page A4 research report
     buildExec(p,lang)       4-page executive summary
     buildScorecard(p,lang)  1-page score card
   Gujarati editions translate everything except the document title header.
   ========================================================================== */
(function (global) {
'use strict';

/* ---------- safe coercion: an AI may hand back an object where a string
     was asked for, which is what produced "[object Object]" on screen ---------- */
function S(v){
  if(v==null) return '';
  if(typeof v === 'string') return v;
  if(typeof v === 'number' || typeof v === 'boolean') return String(v);
  if(Array.isArray(v)) return v.map(S).filter(Boolean).join(', ');
  if(typeof v === 'object'){
    var keys = ['name','company','legal_name','full_name','value','text','title','label','en'];
    for(var i=0;i<keys.length;i++){ if(typeof v[keys[i]] === 'string' && v[keys[i]]) return v[keys[i]]; }
    for(var k in v){ if(typeof v[k] === 'string' && v[k]) return v[k]; }
  }
  return '';
}
/* Any non-Western digits back to Western Arabic, because financial readers
   scan numbers and the figure-parity check needs them in one form. */
var GU_DIGITS = /[\u0AE6-\u0AEF]/g;
function westernDigits(t){
  if(!t || !GU_DIGITS.test(t)) return t;
  return t.replace(GU_DIGITS, function(c){ return String(c.charCodeAt(0) - 0x0AE6); });
}
function e(s){ return westernDigits(S(s)).replace(/[&<>"]/g,function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
function n(v, dp){ if(v==null||v===''||isNaN(v)) return '—';
  return Number(v).toLocaleString('en-IN',{minimumFractionDigits:dp||0,maximumFractionDigits:dp||0}); }
function cr(v){ return v==null||isNaN(v) ? '—' : '₹'+n(v, Math.abs(v)<100?2:0)+' Crs'; }
/* Money, written the way an Indian CA writes it: the rupee symbol in front of
   the amount, and the scale after it — Crs for crore, Lacs for lakh. A bare
   1,28,206 on a page is a number a reader has to guess the size of; ₹1,28,206
   Crs is a figure they can check against a filing. The unit comes from the
   run's own reporting block, so a payload stated in lakh is printed in lakh.

   `unit` is the resolved unit word ('crore', 'lakh', '' for absolutes). */
var UNIT_SHORT = { crore: 'Crs', lakh: 'Lacs', million: 'Mn', billion: 'Bn',
                   thousand: 'K' };
function unitShort(unit){
  var u = String(unit == null ? '' : unit).toLowerCase();
  return UNIT_SHORT[u] || '';
}
/* One money figure, with its symbol and its scale. */
function money(v, reporting, dp){
  if(v == null || v === '' || isNaN(v)) return '&mdash;';
  var r = reporting || {};
  var sym = (String(r.currency || 'INR').toUpperCase() === 'INR') ? '₹'
    : (S(r.currency) ? S(r.currency) + ' ' : '');
  var suffix = unitShort(r.unit);
  return sym + n(v, dp == null ? 0 : dp) + (suffix ? ' ' + suffix : '');
}
/* An amount whose unit the research stated in words — "INR crore",
   "INR crore (FY27 BE subvention outlay)", "Rs lakh". Printed the house way,
   ₹2,13,61,435 Crs, with any qualifier kept after it. Before build 24 these
   went out as "2,13,61,435 INR crore" in the TAM, programme and market-total
   lines, because money() only knew the run's reporting block. A unit that is
   not rupees in crore or lakh is printed as stated. */
/* The research tool's own notes, printed for a reader. They talk about the
   JSON they filled in ("SAM ... is null"), and "null" means nothing to the
   person holding the report: it is a figure the research did not establish. */
function notesText(t){
  return S(t).replace(/\bnull\b/g, 'not established');
}
function amountIn(v, unit, dp){
  var u = S(unit);
  var m = /^\s*(?:INR|Rs\.?|₹)\s*(crores?|cr|lakhs?|lacs?)\b\s*(.*)$/i.exec(u);
  if(!m) return n(v, dp == null ? 0 : dp) + (u ? ' ' + e(u) : '');
  var word = /^l/i.test(m[1]) ? 'Lacs' : 'Crs';
  return '₹' + n(v, dp == null ? 0 : dp) + ' ' + word + (m[2] ? ' ' + e(m[2]) : '');
}
function pct(v,dp){ return v==null||isNaN(v) ? '—' : Number(v).toFixed(dp==null?1:dp)+'%'; }
function arr(a){ return Array.isArray(a) ? a : []; }
/* Kept as a shim: with one language there is no alternate tree to look in,
   so the fallback the caller already computed is the answer. */
function pick(p, lang, path, fallback){ return fallback; }
/* Any label the payload supplies can be translated through gu.labels, so the
   Gujarati edition is complete rather than half-English. */

/* ---------------------------------------------------------------------------
   Fixed vocabulary, translated by the app itself.

   These words come from the APP, not from the payload — score bands, severity
   pills, evidence standards, recommendation verdicts, trend and assessment
   words. Asking the model to translate them through gu.labels was unreliable,
   and a miss left English scattered through a Gujarati document. The app owns
   them now, so they are right every time regardless of what the model sends.
   -------------------------------------------------------------------------- */
/* The Gujarati edition was removed. Four helpers from that layer are called
   throughout the builders, so they survive as identities rather than being
   chased out of every call site: EN() marked a run to be held back from
   translation, A() looked up an app-owned word, and tr() looked up a
   model-supplied one. With one language there is nothing to hold back and
   nothing to look up. */
function EN(t){ return t; }
function stripEnMarks(t){ return String(t); }
function A(lang, t){ return S(t); }
function tr(p, lang, v){ return S(v); }

function toneClass(t){ return t==='good'?'tn-good':t==='bad'?'tn-bad':t==='warn'?'tn-warn':''; }
/* Severity is a risk word, so it reads on the risk scale of the five-step
   ladder like every other judgement in the documents. */
function sevClass(v){ return ragClass(v, 'risk'); }
function bandOf(v){ v=Number(v)||0;
  return v>=85?'Exceptional':v>=75?'Strong':v>=65?'Attractive':v>=55?'Selective':v>=45?'Weak':'Avoid'; }
/* A pie beside its description rather than stacked above it. Used for the
   objects of the issue and for the issue-structure split, both of which read as
   a proportion first and a commentary second. */
var PIE_COLS = ['#1E4E8C','#0E7C66','#E08A1E','#7A5AA8','#2E9BC9','#C0552F','#5C8A2E','#B03060'];
function pieAside(slices, right, opts){
  opts = opts || {};
  var live = slices.filter(function(s){ return Number(s.value) > 0; });
  if(!live.length) return right || '';
  var tot = live.reduce(function(a,s){ return a + Number(s.value); }, 0) || 1;
  var data = live.map(function(s, i){
    return { value:Number(s.value), colour:s.colour || PIE_COLS[i % PIE_COLS.length] }; });
  var legend = '<div class="pie-lg">' + live.map(function(s, i){
      return '<div><i style="background:'+(s.colour || PIE_COLS[i % PIE_COLS.length])+'"></i>'
        + '<b>'+e(s.label)+'</b> <span class="en">'+pct(Number(s.value)/tot*100, 1)+'</span></div>'; }).join('')
    + '</div>';
  return '<div class="pie-row">'
    + '<div class="pie-l">' + chartDonut(data, { size:opts.size||96, hole:opts.hole,
        centre:opts.centre||'', centreSub:opts.centreSub||'' }) + legend + '</div>'
    + '<div class="pie-r">' + (right||'') + '</div></div>';
}
function bandColour(v){ v=Number(v)||0;
  return v>=75?'var(--good)':v>=65?'var(--teal)':v>=55?'var(--warn)':v>=45?'var(--amber)':'var(--bad)'; }

function ragClass(v, scale){ var r = rag5(v, scale); return 'rag'+(r+1); }

/* ---- the five-step scale ----
   Everything judged in these documents lands on the same ladder: 1 is the weak
   end, 5 the strong end. Percentages band at 35 / 50 / 65 / 80; words map by
   meaning, and the meaning depends on the column — HIGH is bad for a risk and
   good for a margin, so the caller names the scale. */
var PAL5     = ['var(--s5-1)','var(--s5-2)','var(--s5-3)','var(--s5-4)','var(--s5-5)'];
var PAL5_HEX = ['#C0392B','#E2703A','#D69A0E','#149C8B','#1F6FB2'];

function step5(pcv){ pcv = Number(pcv)||0;
  return pcv>=80 ? 4 : pcv>=65 ? 3 : pcv>=50 ? 2 : pcv>=35 ? 1 : 0; }
function ragBar(pcv){ return PAL5[step5(pcv)]; }
function ragBarHex(pcv){ return PAL5_HEX[step5(pcv)]; }

var W5 = {
  risk: [
    /^(critical)$/i,
    /^(high|serious|severe)$/i,
    /^(medium|moderate|low-med|watch|partial|partly)$/i,
    /^(low|minor)$/i,
    /^(none|nil|clean|clear)$/i
  ],
  quality: [
    /^(weak|poor|none|very low)$/i,
    /^(below average|low|limited)$/i,
    /^(average|moderate|medium|partial|partly|fair|stable|neutral)$/i,
    /^(above average|good|real|healthy|adequate|improving)$/i,
    /^(strong|exceptional|high|very strong|excellent)$/i
  ],
  status: [
    /^(unverified|not verified|adverse|resolved against|does not tie|red flag)$/i,
    /^(allegation|disputed|under appeal|pending|unquantified|estimated)$/i,
    /^(partially verified|reported|partial|partly|derived|could not test|settled|watch)$/i,
    /^(disclosed|clear|clean|no adverse)$/i,
    /* A completed search that turned up nothing is a finished check, not an
       unfinished one, and is coloured as such. */
    /^(verified|official|ties|resolved in favour|verified\s*[—-]\s*no reportable findings|no reportable findings)$/i
  ]
};
/* Words that carry a plain direction whichever column they sit in. */
var W5_ANY = [
  /^(avoid|very expensive|deteriorating|dependent on external capital|weak|critical|red flag|does not tie|unverified)$/i,
  /^(expensive|serious|high|below average|stretched|negative)$/i,
  /^(selective|fair|neutral|stable|moderate|average|medium|watch|partly|partial|could not test|reported|derived|estimated|partially self-funding)$/i,
  /^(attractive|good|positive|healthy|improving|low|adequate|above average|real|disclosed)$/i,
  /^(exceptional|strong|verified|official|ties|clean|clear|none|self-funding|undervalued|deeply undervalued|resolved in favour)$/i
];
function rag5(v, scale){
  var t = S(v).trim();
  if(!t) return 2;
  var table = W5[scale];
  var i;
  if(table){ for(i=0;i<5;i++) if(table[i].test(t)) return i; }
  for(i=0;i<5;i++) if(W5_ANY[i].test(t)) return i;
  return 2;
}
function rag(v, scale){
  var t = S(v).trim();
  if(!t) return '';
  var i = rag5(t, scale);
  return i<=1 ? 'bad' : i===2 ? 'warn' : 'good';
}
function ragHex(v, scale){ return PAL5[rag5(v, scale)]; }
/* A coloured pill, used wherever a judgement word appears in a table cell. */
function ragPill(v, lang, scale){
  var t = S(v); if(!t) return '';
  return '<span class="pill '+ragClass(t, scale)+'">'+e(A(lang, t))+'</span>';
}

/* ---------- every label the renderer emits, in both languages ---------- */
/* Every label the documents print. One language.
   A string, or an array of strings where a block of copy is wanted. */
var T = {
  verdict_h: 'Final recommendation',
  ipo_quality: 'IPO Quality',
  long_term: 'Long Term',
  listing_gain: 'Listing Gain',
  allocation: 'Allocation',
  of_portfolio: 'of portfolio',
  thesis: 'Investment thesis',
  snapshot: 'IPO snapshot',
  parameter: 'Parameter',
  detail: 'Detail',
  issue_period: 'Issue period',
  price_band: 'Price band / issue price',
  issue_size: 'Issue size',
  subscription: 'Subscription',
  gmp: 'Grey market premium',
  market_cap: 'Market capitalisation',
  promoter_hold: 'Promoter holding',
  listing: 'Listing',
  allotment: 'Allotment',
  key_dates: 'Key dates',
  key_dates_lot: 'Key dates and application size',
  prov_stamp: 'Sources',
  prov_filings: 'exchange filings',
  prov_aggr: 'aggregators',
  prov_media: 'media',
  prov_est: 'own estimate',
  prov_rhp_yes: 'RHP read',
  prov_rhp_no: 'RHP not read',
  prov_key: 'Source key',
  prov_table: 'Data provenance',
  prov_block: 'Data block',
  prov_source: 'Source',
  prov_kind: 'Kind',
  c_sources: 'Sources and confidence',
  mkt_size: 'Market size',
  mkt_growth: 'Market growth',
  mkt_share: 'Issuer share',
  mkt_study: 'Study',
  lockin_cal: 'Lock-in expiry',
  lockin_30: '50% at 30 days',
  lockin_90: 'balance at 90 days',
  base_rate: 'Recent comparable issues',
  br_sub: 'Subscription',
  br_gmp: 'GMP at close',
  br_listed: 'Listed at',
  gmp_drift: 'Premium since first quoted',
  fv_range: 'Fair value range',
  fv_method: 'Method',
  cat_dated: 'What happens next',
  movers_up: 'What carried the score',
  movers_dn: 'What held it back',
  company_h: 'Company',
  moved_score: 'What moved the score',
  ir_movers: 'What moved the score',
  opens: 'Opens',
  closes: 'Closes',
  fresh_vs_ofs: 'Fresh issue vs offer for sale',
  app_lot: 'Application Lot Size',
  min_app: 'Minimum application',
  application: 'Application',
  lots: 'Lots',
  shares: 'Shares',
  amount: 'Amount',
  cls_: 'Class',
  a_min: 'min',
  a_max: 'max',
  expected: 'expected',
  face_value: 'Face value',
  post_issue: 'post issue',
  issue_at: 'issue at',
  fresh: 'fresh',
  unofficial: 'unofficial',
  exchanges: 'Exchanges',
  ir_products: 'Products and services',
  ir_sectors: 'Revenue by sector',
  irg_recommendation: 'Final Recommendation',
  irg_ipo: 'The IPO',
  irg_valuation: 'Valuation',
  irg_company: 'Company and Business',
  irg_financials: 'Financials',
  irg_promoters: 'Promoters and Governance',
  irg_risks: 'Thesis Drivers and Risks',
  ir_litigation: 'Litigation and disputed demands',
  lit_searched: 'Registers searched',
  peer_fy: 'All columns for',
  peer_src: 'Source',
  lit_register: 'Register',
  lit_query: 'Searched for',
  lit_result: 'Result',
  lit_none_run: 'No register search was recorded for this company. The matters below are what the prospectus and the aggregators disclosed; they are not the result of a court register search, and an empty list is not evidence that none exists.',
  lit_gaps: 'Not searched',
  ir_credit: 'Credit profile and bank facilities',
  ir_group: 'Group structure',
  ir_issue_kpi: 'Issue structure and governance signals',
  ir_concentration: 'Concentration risk',
  ir_cashflow: 'Cash flow analysis',
  forum: 'Forum',
  against: 'Against',
  matter: 'Matter',
  disputed_total: 'Total disputed',
  pct_net_worth: 'Of net worth',
  pct_pat: 'Of PAT',
  rating_lbl: 'Rating',
  outlook_lbl: 'Outlook',
  facility: 'Facility',
  limit_lbl: 'Limit',
  wc_intensity: 'Working capital intensity',
  upgrade_trig: 'Upgrade trigger',
  downgrade_trig: 'Downgrade trigger',
  entity: 'Entity',
  stake: 'Stake',
  basis_lbl: 'Basis',
  activity: 'Activity',
  cashout: 'Promoter cash-out',
  fresh_of_mcap: 'Fresh issue of market cap',
  cost_of_acq: 'Promoter cost of acquisition',
  drhp_delta: 'DRHP to RHP change',
  input_lbl: 'Input',
  of_purchases: 'Of purchases',
  end_market: 'End market',
  of_revenue: 'Of revenue',
  earnings_yield: 'Earnings yield',
  gsec_10y: '10-year G-sec',
  peg_reported: 'PEG on reported growth',
  peg_organic: 'PEG on organic growth',
  reconciliation: 'Reconciliation checks',
  check_lbl: 'Check',
  result_lbl: 'Result',
  cfo_pat: 'Cash conversion (CFO / PAT)',
  divergence: 'Profit versus cash',
  funding_verdict: 'Funding verdict',
  trigger_lbl: 'Trigger',
  top10_customers: 'Top 10 customers as a share of revenue',
  region_lbl: 'Region',
  debt_repay: 'Debt repayment',
  accrual_ratio: 'Accrual ratio',
  capex_intensity: 'Capex intensity',
  wc_absorption: 'Working capital absorption',
  trend: 'Trend',
  ir_inflow: 'Where the money comes from',
  ir_outflow: 'Where the money goes',
  does_not_tie: 'These do not tie.',
  inflow_gap: 'The parts differ from the stated issue size by',
  to_sellers: 'Paid to selling shareholders',
  issue_expenses: 'Issue expenses and unallocated',
  balance_of_fresh: 'Balance of the fresh issue not assigned to a stated object',
  ofs_note: 'Leaves the transaction; does not reach the company',
  ties_to_issue: 'Ties to the issue size',
  pg_verdict: 'Verdict',
  pg_scorecard: 'Scorecard',
  pg_the_ipo: 'The IPO',
  pg_company: 'The Company',
  pg_industry: 'Industry & Moat',
  pg_numbers: 'The Numbers',
  pg_cash: 'Cash & Balance Sheet',
  pg_promoters: 'Promoters & Governance',
  pg_valuation: 'Valuation',
  pg_risk: 'The Risk',
  pg_decision: 'The Decision',
  pg_signals: 'Key Signals',
  pg_financials: 'Financials',
  doc_report: 'IPO Company Research Report',
  doc_inst: 'Sector Research Report',
  doc_exec: 'Executive Summary',
  doc_score: 'Score Card',
  net_worth: 'Net worth',
  total_borrowings: 'Total borrowings',
  as_at: 'as at',
  objects_split: 'Objects',
  mechanism: 'How it plays out',
  priority: 'Priority',
  scenario: 'Scenario',
  probability: 'Probability',
  warning_sign: 'Warning sign',
  ir_opmetrics: 'Operating metrics — CAC, cash conversion and customer concentration',
  ir_bsheet: 'Balance sheet — assets, borrowings and working capital',
  product: 'Product / service',
  what_it_is: 'What it is',
  customers: 'Customers',
  rev_share: 'Revenue share',
  margin_profile: 'Margin profile',
  assets_h: 'Assets',
  borrowings_h: 'Borrowings',
  debt_profile: 'Debt profile',
  cost_of_debt: 'Cost of debt',
  interest_cover: 'Interest cover',
  repaid_from_ipo: 'Repaid from IPO',
  value_lbl: 'Value',
  basis_tag: 'Basis',
  unoff_unver: 'Unofficial - Unverified',
  score_100: 'The 100-point score',
  how_to_read: 'How to read this',
  how_to_read_b: 'Market signals are capped at 5 of 100 on purpose, so grey market premium and subscription can never outweigh business quality, financial quality, valuation and governance. Bands: 85+ exceptional, 75-84 strong, 65-74 attractive, 55-64 selective, 45-54 weak, below 45 avoid.',
  listing_assess: 'Listing-gain assessment',
  component: 'Component',
  max: 'Max',
  score: 'Score',
  basis: 'Basis',
  lg_score: 'Listing-gain score',
  issue_struct: 'Issue structure',
  fresh_issue: 'Fresh issue',
  ofs: 'Offer for sale',
  total: 'Total',
  lot: 'lot',
  shares_min: 'shares, min',
  money_goes: 'Where the money goes',
  use_proceeds: 'Use of fresh proceeds',
  rs_crore: '₹ crore',
  assessment: 'Assessment',
  who_selling: 'Who is selling',
  seller: 'Selling shareholder',
  type: 'Type',
  anchors: 'Anchor investors',
  anchor: 'Anchor',
  not_disclosed: 'not disclosed',
  anchor_total: 'Total anchor book',
  lockin: 'lock-in',
  anchor_caveat: 'Anchor participation is a confidence signal, not proof of investment quality.',
  what_does: 'What the business actually does',
  how_earns: 'How it earns',
  why_stay: 'Why customers stay',
  rev_mix: 'Revenue mix',
  sector: 'Sector',
  share_pc: 'Share',
  growth: 'Growth',
  note: 'Note',
  op_metrics: 'Operating metrics',
  industry: 'Industry',
  classification: 'Classification',
  pricing_power: 'Pricing power',
  moat_rating: 'Moat rating',
  drivers: 'Demand drivers',
  comp_adv: 'Competitive advantage',
  source_adv: 'Source of advantage',
  verdict: 'Verdict',
  evidence: 'Evidence',
  three_yr: 'Three-year financials',
  key_ratios: 'Key ratios',
  profit_cash: 'Does profit turn into cash?',
  earn_quality: 'Earnings quality',
  cfo_marker: 'White marker is 1.0x — profit fully converting into cash.',
  bal_sheet: 'Balance sheet',
  rating: 'Rating',
  item: 'Item',
  position: 'Position',
  valuation_at: 'Valuation at the issue price',
  multiple: 'Multiple',
  value: 'Value',
  denom: 'Denominator and method',
  peers: 'Peer comparison',
  scenarios: 'Three-year scenarios',
  to_: 'to',
  case_: 'Case',
  val_share: 'Value / share',
  vs_issue: 'vs issue',
  vs_listing: 'vs listing',
  key_assum: 'Key assumption',
  scen_caveat: 'Scenario values are illustrative assumptions, not forecasts.',
  promoters: 'Promoters',
  no_promoter: 'No identifiable promoter',
  no_promoter_b: 'The company declares no promoter and no promoter group. There is no lock-in, no controlling shareholder to hold accountable, and no single party bearing reputational cost for a governance failure.',
  holding_pre: 'Promoter holding',
  before_issue: 'before the issue',
  after_: 'after',
  name_: 'Name',
  role_: 'Role',
  background: 'Background',
  bg_checks: 'Background checks',
  check_: 'Check',
  finding: 'Finding',
  standard: 'Standard',
  governance: 'Corporate governance',
  flag_: 'Flag',
  str_weak: 'SWOT Analysis',
  strengths: 'Strengths',
  weaknesses: 'Weaknesses',
  opportunities: 'Opportunities',
  threats: 'Threats',
  red_flags: 'Red flags',
  red_flag: 'Red flag',
  severity: 'Severity',
  monitoring: 'Quarterly monitoring',
  metric: 'Metric',
  current: 'Current',
  desired: 'Desired trend',
  warning: 'Warning level',
  alloc_levels: 'Allocation and price levels',
  action: 'Action',
  price: 'Price',
  rationale: 'Rationale',
  sugg_alloc: 'Suggested allocation',
  watch_one: 'The one number to watch',
  sources: 'Sources',
  primary: 'Primary sources',
  secondary: 'Secondary sources',
  missing: 'Not reliably available from the sources reviewed',
  recommendation: 'Recommendation',
  ipo_basics: 'IPO at a glance',
  objective: 'Objective of the issue',
  swot: 'SWOT summary',
  scorecard: 'Score Card',
  block: 'Block',
  ipo_snapshot: 'IPO snapshot',
  revenue_lbl: 'Revenue (₹ cr)',
  pat_lbl: 'Profit after tax (₹ cr)',
  pe_compare: 'P/E against peers',
  score_shape: 'Where the score comes from',
  what_it_does: 'Business overview',
  as_of: 'As of',
  case: 'Case',
  catalyst: 'Catalyst',
  check: 'Check',
  company: 'Company',
  decision: 'Decision',
  direction: 'Direction',
  driver: 'Driver',
  fair_value: 'Fair value',
  flag: 'Flag',
  frequency: 'Frequency',
  implied_growth: 'Implied growth',
  margin: 'Margin',
  mcap: 'Market capitalisation',
  mode: 'Failure mode',
  name: 'Name',
  object: 'Object of the issue',
  peer_median: 'Peer median',
  point: 'Point',
  ratio: 'Ratio',
  result: 'Result',
  role: 'Role',
  threshold: 'Threshold',
  timing: 'Timing',
  trigger: 'Trigger',
  upside: 'Upside',
  dp_unit: 'Unit economics',
  dp_wc: 'Working capital cycle',
  dp_quarterly: 'Quarterly trend',
  dp_capalloc: 'Capital allocation history',
  dp_rpt: 'Related-party exposure',
  dp_contingent: 'Contingent liabilities',
  dp_regulatory: 'Regulatory landscape',
  dp_competition: 'Competitive positioning',
  dp_rdcf: 'Reverse DCF — what the price assumes',
  dp_sensitivity: 'Sensitivity grid',
  dp_mgmt: 'Management quality',
  dp_cases: 'The bull and bear cases in full',
  dp_bull: 'Bull case',
  dp_bear: 'Bear case',
  dp_change_mind: 'What would change our mind',
  dp_questions: 'Questions for management',
  dp_implied_margin: 'Implied margin',
  dp_horizon: 'Horizon (years)',
  unit: 'Unit',
  year: 'Year',
  outcome: 'Outcome',
  party: 'Party',
  nature: 'Nature',
  concern: 'Concern',
  status: 'Status',
  impact: 'Impact',
  promoter_holding: 'Promoter holding, pre to post',
  ir_shareholding_x: 'x',
  ir_title: 'Sector Research Report',
  ir_industry: 'Industry analysis',
  ir_moat: 'Competitive advantage',
  ir_pl: 'Three-year financial analysis',
  ir_fq: 'Financial quality',
  ir_cash: 'Cash flow and quality of earnings',
  ir_bs: 'Balance sheet analysis',
  ir_promoters: 'Promoter background and due diligence',
  ir_gov: 'Corporate governance',
  ir_anchors: 'Anchor investors',
  ir_objects: 'IPO objectives — where the money goes',
  ir_val: 'Valuation — the decisive section',
  ir_peers: 'Peer comparison',
  ir_gmp: 'Grey market premium analysis',
  ir_scen: 'Bull / base / bear scenarios',
  ir_lg: 'Listing-gain assessment',
  ir_lt: 'Long-term investment assessment',
  ir_alloc: 'Allocation view',
  ir_catalysts: 'Key catalysts',
  ir_fail: 'How this thesis fails',
  ir_monitor: 'Quarterly monitoring checklist',
  ir_score: 'The 100-point score',
  ir_verdict: 'Final investment verdict',
  ir_sources: 'Source audit, conflicts and limitations',
  ir_metrics: 'Operating metrics',
  ir_shareholding: 'Shareholding and selling shareholders',
  ir_conflict: 'Where sources disagree',
  ir_missing: 'What could not be verified',
  ir_contents: 'Contents',
  ir_none: 'Not disclosed in the sources reviewed',
  line_item: 'Line item',
  india: 'India',
  score_card: 'Score Card',
  total_score: 'Total Score By Section',
  section: 'Section',
  band: 'Share Of Maximum',
  fundamentals: 'Fundamentals',
  market_signals: 'Market signals',
  disclaimer: 'Independent research. Not investment advice, not a personal recommendation, and not an offer or solicitation. Figures are labelled Official, Derived or Estimated. Equity investment carries the risk of permanent capital loss.',
  research_only: 'Research only, not investment advice',
  footnote: 'This report is generated by an AI research tool developed by CA Tejas Desai, who is not registered with SEBI as an Investment Adviser or a Research Analyst. It is prepared solely for academic study and private circulation. It is not investment advice, a recommendation, or an offer or solicitation to buy or sell any security; ratings and target prices are the tool\u2019s calculations on stated assumptions. Figures may contain errors; verify every figure against the annual report and exchange filings before relying on them.',
};;
/* One language: the second argument is the key. The lang parameter is kept
   so the hundreds of existing call sites need not all change at once. */
function L(lang, k){ var r = T[k]; return r == null ? k : (Array.isArray(r) ? r[0] : r); }

/* ---------- shared stylesheet ---------- */
var CSS = (window.EQCharts && window.EQCharts.CSS ? window.EQCharts.CSS : '') + `
.focus2{display:grid;grid-template-columns:1fr 1fr;gap:3mm 4mm;}
.focus2 .fig{margin:0;}

/* The sheet is the page box, not A4.
 *
 * Tejas: "Footer Note is placed at very high. Place it to the bottom properly."
 * He was reading a file printed on A4 — 297mm — while the page box is 263mm,
 * so thirty-four millimetres of white sat under the disclaimer on every sheet
 * and the footer floated a third of the way up from the bottom edge. The box
 * is short on purpose (see --pageh below); the mistake was leaving the SHEET
 * at A4 anyway. Declaring the sheet at the box's own size puts the footer back
 * where it belongs, on the bottom edge. Four millimetres of slack remain so a
 * browser that insets the printable area a little still does not fragment. */
@page{ size:210mm 267mm; margin:0; }
*{box-sizing:border-box;margin:0;padding:0;}
:root{
  /* A4 is 297mm. 263mm leaves 34mm of slack — enough for a browser adding its
     own margins of up to 17mm top and bottom. Safari's default is 12.7mm. */
  --pageh:263mm;
  --navy:#0F2C52; --navy2:#1B4370; --teal:#00736C; --teal2:#E6F1F0;
  --ink:#12161C; --ink2:#3D4653; --ink3:#6B7480; --ink4:#9AA2AD;
  --rule:#DEDAD2; --rule2:#EDEAE4; --paper:#FFFFFF; --panel:#F7F5F1; --panel2:#FBFAF7;
  /* One five-step scale, worst to best, used for every judgement in every
     document: score bars, severity, priority, probability, impact, verdicts,
     statuses, assessments and the sensitivity grid. Warm for the weak end,
     cool for the strong end — chosen because red-versus-green alone is not
     legible to a colour-blind reader, and every band here also carries a word. */
  --s5-1:#C0392B; --s5-2:#E2703A; --s5-3:#D69A0E; --s5-4:#149C8B; --s5-5:#1F6FB2;
  --good:#149C8B; --warn:#D69A0E; --amber:#D69A0E; --bad:#C0392B; --crit:#8E2A20;
  --sans:"Helvetica Neue",Helvetica,Arial,sans-serif;
  /* One body size for every data block in every section, set to the size
     the verdict box uses. Sections used to each carry their own size. */
  --body:9.5pt; --bodyline:1.45;
}
html,body{ background:#E9E7E1; }
body{ font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; color:var(--ink);
      font-size:9.0pt; line-height:1.42; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
body.gu{ font-family:"Noto Sans Gujarati","Shruti","Gujarati Sangam MN",Helvetica,Arial,sans-serif;
         font-size:7.9pt; line-height:1.7; }
body.gu .en{ font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; line-height:1.4; }
/* THE PAGE BOX IS DELIBERATELY SHORTER THAN THE SHEET.

   It used to be exactly 297mm — the full height of A4 — which is correct only
   when the browser honours a page margin of zero. Safari does not when its
   "print headers and footers" setting is on: it insets the page box to make
   room for the URL and page number, and a 297mm block no longer fits in it.
   A block that does not fit does not clip, it FRAGMENTS — so every page split
   in two and a 24-page report printed as 48, each even sheet carrying nothing
   but the tail of the footer. Measured: two millimetres of page margin is
   enough to double the whole document.

   So the box is sized to survive a browser's default margins (about 12.7mm top
   and bottom) rather than assuming they will be zero. The cost is a band of
   white at the foot of a cleanly printed page; the alternative is a document
   that doubles in length on the device it is actually read on. */
.page{ width:210mm; height:var(--pageh); background:var(--paper); position:relative; overflow:hidden;
       page-break-after:always; break-after:page; display:flex; flex-direction:column; margin:0 auto 8mm; }
.page:last-child{ page-break-after:auto; margin-bottom:0; }
@media print{ html,body{background:#fff;} .page{ margin:0; } }
.body{ flex:1; display:flex; flex-direction:column; padding:0 15mm; overflow:hidden; }
.rh{ display:flex; justify-content:space-between; align-items:center;
     padding:7mm 15mm 3.5mm; border-bottom:.6pt solid var(--rule); }
.rh .l{ font-size:7.9pt; font-weight:700; letter-spacing:.13em; text-transform:uppercase; color:var(--navy); }
.rh .r{ font-size:7.9pt; color:var(--ink3); letter-spacing:.05em; }
.ch{ margin:3mm 0 2mm; }
.ch svg{ display:block; max-width:100%; }
.chbars{ margin:2.5mm 0; }
.chbar{ display:flex; align-items:center; gap:3mm; margin:1.8mm 0; font-size:7.9pt; }
.chbar .cl{ flex:0 0 34mm; color:var(--ink2); }
.chbar .ct{ flex:1; height:4.2mm; background:#EEF1F5; border-radius:2mm; overflow:hidden; }
.chbar .ct i{ display:block; height:100%; border-radius:0 2mm 2mm 0; }
.chbar .cv{ flex:0 0 16mm; text-align:right; font-weight:700; }
.chbar.me .cl{ font-weight:800; color:var(--ink); }
.chheat{ width:100%; border-collapse:collapse; margin:2.5mm 0; font-size:7.9pt; }
.chheat th{ padding:1.8mm 2mm; text-align:left; color:var(--ink3); font-weight:700; }
.chheat td{ padding:2.2mm 2mm; text-align:center; font-weight:700; }
.chleg{ display:flex; flex-wrap:wrap; gap:4mm; margin-top:1.5mm; font-size:7.9pt; color:var(--ink2); }
.chleg i{ display:inline-block; width:3mm; height:3mm; border-radius:1mm; margin-right:1.5mm; vertical-align:-0.3mm; }
.sc2col{ column-count:2; column-gap:7mm; margin-top:1mm; }
.sc2blk{ break-inside:avoid; -webkit-column-break-inside:avoid; margin-bottom:3mm; }
.sc2hd{ display:flex; justify-content:space-between; align-items:baseline; font-size:8.1pt;
        font-weight:800; color:var(--navy); text-transform:uppercase; letter-spacing:.05em;
        border-bottom:.7pt solid var(--navy); padding-bottom:.8mm; margin-bottom:1mm; }
.sc2row{ display:flex; align-items:center; gap:2mm; padding:.7mm 0; font-size:9.5pt; }
.sc2row .l{ flex:1; color:var(--ink2); line-height:1.25; }
.sc2row .t{ flex:0 0 14mm; height:2mm; background:#EEF1F5; border-radius:1mm; overflow:hidden; }
.sc2row .t i{ display:block; height:100%; border-radius:0 1mm 1mm 0; }
.sc2row .v{ flex:0 0 11mm; text-align:right; font-weight:700; }
.sc2row .v em{ font-style:normal; color:var(--ink4); font-weight:500; font-size:8.2pt; }
.rfw{ border-top:.6pt solid var(--rule); }
/* The notice, in full, on every page — which is what it is for.
   
   It had been four justified lines at 6.6pt, about 12mm of every sheet. I cut
   it to a one-line summary and moved the full text to the end, and Tejas was
   right to send it back: a research document that circulates page by page
   needs its disclaimer on the page, not twenty-three pages later. The answer
   was never to shorten the text, it was to set it small. At 4.9pt over two
   justified lines the whole notice costs about 4mm — a third of what it did —
   and every page carries it. */
.rfn{ padding:1.1mm 15mm 0; font-size:6.3pt; line-height:1.28; color:var(--ink4);
      text-align:justify; }
body.gu .rfn{ font-size:6.1pt; }
.rfw .rf{ border-top:0; padding-top:.6mm; }
.rf{ display:flex; justify-content:space-between; align-items:center;
     padding:.9mm 15mm 1.8mm; border-top:.6pt solid var(--rule); font-size:7.9pt; color:var(--ink4); }
.rf b{ color:var(--ink2); font-weight:700; }
h1{ font-size:15.7pt; line-height:1.1; letter-spacing:-.025em; font-weight:700; }
.sec{ display:flex; align-items:baseline; gap:3mm; margin:5mm 0 2.5mm; }
.sec .no{ font-size:7.9pt; font-weight:800; color:var(--teal); letter-spacing:.1em; }
.sec .ti{ font-size:9.2pt; font-weight:700; letter-spacing:-.01em; color:var(--navy); }
.sec .ln{ flex:1; height:.6pt; background:var(--rule); }
.lead{ font-size:9.5pt; line-height:1.55; color:var(--ink2); }
body.gu .lead{ line-height:1.75; }
.mut{ font-size:7.9pt; color:var(--ink3); line-height:1.4; }
body.gu .mut{ line-height:1.65; }
.eyebrow{ font-size:8.4pt; font-weight:800; letter-spacing:.19em; text-transform:uppercase; color:var(--teal); }
body.gu .eyebrow{ letter-spacing:.06em; }
/* Contents. A rule under the heading, the section number in gold, leader dots,
   the page number right-aligned. Without these the rows rendered as bare blue
   links with the number running straight into the next title. */
.ir-toc{ margin:0; }
.toc-h{ font-size:11.5pt; font-weight:700; color:var(--navy); margin:0 0 1.5mm; letter-spacing:.01em; }
.toc-sub{ font-size:7.9pt; color:var(--ink3); margin:0 0 5mm; padding-bottom:2.5mm; border-bottom:1pt solid var(--navy); }
.toc-row{ display:flex; align-items:baseline; gap:2.5mm; padding:2.4mm 0; border-bottom:.4pt solid var(--rule); text-decoration:none; color:var(--ink); }
.toc-n{ font-size:7.9pt; font-weight:700; color:var(--ink4); min-width:8mm; font-variant-numeric:tabular-nums; }
.toc-t{ font-size:7.9pt; }
.toc-d{ flex:1; border-bottom:.4pt dotted var(--rule); transform:translateY(-1mm); }
.toc-p{ font-size:7.9pt; font-weight:600; color:var(--ink2); font-variant-numeric:tabular-nums; min-width:8mm; text-align:right; }
.srctab th:nth-child(1),.srctab td:nth-child(1){ width:auto; }
.srctab th:nth-child(2),.srctab td:nth-child(2){ width:32mm; }
.srctab th:nth-child(3),.srctab td:nth-child(3){ width:12mm; text-align:right; }
.srctab th:nth-child(4),.srctab td:nth-child(4){ width:22mm; }
.srctab th:nth-child(5),.srctab td:nth-child(5){ width:24mm; }
table{ width:100%; border-collapse:collapse; font-size:9.5pt; }
th{ text-align:left; font-size:7.9pt; font-weight:800; letter-spacing:.09em; text-transform:uppercase;
    color:var(--ink3); padding:2mm; border-bottom:.9pt solid var(--navy); white-space:nowrap; }
body.gu th{ font-size:7.9pt; letter-spacing:.02em; }
/* A heading that may run to two lines, and a table whose columns are declared
   rather than inferred. A heading is nowrap by default because a wrapped
   heading usually reads as a mistake; in a wide table it is the opposite —
   "Growth, forecast" on one line held its column open and squeezed the column
   that carried the sentences. These two classes are set by tbl() when the
   caller passes headWrap or widths. */
table.hw th{ white-space:normal; line-height:1.15; }
/* The three statements run to eight columns of figures — three audited years
   and five projected — and a company reporting in lakh crore fills every one
   of them: "15,00,000" eight times at body size ran five pixels past the edge
   of the page. A statement gives a little on type size and cell padding, as
   printed accounts do, and never lets a figure wrap. */
table.stmt td, table.stmt th{ padding-left:1mm; padding-right:1mm; }
table.stmt td{ font-size:8.4pt; }
table.stmt th{ font-size:7.2pt; letter-spacing:.04em; }
table.stmt td.n, table.stmt th.n{ white-space:nowrap; }
table.fixw{ table-layout:fixed; }
/* Values may break anywhere — a long unbroken figure is better broken than
   spilling out of its column. A HEADING may not: breaking one produced
   "READIN / G" over the reading column, which reads as a rendering fault.
   A heading that will not fit its column wraps between words or not at all. */
table.fixw td{ overflow-wrap:anywhere; }
table.fixw th{ overflow-wrap:normal; word-break:normal; }
td{ padding:1.9mm 2mm; border-bottom:.5pt solid var(--rule2); vertical-align:top; }
td.n,th.n{ text-align:right; font-variant-numeric:tabular-nums;
           font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
tr.hi td{ background:var(--teal2); font-weight:600; }
tr.tot td{ border-top:.9pt solid var(--navy); font-weight:700; background:var(--panel); }
.vb{ border:1.4pt solid var(--navy); border-radius:2mm; overflow:hidden; }
.vb .h{ background:var(--navy); color:#fff; padding:2.4mm 4mm; font-size:8.4pt; font-weight:800;
        letter-spacing:.17em; text-transform:uppercase; }
body.gu .vb .h{ letter-spacing:.05em; font-size:9.5pt; }
.vb .c{ padding:4mm; }
.vb .v{ font-size:11.1pt; font-weight:700; letter-spacing:-.02em; line-height:1.2; color:var(--navy); }
.tiles{ display:flex; gap:2.5mm; }
.tile{ flex:1; border:.6pt solid var(--rule); border-top:2pt solid var(--navy); border-radius:1mm;
       padding:2.6mm 3mm; background:var(--panel2); }
.tile .k{ font-size:7.9pt; font-weight:800; letter-spacing:.12em; text-transform:uppercase; color:var(--ink3); }
body.gu .tile .k{ letter-spacing:.03em; font-size:8.4pt; }
.tile .v{ font-size:12.2pt; font-weight:700; letter-spacing:-.03em; line-height:1.05; margin-top:.6mm;
          font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.tile .v small{ font-size:7.9pt; color:var(--ink4); font-weight:600; }
.tile .s{ font-size:8.2pt; color:var(--ink2); margin-top:.4mm; }
.bar{ display:flex; align-items:center; gap:2.5mm; margin:1.5mm 0; font-size:7.9pt; }
.bar .bl{ flex:0 0 40mm; color:var(--ink2); }
.bar .bt{ flex:1; height:3.1mm; background:var(--rule2); border-radius:.8mm; overflow:hidden; position:relative; }
.bar .bf{ height:100%; background:var(--navy2); border-radius:0 .8mm .8mm 0; }
.bar .bv{ flex:0 0 16mm; text-align:right; font-weight:700; font-variant-numeric:tabular-nums;
          font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.bar .tick{ position:absolute; top:0; bottom:0; width:.5pt; background:#fff; opacity:.9; }
/* The total-score gauge is a bar row: same three columns, so its track starts
   and finishes on the same two lines as every category bar under it. It is
   taller, and it carries the five bands behind the fill. */
.gaugebar{ margin:0 0 2.5mm; }
.gaugebar .bt{ height:4.6mm; background:transparent; overflow:visible; }
.gaugebar .gb{ position:absolute; top:0; bottom:0; opacity:.30; }
.gaugebar .gb:first-child{ border-radius:.8mm 0 0 .8mm; }
.gaugebar .bf{ position:absolute; top:0; bottom:0; left:0; border-radius:.8mm 0 0 .8mm; }
.gaugebar .gmark{ position:absolute; top:-1.6mm; width:0; height:0; margin-left:-1.1mm;
                  border-left:1.1mm solid transparent; border-right:1.1mm solid transparent;
                  border-top:1.4mm solid var(--ink); }
.gaugebar .bv{ font-weight:800; }
.grid2{ display:grid; grid-template-columns:1fr 1fr; gap:5mm; }
/* SWOT is a 2x2: the second row needs a rule above it or the four quadrants
   read as one long double column instead of a matrix. */
.swotg{ row-gap:3.4mm; }
.swotg > div:nth-child(n+3){ border-top:.3mm solid var(--rule); padding-top:2.6mm; }
.grid3{ display:grid; grid-template-columns:repeat(3,1fr); gap:3mm; }
.grid4{ display:grid; grid-template-columns:repeat(4,1fr); gap:2.5mm; }
.kv{ border:.6pt solid var(--rule); border-radius:1mm; padding:2.4mm 2.8mm; background:var(--panel2); }
.kv .k{ font-size:7.9pt; font-weight:800; letter-spacing:.1em; text-transform:uppercase;
        color:var(--ink3); line-height:1.3; min-height:6mm; }
body.gu .kv .k{ letter-spacing:.02em; font-size:8.4pt; }
.kv .v{ font-size:10.9pt; font-weight:700; letter-spacing:-.02em; line-height:1.1; margin-top:.5mm;
        font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.kv .s{ font-size:7.9pt; color:var(--ink3); margin-top:.5mm; }
/* ---- IPO snapshot, redesigned ----------------------------------------
   A sub-heading, the fresh/OFS split as one two-colour bar, a date rail and a
   compact table. Everything here is print-safe: flat fills and borders only,
   nothing html2canvas cannot rasterise. */
.ssub{ font-size:7.9pt; font-weight:800; letter-spacing:.12em; text-transform:uppercase;
       color:var(--ink3); margin:0 0 1.4mm; }
body.gu .ssub{ letter-spacing:.02em; font-size:8.4pt; }
.fsplit{ display:flex; height:5mm; border-radius:1mm; overflow:hidden; border:.6pt solid var(--rule); }
.fsplit i{ display:block; font-style:normal; font-size:7.9pt; font-weight:800; color:#fff;
           line-height:5mm; text-align:center; white-space:nowrap; overflow:hidden;
           font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.fsplit i.a{ background:var(--navy2); }
.fsplit i.b{ background:var(--teal); }
.drail{ display:flex; margin:1mm 0 2mm; }
.drail .stp{ flex:1 1 0; text-align:center; position:relative; }
.drail .stp .dot{ width:2.2mm; height:2.2mm; border-radius:50%; background:var(--navy);
                  margin:0 auto 1.2mm; position:relative; z-index:1; }
.drail .stp.dim .dot{ background:var(--ink4); }
.drail .stp:before,.drail .stp:after{ content:""; position:absolute; top:.95mm; height:.4mm;
                  background:var(--rule); }
.drail .stp:before{ left:0; right:50%; }
.drail .stp:after{ left:50%; right:0; }
.drail .stp:first-child:before,.drail .stp:last-child:after{ display:none; }
.drail .stp .lb{ font-size:7.9pt; font-weight:800; letter-spacing:.08em; text-transform:uppercase;
                 color:var(--ink3); }
body.gu .drail .stp .lb{ letter-spacing:.02em; font-size:7.9pt; }
.drail .stp .dt{ font-size:8.1pt; font-weight:700; color:var(--ink); margin-top:.4mm;
                 font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.drail .stp .dt small{ display:block; font-size:7.9pt; font-weight:600; color:var(--ink4);
                       letter-spacing:.04em; text-transform:uppercase; }
.mini{ width:100%; border-collapse:collapse; font-size:7.9pt; }
.mini th{ font-size:7.9pt; font-weight:800; letter-spacing:.1em; text-transform:uppercase;
          color:var(--ink3); background:var(--panel); border-bottom:.6pt solid var(--rule);
          padding:1.2mm 1.6mm; text-align:left; }
body.gu .mini th{ letter-spacing:.02em; font-size:8.2pt; }
.mini td{ padding:1.2mm 1.6mm; border-bottom:.4pt solid var(--rule2); vertical-align:middle; }
.mini tr:last-child td{ border-bottom:0; }
.mini .k{ color:var(--ink2); }
.mini .n{ text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap;
          font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
/* ---- provenance and fair value ---------------------------------------- */
.srctag{ font-size:7.9pt; font-weight:800; color:var(--ink4); vertical-align:super;
         letter-spacing:.02em; margin-left:.3mm;
         font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.srckey{ font-size:8.2pt; color:var(--ink3); margin-top:2mm; }
.srckey b{ color:var(--ink2); }
.srckey i{ font-style:normal; font-weight:800; color:var(--ink2); }
.srcpill{ display:inline-block; font-size:7.9pt; font-weight:800; padding:.2mm 1.3mm;
          border-radius:1mm; background:var(--panel); border:.4pt solid var(--rule);
          font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.provline{ font-size:7.9pt; color:var(--ink3); margin-top:2mm; }
.provline b{ color:var(--ink2); font-weight:800; }
.provline i{ font-style:normal; font-weight:800; }
.provline .pv-yes{ color:var(--good); }
.provline .pv-no{ color:var(--ink3); }
.fvbox{ border:.6pt solid var(--rule); border-left:2pt solid var(--navy); border-radius:1mm;
        background:var(--panel2); padding:2mm 2.6mm; margin:2mm 0; }
.fvbox .k{ font-size:7.9pt; font-weight:800; letter-spacing:.11em; text-transform:uppercase;
           color:var(--ink3); }
body.gu .fvbox .k{ letter-spacing:.02em; font-size:8.4pt; }
.fvbox .v{ font-size:11.4pt; font-weight:700; letter-spacing:-.02em; margin-top:.5mm; color:var(--navy);
           font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.fvbox .g{ display:inline-block; font-size:9.5pt; font-weight:700; margin-left:2mm; }
.fvbox .g.up{ color:var(--good); } .fvbox .g.dn{ color:var(--bad); }
.fvbox .m{ font-size:8.4pt; color:var(--ink3); margin-top:.6mm; }
.mvrow{ display:block; border-bottom:.4pt solid var(--rule2); padding:1.4mm 0; }
.mvrow:last-child{ border-bottom:0; }
.mvrow .l{ font-size:8.1pt; font-weight:700; }
.mvrow .v{ float:right; font-size:8.1pt; font-weight:700;
           font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.mvrow .v em{ font-style:normal; color:var(--ink4); font-size:8.2pt; }
.mvrow .b{ display:block; clear:both; font-size:7.9pt; color:var(--ink3); line-height:1.4;
           margin-top:.3mm; }
/* A column of the snapshot, and a table inside it that takes up the slack, so
   the two columns finish level with each other. */
.snapgrid{ align-items:stretch; }
.snapcol{ display:flex; flex-direction:column; min-width:0; }
/* flex alone. An explicit full height here resolved against a container that
   was itself sizing to content, which inflated the block by a few millimetres
   — enough, in Gujarati, to push the whole section onto another page. */
.snapcol .mini.grow{ flex:1 1 auto; }
.snapcol .mini.grow td{ vertical-align:middle; }
.lotb{ display:inline-block; font-size:7.9pt; font-weight:800; letter-spacing:.06em;
       padding:.3mm 1.4mm; border-radius:2mm; margin-right:1.2mm;
       font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.lotb.r{ background:#E7F0FB; color:#1B4370; }
.lotb.s{ background:#FCF1DA; color:#8A6208; }
.lotb.b{ background:#EFEBFB; color:#453796; }
.tn-good{ color:var(--good); } .tn-bad{ color:var(--bad); } .tn-warn{ color:var(--amber); }
.pill{ display:inline-block; font-size:7.9pt; font-weight:800; letter-spacing:.07em;
       text-transform:uppercase; color:#fff; padding:.5mm 1.8mm; border-radius:2.5mm; white-space:nowrap;
       font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
/* kept as aliases so any stray reference still lands on the five-step scale */
.sv-crit{ background:var(--s5-1); } .sv-high{ background:var(--s5-2); }
.sv-med{ background:var(--s5-3); } .sv-low{ background:var(--s5-4); }
.rag1{ background:var(--s5-1); } .rag2{ background:var(--s5-2); }
.rag3{ background:var(--s5-3); } .rag4{ background:var(--s5-4); }
.rag5{ background:var(--s5-5); }
.gov-a{ display:inline-block; min-width:17mm; }
.pie-row{ display:flex; gap:6mm; align-items:flex-start; margin:1mm 0 2mm; }
.pie-l{ flex:0 0 52mm; }
.pie-r{ flex:1; min-width:0; }
.pie-r table{ margin-top:0; }
.pie-lg{ margin-top:2mm; font-size:9.5pt; line-height:1.5; }
.pie-lg div{ display:flex; align-items:baseline; gap:1.6mm; }
.pie-lg i{ width:2.4mm; height:2.4mm; border-radius:.6mm; flex:0 0 auto; display:inline-block; }
.pie-lg b{ flex:1; font-weight:600; color:var(--ink2); }
/* The concentration tables were set a step down from everything else. */
.ir-conc table{ font-size:9.5pt; }
.ir-conc td, .ir-conc th{ padding-top:2.1mm; padding-bottom:2.1mm; }
.note{ border-left:1.6pt solid var(--teal); background:var(--teal2); padding:2.4mm 3mm;
       border-radius:0 1mm 1mm 0; font-size:7.9pt; line-height:1.5; }
body.gu .note{ line-height:1.7; }
.note.bad{ border-left-color:var(--bad); background:#FBEEEC; }
.note.good{ border-left-color:var(--good); background:#EDF5F0; }
.note b{ display:block; margin-bottom:.5mm; }
ul{ margin-left:4mm; } li{ margin:.9mm 0; }
.blist li{ font-size:9.5pt; line-height:1.45; }
body.gu .blist li{ line-height:1.68; }
.blist b{ color:var(--navy); }
.donut{ width:32mm; height:32mm; border-radius:50%; flex:0 0 32mm; }
.dlegend{ font-size:7.9pt; line-height:1.7; }
.dlegend i{ display:inline-block; width:2.4mm; height:2.4mm; border-radius:.5mm; margin-right:1.6mm; }
.grow{ flex:1; }
`;

/* ====================================================================
 * THE HOUSE STYLE — one stylesheet, applied last, to every document.
 *
 * Tejas put a BOBCAPS initiation and a CFA Research Challenge report beside
 * ours and listed what a published report has that ours did not: "proper A4
 * page setup, no data overflow, heading and sub-heading are properly
 * highlighted with one font size bigger and in bold letters. Footer disclaimer
 * Note, methods, glossary, references must be in small font size. Footer must
 * be same at all pages and in all reports."
 *
 * The rules above this point grew section by section over forty builds, each
 * setting its own sizes, and then build 19 multiplied every one of them by
 * 1.28 — so a section heading was 9.2pt beside 9.5pt body text, a table header
 * was louder than the heading over it, and four greys did the work of one.
 * Rather than unpick two thousand declarations, the scale is stated once here
 * and wins by coming last:
 *
 *   report title            20pt bold
 *   section heading  (H1)   13pt bold, navy, ruled underneath
 *   sub-heading      (H2)   10.5pt bold, accent
 *   minor heading    (H3)    9.5pt bold
 *   body                     9pt on 13.5pt
 *   tables                   8.2pt, header 7.6pt bold on a grey band
 *   figure title             8.6pt bold; source 6.2pt
 *   back matter              7pt   (method, glossary, sources, gaps)
 *   footer                   6.6pt; disclaimer 5.6pt
 *
 * and the page is A4.
 * ==================================================================== */
var HOUSE_CSS = `
/* A4, exactly. The page box was 263mm so that a browser adding print margins
   could not split it; the PDF is no longer made by the browser's printer but
   by the vector writer, which draws the page box as the sheet. So the box can
   be the sheet. Where a browser DOES print it — the fallback — the box is
   shrunk a little there and only there, which keeps the old protection. */
@page{ size:A4; margin:0; }
:root{
  --pageh:297mm;
  --navy:#1F3A5F; --navy2:#3F6C9B; --accent:#3F6C9B; --teal:#2F7F86; --teal2:#EEF3F8;
  --gold:#B5873A; --pos:#2F7E66; --neg:#A9433C; --line:#C9CED6; --mut:#5F6772;
  --red:#C9645C; --green:#4FA08F; --paper2:#F8F9FB;
  --ink:#22272E; --ink2:#3D4653; --ink3:#5F6772; --ink4:#8A929C;
  --rule:#C9CED6; --rule2:#E3E6EB; --paper:#FFFFFF; --panel:#F1F3F6; --panel2:#F8F9FB;
  --s5-1:#C9645C; --s5-2:#E09A5A; --s5-3:#B9A04A; --s5-4:#4FA08F; --s5-5:#4A7FB0;
  --good:#2F7E66; --warn:#B5873A; --amber:#B5873A; --bad:#A9433C; --crit:#8E2A20;
  --body:9pt; --bodyline:1.5;
}
html{ -webkit-text-size-adjust:100% !important; text-size-adjust:100% !important; }
body{ font-size:9pt; line-height:1.5; color:var(--ink); -webkit-text-size-adjust:100%; text-size-adjust:100%; }
@media print{ .page{ zoom:.88; } }

/* ---- the page ---- */
.page{ width:210mm; height:var(--pageh); }
.rh{ padding:9mm 16mm 2.6mm; border-bottom:.8pt solid var(--navy); align-items:flex-end; }
.rh .l{ font-size:8.6pt; font-weight:700; letter-spacing:.06em; color:var(--navy); }
.rh .r{ font-size:7.4pt; color:var(--ink3); letter-spacing:.04em; text-transform:uppercase; }
/* The gap under the running head belongs to the head, not the body: the
   packer fills the body to its measured height, and padding inside it is
   height the packer cannot see — the last line of two pages ran 10px under
   the footer rule. */
.rh{ margin-bottom:4.5mm; }
.body{ padding:0 16mm; }
.rfw{ border-top:0; padding:0 16mm 3.2mm; }
/* Under the page row, three lines at most, in the space the old bottom
   margin used: the rule above the row sits exactly where it did in build 21. */
.rfn, body.gu .rfn{ padding:1.1mm 0 0; font-size:5.6pt; line-height:1.28; color:var(--ink4);
      text-align:justify; max-height:8.4mm; overflow:hidden; }
.rf, .rfw .rf{ display:flex; align-items:baseline; padding:1.4mm 0 0; border-top:.6pt solid var(--rule);
      font-size:6.6pt; letter-spacing:.05em; text-transform:uppercase; color:var(--ink3); }
.rf > div{ flex:1 1 0; }
.rf .rf-c{ text-align:center; letter-spacing:0; }
.rf .rf-r{ text-align:right; }
.rf b{ color:var(--ink); font-weight:700; }

/* ---- headings ---- */
h1{ font-size:20pt; line-height:1.12; letter-spacing:-.01em; font-weight:700; color:var(--navy); }
.eyebrow{ font-size:7.4pt; letter-spacing:.14em; color:var(--accent); }
.sec, .ir-blk .sec{ display:block; margin:5.5mm 0 2.8mm; padding-bottom:1.3mm;
      border-bottom:1.1pt solid var(--navy); }
.ir-blk > .sec:first-child{ margin-top:1mm; }
.sec .no{ font-size:8pt; font-weight:700; color:var(--accent); letter-spacing:.04em; margin-right:2.2mm; }
.sec .ti, .ir-blk .ti{ font-size:13pt; font-weight:700; letter-spacing:0; color:var(--navy); line-height:1.2; }
.sec .ln{ display:none; }
.ir-grph, body.gu .ir-grph{ font-size:15pt; font-weight:700; color:var(--navy); letter-spacing:0;
      padding:0 0 1.6mm; border-bottom:2pt solid var(--accent); }
h3, .ir-blk h3{ font-size:10.5pt; font-weight:700; color:var(--accent); margin:3.6mm 0 1.6mm; line-height:1.25; }
h4, .ir-blk h4, .storyh{ font-size:9.5pt; font-weight:700; color:var(--ink); margin:3.2mm 0 1.4mm;
      line-height:1.3; letter-spacing:0; }
h4 .mut, h4 span.mut{ font-size:8.4pt; font-weight:400; }
.ir-sub{ font-size:9.5pt; font-weight:700; color:var(--ink); letter-spacing:0; text-transform:none;
      margin:3.2mm 0 1.4mm; }
.ssub, .ts-sec, .sayh{ font-size:8pt; letter-spacing:.05em; color:var(--accent); }

/* ---- running text ---- */
.lead, .ir-blk .lead, .ir-blk p, .storyp, .sayt{ font-size:9pt; line-height:1.5; color:var(--ink); }
.ir-blk p, .storyp{ margin:0 0 2.2mm; }
.ir-blk p:last-child{ margin-bottom:0; }
.ir-blk, .ir-blk li, .ir-ul li, .blist li{ font-size:9pt; line-height:1.5; }
.mut, .ir-blk .mut{ font-size:7.8pt; line-height:1.42; color:var(--ink3); }
td .mut, .ir-blk td .mut{ font-size:inherit; }
ul{ margin-left:4.5mm; } li{ margin:1mm 0; }
.note, .ir-blk .note{ border-left:2pt solid var(--accent); background:var(--panel); padding:2.2mm 3.2mm;
      border-radius:0; font-size:8.3pt; line-height:1.46; color:var(--ink2); margin:2.2mm 0; }
.note b{ color:var(--ink); }
.note.bad, .note.warn{ border-left-color:var(--bad); background:#FAF0EF; }
.note.good{ border-left-color:var(--good); background:#EEF6F2; }
.storybox{ border:0; border-left:2pt solid var(--accent); background:var(--panel2); padding:2.6mm 3.4mm; }
.saybox{ border-left:2pt solid var(--accent); }
.pos{ color:var(--pos); } .neg{ color:var(--neg); }

/* ---- tables: a grey header band between two rules, hairlines between rows,
        an accent rule to close — the way printed accounts are set ---- */
table, .ir-blk table{ width:100%; border-collapse:collapse; font-size:8.2pt; margin:0 0 2.2mm; }
th, body.gu th{ text-align:left; font-size:7.6pt; font-weight:700; letter-spacing:0; text-transform:none;
      color:var(--ink); background:#E4E8ED; padding:1.4mm 1.8mm; white-space:normal; line-height:1.2;
      vertical-align:bottom; border-top:.9pt solid var(--ink); border-bottom:.6pt solid var(--ink); }
td, .ir-blk td{ padding:1.3mm 1.8mm; font-size:8.2pt; line-height:1.4; border-bottom:.4pt solid var(--rule2);
      vertical-align:top; color:var(--ink); }
.ir-blk td, .ir-blk th{ padding-top:1.3mm; padding-bottom:1.3mm; }
tbody tr:last-child td{ border-bottom:.9pt solid var(--accent); }
tr.hi td{ background:var(--teal2); font-weight:700; }
tr.tot td{ border-top:.7pt solid var(--ink); font-weight:700; background:var(--panel); }
tr.grp td, tr.sub td{ font-weight:700; background:var(--panel2); }
td.n, th.n{ text-align:right; white-space:nowrap; }
table.stmt td, table.stmt th{ padding-left:1.1mm; padding-right:1.1mm; }
table.stmt td{ font-size:7.8pt; } table.stmt th{ font-size:7.2pt; }
table.stmt.fixw td.n{ overflow-wrap:normal; white-space:nowrap; }
table.stmt th.n{ white-space:nowrap; }
/* .kv is also the name of a boxed tile; a table carrying it is not one. */
table.kv{ border:0; border-radius:0; padding:0; background:transparent; }
table.kv td:first-child, .ir-blk table.kv td:first-child{ width:27%; font-weight:700; color:var(--ink2); }
.ir-lead{ margin-bottom:2mm; }
table.ledger td, table.ledger th{ font-size:7.8pt; padding:.9mm 1.6mm; }
table.ledger th{ background:transparent; border:0; border-bottom:.4pt solid var(--rule2); width:9mm;
      color:var(--accent); }
table.ledger tbody tr:last-child td{ border-bottom:.4pt solid var(--rule2); }
.mini, .mini td, .ir-score, .ir-score td{ font-size:8pt; }
.mini th{ font-size:7.4pt; }

/* ---- panels and tiles ---- */
.vb{ border:.9pt solid var(--navy); border-radius:0; }
.vb .h{ background:var(--navy); font-size:7.6pt; letter-spacing:.1em; padding:2mm 3.6mm; }
.vb .v{ font-size:12pt; }
.tile{ border:.5pt solid var(--rule); border-top:1.6pt solid var(--accent); border-radius:0; background:var(--panel2); }
.tile .k, .kv .k, .ts-k{ font-size:6.8pt; letter-spacing:.07em; color:var(--ink3); }
.tile .v{ font-size:13pt; } .tile .s{ font-size:7.6pt; }
.kv{ border-radius:0; }
.pill{ font-size:6.8pt; border-radius:1mm; }
.ts-name{ font-size:20pt; color:var(--navy); } .ts-head{ border-bottom:1.6pt solid var(--navy); }
.ts-v{ font-size:15pt; } .ts-th, .ts-br{ font-size:8.8pt; } .ts-stance{ font-size:10pt; border-left-color:var(--accent); }
.scnban{ border:.9pt solid var(--accent); }

/* ---- figures inside a block: the block's own size rule must not reach them ---- */
.ir-blk .fig-t{ font-size:8.6pt; line-height:1.3; }
.ir-blk .fig-s{ font-size:6.2pt; line-height:1.3; }
.ir-blk .fig .fig-n{ font-size:7.6pt; line-height:1.42; }
.ir-blk figure.figrow.solo > .fig > .fig-n{ font-size:8.4pt; line-height:1.5; }

/* ---- contents ---- */
.ir-toc{ column-count:1; margin-top:1mm; }
.toc-h{ font-size:16pt; font-weight:700; color:var(--navy); margin:2mm 0 4mm; padding-bottom:2mm;
      border-bottom:1.1pt solid var(--navy); letter-spacing:0; }
.toc-list.two{ column-count:2; column-gap:9mm; }
.toc-row{ display:flex; align-items:baseline; gap:2mm; padding:1.55mm 0; border-bottom:0;
      text-decoration:none; color:var(--ink); break-inside:avoid; -webkit-column-break-inside:avoid; }
.toc-n{ font-size:8.2pt; font-weight:700; color:var(--accent); min-width:7mm; }
.toc-t{ font-size:9pt; font-weight:400; }
.toc-d{ flex:1 1 auto; min-width:5mm; border-bottom:.7pt dotted var(--ink4); transform:translateY(-.8mm); }
.toc-p{ font-size:9pt; font-weight:700; color:var(--ink); min-width:6mm; text-align:right; }

/* ---- back matter: small, as a published report sets it ---- */
.fine, .fine p, .fine li, .fine td, .fine .note, .fine .mut, .fine .lead, .fine .storyp,
.ir-blk.fine, .ir-blk.fine p, .ir-blk.fine li, .ir-blk.fine td, .ir-blk.fine .note, .ir-blk.fine .lead{
      font-size:7pt; line-height:1.38; color:var(--ink2); }
.fine th, .ir-blk.fine th{ font-size:6.8pt; padding:1mm 1.5mm; }
.fine td, .ir-blk.fine td{ padding:.85mm 1.5mm; }
.fine li{ margin:.5mm 0; }
.fine .note{ padding:1.6mm 2.6mm; }
.misscols li{ font-size:7pt; }
`;

/* Grey-market premium headline tile. Shared by every document so the figure,
   the bracketed percentage and the caveat are worded identically in all five. */
/* Industry classification. Translated when the payload carries Gujarati for it,
   otherwise tagged .en so it reads as a deliberate English term rather than a
   translation that was missed. */
function sectorText(p, lang){
  var raw = S((p.meta||{}).sector||'');
  return raw ? tr(p, lang, raw) : '';
}
function sectorHtml(p, lang){
  var raw = S((p.meta||{}).sector||'');
  if(!raw) return '';
  var t = sectorText(p, lang);
  return e(t);
}
function gmpTile(ipo, lang){
  var g = (ipo||{}).gmp || {};
  var has = g.value != null && g.value !== '';
  return '<div class="tile"><div class="k">'+e(L(lang,'gmp'))+'</div>'
    + '<div class="v en" style="color:var(--teal)">'+(has? '₹'+n(g.value) : '—')
    + (has && g.pct != null ? '<small> ('+pct(g.pct,1)+')</small>' : '')+'</div>'
    + '<div class="s">'+e(L(lang,'unoff_unver'))+'</div></div>';
}
/* Dates in the Indian format the reader expects.
   The payload carries ISO dates (2026-08-21) because that is unambiguous for a
   machine, and analysis_datetime arrives as "2026-08-19 21:30 IST". Everything
   printed is converted to DD-MM-YYYY here, in one place, so no renderer has to
   remember to do it and no document can disagree with another. */
function dmy(v){
  var t = S(v);
  if(!t) return '';
  /* A full machine timestamp is printed the way a reader writes one: day first,
     minutes, no seconds and no Z. It used to reach the page as
     2026-09-09T01:28:46.740Z, which is a stamp for a log, not a report. */
  t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g,
    function(_, y, mo, d, hh, mm, tz){
      var suffix = (tz && tz !== 'Z') ? '' : '';
      return d + '-' + mo + '-' + y + ' ' + hh + ':' + mm + suffix;
    });
  /* A bare date anywhere else in the string. */
  return t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, function(_, y, mo, d){
    return d + '-' + mo + '-' + y; });
}
/* Set figures two to a row.
 *
 * A chart is drawn at half the text measure (see charts.js). Two that follow
 * one another share a row; one on its own takes the left half and its reading
 * — the "what it shows" sentence — takes the right, so no figure ever sits
 * beside empty paper. Full-measure figures (timelines, the value chain, the
 * sensitivity grid) are left alone.
 *
 * The wrapper is itself a <figure>, because the packer treats a figure as one
 * indivisible object: a row of two charts moves to the next page together or
 * not at all. */
function pairFigures(html){
  var re = /<figure class="fig(?: [^"]*)?">[\s\S]*?<\/figure>/g;
  var out = '', last = 0, m, held = null;
  var flush = function(){
    if(held){ out += '<figure class="figrow solo">' + held + '</figure>'; held = null; }
  };
  while((m = re.exec(html))){
    var between = html.slice(last, m.index);
    var wide = /^<figure class="fig[^"]*\b(wide|inline)\b/.test(m[0]);
    if(held && /^\s*$/.test(between) && !wide){
      out += '<figure class="figrow">' + held + m[0] + '</figure>';
      held = null;
    } else {
      flush();
      out += between;
      if(wide) out += m[0]; else held = m[0];
    }
    last = m.index + m[0].length;
  }
  flush();
  return out + html.slice(last);
}
function shell(title, bodyCls, pages, extraCss){
  /* The Gujarati sweep runs on the page markup only — never on CSS or on the
     fitting script, which are Latin by necessity. */
  var ttl = e(title);
    /* One language now, so nothing is held back and nothing is swept. */
  pages = pairFigures(pages);
  return '<!DOCTYPE html><html lang="'+'en'+'"><head><meta charset="utf-8">'
    /* The page is 210mm wide and must be laid out at that width on a phone.
       Without a viewport, iOS lays it out at 980px and then "helps" by
       inflating any long run of small text so it can be read without zooming —
       which is what made the footer disclaimer larger than the body and blew
       one paragraph in a section up to fifteen points in the PDFs Tejas shared
       from his iPhone, while the same documents were correct on a desktop. */
    + '<meta name="viewport" content="width=794, initial-scale=1">'
    + '<title>'+ttl+'</title><style>'+CSS+(extraCss||'')+HOUSE_CSS+'</style></head><body class="'+bodyCls+'">'
    /* Order matters: fill the pages first, then let autofit shrink whatever
       still overflows. Shrinking before filling would scale down a page that
       was about to receive more content. */
    + pages + '<!--FIT-->' + FILL_AND_TOC + AUTOFIT + '</body></html>';
}

/* Universal last-resort guard. `.page` has overflow:hidden, so anything that
   runs past the bottom of `.body` is not merely ugly — it disappears from the
   PDF without a trace, which is how six scorecard line items went missing.
   This runs on every document after any document-specific packer and shrinks
   only the pages that actually overflow. transform:scale is used rather than
   zoom because html2canvas reproduces transform faithfully, while zoom
   corrupts Gujarati advance widths and makes the words overlap. */
var AUTOFIT = '<script>(function(){'
  + 'var MIN=0.60;'
  /* Documents marked data-spill grow a continuation page rather than being
     shrunk. Sections stay whole and a heading is never orphaned from the block
     it introduces. Fixed-length documents (score card, executive summary) are
     not marked and fall through to the scale guard below. */
  + 'if(document.body.hasAttribute("data-spill")){'
    + 'var guard=0;'
    + 'for(var q=0;q<document.querySelectorAll(".page").length && guard++<40;q++){'
      + 'var pgs=document.querySelectorAll(".page"), pg=pgs[q], bd=pg.querySelector(".body");'
      + 'if(!bd || bd.scrollHeight<=bd.clientHeight+1) continue;'
      + 'var np=pg.cloneNode(true), nbd=np.querySelector(".body");'
      + 'while(nbd.firstChild) nbd.removeChild(nbd.firstChild);'
      + 'pg.parentNode.insertBefore(np, pg.nextSibling);'
      + 'var g2=0;'
      + 'while(bd.scrollHeight>bd.clientHeight+1 && bd.children.length>1 && g2++<60){'
        + 'var last=bd.children[bd.children.length-1];'
        + 'nbd.insertBefore(last, nbd.firstChild);'
        + 'var prev=bd.children[bd.children.length-1];'
        + 'if(prev && prev.className && /(^| )sec( |$)/.test(prev.className))'
          + 'nbd.insertBefore(prev, nbd.firstChild);'
      + '}'
      + 'while(nbd.firstChild && nbd.firstChild.className==="grow") nbd.removeChild(nbd.firstChild);'
      + 'if(!nbd.children.length){ np.parentNode.removeChild(np); continue; }'
      + 'if(!bd.querySelector(".grow")){ var sp=document.createElement("div");'
        + 'sp.className="grow"; bd.appendChild(sp); }'
    + '}'
    + 'var live=document.querySelectorAll(".page");'
    + 'for(var r=0;r<live.length;r++){'
      + 'var t2=live[r].querySelector(".pgtot"); if(t2) t2.textContent=live.length;'
      + 'var nm=live[r].querySelector(".pgnum"); if(nm) nm.textContent=(r+1);'
    + '}'
  + '}'



  /* Box text that outgrows its box.
     Several tiles carry a sentence rather than a number — a verdict, a scenario
     comment, a group activity — and at the fixed tile size the words spilled or
     were clipped. Each box is measured and its type stepped down until the text
     fits, which keeps the box geometry identical across the row. */
  + 'var boxes=document.querySelectorAll(".tile .v, .tile .s, .vtile .v, .ir-toc-row b, .dlegend div, .kv .v");'
  + 'for(var q=0;q<boxes.length;q++){ var bx=boxes[q];'
    + 'if(!bx.textContent.trim()) continue;'
    + 'var lim=parseFloat(getComputedStyle(bx).fontSize), guard=0;'
    + 'while((bx.scrollHeight>bx.clientHeight+1 || bx.scrollWidth>bx.clientWidth+1)'
      + ' && lim>5.5 && guard++<24){ lim-=0.5; bx.style.fontSize=lim+"px";'
      + 'bx.style.lineHeight="1.25"; }'
  + '}'
  /* ONE scale for the whole document, not one per page.
     Scaling each page to its own needs made the type size differ from page to
     page — Strengths at full size, Weaknesses a step smaller, and nothing to
     explain why. The tightest page now sets the factor and every page adopts
     it, so the document reads at a single size throughout. */
  /* A document with its own packer has already grown pages and, if it truly had
     to, applied a single scale of its own. Running this pass over it as well
     produced a second, different factor — two type sizes in one document, which
     is the fault this pass exists to prevent. */
  + 'var bs=document.body.hasAttribute("data-fitted") ? []'
    + ' : [].slice.call(document.querySelectorAll(".page > .body"));'
  + 'var need=1;'
  + 'bs.forEach(function(bd){'
    + 'var t=bd.clientHeight; if(!t) return;'
    + 'if(bd.scrollHeight>t+1) need=Math.min(need, t/bd.scrollHeight);'
  + '});'
  + 'if(need<0.999){'
    + 'var Z=Math.max(MIN, Math.floor(need*1000)/1000);'
    + 'bs.forEach(function(bd){'
      + 'if(bd.getAttribute("data-fit")==="1") return;'
      + 'var t=bd.clientHeight; if(!t) return;'
      + 'var w=document.createElement("div");'
      + 'w.style.cssText="display:flex;flex-direction:column;flex:1 1 auto;min-height:0;width:100%";'
      + 'while(bd.firstChild) w.appendChild(bd.firstChild);'
      + 'var outer=document.createElement("div");'
      + 'outer.style.cssText="height:"+t+"px;overflow:hidden;flex:0 0 auto;width:100%";'
      + 'outer.appendChild(w); bd.appendChild(outer);'
      + 'w.style.width=(100/Z)+"%";'
      + 'w.style.transformOrigin="top left";'
      + 'w.style.transform="scale("+Z+")";'
      + 'bd.setAttribute("data-fit","1");'
    + '});'
  + '}'
+ '})();<\/script>';

/* Filling the pages, and the contents list.
   Written as its own script rather than appended to the concatenated one above:
   that string is built by hand out of hundreds of fragments, and every edit I
   made to it put a brace in the wrong place. This is plain source. */
/* Contents and audit only — the pagination belongs to the document's own
   packer, which works on .ir-box and knows how to divide a table across a page
   break. I wrote a second paginator over the top of it, moved the blocks out of
   the boxes it was holding, and added pages that had no box at all; it then
   read scrollHeight off a null and threw, which aborted everything after it.
   That is why reports that used to run to twenty-three and forty pages came
   back as four. One document, one packer. This script only reads the finished
   layout and writes the contents. */
var FILL_AND_TOC = '<script>(function(){\n'
+ 'var pages = [].slice.call(document.querySelectorAll(".page"));\n'
+ 'if(!pages.length) return;\n'

/* renumber, in case the packer added or dropped pages */
+ 'for(var r = 0; r < pages.length; r++){\n'
+ '  var t = pages[r].querySelector(".pgtot"); if(t) t.textContent = pages.length;\n'
+ '  var n = pages[r].querySelector(".pgnum"); if(n) n.textContent = (r + 1);\n'
+ '}\n'

/* the contents, with page numbers read off the finished layout */
+ 'var map = [];\n'
+ 'for(var p = 0; p < pages.length; p++){\n'
+ '  var secs = pages[p].querySelectorAll(".sec");\n'
+ '  for(var x = 0; x < secs.length; x++){\n'
+ '    var nEl = secs[x].querySelector(".no"), tEl = secs[x].querySelector(".ti");\n'
+ '    var title = tEl ? tEl.textContent.trim() : "";\n'
+ '    if(!title) continue;\n'
+ '    secs[x].id = "sec-" + (map.length + 1);\n'
+ '    map.push({ num: nEl ? nEl.textContent.trim() : "", title: title, page: p + 1, id: secs[x].id });\n'
+ '  }\n'
+ '}\n'
+ 'window.__EQ_TOC = map;\n'
+ 'var tocHost = document.querySelector("[data-toc]");\n'
+ 'if(tocHost && map.length){\n'
+ '  var out = "<div class=@toc-h@>Contents</div>";\n'
+ '  var two = map.length > 30;\n'
+ '  out += "<div class=@toc-list" + (two ? " two" : "") + "@>";\n'
+ '  for(var tm = 0; tm < map.length; tm++){\n'
+ '    out += "<a href=@#" + map[tm].id + "@ class=@toc-row@>"\n'
+ '         + "<span class=@toc-n@>" + map[tm].num + "</span>"\n'
+ '         + "<span class=@toc-t@>" + map[tm].title + "</span>"\n'
+ '         + "<span class=@toc-d@></span>"\n'
+ '         + "<span class=@toc-p@>" + map[tm].page + "</span></a>";\n'
+ '  }\n'
+ '  out += "</div>";\n'
+ '  tocHost.innerHTML = out.split("@").join(String.fromCharCode(34));\n'
+ '}\n'

/* the audit: what the document's own packer produced */
+ 'window.__EQ_PAGINATION = { pages: pages.length, sections: map.length };\n'

+ '})();<\/script>';

/* The document title header stays English in every edition, by design. */
function head(p, label){
  /* The company name stays in Latin script — it is a proper noun. The page
     label does not: it is ours, and in the Gujarati edition it is Gujarati. */
  var m = (p && p.meta) || {};
  /* The sector falls through to eqSubject so the header and the masthead
     cannot disagree about what the document is about. */
  var name = S(m.short_name) || S(m.company) || eqSubject(p).sector || '';
  return '<div class="rh"><div class="l en">'+EN(e(name))+'</div>'
       + '<div class="r">'+EN(e(label))+'</div></div>';
}
/* One footer, the same on every page of every document.
 *
 * Tejas: "Footer disclaimer Note, methods, glossary, references must be in
 * small font size. Footer must be same at all pages and in all reports."
 *
 * Three cells on one line under a rule — what the document is, the page, the
 * date — as a published report carries them; and the disclaimer above it in
 * the smallest type on the page, two lines at most. Nothing in it depends on
 * which document is being built except the name in the left-hand cell. */
function foot(p, i, total, lang, docName){
  var when = dmy((p && p.meta && p.meta.analysis_datetime) || (p && p.report && p.report.run && p.report.run.reportBuiltAt));
  /* Tejas, 16 Nov 2026: the disclaimer goes UNDER the document / page / date
     row, and the footer must not climb any higher up the page to make room.
     The rule and the row stay where they were; the note takes the white that
     used to sit beneath the row as bottom margin. */
  return '<div class="rfw">'
       + '<div class="rf"><div class="rf-l"><span>'+EN(e(docName||L('en','doc_report')))+'</span></div>'
       + '<div class="rf-c en"><b class="pgnum">'+i+'</b> / <span class="pgtot">'+total+'</span></div>'
       + '<div class="rf-r en">' + e(when) + '</div></div>'
       + '<div class="rfn">'+e(L(lang,'footnote'))+'</div>'
       + '</div>';
}
function page(p, i, total, label, inner, lang, docName){
  return '<section class="page">'+head(p,label)+'<div class="body">'+inner+'</div>'
       + foot(p,i,total,lang,docName)+'</section>';
}
/* Headings are Title Case throughout. They were written as sentences, so one
   read "Return on capital, deconstructed" while the score card beside it read
   "Margin Of Safety" — the same document in two voices. Small words stay
   lowercase, as they do in any set titles, and the first word is always
   capitalised. */
/* "is" is a verb and stays capitalised, which is why it is not in this list. */
var SEC_SMALL = { a:1, an:1, and:1, as:1, at:1, but:1, by:1, for:1, from:1, in:1,
  into:1, nor:1, of:1, on:1, or:1, per:1, the:1, to:1, up:1, vs:1, via:1, with:1 };
function secTitleCase(t){
  var words = String(t || '').split(/(\s+)/);
  var lastIdx = -1;
  words.forEach(function(w, i){ if(w.trim()) lastIdx = i; });
  var first = true;
  return words.map(function(w, i){
    if(!w.trim()) return w;
    var bare = w.replace(/[^A-Za-z]/g, '');
    /* An acronym the payload already capitalised stays as it is: ESG, PCR. */
    if(bare && bare === bare.toUpperCase() && bare.length > 1) { first = false; return w; }
    var lower = w.toLowerCase();
    var keySrc = lower.replace(/[^a-z]/g, '');
    /* The last word is capitalised even when it is a small one, so a title
       does not trail off in lowercase: "What the Answer Turns On". */
    if(!first && i !== lastIdx && SEC_SMALL[keySrc]) return lower;
    first = false;
    return lower.replace(/[a-z]/, function(ch){ return ch.toUpperCase(); });
  }).join('');
}
function sec(no, title){
  return '<div class="sec"><span class="no en">'+e(no)+'</span><span class="ti">'
       + e(secTitleCase(title))
       + '</span><span class="ln"></span></div>';
}
function tblCls(opts, kv){
  var cls = [];
  if(opts && opts.cls) cls.push(opts.cls);
  if(opts && opts.widths && opts.widths.length) cls.push('fixw');
  if(opts && opts.headWrap) cls.push('hw');
  if(kv) cls.push('kv');
  return cls.length ? ' class="'+cls.join(' ')+'"' : '';
}
function tbl(cols, rows, opts){
  opts = opts || {};
  var num = opts.num || [];
  /* A two-column table whose first heading is blank is a label-and-reading
     table. Naming the shape lets the stylesheet give the label column a fixed
     width instead of letting a long value crush it. */
  var kv = opts.kv === true || (cols.length === 2 && String(cols[0]).trim() === '');
  var h = cols.map(function(c,i){ return '<th'+(num.indexOf(i)>=0?' class="n en"':'')+'>'+e(c)+'</th>'; }).join('');
  /* Column widths, when the caller knows them.
   *
   * Tejas on the global peers table: "Adjust column width to allow last column
   * What They Make more width as it has maximum data. You can put table heading
   * in two rows to achieve this." Both halves of that are here. `opts.widths`
   * writes a colgroup, which with table-layout:fixed is what actually decides
   * the split; `opts.headWrap` lets a heading run to two lines instead of
   * holding its column open to the width of "Growth, forecast" on one line. */
  var cg = (opts.widths && opts.widths.length)
    ? '<colgroup>' + opts.widths.map(function(w){
        return '<col style="width:' + w + '">'; }).join('') + '</colgroup>'
    : '';
  /* A row whose every cell is empty is a row the payload never filled. Printing
     it produced three ruled lines carrying nothing but a dash under the
     earnings-quality flags — dead space that reads as a rendering fault. Total
     rows are exempt: a zero total is a real answer. */
  var live = rows.filter(function(r){
    if(r && r.__cls) return true;
    var cells = (r && r.cells) || r || [];
    return cells.some(function(c){
      var t = String(c == null ? '' : c).replace(/<[^>]*>/g,'').replace(/&[#A-Za-z0-9]+;/g,' ');
      return t.replace(/[\s\u2014\u2013.\-]/g,'') !== '';
    });
  });
  if(!live.length) return '';
  var b = live.map(function(r){
    var cls = r.__cls ? ' class="'+r.__cls+'"' : '';
    var cells = (r.cells||r).map(function(c,i){
      return '<td'+(num.indexOf(i)>=0?' class="n en"':'')+'>'+(c==null?'—':c)+'</td>'; }).join('');
    return '<tr'+cls+'>'+cells+'</tr>';
  }).join('');
  /* A long table is emitted as several tables of at most CHUNK rows, each
     repeating the header. The packer places whole blocks, so a forty-row table
     that will not fit is moved entire and leaves most of a page blank; in
     chunks it flows, and the page below it fills. The rule that follows the
     first chunk carries "continued" so the split is visible rather than looking
     like two unrelated tables. */
  var CHUNK = (opts.chunk === false) ? Infinity : (opts.chunk || 12);
  if(live.length <= CHUNK){
    return '<table'+tblCls(opts, kv)+'>'+cg+'<thead><tr>'+h+'</tr></thead><tbody>'
         + b+'</tbody></table>';
  }
  var out = '', part = 0;
  for(var i = 0; i < live.length; i += CHUNK){
    part += 1;
    var slice = live.slice(i, i + CHUNK).map(function(r){
      var cls = r.__cls ? ' class="'+r.__cls+'"' : '';
      var cells = (r.cells||r).map(function(c, j){
        return '<td'+(num.indexOf(j)>=0?' class="n en"':'')+'>'+(c==null?'—':c)+'</td>'; }).join('');
      return '<tr'+cls+'>'+cells+'</tr>';
    }).join('');
    var head = h;
    if(part > 1){
      head = cols.map(function(c, j){
        return '<th'+(num.indexOf(j)>=0?' class="n en"':'')+'>'+e(c)
+'</th>'; }).join('');
    }
    out += '<table'+tblCls(opts, kv)+'>'+cg+'<thead><tr>'+head+'</tr></thead><tbody>'
         + slice+'</tbody></table>';
  }
  return out;
}
function barRow(label, pctW, value, colour, tick){
  return '<div class="bar"><div class="bl">'+e(label)+'</div><div class="bt">'
    + '<div class="bf" style="width:'+Math.max(0,Math.min(100,pctW))+'%;background:'+(colour||'var(--navy2)')+'"></div>'
    + (tick!=null?'<div class="tick" style="left:'+tick+'%"></div>':'')
    + '</div><div class="bv en">'+e(value)+'</div></div>';
}


/* ============================ COVER ============================ */
/* ===================== PROVENANCE, X2 / X3 / I1 / C1 =====================

   A figure taken from an exchange filing and a figure scraped off an aggregator
   used to look identical on the page. They are not the same thing, and the
   reader is the one carrying the risk of the difference.

   `sources.tags` maps a payload path to one letter — F filing, A aggregator,
   M media, E estimate. `srcTag()` prints it as a superscript; `srcKey()` prints
   the four-line legend once per document; `provStamp()` is the cover line.

   Nothing here invents a tag. An untagged figure prints exactly as it does
   today, because a made-up provenance is worse than none. */
var SRC_KINDS = { F:'prov_filings', A:'prov_aggr', M:'prov_media', E:'prov_est' };
function srcTags(p){
  var t = (p.sources || {}).tags;
  return (t && typeof t === 'object') ? t : {};
}
/* The tag for a path, falling back to the nearest tagged ancestor: a tag on
   `deep.litigation` covers `deep.litigation.matters[0].amount_cr` without the
   model having to enumerate every leaf. */
function srcOf(p, path){
  var tags = srcTags(p), k = String(path || '');
  if(!k) return '';
  while(k){
    var v = tags[k];
    if(typeof v === 'string' && SRC_KINDS[v.toUpperCase()]) return v.toUpperCase();
    var cut = k.lastIndexOf('.');
    if(cut < 0) return '';
    k = k.slice(0, cut);
  }
  return '';
}
function srcTag(p, path){
  var k = srcOf(p, path);
  return k ? '<sup class="srctag">' + k + '</sup>' : '';
}
function srcKey(p, lang){
  var tags = srcTags(p);
  var used = {};
  Object.keys(tags).forEach(function(k){
    var v = String(tags[k] || '').toUpperCase();
    if(SRC_KINDS[v]) used[v] = 1;
  });
  var ks = Object.keys(used);
  if(!ks.length) return '';
  return '<div class="srckey"><b>' + e(L(lang, 'prov_key')) + '</b> '
    + ks.map(function(k){
        return '<span><i>' + k + '</i> ' + e(L(lang, SRC_KINDS[k])) + '</span>';
      }).join(' &nbsp;·&nbsp; ') + '</div>';
}
/* The cover line. Deliberately blunt about the prospectus: an analysis built on
   secondary sources is a perfectly good analysis, but the reader should not
   have to guess which one they are holding. */
/* The registers a litigation search is expected to have covered. The framework
   asks for one `deep.litigation.searched` entry per source, including the ones
   that found nothing, because "no matters" and "nobody looked" are different
   findings that used to print identically. */
var LIT_REGISTERS = ['Indian Kanoon','e-Courts','NCLT','NCLAT','IBBI','SEBI orders','MCA',
                     'CESTAT','ITAT','GST appellate','Media'];

/* Which of them the payload records as searched, matched loosely: the model
   writes "Indian Kanoon" or "indiankanoon.org" or "SEBI", and any of those
   should count for the register it names. */
function litRan(p){
  var rows = arr(((p.deep||{}).litigation||{}).searched);
  var hit = {};
  rows.forEach(function(x){
    var t = (S(x.source) + ' ' + S(x.note)).toLowerCase().replace(/[^a-z]+/g, '');
    LIT_REGISTERS.forEach(function(r){
      var k = r.toLowerCase().replace(/[^a-z]+/g, '');
      if(t.indexOf(k) >= 0) hit[r] = 1;
    });
  });
  return hit;
}
function litMissing(p){
  var hit = litRan(p);
  return LIT_REGISTERS.filter(function(r){ return !hit[r]; });
}

/* The registers-searched block: what was run, what it returned, and — printed
   just as plainly — what was never run at all. */
function litSearchBlock(p, lang){
  var rows = arr(((p.deep||{}).litigation||{}).searched);
  if(!rows.length)
    return '<div class="note bad">' + e(L(lang,'lit_none_run')) + '</div>';

  var miss = litMissing(p);
  return '<div class="ssub" style="margin-top:2.5mm">' + e(L(lang,'lit_searched')) + '</div>'
    + tbl([L(lang,'lit_register'), L(lang,'lit_query'), L(lang,'lit_result')],
        rows.slice(0, 14).map(function(x){
          var r = S(x.result), bad = /unreachable/i.test(r);
          return { cells:['<span class="en">' + e(S(x.source)) + '</span>',
                   '<span class="mut en">' + e(S(x.query)) + '</span>',
                   '<span class="' + (bad ? 'tn-bad' : 'mut') + '">' + e(A(lang, r))
                     + (S(x.note) ? ' — ' + e(tr(p,lang,x.note)) : '') + '</span>'] };
        }))
    + (miss.length
        ? '<div class="mut" style="margin-top:1.5mm"><b>' + e(L(lang,'lit_gaps')) + ':</b> '
          + '<span class="en">' + miss.map(e).join(' · ') + '</span></div>'
        : '');
}

/* The year every peer column is stated for, and where the figures came from.
   A peer table without a year is a set of numbers from different periods, and
   the reader has no way to know it. */
function peerBasis(p, lang){
  var pr = (p.financials||{}).peers || {};
  var bits = [];
  if(S(pr.fy)) bits.push(e(L(lang,'peer_fy')) + ' <span class="en">' + e(S(pr.fy)) + '</span>');
  if(S(pr.source)) bits.push(e(L(lang,'peer_src')) + ' <span class="en">' + e(S(pr.source)) + '</span>');
  return bits.length
    ? '<div class="mut" style="margin-top:1.2mm">' + bits.join(' &nbsp;·&nbsp; ') + '</div>' : '';
}

function provStamp(p, lang){
  var src = p.sources || {};
  var read = src.rhp_read === true;
  var bits = [];
  if(arr(src.primary).length) bits.push(L(lang, 'prov_filings'));
  if(arr(src.secondary).length || arr(src.blocks).length) bits.push(L(lang, 'prov_aggr'));
  if(!bits.length) bits.push(L(lang, 'prov_filings'));
  return '<div class="provline"><b>' + e(L(lang, 'prov_stamp')) + '</b> ' + e(bits.join(' + '))
    + ' &nbsp;·&nbsp; <i class="' + (read ? 'pv-yes' : 'pv-no') + '">'
    + e(L(lang, read ? 'prov_rhp_yes' : 'prov_rhp_no')) + '</i></div>';
}
/* The provenance table — one row per block the model actually sourced. */
function provTable(p, lang){
  var rows = arr((p.sources || {}).blocks);
  if(!rows.length) return '';
  return tbl([L(lang, 'prov_block'), L(lang, 'prov_source'), L(lang, 'prov_kind')],
    rows.map(function(r){
      var k = String(S(r.kind) || '').toUpperCase();
      return { cells:[ e(tr(p, lang, r.block)),
                       '<span class="en">' + e(S(r.source) || '—') + '</span>',
                       SRC_KINDS[k] ? '<span class="srcpill">' + k + '</span> '
                          + '<span class="mut">' + e(L(lang, SRC_KINDS[k])) + '</span>' : '—' ] };
    }));
}

/* ===================== FAIR VALUE, I6 / C6 / E2 / V3 =====================
   A range with its method, printed beside the scenarios rather than instead of
   them. Omitted entirely when the payload gives no range — an issue nobody can
   value honestly should say nothing here, not print a dash. */
function fairValue(p){
  var fv = ((p.financials || {}).valuation || {}).fair_value || {};
  var lo = Number(fv.low), hi = Number(fv.high);
  if(isNaN(lo) || isNaN(hi) || !(lo > 0) || !(hi > 0)) return null;
  if(hi < lo){ var t = lo; lo = hi; hi = t; }
  return { low: lo, high: hi, method: S(fv.method), note: S(fv.note) };
}
function fvLine(p, lang, cls){
  var fv = fairValue(p);
  if(!fv) return '';
  var ipo = p.ipo || {}, px = Number(ipo.issue_price);
  var gap = (!isNaN(px) && px > 0)
    ? ((fv.low + fv.high) / 2 - px) / px * 100 : NaN;
  return '<div class="fvbox' + (cls ? ' ' + cls : '') + '">'
    + '<div class="k">' + e(L(lang, 'fv_range')) + '</div>'
    + '<div class="v en">₹' + n(fv.low, 0) + ' – ₹' + n(fv.high, 0) + '</div>'
    + (isNaN(gap) ? '' : '<div class="g ' + (gap >= 0 ? 'up' : 'dn') + ' en">'
        + (gap >= 0 ? '+' : '−') + Math.abs(gap).toFixed(0) + '% '
        + e(L(lang, 'vs_issue')) + '</div>')
    + (fv.method ? '<div class="m">' + e(L(lang, 'fv_method')) + ': '
        + e(tr(p, lang, fv.method)) + '</div>' : '')
    + '</div>';
}

/* ===================== INDUSTRY MARKET SIZE, I2 / C2 =====================
   The commissioned study's headline figures. Every RHP carries one and the IPO
   write-ups quote it, so this is reachable even when the prospectus body is
   not. Prints nothing when the payload has no numbers — an invented market size
   is the most common failure in IPO research and the easiest to hide. */
function mktSize(p, lang, ind){
  ind = ind || (p.company || {}).industry || {};
  /* Number(null) is 0, not NaN, so a market size the research could not find
     printed as "Market growth 0.0%" — a figure, and a wrong one. A tile appears
     only when its value actually arrived. */
  var num = function(v){
    if(v == null || v === '') return null;
    var x = Number(v);
    return isNaN(x) ? null : x;
  };
  var sz = num(ind.market_size_cr), cg = num(ind.market_cagr_pct),
      sh = num(ind.issuer_share_pct), st = S(ind.market_study);
  var tiles = [];
  if(sz != null && sz > 0) tiles.push([L(lang,'mkt_size'), cr(sz), S(ind.market_size_year) || '']);
  if(cg != null)           tiles.push([L(lang,'mkt_growth'), pct(cg, 1), S(ind.market_cagr_window) || '']);
  if(sh != null)           tiles.push([L(lang,'mkt_share'), pct(sh, 1), '']);
  if(!tiles.length) return '';
  return '<div class="grid3" style="margin-bottom:2.5mm">'
    + tiles.map(function(t){
        return '<div class="kv"><div class="k">' + e(t[0]) + srcTag(p, 'company.industry')
          + '</div><div class="v en">' + t[1] + '</div>'
          + (t[2] ? '<div class="s en">' + e(t[2]) + '</div>' : '') + '</div>';
      }).join('') + '</div>'
    + (st ? '<div class="mut" style="margin:-1mm 0 2mm;font-size:7.9pt">'
        + e(L(lang,'mkt_study')) + ': <span class="en">' + e(st) + '</span></div>' : '');
}

/* ===================== LISTING BASE RATE, I4 =====================
   What comparable issues actually did, rather than what this one might do. */
function baseRate(p, lang){
  var br = (p.deep || {}).base_rate || {};
  var rows = arr(br.rows);
  if(!rows.length) return '';
  return '<div class="ssub" style="margin-top:2.5mm">' + e(L(lang,'base_rate'))
    + srcTag(p, 'deep.base_rate') + '</div>'
    + tbl([L(lang,'company_h'), L(lang,'br_sub'), L(lang,'br_gmp'), L(lang,'br_listed')],
        rows.map(function(r){
          var lp = Number(r.listed_pct);
          return { cells:['<span class="en">' + e(S(r.company)) + '</span>',
                          r.subscription == null ? '—' : n(r.subscription, 1) + '×',
                          r.gmp_pct == null ? '—' : pct(r.gmp_pct, 0),
                          isNaN(lp) ? '—' : '<b class="' + (lp >= 0 ? 'tn-good' : 'tn-bad')
                            + ' en">' + (lp >= 0 ? '+' : '−') + Math.abs(lp).toFixed(0) + '%</b>'] };
        }), { num:[1,2,3] })
    + (S(br.verdict) ? '<div class="note">' + e(pick(p, lang, 'deep.base_rate.verdict', br.verdict)) + '</div>' : '');
}

/* ===================== WHAT MOVED THE SCORE, I7 / C7 =====================
   The written basis for all 31 line items lives in the Score Card, which is the
   audit document and keeps them. What the long reports lacked is the opposite
   cut: which five lines carried the score and which five dragged it. That is
   the part a reader would actually argue with. */

/* ============ THE INVESTMENT SUMMARY'S OWN PIECES, V1 / V2 / V3 ============
   This document is two pages in both languages and has to stay two pages, so
   each piece is built to cost nothing: the provenance rides in the masthead's
   existing third line, the fair value in the banner heading's white space, and
   the catalyst strip goes on page 2, which has the room. */
function vProv(p, lang){
  var read = (p.sources || {}).rhp_read === true;
  return '<span style="font-size:14px;color:#6B7480">'
    + e(L(lang, read ? 'prov_rhp_yes' : 'prov_rhp_no')) + '</span><br>';
}
function vHeroFv(p, lang){
  var fv = fairValue(p);
  if(!fv) return '';
  return '<span class="vherofv en">' + e(L(lang, 'fv_range')) + ' ₹'
    + n(fv.low, 0) + '–' + n(fv.high, 0) + '</span>';
}
/* What happens next.

   This printed three dates and nothing else — a heading called "What happens
   next" over a diary, with no answer to the question it asks. The catalysts
   were in the payload the whole time; the long reports printed them and this
   one did not. The dates stay, as the diary line beneath the catalysts they
   belong to. */
function vCatStrip(p, lang){
  var k = keyDates(p), lk = lockinDates(p);
  var cats = arr((p.decision||{}).catalysts).slice(0, 3);
  var chips = [];
  if(k.allot)   chips.push([L(lang, 'allotment'),  dmy(k.allot)]);
  if(k.listing) chips.push([L(lang, 'listing'),    dmy(k.listing)]);
  if(lk)        chips.push([L(lang, 'lockin_cal'), dmy(lk.d30)]);
  if(!cats.length && chips.length < 2) return '';

  return '<div class="vcat">'
    + '<div class="k">' + e(L(lang, 'cat_dated')) + '</div>'
    + (cats.length
        ? '<div class="rows">' + cats.map(function(x){
            return '<div class="r"><b>' + e(tr(p,lang,x.catalyst)) + '</b>'
              + (S(x.mechanism) ? '<span>' + e(tr(p,lang,x.mechanism)) + '</span>' : '')
              + (S(x.priority) ? '<i class="pill ' + sevClass(x.priority) + '">'
                  + e(A(lang, x.priority)) + '</i>' : '')
              + '</div>';
          }).join('') + '</div>'
        : '')
    + (chips.length
        ? '<div class="dates">' + chips.map(function(c){
            return '<span class="c"><i>' + e(c[0]) + '</i> <b class="en">' + e(c[1])
              + '</b></span>'; }).join('') + '</div>'
        : '')
    + '</div>';
}

/* ===================== ANCHOR LOCK-IN, I3 / C5 =====================
   SEBI releases half the anchor allocation 30 days after listing and the rest
   at 90. Both are known the moment the listing date is, and both are supply
   events worth having in the diary. Computed, never asked of the model. */
function lockinDates(p){
  var k = keyDates(p);
  if(!k.listing) return null;
  var d30 = addDays(k.listing, 30), d90 = addDays(k.listing, 90);
  if(!d30 || !d90) return null;
  return { d30: d30, d90: d90 };
}
function lockinLine(p, lang){
  var lk = lockinDates(p);
  if(!lk) return '';
  return '<div class="mut" style="margin-top:1.5mm"><b>' + e(L(lang, 'lockin_cal')) + '.</b> '
    + e(L(lang, 'lockin_30')) + ' <span class="en">' + e(dmy(lk.d30)) + '</span> &nbsp;·&nbsp; '
    + e(L(lang, 'lockin_90')) + ' <span class="en">' + e(dmy(lk.d90)) + '</span></div>';
}

/* ===================== GMP DRIFT, I5 =====================
   The level of a premium is a number; its direction is information. */
function gmpDrift(p, lang){
  var g = (p.ipo || {}).gmp || {};
  var now = Number(g.value), was = Number(g.first_seen_value);
  if(isNaN(now) || isNaN(was)) return '';
  var d = now - was;
  var cls = d > 0 ? 'tn-good' : d < 0 ? 'tn-bad' : 'mut';
  return '<div class="mut" style="margin-top:1.5mm"><b>' + e(L(lang, 'gmp_drift')) + '.</b> '
    + '<span class="en">₹' + n(was, 0) + (S(g.first_seen_date) ? ' (' + e(dmy(g.first_seen_date)) + ')' : '')
    + ' → ₹' + n(now, 0) + '</span> '
    + '<b class="' + cls + ' en">' + (d > 0 ? '+' : d < 0 ? '−' : '') + '₹' + n(Math.abs(d), 0) + '</b></div>';
}

/* ======================= IPO SNAPSHOT (redesigned) =======================

   One builder, three documents. The company, executive and institutional
   reports print the same section 02, and the Investment Summary prints a
   shorter form of it, because a reader who has seen one should not have to
   relearn the layout in the next.

   Two things are worked out here rather than demanded of the payload, so that
   analyses imported before this build still print a full section:

   - The application lot table. SEBI fixes the boundaries — Retail up to
     ₹2,00,000, sHNI from there to ₹10,00,000, bHNI above it — so given the lot
     and the price every row follows by arithmetic. A payload that supplies
     `ipo.applications` wins; otherwise it is derived.
   - The allotment date. Under the T+3 timetable allotment falls the day after
     the issue closes and listing two days after that. A derived date is
     labelled `expected` on its face; a date the payload states is not.
*/
function moneyIn(v){
  /* Indian grouping, whole rupees — 10,14,832 rather than 1,014,832. */
  if(v == null || isNaN(v)) return '—';
  var x = Math.round(Number(v)), sign = x < 0 ? '-' : '';
  x = String(Math.abs(x));
  var last3 = x.slice(-3), rest = x.slice(0, -3);
  if(rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',';
  return sign + '₹' + rest + last3;
}
function lotPrice(ipo){
  var px = Number(ipo.issue_price);
  if(!isNaN(px) && px > 0) return px;
  /* No cut-off yet: the upper end of the band is what an application is made
     at, so it is the honest number to size a lot with. */
  var m = String(S(ipo.price_band) || '').match(/(\d[\d,]*(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d[\d,]*(?:\.\d+)?)/i);
  if(m) return parseFloat(m[2].replace(/,/g, ''));
  var one = String(S(ipo.price_band) || '').match(/(\d[\d,]*(?:\.\d+)?)/);
  return one ? parseFloat(one[1].replace(/,/g, '')) : NaN;
}
var RETAIL_CAP = 200000, SHNI_CAP = 1000000;
function lotRows(ipo){
  ipo = ipo || {};
  var given = arr(ipo.applications);
  if(given.length){
    return given.map(function(r){
      return { label: S(r.label) || S(r.application) || '', band: String(S(r.band) || S(r.label) || ''),
               lots: Number(r.lots), shares: Number(r.shares), amount: Number(r.amount) };
    }).filter(function(r){ return r.label; });
  }
  var lot = Number(ipo.lot_size), px = lotPrice(ipo);
  if(!(lot > 0) || !(px > 0)) return [];
  var per = lot * px;
  var rMax = Math.floor(RETAIL_CAP / per);
  if(rMax < 1) rMax = 1;                     /* one lot can exceed ₹2L on a big issue */
  var sMax = Math.floor(SHNI_CAP / per);
  var out = [];
  var row = function(label, band, lots){
    out.push({ label: label, band: band, lots: lots, shares: lots * lot, amount: lots * per });
  };
  row('Retail', 'r', 1);
  if(rMax > 1) row('Retail', 'r', rMax);
  if(sMax > rMax){
    row('sHNI', 's', rMax + 1);
    if(sMax > rMax + 1) row('sHNI', 's', sMax);
    row('bHNI', 'b', sMax + 1);
  }
  /* min then max within each class, which is the order the exchanges print. */
  return out;
}
function lotIsMax(rows, i){
  var r = rows[i], nx = rows[i + 1];
  return !!(nx && nx.band === r.band) ? false : (i > 0 && rows[i - 1].band === r.band);
}
function addDays(iso, d){
  var t = String(iso || '').slice(0, 10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(t)) return '';
  var dt = new Date(t + 'T12:00:00');
  if(isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + d);
  var p2 = function(v){ return (v < 10 ? '0' : '') + v; };
  return dt.getFullYear() + '-' + p2(dt.getMonth() + 1) + '-' + p2(dt.getDate());
}
function keyDates(p){
  var m = p.meta || {}, ipo = p.ipo || {};
  var close = S(m.close_date) || S(ipo.close_date);
  var allot = S(ipo.allotment_date) || S(m.allotment_date);
  var list  = S(m.listing_date) || S(ipo.listing_date);
  return {
    open:  S(m.open_date) || S(ipo.open_date),
    close: close,
    allot: allot || addDays(close, 1),
    allotDerived: !allot,
    listing: list || addDays(close, 3),
    listingDerived: !list
  };
}
function dateRail(p, lang){
  var k = keyDates(p);
  var steps = [
    ['opens', k.open, false],
    ['closes', k.close, false],
    ['allotment', k.allot, k.allotDerived],
    ['listing', k.listing, k.listingDerived]
  ].filter(function(x){ return x[1]; });
  if(steps.length < 2) return '';
  /* No "expected" marker under a derived date: it unbalanced the rail, putting
     one step a line lower than the other three. The derivation itself stays —
     allotment is the day after close and listing two days after that — and the
     payload's own dates always win when the model supplies them. */
  return '<div class="drail">' + steps.map(function(x, i){
    return '<div class="stp' + (i >= 2 ? ' dim' : '') + '"><div class="dot"></div>'
      + '<div class="lb">' + e(L(lang, x[0])) + '</div>'
      + '<div class="dt en">' + e(dmy(x[1])) + '</div></div>';
  }).join('') + '</div>';
}
function freshSplit(ipo, lang){
  var fresh = Number(ipo.fresh_cr), ofs = Number(ipo.ofs_cr);
  if(isNaN(fresh)) fresh = 0;
  if(isNaN(ofs)) ofs = 0;
  var tot = fresh + ofs;
  if(!(tot > 0)) return '';
  var fp = fresh / tot * 100, op = 100 - fp;
  /* Two colours whenever there are two parts, each sized to its own share —
     a single bar cannot show a split. A label is printed only where there is
     room for it, so a 3% sliver stays a sliver rather than overflowing. */
  var seg = function(cls, label, share){
    if(share <= 0) return '';
    return '<i class="' + cls + '" style="flex:0 0 ' + share.toFixed(2) + '%">'
      + (share >= 18 ? e(label) : '') + '</i>';
  };
  return '<div class="ssub">' + e(L(lang, 'fresh_vs_ofs')) + '</div>'
    + '<div class="fsplit">'
    + seg('a', L(lang, 'fresh') + ' ' + cr(fresh) + ' · ' + fp.toFixed(0) + '%', fp)
    + seg('b', 'OFS ' + cr(ofs) + ' · ' + op.toFixed(0) + '%', op)
    + '</div>';
}
function lotTable(p, lang, compact){
  var ipo = p.ipo || {}, rows = lotRows(ipo);
  if(!rows.length) return '';
  if(compact){
    /* One line per class — what a Retail, an sHNI and a bHNI applicant must
       each put in. The maxima belong in the long reports. */
    var seen = {}, mins = [];
    rows.forEach(function(r){ if(!seen[r.band]){ seen[r.band] = 1; mins.push(r); } });
    rows = mins;
  }
  var head = '<tr><th>' + e(L(lang, compact ? 'cls_' : 'application')) + '</th>'
    + '<th class="n">' + e(L(lang, 'lots')) + '</th>'
    + '<th class="n">' + e(L(lang, 'shares')) + '</th>'
    + '<th class="n">' + e(L(lang, 'amount')) + '</th></tr>';
  var body = rows.map(function(r, i){
    /* Retail, sHNI and bHNI are the subscription categories; they stay as
     abbreviations because that is how the exchanges print them. */
    var tag = '<span class="lotb ' + (r.band || 'r') + '">' + e(r.label) + '</span>';
    var qual = compact ? '' : ' <span class="mut">' + e(L(lang, lotIsMax(rows, i) ? 'a_max' : 'a_min')) + '</span>';
    return '<tr><td>' + tag + qual + '</td>'
      + '<td class="n">' + n(r.lots, 0) + '</td>'
      + '<td class="n">' + n(r.shares, 0) + '</td>'
      + '<td class="n">' + moneyIn(r.amount) + '</td></tr>';
  }).join('');
  return '<div class="ssub">' + e(L(lang, compact ? 'min_app' : 'app_lot')) + '</div>'
    + '<table class="mini grow"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
}
/* The rows that are facts rather than headlines, printed under the date rail.
   Exchange sits below face value, by request. */
function snapFacts(p, lang){
  var ipo = p.ipo || {}, m = p.meta || {}, pe = p.people || {};
  var rows = [
    [L(lang, 'market_cap'), cr(ipo.market_cap_cr)],
    [L(lang, 'promoter_hold'), pe.promoter_holding_pre != null
        ? pct(pe.promoter_holding_pre) + ' → ' + pct(pe.promoter_holding_post) : null],
    [L(lang, 'face_value'), ipo.face_value != null ? '₹' + n(ipo.face_value, 0) : null],
    [L(lang, 'exchanges'), S(m.exchanges) || S(m.exchange) || null]
  ].filter(function(r){ return r[1] && r[1] !== '—'; });
  if(!rows.length) return '';
  return '<table class="mini grow" style="margin-top:1.5mm">' + rows.map(function(r){
    return '<tr><td class="k">' + e(r[0]) + '</td><td class="n en">' + r[1] + '</td></tr>';
  }).join('') + '</table>';
}
function snapTiles(p, lang){
  var ipo = p.ipo || {}, m = p.meta || {}, sub = ipo.subscription || {}, g = ipo.gmp || {};
  var t = function(k, v, sml, cls){
    return '<div class="tile"' + (cls ? ' style="border-top-color:var(--teal)"' : '') + '>'
      + '<div class="k">' + e(k) + '</div>'
      + '<div class="v en"' + (cls ? ' style="color:var(--teal)"' : '') + '>' + v + '</div>'
      + '<div class="s en">' + sml + '</div></div>';
  };
  return '<div class="tiles">'
    + t(L(lang, 'price_band'), '₹' + e(S(ipo.price_band) || '—'),
        L(lang, 'issue_at') + ' ₹' + n(ipo.issue_price))
    + t(L(lang, 'issue_size'), cr(ipo.issue_size_cr),
        e(A(lang, S(m.ipo_type) || 'Mainboard')) + ' · ' + e(S(m.exchanges) || S(m.exchange) || '—'))
    + t(L(lang, 'subscription'), sub.overall != null ? n(sub.overall, 1) + '×' : '—',
        'QIB ' + n(sub.qib, 2) + '× · Retail ' + n(sub.retail, 2) + '×')
    + t(L(lang, 'gmp'), g.value != null ? (g.value > 0 ? '+' : '') + '₹' + n(g.value) : '—',
        pct(g.pct) + ' · ' + L(lang, 'unofficial'), 1)
    + '</div>';
}
/* The whole section. `compact` is the Investment Summary's shorter form. */
/* The Investment Summary's price-band tile used to repeat "issue at ₹X", which
   the band already implies. It carries the lot and what one lot costs instead —
   the first number a retail reader actually needs. */
function vLotSub(p, lang){
  var ipo = p.ipo || {}, rows = lotRows(ipo);
  var first = rows[0];
  if(!first) return L(lang, 'issue_at') + ' ₹' + n(ipo.issue_price);
  return L(lang, 'lot') + ' ' + n(first.shares, 0) + ' · ' + moneyIn(first.amount);
}
/* Market cap and promoter holding, under the date rail, by request. */
function vGlanceFacts(p, lang){
  var ipo = p.ipo || {}, pe = p.people || {};
  var rows = [
    [L(lang, 'market_cap'), cr(ipo.market_cap_cr)],
    [L(lang, 'promoter_hold'), pe.promoter_holding_pre != null
        ? pct(pe.promoter_holding_pre) + ' → ' + pct(pe.promoter_holding_post) : null]
  ].filter(function(r){ return r[1] && r[1] !== '—'; });
  if(!rows.length) return '';
  return '<table class="mini grow" style="margin-top:1mm">' + rows.map(function(r){
    return '<tr><td class="k">' + e(r[0]) + '</td><td class="n en">' + r[1] + '</td></tr>';
  }).join('') + '</table>';
}
/* `compact` is the Investment Summary's shorter form; `part` is 'head' (tiles
   and the split bar) or 'tail' (dates, facts and the lot ladder) for a document
   that may need to break the section across two pages. */
function snapshotV2(p, lang, compact, part){
  var ipo = p.ipo || {};
  var note = (S(ipo.structure_verdict) || S(ipo.structure_note))
    ? '<div class="note' + (/exit/i.test(S(ipo.structure_verdict)) ? ' bad' : '') + '" style="margin-top:2.5mm"><b>'
      + e(A(lang, tr(p, lang, ipo.structure_verdict))) + '</b> '
      + e(pick(p, lang, 'ipo.structure_note', ipo.structure_note)) + '</div>'
    : '';
  /* Both columns are flex boxes and both tables grow, so the fact table on the
     left and the lot table on the right finish on the same line however many
     rows each happens to have. Left to themselves they ended at different
     heights and the section read as two loose panels. */
  var left = '<div class="snapcol"><div class="ssub">' + e(L(lang, 'key_dates')) + '</div>'
    + dateRail(p, lang) + snapFacts(p, lang) + '</div>';
  var right = '<div class="snapcol">' + lotTable(p, lang, compact) + '</div>';
  var head = snapTiles(p, lang)
    + (compact ? '' : '<div style="margin-top:2.5mm">' + freshSplit(ipo, lang) + '</div>');
  var tail = '<div class="grid2 snapgrid"' + (part === 'tail' ? '' : ' style="margin-top:2.5mm"') + '>'
    + left + right + '</div>' + (compact ? '' : note);
  if(part === 'head') return head;
  if(part === 'tail') return tail;
  return head + tail;
}

function cover(p, lang, docTitle, pages){
  var v = p.verdict||{}, m = p.meta||{}, ipo = p.ipo||{};
  var sc = v.scores||{}, bands = v.score_bands||{};
  /* The old `snap` array is gone with the table it fed; snapshotV2 reads the
     payload directly. */
  var snapUnused = [
    [L(lang,'issue_period'), e(dmy(m.open_date)||'—')+' — '+e(dmy(m.close_date)||'—')],
    [L(lang,'price_band'), '₹'+e(ipo.price_band||'—')+' · '+L(lang,'issue_at')+' ₹'+n(ipo.issue_price)],
    [L(lang,'issue_size'), cr(ipo.issue_size_cr)+' · '+L(lang,'fresh')+' '+cr(ipo.fresh_cr)+' · OFS '+cr(ipo.ofs_cr)],
    [L(lang,'subscription'), (ipo.subscription&&ipo.subscription.overall!=null? n(ipo.subscription.overall,1)+'×':'—')
      + (ipo.subscription&&ipo.subscription.qib!=null?' · QIB '+n(ipo.subscription.qib,2)+'×':'')
      + (ipo.subscription&&ipo.subscription.retail!=null?' · Retail '+n(ipo.subscription.retail,2)+'×':'')],
    [L(lang,'gmp'), (ipo.gmp&&ipo.gmp.value!=null? '₹'+n(ipo.gmp.value)+' ('+pct(ipo.gmp.pct)+')':'—')+' — '+L(lang,'unofficial')],
    [L(lang,'market_cap'), cr(ipo.market_cap_cr)],
    [L(lang,'promoter_hold'), p.people&&p.people.promoter_holding_pre!=null
        ? pct(p.people.promoter_holding_pre)+' → '+pct(p.people.promoter_holding_post)+' '+L(lang,'post_issue') : '—'],
    [L(lang,'listing'), e(dmy(m.listing_date)||'—')+' · '+e(m.exchanges||'NSE, BSE')]
  ];
  var inner =
    '<div style="height:7mm"></div>'
    + '<div class="eyebrow en">'+EN(e(docTitle))+' &nbsp;·&nbsp; '+e(A(lang,m.ipo_type||'Mainboard'))+' &nbsp;·&nbsp; '+e(L(lang,'india'))+'</div>'
    + '<h1 class="en" style="margin-top:2mm">'+EN(e(m.company||''))+'</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">'+sectorHtml(p,lang)
      + (m.sector?' &nbsp;·&nbsp; ':'')+e(dmy(m.analysis_datetime))
      /* X3 / E1 — what this analysis was built on, before anything built on it.
         The Executive Summary is a fixed four pages, so there it rides on the
         line that already exists; the longer reports give it its own. */
      + (pages <= 4 ? ' &nbsp;·&nbsp; ' + e(L(lang,'prov_stamp')) + ' '
          + e(L(lang, (p.sources||{}).rhp_read === true ? 'prov_rhp_yes' : 'prov_rhp_no')) : '')
      + '</div>'
    + (pages <= 4 ? '' : provStamp(p, lang))
    + '<div style="height:2.5mm;background:var(--teal);width:26mm;border-radius:1mm;margin:4mm 0 5mm"></div>'
    + '<div class="vb"><div class="h">'+e(L(lang,'verdict_h'))+'</div><div class="c">'
      + '<div class="v">'+e(pick(p,lang,'verdict.headline', v.headline))+'</div>'
      + '<div class="lead" style="margin-top:2mm">'+e(pick(p,lang,'verdict.one_liner', v.one_liner))+'</div>'
      + '</div></div>'
    + '<div class="tiles" style="margin-top:5mm">'
      + [['ipo_quality','/100'],['long_term','/100'],['listing_gain','/100']].map(function(t){
          return '<div class="tile"><div class="k">'+e(L(lang,t[0]))+'</div><div class="v">'+n(sc[t[0]],1)
            +'<small>'+t[1]+'</small></div><div class="s">'+e(A(lang, bands[t[0]]||bandOf(sc[t[0]])))+'</div></div>';
        }).join('')
      /* 4th tile, by request: the grey-market quote, in rupees with the premium
         to the issue price beside it, and flagged on its face as a street
         number rather than an exchange one. */
      + gmpTile(ipo, lang)
      + '<div class="tile"><div class="k">'+e(L(lang,'allocation'))+'</div><div class="v">'
        + e(v.allocation_band||'—')+'</div><div class="s">'+e(L(lang,'of_portfolio'))+'</div></div>'
    + '</div>'
    + sec('01', L(lang,'thesis'))
    + '<div class="lead">'+arr(pick(p,lang,'verdict.thesis', arr(v.thesis))).map(function(t){
        return '<p style="margin-bottom:1.6mm">'+e(t)+'</p>'; }).join('')+'</div>'
    /* Section 02 used to be a two-column parameter/detail table, eight rows
       deep, which is the slowest way to read eight numbers. It is the tile
       band, the fresh/OFS split, the date rail and the application lot table
       now — the same section 02 the institutional report prints, so a reader
       moving between the documents meets one layout. */
    + sec('02', L(lang,'snapshot'))
    + snapshotV2(p, lang)
    + '<div class="grow"></div>';
  return page(p, 1, pages, L(lang,'pg_verdict'), inner, lang, docTitle);
}

/* ============================ REPORT ============================ */
/* A payload that lost sections to truncation must still render. Every renderer
   normalises first, so a missing block becomes an empty one rather than a
   thrown error that leaves the user with no documents at all. */
function safePayload(p){
  p = (p && typeof p === 'object') ? p : {};
  p.meta = p.meta || {};
  p.verdict = p.verdict || {};
  p.verdict.scores = p.verdict.scores || {};
  p.verdict.score_bands = p.verdict.score_bands || {};
  p.ipo = p.ipo || {};
  p.company = (p.company && typeof p.company === 'object') ? p.company : {};
  p.financials = p.financials || {};
  p.people = p.people || {};
  p.decision = p.decision || {};
  p.score_lines = p.score_lines || {};
  p.score_basis = p.score_basis || {};
  p.gu = p.gu || {};
  p.meta = p.meta || {};
  if(!S(p.meta.company)) p.meta.company = S(p.meta.short_name) || S(p.meta.sector) || 'Run';
  if(!S(p.meta.short_name)) p.meta.short_name = S(p.meta.company);
  escalateLitigation(p);
  linkSectorsAndProducts(p);
  return p;
}

/* Many issuers publish one revenue split, not two. When only the product list
   carries shares, the sector chart used to come out empty beside a populated
   products table — the same numbers, one of them thrown away. Either side now
   fills from the other. */
function linkSectorsAndProducts(p){
  var c = p.company || {};
  var segs = arr(c.sectors), prods = arr(c.products);
  function hasPct(list){ return list.some(function(x){ return x && x.revenue_pct != null; }); }
  if(!hasPct(segs) && hasPct(prods)){
    c.sectors = prods.filter(function(x){ return x.revenue_pct != null; })
      .map(function(x){ return { name:x.name, revenue_pct:x.revenue_pct,
                                 growth_pct:null, note:x.growth_note || x.margin_profile }; });
  } else if(!hasPct(prods) && hasPct(segs) && prods.length === 0){
    c.products = segs.filter(function(x){ return x.revenue_pct != null; })
      .map(function(x){ return { name:x.name, what_it_is:x.note, customers:'',
                                 revenue_pct:x.revenue_pct, growth_note:'',
                                 margin_profile:'Not disclosed' }; });
  }
}

/* A disputed demand worth more than a tenth of net worth is a red flag whether
   or not the model chose to call it one. The app adds it so it cannot be
   talked down, and it is marked as added by the app rather than by the tool. */
function escalateLitigation(p){
  var lit = (p.deep && p.deep.litigation) || {};
  var pctNW = Number(lit.pct_of_net_worth);
  if(!isFinite(pctNW) || pctNW < 10) return;
  p.decision = p.decision || {};
  var flags = p.decision.red_flags = arr(p.decision.red_flags);
  var already = flags.some(function(x){
    return /litigation|dispute|demand|tax|gst/i.test(S(x.flag) + ' ' + S(x.evidence)); });
  if(already) return;
  var total = lit.disputed_total_cr != null ? '₹' + n(lit.disputed_total_cr) + ' cr' : 'The disputed amount';
  flags.unshift({
    flag: 'Disputed demands are large against net worth',
    evidence: total + ' under dispute, ' + n(pctNW, 1) + '% of net worth'
            + (lit.pct_of_pat != null ? ' and ' + n(lit.pct_of_pat, 1) + '% of annual profit' : '')
            + '. Flagged automatically from the litigation record.',
    severity: pctNW >= 25 ? 'CRITICAL' : 'HIGH'
  });
}

/* The 100-point score, rendered once and used by both the company report and
   the institutional report. They had two implementations that drifted apart;
   sharing one means a change lands in both and they cannot disagree again.
   Gauge and block bars on the left, spider on the right, then the line items in
   a two-column grid with the basis carried inline. */
/* `compact` drops the 28-item grid and the how-to-read note, leaving the gauge,
   the radar and the seven block bars. The executive summary is six pages and
   the per-item breakdown is what the Score Card document exists for; printing
   it twice costs half a page here to say the same thing. */
/* A group heading, the same one the institutional report uses, so the two
   documents announce their sections identically. */
function grpHead(lang, key){
  return '<div class="ir-grp" style="margin:0 0 3mm"><div class="ir-grph">'
       + e(L(lang, key)) + '</div></div>';
}

/* The five pillars the report is organised into. The sections themselves are
   unchanged — this names the argument they add up to, so a reader can see
   where they are in it rather than working through forty-odd numbered
   headings with no structure over them. blocksFromBody already reads an
   ir-grp as a group in the contents, so each pillar appears there too. */
function pillarHead(title){
  return '<div class="ir-grp" style="margin:0 0 3mm"><div class="ir-grph">'
       + e(String(title).toUpperCase()) + '</div></div>';
}

/* Build 40: how the figures were checked. Against the company's filing, where
   the person brought one (the filing wins and the research's figure is shown
   beside it); against a second research tool; and for sense. */
function eqChecks(c, p){
  var out = '', unit = moneyUnit(p) || '';
  var fcs = arr(c.filedCheck), last = fcs[fcs.length - 1];
  var fmt = function(field, v){ return v == null ? '&mdash;' : (/^eps/.test(field) ? '₹' + n(v, 2) : n(v, 2)); };
  if(last){
    out += '<p>Set against the company’s own filing (' + e(S(last.source)) + ', read ' + e(dmy(last.at)) + '): '
      + last.agree + ' of ' + last.compared + ' figures agree within 1%'
      + (last.differ ? ', <b>' + last.differ + (last.differ === 1 ? ' differs' : ' differ') + '</b> and the filed figure is used' : '')
      + (last.added ? ', and ' + last.added + ' were added from the filing' : '') + '.</p>';
    var rows = arr(last.rows).filter(function(r){ return r.status !== 'agrees'; }).slice(0, 24);
    if(rows.length) out += tbl(['Period','Figure (' + unit + ')','Research','Filed','Difference'], rows.map(function(r){
      return { cells:[e(S(r.period)), e(S(r.name)), fmt(r.field, r.ai), '<b>' + fmt(r.field, r.filed) + '</b>',
        r.diffPct == null ? '<span class="mut">added</span>' : '<span class="' + (Math.abs(r.diffPct) > 1 ? 'neg' : '') + '">' + n(r.diffPct, 1) + '%</span>'] };
    }), { num:[2,3,4] });
  } else {
    out += '<p class="mut">No filing was brought to check these figures against. They are the research tool’s, checked only for arithmetic and sense.</p>';
  }
  /* Build 46: the published statements (Screener.in, Groww) beside the research. */
  var xc = c.crossCheck;
  if(xc && arr(xc.rows).length){
    var srcs = arr(xc.sources), keys = srcs.map(function(s){ return s.key; });
    out += '<p style="margin-top:2mm">Set against the published statements on ' + srcs.map(function(s){ return e(S(s.name)) + ' (' + e(S(s.basis)) + ')'; }).join(' and ')
      + (xc.fetchedAt ? ', fetched ' + e(dmy(xc.fetchedAt)) : '') + ': <b>' + xc.agree + ' of ' + xc.compared + '</b> figures agree within 2%'
      + (xc.differ ? '; <b>the research differs on ' + xc.differ + '</b>' : '')
      + (xc.sourcesDiffer ? '; on ' + xc.sourcesDiffer + ' the sources disagree with each other, so the research is not judged' : '') + '.</p>';
    var shown = arr(xc.rows).filter(function(x){ return x.status !== 'agrees'; });
    var stCell = function(x){ return x.status === 'research differs' ? '<span class="neg">Research differs ' + (x.diffPct > 0 ? '+' : '') + n(x.diffPct, 1) + '%</span>'
      : x.status === 'sources differ' ? '<span class="mut">Sources differ (' + n(x.spread, 1) + '%)</span>' : '<span class="mut">' + e(S(x.status)) + '</span>'; };
    if(shown.length) out += tbl(['Period','Figure (' + unit + ')','Research'].concat(srcs.map(function(s){ return e(S(s.name)); })).concat(['Verdict']),
      shown.slice(0, 24).map(function(x){ return { cells:[e(S(x.period)), e(S(x.name)), fmt(x.field, x.research)]
        .concat(keys.map(function(k){ return fmt(x.field, x.sources[k] == null ? null : x.sources[k]); })).concat([stCell(x)]) }; }), { num:[2,3,4] });
    else out += '<p class="mut">Every figure compared agrees.</p>';
    out += '<div class="mut" style="margin-top:1mm">These sites compile the filed statements; they are a cross-check and do not replace the research’s figures. Only a filing does.</div>';
  }
  var ss = c.secondSource;
  if(ss && arr(ss.rows).length){
    out += '<p style="margin-top:2mm">A second research tool' + (S(ss.tool) ? ' (' + e(S(ss.tool)) + ')' : '') + ' looked up the figures that drive the target on its own: '
      + ss.agree + ' agree within 2%' + (ss.differ ? ', <b>' + ss.differ + (ss.differ === 1 ? ' differs' : ' differ') + '</b>' : '') + '.</p>'
      + tbl(['Figure','Period','Research','Second source','Difference','Source'], arr(ss.rows).map(function(r){
          return { cells:[e(S(r.name)), e(S(r.period)), fmt(r.field, r.ai), fmt(r.field, r.second),
            r.diffPct == null ? '<span class="mut">' + e(S(r.status)) + '</span>' : '<span class="' + (r.status === 'differs' ? 'neg' : '') + '">' + n(r.diffPct, 1) + '%</span>',
            e(S(r.source)) + (S(r.date) ? ', ' + e(S(r.date)) : '')] };
        }), { num:[2,3,4] });
  }
  var sc = arr(c.senseChecks);
  out += sc.length
    ? '<p style="margin-top:2mm"><b>' + sc.length + ' figure' + (sc.length === 1 ? '' : 's') + ' failed a sense check:</b></p>'
      + tbl(['Period','Finding','Why'], sc.slice(0, 15).map(function(x){ return { cells:[e(S(x.period)), e(S(x.what)), e(S(x.why))] }; }))
    : '<p style="margin-top:2mm">Every reported figure passed the sense checks: profit ties to tax, EPS to shares, assets to equity and liabilities, margins and tax rates in range.</p>';
  return out;
}

/* ===================== Build 42: coverage between reports ===================== */
function eqCallsFor(sym){
  try{ return (typeof window !== 'undefined' && typeof window.callsFor === 'function') ? arr(window.callsFor(sym)) : []; }catch(e){ return []; }
}
/* Two years of price, our target and the bear case as level lines, and the
   points where past calls were made. */
function figPriceTarget(c){
  var K = CH_(), ph = c && c.priceHistory, call = c && c.call;
  if(!K || !ph || !arr(ph.closes).length || !call) return '';
  var cl = arr(ph.closes), dt = arr(ph.dates);
  var step = Math.max(1, Math.ceil(cl.length / 104));
  var idx = []; for(var i = 0; i < cl.length; i += step) idx.push(i);
  if(idx[idx.length - 1] !== cl.length - 1) idx.push(cl.length - 1);
  var cats = idx.map(function(i, k){ var d = S(dt[i]); return (k % 13 === 0 || k === idx.length - 1) && d ? d.slice(0, 7) : ''; });
  var series = [{ name:'Price', values: idx.map(function(i){ return cl[i]; }) },
    { name:'Target ₹' + n(call.target,0), values: idx.map(function(){ return call.target; }), dashed:true, color:'#1E7A47' }];
  if(isNum_(call.bear)) series.push({ name:'Bear case ₹' + n(call.bear,0), values: idx.map(function(){ return call.bear; }), dashed:true, color:'#B03A2E' });
  var gap = (call.target / cl[cl.length - 1] - 1) * 100;
  return K.lines({ title:(S(c.name) || S(c.symbol)) + ': price against our target', source:'Prices: ' + (S(ph.source) || 'the price feed') + '; target computed by the application',
    categories:cats, series:series, unit:'₹', wide:true, yFmt:function(v){ return n(v,0); },
    note:'The last close is ' + n(cl[cl.length - 1],2) + '; the target of ' + n(call.target,2) + ' is ' + (gap >= 0 ? n(gap,1) + '% above it' : n(-gap,1) + '% below it') + '. Rating: ' + e(S(call.rating)) + '.' });
}
function eqCallHistory(c){
  var h = eqCallsFor(c.symbol);
  if(!h.length) return '';
  var rows = h.map(function(x, i){
    var pr = h[i - 1];
    var ch = !pr ? 'Initiated' : pr.rating !== x.rating ? pr.rating + ' → ' + x.rating : x.target > pr.target ? 'Target raised' : x.target < pr.target ? 'Target cut' : 'Reiterated';
    return { cells:[e(String(dmy(x.at)).slice(0, 10)), e(S(x.rating)), '₹' + n(x.target,2), '₹' + n(x.price,2), (x.upsidePct >= 0 ? '+' : '') + n(x.upsidePct,1) + '%', e(ch)] };
  }).reverse();
  return tbl(['Date','Rating','Target','Price then','Upside then','Change'], rows, { num:[2,3,4] })
    + '<div class="mut" style="margin-top:1.5mm">Every call the application has recorded for this company, newest first. Ratings by the bands: Buy above +15%, Hold −5% to +15%, Reduce −15% to −5%, Sell below −15%.</div>';
}
/* Build 45: how our own estimates moved, from the recorded calls. */
function eqEstimateTrail(c){
  var t = null;
  try{ t = (typeof window !== 'undefined' && window.EQ && window.EQ.calls && window.EQ.calls.estimateTrail && typeof window.allCalls === 'function')
    ? window.EQ.calls.estimateTrail(window.allCalls(), c.symbol) : null; }catch(e2){ t = null; }
  if(!t || !t.available) return '';
  var pc = function(v){ return v == null ? '' : ' <span class="' + (v < 0 ? 'neg' : 'pos') + '" style="font-size:.9em">(' + (v >= 0 ? '+' : '') + n(v,1) + '%)</span>'; };
  var rows = t.rows.map(function(x){ return { cells:[e(String(dmy(x.at)).slice(0, 10)), e(S(x.rating)), '₹' + n(x.target,2)]
    .concat(x.cells.map(function(k){ return k.eps == null ? '&mdash;' : '₹' + n(k.eps,2) + pc(k.changePct); })) }; }).reverse();
  var dr = arr(t.drift).filter(function(d){ return d.changePct != null; });
  /* Build 48: the same trail drawn, once there are two versions to join. */
  var K = CH_(), chart = '';
  if(K && t.rows.length >= 2){
    chart = K.lines({ title:(S(c.name) || S(c.symbol)) + ': our EPS estimates, version by version', source:'Driver model of each saved version; computed by the application',
      categories:t.rows.map(function(x){ return String(dmy(x.at)).slice(0, 10); }), unit:'₹ a share', yFmt:function(v){ return n(v,0); },
      series:t.years.map(function(fy, j){ return { name:'FY' + String(fy).replace(/^FY/, '') + 'E', values:t.rows.map(function(x){ return x.cells[j].eps; }) }; }) });
  }
  return chart + tbl(['Date','Rating','Target'].concat(t.years.map(function(y){ return 'EPS ' + e(y) + 'E'; })), rows, { num:[2].concat(t.years.map(function(_, i){ return 3 + i; })) })
    + '<div class="mut" style="margin-top:1.5mm">The driver model’s earnings per share in each version of the research, newest first; in brackets, the change from the version before.'
    + (dr.length ? ' Since the first version: ' + dr.map(function(d){ return e(d.fy) + 'E ' + (d.changePct >= 0 ? '+' : '') + n(d.changePct,1) + '%'; }).join(', ') + '.' : '') + '</div>';
}
function eqRisksToCall(c){
  var r = c.risksToCall; if(!r) return '';
  var rows = [];
  arr(r.upside).forEach(function(x){ if(S(x.risk)) rows.push({ cells:['<span class="pos">Upside</span>', e(S(x.risk)), isNum_(x.valuePerShare) ? '₹' + n(x.valuePerShare,2) : '&mdash;'] }); });
  arr(r.downside).forEach(function(x){ if(S(x.risk)) rows.push({ cells:['<span class="neg">Downside</span>', e(S(x.risk)), isNum_(x.valuePerShare) ? '₹' + n(x.valuePerShare,2) : '&mdash;'] }); });
  return rows.length ? tbl(['Way','What would move the target','Value a share'], rows, { num:[2] }) : '';
}
function eqResultLines(rn, unit){
  var NAME = { revenue:'Revenue', ebitda:'EBITDA', netProfit:'Net profit', epsDiluted:'EPS, diluted (₹)' };
  var pc = function(v){ return v == null ? '&mdash;' : '<span class="' + (v < 0 ? 'neg' : '') + '">' + (v >= 0 ? '+' : '') + n(v,1) + '%</span>'; };
  return tbl([e(rn.quarter) + (rn.filed ? ' (filed)' : rn.published ? ' (published, ' + e(S(rn.published)) + ')' : '') + ' · ' + e(unit), 'Actual', 'Year on year', 'Quarter on quarter', 'Our estimate', 'Against it', 'Consensus', 'Against it'],
    arr(rn.lines).map(function(l){ return { cells:[NAME[l.key] || l.key, n(l.actual,2), pc(l.yoyPct), pc(l.qoqPct), l.estimate == null ? '&mdash;' : n(l.estimate,2), pc(l.vsEstimatePct), l.consensus == null ? '&mdash;' : n(l.consensus,2), pc(l.vsConsensusPct)] }; }),
    { num:[1,2,3,4,5,6,7] });
}
/* Build 49: a quarter taken from the published statements, not the research. */
function eqPublishedNote(rn){
  return rn && rn.published ? '<p class="note">' + e(rn.quarter) + ' is not in the research yet: its figures are the published statements (' + e(S(rn.published))
    + '), fetched by the daily job, and are a cross-check until the research is updated or the exchange filing is brought in.</p>' : '';
}
function eqResultsBlock(c, p){
  var rn = c.resultNote; if(!rn || !rn.available) return '';
  var unit = moneyUnit(p) || '';
  var nx = rn.next || {}, est = nx.estimate || {};
  return eqPublishedNote(rn) + '<p>The latest reported quarter is <b>' + e(rn.quarter) + '</b>: ' + (rn.verdict === 'beat' || rn.verdict === 'miss' || rn.verdict === 'in line'
      ? 'net profit was <b>' + e(rn.verdict) + '</b> against ' + e(rn.verdictOn) + '.' : 'it is ' + e(rn.verdict) + '.') + '</p>'
    + eqResultLines(rn, unit)
    + '<p style="margin-top:2mm"><b>Next: ' + e(S(nx.quarter)) + '</b>' + (nx.date ? ', due ' + e(S(nx.date)) : '') + '. Our estimate: revenue '
      + (isNum_(est.revenue) ? n(est.revenue,0) : '&mdash;') + ', EBITDA ' + (isNum_(est.ebitda) ? n(est.ebitda,0) : '&mdash;') + ', net profit '
      + (isNum_(est.netProfit) ? n(est.netProfit,0) : '&mdash;') + ' (' + e(unit) + '; ' + e(S(est.revenueBasis)) + ').'
      + (nx.consensus && isNum_(nx.consensus.netProfit) ? ' Consensus net profit ' + n(nx.consensus.netProfit,0) + '.' : '') + '</p>';
}
function eqGuidance(c){
  var g = arr(c.guidance).filter(function(x){ return S(x.item); }); if(!g.length) return '';
  var met = g.filter(function(x){ return /met/i.test(S(x.status)); }).length, missed = g.filter(function(x){ return /miss/i.test(S(x.status)); }).length;
  return '<p>Management met ' + met + ' and missed ' + missed + ' of the ' + (met + missed) + ' targets that have come due' + (g.length > met + missed ? '; ' + (g.length - met - missed) + ' are pending' : '') + '.</p>'
    + tbl(['Said','Promise','Target','Outcome','Status'], g.map(function(x){ return { cells:[e(S(x.said)), e(S(x.item)), e(S(x.target)), e(S(x.outcome)),
      '<span class="' + (/miss/i.test(S(x.status)) ? 'neg' : /met/i.test(S(x.status)) ? 'pos' : 'mut') + '">' + e(S(x.status)) + '</span>'] }; }));
}
function eqCredit(c){
  var r = arr(c.creditRating).filter(function(x){ return S(x.rating); }); if(!r.length) return '';
  return tbl(['Agency','Instrument','Rating','Outlook','Action','Date'], r.map(function(x){ return { cells:[e(S(x.agency)), e(S(x.instrument)), '<b>' + e(S(x.rating)) + '</b>', e(S(x.outlook)), e(S(x.action)), e(S(x.date))] }; }))
    + (r.some(function(x){ return S(x.rationale); }) ? '<div class="note">' + r.filter(function(x){ return S(x.rationale); }).map(function(x){ return e(S(x.agency)) + ': ' + e(S(x.rationale)); }).join(' · ') + '</div>' : '');
}
function eqOwnDetail(c){
  var o = c.ownershipDetail; if(!o) return '';
  var out = '';
  if(isNum_(o.pledgePct)) out += '<p>Promoter shares pledged: <b>' + n(o.pledgePct,2) + '%</b>' + (S(o.asOf) ? ' (' + e(S(o.asOf)) + ')' : '') + '.</p>';
  if(arr(o.mfSchemes).length) out += tbl(['Mutual-fund scheme','Holding','Change in the quarter'], arr(o.mfSchemes).map(function(x){ return { cells:[e(S(x.scheme)), n(x.pct,2) + '%', isNum_(x.changeQoQ) ? (x.changeQoQ >= 0 ? '+' : '') + n(x.changeQoQ,2) + ' pts' : '&mdash;'] }; }), { num:[1,2] });
  var deals = arr(o.bulkDeals).map(function(x){ return { cells:[e(S(x.date)), 'Bulk or block deal', e(S(x.party)), e(S(x.side)), isNum_(x.shares) ? n(x.shares,0) + ' shares at ₹' + n(x.price,2) : ''] }; })
    .concat(arr(o.insiderTrades).map(function(x){ return { cells:[e(S(x.date)), 'Insider', e(S(x.person)), e(S(x.side)), isNum_(x.valueCr) ? '₹' + n(x.valueCr,2) + ' Crs' : ''] }; }));
  if(deals.length) out += tbl(['Date','Kind','Who','Side','Size'], deals);
  return out;
}
function eqEsg(c){
  var g = c.esgBrsr; if(!g || !S(g.reportYear)) return '';
  var rows = [['Scope 1 emissions (tCO₂e)', g.scope1], ['Scope 2 emissions (tCO₂e)', g.scope2], ['Energy from renewables', g.renewableEnergyPct, '%'],
    ['Water used (kilolitres)', g.waterKl], ['Women on the board', g.womenOnBoardPct, '%'], ['Lost-time injury frequency rate', g.ltifr]]
    .filter(function(x){ return isNum_(x[1]); }).map(function(x){ return { cells:[x[0], n(x[1], x[2] ? 1 : 0) + (x[2] || '')] }; });
  return (rows.length ? tbl(['From the BRSR, ' + e(S(g.reportYear)), 'Reading'], rows, { num:[1] }) : '')
    + (arr(g.controversies).filter(function(x){ return S(x); }).length ? '<div class="note"><b>Controversies:</b> ' + arr(g.controversies).filter(function(x){ return S(x); }).map(function(x){ return e(S(x)); }).join('; ') + '</div>' : '');
}

/* The result note: two to four pages on the quarter, the next one, and what
   it does to the call. */
function buildResultNote(p, lang){
  lang = lang || 'en';
  var rep = eqRep(p), c = eqCo(p, (p && p.companyIndex) || 0), out = '', no = 0;
  function S3(t){ no += 1; return sec(no < 10 ? '0' + no : String(no), t); }
  var rn = c.resultNote || {}, call = c.call;
  var leadIn = '<div style="height:3mm"></div><div class="eyebrow en">Result Note &nbsp;·&nbsp; ' + e(S(rn.quarter) || 'latest quarter') + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:14.3pt">' + EN(e(S(c.name) || S(c.symbol))) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + e(S(c.symbol)) + ' &nbsp;·&nbsp; ' + e(dmy(new Date().toISOString())) + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + (call ? '<div class="vb"><div class="h">The call</div><div class="c"><div class="v">' + e(S(call.rating)) + ' · target ₹' + n(call.target,2)
      + ' · price ₹' + n(call.price,2) + ' · ' + (call.upsidePct >= 0 ? '+' : '') + n(call.upsidePct,1) + '%</div>'
      + '<div class="lead" style="margin-top:2mm">' + (rn.available ? ((rn.verdict === 'beat' || rn.verdict === 'miss' || rn.verdict === 'in line')
          ? 'Net profit for ' + e(rn.quarter) + ' was a ' + e(rn.verdict) + ' against ' + e(rn.verdictOn) + '.'
          : e(rn.quarter) + ' is not judged beat or miss: the research gave no consensus for it, and the company’s quarterly pattern could not be read.') : e(S(rn.reason))) + '</div></div></div>' : '');
  if(rn.available){
    out += S3('The quarter') + eqPublishedNote(rn) + eqResultLines(rn, moneyUnit(p) || '');
    var re = c.operating && c.operating.recentEvent;
    if(re && arr(re.highlights).length) out += S3('What the company said') + eqList(re.highlights)
      + (S(re.nextQuarterGuidance) ? '<p><b>Guidance for the next quarter:</b> ' + e(S(re.nextQuarterGuidance)) + '</p>' : '');
    out += S3('The next quarter') + eqResultsBlock(c, p).replace(/^[\s\S]*?(<p style="margin-top:2mm">)/, '$1');
  }
  var gd = eqGuidance(c); if(gd) out += S3('Guidance given and delivered') + gd;
  var er = arr(c.operating && c.operating.estimateRevisions);
  if(er.length) out += S3('Estimate revisions') + tbl(['Estimate','Now','Earlier','As of','Source'], er.map(function(x){ return { cells:[e(S(x.item)), n(x.now,2), n(x.earlier,2), e(S(x.earlierAsOf)), e(S(x.source))] }; }), { num:[1,2] });
  var hist = eqCallHistory(c); if(hist) out += S3('Rating and target history') + hist;
  var etr2 = eqEstimateTrail(c); if(etr2) out += S3('How our estimates moved') + etr2;
  var fp = figPriceTarget(c); if(fp) out += S3('Price against our target') + fp;
  var rc = eqRisksToCall(c); if(rc) out += S3('Risks to our call') + rc;
  if(!out) out = S3('The quarter') + '<p class="mut">The research has no quarterly results yet. Bring the filed results with “Filed figures”, or update the research.</p>';
  var built = blocksFromBody(out);
  return packDoc(p, lang, { B: built.B, TITLES: built.TITLES, leadIn: leadIn, runHead: 'Result Note', docName: 'Result Note',
    shellTitle: (S(c.name) || S(c.symbol)) + ' — Result Note', toc: false, noContents: true, seedPages: 4, maxPages: 4 });
}

/* One page: the call, the case in three lines, the key figures and the price. */
function buildTearSheetDoc(p, lang){
  lang = lang || 'en';
  var c = eqCo(p, (p && p.companyIndex) || 0), call = c.call, out = '', no = 0;
  function S3(t){ no += 1; return sec(no < 10 ? '0' + no : String(no), t); }
  var th = arr(c.thesis).slice(0, 3);
  var leadIn = '<div style="height:3mm"></div><div class="eyebrow en">Tear Sheet</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:14.3pt">' + EN(e(S(c.name) || S(c.symbol))) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + e(S(c.symbol)) + (c.sector ? ' · ' + e(S(c.sector)) : '') + ' &nbsp;·&nbsp; ' + e(dmy(new Date().toISOString())) + '</div>'
    + (call ? '<div class="vb" style="margin-top:3mm"><div class="h">The call</div><div class="c"><div class="v">' + e(S(call.rating)) + ' · target ₹' + n(call.target,2)
      + ' · price ₹' + n(call.price,2) + ' · ' + (call.upsidePct >= 0 ? '+' : '') + n(call.upsidePct,1) + '%</div>'
      + '<div class="lead" style="margin-top:2mm">Bear ₹' + n(call.bear,0) + ' · bull ₹' + n(call.bull,0) + '</div></div></div>' : '');
  if(th.length) out += S3('The case in three lines') + eqList(th);
  var ann = arr(c.financials && c.financials.annual).slice().sort(function(a, b){ return S(a.period) < S(b.period) ? -1 : 1; }).slice(-3);
  if(ann.length) out += S3('Key figures') + tbl([e(moneyUnit(p) || '')].concat(ann.map(function(r){ return e(S(r.period)); })),
    [['Revenue','revenue'],['EBITDA','ebitda'],['Net profit','netProfit'],['EPS, diluted (₹)','epsDiluted']].map(function(d){
      return { cells:[d[0]].concat(ann.map(function(r){ return isNum_(r[d[1]]) ? n(r[d[1]],2) : '&mdash;'; })) }; }), { num:[1,2,3] });
  var fp = figPriceTarget(c); if(fp) out += S3('Price against our target') + fp;
  var cat = arr(c.catalysts).slice(0, 3);
  if(cat.length) out += S3('Catalysts') + tbl(['Event','When'], cat.map(function(x){ return { cells:[e(S(x.event)), e(S(x.expectedWindow))] }; }));
  var rk = arr(c.risks).slice(0, 3);
  if(rk.length) out += S3('Main risks') + eqList(rk.map(function(r){ return S(r.risk); }));
  var built = blocksFromBody(out);
  return packDoc(p, lang, { B: built.B, TITLES: built.TITLES, leadIn: leadIn, runHead: 'Tear Sheet', docName: 'Tear Sheet',
    shellTitle: (S(c.name) || S(c.symbol)) + ' — Tear Sheet', toc: false, noContents: true, seedPages: 2, maxPages: 2 });
}

function eqDisclosures(c, p){
  var call = c.call, ph = c.priceHistory, fc = arr(c.filedCheck).slice(-1)[0];
  var all = []; try{ all = (typeof window !== 'undefined' && typeof window.allCalls === 'function') ? arr(window.allCalls()) : []; }catch(e){}
  var latest = {}; all.forEach(function(x){ latest[x.symbol] = x; });
  var dist = { Buy:0, Hold:0, Reduce:0, Sell:0 }; Object.keys(latest).forEach(function(k){ if(dist[latest[k].rating] != null) dist[latest[k].rating]++; });
  var tot = Object.keys(latest).length;
  return tbl(['Item','Statement'], [
    { cells:['Rating key', 'Buy: the target is more than 15% above the price. Hold: −5% to +15%. Reduce: −15% to −5%. Sell: more than 15% below. Ratings are by these bands only, on a twelve-month view.'] },
    { cells:['Target', call ? 'The probability-weighted value of the bear, base and bull cases: ₹' + n(call.target,2) + ' against ₹' + n(call.price,2) + ' (' + e(S(call.researchedAt)) + ').' : 'No target: the research gave no price or no cases.'] },
    { cells:['Rating distribution', tot > 1 ? 'Of the ' + tot + ' companies covered: Buy ' + dist.Buy + ', Hold ' + dist.Hold + ', Reduce ' + dist.Reduce + ', Sell ' + dist.Sell + '.'
      : tot === 1 ? 'This is the only company covered so far.' : 'Not available outside the app.'] },
    { cells:['Rating history', 'Every past rating and target for this company is in “Rating and target history”, where the application has recorded one.'] },
    { cells:['Data', 'Figures are from the research tool’s reply' + (fc ? ', checked against the company’s filing (' + e(S(fc.source)) + ')' : ', not yet checked against a filing') + '; prices from ' + e(S(ph && ph.source) || 'the price feed') + (ph && ph.asOf ? ' to ' + e(S(ph.asOf)) : '') + '. Every figure is computed or re-derived by the application where it can be.'] },
    { cells:['Use', 'Prepared with the Equity Analyst application for private research. It is not investment advice, not a recommendation and not an offer to buy or sell. Verify every figure against the annual report and exchange filings before acting.'] }
  ]);
}

/* Build 43: what in the peer table is not like with like, and the inputs
   whose prices move the margin. */
/* Build 45: value, quality and growth as percentiles within the peer table. */
function eqFactors(c){
  var f = c.factors; if(!f || !f.available) return '';
  var nm = { value:'value', quality:'quality', growth:'growth' };
  var cell = function(v){ return v == null ? '&mdash;' : (v >= 67 ? '<b>' + v + '</b>' : v <= 33 ? '<span class="neg">' + v + '</span>' : String(v)); };
  var me = f.rows[0];
  var lead = '<p>Each score is the company’s percentile in its peer group, 100 the best: cheapest for value, highest returns and margins for quality, fastest for growth. '
    + e(S(me.name)) + ' ranks <b>' + f.position + ' of ' + f.of + '</b> on the average of its scores'
    + (f.strongest && f.weakest && f.strongest !== f.weakest ? ', strongest on ' + nm[f.strongest] + ' (' + me[f.strongest] + ') and weakest on ' + nm[f.weakest] + ' (' + me[f.weakest] + ')' : '') + '.</p>';
  var t = tbl(['Company','Value','Quality','Growth','Average'], f.rows.map(function(r){
    return { cells:[(r.self ? '<b>' + e(S(r.name)) + '</b>' : e(S(r.name))), cell(r.value), cell(r.quality), cell(r.growth), cell(r.composite)] }; }), { num:[1,2,3,4] });
  var used = f.ranked.map(function(r){ return r.label + ' (' + r.count + ')'; }).join(', ');
  var mom = arr(f.momentum).length ? '<p><b>Momentum, not ranked</b> (the research has no returns for the peers): '
    + f.momentum.map(function(m){ return m.period + ' ' + (m.returnPct >= 0 ? '+' : '') + n(m.returnPct,1) + '%'; }).join(', ') + (f.momentumBenchmark ? '; benchmark ' + e(f.momentumBenchmark) : '') + '.</p>' : '';
  return lead + t + mom + '<div class="mut" style="margin-top:1.5mm">Ranked on ' + e(used) + ' — a metric is used when three or more companies report it'
    + (f.skipped.length ? '; too few report ' + e(f.skipped.join(', ')) : '') + '. A dash: none of that factor’s metrics reported. Computed by the application from the peer table.</div>';
}
function eqPeerChecks(c){
  var pc = c.peerChecks; if(!pc) return '';
  var out = '';
  if(arr(pc.flags).length) out += '<div class="note" style="margin-top:2mm"><b>Comparability:</b> ' + arr(pc.flags).map(function(f){ return e(S(f.name)) + ' — ' + e(S(f.what)); }).join('; ') + '.</div>';
  else if(pc.dated > 1) out += '<div class="note" style="margin-top:2mm">The peer figures are on the same basis and within 90 days of each other.</div>';
  if(arr(pc.calendarised).length) out += tbl(['Peer','EPS on the April–March year (₹)','From','P/E on it'], arr(pc.calendarised).map(function(x){
    return { cells:[e(S(x.name)), n(x.eps,2), e(arr(x.from).join(' and ')), x.pe == null ? '&mdash;' : n(x.pe,1) + '×'] }; }), { num:[1,3] });
  return out;
}
function eqCommodity(c, p){
  var k = c.commodity; if(!k || !arr(k.rows).length) return '';
  var unit = moneyUnit(p) || '';
  return '<p>A 10% rise in each input’s price, all else equal and before any pass-through, on ' + e(S(k.period)) + ' costs:</p>'
    + tbl(['Input','Share of costs','Price','EBITDA change (' + e(unit) + ')','EBITDA change','Pass-through'], arr(k.rows).map(function(r){
      return { cells:[e(S(r.commodity)), n(r.shareOfCostPct,1) + '%', r.price == null ? '&mdash;' : n(r.price,2) + ' ' + e(S(r.unit)),
        r.ebitdaChange == null ? '&mdash;' : n(r.ebitdaChange,0), r.ebitdaChangePct == null ? '&mdash;' : '<span class="neg">' + n(r.ebitdaChangePct,1) + '%</span>', e(S(r.passThrough))] }; }),
      { num:[1,3,4] });
}
/* The event note: one event and what it does to the call. */
function buildEventNote(p, lang){
  lang = lang || 'en';
  var c = eqCo(p, (p && p.companyIndex) || 0), call = c.call, out = '', no = 0;
  function S3(t){ no += 1; return sec(no < 10 ? '0' + no : String(no), t); }
  var ev = arr(c.events).slice(-1)[0] || null;
  var leadIn = '<div style="height:3mm"></div><div class="eyebrow en">Event Note' + (ev ? ' &nbsp;·&nbsp; ' + e(S(ev.date)) : '') + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:14.3pt">' + EN(e(S(c.name) || S(c.symbol))) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + e(S(c.symbol)) + ' &nbsp;·&nbsp; ' + e(dmy(new Date().toISOString())) + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + (ev ? '<div class="vb"><div class="h">' + e(S(ev.type) || 'Event') + '</div><div class="c"><div class="v">' + e(S(ev.headline)) + '</div>'
      + (call ? '<div class="lead" style="margin-top:2mm">The call: ' + e(S(call.rating)) + ', target ₹' + n(call.target,2) + ' against ₹' + n(call.price,2) + '. Changes the case: ' + e(S(ev.changesTheCase) || 'not said') + '.</div>' : '') + '</div></div>' : '');
  if(ev){
    out += S3('What happened') + '<p>' + e(S(ev.whatHappened)) + '</p>'
      + ((isNum_(ev.sizeCr) && ev.sizeCr) || (isNum_(ev.shareOfRevenuePct) && ev.shareOfRevenuePct) ? '<p>Size: ' + (isNum_(ev.sizeCr) && ev.sizeCr ? '₹' + n(ev.sizeCr,0) + ' Crs' : '') + (isNum_(ev.shareOfRevenuePct) && ev.shareOfRevenuePct ? ', ' + n(ev.shareOfRevenuePct,1) + '% of revenue' : '') + '.</p>' : '');
    var im = ev.impact || {};
    out += S3('What it changes') + tbl(['Measure','Change','Years'], [['Revenue', im.revenuePct], ['EBITDA', im.ebitdaPct], ['EPS', im.epsPct]].map(function(r){
        return { cells:[r[0], isNum_(r[1]) ? (r[1] >= 0 ? '+' : '') + n(r[1],1) + '%' : '&mdash;', e(S(im.years))] }; }), { num:[1] })
      + (S(im.reasoning) ? '<p>' + e(S(im.reasoning)) + '</p>' : '')
      + (S(ev.why) ? '<p><b>On the case:</b> ' + e(S(ev.why)) + '</p>' : '');
    if(arr(ev.sources).length) out += S3('Sources') + tbl(['Source','Publisher','Date'], arr(ev.sources).map(function(x){ return { cells:[e(S(x.title)), e(S(x.publisher)), e(S(x.date))] }; }));
    var older = arr(c.events).slice(0, -1).reverse();
    if(older.length) out += S3('Earlier events') + tbl(['Date','Type','Event'], older.map(function(x){ return { cells:[e(S(x.date)), e(S(x.type)), e(S(x.headline))] }; }));
  } else out += S3('No event yet') + '<p class="mut">Copy the event prompt from the company’s box, and import the reply.</p>';
  var built = blocksFromBody(out);
  return packDoc(p, lang, { B: built.B, TITLES: built.TITLES, leadIn: leadIn, runHead: 'Event Note', docName: 'Event Note',
    shellTitle: (S(c.name) || S(c.symbol)) + ' — Event Note', toc: false, noContents: true, seedPages: 3, maxPages: 3 });
}

/* Build 43: five slides for a meeting, from the same research. A web page
   of 16:9 slides; printed to PDF in landscape it is a deck. */
function buildDeck(p, lang){
  var c = eqCo(p, (p && p.companyIndex) || 0), call = c.call;
  var nm = e(S(c.name) || S(c.symbol));
  var ann = arr(c.financials && c.financials.annual).slice().sort(function(a, b){ return S(a.period) < S(b.period) ? -1 : 1; }).slice(-3);
  var slide = function(t, body){ return '<section class="sl page"><div class="sh">' + nm + '</div><h2>' + t + '</h2><div class="sb">' + body + '</div><div class="sf">' + e(dmy(new Date().toISOString())) + '</div></section>'; };
  var out = '<section class="sl s1 page"><div class="big">' + nm + '</div><div class="sub">' + e(S(c.symbol)) + (c.sector ? ' · ' + e(S(c.sector)) : '') + '</div>'
    + (call ? '<div class="callx">' + e(S(call.rating)) + ' · target ₹' + n(call.target,2) + ' · ' + (call.upsidePct >= 0 ? '+' : '') + n(call.upsidePct,1) + '%</div>' : '')
    + '</section>';
  out += slide('The case', eqList(arr(c.thesis).slice(0, 4)));
  out += slide('The numbers', tbl([e(moneyUnit(p) || '')].concat(ann.map(function(r){ return e(S(r.period)); })),
    [['Revenue','revenue'],['EBITDA','ebitda'],['Net profit','netProfit'],['EPS (₹)','epsDiluted']].map(function(d){
      return { cells:[d[0]].concat(ann.map(function(r){ return isNum_(r[d[1]]) ? n(r[d[1]],2) : '&mdash;'; })) }; }), { num:[1,2,3] }));
  out += slide('What it is worth', (typeof figFootball === 'function' ? figFootball(c) : '') + (call ? '<p>Bear ₹' + n(call.bear,0) + ' · base · bull ₹' + n(call.bull,0) + '; weighted target ₹' + n(call.target,2) + '.</p>' : ''));
  out += slide('What could go wrong, and what to watch', '<div class="two"><div><b>Risks</b>' + eqList(arr(c.risks).slice(0, 4).map(function(r){ return S(r.risk); })) + '</div><div><b>Catalysts</b>'
    + eqList(arr(c.catalysts).slice(0, 4).map(function(x){ return S(x.event) + (S(x.expectedWindow) ? ' (' + S(x.expectedWindow) + ')' : ''); })) + '</div></div>'
    + '<div class="disc">' + e(L('en','footnote')) + '</div>');
  var css = '@page{size:A4 landscape;margin:0}html,body{margin:0;background:#e9e9e9;font-family:Inter,Arial,sans-serif;color:#1b2a3a}'
    + '.sl{box-sizing:border-box;width:100%;max-width:1100px;aspect-ratio:16/9;margin:14px auto;background:#fff;padding:4% 5%;position:relative;page-break-after:always;break-after:page;overflow:hidden}'
    + '.sl h2{font-size:clamp(18px,3.2vw,34px);margin:.4em 0 .6em;color:#14385f}.sb{font-size:clamp(12px,1.6vw,18px);line-height:1.45}'
    + '.sh{font-size:clamp(10px,1.1vw,13px);color:#777;text-transform:uppercase;letter-spacing:.08em}.sf{position:absolute;bottom:3%;right:5%;font-size:11px;color:#999}'
    + '.s1{display:flex;flex-direction:column;justify-content:center;background-color:#14385f;background-image:linear-gradient(135deg,#14385f,#2e6bb8);color:#fff}.s1 .big{font-size:clamp(28px,5vw,56px);font-weight:800}'
    + '.s1 .sub{opacity:.85;margin-top:.4em}.callx{margin-top:1.2em;font-size:clamp(16px,2.4vw,28px);font-weight:700}.s1 .note{background:rgba(255,255,255,.12);color:#fff;margin-top:1.2em;padding:8px 10px}'
    + 'table{border-collapse:collapse;width:100%}td,th{padding:6px 8px;border-bottom:1px solid #ddd;text-align:left}.n,td:not(:first-child){text-align:right}'
    + '.two{display:grid;grid-template-columns:1fr 1fr;gap:4%}.disc{margin-top:1em;font-size:11px;color:#666}svg{max-width:100%;height:auto}.sb figure{margin:0;width:100%}.sb figure svg{width:100%;max-height:62vh}'
    + '@media print{html,body{background:#fff}.sl{margin:0;max-width:none;width:297mm;height:210mm;aspect-ratio:auto}}'
    /* Build 46: the charts' own stylesheet, with the chart widened to the slide. */
    + ':root{--sans:"Helvetica Neue",Helvetica,Arial,sans-serif;--ink:#22272E;--ink2:#3D4653;--ink3:#5F6772}'
    + ((CH_() && CH_().CSS) || '')
    + '.sb .fig{width:82%;margin:0 auto}.sb .fig svg{max-width:none!important;width:100%!important;height:auto}.sb .fig-t{font-size:13px;font-weight:700;margin-bottom:4px}.sb .fig-s,.sb .fig-n{font-size:11px}';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + nm + ' — Slides</title><style>' + css + '</style></head><body>' + out + '</body></html>';
}

function buildCompany(p, lang){
  lang = lang || 'en';
  var rep = eqRep(p), run = rep.run || {};
  var c = eqCo(p, (p && p.companyIndex) || 0);
  var out = '';
  var no = 0;
  function S3(title){ no += 1; return sec(no < 10 ? '0' + no : String(no), title); }

  var leadIn = '<div style="height:3mm"></div>'
    + '<div class="eyebrow en">' + EN(e('Company Research Report')) + ' &nbsp;·&nbsp; '
      + e(eqTitle(p)) + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:14.3pt">' + EN(e(S(c.name) || S(c.symbol))) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + e(S(c.symbol))
      + (c.exchange ? ' · ' + e(S(c.exchange)) : '') + (c.sector ? ' · ' + e(S(c.sector)) : '')
      + ' &nbsp;·&nbsp; ' + e(dmy(run.payloadGeneratedAt)) + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + '<div class="vb"><div class="h">Verdict</div><div class="c">'
      + '<div class="v">' + eqNum(c.overall && c.overall.score) + ' / 100'
        + (c.rank ? ' · rank ' + c.rank + (c.tied ? ' (tied)' : '') : '')
        + (c.eligibleForTop3 ? '' : ' · <span class="neg">barred from the Top 3</span>') + '</div>'
      + '<div class="lead" style="margin-top:2mm">'
        + (arr(c.thesis).length ? e(S(arr(c.thesis)[0])) : e(S(c.business))) + '</div></div></div>'
    + '<div class="tiles" style="margin-top:4mm">'
      + ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'].map(function(k){
          var pl = (window.EQ && window.EQ.scoring.PILLARS[k]) || { label:k };
          return '<div class="tile"><div class="k">' + e(pl.label) + '</div><div class="v">'
            + eqNum(c.pillars && c.pillars[k] && c.pillars[k].score) + '<small>/100</small></div></div>';
        }).join('')
    + '</div>';

  if(window.EQCharts) window.EQCharts.resetFigures();
  var focusC = focusPage(p, c);
  /* Focus charts drew the scoring bars, the valuation football field and the
     multibagger grid a second time — the same three SVGs already appear in
     Scoring, Valuation scenarios and Multibagger arithmetic, where the text
     that explains them is. Six of this report's eight figures were duplicates.
     The charts stay in their own sections; the gallery goes. */

  /* A two-page backdrop, not a sector study: a company cannot be judged
     without its industry, its policy regime and its peers, but the sector
     report is where that work belongs in full. */
  out += eqScenarioBanner(rep);
  out += eqNarrative(c, 'opening');
  out += pillarHead('Pillar 1 — The Company And The Case');
  out += eqNarrative(c, 'pillar', 1);
  out += S3('Sector backdrop')
    + tbl(['','Reading'], (function(){
        var rows=[], ind=rep.industry, tam=rep.tam, mac=rep.macro;
        if(ind && S(ind.structure)) rows.push({ cells:['Industry structure', e(S(ind.structure))] });
        if(ind && S(ind.cyclePosition)) rows.push({ cells:['Where the cycle sits', e(S(ind.cyclePosition))] });
        if(tam && tam.tam) rows.push({ cells:['Addressable market',
          amountIn(tam.tam.value,tam.tam.unit,0)+' ('+e(S(tam.tam.year))+')'] });
        if(mac && mac.gdpGrowth) rows.push({ cells:['GDP growth',
          n(mac.gdpGrowth.value,2)+'% ('+e(S(mac.gdpGrowth.period))+')'] });
        if(arr(rep.policy).length) rows.push({ cells:['Policy',
          e(arr(rep.policy).map(function(x){ return S(x.name); }).join(', '))] });
        if(!rows.length) rows.push({ cells:['Sector research','<span class="mut">None was supplied with this run.</span>'] });
        return rows;
      })())
    + (arr(rep.programs).length
        ? tbl(['Programme this company supplies into','What they supply'],
            arr(rep.programs).filter(function(pr){
              return arr(pr.beneficiaries).some(function(b){
                return S(b.symbol)===S(c.symbol) || S(b.name)===S(c.name); }); })
            .map(function(pr){
              var b=arr(pr.beneficiaries).filter(function(x){
                return S(x.symbol)===S(c.symbol) || S(x.name)===S(c.name); })[0]||{};
              return { cells:[ '<b>'+e(S(pr.name))+'</b>', e(S(b.supplies)) ]}; }))
        : '');

  out += S3('Snapshot') + eqSnapshot(c, lang, p)
    + eqComment(c, 'price') + eqComment(c, 'ownership');
  /* Build 37: the summary a broker's report opens with. */
  var invS = eqInvestmentSummary(c, p);
  if(invS) out += S3('Investment summary') + invS;
  /* Build 42. */
  var fpt = figPriceTarget(c); if(fpt) out += S3('Price against our target') + fpt;
  var chs = eqCallHistory(c); if(chs) out += S3('Rating and target history') + chs;
  var etr = eqEstimateTrail(c); if(etr) out += S3('How our estimates moved') + etr;
  var rsb = eqResultsBlock(c, p); if(rsb) out += S3('Results: the latest quarter and the next') + rsb;

  if(arr(c.theses).length){
  var sv = (p.standalone ? eqStandaloneVerdict(c, lang) : '');
  if(sv) out += sv;
    out += S3('The case') + eqTheses(c, lang);
  } else if(arr(c.thesis).length > 1){
    out += S3('Thesis')
      + '<div class="lead">' + arr(c.thesis).map(function(t){
          return '<p style="margin-bottom:1.6mm">' + e(S(t)) + '</p>'; }).join('') + '</div>';
  }
  if(S(c.business)) out += S3('The business') + '<p>' + e(S(c.business)) + '</p>';
  var opS = eqOperating(c, p);
  if(opS) out += S3('Operations, drivers and what has changed') + opS;

  out += pillarHead('Pillar 2 — Industry Context And Competitive Moat');
  out += eqNarrative(c, 'pillar', 2);
  out += S3('Moat') + eqMoat(c, lang);
  out += S3('Management, promoters and governance') + eqManagement(c, lang);
  var cmp = eqCompensation(c);
  if(cmp) out += S3('Pay and alignment') + cmp;
  out += pillarHead('Pillar 3 — Financial Analysis And Capital Allocation');
  out += eqNarrative(c, 'pillar', 3);
  out += S3('Capital allocation') + eqCapitalAllocation(c, lang);
  /* The accounts, next to the capital allocation they explain. These used to
     sit after Peers, which put the balance sheet three sections downstream of
     the valuation built on it. */
  var three = eqThreeStatement(c, p);
  if(three) out += S3('The three statements, as reported') + three
    + eqComment(c, 'statements');
  /* And then the measures that actually decide whether this business is good,
     which are a property of the industry rather than of the spreadsheet. */
  var indp = eqIndustryPanel(c, p);
  if(indp) out += S3('What this industry is judged on') + indp;
  var dup = eqDupont(c);
  if(dup) out += S3('Return on capital, deconstructed') + dup + eqRoicChart(c);
  var ccy = eqCapitalCycle(c);
  if(ccy) out += S3('The capital cycle') + ccy;
  var hsec = eqHistoricalSectors(c);
  if(hsec) out += S3('Revenue by operating line') + hsec + eqSectorMixChart(c);


  out += eqComment(c, 'score');
  out += S3('Scoring') + figScoreBullets(c)
    + tbl(['Model','Score','Coverage'], ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality']
        .map(function(k){
          var pl = (window.EQ && window.EQ.scoring.PILLARS[k]) || { label:k };
          var s2 = c.pillars && c.pillars[k];
          return { cells:[e(pl.label), '<b>' + eqNum(s2 && s2.score) + '</b>',
            s2 && s2.coverage != null ? Math.round(s2.coverage*100) + '%' : '&mdash;'] };
        }).concat([{ __cls:'tot', cells:['<b>Overall</b>',
            '<b>' + eqNum(c.overall && c.overall.score) + '</b>',
            c.overall && c.overall.coverage != null ? Math.round(c.overall.coverage*100) + '%' : '&mdash;'] }]),
        { num:[1,2] })
    + (c.ratingsRejected
        ? '<div class="note">' + countOf(c.ratingsRejected, 'rating') + ' arrived without evidence and '
            + plural(c.ratingsRejected, 'was', 'were') + ' not counted.</div>'
        : '');

  var mo = c.model;
  /* A lender's projections are not printed anywhere, for the reason the engine
     records: the driver model charges interest below the operating line and
     projects a loss whatever the bank does. Printing them with a caveat
     attached is how a −₹65,547 Crs forecast for a profitable bank reached the
     page in the first place. */
  var projOff2 = (mo && mo.model && mo.model.projectionsUsable === false)
    ? S(mo.model.projectionsReason) : '';
  var lf2 = c.lenderForecast;
  if(projOff2 && lf2 && lf2.available){
    /* A bank's forecast, built from the bank's own reported ratios. Every one
       of them is printed beside the projection, because a ratio held flat is
       an assumption a reader is entitled to argue with — and a bank model that
       quietly improves its cost-to-income is doing the analyst's job for them. */
    var lfl = fyLabels(c, arr(lf2.years).length);
    out += S3('Forecast')
      + '<p class="note">' + e(projOff2) + '</p>'
      + eqComment(c, 'lendermodel')
      + tbl(['Assumption','Rate','Where it comes from'], arr(lf2.assumptions).map(function(a){
          return { cells:[ e(S(a.name)), n(a.value,2) + e(S(a.unit)), e(S(a.basis)) ] };
        }), { num:[1] })
      + '<div style="height:2mm"></div>'
      + tbl([(moneyUnit(p) || '') + ', except EPS in ₹'].concat(lfl.map(function(x){ return S(x); })),
          [ ['Interest income','interestIncome',true],
            ['Net interest income','netInterestIncome'],
            ['Net total income','netTotalIncome'],
            ['Operating expenses','operatingExpenses'],
            ['Pre-provision operating profit','preProvisionOperatingProfit',true],
            ['Provisions','provisions'],
            ['Profit before tax','profitBeforeTax'],
            ['Profit after tax','netProfit',true] ].map(function(d){
            return { cells:[(d[2] ? '<b>'+d[0]+'</b>' : d[0])].concat(arr(lf2.years).map(function(y){
              var v = isNum_(y[d[1]]) ? n(y[d[1]],0) : '&mdash;';
              return d[2] ? '<b>'+v+'</b>' : v; })) };
          }).concat([{ cells:['EPS diluted'].concat(arr(lf2.years).map(function(y){
              return isNum_(y.epsDiluted) ? '₹' + n(y.epsDiluted,2) : '&mdash;'; })) }]),
          { num:[1,2,3] })
      + '<p class="note">' + e(S(lf2.note)) + '</p>'
      /* And why there is still no discounted value, which the reader is owed
         in the same place. Taking the lender branch used to skip this. */
      + ((mo && mo.valuation && !mo.valuation.available && S(mo.valuation.reason))
          ? '<div class="note"><b>No intrinsic value is computed here.</b> '
            + e(S(mo.valuation.reason)) + '</div>' : '');
  } else if(projOff2){
    /* No forecast, and the reader is owed both reasons in the same place: why
       the manufacturer's model does not apply, and why there is no discounted
       value either. Printing one and not the other reads as an omission. */
    out += S3('Forecast')
      + '<div class="note warn"><b>No forecast is built for this company.</b> '
      + e(projOff2) + (lf2 && lf2.reason ? ' ' + e(S(lf2.reason)) : '') + '</div>'
      + ((mo && mo.valuation && !mo.valuation.available && S(mo.valuation.reason))
          ? '<div class="note"><b>No intrinsic value is computed here.</b> '
            + e(S(mo.valuation.reason)) + '</div>' : '');
  } else if(mo && mo.model && mo.model.available){
    var m = mo.model;
    out += S3('Forecast') + eqComment(c, 'model') + figForecast(c) + figCashflow(c)
      + tbl(['Year','Revenue','EBITDA','Margin','PAT','EPS diluted','FCFF'],
          (function(){
            var labels = fyLabels(c, arr(m.years).length);
            return arr(m.years).map(function(y, i){
            return { cells:['<span class="en">' + e(labels[i] || ('Y' + y.year)) + '</span>',
              n(y.revenue,0), n(y.ebitda,0),
              n(y.ebitdaMargin,1) + '%', n(y.pat,0), n(y.epsDiluted,2), n(y.fcff,0)] };
          }); })(), { num:[1,2,3,4,5,6] })
      + '<div class="mut" style="margin-top:1.5mm">Built from the supplied drivers. '
        + eqReconLine(m)
        + ' Diluted share count ' + n(m.dilutedShares,2)
        + (m.dilutionPct ? ', ' + n(m.dilutionPct,1) + '% above basic' : '') + '.</div>';

    if(mo.sensitivity && mo.sensitivity.available){
      out += S3('What the answer turns on') + figDrivers(c)
        + tbl(['Driver','Change','Cumulative FCFF','Terminal EPS'],
            arr(mo.sensitivity.results).filter(function(r){ return !r.error; }).map(function(r){
              return { cells:[e(S(r.driver)), e(S(r.change)),
                eqSignedPct(r.fcffDeltaPct), eqSignedPct(r.epsDeltaPct)] };
            }), { num:[2,3] })
        + '<div class="mut" style="margin-top:1.5mm">Most sensitive to '
        + e(sentence(mo.sensitivity.mostSensitiveTo)) + ' '
        + e(S(mo.sensitivity.note)) + '</div>';
    }
    if(mo.valuation && mo.valuation.available){
      out += S3('Intrinsic value') + figSensitivity(c)
        + tbl(['Measure','Value'], [
            { cells:['Value per share', '<b>₹' + n(mo.valuation.perShare,2) + '</b>'] },
            { cells:['Enterprise value', n(mo.valuation.enterpriseValue,0)] },
            { cells:['In the forecast period', n(mo.valuation.pvExplicit,0)] },
            { cells:['In the terminal', n(mo.valuation.pvTerminal,0) + ' ('
              + Math.round((mo.valuation.terminalShare||0)*100) + '%)'] },
            { cells:['Terminal method', e(S(mo.valuation.terminalMethod))] }
          ], { num:[1] })
        + arr(mo.valuation.warnings).map(function(w){
            return '<div class="note">' + e(S(w)) + '</div>'; }).join('');
    } else if(mo.valuation && mo.valuation.reason){
      /* A value withheld in silence reads as a value nobody computed. Where
         the engine declined to discount the forecast — a lender, or a base
         year that does not tie to reported revenue — the reason goes on the
         page in place of the number. */
      out += S3('Intrinsic value')
        + '<div class="note"><b>No intrinsic value is computed here.</b> '
        + e(S(mo.valuation.reason)) + '</div>';
    }
    if(mo.impliedGrowth && mo.impliedGrowth.available){
      out += '<div class="note"><b>What the price already assumes.</b> '
        + n(mo.impliedGrowth.valuePct,1) + '% growth through the forecast period. '
        + e(S(mo.impliedGrowth.note)) + '</div>';
    }
  } else if(mo && mo.model){
    out += S3('Forecast')
      + '<div class="note">The model did not build: ' + e(S(mo.model.reason)) + '</div>';
  }

  out += pillarHead('Pillar 4 — Valuation And Scenarios');
  out += eqNarrative(c, 'pillar', 4);
  /* Build 41: a lender's value on its book, with its sensitivity. */
  var jpb = c.model && c.model.justifiedPb;
  if(jpb && jpb.available){
    out += S3('Value on book: justified price to book')
      + '<p>A bank is worth its book plus the value of earning more, or less, than its cost of equity on that book. '
      + 'On ' + e(S(jpb.period)) + ' return on equity of ' + n(jpb.roePct,2) + '%, a cost of equity of ' + n(jpb.costOfEquityPct,1)
      + '% and long-run growth of ' + n(jpb.growthPct,1) + '%, the justified multiple is <b>' + n(jpb.pb,2) + '× book</b>: ₹'
      + n(jpb.value,2) + ' a share on book of ₹' + n(jpb.bookPerShare,2)
      + (jpb.upsidePct != null ? ', ' + (jpb.upsidePct >= 0 ? '+' : '') + n(jpb.upsidePct,1) + '% from the price' : '') + '.</p>'
      + tbl(['Return on equity'].concat(arr(jpb.gridCoe).map(function(k){ return 'Cost of equity ' + n(k,1) + '%'; })),
          arr(jpb.grid).map(function(r){ return { cells:[n(r.roe,2) + '%'].concat(arr(r.values).map(function(v){ return v == null ? '&mdash;' : '₹' + n(v,2); })) }; }),
          { num:[1,2,3] })
      + '<div class="mut" style="margin-top:1.5mm">' + e(S(jpb.formula)) + '. ROE is the last year’s profit on average equity.</div>';
  }
  /* Build 45: residual income, on the driver model's earnings. */
  var rio = eqResidual(c);
  if(rio) out += S3('Value on what the book earns: residual income') + rio;
  out += S3('Valuation scenarios') + figFootball(c) + figRiskReward(c) + eqScenarios(c, lang);
  out += eqComment(c, 'valuation');
  /* How the discount rate was built, how the parts sum, and what the price
     already assumes — beside the scenarios they qualify. */
  var bands = eqMultipleBands(c);
  if(bands) out += S3('The multiple against its own history') + bands;
  var wac = eqWacc(c);
  if(wac) out += S3('How the discount rate is built') + wac;
  var sot = eqSotp(c);
  if(sot) out += S3('Sum of the parts') + sot;
  var imp = eqImplied(c);
  if(imp) out += S3('What the price already assumes') + imp;

  out += S3('What the market is missing') + figConsensus(c) + eqVariant(c, lang);
  var misC = eqMispricing(c, lang);
  if(misC) out += S3('Why the market has this wrong') + misC;
  var techC = eqTechPanel(c, lang);
  if(techC) out += S3('Technical panel') + techC;
  var mbC = eqMultibagger(c, lang);
  if(mbC) out += S3('Multibagger detection') + mbC + eqComment(c, 'multibagger');
  var peC = eqPeers(c, lang);
  if(peC) out += S3('Peers') + peC + eqPeerScatter(c) + eqPeerChecks(c);
  /* Build 45. */
  var fct = eqFactors(c); if(fct) out += S3('Factor scores against peers') + fct;
  var cmd = eqCommodity(c, p); if(cmd) out += S3('Inputs and their prices') + cmd;


  var esgC = eqEsg(c, lang);
  if(esgC) out += S3('ESG') + esgC;

  if(c.bearCase && (S(c.bearCase.argument) || S(c.bearCase.answer))){
    out += S3('The case against')
      + '<p><b>The argument.</b> ' + e(S(c.bearCase.argument)) + '</p>'
      + '<p><b>Why we think it is wrong.</b> ' + e(S(c.bearCase.answer)) + '</p>';
  }

  out += pillarHead('Pillar 5 — Risks, Governance And ESG');
  out += eqNarrative(c, 'pillar', 5);
  out += S3('Accounting quality') + eqForensic(c, lang) + eqTrafficLights(c);
  out += eqComment(c, 'forensic');
  out += S3('Litigation and regulatory registers') + eqLitigation(c, lang);

  /* Build 23. Tejas: "no data for NIM, CASA, Provision, Credit cost etc. fix
     this industry specific logic and methods to calculate this through our
     app." Each figure now says how it was arrived at — computed from the
     accounts, or stated by the research with its source — and for which
     period; where neither was possible, the reason is in words rather than
     the names of missing variables. */
  var mt = c.metrics;
  var MNAME = { roa:'Return on assets', roe:'Return on equity', netInterestMargin:'Net interest margin',
    casaRatio:'CASA ratio', provisionCoverageRatio:'Provision coverage', creditCost:'Credit cost',
    accrualsRatio:'Accruals ratio', cashConversion:'Cash conversion (operating cash to profit)',
    ebitdaMargin:'EBITDA margin', ebitMargin:'EBIT margin', netMargin:'Net margin', roce:'ROCE', roic:'ROIC',
    debtToEquity:'Debt to equity', netDebtToEbitda:'Net debt to EBITDA', interestCoverage:'Interest coverage',
    freeCashFlow:'Free cash flow', cashConversionCycle:'Cash conversion cycle', receivableDays:'Receivable days' };
  if(mt && mt.values){
    var rows = Object.keys(mt.values).map(function(k){
      var v = mt.values[k];
      var how = !v || !v.available ? ''
        : v.basis === 'stated' ? 'stated by the research' + (S(v.source) ? ': ' + e(S(v.source)) : '')
        : v.basis === 'derived' ? 'computed from the reported lines'
        : 'computed from the accounts';
      return { cells:['<b>' + e(MNAME[k] || k.replace(/([A-Z])/g,' $1').replace(/^./,function(ch){ return ch.toUpperCase(); })) + '</b>',
        v && v.available ? '<b>' + n(v.value,2) + (v.unit === '%' ? '%' : (v.unit ? ' ' + e(v.unit) : '')) + '</b>'
                         : '<span class="mut">not available</span>',
        v && v.available ? e(S(v.period) || S(mt.period)) : '',
        v && v.available ? '<span class="mut">' + how + '</span>' : '<span class="mut">' + e(S(v && v.reason)) + '</span>'] };
    });
    out += S3('Financial metrics') + tbl(['Metric','Value','Period','How it was arrived at'], rows,
        { num:[1], headWrap:true, widths:['26%','14%','12%','48%'] })
      + '<div class="mut" style="margin-top:1.5mm">Read with the ' + e(S(mt.sector)) + ' metric set'
      + (mt.basis ? ', ' + e(S(mt.basis)) + ' accounts' : '') + '. Figures computed from the annual accounts are for the last reported year; '
      + 'figures stated by the research carry their own, usually more recent, period.</div>';
  }

  var tc = c.technicals;
  if(tc && tc.parts){
    var pt = tc.parts;
    function tv(x, fmt){ return (x && x.available) ? fmt(x) : '<span class="mut">' + e(S(x && x.reason)) + '</span>'; }
    /* Build 23: every reading says what it is measured on and what it tells
       the reader, as Tejas asked — "add here what each basis means". */
    var per = function(x){ return x && x.periods ? ' <span class="mut">(' + x.periods + ' ' + (x.spacing === 'weekly' ? 'weekly' : 'daily') + ' closes)</span>' : ''; };
    var rsx = pt.relativeStrength;
    out += S3('Entry context')
      + tbl(['Reading','Value','What it means'], [
          { cells:['<b>Trend</b>', e(S(tc.trend)),
            'Whether the 50 day average sits above the 200 day one. Above is an uptrend in place; below, the stock is still being sold.'] },
          { cells:['<b>50 day average</b>' + per(pt.sma50), tv(pt.sma50, function(x){ return '\u20B9' + n(x.value,2); }),
            'The average closing price over about ten weeks — the short-term trend. A price above it is being bought on dips.'] },
          { cells:['<b>200 day average</b>' + per(pt.sma200), tv(pt.sma200, function(x){ return '\u20B9' + n(x.value,2); }),
            'The average over about forty weeks — the long-term trend most institutions watch. Buying well above it is paying for momentum.'] },
          { cells:['<b>RSI 14</b>', tv(pt.rsi14, function(x){ return n(x.value,1) + ' (' + e(S(x.reading)) + ')'; }),
            'Momentum from 0 to 100 over fourteen periods. Above 70 the stock has run hard and often pauses; below 30 it has been sold hard.'] },
          { cells:['<b>MACD</b>', tv(pt.macd, function(x){ return n(x.value,2) + ' vs ' + n(x.signal,2); }),
            'The gap between a fast and a slow average, against its own signal line. Above the signal, momentum is building; below, it is fading.'] },
          { cells:['<b>Position in the 52-week range</b>', tv(pt.range, function(x){ return n(x.value,1) + '% of the range, ' + n(Math.abs(x.fromHigh),1) + '% below the high'; }),
            'Where the price sits between the year\u2019s low (0%) and high (100%). Near the top, the easy part of the move may be behind it.'] },
          { cells:['<b>Volume trend</b>', tv(pt.obv, function(x){ return e(S(x.trend)); }),
            'On-balance volume: whether more shares trade on up days (accumulation) or down days (distribution). Price moves on rising accumulation are more durable.'] },
          { cells:['<b>Relative strength</b>', tv(rsx, function(x){
              return (x.value >= 0 ? '+' : '') + n(x.value,1) + ' points, ' + e(S(x.reading))
                + '<br><span class="mut">' + n(x.stockReturn,1) + '% against ' + n(x.benchmarkReturn,1) + '%'
                + (x.benchmark ? ' for ' + e(S(x.benchmark)) : ' for the benchmark')
                + (x.window ? ', ' + e(x.window) : '') + (x.basis === 'stated' ? ', as stated by the research' : '') + '</span>'; }),
            'The stock\u2019s return less its index\u2019s over the same period. Leaders keep outperforming in a rising market; a laggard needs a reason to catch up.'] },
          { cells:['<b>Adjusted for corporate actions</b>', tc.adjusted ? 'Yes' : '<span class="neg">not stated</span>',
            'Whether splits and bonuses have been taken out of the price history. Unadjusted, every average above is wrong across the date of the action.'] }
        ], { headWrap:true, chunk:3, widths:['24%','26%','50%'] })
      + '<div class="mut" style="margin-top:1.5mm">' + e(S(tc.caveat)) + '</div>';
  }

  out += S3('Multibagger arithmetic') + figMultibagger(c) + eqMultibagger(c, lang);
  out += S3('Liquidity and position sizing') + eqLiquidity(c, lang, p);

  if(c.ownership && typeof c.ownership === 'object'){
    var ow = c.ownership;
    var orows = ['promoter','fii','dii','public'].filter(function(k){ return ow[k] != null; })
      .map(function(k){ return { cells:[k.toUpperCase(), n(ow[k],2) + '%'] }; });
    if(orows.length) out += S3('Ownership') + figOwnership(c) + tbl(['Holder','Share'], orows, { num:[1] })
      + (S(ow.insiderActivity) ? '<div class="note">' + e(S(ow.insiderActivity)) + '</div>' : '');
  }

  if(arr(c.catalysts).length){
    out += S3('Catalysts') + figCatalysts(c)
      + tbl(['Event','Window','Effect'], arr(c.catalysts).map(function(x){
          return { cells:[e(S(x.event)), e(S(x.expectedWindow)), e(S(x.impact))] }; }));
  }
  if(arr(c.risks).length){
    out += S3('Risks') + eqRiskMatrix(c) + figRisks(c)
      + tbl(['Risk','Severity','Probability','Impact'], arr(c.risks).map(function(r){
          return { cells:[e(S(r.risk)),
            '<span class="' + (r.severity==='severe'?'neg':'') + '">' + e(S(r.severity)) + '</span>',
            r.probability == null ? '&mdash;' : Math.round(r.probability*100) + '%',
            r.impactPct == null ? '<span class="mut">not quantified</span>' : eqSignedPct(r.impactPct)] };
        }), { num:[2,3] });
  }
  var rtc = eqRisksToCall(c); if(rtc) out += S3('Risks to our call') + rtc;
  var gdl = eqGuidance(c); if(gdl) out += S3('Guidance given and delivered') + gdl;
  var crd = eqCredit(c); if(crd) out += S3('Credit ratings') + crd;
  var owd = eqOwnDetail(c); if(owd) out += S3('Ownership in detail') + owd;
  var esg2 = eqEsg(c); if(esg2) out += S3('ESG, from the BRSR') + esg2;
  out += eqNarrative(c, 'closing');
  if(arr(c.thesisBreakers).length) out += S3('Thesis breakers') + eqList(c.thesisBreakers);
  if(arr(c.upgradeTriggers).length) out += S3('What would make us more positive') + eqList(c.upgradeTriggers);
  if(arr(c.managementQuestions).length) out += S3('Questions for management') + eqList(c.managementQuestions);

  if(c.baseRates && S(c.baseRates.claim)){
    /* The outside view, with the forecast held against it. The old version
       printed the claim and the share as two sentences; a reader had to do the
       comparison themselves, which is the one thing a base rate exists to save
       them from. */
    out += S3('Base rates — the outside view') + eqBaseRate(c);
  }

  if(arr(c.conflicts).length){
    out += S3('Where the sources disagreed')
      + tbl(['Figure','Sources','Preferred','Why'], arr(c.conflicts).map(function(x){
          return { cells:[e(S(x.figure)), e(S(x.sources)), e(S(x.preferred)), e(S(x.why))] }; }));
  }

  var chk = eqChecks(c, p);
  if(chk) out += S3('How the figures were checked') + chk;

  if(arr(c.sources).length){
    out += S3('Sources')
      + tbl(['Source','Publisher','Tier','Date','Label'], arr(c.sources).map(function(x){
          return { cells:[e(S(x.title)), e(S(x.publisher)), '<span class="en">' + e(S(x.tier)) + '</span>',
            e(S(x.date)), e(S(x.evidence))] }; }), { num:[2] , cls:'srctab' })
      + '<div class="mut" style="margin-top:1.5mm">Confidence: ' + e(S(c.confidence && c.confidence.label))
      + '.</div>';
  }

  /* Build 43: what a professional report states about itself. */
  out += S3('Disclosures') + eqDisclosures(c, p);

  if(!c.eligibleForTop3 && arr(c.exclusionReasons).length){
    out += S3('Why this company is barred from the Top 3')
      + eqComment(c, 'eligibility') + eqList(c.exclusionReasons);
  }

  var built = blocksFromBody(out);
  return packDoc(p, lang, {
    B: built.B, TITLES: built.TITLES, leadIn: leadIn,
    runHead: 'Company Research Report', docName: 'Company Research Report',
    shellTitle: (S(c.name) || S(c.symbol)) + ' — Company Research Report',
    /* Page one. The sector study has no single subject to summarise, and the
       executive summary is itself a summary, so only this document gets one. */
    tearSheet: eqTearSheet(p, c, lang),
    toc: true, seedPages: 40
  });
}


/* ============ EXECUTIVE SUMMARY — one company ============================
   The company research report runs to forty pages. This is the read for
   someone who will not read forty: the verdict first, then only what supports
   or threatens it. Twelve pages is the ceiling, and it is enforced rather than
   hoped for — the section list is fixed, each section is bounded, and the last
   thing the builder does is check the count.

   Every figure and table here is the same builder the full report uses. A
   summary that recomputed anything would be a second opinion, not a summary. */
function buildCompanyExec(p, lang){
  lang = lang || 'en';
  var rep = eqRep(p), run = rep.run || {};
  var c = eqCo(p, (p && p.companyIndex) || 0);
  var out = '', no = 0;
  function S3(t){ no += 1; return sec(no < 10 ? '0' + no : String(no), t); }

  var verdictWord = (c.overall && isNum_(c.overall.score))
    ? (c.overall.score >= 70 ? 'Strong' : c.overall.score >= 55 ? 'Adequate'
       : c.overall.score >= 40 ? 'Weak' : 'Poor')
    : 'Not scored';

  var leadIn = '<div style="height:3mm"></div>'
    + '<div class="eyebrow en">' + EN(e('Executive Summary')) + ' &nbsp;·&nbsp; '
      + e(eqTitle(p)) + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:14.3pt">'
      + EN(e(S(c.name) || S(c.symbol))) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + e(S(c.symbol))
      + (c.exchange ? ' · ' + e(S(c.exchange)) : '')
      + (c.sector ? ' · ' + e(S(c.sector)) : '')
      + ' &nbsp;·&nbsp; ' + e(dmy(run.payloadGeneratedAt)) + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + '<div class="vb"><div class="h">Verdict</div><div class="c">'
      + '<div class="v">' + eqNum(c.overall && c.overall.score) + ' / 100 &nbsp;·&nbsp; '
        + e(verdictWord)
        + (c.rank ? ' · rank ' + c.rank : '')
        + (c.eligibleForTop3 ? '' : ' · <span class="neg">does not clear the safety screen</span>')
      + '</div>'
      + '<div class="lead" style="margin-top:2mm">'
        + (arr(c.thesis).length ? e(S(arr(c.thesis)[0])) : e(S(c.business))) + '</div>'
      + '</div></div>'
    + '<div class="tiles" style="margin-top:4mm">'
      + ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'].map(function(k){
          var pil = (window.EQ && window.EQ.scoring && window.EQ.scoring.PILLARS) || {};
          var v = c.pillars && c.pillars[k];
          return '<div class="tile"><div class="k">' + e((pil[k] && pil[k].label) || k) + '</div>'
            + '<div class="v">' + eqNum(v && v.score) + '</div>'
            + '<div class="s">of 100</div></div>';
        }).join('')
    + '</div>';

  if(window.EQCharts) window.EQCharts.resetFigures();

  /* 01 — the safety verdict, when there is one. It goes first because nothing
     below it matters if the company does not clear the screen. */
  var sv = eqStandaloneVerdict(c, lang);
  if(sv) out += S3('The safety screen') + sv;

  /* 02 — the case, in the author's own three lines */
  if(arr(c.thesis).length){
    out += S3('The case in three lines') + eqList(arr(c.thesis).slice(0, 3));
  }

  /* 03 — what the business is, one paragraph */
  if(S(c.business)) out += S3('The business') + '<div class="lead"><p>' + e(S(c.business)) + '</p></div>';

  /* 04 — the scoring, with the chart that explains itself */
  var invX = eqInvestmentSummary(c, p);
  if(invX) out += S3('Investment summary') + invX;
  out += S3('Scoring') + figScoreBullets(c);

  /* 05 — valuation, the range and where the price sits in it */
  if(c.valuation){
    out += S3('Valuation') + figFootball(c) + figRiskReward(c) + eqScenarios(c, lang);
  }

  /* 06 — the technical panel, the headline readings only */
  var tp = c.technicalPanel;
  if(tp && tp.available){
    var want = ['trend','rsi','macd','momentum','breakout','range'];
    var rows = want.map(function(k){
      var x = tp.indicators[k]; if(!x || !x.available) return null;
      var v = x.value;
      if(typeof v === 'boolean') v = v ? 'Yes' : 'No';
      else if(v && typeof v === 'object') v = '';
      return { cells:[ e(S(x.indicator)), e(String(v)) + (x.unit ? ' ' + e(S(x.unit)) : '') ] };
    }).filter(Boolean);
    if(rows.length){
      out += S3('Where the price sits')
        + '<p class="mut">Computed from the price series: ' + tp.points + ' ' + tp.spacing
          + ' points' + (tp.asOf ? ', as at ' + e(dmy(tp.asOf)) : '') + '.</p>'
        + (tp.shortNote ? '<p class="mut">' + e(S(tp.shortNote)) + '</p>' : '')
        + tbl(['Reading','Value'], rows, { chunk: 8 });
    }
  }

  /* 07 — the multibagger model's verdict, not its full working */
  var mb = c.multibaggerModel;
  if(mb && mb.available){
    out += S3('Multibagger test')
      + '<p><b>' + e(S(mb.verdict)) + '.</b></p>'
      + tbl(['Test','Verdict'], (mb.tests || []).map(function(t){
          return { cells:[ e(S(MB_LABEL[t.key] || t.key)),
            !t.ran ? '<span class="mut">not run</span>' : (t.passed ? 'Pass' : 'Fail') ] };
        }), { chunk: 6 });
  }

  /* 08 — what would break it */
  var sev = arr(c.redFlags).filter(function(f){ return f.severity === 'severe'; });
  if(sev.length){
    out += S3('Severe findings')
      + tbl(['Category','Finding'], sev.map(function(f){
          return { cells:[ e(S(f.category)), e(S(f.detail)) ] };
        }), { chunk: 6 });
  }

  /* 09 — dated things that will move it */
  if(arr(c.catalysts).length){
    out += S3('What to watch')
      + tbl(['Event','When','Why it matters'], arr(c.catalysts).slice(0, 6).map(function(x){
          return { cells:[ e(S(x.event)), e(dmy(S(x.expectedWindow))),
            '<span class="mut">' + e(S(x.impact)) + '</span>' ] };
        }), { chunk: 6 });
  }

  /* 10 — the conditions that would end the thesis */
  if(arr(c.thesisBreakers).length){
    out += S3('What would break the thesis') + eqList(arr(c.thesisBreakers).slice(0, 6));
  }

  out += S3('How to read this')
    + '<div class="lead"><p>This is a summary of the Company Research Report and '
    + 'carries no figure that document does not. Every score here is computed by '
    + 'the application from rated evidence; nothing on this page is a recommendation, '
    + 'and none of it is advice. Check each figure against the annual report and the '
    + 'exchange filings before acting on any of it.</p></div>';

  var built = blocksFromBody(out);
  return packDoc(p, lang, {
    B: built.B, TITLES: built.TITLES, leadIn: leadIn,
    runHead: 'Executive Summary', docName: 'Executive Summary',
    shellTitle: (S(c.name) || S(c.symbol)) + ' — Executive Summary',
    /* Twelve pages is the ceiling. Seeding to it means the packer can never
       grow a thirteenth: anything that will not fit is dropped by the shell
       rather than silently extending a document sold as a short read. */
    toc: true, seedPages: 12, maxPages: 12
  });
}
function isNum_(v){ return typeof v === 'number' && isFinite(v); }

/* ======================= EXECUTIVE SUMMARY ======================= */
/* ===================== equity run helpers ==========================
   Shared by every document. The report model these read is produced by the
   engine: nothing here computes a score, a ratio or a valuation, it only
   decides what goes on the page and in what order. */
/* "1 ratings arrived without evidence", "1 companies were taken to full
   analysis". Counts were concatenated straight onto plural nouns throughout,
   and on a one-company run — which is most sub-sector runs — the reader met
   the mistake on the first page of three different documents. A count and its
   noun agree here, once, so no call site has to remember. */
function plural(n, one, many){
  var k = Number(n);
  return (k === 1 || k === -1) ? one : (many || (one + 's'));
}
function countOf(n, one, many){
  return (n == null ? 0 : n) + ' ' + plural(n, one, many);
}
/* Join a fragment from the payload onto a sentence without doubling its full
   stop. Research text usually arrives already punctuated, and concatenating
   ". " onto it printed "Adds ~40 bps to ROA structurally.. Expected by: FY27."
   on every thesis in every company report. */
function sentence(txt, fallback){
  var t = S(txt);
  if(!t) return fallback || '';
  return /[.!?…]$/.test(t) ? t : t + '.';
}
/* The unit every money figure in this document is in, for a column header or a
   caption. Empty when the run did not resolve one, so nothing is asserted. */
function moneyUnit(p){
  var r = (eqRep(p).run || {}).reporting;
  if(!r) return '';
  /* "₹ Crs" rather than "INR crore": the form a reader of Indian accounts
     expects in a column header. */
  var sym = (String(r.currency || 'INR').toUpperCase() === 'INR') ? '₹' : S(r.currency);
  var sh = unitShort(r.unit);
  return sh ? (sym + ' ' + sh) : sym;
}
/* The reporting block itself, for money() at a call site. */
function rep$(p){ return (eqRep(p).run || {}).reporting || null; }
function eqRep(p){ return (p && p.report) || {}; }
function eqMeta(p){ return (p && p.meta) || {}; }
function eqCo(p, i){ var l = eqRep(p).full || []; return l[Math.max(0, Math.min(l.length-1, i||0))] || {}; }
function eqNum(x, dp){ return (x == null) ? '&mdash;' : n(x, dp == null ? 1 : dp); }
function eqPct(x, dp){ return (x == null) ? '&mdash;' : n(x, dp == null ? 1 : dp) + '%'; }
function eqSignedPct(x){
  if(x == null) return '&mdash;';
  return '<span class="' + (x >= 0 ? 'pos' : 'neg') + '">' + (x >= 0 ? '+' : '') + n(x,1) + '%</span>';
}
/* The document's subject, resolved the same way the running header resolves it.
   These used to disagree: head() read meta.sector while this read run.sector,
   so a run assembled from mismatched pieces printed BANKING — PUBLIC SECTOR
   BANKS along the top of a page titled "Aviation — Airlines". Whatever else is
   wrong upstream, one document now says one thing about what it is. */
/* One resolution, used by the title and by the running header both.

   They used to resolve separately — the header from meta.sector, the title
   from run.sector — and when a run was assembled from mismatched pieces the
   document printed BANKING — PUBLIC SECTOR BANKS along the top of a page
   titled "Aviation — Airlines".

   The run block is preferred because it carries the research's own casing:
   the library record stores the picker's slug, which is lowercase, and reading
   that first put "banking" on the masthead in place of "Banking". meta is the
   fallback for a document built without a run. */
function eqSubject(p){
  var m = eqMeta(p), r = eqRep(p).run || {};
  var sec = S(r.sector) || S(m.sector) || '';
  var sub = S(r.sector) ? S(r.subSector) : S(m.subSector);
  /* The picker's slug is lowercase; a masthead is not. */
  if(sec && sec === sec.toLowerCase()) sec = sec.charAt(0).toUpperCase() + sec.slice(1);
  if(sub && sub === sub.toLowerCase()) sub = sub.charAt(0).toUpperCase() + sub.slice(1);
  return { sector: sec, subSector: sub };
}
function eqTitle(p){
  var s = eqSubject(p);
  return (s.sector || 'Sector') + (s.subSector ? ' — ' + s.subSector : '');
}
/* Replies that answered about another sector, and so were kept out.
   Dropping them quietly would only relocate the confusion — the reader would
   see two companies imported and three in the list, with nothing to explain
   the gap. */
function eqForeignBanner(rep){
  var f = arr(rep && rep.run && rep.run.foreignImports);
  if(!f.length) return '';
  return '<div class="note warn"><b>' + e(f.length === 1 ? 'One imported reply was about a different sector'
      : f.length + ' imported replies were about a different sector') + '</b> '
    + f.map(function(x){
        return e(S(x.name) || S(x.symbol)) + ' — the reply’s run block names '
          + e(S(x.sector)) + (x.subSector ? ' — ' + e(S(x.subSector)) : '')
          + ', not ' + e(S(x.expected)) + '.';
      }).join(' ')
    + ' Research answering a different question cannot be scored against this screen, '
    + 'so it was left out of the study. Re-run the company prompt from this sector’s run, '
    + 'or research it as an independent company.</div>';
}

/* The masthead. A run has no single company, so the headline is the sector and
   the tiles carry the shape of the run rather than one company's scores. */
function eqCover(p, lang, docLabel, titleFontPt){
  var rep = eqRep(p), run = rep.run || {}, c = rep.counts || {};
  var t3 = rep.top3 || [];
  function tile(k, v, s){
    return '<div class="tile"><div class="k">' + e(k) + '</div><div class="v">' + v + '</div>'
      + '<div class="s">' + e(s || '') + '</div></div>';
  }
  return '<div style="height:3mm"></div>'
    + '<div class="eyebrow en">' + EN(e(docLabel)) + ' &nbsp;·&nbsp; India &nbsp;·&nbsp; listed equity</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:' + (titleFontPt || 19) + 'pt">'
      + EN(e(eqTitle(p))) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">'
      + e(S(run.horizon) || '') + ' &nbsp;·&nbsp; ' + e(dmy(run.payloadGeneratedAt))
      + (run.searchesRun ? ' &nbsp;·&nbsp; ' + countOf(run.searchesRun, 'search', 'searches') : '') + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    /* The three the SCREEN nominated, which is what a sector run produces.
   
       This read rep.top3 — the ranking of companies that have come back from a
       full research run — so a Banking study whose screen had nominated SBI,
       Indian Bank and Bank of Maharashtra opened with "No company cleared the
       kill switch", because the one company researched so far happened to be
       barred. Two different questions were sharing one headline. The screen's
       answer goes on the cover; the research's answer goes where the research
       is reported. */
    + (function(){
        var sc = rep.screen, nom = sc ? arr(sc.top3) : [];
        if(nom.length){
          return '<div class="vb"><div class="h">Nominated by the screen</div><div class="c">'
            + '<div class="v">' + nom.map(function(x){ return e(S(x.name) || S(x.symbol)); }).join(' · ') + '</div>'
            + '<div class="lead" style="margin-top:2mm">'
            + nom.map(function(x){ return e(S(x.symbol) || S(x.name)) + ' ' + n(x.score,1); }).join(' &nbsp;|&nbsp; ')
            + ' &nbsp;·&nbsp; out of ' + countOf((sc.counts && sc.counts.shortlisted) || 0, 'company', 'companies')
            + ' screened</div></div></div>';
        }
        return '<div class="vb"><div class="h">Top 3</div><div class="c">'
          + (t3.length
              ? '<div class="v">' + t3.map(function(x){ return e(S(x.name) || S(x.symbol)); }).join(' · ') + '</div>'
                + '<div class="lead" style="margin-top:2mm">'
                + t3.map(function(x){ return e(S(x.symbol)) + ' ' + eqNum(x.overall && x.overall.score); }).join(' &nbsp;|&nbsp; ')
                + '</div>'
              : '<div class="v">No company cleared the kill switch</div>'
                + '<div class="lead" style="margin-top:2mm">Every candidate was barred. The reasons are listed against each company.</div>')
          + '</div></div>';
      })()
    /* The tiles count the screen where there is one, because a sector run's
       own numbers are the shortlist and the ranking, not the one company that
       has since been researched. */
    + (function(){
        var sc = rep.screen, k = (sc && sc.counts) || null;
        if(k){
          return '<div class="tiles" style="margin-top:4mm">'
            + tile('Shortlisted', k.shortlisted || 0, plural(k.shortlisted||0,'company','companies') + ' screened')
            + tile('Fully rated', k.rated || 0, 'rated on all four pillars')
            + tile('Nominated', k.chosen || 0, 'taken to full research')
            + tile('Researched', (c.universe || 0), 'come back in full so far')
            + '</div>';
        }
        return '<div class="tiles" style="margin-top:4mm">'
          + tile('Analysed', (c.universe || 0), plural(c.universe || 0, 'company', 'companies') + ' in the run')
          + tile('Scored', (c.scored || 0), 'cleared the coverage floor')
          + tile('Top 3 eligible', (c.top3Eligible || 0), 'cleared the kill switch')
          + tile('Barred', (rep.excludedFromTop3 || []).length, 'kill switch or thin work')
          + '</div>';
      })();
}

/* The funnel. An exclusion with no reason beside it is the thing this table
   exists to prevent. */

/* ===================== THE SCREEN =====================================
   What the sector run actually did, and why these three.

   The sector study used to name three companies and then reproduce the whole
   company report for whichever of them had been researched — so a Banking
   study whose screen nominated SBI, Indian Bank and Bank of Maharashtra
   printed twenty pages about PNB, which was simply the company researched
   next. Tejas: "Sector report talks about PNB company which is not in top 3
   ... ideally sector should talk about the screening funnel and how many
   companies are screened and the criteria/basis of selection process of top 3
   in the report rather than just naming top 3."

   That is right, and it is also the document's whole reason to exist. The
   company reports carry the companies. This carries the screen: how many were
   looked at, what each was rated on, what the rule was, and what the ranking
   came out as — so a reader can disagree with the selection rather than only
   with the selected. */

/* Where the full research disagreed with the screen.
 *
 * The screen rates a company on a page of evidence; the research run rates it
 * on fifty. When the two diverge the divergence is the finding — a company the
 * screen liked and the evidence did not is exactly what a screening process is
 * for, and saying so is the difference between a document that reports a
 * ranking and one that argues about it. */
function eqScreenVersusFull(c, scr){
  if(!scr || scr.score == null) return '';
  var full = c.overall && c.overall.score;
  if(typeof full !== 'number') return '';
  var gap = full - scr.score;
  var keys = ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'];
  var moved = null, movedBy = 0;
  keys.forEach(function(k){
    var x = scr.ratings && scr.ratings[k];
    var a = (x && typeof x === 'object') ? x.score : x;
    var b = c.pillars && c.pillars[k] && c.pillars[k].score;
    if(typeof a !== 'number' || typeof b !== 'number') return;
    if(Math.abs(b - a) > Math.abs(movedBy)){ movedBy = b - a; moved = k; }
  });
  var label = function(k){
    try{ return (window.EQ && window.EQ.scoring.PILLARS[k] || {}).label || k; }catch(e){ return k; }
  };
  var txt;
  if(Math.abs(gap) < 3){
    txt = 'The full research agrees with the screen to within ' + n(Math.abs(gap),1)
      + ' points, which is inside the noise of either scale. The shortlist rating held up.';
  } else if(gap < 0){
    txt = 'The full research rates this <b>' + n(Math.abs(gap),1) + ' points lower</b> than the '
      + 'screen did — ' + n(full,1) + ' against ' + n(scr.score,1) + '. '
      + (moved ? 'Most of the fall is in ' + e(label(moved)) + ', down '
          + n(Math.abs(movedBy),0) + ' points on the fuller evidence. ' : '')
      + 'A screen rates a company on a page; this rates it on the whole file, and this is what '
      + 'the extra evidence was worth.';
  } else {
    txt = 'The full research rates this <b>' + n(gap,1) + ' points higher</b> than the screen did — '
      + n(full,1) + ' against ' + n(scr.score,1) + '. '
      + (moved ? 'Most of the gain is in ' + e(label(moved)) + ', up '
          + n(Math.abs(movedBy),0) + ' points once the evidence was in. ' : '')
      + 'The shortlist understated it.';
  }
  return '<div class="saybox"><div class="sayh">Screen against full research</div>'
    + '<div class="sayt">' + txt + '</div></div>';
}

function eqScreenBasis(rep){
  var sc = rep && rep.screen;
  if(!sc) return '';
  var W = sc.weights || {};
  var keys = ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'];
  var pill = function(k){
    try{ return (window.EQ && window.EQ.scoring.PILLARS[k] || {}).label || k; }catch(e){ return k; }
  };
  return '<div class="lead"><p>' + e(S(sc.basis)) + '</p></div>'
    + tbl(['What is rated','Weight in the screen'], keys.map(function(k){
        return { cells:[e(pill(k)), Math.round((W[k] || 0) * 100) + '%'] };
      }), { num:[1] })
    + '<p class="note"><b>The application chooses, not the research.</b> The sector run rates '
    + 'the shortlist and this ranks it. Naming three favourites was the one judgement in the '
    + 'system with no rubric behind it, and it is where two AI tools given identical facts '
    + 'returned different threes. The same ratings now always produce the same three, and the '
    + 'reason each one is there can be read off the table below.</p>';
}

/* The ranking itself, every company on it, with the evidence behind each
   rating available to the reader rather than summarised away. */
function eqScreenTable(rep){
  var sc = rep && rep.screen;
  if(!sc || !arr(sc.ranked).length) return '';
  var keys = ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'];
  var val = function(r, k){
    var x = r.ratings && r.ratings[k];
    var v = (x && typeof x === 'object') ? x.score : x;
    return (typeof v === 'number') ? n(v, 0) : '<span class="mut">—</span>';
  };
  var chosen = {};
  arr(sc.top3).forEach(function(x){ chosen[S(x.symbol) || S(x.name)] = true; });

  var rows = arr(sc.ranked).map(function(r){
    var mine = chosen[S(r.symbol) || S(r.name)];
    var nm = e(S(r.name) || S(r.symbol));
    return { __cls: mine ? 'tot' : '', cells:[
      '<span class="en">' + r.rank + '</span>',
      mine ? '<b>' + nm + '</b>' : nm
    ].concat(keys.map(function(k){ return val(r, k); }))
     .concat([ r.score == null ? '<span class="mut">not ranked</span>'
        : (mine ? '<b>' + n(r.score,1) + '</b>' : n(r.score,1)),
       r.sufficient ? (mine ? '<b>nominated</b>' : 'rated on all four')
         : '<span class="mut">rated on ' + r.rated + ' of 4</span>' ]) };
  });
  return tbl(['#','Company','Business','Growth','Valuation','Risk','Screen','Standing'],
    rows, { num:[2,3,4,5,6], chunk:14 });
}

/* Why each of the three is there, in its own words and its own numbers. */
function eqScreenChosen(rep, p0){
  var sc = rep && rep.screen;
  if(!sc || !arr(sc.top3).length) return '';
  var keys = ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'];
  var pill = function(k){
    try{ return (window.EQ && window.EQ.scoring.PILLARS[k] || {}).label || k; }catch(e){ return k; }
  };
  /* Where a company has also been researched in full, its reported financials
     are shown beside the screen that picked it — which is the comparison a
     reader wants and the one the document never offered. */
  var researched = {};
  arr(rep.full).forEach(function(c){ researched[String(c.symbol||'').toUpperCase()] = c; });

  return arr(sc.top3).map(function(r, i){
    var ratings = r.ratings || {};
    var ev = keys.map(function(k){
      var x = ratings[k];
      var v = (x && typeof x === 'object') ? x.score : x;
      var why = (x && typeof x === 'object') ? S(x.evidence) : '';
      if(typeof v !== 'number') return null;
      return { cells:[ e(pill(k)), '<b>' + n(v,0) + '</b>',
        why ? e(why) : '<span class="mut">no evidence was given for this rating</span>' ] };
    }).filter(Boolean);

    var full = researched[String(r.symbol||'').toUpperCase()];
    var fin = '';
    if(full){
      /* The latest year, whichever position it holds in the payload — and for
         a bank, the operating line the audit derived, never the payload's
         `ebit`. This table read `ebit` and called it pre-provision operating
         profit: the fourth place that defect has been found, after the tear
         sheet twice and the sector's company section. It also took the LAST
         row of the array as the latest year, and printed FY24 for a company
         whose accounts ran to FY26. */
      var ann = arr(full.financials && full.financials.annual).slice().sort(function(a, b){
        var ya = Number((/\d{2,4}/.exec(S(a.period)) || [0])[0]), yb = Number((/\d{2,4}/.exec(S(b.period)) || [0])[0]);
        return (ya < 100 ? ya + 2000 : ya) - (yb < 100 ? yb + 2000 : yb); });
      var last = ann.length ? ann[ann.length-1] : null;
      if(last){
        var lender = !!full.lender;
        var ll = lender ? arr(full.lenderLines).filter(function(x){
          return x && x.available !== false && S(x.period) === S(last.period); })[0] : null;
        var opRow = lender
          ? (ll && typeof ll.preProvisionOperatingProfit === 'number'
              ? { cells:['Pre-provision operating profit', eqNum(ll.preProvisionOperatingProfit, 0)] } : null)
          : { cells:['EBITDA', eqNum(last.ebitda, 0)] };
        var mu0 = moneyUnit(p0);
        fin = '<div style="height:2mm"></div>'
          + tbl(['As reported, ' + e(S(last.period || 'latest year')) + (mu0 ? ' \u00b7 ' + mu0 + ', except EPS in \u20B9' : ''), 'Value'], [
              { cells:[lender ? 'Interest income' : 'Revenue', eqNum(last.revenue,0)] },
              opRow,
              { cells:['Profit after tax', eqNum(last.netProfit,0)] },
              { cells:['EPS diluted', eqNum(last.epsDiluted,2)] }
            ].filter(Boolean), { num:[1] });
      }
    }

    return '<div class="ir-box" style="margin-bottom:3mm">'
      + '<h4>' + (i+1) + '. ' + e(S(r.name) || S(r.symbol))
        + ' <span class="mut">— screen ' + n(r.score,1) + ' of 100</span></h4>'
      + (S(r.why) ? '<p class="lead">' + e(S(r.why)) + '</p>' : '')
      + tbl(['Rated on','Score','The evidence behind it'], ev, { num:[1] })
      + fin
      + (full ? '' : '<p class="note">Not yet researched in full. The screen nominates it; the '
          + 'company research run is what tests it.</p>')
      + '</div>';
  }).join('');
}

/* What the screen could not settle. A ranking with ties inside the noise band
   is a ranking the reader should not read as an ordering. */
function eqScreenTies(rep){
  var sc = rep && rep.screen;
  if(!sc || !arr(sc.ties).length) return '';
  return '<div class="note warn"><b>' + countOf(sc.ties.length, 'pair') + ' too close to separate.</b> '
    + arr(sc.ties).map(function(t){
        return e(S(t.a)) + ' and ' + e(S(t.b)) + ' are ' + n(t.gap,1) + ' points apart';
      }).join('; ')
    + '. A gap that small is inside the noise of any rating scale. Treat them as equally '
    + 'placed rather than as ranked against each other.</div>';
}

function eqFunnel(p, lang){
  var rep = eqRep(p), u = rep.universe || {}, c = rep.counts || {};
  /* The funnel is the screen's funnel. "Shortlisted for analysis" read
     counts.universe — the companies that have come back from a full research
     run — so a twelve-bank screen drew a funnel reading 1, 1, 1, 0 and told
     the reader the sector contained one company. Every stage the screen owns
     now comes from the screen, and the research stages are named as such. */
  var sc = rep.screen, k = (sc && sc.counts) || null;
  var rows = [
    { cells:['Identified in the sector', u.identified == null ? '&mdash;' : n(u.identified,0)] },
    { cells:['Shortlisted and rated', n(k ? k.shortlisted : (c.universe || 0), 0)] }
  ];
  if(k){
    rows.push({ cells:['Rated on all four pillars', n(k.rated || 0, 0)] });
    rows.push({ cells:['Nominated for full research', n(k.chosen || 0, 0)] });
  }
  rows.push({ cells:['Researched in full so far', n(c.universe || 0, 0)] });
  rows.push({ cells:['Cleared the coverage floor', n(c.scored || 0, 0)] });
  rows.push({ cells:['Eligible for the Top 3', n(c.top3Eligible || 0, 0)] });
  rows.push({ cells:['Barred by the kill switch', n((rep.excludedFromTop3 || []).length, 0)] });
  var out = tbl(['Stage','Companies'], rows, { num:[1] });
  var ex = arr(u.exclusions);
  if(ex.length){
    out += '<div style="height:2mm"></div>'
      + tbl(['Screened out','Why'], ex.slice(0,30).map(function(x){
          return { cells:['<span class="en">' + e(S(x.symbol)) + '</span>', e(S(x.reason))] }; }));
  }
  return out;
}

/* The four lenses. They are expected to disagree; a table that always named the
   same company would mean the lenses were not doing anything. */
function eqLenses(p, lang){
  var L4 = eqRep(p).lenses || {};
  function nameOf(a){ return (a && a.length) ? (S(a[0].name) || S(a[0].symbol)) : '—'; }
  function scoreOf(a, k){
    if(!a || !a.length) return '&mdash;';
    var c = a[0];
    var v = k === 'overall' ? (c.overall && c.overall.score)
          : (c.pillars && c.pillars[k] && c.pillars[k].score);
    return eqNum(v);
  }
  return tbl(['Lens','Leads','Score'], [
    { cells:['Best business', e(nameOf(L4.bestBusiness)), scoreOf(L4.bestBusiness,'businessQuality')] },
    { cells:['Best investment today', e(nameOf(L4.bestInvestmentToday)), scoreOf(L4.bestInvestmentToday,'overall')] },
    { cells:['Highest multibagger potential', e(nameOf(L4.highestMultibagger)), scoreOf(L4.highestMultibagger,'growthMultibagger')] },
    { cells:['Best value or GARP', e(nameOf(L4.bestValueGarp)), scoreOf(L4.bestValueGarp,'valuationOpportunity')] }
  ], { num:[2] })
  + '<div class="mut" style="margin-top:1.5mm">These need not be the same company, and usually are not.</div>';
}

/* The ranking table. A tie inside the noise band is printed as a tie, because
   ranking to one decimal claims a precision the ratings do not have. */
function eqRankTable(p, list, lang){
  var rep = eqRep(p);
  return tbl(['#','Company','Overall','Business','Growth','Value','Risk','Forensic'],
    (list || []).map(function(c){
      return { cells:[
        '<span class="en">' + (c.rank == null ? '—' : c.rank + (c.tied ? '=' : '')) + '</span>',
        '<span class="en">' + e(S(c.name) || S(c.symbol)) + '</span>'
          + (c.eligibleForTop3 ? '' : ' <span class="neg">barred</span>'),
        '<b>' + eqNum(c.overall && c.overall.score) + '</b>',
        eqNum(c.pillars && c.pillars.businessQuality && c.pillars.businessQuality.score),
        eqNum(c.pillars && c.pillars.growthMultibagger && c.pillars.growthMultibagger.score),
        eqNum(c.pillars && c.pillars.valuationOpportunity && c.pillars.valuationOpportunity.score),
        eqNum(c.pillars && c.pillars.riskQuality && c.pillars.riskQuality.score),
        c.forensicScore == null ? '&mdash;' : n(c.forensicScore, 0)
      ]};
    }), { num:[2,3,4,5,6,7] })
  + (arr(rep.ties).length
      ? '<div class="note">' + arr(rep.ties).map(function(t){ return e(S(t)); }).join(' ') + '</div>'
      : '');
}

/* Valuation scenarios for one company. */
function eqScenarios(c, lang){
  var v = c.valuation || {};
  var rows = arr(v.scenarios).map(function(s){
    return { cells:[
      e(S(s.scenario)),
      s.fairValue == null ? '&mdash;' : '₹' + n(s.fairValue,2),
      s.upside && s.upside.available ? eqSignedPct(s.upside.value) : '&mdash;',
      s.probability == null ? '&mdash;' : Math.round(s.probability*100) + '%',
      '<span class="mut">' + e(S(s.assumptions)) + '</span>'
    ]};
  });
  var out = tbl(['Scenario','Fair value a share','Against price','Probability','Assumptions'],
    rows, { num:[1,2,3] });
  var kv = [];
  if(v.currentPrice != null) kv.push(['Price', '₹' + n(v.currentPrice,2)
    + (v.priceAsOf ? ' as at ' + e(S(v.priceAsOf)) : ' <span class="neg">undated</span>')]);
  if(v.marginOfSafety && v.marginOfSafety.available) kv.push(['Margin of safety to base', eqSignedPct(v.marginOfSafety.value)]);
  if(v.asymmetry && v.asymmetry.available && v.asymmetry.ratio != null)
    kv.push(['Upside to downside', n(v.asymmetry.ratio,2) + 'x']);
  if(kv.length) out += '<div style="height:2mm"></div>' + tbl(['Measure','Value'],
    kv.map(function(x){ return { cells:[x[0], x[1]] }; }), { num:[1] });
  return out;
}

/* What the market is missing, with the consensus arithmetic beside it. */
function eqVariant(c, lang){
  var vp = c.variantPerception, cs = c.consensus || {};
  var out = '';
  if(vp){
    out += tbl(['','Position'], [
      { cells:['Market believes', e(S(vp.marketBelieves))] },
      { cells:['Research indicates', e(S(vp.researchIndicates))] },
      { cells:['Where they differ', e(S(vp.difference))] },
      { cells:['Evidence', e(S(vp.evidence))] },
      { cells:['Consequence', e(S(vp.consequence))] }
    ]);
  }
  if(cs.available && arr(cs.lines).length && !modelPlausible(c)){
    out += '<div class="note">Consensus from ' + e(S(cs.source))
      + (cs.asOf ? ', as at ' + e(S(cs.asOf)) : '')
      + ' is not set against our model here, because the model\u2019s projections failed the plausibility check and are not printed.</div>';
  } else if(cs.available && arr(cs.lines).length){
    out += '<div style="height:2mm"></div>'
      + tbl(['Line','Year','Consensus','Our model','Difference'],
          arr(cs.lines).map(function(l){
            var cl = fyLabels(c, 2);
            return { cells:[e(({revenue:'Revenue',ebitda:'EBITDA',eps:'EPS'})[S(l.line)] || S(l.line)),
              '<span class="en">' + e(cl[Number(l.year) - 1] || ('Y' + l.year)) + '</span>',
              n(l.consensus,2), '<b>' + n(l.ours,2) + '</b>', eqSignedPct(l.deltaPct)] };
          }), { num:[1,2,3,4] })
      + '<div class="mut" style="margin-top:1.5mm">Consensus from ' + e(S(cs.source))
        + (cs.estimateCount ? ', ' + cs.estimateCount + ' estimates' : '')
        + (cs.asOf ? ', as at ' + e(S(cs.asOf)) : '') + '.</div>';
  } else if(cs.reason){
    out += '<div class="note">' + e(S(cs.reason)) + '</div>';
  }
  return out;
}

/* Required compound return for each multiple. Arithmetic, not a forecast. */
function eqMultibagger(c, lang){
  var mb = c.multibagger || {}, grid = arr(mb.required);
  if(!grid.length) return '';
  var hs = arr(grid[0].horizons);
  return tbl(['Multiple'].concat(hs.map(function(h){ return h.horizon; })),
      grid.map(function(m){
        return { cells:[m.multiple + 'x'].concat(arr(m.horizons).map(function(h){
          return n(h.requiredCagrPct,1) + '%'; })) };
      }), { num:hs.map(function(_,i){ return i+1; }) })
    + '<div class="mut" style="margin-top:1.5mm">Compound annual return the share price must '
    + 'sustain. Arithmetic, not a forecast.</div>'
    + (S(mb.chain) ? '<div class="note">' + e(S(mb.chain)) + '</div>' : '');
}

/* Accounting quality. The components are the insight, not the total. */
function eqForensic(c, lang){
  var f = c.forensic;
  if(!f) return '<div class="note">No forensic work was supplied, so this company cannot enter the Top 3.</div>';
  if(!f.available) return '<div class="note">' + e(S(f.reason)) + '</div>';
  var out = tbl(['Measure','Value'], [
    { cells:['Forensic score', '<b>' + n(f.score,0) + '</b> / 100 · ' + e(S(c.forensicBand))] },
    { cells:['Tests computed', n(f.tested,0) + ' of ' + n(f.testsAttempted,0) + ' attempted'] },
    { cells:['Findings raised', n(arr(f.flags).length,0)] }
  ], { num:[1] });
  if(arr(f.flags).length){
    out += '<div style="height:2mm"></div>'
      + tbl(['Severity','Test','Finding'], arr(f.flags).map(function(x){
          return { cells:[
            '<span class="' + (x.severity === 'severe' ? 'neg' : '') + '">' + e(S(x.severity)) + '</span>',
            e(S(x.source)), e(S(x.detail))] };
        }));
  }
  if(arr(f.notComputed).length){
    out += '<div class="mut" style="margin-top:1.5mm">Not computed: '
      + arr(f.notComputed).map(function(x){ return e(S(x.name)); }).join(', ')
      + '. An untested measure is unknown, not clean.</div>';
  }
  return out;
}

/* Registers. A register never searched and one that came back clean look
   identical unless the report says which is which. */
function eqLitigation(c, lang){
  var l = c.litigation;
  if(!l || !l.available) return '<div class="note">No litigation search was recorded. '
    + 'An empty list is not evidence that nothing exists.</div>';
  var out = tbl(['Measure','Value'], [
    { cells:['Registers searched', n(l.registersSearched,0) + ' of ' + n(l.registersApplicable,0)] },
    { cells:['Essential coverage', Math.round((l.essentialCoverage||0)*100) + '%'] },
    { cells:['Came back clear', n(l.clear,0)] },
    { cells:['Unreachable', n(arr(l.unreachable).length,0)] },
    { cells:['Matters found', n(arr(l.matters).length,0)] }
  ], { num:[1] });
  if(arr(l.matters).length){
    out += '<div style="height:2mm"></div>'
      + tbl(['Register','Subject','Severity','Matter'], arr(l.matters).map(function(m){
          return { cells:[e(S(m.register)), e(S(m.subjectName) || S(m.subject)),
            '<span class="' + (m.severity === 'severe' ? 'neg' : '') + '">' + e(S(m.severity)) + '</span>',
            e(S(m.summary))] };
        }));
  }
  /* Every register, with what happened to it (build 22). Tejas: "Fix this
     — 11 essential registers were never searched." A list of names in a
     sentence told the reader nothing they could act on; the table says which
     register, whether it matters, what came back, and where it is searched,
     so a gap is a task rather than a shrug. */
  var byReg = {};
  arr(l.searched).forEach(function(x){
    var k = S(x.register); (byReg[k] = byReg[k] || []).push(x); });
  var never = {};
  arr(l.neverSearched).forEach(function(x){ never[S(x.id)] = x; });
  var regs = (window.EQ && window.EQ.litigation && window.EQ.litigation.REGISTERS) ? window.EQ.litigation.REGISTERS : null;
  if(regs){
    var rows = regs.filter(function(r){ return byReg[r.id] || never[r.id]; }).map(function(r){
      var hits = byReg[r.id] || [];
      var outc = hits.map(function(h){ return S(h.outcome); });
      var status = !hits.length ? (r.essential ? '<b class="neg">not searched</b>' : '<span class="mut">not searched</span>')
        : outc.indexOf('matters found') >= 0 ? '<b>matters found</b>'
        : outc.indexOf('register unreachable') >= 0 ? '<span class="neg">unreachable</span>'
        : '<span class="pos">clear</span>';
      var what = hits.length ? e(hits.map(function(h){ return S(h.detail); }).filter(Boolean).join('; ') || '\u2014')
        : '<span class="mut">' + e(r.find) + '</span>';
      return { cells:[ e(r.name) + (r.essential ? '' : ' <span class="mut">(if relevant)</span>'),
        status, what ] };
    });
    /* Essential gaps first, then what was found, then the optional registers. */
    var rank = function(r){ return /neg">not searched/.test(r.cells[1]) ? 0 : /mut">not searched/.test(r.cells[1]) ? 2 : 1; };
    rows.sort(function(a, b){ return rank(a) - rank(b); });
    out += '<h4>Register by register</h4>'
      + tbl(['Register','Result','What was searched, or where to search it'], rows,
          { headWrap:true, widths:['30%','14%','56%'] });
  } else if(arr(l.neverSearched).length){
    out += '<div class="mut" style="margin-top:1.5mm">Not searched: '
      + arr(l.neverSearched).map(function(x){ return e(S(x.name)); }).join(', ') + '.</div>';
  }
  if(S(l.caveat)) out += gapNoteRich(e(S(l.caveat))
    + ' On the Import page, the review card\u2019s \u201cCopy follow-up prompt\u201d sends the same chat a request '
    + 'for these registers only, and the reply is merged into this research.', 'The record is incomplete.');
  return out;
}

/* Liquidity, expressed as the thing that actually binds: how long a position
   takes to build. */
function eqLiquidity(c, lang, p){
  var l = c.liquidity;
  if(!l || !l.available) return '<div class="note">' + e(S(l && l.reason) || 'No liquidity data supplied.') + '</div>';
  var out = tbl(['Measure','Value'], [
    { cells:['Average daily traded value', money(l.avgDailyValue, rep$(p))] },
    { cells:['Impact cost', l.impactCostPct == null ? '&mdash;' : n(l.impactCostPct,2) + '%'] },
    { cells:['Free float', l.freeFloatPct == null ? '&mdash;' : n(l.freeFloatPct,1) + '%'] }
  ], { num:[1] })
  + '<div style="height:2mm"></div>'
  + tbl(['Position size','Trading days to build'], arr(l.sizes).map(function(s){
      return { cells:[money(s.positionSize, rep$(p), s.positionSize < 1 ? 2 : 0), s.daysToBuild < 0.1 ? 'under 0.1' : n(s.daysToBuild,1)] }; }), { num:[1] })
  + '<div class="mut" style="margin-top:1.5mm">At ' + e(S(l.participationAssumed)) + '.</div>';
  if(S(l.reconciled)) out += '<div class="mut" style="margin-top:1mm">' + e(S(l.reconciled)) + '</div>';
  if(S(l.caution)) out += '<div class="note">' + e(S(l.caution)) + '</div>';
  return out;
}

function eqList(items, cls){
  items = arr(items).filter(Boolean);
  if(!items.length) return '';
  return '<ul class="ir-ul' + (cls ? ' ' + cls : '') + '">'
    + items.map(function(x){ return '<li>' + e(S(typeof x === 'string' ? x : (x.risk || x.event || x))) + '</li>'; }).join('')
    + '</ul>';
}

/* ===================== figures =====================================
   Every chart the documents draw from the engine's own report model. Each one
   refuses when the data is not there, so a thin payload loses a figure and
   gains a stated absence rather than a chart of nothing. */
function CH_(){ return window.EQCharts || null; }

function figFunnel(p){
  var K=CH_(); if(!K) return '';
  var rep=eqRep(p), u=rep.universe||{}, c=rep.counts||{};
  /* The screen's own stages, where there is a screen. Drawing the funnel from
     the research counts gave a twelve-bank sector a funnel of 1, 1, 1, 0. */
  var k = (rep.screen && rep.screen.counts) || null;
  var steps = k
    ? [ { label:'Identified in the sector', value:u.identified },
        { label:'Shortlisted and rated', value:k.shortlisted },
        { label:'Rated on all four', value:k.rated },
        { label:'Nominated', value:k.chosen },
        { label:'Researched in full', value:c.universe } ]
    : [ { label:'Identified in the sector', value:u.identified },
        { label:'Taken to analysis', value:c.universe },
        { label:'Scored', value:c.scored },
        { label:'Cleared the kill switch', value:c.top3Eligible } ];
  return K.funnel({ title:'From the sector to the three: the screening funnel', source:'This run', unit:'number of companies',
    steps: steps.filter(function(s){ return typeof s.value==='number'; }) });
}

function figScoreBullets(c){
  var K=CH_(); if(!K||!c) return '';
  var PIL=(window.EQ&&window.EQ.scoring.PILLARS)||{};
  return K.bullets({ title:'Scoring models — '+(S(c.name)||S(c.symbol)),
    source:'Computed by the application from the component ratings',
    note:'Each bar is a score out of 100. The four models — business quality, growth, '
       + 'valuation and risk — are weighted together into the Overall figure at the foot. '
       + 'A score under about 45 means the evidence gathered did not support that model.',
    rows:Object.keys(PIL).map(function(k){
      return { label:PIL[k].label, max:100,
               value:(c.pillars&&c.pillars[k]&&c.pillars[k].score) };
    }).concat([{ label:'Overall', max:100, value:(c.overall&&c.overall.score) }]) });
}

function figTop3(rep){
  var K=CH_(); if(!K) return '';
  var t=arr(rep.top3); if(!t.length) return '';
  return K.columns({ title:'The nominated companies across the four scoring models',
    source:'Computed by the application', unit:'score, 0 to 100', xTitle:'Company',
    categories:t.map(function(c){ return S(c.symbol); }),
    series:['businessQuality','growthMultibagger','valuationOpportunity','riskQuality']
      .map(function(k){
        var PIL=(window.EQ&&window.EQ.scoring.PILLARS)||{};
        return { name:(PIL[k]||{}).label||k,
                 values:t.map(function(c){ return c.pillars&&c.pillars[k]?c.pillars[k].score:null; }) };
      }) });
}

/* The valuation range across every method that produced one, against the price.
   The single most informative figure in a research report. */
/* Build 45: the residual-income value, year by year. */
function eqResidual(c){
  var ri = c.model && c.model.residualIncome;
  if(!ri || !ri.available) return '';
  return '<p>A business is worth its book plus the value of what it earns above the return its owners require on that book. '
    + 'Starting from ' + e(S(ri.bookPeriod)) + ' book of ₹' + n(ri.bookPerShare,2) + ' a share, growing by the '
    + n(100 - ri.payoutPct,1) + '% of earnings the company has retained (' + (ri.payoutYears > 1 ? 'its average payout over ' + ri.payoutYears + ' years' : 'its last payout') + ' was ' + n(ri.payoutPct,1)
    + '%), at a cost of equity of ' + n(ri.costOfEquityPct,1) + '% and long-run growth of ' + n(ri.growthPct,1) + '%, the value is <b>₹' + n(ri.value,2) + ' a share</b>, '
    + n(ri.impliedPb,2) + '× book' + (ri.upsidePct != null ? ', ' + (ri.upsidePct >= 0 ? '+' : '') + n(ri.upsidePct,1) + '% from the price' : '') + '. '
    + 'Of that, ' + n(ri.terminalShare,1) + '% is the value beyond the forecast years.</p>'
    + tbl(['Year','Opening book (₹)','EPS (₹)','Return on book','Required (₹)','Residual (₹)','Present value (₹)'],
        arr(ri.rows).map(function(r){ return { cells:[e(S(r.year)), n(r.openingBook,2), n(r.eps,2), n(r.roePct,1) + '%', n(r.required,2),
          (r.residual < 0 ? '<span class="neg">' + n(r.residual,2) + '</span>' : n(r.residual,2)), n(r.presentValue,2)] }; }), { num:[1,2,3,4,5,6] })
    + '<div class="mut" style="margin-top:1.5mm">' + e(S(ri.formula)) + '. Book ₹' + n(ri.bookPerShare,2) + ' + forecast years ₹' + n(ri.sumPresentValue,2)
    + ' + beyond ₹' + n(ri.terminal,2) + ' = ₹' + n(ri.value,2) + '. Earnings per share are the driver model’s.</div>';
}

/* Build 48: risk and reward. Each valuation case as a move from today's price,
   with its probability, and the probability-weighted target beside them:
   how far down the bear case is against how far up the bull case is. */
function figRiskReward(c){
  var K=CH_(); if(!K||!c) return '';
  var v=c.valuation||{}, p=v.currentPrice, sc=arr(v.scenarios);
  if(!(typeof p==='number'&&p>0)||!sc.length) return '';
  var by={}; sc.forEach(function(s){ if(typeof s.fairValue==='number') by[s.scenario]=s; });
  var keys=['bear','base','bull'].filter(function(k){ return by[k]; });
  if(keys.length<2) return '';
  var pr=function(s){ var q=s.probability; return typeof q==='number' ? (q>1?q:q*100) : null; };
  var cats=keys.map(function(k){ var q=pr(by[k]); return k.charAt(0).toUpperCase()+k.slice(1)+(q!=null?' ('+n(q,0)+'%)':''); });
  var vals=keys.map(function(k){ return (by[k].fairValue/p-1)*100; });
  var call=c.call;
  if(call&&typeof call.target==='number'){ cats.push('Weighted target'); vals.push((call.target/p-1)*100); }
  var down=by.bear?(by.bear.fairValue/p-1)*100:null, up=by.bull?(by.bull.fairValue/p-1)*100:null;
  var ratio=(down!=null&&down<0&&up!=null&&up>0)?up/-down:null;
  return K.columns({ title:(S(c.name)||S(c.symbol))+': risk and reward from ₹'+n(p,2),
    source:'Valuation cases from the research; moves and the weighted target computed by the application',
    unit:'% from today’s price', xTitle:'Case (probability)', yFmt:function(x){ return n(x,0); },
    vFmt:function(x){ return (x>0?'+':'')+n(x,1)+'%'; }, categories:cats,
    series:[{ name:'Move to the case’s value', values:vals }],
    note: ratio!=null ? 'The bull case is '+n(ratio,1)+'× as far up as the bear case is down.' : (down!=null&&down>=0 ? 'Even the bear case is above today’s price.' : 'The bull case is not above today’s price.') });
}

function figFootball(c){
  var K=CH_(); if(!K||!c) return '';
  var v=c.valuation||{}, rows=[];
  var sc=arr(v.scenarios), by={};
  sc.forEach(function(s){ by[s.scenario]=s.fairValue; });
  if(typeof by.bear==='number' && typeof by.bull==='number'){
    rows.push({ label:'Scenarios, bear to bull', low:by.bear, high:by.bull, mid:by.base });
  }
  var mv=c.model&&c.model.valuation;
  if(mv&&mv.available&&typeof mv.perShare==='number'){
    var g=c.model.rateGrid, lo=g&&g.available?g.low:null, hi=g&&g.available?g.high:null;
    rows.push({ label:'Driver model, across the grid',
      low:(typeof lo==='number'?lo:mv.perShare*0.85),
      high:(typeof hi==='number'?hi:mv.perShare*1.15), mid:mv.perShare, color:K.palette.navy });
  }
  var jp=c.model&&c.model.justifiedPb;
  if(jp&&jp.available){
    var gv=[]; arr(jp.grid).forEach(function(r){ arr(r.values).forEach(function(x){ if(typeof x==='number') gv.push(x); }); });
    rows.push({ label:'Justified price to book', low:Math.min.apply(null,gv.length?gv:[jp.value]), high:Math.max.apply(null,gv.length?gv:[jp.value]), mid:jp.value, color:K.palette.navy });
  }
  var rv=c.model&&c.model.residualIncome;
  if(rv&&rv.available&&typeof rv.value==='number'){
    /* Build 45: one percentage point either way on the cost of equity. */
    var lo2=rv.value, hi2=rv.value;
    try{ var vf=function(dk){ var K=rv.costOfEquityPct/100+dk, G=rv.growthPct/100, P=rv.payoutPct/100, B=rv.bookPerShare, pv=0, last=0;
      if(K<=G) return null; rv.rows.forEach(function(r,i){ last=r.eps-K*B; pv+=last/Math.pow(1+K,i+1); B=B+r.eps*(1-P); });
      return rv.bookPerShare+pv+last*(1+G)/(K-G)/Math.pow(1+K,rv.rows.length); };
      var a1=vf(0.01), a2=vf(-0.01); if(typeof a1==='number') lo2=Math.min(lo2,a1); if(typeof a2==='number') hi2=Math.max(hi2,a2); }catch(e2){}
    rows.push({ label:'Residual income', low:lo2, high:hi2, mid:rv.value, color:K.palette.navy });
  }
  var tc=c.technicals;
  if(tc&&tc.parts&&tc.parts.range&&tc.parts.range.available){
    rows.push({ label:'52-week range', low:tc.parts.range.low, high:tc.parts.range.high,
      color:K.palette.s3 });
  }
  if(!rows.length) return K.unavailable('Valuation range','No method produced a range.');
  /* Say what the picture shows. A band that sits entirely above the price is
     the whole argument; one that straddles it is a different conclusion. */
  var note2 = '';
  if(typeof v.currentPrice === 'number'){
    var spans = rows.filter(function(r){ return typeof r.low === 'number' && typeof r.high === 'number'; });
    var allAbove = spans.length && spans.every(function(r){ return r.low > v.currentPrice; });
    var allBelow = spans.length && spans.every(function(r){ return r.high < v.currentPrice; });
    note2 = 'Each bar is the range one method produces; the dashed line is the price paid today, '
      + n(v.currentPrice,2) + '. '
      + (allAbove ? 'Every method puts the business above the price, so the methods agree and the '
          + 'question is the size of the gap rather than its direction.'
        : allBelow ? 'Every method puts the business below the price. The thesis has to rest on '
            + 'something none of these methods captures.'
          : 'The methods straddle the price, so the conclusion depends on which one you weight.');
  }
  return K.footballField({ title:(S(c.name)||S(c.symbol)) + ': valuation range against the price',
    source:'Computed by the application', note:note2, price:v.currentPrice, rows:rows,
    unit:'₹ a share', xTitle:'Value per share, ₹' });
}

/* Is the driver model's output a forecast, or noise?
 *
 * The model multiplies drivers the research supplies. When those drivers and
 * the reported accounts disagree about their units — volumes in absolute
 * numbers against revenue in crore is the usual way — it returns revenue of
 * seventeen crore crore and a margin of minus two thousand percent, with
 * perfect arithmetic. None of the checks on the model's own consistency catch
 * that, because it IS consistent. What catches it is the accounts: a first
 * projected year more than three times, or less than a third of, the last
 * reported year is not a forecast of the same company. */
function modelPlausible(c){
  var m = c && c.model && c.model.model;
  if(!m || !m.available || m.projectionsUsable === false) return false;
  var ys = arr(m.years);
  if(!ys.length) return false;
  var bad = ys.some(function(y){
    return (typeof y.revenue === 'number' && y.revenue <= 0)
        || (typeof y.ebitdaMargin === 'number' && Math.abs(y.ebitdaMargin) > 100);
  });
  if(bad) return false;
  /* The audit's sign check: every reported year profitable and every
     projected year a loss is a model of some other business. */
  var rep = arr(c.financials && c.financials.annual).map(function(r){ return r && r.netProfit; })
    .filter(function(v){ return typeof v === 'number'; });
  var prj = ys.map(function(y){ return y.pat != null ? y.pat : (y.netProfit != null ? y.netProfit : y.epsDiluted); })
    .filter(function(v){ return typeof v === 'number'; });
  if(rep.length && prj.length && rep.every(function(v){ return v > 0; })
     && prj.some(function(v){ return v < 0; })) return false;
  var ann = arr(c.financials && c.financials.annual).filter(function(r){
    return r && typeof r.revenue === 'number' && r.revenue > 0; });
  if(ann.length && typeof ys[0].revenue === 'number'){
    var last = ann.reduce(function(a, r){
      var k = (/\d{2,4}/.exec(S(r.period)) || [0])[0]; k = Number(k); if(k < 100) k += 2000;
      return (!a || k > a.k) ? { k:k, v:r.revenue } : a; }, null);
    var ratio = ys[0].revenue / last.v;
    if(ratio > 3 || ratio < 1/3) return false;
  }
  return true;
}
function figForecast(c){
  var K=CH_(); if(!K) return '';
  var m=c.model&&c.model.model;
  if(!m||!m.available) return '';
  /* Not for a lender: the same projections the statements refuse. */
  if(m.projectionsUsable === false) return '';
  var ys=arr(m.years);
  /* A margin outside ±100% or a negative revenue is not a forecast, it is a
     model whose inputs did not agree about their units. The sector report Tejas
     sent back carried this chart with a margin axis running from -2,550% to
     -2,800%. A plot of that is worse than no plot. */
  if(!modelPlausible(c)) return '';
  return K.columnLine({ title:(S(c.name)||S(c.symbol)) + ': forecast revenue and EBITDA margin',
    source:'Driver model, built by the application', unit:'₹ Crs', unit2:'%',
    xTitle:'Financial year (E = estimate)',
    yFmt:function(v){ return n(v,0); },
    categories:fyLabels(c, ys.length),
    bars:{ name:'Revenue', values:ys.map(function(y){ return y.revenue; }) },
    line:{ name:'EBITDA margin', fmt:function(t){ return n(t,0); },
           values:ys.map(function(y){ return y.ebitdaMargin; }) } });
}

/* A report built on the reader's own assumptions says so, at the top, before
   anything else. Every number below the banner — the forecast, the intrinsic
   value, the upside, the commentary reading it — has been recomputed on the
   drivers named here, and a reader who picks the document up a month later has
   no other way of knowing that. The research's own figures are printed
   alongside, so the two are never confused. */
function eqScenarioBanner(rep){
  var sc = rep && rep.run && rep.run.scenario;
  if(!sc || !arr(sc.changed).length) return '';
  var one = function(v, scale){
    return (typeof v === 'number')
      ? (v * (scale || 1)).toFixed(2).replace(/\.00$/,'') : '—'; };
  return '<div class="scnban">'
    + '<b>This report is a scenario, not the research’s own case.</b> '
    + 'The assumptions below were changed by the reader, and every figure in this document '
    + 'has been rebuilt on them through the same engine that produced the base case.'
    + '<table class="kv"><tbody>'
    + arr(sc.changed).map(function(d){
        return '<tr><td>' + e(S(d.label)) + '</td>'
          + '<td class="num">' + one(d.from, d.scale) + e(S(d.unit || '')) + '</td>'
          + '<td class="num"><b>' + one(d.to, d.scale) + e(S(d.unit || '')) + '</b></td></tr>';
      }).join('')
    + '</tbody></table>'
    + '<div class="mut">Left column: what the research assumed. Right: what this report was '
    + 'built on. Everything not listed here is unchanged.</div></div>';
}

/* What the market has paid for this company, against what it pays now.

   A multiple quoted on its own is not an argument. "It trades at 8x" invites
   the question 8x against what, and the honest answers are three: against its
   peers, against what the business is worth, and against its own history. The
   first two are elsewhere in this pillar; this is the third.

   The band is drawn at one standard deviation either side of the period mean,
   and the series is built by the engine — see multipleBands in valuation.js
   for why each point is divided by the figure that had actually been reported
   by that date rather than by today's. */
function eqMultipleBands(c){
  var m = c && c.multipleBands;
  if(!m) return '';
  if(!m.available){
    /* Said, not silently dropped: a reader who has seen this section on one
       report should be told why it is absent from another. */
    return '<div class="note">' + e(S(m.reason || 'not available')) + '</div>';
  }
  var vals = arr(m.points).map(function(x){ return x.value; });
  var cats = arr(m.points).map(function(x, i){
    var step = Math.ceil(vals.length / 6);
    return (i % step === 0 && x.date) ? String(x.date).slice(0,7) : '';
  });
  var flat = function(v){ return vals.map(function(){ return v; }); };

  var chart = '';
  try{
    chart = CH_().lines({
      categories: cats, wide: true, unit: 'x', xTitle: 'Month',
      title: S(m.metric) + ' against its own history, with one standard deviation either side',
      series: [
        { name: m.metric, values: vals },
        { name: 'Mean ' + n(m.mean,2) + 'x', values: flat(m.mean), dashed: true },
        { name: '+1 SD ' + n(m.plusOne,2) + 'x', values: flat(m.plusOne), dashed: true },
        { name: '−1 SD ' + n(m.minusOne,2) + 'x', values: flat(m.minusOne), dashed: true }
      ],
      source: 'Computed from the fetched price series and reported '
        + (m.metric === 'P/B' ? 'shareholders’ equity' : 'earnings per share') + '.'
    });
  }catch(err){ chart = ''; }

  return chart
    + tbl(['Reading','Value'], [
        { cells:['Now', '<b>' + n(m.current,2) + 'x</b>'] },
        { cells:['Period mean', n(m.mean,2) + 'x'] },
        { cells:['Standard deviation', n(m.sd,2)] },
        { cells:['Range over the period', n(m.low,2) + 'x – ' + n(m.high,2) + 'x'] },
        { cells:['Where it sits', (m.z>=0?'+':'') + n(m.z,2) + ' SD'] }
      ], { num:[1] })
    + '<div class="note"><b>' + e(S(m.label)) + '.</b> ' + e(S(m.reading)) + '</div>'
    + '<div class="mut">' + e(S(m.note))
      + (arr(m.periods).length ? ' Denominators: ' + e(arr(m.periods).join(', ')) + '.' : '')
      + '</div>';
}

/* THE TEAR SHEET — page one.

   Every reference report opens with one: rating, target, upside, the case in
   three lines, the numbers that decide it, and a price chart. Ours opened with
   a table of contents, which tells a reader what is in the document but
   nothing about the company. This is the single largest structural gap against
   the benchmark reports and it is the first thing anyone sees.

   Everything here is already computed elsewhere in the report. The tear sheet
   states, it does not calculate — if a figure is not available it is left out
   rather than filled with a dash, because a sheet of dashes is worse than a
   shorter sheet. */
function eqTearSheet(p, c, lang){
  if(!c) return '';
  var v = c.valuation || {}, ov = c.overall || {}, sn = c.snapshot || {};
  var price = isNum_(v.currentPrice) ? v.currentPrice : null;

  /* The target is the base case the research supplied, which is the one the
     rest of the document argues. Upside is computed against the live price. */
  var base = null;
  arr(v.scenarios).forEach(function(x){ if(x && x.scenario === 'base') base = x; });
  var target = base && isNum_(base.fairValue) ? base.fairValue : null;
  var up = (isNum_(target) && isNum_(price) && price > 0) ? ((target - price) / price) * 100 : null;

  /* A stance, not a score. A reader wants to know what the work concluded, and
     "72.4 out of 100" is not an answer to that. The bands are the same ones the
     score commentary uses, crossed with whether the price leaves room. */
  var stance = (function(){
    if(!isNum_(ov.score)) return null;
    if(c.eligibleForTop3 === false) return { word: 'Not eligible', cls: 'ts-neg',
      why: 'barred from the Top 3 — see why on the scoring pillar' };
    if(isNum_(up)){
      if(ov.score >= 65 && up >= 20) return { word: 'Constructive', cls: 'ts-pos',
        why: 'the work supports the business and the price leaves room' };
      if(ov.score >= 65 && up <= -10) return { word: 'Fully valued', cls: 'ts-neg',
        why: 'a business the work supports, at a price that already reflects it' };
      if(ov.score < 45) return { word: 'Weak', cls: 'ts-neg', why: 'the evidence does not support the case' };
    }
    return { word: 'Balanced', cls: 'ts-mid', why: 'the case and the price are finely matched' };
  })();

  var head = '<div class="ts-head">'
    + '<div class="ts-name">' + e(S(c.name || c.symbol)) + '</div>'
    + '<div class="ts-sub">' + e(S(c.symbol))
      + (c.exchange ? ' · ' + e(S(c.exchange)) : '')
      + (c.isin ? ' · ' + e(S(c.isin)) : '')
      + (c.sector ? ' · ' + e(secTitleCase(S(c.sector))) : '')
      + '</div></div>';

  /* The four numbers a reader looks for first, in the order they look. */
  var tiles = [];
  /* A share price is in rupees a share, not in the reporting unit — ₹110.15,
     never ₹110.15 Crs. */
  if(isNum_(price)) tiles.push({ k:'Price', v:'₹' + n(price,2),
    s: v.priceAsOf ? 'a share, as at ' + e(S(v.priceAsOf)) : 'a share' });
  if(isNum_(target)) tiles.push({ k:'Base case', v:'₹' + n(target,0),
    s:'a share, on the research’s own base scenario' });
  if(isNum_(up)) tiles.push({ k:'Upside', v:(up>=0?'+':'') + n(up,1) + '%', s:'against the current price',
    cls: up>=0 ? 'ts-pos' : 'ts-neg' });
  if(isNum_(ov.score)) tiles.push({ k:'Overall', v:n(ov.score,1),
    s: (ov.band ? e(S(ov.band)) + ' · ' : '') + 'weighted across four pillars' });

  var tileHtml = tiles.length ? '<div class="ts-tiles">' + tiles.map(function(t){
    return '<div class="ts-tile"><div class="ts-k">' + e(t.k) + '</div>'
      + '<div class="ts-v ' + (t.cls||'') + '">' + t.v + '</div>'
      + (t.s ? '<div class="ts-s">' + t.s + '</div>' : '') + '</div>';
  }).join('') + '</div>' : '';

  var stanceHtml = stance ? '<div class="ts-stance ' + stance.cls + '">'
    + '<b>' + e(stance.word) + '</b> — ' + e(stance.why) + '</div>' : '';

  /* The case, in the analyst's own three lines. */
  var th = arr(c.thesis).slice(0,3);
  var thesisHtml = th.length ? '<div class="ts-sec">The case</div><ol class="ts-th">'
    + th.map(function(t){ return '<li>' + e(S(t)) + '</li>'; }).join('') + '</ol>' : '';

  /* Key statistics — only the ones the payload actually carried. */
  var stats = [];
  var addStat = function(k, val){ if(val !== null && val !== undefined && val !== '') stats.push([k, val]); };
  /* Every row here is in a different unit — a market cap in crore, a price in
     rupees, a holding in percent — so the unit belongs on the row rather than
     on the table. Bare figures are exactly what Tejas could not read: "what is
     that? amount in crore, amount in lacs or just the quantity number." */
  addStat('Market capitalisation', isNum_(sn.marketCap) ? money(sn.marketCap, rep$(p)) : null);
  /* Percentages reach the renderer in percentage points — the engine
     normalises a payload that arrived as fractions before anything reads it.
     This page multiplied by 100 on top of that, so a 29.9% free float printed
     as 2,990% and a 45% twelve-month return as +4,500%. */
  addStat('Free float', isNum_(sn.freeFloatPct) ? n(sn.freeFloatPct,1) + '%' : null);
  addStat('52-week range', (isNum_(sn.week52Low) && isNum_(sn.week52High))
    ? '₹' + n(sn.week52Low,2) + ' – ₹' + n(sn.week52High,2) : null);
  addStat('Average daily traded value', isNum_(sn.avgDailyValue)
    ? money(sn.avgDailyValue, rep$(p)) : null);
  var perf = sn.performance || {};
  addStat('12-month return', isNum_(perf.m12) ? eqSignedPct(perf.m12) : null);
  addStat('Against ' + e(S(perf.benchmark || 'the index')),
    isNum_(perf.m12Relative) ? eqSignedPct(perf.m12Relative) : null);
  var statHtml = stats.length ? '<div class="ts-sec">Key statistics</div>'
    + tbl(['',''], stats.map(function(r){ return { cells:[e(r[0]), r[1]] }; }), { num:[1], plain:true })
    : '';

  /* Key financials — reported years and forecast years side by side, which is
     the comparison the whole document is built to support. */
  var fin = (function(){
    var ann = orderedAnn(c);
    if(!ann.length) return '';
    var rows = ann.slice(-3);
    /* Plain text: tbl() escapes its header cells, so markup passed here is
       printed literally — which is how <SPAN CLASS="EN">FY24</SPAN> ended up
       on the front page of the report. */
    var head2 = [''].concat(rows.map(function(r){ return S(r.period || ''); }));
    var line = function(label, key, dp){
      return { cells: [e(label)].concat(rows.map(function(r){ return n(r[key], dp==null?0:dp); })) };
    };
    /* A BANK'S OPERATING PROFIT IS DERIVED, NOT READ.
   
       This printed "EBITDA 1,23,290" against "Revenue 1,28,206" for PNB. I
       relabelled it "Pre-provision operating profit" and read `ebit` instead,
       which printed 1,22,190 — no better, because the field itself held a
       manufacturer's formula: revenue plus other income less operating costs,
       with the bank's interest expense left below the line. An operating
       profit of ₹1.22 lakh crore on ₹1.28 lakh crore of interest income is not
       a number a bank can produce, and Tejas said so twice.
   
       For a lender, interest expense IS the cost of the product. So the line
       is computed from its components rather than taken from any field:
   
         net interest income = interest income − interest expense
         net total income    = net interest income + other income
         PPOP                = net total income − operating expenses
   
       which gives PNB ₹29,290 Crs, the figure in its filing. The engine's
       audit derives it (src/core/audit.js) and refuses the payload's own
       operating lines, saying so in the report's gaps. */
    var lender = !!c.lender;
    var unitTxt = moneyUnit(p);
    var LL = {};
    arr(c.lenderLines).forEach(function(x){ if(x && x.period) LL[S(x.period)] = x; });
    var derived = function(label, key, dp){
      return { cells: [e(label)].concat(rows.map(function(r){
        var x = LL[S(r.period)];
        return x && isNum_(x[key]) ? n(x[key], dp == null ? 0 : dp) : '&mdash;';
      })) };
    };
    var body = lender
      ? [ derived('Interest income', 'interestIncome'),
          derived('Net interest income', 'netInterestIncome'),
          derived('Pre-provision operating profit', 'preProvisionOperatingProfit'),
          line('Profit after tax', 'netProfit'),
          line('EPS diluted', 'epsDiluted', 2) ]
      : [ line('Revenue', 'revenue'), line('EBITDA', 'ebitda'),
          line('Profit after tax', 'netProfit'), line('EPS diluted', 'epsDiluted', 2) ];
    return '<div class="ts-sec">Key financials, as reported'
      + (unitTxt ? ' <span class="ts-unit">' + e(unitTxt) + ', except EPS in ₹</span>' : '') + '</div>'
      + tbl(head2, body, { num:[1,2,3] })
      + (lender ? '<div class="ts-note">Interest expense is deducted above the operating line, '
          + 'as it is for any lender.</div>' : '');
  })();

  /* The price chart. It exists only now that the series travels with the
     report; before this the tear sheet could not have carried one. */
  var chart = (function(){
    var ph = c.priceHistory;
    var closes = ph && arr(ph.closes).filter(isNum_);
    if(!closes || closes.length < 8) return '';
    /* Weekly closes over two years is ~105 points; label a handful, not all. */
    var dates = arr(ph.dates);
    var cats = closes.map(function(_, i){
      if(!dates.length) return '';
      var step = Math.ceil(closes.length / 6);
      return (i % step === 0 && dates[i]) ? String(dates[i]).slice(0,7) : '';
    });
    try{
      return '<div class="ts-sec">Price, ' + (ph.spacing === 'weekly' ? 'weekly' : 'daily')
        + ' closes</div>'
        + CH_().lines({ categories: cats,
            series: [{ name: S(c.symbol) || 'Price', values: closes }],
            title: '', cls: 'inline', wide: false, unit: '\u20B9 a share',
            source: ph.source ? ('Price history via ' + S(ph.source)) : null });
    }catch(err){ return ''; }
  })();

  /* The three scenarios side by side, with the probability the research put on
     each. A single base case printed alone reads as a forecast; the range is
     what makes it an argument. */
  var scen = (function(){
    var rows = arr(v.scenarios).filter(function(x){ return x && isNum_(x.fairValue); });
    if(rows.length < 2) return '';
    return '<div class="ts-sec">The range</div>'
      + tbl(['Case','Value a share','Probability','Against price'], rows.map(function(x){
          var d = (isNum_(price) && price > 0) ? ((x.fairValue - price) / price) * 100 : null;
          return { cells: [ e(S(x.scenario).replace(/^./, function(m){ return m.toUpperCase(); })),
            '₹' + n(x.fairValue, 0),
            isNum_(x.probability) ? n(x.probability * 100, 0) + '%' : '\u2014',
            isNum_(d) ? eqSignedPct(d) : '\u2014' ] };
        }), { num:[1,2,3] });
  })();

  /* What would break it. A tear sheet that carries only the case is an
     advertisement; the reference reports all carry the disconfirming test
     beside it, and this document already computes them. */
  var breakers = arr(c.thesisBreakers).slice(0,3);
  var brkHtml = breakers.length ? '<div class="ts-sec">What would break the case</div>'
    + '<ul class="ts-br">' + breakers.map(function(t){
        return '<li>' + e(S(t)) + '</li>'; }).join('') + '</ul>' : '';

  /* The single risk the research weighted highest. */
  var topRisk = (function(){
    var rs = arr(c.risks).filter(function(r){ return r && S(r.risk); });
    if(!rs.length) return '';
    rs.sort(function(a,b){ return (b.probability||0) - (a.probability||0); });
    var r0 = rs[0];
    return '<div class="ts-risk"><b>Most likely risk:</b> ' + e(S(r0.risk))
      + (isNum_(r0.probability) ? ' \u2014 ' + n(r0.probability*100,0) + '% likely' : '')
      + (isNum_(r0.impactPct) ? ', ' + n(r0.impactPct,0) + '% impact' : '') + '.</div>';
  })();

  return '<div class="tearsheet">' + head + stanceHtml + tileHtml
    + '<div class="ts-cols"><div class="ts-col">' + thesisHtml + statHtml + brkHtml + '</div>'
    + '<div class="ts-col">' + fin + scen + chart + '</div></div>' + topRisk
    + '<div class="ts-foot">Every figure on this page is computed by the application from the '
    + 'research payload, and is argued in full in the pillars that follow. '
    + 'Research tool only — not investment advice.</div></div>';
}

/* The reported years, oldest first, however the payload ordered them. */
function orderedAnn(c){
  var rows = arr(c && c.financials && c.financials.annual).slice();
  if(rows.length < 2) return rows;
  var key = function(r){
    var m = /FY\s*'?(\d{2,4})/i.exec(String((r && r.period) || ''));
    if(!m) return null;
    var y = parseInt(m[1],10); return y < 100 ? 2000 + y : y;
  };
  var ks = rows.map(key);
  if(ks.every(function(k){ return k != null; })) return rows.sort(function(a,b){ return key(a)-key(b); });
  return rows.reverse();
}

/* The reconciliation line, in the three states it can honestly be in.

   It used to read "All N reconciliation checks pass" whenever an internal
   arithmetic flag was true — and those checks compare the model to itself, so
   the line printed under a base year out by a factor of eleven. It now reports
   the tie to reported revenue, which is the only check that can fail for a
   reason the reader cares about, and says plainly when there was nothing to
   tie to. */
function eqReconLine(m){
  if(!m) return '';
  var rec = m.reconciliation || {};
  if(m.reconciled === true){
    return 'The base year ties to reported revenue of ' + n(rec.expected,0)
      + (rec.period ? ' for ' + e(S(rec.period)) : '')
      + ', within ' + n(rec.offByPct,1) + '%, and the three statements tie to each other '
      + 'in every forecast year.';
  }
  if(m.reconciled === false){
    return '<span class="neg">The base year does NOT tie to reported revenue: the drivers produce '
      + n(rec.actual,0) + ' against ' + n(rec.expected,0)
      + (rec.period ? ' reported for ' + e(S(rec.period)) : ' reported')
      + ', out by ' + n(rec.offByPct,1) + '%. The forecast below is shown as supplied, but no '
      + 'intrinsic value is computed from it.</span>';
  }
  return 'No reported revenue was supplied for the base year, so the forecast could not be tied '
    + 'to anything the company has published. The three statements tie to each other, which is a '
    + 'weaker claim than it sounds.';
}

/* Forecast years, named. The driver model counts 1..5 and the chart printed
   "Y1".."Y5", which tells the reader nothing about when. The base year comes
   from the latest reported period, and each forecast year is marked with an E
   so a projection is never mistaken for a reported figure. */
function fyLabels(c, count){
  var out = [];
  var base = null;
  try{
    var ann = arr(c.financials && c.financials.annual);
    /* metrics.period is the same reported period seen from the other side of
       the engine, and it survives even when the raw financials do not. */
    var per = ann.length ? String(ann[0].period || '')
      : String((c.metrics && c.metrics.period) || '');
    var m = /FY\s*'?(\d{2,4})/i.exec(per);
    if(m){
      var v = parseInt(m[1], 10);
      base = v < 100 ? 2000 + v : v;
    }
  }catch(err){}
  for(var i = 1; i <= count; i++){
    out.push(base == null ? ('Y' + i)
      : ('FY' + String((base + i) % 100).padStart(2, '0') + 'E'));
  }
  return out;
}

function figCashflow(c){
  var K=CH_(); if(!K) return '';
  var m=c.model&&c.model.model;
  if(!m||!m.available) return '';
  if(m.projectionsUsable === false) return '';
  var ys=arr(m.years);
  if(!modelPlausible(c)) return '';
  /* Two quantities in two units, so two axes: cash flow in crore as columns,
     earnings per share in rupees as a line. On one axis the per-share line
     lay flat along the bottom of a chart scaled for the cash flow. */
  return K.columnLine({ title:'Forecast free cash flow and earnings per share',
    source:'Driver model, built by the application', unit:'₹ Crs', unit2:'₹ a share',
    xTitle:'Financial year (E = estimate)', yFmt:function(v){ return n(v,0); },
    categories:fyLabels(c, ys.length),
    bars:{ name:'Free cash flow to the firm', values:ys.map(function(y){ return y.fcff; }) },
    line:{ name:'EPS, diluted', unit:'₹ a share', fmt:function(t){ return n(t, Math.abs(t) < 100 ? 1 : 0); },
           values:ys.map(function(y){ return y.epsDiluted; }) } });
}

function figSensitivity(c){
  var K=CH_(); if(!K) return '';
  var g=c.model&&c.model.rateGrid;
  if(!g||!g.available) return '';
  /* A grid of numbers with no reading is a table the reader has to interpret
     unaided. Name the axes and say what the spread across them means. */
  var cells = [];
  arr(g.rows).forEach(function(r){ arr(r.cells).forEach(function(x){
    if(typeof x.value === 'number') cells.push(x.value); }); });
  var note = '';
  if(cells.length > 1){
    var lo = Math.min.apply(null, cells), hi = Math.max.apply(null, cells);
    var price = c.valuation && c.valuation.currentPrice;
    var above = (typeof price === 'number') ? cells.filter(function(v){ return v > price; }).length : null;
    note = 'Each cell is the value per share at that discount rate and that terminal growth rate — '
      + 'the two assumptions the answer is most sensitive to. Across the grid the value runs from '
      + n(lo,0) + ' to ' + n(hi,0) + '.'
      + (above == null ? ''
         : ' ' + above + ' of the ' + countOf(cells.length, 'combination') + ' '
             + plural(above, 'sits', 'sit') + ' above the current price of '
           + n(price,2) + (above === 0
              ? ', so no combination on this grid justifies the price.'
              : above === cells.length
                ? ', so every combination on this grid does.'
                : '; the thesis depends on which half of the grid you believe.'));
  }
  return K.heatgrid({ title:'Value per share (₹) across discount rate and terminal growth',
    source:'Computed by the application', corner:'Terminal growth \u2193  /  Discount rate \u2192',
    note:note,
    columns:arr(g.discountRates).map(function(r){ return (r*100).toFixed(1)+'%'; }),
    rows:arr(g.rows).map(function(r){
      return { label:(r.terminalGrowth*100).toFixed(1)+'%',
               cells:arr(r.cells).map(function(x){ return { value:x.value }; }) };
    }) });
}

function figDrivers(c){
  var K=CH_(); if(!K) return '';
  var s=c.model&&c.model.sensitivity;
  if(!s||!s.available) return '';
  var rows=arr(s.results).filter(function(r){ return !r.error && typeof r.epsDeltaPct==='number'; });
  if(!rows.length) return '';
  return K.columns({ title:'What the answer turns on: effect of each driver on terminal EPS',
    source:'Each driver flexed on its own, effect on terminal earnings per share',
    unit:'% change in terminal EPS', xTitle:'Driver, and how far it was moved',
    yFmt:function(v){ return n(v,0); }, vFmt:function(v){ return (v>0?'+':'') + n(v,1) + '%'; },
    categories:rows.map(function(r){ return S(r.driver)+' '+S(r.change); }),
    series:[{ name:'Effect on terminal EPS', values:rows.map(function(r){ return r.epsDeltaPct; }) }] });
}

function figConsensus(c){
  var K=CH_(); if(!K) return '';
  var cs=c.consensus;
  if(!cs||!cs.available||!arr(cs.lines).length) return '';
  return K.slope({ title:'Our numbers against consensus',
    source:S(cs.source)+(cs.asOf?', as at '+S(cs.asOf):''),
    leftLabel:'Consensus', rightLabel:'Our model',
    rows:arr(cs.lines).map(function(l){
      var cl = fyLabels(c, 2);
      return { label:S(l.line)+' '+(cl[Number(l.year)-1] || ('Y'+l.year)),
               left:l.consensus, right:l.ours }; }) });
}

function figOwnership(c){
  var K=CH_(); if(!K) return '';
  var o=c.ownership;
  if(!o||typeof o!=='object') return '';
  var sl=['promoter','fii','dii','public'].filter(function(k){ return typeof o[k]==='number'; })
    .map(function(k){ return { label:k.toUpperCase(), value:o[k] }; });
  if(!sl.length) return '';
  return K.donut({ title:'Who owns the company: shareholding pattern', source:'Latest disclosed pattern',
    centreSub:'of equity', slices:sl });
}

function figRisks(c){
  var K=CH_(); if(!K) return '';
  var rs=arr(c.risks).filter(function(r){ return typeof r.probability==='number'; });
  if(!rs.length) return '';
  var sev={ low:25, moderate:55, severe:85 };
  return K.scatter({ title:'Risk matrix: likelihood against impact', source:'As assessed in this research',
    xLabel:'Likelihood, %', yLabel:'Impact, 0 to 100',
    note:'Each numbered point is a risk in the key below. The shaded upper-right corner is '
       + 'what the thesis turns on: likely and expensive.',
    points:rs.map(function(r,i){
      return { x:r.probability*100,
               y:(typeof r.impactPct==='number'?Math.min(100,Math.abs(r.impactPct)*3):(sev[r.severity]||50)),
               label:'R'+(i+1),
               color:r.severity==='severe'?K.palette.s1:K.palette.navy2 };
    }) })
    /* The key to the plot, marked as a key. It is a table of two columns and
       no heading on purpose — "R1 — Systemic deposit war" needs no column
       titles — so the orphan check must not read it as a table that lost its
       header on a page break. */
    + '<table class="ledger nohead"><tbody>' + rs.map(function(r,i){
        return '<tr><th scope="row">R'+(i+1)+'</th><td>'+e(S(r.risk))+'</td></tr>'; }).join('')
    + '</tbody></table>';
}

function figCatalysts(c){
  var K=CH_(); if(!K) return '';
  var cs=arr(c.catalysts).filter(function(x){ return x && S(x.event); });
  if(!cs.length) return '';
  return K.timeline({ title:'Catalysts, in the order they are expected', source:'As identified in this research',
    items:cs.map(function(x){ return { when:S(x.expectedWindow), label:S(x.event) }; }) });
}

/* Build 23. Tejas: "clarify and use Required Annual Return % for the Y axis
   and mark and show up the PNB spot so that reader can compare and judge the
   probability for Multibagger." The company's own compounding rates are drawn
   across the bars: return on equity, which is what the business compounds its
   book at with no help from the multiple, and its reported profit growth.
   Every bar under the ROE line is within reach of the business as it is; a
   bar above it needs growth, a re-rating, or both. */
function figMultibagger(c){
  var K=CH_(); if(!K) return '';
  var grid=arr(c.multibagger&&c.multibagger.required);
  if(!grid.length) return '';
  var hs=arr(grid[0].horizons);
  var nm = S(c.symbol) || S(c.name);
  var tests = arr(c.multibaggerModel && c.multibaggerModel.tests);
  var tv = function(k){ var t = tests.filter(function(x){ return x.key === k && x.ran && typeof x.value === 'number'; })[0]; return t ? t.value : null; };
  var roe = tv('returnOnEquity'), pg = tv('profitGrowth');
  var refs = [];
  if(roe != null) refs.push({ value: roe, label: nm + ' ROE ' + n(roe,1) + '%', color:'#1F3A5F' });
  if(pg != null && pg > 0 && (roe == null || Math.abs(pg - roe) > 4)) refs.push({ value: pg, label: nm + ' profit growth ' + n(pg,1) + '%', color:'#B5523B' });
  var within = [], beyond = [];
  if(roe != null) grid.forEach(function(m){ arr(m.horizons).forEach(function(h){
    if(typeof h.requiredCagrPct !== 'number') return;
    (h.requiredCagrPct <= roe ? within : beyond).push(m.multiple + 'x in ' + h.horizon + ' years'); }); });
  return K.columns({ title:'Required annual return to multiply the investment, against ' + nm + '\u2019s own rates',
    source:'Arithmetic, not a forecast; ' + nm + ' rates computed from its reported accounts', unit:'Required annual return, %',
    xTitle:'Holding period, years',
    yFmt:function(v){ return n(v,0); }, vFmt:function(v){ return n(v,0) + '%'; },
    refLines: refs,
    note:'Each group is a holding period and each bar a multiple of the money invested (3x, 5x, 10x); the height is the '
       + 'compound return a year that multiple needs. The dashed lines are ' + nm + '\u2019s own rates. '
       + (roe != null
          ? (within.length ? 'At its ' + n(roe,1) + '% ROE the business alone compounds fast enough for ' + within.join(', ') + '; '
                           : 'At its ' + n(roe,1) + '% ROE no multiple shown is within reach of the business alone; ')
            + (beyond.length ? 'the rest need faster growth or a higher multiple, and the further a bar rises above the line the less likely it is.'
                             : 'every multiple shown is within its reach.')
          : 'Its return on equity could not be computed, so there is no line to judge the bars against.'),
    categories:hs.map(function(h){ return h.horizon; }),
    series:grid.map(function(m){
      return { name:m.multiple+'x', values:arr(m.horizons).map(function(h){ return h.requiredCagrPct; }) };
    }) });
}

/* The focus page: the whole argument in pictures, before any prose. */
function focusPage(p, forCompany){
  var rep=eqRep(p);
  var out=[];
  if(forCompany){
    out.push(figScoreBullets(forCompany), figForecast(forCompany), figFootball(forCompany),
             figConsensus(forCompany), figOwnership(forCompany), figMultibagger(forCompany));
  } else {
    out.push(figFunnel(p), figTop3(rep));
    arr(rep.top3).slice(0,2).forEach(function(c){ out.push(figFootball(c), figForecast(c)); });
  }
  out = out.filter(function(x){ return x && x.indexOf('fig-na') === -1; });
  if(!out.length) return '';
  return out.slice(0,6).join('');
}

/* ============ version 3: the research sections =====================
   The sector is the argument and the companies express it, so these come
   first in the document and the rankings come after. Each one refuses when its
   block is absent, returning a stated gap rather than an empty heading. */

function gapNote(what, lead){
  return '<div class="note"><b>' + e(lead || 'Not researched.') + '</b> ' + e(what) + '</div>';
}
/* The same note, for a caller that has already escaped its own pieces.
 *
 * gapNote escapes what it is given, which is right for a plain sentence and
 * wrong for one assembled from e()-escaped names and an em dash: the note
 * printed "&mdash;" and "&amp;" as text. A caller that builds markup says so
 * and takes responsibility for escaping its own values.
 *
 * The lead matters too. Every gap in every document opened "Not researched.",
 * which is true of a missing register and wrong of a metric the accounts
 * simply do not support — so each caller now says what kind of gap it is. */
function gapNoteRich(html, lead){
  return '<div class="note"><b>' + e(lead || 'Not researched.') + '</b> ' + html + '</div>';
}

/* ---------- the world ---------- */
function figGlobalGrowth(rep){
  var K=CH_(); var g=rep.global; if(!K||!g||!g.cagr) return '';
  /* Build 27: five, three and one year. Older research may still carry 10-
     and 15-year rates; they are no longer printed. */
  var ks=['y5','y3','y1'], labs=['5 years','3 years','Latest year'];
  var vals=ks.map(function(k){ return typeof g.cagr[k]==='number'?g.cagr[k]:null; });
  /* One lookback is not a comparison, and a chart of one bar has nothing to
     say (the 16-11-2026 Banking run established the five-year rate alone).
     It is printed in the world table instead, as "Past growth, a year". */
  if(vals.filter(function(v){return v!=null;}).length < 2) return '';
  /* The axis carries its unit. It used to print bare numbers, so a reader met
     "0.16" with nothing to say whether that was sixteen percent or a sixth of
     one. The engine now rescales a block that arrived as fractions and records
     it as a gap; this makes sure the axis states what it is either way. */
  return K.columns({ title:'Global market growth, by lookback period', source:S(g.source),
    unit:'% a year, compound', xTitle:'Lookback period',
    yFmt:function(t){ return n(t,1); }, vFmt:function(t){ return n(t,1) + '%'; },
    categories:labs, series:[{ name:'Compound annual growth', values:vals }] });
}
function eqWorld(p, lang){
  var rep=eqRep(p), g=rep.global;
  if(!g) return gapNote('No global context was supplied, so this sector is presented without the market it sits inside.');
  var out='';
  if(S(g.indiaPosition)) out += '<div class="lead"><p>' + e(S(g.indiaPosition)) + '</p></div>';
  /* Build 22. Tejas: "The world — missing global market size and growth,
     global peers and what each makes, where India sits." The block had come
     back as India's credit market labelled "global", undated, with no
     forecast and no India share. Each is now a row, and a figure that is
     plainly India's is said to be so rather than printed as the world's. */
  var ish = g.indiaShare || {}, gf = g.growthForecast || {};
  var indianSize = /\b(inr|rs\.?|crore|lakh)\b|\u20B9/i.test(S(g.unit)) || /\brbi\b/i.test(S(g.source));
  var NS = '<span class="neg">not established</span>';
  out += tbl(['Measure','Value','Year','Source'], [
    { cells:['Global market size', (typeof g.marketSize==='number' && g.marketSize)
        ? amountIn(g.marketSize, g.unit, g.marketSize < 100 ? 1 : 0)
          + (S(g.marketSizeBasis) ? '<br><span class="mut">' + e(S(g.marketSizeBasis)) + '</span>' : '')
        : NS,
      g.marketSizeYear ? agedPeriod(g.marketSizeYear, runAsOf(p)) : '<span class="mut">undated</span>',
      e(S(g.source)) || NS] },
    { cells:['Past growth, a year', (function(){
        var c = g.cagr || {}, got = [['y5','over 5 years'],['y3','over 3 years'],['y1','in the latest year']]
          .filter(function(k){ return typeof c[k[0]]==='number'; })
          .map(function(k){ return n(c[k[0]],1) + '% ' + k[1]; });
        return got.length ? got.join(', ') : NS; })(),
      '', e(S(g.source))] },
    { cells:['Forecast growth, a year', typeof gf.cagr==='number' && gf.cagr ? n(gf.cagr,1)+'%' : NS,
      e(S(gf.years)), e(S(gf.source))] },
    { cells:['India\u2019s share of the global market', typeof ish.value==='number' && ish.value
        ? n(ish.value,1)+'%' + (ish.rank ? ', ranked ' + n(ish.rank,0) : '') : NS,
      e(S(ish.year)), e(S(ish.source))] }
  ], { num:[1], headWrap:true, widths:['30%','26%','16%','28%'] });
  if(indianSize) out += gapNoteRich('The figure given as the global market is stated in '
    + e(S(g.unit) || 'rupees') + (S(g.source) ? ' from ' + e(S(g.source)) : '')
    + ', which is India\u2019s market, not the world\u2019s. It cannot place India in the world, '
    + 'and it is not used as a global figure anywhere in this report.', 'This is India, not the world.');
  out += figGlobalGrowth(rep);
  if(arr(g.forces).length) out += '<h4>What is reshaping it</h4>' + eqList(g.forces);
  var peers = arr(g.peers);
  if(peers.length){
    var scaled = peers.some(function(x){ return S(x.marketCapCurrency) || S(x.marketCapUnit); });
    out += '<h4>Global peers</h4>'
      + tbl(['Company','Country','Market cap','5-year return','Forward PE',
             'Growth, past','Growth, forecast','What they make'],
        peers.map(function(x){
          return { cells:[ '<span class="en">'+e(S(x.name))+'</span>', e(S(x.country)),
            peerCap(x, g), eqPct(x.return5y), eqNum(x.forwardPe), eqPct(x.growthPast),
            eqPct(x.growthForecast), '<span class="mut">'+e(S(x.makes))+'</span>' ]};
        }),
        /* The last column carries whole sentences and every other column
           carries one number, so the split is declared rather than left to the
           browser, and the headings are allowed a second line. */
        { num:[2,3,4,5,6], headWrap:true, chunk:false,
          widths:['15%','9%','11%','9%','8%','9%','10%','29%'] })
      + '<div class="mut" style="margin-top:1.5mm">Market capitalisation is stated in the '
      + 'currency and scale each peer reports in'
      + (scaled ? '' : ', which this run did not give &mdash; the figures below are '
        + 'shown as supplied and have not been converted or scaled')
      + '.</div>';
    var home = peers.filter(function(x){ return /^india$/i.test(S(x.country)); });
    if(home.length) out += gapNoteRich(e(home.map(function(x){ return S(x.name); }).join(', '))
      + (home.length === 1 ? ' is' : ' are') + ' Indian. The global table is for the companies doing the same thing '
      + 'abroad, against which an Indian multiple can be read; an Indian name here compares the sector with itself.',
      'Not a global comparator.');
    var noMk = peers.filter(function(x){ return S(x.makes).length < 12; });
    if(noMk.length) out += gapNoteRich('What ' + e(noMk.map(function(x){ return S(x.name); }).join(', '))
      + ' actually make' + (noMk.length === 1 ? 's' : '') + ' was not stated, so the comparison rests on a name.', 'Partly described.');
    if(peers.length < 5){
      out += gapNoteRich('Only ' + countOf(peers.length, 'global peer', 'global peers')
        + ' came back. A sector is judged against the companies that do the same thing '
        + 'elsewhere, and one comparator is an anecdote: the research brief asks for at '
        + 'least five, spread across more than one country. Read the comparison as '
        + 'incomplete until the rest arrive.', 'Too few peers.');
    }
  }
  if(!peers.length) out += gapNoteRich('No global peers came back, so an Indian multiple '
    + 'cannot be read against anything abroad.', 'No global peers.');
  out += sectorThinNote(p, 'The world');
  return out;
}
/* The closing line on a thin section: what the follow-up asks for, so a gap
   is something the reader can close from the app rather than a dead end. */
function sectorThinNote(p, group){
  var C = window.EQ && window.EQ.completeness;
  if(!C || !p || !p.payload) return '';
  var d = p.payload;
  var all = [];
  try{ all = C.completeness(d).sections[0].checks; }catch(err){ return ''; }
  var miss = all.filter(function(c){ return c.group === group && !c.ok; });
  if(!miss.length) return '';
  return '<div class="mut" style="margin-top:1.5mm"><b>Still to be researched in this section:</b> '
    + e(miss.map(function(c){ return c.label + ' (' + c.have + ' of ' + c.want + ')'; }).join('; '))
    + '. The <b>Copy follow-up prompt</b> on the import card asks the research tool for exactly these.</div>';
}
/* A peer's market capitalisation, with the currency and the scale attached.
 *
 * Tejas: "Market cap of J P Morgan Chase is without Currency like US $ and
 * Million / Billion." It was printed as a bare 712, which is neither a number
 * a reader can check nor one they can compare with the Indian names three
 * pages earlier. The payload may state both; when it does not, nothing is
 * invented — the figure prints with the scale marked as unstated. */
function peerCap(x, g){
  if(x == null || typeof x.marketCap !== 'number') return '&mdash;';
  var cur = S(x.marketCapCurrency) || S(g && g.peerCurrency) || '';
  var unit = S(x.marketCapUnit) || S(g && g.peerCapUnit) || '';
  var sym = { USD:'US$', 'US$':'US$', 'USD ':'US$', EUR:'&euro;', GBP:'&pound;',
    JPY:'&yen;', CNY:'CN&yen;', INR:'&#8377;' }[cur.toUpperCase()] || e(cur);
  var scale = { billion:'bn', bn:'bn', billions:'bn', million:'mn', mn:'mn',
    millions:'mn', trillion:'tn', tn:'tn', crore:'Crs', lakh:'Lacs' }[unit.toLowerCase()]
    || (unit ? e(unit) : '');
  var body = n(x.marketCap, 0) + (scale ? ' ' + scale : '');
  if(!cur && !unit) return '<span class="en">' + body + '</span>'
    + '<br><span class="mut" style="white-space:normal">scale not stated</span>';
  return '<span class="en">' + (sym ? sym + ' ' : '') + body + '</span>';
}

/* ---------- macro ---------- */
/* How old is a reading?
 *
 * Tejas: "You have fetched very very old data. Example, GDP 8.2 but Period is
 * FY24. Same for Inflation, Rupee against Dollar, credit growth, capacity
 * utilisation. Mostly data are for period FY24 or FY25. Use the latest
 * available number." The research brief now insists on the latest print
 * (rule 10a), but a brief can be ignored and a reader cannot tell FY24 from
 * FY27 at a glance in a column of four-character strings. So the document
 * works the age out for itself and says it.
 *
 * The period arrives as a human string, because that is how the sources write
 * it. Four shapes cover what actually comes back:
 *   FY26, FY2026            an Indian fiscal year, ending 31 March
 *   Q1 FY27, Q3FY26         a fiscal quarter
 *   Aug 2026, August 2026   a calendar month
 *   2026-08, 06 Aug 2026    an ISO-ish or dated reading
 * Anything else is left alone: an unparsed period is reported as unknown
 * rather than guessed at, because a wrong age is worse than no age. */
var MONTHS = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8,
  oct:9, nov:10, dec:11 };
function periodEnd(period){
  var t = String(period == null ? '' : period).trim();
  if(!t) return null;
  var m;
  /* A dated reading: 6 Aug 2026, 2026-08-06. */
  if((m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(t)))
    return new Date(Number(m[1]), Number(m[2]), 0);
  if((m = /(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/.exec(t))){
    var mi = MONTHS[m[2].slice(0,3).toLowerCase()];
    if(mi != null) return new Date(Number(m[3]), mi, Number(m[1]));
  }
  /* A fiscal quarter: Q1 FY27 ends 30 June of the fiscal year's first half. */
  if((m = /^Q([1-4])\s*(?:of\s*)?FY\s*(\d{2,4})/i.exec(t))){
    var fy = Number(m[2]); if(fy < 100) fy += 2000;
    var q = Number(m[1]);
    /* FY27 runs Apr 2026 to Mar 2027: Q1 ends Jun 2026, Q4 ends Mar 2027. */
    var endMonth = [5, 8, 11, 2][q - 1];
    var endYear = q === 4 ? fy : fy - 1;
    return new Date(endYear, endMonth + 1, 0);
  }
  /* A fiscal year: FY26 ends 31 March 2026. */
  if((m = /^FY\s*(\d{2,4})$/i.exec(t))){
    var y = Number(m[1]); if(y < 100) y += 2000;
    return new Date(y, 3, 0);
  }
  /* A calendar month: Aug 2026. */
  if((m = /^([A-Za-z]{3,})\s+(\d{4})$/.exec(t))){
    var ix = MONTHS[m[1].slice(0,3).toLowerCase()];
    if(ix != null) return new Date(Number(m[2]), ix + 1, 0);
  }
  /* A bare calendar year. */
  if((m = /^(19|20)\d{2}$/.exec(t))) return new Date(Number(t), 11, 31);
  return null;
}
/* Months between a period and the run date, and whether that is too many.
   Four quarters is the line: a macro reading a year old is describing a
   different economy from the one the report is about. */
function periodAge(period, asOf){
  var end = periodEnd(period);
  if(!end) return { known:false, months:null, stale:false };
  var now = asOf instanceof Date ? asOf : (asOf ? new Date(asOf) : new Date());
  if(isNaN(now.getTime())) now = new Date();
  var months = (now.getFullYear() - end.getFullYear()) * 12
    + (now.getMonth() - end.getMonth());
  return { known:true, months:months, stale: months >= 12, warm: months >= 6 };
}
function runAsOf(p){
  var rep = eqRep(p) || {};
  return S(p && p.meta && p.meta.analysis_datetime)
    || S(rep.run && rep.run.reportBuiltAt) || S(rep.run && rep.run.generatedAt) || null;
}
/* The period, with its age beside it. */
function agedPeriod(period, asOf){
  var t = S(period);
  if(!t) return '<span class="neg">undated</span>';
  var a = periodAge(t, asOf);
  if(!a.known) return '<span class="en">' + e(t) + '</span>';
  if(a.months < 0) return '<span class="en">' + e(t) + '</span>';
  var how = a.months < 1 ? 'current'
    : a.months < 12 ? a.months + (a.months === 1 ? ' month old' : ' months old')
    : (Math.floor(a.months / 12) + (a.months < 24 ? ' year' : ' years') + ' old');
  return '<span class="en">' + e(t) + '</span> <span class="'
    + (a.stale ? 'neg' : 'mut') + '">' + how + '</span>';
}
function eqMacro(p, lang){
  var m=eqRep(p).macro;
  if(!m) return gapNote('No macro frame was supplied. Doc 01 makes Indian and global macroeconomics mandatory coverage.');
  var asOf = runAsOf(p);
  var labels={ gdpGrowth:'GDP growth', inflation:'Inflation', policyRate:'Policy rate',
    currency:'Rupee against the dollar', creditGrowth:'Credit growth',
    capacityUtilisation:'Capacity utilisation' };
  var stale = [];
  var fxNote = '';
  var rows=Object.keys(labels).filter(function(k){ return m[k]; }).map(function(k){
    var x=m[k];
    if(k === 'currency') return fxRow(x, m.currencyCheck, p);
    var a = periodAge(S(x.period), asOf);
    if(a.known && a.stale) stale.push(labels[k]);
    return { cells:[ labels[k],
      x.value==null?'&mdash;':'<b>'+n(x.value,2)+'</b>',
      agedPeriod(x.period, asOf),
      '<span class="mut">'+e(S(x.source))+'</span>' ]};
  });
  /* The rupee (build 22). Tejas: "I have seen the rupee dollar rate as 83.50
     which is wrong ... this rate has to be on the date of search of this
     report." The research tool had answered from memory with the 2023-24
     rate and dated it by quarter. The application now checks the rate against
     a published reference for the research date when the study is saved, and
     this row says which happened. */
  function fxRow(x, chk, p){
    var label = 'Rupee against the dollar (\u20B9 per US$)';
    if(x.verified){
      var said = x.stated && typeof x.stated.value === 'number'
        ? ' The research tool had written ' + n(x.stated.value, 2)
          + (S(x.stated.period) ? ' (' + e(S(x.stated.period)) + ')' : '')
          + (Math.abs(x.differencePct || 0) >= 0.5 ? ', ' + n(Math.abs(x.differencePct), 1) + '% off' : '')
          + '; the reference rate is printed instead.' : '';
      fxNote = 'The rupee is the reference rate for the research date, '
        + e(S(x.period)) + ', taken by the application from the ' + e(S(x.source)) + '.' + said;
      return { cells:[ label, '<b>' + n(x.value, 4) + '</b>',
        '<span class="en">' + e(S(x.period)) + '</span> <span class="mut">checked</span>',
        '<span class="mut">' + e(S(x.source)) + '</span>' ]};
    }
    var st = (window.EQ && window.EQ.fx && window.EQ.fx.fxStatus)
      ? window.EQ.fx.fxStatus(x, String(asOf || '').slice(0, 10)) : { ok:false, reason:'not checked' };
    fxNote = 'The rupee rate could not be checked against a published reference for the research date'
      + (chk && chk.failed ? ' (no source could be reached when the study was saved)' : '')
      + (st.ok ? '.' : ': the research tool\u2019s figure is ' + e(st.reason) + '.')
      + ' Treat ' + (x.value == null ? 'it' : n(x.value, 2)) + ' as unverified, and read the RBI reference rate for the report date before using it.';
    return { cells:[ label,
      x.value==null?'&mdash;':'<b class="neg">'+n(x.value,2)+'</b>',
      agedPeriod(x.period, asOf) + ' <span class="neg">not checked</span>',
      '<span class="mut">'+e(S(x.source))+'</span>' ]};
  }
  if(!rows.length) return gapNote('The macro block carried no readings.');
  var out = tbl(['Measure','Reading','Period','Source'], rows, { num:[1] });
  if(fxNote) out += '<div class="mut" style="margin-top:1.2mm">' + fxNote + '</div>';
  /* The age is beside every reading, but a block that is stale across the
     board is a finding about the research run rather than about the economy,
     and belongs in words. */
  if(stale.length){
    out += gapNoteRich('The age of these readings is the first thing to check. '
      + plural(stale.length, 'This reading is', 'These readings are')
      + ' more than a year old: ' + e(stale.join(', ')) + '. '
      + 'India publishes GDP by quarter, CPI monthly, the policy rate at each '
      + 'MPC meeting, the rupee daily and credit growth fortnightly, so a '
      + 'reading a year old is not the latest print &mdash; it is the last one '
      + 'the research happened to find. Re-run the sector study before leaning '
      + 'on the cycle read that follows.', 'The macro block is stale.');
  }
  return out;
}

/* ---------- budget ---------- */
function figBudget(rep){
  var K=CH_(); var b=rep.budget; if(!K||!b||!arr(b.allocations).length) return '';
  var al=arr(b.allocations).slice().reverse();
  return K.columns({ title:'Union Budget allocations: announced against spent',
    source:'Union Budget documents', unit:S(b.unit) || '₹ Crs', xTitle:'Budget year',
    categories:al.map(function(x){ return S(x.year); }),
    series:[{ name:'Announced', values:al.map(function(x){ return x.announced; }) },
            { name:'Actually spent', values:al.map(function(x){ return typeof x.spent==='number'?x.spent:null; }) }] });
}
function eqBudget(p, lang){
  var b=eqRep(p).budget;
  if(!b) return gapNote('No Union Budget work was supplied. Doc 01 makes the Budget mandatory coverage.');
  var out=figBudget(eqRep(p));
  if(arr(b.allocations).length){
    out += tbl(['Head','Year','Announced','Spent','Shortfall','How it reaches the sector'],
      arr(b.allocations).map(function(x){
        var gap=(typeof x.spent==='number'&&typeof x.announced==='number')
          ? ((x.spent-x.announced)/Math.abs(x.announced))*100 : null;
        /* A row of zeros is the schema handed back, not a nil allocation. */
        var nil = /nil/i.test(S(x.spentBasis));
        var ann = (typeof x.announced==='number' && (x.announced || nil)) ? n(x.announced,0) : '<span class="mut">not stated</span>';
        var spt = (typeof x.spent==='number' && (x.spent || nil || x.announced)) ? n(x.spent,0) : '<span class="mut">not stated</span>';
        if(!(x.announced || nil)) gap = null;
        return { cells:[ e(S(x.head)), '<span class="en">'+e(S(x.year))+'</span>',
          ann, spt + (S(x.spentBasis) ? '<br><span class="mut">' + e(S(x.spentBasis)) + '</span>' : ''),
          gap==null?'&mdash;':eqSignedPct(gap),
          '<span class="mut">'+e(S(x.reachesSector))+'</span>' ]};
      }), { num:[2,3,4], headWrap:true })
      + '<div class="mut" style="margin-top:1.5mm">The gap between announced and spent is usually '
      + 'the story. An allocation that is never drawn does not reach an order book.</div>';
  }
  if(S(b.economicSurvey)) out += '<h4>The Economic Survey</h4><p>' + e(S(b.economicSurvey)) + '</p>';
  return out;
}

/* ---------- policy ---------- */
function eqPolicy(p, lang){
  var rep=eqRep(p), pol=arr(rep.policy);
  if(!pol.length) return gapNote('No policy schemes were supplied. A sector thesis that never mentions policy is not an Indian equity thesis.');
  var out=pol.map(function(s){
    return '<div class="ir-box"><h4>' + e(S(s.name))
      + (S(s.ministry)?' <span class="mut">' + e(S(s.ministry)) + '</span>':'') + '</h4>'
      + tbl(['','Reading'], [
          { cells:['Objective', e(S(s.objective))] },
          { cells:['Funding and scope', e(S(s.funding))] },
          { cells:['Outcomes to date', e(S(s.outcomes))] },
          { cells:['Challenges', e(S(s.challenges))] },
          { cells:['How it reaches this sector', e(S(s.reachesSector))] }
        ]) + '</div>';
  }).join('');
  var ev=arr(rep.policyEvolution);
  if(ev.length){
    var K=CH_();
    if(K) out += K.timeline({ title:'How the regime evolved', source:'Policy record',
      items:ev.map(function(x){ return { when:S(x.era), label:S(x.what) }; }) });
  }
  if(ev.length < 4) out += gapNoteRich(ev.length
      ? 'Only ' + countOf(ev.length, 'era', 'eras') + ' of the regime\u2019s history came back; the brief asks for four or more, dated, from liberalisation to today, so the turns that made today\u2019s rules are missing.'
      : 'The history of the regime was not supplied, so today\u2019s rules are read without the turns that made them.',
    'How the regime evolved: incomplete.');
  return out;
}

function eqRegulation(p, lang){
  var r=eqRep(p).regulation;
  if(!r) return gapNote('No regulation block was supplied.');
  return tbl(['','Reading'], [
    { cells:['Regulator', e(S(r.regulator))] },
    { cells:['The rules', e(S(r.rules))] },
    { cells:['Under review', e(S(r.underReview))] },
    { cells:['What a change would cost', e(S(r.costOfChange))] }
  ]);
}

function eqGeopolitics(p, lang){
  var g=eqRep(p).geopolitics;
  if(!g) return gapNote('No geopolitics or supply chain work was supplied. Doc 01 makes it mandatory coverage.');
  var out=tbl(['','Reading'], [
    { cells:['Import dependence', e(S(g.importDependence))] },
    { cells:['Export exposure', e(S(g.exportExposure))] },
    { cells:['Tariff risk', e(S(g.tariffRisk))] },
    { cells:['Sanction risk', e(S(g.sanctionRisk))] },
    { cells:['Supply chain concentration', e(S(g.concentration))] }
  ]);
  if(arr(g.tradeData).length){
    var asOfG = runAsOf(p);
    var tUnit = S((arr(g.tradeData)[0] || {}).unit);
    out += '<h4>Trade data behind the claims</h4>'
      + tbl(['Flow','Partner','Value' + (tUnit ? ', ' + tUnit : ''),'Year','Source'], arr(g.tradeData).map(function(x){
      return { cells:[e(S(x.flow)), e(S(x.partner)),
        (typeof x.value==='number' && x.value) ? n(x.value,0) : '<span class="mut">not stated</span>',
        agedPeriod(x.year, asOfG),
        '<span class="mut">'+e(S(x.source))+'</span>'] }; }), { num:[2] });
  }
  var usable = arr(g.tradeData).filter(function(x){ return typeof x.value==='number' && x.value; });
  if(usable.length < 4) out += gapNoteRich((usable.length
      ? 'Only ' + countOf(usable.length, 'trade row carries', 'trade rows carry') + ' a value. '
      : 'No trade figure came back. ')
    + 'The dependence and exposure lines above are therefore stated rather than shown: the brief asks for the top import partners and export destinations, in US$ million, from TradeStat, DGCI&S or UN Comtrade.',
    'Trade data: incomplete.');
  return out + sectorThinNote(p, 'Macro and policy');
}

/* ---------- industry ---------- */
function eqIndustry(p, lang){
  var i=eqRep(p).industry;
  if(!i) return gapNote('No industry block was supplied.');
  var out=tbl(['','Reading'], [
    { cells:['Structure', e(S(i.structure))] },
    { cells:['Where it sits in the cycle', e(S(i.cyclePosition))] },
    { cells:['Where the profit pool sits', e(S(i.profitPool))] },
    { cells:['Technology shift', e(S(i.technologyShift))] }
  ]);
  if(arr(i.demandDrivers).length){
    out += '<h4>Demand drivers</h4>'
      + tbl(['Driver','Direction','Why'], arr(i.demandDrivers).map(function(d){
          return { cells:[ e(S(d.driver)),
            '<span class="'+(d.direction==='positive'?'pos':'neg')+'">'+e(S(d.direction))+'</span>',
            '<span class="mut">'+e(S(d.why))+'</span>' ]}; }));
  }
  return out;
}

function figValueChain(rep){
  var K=CH_(); var vc=arr(rep.valueChain); if(!K||!vc.length) return '';
  return K.valueChain({ title:'Value chain, with the listed companies at each node',
    source:'This research',
    nodes:vc.map(function(n){ return { name:S(n.name), beneficiaries:arr(n.beneficiaries).map(S) }; }) });
}
function eqValueChain(p, lang){
  var vc=arr(eqRep(p).valueChain);
  if(!vc.length) return gapNote('No value chain was supplied, so the second and third order beneficiaries doc 02 asks for have nowhere to appear.');
  return figValueChain(eqRep(p))
    + tbl(['Node','What happens here','Direct beneficiaries','Second order'],
        vc.map(function(n){
          return { cells:[ '<b>'+e(S(n.name))+'</b>', '<span class="mut">'+e(S(n.what))+'</span>',
            arr(n.beneficiaries).length ? e(arr(n.beneficiaries).map(S).join(', ')) : '<span class="neg">none named</span>',
            e(arr(n.secondOrder).map(S).join(', ')) ]}; }))
    + (vc.length < 5 || vc.some(function(n){ return !arr(n.beneficiaries).length; })
        ? gapNoteRich('The brief asks for at least five nodes, upstream to downstream, with the listed '
          + 'companies named at every one; ' + countOf(vc.length, 'node', 'nodes') + ' came back, '
          + countOf(vc.filter(function(n){ return arr(n.beneficiaries).length; }).length, 'with', 'with')
          + ' a company named. Second- and third-order beneficiaries are where a value chain earns its place, and they are not yet here.',
          'Value chain: incomplete.') : '');
}

function eqTam(p, lang){
  var t=eqRep(p).tam;
  if(!t) return gapNote('No market sizing was supplied.');
  var rows=[['tam','Total addressable'],['sam','Serviceable addressable'],['som','Serviceable obtainable']]
    .filter(function(k){ return t[k[0]]; })
    .map(function(k){
      var x=t[k[0]];
      return { cells:[ k[1], (typeof x.value==='number' && x.value) ? amountIn(x.value,x.unit,0) : '<span class="neg">not established</span>',
        agedPeriod(x.year, runAsOf(p)),
        '<span class="mut">'+e(S(x.basis)) + (S(x.method) ? '. ' + e(S(x.method)) : '') + '</span>',
        '<span class="mut">'+e(S(x.source))+'</span>' ]};
    });
  if(!rows.length) return gapNote('The market sizing block carried no figures.');
  var out = tbl(['Market','Size','Year','Basis and method','Source'], rows, { num:[1], headWrap:true,
    widths:['18%','20%','13%','35%','14%'] });
  /* What the three numbers say together, when they are on one scale. */
  var T = t.tam && t.tam.value, Sa = t.sam && t.sam.value, So = t.som && t.som.value;
  if(T && Sa && So && S(t.tam.unit) === S(t.sam.unit) && S(t.sam.unit) === S(t.som.unit) && Sa <= T && So <= Sa){
    out += '<p class="storyp">The listed companies can serve ' + n(Sa / T * 100, 0) + '% of the Indian market and have captured '
      + n(So / Sa * 100, 0) + '% of what they can serve, so ' + amountIn(Sa - So, t.sam.unit, 0)
      + ' of serviceable demand is still with others.</p>';
  }
  var noMethod = ['tam','sam','som'].filter(function(k){ return t[k] && !S(t[k].method) && /estimate/i.test(S(t[k].source)); });
  if(noMethod.length) out += gapNoteRich(e(noMethod.map(function(k){ return k.toUpperCase(); }).join(' and '))
    + ' is marked as an estimate with no method, so it cannot be checked; read it as indicative only.', 'Unsupported estimate.');
  return out;
}

/* ---------- programmes: how a sector thesis becomes a forecast ---------- */
function eqPrograms(p, lang){
  var pr=arr(eqRep(p).programs);
  if(!pr.length) return gapNote('No programmes or contracts were supplied. This is the section that turns a sector view into a company forecast.');
  return pr.map(function(x){
    return '<div class="ir-box"><h4>' + e(S(x.name)) + '</h4>'
      + tbl(['','Reading'], [
          { cells:['Scale', x.scale==null?'&mdash;':amountIn(x.scale,x.unit,0)] },
          { cells:['Timeline', e(S(x.timeline))] },
          { cells:['Participants', e(S(x.participants))] },
          { cells:['Challenges', e(S(x.challenges))] }
        ])
      + (arr(x.beneficiaries).length
          ? tbl(['Listed beneficiary','What they supply','Share of the programme'],
              arr(x.beneficiaries).map(function(b){
                return { cells:[ '<span class="en">'+e(S(b.symbol)||S(b.name))+'</span>',
                  e(S(b.supplies)), e(S(b.shareOfProgram)) ]}; }))
          : '<div class="note">No listed beneficiary was named against this programme, so it is background rather than research.</div>')
      + '</div>';
  }).join('') + (pr.length < 3 ? gapNoteRich('Only ' + countOf(pr.length, 'programme', 'programmes')
      + ' came back; the brief asks for at least three, each traced to the listed companies that supply into it.',
      'Programmes: incomplete.') : '');
}

/* ---------- the industry intelligence panel ---------- */
/* What this industry is actually judged on.
 *
 * Tejas: "Include world class industry focused intelligence Engine which can
 * understand the financial information in a more meaningful way in our
 * analysis and make data more meaningful." The engine is src/core/industry.js;
 * this prints what it found, and — the part that makes it worth having — what
 * it could not find, by name, with what that figure would have told the
 * reader. A report that silently omits ARPU and one that says "ARPU was not
 * established, and without it the revenue line cannot be split into price and
 * volume" are different documents. */
function eqIndustryPanel(c, p){
  var ind = c && c.industry;
  if(!ind) return '';
  var out = '<h4>' + e(S(ind.label)) + ' &mdash; the measures this industry is judged on</h4>'
    + '<p class="storyp">' + e(S(ind.intro)) + '</p>';
  if(arr(ind.metrics).length){
    /* Build 23. With a real bank's thirteen measures and their sources this
       table was wider than the page and taller than what was left of it: the
       packer moved it whole to the next page, leaving a blank one behind, then
       shrank that page to fit and every column ran into the next. The reading
       and its unit share a cell, the period's age sits under the period, and
       the table is split every five rows so it flows from the page it starts
       on. */
    out += tbl(['Measure','Reading','Period','Source','Why it matters'],
      arr(ind.metrics).map(function(m){
        var dp = Math.abs(m.value) >= 1000 ? 0 : 2;
        var u = S(m.unit), pct = /^%/.test(u);
        return { cells:[ '<b>' + e(S(m.name)) + '</b>',
          '<b>' + n(m.value, dp) + (pct ? '%' : '') + '</b>'
            + ((pct ? u.replace(/^%\s*/, '') : u) ? '<br><span class="mut">' + e(pct ? u.replace(/^%\s*/, '') : u) + '</span>' : ''),
          agedPeriod(m.period, runAsOf(p)).replace('</span> <span', '</span><br><span'),
          m.basis === 'derived'
            ? '<span class="mut">derived from the reported accounts</span>'
            : '<span class="mut">' + (e(S(m.source)) || 'stated') + '</span>',
          '<span class="mut">' + e(S(m.why)) + '</span>' ]};
      }),
      { headWrap:true, num:[1], chunk:5,
        widths:['18%','12%','13%','24%','33%'] })
      + '<div class="mut" style="margin-top:1.5mm">A derived figure is computed from the '
      + 'reported accounts and can be checked against them; a stated one comes from the '
      + 'research with its source beside it.</div>';
  }
  if(arr(ind.missing).length){
    out += gapNoteRich('Not established for this company: '
      + e(arr(ind.missing).map(function(m){ return S(m.name); }).join(', ')) + '.',
      'What this industry is judged on, and was not measured.')
      + tbl(['Not established','What it would have told the reader'],
        arr(ind.missing).map(function(m){
          return { cells:[ e(S(m.name)), '<span class="mut">' + e(S(m.why)) + '</span>' ]};
        }), { headWrap:true, widths:['26%','74%'] });
  }
  return out;
}

/* ---------- competition ---------- */
/* The naming rule, in one place.
 *
 * Tejas: "Populate the Market Share graph of the sector with as many players
 * as you can. Make a Rule that the company name appears if it has more than
 * 5% of market share." So every player the research established a share for is
 * plotted, but only those above the line are named; the rest are one slice
 * with a count, because eleven slices of two percent each are a colour wheel,
 * not an exhibit. The table underneath still lists every one of them by name —
 * the rule governs the chart, not the record. */
var SHARE_NAMED_PCT = 5;
function figCompetition(rep){
  var K=CH_(); var c=rep.competition; if(!K||!c||!arr(c.players).length) return '';
  var pl=arr(c.players).filter(function(x){ return typeof x.share==='number' && x.share>0; })
    .slice().sort(function(a,b){ return b.share-a.share; });
  if(!pl.length) return '';
  var named=pl.filter(function(x){ return x.share > SHARE_NAMED_PCT; });
  var small=pl.filter(function(x){ return x.share <= SHARE_NAMED_PCT; });
  var known=pl.reduce(function(a,x){ return a+x.share; },0);
  var slices=named.map(function(x){ return { label:S(x.name), value:x.share }; });
  var tail=small.reduce(function(a,x){ return a+x.share; },0);
  if(tail>0) slices.push({ label: countOf(small.length, 'player', 'players')
    + ' below ' + SHARE_NAMED_PCT + '%', value:tail, color:K.palette.s3 });
  if(known<99) slices.push({ label:'Unaccounted for', value:Math.max(0,100-known),
    color:K.palette.s2 });
  var basis=S(pl[0].basis), src=S(pl[0].source), asOf=S(pl[0].asOf);
  return K.donut({ title:'Market share, % of the sector', centreSub:'of the market',
    source:[src, basis ? basis+' basis' : '', asOf].filter(Boolean).join(', '),
    note:'Named above ' + SHARE_NAMED_PCT + '% of the market; '
      + (small.length ? 'the ' + countOf(small.length, 'player', 'players')
          + ' below that line ' + plural(small.length, 'is', 'are') + ' grouped. '
        : '')
      + 'Every player is listed by name in the table below.',
    slices:slices });
}
/* Competition (build 22). Tejas: "Competition and Market share data are not
 * complete and doesn't make sense to reader." Three things made it so: the
 * shares had arrived as fractions and printed as 0.2%; nothing said WHAT the
 * shares were of, or of how big a market; and a table of three names read as
 * the whole industry. The section now opens by saying what is being measured,
 * ranks the players with a running total so the reader can see how much of the
 * market the table covers, and says plainly when it covers too little to rank
 * anyone. */
function eqCompetition(p, lang){
  var c=eqRep(p).competition;
  if(!c) return gapNote('No competition block was supplied, so market share has nowhere to appear.');
  var asOf=runAsOf(p);
  var players=arr(c.players).filter(function(x){ return x && S(x.name); })
    .slice().sort(function(a,b){
      var av=typeof a.share==='number'?a.share:-1, bv=typeof b.share==='number'?b.share:-1;
      return bv-av; });
  var withShare = players.filter(function(x){ return typeof x.share==='number' && x.share>0; });
  var bases = {}, periods = {};
  withShare.forEach(function(x){ if(S(x.basis)) bases[S(x.basis).toLowerCase()]=1; if(S(x.asOf)) periods[S(x.asOf)]=1; });
  var bList = Object.keys(bases), pList = Object.keys(periods);
  var metric = S(c.metric) || (bList.length === 1 ? bList[0] + ' share' : '');
  var period = S(c.period) || (pList.length === 1 ? pList[0] : '');
  var mt = c.marketTotal || {};
  var known = withShare.reduce(function(a,x){ return a+x.share; },0);
  var out = '<p class="storyp"><b>What is measured.</b> '
    + (metric ? 'Each player\u2019s share of ' + e(metric.replace(/^share of /i,'')) : 'Each player\u2019s share of the market')
    + (period ? ', in ' + e(period) : '')
    + ((typeof mt.value==='number' && mt.value) ? ', out of a market of ' + amountIn(mt.value,mt.unit,0)
        + (S(mt.source) ? ' (' + e(S(mt.source)) + ')' : '') : '')
    + '. ' + countOf(withShare.length, 'player is', 'players are') + ' measured, and together they account for '
    + n(known,1) + '% of it.</p>';
  out += figCompetition(eqRep(p));
  if(players.length){
    var run = 0;
    out += tbl(['#','Player','Listed','Share','Running total','Basis','As at','Source'],
      players.map(function(x, i){
        var has = typeof x.share==='number' && x.share>0;
        if(has) run += x.share;
        return { cells:[ String(i+1), e(S(x.name)) + (S(x.symbol) ? ' <span class="mut">' + e(S(x.symbol)) + '</span>' : ''),
          x.listed?'Yes':'No', has ? '<b>' + n(x.share,1) + '%</b>' : '<span class="mut">not stated</span>',
          has ? n(run,1) + '%' : '&mdash;',
          e(S(x.basis))||'<span class="neg">not stated</span>', agedPeriod(x.asOf, asOf),
          '<span class="mut">'+e(S(x.source))+'</span>' ]}; }),
      { num:[0,3,4], headWrap:true, widths:['5%','26%','8%','9%','10%','12%','15%','15%'] });
    if(bList.length > 1 || pList.length > 1){
      out += gapNoteRich('The shares are not on one footing: '
        + [bList.length > 1 ? 'they mix ' + e(bList.join(' and ')) + ' measures' : '',
           pList.length > 1 ? 'they come from ' + e(pList.join(', ')) : ''].filter(Boolean).join(', and ')
        + '. Adding them up, or ranking one against another, mixes different quantities.', 'Not comparable as given.');
    }
    out += eqShareRead(players, asOf);
  }
  out += tbl(['','Reading'], [
    { cells:['Concentration', e(S(c.concentration))] },
    { cells:['Entry barriers', e(S(c.entryBarriers))] },
    { cells:['Substitution', e(S(c.substitution))] },
    { cells:['Pricing behaviour', e(S(c.pricingBehaviour))] }
  ]);
  out += eqLeaderMoats(players);
  return out + sectorThinNote(p, 'Industry');
}
/* What the share table says, in words.
 *
 * A column of percentages is a reading, not a finding. This states how
 * concentrated the market actually is, how much of it the research managed to
 * account for, and how old the measurement is — the three things a reader has
 * to know before the moat commentary below means anything. */
function eqShareRead(players, asOf){
  var withShare=players.filter(function(x){ return typeof x.share==='number' && x.share>0; })
    .slice().sort(function(a,b){ return b.share-a.share; });
  if(withShare.length<2) return '';
  var known=withShare.reduce(function(a,x){ return a+x.share; },0);
  var top3=withShare.slice(0,3);
  var cr3=top3.reduce(function(a,x){ return a+x.share; },0);
  var above=withShare.filter(function(x){ return x.share > SHARE_NAMED_PCT; });
  var hhi=withShare.reduce(function(a,x){ return a+x.share*x.share; },0);
  var shape = cr3>=70 ? 'a market run by three companies'
    : cr3>=50 ? 'a market where three companies hold the balance of power'
    : known<60 ? ''
    : above.length<=5 ? 'a market with a handful of scale players and a long tail'
    : 'a fragmented market where no group of three sets the terms';
  var ageLine='';
  var stalest=null;
  withShare.forEach(function(x){
    var a=periodAge(S(x.asOf), asOf);
    if(a.known && (stalest==null || a.months>stalest.months)) stalest={ months:a.months, asOf:S(x.asOf) };
  });
  if(stalest && stalest.months>=12){
    ageLine=' The measurement is ' + e(stalest.asOf) + ', which is '
      + Math.floor(stalest.months/12) + (stalest.months<24?' year':' years')
      + ' old; share moves with every reporting period, so read the ranking as '
      + 'the last one established rather than the one holding today.';
  }
  return '<p class="storyp">' + countOf(withShare.length, 'player carries', 'players carry')
    + ' a measured share here, and ' + countOf(above.length, 'of them clears', 'of them clear')
    + ' ' + SHARE_NAMED_PCT + '%' + (above.length ? ' — which is why ' + plural(above.length, 'it is', 'they are')
    + ' named on the chart and the rest are grouped' : '') + '. The three largest hold '
    + n(cr3,1) + '% between them and the Herfindahl index of the measured shares is '
    + n(hhi,0) + (shape ? ', so this is ' + shape + '. '
      : ' — too little of the market is measured to say how concentrated it is. ')
    + (known<95
        ? 'The research accounted for ' + n(known,1) + '% of the market, so '
          + n(Math.max(0,100-known),1) + '% sits with companies it did not reach; '
          + 'a share ranking with that much unaccounted for ranks who was found, '
          + 'not who is largest. The brief asks for eight or more players covering at least 80%, '
          + 'and the follow-up prompt asks for the rest.'
        : 'The shares account for ' + n(known,1) + '% of the market, so the '
          + 'ranking is close to complete.')
    + ageLine + '</p>';
}
/* Why the leaders lead.
 *
 * Tejas: "add more commentary on MOAT and why they are leaders and other stuff
 * of Top 3 market leaders by share." Share is the outcome; the moat is the
 * reason it persists, and a sector report that prints the first without the
 * second has explained nothing. The research is asked for both against each of
 * the three largest; where it did not supply them the section says so rather
 * than inventing a reason. */
function eqLeaderMoats(players){
  var withShare=players.filter(function(x){ return typeof x.share==='number' && x.share>0; })
    .slice().sort(function(a,b){ return b.share-a.share; }).slice(0,3);
  if(!withShare.length) return '';
  var any=withShare.some(function(x){ return S(x.moat) || S(x.whyLeader); });
  var out='<h4>Why the three largest lead, and what protects it</h4>';
  if(!any){
    return out + gapNoteRich('The research established who holds the share but not why. '
      + 'A leader without a moat is a leader until someone prices below it: the '
      + 'question the next run has to answer for '
      + e(withShare.map(function(x){ return S(x.name); }).join(', '))
      + ' is what each one owns that a competitor cannot buy — distribution, a '
      + 'deposit franchise, a licence, a switching cost, a cost position — and '
      + 'whether that thing has been getting stronger or weaker.', 'No moat established.');
  }
  out += withShare.map(function(x, i){
    return '<div class="ir-box"><h4>' + (i+1) + '. ' + e(S(x.name))
      + ' <span class="mut">' + n(x.share,1) + '% of the market</span></h4>'
      + tbl(['','Reading'], [
          { cells:['Why it leads', e(S(x.whyLeader))] },
          { cells:['The moat', e(S(x.moat))] },
          { cells:['Basis of the share', e(S(x.basis))] },
          { cells:['Listed', x.listed ? 'Yes' : 'No'] }
        ]) + '</div>';
  }).join('');
  var missing=withShare.filter(function(x){ return !S(x.moat); });
  if(missing.length) out += gapNoteRich('No moat was established for '
    + e(missing.map(function(x){ return S(x.name); }).join(', '))
    + '. The share is recorded; what defends it is not.', 'Partly established.');
  return out;
}

function eqSectorValuation(p, lang){
  var v=eqRep(p).sectorValuation;
  if(!v) return '';
  var K=CH_(), out='';
  if(K && typeof v.tenYearLow==='number' && typeof v.tenYearHigh==='number'){
    out += K.footballField({ title:'Where the sector trades against its own ten-year band',
      source:S(v.source), price:v.currentMultiple, unit:S(v.metric) || 'multiple, x',
      xTitle:(S(v.metric) || 'Multiple') + ', x',
      rows:[{ label:'Ten-year range', low:v.tenYearLow, high:v.tenYearHigh, mid:v.tenYearMedian }] });
  }
  return out + tbl(['Measure','Value'], [
    { cells:['Metric', e(S(v.metric))] },
    { cells:['Now', eqNum(v.currentMultiple)] },
    { cells:['Ten-year median', eqNum(v.tenYearMedian)] },
    { cells:['Ten-year range', eqNum(v.tenYearLow)+' to '+eqNum(v.tenYearHigh)] }
  ], { num:[1] });
}

function eqMonitorables(p, lang){
  var m=arr(eqRep(p).monitorables);
  if(!m.length) return gapNote('No key monitorables were supplied, so there is no sector-level equivalent of a thesis breaker.');
  return eqList(m) + '<div class="mut">These are what would confirm or break the sector view.</div>';
}

function eqGlossary(p, lang){
  var g=arr(eqRep(p).glossary);
  if(!g.length) return '';
  return tbl(['Term','What it means'], g.map(function(x){
    return { cells:['<b>'+e(S(x.term))+'</b>', e(S(x.meaning))] }; }));
}

/* ============ the company argument ============ */

/* Build 23. Tejas: "Share Holding does not show the % sign. Also percentage
   numbers are not mentioned for FII and Public in the bar graph." A 6.7% slice
   is about eight pixels tall — too thin to carry a label inside — so every
   holder's latest percentage is now in the legend, every label inside a bar
   carries its % sign, the meaningless "100" over each bar is gone, and the
   reading under the chart states all four. */
function figShareholding(c){
  var K=CH_(); var q=arr(c.shareholding); if(!K||q.length<2) return '';
  var qs=q.slice().reverse();
  var last=qs[qs.length-1], first=qs[0];
  var keys=[['promoter','Promoter'],['fii','FII'],['dii','DII'],['public','Public']];
  var pc=function(v){ return n(v, Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1) + '%'; };
  var named=keys.filter(function(k){ return typeof last[k[0]]==='number'; });
  var moves=keys.filter(function(k){ return typeof last[k[0]]==='number' && typeof first[k[0]]==='number'
      && Math.abs(last[k[0]]-first[k[0]]) >= 0.5; })
    .map(function(k){ return k[1] + ' ' + (last[k[0]]>first[k[0]] ? 'up' : 'down') + ' from ' + pc(first[k[0]]) + ' to ' + pc(last[k[0]]); });
  return K.columns({ title:'Shareholding, quarter by quarter', source:'Exchange filings',
    stacked:true, total:false, unit:'% of equity', xTitle:'Quarter',
    yFmt:function(v){ return n(v,0); }, vFmt:pc,
    categories:qs.map(function(x){ return S(x.period); }),
    note: 'Latest quarter (' + e(S(last.period)) + '): '
      + named.map(function(k){ return k[1] + ' ' + pc(last[k[0]]); }).join(', ') + '. '
      + (moves.length ? 'Over the ' + qs.length + ' quarters: ' + moves.join('; ') + '.'
          : 'No holder moved by half a percentage point or more over the ' + qs.length + ' quarters.'),
    series:keys.map(function(k){
      return { name:k[1] + (typeof last[k[0]]==='number' ? ' ' + pc(last[k[0]]) : ''),
        values:qs.map(function(x){ return typeof x[k[0]]==='number'?x[k[0]]:null; }) };
    }) });
}
function figPerformance(c){
  var K=CH_(); var s=c.snapshot; if(!K||!s||!s.performance) return '';
  var pf=s.performance;
  var have=['m3','m6','m12'].filter(function(k){ return typeof pf[k]==='number'; });
  if(!have.length) return '';
  /* "Absolute" and "Relative" named two unlabelled colours against an unlabelled
     axis — relative to what was never stated, and the axis never said the
     numbers were percentages. The benchmark is named when the payload gives
     one, and called the market index when it does not. */
  var bench = S(pf.benchmark) || S(s.benchmark) || '';
  return K.columns({ title:'Share price return against ' + (bench || 'the market index'),
    source:'Exchange data', categories:['3 months','6 months','12 months'],
    unit:'%', xTitle:'Period to date',
    yFmt:function(v){ return n(v,0); }, vFmt:function(v){ return (v>0?'+':'') + n(v,1); },
    series:[
      { name:'Share price return', values:['m3','m6','m12'].map(function(k){ return pf[k]; }) },
      { name:'Relative to ' + (bench || 'the index') + ', % points',
        values:['m3Relative','m6Relative','m12Relative'].map(function(k){
          return typeof pf[k]==='number'?pf[k]:null; }) }] });
}

/* The technical panel, as computed by the engine from the price series. Every
   row says where its number came from; a row the series could not support says
   what it needed instead of printing a figure that was never calculated. */

/* The multibagger detection model. Five tests, scored on the ones that could
   run — an unrun test is printed as unrun, never as a failure, because a
   company is not worse for a gap it was honest about. */
function eqMultibagger(c, lang){
  var m = c && c.multibaggerModel;
  if(!m || !m.available) return '';
  var rows = (m.tests || []).map(function(t){
    var verdict = !t.ran ? '<span class="mut">not run</span>'
      : (t.passed ? 'Pass' : 'Fail');
    var val = (t.value == null) ? '\u2014'
      : (typeof t.value === 'number' ? t.value + (t.unit ? ' ' + t.unit : '') : String(t.value));
    return { cells:[ e(S(MB_LABEL[t.key] || t.key)), e(String(val)), verdict,
                     '<span class="mut">' + e(S(t.evidence)) + '</span>' ] };
  });
  return '<p><b>' + e(S(m.verdict)) + '.</b> '
    + (m.score != null ? 'Scored ' + m.score + ' of 100 on the tests that ran. '
       : (m.scoreWithheld ? 'No score is given: fewer than three tests could run, and a score from '
            + 'two is not comparable with one from five. ' : ''))
    + 'A test with no input is reported as unrun rather than failed.</p>'
    + tbl(['Test','Reading','Verdict','Evidence'], rows, { chunk: 8 });
}
var MB_LABEL = { revenueGrowth:'Revenue growth', profitGrowth:'Profit growth',
  returnOnEquity:'Return on equity', debt:'Debt', priceTrend:'Price trend' };

/* Sector rotation, with its caveat printed as part of the reading rather than
   as a footnote. */
function eqRotation(p, lang){
  /* The rotation reading is attached to the report, not to the document
     payload — the app computes it across saved runs and hands it over there. */
  var rep = eqRep(p) || {};
  var r = rep.rotation || (p && p.rotation);
  if(!r) return '';
  if(!r.available) return '<p class="mut">' + e(S(r.caveat)) + '</p>';
  var rows = (r.ranked || []).map(function(x, i){
    return { cells:[ String(i + 1), e(S(x.sector + (x.subSector ? ' \u2014 ' + x.subSector : ''))),
      (x.medianMomentum == null ? '\u2014' : x.medianMomentum + ' %'),
      '<span class="mut">' + x.withMomentum + ' of ' + countOf(x.companies, 'company', 'companies')
        + ' priced</span>' ] };
  });
  return '<p>' + (r.reliable
      ? 'These sectors were researched within a week of each other, so the order is a fair comparison.'
      : '<b>Read this with care.</b> ' + e(S(r.caveat))) + '</p>'
    + tbl(['#','Sector','Median momentum','Basis'], rows, { chunk: 10 });
}


/* The safety verdict, for a company researched on its own.
   The kill switch computes identically for every run, but its only effect is to
   bar a company from a Top 3 — and an independent run has no Top 3, so the
   finding had nowhere to go. On the Anlon report that meant seven severe
   findings, including a High Risk forensic score, appeared nowhere in forty
   pages. On a standalone run it is stated at the top, where a reader cannot
   miss it. Nothing about the switch itself changes. */
function eqStandaloneVerdict(c, lang){
  if(!c) return '';
  var reasons = c.exclusionReasons || [];
  var unread = c.unreadableFlags || [];
  var band = c.forensicScore == null ? null : c.forensicScore;
  if(!reasons.length && !unread.length) return '';

  var rows = reasons.map(function(r){ return { cells:[ e(S(r)) ] }; });
  unread.forEach(function(u){ rows.push({ cells:[ '<span class="mut">' + e(S(u)) + '</span>' ] }); });

  return '<div class="verdictbox">'
    + '<div class="vh">This company does not clear the safety screen</div>'
    + '<p>' + reasons.length + ' severe finding' + (reasons.length === 1 ? '' : 's')
      + (band != null ? ', and a forensic score of ' + band + ' out of 100' : '')
      + '. The same screen decides which companies may enter a Top 3; this company '
      + 'would not have. Every finding below carries its evidence in the sections that follow.</p>'
    + tbl(['Finding'], rows, { chunk: 12 })
    + '<p class="mut">This is research, not a recommendation, and not advice. '
    + 'Verify every figure against the annual report and the exchange filings before acting.</p>'
    + '</div>';
}

function eqTechPanel(c, lang){
  var p = c && c.technicalPanel;
  if(!p) return '';
  if(!p.available){
    return '<p class="mut">' + e(S(p.reason || 'No price series was supplied, so nothing could be computed.')) + '</p>';
  }

  var order = ['trend','sma20','sma50','sma100','sma200','rsi','macd','bollinger','hull',
               'psar','momentum','breakout','supportResistance','range','obv','atr'];
  var rows = [];
  order.forEach(function(k){
    var x = p.indicators[k]; if(!x) return;
    if(!x.available){
      rows.push({ cells:[ e(S(x.indicator || k)),
        '<span class="mut">' + e(S(x.reason || 'not available')) + '</span>', '\u2014' ] });
      return;
    }
    /* Some readings are a band or a set of levels rather than one number, and
       have no .value at all. Printing the missing field gave "undefined" in the
       report, which reads as a fault rather than as a band. */
    var val = x.value;
    if(k === 'bollinger' && x.upper != null){
      val = x.lower + ' \u2013 ' + x.upper;
    } else if(k === 'supportResistance'){
      var sup = (x.support || []).slice(0,2).join(', ');
      var res = (x.resistance || []).slice(0,2).join(', ');
      val = (sup ? 'support ' + sup : '') + (sup && res ? ' \u00b7 ' : '') + (res ? 'resistance ' + res : '');
    } else if(typeof val === 'boolean') val = val ? 'Yes' : 'No';
    else if(val && typeof val === 'object') val = '';
    /* Large raw numbers (on-balance volume runs to crores of shares) in the
       Indian grouping, not as an unbroken string of digits (build 23). */
    else if(typeof val === 'number' && Math.abs(val) >= 10000) val = n(val, 0);
    else if(k === 'momentum' && typeof val === 'number') val = n(val, 1) + '%';
    if(val == null || val === '') val = '\u2014';
    var note = '';
    if(k === 'breakout'){
      note = x.confirmed ? ('confirmed on ' + x.volumeSpike + '\u00d7 average volume')
           : (x.note || ('prior high ' + x.priorHigh));
    } else if(k === 'psar' && x.trend) note = x.trend;
    else if(k === 'hull' && x.turning) note = 'turning ' + x.turning;
    else if(k === 'trend') note = 'above ' + x.aboveCount + ' of ' + x.of + ' averages';
    else if(k === 'range' && x.high != null) note = 'high ' + x.high + ', low ' + x.low;
    else if(k === 'bollinger' && x.middle != null) note = 'middle ' + x.middle;
    rows.push({ cells:[ e(S(x.indicator || k)),
      e(String(val)) + (x.unit ? ' ' + e(S(x.unit)) : ''),
      '<span class="mut">' + e(S(note)) + '</span>' ] });
  });
  if(!rows.length) return '';

  var prov = p.points + ' ' + p.spacing + ' points'
    + (p.asOf ? ', as at ' + e(dmy(p.asOf)) : '')
    + ' \u00b7 ' + p.computed + ' of ' + p.of + ' readings computed';
  return '<p class="mut">Computed by the application from the price series, not supplied as '
    + 'readings. ' + prov + '.</p>'
    + tbl(['Reading','Value','Note'], rows, { chunk: 10 });
}

function eqSnapshot(c, lang, p){
  var s=c.snapshot;
  if(!s) return '';
  var v=c.valuation||{};
  var q=arr(c.shareholding)[0]||{};
  return tbl(['Measure','Value'], [
    { cells:['Price a share', v.currentPrice==null?'&mdash;':'₹' + n(v.currentPrice,2)] },
    { cells:['Market capitalisation', money(s.marketCap, rep$(p))] },
    { cells:['Free float', eqPct(s.freeFloatPct)] },
    { cells:['Average daily traded value', money(s.avgDailyValue, rep$(p))] },
    { cells:['52-week range', (s.week52Low==null||s.week52High==null) ? '&mdash;'
        : '₹' + n(s.week52Low,2) + ' to ₹' + n(s.week52High,2)] },
    { cells:['Promoter holding', eqPct(q.promoter)] },
    { cells:['Pledged', q.pledged==null?'<span class="mut">not stated</span>'
        : (q.pledged>0?'<span class="neg">'+n(q.pledged,2)+'%</span>':'0%')] }
  ], { num:[1] }) + figPerformance(c) + figShareholding(c);
}

function eqTheses(c, lang){
  var t=arr(c.theses);
  if(!t.length) return gapNote('No numbered theses were supplied, so this company has scores but no argument.');
  return t.map(function(x,i){
    return '<div class="ir-box"><h4>Thesis ' + (i+1) + '. ' + e(S(x.claim)) + '</h4>'
      + (S(x.mechanism)?'<p><b>The mechanism.</b> ' + e(S(x.mechanism)) + '</p>':'')
      + (S(x.evidence)?'<p><b>The evidence.</b> ' + e(S(x.evidence)) + '</p>':'')
      + ((S(x.size)||S(x.by))
          ? '<div class="mut">Size: ' + e(sentence(x.size, 'Not quantified.'))
            + ' Expected by: ' + e(sentence(x.by, 'not dated')) + '</div>' : '')
      + '</div>';
  }).join('');
}

function eqMoat(c, lang){
  var m=c.moat;
  if(!m) return gapNote('The moat is rated but never argued.');
  return tbl(['','Reading'], [
    { cells:['The barrier', e(S(m.barrier))] },
    { cells:['Evidence it exists', e(S(m.evidence))] },
    { cells:['What it has survived', e(S(m.testSurvived))] },
    { cells:['Durability', e(S(m.durability))] }
  ]);
}

function eqManagement(c, lang){
  var m=c.management;
  if(!m) return gapNote('No management block was supplied.');
  var out='';
  if(arr(m.people).length){
    out += tbl(['Name','Role','Since','Background'], arr(m.people).map(function(x){
      return { cells:[ '<b>'+e(S(x.name))+'</b>', e(S(x.role)), e(S(x.since)),
        '<span class="mut">'+e(S(x.background))+'</span>' ]}; }));
  }
  if(arr(m.guidanceRecord).length){
    out += '<h4>Guidance against delivery</h4>'
      + tbl(['Period','What was promised','What was delivered'], arr(m.guidanceRecord).map(function(g){
          return { cells:[ '<span class="en">'+e(S(g.period))+'</span>',
            e(S(g.promised)), e(S(g.delivered)) ]}; }))
      + '<div class="mut" style="margin-top:1.5mm">This record, rather than the current plan, '
      + 'is how management is judged.</div>';
  } else {
    out += gapNote('No record of guidance against delivery was supplied.');
  }
  return out;
}

function figCapitalAllocation(c){
  var K=CH_(); var ca=c.capitalAllocation; if(!K||!ca||!arr(ca.tenYear).length) return '';
  var t=arr(ca.tenYear)[0];
  var items=[{ label:'Operating cash', value:t.operatingCash, total:true }];
  var spent = 0;
  [['capex','Capex'],['acquisitions','Acquisitions'],['dividends','Dividends'],
   ['buyback','Buyback'],['debtRepaid','Debt repaid']].forEach(function(k){
    if(typeof t[k[0]]==='number' && t[k[0]]!==0){
      var v = Math.abs(t[k[0]]);
      spent += v;
      items.push({ label:k[1], value:-v });
    }
  });
  if(items.length<2) return '';
  /* The bars did not add up to the opening figure, so a reader could not tell
     whether the rest had been spent on something unnamed or simply kept. What
     was not spent is retained in the business, and stating it closes the
     arithmetic. */
  if(typeof t.operatingCash === 'number'){
    var retained = t.operatingCash - spent;
    if(Math.abs(retained) > 0.5) items.push({ label:'Retained in business', value:retained, total:true });
  }
  return K.waterfall({
    title:'Where the operating cash went', unit:'₹ Crs',
    source:S(t.period) + ' · cash from operations, after tax and before capital spending',
    items:items });
}
function eqCapitalAllocation(c, lang){
  var ca=c.capitalAllocation;
  if(!ca) return gapNote('No capital allocation record was supplied.');
  var out=(S(ca.summary)?'<p>'+e(S(ca.summary))+'</p>':'') + figCapitalAllocation(c);
  if(arr(ca.tenYear).length){
    out += tbl(['Period','Operating cash','Capex','Acquisitions','Dividends','Buyback','Debt repaid','Return earned'],
      arr(ca.tenYear).map(function(t){
        return { cells:[ e(S(t.period)), eqNum(t.operatingCash,0), eqNum(t.capex,0),
          eqNum(t.acquisitions,0), eqNum(t.dividends,0), eqNum(t.buyback,0),
          eqNum(t.debtRepaid,0), eqPct(t.returnEarned) ]};
      }), { num:[1,2,3,4,5,6,7] });
  }
  return out;
}

function eqMispricing(c, lang){
  var m=arr(c.mispricing);
  if(!m.length) return '';
  return m.map(function(x,i){
    return '<div class="ir-box"><h4>Concern ' + (i+1) + '. ' + e(S(x.concern)) + '</h4>'
      + '<p><b>Our answer.</b> ' + e(S(x.answer)) + '</p></div>';
  }).join('')
  + '<div class="mut">Each concern is stated in the bear\u2019s own words before it is answered. '
  + 'A case nobody makes is not worth answering, and a case left unanswered is not research.</div>';
}

/* The peer table used to print "Metric 1" and "Metric 2" — two unnamed
   numbers, which tell a reader nothing they can act on. The six columns a
   comparison is actually made on are named now, and the company itself is
   shown in the same table so the comparison is visible rather than implied.
   Payloads written against the older schema still carry metric1/metric2, so
   those are printed under a Note rather than dropped. */
/* Peers (build 23). Tejas: "Fix no data for EV/EBITDA, Rev growth %, EBITDA
   margin %. Also it has no data for last comparable peer Bank of Baroda. Also
   Fig. 9 doesn't mark and show up PNB and BOB in the graph." EV/EBITDA and
   EBITDA margin do not exist for a bank — there is no EBITDA in a bank's
   accounts — so the table asked for columns that could only ever be blank.
   The columns now follow the industry: a lender is compared on price to book,
   return on assets, net interest margin, gross NPA and advances growth. The
   subject's own row is computed by the application from its accounts and its
   industry panel. A peer the research returned no figures for is named as
   such rather than printed as a row of dashes, and the chart marks the
   subject and says which peers it could not place. */
function peerCols(c){
  var lender = c.industry && c.industry.family === 'lender';
  return lender ? [
      ['marketCap','Market cap, ₹ Crs', 0], ['pe','P/E', 1], ['pb','P/B', 2],
      ['roe','ROE %', 1], ['roa','ROA %', 2], ['nim','NIM %', 2], ['gnpa','GNPA %', 2],
      ['advancesGrowth','Advances growth %', 1] ]
    : [ ['marketCap','Market cap, ₹ Crs', 0], ['pe','P/E', 1], ['evEbitda','EV/EBITDA', 1],
      ['roe','ROE %', 1], ['revGrowth','Revenue growth %', 1], ['ebitdaMargin','EBITDA margin %', 1] ];
}
var PEER_ALIASES = { pb:['pb','priceToBook','pbv'], roa:['roa','returnOnAssets'],
  nim:['nim','netInterestMargin'], gnpa:['gnpa','grossNpa','gnpaPct'],
  advancesGrowth:['advancesGrowth','loanGrowth','creditGrowth'],
  revGrowth:['revGrowth','revenueGrowth','salesGrowth'], ebitdaMargin:['ebitdaMargin'],
  evEbitda:['evEbitda','evToEbitda'], pe:['pe','peRatio','priceToEarnings'], roe:['roe','returnOnEquity'],
  marketCap:['marketCap','mcap'] };
function peerVal(x, k){
  var names = PEER_ALIASES[k] || [k];
  for(var i=0;i<names.length;i++){
    var v = x[names[i]];
    if(typeof v === 'number' && isFinite(v) && v !== 0) return v;
  }
  return null;
}
function eqPeers(c, lang){
  var pr=arr(c.peers).filter(function(x){ return x && S(x.name); });
  if(!pr.length) return gapNote('No peer comparison was supplied.');
  var cols = peerCols(c);
  var empty = [];
  var rows = [];
  var self = eqSelfPeer(c);
  if(self) rows.push({ __cls:'tot', cells:['<b>' + e(S(c.name) || S(c.symbol)) + '</b>'].concat(cols.map(function(k){
    return self[k[0]] == null ? '<span class="mut">—</span>' : n(self[k[0]], k[2]); })) });
  pr.forEach(function(x){
    var vals = cols.map(function(k){ return peerVal(x, k[0]); });
    if(vals.every(function(v){ return v == null; })){ empty.push(S(x.name)); }
    var ff = x.filledFrom && arr(x.filledFrom.fields);
    rows.push({ cells:['<b>' + e(S(x.name)) + '</b>'].concat(vals.map(function(v, i){
      return v == null ? '<span class="mut">—</span>' : n(v, cols[i][2]) + (ff && ff.indexOf(cols[i][0]) >= 0 ? '<sup>p</sup>' : ''); })) });
  });
  /* Build 50: figures filled from the peers' published statements. */
  var filledP = pr.filter(function(x){ return x.filledFrom && arr(x.filledFrom.fields).length; });
  var w = cols.length === 8 ? ['20%','12%','8%','8%','9%','9%','9%','9%','16%'].slice(0, 9)
    : ['24%','14%','10%','12%','10%','15%','15%'];
  var out = tbl(['Company'].concat(cols.map(function(k){ return k[1]; })), rows,
    { num:cols.map(function(_, i){ return i + 1; }), headWrap:true, widths:w });
  if(filledP.length){ var NM = { roe:'ROE', revGrowth:'revenue growth', ebitdaMargin:'EBITDA margin' };
    out += '<div class="mut" style="margin-top:1.2mm"><sup>p</sup> Not in the research; from the published statements (' + e(S(filledP[0].filledFrom.source)) + ', '
      + e(S(filledP[0].filledFrom.fy)) + ', ' + e(S(filledP[0].filledFrom.basis)) + '), worked out by the app: '
      + filledP.map(function(x){ return e(S(x.name)) + ' (' + arr(x.filledFrom.fields).map(function(k){ return NM[k] || k; }).join(', ') + ')'; }).join('; ') + '.</div>'; }
  var asOf = pr.map(function(x){ return S(x.asOf); }).filter(Boolean)[0];
  out += '<div class="mut" style="margin-top:1.2mm">' + e(S(c.name) || S(c.symbol))
    + '’s row is computed by the application from its own accounts'
    + (c.industry && c.industry.family === 'lender' ? ' and the measures in the industry section' : '')
    + '; the peers’ figures are as the research stated them' + (asOf ? ', ' + e(asOf) : '') + '.</div>';
  if(empty.length) out += gapNoteRich(e(empty.join(', ')) + (empty.length === 1 ? ' was' : ' were')
    + ' named as a peer, but the research returned no figures for '
    + (empty.length === 1 ? 'it' : 'them') + ', so the comparison cannot use '
    + (empty.length === 1 ? 'it' : 'them') + '. The follow-up prompt on the import card asks for them.',
    'No figures for ' + e(empty.join(', ')) + '.');
  return out;
}
/* The subject company on the peers' axes, computed by the application. */
function eqSelfPeer(c){
  var num = function(v){ return (typeof v === 'number' && isFinite(v)) ? v : null; };
  var snap = c.snapshot || {};
  var ann = arr(c.financials && c.financials.annual).slice().sort(function(a, b){
    return String(b.period || '').localeCompare(String(a.period || '')); });
  var cur = ann[0] || null, prv = ann[1] || null;
  var f = (c.forensic && c.forensic.current) || {};
  var mcap = num(snap.marketCap);
  var netProfit = num(cur && cur.netProfit) != null ? cur.netProfit : num(f.netProfit);
  var revenue = num(cur && cur.revenue) != null ? cur.revenue : num(f.revenue);
  var prevRev = num(prv && prv.revenue);
  var equity = num(cur && cur.shareholdersEquity);
  var assets = num(cur && cur.totalAssets);
  var ebitda = num(cur && cur.ebitda);
  var debt = num(cur && cur.totalDebt), cash = num(cur && cur.cashAndEquivalents);
  var im = {};
  arr(c.industry && c.industry.metrics).forEach(function(m){ im[m.key] = m.value; });
  var o = {
    marketCap: mcap,
    pe: (mcap != null && netProfit) ? mcap / netProfit : null,
    pb: (mcap != null && equity) ? mcap / equity : null,
    roe: (netProfit != null && equity) ? netProfit / equity * 100 : null,
    roa: num(im.roa) != null ? im.roa : ((netProfit != null && assets) ? netProfit / assets * 100 : null),
    nim: num(im.nim), gnpa: num(im.gnpa), advancesGrowth: num(im.advancesGrowth),
    revGrowth: (revenue != null && prevRev) ? (revenue - prevRev) / prevRev * 100 : null,
    ebitdaMargin: (ebitda != null && revenue) ? ebitda / revenue * 100 : null,
    evEbitda: (mcap != null && ebitda && debt != null && cash != null) ? (mcap + debt - cash) / ebitda : null
  };
  var any = Object.keys(o).some(function(k){ return o[k] != null; });
  return any ? o : null;
}

/* A ratio of exactly zero is almost never a real reading — it is how a model
   says "not applicable" in a numeric field. EV/EBITDA and EBITDA margin are
   meaningless for a bank, and printing 0.0 asserts something false about it. */
function ratioCell(v){
  if(v == null) return '—';
  var x = Number(v);
  if(!isFinite(x) || x === 0) return '—';
  return n(x, 1);
}

function eqSelfPeerRow(c){
  var num = function(v){ return (typeof v === 'number' && isFinite(v)) ? v : null; };
  var snap = c.snapshot || {};
  var ann = arr(c.financials && c.financials.annual);
  var cur = ann[0] || null, prv = ann[1] || null;
  var f = (c.forensic && c.forensic.current) || {};

  var mcap = num(snap.marketCap);
  var netProfit = num(cur && cur.netProfit) != null ? cur.netProfit : num(f.netProfit);
  var revenue = num(cur && cur.revenue) != null ? cur.revenue : num(f.revenue);
  var prevRev = num(prv && prv.revenue);
  var equity = num(cur && cur.shareholdersEquity);
  var ebitda = num(cur && cur.ebitda);
  var debt = num(cur && cur.totalDebt);
  var cash = num(cur && cur.cashAndEquivalents);

  var pe = (mcap != null && netProfit) ? mcap / netProfit : null;
  var roe = (netProfit != null && equity) ? (netProfit / equity) * 100 : null;
  var growth = (revenue != null && prevRev) ? ((revenue - prevRev) / prevRev) * 100 : null;
  var margin = (ebitda != null && revenue) ? (ebitda / revenue) * 100 : null;
  var evEbitda = (mcap != null && ebitda && debt != null && cash != null)
    ? (mcap + debt - cash) / ebitda : null;

  if(mcap == null && pe == null && roe == null) return null;
  return { __cls:'tot', cells:[
    '<b>' + e(S(c.name) || S(c.symbol)) + '</b>',
    mcap == null ? '—' : n(mcap, 1),
    ratioCell(pe), ratioCell(evEbitda), ratioCell(roe),
    growth == null ? '—' : n(growth, 1), ratioCell(margin) ] };
}

/* The three statements, reported years and forecast years in one table.

   The report used to print eight summary ratios from financials.annual and
   nothing else, so a reader could see the ratios and not the accounts that
   produced them. Three reported years and three forecast years is the minimum
   that shows a trend: a cash flow statement is built from movements between
   balance sheets, so three balance sheets produce two years of cash flow.

   Forecast columns are marked E and come from the driver model, which is the
   same model the intrinsic value is built on — so the statement and the
   valuation cannot disagree. */
/* The engine's own reasoning, printed beside the result it explains.

   The application screens, scores, runs fifteen forensic tests, applies a kill
   switch, reconciles a driver model and runs five multibagger tests — and used
   to print a number for each. This renders the argument behind the number.
   Every sentence names a figure the engine computed; where it could not
   compute one, nothing is printed rather than something generic. */
/* The narrative through-line. The commentary blocks explain each computed
   result where it sits; this is the argument that runs between them, so the
   report arrives somewhere rather than being forty sections that each happen
   to be true. */
/* How long a passage has to be before it is set in two columns.

   MEASURED, not chosen by eye. On the current documents the prose runs at a
   median of 116 characters per line and reaches 149 — against the 55 to 75
   that typography has settled on for continuous text, and the ~90 beyond which
   the eye starts losing its place returning to the left margin. A 173mm
   measure at 7.4pt is simply too wide to read a paragraph across.

   Setting the whole page in two columns is the wrong answer, and the
   measurement says why: only 10% of these documents is prose by height. The
   other 90% is tables and figures, which need the full 173mm and would be
   crushed to 83mm. So the columns go on the PROSE ALONE. Exhibits keep the
   full measure, the commentary reads at about 56 characters a line, and the
   page stays as full as it was — this reflows text that is already there
   rather than reclaiming space, because at 99% fill there is no space to
   reclaim.

   The threshold exists because a short passage in two columns looks broken:
   three lines split into two stacks of one and a half is worse than one wide
   line. Below it, a passage stays single-column. */
/* Prose is emitted at the full measure. Setting it in columns was tried and
   reverted — see the note above pairPass for what the measurement showed. */

function eqStory(block, cls){
  if(!block) return '';
  var ps = arr(block.paragraphs);
  if(!ps.length && S(block.text)) ps = [S(block.text)];
  if(!ps.length) return '';
  return '<div class="' + (cls || 'storybox') + '">'
    + (S(block.title) ? '<div class="storyh">' + e(S(block.title)) + '</div>' : '')
    + ps.map(function(t){ return '<p class="storyp">' + e(S(t)) + '</p>'; }).join('')
    + '</div>';
}
function eqNarrative(c, which, pillar){
  try{
    if(!window.EQ || !EQ.commentary) return '';
    var C = EQ.commentary;
    if(which === 'opening' && typeof C.openingNarrative === 'function') return eqStory(C.openingNarrative(c));
    if(which === 'closing' && typeof C.closingNarrative === 'function') return eqStory(C.closingNarrative(c));
    if(which === 'pillar' && typeof C.pillarNarrative === 'function'){
      return eqStory(C.pillarNarrative(c, pillar), 'bridgebox');
    }
  }catch(err){}
  return '';
}

/* The screen's reading takes the whole report, not a company. */
function eqScreenComment(rep){
  try{
    if(!window.EQ || !EQ.commentary || typeof EQ.commentary.screenCommentary !== 'function') return '';
    return eqSay(EQ.commentary.screenCommentary(rep));
  }catch(err){ return ''; }
}
function eqSay(block){
  if(!block || !S(block.text)) return '';
  return '<div class="saybox"><div class="sayh">' + e(S(block.title)) + '</div>'
       + '<div class="sayt">' + e(S(block.text)) + '</div></div>';
}
function eqComment(c, key){
  try{
    if(!window.EQ || !EQ.commentary) return '';
    var fn = { score:'scoreCommentary', forensic:'forensicCommentary',
      eligibility:'eligibilityCommentary', model:'modelCommentary',
      valuation:'valuationCommentary', multibagger:'multibaggerCommentary',
      /* Readings that sit next to an exhibit and say what it means. A chart
         states a fact; this is the part a reader is paying for. */
      statements:'statementsCommentary', price:'priceCommentary',
      ownership:'ownershipCommentary', screen:'screenCommentary',
      lendermodel:'lenderModelCommentary' }[key];
    if(!fn || typeof EQ.commentary[fn] !== 'function') return '';
    return eqSay(EQ.commentary[fn](c));
  }catch(err){ return ''; }
}

/* The engine's warnings name payload paths — "companies[0] (PNB):
   valuationOpportunity.fcfYield" — which is how a validator finds a field and
   not how a reader finds a fact. The path is turned into words before print. */
var WARN_WORDS = { fcf:'FCF', eps:'EPS', roe:'ROE', roce:'ROCE', pe:'PE', pb:'PB', tam:'TAM',
  dcf:'DCF', ebitda:'EBITDA', npa:'NPA' };
function humanWarn(t){
  return String(t == null ? '' : t)
    .replace(/companies\[(?:\d+|symbol=)?([^\]]*)\]\s*\(([^)]+)\)/g, '$2')
    .replace(/companies\[symbol=([^\]]+)\]/g, '$1')
    .replace(/\b([a-z]+(?:[A-Z][a-z0-9]*)+(?:\.[a-z]+(?:[A-Z][a-z0-9]*)*)*|[a-z]+(?:\.[a-z]+(?:[A-Z][a-z0-9]*)*)+)\b/g, function(m){
      var parts = m.split('.').map(function(seg){
        return seg.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(' ')
          .map(function(w){ return WARN_WORDS[w] || w; }).join(' ');
      });
      return parts.length > 1 ? parts.slice(1).join(', ') + ' (' + parts[0] + ')' : parts[0];
    });
}
function eqThreeStatement(c, p){
  var ann = arr(c.financials && c.financials.annual);
  if(ann.length < 1) return '';
  var fyNum = function(x){
    var m = /FY\s*'?(\d{2,4})/i.exec(S(x));
    if(!m) return null;
    var v = parseInt(m[1],10);
    return v < 100 ? 2000 + v : v;
  };
  /* Oldest first: a statement is read left to right through time. */
  var hist = ann.slice().sort(function(a,b){
    var ka = fyNum(a.period), kb = fyNum(b.period);
    return (ka == null || kb == null) ? 0 : ka - kb;
  });

  /* The forecast, mapped onto the same line names — where it is usable.
  
     For a lender it is not: the driver model charges interest below the
     operating line, which projected a loss of ₹65,547 Crs a year for a bank
     that earns ₹16,904 Crs, and those columns were printed in this very
     table. The engine marks them and they are omitted with the reason given
     rather than shown with a disclaimer nobody reads. */
  var proj = [];
  var projOff = (c.model && c.model.model && c.model.model.projectionsUsable === false)
    ? S(c.model.model.projectionsReason) : '';
  /* And a forecast that is not of the same company is not printed either.
     NTPC's reported revenue of ₹1,65,494 Crs was followed in this table by a
     projected ₹1,69,37,208 Crs and a net loss of ₹47,44,16,864 Crs — the driver
     model fed volumes in one unit and prices in another — and the columns ran
     off the right-hand edge of the page. The reported years stand; the
     projected ones are withheld, and the reader is told why. */
  if(!projOff && c.model && c.model.model && c.model.model.available && !modelPlausible(c)
     && !(c.lenderForecast && c.lenderForecast.available)){
    projOff = 'The driver model\u2019s first projected year is not within a factor of three of the '
      + 'last reported year, or carries a margin beyond \u00b1100% \u2014 the sign of drivers '
      + 'supplied in a different unit from the accounts. A forecast on those inputs would be '
      + 'arithmetic on a mistake, so none is shown. Correct the drivers on the Scenario page, or '
      + 're-run the research with volumes and prices in the reporting unit.';
  }
  /* A lender is forecast from its own reported ratios instead — see
     lenderForecast in src/core/audit.js. The engine builds it; this only maps
     it onto the same line names as the reported years. */
  var lf = c.lenderForecast;
  if(projOff && lf && lf.available){
    var lfLabels = fyLabels(c, arr(lf.years).length);
    proj = arr(lf.years).map(function(y, i){
      return { period: lfLabels[i] || ('Y' + y.year), projected: true, lender: true,
        revenue: y.interestIncome, netProfit: y.netProfit, tax: y.tax,
        profitBeforeTax: y.profitBeforeTax, epsDiluted: y.epsDiluted,
        __lender: y };
    });
    projOff = '';
  }
  try{
    /* The manufacturer's projections, only where they are the right ones. A
       lender's have already been built above from its own ratios, and mapping
       the driver model over the top would overwrite them with the loss-making
       columns this whole change exists to remove. */
    var my = (projOff || proj.length) ? []
      : arr(c.model && c.model.model && c.model.model.years);
    var labels = fyLabels(c, my.length);
    if(my.length) proj = my.map(function(y, i){
      return { period: labels[i], projected: true,
        revenue:y.revenue, costOfGoodsSold:y.cogs, ebitda:y.ebitda,
        depreciation:y.depreciation, ebit:y.ebit, interestExpense:y.interest,
        profitBeforeTax:y.pbt, tax:y.tax, netProfit:y.pat,
        epsDiluted:y.epsDiluted, netFixedAssets:y.netBlock, totalDebt:y.debt,
        cashAndEquivalents:y.closingCash, receivables:y.receivables,
        inventory:y.inventory, payables:y.payables,
        cashFromOperations:y.cfo, capitalExpenditure:y.capex,
        cashFromInvesting:y.cfi, cashFromFinancing:y.cff,
        changeInWorkingCapital:y.changeInWorkingCapital };
    });
  }catch(err){ proj = []; }

  var rows = hist.concat(proj);
  if(!rows.length) return '';
  var periods = rows.map(function(r){ return S(r.period); });
  var num = periods.map(function(_,i){ return i+1; });

  function line(label, key, bold){
    var any = rows.some(function(r){ return typeof r[key] === 'number'; });
    if(!any) return null;
    return { cells:[(bold ? '<b>'+label+'</b>' : label)].concat(rows.map(function(r){
      if(typeof r[key] !== 'number') return '—';
      var v = n(r[key], key === 'epsDiluted' || key === 'epsBasic' ? 2 : 0);
      return bold ? '<b>'+v+'</b>' : v;
    })) };
  }
  var L = function(defs){ return defs.map(function(d){ return line(d[0], d[1], d[2]); }).filter(Boolean); };

  /* A lender's income statement is a different statement, not the same one
     with different labels. Interest expense sits above the operating line, the
     operating result is pre-provision operating profit, and there is no EBITDA
     and no EBIT anywhere in it — printing them is what put an operating profit
     of ₹1.22 lakh crore on a bank earning ₹1.28 lakh crore of interest income.
     Every line here is derived from components by the engine's audit. */
  var lender = !!c.lender;
  var LL = {};
  arr(c.lenderLines).forEach(function(x){ if(x && x.period) LL[S(x.period)] = x; });
  /* A reported year reads from the derived lender lines; a forecast year
     carries its own. Both are keyed the same way, so one row builder serves
     the whole table. */
  var lval = function(r, key){
    if(r.__lender && isNum_(r.__lender[key])) return r.__lender[key];
    if(r.__lender && key === 'interestExpense' && isNum_(r.__lender.interestIncome)
       && isNum_(r.__lender.netInterestIncome))
      return r.__lender.interestIncome - r.__lender.netInterestIncome;
    var x = LL[S(r.period)];
    return (x && isNum_(x[key])) ? x[key] : null;
  };
  var dline = function(label, key, bold){
    var any = rows.some(function(r){ return isNum_(lval(r, key)); });
    if(!any) return null;
    return { cells:[(bold ? '<b>'+label+'</b>' : label)].concat(rows.map(function(r){
      var v0 = lval(r, key);
      if(!isNum_(v0)) return '&mdash;';
      var v = n(v0, 0);
      return bold ? '<b>'+v+'</b>' : v;
    })) };
  };
  var income = lender
    ? [ dline('Interest income','interestIncome',true),
        dline('Interest expense','interestExpense'),
        dline('Net interest income','netInterestIncome',true),
        dline('Other income','otherIncome'),
        dline('Net total income','netTotalIncome',true),
        dline('Operating expenses','operatingExpenses'),
        dline('Pre-provision operating profit','preProvisionOperatingProfit',true),
        dline('Provisions and contingencies','provisions'),
        line('Profit before tax','profitBeforeTax',true),
        line('Tax','tax'), line('Net profit','netProfit',true),
        line('EPS diluted','epsDiluted') ].filter(Boolean)
    : L([['Revenue','revenue',true],['Other income','otherIncome'],
    ['Cost of goods sold','costOfGoodsSold'],['Gross profit','grossProfit'],
    ['Employee cost','employeeCost'],['Other expenses','otherExpenses'],
    ['EBITDA','ebitda',true],['Depreciation','depreciation'],['EBIT','ebit',true],
    ['Interest expense','interestExpense'],['Exceptional items','exceptionalItems'],
    ['Profit before tax','profitBeforeTax'],['Tax','tax'],['Net profit','netProfit',true],
    ['EPS diluted','epsDiluted']]);
  var balance = L([['Total assets','totalAssets',true],['Net fixed assets','netFixedAssets'],
    ['Capital work in progress','capitalWorkInProgress'],
    ['Goodwill and intangibles','goodwillAndIntangibles'],['Investments','investments'],
    ['Inventory','inventory'],['Receivables','receivables'],
    ['Cash and equivalents','cashAndEquivalents'],
    ['Shareholders equity','shareholdersEquity',true],['Share capital','shareCapital'],
    ['Reserves and surplus','reservesAndSurplus'],['Total debt','totalDebt',true],
    ['Long-term debt','longTermDebt'],['Short-term debt','shortTermDebt'],
    ['Payables','payables'],['Total liabilities','totalLiabilities']]);
  var cash = L([['Cash from operations','cashFromOperations',true],
    ['Change in working capital','changeInWorkingCapital'],
    ['Capital expenditure','capitalExpenditure'],['Cash from investing','cashFromInvesting'],
    ['Dividends paid','dividendsPaid'],['Debt raised','debtRaised'],['Debt repaid','debtRepaid'],
    ['Buyback','buyback'],['Cash from financing','cashFromFinancing',true],
    ['Net change in cash','netChangeInCash'],['Closing cash','closingCash']]);

  if(!income.length && !balance.length && !cash.length) return '';

  var nHist = hist.length, nProj = proj.length;
  var note = nHist + ' reported ' + (nHist === 1 ? 'year' : 'years')
    + (nProj ? ' and ' + nProj + ' forecast years, marked E' : '')
    + '. Reported figures are as filed; forecast figures come from '
    + 'the same driver model the intrinsic value is built on. A line is blank where the company '
    + 'does not report it — a bank has no inventory — rather than being filled with a zero.'
    + (nHist < 3 ? ' <b>Only ' + nHist + ' reported ' + (nHist === 1 ? 'year was' : 'years were')
        + ' supplied; three are needed before the cash flow shows a trend.</b>' : '');

  /* The unit goes in the corner of the table, where a reader looks for it on
     any set of accounts. Without it these are 45 rows of bare numbers and
     nothing on the page says whether they are crore, lakh or rupees. */
  var unit = moneyUnit(p);
  /* Three statements, three tables — each under its own title, each whole.
     They were one table of forty-five rows cut every twelve, so the column
     header repeated three times down a page and each piece chose its own
     column widths: the years did not line up from one piece to the next. A
     statement is now set the way printed accounts set it: its name, its unit
     in the corner, one header, and the same declared columns in all three so
     FY26 sits under FY26 from the income statement to the cash flow. */
  var nCol = periods.length;
  var labW = nCol >= 7 ? 25 : nCol >= 5 ? 30 : 38;
  var widths = [labW + '%'].concat(periods.map(function(){ return ((100 - labW) / nCol).toFixed(2) + '%'; }));
  /* A forecast column with nothing in it is not printed. A lender is
     forecast through its income statement only, and five columns of dashes
     under the balance sheet read as missing work rather than as a choice. The
     reported columns keep their declared widths, so FY26 still sits under
     FY26 from one statement to the next. */
  var blank = function(v){ return v === '\u2014' || v === '&mdash;' || v === '' || v == null; };
  var unforecast = [];
  var one = function(title, rows, eps){
    if(!rows.length) return '';
    var keep = periods.map(function(_, i){
      if(i < nHist) return true;
      return rows.some(function(r){ return !blank(r.cells[i + 1]); });
    });
    var dropped = keep.filter(function(k){ return !k; }).length;
    if(dropped) unforecast.push(title.toLowerCase());
    var per = periods.filter(function(_, i){ return keep[i]; });
    var rws = rows.map(function(r){
      return { cells:[r.cells[0]].concat(r.cells.slice(1).filter(function(_, i){ return keep[i]; })) }; });
    var w = [labW + '%'].concat(per.map(function(){ return ((100 - labW) / nCol).toFixed(2) + '%'; }));
    if(dropped){ var spare = (100 - labW) / nCol * dropped; w[0] = (labW + spare).toFixed(2) + '%'; }
    return '<h4>' + title + '</h4>'
      + tbl([(unit || '') + (eps && unit ? ', except EPS in \u20B9' : '')].concat(per), rws,
          { num:per.map(function(_, i){ return i + 1; }), cls:'stmt', chunk:false, widths:w });
  };
  var tables = one('Income statement', income, true) + one('Balance sheet', balance) + one('Cash flow statement', cash);
  if(unforecast.length && nProj) note += ' The ' + unforecast.join(' and the ')
    + ' carry no forecast: ' + (lender ? 'a lender is projected from its own income ratios, not from a balance-sheet model.' : 'the model does not project those lines.');
  return tables
    + '<p class="note">' + note + '</p>'
    + (projOff ? '<div class="note warn"><b>No forecast columns for this company.</b> '
        + e(projOff) + '</div>' : '');
}

/* Risks placed on the two axes that decide what to do about one: how likely it
   is, and how much it would cost. A list of risks ranks nothing; the top right
   is where the attention belongs. */
function eqRiskMatrix(c){
  var K = CH_(); if(!K) return '';
  var rk = arr(c.risks).filter(function(r){
    return r && typeof r.probability === 'number' && typeof r.impactPct === 'number'; });
  if(rk.length < 2) return '';
  var pts = rk.map(function(r){
    return { x: r.probability * 100, y: r.impactPct, title: S(r.risk) };
  });
  /* Title, source and note go INTO the builder. Wrapping a builder's output in
     figure() again produced a figure inside a figure: two captions, the figure
     counter advanced twice, and the inner one carrying no source line — which
     is what the missing-source audit was actually finding. */
  return K.scatter({ points: pts, xRange:[0,100],
    yRange:[0, Math.max.apply(null, pts.map(function(p){ return p.y; })) * 1.25 || 10],
    xLabel:'Likelihood, %', yLabel:'Impact on value, %',
    title: 'Risks — likelihood against what it would cost',
    source: 'Stated in the research, one point per risk',
    note: 'Upper right is what the thesis turns on: likely and expensive. Lower left can be '
      + 'monitored rather than hedged.' });
}

/* The forecast against what companies have historically achieved. A plan is
   not evidence; the base rate is the outside view, and the gap between them is
   the question a reader should be asking. */
function eqBaseRate(c){
  var b = c.baseRates;
  if(!b || (!S(b.claim) && b.historicalShare == null)) return '';
  var share = typeof b.historicalShare === 'number' ? b.historicalShare * 100 : null;
  var flag = '';
  if(share != null){
    flag = share < 25
      ? '<b class="neg">Fewer than one company in four has managed this.</b> The forecast needs the '
        + 'reason this company is the exception, not merely the reason it is good.'
      : share < 50
        ? '<b>Roughly one company in three has managed this.</b> The claim is achievable but not the '
          + 'default outcome.'
        : '<b class="pos">Most companies attempting this have managed it.</b> The base rate supports '
          + 'the forecast rather than arguing with it.';
  }
  return tbl(['','Reading'], [
    { cells:['The claim', e(S(b.claim))] },
    { cells:['How often it has happened', share == null ? '—' : n(share,0) + '% of comparable cases'] },
    { cells:['Basis', '<span class="mut">' + e(S(b.source)) + '</span>'] }
  ]) + (flag ? '<p class="note">' + flag + '</p>' : '');
}

/* Accounting checks as a traffic light. The forensic score says how many
   passed; this says which ones, so a reader can see whether the failures are
   the ones that matter to them. */
function eqTrafficLights(c){
  var f = c.forensic;
  if(!f || !f.available) return '';
  var flags = arr(f.flags);
  var severe = arr(f.severeFlags);
  if(!flags.length && !severe.length) return '';
  var dot = function(kind){
    var col = kind === 'severe' ? 'var(--red)' : kind === 'flag' ? 'var(--gold)' : 'var(--green)';
    return '<span style="display:inline-block;width:2.4mm;height:2.4mm;border-radius:50%;'
      + 'background:' + col + ';margin-right:1.6mm;vertical-align:middle"></span>';
  };
  var seen = {};
  var rows = [];
  severe.forEach(function(x){
    var t = S(x.label || x.name || x.check || x);
    if(!t || seen[t]) return; seen[t] = 1;
    rows.push({ cells:[ dot('severe') + '<b>' + e(t) + '</b>',
      '<span class="neg">Severe</span>', '<span class="mut">' + e(S(x.detail || x.evidence)) + '</span>' ] });
  });
  flags.forEach(function(x){
    var t = S(x.label || x.name || x.check || x);
    if(!t || seen[t]) return; seen[t] = 1;
    rows.push({ cells:[ dot('flag') + e(t), 'Flagged',
      '<span class="mut">' + e(S(x.detail || x.evidence)) + '</span>' ] });
  });
  if(!rows.length) return '';
  return tbl(['Check','Reading','What was found'], rows)
    + '<p class="note">Red is a finding severe enough to bar the company from the Top 3 on its own. '
    + 'Amber is a finding to read before relying on the accounts. Every check not listed passed.</p>';
}

/* ROIC against the hurdle rate, year by year. The gap between the two lines is
   the whole question: above it, growth creates value; below it, growth is an
   expensive way to stand still. A table of the same numbers makes the reader
   do the subtraction. */
function eqRoicChart(c){
  var K = CH_(); if(!K) return '';
  var d = arr(c.dupont).filter(function(x){ return x && x.roic != null; });
  if(d.length < 2) return '';
  var wacc = null;
  try{
    var w = c.valuation && c.valuation.waccBuildup;
    if(w && w.wacc != null) wacc = w.wacc * 100;
    else if(c.valuation && c.valuation.discountRate != null) wacc = c.valuation.discountRate * 100;
  }catch(err){}
  var series = [{ name:'ROIC', values: d.map(function(x){ return x.roic; }) }];
  if(wacc != null){
    series.push({ name:'Cost of capital', values: d.map(function(){ return wacc; }), dashed:true });
  }
  return K.lines({ categories: d.map(function(x){ return S(x.period); }), series: series,
    yFmt: function(v){ return n(v,0); }, unit:'%', xTitle:'Financial year',
    title: 'Return on invested capital against its cost',
    source: 'Company filings; cost of capital per the buildup',
    note: wacc == null ? 'No cost of capital was stated, so only the return is shown.'
      : 'Where the solid line sits below the dashed one, the business is earning less on new '
        + 'capital than that capital costs.' });
}

/* How the revenue mix has shifted. In a conglomerate the mix IS the thesis,
   and a shift is invisible in any single-year chart. */
function eqSectorMixChart(c){
  var K = CH_(); if(!K) return '';
  var d = arr(c.historicalSectors);
  if(d.length < 2) return '';
  var names = [];
  d.forEach(function(p0){ arr(p0.lines).forEach(function(l){
    if(names.indexOf(S(l.name)) < 0) names.push(S(l.name)); }); });
  if(names.length < 2) return '';
  var series = names.map(function(nm){
    return { name: nm, values: d.map(function(p0){
      var hit = arr(p0.lines).filter(function(l){ return S(l.name)===nm; })[0];
      return hit && hit.revenue != null ? hit.revenue : 0; }) };
  });
  return K.columns({ categories: d.map(function(p0){ return S(p0.period); }),
    series: series, stacked: true,
    title: 'Revenue by operating line', unit:'₹ Crs', xTitle:'Financial year',
    source: 'Company filings',
    note: 'Each band is one operating line. What matters is how the proportions move, '
      + 'not the total height.' });
}

/* Peers on the two axes a rating is argued on: what you pay, against what the
   business earns. The subject company is marked, because the comparison is the
   point and a chart that omits it makes the reader estimate. */
function eqPeerScatter(c){
  var K = CH_(); if(!K) return '';
  /* A bank is priced on its book, so a lender is plotted price-to-book
     against return on equity; everything else price-to-earnings against it.
     The subject is always on the chart, marked, and any peer that could not
     be placed is named under it (build 23). */
  var lender = c.industry && c.industry.family === 'lender';
  var yk = lender ? 'pb' : 'pe', yl = lender ? 'P/B, x' : 'P/E, x';
  var self = eqSelfPeer(c) || {};
  var pts = [], missing = [];
  if(self.roe != null && self[yk] != null)
    pts.push({ x:self.roe, y:self[yk], title:S(c.name) || S(c.symbol), emph:true });
  arr(c.peers).forEach(function(x){
    if(!x || !S(x.name)) return;
    var r = peerVal(x, 'roe'), v = peerVal(x, yk);
    if(r != null && v != null) pts.push({ x:r, y:v, title:S(x.name) });
    else missing.push(S(x.name));
  });
  if(pts.length < 2) return '';
  var xs = pts.map(function(p){ return p.x; }), ys = pts.map(function(p){ return p.y; });
  var pad = function(a){ var lo=Math.min.apply(null,a), hi=Math.max.apply(null,a);
    var g=(hi-lo)||1; return [Math.max(0, lo-g*0.25), hi+g*0.25]; };
  return K.scatter({ points: pts, xRange: pad(xs), yRange: pad(ys),
    xLabel:'Return on equity %', yLabel: yl,
    title: 'Peers — what you pay against what the business earns',
    source: 'Company filings and exchange data; ' + (S(c.name) || S(c.symbol)) + ' computed by the application',
    note: (S(c.name) || S(c.symbol)) + ' is the dark point. Up and to the left is expensive for the return earned; '
      + 'down and to the right is the opposite.'
      + (missing.length ? ' Not plotted, for want of ' + (lender ? 'a P/B' : 'a P/E') + ' or an ROE: '
        + missing.join(', ') + '.' : '') });
}

/* Return on capital, taken apart. Three numbers that multiply to ROE, and the
   spread over the hurdle rate, which is the one figure that says whether
   growth creates value or consumes it. */
function eqDupont(c){
  var d = arr(c.dupont);
  if(!d.length) return '';
  var rows = d.map(function(x){
    var sp = x.waccSpreadPct;
    /* A spread of exactly zero is how a model fills a field it cannot answer —
       ROIC is not a meaningful measure for a bank, whose "invested capital" is
       its deposits. Printing 0.0 and then asserting that growth adds value is
       a false statement about the business, which is worse than a gap. */
    var known = sp != null && Number(sp) !== 0;
    var spCell = !known ? '—'
      : '<span class="' + (sp >= 0 ? 'pos' : 'neg') + '">' + n(sp,1) + '</span>';
    return { cells:[ e(S(x.period)), ratioCell(x.netProfitMargin), ratioCell(x.assetTurnover),
      ratioCell(x.financialLeverage), ratioCell(x.roe), ratioCell(x.roic), spCell ]};
  });
  var last = d[d.length-1];
  var note = '';
  var lastSp = last && last.waccSpreadPct;
  if(lastSp != null && Number(lastSp) !== 0){
    note = lastSp >= 0
      ? '<p class="note">Return on invested capital sits ' + n(lastSp,1)
        + ' points above the cost of that capital, so growth adds value.</p>'
      : '<p class="note">Return on invested capital sits ' + n(Math.abs(lastSp),1)
        + ' points below the cost of that capital. Until that reverses, growth consumes value '
        + 'rather than creating it.</p>';
  } else if(last && (last.roic == null || Number(last.roic) === 0)){
    note = '<p class="note">Return on invested capital was not stated. For a lender it is not a '
      + 'meaningful measure — the capital a bank deploys is its depositors\' — so return on '
      + 'equity and return on assets carry the argument instead.</p>';
  }
  return tbl(['Period','Net margin %','Asset turnover','Leverage','ROE %','ROIC %','ROIC − WACC'],
    rows, { num:[1,2,3,4,5,6] }) + note;
}

/* Capital work in progress against gross block. A rising share means money is
   buried in assets that earn nothing yet; the turn is where free cash flow
   inflects. */
function eqCapitalCycle(c){
  var d = arr(c.capitalCycle);
  if(!d.length) return '';
  /* Capital work in progress is a manufacturer's measure. A bank returns zeros
     for it, and a table of zeros under a heading reads as a rendering fault
     rather than as a measure that does not apply. */
  var informative = d.some(function(x){
    return (x.cwip != null && Number(x.cwip) !== 0)
        || (x.cwipPctOfGrossBlock != null && Number(x.cwipPctOfGrossBlock) !== 0); });
  if(!informative) return '';
  return tbl(['Period','CWIP','Gross block','CWIP % of gross block','Reading'], d.map(function(x){
    return { cells:[ e(S(x.period)), eqNum(x.cwip), eqNum(x.grossBlock),
      eqNum(x.cwipPctOfGrossBlock), '<span class="mut">'+e(S(x.note))+'</span>' ]};
  }), { num:[1,2,3] });
}

/* How the discount rate was arrived at. A WACC stated without its buildup is a
   number the reader has to take on trust, and it is the single assumption the
   whole valuation is most sensitive to. */
function eqWacc(c){
  var w = c.valuation && c.valuation.waccBuildup;
  if(!w) return '';
  /* Build 23: every rate carries its % sign, as Tejas asked; beta is a
     multiple and says so. A column header saying "%" over bare numbers is not
     a percentage format, and the beta sat under it as if it were one. */
  var pct = function(v){ return v==null ? '—' : n(v*100,2) + '%'; };
  return tbl(['Component','Rate'], [
    { cells:['Risk-free rate', pct(w.riskFreeRate)] },
    { cells:['Equity risk premium', pct(w.equityRiskPremium)] },
    { cells:['Levered beta', w.leveredBeta==null?'—':n(w.leveredBeta,2) + 'x'] },
    { cells:['<b>Cost of equity</b>', '<b>'+pct(w.costOfEquity)+'</b>'] },
    { cells:['Pre-tax cost of debt', pct(w.pretaxCostOfDebt)] },
    { cells:['Tax rate', pct(w.taxRate)] },
    { cells:['<b>After-tax cost of debt</b>', '<b>'+pct(w.afterTaxCostOfDebt)+'</b>'] },
    { cells:['Weight — equity', pct(w.equityWeight)] },
    { cells:['Weight — debt', pct(w.debtWeight)] },
    { __cls:'tot', cells:['<b>WACC</b>', '<b>'+pct(w.wacc)+'</b>'] }
  ], { num:[1] })
  + (S(w.source) ? '<p class="note">Source: '+e(S(w.source))+'</p>' : '')
  /* The table above is what the research stated. This is what the arithmetic
     says about it — recomputed from the same inputs, because the one number a
     discounted valuation turns on was the only number in this report that
     nothing checked. */
  + (function(){
      var k = c.valuation && c.valuation.waccCheck;
      if(!k || !k.available) return '';
      var out = '';
      if(!k.ties){
        out += '<div class="note neg"><b>The buildup does not add up.</b> '
          + arr(k.notes).map(function(x){ return e(S(x)); }).join(' ')
          + ' Every figure discounted at this rate inherits the error.</div>';
      } else {
        out += '<div class="mut">Recomputed from the inputs above: cost of equity '
          + n(k.computedCostOfEquity*100,2) + '%, blended cost of capital '
          + n(k.computedWacc*100,2) + '%. Both tie to the stated figures.</div>';
      }
      if(k.usedNote) out += '<div class="note"><b>The rate actually used.</b> '
        + e(S(k.usedNote)) + '</div>';
      return out;
    })();
}

/* Sum of the parts. A conglomerate valued on one multiple is valued wrongly:
   the point of this table is that each business is worth what its own kind of
   business is worth. */
/* Build 37 — from the ICICI Securities reports Tejas set as the standard on
   26-11-2026 (PFC, Tata Steel, Vedanta Aluminium). They open on a rating with
   a target and its upside, a box of key facts, and a financial summary with
   the five-year past and two-year forward growth beside the years. */
var RATING_BANDS = [[15, 'Buy'], [-5, 'Hold'], [-15, 'Reduce'], [-Infinity, 'Sell']];
function eqTarget(c){
  var v = c.valuation || {}, px = Number(v.currentPrice);
  var src = arr(v.scenarios).length ? arr(v.scenarios) : ['bear', 'base', 'bull'].map(function(k){ return v[k]; });
  var cs = src.filter(function(x){ return x && x.fairValue != null && isFinite(Number(x.fairValue)) && Number(x.fairValue) > 0; });
  if(!cs.length || !(px > 0)) return null;
  var w = cs.reduce(function(a, x){ return a + (isFinite(Number(x.probability)) && Number(x.probability) > 0 ? Number(x.probability) : 0); }, 0);
  var tgt = w > 0 ? cs.reduce(function(a, x){ return a + Number(x.fairValue) * (Number(x.probability) > 0 ? Number(x.probability) : 0); }, 0) / w
    : cs.reduce(function(a, x){ return a + Number(x.fairValue); }, 0) / cs.length;
  var up = (tgt / px - 1) * 100;
  var band = RATING_BANDS.filter(function(b){ return up >= b[0]; })[0][1];
  return { price: px, target: tgt, upside: up, band: band, weighted: w > 0, cases: cs.length };
}
function eqCagr(a, b, yrs){ a = Number(a); b = Number(b); return a > 0 && b > 0 && yrs > 0 ? (Math.pow(b / a, 1 / yrs) - 1) * 100 : null; }
function eqInvestmentSummary(c, p){
  var out = '', t = eqTarget(c), ann = orderedAnn(c), last = ann[ann.length - 1] || {}, sn = c.snapshot || {}, op = c.operating || {};
  var R = rep$(p);
  if(t){
    out += '<div class="vb"><div class="h">Rating by the bands · ' + e(t.band) + '</div><div class="c"><div class="v">'
      + 'Target ₹' + n(t.target, 0) + ' · price ₹' + n(t.price, 2) + ' · <span class="' + (t.upside >= 0 ? 'pos' : 'neg') + '">'
      + (t.upside >= 0 ? '+' : '') + n(t.upside, 1) + '%</span></div>'
      + '<div class="mut" style="margin-top:1.5mm">The target is the ' + (t.weighted ? 'probability-weighted' : 'average') + ' fair value of the '
      + t.cases + ' valuation case' + (t.cases === 1 ? '' : 's') + ' below. Bands, on the upside to the target: Buy above 15%, Hold −5% to 15%, '
      + 'Reduce −15% to −5%, Sell below −15%. A research tool’s reading, not investment advice.</div></div></div>';
  }
  var mc = Number(sn.marketCap), debt = Number(last.totalDebt), cash = Number(last.cashAndEquivalents);
  var ev = isFinite(mc) && isFinite(debt) && isFinite(cash) && !c.lender ? mc + debt - cash : null;
  var facts = [
    ['Market capitalisation', money(sn.marketCap, R)],
    [c.lender ? 'Borrowings' : 'Total debt', isFinite(debt) ? money(debt, R) + ' <span class="mut">(' + e(S(last.period)) + ')</span>' : '—'],
    ['Cash and investments', isFinite(cash) ? money(cash, R) : '—'],
    ['Enterprise value', ev == null ? (c.lender ? '<span class="mut">not used for a lender</span>' : '—') : money(ev, R)],
    ['52-week high / low', sn.week52High == null ? '—' : '₹' + n(sn.week52High, 2) + ' / ₹' + n(sn.week52Low, 2)],
    ['Equity capital', last.shareCapital == null ? '—' : money(last.shareCapital, R)],
    ['Face value', op.faceValue == null ? '<span class="mut">not stated</span>' : '₹' + n(op.faceValue, 2)]
  ];
  out += tbl(['Key facts', ''], facts.map(function(f){ return { cells: f }; }), { kv: true, widths: ['45%', '55%'] });
  /* The financial summary: five reported years, two forward, and the growth
     over each. Forward years from consensus where it was given, else from the
     application's own driver model. */
  var past = ann.slice(-5);
  if(past.length >= 2){
    var cn = c.consensus || {}, mdl = c.model && c.model.model, fwd = [];
    var py = (function(){ var m = /(\d{2,4})/.exec(S(last.period)); var y = m ? parseInt(m[1], 10) : null; return y == null ? null : (y < 100 ? y : y % 100); })();
    var fyl = function(k){ return py == null ? 'Year +' + k : 'FY' + (py + k) + 'E'; };
    if(cn.revenue && isFinite(Number(cn.revenue.y1))){
      [1, 2].forEach(function(k){ var key = 'y' + k; fwd.push({ period: fyl(k), revenue: cn.revenue && cn.revenue[key], ebitda: cn.ebitda && cn.ebitda[key],
        netProfit: null, eps: cn.eps && cn.eps[key], src: 'consensus' }); });
    } else if(mdl && mdl.available && arr(mdl.years).length >= 2 && !c.lender){
      mdl.years.slice(0, 2).forEach(function(y, k){ fwd.push({ period: fyl(k + 1), revenue: y.revenue, ebitda: y.ebitda, netProfit: y.pat, eps: y.epsDiluted, src: 'the driver model' }); });
    }
    var cols = past.map(function(r){ return { period: S(r.period), revenue: r.revenue, ebitda: r.ebitda, netProfit: r.netProfit,
      eps: r.epsDiluted != null ? r.epsDiluted : r.epsBasic, roe: Number(r.netProfit) && Number(r.shareholdersEquity) ? r.netProfit / r.shareholdersEquity * 100 : null }; }).concat(fwd);
    var nP = past.length, px = t ? t.price : Number((c.valuation || {}).currentPrice);
    var line = function(lab, get, dp, unit, cagr){
      var vals = cols.map(get);
      if(!vals.some(function(v){ return v != null && isFinite(Number(v)); })) return null;
      var c5 = cagr ? eqCagr(get(cols[0]), get(cols[nP - 1]), nP - 1) : null;
      var c2 = cagr && fwd.length ? eqCagr(get(cols[nP - 1]), get(cols[cols.length - 1]), fwd.length) : null;
      return { cells: ['<b>' + lab + '</b>'].concat(vals.map(function(v){ return v == null || !isFinite(Number(v)) ? '—' : n(v, dp) + (unit || ''); }))
        .concat([c5 == null ? '—' : n(c5, 1) + '%', c2 == null ? '—' : n(c2, 1) + '%']) };
    };
    var rows = [
      line(c.lender ? 'Total income' : 'Net sales', function(x){ return x.revenue; }, 0, '', true),
      c.lender ? null : line('EBITDA', function(x){ return x.ebitda; }, 0, '', true),
      c.lender ? null : line('EBITDA margin', function(x){ return Number(x.revenue) > 0 && x.ebitda != null ? x.ebitda / x.revenue * 100 : null; }, 1, '%', false),
      line('Net profit', function(x){ return x.netProfit; }, 0, '', true),
      line('EPS (₹)', function(x){ return x.eps; }, 2, '', true),
      px > 0 ? line('P/E at today’s price', function(x){ return Number(x.eps) > 0 ? px / x.eps : null; }, 1, 'x', false) : null,
      line('Return on equity', function(x){ return x.roe; }, 1, '%', false)
    ].filter(Boolean);
    out += '<h5 style="margin-top:3mm">Key financial summary</h5>'
      + tbl(['₹ Crs'].concat(cols.map(function(x){ return e(x.period); })).concat([(nP - 1) + '-year past growth', fwd.length ? fwd.length + '-year forward growth' : 'Forward growth']),
          rows, { num: cols.map(function(_, i){ return i + 1; }).concat([cols.length + 1, cols.length + 2]), headWrap: true })
      + '<p class="mut">Growth is compounded a year. ' + (fwd.length ? 'Forward years from ' + e(fwd[0].src) + '.' : 'No forward estimates were supplied.') + '</p>';
  }
  return out;
}
function eqOperating(c, p){
  var op = c.operating || {}, out = '', K = CH_();
  var rows = function(v){ return arr(v).filter(function(x){ return x && typeof x === 'object'; }); };
  var cap = rows(op.capacity);
  if(cap.length) out += '<h5>Capacity and the expansion pipeline</h5>' + tbl(['Asset', 'Capacity', 'Utilisation', 'Status', 'Capex'],
    cap.map(function(x){ return { cells: [e(S(x.asset)) + (x.location ? '<br><span class="mut">' + e(S(x.location)) + '</span>' : ''),
      x.capacity == null ? '—' : n(x.capacity, 2) + ' ' + e(S(x.unit)), x.utilisationPct == null ? '—' : n(x.utilisationPct, 0) + '%',
      e(S(x.status) || '—') + (x.commissioning ? '<br><span class="mut">' + e(S(x.commissioning)) + '</span>' : ''),
      x.capexCr == null ? '—' : '₹' + n(x.capexCr, 0) + ' Crs'] }; }), { num: [2, 4], widths: ['32%', '18%', '14%', '20%', '16%'] });
  var ue = rows(op.unitEconomics);
  if(ue.length) out += '<h5>Unit economics</h5>' + tbl(['Measure', 'Now', 'A year ago', 'Change', 'Guided'],
    ue.map(function(x){ var ch = Number(x.yearAgo) ? (x.value / x.yearAgo - 1) * 100 : null;
      return { cells: [e(S(x.metric)) + (x.unit ? ' <span class="mut">(' + e(S(x.unit)) + ')</span>' : '') + (x.period ? '<br><span class="mut">' + e(S(x.period)) + '</span>' : ''),
        x.value == null ? '—' : n(x.value, 0), x.yearAgo == null ? '—' : n(x.yearAgo, 0), ch == null ? '—' : eqSignedPct(ch),
        x.guidance == null ? '—' : n(x.guidance, 0) + (x.guidancePeriod ? ' <span class="mut">' + e(S(x.guidancePeriod)) + '</span>' : '')] }; }),
    { num: [1, 2, 3], widths: ['36%', '14%', '14%', '14%', '22%'] });
  var ka = op.keyAssumption;
  if(ka && S(ka.driver)){
    out += '<h5>What the earnings turn on</h5><p><b>' + e(S(ka.driver)) + '</b>' + (ka.assumed != null ? ': assumed at ' + n(ka.assumed, 0) + ' ' + e(S(ka.unit)) : '')
      + (ka.current != null ? ', against ' + n(ka.current, 0) + ' now' : '') + '.</p>';
    var sv = rows(ka.sensitivity);
    if(sv.length) out += tbl(['If it moves', 'EBITDA', 'EPS'], sv.map(function(x){ return { cells: [e(S(x.change)), x.ebitdaChangePct == null ? '—' : eqSignedPct(x.ebitdaChangePct), x.epsChangePct == null ? '—' : eqSignedPct(x.epsChangePct)] }; }),
      { num: [1, 2], widths: ['40%', '30%', '30%'] });
  }
  var mx = rows(op.mix).filter(function(x){ return S(x.period) && rows(x.lines).length; });
  if(mx.length >= 2 && K){
    var ord = mx.slice().sort(function(a, b){ return S(a.period) < S(b.period) ? -1 : 1; });
    var names = []; ord.forEach(function(x){ rows(x.lines).forEach(function(g){ if(names.indexOf(S(g.name)) < 0) names.push(S(g.name)); }); });
    out += K.columns({ title: (S(c.name) || S(c.symbol)) + ': business mix by year', source: 'Company filings, via the research', unit: '% of ' + (S(ord[0].basis) || 'revenue'),
      stacked: true, categories: ord.map(function(x){ return S(x.period); }), vFmt: function(t){ return n(t, 0); }, yFmt: function(t){ return n(t, 0); },
      series: names.slice(0, 7).map(function(nm){ return { name: nm, values: ord.map(function(x){ var g = rows(x.lines).filter(function(y){ return S(y.name) === nm; })[0]; return g ? g.sharePct : null; }) }; }) });
  }
  var er = rows(op.estimateRevisions).filter(function(x){ return S(x.item); });
  if(er.length) out += '<h5>Estimate revisions</h5>' + tbl(['Estimate', 'Now', 'Earlier', 'Revision'], er.map(function(x){
      var ch = Number(x.earlier) ? (x.now / x.earlier - 1) * 100 : null;
      return { cells: [e(S(x.item)) + (x.source ? '<br><span class="mut">' + e(S(x.source)) + '</span>' : ''), x.now == null ? '—' : n(x.now, 1),
        x.earlier == null ? '—' : n(x.earlier, 1) + (x.earlierAsOf ? ' <span class="mut">' + e(S(x.earlierAsOf)) + '</span>' : ''), ch == null ? '—' : eqSignedPct(ch)] }; }),
    { num: [1, 2, 3], widths: ['40%', '18%', '24%', '18%'] });
  var rm = rows(op.rawMaterials).filter(function(x){ return S(x.input); });
  if(rm.length) out += '<h5>Raw-material security</h5>' + tbl(['Input', 'Captive', 'The rest bought', 'Detail'], rm.map(function(x){
      return { cells: [e(S(x.input)), x.captivePct == null ? '—' : n(x.captivePct, 0) + '%', e(S(x.supply) || '—'), e(S(x.detail) || '')] }; }),
    { num: [1], widths: ['22%', '12%', '24%', '42%'] });
  var dl = op.deleveraging;
  if(dl && (dl.netDebtEbitdaNow != null || dl.netDebtEbitdaY2 != null)) out += '<h5>The debt path</h5>' + tbl(['', ''], [
      { cells: ['Net debt to EBITDA, now', dl.netDebtEbitdaNow == null ? '—' : n(dl.netDebtEbitdaNow, 1) + 'x'] },
      { cells: ['Net debt to EBITDA, ' + e(S(dl.y2Label) || 'in two years'), dl.netDebtEbitdaY2 == null ? '—' : n(dl.netDebtEbitdaY2, 1) + 'x'] },
      { cells: ['Cash from operations, next year', dl.cfoNextYear == null ? '—' : money(dl.cfoNextYear, rep$(p))] },
      { cells: ['Dividend payout', dl.dividendPayoutPct == null ? '—' : n(dl.dividendPayoutPct, 0) + '%'] }
    ], { kv: true, widths: ['55%', '45%'] });
  var aq = rows(op.assetQualityTrend).filter(function(x){ return S(x.period); });
  if(aq.length){
    var aqo = aq.slice().sort(function(a, b){ return S(a.period) < S(b.period) ? -1 : 1; });
    var peak = aqo.reduce(function(m, x){ return Number(x.gnpa) > Number(m.gnpa || -1) ? x : m; }, {});
    out += '<h5>Asset quality from its peak</h5>' + tbl(['Period', 'Gross NPA', 'Net NPA', 'Provision cover', 'Government-backed'], aqo.map(function(x){
        return { cells: [e(S(x.period)) + (x === peak ? ' <span class="mut">peak</span>' : ''), x.gnpa == null ? '—' : n(x.gnpa, 2) + '%', x.nnpa == null ? '—' : n(x.nnpa, 2) + '%',
          x.pcr == null ? '—' : n(x.pcr, 0) + '%', x.governmentBackedPct == null ? '—' : n(x.governmentBackedPct, 0) + '%'] }; }),
      { num: [1, 2, 3, 4], widths: ['24%', '19%', '19%', '19%', '19%'] });
  }
  var ca = arr(op.corporateActions);
  if(Array.isArray(op.corporateActions)) out += '<h5>Corporate actions</h5>' + (ca.length ? tbl(['Action', 'Status', 'Effect'], rows(ca).map(function(x){
      return { cells: ['<b>' + e(S(x.action)) + '</b>' + (x.detail ? '<br>' + e(S(x.detail)) : ''), e(S(x.status) || '—') + (x.expected ? '<br><span class="mut">expected ' + e(S(x.expected)) + '</span>' : ''), e(S(x.effect) || '')] }; }),
      { widths: ['46%', '24%', '30%'] }) : '<p class="mut">None announced or pending, as the research found.</p>');
  var re = op.recentEvent;
  if(re && (arr(re.highlights).length || S(re.nextQuarterGuidance))) out += '<h5>The latest quarter' + (re.period ? ', ' + e(S(re.period)) : '') + '</h5>'
    + eqList(arr(re.highlights).map(S).filter(Boolean))
    + (S(re.nextQuarterGuidance) ? '<p><b>Guided for the next quarter.</b> ' + e(S(re.nextQuarterGuidance)) + '</p>' : '');
  var pl = rows(op.policyLinks).filter(function(x){ return S(x.item); });
  if(pl.length) out += '<h5>Policy that touches the company</h5>' + tbl(['Item', 'Effect', 'Detail'], pl.map(function(x){
      var h = /help/i.test(S(x.effect)), hu = /hurt/i.test(S(x.effect));
      return { cells: [e(S(x.item)), h ? '<span class="pos">helps</span>' : hu ? '<span class="neg">hurts</span>' : e(S(x.effect) || '—'), e(S(x.detail)) + (x.quantified ? '<br><span class="mut">' + e(S(x.quantified)) + '</span>' : '')] }; }),
    { widths: ['30%', '14%', '56%'] });
  return out;
}

function eqSotp(c){
  var d = arr(c.valuation && c.valuation.sotp);
  if(!d.length) return '';
  var totalEv = 0, totalPs = 0, anyEv = false, anyPs = false;
  d.forEach(function(x){
    if(x.enterpriseValue != null){ totalEv += Number(x.enterpriseValue)||0; anyEv = true; }
    if(x.perShare != null){ totalPs += Number(x.perShare)||0; anyPs = true; }
  });
  var rows = d.map(function(x){
    return { cells:[ '<b>'+e(S(x.name))+'</b>', e(S(x.metric)), eqNum(x.metricValue),
      x.multiple==null?'—':n(x.multiple,1)+'x', eqNum(x.enterpriseValue),
      x.stakePct==null?'—':n(x.stakePct,0)+'%',
      x.holdingDiscountPct==null?'—':n(x.holdingDiscountPct,0)+'%', eqNum(x.perShare) ]};
  });
  if(anyEv || anyPs){
    rows.push({ __cls:'tot', cells:['<b>Total</b>','','','',
      anyEv?'<b>'+n(totalEv,0)+'</b>':'—','','', anyPs?'<b>'+n(totalPs,0)+'</b>':'—'] });
  }
  return tbl(['Business','Metric','Value','Multiple','Enterprise value','Stake','Holding discount','Per share'],
    rows, { num:[2,3,4,6,7], headWrap:true });
}

/* What the current price already assumes. Read backwards out of the market
   capitalisation: if the market is paying for this much growth, the question
   is no longer whether the company grows, but whether it grows by more. */
function eqImplied(c){
  var x = c.valuation && c.valuation.impliedExpectations;
  if(!x) return '';
  var pct = function(v){ return v==null ? '—' : n(v*100,1); };
  return tbl(['','Baked into the price'], [
    { cells:['Revenue growth, compounded', pct(x.impliedRevenueCagr)+'%'] },
    { cells:['Operating margin', pct(x.impliedEbitMargin)+'%'] },
    { cells:['Over', x.impliedYears==null?'—':n(x.impliedYears,0)+' years'] }
  ])
  + (S(x.reading) ? '<p class="note">'+e(S(x.reading))+'</p>' : '');
}

/* Where the revenue actually comes from, year by year. A shifting mix is the
   thesis in most conglomerates, and a single-year pie cannot show a shift. */
function eqHistoricalSectors(c){
  var d = arr(c.historicalSectors);
  if(!d.length) return '';
  var names = [];
  d.forEach(function(p0){ arr(p0.lines).forEach(function(l){
    if(names.indexOf(S(l.name)) < 0) names.push(S(l.name)); }); });
  if(!names.length) return '';
  var rows = names.map(function(nm){
    var cells = ['<b>'+e(nm)+'</b>'];
    d.forEach(function(p0){
      var hit = arr(p0.lines).filter(function(l){ return S(l.name)===nm; })[0];
      cells.push(hit ? eqNum(hit.revenue) : '—');
    });
    return { cells:cells };
  });
  return tbl(['Operating line'].concat(d.map(function(p0){ return S(p0.period); })),
    rows, { num: d.map(function(_,i){ return i+1; }) });
}

/* Pay, and what it is tied to. A variable component tied to ROIC or total
   shareholder return aligns management with the reader; one tied to revenue
   rewards growth whatever it costs. */
function eqCompensation(c){
  var k = c.compensation;
  if(!k) return '';
  return tbl(['','Reading'], [
    { cells:['Period', e(S(k.period))] },
    { cells:['Fixed', k.fixedPct==null?'—':n(k.fixedPct,0)+'%'] },
    { cells:['Variable', k.variablePct==null?'—':n(k.variablePct,0)+'%'] },
    { cells:['Variable pay tied to', e(S(k.tiedTo))] },
    { cells:['CEO pay to median employee', k.ceoPayToMedian?n(k.ceoPayToMedian,0)+'x':'—'] }
  ])
  + (S(k.source) ? '<p class="note">Source: '+e(S(k.source))+'</p>' : '');
}

function eqEsg(c, lang){
  var g=c.esg;
  if(!g) return '';
  return tbl(['','Reading'], [
    { cells:['Environment', e(S(g.environment))] },
    { cells:['Social', e(S(g.social))] },
    { cells:['Governance', e(S(g.governance))] },
    { cells:['Against peers', e(S(g.versusPeers))] },
    /* "not scored" on its own invites the question this line now answers. */
    { cells:['Score', g.score==null
        ? '<span class="mut">not scored' + (S(g.scoreBasis) ? ' — ' + e(S(g.scoreBasis)) : '') + '</span>'
        : n(g.score,0)] }
  ]);
}


/* Which companies get a full write-up. The kill switch decides whether a
   company may be *recommended*, not whether it may be *discussed*. When every
   candidate is barred — which is the normal outcome of an honest first run,
   because the register work is the last thing done — the leading companies are
   still covered in full, each carrying the reason it cannot be recommended.
   The alternative is a report that ranks twelve banks and then analyses none. */
/* The three the screen nominated, and whether their research has come back.
 *
 * Tejas: "Point 21, Can we add full financial information for 7/8 years ... of
 * Top 3 or Nominated Top 3. Example here Nominated SBI, Indian Bank and
 * Maharashtra Bank." The sector report he was reading carried a full section
 * on Punjab National Bank and never named the three it had nominated, because
 * the section is driven by which companies have come back from a full research
 * run and only PNB had. That is defensible — the statements exist for PNB and
 * not for the others — but printing one without saying who the three are reads
 * as the report having chosen PNB.
 *
 * So the nominated three are named first, each with whether its research and
 * therefore its statements are in this document yet. A reader then knows what
 * is here, what is missing, and what to run next. */
function eqNominatedRoll(rep, covered){
  var sc = rep && rep.screen;
  var nom = arr(sc && (sc.nominated || sc.chosen || sc.top3));
  if(!nom.length) nom = arr(rep && rep.top3);
  if(!nom.length) return '';
  var have = {};
  arr(covered).forEach(function(c){
    have[String(S(c.symbol) || S(c.name)).toUpperCase()] = c;
  });
  var rows = nom.map(function(x, i){
    var key = String(S(x.symbol) || S(x.name)).toUpperCase();
    var c = have[key];
    var stmts = c && arr(c.financials && c.financials.annual).length;
    return { cells:[ String(i+1),
      '<b>' + e(S(x.name) || S(x.symbol)) + '</b>',
      '<span class="en">' + e(S(x.symbol)) + '</span>',
      x.score != null ? n(x.score,1) : '&mdash;',
      c ? '<span class="pos">researched in full</span>'
        : '<span class="neg">not yet researched</span>',
      stmts ? countOf(stmts, 'audited year', 'audited years') + ' below'
        : '<span class="mut">pending that run</span>' ]};
  });
  var missing = nom.filter(function(x){
    return !have[String(S(x.symbol) || S(x.name)).toUpperCase()]; });
  return '<h4>The three the screen nominated</h4>'
    + tbl(['#','Company','Symbol','Screen score','Full research','Statements'],
        rows, { num:[0,3], chunk:false, headWrap:true })
    + (missing.length
        ? gapNote('The full statements below cover only the '
            + countOf(nom.length - missing.length, 'company', 'companies')
            + ' whose research has come back. '
            + e(missing.map(function(x){ return S(x.name) || S(x.symbol); }).join(', '))
            + ' ' + plural(missing.length, 'has', 'have')
            + ' been nominated but not yet researched, so '
            + plural(missing.length, 'its', 'their')
            + ' profit and loss account, balance sheet and cash flow statement are not in '
            + 'this document. Run the company research for '
            + plural(missing.length, 'it', 'each of them')
            + ' and re-import: the statements appear here automatically.',
            'Statements pending for the rest.')
        : '');
}
function eqCovered(rep){
  var t = arr(rep.top3);
  if(t.length) return { list: t, allBarred: false };
  var scored = arr(rep.full).filter(function(c){
    return c.overall && c.overall.score != null && c.overall.sufficient !== false;
  });
  if(!scored.length) scored = arr(rep.full).filter(function(c){
    return c.overall && c.overall.score != null;
  });
  return { list: scored.slice(0, 3), allBarred: true };
}
/* An empty Top 3 already said so. What it did not say was what would fix it.

   The screen refusing to nominate anything is the kill switch working, not the
   report failing — a high score on thin research is exactly what this process
   exists to refuse. But "the reason is stated against each" left a reader to
   collect three separate exclusion lists and work out what they had in common.
   On a real sub-sector run all three banks were barred for the same thing, and
   that one sentence is the whole remedy.

   So the reasons are aggregated, counted, and put where the Top 3 would have
   been. The bar is not lowered; it is made legible. */
function eqBarredBanner(cov, rep){
  if(!cov.allBarred || !cov.list.length) return '';
  var all = arr(rep && rep.full).length ? arr(rep.full) : cov.list;
  var groups = {};
  all.forEach(function(c){
    arr(c.exclusionReasons).forEach(function(r){
      /* Group by the shape of the reason, so "11 registers" and "9 registers"
         count as one finding rather than two. */
      var key = S(r).replace(/\d+/g, '#').slice(0, 90);
      (groups[key] = groups[key] || { text: S(r), n: 0 }).n++;
    });
  });
  var reasons = Object.keys(groups).map(function(k){ return groups[k]; })
    .sort(function(a, b){ return b.n - a.n; });

  return '<div class="note warn"><b>No company cleared the kill switch, so there is no Top 3.</b> '
    + 'The ' + cov.list.length + ' highest-ranked companies are covered in full below, because the '
    + 'research exists and is worth reading — but none may be recommended on this run.</div>'
    + (reasons.length
        ? '<div class="note"><b>What would have to change.</b>'
          + reasons.map(function(r){
              return '<div style="margin-top:1mm">' + e(r.text) + ' <span class="mut">(applies to ' + r.n + ' of ' + all.length
                + ' compan' + (all.length === 1 ? 'y' : 'ies') + ')</span></div>';
            }).join('')
          + '</div>'
        : '');
}

function buildExec(p, lang){
  lang = lang || 'en';
  var rep = eqRep(p), run = rep.run || {}, out = '';
  var leadIn = eqCover(p, lang, 'Executive Summary', 21);

  if(window.EQCharts) window.EQCharts.resetFigures();
  var focusE = focusPage(p, null);
  if(focusE) out += sec('00', 'Focus charts') + focusE;

  out += sec('01', 'The run')
    + '<div class="lead"><p>' + e(eqTitle(p)) + ' over a horizon of ' + e(S(run.horizon))
      + '. ' + countOf(rep.counts ? rep.counts.universe : 0, 'company', 'companies') + ' analysed, '
      + (rep.counts ? rep.counts.top3Eligible : 0) + ' cleared the kill switch.</p></div>'
    + (S(run.researchNotes) ? '<div class="note">' + e(notesText(run.researchNotes)) + '</div>' : '')
    + eqFunnel(p, lang);

  /* The macro and policy frame, compressed. The sector report carries it in
     full; this document exists to be read in one sitting. */
  out += sec('02', 'The backdrop') + eqMacro(p, lang);
  var polE = arr(rep.policy);
  if(polE.length){
    out += tbl(['Scheme','Ministry','How it reaches the sector'], polE.map(function(x){
      return { cells:[ '<b>'+e(S(x.name))+'</b>', e(S(x.ministry)),
        '<span class="mut">'+e(S(x.reachesSector))+'</span>' ]}; }));
  }
  if(arr(rep.programs).length){
    out += tbl(['Programme','Scale','Listed beneficiaries'], arr(rep.programs).map(function(x){
      return { cells:[ '<b>'+e(S(x.name))+'</b>',
        x.scale==null?'&mdash;':amountIn(x.scale,x.unit,0),
        e(arr(x.beneficiaries).map(function(b){ return S(b.symbol)||S(b.name); }).join(', ')) ]};
    }), { num:[1] });
  }

  out += sec('03', 'Research lenses') + eqLenses(p, lang);

  out += sec('04', 'Ranking') + eqForeignBanner(rep) + figTop3(rep) + eqRankTable(p, rep.top10, lang);

  /* The leading companies at summary depth. If none cleared the kill switch the
     highest-ranked are still summarised, each carrying its bar. */
  var covE = eqCovered(rep);
  if(covE.allBarred) out += eqBarredBanner(covE);
  covE.list.forEach(function(c, i){
    var no = String(5 + i);
    out += sec(no, (S(c.name) || S(c.symbol)) + ' — '
      + (c.overall && c.overall.score != null ? c.overall.score.toFixed(1) : '—') + '/100');
    if(arr(c.theses).length){
      out += '<div class="lead">' + arr(c.theses).map(function(t,j){
        return '<p style="margin-bottom:1.6mm"><b>' + (j+1) + '.</b> ' + e(S(t.claim)) + '</p>'; }).join('')
        + '</div>';
    } else if(arr(c.thesis).length){
      out += '<div class="lead">'
        + arr(c.thesis).map(function(t){ return '<p style="margin-bottom:1.6mm">' + e(S(t)) + '</p>'; }).join('')
        + '</div>';
    } else if(S(c.business)) out += '<div class="lead"><p>' + e(S(c.business)) + '</p></div>';
    if(arr(c.mispricing).length){
      out += tbl(['What the bear says','Our answer'], arr(c.mispricing).map(function(m){
        return { cells:[ e(S(m.concern)), e(S(m.answer)) ]}; }));
    }
    out += figFootball(c) + eqScenarios(c, lang);
    out += eqVariant(c, lang);
    if(arr(c.risks).length) out += '<div style="height:2mm"></div>'
      + tbl(['Risk','Severity','Impact'], arr(c.risks).map(function(r){
          return { cells:[e(S(r.risk)),
            '<span class="' + (r.severity==='severe'?'neg':'') + '">' + e(S(r.severity)) + '</span>',
            r.impactPct == null ? '<span class="mut">not quantified</span>' : eqSignedPct(r.impactPct)] };
        }), { num:[2] });
    if(arr(c.thesisBreakers).length)
      out += '<div class="mut" style="margin-top:2mm"><b>Thesis breakers.</b></div>' + eqList(c.thesisBreakers);
  });

  var excl = arr(rep.excludedFromTop3);
  if(excl.length){
    out += sec(String(5 + covE.list.length), 'Barred from the Top 3')
      + tbl(['Company','Score','Why'], excl.map(function(c){
          return { cells:['<span class="en">' + e(S(c.name) || S(c.symbol)) + '</span>',
            eqNum(c.overall && c.overall.score),
            e(arr(c.exclusionReasons).join(' '))] };
        }), { num:[1] })
      + '<div class="mut" style="margin-top:1.5mm">A high score does not override a severe finding, '
      + 'and neither does it override work that was never done.</div>';
  }

  var warn = arr(p && p.warnings).map(humanWarn);
  if(warn.length){
    out += sec(String(6 + covE.list.length), 'Gaps in this research')
      + '<div class="mut" style="margin-bottom:1.2mm">These are printed rather than hidden. A gap you can see is a gap you can close.</div>'
      + eqList(warn);
  }

  var built = blocksFromBody(out);
  return packDoc(p, lang, {
    B: built.B, TITLES: built.TITLES, leadIn: leadIn,
    runHead: 'Executive Summary', docName: 'Executive Summary',
    shellTitle: eqTitle(p) + ' — Executive Summary',
    seedPages: 16
  });
}

/* SWOT: use the payload's own block if present, otherwise derive it. */

/* Some arrays carry prose that must be translated but has no natural label to
   look up — price levels are the clearest case. The Gujarati block may supply a
   parallel array; overlay it positionally and fall back per field. */
function levelsOf(p, lang, d){
  var base = arr(d.levels);
  return base;
  var g = (p.gu && p.gu.decision && Array.isArray(p.gu.decision.levels)) ? p.gu.decision.levels : [];
  return base.map(function(x, i){
    var o = g[i] || {};
    return { action: o.action || x.action, price: x.price, rationale: o.rationale || x.rationale };
  });
}
/* Full four-quadrant SWOT for the two long reports. Strengths and weaknesses
   keep their rich title/evidence pairs; opportunities and threats use
   decision.swot when the model supplied it and otherwise fall back to
   catalysts and failure modes, which carry the same meaning. */
function swotRich(p, lang, cap){
  cap = cap || 4;
  var d = p.decision||{}, sw = d.swot||{};
  var gsw = ((p.gu||{}).decision||{}).swot||{};
  function pair(enList, keyA, keyB, path){
    var g = arr(pick(p, lang, path, arr(enList)));
    return arr(enList).slice(0, cap).map(function(en, i){
      var x = g[i] || {};
      return { t: safeTr(S(en[keyA]), S(x[keyA])||S(tr(p,lang,en[keyA]))),
               e: safeTr(S(en[keyB]), S(x[keyB])||S(tr(p,lang,en[keyB]))) };
    });
  }
  function plain(en, gu){
    var src = arr(en);
    if(!src.length) return null;
    var g = [];
    return src.slice(0, cap).map(function(s, i){
      var t = S(s);
      return { t: t, e: '' };
    });
  }
  return {
    s: pair(arr(d.strengths),  'title', 'evidence', 'decision.strengths'),
    w: pair(arr(d.weaknesses), 'title', 'evidence', 'decision.weaknesses'),
    o: plain(sw.opportunities, gsw.opportunities)
       || pair(arr(d.catalysts), 'catalyst', 'mechanism', 'decision.catalysts'),
    t: plain(sw.threats, gsw.threats)
       || pair(arr(d.failure_modes), 'scenario', 'warning_sign', 'decision.failure_modes')
  };
}
function swotGrid(p, lang, cap){
  var q = swotRich(p, lang, cap);
  function panel(title, items, col){
    return '<div><div class="eyebrow" style="color:'+col+'">'+e(title)+'</div>'
      + '<ul class="blist" style="margin-top:1mm">'
      + arr(items).map(function(x){
          return '<li>'+(x.t?'<b>'+e(x.t)+'</b>':'')+(x.t&&x.e?' — ':'')+(x.e?e(x.e):'')+'</li>';
        }).join('')
      + '</ul></div>';
  }
  return '<div class="grid2 swotg">'
    + panel(L(lang,'strengths'),     q.s, 'var(--s5-5)')
    + panel(L(lang,'weaknesses'),    q.w, 'var(--s5-1)')
    + panel(L(lang,'opportunities'), q.o, 'var(--s5-4)')
    + panel(L(lang,'threats'),       q.t, 'var(--s5-2)')
    + '</div>';
}
function swotOf(p, lang){
  var d = p.decision||{}, sw = d.swot||{};
  var gsw = (p.gu||{}).decision ? ((p.gu.decision||{}).swot||{}) : {};
  function take(list, keyA, keyB){
    return arr(list).slice(0,3).map(function(x){ return S(x[keyA]) || S(x[keyB]) || S(x); });
  }
  var g = {};
  return {
    s: arr(g.strengths).length ? arr(g.strengths).slice(0,3)
       : (arr(sw.strengths).length ? arr(sw.strengths).slice(0,3)
          : take(pick(p,lang,'decision.strengths', arr(d.strengths)),'title','flag')),
    w: arr(g.weaknesses).length ? arr(g.weaknesses).slice(0,3)
       : (arr(sw.weaknesses).length ? arr(sw.weaknesses).slice(0,3)
          : take(pick(p,lang,'decision.weaknesses', arr(d.weaknesses)),'title','flag')),
    o: arr(g.opportunities).length ? arr(g.opportunities).slice(0,3)
       : (arr(sw.opportunities).length ? arr(sw.opportunities).slice(0,3)
          : take(arr(d.catalysts),'catalyst','mechanism')),
    t: arr(g.threats).length ? arr(g.threats).slice(0,3)
       : (arr(sw.threats).length ? arr(sw.threats).slice(0,3)
          : take(arr(d.failure_modes),'scenario','warning_sign'))
  };
}

/* ========================= VISUAL SUMMARY =========================
   Type is deliberately large: messaging apps downscale images hard, so
   a 15px caption becomes unreadable after WhatsApp recompresses it. */
var VCSS = `
/* The glance block borrows the report's snapshot parts, and those are sized in
   millimetres for A4 at 8.5pt. This page is 1240px wide at 19px, roughly twice
   the scale, so every borrowed piece is restated here in px. Without this the
   dates and the lot table come out as a footnote beside tiles twice their
   size. */
/* The banner is navy; dark ink at 72% on it was all but invisible in print.
   The line is white, held back from the heading beside it by weight rather
   than by opacity. */
/* ---- the Investment Summary's type scale ----
   The other three documents inherit one scale from the shared stylesheet. This
   page is drawn at roughly twice their scale, so every role was restated here
   by hand — and the sizes drifted: a box label was 14px in the tiles, 13px in
   the date rail and 13px in the lot table, and a section heading was 17px in
   English and 19px in Gujarati. Four sizes, one job. They are named once here
   and referenced everywhere, so the same kind of thing is the same size across
   the whole document, and the Gujarati edition differs by one deliberate step
   rather than by an accident per rule. */
.vpage{ --vt-sec:17px;   /* section heading, and the verdict banner's own */
        --vt-key:14px;   /* the small caps label above or beside a figure */
        --vt-val:17px;   /* body text and every figure in a table          */
        --vt-sub:15px;   /* the muted line under a figure                  */
        --vt-lead:19px; /* the two lead paragraphs, and nothing else      */
        --vt-big:24px; } /* the four headline tiles                        */
body.gu .vpage{ --vt-key:15px; }

.vherofv{ float:right; font-size:var(--vt-sub); font-weight:700; letter-spacing:.02em;
          text-transform:none; color:#FFFFFF; opacity:.92; }
.vcat{ margin-top:14px; border:1px solid #E1E8F2; border-radius:8px;
       padding:12px 16px 10px; background:#FAFCFF; }
.vcat .k{ font-size:var(--vt-key); font-weight:800; letter-spacing:.1em; text-transform:uppercase;
          color:#6B7480; }
body.gu .vcat .k{ letter-spacing:.02em; }
/* One catalyst per line: what happens, how it works, how much it matters. The
   grid keeps the three columns aligned down the block rather than letting a
   long mechanism push the pill out of line. */
.vcat .rows{ margin-top:8px; }
.vcat .r{ display:grid; grid-template-columns:230px 1fr 92px; gap:12px;
          align-items:baseline; padding:5px 0; border-top:1px solid #EDF1F7; }
.vcat .rows .r:first-child{ border-top:0; padding-top:2px; }
.vcat .r b{ font-size:var(--vt-val); color:#12161C; }
.vcat .r span{ font-size:var(--vt-val); color:#4A5462; line-height:1.45; }
/* The severity pill is the reports' own pill, restated at this page's scale —
   the shared rule is pt-sized for A4 and comes out as a speck here. */
.vcat .r i{ font-style:normal; font-size:12px; padding:4px 9px; justify-self:end; }
body.gu .vcat .r{ grid-template-columns:218px 1fr 104px; }
.vcat .dates{ display:flex; align-items:center; flex-wrap:wrap; gap:18px;
              margin-top:9px; padding-top:8px; border-top:1px solid #E1E8F2; }
.vcat .c{ display:flex; align-items:baseline; gap:7px; }
.vcat .c i{ font-style:normal; font-size:var(--vt-key); color:#6B7480; }
.vcat .c b{ font-size:var(--vt-val); color:#12161C; }
.vglance{ display:grid; grid-template-columns:1fr 1fr; gap:26px; margin-top:11px;
          align-items:stretch; }
.vglance .ssub{ font-size:var(--vt-key); letter-spacing:.1em; margin:0 0 8px; }
body.gu .vglance .ssub{ font-size:var(--vt-key); letter-spacing:.02em; }
.vglance .drail{ margin:6px 0 12px; }
.vglance .drail .stp .dot{ width:12px; height:12px; margin:0 auto 7px; }
.vglance .drail .stp:before,.vglance .drail .stp:after{ top:5px; height:2px; }
.vglance .drail .stp .lb{ font-size:var(--vt-key); letter-spacing:.06em; }
.vglance .drail .stp .dt{ font-size:17px; margin-top:3px; }
.vglance .drail .stp .dt small{ font-size:12px; }
.vglance .mini{ font-size:var(--vt-val); }
.vglance .mini th{ font-size:var(--vt-key); letter-spacing:.08em; padding:7px 9px; }
.vglance .mini td{ padding:7px 9px; }
.vglance .lotb{ font-size:var(--vt-key); padding:2px 8px; border-radius:9px; margin-right:7px; }
/* The report stylesheet sizes these in points for A4, and its Gujarati
   overrides — body.gu .ssub, body.gu .mini th, body.gu .drail .stp .lb — carry
   an element selector, so they outrank the .vglance rules above and were
   rendering this block at 8.3px on a page whose English twin reads at 13px.
   Restated here at the same specificity, one notch larger, because Gujarati
   needs the extra room at any given size. */
body.gu .vglance .ssub{ font-size:15px; letter-spacing:.02em; }
body.gu .vglance .drail .stp .lb{ font-size:var(--vt-key); letter-spacing:.02em; }
body.gu .vglance .drail .stp .dt{ font-size:17px; }
body.gu .vglance .drail .stp .dt small{ font-size:12px; }
body.gu .vglance .mini{ font-size:var(--vt-val); }
body.gu .vglance .mini th{ font-size:var(--vt-key); letter-spacing:.02em; }
body.gu .vglance .lotb{ font-size:13px; }

.vpage{ width:1240px; height:1754px; background:#fff; padding:50px 54px 56px; position:relative;
        display:flex; flex-direction:column; page-break-after:always; font-size:19px; line-height:1.5; }
/* The page is a flex column of fixed height, and the fit routine wraps its
   contents in another one — so a full page squeezed its own children rather
   than running long, and the verdict banner, which clips its overflow to keep
   its rounded corner, silently ate the last line of the one-liner. Worse, the
   squeeze happened before the fit routine measured, so the scale that exists
   precisely for an over-full page never ran. Nothing here shrinks: the page
   runs long, the fit routine sees it, and the content is scaled as designed. */
.vpage > *, .vfit > *{ flex:0 0 auto; }
.vpage:last-child{ page-break-after:auto; }
.vpage > *{ flex:0 0 auto; }
.vpage .vfoot{ flex:0 0 auto; }
.vpage .vfootw{ flex:0 0 auto; }
body.gu .vpage{ font-size:19px; line-height:1.72; }
/* Business overview and the two side-by-side score cards. */
.vlead{ font-size:var(--vt-lead); line-height:1.5; color:var(--ink); margin-top:10px; }
.vnote{ font-size:var(--vt-val); line-height:1.5; color:var(--ink2); margin-top:8px;
        border-left:4px solid var(--teal); background:#EEF5F3; padding:10px 14px; border-radius:0 6px 6px 0; }
.vscores{ display:grid; grid-template-columns:1fr 1fr; gap:26px; margin-top:12px; align-items:start; }
.vsc{ min-width:0; }
.vsch{ display:flex; justify-content:space-between; align-items:baseline; gap:10px;
       font-size:15px; font-weight:800; letter-spacing:.05em; text-transform:uppercase;
       color:var(--ink3); border-bottom:3px solid var(--navy); padding-bottom:7px; margin-bottom:10px; }
.vsch b{ font-size:19px; color:var(--navy); letter-spacing:0; text-transform:none; white-space:nowrap; }
/* The two cards share one geometry so their rows line up across the gutter:
   a fixed label column, a fixed bar column, a fixed figure column. Without it
   the bars start at a different x in each card and the pair reads as two
   unrelated tables sitting next to each other. */
.vbar.sm{ margin:7px 0; gap:10px; min-height:26px; }
/* "Management & Governance" needed 213px in 172 and was cut by the ellipsis —
   a truncated label is missing information, not a tidy one. The column is wider
   and the type a notch smaller, which fits the longest block name in both
   languages with room to spare. */
.vbar.sm .l{ flex:0 0 202px; font-size:15px; line-height:1.25;
             overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
body.gu .vbar.sm .l{ font-size:14px; }
.vbar.sm .t{ flex:1 1 auto; height:15px; }
.vbar.sm .v{ flex:0 0 76px; font-size:18px; min-width:0; text-align:right; }
.vbar.sm .v .of{ color:var(--ink4); font-size:14px; }
body.gu .vbar.sm .l{ font-size:16px; }
.vmast{ display:flex; justify-content:space-between; align-items:flex-end;
        border-bottom:5px solid var(--navy); padding-bottom:14px; }
.vmast h1{ font-size:40px; letter-spacing:-.02em; color:var(--navy); line-height:1.08; }
.vmast .s{ font-size:var(--vt-val); color:var(--ink3); margin-top:6px; }
.vmast .r{ text-align:right; font-size:16px; color:var(--ink3); line-height:1.6; }
.vsec{ font-size:var(--vt-sec); font-weight:800; letter-spacing:.14em; text-transform:uppercase; color:var(--navy);
       margin:22px 0 11px; display:flex; align-items:center; gap:12px; }
body.gu .vsec{ letter-spacing:.04em; }
.vsec::after{ content:""; flex:1; height:2px; background:var(--rule); }
.vhero{ border:3px solid var(--navy); border-radius:14px; overflow:hidden; margin-top:16px; }
.vhero .h{ background:var(--navy); color:#fff; padding:11px 20px; font-size:var(--vt-sec); font-weight:800;
           letter-spacing:.12em; text-transform:uppercase; }
body.gu .vhero .h{ letter-spacing:.04em; }
.vhero .c{ padding:14px 20px 15px; }
.vhero .v{ font-size:37px; font-weight:800; letter-spacing:-.02em; color:var(--navy); line-height:1.2; }
.vhero p{ font-size:var(--vt-lead); color:var(--ink2); margin-top:8px; line-height:1.45; }
.vtiles{ display:grid; grid-template-columns:repeat(4,1fr); gap:13px; margin-top:18px; }
.vtile{ border:2px solid var(--rule); border-top:7px solid var(--navy); border-radius:10px; padding:14px 16px;
        background:var(--panel2); }
.vtile .k{ font-size:15px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; color:var(--ink3); }
body.gu .vtile .k{ letter-spacing:.02em; font-size:16px; }
.vtile .v{ font-size:44px; font-weight:800; letter-spacing:-.03em; line-height:1.05; margin-top:5px; }
.vtile .v small{ font-size:19px; color:var(--ink4); }
.vtile .s{ font-size:16px; color:var(--ink2); margin-top:3px; }
.vinfo{ display:grid; grid-template-columns:repeat(4,1fr); gap:13px; margin-top:11px; }
.vinfo .c{ border:2px solid var(--rule); border-radius:10px; padding:12px 15px; }
.vinfo .k{ font-size:14px; font-weight:800; letter-spacing:.07em; text-transform:uppercase; color:var(--ink3); }
body.gu .vinfo .k{ letter-spacing:.02em; font-size:15px; }
.vinfo .v{ font-size:24px; font-weight:800; letter-spacing:-.02em; margin-top:4px; line-height:1.2; }
.vinfo .s{ font-size:15px; color:var(--ink3); margin-top:2px; }
.vobj{ border:2px solid var(--rule); border-left:8px solid var(--teal); border-radius:0 10px 10px 0;
       padding:13px 17px; margin-top:13px; background:var(--teal2); }
.vobj .k{ font-size:var(--vt-key); font-weight:800; letter-spacing:.07em; text-transform:uppercase; color:var(--ink3); }
.vobj .b{ font-size:var(--vt-val); margin-top:5px; line-height:1.5; color:var(--ink); }
.vbar{ display:flex; align-items:center; gap:14px; margin:9px 0; font-size:19px; }
.vbar .l{ flex:0 0 250px; color:var(--ink2); }
.vbar .t{ flex:1; height:22px; background:var(--rule2); border-radius:6px; overflow:hidden; }
.vbar .f{ height:100%; border-radius:0 6px 6px 0; }
.vbar .v{ flex:0 0 104px; text-align:right; font-weight:800; font-variant-numeric:tabular-nums; }
.vtab{ width:100%; border-collapse:collapse; font-size:var(--vt-val); }
.vtab th{ font-size:var(--vt-key); text-transform:uppercase; letter-spacing:.07em; color:var(--ink3);
          border-bottom:3px solid var(--navy); padding:9px 10px; text-align:left; font-weight:800; }
/* The shared print stylesheet carries body.gu th rules sized in points for A4.
   They have the same specificity as .vtab th and come later in the sheet, so
   they win — the peer headings came out at 9px until this rule put them back
   on the scale. */
body.gu .vtab th{ letter-spacing:.02em; font-size:var(--vt-key); }
.vtab td{ border-bottom:1.5px solid var(--rule2); padding:10px; vertical-align:top; }
.vtab td.n, .vtab th.n{ text-align:right; font-variant-numeric:tabular-nums;
                        font-family:"Helvetica Neue",Helvetica,Arial,sans-serif; }
.vtab tr.hi td{ background:var(--teal2); font-weight:700; }
.vpill{ display:inline-block; font-size:14px; font-weight:800; padding:3px 12px; border-radius:13px;
        color:#fff; letter-spacing:.04em; }
.vswot{ display:grid; grid-template-columns:1fr 1fr; gap:15px; }
.vswot .q{ border:2px solid var(--rule); border-radius:12px; overflow:hidden; }
.vswot .q h4{ font-size:16px; font-weight:800; letter-spacing:.1em; text-transform:uppercase;
              padding:9px 15px; color:#fff; }
body.gu .vswot .q h4{ letter-spacing:.03em; font-size:17px; }
.vswot .q ul{ margin:0; padding:11px 15px 13px 32px; }
.vswot .q li{ font-size:18px; line-height:1.45; margin:6px 0; }
body.gu .vswot .q li{ line-height:1.65; }
.vfootw{ margin-top:auto; border-top:2px solid var(--rule); padding-top:12px; }
.vfootn{ font-size:13px; line-height:1.4; color:var(--ink4); text-align:justify;
         margin-bottom:8px; }
body.gu .vfootn{ font-size:13px; line-height:1.55; }
.vfoot{ border-top:0; padding-top:0; font-size:14px;
        color:var(--ink4); display:flex; justify-content:space-between; gap:20px; }
`;



/* ========================= SCORE CARD ========================= */

/* The card is deliberately paginated. Every one of the 31 line items that make
   up the 100 marks has to appear, so the blocks are split across two A4 pages
   and each page is then auto-fitted — clipping is what used to lose half the
   marks. */
function buildScorecard(p, lang){
  lang = lang || 'en';
  /* p is the saved run: { meta, report, companyIndex }. The Score Card is a
     per-company document, so it needs to be told which company in the run. */
  var rep = (p && p.report) || {};
  var list = (rep.full || []);
  var idx  = Math.max(0, Math.min(list.length - 1, (p && p.companyIndex) || 0));
  var co   = list[idx] || {};
  var m    = (p && p.meta) || {};

  /* Reach the engine through window explicitly. A bare EQ works in a browser
     only because window properties become globals; inside this module wrapper
     it is a reference error, and that difference should not decide whether a
     document renders. */
  var ENG = window.EQ || {};
  var PIL = (ENG.scoring && ENG.scoring.PILLARS) || {};
  var OW  = (ENG.scoring && ENG.scoring.OVERALL_WEIGHTS) || {};
  var overall = (co.overall && co.overall.score);
  var cover   = (co.overall && co.overall.coverage);

  /* The eight dimensions in the order the card presents them, and the name
     each goes by. The engine's keys are internal — `risk`, and
     `valuationExpectedReturn` for what the pillars still call valuation and
     opportunity — and a reader should not have to map one to the other
     halfway down the page. */
  var DIM_ORDER = ['businessQuality','growthMultibagger','valuationExpectedReturn','risk',
                   'financialQuality','managementGovernance','technicalEntry','catalysts'];
  var DIM_LABEL = { businessQuality:'Business Quality',
                    growthMultibagger:'Growth and Multibagger',
                    valuationExpectedReturn:'Valuation and Expected Return',
                    valuationOpportunity:'Valuation and Expected Return',
                    risk:'Risk and Quality Control',
                    riskQuality:'Risk and Quality Control',
                    financialQuality:'Financial Quality',
                    managementGovernance:'Management and Governance',
                    technicalEntry:'Technical Entry',
                    catalysts:'Catalysts' };
  /* Dimension scores arrive as plain numbers. Reading `.score` off a number
     returns undefined, which is why every row of the build table printed a
     dash where its score belonged and the points never summed to the total. */
  function dimScore(v){
    if(typeof v === 'number') return isFinite(v) ? v : null;
    if(v && typeof v === 'object' && typeof v.score === 'number') return v.score;
    return null;
  }

  function pct(x){ return (x == null) ? 0 : Math.max(0, Math.min(100, x)); }
  function tile(k, v, sub){
    return '<div class="tile"><div class="k">' + e(k) + '</div><div class="v">' + v
         + '</div>' + (sub ? '<div class="s">' + e(sub) + '</div>' : '') + '</div>';
  }

  var head = '<div class="sc-top"><div style="height:4mm"></div>'
    + '<div class="eyebrow">' + e(L(lang,'score_card')) + ' &nbsp;·&nbsp; '
      + EN(e(S(m.sector) || '')) + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:12.9pt">' + EN(e(S(co.name) || S(co.symbol) || '')) + '</h1>'
    + '<div class="mut en" style="margin-top:1mm">' + e(S(co.symbol) || '')
      + (co.exchange ? ' · ' + e(S(co.exchange)) : '')
      + ' &nbsp;·&nbsp; ' + e(dmy(m.analysis_datetime)) + '</div>'
    + '<div style="height:2.5mm;background:var(--teal);width:26mm;border-radius:1mm;margin:2.5mm 0 3.5mm"></div>'
    + '<div class="tiles">'
      + tile('Overall', (overall == null ? '&mdash;' : n(overall,1)) + '<small>/100</small>',
             co.rank ? ('rank ' + co.rank + (co.tied ? ', tied' : '')) : 'unranked')
      + tile('Forensic', (co.forensicScore == null ? '&mdash;' : n(co.forensicScore,0)) + '<small>/100</small>',
             S(co.forensicBand))
      + tile('Coverage', (cover == null ? '&mdash;' : Math.round(cover*100) + '<small>%</small>'),
             (co.ratingsRejected ? countOf(co.ratingsRejected, 'rating') + ' not counted' : 'all ratings evidenced'))
      + tile('Registers', (co.litigation && co.litigation.available)
              ? Math.round((co.litigation.essentialCoverage||0)*100) + '<small>%</small>' : '&mdash;',
             (co.litigation && co.litigation.available)
              ? (co.litigation.sufficient ? 'essential registers searched' : 'essential registers missing')
              : 'no search recorded')
      + tile('Top 3', co.eligibleForTop3 ? 'Eligible' : 'Barred',
             co.eligibleForTop3 ? '' : ((co.exclusionReasons||[]).length + ' reason(s)'))
    + '</div></div>';

  /* One block per pillar. Every line carries its score, the weight it carries,
     the anchor band it was placed in and the evidence sentence behind it. A
     score with no anchor beside it is the thing this whole card exists to
     prevent. */
  /* The forensic score, shown the way the four pillars are shown: each test
     that ran, what it found, and what it cost. A single number in a tile tells
     a reader that something is wrong but not what, and the forensic score is
     the one figure on this card that can bar a company outright. */
  function forensicBlock(){
    var f = co.forensic || {};
    if(!f || f.score == null) return '';
    var flags = arr(f.flags);
    var rows = flags.map(function(fl){
      var sev = S(fl.severity) || 'noted';
      var mark = sev === 'severe' ? '<b class="neg">Severe</b>'
               : sev === 'moderate' ? '<b>Moderate</b>'
               : '<span class="mut">' + e(titleCase(sev)) + '</span>';
      return { cells:[
        '<span class="ti">' + e(titleCase(S(fl.source))) + '</span>',
        mark,
        (fl.value == null ? '<span class="mut">&mdash;</span>'
          : '<span class="en">' + e(String(fl.value)) + '</span>'),
        e(S(fl.detail))
      ]};
    });
    if(arr(f.notComputed).length){
      rows.push({ cells:[
        '<span class="mut">Not Computed</span>', '<span class="mut">&mdash;</span>',
        '<span class="mut">&mdash;</span>',
        /* Each entry is { name, reason }, not a string. Joining them printed
           "[object Object]; [object Object]" on the score card — and worse,
           printed it where a reader was owed the reason a forensic test could
           not be run. Which test, and why, is the whole content of this row. */
        '<span class="mut">' + arr(f.notComputed).map(function(nc){
          if(nc == null) return '';
          if(typeof nc === 'string') return e(nc);
          var nm = S(nc.name), why = S(nc.reason);
          return nm && why ? e(nm) + ' — ' + e(why) : e(nm || why);
        }).filter(Boolean).join('; ') + '</span>' ]});
    }
    if(!rows.length) return '';
    var band = f.score >= 85 ? 'Excellent' : f.score >= 70 ? 'Good'
             : f.score >= 55 ? 'Acceptable' : f.score >= 40 ? 'Concerning' : 'High Risk';
    return '<div class="sc-blk">'
      + sec('', 'Forensic Quality — ' + f.score + ' (' + band + ')')
      + '<p class="mut">Every test the accounts could support was run; '
      + (f.testsAttempted || rows.length) + ' were attempted and '
      + (f.tested != null ? f.tested : rows.length) + ' returned a finding. '
      + 'The score starts at 100 and each finding takes points from it, so a low '
      + 'score means findings were made, not that data was missing.</p>'
      + tbl(['Test','Severity','Reading','What it means'], rows,
            { num:[2], cls:'sctab fortab', chunk:false })
      + '</div>';
  }

  /* How the overall score was arrived at. Eight weighted dimensions, each with
     the points it contributed. A reader who cannot reproduce the total from
     the parts has been given a verdict, not a calculation. */
  function overallBlock(){
    var ov = co.overall || {};
    if(ov.score == null || !ov.weights) return '';
    var dims = co.dimensions || {};
    var PILL = (window.EQ && window.EQ.scoring && window.EQ.scoring.PILLARS) || {};
    var total = 0;
    var keys = DIM_ORDER.filter(function(k){ return ov.weights[k] != null; })
      .concat(Object.keys(ov.weights).filter(function(k){ return DIM_ORDER.indexOf(k) < 0; }));
    var rows = keys.map(function(k){
      var wt = ov.weights[k] * 100;
      var sc = dimScore(dims[k]);
      if(sc == null) sc = dimScore(co.pillars && co.pillars[k]);
      var earned = (sc == null) ? null : (sc / 100) * wt;
      if(earned != null) total += earned;
      var label = DIM_LABEL[k] || (PILL[k] && PILL[k].label) ||
        titleCase(k.replace(/([A-Z])/g,' $1'));
      return { cells:[
        '<span class="ti">' + e(label) + '</span>',
        sc == null ? '<span class="mut">&mdash;</span>' : '<span class="en">' + sc.toFixed(1) + '</span>',
        '<span class="en">' + wt.toFixed(0) + '%</span>',
        earned == null ? '<span class="mut">&mdash;</span>'
          : '<b class="en">' + earned.toFixed(2) + '</b>'
      ]};
    });
    rows.push({ __cls:'tot', cells:[
      '<b>Overall</b>', '', '<b class="en">100%</b>',
      '<b class="en">' + total.toFixed(2) + '</b>' ]});
    return '<div class="sc-blk">'
      + sec('', 'How the Overall Score Is Built — ' + ov.score.toFixed(1))
      + '<p class="mut">Each dimension is scored out of 100, multiplied by the '
      + 'weight it carries, and the results are added. The weights are the '
      + 'methodology\u2019s, not this company\u2019s'
      + (ov.weightsOverridden ? ', and have been adjusted for this sector' : '')
      + '. Anything not scored is left out and the remaining weights carry the '
      + 'total, which is why the parts can sum slightly below the figure shown.</p>'
      + tbl(['Dimension','Score','Weight','Points'], rows,
            { num:[1,2,3], cls:'sctab buildtab', chunk:false })
      + ((co.exclusionReasons && co.exclusionReasons.length)
          ? '<div class="note"><b>Barred from the Top 3.</b> '
            + e(co.exclusionReasons.join(' ')) + '</div>'
          : '')
      + '</div>';
  }

  /* Labels arrive as camelCase keys. Capitalising every word turned "tam"
     into "Tam", "dcf" into "Dcf" and "and" into "And"; a published card
     prints acronyms in capitals and keeps the small words small. */
  var SC_ACRO = { tam:'TAM', dcf:'DCF', eps:'EPS', fcf:'FCF', roe:'ROE', roce:'ROCE', roa:'ROA',
    npa:'NPA', peg:'PEG', pe:'PE', pb:'PB', ebitda:'EBITDA', esg:'ESG', capex:'Capex',
    nim:'NIM', casa:'CASA', garp:'GARP', it:'IT', rd:'R&D' };
  var SC_SMALL = { and:1, or:1, of:1, the:1, to:1, in:1, on:1, for:1, a:1, an:1, vs:1, per:1 };
  function titleCase(t){
    var w = String(t || '').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')
      .replace(/\s+/g,' ').trim().split(' ');
    return w.map(function(x, i){
      var lo = x.toLowerCase();
      if(SC_ACRO[lo]) return SC_ACRO[lo];
      if(i > 0 && SC_SMALL[lo]) return lo;
      return lo.charAt(0).toUpperCase() + lo.slice(1);
    }).join(' ');
  }

  function pillarBlock(key){
    var def = PIL[key] || { label:key, weights:{} };
    var got = (co.ratings && co.ratings[key]) || {};
    var rows = Object.keys(def.weights).map(function(ck){
      var r = got[ck] || {};
      var sc = (r.score == null) ? null : r.score;
      /* Title Case, so "marginOfSafety" reads as "Margin Of Safety" rather
         than "Margin of safety" halfway between two conventions. */
      var label = titleCase(ck);
      /* The points this component actually contributed, out of the points it
         could contribute. A component rated 65 carrying a weight of 15 earned
         9.75 of those 15 — which is the number that adds up to the pillar
         score. Printing "65 / 15" put a percentage next to a point total and
         invited the reader to compare two different things. */
      var wt = def.weights[ck];
      var earned = (sc == null) ? null : (sc / 100) * wt;
      return { cells:[
        '<span class="ti">' + e(label) + '</span>',
        '<span class="scbar"><i style="width:' + pct(sc).toFixed(0) + '%;background:'
          + ragBarHex(pct(sc)) + '"></i></span>',
        earned == null ? '<span class="mut">&mdash;</span>'
          : '<b class="en">' + earned.toFixed(2) + '</b>',
        '<span class="en">' + wt + '</span>',
        sc == null
          ? '<span class="mut">' + e(S(r.reason) || 'Not assessed.') + '</span>'
          : '<b>' + e(S(r.band) || '') + '.</b> ' + e(S(r.evidence) || '')
      ]};
    });
    var sco = (co.pillars && co.pillars[key] && co.pillars[key].score);
    return '<div class="sc-blk">'
      + sec('', (DIM_LABEL[key] || titleCase(def.label)) + (sco == null ? '' : ' \u2014 ' + sco.toFixed(1)))
      /* One header for the table, not one every eight rows. Chunking split a
         single dimension into two tables and printed BASIS / POINTS / OF /
         ANCHOR AND EVIDENCE again in the middle of it, which reads as a new
         section starting under the old heading. The packer divides long
         tables by the row where it has to. */
      + tbl(['Basis','','Points','Of','Rating and evidence'], rows,
             { num:[2,3], cls:'sctab', chunk:false })
      + '</div>';
  }

  /* The four pillars, then the forensic tests shown the same way, then the
     arithmetic that turns all of it into the overall figure on the front. */
  var body = Object.keys(PIL).map(pillarBlock).join('');

  /* The four dimensions that have no pillar of their own (build 23). Each is
     now built from its bases, like a pillar — the research's rating is one
     basis and the application measures the rest — and printed the same way:
     every basis with the points it earned out of the points it could. */
  var dimBlock = function(k){
    var db = co.dimensionBases && co.dimensionBases[k];
    var label = DIM_LABEL[k] || titleCase(k);
    var r = (co.ratings && co.ratings.dimensions && co.ratings.dimensions[k]) || {};
    var sco = db && db.score != null ? db.score : r.score;
    var rows = (db ? db.bases : [{ label:'Research assessment', of:100,
        points: r.score == null ? null : r.score, reading: r.evidence }]).map(function(bs){
      var frac = bs.points == null ? null : bs.points / bs.of * 100;
      var isAnalyst = bs.key === 'analyst';
      return { cells:[
        '<span class="ti">' + e(bs.label) + '</span>',
        '<span class="scbar"><i style="width:' + pct(frac).toFixed(0) + '%;background:' + ragBarHex(pct(frac)) + '"></i></span>',
        bs.points == null ? '<span class="mut">&mdash;</span>' : '<b class="en">' + bs.points.toFixed(2) + '</b>',
        '<span class="en">' + bs.of + '</span>',
        bs.points == null ? '<span class="mut">' + e(S(bs.reading) || 'Not assessed.') + '</span>'
          : (isAnalyst && S(r.band) ? '<b>' + e(S(r.band)) + '.</b> ' : '') + e(S(bs.reading))
      ]};
    });
    var ran = db ? db.bases.filter(function(x){ return x.points != null; }) : [];
    var note = db && ran.length < db.bases.length
      ? '<div class="mut" style="margin-top:1mm">Scored on the ' + ran.length + ' of ' + db.bases.length
        + ' bases that could be measured (' + ran.reduce(function(a, x){ return a + x.of; }, 0)
        + ' points), rescaled to 100.</div>' : '';
    return '<div class="sc-blk">'
      + sec('', label + (sco == null ? '' : ' \u2014 ' + Number(sco).toFixed(1))
        + ', ' + Math.round((OW[k]||0)*100) + '% of the overall')
      + tbl(['Basis','','Points','Of','Rating and evidence'], rows, { num:[2,3], cls:'sctab', chunk:false })
      + note + '</div>';
  };
  body += ['financialQuality','managementGovernance','technicalEntry','catalysts'].map(dimBlock).join('')
        + forensicBlock()
        + overallBlock();

  /* The Total block used to repeat, line for line, what the build table above
     already shows — the same eight dimensions, the same scores, the same
     weights — and then restate the overall figure printed on the front tile.
     Three statements of one number is not corroboration. The one thing it
     carried that nothing else did, the reason a company is barred, now sits
     under the arithmetic that bars it. */

  var tail = '<div class="grow"></div>';

  /* Four shells are emitted; the script packs the blocks into as many as they
     actually need and removes the rest. Packing beats scaling: html2canvas
     renders a CSS-zoomed box with the wrong advance widths, which made Gujavati
     words on a scaled page overlap into each other. */
  /* Six shells, not two. The card grew a forensic breakdown and the overall
     score arithmetic, and with one spill page the packer had nowhere to put
     them: seven blocks sat in a box over three times the height of the page and
     four sections printed below the paper edge. Unused shells are removed at
     the end, so seeding generously costs a reader nothing and seeding short
     costs them four sections. */
  var SC_SHELLS = 10;
  var pages = page(p,1,SC_SHELLS,L('en','doc_score'),
    '<div class="sc-main">'+head+body+'</div>'+tail,lang,L('en','doc_score'));
  for(var sp = 2; sp <= SC_SHELLS; sp++){
    pages += page(p,sp,SC_SHELLS,L('en','doc_score'),
      '<div class="sc-spill"></div>'+tail,lang,L('en','doc_score'));
  }

  /* Fixed geometry for every scoring table, so LINE ITEM, the bar, SCORE, MAX
     and BASIS sit at identical positions in every block and on both pages. */
  var CSS2 = '\n.sctab{ table-layout:fixed; width:100%; }\n'
           /* The evidence column is the only one carrying sentences, so it
              takes what the four figure columns do not need. Every
              millimetre given back to it is a line of wrapping saved on
              sixty-six rows. */
           + '.sctab th:nth-child(1),.sctab td:nth-child(1){ width:32mm; }\n'
           + '.sctab th:nth-child(2),.sctab td:nth-child(2){ width:15mm; }\n'
           /* "Points" sets wider than 12mm at this size and pushed 5px out of its own
   cell on every scoring table. The label column carries prose and can give up
   the two millimetres without wrapping. */
            + '.sctab th:nth-child(3),.sctab td:nth-child(3){ width:14mm; text-align:right; }\n'
           + '.sctab th:nth-child(4),.sctab td:nth-child(4){ width:10mm; text-align:right; }\n'
           + '.sctab td:nth-child(5){ width:auto; }\n'
           /* The one deliberate exception to the single body size. The
              evidence column is the only thing on the card that carries
              sentences rather than figures, and at the body size it wraps
              to five lines on sixty-six rows — nine pages of paper for
              one column's line breaks. Labels, scores, weights and every
              other document stay at var(--body); this column alone steps
              down one notch. */
           + '.sctab td:nth-child(5){ font-size:7.9pt; line-height:1.4; }\n'
           + '.fortab td:nth-child(4){ font-size:7.9pt; line-height:1.4; }\n'
           /* The forensic table has four columns, not five, and its last one
              carries a sentence rather than a figure. Left on the five-column
              geometry it inherited a 42mm first column and an 11mm fourth,
              so the explanation — the only part a reader needs — was squeezed
              into the narrowest column on the card. */
           + '.fortab th:nth-child(1),.fortab td:nth-child(1){ width:34mm; }\n'
           + '.fortab th:nth-child(2),.fortab td:nth-child(2){ width:18mm; text-align:left; }\n'
           + '.fortab th:nth-child(3),.fortab td:nth-child(3){ width:16mm; text-align:right; }\n'
           + '.fortab th:nth-child(4),.fortab td:nth-child(4){ width:auto; text-align:left; }\n'
           + '.fortab td:nth-child(5),.fortab th:nth-child(5){ display:none; }\n'
           /* Four numeric columns. On the pillar geometry the points column
              inherited 11mm and wrapped every figure onto two lines, which is
              how nine rows of arithmetic came to fill a page. */
           + '.buildtab th:nth-child(1),.buildtab td:nth-child(1){ width:auto; }\n'
           + '.buildtab th:nth-child(2),.buildtab td:nth-child(2){ width:26mm; text-align:right; }\n'
           + '.buildtab th:nth-child(3),.buildtab td:nth-child(3){ width:26mm; text-align:right; }\n'
           + '.buildtab th:nth-child(4),.buildtab td:nth-child(4){ width:26mm; text-align:right; }\n'
           + '.buildtab td:nth-child(5),.buildtab th:nth-child(5){ display:none; }\n'
           + '.scbar{ display:block; height:2.6mm; background:#EEF1F5; border-radius:1.3mm;'
           + ' overflow:hidden; margin-top:.6mm; }\n'
           + '.scbar i{ display:block; height:100%; border-radius:0 1.3mm 1.3mm 0; }\n'
           + '\n.sc-blk{break-inside:avoid}\n.sc-blk table{margin-bottom:0}\n'
           /* Same one body size as every other document. The density steps
              below still step down from here when a card will not otherwise
              fit, so nothing that used to fit stops fitting. */
           + '.sc-blk, .sc-blk td, .sc-blk th, .sc-blk .note, .sc-blk p, .sc-blk li'
           + '{font-size:var(--body);line-height:var(--bodyline)}\n'
           /* Sixty-six rows of table carry the card. Two millimetres of
              padding on each is four pages of paper, so the row rhythm is
              set once, here, tight enough that eight dimensions fit in six
              pages at the one body size the rest of the set uses. */
           + '.sc-blk .sec{margin:3.6mm 0 2mm}\n.sc-blk .bar{margin:0}\n'
           + '.sc-blk td,.sc-blk th{padding-top:1.5mm;padding-bottom:1.5mm}\n'
           + '.sc-blk p.mut{margin:0 0 1.5mm}\n'
           + '.sc-blk .ti{font-size:9.2pt}\n'
           + 'body.gu .sc-blk td,body.gu .sc-blk th{padding-top:1.9mm;padding-bottom:1.9mm}\n'
           /* The card is contractually two pages. Rather than spilling onto a
              third, the type is stepped down one notch at a time until all
              seven blocks plus the totals table fit. Four notches is enough
              for every payload tested, English and Gujarati. */
           + '[data-dense="1"] .sc-blk td,[data-dense="1"] .sc-blk th,'
           + 'body.gu[data-dense="1"] .sc-blk td,body.gu[data-dense="1"] .sc-blk th{padding-top:1.6mm;padding-bottom:1.6mm}\n'
           + '[data-dense="1"] .sc-blk .sec{margin:4mm 0 2mm}\n'
           + '[data-dense="2"] .sc-blk td,[data-dense="2"] .sc-blk th,'
           + 'body.gu[data-dense="2"] .sc-blk td,body.gu[data-dense="2"] .sc-blk th{padding-top:1.15mm;padding-bottom:1.15mm}\n'
           + '[data-dense="2"] .sc-blk .sec{margin:3mm 0 1.6mm}\n'
           + '[data-dense="2"] .sc-blk .ti{font-size:8.4pt}\n'
           + '[data-dense="2"] .sc-blk td,[data-dense="2"] .sc-blk th{font-size:7.9pt}\n'
           + '[data-dense="3"] .sc-blk td,[data-dense="3"] .sc-blk th,'
           + 'body.gu[data-dense="3"] .sc-blk td,body.gu[data-dense="3"] .sc-blk th{padding-top:.85mm;padding-bottom:.85mm;font-size:7.9pt}\n'
           + '[data-dense="3"] .sc-blk .sec{margin:2.2mm 0 1.2mm}\n'
           + '[data-dense="3"] .sc-blk .ti{font-size:7.9pt}\n'
           + '[data-dense="3"] .sc-top .tile .v{font-size:10.8pt}\n'
           + '[data-dense="3"] .sc-top h1{font-size:11.5pt}\n';

  var FIT = '<script>(function(){'
    /* This document packs itself; the generic guard must not scale it again. */
    + 'document.body.setAttribute("data-fitted","1");'
    + 'var ps=[].slice.call(document.querySelectorAll(".page"));'
    + 'var boxes=ps.map(function(el){ return el.querySelector(".sc-main")||el.querySelector(".sc-spill"); });'
    + 'function avail(el){ var bd=el.querySelector(".body"), d=bd.querySelector(".sc-disc");'
      + 'return bd.clientHeight - (d? d.offsetHeight+14 : 0); }'
    /* Blocks are remembered in document order so each density attempt starts
       from the same layout instead of compounding the previous one. */
    + 'var ORDER=[].slice.call(boxes[0].querySelectorAll(".sc-blk"));'
    /* A density retry starts from the whole card. A continuation holds real
       rows, so it has to be poured back into the block it came from before it
       is thrown away — dropping it took thirty rows of scoring off the card
       and left four dimensions showing a handful of components each. */
    + 'function reset(){'
      /* Reverse document order: a continuation can itself have been
         divided, and pouring the first one home before the second
         destroys the block the second was waiting to pour into. */
      + '[].slice.call(document.querySelectorAll(".sc-blk[data-cont]")).reverse().forEach(function(c){'
        + 'var src=document.querySelector(".sc-blk[data-cutid=\\""+c.getAttribute("data-cont")+"\\"]");'
        + 'var home=src && src.querySelector("tbody");'
        + 'var away=c.querySelector("tbody");'
        + 'if(home && away){ while(away.rows.length) home.appendChild(away.rows[0]); }'
        + 'if(src) src.removeAttribute("data-cutid");'
        + 'if(c.parentNode) c.parentNode.removeChild(c); });'
      + 'ORDER.forEach(function(el){'
        + 'var t=el.querySelector("table");'
        + 'if(t){ var og=t.querySelector("colgroup");'
          + 'if(og && og.parentNode===t) t.removeChild(og); t.style.tableLayout=""; }'
        + 'boxes[0].appendChild(el); });'
    + '}'
    /* Continue a dimension across a page break instead of pushing the whole
       block forward. A block is one heading and one long table, so a card of
       eight of them packed whole leaves a third of every page empty and runs
       to seven pages. The heading stays with at least two of its rows — a
       heading standing alone over a page break is the one thing worth wasting
       paper to avoid — and the rest continues at the top of the next page
       under the same geometry. */
    + 'var SPLIT=0;'
    + 'function colPin(tbl){'
      + 'var hr=tbl.rows && tbl.rows[0]; if(!hr) return null;'
      + 'var tw=tbl.getBoundingClientRect().width || 1, ws=[], ci=0;'
      + 'for(ci=0;ci<hr.cells.length;ci++)'
        + 'ws.push(hr.cells[ci].getBoundingClientRect().width / tw * 100);'
      + 'return ws;'
    + '}'
    + 'function applyPin(tbl, ws){'
      + 'if(!tbl || !ws || !ws.length) return;'
      + 'var og=tbl.querySelector("colgroup");'
      + 'if(og && og.parentNode===tbl) tbl.removeChild(og);'
      + 'var cg=document.createElement("colgroup");'
      + 'ws.forEach(function(w){ var c=document.createElement("col");'
        + 'c.style.width=w.toFixed(3)+"%"; cg.appendChild(c); });'
      + 'tbl.insertBefore(cg, tbl.firstChild); tbl.style.tableLayout="fixed";'
    + '}'
    + 'function scSplit(blk, i, A){'
      + 'if(!blk || !boxes[i] || !boxes[i+1]) return false;'
      /* A block short enough to sit on a page of its own is moved, never
         divided. The overall-score table is ten rows and 370px on a 1012px
         page; splitting it put two dimensions above the page-foot note and the
         rest overleaf, so the arithmetic a reader is meant to follow was
         interrupted by a disclaimer. Dividing is for blocks that cannot fit
         anywhere whole. */
      + 'if(blk.getBoundingClientRect().height <= A) return false;'
      + 'var tbl=blk.querySelector("table"); if(!tbl) return false;'
      + 'var bodies=tbl.tBodies; if(!bodies || !bodies.length) return false;'
      + 'var body=bodies[bodies.length-1];'
      /* The first half carries the heading and must keep two rows under
         it; a continuation carries no heading, so one row is a whole
         thing to read and insisting on two leaves pages a quarter
         full. */
      + 'var minLeft = blk.querySelector(".sec") ? 2 : 1;'
      + 'if(body.rows.length <= minLeft + 1) return false;'
      
      + 'var carry=blk.cloneNode(false); carry.removeAttribute("id");'
      + 'var sid="sc"+(SPLIT++);'
      + 'blk.setAttribute("data-cutid", sid); carry.setAttribute("data-cont", sid);'
      + 'var t2=tbl.cloneNode(false);'
      + 'var th=tbl.tHead; if(th) t2.appendChild(th.cloneNode(true));'
      + 'var b2=document.createElement("tbody");'
      + 't2.appendChild(b2); carry.appendChild(t2);'
      + 'var g=0;'
      + 'boxes[i+1].insertBefore(carry, boxes[i+1].firstChild);'
      + 'while(boxes[i].scrollHeight>A && body.rows.length>minLeft && g++<200){'
        + 'b2.insertBefore(body.rows[body.rows.length-1], b2.firstChild);'
      + '}'
      + 'if(!b2.rows.length || boxes[i].scrollHeight>A){'
        + 'while(b2.rows.length) body.appendChild(b2.rows[0]);'
        + 'carry.parentNode.removeChild(carry);'
        + 'return false;'
      + '}'
      /* No column pinning here: .sctab already fixes every column in
         millimetres, so both halves inherit identical geometry. Pinning
         measured percentages over the top of that squeezed the evidence
         column and doubled the height of every row it touched. */
      + 'return true;'
    + '}'
    /* Two passes. The first pushes whatever overflows onto the next page, which
       is all this used to do — and it is why pages ended up mostly blank: once
       a block moved forward, the page it left kept the hole, and so did every
       page after it. The second pass pulls blocks back while they still fit, so
       each page fills to the bottom before the next one starts. */
    /* Grow a page when the last one is still overflowing. The card was seeded
       with two and had nowhere to put the rest: seven blocks ended up in a box
       3219px tall inside a 961px page, so the forensic breakdown and the
       overall-score arithmetic sat below the page edge, present in the markup
       and invisible on paper. */
    + 'function addPage(){'
      + 'var lastPg=ps[ps.length-1], clone=lastPg.cloneNode(true);'
      + 'var cb=clone.querySelector(".sc-main")||clone.querySelector(".sc-spill");'
      + 'if(!cb) return false;'
      + 'while(cb.firstChild) cb.removeChild(cb.firstChild);'
      + 'var dsc=clone.querySelector(".sc-disc"); if(dsc) dsc.parentNode.removeChild(dsc);'
      + 'lastPg.parentNode.insertBefore(clone, lastPg.nextSibling);'
      + 'ps.push(clone); boxes.push(cb);'
      + 'return true;'
    + '}'
    + 'function pack(){'
      + 'var grow=0;'
      + 'while(boxes[boxes.length-1].scrollHeight > avail(ps[ps.length-1]) && grow++<30){'
        + 'if(!addPage()) break;'
        + 'for(var gi=0;gi<ps.length-1;gi++){'
          + 'var gA=avail(ps[gi]), gg=0;'
          + 'while(boxes[gi].scrollHeight>gA && gg++<60){'
            + 'var gk=boxes[gi].querySelectorAll(".sc-blk");'
            + 'if(gk.length<2) break;'
            + 'boxes[gi+1].insertBefore(gk[gk.length-1], boxes[gi+1].firstChild);'
          + '}'
        + '}'
      + '}'
      + 'for(var round=0;round<3;round++){'
      + 'for(var i=0;i<ps.length-1;i++){'
        + 'var A=avail(ps[i]), guard=0;'
        + 'while(boxes[i].scrollHeight>A && guard++<40){'
          + 'var kids=boxes[i].querySelectorAll(".sc-blk");'
          /* Divide the last block only when moving it away whole would leave
             a real hole. Splitting whenever anything overflowed fragmented
             every dimension in the card and took it from seven pages to ten. */
          + 'if(kids.length){'
            + 'var lastK=kids[kids.length-1];'
            + 'var freeK=A-(boxes[i].scrollHeight-lastK.offsetHeight);'
            + 'if(freeK>=240 && scSplit(lastK, i, A)) continue;'
          + '}'
          /* Never push the last block off a page. The guard only protected
             page one, so every other page emptied itself into the next and the
             whole card cascaded onto the final shell — one block stranded at
             the front, seven stacked at the back, eight pages blank between. */
          + 'if(kids.length<2) break;'
          + 'boxes[i+1].insertBefore(kids[kids.length-1], boxes[i+1].firstChild);'
        + '}'
      + '}'
      + 'for(var p=0;p<ps.length-1;p++){'
        + 'var Ap=avail(ps[p]), pull=0;'
        + 'while(pull++<60){'
          + 'var nxt=boxes[p+1].querySelector(".sc-blk");'
          + 'if(!nxt) break;'
          + 'boxes[p].appendChild(nxt);'
          + 'if(boxes[p].scrollHeight>Ap){'
            /* It did not fit whole. Leave its heading and as many rows as the
               page can carry, and continue the rest overleaf; only if it will
               not divide does it go back. */
            + 'if(scSplit(nxt, p, Ap)) break;'
            + 'boxes[p+1].insertBefore(nxt, boxes[p+1].firstChild); break;'
          + '}'
        + '}'
      + '}'
      + '}'
      + 'var last=boxes[boxes.length-1];'
      + 'return last.scrollHeight<=avail(ps[ps.length-1]);'
    + '}'
    + 'var fits=pack();'
    + 'window.__SC=[].slice.call(document.querySelectorAll(".page")).map(function(el,ix){'
      + 'var bx=el.querySelector(".sc-main")||el.querySelector(".sc-spill");'
      + 'return { i:ix, has:!!bx, blocks:bx?bx.querySelectorAll(".sc-blk").length:-1,'
        + ' scroll:bx?bx.scrollHeight:-1, avail:Math.round(avail(el)) }; });'
    /* The card used to be contractually two pages, and when it would not fit
       the type was stepped down until it did. It is now six or seven, it packs
       by dividing a dimension across a break rather than by shrinking, and the
       whole document set reads at one size — so stepping the type down here
       would make this the only document in the set that does not. Pages are
       cheaper than a second type size. */
    + 'if(!fits){ var gz=0;'
      + 'while(boxes[boxes.length-1].scrollHeight>avail(ps[ps.length-1]) && gz++<12){'
        + 'if(!addPage()) break; pack();'
      + '}'
    + '}'
    /* drop the shells nothing landed on */
    + 'for(var j=ps.length-1;j>=1;j--){'
      + 'if(!boxes[j].children.length) ps[j].parentNode.removeChild(ps[j]);'
    + '}'
    + 'var live=[].slice.call(document.querySelectorAll(".page"));'
    + 'for(var k=0;k<live.length-1;k++){ var dd=live[k].querySelector(".sc-disc");'
      + 'if(dd) dd.parentNode.removeChild(dd); }'
    + 'for(var n=0;n<live.length;n++){ var el=live[n];'
      + 'var t=el.querySelector(".pgtot"); if(t) t.textContent=live.length;'
      + 'var nm=el.querySelector(".pgnum"); if(nm) nm.textContent=(n+1);'
      + 'var bd=el.querySelector(".body");'
      + 'var box=bd.querySelector(".sc-main")||bd.querySelector(".sc-spill");'
      + 'var A2=avail(el);'
      /* last resort only: one block taller than a whole page. transform:scale is
         used rather than zoom because html2canvas reproduces it faithfully. */
      + 'if(box && box.scrollHeight>A2){'
        + 'var z=Math.max(0.60, Math.floor((A2/box.scrollHeight)*1000)/1000);'
        + 'var wrap=document.createElement("div");'
        + 'wrap.style.cssText="height:"+A2+"px;overflow:hidden";'
        + 'box.parentNode.insertBefore(wrap, box); wrap.appendChild(box);'
        + 'box.style.width=(100/z)+"%";'
        + 'box.style.transformOrigin="top left";'
        + 'box.style.transform="scale("+z+")";'
      + '}'
    + '}'
    + '})();<\/script>';

  return shell((S(co.name)||S(co.symbol)||S(m.sector))+' — Score Card', '', pages, CSS2)
         .replace('<!--FIT-->', FIT);
}



/* ============================ CHARTS ============================
   Everything here is inline SVG or plain divs, because that is what the
   rasteriser behind the PDF and PNG can actually draw. CSS conic-gradient
   silently renders as nothing through html2canvas — the donut in earlier
   builds was blank in every exported file — so nothing here relies on it.
   ============================================================== */
/* Chart colours draw from the same five-step scale, so a bar in a chart and a
   pill in a table beside it never disagree about what amber means. */
var CH = { teal:'#149C8B', navy:'#1F6FB2', navy2:'#2E6BB8', amber:'#D69A0E',
           gold:'#E2703A', red:'#C0392B', green:'#149C8B', grey:'#C9CFD8', ink:'#1B2430' };

function chNum(v){ return (v==null || isNaN(v)) ? null : Number(v); }
function chMax(a){ var m = 0; a.forEach(function(x){ if(chNum(x)!=null) m = Math.max(m, Math.abs(Number(x))); }); return m || 1; }
/* A chart with nothing plottable must draw nothing at all. Returning an empty
   SVG instead left a full-height blank rectangle holding space in the middle of
   the page — which is what put a chart-shaped hole above the cash-flow table
   when a payload carried no FY24 figures and no investing or financing lines. */
function chHasData(){
  for(var i = 0; i < arguments.length; i++){
    var a = arguments[i];
    if(!Array.isArray(a)) continue;
    for(var j = 0; j < a.length; j++){ if(chNum(a[j]) != null) return true; }
  }
  return false;
}

/* Column chart with a value label on each bar. Negative values drop below the axis. */
function chartColumns(labels, values, opts){
  opts = opts || {};
  if(!chHasData(values)) return '';
  var W = opts.w || 520, H = opts.h || 150, pad = 22;
  var vals = values.map(chNum);
  var hasNeg = vals.some(function(v){ return v != null && v < 0; });
  var mx = chMax(vals);
  var n = vals.length || 1;
  var slot = (W - pad*2) / n, bw = Math.min(slot*0.58, 46);
  var zeroY = hasNeg ? H*0.62 : H - 26;
  var avail = hasNeg ? Math.min(zeroY - 16, H - zeroY - 16) : zeroY - 16;
  var bars = '', labs = '';
  vals.forEach(function(v, i){
    var x = pad + slot*i + slot/2;
    if(v == null){
      labs += '<text x="'+x.toFixed(1)+'" y="'+(H-8)+'" font-size="10" fill="'+CH.grey+'" text-anchor="middle">—</text>';
      return;
    }
    var h = Math.abs(v)/mx*avail;
    var y = v >= 0 ? zeroY - h : zeroY;
    var col = opts.colour || (v < 0 ? CH.red : CH.teal);
    bars += '<rect x="'+(x-bw/2).toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+bw.toFixed(1)
         +'" height="'+Math.max(h,1.5).toFixed(1)+'" rx="2" fill="'+col+'"/>';
    bars += '<text x="'+x.toFixed(1)+'" y="'+(v>=0 ? y-5 : y+h+13).toFixed(1)
         +'" font-size="11" font-weight="700" fill="'+CH.ink+'" text-anchor="middle">'
         + e(opts.fmt ? opts.fmt(v) : n2(v)) + '</text>';
  });
  labels.forEach(function(t, i){
    var x = pad + slot*i + slot/2;
    labs += '<text x="'+x.toFixed(1)+'" y="'+(H-6)+'" font-size="10.5" fill="'+CH.ink+'" text-anchor="middle">'+e(S(t))+'</text>';
  });
  return '<div class="ch"><svg viewBox="0 0 '+W+' '+H+'" width="100%" height="'+H+'" preserveAspectRatio="xMidYMid meet">'
    + '<line x1="'+pad+'" y1="'+zeroY+'" x2="'+(W-pad)+'" y2="'+zeroY+'" stroke="'+CH.grey+'" stroke-width="1"/>'
    + bars + labs + '</svg></div>';
}

/* Columns plus a line on a second scale — revenue bars with a margin line. */
function chartColumnsLine(labels, bars, line, opts){
  opts = opts || {};
  if(!chHasData(bars, line)) return '';
  var W = opts.w || 520, H = opts.h || 165, pad = 24;
  var bv = bars.map(chNum), lv = line.map(chNum);
  var bmx = chMax(bv), lmx = chMax(lv);
  var n = bv.length || 1, slot = (W - pad*2)/n, bw = Math.min(slot*0.5, 40);
  var base = H - 28, top = 24, avail = base - top;
  var out = '', pts = [];
  bv.forEach(function(v,i){
    var x = pad + slot*i + slot/2;
    if(v == null) return;
    var h = Math.abs(v)/bmx*avail*0.92;
    out += '<rect x="'+(x-bw/2).toFixed(1)+'" y="'+(base-h).toFixed(1)+'" width="'+bw.toFixed(1)
        +'" height="'+Math.max(h,1.5).toFixed(1)+'" rx="2" fill="'+(opts.barColour||CH.navy2)+'"/>';
    out += '<text x="'+x.toFixed(1)+'" y="'+(base-h-5).toFixed(1)+'" font-size="10.5" font-weight="700" fill="'
        + CH.ink+'" text-anchor="middle">'+e(opts.barFmt?opts.barFmt(v):n2(v))+'</text>';
  });
  lv.forEach(function(v,i){
    if(v == null) return;
    var x = pad + slot*i + slot/2;
    var y = base - (v/lmx)*avail*0.68 - 6;
    pts.push([x,y]);
  });
  if(pts.length > 1){
    out += '<polyline points="'+pts.map(function(q){ return q[0].toFixed(1)+','+q[1].toFixed(1); }).join(' ')
        + '" fill="none" stroke="'+(opts.lineColour||CH.gold)+'" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>';
    pts.forEach(function(q,i){
      out += '<circle cx="'+q[0].toFixed(1)+'" cy="'+q[1].toFixed(1)+'" r="4" fill="'+(opts.lineColour||CH.gold)+'"/>';
      out += '<text x="'+q[0].toFixed(1)+'" y="'+(q[1]-9).toFixed(1)+'" font-size="9.5" fill="'+(opts.lineColour||CH.gold)
          + '" text-anchor="middle">'+e(opts.lineFmt?opts.lineFmt(lv[i]):n2(lv[i]))+'</text>';
    });
  }
  labels.forEach(function(t,i){
    var x = pad + slot*i + slot/2;
    out += '<text x="'+x.toFixed(1)+'" y="'+(H-8)+'" font-size="10.5" fill="'+CH.ink+'" text-anchor="middle">'+e(S(t))+'</text>';
  });
  return '<div class="ch"><svg viewBox="0 0 '+W+' '+H+'" width="100%" height="'+H+'" preserveAspectRatio="xMidYMid meet">'
    + '<line x1="'+pad+'" y1="'+base+'" x2="'+(W-pad)+'" y2="'+base+'" stroke="'+CH.grey+'" stroke-width="1"/>'
    + out + '</svg></div>';
}

/* Donut, drawn as a stroked circle because conic-gradient does not rasterise. */
function chartDonut(parts, opts){
  opts = opts || {};
  var size = opts.size || 132, R = size*0.38, C = 2*Math.PI*R, cx = size/2, cy = size/2;
  var total = parts.reduce(function(a,x){ return a + (Number(x.value)||0); }, 0) || 1;
  var acc = 0, rings = '';
  parts.forEach(function(x){
    var frac = (Number(x.value)||0)/total;
    rings += '<circle cx="'+cx+'" cy="'+cy+'" r="'+R.toFixed(1)+'" fill="none" stroke="'+x.colour
          + '" stroke-width="'+(size*0.20).toFixed(1)+'" stroke-dasharray="'+(C*frac).toFixed(2)+' '+C.toFixed(2)
          + '" stroke-dashoffset="'+(-C*acc).toFixed(2)+'" transform="rotate(-90 '+cx+' '+cy+')"/>';
    acc += frac;
  });
  var centre = opts.centre
    ? '<text x="'+cx+'" y="'+(cy+2)+'" font-size="'+(size*0.15).toFixed(0)+'" font-weight="700" fill="'
      + CH.ink+'" text-anchor="middle">'+e(opts.centre)+'</text>'
      + (opts.centreSub ? '<text x="'+cx+'" y="'+(cy+size*0.15).toFixed(0)+'" font-size="'+(size*0.085).toFixed(0)
         +'" fill="'+CH.grey+'" text-anchor="middle">'+e(opts.centreSub)+'</text>' : '')
    : '';
  return '<svg viewBox="0 0 '+size+' '+size+'" width="'+size+'" height="'+size+'">'+rings+centre+'</svg>';
}

/* Horizontal comparison bars — the subject highlighted against its peers. */
function chartPeerBars(rows, opts){
  opts = opts || {};
  var mx = chMax(rows.map(function(r){ return r.value; }));
  return '<div class="chbars">' + rows.map(function(r){
    var v = chNum(r.value);
    var w = v == null ? 0 : Math.abs(v)/mx*100;
    return '<div class="chbar'+(r.me?' me':'')+'">'
      + '<span class="cl">'+e(S(r.label))+'</span>'
      + '<span class="ct"><i style="width:'+w.toFixed(1)+'%;background:'
      + (r.me ? CH.gold : CH.navy2)+'"></i></span>'
      + '<span class="cv en">'+e(v==null?'—':(opts.fmt?opts.fmt(v):n2(v)))+'</span></div>';
  }).join('') + '</div>';
}

/* Scenario ladder: bear / base / bull against the issue price. */
function chartLadder(cases, issuePrice, lang){
  var vals = cases.map(function(c){ return chNum(c.value_per_share != null ? c.value_per_share : c.fair_value); });
  var all = vals.concat([chNum(issuePrice)]).filter(function(x){ return x != null; });
  if(!all.length) return '';
  var lo = Math.min.apply(null, all)*0.9, hi = Math.max.apply(null, all)*1.05;
  var span = (hi - lo) || 1;
  var W = 520, H = 130, pad = 28, base = H - 24;
  var slot = (W - pad*2)/(cases.length || 1);
  var out = '';
  var ipY = base - ((chNum(issuePrice) - lo)/span)*(base - 26);
  if(chNum(issuePrice) != null){
    out += '<line x1="'+pad+'" y1="'+ipY.toFixed(1)+'" x2="'+(W-pad)+'" y2="'+ipY.toFixed(1)
        + '" stroke="'+CH.gold+'" stroke-width="2" stroke-dasharray="6 4"/>'
        + '<text x="'+(W-pad)+'" y="'+(ipY-6).toFixed(1)+'" font-size="10" fill="'+CH.gold
        + '" text-anchor="end">'+e(L(lang,'issue_at'))+' '+n(issuePrice)+'</text>';
  }
  cases.forEach(function(c,i){
    var v = vals[i]; if(v == null) return;
    var x = pad + slot*i + slot/2;
    var y = base - ((v - lo)/span)*(base - 26);
    var col = /bear/i.test(S(c.case)) ? CH.red : /bull/i.test(S(c.case)) ? CH.green : CH.navy2;
    out += '<rect x="'+(x-26)+'" y="'+y.toFixed(1)+'" width="52" height="'+(base-y).toFixed(1)+'" rx="3" fill="'+col+'" fill-opacity="0.85"/>'
        + '<text x="'+x+'" y="'+(y-6).toFixed(1)+'" font-size="11.5" font-weight="700" fill="'+CH.ink
        + '" text-anchor="middle">₹'+n(v)+'</text>'
        + '<text x="'+x+'" y="'+(H-6)+'" font-size="10.5" fill="'+CH.ink+'" text-anchor="middle">'+e(A(lang,c.case))+'</text>';
  });
  return '<div class="ch"><svg viewBox="0 0 '+W+' '+H+'" width="100%" height="'+H+'" preserveAspectRatio="xMidYMid meet">'
    + '<line x1="'+pad+'" y1="'+base+'" x2="'+(W-pad)+'" y2="'+base+'" stroke="'+CH.grey+'" stroke-width="1"/>'
    + out + '</svg></div>';
}

/* Radar over the seven scoring blocks. */

/* Simple horizontal gauge for a 0-100 score. */
/* The total-score gauge.

   It was an SVG drawn across the full width of its column while the seven
   category bars underneath ran only between the label and the value columns —
   so the total sat visibly narrower than the bars it totals. Insetting the SVG
   fixed the alignment and broke the caption instead: the viewBox is 520 wide,
   the inset column is under 200, and the type scaled down with it.

   So it is not an SVG any more. It is a `.bar` row like the seven beneath it,
   with the five bands painted into the track — same label column, same track,
   same value column, aligned by construction rather than by arithmetic that
   has to be kept in step by hand. */
function chartGauge(value, lang){
  var v = Math.max(0, Math.min(100, Number(value) || 0));
  var bands = [[0,35,PAL5_HEX[0]],[35,50,PAL5_HEX[1]],[50,65,PAL5_HEX[2]],
               [65,80,PAL5_HEX[3]],[80,100,PAL5_HEX[4]]];
  /* The geometry is written inline as well as in the stylesheet. This is one of
     the four charts the rasteriser test renders on its own, outside the
     document, exactly as html2canvas sees it when a page is turned into a PNG —
     and a shape that depends entirely on a class it cannot see comes out blank.
     The values are the same as the rules; the rules keep the printed document
     consistent, these keep the drawing self-contained. */
  var track = bands.map(function(bd){
    return '<i class="gb" style="position:absolute;top:0;bottom:0;opacity:.30;left:' + bd[0]
      + '%;width:' + (bd[1]-bd[0]) + '%;background:' + bd[2] + '"></i>';
  }).join('');
  return '<div class="bar gaugebar" style="display:flex;align-items:center;gap:2.5mm">'
    /* `total_score` is already defined further down the label table —
       "Total Score By Section" — and the later definition wins, so the
       existing one is used rather than a second key of the same name. */
    + '<div class="bl" style="flex:0 0 40mm">' + e(L(lang, 'total_score')) + '</div>'
    + '<div class="bt" style="position:relative;flex:1;height:4.6mm;border-radius:.8mm">' + track
      + '<div class="bf" style="position:absolute;top:0;bottom:0;left:0;border-radius:.8mm 0 0 .8mm;'
        + 'width:' + v.toFixed(1) + '%;background:' + ragBarHex(v) + '"></div>'
      + '<div class="gmark" style="left:' + v.toFixed(1) + '%"></div>'
    + '</div>'
    + '<div class="bv en" style="flex:0 0 16mm;text-align:right;font-weight:800">'
      + v.toFixed(1) + ' / 100</div></div>';
}
function bandColourHex(v){ v=Number(v)||0;
  return v>=75?CH.green:v>=65?CH.teal:v>=55?CH.amber:v>=45?CH.gold:CH.red; }

/* Waterfall for use of proceeds. */
function chartWaterfall(items, lang){
  if(!items.length) return '';
  if(!chHasData(items.map(function(x){ return x.amount_cr; }))) return '';
  var W = 520, H = 150, pad = 20, base = H - 34;
  var mx = chMax(items.map(function(x){ return x.amount_cr; }));
  var slot = (W - pad*2)/items.length, bw = Math.min(slot*0.6, 54);
  var out = '';
  items.forEach(function(x,i){
    var v = chNum(x.amount_cr); if(v == null) return;
    var h = Math.abs(v)/mx*(base-30);
    var cx2 = pad + slot*i + slot/2;
    out += '<rect x="'+(cx2-bw/2).toFixed(1)+'" y="'+(base-h).toFixed(1)+'" width="'+bw.toFixed(1)
        + '" height="'+Math.max(h,2).toFixed(1)+'" rx="2" fill="'+CH.navy2+'"/>'
        + '<text x="'+cx2.toFixed(1)+'" y="'+(base-h-5).toFixed(1)+'" font-size="10.5" font-weight="700" fill="'
        + CH.ink+'" text-anchor="middle">'+n(v)+'</text>';
    var words = S(tr(items[i].__p||{}, lang, x.use)).split(/\s+/).slice(0,3).join(' ');
    out += '<text x="'+cx2.toFixed(1)+'" y="'+(base+14)+'" font-size="8.5" fill="'+CH.ink
        + '" text-anchor="middle">'+e(words)+'</text>';
  });
  return '<div class="ch"><svg viewBox="0 0 '+W+' '+H+'" width="100%" height="'+H+'" preserveAspectRatio="xMidYMid meet">'
    + '<line x1="'+pad+'" y1="'+base+'" x2="'+(W-pad)+'" y2="'+base+'" stroke="'+CH.grey+'" stroke-width="1"/>'
    + out + '</svg></div>';
}

/* Heat row for a sensitivity grid. */
function chartHeat(cols, rows, lang){
  if(!rows.length) return '';
  var all = [];
  rows.forEach(function(r){ arr(r.cells).forEach(function(c){ var v=chNum(c); if(v!=null) all.push(v); }); });
  if(!all.length) return '';
  var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = (hi-lo)||1;
  /* Five bands, matching the score scale exactly, so a cell in this grid means
     the same thing as a bar of the same colour anywhere else in the report. */
  function col(v){ return PAL5_HEX[step5(((v-lo)/span)*100)]; }
  return '<table class="chheat"><thead><tr><th></th>'
    + cols.map(function(c){ return '<th>'+e(S(c))+'</th>'; }).join('')+'</tr></thead><tbody>'
    + rows.map(function(r){
        return '<tr><th>'+e(S(r.label))+'</th>'
          + arr(r.cells).map(function(c){
              var v = chNum(c);
              return '<td style="background:'+(v==null?CH.grey:col(v))+';color:#fff">'+(v==null?'—':n(v))+'</td>'; }).join('')
          + '</tr>'; }).join('')
    + '</tbody></table>';
}
function n2(v){ return n(v, Math.abs(Number(v))<100 ? 1 : 0); }


/* Pull a numeric series out of financials.rows by matching its label. */
function rowSeries(f, re){
  var hit = arr(f.rows).filter(function(r){ return re.test(S(r.label)); })[0];
  return hit ? arr(hit.values).map(function(v){ return (v==null||isNaN(v))?null:Number(v); }) : [];
}
function chartLegend(items){
  return '<div class="chleg">'+items.map(function(x){
    return '<span><i style="background:'+x.colour+'"></i>'+e(x.label)+'</span>'; }).join('')+'</div>';
}
/* Revenue columns with the profit line over them — the single most useful
   picture in the whole document, and it replaces reading three table rows. */
function chartFinancials(p, lang){
  var f = p.financials||{};
  var years = arr(f.years).length ? arr(f.years) : ['FY24','FY25','FY26'];
  var rev = rowSeries(f, /revenue|turnover/i);
  var pat = rowSeries(f, /profit after tax|\bPAT\b|net profit/i);
  if(!rev.filter(function(x){return x!=null;}).length) return '';
  var out = chartColumnsLine(years, rev, pat, {
    barColour:'#2E6BB8', lineColour:'#E08A1E',
    barFmt:function(v){ return n(v,0); }, lineFmt:function(v){ return n(v,0); } });
  return out + chartLegend([{ label:L(lang,'revenue_lbl'), colour:'#2E6BB8' },
                            { label:L(lang,'pat_lbl'), colour:'#E08A1E' }]);
}
/* Peer multiple comparison with the subject highlighted. */
function chartPeers(p, lang){
  var f = p.financials||{}, pr = f.peers||{};
  var rows = [];
  if(Array.isArray(pr.rows) && pr.rows.length){
    var cols = arr(pr.columns).map(function(c){ return S(c).toLowerCase(); });
    var peIx = cols.findIndex(function(c){ return /p\/e|pe/.test(c); });
    if(peIx > 0){
      pr.rows.forEach(function(r){
        var cells = arr(r.cells);
        rows.push({ label:S(cells[0]), value:parseFloat(String(cells[peIx]).replace(/[^\d.\-]/g,'')),
                    me:!!r.is_subject });
      });
    }
  } else if(Array.isArray(f.peers)){
    f.peers.forEach(function(x){ rows.push({ label:S(x.name), value:chNum(x.pe), me:!!x.is_subject }); });
  }
  rows = rows.filter(function(r){ return r.value != null && !isNaN(r.value); });
  if(rows.length < 2) return '';
  return chartPeerBars(rows, { fmt:function(v){ return n(v,1)+'×'; } });
}

/* ==================== INSTITUTIONAL RESEARCH REPORT ====================
   The long-form edition: all 30 research sections at full depth, rendered
   from the same imported payload as every other document. Sections are
   emitted as self-contained blocks and packed into pages by measurement, so
   Gujarati — which runs materially longer than English — paginates itself
   instead of being squeezed or clipped.
   ===================================================================== */
function irSec(no, title, body){
  return '<div class="ir-blk">' + sec(no, title) + body + '</div>';
}
function irNote(t){ return t ? '<div class="note">'+e(t)+'</div>' : ''; }
function irNone(lang){ return '<div class="note mut">'+e(L(lang,'ir_none'))+'</div>'; }
function irList(items){
  if(!items.length) return '';
  return '<ul class="ir-ul">'+items.map(function(x){ return '<li>'+x+'</li>'; }).join('')+'</ul>';
}

/* What could not be verified — the longest list in the report.

   It ran to twenty-odd items set one per full-width line, which spread section
   46 over four pages with three of them mostly blank. Two things fix it: the
   list is set in two columns, which halves its height, and each line is cleaned
   of the payload path the model tends to prefix it with. "deep.quarterly:
   Indian RHPs rarely publish a quarterly split" is a note to a developer, not
   to a reader; the reader wants the sentence. */
function missingList(p, lang, src){
  var rows = arr(src.missing);
  if(!rows.length) return '';
  var clean = function(t){
    t = S(tr(p, lang, t));
    /* a leading dotted path, with or without a trailing colon */
    t = t.replace(/^[a-z_]+(?:\.[a-z_]+){1,4}(?:\[\])?\s*:\s*/i, '');
    /* and a bare field name used as a label */
    t = t.replace(/^[a-z_]{3,}(?:_[a-z]+)+\s*:\s*/i, '');
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  return '<div class="mut" style="margin-top:2mm"><b>' + e(L(lang, 'ir_missing')) + '</b></div>'
    + '<ul class="ir-ul misscols">'
    + rows.map(function(x){ return '<li>' + e(clean(x)) + '</li>'; }).join('')
    + '</ul>';
}

/* ================= THE PACKER, SHARED BY EVERY LONG DOCUMENT =================

   The institutional report reads well because it does not lay itself out on
   fixed pages. Every section is a block; the blocks are poured into page two
   and then drained forward until each page is full, the document grows a fresh
   page when it runs out, and empty shells are removed at the end. That is why
   it has no half-empty pages and one uniform type size throughout.

   The company report and the executive summary were built the other way — one
   section per fixed page shell — which is why a short section left most of a
   page blank and every document set its own type size. This function is that
   machinery, lifted out so all three can share it.

   cfg: { B, TITLES, tocPage, runHead, docName, shellTitle, seedPages, extraCss }
*/
/* Turn a document written as one long run of sections into the blocks the
   packer wants.

   The institutional report was written block-by-block from the start. The
   company report and the executive summary were written as pages, and rewriting
   thirty sections by hand to gain proper pagination would be a large edit with
   nothing to show for it but risk. They emit the same markup, so the blocks can
   be recovered from it: sec() opens every section with a known rule, and a
   group heading always immediately precedes the section it introduces — so a
   heading found at the tail of one piece belongs to the head of the next. */
function blocksFromBody(html){
  var B = [], TITLES = [];
  html = String(html).replace(/<div class="grow"><\/div>/g, '');
  var GRP = /<div class="ir-grp"[\s\S]*?<\/div><\/div>\s*$/;
  var pieces = html.split('<div class="sec">');
  /* anything before the first section belongs with the first one */
  var carry = pieces.shift() || '', seq = 0;
  pieces.forEach(function(piece){
    var full = '<div class="sec">' + piece;
    var g = full.match(GRP), nextCarry = '';
    if(g){ nextCarry = g[0]; full = full.slice(0, full.length - g[0].length); }

    /* a heading carried in from the previous piece opens this block, and also
       opens a group in the contents */
    if(carry && /ir-grp/.test(carry)){
      var ht = carry.match(/<div class="ir-grph">([\s\S]*?)<\/div>/);
      if(ht) TITLES.push({ heading: ht[1].replace(/<[^>]*>/g, '').trim() });
    }
    /* The whole carry opens this block, not just its group heading.

       Only the GRP match was kept, so anything else sitting before a section —
       the opening narrative, a pillar bridge — was silently discarded. The
       comment at the top of this function always said the carry belongs with
       the first section; the code kept one substring of it. A group heading
       still has to come last so the contents can find it, so the remainder is
       emitted first and the heading after it. */
    var head = carry.match(GRP);
    var groupOpen = head ? head[0] : '';
    var rest = head ? carry.slice(0, carry.length - head[0].length) : carry;
    /* A carry of nothing but whitespace is not content. */
    var open = (/\S/.test(rest.replace(/<[^>]*>/g, '')) || /<(svg|table|img)/i.test(rest))
      ? rest + groupOpen : groupOpen;

    var m = full.match(/<span class="no en">([^<]*)<\/span><span class="ti">([^<]*)<\/span>/);
    var title = m ? m[2].trim() : '';
    /* Numbered in the order they survive. The builders carry hard-coded
       numbers, which went stale the moment a section was removed — the
       contents would have read 08, 09, 10, 12. */
    var no = '';
    if(m){
      seq++;
      no = (seq < 10 ? '0' : '') + seq;
      full = full.replace(/<span class="no en">[^<]*<\/span>/, '<span class="no en">' + no + '</span>');
    }
    if(no) TITLES.push({ no: no, title: title });
    /* Back matter is set small. Method, glossary, sources and the list of gaps
       are reference, not argument: a published report prints them at footnote
       size so they are there to consult without taking the page from the
       research. */
    var fine = /^(Method|Glossary|Gaps in This Research|Sources|References|How to Read This|Where the Sources Disagreed|Disclosures?|Not Scored)$/i.test(title)
      ? ' fine' : '';
    B.push('<div class="ir-blk' + fine + '"' + (no ? ' id="s' + no + '"' : '') + '>'
           + open + full + '</div>');
    carry = nextCarry;
  });
  return { B: B, TITLES: TITLES };
}

/* The masthead every long document opens with, without the sections that used
   to be welded to it. Contents follows underneath. */
function coverHead(p, lang, docTitleKey, titleFontPt){
  var m = p.meta || {}, v = p.verdict || {}, sc = v.scores || {}, bands = v.score_bands || {};
  return '<div style="height:3mm"></div>'
    + '<div class="eyebrow en">' + EN(e(L('en', docTitleKey))) + ' &nbsp;·&nbsp; '
      + e(A(lang, m.ipo_type || 'Mainboard')) + ' &nbsp;·&nbsp; ' + e(L(lang, 'india')) + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:' + (titleFontPt || 19) + 'pt">'
      + EN(e(m.company || '')) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + sectorHtml(p, lang)
      + (m.sector ? ' &nbsp;·&nbsp; ' : '') + e(dmy(m.analysis_datetime)) + '</div>'
    + provStamp(p, lang)
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + '<div class="vb"><div class="h">' + e(L(lang, 'verdict_h')) + '</div><div class="c">'
      + '<div class="v">' + e(pick(p, lang, 'verdict.headline', v.headline)) + '</div>'
      + '<div class="lead" style="margin-top:2mm">'
      + e(pick(p, lang, 'verdict.one_liner', v.one_liner)) + '</div></div></div>'
    + '<div class="tiles" style="margin-top:4mm">'
      + [['ipo_quality','/100'],['long_term','/100'],['listing_gain','/100']].map(function(t){
          return '<div class="tile"><div class="k">' + e(L(lang, t[0])) + '</div><div class="v">'
            + n(sc[t[0]], 1) + '<small>' + t[1] + '</small></div><div class="s">'
            + e(A(lang, bands[t[0]] || bandOf(sc[t[0]]))) + '</div></div>';
        }).join('')
      + gmpTile(p.ipo || {}, lang)
      + '<div class="tile"><div class="k">' + e(L(lang, 'allocation')) + '</div><div class="v">'
        + e(v.allocation_band || '—') + '</div><div class="s">' + e(L(lang, 'of_portfolio'))
        + '</div></div>'
    + '</div>';
}

/* The contents list, with the page number filled in after the blocks settle. */
function tocList(TITLES){
  return '<div class="ir-toc">' + TITLES.map(function(t){
      return t.heading
        ? '<div class="ir-toc-grp">' + e(t.heading) + '</div>'
        : '<a class="ir-toc-row" href="#s' + t.no + '"><span class="en">' + t.no + '</span>'
          + '<b>' + e(t.title) + '</b><i class="ir-toc-pg en" data-for="s' + t.no + '"></i></a>';
    }).join('') + '</div>';
}

function readerDoc(cfg){
  var css = (cfg.extraCss || '')
    + '\nhtml,body{background:#fff!important;}'
    + '\n.reader{max-width:780px;margin:0 auto;padding:18px 16px 40px;font-size:15px;line-height:1.55;}'
    + '\n.reader table{display:block;overflow-x:auto;max-width:100%;font-size:13px;}'
    + '\n.reader svg,.reader img{max-width:100%;height:auto;}'
    + '\n.reader figure{margin:14px 0;}'
    + '\n.reader .ir-pair{display:block!important;}'
    + '\n.reader .ir-pair > .ir-rail,.reader .ir-pair > .ir-prose{width:auto!important;}'
    + '\n.reader-foot{max-width:780px;margin:0 auto 30px;padding:0 16px;font-size:12px;color:#666;}';
  var body = '<main class="reader">' + (cfg.leadIn ? '<header>' + cfg.leadIn + '</header>' : '') + cfg.B.join('') + '</main>'
    + '<div class="reader-foot">' + e(S(cfg.docName)) + ' · web version · ' + e(dmy(new Date().toISOString())) + '</div>';
  return shell(cfg.shellTitle + ' (web)', 'reader-body', body, css)
    .replace('<meta name="viewport" content="width=794, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1">')
    .replace('<!--FIT-->', '');
}

function packDoc(p, lang, cfg){
  var B = cfg.B, TITLES = cfg.TITLES;
  /* Build 43: the same document as one responsive web page, for reading on a
     phone or putting online — no A4 pages, no paginator, tables that scroll. */
  if(p && p.reader) return readerDoc(cfg);
  /* Two shapes. A long report gives page one entirely to the contents, and the
     blocks start on page two. A short one — the executive summary is four to
     six pages — cannot afford a page of contents, so its masthead sits at the
     top of page one and the blocks begin underneath it. `packFrom` is which
     page the packer starts draining from. */
  var lead = cfg.leadIn ? 1 : 0;
  var shells, first;
  if(lead){
    shells = page(p, 1, 25, cfg.runHead,
      '<div class="ir-lead">' + cfg.leadIn + '</div>'
      + '<div class="ir-box">' + B.join('') + '</div><div class="grow"></div>',
      lang, cfg.docName);
    first = 2;
  } else {
    shells = page(p, 1, 25, cfg.runHead,
      '<div class="ir-toc-page">' + (cfg.tocPage || '') + '</div>'
      + '<div class="ir-toc" data-toc></div><div class="grow"></div>',
      lang, cfg.docName);
    first = 2;
  }
  /* Contents, then — where there is one — the tear sheet ahead of it.

     Contents used to be page one without exception, on the reasoning that a
     reader opening a forty-page document should see what is in it first. That
     is true of a reference manual and false of a research report: every
     benchmark report opens on a tear sheet, because the reader's first
     question is what the company is worth, not what is in the document. So the
     tear sheet takes page one where the document has one, and contents follows
     it. A document with no single subject — the sector study — keeps contents
     first, because there is no company to summarise. */
  /* Build 26: a short document may go without a contents page. The Update
     Comparison Summary is four to seven pages, and a whole first page of
     contents was a page of white before the reader reached anything. */
  if(!cfg.noContents){
    shells = page(p, 1, 25, cfg.runHead,
        '<div class="ir-toc" data-toc></div><div class="grow"></div>',
        lang, cfg.docName)
      + shells;
  }
  if(cfg.tearSheet){
    shells = page(p, 1, 25, cfg.runHead,
        '<div class="ir-tear">' + cfg.tearSheet + '</div><div class="grow"></div>',
        lang, cfg.docName)
      + shells;
  }

  for(var i = first; i <= cfg.seedPages; i++){
    shells += page(p, i, 25, cfg.runHead,
      '<div class="ir-box">' + (!lead && i === 2 ? B.join('') : '') + '</div><div class="grow"></div>',
      lang, cfg.docName);
  }

  var CSS2 = (cfg.extraCss || '')
    /* Prose column beside a figure rail — the layout the reference reports
       use on every body page. The rail is the narrower of the two: a chart
       reads fine at 36% of the measure, a paragraph does not. min-width:0 on
       both is what stops a wide table in the rail from pushing the prose
       column off the page instead of shrinking. */
    + '\n.ir-pair{ display:flex; gap:4.5mm; align-items:flex-start;'
      + ' break-inside:avoid; -webkit-column-break-inside:avoid; }\n'
    + '.ir-pair > .ir-prose{ flex:1 1 60%; min-width:0; }\n'
    + '.ir-pair > .ir-sub, .ir-pair .ir-sub{ margin-bottom:0; }\n'
    + '.ir-pair > .ir-rail{ flex:0 0 36%; min-width:0; }\n'
    + '.ir-pair > .ir-rail > *{ max-width:100%; }\n'
    /* A table built for the full measure does not fit 36% of it. table-layout
       alone is not enough: one long unbroken cell value still pushes the
       column wider than its box, which is how labels ended up outside the
       page edge. The rail's type steps down and long values are allowed to
       break, so the table shrinks instead of the column growing. */
    + '.ir-pair > .ir-rail table{ width:100%; table-layout:fixed; }\n'
    + '.ir-pair > .ir-rail table, .ir-pair > .ir-rail td, .ir-pair > .ir-rail th{'
      + ' font-size:calc(var(--body) - 0.7pt); }\n'
    + '.ir-pair > .ir-rail td, .ir-pair > .ir-rail th{'
      + ' overflow-wrap:anywhere; word-break:break-word; }\n'
    + '.ir-pair > .ir-rail svg{ max-width:100%; height:auto; }\n'
    /* A section's own inner box was sized for the full measure and carries the
       table that would not shrink. Nothing inside the rail may be wider than
       the rail. */
    + '.ir-pair > .ir-rail *{ max-width:100%; }\n'
    + '.ir-pair > .ir-rail .ir-box{ min-width:0; width:100%; }\n'
    + '.ir-pair > .ir-prose > *:first-child{ margin-top:0; }\n'
    + '.ir-pair > .ir-rail > *:first-child{ margin-top:0; }\n'
    /* A row must never be divided by a page break. When one was, the label
       column collapsed to its minimum width and the two halves of the row were
       laid on top of each other — the "Evidence it exists" cell in the moat
       table came out as a column of single letters overlapping the value
       beside it. */
    + '\n.ir-blk tr{ break-inside:avoid; -webkit-column-break-inside:avoid;'
      + ' page-break-inside:avoid; }\n'
    /* A label-and-reading table gets a fixed label column. Without one the
       label column is sized from its content, and a long value squeezes it to
       nothing. */
    + '.ir-blk table.kv{ table-layout:fixed; width:100%; }\n'
    + '.ir-blk table.kv td:first-child, .ir-blk table.kv th:first-child{'
      + ' width:30%; overflow-wrap:anywhere; }\n'
    /* A heading is never the last thing on a page. It used to be left behind
       with its table on the next, which reads as a heading over nothing. */
    + '.ir-blk .sec{ break-after:avoid; -webkit-column-break-after:avoid;'
      + ' page-break-after:avoid; }\n'
    + '\n.storybox{ border:0.6pt solid var(--rule); border-left:3pt solid var(--gold);'
      + ' background:var(--paper2, transparent); padding:3mm 3.5mm; margin:3mm 0 4mm;'
      + ' break-inside:avoid; -webkit-column-break-inside:avoid; }\n'
    + '.storyh{ font-size:10.5pt; font-weight:800; letter-spacing:-.01em; margin-bottom:2mm; }\n'
    + '.storyp{ font-size:var(--body); line-height:var(--bodyline); margin:0 0 2mm; }\n'
    + '.storyp:last-child{ margin-bottom:0; }\n'
    /* The pillar bridge is one line of orientation, not a box competing with
       the pillar heading above it. */
    + '.bridgebox{ margin:0 0 3mm; }\n'
    /* The tear sheet. Two columns here are right where they were wrong
       everywhere else: this page is built from short blocks of equal weight,
       not from continuous prose interleaved with wide tables. */
    + '.tearsheet{ font-size:var(--body); line-height:var(--bodyline); }\n'
    + '.ts-head{ border-bottom:1.6pt solid var(--gold); padding-bottom:2mm; margin-bottom:3mm; }\n'
    + '.ts-name{ font-size:19.2pt; font-weight:800; letter-spacing:-.02em; line-height:1.1; }\n'
    + '.ts-sub{ font-size:9.5pt; color:var(--ink3); margin-top:1mm; }\n'
    + '.ts-stance{ border-left:2.4pt solid var(--gold); padding:1.6mm 0 1.6mm 3mm;'
      + ' margin:0 0 3mm; font-size:10.8pt; }\n'
    + '.ts-stance.ts-pos{ border-left-color:var(--pos); }\n'
    + '.ts-stance.ts-neg{ border-left-color:var(--neg); }\n'
    + '.ts-tiles{ display:flex; gap:3mm; margin:0 0 4mm; }\n'
    + '.ts-tile{ flex:1 1 0; min-width:0; border:0.6pt solid var(--line);'
      + ' border-radius:1.4mm; padding:2mm 2.4mm; }\n'
    + '.ts-k{ font-size:8.2pt; font-weight:800; letter-spacing:.06em;'
      + ' text-transform:uppercase; color:var(--ink3); }\n'
    + '.ts-v{ font-size:16.6pt; font-weight:800; letter-spacing:-.02em; margin-top:.6mm;'
      + ' font-variant-numeric:tabular-nums; }\n'
    + '.ts-v.ts-pos{ color:var(--pos); } .ts-v.ts-neg{ color:var(--neg); }\n'
    + '.ts-s{ font-size:7.9pt; color:var(--mut); margin-top:.6mm; line-height:1.3; }\n'
    + '.ts-cols{ display:flex; gap:6mm; align-items:flex-start; }\n'
    + '.ts-col{ flex:1 1 50%; min-width:0; }\n'
    + '.ts-sec{ font-size:8.7pt; font-weight:800; letter-spacing:.06em;'
      + ' text-transform:uppercase; color:var(--ink3); margin:0 0 1.4mm;'
      + ' padding-bottom:.8mm; border-bottom:0.5pt solid var(--line); }\n'
    + '.ts-col .ts-sec{ margin-top:4mm; } .ts-col .ts-sec:first-child{ margin-top:0; }\n'
    /* The unit rides on the section label, lighter and not uppercased, so the
       reader learns what the column of figures is in without a separate line
       of furniture. */
    + '.ts-unit{ font-weight:500; letter-spacing:0; text-transform:none;'
      + ' color:var(--ink4); font-size:7.9pt; }\n'
    + '.ts-note{ font-size:7.7pt; color:var(--ink4); margin-top:1mm; }\n'
    + '.ts-th{ margin:0 0 0 4mm; padding:0; font-size:9.7pt; line-height:1.42; }\n'
    + '.ts-th li{ margin:0 0 1.6mm; padding-left:1mm; }\n'
    + '.ts-br{ margin:0 0 0 4mm; padding:0; font-size:9.2pt; line-height:1.4; color:var(--ink2); }\n'
    + '.ts-br li{ margin:0 0 1.2mm; padding-left:1mm; }\n'
    + '.ts-risk{ margin-top:4mm; border-left:2.2pt solid var(--neg); padding:1.4mm 0 1.4mm 3mm;'
      + ' font-size:9.5pt; }\n'
    + '.ts-foot{ margin-top:4mm; padding-top:2mm; border-top:0.5pt solid var(--line);'
      + ' font-size:7.9pt; color:var(--mut); line-height:1.35; }\n'
    + '.ir-tear{ padding:0; }\n'
    /* The scenario banner is the one block on the page that must not be
       skimmed past, so it is ruled on all four sides rather than on one. */
    + '.scnban{ border:1.4pt solid var(--gold); padding:2.4mm 3mm; margin:0 0 3.5mm;'
      + ' font-size:var(--body); line-height:var(--bodyline);'
      + ' break-inside:avoid; -webkit-column-break-inside:avoid; }\n'
    + '.scnban table.kv{ margin:2mm 0 1.4mm; }\n'
    + '.scnban .mut{ font-size:8.7pt; }\n'
    + '.bridgebox .storyp{ font-size:var(--body); line-height:var(--bodyline);'
      + ' color:var(--ink3); font-style:italic; }\n'
    + '\n.saybox{ border-left:2.2pt solid var(--gold); padding:1.6mm 0 1.6mm 3mm;'
      + ' margin:2.5mm 0 3mm; break-inside:avoid; -webkit-column-break-inside:avoid; }\n'
    + '.sayh{ font-size:8.4pt; font-weight:800; letter-spacing:.02em; text-transform:uppercase;'
      + ' color:var(--gold); margin-bottom:1mm; }\n'
    + '.sayt{ font-size:var(--body); line-height:var(--bodyline); }\n'
    + '\n.ir-blk{ break-inside:avoid; margin-bottom:4mm; }\n'
    + '.ir-blk:last-child{ margin-bottom:0; }\n'
    + '.ir-blk table{ margin-bottom:1.5mm; font-size:var(--body); }\n'
    + '.ir-blk td{ font-size:var(--body); line-height:var(--bodyline); }\n'
    + '.ir-blk td,.ir-blk th{ padding-top:1.7mm; padding-bottom:1.7mm; }\n'
    + 'body.gu .ir-blk td,body.gu .ir-blk th{ padding-top:1.45mm; padding-bottom:1.45mm; }\n'
    + '.ir-blk .sec{ margin:5mm 0 2.5mm; }\n'
    + '.ir-blk .ti{ font-size:10.0pt; }\n'
    + '.ir-blk .note{ font-size:var(--body); line-height:var(--bodyline); margin-top:2mm; }\n'
    /* Everything a section can put on the page, at one size. The sections were
       written at different times and each set its own, which is why a table on
       one page read smaller than the same table on the next. */
    + '.ir-blk, .ir-blk p, .ir-blk li, .ir-blk .mut, .ir-blk .bar, .ir-blk .chbar,'
      + ' .ir-blk .fig-t, .ir-blk .fig-s, .ir-blk .fig .fig-n, .ir-blk .fig-l,'
      + ' .ir-blk .ir-score, .ir-blk .ir-score td, .ir-blk .sc2row'
      + '{ font-size:var(--body); line-height:var(--bodyline); }\n'
    + '.ir-blk .fig-s, .ir-blk .fig-l{ font-size:calc(var(--body) - 2.4pt); }\n'
    /* A long case runs to several paragraphs. Marking them as blocks the
       packer can divide is what stops one over-long box from being an
       indivisible slab that forces the whole document to be scaled. */
    + '.ir-blk .note p{ margin:0 0 1.8mm; }\n'
    + '.ir-blk .note p:last-child{ margin-bottom:0; }\n'
    + 'body.gu .ir-blk .note{ line-height:1.72; }\n'
    + '.ir-blk .lead{ font-size:var(--body); line-height:var(--bodyline); }\n'
    + '.ir-ul{ margin:2mm 0 2.5mm 5mm; padding:0; }\n'
    + '.ir-ul li{ margin:1.6mm 0; line-height:var(--bodyline); font-size:var(--body); }\n'
    + 'body.gu .ir-ul li{ line-height:1.75; }\n'
    + '.ir-grp{ break-inside:avoid; margin:5mm 0 1mm; }\n'
    + '.ir-grp:first-child{ margin-top:0; }\n'
    + '.ir-grph{ font-size:10.8pt; font-weight:800; letter-spacing:-.01em; color:var(--gold);'
    + ' padding-bottom:2mm; border-bottom:1.6pt solid var(--gold); }\n'
    + 'body.gu .ir-grph{ font-size:10.0pt; }\n'
    + '.ir-sub{ font-size:7.9pt; font-weight:800; color:var(--navy); letter-spacing:.03em;'
    + ' text-transform:uppercase; margin:3.5mm 0 1.5mm; }\n'
    + '.ir-toc{ margin-top:2mm; column-count:2; column-gap:8mm; }\n'
    + '.ir-toc-row{ display:flex; gap:3mm; align-items:baseline; padding:1mm 0;'
    + ' border-bottom:.4pt solid var(--rule); font-size:8.4pt; text-decoration:none; color:inherit;'
    + ' break-inside:avoid; -webkit-column-break-inside:avoid; }\n'
    + '.ir-toc-row span{ color:var(--ink4); font-weight:700; flex:0 0 6.5mm; }\n'
    + '.ir-toc-row b{ flex:1; font-weight:600; }\n'
    + '.ir-toc-row .ir-toc-pg{ font-style:normal; color:var(--ink4); font-weight:700;'
    + ' flex:0 0 6mm; text-align:right; }\n'
    + '.ir-toc.tight{ column-count:3; column-gap:5mm; font-size:7.9pt; }\n'
    + '.ir-toc.tight .ir-toc-row{ break-inside:avoid; padding:.7mm 0; }\n'    + '.ir-toc.tight .ir-toc-row b{ font-size:7.9pt; }\n'    + '.ir-toc-grp{ font-size:8.1pt; font-weight:800; color:var(--gold); letter-spacing:.02em;'
    + ' margin:3mm 0 1mm; padding-bottom:.8mm; border-bottom:1pt solid var(--gold);'
    + ' break-inside:avoid; -webkit-column-break-inside:avoid;'
    /* A group heading must never be the last thing in a column. "Financials"
       sat at the foot of the left column with its six sections at the top of
       the right one, reading as a heading over nothing. break-after keeps it
       with the row it introduces. */
    + ' break-after:avoid; -webkit-column-break-after:avoid; page-break-after:avoid; }\n'
    /* and the row that follows a heading must not be orphaned from it either */
    + '.ir-toc-grp + .ir-toc-row{ break-before:avoid; -webkit-column-break-before:avoid; }\n'
    /* A group heading takes at least two of its entries with it. One
       line under a heading at the foot of a column reads as an orphan:
       the heading belongs at the top of the next column, over the
       points it introduces. */
    + '.ir-toc-grp + .ir-toc-row + .ir-toc-row{ break-before:avoid;'
      + ' -webkit-column-break-before:avoid; }\n'
    + '.misscols{ column-count:2; column-gap:7mm; margin-top:1mm; }\n'
    + '.misscols li{ break-inside:avoid; -webkit-column-break-inside:avoid;'
    + ' margin-bottom:1.1mm; font-size:7.9pt; line-height:1.42; }\n'
    + '.ir-toc-grp:first-child{ margin-top:0; }\n'
    + '.ir-scoreblk{ margin-bottom:2.5mm; }\n'
    + '.ir-scorehd{ display:flex; justify-content:space-between; align-items:baseline;'
    + ' font-size:8.2pt; font-weight:800; color:var(--navy); padding:1.5mm 0 1mm;'
    + ' border-bottom:.8pt solid var(--navy); }\n'
    + '.ir-score{ width:100%; border-collapse:collapse; font-size:7.9pt; }\n'
    + '.ir-score td{ padding:1.3mm 2mm; border-bottom:.4pt solid var(--rule); vertical-align:top; }\n'
    + '.ir-score td.nm{ width:33mm; }\n'
    + '.ir-score td.bar-c{ width:22mm; }\n'
    + '.ir-score td.n{ text-align:right; white-space:nowrap; width:15mm; font-weight:700; }\n'
    + '.ir-score td.n .mx{ color:var(--ink4); font-weight:500; font-size:7.9pt; }\n'
    + '.ir-score .mini{ display:block; height:2.4mm; background:#EEF1F5; border-radius:1.2mm;'
    + ' overflow:hidden; }\n'
    + '.ir-score .mini i{ display:block; height:100%; border-radius:0 1.2mm 1.2mm 0; }\n'
    + '.ir-score tr.tot td{ background:#EAF0F6; font-weight:800; border-bottom:0; }\n'
    /* Gujarati sets taller than English at the same point size, which pushed the
       scoring section onto a third page. Tightening only the scoring tables
       keeps it to the two pages the brief calls for without touching the rest
       of the document. */
    + 'body.gu .ir-score{ font-size:8.1pt; }\n'
    + 'body.gu .ir-score td{ padding:.85mm 1.6mm; line-height:1.42; }\n'
    + 'body.gu .ir-scorehd{ font-size:7.9pt; padding:1mm 0 .7mm; }\n'
    + 'body.gu .ir-scoreblk{ margin-bottom:1.8mm; }\n'
    /* `.body` is a flex column, so a page that fills up shrinks its children
       rather than overflowing. That silently squashed the recommendation box on
       the executive summary's first page to two pixels. Nothing in a packed
       document may shrink: the packer decides what moves, not flexbox. */
    + '.ir-box{ display:block; flex:0 0 auto; }\n'
    + '.ir-lead{ flex:0 0 auto; }\n'
    + '.ir-lead > *{ flex:0 0 auto; }\n';

  var FIT = '<script>(function(){'
    /* Which page the blocks start on: page one for a short document that puts
       its masthead above them, page two for one that gives page one to the
       contents. */
    /* Where the blocks start. This used to be a constant computed from whether
       the document has a masthead — and then a contents page was put in front
       of everything, every index shifted by one, and the packer began reading
       a page that has no .ir-box at all: boxes[i].scrollHeight on null, thrown
       from drain, aborting the pack and leaving the whole report in one box.
       Finding the first page that actually has a box cannot go stale. */
    /* ---- pair pass: prose column beside a figure rail -------------------
       Runs before the packer and changes nothing the packer looks at. Every
       .ir-blk stays exactly one .ir-blk in exactly the same order; some of
       them simply become two columns inside. The packer still works on a flat
       list of blocks in an .ir-box and never learns this happened.

       This is deliberately NOT a second paginator. Writing one of those over
       the top of the working packer is what broke pagination six times: it
       moved blocks out of the boxes the real packer was holding and then read
       scrollHeight off a null. A pre-pass that restructures the inside of a
       block, finishes, and hands the same list onward cannot do that.

       A full-width chart followed by a full-width paragraph wastes a third of
       every page. Beside each other they waste nothing, and the figure sits
       next to the sentence that argues it, which is how the reference reports
       read. */
    /* Each numbered section is a heading plus EITHER a table/chart OR prose,
       never both — so there is nothing to set side by side within one block.
       Pairing therefore joins two adjacent blocks: the prose of one beside the
       exhibit of the next.

       (Once the sections are consolidated into the five pillars, a single
       block will carry its own prose and its own figure, and pairing inside a
       block becomes the better seam. The CSS below serves either.) */
    /* ---- abbreviations -------------------------------------------------
       Financial abbreviations are capitals. They arrive in every case a
       payload or a heading can produce — "Ebitda" from Title Case, "roe" from
       a model writing prose, "Wacc" from a label — and a report that writes
       EBITDA one way in a heading and another in a sentence reads as careless.

       This runs over text nodes only. Touching innerHTML would rewrite tags
       and attributes; a text node cannot damage markup. Whole words only, so
       "Peer" never becomes "PEer" and a company called Roeder is left alone. */
    + 'var ABBR=["EBITDA","EBIT","EPS","PAT","PBT","NII","NIM","CASA","CRAR","CRR","SLR",'
      + '"NPA","GNPA","NNPA","PCR","LCR","NSFR","ECL","AQR","ROE","ROCE","ROIC","ROA",'
      + '"WACC","CAGR","DCF","FCF","FCFF","FCFE","SOTP","CWIP","PEG","TSR","ARPU",'
      + '"TAM","SAM","SOM","ESG","SEBI","RBI","NSE","BSE","IPO","GST","MSME","RAM",'
      + '"FII","DII","ADTV","GDP","USD","INR","UPI","API","ISIN","YoY","QoQ","EV",'
      + '"CET","MOAT"];'
    /* P/E, P/B, EV/EBITDA and D/E carry a slash, so they need their own
       patterns — a word boundary does not survive the slash. */
    + 'var ABBR_SLASH=[["p/e","P/E"],["p/b","P/B"],["d/e","D/E"],["ev/ebitda","EV/EBITDA"],'
      + '["ev/sales","EV/Sales"],["p/bv","P/BV"],["yoy","YoY"],["qoq","QoQ"]];'
    + '(function abbrPass(){'
      /* Tokenise into letter runs, optionally joined by one slash so P/E and
         EV/EBITDA survive as single tokens, and look each token up whole.
         An earlier version built a word-boundary regex from a string and
         emitted "\\b" as a literal backspace character rather than a boundary,
         so it silently matched nothing. Matching maximal letter runs needs no
         escaping and cannot go wrong the same way: a token is only replaced
         when the entire token is an abbreviation, so Roeder is left alone. */
      + 'var up={};'
      + 'ABBR.forEach(function(a){ up[a.toUpperCase()]=a; });'
      + 'ABBR_SLASH.forEach(function(pr){ up[pr[0].toUpperCase()]=pr[1]; });'
      + 'var rx=new RegExp("[A-Za-z]+(?:/[A-Za-z]+)?","g");'
      + 'var walker=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);'
      + 'var nodes=[], nd;'
      + 'while((nd=walker.nextNode())) nodes.push(nd);'
      + 'nodes.forEach(function(t){'
        + 'var pn=t.parentNode; if(!pn) return;'
        + 'var tag=pn.nodeName;'
        + 'if(tag==="SCRIPT"||tag==="STYLE"||tag==="CODE"||tag==="A") return;'
        + 'var v=t.nodeValue; if(!v || v.length>4000) return;'
        + 'var out=v.replace(rx,function(w){ return up[w.toUpperCase()] || w; });'
        + 'if(out!==v) t.nodeValue=out;'
      + '});'
    + '})();'
    /* WHY THIS DOCUMENT IS NOT SET IN TWO COLUMNS.

       The question was asked for the right reason — the reports carry rich
       commentary now, and a reader should not have to cross a 173mm line to
       read it. Measured on the finished documents, the prose runs at a median
       of 125 characters per line and reaches 149, against the 55 to 75
       typography has settled on and the ~90 past which the eye starts losing
       its return to the left margin. That defect is real.

       Four fixes were built and measured, and each was reverted for a reason
       the measurement gave:

         Two-column pages. Prose is 7-10% of these documents by height. The
         other 90% is tables and figures that need the full measure, and a
         7-column financial statement (FY25 through FY31E) crushed to 83mm
         either spills or wraps into something unreadable.

         Two-column prose blocks. Individual paragraphs render 3 to 5 lines
         tall, 8-20mm. Split into two columns that is two stubs of a line and a
         half, which reads worse than one wide paragraph.

         Grouping consecutive prose and columning the run. Only 1 to 2 runs per
         document are long enough to qualify, because prose here is interleaved
         between exhibits rather than continuous. A layout that applies to two
         blocks out of eighteen reads as a mistake, not a design.

         Larger type. From 7.4pt to 9.6pt moves the median only from 125 to 103
         characters, because the cause is the 173mm measure and not the size,
         and it costs two pages.

       What remains is pairPass below: prose in a 60% column beside the exhibit
       it discusses, which is the institutional layout and needs no continuous
       prose to work. It keeps what it can — see __pairStats, which records why
       each candidate was rejected rather than leaving "0 pairs" to be read as
       "nothing to gain". On the current documents most candidates fail because
       the exhibit spills when narrowed, which is a fact about 7-column tables
       rather than something the layout can talk it out of.

       The honest remaining lever is narrowing the text measure itself, leaving
       white space beside prose but not beside exhibits. That changes the look
       of every report, so it is a decision to be taken deliberately rather
       than slipped in under a layout pass. */
    /* measurePass is gone, and the type size is why.

       It existed to hold continuous prose to a readable line length: at 7.0pt
       over a 173mm measure the text ran to a median of 125 characters a line,
       half again past the 55-75 typography has settled on, so any paragraph
       longer than 200 characters was capped at a 112mm measure.

       Tejas read the result and called it what it was: "Remove two columns as
       it is wastage of space. We don't have visual graphics on right side. So
       allocate full space horizontally by removing two columns." He is right.
       A narrowed paragraph with nothing beside it is not a column, it is a
       margin — and on sections 1, 2, 3, 4, 20, 21, 23, 24 and 25 of the sector
       report there was never an exhibit to put there.

       The measure problem it was solving has been solved from the other end.
       Body type is now 9.0pt rather than 7.0pt, which puts the same 173mm
       measure at roughly 95 characters a line — the top of the readable band
       rather than well past it. Narrowing on top of that would buy a little
       and cost the whole width of the page.

       pairPass below stays. It is a different thing: it puts prose beside an
       exhibit that actually exists, so neither half is dead space. */
    /* pairPass is gone too. It set a block of prose beside the exhibit that
       followed it, 60/40, when both were short enough. On a real sector report
       it paired two whole SECTIONS — "Where Capital Has Moved" beside "Where
       the Sector Trades" — squeezed a table into the narrow half, and left the
       contents page listing section 19 before 18 because the pair had swapped
       their order. Every published report Tejas put beside ours runs one
       column of text and sets its figures two to a row; so does this one now.
       Figures are paired where they are built (pairFigures), not here. */
    + 'var PACKFROM=(function(){'
      + 'var all=document.querySelectorAll(".page");'
      + 'for(var i=0;i<all.length;i++){ if(all[i].querySelector(".ir-box")) return i; }'
      + 'return 0; })();'
    /* This document packs itself; the generic guard must not scale it again. */
    + 'document.body.setAttribute("data-fitted","1");'
    + 'var ps=[].slice.call(document.querySelectorAll(".page")).slice(PACKFROM);'
    + 'ps=ps.filter(function(el){ return !!el.querySelector(".ir-box"); });'
    + 'var boxes=ps.map(function(el){ return el.querySelector(".ir-box"); });'
    /* On a page that carries a masthead above the blocks, the space the blocks
       may use is what is left under it — not the whole page. Measuring the
       whole page is why the executive summary's first page ran 263px past its
       own footer. */
    + 'function avail(el){ var bd=el.querySelector(".body"), ld=el.querySelector(".ir-lead");'
      + ' return bd.clientHeight - 4 - (ld ? ld.offsetHeight : 0); }'
    /* Move whatever will not fit on page i onto page i+1. A block taller than a
       whole page is divided at its own child boundaries rather than being left
       to spill, so a long table continues instead of losing its tail. */
    /* Every table's column proportions, measured once while the document is
       still whole. A table that is later divided has both halves set to
       these, so the columns of a continued table run straight down the
       page instead of each half choosing its own from its own rows. */
    + 'document.querySelectorAll(".ir-box table").forEach(function(t){'
      + 'var r=t.rows && t.rows[0]; if(!r) return;'
      + 'var tw=t.getBoundingClientRect().width || 1, ws=[], i=0;'
      + 'for(i=0;i<r.cells.length;i++)'
        + 'ws.push((r.cells[i].getBoundingClientRect().width/tw*100).toFixed(3));'
      + 't.setAttribute("data-cols", ws.join(","));'
    + '});'
    + 'var CUT=0;'
    + 'function cut(only, i, A){'
        /* Descend to the deepest node that still has something to divide. A
           block reduced to a single long note — a bull or bear case that runs
           past a page on its own — has one child at the top level and its
           paragraphs one level down. Stopping at the top level is what left
           such a block indivisible, and an indivisible block is what forces
           the whole document to be scaled. */
      + 'var host=only, depth=0;'
      /* A figure is indivisible.

         The descent used to walk straight into one, because a block holding a
         single chart is a one-child chain all the way down. It then divided
         the figure by its own children and carried the chart to the next page
         while its caption or its source line stayed behind — the peer scatter
         printed on page 16 with "Source: Company filings and exchange data"
         alone at the top of page 17. A chart, its caption, its note and its
         source are one object; they move together or not at all. */
      + 'while(host.children.length===1 && depth++<6){'
        + 'if(host.children[0].tagName==="FIGURE") break;'
        + 'host=host.children[0];'
      + '}'
      + 'if(host.tagName==="FIGURE") return false;'
        /* Never part a heading from what it introduces: the leading
           section and group headings, plus one element of content, stay
           on this page or the block does not divide here at all. */
      + 'var keep=1, kk=0;'
      + 'for(kk=0;kk<host.children.length;kk++){'
        + 'var kc=" "+host.children[kk].className+" ";'
        + 'if(kc.indexOf(" sec ")>=0 || kc.indexOf(" ir-grp ")>=0) keep=kk+2; else break; }'
        /* A section that is a heading and one long table has nothing to
           divide at this level. Go down into the table and continue it
           by the row instead, leaving at least two rows under the
           heading so the first half is a table and not a stub. */
        /* A long table is continued by the row rather than moved away
           whole. Taking the table off the page would leave the section
           heading standing over nothing, which is what emptied
           "Products and services" of its rows; two rows stay behind so
           the first half is a table and not a stub. */
      /* Only go into a table when the block has nothing else to give. A
         section built as heading + table + two figures + a note used to be
         divided by table row alone, so the figures stayed welded to the
         heading and the block overflowed its page however many rows were
         carried away. Whole children come off the end first; the table is
         continued by the row only once it is the last thing left. */
      /* Tables are moved whole, never divided by the row.
     
         Dividing them was how the header got lost: the half carried away was a
         shallow clone of the table, and every attempt to give it back its
         column headings — at the cut, by cut id, by proximity — either missed
         or labelled the rows with the wrong table's header. tbl() already
         emits a long table as a run of chunks, each one repeating the header,
         so the packer can divide a block between chunks and never has to take
         a table apart. A table that is genuinely taller than a page falls
         through to the scale guard, which is what it is for. */
      + 'var tail=host.children[host.children.length-1], rows=null;'
      /* A table is a table however many colgroups and heads sit in front
         of its body: divide it by the row, never by moving the whole body
         away and leaving the header standing over nothing. */
      + 'if(host.tagName==="TABLE"){ return false; }'
      /* Two rows stay behind so the half left above is a table and not a
         stub — but a continuation carries no header of its own, so one row
         is a whole answer there. Insisting on two is what left a 1,186px
         continuation undividable and sent the whole document to the scale
         guard. */
      + 'if(rows){ host=rows; keep=only.hasAttribute("data-cont") ? 1 : 2; }'
      + 'else if(host.children.length<=keep){'
        + 'var h2=host.children[host.children.length-1], d2=0;'
        + 'while(h2 && h2.tagName!=="FIGURE" && h2.children.length && h2.children.length<2 && d2++<4)'
          + 'h2=h2.children[h2.children.length-1];'
        /* The same rule as above, enforced on the last-resort descent too.
           A figure has a caption, a body, a note and a source — four children,
           which looks divisible and is not. This is the path that actually
           split the peer scatter. */
        + 'if(!h2 || h2.tagName==="FIGURE" || h2.querySelector("figure")) return false;'
        /* Not a table either. This descent lands on the TABLE itself when a
           section is a heading and one table, and the move loop below then
           carries the tbody away and leaves the thead standing alone — the
           column header at the foot of one page and its rows at the top of the
           next, which is how the sector study printed. Tables move whole. */
        + 'if(h2.tagName==="TABLE" || h2.tagName==="TBODY") return false;'
        + 'if(h2.children.length<2) return false;'
        + 'host=h2; keep=1;'
      + '}'
        /* Rebuild the ancestors so the continuation keeps its box, its colour
           and its type — the carried half must not look like a different
           element from the half above it. The id is dropped: it anchors the
           contents entry and must stay on the first half only. */
      + 'var hadRows=only.querySelectorAll("table tr").length;'
      + 'var carry=only.cloneNode(false); carry.removeAttribute("id");'
      + 'var cid="c"+(CUT++);'
      + 'only.setAttribute("data-cutid", cid);'
      + 'carry.setAttribute("data-cont", cid);'
      + 'var path=[], node=host;'
      + 'while(node!==only){ path.unshift(node); node=node.parentNode; }'
      + 'var cur=carry;'
      + 'path.forEach(function(el){ var c=el.cloneNode(false);'
        + 'c.removeAttribute("id"); cur.appendChild(c); cur=c; });'
      /* Same record as the other cut path: name the two halves of a table
         divided by the row, so the header can be repeated on the lower one
         without anything having to guess which table it belongs to. */
      + 'var g3=0;'
      + 'while(boxes[i].scrollHeight>A-8 && host.children.length>keep && g3++<400){'
        + 'cur.insertBefore(host.children[host.children.length-1], cur.firstChild); }'
      /* A heading goes with what it introduces. The loop above moves whole
         children off the end, and when the thing it moved was a table its
         heading stayed behind — "Global peers" sat alone at the foot of a page
         with its table overleaf. Any heading left trailing follows the block
         it names. */
      + 'function isHead(el){ return el && (/^H[1-6]$/.test(el.tagName)'
        + ' || / (sec|ir-grp|sc-h|bridgebox|ir-sub) /.test(" "+el.className+" ")); }'
      + 'var g3b=0;'
      + 'while(host.children.length>1 && isHead(host.children[host.children.length-1])'
        + ' && g3b++<8){'
        + 'cur.insertBefore(host.children[host.children.length-1], cur.firstChild); }'
        /* Nothing moved, or the heading was left stranded: put the block back
           together and let the caller move it forward whole. */
        /* The half left behind has to read as the section it is titled
           as: a table that kept at least its header and two rows, or
           failing that a dozen words of prose. A heading over an empty
           space is worse than a page that ends early, so a cut that
           produces one is put back and the block moves forward whole. */
      + 'var kept=only.querySelectorAll("table tr").length;'
      + 'var words=(only.innerText||"").trim().split(/\\s+/).length;'
      /* A continuation carries no heading and no table header, so one row
         left on the page is a complete thing to read. Judging it by the
         two-row rule meant for a first half is what reverted the Sources
         cut and left the page fifteen pixels over. */
      + 'var minKeep=only.hasAttribute("data-cont") ? 1 : 2;'
      + 'var thin=(hadRows>=2 && kept<minKeep ? words<25 : words<12);'
      /* Moving whole children was not enough and it has taken the table
         with it. Continue the table by the row instead: the rows lead the
         continuation, so a note that followed the table still follows it
         on the page below. */
      /* Moving whole children was not enough, or it took the section's
         table with it. Continue the longest run of like things instead —
         table rows, tile grids, bullet lists — by cloning the ancestors
         down to it and carrying its tail. The continued run leads the next
         page, so a note that followed it still follows it. */
      + 'var pick=null, cRun=null, cTop=null;'
      + 'if(thin || boxes[i].scrollHeight>A){'
        + 'var cands=only.querySelectorAll(".grid4,.grid3,.grid2,ul,ol"), qi=0;'
        + 'for(qi=cands.length-1;qi>=0;qi--){'
          + 'if(cands[qi].children.length>=2 && !cur.contains(cands[qi])){ pick=cands[qi]; break; } }'
        + 'if(pick){'
          /* measured before anything moves: once rows leave, the columns
             the measurement preserves have already changed */
          + 'var pinTbl=(pick.tagName==="TBODY") ? pick.parentNode : null;'
          + 'var pinW=pinTbl ? colWidths(pinTbl) : null;'
          + 'var pth=[], nd=pick;'
          + 'while(nd && nd!==only){ pth.unshift(nd); nd=nd.parentNode; }'
          + 'var c2=null, ci2=0;'
          + 'for(ci2=0;ci2<pth.length;ci2++){'
            + 'var cc=pth[ci2].cloneNode(false); cc.removeAttribute("id");'
            + 'if(ci2===0){ cTop=cc; cur.insertBefore(cc, cur.firstChild); }'
            + 'else c2.appendChild(cc);'
            + 'c2=cc; }'
          + 'cRun=c2;'
          + 'var g8=0;'
          + 'var pmin=1;'
      + 'while(boxes[i].scrollHeight>A-8 && pick.children.length>pmin && g8++<400){'
            + 'cRun.insertBefore(pick.children[pick.children.length-1], cRun.firstChild); }'
          + 'kept=only.querySelectorAll("table tr").length;'
          + 'thin=(hadRows>=2 ? kept<minKeep'
            + ' : (only.innerText||"").trim().split(/\\s+/).length<12);'
        + '}'
      + '}'
      + 'if(!cur.children.length || boxes[i].scrollHeight>A || thin){'
        + 'if(cRun && pick){ while(cRun.children.length) pick.appendChild(cRun.children[0]); }'
        + 'if(cTop && cTop.parentNode) cTop.parentNode.removeChild(cTop);'
        + 'while(cur.firstChild) host.appendChild(cur.firstChild);'
        + 'return false;'
      + '}'
      + 'if(typeof pinTbl!=="undefined" && pinTbl && pinW){ pinCols(pinTbl, pinW);'
        + 'if(cRun && cRun.parentNode) pinCols(cRun.parentNode, pinW); }'
      + 'boxes[i+1].insertBefore(carry, boxes[i+1].firstChild);'
        /* A table that loses rows re-lays out: its columns get narrower,
           its remaining rows wrap onto fewer lines, and the half left
           behind ends up shorter than it was measured to be. That is what
           left a two-line remnant alone on a page of its own. Hand rows
           back one at a time for as long as they still fit. */
      + 'var g4=0;'
      + 'while(cur.firstChild && g4++<400){'
        + 'host.appendChild(cur.firstChild);'
        + 'if(boxes[i].scrollHeight>A){ cur.insertBefore(host.children[host.children.length-1], cur.firstChild); break; }'
      + '}'
      /* ...and handing children back must not hand back a heading. The loop
         above returns whatever still fits, one child at a time, and a section
         heading is 27px tall: it always fits. So the heading that had just
         been moved to go with its section was put straight back at the foot
         of the page it came from — "01 Sector Backdrop" under a pillar
         heading, with the section itself overleaf. Anything that only
         introduces what follows it goes with what follows it. */
      + 'var g5=0;'
      + 'while(cur.firstChild && host.children.length>1 && isHead(host.children[host.children.length-1])'
        + ' && g5++<8){'
        + 'cur.insertBefore(host.children[host.children.length-1], cur.firstChild); }'
      + 'if(!cur.children.length) carry.parentNode.removeChild(carry);'
      + 'return true;'
    + '}'
    + 'function drain(i){'
      + 'var A=avail(ps[i]), guard=0;'
      /* Divide one block at its own child boundaries: leave as much of it on
         this page as fits, carry the rest onto the next. Answers false when the
         block will not divide usefully — nothing to divide, or the first half
         would be reduced to a heading standing on its own, which reads worse
         than a short page. */
      + 'while(boxes[i].scrollHeight>A && guard++<600){'
        + 'var kids=boxes[i].querySelectorAll(".ir-blk");'
        + 'if(!kids.length) return false;'
        + 'var last=kids[kids.length-1];'
        + 'if(kids.length===1){'
          + 'if(!cut(last, i, A)) return false;'
          + 'continue;'
        + '}'
        /* More than one block on the page. Moving the last one forward whole is
           the safe answer, and it is also what left a third of a page empty
           beneath a section that was only slightly too long. Divide it instead
           when the space that would go to waste is worth a division, and fall
           back to moving it whole when it will not divide. */
        + 'var free=A-(boxes[i].scrollHeight-last.offsetHeight);'
        + 'if(free>=110 && cut(last, i, A)) continue;'
        + 'boxes[i+1].insertBefore(last, boxes[i+1].firstChild);'
      + '}'
      + 'return boxes[i].scrollHeight<=A;'
    + '}'
    /* One sweep: push every page's overflow forward, then grow the document
       if the last page still has more than it can hold. */
    + 'function sweep(){'
      + 'for(var i=0;i<ps.length-1;i++) drain(i);'
      + 'var grow=0;'
      + 'while(boxes[boxes.length-1].scrollHeight>avail(ps[ps.length-1]) && grow++<40){'
        + 'var lastPg=ps[ps.length-1];'
        + 'var np=lastPg.cloneNode(true);'
        + 'var nb=np.querySelector(".ir-box");'
        + 'if(!nb) break;'
        + 'while(nb.firstChild) nb.removeChild(nb.firstChild);'
        + 'lastPg.parentNode.insertBefore(np, lastPg.nextSibling);'
        + 'ps.push(np); boxes.push(nb);'
        + 'if(!drain(ps.length-2)) break;'
      + '}'
    + '}'
    + 'sweep();'
    /* Grow the document rather than squeeze it. The shells are written before
       anything is measured, so a payload with more prose than usual can fill
       every one of them and still have blocks left over — and `.page` is
       overflow:hidden, which means the surplus does not merely look bad, it is
       gone from the PDF without a trace. A fresh shell is cloned from the last
       one and the overflow drains into it, as many times as it takes. */

    /* A settling pass. Dividing a block changes the width its table columns
       get, so the half left behind can measure shorter after the fact than
       it did at the moment of the cut — which is how a two-line remnant
       ended up alone on a page of its own. Walk forward once more and hand
       a whole block back whenever the page above turns out to have room
       for it. Only whole blocks move, so no heading is ever parted from
       what it introduces. */
    /* One more pass, now that every page is settled. drain only ever
       moves work forward, so a page that ended up with room to spare —
       because the block below it was measured before the tables above
       re-laid themselves out — kept that room. Pull the next opener up,
       whole if it fits and divided if it does not. */
    /* Settling and sweeping are two halves of the same job and each creates
       work for the other: pulling a block up leaves a continuation that may
       itself overrun, and pushing overflow forward leaves room above. Running
       settle once and stopping is what left four pages overflowing into the
       scale guard, which then shrank the whole document to 84 per cent. */
    + 'for(var round=0;round<4;round++){'
    + 'for(var s2=0;s2<boxes.length-1;s2++){'
      + 'var Av2=avail(ps[s2]), g7=0;'
      + 'while(boxes[s2+1].firstElementChild && g7++<20){'
        + 'var nb2=boxes[s2+1].firstElementChild;'
        + 'boxes[s2].appendChild(nb2);'
        + 'if(boxes[s2].scrollHeight<=Av2) continue;'
        + 'if(cut(nb2, s2, Av2)) break;'
        + 'boxes[s2+1].insertBefore(nb2, boxes[s2+1].firstChild); break;'
      + '}'
    + '}'
    + 'sweep();'
    + '}'
    /* A table divided across a page break lays each half out on its own, so
       the halves choose different column widths from their own contents:
       "Products and services" put revenue share and margin profile in one
       place for its first three rows and somewhere else for the other five.
       Both halves get the widths the whole table had before it was cut. */
    + 'function pinCols(tbl, ws){'
      + 'if(!tbl || !ws || !ws.length) return;'
      /* querySelector reaches into nested tables, and removing a colgroup that
         belongs to one of those throws — which aborted the whole packer and
         left twenty empty shells in the document. */
      + 'var og=tbl.querySelector("colgroup");'
      + 'if(og && og.parentNode===tbl) tbl.removeChild(og);'
      + 'var cg=document.createElement("colgroup");'
      /* proportions, not pixels: a continuation can sit inside a container of
         a different width — a scaled page, for one — and a pixel width
         pinned from the other half would not fit it */
      + 'ws.forEach(function(w){ var c=document.createElement("col");'
        + 'c.style.width=w.toFixed(3)+"%"; cg.appendChild(c); });'
      + 'tbl.insertBefore(cg, tbl.firstChild);'
      + 'tbl.style.tableLayout="fixed";'
    + '}'
    + 'function colWidths(tbl){'
      + 'var r=tbl.rows && tbl.rows[0]; if(!r) return null;'
      + 'var tw=tbl.getBoundingClientRect().width || 1;'
      + 'var ws=[], i=0;'
      + 'for(i=0;i<r.cells.length;i++)'
        + 'ws.push(r.cells[i].getBoundingClientRect().width / tw * 100);'
      + 'return ws;'
    + '}'
    + 'function deep(el){ var h=el, d=0;'
      + 'while(h && h.children.length===1 && d++<6) h=h.children[0]; return h; }'
    + 'for(var s1=0;s1<boxes.length-1;s1++){'
      + 'var Av=avail(ps[s1]), g5=0;'
      /* First, whole blocks: if the page above turns out to have room for
         the next page opener, it belongs there. */
      + 'while(boxes[s1+1].firstChild && g5++<60){'
        + 'var head=boxes[s1+1].firstChild;'
        + 'boxes[s1].appendChild(head);'
        + 'if(boxes[s1].scrollHeight>Av){'
          + 'boxes[s1+1].insertBefore(head, boxes[s1+1].firstChild); break; }'
      + '}'
      /* Then rows: where a divided block continues across the break, the
         two halves have the same shape, and the cut was measured before
         the table re-laid itself out. Hand rows back one at a time for as
         long as they fit — this is what stops a table from leaving two
         lines stranded on a page of their own. */
      + 'var prev=boxes[s1].lastElementChild, next=boxes[s1+1].firstElementChild;'
      + 'if(!prev || !next) continue;'
      + 'var cont=next.getAttribute("data-cont");'
      + 'if(!cont || prev.getAttribute("data-cutid")!==cont) continue;'
      + 'var nh=deep(next), ph=deep(prev);'
      + 'if(!nh || !nh.children.length) continue;'
      + 'if(!ph || ph.tagName!==nh.tagName || ph.className!==nh.className){'
        + 'ph=null;'
        + 'var cands=prev.querySelectorAll(nh.tagName);'
        + 'for(var ci=cands.length-1;ci>=0;ci--){'
          + 'if(cands[ci].className===nh.className){ ph=cands[ci]; break; } }'
      + '}'
      + 'if(!ph) continue;'
      /* Never hand rows between tables. This loop exists to repair a table the
         packer had divided — and now it never divides one, so any pair it
         finds here is two DIFFERENT tables that happen to sit either side of a
         break. Moving rows between them is how a headless table appeared after
         every other route to one had been closed. */
      + 'if(nh.tagName==="TBODY" || ph.tagName==="TBODY" || nh.tagName==="TABLE") continue;'
      + 'var g6=0;'
      + 'while(nh.children.length && g6++<200){'
        + 'var row=nh.children[0];'
        + 'ph.appendChild(row);'
        + 'if(boxes[s1].scrollHeight>Av){ nh.insertBefore(row, nh.firstChild); break; }'
      + '}'
      /* The rows handed back can include a statement's own title: "Cash
         flow statement" fitted, its table did not, and the title sat at the
         foot of the page with the table overleaf. A title handed back
         without anything under it goes forward again. */
      + 'var g7=0;'
      + 'while(nh.children.length && ph.children.length>1 && g7++<6){'
        + 'var lt=ph.lastElementChild;'
        + 'if(!lt || !(/^H[1-6]$/.test(lt.tagName) || / (sec|ir-sub|ir-grp) /.test(" "+lt.className+" "))) break;'
        + 'nh.insertBefore(lt, nh.firstChild); }'
      + 'if(!nh.children.length) boxes[s1+1].removeChild(next);'
    + '}'
    + 'for(var pz=0;pz<4;pz++){ pinAll(); sweep(); }'
    /* A header with nothing under it.

       The row handback can leave a table whose every body row went to the next
       page, and the half above is then a column header standing over a page
       break — MEASURE / VALUE at the foot of one page and its six readings at
       the top of the next, which is how the sector study printed. It reads as a
       rendering fault, and the reader loses the header the rows belong to.

       So an empty-bodied table is not left on the page. Where the rows continue
       directly below, the header is handed down to travel with them; where they
       do not, the whole block moves. Either way no page ends on a header. */
    + 'for(var s2=0;s2<boxes.length-1;s2++){'
      + 'var tbl2=[].slice.call(boxes[s2].querySelectorAll("table"));'
      + 'for(var ti=0;ti<tbl2.length;ti++){'
        + 'var T=tbl2[ti], bd2=T.tBodies;'
        + 'if(bd2 && bd2.length && bd2[0].rows.length) continue;'
        /* Where its rows went is answered by document order, not by the cut
           ids: the continuation is simply the next table below, and it is the
           one missing a header. Matching on ids was fragile — the id sits on
           whichever ancestor the cut chose — and when the lookup missed, the
           header was dropped instead of handed down, which left six unlabelled
           readings at the top of the page. */
        + 'var below=null, all=document.querySelectorAll("table"), seen=false;'
        + 'for(var ai=0;ai<all.length;ai++){'
          + 'if(all[ai]===T){ seen=true; continue; }'
          + 'if(!seen) continue;'
          + 'var bd3=all[ai].tBodies;'
          + 'if(bd3 && bd3.length && bd3[0].rows.length){ below=all[ai]; break; }'
        + '}'
        + 'if(below && T.tHead && !below.tHead'
          + ' && below.rows.length && T.tHead.rows[0].cells.length===below.tBodies[0].rows[0].cells.length){'
          + 'below.insertBefore(T.tHead, below.firstChild);'
        + '}'
        + 'var blk=T; while(blk.parentNode && blk.parentNode!==boxes[s2]) blk=blk.parentNode;'
        + 'if(T.parentNode) T.parentNode.removeChild(T);'
        /* A wrapper left holding nothing but the table that just went is
           empty space with a border round it. */
        + 'if(blk.parentNode===boxes[s2] && !blk.querySelector("table,svg,img")'
          + ' && !blk.textContent.trim()) blk.parentNode.removeChild(blk);'
      + '}'
    + '}'
    /* Every table that ends up divided, however it was divided, is given one
       set of column widths across both halves. A table lays itself out from
       its own contents, so the five rows that carried over used to choose
       different columns from the three left behind, and the section read as
       two tables that had drifted apart. */
    /* Pinning a divided table's columns changes how its rows wrap, so the
       halves settle to heights nobody measured. Pin, sweep the new heights
       forward, then pin again — otherwise a page ends fifteen pixels over
       and the scale guard shrinks the whole document for it. */
    + 'function pinAll(){'
      + 'document.querySelectorAll("[data-cont]").forEach(function(c){'
      + 'var cid=c.getAttribute("data-cont");'
      + 'var first=document.querySelector("[data-cutid=\\""+cid+"\\"]");'
      + 'if(!first) return;'
      /* the half above may hold several tables; the one that continues is
         its last, and it continues into the first table below */
      + 'var ts=first.querySelectorAll("table");'
      + 'var t1=ts.length ? ts[ts.length-1] : null, t2=c.querySelector("table");'
      + 'if(!t1 || !t2 || !t1.rows.length || !t2.rows.length) return;'
      + 'if(t1.rows[0].cells.length!==t2.rows[0].cells.length) return;'
      + 'var stored=t1.getAttribute("data-cols") || t2.getAttribute("data-cols");'
      + 'var ws=stored ? stored.split(",").map(Number) : colWidths(t1);'
      + 'if(!ws || !ws.length) return;'
      + 'pinCols(t1, ws); pinCols(t2, ws);'
      + '});'
    + '}'
    + 'for(var j=ps.length-1;j>=0;j--){'
      + 'if(!boxes[j].children.length) ps[j].parentNode.removeChild(ps[j]);'
    + '}'
    + 'var live=[].slice.call(document.querySelectorAll(".page"));'
    + 'for(var k=0;k<live.length;k++){'
      + 'var t=live[k].querySelector(".pgtot"); if(t) t.textContent=live.length;'
      + 'var nm=live[k].querySelector(".pgnum"); if(nm) nm.textContent=(k+1);'
    + '}'
    /* Last resort, for the one block that is taller than a page and cannot be
       divided. transform:scale is used rather than zoom because html2canvas
       reproduces transform faithfully and zoom corrupts Gujarati advance
       widths. Nothing should reach this now, but overflow:hidden means a page
       that does would lose text silently, so the guard stays. */
    /* ONE factor for the whole document, not one per page. Scaling each page by
       whatever it happened to need is what made type sizes differ from page to
       page — the tightest page sets the factor and every page uses it, so the
       document reads as one document. */
    /* Page 1 carries the contents rather than an .ir-box, so it was outside the
       packer entirely — and a contents list one line too long ran into the
       footer. Every page now offers something scalable: its .ir-box where it has
       one, and otherwise its body content wrapped for the purpose. */
    + 'function target(pg){'
      + 'var bd=pg.querySelector(".body"); if(!bd) return null;'
      + 'var box=bd.querySelector(".ir-box");'
      + 'if(box) return box;'
      + 'if(bd.children.length===1 && bd.firstElementChild.className==="ir-fitwrap")'
        + 'return bd.firstElementChild;'
      + 'var w=document.createElement("div"); w.className="ir-fitwrap";'
      + 'while(bd.firstChild) w.appendChild(bd.firstChild);'
      + 'bd.appendChild(w); return w;'
    + '}'
    /* The Gujarati contents runs longer than the English one and can
       overflow the opening page by a line or two. Setting it in two
       columns costs nothing; scaling the document to fit it would
       shrink the type on all twenty-odd pages for the sake of one. */
    + 'var toc0=document.querySelector(".ir-toc");'
    + 'if(toc0){ var tb=toc0.parentNode;'
      + 'while(tb && tb.className.indexOf("body")<0) tb=tb.parentNode;'
      + 'if(tb && tb.scrollHeight>tb.clientHeight+4) toc0.className+=" tight"; }'
    /* One factor for the whole document is right when several pages are tight:
       a report whose type steps down and up again reads as two documents. It
       is wrong when a single block — one table row of prose that is taller
       than a page and cannot be divided anywhere — is the only thing over the
       line, because then thirty-five pages are shrunk to rescue one. Up to two
       outliers are scaled where they sit; beyond that the old single factor
       still applies. */
    + 'var tight=[];'
    + 'live.forEach(function(pg){'
      + 'var bd=pg.querySelector(".body"); if(!bd) return;'
      + 'var box=target(pg); if(!box) return;'
      + 'var A=bd.clientHeight-2;'
      + 'if(box.scrollHeight<=A) return;'
      + 'tight.push({ pg:pg, z:A/box.scrollHeight });'
    + '});'
    + 'if(tight.length){'
      + 'var zMin=1, t2=0;'
      + 'for(t2=0;t2<tight.length;t2++) zMin=Math.min(zMin, tight[t2].z);'
      + 'var wide=tight.length>2;'
      + 'var plan=[];'
      + 'if(wide){ live.forEach(function(pg){ plan.push({ pg:pg, z:zMin }); }); }'
      + 'else { tight.forEach(function(t){ plan.push({ pg:t.pg, z:t.z }); }); }'
      + 'plan.forEach(function(t){'
        + 'var z=Math.max(0.35, Math.floor(t.z*1000)/1000);'
        + 'if(z>=0.999) return;'
        + 'var bd=t.pg.querySelector(".body"); if(!bd) return;'
        + 'var box=target(t.pg); if(!box) return;'
        + 'var A=bd.clientHeight-2;'
        + 'var wrap=document.createElement("div");'
        + 'wrap.style.cssText="height:"+A+"px;overflow:hidden";'
        + 'box.parentNode.insertBefore(wrap, box); wrap.appendChild(box);'
        + 'box.style.width=(100/z)+"%";'
        + 'box.style.transformOrigin="top left";'
        + 'box.style.transform="scale("+z+")";'
      + '});'
    + '}'
    /* Fill the contents with the page each section actually landed on. The
       packing above decides that, so it cannot be known when the HTML is
       written — it has to be measured here, after the blocks have settled. */
    + 'live.forEach(function(pg, idx){'
      + 'pg.querySelectorAll("[id^=s]").forEach(function(el){'
        + 'var cell=document.querySelector(\'.ir-toc-pg[data-for="\'+el.id+\'"]\');'
        + 'if(cell) cell.textContent=(idx+1);'
      + '});'
    + '});'
    + '})();<\/script>';

  return shell(cfg.shellTitle, '', shells, CSS2)
    .replace('<!--FIT-->', FIT);
}

function buildSector(p, lang){
  lang = lang || 'en';
  var rep = eqRep(p), run = rep.run || {}, cts = rep.counts || {};
  var top = arr(rep.top3);
  var out = '';
  var no = 0;
  function S2(title){ no += 1; return sec(no < 10 ? '0' + no : String(no), title); }

  var leadIn = eqCover(p, lang, 'Sector Research Report', 19);
  if(window.EQCharts) window.EQCharts.resetFigures();

  /* The argument in pictures, before any prose. Every report in the reference
     set opens this way, and it is the most efficient page in the document. */
  var focus = focusPage(p, null);
  if(focus) out += S2('Focus charts') + focus;

  /* ---------------- the mandate ---------------- */
  var sc0 = rep.screen;
  var nShort = (sc0 && sc0.counts && sc0.counts.shortlisted) || 0;
  out += S2('The mandate')
    + eqForeignBanner(rep)
    + '<div class="lead"><p>' + e(eqTitle(p)) + ', over a holding horizon of '
      + e(S(run.horizon)) + '. '
      + (nShort
          ? 'The Indian listed universe was screened for this sector and '
            + countOf(nShort, 'company', 'companies') + ' shortlisted. Each was rated on '
            + 'four pillars against written anchors and ranked; the '
            + countOf((sc0.counts.chosen || 0), 'company', 'companies')
            + ' at the top of that ranking '
            + plural(sc0.counts.chosen || 0, 'is', 'are') + ' nominated for full research. '
            + 'What follows is that screen — the universe, the basis, the ranking and the '
            + 'three it produced — followed by the sector this all sits in.'
          : 'The Indian listed universe was screened for this sector.')
      + (cts.universe
          ? ' ' + countOf(cts.universe, 'company', 'companies') + ' '
            + plural(cts.universe, 'has', 'have') + ' since come back from a full research run'
            + (cts.top3Eligible != null
                ? ' and ' + (cts.top3Eligible || 0) + ' cleared the kill switch' : '') + '.'
          : '')
      + '</p></div>'

    /* THE SCREEN, before anything else.
   
       This is what a sector study is. It used to be absent entirely: the
       document named three companies and then reproduced a full company report
       for whichever of them had been researched, so the reader could see the
       conclusion and none of the work behind it. */
    + (sc0 ? S2('How the three were chosen') + eqScreenBasis(rep)
        + S2('The screen, ranked') + eqScreenTable(rep) + eqScreenComment(rep) + eqScreenTies(rep)
        + S2('The three nominated, and why') + eqScreenChosen(rep, p) : '')

    /* The funnel, and what was screened out with the reason beside it.
       This existed and was only ever rendered in the executive summary — the
       sector study itself, which is the document about the screening, never
       showed which companies were dropped or why. A shortlist whose rejects
       are invisible is an assertion. */
    + S2('What was screened, and what was dropped') + eqFunnel(p, lang)
    + (S(run.researchNotes) ? '<div class="note">' + e(notesText(run.researchNotes)) + '</div>' : '')
    + tbl(['Measure','Value'], [
        { cells:['Methodology version', e(S(run.methodologyVersion))] },
        { cells:['Payload schema', e(S(run.payloadSchemaVersion))] },
        { cells:['Research gathered', e(dmy(run.payloadGeneratedAt))] },
        { cells:['Report built', e(dmy(run.reportBuiltAt))] },
        { cells:['Searches recorded', run.searchesRun == null
            ? '<span class="mut">not stated</span>' : n(run.searchesRun,0)] },
        { cells:['Ranking noise band', (run.noiseBand || 3) + ' points'] }
      ], { num:[1] });

  /* ---------------- the world ----------------
     Every reference report establishes why the industry compounds before it
     names a company. The sector is the argument; the companies express it. */
  out += S2('The world') + eqWorld(p, lang);

  /* ---------------- India: macro and policy ---------------- */
  out += S2('Where India is in the cycle') + eqMacro(p, lang);
  out += S2('The Union Budget and the Economic Survey') + eqBudget(p, lang);
  out += S2('Policy') + eqPolicy(p, lang);
  out += S2('Regulation') + eqRegulation(p, lang);
  out += S2('Geopolitics and supply chains') + eqGeopolitics(p, lang);

  /* ---------------- the industry ---------------- */
  out += S2('Industry structure and cycle') + eqIndustry(p, lang);
  out += S2('The value chain') + eqValueChain(p, lang);
  out += S2('Market size') + eqTam(p, lang);
  out += S2('Programmes, contracts and the order pipeline') + eqPrograms(p, lang);
  out += S2('Competition') + eqCompetition(p, lang);
  var sv = eqSectorValuation(p, lang);
  if(sv) out += S2('Where the sector trades') + sv;

  var rotC = eqRotation(p, lang);
  if(rotC) out += S2('Where capital has moved') + rotC;

  /* ---------------- the researched companies, in brief ----------------

     This used to reproduce the entire company report — snapshot, theses,
     forecast, sensitivity, valuation, moat, management, peers, ESG, forensic,
     registers, liquidity, risks, catalysts, monitoring and sources — for every
     company that had come back from a full run. Twenty pages of it, inside a
     document about a sector, for a company that was not even one of the three.

     The company report already exists and is a separate document. What belongs
     here is the bridge between the two: what the full research found, set
     against what the screen expected, in one block per company. Where they
     disagree is the interesting part, and it was invisible while the sector
     study was busy being a second company report. */
  var coverage = eqCovered(rep);
  top = coverage.list;
  if(top.length){
    out += S2(coverage.allBarred ? 'What full research found' : 'The Top 3, researched in full')
      + eqBarredBanner(coverage, rep)
      + eqNominatedRoll(rep, top)
      + '<p class="note">Each of these has its own research report, which carries the argument, '
      + 'the forecast, the valuation, the accounting review and the registers in full. What '
      + 'follows is the summary, the full profit and loss account, balance sheet and cash '
      + 'flow statement, and how the research compares with the screen that nominated them.</p>';
  }
  top.forEach(function(c){
    var nm = S(c.name) || S(c.symbol);
    out += S2(nm + ' — what the full research found');

    /* The four pillars, scored on the full evidence, beside the same four
       scored on the screen's. A company the screen liked and the research did
       not is the single most useful line a sector study can carry. */
    var scr = null;
    if(rep.screen) arr(rep.screen.ranked).forEach(function(r){
      if(String(r.symbol || '').toUpperCase() === String(c.symbol || '').toUpperCase()) scr = r;
    });
    var keys = ['businessQuality','growthMultibagger','valuationOpportunity','riskQuality'];
    out += tbl(['Model','On the screen','On full research','Coverage'],
        keys.map(function(k){
          var pl = (window.EQ && window.EQ.scoring.PILLARS[k]) || { label:k };
          var s2 = c.pillars && c.pillars[k];
          var sv2 = null;
          if(scr){ var x = scr.ratings && scr.ratings[k];
            sv2 = (x && typeof x === 'object') ? x.score : x; }
          return { cells:[ e(pl.label),
            (typeof sv2 === 'number') ? n(sv2,0) : '<span class="mut">not screened</span>',
            '<b>' + eqNum(s2 && s2.score) + '</b>',
            s2 && s2.coverage != null ? Math.round(s2.coverage*100) + '%' : '&mdash;'] };
        }).concat([{ __cls:'tot', cells:['<b>Overall</b>',
          scr && scr.score != null ? n(scr.score,1) : '<span class="mut">—</span>',
          '<b>' + eqNum(c.overall && c.overall.score) + '</b>',
          c.overall && c.overall.coverage != null
            ? Math.round(c.overall.coverage*100) + '%' : '&mdash;'] }]),
        { num:[1,2,3] })
      + eqScreenVersusFull(c, scr);

    /* The accounts in full, not a four-line extract.
     *
     * Tejas: "Can we add full financial information for 7/8 years - 3 Audited
     * latest and 4/5 projected like Profit and Loss Statement, Balance Sheet
     * and Cash Flow of Top 3 or Nominated Top 3. Modify the prompt and build a
     * robust system for generation of full Financial Statements what we have
     * talked about and developed for company research."
     *
     * That system already exists — eqThreeStatement is what the company report
     * prints — so the sector study calls it rather than keeping a second,
     * shorter and wronger version of the same thing. And it WAS wronger: the
     * four-line extract read `ebit` straight off the payload for a bank and
     * labelled it pre-provision operating profit, which is the same defect
     * Tejas found on the tear sheet twice ("EBIDTA for PNB is calculated wrong
     * again here"). eqThreeStatement derives a lender's operating lines from
     * their components through the engine's audit, so a bank's interest
     * expense sits above the operating line where it belongs and no EBITDA is
     * printed for a bank at all. */
    out += eqIndustryPanel(c, p);
    var fullStmt = eqThreeStatement(c, p);
    if(fullStmt){
      out += '<h4>' + e(nm) + ' &mdash; the three statements</h4>' + fullStmt;
    } else {
      out += gapNoteRich('No financial series came back for ' + e(nm)
        + ', so the profit and loss account, the balance sheet and the cash flow '
        + 'statement cannot be printed. Three audited years are the minimum the '
        + 'research brief asks for.', 'No statements.');
    }

    /* The case, in the research's own words, and what would break it. */
    if(arr(c.theses).length){
      out += '<div class="lead">' + arr(c.theses).map(function(t, j){
        return '<p style="margin-bottom:1.4mm"><b>' + (j+1) + '.</b> ' + e(S(t.claim))
          + (S(t.evidence) ? ' <span class="mut">' + e(S(t.evidence)) + '</span>' : '') + '</p>';
      }).join('') + '</div>';
    }
    if(arr(c.thesisBreakers).length){
      out += '<div class="ir-sub" style="margin-top:2mm">What would break it</div>'
        + eqList(c.thesisBreakers.slice(0, 5));
    }
    if(arr(c.exclusionReasons).length){
      out += '<div class="note warn"><b>Barred from the Top 3.</b> '
        + arr(c.exclusionReasons).map(function(r){ return e(S(r)); }).join(' ') + '</div>';
    }
    out += '<p class="note">The full argument, the driver model, the valuation and the '
      + 'accounting review are in the ' + e(nm) + ' research report.</p>';
  });

  /* ---------------- what was barred, and why ---------------- */
  var excl = arr(rep.excludedFromTop3);
  if(excl.length){
    out += S2('Barred from the Top 3')
      + tbl(['Company','Score','Forensic','Why'], excl.map(function(c){
          return { cells:['<span class="en">' + e(S(c.name) || S(c.symbol)) + '</span>',
            eqNum(c.overall && c.overall.score),
            c.forensicScore == null ? '&mdash;' : n(c.forensicScore,0),
            e(arr(c.exclusionReasons).join(' '))] };
        }), { num:[1,2] })
      + '<div class="mut" style="margin-top:1.5mm">A high score does not override a severe finding, '
        + 'and it does not override work that was never done. Both bar the Top 3.</div>';
  }
  if(arr(rep.unscored).length){
    out += S2('Not scored')
      + eqList(arr(rep.unscored).map(function(c){ return (S(c.name) || S(c.symbol)); }))
      + '<div class="mut">Too little survived the evidence gate to score these. They are listed '
      + 'for completeness rather than dropped.</div>';
  }

  out += S2('Key monitorables') + eqMonitorables(p, lang);

  var warn = arr(p && p.warnings).map(humanWarn);
  if(warn.length){
    out += S2('Gaps in this research')
      + '<div class="mut" style="margin-bottom:1.2mm">Printed rather than hidden. A gap you can see is a gap you can close.</div>'
      + eqList(warn);
  }

  out += S2('Method')
    + '<p>Ratings are made against written anchors tied to observables, and each one '
      + 'carries the evidence sentence behind it. A rating supplied without evidence is not '
      + 'counted, and the coverage figure falls accordingly.</p>'
    + '<p>Scores are computed by the application from those component ratings. Nothing in the '
      + 'research payload can set a score directly. Companies whose overall scores differ by '
      + 'less than the ' + (run.noiseBand || 3) + '-point noise band share a rank, because ranking '
      + 'to one decimal would claim a precision the ratings do not have.</p>'
    + '<p>Forecasts are built by the application from operating drivers — volume, realisation, '
      + 'margin, working capital, capital expenditure and the debt schedule — and tied across the '
      + 'three statements each year. The base year is checked against the revenue the company '
      + 'reported, within 2%; where it does not tie, the forecast is printed with that stated and '
      + 'no intrinsic value is computed from it. Sensitivity is run on those drivers rather than '
      + 'on the discount rate.</p>'
    + '<p>A severe accounting, governance, promoter, solvency or data-integrity finding bars a '
      + 'company from the Top 3 whatever it scores. So does an absent forensic assessment, an '
      + 'absent litigation search, or an essential register left unsearched.</p>';

  var gl = eqGlossary(p, lang);
  if(gl) out += S2('Glossary') + gl;

  var built = blocksFromBody(out);
  return packDoc(p, lang, {
    B: built.B, TITLES: built.TITLES, leadIn: leadIn,
    runHead: 'Sector Research Report', docName: 'Sector Research Report',
    shellTitle: eqTitle(p) + ' — Sector Research Report',
    toc: true, seedPages: 48
  });
}

/* ===================================================================
   The Update Summary (build 25).

   Tejas: "a quick executive summary which will show previous data / fact /
   figure and new data / fact / figure with commentary on what has changed
   and what it means, rather than taking a full new report and compare old
   report and new reports."

   Built from `p.update`, which src/core/update.js computes from the two saved
   versions. Every "previous", "now" and "change" figure here is the app's own
   reading of the two payloads. The research tool's account of what changed
   is printed in its own section, and where its numbers disagree with the
   app's, the row says so.
   =================================================================== */
/* ---- units: the number in its column, the unit with the measure ----
   Build 26: industry units such as "₹ per passenger-km" or "aircraft (nine
   operating)" were printed after the number inside a narrow numeric column
   and ran into the next one (SpiceJet, 21-11-2026). The unit now goes under
   the measure's name; a rupee unit puts ₹ in front of the number. */
function updUnit(row){
  var u = S(row.unit).trim();
  if(!u) return { pre:'', label:'' };
  if(row.kind === 'pct') u = u.replace(/^%\s*/, '');
  var rupee = /^(₹|rs\.?|inr)\s*/i.exec(u);
  if(rupee) return { pre:'₹', label: u.slice(rupee[0].length).trim() ? 'in ₹ ' + u.slice(rupee[0].length).trim() : 'in ₹' };
  return { pre:'', label: u };
}
function updFig(row, v, rep){
  if(v == null || !isNum_(v)) return '<span class="mut">not reported</span>';
  var r = (rep && rep.run && rep.run.reporting) || {};
  if(row.kind === 'price') return '₹' + n(v, 2);
  if(row.kind === 'money') return money(v, r, 0);
  if(row.kind === 'score') return n(v, 1);
  if(row.kind === 'pct') return n(v, 2) + '%';
  return updUnit(row).pre + n(v, 2);
}
function updChange(row){
  if(!isNum_(row.prev) || !isNum_(row.cur)) return '&mdash;';
  var d = row.cur - row.prev, sg = d > 0 ? '+' : d < 0 ? '−' : '';
  if(d === 0) return 'no change';
  if(row.kind === 'score') return sg + n(Math.abs(d), 1) + ' pts';
  if(row.kind === 'pct') return sg + n(Math.abs(d), 2) + ' pp';
  if(isNum_(row.changePct)) return sg + n(Math.abs(row.changePct), 1) + '%';
  return sg + n(Math.abs(d), 2);
}
var UPD_VERDICT = { better:'<span class="pos"><b>Better</b></span>', worse:'<span class="neg"><b>Worse</b></span>',
  neutral:'Moved', unchanged:'<span class="mut">Unchanged</span>', 'new':'Now reported',
  dropped:'<span class="mut">No longer reported</span>', basis:'<span class="mut">Basis changed</span>',
  little:'<span class="mut">Little changed</span>' };
var dateLike = function(t){ return /\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}-\d{2}-\d{2}/.test(S(t)); };
function updDays(d){ return d === 1 ? '1 day' : (isNum_(d) ? d + ' days' : 'the interval'); }
function updMeaning(row, days){
  if(row.verdict === 'basis') return 'Not comparable: the previous version reported this ' + e(S(row.prevBasis))
    + ', the latest ' + e(S(row.curBasis)) + '. The two figures describe different perimeters.';
  if(row.verdict === 'new') return 'Not in the previous version, so there is nothing to compare it with yet.'
    + (row.why ? ' ' + e(S(row.why)) : '');
  if(row.verdict === 'dropped') return 'The previous version reported it; the latest does not.';
  if(row.verdict === 'unchanged') return '';
  if(row.key === 'price' || row.key === 'marketCap'){
    var pc = isNum_(row.changePct) ? Math.abs(row.changePct) : null;
    return (pc != null ? (row.cur > row.prev ? 'Up ' : 'Down ') + n(pc, 1) + '% in ' + updDays(days) + '. ' : '')
      + 'The market’s move, reported here, not judged: a price is not a verdict on the business.';
  }
  var p = (row.prevPeriod && row.curPeriod && row.prevPeriod !== row.curPeriod && !dateLike(row.curPeriod))
    ? 'A later period (' + e(S(row.prevPeriod)) + ' to ' + e(S(row.curPeriod)) + '). ' : '';
  return p + (row.why ? e(S(row.why)) : '');
}
function updWhen(iso, ts){ return iso ? dmy(iso) : (ts ? dmy(new Date(ts).toISOString().slice(0, 10)) : '—'); }
/* Items already escaped where they were built. */
function updList(items){
  items = arr(items).filter(Boolean);
  return items.length ? '<ul class="ir-ul">' + items.map(function(x){ return '<li>' + x + '</li>'; }).join('') + '</ul>' : '';
}

/* The bottom line, in words (build 26). Tejas asked for "commentary on what
   has changed and what it means". Each sentence is assembled from the
   comparison the app computed — never from the research tool's prose — so
   it can be read against the tables that follow. */
function updBottomLine(u, rep){
  var A = u.asOf || {}, out = [];
  var span = 'Between ' + updWhen(A.prev) + ' and ' + updWhen(A.cur) + ' (' + updDays(A.days) + ')';
  if(u.kind === 'company'){
    var sc = (u.verdict && u.verdict.score) || {}, w = (u.verdict && u.verdict.word) || {};
    var d = (isNum_(sc.prev) && isNum_(sc.cur)) ? sc.cur - sc.prev : null;
    out.push(span + ', the overall score ' + (d == null ? 'could not be compared'
      : Math.abs(d) < 1 ? 'barely moved, ' + n(sc.prev, 1) + ' to ' + n(sc.cur, 1)
      : (d > 0 ? 'rose' : 'fell') + ' from ' + n(sc.prev, 1) + ' to ' + n(sc.cur, 1))
      + (w.cur ? ' (' + e(w.cur) + (w.prev && w.prev !== w.cur ? ', was ' + e(w.prev) : '') + ')' : '') + '.');
    var price = arr(u.figures).filter(function(r){ return r.key === 'price'; })[0];
    if(price && isNum_(price.changePct) && price.changePct !== 0){
      out.push('The share price ' + (price.changePct > 0 ? 'rose ' : 'fell ') + n(Math.abs(price.changePct), 1) + '% to ₹' + n(price.cur, 2) + '.');
    }
    var judged = arr(u.figures).filter(function(r){ return !/^pillar\./.test(r.key) && r.key !== 'score' && r.material === true; });
    var better = judged.filter(function(r){ return r.verdict === 'better'; }),
        worse = judged.filter(function(r){ return r.verdict === 'worse'; }),
        fresh = arr(u.figures).filter(function(r){ return r.verdict === 'new'; });
    if(better.length || worse.length){
      out.push('Of the measures with a better direction, ' + (worse.length ? worse.length + ' moved the wrong way ('
        + e(worse.slice(0, 3).map(function(r){ return r.label; }).join(', ')) + ')' : 'none moved the wrong way')
        + (better.length ? ' and ' + better.length + ' improved (' + e(better.slice(0, 3).map(function(r){ return r.label; }).join(', ')) + ')' : '')
        + '.');
    }
    if(fresh.length) out.push(fresh.length + ' measure' + (fresh.length === 1 ? ' is' : 's are') + ' reported for the first time, so '
      + (fresh.length === 1 ? 'it has' : 'they have') + ' nothing to compare with yet.');
    var sev = arr(u.flags && u.flags.added).filter(function(f){ return /severe/i.test(f.severity); }).length
      + arr(u.litigation && u.litigation.added).filter(function(m){ return /severe|high/i.test(m.severity); }).length
      + arr(u.flags && u.flags.severity).filter(function(f){ return /severe/i.test(f.to); }).length;
    if(sev) out.push(sev + ' new or newly severe ' + (sev === 1 ? 'finding' : 'findings') + ' (red flags and legal or regulatory matters) '
      + (sev === 1 ? 'needs' : 'need') + ' reading first.');
    var tc = arr(u.thesis && u.thesis.check);
    if(tc.length){
      var br = tc.filter(function(t){ return t.status === 'broken'; }).length,
          wk = tc.filter(function(t){ return t.status === 'weakened'; }).length;
      out.push(br || wk ? 'Of ' + tc.length + ' thesis lines, ' + (br ? br + ' broke' : '') + (br && wk ? ' and ' : '')
        + (wk ? wk + ' weakened' : '') + '.' : 'All ' + tc.length + ' thesis lines still hold.');
    }
    var tone = (d != null && d <= -3) || sev || arr(tc).some(function(t){ return t.status === 'broken'; }) ? 'weaker'
      : (d != null && d >= 3 && !worse.length) ? 'stronger' : 'unchanged';
    out.push('<b>What it means:</b> ' + (tone === 'weaker'
      ? 'the case is weaker than at the previous research. The sections below show where, and the latest full report carries the detail.'
      : tone === 'stronger'
      ? 'the case is stronger than at the previous research, on the measures below.'
      : 'nothing here changes the case materially; the latest full report stands on the same footing as the previous one.'));
  } else {
    var t3 = u.top3 || {};
    out.push(span + ', ' + (arr(t3.entered).length || arr(t3.left).length
      ? 'the Top 3 changed: ' + (arr(t3.entered).length ? e(arr(t3.entered).join(' and ')) + ' came in' : '')
        + (arr(t3.entered).length && arr(t3.left).length ? '; ' : '')
        + (arr(t3.left).length ? e(arr(t3.left).join(' and ')) + ' dropped out' : '')
      : 'the Top 3 stayed the same: ' + e(arr(t3.stayed).join(', ') || 'none named')) + '.');
    var mv = arr(u.macro).filter(function(m){ return isNum_(m.prev) && isNum_(m.cur) && m.cur !== m.prev; });
    if(mv.length) out.push(mv.length + ' of ' + arr(u.macro).length + ' macro readings moved, the largest '
      + e(mv.slice().sort(function(a, b){ return Math.abs(b.cur - b.prev) - Math.abs(a.cur - a.prev); })[0].label.toLowerCase()) + '.');
    var pol = arr(u.policy && u.policy.added).length;
    if(pol) out.push(pol + ' polic' + (pol === 1 ? 'y or scheme is' : 'ies or schemes are') + ' new to the study.');
    out.push('<b>What it means:</b> ' + (arr(t3.entered).length
      ? 'the newcomers have no earlier research under this study, so each gets the full research prompt; companies that stayed can be updated.'
      : 'the same three remain; update each to bring its research to the latest version.'));
  }
  return '<div class="lead"><p>' + out.join(' ') + '</p></div>';
}

function buildUpdate(p, lang){
  lang = lang || 'en';
  var u = (p && p.update) || {}, rep = eqRep(p);
  var V = u.versions || {}, A = u.asOf || {};
  var out = '', no = 0;
  var DOC = 'Update Comparison Summary';
  function S3(t){ no += 1; return sec(no < 10 ? '0' + no : String(no), t); }
  var isCo = u.kind === 'company';
  var title = isCo ? (S(u.subject && u.subject.name) || 'Company') : (S(u.subject && u.subject.name) || eqTitle(p));
  var vline = 'Latest research ' + updWhen(A.cur, V.curTs) + ' against the previous, ' + updWhen(A.prev, V.prevTs)
    + ' · ' + updDays(A.days) + ' apart';

  var tiles = '', verdictHtml = '';
  if(isCo){
    var sc = u.verdict && u.verdict.score || {};
    var fig = function(k){ return arr(u.figures).filter(function(r){ return r.key === k; })[0]; };
    var tile = function(label, row, fmt){
      if(!row || (!isNum_(row.cur) && !isNum_(row.prev))) return '';
      return '<div class="tile"><div class="k">' + e(label) + '</div>'
        + '<div class="v">' + (fmt ? fmt(row.cur) : updFig(row, row.cur, rep)) + '</div>'
        + '<div class="s">was ' + (fmt ? fmt(row.prev) : updFig(row, row.prev, rep)) + '</div></div>';
    };
    tiles = '<div class="tiles" style="margin-top:4mm">'
      + tile('Overall score', fig('score'))
      + tile('Share price', fig('price'))
      + tile('Base-case fair value', fig('fairValue'))
      + tile('Upside to base case', fig('upside'), function(v){ return isNum_(v) ? (v > 0 ? '+' : '') + n(v, 1) + '%' : '—'; })
      + '</div>';
    verdictHtml = eqNum(sc.cur) + ' / 100 · ' + e(S(u.verdict && u.verdict.word && u.verdict.word.cur))
      + ' <span class="mut" style="font-weight:400">(was ' + eqNum(sc.prev) + ', '
      + e(S(u.verdict && u.verdict.word && u.verdict.word.prev)) + ')</span>';
  } else {
    var t3 = u.top3 || {};
    verdictHtml = (arr(t3.entered).length || arr(t3.left).length)
      ? 'The Top 3 changed: ' + (arr(t3.entered).length ? e(arr(t3.entered).join(', ')) + ' in' : '')
        + (arr(t3.entered).length && arr(t3.left).length ? '; ' : '')
        + (arr(t3.left).length ? e(arr(t3.left).join(', ')) + ' out' : '') + '.'
      : 'The same Top 3: ' + e(arr(t3.stayed).join(', ') || 'none named') + '.';
  }

  var leadIn = '<div style="height:3mm"></div>'
    + '<div class="eyebrow en">' + e(DOC) + ' &nbsp;·&nbsp; ' + e(isCo ? eqTitle(p) : 'Sector study') + '</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:14.3pt">' + e(title) + '</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">' + e(vline) + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + '<div class="vb"><div class="h">Where it stands now</div><div class="c"><div class="v">' + verdictHtml + '</div></div></div>'
    + tiles;

  if(window.EQCharts) window.EQCharts.resetFigures();

  /* 01 — the bottom line, then the headlines */
  out += S3('The Bottom Line') + updBottomLine(u, rep);
  if(isCo){
    var hl = arr(u.headline).map(function(h){
      if(h.text) return (h.tone === 'worse' ? '<span class="neg">' : h.tone === 'better' ? '<span class="pos">' : '<span>')
        + e(h.text) + '</span>';
      var r = h.row, un = updUnit(r).label;
      return '<b>' + e(r.label) + '</b>' + (un ? ' (' + e(un) + ')' : '') + ' ' + (r.cur > r.prev ? 'rose' : 'fell') + ' from ' + updFig(r, r.prev, rep)
        + ' to ' + updFig(r, r.cur, rep) + ' (' + updChange(r) + ')'
        + (r.verdict === 'better' ? ' — <span class="pos">better</span>' : r.verdict === 'worse' ? ' — <span class="neg">worse</span>' : '')
        + '.';
    });
    out += S3('What Changed, in Brief') + (hl.length ? updList(hl)
      : '<div class="lead"><p>No measured figure moved materially between the two versions.</p></div>');
  } else {
    var sb = [];
    var t3b = u.top3 || {};
    arr(t3b.rows).forEach(function(r){
      if(r.status === 'entered') sb.push('<b>' + e(r.name) + '</b> entered the Top 3' + (r.curRank ? ' at rank ' + r.curRank : '') + '. ' + e(r.why));
      if(r.status === 'left') sb.push('<b>' + e(r.name) + '</b> left the Top 3' + (r.curRank ? ' (now rank ' + r.curRank + ')' : '') + '. ' + e(r.why));
    });
    arr(u.macro).forEach(function(m){
      if(isNum_(m.prev) && isNum_(m.cur) && Math.abs(m.cur - m.prev) >= Math.max(0.25, Math.abs(m.prev) * 0.05)){
        var pc = m.key === 'currency' ? '' : '%';
        sb.push('<b>' + e(m.label) + '</b> ' + (m.cur > m.prev ? 'rose' : 'fell') + ' from ' + n(m.prev, 2) + pc + ' (' + e(S(m.prevPeriod)) + ') to '
          + n(m.cur, 2) + pc + ' (' + e(S(m.curPeriod)) + ').');
      }
    });
    if(arr(u.policy && u.policy.added).length) sb.push(arr(u.policy.added).length + ' policy or scheme '
      + (arr(u.policy.added).length === 1 ? 'entry is' : 'entries are') + ' new: ' + e(arr(u.policy.added).map(function(x){ return x.name; }).join('; ')) + '.');
    out += S3('What Changed, in Brief') + (sb.length ? updList(sb)
      : '<div class="lead"><p>The Top 3 and the macro readings are unchanged between the two versions.</p></div>');
  }

  if(isCo){
    /* 02 — key figures: what moved; the rest named in one line */
    var all = arr(u.figures).filter(function(r){ return !/^pillar\./.test(r.key) && r.key !== 'score'; });
    var moved = all.filter(function(r){ return r.verdict !== 'unchanged' && r.verdict !== 'new'; });
    var fresh = all.filter(function(r){ return r.verdict === 'new'; });
    var still = all.filter(function(r){ return r.verdict === 'unchanged'; });
    out += S3('Key Figures, Previous and Now')
      + '<p class="mut">Each figure as the two saved versions state it; the change is the application’s arithmetic. '
      + 'Only figures that moved, appeared or changed basis are listed; the rest are named underneath.</p>'
      + (moved.length ? tbl(['Measure', 'Previous', 'Now', 'Change', 'Reading', 'What it means'], moved.map(function(r){
          var un = updUnit(r).label;
          var per = (r.prevPeriod || r.curPeriod) && !(r.key === 'price' || r.key === 'marketCap')
            ? (r.prevPeriod && r.curPeriod && r.prevPeriod !== r.curPeriod ? e(S(r.prevPeriod)) + ' → ' + e(S(r.curPeriod)) : e(S(r.curPeriod || r.prevPeriod)))
            : (dateLike(r.curPeriod) ? 'as at ' + e(S(r.curPeriod)) : '');
          return { cells: [ '<b>' + e(r.label) + '</b>' + (un ? '<br><span class="mut">' + e(un) + '</span>' : '')
              + (per ? '<br><span class="mut">' + per + '</span>' : ''),
            updFig(r, r.prev, rep), updFig(r, r.cur, rep), updChange(r), UPD_VERDICT[r.verdict] || e(r.verdict),
            '<span class="mut">' + updMeaning(r, A.days) + '</span>' ] };
        }), { num:[1, 2, 3], headWrap:true, widths:['21%', '12%', '12%', '10%', '11%', '34%'], chunk: 5 })
        : '<div class="lead"><p>No figure moved between the two versions.</p></div>')
      + (fresh.length ? '<h4>Reported for the first time</h4>'
          + '<p class="mut">Not in the previous version, so there is nothing to compare them with yet. They will be compared at the next update.</p>'
          + tbl(['Measure', 'Now', 'What it measures'], fresh.map(function(r){
              var un = updUnit(r).label;
              return { cells: [ '<b>' + e(r.label) + '</b>' + (un ? '<br><span class="mut">' + e(un) + '</span>' : '')
                  + (r.curPeriod ? '<br><span class="mut">' + e(S(r.curPeriod)) + '</span>' : ''),
                updFig(r, r.cur, rep), '<span class="mut">' + e(S(r.why || '')) + '</span>' ] };
            }), { num:[1], widths:['30%', '16%', '54%'], chunk: 6 }) : '')
      + (still.length ? '<p class="mut" style="margin-top:2mm"><b>Unchanged:</b> ' + e(still.map(function(r){ return r.label; }).join(', ')) + '.</p>' : '');

    /* 03 — the scores */
    var pil = arr(u.figures).filter(function(r){ return /^pillar\./.test(r.key) || r.key === 'score'; });
    out += S3('The Scores')
      + tbl(['Score', 'Previous', 'Now', 'Change', 'Reading'], pil.map(function(r){
          var little = isNum_(r.prev) && isNum_(r.cur) && r.cur !== r.prev && Math.abs(r.cur - r.prev) < 1;
          return { cells: [ e(r.label), updFig(r, r.prev, rep), updFig(r, r.cur, rep), updChange(r),
            little ? UPD_VERDICT.little : (UPD_VERDICT[r.verdict] || '') ] };
        }), { num:[1, 2, 3], widths:['36%', '15%', '15%', '15%', '19%'] })
      + '<p class="mut">A move of less than one point is read as little changed: the scores are built from ratings '
      + 'the research gives in whole numbers, and a fraction of a point is within their rounding.</p>'
      + (u.verdict && u.verdict.eligible && u.verdict.eligible.prev !== u.verdict.eligible.cur
          ? '<div class="note warn"><b>The safety screen.</b> ' + (u.verdict.eligible.cur ? 'It now clears the screen.' : 'It no longer clears the screen.') + '</div>' : '');

    /* 04 — the thesis */
    var th = u.thesis || {};
    if(arr(th.check).length){
      out += S3('The Thesis, Checked')
        + tbl(['Thesis line (previous version)', 'Status', 'Evidence'], arr(th.check).map(function(t){
            return { cells: [ e(t.thesis), t.status === 'broken' ? '<span class="neg"><b>Broken</b></span>'
                : t.status === 'weakened' ? '<b>Weakened</b>' : t.status === 'holds' ? '<span class="pos"><b>Holds</b></span>' : e(t.status),
              '<span class="mut">' + e(t.evidence) + '</span>' ] };
          }), { widths:['46%', '12%', '42%'], chunk: 4 });
    } else if(arr(th.added).length || arr(th.dropped).length){
      out += S3('The Thesis')
        + '<p class="mut">The research did not check the previous thesis line by line, so the two versions’ lines are set side by side.</p>'
        + (arr(th.dropped).length ? '<h4>In the previous version</h4>' + eqList(arr(th.dropped)) : '')
        + (arr(th.added).length ? '<h4>In the latest version</h4>' + eqList(arr(th.added)) : '')
        + (arr(th.kept).length ? '<h4>In both</h4>' + eqList(arr(th.kept)) : '');
    }

    /* 05 — risks and red flags */
    var rk = u.risks || {}, fl = u.flags || {};
    var riskRows = [].concat(
      arr(rk.added).map(function(x){ return { cells: [ '<b>New</b>', e(x.risk), e(x.severity), isNum_(x.probability) ? n(x.probability * 100, 0) + '%' : '—' ] }; }),
      arr(rk.changed).map(function(x){ return { cells: [ 'Re-rated', e(x.risk), e(x.was.severity) + ' → ' + e(x.severity),
        (isNum_(x.was.probability) ? n(x.was.probability * 100, 0) + '%' : '—') + ' → ' + (isNum_(x.probability) ? n(x.probability * 100, 0) + '%' : '—') ] }; }),
      arr(rk.removed).map(function(x){ return { cells: [ '<span class="mut">No longer listed</span>', e(x.risk), e(x.severity), '—' ] }; }));
    var flagRows = [].concat(
      arr(fl.added).map(function(x){ return { cells: [ '<b>New</b>', e(x.category), /severe/i.test(x.severity) ? '<span class="neg"><b>severe</b></span>' : e(x.severity), e(x.detail) ] }; }),
      arr(fl.severity).map(function(x){ return { cells: [ 'Re-graded', e(x.category),
        e(x.from) + ' → ' + (/severe/i.test(x.to) ? '<span class="neg"><b>' + e(x.to) + '</b></span>' : e(x.to)), e(x.detail || '') ] }; }),
      arr(fl.removed).map(function(x){ return { cells: [ '<span class="mut">Resolved or dropped</span>', e(x.category), e(x.severity), e(x.detail) ] }; }));
    if(riskRows.length || flagRows.length){
      out += S3('Risks and Red Flags')
        + (riskRows.length ? '<h4>Risks</h4>' + tbl(['', 'Risk', 'Severity', 'Probability'], riskRows, { widths:['16%', '54%', '16%', '14%'], chunk: 6 }) : '')
        + (flagRows.length ? '<h4>Red flags</h4>' + tbl(['', 'Category', 'Severity', 'Finding'], flagRows, { widths:['14%', '14%', '16%', '56%'], chunk: 6 }) : '');
    }

    /* 06 — legal and regulatory */
    var lg = u.litigation || {};
    if(arr(lg.added).length){
      out += S3('Legal and Regulatory Matters, Newly Recorded')
        + '<p class="mut">Matters the latest register search recorded that the previous one did not. Some are older matters found '
        + 'for the first time rather than new events; the matter and its status say which.</p>'
        + tbl(['Register', 'Severity', 'Matter', 'Status'], arr(lg.added).map(function(m){
            return { cells: [ e(S(m.register).replace(/_/g, ' ') || '—'), /severe|high/i.test(m.severity) ? '<span class="neg"><b>' + e(m.severity) + '</b></span>' : e(m.severity),
              e(m.summary), '<span class="mut">' + e(m.status) + '</span>' ] };
          }), { widths:['15%', '10%', '55%', '20%'], chunk: 5 });
    }

    /* 07 — catalysts */
    var ct = u.catalysts || {};
    if(arr(ct.dueSince).length || arr(ct.added).length){
      out += S3('Dated Events')
        + (arr(ct.dueSince).length ? '<h4>Fell due since the previous version</h4>'
            + tbl(['Event', 'When', 'Why it mattered'], arr(ct.dueSince).map(function(x){
                return { cells: [ e(x.event), e(dmy(x.window)), '<span class="mut">' + e(x.impact) + '</span>' ] }; }), { widths:['38%', '22%', '40%'], chunk: 5 }) : '')
        + (arr(ct.added).length ? '<h4>New on the calendar</h4>'
            + tbl(['Event', 'When', 'Why it matters'], arr(ct.added).map(function(x){
                return { cells: [ e(x.event), e(dmy(x.window)), '<span class="mut">' + e(x.impact) + '</span>' ] }; }), { widths:['38%', '22%', '40%'], chunk: 5 }) : '');
    }
  } else {
    /* 02 — the Top 3 */
    var t3s = u.top3 || {};
    out += S3('The Top 3')
      + '<p class="mut">The application’s screen chooses the three from each version’s ratings, with equal weights on the four pillars.'
      + (t3s.prevSource !== 'screened' ? ' The previous version named its three itself rather than carrying a rated shortlist, so its ranks are the order it gave.' : '')
      + '</p>'
      + tbl(['Company', 'Status', 'Rank then', 'Rank now', 'Score then', 'Score now', 'Why'], arr(t3s.rows).map(function(r){
          return { cells: [ '<b>' + e(r.name) + '</b>', r.status === 'entered' ? '<span class="pos"><b>Entered</b></span>'
              : r.status === 'left' ? '<span class="neg"><b>Left</b></span>' : 'Stayed',
            r.prevRank == null ? '—' : String(r.prevRank), r.curRank == null ? '—' : String(r.curRank),
            eqNum(r.prevScore), eqNum(r.curScore), '<span class="mut">' + e(r.why) + '</span>' ] };
        }), { num:[2, 3, 4, 5], headWrap:true, widths:['20%', '10%', '8%', '8%', '9%', '9%', '36%'] })
      + (arr(t3s.entered).length ? '<div class="note"><b>New to the Top 3.</b> ' + e(arr(t3s.entered).join(', '))
          + ' had no research under the previous version, so each slot on the Company page offers the full research prompt.</div>' : '');

    /* 03 — the whole shortlist */
    if(arr(u.ranking).length){
      out += S3('The Shortlist, Re-ranked')
        + tbl(['Company', 'Rank then', 'Rank now', 'Score then', 'Score now', 'Move'], arr(u.ranking).map(function(r){
            var mv = (r.prevRank != null && r.curRank != null) ? r.prevRank - r.curRank : null;
            return { cells: [ e(r.name), r.prevRank == null ? '<span class="mut">not listed</span>' : String(r.prevRank),
              r.curRank == null ? '<span class="mut">not listed</span>' : String(r.curRank), eqNum(r.prevScore), eqNum(r.curScore),
              mv == null ? '—' : mv > 0 ? '<span class="pos">up ' + mv + '</span>' : mv < 0 ? '<span class="neg">down ' + (-mv) + '</span>' : 'same' ] };
          }), { num:[1, 2, 3, 4], widths:['34%', '12%', '12%', '13%', '13%', '16%'], chunk: 14 });
    }

    /* 04 — the macro backdrop */
    if(arr(u.macro).length){
      out += S3('The Macro Backdrop')
        + tbl(['Reading', 'Previous', 'Period then', 'Now', 'Period now', 'Change'], arr(u.macro).map(function(m){
            var d = (isNum_(m.prev) && isNum_(m.cur)) ? m.cur - m.prev : null;
            var isFx = m.key === 'currency';
            return { cells: [ e(m.label), isNum_(m.prev) ? n(m.prev, 2) + (isFx ? '' : '%') : '—', e(S(m.prevPeriod)),
              isNum_(m.cur) ? n(m.cur, 2) + (isFx ? '' : '%') : '—', e(S(m.curPeriod)),
              d == null ? '—' : (d > 0 ? '+' : d < 0 ? '−' : '') + n(Math.abs(d), 2) + (isFx ? '' : ' pp') ] };
          }), { num:[1, 3, 5], headWrap:true, widths:['22%', '12%', '18%', '12%', '22%', '14%'] });
    }

    /* 05 — market size and competition */
    var mk = arr(u.market), cp = u.competition || {};
    if(mk.length || arr(cp.players).length){
      out += S3('Market Size and Competition');
      if(mk.length){
        out += tbl(['Measure', 'Previous', 'Now', 'Change'], mk.map(function(r){
          var same = S(r.prevUnit).toLowerCase() === S(r.curUnit).toLowerCase();
          return { cells: [ e(r.label),
            isNum_(r.prev) ? amountIn(r.prev, r.prevUnit, 0) + (r.prevYear ? '<br><span class="mut">' + e(r.prevYear) + '</span>' : '') : '—',
            isNum_(r.cur) ? amountIn(r.cur, r.curUnit, 0) + (r.curYear ? '<br><span class="mut">' + e(r.curYear) + '</span>' : '') : '—',
            (isNum_(r.prev) && isNum_(r.cur)) ? (same ? ((r.cur >= r.prev ? '+' : '−') + n(Math.abs((r.cur / r.prev - 1) * 100), 1) + '%')
              : '<span class="mut">different units — not compared</span>') : '—' ] };
        }), { num:[1, 2], widths:['30%', '26%', '26%', '18%'] });
      }
      if(arr(cp.players).length){
        out += '<h4>Market shares</h4>'
          + '<p class="mut">' + (cp.comparable
              ? 'Both versions measure share the same way (' + e(cp.curMetric) + '), so the shares compare.'
              : 'The two versions measure share differently — then: ' + e(cp.prevMetric || 'not stated') + (cp.prevPeriod ? ', ' + e(cp.prevPeriod) : '')
                + '; now: ' + e(cp.curMetric || 'not stated') + (cp.curPeriod ? ', ' + e(cp.curPeriod) : '')
                + '. Read each column on its own; the difference between them is not a change in share.') + '</p>'
          + tbl(['Player', 'Share then', 'Share now'], arr(cp.players).map(function(x){
              return { cells: [ e(x.name), isNum_(x.prev) ? n(x.prev, 2) + '%' : '<span class="mut">not listed</span>',
                isNum_(x.cur) ? n(x.cur, 2) + '%' : '<span class="mut">not listed</span>' ] };
            }), { num:[1, 2], widths:['56%', '22%', '22%'], chunk: 12 });
      }
      var vv = u.valuation || {};
      if(vv.prev || vv.cur){
        out += '<h4>Sector valuation</h4>' + tbl(['', 'Previous', 'Now'], [ { cells: [ 'Multiple',
          vv.prev ? n(vv.prev.value, 2) + '<br><span class="mut">' + e(vv.prev.metric) + '</span>' : '—',
          vv.cur ? n(vv.cur.value, 2) + '<br><span class="mut">' + e(vv.cur.metric) + '</span>' : '—' ] } ], { widths:['30%', '35%', '35%'] });
      }
    }

    /* 06 — policy and regulation */
    var pol = u.policy || {};
    if(arr(pol.added).length || arr(pol.removed).length || (u.underReview && u.underReview.cur && u.underReview.cur !== u.underReview.prev)){
      out += S3('Policy and Regulation')
        + (arr(pol.added).length ? '<h4>New in the latest version</h4>' + tbl(['Policy or scheme', 'Objective', 'How it reaches the sector'],
            arr(pol.added).map(function(x){ return { cells: [ '<b>' + e(x.name) + '</b>', e(x.objective), '<span class="mut">' + e(x.reachesSector) + '</span>' ] }; }),
            { widths:['28%', '36%', '36%'], chunk: 5 }) : '')
        + (arr(pol.removed).length ? '<h4>No longer listed</h4>' + eqList(arr(pol.removed).map(function(x){ return x.name; })) : '')
        + (u.underReview && u.underReview.cur && u.underReview.cur !== u.underReview.prev
            ? '<h4>Under review now</h4><div class="lead"><p>' + e(u.underReview.cur) + '</p></div>' : '');
    }
  }

  /* The research tool's own account, checked */
  var ch = arr(u.changes);
  if(ch.length){
    var ord = { high: 0, medium: 1, low: 2 };
    ch = ch.slice().sort(function(a, b){ return (ord[a.significance] == null ? 1 : ord[a.significance]) - (ord[b.significance] == null ? 1 : ord[b.significance]); });
    var nAg = ch.filter(function(c){ return c.check === 'agrees'; }).length, nDf = ch.filter(function(c){ return c.check === 'differs'; }).length;
    out += S3('What the Research Says Changed, and Why')
      + '<p class="mut">In the research tool’s own words, most important first. The last column is the application’s check of '
      + 'its numbers against the two saved versions: <b>agrees</b>, <b>differs</b> (with both readings), or <b>not checked</b> where '
      + 'the item is not one of the measured figures. Of ' + ch.length + ' items, ' + nAg + ' agree' + (nAg === 1 ? 's' : '')
      + (nDf ? ' and <span class="neg"><b>' + nDf + ' differ' + (nDf === 1 ? 's' : '') + '</b></span>' : ' and none differ') + '.</p>'
      + tbl(['Item', 'Previous', 'Now', 'Why it changed and what it means', 'Check'], ch.map(function(c){
          return { cells: [ '<b>' + e(c.item || c.area) + '</b>' + (c.significance ? '<br><span class="mut">' + e(c.area) + ' · ' + e(c.significance) + '</span>' : ''),
            e(c.previous), e(c.current),
            e(c.why) + (c.source ? '<br><span class="mut">' + e(c.source) + (c.date ? ', ' + e(dmy(c.date)) : '') + '</span>' : ''),
            c.check === 'differs' ? '<span class="neg"><b>Differs</b></span><br><span class="mut">' + e(c.detail) + '</span>'
              : c.check === 'agrees' ? '<span class="pos">Agrees</span>' : '<span class="mut">Not checked</span>' ] };
        }), { headWrap:true, widths:['17%', '16%', '16%', '37%', '14%'], chunk: 4 });
  } else {
    out += S3('What the Research Says Changed')
      + '<div class="lead"><p>The latest version carries no account of its own changes — it was not produced by the '
      + 'Update prompt, or the tool left the change log out. Every figure above is still the application’s own comparison.</p></div>';
  }

  /* What to watch next */
  var watch = isCo ? arr(u.thesisBreakers) : arr(u.monitorables && u.monitorables.added);
  if(watch.length){
    out += S3(isCo ? 'What Would Break the Thesis Now' : 'New Things to Watch') + eqList(watch.slice(0, 8));
  }

  out += S3('How to Read This')
    + '<div class="lead"><p>Two versions of this research are kept: the latest, from which every full report is built, and the '
    + 'previous one. This summary sets the two side by side. Previous, now and change are computed by the application from the two '
    + 'payloads; nothing in those columns is the research tool’s assertion. The full report for either version is on the '
    + (isCo ? 'Company' : 'Sector') + ' page — choose it in the version picker. Nothing here is a recommendation or advice; '
    + 'check each figure against the filings before acting.</p></div>';

  var built = blocksFromBody(out);
  return packDoc(p, lang, {
    B: built.B, TITLES: built.TITLES, leadIn: leadIn,
    runHead: DOC, docName: DOC,
    shellTitle: title + ' — ' + DOC,
    noContents: true, seedPages: 9, maxPages: 9
  });
}

/* ---------- the Sector Screen (build 28) ----------
   The Sector Finder's ranking as a document: the Top 3 sectors and why, every
   sector's four parts, what moved since the previous screen, and how the score
   is built. The research supplies figures; every score is the application's. */
function finderPct(v){ return isNum_(v) ? (v > 0 ? '+' : '') + n(v, 1) + '%' : '—'; }
function finderPts(v){ return isNum_(v) ? '<span class="' + (v >= 0 ? 'pos' : 'neg') + '">' + (v > 0 ? '+' : '') + n(v, 1) + '</span>' : '—'; }
/* Build 33. The seven pillars. */
var FINDER_PILLARS = ['performance', 'fundamentals', 'outlook', 'policy', 'global', 'valuation', 'risk'];
var FINDER_PILLAR_LABEL = { performance: 'past performance', fundamentals: 'business fundamentals', outlook: 'growth outlook', policy: 'government and policy',
  global: 'global and regional', valuation: 'valuation', risk: 'risk' };
var FINDER_PILLAR_WHAT = {
  performance: 'Return against the Nifty 500 over 1, 2 and 3 years (2 and 3 years a year), weighted 20, 25 and 35; quarters ahead of the index, of the last twelve; foreign portfolio flows (shortlist)',
  fundamentals: 'Profit and sales growth in the latest results; EPS growth over three years; return on equity; change in institutional holding (shortlist)',
  outlook: 'Forecast earnings and demand growth a year over three years, Published, Guidance or Past; change in consensus over three months',
  policy: 'Shortlist only: Budget allocation growth and how much was spent; scheme money disbursed of outlay; policy and trade measures, net',
  global: 'Shortlist only: global market growth; India\u2019s share of it; export growth; the prices that drive profits, moving its way or not',
  valuation: 'P/E against its own history, and against its forecast growth (PEG); the cheaper, the higher',
  risk: 'Volatility and largest fall over three years; net debt to EBITDA; graded risks (shortlist); the lower, the higher' };
/* Build 32. The outlook badge: Published, Guidance or Past. */
var FINDER_BADGE = { published: ['Published', '#DDF2E6', '#1E7A47'], guidance: ['Guidance', '#DDE9FA', '#24569E'], past: ['Past', '#E7E7E9', '#55565C'] };
function finderBadge(ol, k) {
  var b = FINDER_BADGE[(ol && ol.tier && ol.tier[k]) || ''];
  return b ? ' <span class="fbadge" style="display:inline-block;background:' + b[1] + ';color:' + b[2]
    + ';border-radius:6px;padding:0 5px;font-size:7pt;font-weight:700;line-height:10pt;">' + b[0] + '</span>' : '';
}
function buildFinder(p, lang){
  /* Build 34. Rebuilt so a reader can see how the ranking was reached and
     judge it: a methodology page, the whole field as a heat map, each
     sector's score taken apart, the returns and their risk, the rotation
     quadrant, valuation against growth, the policy and Budget evidence, the
     near misses and why they missed, how far the Top 3 depends on the
     weights, the macro backdrop, and every source. */
  lang = lang || 'en';
  var F = (p && p.finder) || { rows: [], top3: [], shortlist: [], counts: {}, benchmark: {}, weights: {} };
  var A = (p && p.analysis) || { stance: {}, quadrant: {}, confidence: {}, whyNot: [], sensitivity: null };
  var cmp = p && p.compare, out = '', no = 0;
  var DOC = 'Sector Screen';
  function S3(t){ no += 1; return sec(no < 10 ? '0' + no : String(no), t); }
  var dOnly = function(t){ var d = new Date(t), z = function(v){ return (v < 10 ? '0' : '') + v; };
    return z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear(); };
  var asOf = dOnly((p && p.asOf) || Date.now());
  var b = F.benchmark || {}, c = F.counts || {}, W = F.weights || {};
  var BN = F.relativeTo || 'Nifty 500';
  var top = arr(F.top3), short = arr(F.shortlist);
  var K = CH_();
  var STN = { overweight: 'Overweight', neutral: 'Neutral', underweight: 'Underweight', none: 'Not rated' };
  var QN = { leading: 'Leading', improving: 'Improving', fading: 'Fading', lagging: 'Lagging' };
  var stanceOf = function(x){ return STN[A.stance[x.name]] || '—'; };
  var confOf = function(x){ var k = A.confidence[x.name]; return k ? k.level : '—'; };
  var pill = function(t, bg, fg){ return ' <span style="display:inline-block;background:' + bg + ';color:' + fg
    + ';border-radius:6px;padding:0 5px;font-size:7pt;font-weight:700;line-height:10pt;">' + e(t) + '</span>'; };
  var stancePill = function(x){ var st = A.stance[x.name];
    return st === 'overweight' ? pill('Overweight', '#DDF2E6', '#1E7A47') : st === 'underweight' ? pill('Underweight', '#F6DCDA', '#9B2C24')
      : st === 'neutral' ? pill('Neutral', '#E7E7E9', '#55565C') : ''; };

  var leadIn = '<div style="height:3mm"></div>'
    + '<div class="eyebrow en">' + e(DOC) + ' &nbsp;·&nbsp; India &nbsp;·&nbsp; listed equity &nbsp;·&nbsp; 12-month view</div>'
    + '<h1 class="en" style="margin-top:1.5mm;font-size:17pt">Sector Finder</h1>'
    + '<div class="mut" style="margin-top:1mm;font-size:7.9pt">Screened ' + e(asOf) + ' &nbsp;·&nbsp; '
      + countOf(c.screened || 0, 'sector', 'sectors') + ' of ' + (c.listed || 0) + ' &nbsp;·&nbsp; shortlist ' + (c.shortlist || 0)
      + ' &nbsp;·&nbsp; deep dive ' + (c.deepDone || 0) + ' of ' + (c.shortlist || 0) + ' &nbsp;·&nbsp; prices checked by the application for ' + (c.checked || 0) + '</div>'
    + '<div style="height:.9mm;background:var(--accent);width:22mm;margin:3mm 0 4mm"></div>'
    + '<div class="vb"><div class="h">Top 3 Sectors · Overweight' + (p && p.review && p.review.changed ? ' · after your review' : '') + '</div><div class="c"><div class="v">'
      + (top.length ? top.map(function(x){ return e(x.name); }).join(' · ') : 'No sector is fully scored yet') + '</div>'
      + (top.length ? '<div class="lead" style="margin-top:2mm">' + top.map(function(x){ return e(x.name) + ' ' + n(x.score, 1) + ' (confidence ' + e(confOf(x).toLowerCase()) + ')'; }).join(' &nbsp;|&nbsp; ')
        + ' &nbsp;·&nbsp; out of 100, against the other sectors screened</div>' : '')
      + '</div></div>';

  if(window.EQCharts) window.EQCharts.resetFigures();

  /* 01 — the bottom line */
  var bl = [];
  top.forEach(function(x, i){
    bl.push('<b>' + (i + 1) + '. ' + e(x.name) + (x.subSector ? ' — ' + e(x.subSector) : '') + '</b> · ' + stanceOf(x) + ' · scored ' + n(x.score, 1)
      + '. ' + e(x.reason || ''));
  });
  if(A.sensitivity){
    var Sn = A.sensitivity;
    bl.push('<b>How firm the Top 3 is.</b> Moving any pillar’s weight five points up or down, or weighting all seven equally, '
      + (Sn.same === Sn.of ? 'leaves the same three sectors in the Top 3 every time (' + Sn.same + ' of ' + Sn.of + ' variants).'
        : 'leaves the same three in ' + Sn.same + ' of ' + Sn.of + ' variants' + (Sn.entrants.length ? '; ' + e(Sn.entrants.slice(0, 3).map(function(x){ return x.name + ' enters in ' + x.in; }).join(', ')) : '') + '.'));
  }
  if(cmp){
    if(arr(cmp.entered).length || arr(cmp.left).length){
      bl.push('Since the previous screen' + (p.prevAsOf ? ' of ' + e(dOnly(p.prevAsOf)) : '') + ': '
        + (arr(cmp.entered).length ? e(cmp.entered.join(', ')) + ' entered the Top 3' : '')
        + (arr(cmp.entered).length && arr(cmp.left).length ? '; ' : '')
        + (arr(cmp.left).length ? e(cmp.left.join(', ')) + ' left it' : '') + '.');
    } else bl.push('The Top 3 is the same as in the previous screen.');
  }
  if(c.deepDone < (c.shortlist || 0)) bl.push('<b>The deep dive is ' + (c.deepDone ? 'not complete' : 'not yet run') + '</b> for '
    + ((c.shortlist || 0) - (c.deepDone || 0)) + ' of the ' + (c.shortlist || 0) + ' shortlisted sectors, so their government-and-policy and global '
    + 'pillars count as average. Run Deep Dive in the app before relying on the Top 3.');
  out += S3('The Bottom Line') + (bl.length ? updList(bl)
    : '<div class="lead"><p>No sector has its past performance and outlook established yet. The gaps are listed at the end; the follow-up prompt asks for them.</p></div>');

  /* Build 35 — the reader's review */
  var RV = (p && p.review) || null;
  if(RV && ((RV.overrides || []).length || RV.approved || p.ownWeights)){
    var rvb = '';
    rvb += tbl(['', 'Top 3'], [
      { cells: ['The application\u2019s ranking', e((RV.appTop3 || []).join(', ') || '—')] },
      { cells: ['After your review', '<b>' + e(top.map(function(x){ return x.name; }).join(', ')) + '</b>' + (RV.changed ? '' : ' <span class="mut">(unchanged)</span>')] },
      { cells: ['Approved', RV.approved ? (RV.approved.current ? 'yes, ' + e(dOnly(RV.approved.at)) : 'on ' + e(dOnly(RV.approved.at)) + ' as ' + e(RV.approved.top3.join(', '))
        + ' <span class="neg">— changed since</span>') : 'not yet'] }
    ], { kv: true, widths: ['30%', '70%'] });
    if((RV.overrides || []).length) rvb += tbl(['Sector', 'Your call', 'Why'], RV.overrides.map(function(o){
        return { cells: [e(o.name), o.action === 'exclude' ? 'taken out of the Top 3' : 'put into the Top 3', e(o.note)] };
      }), { widths: ['28%', '22%', '50%'] });
    if((RV.ignored || []).length) rvb += '<p class="mut">' + RV.ignored.length + ' call' + (RV.ignored.length === 1 ? '' : 's') + ' without a note '
      + (RV.ignored.length === 1 ? 'was' : 'were') + ' not applied: ' + e(RV.ignored.map(function(o){ return o.name; }).join(', ')) + '.</p>';
    if(p.ownWeights) rvb += '<p class="mut"><b>Your own weights are in use:</b> ' + FINDER_PILLARS.map(function(k){ return FINDER_PILLAR_LABEL[k] + ' ' + n(W[k], 1); }).join(', ')
      + '. The defaults are 20, 15, 20, 15, 10, 10 and 10.</p>';
    out += S3('Your Review') + '<div class="lead"><p>The ranking is the application\u2019s; the judgement is the reader\u2019s. Every change '
      + 'to the Top 3 is printed with its reason. Stances, the near misses and the weights test below follow the Top 3 after the review.</p></div>' + rvb;
  }

  /* 02 — how the ranking is reached */
  out += S3('How the Ranking Is Reached')
    + '<div class="lead"><p>The research tool finds and dates the figures; it does not rank. The application scores every sector itself, in '
    + 'two stages, the way a sector strategist screens a market and then studies a shortlist.</p>'
    + '<p><b>Stage 1, the screen.</b> All ' + (c.screened || 0) + ' sectors are scored on five pillars the application can measure from prices '
    + 'and the companies’ own filings. The best ' + (c.shortlist || 10) + ' form the shortlist.</p>'
    + '<p><b>Stage 2, the deep dive.</b> The shortlist is also scored on government and policy and on global and regional evidence, money '
    + 'flows, ownership and graded risks. The Top 3 are the best three of the shortlist on all seven pillars.</p>'
    + '<p><b>Every measure is a rank.</b> A sector’s figure is placed among the other sectors’ (0 = lowest, 100 = highest), and a pillar is the '
    + 'weighted mean of its measures’ ranks. Past performance and the outlook must be established; any other pillar that could not be '
    + 'counts as average, 50, and is marked so.</p></div>'
    + tbl(['Pillar', 'Weight', 'Stage', 'What it measures'], FINDER_PILLARS.map(function(k){
        return { cells: [FINDER_PILLAR_LABEL[k].charAt(0).toUpperCase() + FINDER_PILLAR_LABEL[k].slice(1), (W[k] || 0) + '%',
          (k === 'policy' || k === 'global') ? 'deep dive' : 'screen', FINDER_PILLAR_WHAT[k]] };
      }), { num: [1], widths: ['20%', '9%', '11%', '60%'] })
    + '<p class="mut"><b>Stance.</b> Overweight: the Top 3. Neutral: the rest of the shortlist, and sectors between. Underweight: the bottom '
    + 'quarter of the screen. <b>Confidence</b> rests on how many of a sector’s measures were found, whether its returns were checked against '
    + 'prices, and whether its outlook is a forecast (Published or Guidance) or only the past trend (Past).</p>';

  /* 03 — the Top 3, one block each */
  if(top.length){
    out += S3('The Top 3 Sectors');
    top.forEach(function(x, i){
      var ret = x.returns || {}, bz = x.business || {}, ol = x.outlook || {}, va = x.valuation || {}, q = x.quality || {};
      var dd = x.deepDive || {}, cm = dd.commentary || {}, cf = A.confidence[x.name] || {};
      var parts = FINDER_PILLARS.filter(function(k){ return x.contrib && isNum_(x.contrib[k]); });
      out += '<figure class="fblock" style="margin:0">'
        + '<h4>' + (i + 1) + '. ' + e(x.name) + (x.subSector ? ' — ' + e(x.subSector) : '') + stancePill(x) + '</h4>'
        + (cm.thesis ? '<p>' + e(cm.thesis) + '</p>' : (x.why ? '<p>' + e(x.why) + '</p>' : ''))
        + tbl(['Pillar', 'Rank (0-100)', 'Weight', 'Points'], parts.map(function(k){
            return { cells: [FINDER_PILLAR_LABEL[k].charAt(0).toUpperCase() + FINDER_PILLAR_LABEL[k].slice(1)
              + (arr(x.neutral).indexOf(k) >= 0 ? ' <span class="mut">(average: not established)</span>' : ''),
              n(x.parts[k], 0), (W[k] || 0) + '%', n(x.contrib[k], 1)] };
          }).concat([{ cells: ['<b>Score</b>', '', '', '<b>' + n(x.score, 1) + '</b>'] }]), { num: [1, 2, 3], widths: ['46%', '18%', '14%', '22%'] })
        + '<p class="mut">Confidence ' + e(cf.level || '—') + ': ' + (cf.coverage != null ? cf.coverage + '% of its measures found' : '')
        + (cf.checked ? ', returns checked against prices' : ', returns not checked against prices')
        + (cf.outlook ? ', outlook ' + e(cf.outlook) : '') + '.</p></figure>'
        + '<figure class="fblock" style="margin:0">'
        + tbl(['Measure', 'Reading'], [
          { cells: ['Return, 1y / 2y / 3y', finderPct(ret.y1) + ' / ' + finderPct(ret.y2) + ' / ' + finderPct(ret.y3)
            + ' <span class="mut">(2 and 3 years a year)</span><br><span class="mut">' + (ret.checked ? 'measured by the application from ' + (ret.basis === 'index' ? 'the ' + e(ret.of) + ' index' : 'the prices of ' + e(ret.of))
              : 'as the research states it, not checked') + (ret.asOf ? ', to ' + e(dmy(ret.asOf)) : '') + '</span>'] },
          { cells: ['Against the ' + e(x.relativeTo || BN), finderPts(x.rel.y1) + ' / ' + finderPts(x.rel.y2) + ' / ' + finderPts(x.rel.y3) + ' points'
            + (isNum_(ret.quartersBeat) ? '<br><span class="mut">ahead in ' + ret.quartersBeat + ' of the last ' + ret.quarters + ' quarters'
              + (isNum_(ret.rsTrend6m) ? '; its lead ' + (ret.rsTrend6m >= 0 ? 'grew ' : 'shrank ') + n(Math.abs(ret.rsTrend6m), 1) + '% in six months' : '') + '</span>' : '')] },
          { cells: ['Risk', (isNum_(ret.vol) ? 'volatility ' + n(ret.vol, 1) + '% a year' : 'volatility —')
            + ' · ' + (isNum_(ret.maxDD) ? 'largest fall in 3 years ' + n(Math.abs(ret.maxDD), 1) + '%' : 'largest fall —')
            + (isNum_(ret.fromHigh) ? '<br><span class="mut">' + n(Math.abs(ret.fromHigh), 1) + '% below its 3-year high'
              + (isNum_(ret.vs52w) ? '; ' + n(Math.abs(ret.vs52w), 1) + '% ' + (ret.vs52w >= 0 ? 'above' : 'below') + ' its 52-week average' : '')
              + (ret.breadth ? '; ' + ret.breadth.above + ' of ' + ret.breadth.of + ' bellwethers above their own' : '') + '</span>' : '')] },
          { cells: ['Sales and profit growth', finderPct(bz.revenueGrowth) + ' sales, '
            + (bz.lossBase ? 'combined loss ' + (bz.profitGrowth >= 0 ? 'narrowed' : 'widened') + ' by ' + n(Math.abs(bz.profitGrowth), 1) + '%' : finderPct(bz.profitGrowth) + ' net profit')
            + (bz.period ? '<br><span class="mut">' + e(bz.period) + (bz.from && (bz.from.revenue === 'companies' || bz.from.profit === 'companies') ? ' · added up by the application from ' + e(arr(bz.of).join(', ')) : '') + '</span>' : '')] },
          { cells: ['Quality', (isNum_(q.eps3y) ? 'EPS ' + finderPct(q.eps3y) + ' a year over 3 years' : 'EPS growth —')
            + ' · ' + (isNum_(q.roe) ? 'ROE ' + n(q.roe, 1) + '%' : 'ROE —') + (isNum_(q.leverage) ? ' · net debt ' + n(q.leverage, 1) + '× EBITDA' : '')
            + '<br><span class="mut">medians of the bellwethers</span>'] },
          { cells: ['Forecast growth, a year', finderPct(ol.earningsGrowth3y) + ' earnings' + finderBadge(ol, 'earnings')
            + '; ' + finderPct(ol.demandGrowth3y) + ' demand' + finderBadge(ol, 'demand')
            + (isNum_(ol.revision) ? '<br>consensus EPS ' + (ol.revision >= 0 ? 'raised ' : 'cut ') + n(Math.abs(ol.revision), 1) + '% in three months' : '')
            + (function(){
                var t = ol.tier || {}, nt = ol.note || {}, bits = [];
                ['earnings', 'demand'].forEach(function(k){ if (t[k] && nt[k]) bits.push((k === 'earnings' ? 'Earnings: ' : 'Demand: ') + e(nt[k])); });
                return bits.length ? '<br><span class="mut">' + bits.join('<br>') + '</span>' : '';
              })()] },
          { cells: ['P/E against its own history', isNum_(va.pe) && isNum_(va.history) ? n(va.pe, 1) + ' against ' + n(va.history, 1)
            + ' (' + (va.ratio < 1 ? 'below' : 'above') + ' its history)' + (isNum_(va.peg) ? ' · PEG ' + n(va.peg, 2) : '')
            + (va.historyBasis ? '<br><span class="mut">' + e(va.historyBasis) + '</span>' : '') : '—'] }
        ], { kv: true, widths: ['30%', '70%'] }) + '</figure>';
      out += finderDeepBlock(x, dd, K);
      if(cm.bull || cm.bear){
        out += '<figure class="fblock" style="margin:0">' + tbl(['What could go right', 'What could go wrong'],
          [{ cells: [e(S(cm.bull) || '—'), e(S(cm.bear) || '—')] }], { widths: ['50%', '50%'] }) + '</figure>';
      }
      var cats = arr(cm.catalysts).filter(function(k){ return k && S(k.event); });
      if(cats.length) out += '<figure class="fblock" style="margin:0"><h5>Catalysts, next 12 months</h5>'
        + tbl(['Event', 'When'], cats.slice(0, 8).map(function(k){ return { cells: [e(S(k.event)), e(S(k.date) || '—')] }; }), { widths: ['78%', '22%'] }) + '</figure>';
      var rk = arr(dd.risks).filter(function(k){ return k && S(k.risk); });
      if(rk.length) out += '<figure class="fblock" style="margin:0"><h5>Risks, graded</h5>'
        + tbl(['Risk', 'Severity'], rk.slice(0, 8).map(function(k){ return { cells: [e(S(k.risk)) + (k.detail ? '<br><span class="mut">' + e(S(k.detail)) + '</span>' : ''),
            e(S(k.severity))] }; }), { widths: ['80%', '20%'] }) + '</figure>';
      else if(arr(ol.risks).length) out += '<p class="mut"><b>Risks.</b></p>' + eqList(ol.risks.slice(0, 4));
      if(arr(ol.tailwinds).length) out += '<p class="mut"><b>Tailwinds.</b></p>' + eqList(ol.tailwinds.slice(0, 4));
    });
  }

  /* 04 — the score taken apart */
  if(K && short.length >= 2){
    out += S3('What Each Shortlisted Sector’s Score Is Made Of')
      + K.columns({ title: 'Score by pillar, the shortlist', source: 'Application scoring', unit: 'points of 100', stacked: true, wide: true,
          categories: short.map(function(x){ return S(x.short) || x.name; }),
          vFmt: function(t){ return n(t, 0); }, yFmt: function(t){ return n(t, 0); },
          series: FINDER_PILLARS.map(function(k){ return { name: FINDER_PILLAR_LABEL[k], values: short.map(function(x){ return x.contrib ? x.contrib[k] : null; }) }; }),
          note: 'Each column is a sector’s score, split into the points each pillar earned (its rank times its weight). A tall band shows '
            + 'where the sector is strong; a thin one where it is weak or average.' });
  }

  /* 05 — the whole field */
  if(K){
    var hrows = arr(F.rows).filter(function(x){ return x.eligible; });
    out += S3('The Whole Field at a Glance')
      + K.heatgrid({ title: 'Every ranked sector against every pillar', source: 'Application scoring', corner: 'Sector',
          columns: FINDER_PILLARS.map(function(k){ return { performance: 'Perf.', fundamentals: 'Fund.', outlook: 'Outlook', policy: 'Policy', global: 'Global', valuation: 'Value', risk: 'Risk' }[k]; }).concat(['Score']),
          rows: hrows.map(function(x){ return { label: (x.shortlisted ? '★ ' : '') + (S(x.short) || x.name),
            cells: FINDER_PILLARS.map(function(k){ var v = arr(x.neutral).indexOf(k) >= 0 ? null : x.parts[k]; return { value: isNum_(v) ? Math.round(v) : null }; })
              .concat([{ value: isNum_(x.score) ? Math.round(x.score * 10) / 10 : null }]) }; }),
          note: 'Ranks 0 to 100 among the sectors; blue is strong, red weak, a dash not established (counted as 50). ★ marks the shortlist, '
            + 'the only sectors scored on policy and global.' });
  }

  /* 06 — performance and its risk */
  if(K && top.length){
    var ix = { name: BN, y1: b.y1, y2: b.y2, y3: b.y3 };
    out += S3('Past Performance and the Risk Taken')
      + K.columns({ title: 'Return over 1, 2 and 3 years, the Top 3 and the ' + BN, source: (b.checked ? 'Application, from Upstox prices' : 'Research'),
          unit: '% (2 and 3 years a year)', categories: ['1 year', '2 years', '3 years'],
          vFmt: function(t){ return (t > 0 ? '+' : '') + n(t, 1); }, yFmt: function(t){ return n(t, 0); },
          series: top.map(function(x){ return { name: S(x.short) || x.name, values: [x.returns.y1, x.returns.y2, x.returns.y3] }; })
            .concat([{ name: BN, values: [ix.y1, ix.y2, ix.y3], color: '#9AA3AD' }]) });
    var rsTop = top.filter(function(x){ return arr(x.returns.rs).length >= 6; });
    if(rsTop.length){
      var dates = rsTop[0].returns.rs.map(function(r){ return r.date; });
      out += K.lines({ title: 'Strength against the ' + BN + ', three years (100 = start)', source: 'Application, from Upstox prices', unit: 'index',
        categories: dates.map(function(t){ return dmy(t).slice(3); }),
        series: rsTop.map(function(x){ var m = {}; x.returns.rs.forEach(function(r){ m[r.date] = r.v; });
          return { name: S(x.short) || x.name, values: dates.map(function(t){ return m[t] == null ? null : m[t]; }) }; }),
        note: 'Each line is the sector divided by the ' + BN + '. Rising: the sector is gaining on the market; falling: losing ground.' });
    }
    out += tbl(['Sector', 'Volatility', 'Largest fall', 'Below 3y high', 'Quarters ahead', 'Breadth'], short.map(function(x){
        var r = x.returns || {};
        return { cells: [e(x.name), isNum_(r.vol) ? n(r.vol, 1) + '%' : '—', isNum_(r.maxDD) ? n(r.maxDD, 1) + '%' : '—',
          isNum_(r.fromHigh) ? n(r.fromHigh, 1) + '%' : '—', isNum_(r.quartersBeat) ? r.quartersBeat + ' of ' + r.quarters : '—',
          r.breadth ? r.breadth.above + ' of ' + r.breadth.of : '—'] };
      }), { num: [1, 2, 3, 4, 5], widths: ['30%', '13%', '14%', '14%', '15%', '14%'] })
    + '<p class="mut">Volatility: the yearly spread of weekly returns. Largest fall: the deepest drop from a high over three years. Breadth: '
    + 'how many of the bellwethers close above their own 52-week average.</p>';
  }

  /* 07 — rotation */
  if(K){
    var qp = arr(F.rows).filter(function(x){ return x.eligible && isNum_(x.parts.performance) && isNum_(x.parts.outlook); });
    if(qp.length >= 3){
      var qc = { leading: [], improving: [], fading: [], lagging: [] };
      qp.forEach(function(x){ var k = A.quadrant[x.name]; if(qc[k]) qc[k].push(S(x.short) || x.name); });
      out += S3('Where Each Sector Stands: Past Against Future')
        + K.scatter({ title: 'Past performance against the growth outlook, ranks', source: 'Application scoring', wide: true,
            xLabel: 'Past performance rank', yLabel: 'Outlook rank', xRange: [0, 100], yRange: [0, 100],
            xMid: 50, yMid: 50,
            points: qp.map(function(x){ return { x: x.parts.performance, y: x.parts.outlook, title: S(x.short) || x.name, emph: top.some(function(t){ return t.name === x.name; }) }; }),
            note: 'Top right, leading: strong so far and expected to keep growing. Top left, improving: lagged, but a strong outlook. Bottom right, '
              + 'fading: strong so far, a weaker outlook. Bottom left, lagging.' })
        + tbl(['Leading', 'Improving', 'Fading', 'Lagging'], [{ cells: [e(qc.leading.join(', ') || '—'), e(qc.improving.join(', ') || '—'),
            e(qc.fading.join(', ') || '—'), e(qc.lagging.join(', ') || '—')] }], { widths: ['25%', '25%', '25%', '25%'] });
    }
  }

  /* 08 — valuation against growth */
  if(K){
    var vp = arr(F.rows).filter(function(x){ return x.eligible && isNum_(x.valuation.ratio) && isNum_(x.outlook.earningsGrowth3y); });
    var vMid = (function(){ var g = vp.map(function(x){ return x.outlook.earningsGrowth3y; }).sort(function(a, c){ return a - c; });
      return g.length ? (g.length % 2 ? g[(g.length - 1) / 2] : (g[g.length / 2 - 1] + g[g.length / 2]) / 2) : 0; })();
    if(vp.length >= 3) out += S3('Valuation Against Growth')
      + K.scatter({ title: 'P/E against its own history, and forecast earnings growth', source: 'Research and application', wide: true,
          xLabel: 'P/E as a multiple of its own history', yLabel: 'Forecast earnings growth % a year',
          xRange: [0.5, 1.5], yRange: [0, 30], shade: 'tl', xMid: 1, yMid: vMid,
          points: vp.map(function(x){ return { x: Math.min(x.valuation.ratio, 2), y: Math.max(-20, Math.min(x.outlook.earningsGrowth3y, 60)),
            title: x.shortlisted ? (S(x.short) || x.name) : '', emph: top.some(function(t){ return t.name === x.name; }) }; }),
          note: 'Left of 1.0 the sector trades below its own history; right of it, above. Higher is faster forecast growth; the split across is '
            + 'the median, ' + n(vMid, 1) + '% a year. The green corner, top left, is growth not yet paid for. Only the shortlist is named; '
            + 'growth is drawn between −20% and 60%, the P/E multiple up to 2.' });
  }

  /* 09 — near misses */
  if(arr(A.whyNot).length){
    out += S3('Why Not the Next Three')
      + tbl(['Rank', 'Sector', 'Behind the 3rd', 'Where it trails', 'Where it leads'], A.whyNot.map(function(w){
          var lab = function(g){ return FINDER_PILLAR_LABEL[g.k] + ' ' + n(Math.abs(g.pts), 1) + ' pts'; };
          return { cells: [String(w.rank), e(w.name), n(w.behind, 1) + ' pts', e(w.trails.map(lab).join('; ') || '—'), e(w.leads.map(lab).join('; ') || '—')] };
        }), { num: [0, 2], widths: ['8%', '26%', '14%', '28%', '24%'] })
      + '<p class="mut">Points of score: the gap on a pillar times its weight. A near miss that leads on valuation but trails on performance is '
      + 'cheaper but has not yet shown it.</p>';
  }

  /* 10 — sensitivity */
  if(A.sensitivity){
    var Sv = A.sensitivity;
    out += S3('How Much the Top 3 Depends on the Weights')
      + tbl(['Weights tried', 'Top 3 then'], Sv.variants.map(function(v){
          var same = v.top3.every(function(t){ return top.some(function(x){ return x.name === t; }); }) && v.top3.length === top.length;
          return { cells: [e(v.label), (same ? '' : '<b>') + e(v.top3.join(', ')) + (same ? '' : '</b>')] };
        }), { widths: ['32%', '68%'], chunk: 16 })
      + '<p class="mut">Each pillar’s weight moved five points, the rest scaled to keep 100; and all seven equal. In bold: a different Top 3. '
      + Sv.holds.map(function(h){ return e(h.name) + ' stays in ' + h.in + ' of ' + Sv.of; }).join('; ') + '.</p>';
  }

  /* 11 — macro */
  var mc = (p && p.macro) || null;
  if(mc && Object.keys(mc).length){
    var mrow = function(lab, now, prev, unit, means, dp){ dp = dp == null ? 2 : dp;
      return isNum_(now) ? { cells: [lab, n(now, dp) + (unit || ''), isNum_(prev) ? n(prev, dp) + (unit || '') : '—', means] } : null; };
    var mr = [
      mrow('Repo rate', mc.repoRate, mc.repoRatePrev, '%', 'Lower rates help banks’ lending growth, real estate, autos and capital goods'),
      mrow('CPI inflation', mc.cpi, null, '%', 'Low inflation leaves room for rate cuts and helps consumption', 1),
      mrow('Real GDP growth, latest quarter', mc.gdpGrowth, null, '%', 'The backdrop for cyclical sectors', 1),
      mrow('Brent crude, US$ a barrel', mc.crude, mc.crudeYearAgo, '', 'Higher hurts aviation, paints, chemicals and oil marketers; helps upstream oil', 1),
      mrow('US$ / ₹', mc.usdInr, mc.usdInrYearAgo, '', 'A weaker rupee helps IT, pharma and exporters; hurts importers'),
      mrow('US 10-year yield', mc.us10y, null, '%', 'Higher yields draw foreign money away from emerging markets'),
      mrow('FPI net in Indian equity, 3 months, ₹ Crs', mc.fpiIndiaNet3mCr, null, '', 'Foreign buying lifts large caps first', 0),
      mrow('MSCI India, 1 year', mc.msciIndia1y, null, '%', 'Set against MSCI Emerging Markets below', 1),
      mrow('MSCI Emerging Markets, 1 year', mc.msciEm1y, null, '%', 'India against its peers for foreign money', 1)
    ].filter(Boolean);
    if(mr.length) out += S3('The Macro Backdrop')
      + tbl(['Reading', 'Now', 'A year ago', 'What it means for sectors'], mr, { widths: ['28%', '12%', '12%', '48%'] })
      + '<p class="mut">As at ' + e(S(mc.asOf) || '—') + (mc.source ? ' · ' + e(S(mc.source)) : '') + '.</p>';
  }

  /* 12 — every sector */
  out += S3('The Full Ranking')
    + tbl(['#', 'Sector', 'Score', 'Perf.', 'Fund.', 'Outlook', 'Value', 'Risk', 'Stance', 'Conf.'],
        arr(F.rows).map(function(x){
          return { cells: [String(x.rank), '<b>' + e(x.name) + '</b>' + (x.shortlisted ? ' ★' : '')
              + (!x.eligible ? '<br><span class="mut">no ' + e(arr(x.missing1).filter(function(k){ return k === 'performance' || k === 'outlook'; }).join(' or ')) + '</span>' : ''),
            n(x.score, 1), n(x.parts.performance, 0), n(x.parts.fundamentals, 0), n(x.parts.outlook, 0), n(x.parts.valuation, 0), n(x.parts.risk, 0),
            stanceOf(x), confOf(x)] };
        }), { num: [0, 2, 3, 4, 5, 6, 7], headWrap: true, widths: ['5%', '27%', '8%', '7%', '7%', '8%', '7%', '7%', '13%', '11%'], chunk: 14 })
    + '<p class="mut">★ shortlist, scored on all seven pillars; the rest on the five of the screen. The ' + e(BN) + ' returned '
    + finderPct(b.y1) + ', ' + finderPct(b.y2) + ' and ' + finderPct(b.y3) + ' over 1 year and over 2 and 3 years a year'
    + (b.checked ? ', as the application measured it.' : ', as the research states it.') + '</p>';

  /* 13 — what moved */
  if(cmp){
    var moved = arr(cmp.rows).filter(function(r){ return r.rankThen == null || Math.abs(r.move || 0) >= 3 || r.rankNow <= 5; });
    out += S3('What Moved Since the Previous Screen')
      + tbl(['Sector', 'Rank then', 'Rank now', 'Score then', 'Score now', 'Move', 'Largest pillar change'], moved.map(function(r){
          return { cells: [e(r.name), r.rankThen == null ? 'new' : String(r.rankThen), String(r.rankNow),
            n(r.scoreThen, 1), n(r.scoreNow, 1), r.move == null ? '—' : (r.move > 0 ? '▲ ' + r.move : r.move < 0 ? '▼ ' + (-r.move) : '—'),
            r.biggest ? e(FINDER_PILLAR_LABEL[r.biggest.k]) + ' ' + (r.biggest.d > 0 ? '+' : '') + n(r.biggest.d, 0) : '—'] };
        }), { num: [1, 2, 3, 4, 5], widths: ['27%', '9%', '9%', '10%', '10%', '9%', '26%'], headWrap: true })
      + '<p class="mut">Listed: the sectors that moved three places or more, and the five highest ranked now.</p>';
  }

  /* Build 35 — earlier picks, followed since */
  var TR = arr(p && p.track).filter(function(t){ return arr(t.picks).some(function(x){ return isNum_(x.rel); }); });
  if(TR.length){
    out += S3('Track Record of Earlier Screens')
      + tbl(['Screen', 'Top 3 then', 'Against the ' + e(BN) + ' since', 'Average'], TR.slice(-10).reverse().map(function(t){
          return { cells: [e(dOnly(t.asOf)) + (t.approved ? ' <span class="mut">approved</span>' : ''), e(t.picks.map(function(x){ return x.name; }).join(', ')),
            t.picks.map(function(x){ return isNum_(x.rel) ? finderPct(x.rel) : '—'; }).join(' / '),
            isNum_(t.average) ? finderPct(t.average) + '<br><span class="mut">' + t.ahead + ' of ' + t.of + ' ahead</span>' : '—'] };
        }), { widths: ['16%', '42%', '26%', '16%'] })
      + '<p class="mut">How each pick\u2019s strength against the ' + e(BN) + ' has moved from the screen\u2019s date to the latest month, measured '
      + 'by the application from Upstox prices. Positive: the sector has beaten the index since it was picked. A screen\u2019s picks are '
      + 'followed for as long as the application keeps three years of prices for them.</p>';
  }

  /* 14 — method in full */
  out += S3('Method in Full')
    + '<div class="lead"><p>' + e(S(F.basis)) + '</p><p>The application fetches each sector index, or the sector’s largest stocks where no '
    + 'index answers, from Upstox, and uses its own returns, volatility and falls in place of the research’s wherever it can. Strong recent '
    + 'performance often lasts for months, but it also reverses; that is why the outlook, policy and valuation together carry more weight than '
    + 'past returns. Stances are relative to the other sectors and look 12 months ahead. Nothing here is a recommendation or advice.</p></div>';

  /* 15 — sources */
  var srcs = arr(p && p.sources);
  if(srcs.length) out += S3('Sources')
    + tbl(['Source', 'Used for'], srcs.slice(0, 40).map(function(x){ return { cells: [e(x.source), e(arr(x.for).slice(0, 6).join('; ') + (x.for.length > 6 ? ' and ' + (x.for.length - 6) + ' more' : ''))] }; }),
      { widths: ['50%', '50%'], chunk: 20 });

  var warn = arr(p && p.warnings);
  if(warn.length){
    out += S3('Gaps in this research')
      + '<div class="mut" style="margin-bottom:1.2mm">Printed rather than hidden. Each is asked for again in the follow-up.</div>'
      + eqList(warn.slice(0, 20));
  }

  var built = blocksFromBody(out);
  return packDoc(p, lang, {
    B: built.B, TITLES: built.TITLES, leadIn: leadIn,
    runHead: DOC, docName: DOC,
    shellTitle: 'Sector Finder — ' + DOC,
    noContents: true, seedPages: 14, maxPages: 28
  });
}

/* Build 34. A Top 3 sector's policy, Budget and global evidence from the
   deep dive: flows, ownership, targets, schemes, Budget, trade measures and
   the prices that drive its profits. */
function finderDeepBlock(x, dd, K){
  var out = '';
  var dm = x.deep || {};
  var bits = [];
  if(isNum_(dm.flows)) bits.push('foreign portfolio investors ' + (dm.flows >= 0 ? 'added' : 'took out') + ' ' + n(Math.abs(dm.flows), 1) + '% of their holding in 12 months'
    + (dd.flows && isNum_(dd.flows.fpiNet12mCr) ? ' (₹' + n(dd.flows.fpiNet12mCr, 0) + ' Crs)' : ''));
  if(isNum_(dm.ownership)) bits.push('institutional holding of the bellwethers ' + (dm.ownership >= 0 ? 'up ' : 'down ') + n(Math.abs(dm.ownership), 1) + ' points in a year');
  if(isNum_(dm.budget)) bits.push('Budget allocation growing ' + n(dm.budget, 1) + '% a year' + (isNum_(dm.utilisation) ? ', ' + n(dm.utilisation, 0) + '% of it actually spent in the latest year' : ''));
  if(isNum_(dm.globalGrowth)) bits.push('global market forecast to grow ' + n(dm.globalGrowth, 1) + '% a year'
    + (isNum_(dm.indiaShare) ? ', India’s share ' + (dm.indiaShare >= 0 ? 'up ' : 'down ') + n(Math.abs(dm.indiaShare), 1) + ' points' : ''));
  if(bits.length) out += '<p><b>From the deep dive.</b> ' + e(bits.join('; ').replace(/^./, function(c){ return c.toUpperCase(); })) + '.</p>';
  var tg = arr(dd.targets).filter(function(t){ return t && S(t.target); });
  var sch = arr(dd.schemes).filter(function(t){ return t && S(t.name); });
  if(tg.length || sch.length){
    var rows = tg.slice(0, 5).map(function(t){ return { cells: ['Target: ' + e(S(t.target)), (isNum_(t.current) ? n(t.current, 0) : '—') + ' now → '
        + (isNum_(t.goal) ? n(t.goal, 0) : '—') + ' ' + e(S(t.unit)) + (t.by ? ' by ' + e(S(t.by)) : '')] }; })
      .concat(sch.slice(0, 5).map(function(t){ return { cells: ['Scheme: ' + e(S(t.name)), (isNum_(t.disbursed) ? '₹' + n(t.disbursed, 0) + ' Crs' : '—') + ' disbursed of '
        + (isNum_(t.outlay) ? '₹' + n(t.outlay, 0) + ' Crs' : '—') + (isNum_(t.disbursed) && t.outlay > 0 ? ' (' + n(t.disbursed / t.outlay * 100, 0) + '%)' : '')
        + (t.asOf ? '<br><span class="mut">as at ' + e(S(t.asOf)) + '</span>' : '')] }; }));
    out += '<figure class="fblock" style="margin:0"><h5>Government targets and scheme money</h5>' + tbl(['Item', 'Progress'], rows, { kv: true, widths: ['42%', '58%'] }) + '</figure>';
  }
  var bud = arr(dd.budget).filter(function(t){ return t && isNum_(t.be); });
  if(K && bud.length >= 2){
    var ord = bud.slice().sort(function(a, c){ return String(a.fy) < String(c.fy) ? -1 : 1; });
    out += K.columns({ title: e(x.name) + ': Union Budget allocation', source: 'Union Budget documents, via the research', unit: '₹ Crs',
      categories: ord.map(function(t){ return S(t.fy); }),
      vFmt: function(t){ return n(t, 0); }, yFmt: function(t){ return n(t, 0); },
      series: [{ name: 'Budget Estimate', values: ord.map(function(t){ return t.be; }) },
        { name: 'Actual or revised', values: ord.map(function(t){ return isNum_(t.actual) ? t.actual : isNum_(t.re) ? t.re : null; }) }] });
  }
  var pol = arr(dd.policy).filter(function(t){ return t && S(t.event); });
  if(pol.length) out += '<figure class="fblock" style="margin:0"><h5>Policy, regulation and trade measures</h5>'
    + tbl(['Measure', 'Date', 'Effect'], pol.slice(0, 8).map(function(t){ return { cells: [e(S(t.event)) + (t.detail ? '<br><span class="mut">' + e(S(t.detail)) + '</span>' : ''),
        e(S(t.date) || '—'), t.impact > 0 ? '<span class="pos">helps</span>' : t.impact < 0 ? '<span class="neg">hurts</span>' : 'neutral'] }; }),
      { widths: ['64%', '16%', '20%'] }) + '</figure>';
  var drv = arr(dd.drivers).filter(function(t){ return t && S(t.name) && isNum_(t.now); });
  if(drv.length) out += '<figure class="fblock" style="margin:0"><h5>What drives its profits</h5>'
    + tbl(['Driver', 'Now', 'A year ago', 'Change', 'For the sector'], drv.slice(0, 6).map(function(t){
        var ch = isNum_(t.yearAgo) && t.yearAgo !== 0 ? (t.now / t.yearAgo - 1) * 100 : null;
        var good = ch == null ? null : (ch >= 0) === /help/i.test(S(t.effect));
        return { cells: [e(S(t.name)) + (t.unit ? ' <span class="mut">(' + e(S(t.unit)) + ')</span>' : ''), n(t.now, 2), isNum_(t.yearAgo) ? n(t.yearAgo, 2) : '—',
          ch == null ? '—' : finderPct(ch), good == null ? '—' : good ? '<span class="pos">favourable</span>' : '<span class="neg">unfavourable</span>'] };
      }), { num: [1, 2, 3], widths: ['34%', '14%', '14%', '14%', '24%'] }) + '</figure>';
  return out;
}

global.EQDocs = { buildDeck:buildDeck, buildEventNote:buildEventNote, buildResultNote:buildResultNote, buildTearSheetDoc:buildTearSheetDoc, buildCompany:buildCompany, buildExec:buildExec, buildUpdate:buildUpdate, buildFinder:buildFinder,
                   buildCompanyExec:buildCompanyExec,
                   buildSector:buildSector,
                   charts:{ financials:chartFinancials, gauge:chartGauge,
                            peers:chartPeers, donut:chartDonut, ladder:chartLadder,
                            columns:chartColumns, columnsLine:chartColumnsLine,
                            waterfall:chartWaterfall, heat:chartHeat },
                   buildScorecard:buildScorecard, S:S,
                   /* exposed for the suites: the lot ladder and the date
                      arithmetic are the two pieces worth testing on their own */
                   _lotRows:lotRows, _keyDates:keyDates };
})(window);
