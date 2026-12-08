# Releasing a new build

Two lines change per release, and they must match.

1. `index.html` — near the top:
   `<script>window.APP_BUILD="2026.09.10.1";</script>`
2. `sw.js` — line 4:
   `var BUILD = '2026.09.10.1';`

The cache name is `equity-analyst-` plus that build, so a new build can never be
served out of an old cache. The Setup page prints the build it is running and
says "serving an older cache, reload twice" when the two disagree, which is the
only reliable way to tell whether a change actually reached the device.

Use `YYYY.MM.DD.n`, with `n` counting releases within the day.

## Replacing the files on the host

Unzip, edit the two lines, re-upload the contents. Nothing else changes: no build
step, no dependency install, no server. The folder you upload is the folder that
is served.

A phone that already has the app installed picks up the new build on the second
launch: the first fetches it, the second runs it. That is how service workers
behave and it is not a fault.

## Current build

`08-12-2026.50` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 50: **less work for the research tool, and your own portfolio.** The
second and third parts of Tejas's choice of 08-12-2026.
- **Figures filled from the published statements** (the daily job's
  Screener.in files), only where the research left them out, and marked:
  - **peers:** ROE, revenue growth and EBITDA margin of each listed peer from
    its latest full year; the peer table marks them with a small "p" and
    says where they came from;
  - **the Sector Finder:** each bellwether's latest quarter against the same
    quarter a year earlier, its EPS history and trailing EPS, after a screen
    is saved and once a day; the price check then re-runs on them, and the
    follow-up stops asking for what was filled. On the real 22-11 screen,
    SBIN in Banking is filled from its file;
  - Fetch Now and the daily job now also fetch the peers, the bellwethers and
    the holdings.
- **My Portfolio** (Companies page, folded): dated buys and sells (with
  charges), valued at the latest price; average cost, realised and
  unrealised gain, XIRR for each holding and in total, weight against the
  model portfolio; flags when a holding is rated Reduce or Sell, below the
  bear case, past the target, over 25% of the whole, or not researched yet;
  transactions as a CSV. Kept on the device and in backups. Not advice: a
  record of the reader's own decisions set against the research.

