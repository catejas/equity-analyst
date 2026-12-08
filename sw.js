/* Equity Analyst service worker — offline shell */
/* One line to change per release, and the same line as APP_BUILD in
   index.html. The cache name carries the build, so a new build cannot be
   served out of an old cache. */
var BUILD = '08-12-2026.50';
var CACHE = 'equity-analyst-' + BUILD;
var ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './render.js', './charts.js', './sectors.js', './data/nse-instruments.json', './docs.js', './vecpdf.js', './vendor/html2canvas.min.js', './vendor/jspdf.umd.min.js', './vendor/fonts/eqfont.js',
  './src/engine-bridge.js',
  './src/data/store.js',
  './src/core/prices.js',
  './src/core/instruments.js',
  './src/core/commentary.js',
  /* The arithmetic audit and the industry intelligence engine. Both are
     imported by report.js, so a cache that holds report.js and not these
     serves a build that cannot start offline. */
  './src/core/audit.js',
  './src/core/industry.js',
  './src/core/completeness.js',
  './src/core/fx.js',
  './src/core/update.js',
  './src/core/finder.js',
  './src/core/sector-metrics.js',
  './src/core/parts.js',
  './src/core/filings.js',
  './src/core/xlsx.js',
  './src/core/workbook.js',
  './src/core/calls.js',
  './src/core/peers.js',
  './src/core/quant.js',
  './src/core/season.js',
  './src/core/fetched.js',
  './src/core/portfolio.js',
  './src/core/readcheck.js',
  './src/core/known-keys.js',
  './src/core/dimensions.js',
  './src/core/scenario.js',
  './src/core/compare.js',
  './src/core/forensic.js',
  './src/core/integrity.js',
  './src/core/litigation.js',
  './src/core/metrics.js',
  './src/core/model.js',
  './src/core/multibagger.js',
  './src/core/payload-schema.js', './src/core/repair.js', './src/core/compose.js', './src/core/screen.js', './src/core/indicators.js', './src/core/models.js',
  './src/core/prompt-builder.js',
  './src/core/ranking.js',
  './src/core/report.js',
  './src/core/rubrics.js',
  './src/core/scoring.js',
  './src/core/technicals.js',
  './src/core/valuation.js'
];
self.addEventListener('install', function(e){
  self.skipWaiting();  /* take over on the first launch, not the second */
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(ASSETS).catch(function(){}); }));
});
self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE; })
      .map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch', function(e){
  var url = new URL(e.request.url);
  /* never cache or intercept API traffic */
  if(url.hostname.indexOf('anthropic.com') !== -1) return;
  if(e.request.method !== 'GET') return;
  if(url.origin !== self.location.origin) return;

  /* The page itself is fetched network-first. Cache-first here meant a fresh
     upload kept showing the previous build until the app happened to be opened
     a second time — which is indistinguishable from "my deploy did not work". */
  var isPage = e.request.mode === 'navigate' ||
               /\.(html)$/.test(url.pathname) ||
               url.pathname.replace(/\/+$/, '') === self.location.pathname.replace(/\/[^\/]*$/, '');
  if(isPage){
    e.respondWith(
      fetch(e.request).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(e.request, copy); });
        return res;
      }).catch(function(){
        return caches.match(e.request).then(function(hit){ return hit || caches.match('./index.html'); });
      })
    );
    return;
  }

  /* Scripts follow the page: network-first, cache as the fallback.
     They used to be cache-first, and that is what made a new build half-load.
     The page is network-first, so after an upload the browser ran the NEW
     index.html against the OLD cached modules — and when a build added a module
     the old cache had never heard of, the engine failed to assemble, EQ was
     never defined, and every control that needs it silently did nothing.
     That is also why closing and reopening twice "fixed" it: the second launch
     finally had both halves from the same build. A page and its code must come
     from one build or the other, never one of each. */
  /* Build 42: filed results change weekly; never serve them from the cache. */
  if(url.pathname.indexOf('/data/filings/') !== -1){ return; }
  if(/\.(js|mjs)$/.test(url.pathname)){
    e.respondWith(
      fetch(e.request).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(e.request, copy); });
        return res;
      }).catch(function(){ return caches.match(e.request); })
    );
    return;
  }

  /* Everything else — icons, fonts, the vendor bundles — is served from cache
     and refreshed behind the scenes. None of it changes between builds in a way
     that can break the other half. */
  e.respondWith(
    caches.match(e.request).then(function(hit){
      var net = fetch(e.request).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(e.request, copy); });
        return res;
      }).catch(function(){ return hit; });
      return hit || net;
    })
  );
});
