/* Build 39, in the real app in Chrome.
 *
 * What Tejas met on 02-12-2026:
 * - Update did not take him to the gold AI tool box (on Solo there was no
 *   gold frame at all, and the scroll ran while the alert was open).
 * - After an Update import the automatic price check read "checked for 0"
 *   and "not checked", while Check prices again worked a minute later: the
 *   first requests after returning from the AI app failed, and the empty
 *   result was saved as final.
 * Also: the folded "How to use the Finder" is a live status bar, the notes
 * are folded, the price check and depth box sit above Approve Top 3, and
 * Export JSON is a solid blue button. The screen is TEST DATA. */
import { chromium } from 'playwright-core';
import { finderFixture } from './_finderfix.mjs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };

const fx = finderFixture({});
const candles = (n) => {
  const out = []; const now = Date.now();
  for (let i = 0; i < n; i++) {
    const t = new Date(now - i * 864e5).toISOString().slice(0, 10) + 'T00:00:00+05:30';
    const c = 100 - i * 0.01; out.push([t, c, c, c, c, 1, 0]);
  }
  return out;
};

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const page = await b.newPage({ viewport: { width: 430, height: 930 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
page.on('dialog', (d) => d.accept());
/* The price source is "asleep" until told otherwise. */
let awake = false, asked = 0;
await page.route('**/api.upstox.com/**', async (route) => {
  asked++;
  if (!awake) return route.abort('failed').catch(() => {});
  await new Promise((r) => setTimeout(r, 120));
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'success', data: { candles: candles(420) } }) }).catch(() => {});
});
await page.route('**/bharatstockapi.com/**', (r) => r.abort('failed'));
await page.goto('http://127.0.0.1:8848/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.waitForFunction(() => window.EQ && window.EQ.finder && window.EQDocTools, null, { timeout: 15000 });
const ev = (fn, arg) => page.evaluate(fn, arg);
const sleep = (m) => page.waitForTimeout(m);
await ev(() => {
  navigator.clipboard.writeText = () => Promise.resolve();
  /* Short waits so the test does not sit for minutes. */
  FINDER_RETRY_WAIT[0] = 1500; FINDER_RETRY_WAIT[1] = 1500; FINDER_RETRY_WAIT[2] = 1500; FINDER_RETRY_WAIT[3] = 1500;
});

console.log('\nThe Finder page');
const lay = await ev(() => {
  const at = (id) => document.getElementById(id);
  const before = (a, c) => !!(at(a).compareDocumentPosition(at(c)) & Node.DOCUMENT_POSITION_FOLLOWING);
  return {
    notes: !!document.querySelector('#finderBox details.fnotes') && !document.querySelector('#finderBox details.fnotes').open,
    notesText: /Two stages/.test(document.querySelector('#finderBox details.fnotes').textContent),
    order: before('btnFinderDeep', 'finderMsg') && before('finderMsg', 'btnFinderRecheck') && before('btnFinderRecheck', 'finderDepth') && before('finderDepth', 'finderTable'),
    json: at('btnFinderExport').classList.contains('ico') && at('btnFinderExport').classList.contains('ico-pdf'),
    pdfBg: getComputedStyle(document.querySelector('#finderDocs .ico-pdf[data-doc="finder"]')).backgroundImage,
    jsonBg: getComputedStyle(at('btnFinderExport')).backgroundImage
  };
});
ok('the notes under Sector Finder are folded, and still there', lay.notes && lay.notesText);
ok('Deep Dive, then the price message, Check prices again and the depth box, then the table with Approve Top 3', lay.order);
ok('Export JSON is a solid button like PDF, same colour', lay.json && lay.jsonBg === lay.pdfBg, lay.jsonBg.slice(0, 60));

console.log('\nThe price source does not answer at first');
await ev((o) => { document.getElementById('btnFinderImport').click(); document.getElementById('importText').value = '```json\n' + JSON.stringify(o) + '\n```'; }, fx);
await sleep(300); await ev(() => document.getElementById('btnDoImport').click()); await sleep(600);
await ev(() => document.getElementById('btnSaveImport').click());
let sawBusy = false, sawBar = '';
for (let i = 0; i < 40; i++) {
  await sleep(100);
  const s = await ev(() => ({ busy: FINDER_BUSY, bar: (document.getElementById('fsBar') || {}).textContent || '' }));
  if (s.busy && /Fetching Prices/.test(s.bar)) { sawBusy = true; sawBar = s.bar; break; }
}
ok('while it runs, the folded bar reads "Step 2 · Fetching Prices, wait…"', sawBusy, sawBar.slice(0, 80));
for (let i = 0; i < 150; i++) { await sleep(200); if (await ev(() => !FINDER_BUSY && FINDER_STATE.phase === 'retry')) break; }
const st1 = await ev(() => {
  const r = libRead().filter((x) => x.kind === 'finder').slice(-1)[0];
  return { phase: FINDER_STATE.phase, err: !!(r.data.verified && r.data.verified.error), need: finderNeedsCheck(r),
    bar: document.getElementById('fsBar').textContent, msg: document.getElementById('finderMsg').textContent };
});
ok('an empty check is not saved as final: marked failed and still owed', st1.err && st1.need, JSON.stringify(st1).slice(0, 120));
ok('the app says it will try again by itself, with nothing to press', st1.phase === 'retry' && /trying again in/.test(st1.bar) && /tries again by itself/.test(st1.msg), st1.bar.slice(0, 90));

awake = true;
let done = false;
for (let i = 0; i < 240; i++) {
  await sleep(250);
  done = await ev(() => { const r = libRead().filter((x) => x.kind === 'finder').slice(-1)[0];
    return !FINDER_BUSY && FINDER_STATE.phase === 'done' && !!r.data.verified && !r.data.verified.error && Object.keys(r.data.verified.sectors || {}).length > 0; });
  if (done) break;
}
ok('once the source answers, the app checks the prices by itself, no button pressed', done, 'requests ' + asked);
const st2 = await ev(() => ({ bar: document.getElementById('fsBar').textContent, chips: [...document.querySelectorAll('#fsBar .fschip')].map((c) => c.className + ':' + c.textContent),
  open: document.querySelector('#finderSteps details').open }));
ok('six coloured steps with short names, step 1 now reads Update', st2.chips.length === 6 && /Update/.test(st2.chips[0]) && /Prices Checked/.test(st2.chips[1]) && /Fill the Gaps/.test(st2.chips[2]) && /Deep Dive/.test(st2.chips[3]) && /Approve Top 3/.test(st2.chips[4]) && /Research Top 3/.test(st2.chips[5]), st2.chips.join(' | ').slice(0, 160));
ok('steps 1 and 2 are marked done', /done/.test(st2.chips[0]) && /done/.test(st2.chips[1]));
ok('the bar is folded until opened', st2.open === false);
await ev(() => document.querySelector('#finderSteps summary').click()); await sleep(200);
const st3 = await ev(() => { renderFinder(); const d = document.querySelector('#finderSteps details'); return { open: d.open, li: d.querySelectorAll('.fsteplist li').length }; });
ok('opened, it shows the six steps in detail, and stays open when redrawn', st3.open && st3.li === 6, JSON.stringify(st3));

console.log('\nEvery prompt leads to the gold AI tool box on the page on show');
await ev(() => window.scrollTo(0, 0));
await ev(() => document.getElementById('btnFinderUpdate').click());
await sleep(900);
const u = await ev(() => { const r = document.getElementById('toolRow'), box = r.closest('.card').getBoundingClientRect();
  return { armed: r.classList.contains('armed'), inView: box.top < innerHeight && box.bottom > 0 }; });
ok('Finder Update arms the gold row on Sectors and scrolls to it', u.armed && u.inView, JSON.stringify(u));
await ev(() => { setPending(''); document.querySelector('nav button[data-tab="solo"]').click(); window.scrollTo(0, 0); });
await sleep(400);
await ev(() => deliverPrompt('test prompt', 'Update prompt copied'));
await sleep(900);
const so = await ev(() => { const r = document.getElementById('toolRowSolo'), box = r.closest('.card').getBoundingClientRect(), cs = getComputedStyle(r);
  return { armed: r.classList.contains('armed'), outline: cs.outlineStyle, inView: box.top < innerHeight && box.bottom > 0 }; });
ok('on Solo the gold row is framed and scrolled to (it had no frame before)', so.armed && so.outline === 'solid' && so.inView, JSON.stringify(so));
await ev(() => { document.querySelector('nav button[data-tab="company"]').click(); window.scrollTo(0, 0); });
await sleep(400);
await ev(() => deliverPrompt('test prompt', 'Update prompt copied'));
await sleep(900);
const co = await ev(() => { const r = document.getElementById('toolRowCo'), box = r.closest('.card').getBoundingClientRect();
  return { armed: r.classList.contains('armed'), inView: box.top < innerHeight && box.bottom > 0 }; });
ok('on Companies too', co.armed && co.inView, JSON.stringify(co));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