Build 49: **results season.** Tejas, 08-12-2026 ("Build next phase"; he chose
results season, using fetched data, and a portfolio tracker, plus the small
open items).
- **A quarter published before the research has it:** the daily job's
  published statements (Screener.in, on the research's basis) are read once a
  day for every company. A quarter newer than the research's is noted on the
  company (never written into the research's own figures), and:
  - the coverage card raises an alert with its growth on a year ago, and
    buttons for the Result Note and the update prompt;
  - the Result Note reviews it, labelled "published", with a note that it is
    a cross-check until the research is updated or the filing brought in.
- **Fixed:** the fetcher sorted quarters as text (Q4FY26 above Q2FY27); an
  identical reply pasted again was saved as a new version once the rupee
  check had run (since build 22).
- **Housekeeping:** CAREERP and ZOMATO read as their current listings (CPCAP,
  ETERNAL; same ISINs); the 25 Upstox index names checked against Upstox's
  own file, two corrected to its case (NIFTY CONSR DURBL, NIFTY IND
  DIGITAL); the unused src/data/provider.js removed.

Build 48: **headings with &, and the Sectors, Scenario and Score redesign.**
Tejas, 07-12-2026.
- **Heading rule:** every word capitalised, "and" written as "&", "to" in
  lowercase unless it starts the heading (Company & ISIN Library, Data &
  Privacy, How to Install Application). PDF reports keep their own style.
- **Scenario:** the value sits in a bar above the sliders and stays in view,
  and moves while a slider moves; presets in one row (Research, Bear, Bull);
  drivers in two folds (Operating, Valuation), each with its help behind an
  ⓘ; What You Changed lists the drivers moved from the research.
- **Score:** the company is the one picker; the sector study sits in a fold;
  four tiles, the first the rating and target against the price; the
  explanation and the report fold away.
- **Sectors:** each Top 3 sector box folds to one line with its score; the
  version picker is one small line; Weights and Track Record share one fold,
  Your Review; a ranking row's notes sit behind its ⓘ; Re-check shows only
  when a check is due or failed.
- **Watchlist** (Companies): add an NSE symbol; its name, the price when
  added and now, Research (to Solo) and Remove. Kept on the device; the
  symbols go with Fetch Now to the filings job.
- **Accounting Quality Rank** (Companies, coverage card): each company's
  forensic score, ranked across the companies in the app.
- **Reports:** a risk-and-reward chart beside the football field (each case
  as a move from today's price, with its probability, and the weighted
  target), and the EPS estimate trail drawn as a chart once there are two
  versions.

Build 47: **a cleaner Companies, Solo and Setup.** Tejas, 07-12-2026, with
four annotated screenshots.
- **Folding, default closed:** Independent Company Research and Independent
  Sector Research (Solo), every Top 3 company box (Companies and Solo), and
  inside every box the Reports list, Depth Of This Research and Figures
  Checked. A folded box shows its heading and one line (company, version,
  date, depth). Copy Follow-Up Prompt stays in view. What the reader opens
  stays open through redraws until the app is closed. Reports fold on the
  Sectors page too (Top 3 sector boxes, the Finder's Sector Screen, the
  Independent Sector Research study).
- **Figures Checked:** five equal buttons, three to a row (Check Figures,
  Filed Figures, Second Source, Excel Model, Event Note).
- **Solo:** the sector box keeps the heading "Independent Sector Research";
  the study's name moves to the line under it.
- **Setup**, in his order and words: Filed Financial Statements, Market Price
  Historical Data, Company And ISIN Library, Data And Privacy (Back Up And
  Restore merged in, with Erase), API Key, How To Install Application.
  Backups now leave out every key (Anthropic, BharatStock, GitHub). The
  footer's IPO-era wording replaced.
- **Title Case on every heading:** headings, fold lines and document names
  are capitalised word by word by the stylesheet, so a new one cannot slip;
  the wording fixed at source too.

Build 46: **three fixes, the approved footnote, and figures cross-checked against
published statements every day.** From Tejas, 07-12-2026.
- **AI tool buttons:** the Solo row's buttons were never wired (only the
  Sectors and Companies rows were). One delegated handler now serves every
  tool button on every page; the tool opens even with no prompt built yet or
  when copying is refused.
- **Slides as a PDF:** the Slides row always saved a web page. Each slide is
  now a landscape page; PDF opens the preview, Share sends a .pdf, and the PDF
  writer takes each page's orientation from its shape. Title slide drawn in
  solid navy (gradients are not drawn); charts carry their own stylesheet.
- **Footnote:** Tejas's approved wording (not registered with SEBI as an
  Investment Adviser or a Research Analyst; academic study and private
  circulation; ratings and targets are the tool's calculations).
- **Data from more sources, every day.** Probed from GitHub: NSE does not
  answer, BSE refuses (403), Yahoo's robots.txt disallows, Moneycontrol and
  ICICI Direct load their figures by script, Sharekhan has none in the page.
  Screener.in and Groww answer with statements. tools/sources.mjs reads them
  (honest User-Agent, robots.txt obeyed, paced, a site that keeps failing is
  dropped for the run). The job runs daily, fetches every company the app
  asked for plus watch.txt and those already held, and stops asking NSE after
  three failures.
- **Cross-check, not override:** filings.crossSources sets the research
  beside Screener.in and Groww (agrees within 2%; research differs; sources
  differ). Shown in each company box (checked by itself once a session) and
  in the report under "How the figures were checked". Only an exchange
  filing replaces a figure.
- **Setup → Market Data:** the last run and which sources answered; Fetch now
  (starts the job from the phone with a fine-grained GitHub token kept on the
  device and out of backups, or opens the Actions page with the symbols
  copied).

Build 45: **the next phase: valuation on the book, peers ranked, our own
estimates tracked, results on the calendar.**
- **Residual income** (`valuation.residualIncome`): book today plus the
  present value of each year's profit above the cost of equity on opening
  book, plus a terminal value. Book from the last reported equity; it grows
  by the payout actually paid (three-year average of DPS / EPS); EPS from the
  driver model. A section in Pillar 4 with the year-by-year table and the
  sum, and a bar on the valuation range (cost of equity ±1 point).
- **Factor scores against peers** (`src/core/quant.js`): value (P/E, P/B,
  EV/EBITDA), quality (ROE, ROA, EBITDA margin, NIM, gross NPA) and growth
  (revenue, advances) as percentiles in the peer table, 100 the best. A
  metric is ranked only when three or more companies report it; loss-making
  multiples are left out. Momentum is shown, not ranked (no peer returns).
- **How our estimates moved:** each recorded call now carries the driver
  model's EPS for the next three years (`report.estimatesOf`); the company
  report and the result note show the trail, version by version, with the
  change against the version before and since the first.
- **Results calendar** on the coverage card, always visible: each covered
  company's next results date, soonest first, with the next step (preview
  in the week before, review in the ten days after), and "Add results dates
  to my calendar (.ics)" — all-day events with a two-day reminder.

Build 44: **academic use, not SEBI research; filed results fetched on a schedule.**
Tejas, 07-12-2026: he is not, and will not be, SEBI-registered; the tool and
its reports are for academic study and private circulation, not advice.
- Build 42's SEBI material is gone: the Publisher card, each company's
  declarations, the "not a registered Research Analyst" banner, the
  Regulation 19–21 rows and warnings, and the Regulation 16 dealing alert.
- The footnote disclaimer (academic and private circulation, not advice) is
  on every page as before; the company report's Disclosures table is build
  41's again. The result note, tear sheet (two pages again), event note and
  slides carry the footnote.
- `.github/workflows/filings.yml`: GitHub fetches NSE's filed results every
  Sunday and Wednesday at 06:47 IST into data/filings/, which "Get filed
  figures from NSE" reads. It can also be run by hand from the Actions tab.

