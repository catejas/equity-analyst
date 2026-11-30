/* Build 38: a company reply is not refused over the wording of a red-flag
 * category or a source's evidence label (Tejas, 01-12-2026: the BEL reply,
 * third of the Top 3, "was not saved" over "working capital", "margins",
 * "order book" and three sources labelled CLAIM). */
import fs from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { ROOT, REAL } from './_paths.mjs';
const { parsePayload, normaliseFlagCategory, normaliseEvidence } = await import(ROOT + '/src/core/payload-schema.js');
const { buildReport } = await import(ROOT + '/src/core/report.js');
const { evaluateKillSwitch } = await import(ROOT + '/src/core/ranking.js');
const { buildResearchPrompt } = await import(ROOT + '/src/core/prompt-builder.js');
let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };

console.log('\nReading the words');
ok('"Customer Concentration" and "data integrity" are read as the categories', normaliseFlagCategory('Customer Concentration') === 'customerConcentration' && normaliseFlagCategory('data integrity') === 'dataIntegrity');
ok('"debt" is solvency, "pledge" is promoter, "litigation" is regulatory', normaliseFlagCategory('debt') === 'solvency' && normaliseFlagCategory('pledge') === 'promoter' && normaliseFlagCategory('litigation') === 'regulatory');
ok('"working capital" is not guessed into a kill-switch category', normaliseFlagCategory('working capital') === null);
ok('"fact", "Calculated", "forecast" are read as FACT, CALCULATION, ESTIMATE', normaliseEvidence('fact') === 'FACT' && normaliseEvidence('Calculated') === 'CALCULATION' && normaliseEvidence('forecast') === 'ESTIMATE');
ok('"CLAIM" is not guessed', normaliseEvidence('CLAIM') === null);

console.log('\nThe real BEL reply of 27-11-2026');
const text = fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8');
const r = parsePayload(text);
ok('it now validates with no errors', r.errors.length === 0, r.errors.join(' | '));
ok('the three categories are kept as written, each with a note', ['working capital', 'margins', 'order book'].every((c) => r.warnings.some((x) => x.includes(`category "${c}"`) && /kept as written/.test(x)))
  && r.payload.companies[0].redFlags[1].category === 'working capital');
ok('the three CLAIM sources are kept, the label set aside with a note', r.payload.companies[0].sources.filter((s) => s.evidenceAsSent === 'CLAIM' && s.evidence === null).length === 3
  && r.warnings.filter((x) => /evidence "CLAIM"/.test(x)).length === 3);
const ks = evaluateKillSwitch({ ...r.payload.companies[0], redFlags: [...r.payload.companies[0].redFlags, { category: 'working capital', severity: 'severe', detail: 'TEST' }] });
ok('a severe flag outside the categories is reported but does not bar the Top 3', JSON.stringify(ks).includes('outside the standard categories') && !(ks.reasons || []).some((x) => /working capital/.test(x)));
const b = buildReport(r.payload);
const w = new JSDOM('<!doctype html><body></body>').window;
w.EQ = { scoring: await import(ROOT + '/src/core/scoring.js'), indicators: await import(ROOT + '/src/core/indicators.js') };
const sb = { window: w, document: w.document, navigator: { language: 'en-IN' }, console }; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(ROOT + '/charts.js', 'utf8'), sb); vm.runInContext(fs.readFileSync(ROOT + '/render.js', 'utf8'), sb);
const p = { meta: { sector: r.payload.run.sector, analysis_datetime: new Date().toISOString() }, report: b.report, warnings: b.warnings, companyIndex: 0, standalone: true };
const t = sb.window.EQDocs.buildCompany(p, 'en').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok('the company report builds, with no NaN or undefined', t.length > 20000 && !/\bNaN\b|\bundefined\b/.test(t), t.length);
/* Target = 320 × .25 + 440 × .5 + 550 × .25 = 437.5; price 399 → +9.6% → Hold. */
ok('its investment summary: target ₹438, +9.6%, Hold', /Rating by the bands · Hold/.test(t) && /Target ₹438 · price ₹399\.00 · \+9\.6%/.test(t));

console.log('\nThe prompt');
const pr = buildResearchPrompt({ sector: 'Shipping and marine' });
ok('says there is no CLAIM label, and where working capital, margins and order book go', /There is no CLAIM label/.test(pr) && /working capital and cash conversion go under accounting, margins and order book under execution/.test(pr));
console.log(`\n${ran - fail}/${ran} checks pass`);
process.exit(fail ? 1 : 0);
