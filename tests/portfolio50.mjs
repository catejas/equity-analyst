/* Build 50: the reader's own portfolio. Every figure here is a TEST value
 * worked by hand; BEL's call is from Tejas's real reply of 27-11-2026. */
import fs from 'node:fs';
import { ROOT, REAL } from './_paths.mjs';
import * as P from '../src/core/portfolio.js';
import { callOf } from '../src/core/calls.js';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };

console.log('\nXIRR, by hand');
ok('₹1,000 to ₹1,100 in exactly a year is 10%', P.xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2026-01-01', amount: 1100 }]) === 10);
ok('₹1,000 to ₹1,210 in two years is 10% a year', P.xirr([{ date: '2024-01-01', amount: -1000 }, { date: '2025-12-31', amount: 1210 }]) === 10);
/* -1000 on day 0, -1000 at 182.5 days, +2200 at 365: r solves
   -1000*1.r^1 ... checked by substitution below. */
const two = P.xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2025-07-02', amount: -1000 }, { date: '2026-01-01', amount: 2200 }]);
const f = (r) => -1000 * (1 + r) ** (365 / 365) - 1000 * (1 + r) ** ((365 - 182) / 365) + 2200;
ok('two buys: the rate that zeroes the flows', two != null && Math.abs(f(two / 100)) < 1, String(two));
ok('no rate for a loss-free flow of one sign, or under a month', P.xirr([{ date: '2025-01-01', amount: -1000 }]) === null && P.xirr([{ date: '2026-01-01', amount: -1000 }, { date: '2026-01-20', amount: 1100 }]) === null);
ok('a loss is negative: ₹1,000 to ₹800 in a year is −20%', P.xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2026-01-01', amount: 800 }]) === -20);

console.log('\nAverage cost and gains');
const T = [{ symbol: 'BEL', side: 'buy', qty: 100, price: 300, date: '2025-06-01' }, { symbol: 'BEL', side: 'buy', qty: 100, price: 350, date: '2025-12-01', charges: 0 },
  { symbol: 'BEL', side: 'sell', qty: 50, price: 400, date: '2026-06-01' }].map((t) => P.cleanTxn(t).txn);
const pos = P.positions(T)[0];
ok('average cost ₹325; 50 sold at ₹400 realise ₹3,750; 150 left at cost ₹48,750', pos.avgCost === 325 && pos.realised === 3750 && pos.qty === 150 && pos.cost === 48750, JSON.stringify({ a: pos.avgCost, r: pos.realised, q: pos.qty, c: pos.cost }));
const withCh = P.positions([P.cleanTxn({ symbol: 'X', side: 'buy', qty: 10, price: 100, charges: 20, date: '2026-01-01' }).txn])[0];
ok('charges are part of the cost (₹1,020 for 10 at ₹100 with ₹20)', withCh.cost === 1020 && withCh.avgCost === 102);
const now = new Date('2026-12-08T10:00:00Z');
const sm = P.summary(T, { BEL: { price: 399, asOf: '2026-12-07' } }, { now });
ok('valued at ₹399: ₹59,850, unrealised ₹11,100 (+22.77%)', sm.total.value === 59850 && sm.total.unrealised === 11100 && sm.total.unrealisedPct === 22.77 && sm.total.realised === 3750);
ok('the XIRR uses every buy and sell and today’s value', sm.total.xirrPct === P.xirr([{ date: '2025-06-01', amount: -30000 }, { date: '2025-12-01', amount: -35000 }, { date: '2026-06-01', amount: 20000 }, { date: '2026-12-08', amount: 59850 }]));
ok('a holding without a price is not totalled as if worth nothing', (() => { const s = P.summary(T.concat([P.cleanTxn({ symbol: 'HAL', side: 'buy', qty: 5, price: 4000, date: '2026-01-01' }).txn]), { BEL: { price: 399 } }, { now }); return s.total.unpriced === 1 && s.total.unrealised === null && s.total.xirrPct === null; })());
const over = P.summary([P.cleanTxn({ symbol: 'Y', side: 'buy', qty: 10, price: 10, date: '2026-01-01' }).txn, P.cleanTxn({ symbol: 'Y', side: 'sell', qty: 15, price: 12, date: '2026-02-01' }).txn], {}, { now });
ok('selling more than was bought is flagged, never short', over.rows[0].qty === 0 && over.rows[0].oversold === true && over.rows[0].realised === 20);

console.log('\nAgainst the research and the model');
const call = callOf(JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8')).companies[0]);
const s2 = P.summary(T.concat([P.cleanTxn({ symbol: 'SBIN', side: 'buy', qty: 10, price: 800, date: '2026-01-01' }).txn]), { BEL: { price: 320 }, SBIN: { price: 900 } },
  { now, calls: { BEL: { rating: call.rating, target: call.target, bear: call.bear } }, model: { BEL: 60 } });
const al = s2.alerts.map((a) => a.symbol + ':' + a.what).join(' | ');
ok('BEL at its bear case is flagged; SBIN is held but not researched', /BEL:At ₹320, below the research's bear case of ₹320/.test(al) && /SBIN:Held, but not researched/.test(al), al);
const bel = s2.rows.find((r) => r.symbol === 'BEL');
ok('weights add to 100 and sit beside the model’s', Math.abs(s2.rows.filter((r) => r.open).reduce((a, r) => a + r.weightPct, 0) - 100) < 0.05 && bel.modelPct === 60 && s2.rows.find((r) => r.symbol === 'SBIN').modelPct === 0);
ok('more than 25% in one company is flagged', s2.alerts.some((a) => a.symbol === 'BEL' && /caps one at 25%/.test(a.what)));

console.log('\nWhat is typed');
ok('a symbol is cleaned; quantity, price and date are checked', P.cleanTxn({ symbol: 'bel.ns', side: 'Buy', qty: '10', price: '399.5', date: '2026-12-01' }).txn.symbol === 'BEL'
  && P.cleanTxn({ symbol: 'BEL', qty: 0, price: 1, date: '2026-01-01' }).ok === false && P.cleanTxn({ symbol: 'BEL', qty: 1, price: -1, date: '2026-01-01' }).ok === false
  && P.cleanTxn({ symbol: 'BEL', qty: 1, price: 1, date: '2099-01-01' }).ok === false && P.cleanTxn({ symbol: '', qty: 1, price: 1, date: '2026-01-01' }).ok === false);
const csv = P.csvOf(T);
ok('the CSV lists every transaction in date order', csv.split('\r\n')[0] === 'Date,Symbol,Side,Quantity,Price,Charges' && csv.split('\r\n')[1] === '2025-06-01,BEL,buy,100,300,0' && csv.split('\r\n').length === 5);
ok('portfolio.js is precached', fs.readFileSync(ROOT + '/sw.js', 'utf8').includes("'./src/core/portfolio.js'"));

console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