Build 43: **the rest of the plan's backlog.**
- **Peers like with like:** figures dated far apart or mixing TTM and
  financial-year bases are flagged under the peer table; a peer whose year
  ends in another month has its EPS and P/E put on the April–March year
  (the prompt now asks peers for fyEndMonth, price and epsByYear).
- **Inputs and their prices:** each key commodity's share of costs gives the
  EBITDA hit from a 10% price rise (the prompt asks for commodityLinks).
- **Event Note:** a prompt for one event (an order, an acquisition, a rule
  change); its reply, imported, becomes a 2–3 page note with the call and
  footnote.
- **Model portfolio** on the coverage card: Buy and Hold calls with 5% or more
  upside, weighted by upside over volatility, 25% cap, liquidity cap, cash.
- **Web version** of every document (Web button): one responsive page to
  read on a phone or put online. **Slides (5):** a five-slide deck per
  company, landscape when printed.

Build 42: **reports fit to share, filed results fetched, the drivers his.**
Tejas's decisions of 07-12-2026.
- **SEBI disclosures** (the reports are shared): a Publisher card on Setup
  (analyst, entity, SEBI RA number, RAASB membership, grievances, AI-use
  statement) and each company's own declarations (holding at month-end,
  compensation, officer role, market making, other interests). Every company
  report, result note and tear sheet prints the Regulation 19, 20 and 21
  disclosures and the standard warnings. Without a registration number, the
  reports say up front that they are not research recommendations. The
  coverage card shows the Regulation 16 dealing window after each report.
- **Filed results from NSE:** "Get filed figures from NSE" reads
  data/filings/<SYMBOL>.json, written by tools/fetch-filings.mjs (NSE's
  financial-results and integrated-filing listings, consolidated first).
  The scheduled job that runs it needs Tejas's go-ahead (see doc 54).
- **Drivers:** the Scenario page now starts from the research's own rates
  (sent in percent) and its overrides reach the report and the Excel model.

Build 41: **the model, the valuation and coverage between reports.** The rest
of the gap-analysis plan (project doc 52, builds 41–48 there, in one build).
- **The driver model runs on real replies.** BEL's and PNB's replies sent the
  model's rates as percentages and the model refused them, so it never ran on
  a real company; rates are now read as sent. The DCF counts cash in net debt.
- **Lenders** are valued on book: justified P/B = (ROE − g) / (COE − g), with
  a sensitivity grid, in the report and the football field.
- **Model in Excel:** each company box exports an .xlsx with history, the
  forecast, a live DCF (change WACC or growth in the sheet), the
  probability-weighted target and rating as formulas, sensitivities and checks.
- **Coverage:** every call (rating, target, price) is recorded on the device;
  the Companies page opens on a coverage card with alerts (past the target,
  below the bear case, results due), each company's call and the track record.
- **Reports:** price against our target, rating and target history, the latest
  quarter and the next, risks to our call, guidance given and delivered,
  credit ratings, ownership in detail, ESG from the BRSR, and a disclosures
  appendix. The prompt and the depth check ask for the new data.
- **New documents:** Result Note and Tear Sheet for every company.
- **Back up and restore** on the Setup page: the whole library and settings in
  one file.

Build 40: **the figures are checked against the company's own filing.**
First build of the gap-analysis plan (project doc 52).
- **Filed figures:** every company box has a "Figures checked" panel. Bring
  the results XBRL (.xml) from NSE or BSE, or a CSV of the results (periods
  down or across, in crore or lakh); the app reads it, sets each filed figure
  against the research for the same period, and the filing wins. The company
  report gains "How the figures were checked", listing every difference.
- **Second source:** a prompt asks a different research tool to look up the
  figures that drive the target on its own; its reply, brought back with
  Import, is set beside the research.
- **Sense checks:** profit must tie to tax, EPS to shares, assets to equity
  and liabilities; margins, tax rates and share counts in range.
- **Follow-ups (the open decision, recommended answer taken):** an item not
  found two or more times is asked last, briefly, with its search record;
  Budget, schemes and global share are not asked of sectors they do not
  apply to.

Build 39: **prices are checked by themselves, and every prompt leads to the
gold tool box.**
- Every copied prompt (Update, Find Sectors, Deep Dive, Top 3 sector and
  company boxes, Solo, follow-up) now takes the page to the gold AI tool box
  on the page on show, after the message is closed, with a short pulse. The
  Solo page's box had no gold frame at all; it has now.
- The automatic price check after an import no longer saves "checked for 0".
  A check that reaches no price at all is a check that did not happen: the
  app waits for the connection, retries by itself (6 s, 20 s, 1 min, 3 min),
  and again when the app comes back to the screen or the connection returns.
  A check that misses some sectors runs once more by itself, as Check prices
  again does.
- "How to use the Finder" is folded into a coloured status bar: six steps
  with short names (Find Sectors or Update, Fetching Prices, Fill the Gaps,
  Deep Dive, Approve Top 3, Research Top 3) and a live bar while prices are
  fetched. Opened, it shows the steps in detail.
