/* Build 47 in the real app in Chrome, with the real default (folded): the
 * Solo boxes, the reports, depth and figures folds, the Setup page's order and
 * headings, Title Case on every heading on every page, and keys kept out of
 * backups. BEL is Tejas's real reply. */
import { REAL } from './_paths.mjs';
import { chromium } from 'playwright-core';
import fs from 'node:fs';

let fail = 0, ran = 0;
const ok = (l, p, d) => { ran++; if (!p) fail++; console.log(`  ${p ? 'ok  ' : 'FAIL'}  ${l}${d != null && d !== '' ? '  — ' + d : ''}`); };
const BEL = JSON.parse(fs.readFileSync(REAL + '/bel-company-27-11-2026.json', 'utf8'));

const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { try { localStorage.setItem('eq.foldTest', 'on'); } catch (e) {} });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message.split('\n')[0]));
p.on('dialog', (d) => d.accept());
await p.route('**/api.upstox.com/**', (r) => r.abort('failed'));
await p.route('**/data/filings/**', (r) => r.fulfill({ status: 404, body: '' }));
await p.goto('http://127.0.0.1:8848/index.html');
await p.waitForTimeout(2500);
await p.waitForFunction(() => window.EQ && window.EQLib && window.applyFolds);
await p.evaluate(() => window.EQLib.ready);
await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });
/* A closed fold's contents keep a box in Chrome; checkVisibility sees through it. */
const shown = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); return !!e && e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 0; }, sel);

console.log('\nSolo: folded by default');
await p.click('nav button[data-tab="solo"]'); await p.waitForTimeout(500);
ok('Independent Company Research starts folded, its fields hidden', await p.evaluate(() => document.getElementById('soloCoBox').classList.contains('folded')) && !(await shown('#soloCo')));
ok('Independent Sector Research starts folded, titled as such', await p.evaluate(() => document.getElementById('segBox').classList.contains('folded') && document.getElementById('segBoxName').textContent === 'Independent Sector Research'));
await p.click('#soloCoBox > h2'); await p.waitForTimeout(200);
ok('a tap on the heading opens it', await shown('#soloCo') && await shown('#btnSoloImport'));
await p.click('#btnSoloImport'); await p.fill('#importText', JSON.stringify(BEL)); await p.click('#btnDoImport'); await p.waitForTimeout(400);
await p.click('#btnSaveImport'); await p.waitForTimeout(2000);
ok('it stays open through the redraw after an import', await shown('#soloCo'));
ok('reports folded to one line: Reports, 6 ready', await p.evaluate(() => { const d = document.querySelector('#soloDocs details.fold'); return d && !d.open && /Reports/.test(d.querySelector('summary').innerText) && /6 ready/.test(d.querySelector('summary').innerText); }) && !(await shown('#soloDocs [data-doc="solo:report"][data-act="make"]')));
ok('depth folded, with its figure in the line; Copy Follow-Up Prompt in view', await p.evaluate(() => { const d = document.querySelector('#soloDepth .depth details.fold'); return d && !d.open && /Depth Of This Research/i.test(d.querySelector('summary').innerText) && /\d+%/.test(d.querySelector('summary').innerText); }) && await shown('#soloDepth .topup-copy'));
ok('figures checked folded to one line', await p.evaluate(() => { const d = document.querySelector('#soloDepth .chk details.fold'); return d && !d.open && /Figures Checked/i.test(d.querySelector('summary').innerText); }) && !(await shown('#soloDepth .getfiled-btn')));
await p.click('#soloDepth .chk summary'); await p.waitForTimeout(200);
const grid = await p.evaluate(() => [...document.querySelectorAll('#soloDepth .chkgrid .btn')].filter((x) => x.style.visibility !== 'hidden').map((x) => { const r = x.getBoundingClientRect(); return { t: x.innerText.trim(), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) }; }));
ok('opened: five buttons, the same size, three to a row', grid.length === 5 && new Set(grid.map((g) => g.w)).size === 1 && new Set(grid.map((g) => g.h)).size === 1 && new Set(grid.map((g) => g.y)).size === 2 && grid[0].t === 'Check Figures', JSON.stringify(grid.map((g) => g.t)));
await p.click('#soloDocs summary'); await p.waitForTimeout(200);
ok('Reports opens to the documents', await shown('#soloDocs [data-doc="solo:report"][data-act="make"]'));
await p.evaluate(() => renderReportPage()); await p.waitForTimeout(300);
ok('and stays open through a redraw', await shown('#soloDocs [data-doc="solo:report"][data-act="make"]'));
ok('the folded line names the company and its depth', await p.evaluate(() => /Bharat Electronics/.test(document.getElementById('soloSum').textContent) && /depth \d+%/.test(document.getElementById('soloSum').textContent) && !/·\s*·/.test(document.getElementById('soloSum').textContent)), await p.evaluate(() => document.getElementById('soloSum').textContent));
const co1 = await p.evaluate(() => docRows('co1', true, null, false, null));
ok('Top 3 company boxes use the same folded reports', /<details class="fold docfold" data-fold="docs:co1"/.test(co1));

