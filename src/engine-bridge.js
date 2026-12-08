// engine-bridge.js — the engine is written as ES modules and tested under Node.
// The app shell, the document builders and the PDF pipeline are classic
// scripts, as they were in the IPO app. This module is the only seam between
// the two: it imports the engine once and hangs it on window under a single
// name, then announces that it is ready.
//
// Nothing else may import the engine directly. One seam is auditable; a dozen
// scattered imports are not.

import * as scoring from './core/scoring.js';
import * as rubrics from './core/rubrics.js';
import * as ranking from './core/ranking.js';
import * as model from './core/model.js';
import * as valuation from './core/valuation.js';
import * as metrics from './core/metrics.js';
import * as technicals from './core/technicals.js';
import * as forensic from './core/forensic.js';
import * as litigation from './core/litigation.js';
import * as multibagger from './core/multibagger.js';
import * as integrity from './core/integrity.js';
import * as schema from './core/payload-schema.js';
import * as repair from './core/repair.js';
import * as compose from './core/compose.js';
import * as screen from './core/screen.js';
import * as indicators from './core/indicators.js';
import * as models from './core/models.js';
import * as prompt from './core/prompt-builder.js';
import * as report from './core/report.js';
import * as compare from './core/compare.js';
import * as store from './data/store.js';
import * as prices from './core/prices.js';
import * as instruments from './core/instruments.js';
import * as commentary from './core/commentary.js';
import * as scenario from './core/scenario.js';
import * as completeness from './core/completeness.js';
import * as fx from './core/fx.js';
import * as update from './core/update.js';
import * as readcheck from './core/readcheck.js';
import * as finder from './core/finder.js';
import * as filings from './core/filings.js';
import * as workbook from './core/workbook.js';
import * as calls from './core/calls.js';
import * as peers from './core/peers.js';
import * as quant from './core/quant.js';
import * as season from './core/season.js';
import * as fetched from './core/fetched.js';
import * as portfolio from './core/portfolio.js';

/* The price layer looks companies up in the library the app keeps on the
   device. Wiring it here keeps prices.js free of storage, so it still runs
   under Node in the tests. */
prices.useInstrumentLibrary((symbol) => instruments.isinFor(symbol));

const EQ = Object.freeze({
  version: {
    methodology: scoring.METHODOLOGY_VERSION,
    payloadSchema: schema.PAYLOAD_SCHEMA_VERSION,
  },
  scoring, rubrics, ranking, model, valuation, metrics, technicals,
  forensic, litigation, multibagger, integrity, schema, prompt, report,
  compare, store, repair, compose, screen, indicators, models, prices, instruments, commentary, scenario,
  completeness, fx, update, readcheck, finder, filings, workbook, calls, peers, quant, season, fetched, portfolio,

  // The three calls the shell actually makes.
  buildPrompt: prompt.buildResearchPrompt,
  buildUpdatePrompt: prompt.buildUpdatePrompt,
  parsePayload: schema.parsePayload,
  buildReport: report.buildReport,
});

window.EQ = EQ;
window.dispatchEvent(new CustomEvent('eq:ready', { detail: EQ.version }));