- The notes under Sector Finder are folded. The price-check message, Check
  prices again and the depth box (Copy follow-up prompt) now sit under Deep
  Dive and above Approve Top 3. Export JSON is a solid blue button like PDF.

Build 38: **a company reply is no longer refused over a word.** Tejas's
reply for Bharat Electronics (third of the Top 3, Shipping and marine) "was
not saved": three red-flag categories in the tool's own words ("working
capital", "margins", "order book") and three sources labelled "CLAIM".
- A red-flag category in another spelling is read as the standard one
  ("Customer Concentration", "data integrity", "debt", "pledge"); anything
  else is kept as written, with a note. As before, such a flag is reported but
  cannot bar the Top 3 on its own: the app does not guess which kill-switch
  category was meant.
- A source's evidence label in another form is read as the standard one
  ("fact", "Calculated", "forecast"); one that cannot be read ("CLAIM") is kept
  beside the source as `evidenceAsSent`, with a note. The label feeds no
  score.
- The prompt now says the six labels are the only ones (no CLAIM) and where
  working capital, margins and order book go.
- The real BEL reply is a fixture; `payload38.mjs` (12) checks it saves and
  builds its report.

## Build 37

`26-11-2026.37` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 37: **company research, to the standard of the ICICI Securities
reports** Tejas sent on 26-11-2026 (PFC conviction pick, Tata Steel Shubh
Nivesh, Vedanta Aluminium), reviewed from the company side. In every company
report — Top 3 and independent — and in each company's Executive Summary:
- **Investment summary:** a rating by the bands (Buy above 15% upside, Hold
  −5% to 15%, Reduce −15% to −5%, Sell below −15%) on a target that is the
  probability-weighted fair value of the three valuation cases; key facts
  (market cap, debt, cash, enterprise value, 52-week range, equity capital,
  face value); and a key financial summary of five reported years and two
  forward (consensus, else the driver model) with the past and forward
  growth beside them. No EBITDA lines for a lender.
- **Operations, drivers and what has changed:** capacity and the expansion
  pipeline; unit economics now, a year ago and guided; the key assumption the
  earnings turn on and a 10% move each way; estimate revisions; the business
  mix over five years (chart); raw-material security; the debt path; asset
  quality from its peak (lenders); corporate actions; the latest quarter and
  next quarter's guidance; policy that touches the company.
- **Sum of the parts** carries a holding-company discount.
- The research prompt asks for all of it, the depth check counts it (a
  lender is asked for asset quality in place of capacity, unit economics, raw
  materials and the debt path), and the follow-up asks for what is missing.
- Tests: `company37.mjs` (17, hand-worked).

## Build 36

`26-11-2026.36` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 36: **replies in parts, imported as one** (Tejas, 26-11-2026: 12 to 15
follow-ups to reach 80%; "at the end, i can get one or two JSON for import").
A chat reply has a length limit, so asking the tool to join the parts at the
end only gives one reply that is cut off. The app joins them instead.
- **The prompts ask for parts.** The screen comes in 6 parts of 7 sectors
  (the benchmark in part 1), Deep Dive in 5 parts of 2 sectors (the macro
  block in part 1), follow-ups in parts of up to 8 sectors. The tool sends
  Part 1, stops, and sends the next when told "next". Each part carries
  `run.part { n, of, id }`. A part too long is split, and "of" raised.
- **Or one file.** Where the tool can make a downloadable file, it puts
  everything in one `.json` file instead; **Import file** reads it at once.
- **Denser replies:** short sources, one-sentence search reasons, and keys
  with no value left out, never sent as 0 or "".
- **The tray.** A part pasted on its own is held on the device until the set
  is complete, with "Parts waiting: 4 of 6" in the Finder box and "Read them
  now" / "Discard". The last part joins them all; the screen is saved once
  and the price check runs once.
- **Several blocks in one paste** (a whole day's replies, prose between
  them) are joined at once: your file of 26-11-2026 imports as one.
- **Export JSON** saves the whole joined screen as one file.
- A bare JSON object (a file) and a Finder block carrying only "run" and
  "sectors" are now recognised.
- New `src/core/parts.js`; `combineBlocks` in `completeness.js`.
- Tests: `finder36.mjs` (23), `finder36ui.mjs` (12).

## Build 35

`26-11-2026.35` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 35, from Tejas's screenshots and real replies of 26-11-2026.

**The repeated EPS request, found and fixed.** His research tool said the app
"isn't saving" the EPS it sent and kept asking for it. Replayed in the app,
all seventeen blocks save and no figure is lost. The cause was the app's own
price check: it sent about thirty requests to Upstox at once, some were
refused, and each sector it then could not price was asked of the tool as
"EPS missing"; when the whole check failed, every sector was. Now:
- requests go four at a time, and a refused (429), failed or timed-out one is
  tried again after a pause; a not-found is not;
- a company priced before keeps its P/E when the feed fails, on the same EPS;
  a sector checked before keeps its returns, marked with their date;