console.log('\nSetup');
await p.click('nav button[data-tab="setup"]'); await p.waitForTimeout(400);
const heads = await p.evaluate(() => [...document.querySelectorAll('#tab-setup > .card > h2')].map((h) => h.textContent.trim()));
ok('the six headings, in his order', heads.join(' | ') === 'Filed Financial Statements | Market Price Historical Data | Company & ISIN Library | Data & Privacy | API Key | How to Install Application', heads.join(' | '));
ok('Back Up & Restore sits inside Data & Privacy, with Erase', await p.evaluate(() => { const c = document.getElementById('backupBox'); return /Data & Privacy/.test(c.querySelector('h2').textContent) && /Back Up & Restore/.test(c.querySelector('h3').textContent) && !!c.querySelector('#btnBackup') && !!c.querySelector('#btnWipe') && !!c.querySelector('#btnRestore'); }));
ok('no IPO or RHP wording left in the footer', await p.evaluate(() => !/RHP|SEBI-registered adviser/.test(document.querySelector('#tab-setup .footer').textContent)));
const bk = await p.evaluate(() => { localStorage.setItem('eq.key', 'sk-ant-TEST'); localStorage.setItem('eq.bharatKey', 'bsk_TEST'); localStorage.setItem('eq.ghToken', 'github_pat_TEST'); return JSON.stringify(backupObject().settings); });
ok('a backup carries no API key, price key or GitHub token', !/sk-ant-TEST|bsk_TEST|github_pat_TEST/.test(bk));

console.log('\nTitle Case on every heading, every page');
const bad = [];
for (const tab of ['sector', 'company', 'solo', 'scenario', 'score', 'setup']) {
  await p.click(`nav button[data-tab="${tab}"]`); await p.waitForTimeout(400);
  await p.evaluate(() => { document.querySelectorAll('.card[data-fold]').forEach((c) => setFold(c.getAttribute('data-fold'), true)); });
  await p.waitForTimeout(150);
  /* Build 48 rule: each word capitalised, "and" as "&", "to" lowercase (except first). */
  const found = await p.evaluate((tab) => {
    const out = [];
    document.querySelectorAll(`#tab-${tab} h2, #tab-${tab} h3, #tab-${tab} details > summary`).forEach((h) => {
      if (!h.offsetParent || h.closest('.fsteps')) return;
      const c = h.cloneNode(true); c.querySelectorAll('.tag,.fs-r,.rank-badge,select,.fsbar,small,button').forEach((x) => x.remove());
      const text = c.textContent.replace(/\s+/g, ' ').trim();
      const words = text.match(/[A-Za-z][A-Za-z'’]*/g) || [];
      const wrong = words.filter((w, i) => (w === 'to' ? i === 0 : w === 'To' ? i > 0 : /^and$/i.test(w) || w[0] === w[0].toLowerCase()));
      if (wrong.length) out.push(tab + ': "' + text.slice(0, 50) + '" (' + wrong.join(',') + ')');
    });
    return out;
  }, tab);
  bad.push(...found);
}
ok('every heading: each word capitalised, & for and, to in lowercase', bad.length === 0, bad.slice(0, 6).join(' | '));

ok('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(`\n${ran - fail}/${ran} passed`);
process.exit(fail ? 1 : 0);