- each company the app cannot price carries its reason (feed refused, not in
  the instrument list, under two years of prices), shown in the depth box;
- EPS already sent is never asked again; only companies with under three
  years of EPS are;
- a check that cannot run at all keeps the last one, rather than asking for
  everything again;
- one company's search-log entry no longer marks a 41-sector item
  "searched" or lends it that company's reason.

**Pages:** Sectors (the Finder and the Top 3 Sectors), Companies (the
companies of the Finder's Top 3 sectors), Solo (Independent Company Research,
and Independent Sector Research with its own Top 3 companies), Scenario,
Score, Setup.

**The Finder:** the Top 3 on show with Sectors 4 to 41 folded (★ the rest of
the shortlist); the review on the ranking itself (Approve Top 3 above it,
Take out / Put in with a note on each row); the seven weights in aligned rows;
a "How to use the Finder" guide, each step marked done, saying when to use
Deep Dive and Check prices again.

Tests: new `finder35.mjs` (24) and `finder35ui.mjs` (9), on the real replies,
now a fixture (`tests/fixtures/real/finder-26-11-2026-replies.txt`);
`finder31`, `finder34ui`, `finderui`, `scenariopage`, `versions`,
`twosectors` and `completeness` updated for the moved boxes and new rule.

## Build 34

`26-11-2026.34` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 34, the second and last of the builds Tejas approved on 26-11-2026 (the
planned third was folded in): the **Sector Screen report rebuilt** so a reader
can see how the ranking was reached and judge it, and the **reader's own
judgement** added to the app.
- A **stance** for every sector, 12 months ahead: Overweight (the Top 3),
  Neutral, Underweight (the bottom quarter of the screen).
- A **confidence grade** (High, Medium, Low) from the measures found, whether
  returns were checked against prices, and whether the outlook is a forecast.
  Deep-dive measures are not counted against sectors off the shortlist.
- New sections: how the ranking is reached; each Top 3 sector's score taken
  apart with its deep-dive evidence (thesis, targets and scheme money, Budget
  chart, policy and trade measures, profit drivers, bull and bear, catalysts,
  graded risks); the shortlist's score by pillar; a heat map of every sector
  against every pillar; returns and relative strength against the Nifty 500
  with volatility, falls and breadth; the rotation quadrant; valuation against
  growth; why the next three missed; how far the Top 3 depends on the
  weights (15 variants); the macro backdrop; the full ranking with stance and
  confidence; every source.
- **Your own weights** for the seven pillars (Sector page, Weights), scaled to
  100 and kept on the device; the report says when they are in use.
- **Your review**: take a sector out of the Top 3 or put one in, always with a
  note; a call without a note is not applied. The report prints the app's Top
  3 and yours side by side with every reason. The review stays with the
  screen when a follow-up is merged.
- **Approve the Top 3** before researching its companies; researching an
  unapproved Top 3 asks first. An approval is marked "changed since" if the
  Top 3 later moves.
- **Track record**: each screen's final Top 3 and date is kept on the device
  and followed afterwards against the Nifty 500 from the app's price check.
- **What moved** now names each sector's largest pillar change.
- `charts.js` scatter: the tinted corner can be chosen and split at a value.
- Tests: `finder34.mjs` (51 checks, worked by hand), `finder34ui.mjs` (35).

## Build 33

`26-11-2026.33`. Build 33, the first of three approved by Tejas on 26-11-2026 to make the
Sector Finder a professional screen:
- **Returns over 1, 2 and 3 years** (2 and 3 as an annual rate, the 3-year
  weighted most), against the **Nifty 500**; the Nifty 50 kept beside it.
- **Risk measured by the app** from four years of weekly prices
  (`sector-metrics.js`): volatility, largest fall, distance from the high,
  quarters beating the index (of 12), relative-strength trend, position
  against the 52- and 100-week averages, breadth of the bellwethers.
  Baskets are chain-linked, so a later listing joins without a jump.
- **Seven pillars**, as in the Independent Sector Research: past performance
  20, fundamentals 15, outlook 20, government and policy 15, global and
  regional 10, valuation 10, risk 10.
- **Two stages.** The screen scores all 41 on the five pillars the app can
  measure, and shortlists ten. **Deep Dive** asks, for the shortlist only, for
  the evidence the five ICICI Securities samples rest on: NSDL sector FPI
  flows, Budget allocation over five years and its use, scheme outlay against
  money disbursed, national targets, policy and trade measures (safeguard
  duties, CBAM), global market and India's share, profit drivers now and a
  year ago, graded risks, thesis/bull/bear/catalysts, five quarters of
  shareholding, and a macro backdrop. The Top 3 come from the shortlist on all
  seven pillars.
- The screen also asks each bellwether's ROE, net debt to EBITDA and the
  three-month change in consensus EPS.
- New suite `finder33.mjs`; earlier suites updated to the new model.

Build 32, Tejas's decisions of 23-11-2026 after follow-ups 8 and 9:
- **The price check is queued.** A check asked for while one runs runs
  next; a result whose data stamp (`finderStamp`) no longer matches the
  screen is thrown away and run again. His three follow-ups, imported back to
  back, had left the first check, run before his EPS arrived, stamped on the
  merged screen, so P/E history read "the app works it out" for good. On
  launch, a screen whose check was run on older data is checked again. A
  **Check prices again** button, and progress ("6 of 41 sectors…").
- **Calendar years** (CY21 = 31-12-2021) and estimate years (FY27E) are read:
  ABB's EPS can now be priced.
- **The outlook, in tiers.** Published (the research's sector forecast, or the
  companies' consensus estimates as the site shows them, year by year; with
  two forecast years the third is extended at their trend), then Guidance
  (the company's own), then Past (its last three years' EPS growth, capped at
  ±50% a year, counted at half weight). A sector takes the best tier its
  companies reached and the median of those companies only.
- **A badge on the outlook figure only**: Published, Guidance or Past, in the
  ranking table (tap for the source) and the Sector Screen PDF.
- A past-trend figure is scored but still asked for in every follow-up.
- New suites `finder32.mjs`, `finder32ui.mjs`; follow-ups 8 (two parts) and 9
  added as fixtures.

Build 31, after seven real follow-ups that still left a dozen sectors without
sector-wide figures (Tejas: "Find a way to get data. It's all listed
companies."). The tool now sends each bellwether company's own figures and
the application works the sector out:
- **Sales and profit:** each company's latest quarter and the same quarter a
  year earlier (`bellwethers[].quarter`), summed by the app. A company that
  swung to a loss is counted; a loss in both years scores as the loss
  narrowing or widening.
- **Valuation:** each company's EPS for five years and TTM
  (`bellwethers[].eps`, `epsTtm`). The price check fetches six years of
  monthly prices and works out each company's own P/E history (month-end
  close over the EPS of the latest year whose accounts were out); the sector
  is the median of its companies.
- **Outlook:** each company's consensus EPS and revenue growth
  (`bellwethers[].forecast`); the sector is their median.
- **The research's own sector figure comes first**; the companies fill only
  what it lacks, and the PDF says which.
- **The follow-up names the companies** to look up, by symbol. What the app
  measures itself (returns of any sector with an index or two bellwethers;
  P/E history once EPS is in) is not asked of the tool, until the app's own
  check fails for it. A check that could not run at all is recorded as
  failed, so the research is asked instead.
- New suite `finder31.mjs`; the real fixtures now include follow-ups 5 to 7.

Build 30, from the five real Finder payloads of 22-11-2026 (base plus four
follow-ups). Nothing in them went unread; the gaps were structural:
- **The P/E's own history, however it is published.** A five-year median
  ("pe5yMedian") or a long-run median ("peMedian", "peMedianSince") stands in
  for the five-year average, including one the tool wrote only in its source
  note ("Long-run median P/E 16.4 since 2003"). A median of a series under
  three years old is not used, and is still asked for.
- **Each part from the measures it has.** Momentum is 3m 25 / 6m 35 / 1y 40
  (1y required); business is profit 60 / revenue 40; outlook is earnings 60 /
  demand 40, so a niche sector with only a demand forecast still scores. A
  part built from fewer measures is marked partial.
- **Like with like.** A return the app measured is set against the Nifty 50
  the app measured on the same date, not the tool's month-end figure.
- **The app's job is left to the app.** A sector with no index and with
  bellwethers is no longer asked for its returns: the follow-up tells the
  tool not to search, and the app's price check measures it. The check runs
  six sectors at a time, its stocks in parallel; a stock listed under a year
  ago counts for 3 and 6 months, and each period is averaged over the stocks
  that have it.
- **A follow-up's "not found" notes** for figures it carries are now set
  aside on the saved, merged screen (they were set aside on a copy).
- Real run: 23 → 27 sectors eligible before the price check, 32 after it.
  New suite `finderreal.mjs` replays the five payloads.

Build 29, from Tejas's first real Sector Finder run (22-11-2026: 77% depth,
3 of 8 checks, 25 "not found" notes for figures the reply carried; "it
directly affect the ranking of Top3 … Fix this any how"):
- **A gap no longer decides the Top 3.** Past momentum and the outlook (70 of
  100 points) must be there for a Top 3 place. Business momentum or
  valuation that could not be established counts as average (50th
  percentile), marked "counted as average". Momentum needs the 1-year
  return (a missing 3- or 6-month one is left out); business needs profit
  growth; outlook needs earnings growth.
- **The app reads replies as tools write them.** Numbers as text ("12.5%",
  "22.4x", "12-14%", "(4.2)", "25 bps") are read as numbers; one-string lists
  ("SBIN, HDFCBANK"; "a; b") and { text } items become lists; sector names
  ("IT", "Banks", "Oil & Gas", "Hotels & Tourism") are read as the list's;
  figures beside their block, under other names ("avgPe5y", "patGrowth",
  "return1y") or without a wrapper are moved; a column sent as fractions is
  read as percent. A figure with a scale word (crore, bn) is listed, never
  turned into a bare number. Every repair is shown in the review.
- **A "not found" note for a figure the reply carries is set aside** (kept in
  `run.searchLogSetAside`) and no longer counts as a gap.
- **The prompt closes the gaps at source.** With no sector index, the tool
  must use the bellwethers: median trailing P/E and median five-year average
  P/E (Screener, Trendlyne, Tickertape), summed quarterly results for
  business momentum, consensus forecasts for the outlook. Numbers must be
  written as numbers.
- **Follow-ups name the exact fields** each sector lacks ("Retail (pe,
  pe5yAvg)") and Finder-specific places to look.

Previous: `22-11-2026.28`.

Build 28, from Tejas's decisions of 22-11-2026:
- **The Sector Finder**, at the top of the Sector page. One prompt screens all
  41 sectors in the app's list: 3m / 6m / 1y return of the sector index and
  of the Nifty 50, sales and profit growth over the last four quarters,
  forecast earnings and demand growth over three years with tailwinds and
  risks, and P/E against its five-year average. The tool does not rank; the
  app scores each part as a percentile among the sectors (momentum 35,
  business 20, outlook 35, valuation 10) and names the Top 3 from sectors
  with all four parts. After saving, the app fetches each sector index (or
  its bellwether stocks) from Upstox itself and uses its own returns, marking
  the rest "not checked". Latest and Previous versions, Update, a depth box
  and follow-up, and a **Sector Screen** PDF (with what moved since the
  previous screen). New `src/core/finder.js`.
- **The Sector page mirrors the Company page**: Sector Finder, then **Top 3
  Sectors** (Research or Update, Import, the study's PDFs, depth, and **Top 3
  companies →**), then **Independent Sector Research**, then the AI tools.
  One study per sector however it is reached.
- **Company page**: the "Saved company research" picker is removed; the Top 3
  heading is now **Top 3 companies of [sector picker]**.
- **Missing figures: keep asking, ask better.** Nothing is ever closed. A
  failed search goes in `run.searchLog`; the item stays missing at full
  weight; the depth box shows Found / Searched, not found (×n, last date) /
  Not yet searched; the next follow-up names the sources tried and places
  not yet tried; the report's Gaps section lists it. The depth never reads
  100% while anything is missing.
- **The app checks it read everything** (`src/core/readcheck.js`): keys sent
  under a near-variant of the schema's name (`cagr_5y`, `3m`, `net_profit`)
  are read under the right one; keys nothing in the app reads are listed as
  "sent but not read"; a figure the tool called "not found" that the reply
  carries is shown. `src/core/known-keys.js` is generated by
  `node tests/gen-knownkeys.mjs`.
- Merging a follow-up keeps the saved row's own spelling of a name.
New suites `finder.mjs`, `finderui.mjs`, `followup28.mjs`, `readcheck.mjs`.

Previous: `22-11-2026.27`.

Build 27, from Tejas's review of build 26 (22-11-2026):
- **Global past growth is asked over 5, 3 and 1 year** (`global.cagr.y5`,
  `y3`, `y1`). Ten- and fifteen-year rates are no longer asked for, scored
  or printed: no consistent public series reaches that far for most sectors,
  so the tool could only stitch reports together or leave them out, and the
  follow-up asked for them again and again (Banking, 16-11-2026). The prompt
  asks for one series for all three, with y3 and y1 derived from its annual
  figures where it gives them. Older research carrying y15/y10 still reads;
  those figures are simply not shown, and still count when the app checks
  whether a block arrived as fractions.
- **Company page matches the Sector page.** After Research, the four AI tool
  buttons sit in a gold frame with the "prompt is copied" hint, and the
  Import paste box opens framed in gold and focused, on both pages.

Previous: `21-11-2026.26`.

Build 26, from Tejas's review of build 25 (21-11-2026):
- **Two versions per line.** Every sector study, Top 3 company and independent
  company keeps its LATEST version (every full report is built from it) and
  its PREVIOUS one. An update makes the latest the previous and removes the
  old previous, so the comparison is always the last two: 05-10 against
  10-11, then 10-11 against 20-11. A line is stamped on each record when it is
  saved, so a company's research survives the removal of the study version
  it was saved under and is still carried. A library holding more versions is
  brought to two on first launch. Versions are called Latest and Previous.
- **The update prompt asks for one fenced json block** (the copy button),
  in its own instructions and again as the last lines of the prompt.
- **The follow-up loop on peers is fixed.** Rows that name a company (peers,
  players, shortlist) now merge on ticker OR a normalised name, newest
  overwriting; duplicates collapse; the depth check counts distinct peers.
  The first reply's peers had no ticker on some rows and the follow-up had
  one on every row, so the two sides joined on different keys and every
  follow-up appended rows (CANBK held 16 rows for 10 peers).
- **The Update Comparison Summary** (renamed from Update Summary) has no
  contents page and opens on a Bottom Line written from the computed
  comparison. Key figures list only what moved; first-time measures get
  their own table; unchanged ones are named in a line. Units sit with the
  measure, and ₹ units go before the number. Score moves under a point read
  "little changed". A re-graded red flag shows its finding. Legal matters
  are "newly recorded". "1 day" is in words. The tool's claims are matched
  on the item only, so "marketCap" is no longer checked against the share
  price, and only figures that are plainly figures are checked. Raw keys are
  given readable names.
New suite `peermerge.mjs`; `versions.mjs` 62 checks; `update-engine.mjs` 45.

Previous: `19-11-2026.25`.

`19-11-2026.25` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 25 is saved research brought up to date. Every sector study, Top 3
company and independent company keeps every version (a line joins them:
`src/core/update.js` `lineKey`); nothing is replaced on import any more. An
**Update** button copies an update brief — the full research brief preceded by
a digest of the saved version, asking for a complete payload plus a `changes`
log and, for a company, a `thesisCheck`. The reply is saved as the next
version wherever it is imported. A **version picker** on the Sector page and
the independent-company box selects any version; an older study version
brings back its own Top 3 on the Company page. After a sector update each slot
says whether it carries earlier research (**Update**) or is new to the Top 3
(**Research**, the full prompt). A new document, the **Update Summary**,
compares a version with the one before: figures previous / now / change /
what it means, computed by the app; Top 3 entered / left / stayed with the
ratings behind it; macro, market, competition, policy; the tool's own account
of the changes, each checked against the numbers (agrees / differs / not
checked). Each saved version shows its research date, age and why an update
is due (age, price move of 10% from a daily background check, dated events
passed, results due, year-old macro). Also fixed: computed metrics (ROE, ROA,
margins) used the OLDEST annual year for payloads listed newest first.
New suites `versions.mjs` (49 checks, real app) and `update-engine.mjs` (40).

Previous: `19-11-2026.24`.

`19-11-2026.24` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 24 makes the test suite run anywhere and fixes three defects that the
real 16-11-2026 Banking and PNB runs exposed. Money whose unit the research
states ("INR crore", "INR crore (FY27 BE …)") now prints ₹… Crs / ₹… Lacs in
TAM/SAM/SOM, programme scales, market total and global size (`amountIn` in
render.js). Research notes no longer print the JSON word "null". A column
chart with one value says so, and the global growth chart needs two
lookbacks (a lone figure goes to the world table as "Past growth, a year").
Tests: the suites resolve paths from the repo (`tests/_paths.mjs`), the real
payloads are bundled in `tests/fixtures/real/` (see its README), jsdom is a
devDependency, `notice.mjs` checks the build-22 footer rule, and the stale
`seg.mjs` and `packer.mjs` are retired. 87/87 suites pass, twice, from a clean
checkout.

Previous: `19-11-2026.23`.

`19-11-2026.23` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 23: sector documents are built only from the sector run (an
independently researched company had replaced the whole Banking report); the
PDF writer honours scaled pages; the industry engine covers 26 families and
computes NIM, CASA, NPA ratios, provision coverage, capital adequacy, load
factor, ARPOB, EBITDA per tonne and more from the reported lines, which the
brief now asks for; financial metrics fall back to it; entry context reads
weekly prices in trading days and takes relative strength from the stated
relative return, with every reading explained; peers are compared on each
industry's own measures with the subject computed and plotted; the four
overall dimensions are scored from bases like the pillars; shareholding,
discount-rate and multibagger exhibits corrected.

Previous: `16-11-2026.22`.

`16-11-2026.22` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 22: the footer disclaimer moves under the page row with the new wording;
the rupee rate is checked by the app against a published reference for the
save date (src/core/fx.js); every litigation register is a row in the schema
and is printed register by register; market shares state their measure,
period and market total and are read correctly when given as fractions; and
the sector brief, depth check and follow-up ask by name for the global market,
India's share, five years of Budget BE against actuals, dated eras, trade
data, value-chain beneficiaries, TAM/SAM/SOM with method and programmes traced
to suppliers.

Previous: `15-11-2026.21`.

`15-11-2026.21` — methodology 2.0.0, payload schema 5.0.0, framework v5.

Build 21 is the professional A4 format: every document is set on a true A4
sheet (210 × 297 mm) with one running head and one three-part footer on every
page of every report; a type scale of 9pt text, 10.5–13pt bold headings and
7pt back matter; pastel charts drawn 1:1, two to a row, each with a numbered
title, units on the value axis, an axis title and a "What it shows" reading;
the three statements set as three tables; and a corrected liquidity section
(traded value in the reporting unit, position sizes in ₹). Checked by
`tests/a4format.mjs` on all six documents.

Previous: `12-11-2026.20`.

Build 20 moves the library from localStorage to IndexedDB and stores only the
payload (the report is rebuilt from it), so a second and every later sector
study can be saved; treats "Power" and "Power and utilities" as one sector and
never sets aside a company the study itself shortlisted; keeps the selected
study and the selected company in step on the Score Card; and measures the
depth of a payload rather than the presence of its sections, with a follow-up
prompt and a merge to fill what is thin (`src/core/completeness.js`).
