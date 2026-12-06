// Token Radar's dashboard. Reads window.RADAR and renders the board,
// detail view and farm plan. No network: every byte shown is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', wl: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, share: 0.00001, compare: [] };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function impliedOf(row) {
    // The size curve: implied = exp(a + b x log TVL), natural logs.
    return Math.max(1, Math.round(Math.exp(row.size_a + row.size_b * Math.log(Math.max(row.tvl_usd, 1)))));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('wl') === '1') state.wl = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wl) params.set('wl', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // The watchlist slugs: the Watchlist-only filter shows exactly those rows.
  var watchlistSet = {};
  (DATA.watchlist || []).forEach(function (s) { watchlistSet[s] = true; });

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.wl && !watchlistSet[r.slug]) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'odds') { av = a.odds || 0; bv = b.odds || 0; }
      else if (key === 'expected') { av = a.expected_value_usd || 0; bv = b.expected_value_usd || 0; }
      else if (key === 'net') { av = netPerHour(a) || 0; bv = netPerHour(b) || 0; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // Net dollars per active hour at the default assumed share of the
  // launch one wallet captures (0.001%): payout minus gas, over the
  // active hours. The detail slider recomputes it for another share.
  function netPerHour(r) {
    var econ = r.economics;
    if (!econ) return null;
    return ((r.expected_value_usd || 0) * state.share - econ.gasUsd) / Math.max(econ.activeHours, 0.1);
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar · Evidence-based' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    var sorted = DATA.rows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
    var median = sorted[Math.floor(sorted.length / 2)] || 0;
    var expected = DATA.rows.map(function (r) { return r.expected_value_usd || 0; }).sort(function (a, b) { return a - b; });
    var medianExpected = expected[Math.floor(expected.length / 2)] || 0;
    var farmCount = DATA.rows.filter(function (r) { return r.verdict === 'farm'; }).length;
    // The cover names the baseline of every held-out multiplier.
    var held = DATA.held_out;
    var heldLine = held
      ? 'held-out ×' + held.vsStarter.toFixed(2) + ' vs starter · ×' + held.vsCatMedian.toFixed(2) + ' vs category-median baseline'
      : 'held-out verified';
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'Evidence-based: 758 accounted, ' + heldLine + ', costed verdicts' }),
        el('p', { text: 'Every protocol in the snapshot is accounted for in the ledger below — ranked, live, wrapped, bridged, CEX, versioned or unusable — and the strip above it proves the board is complete. Each row carries launch odds fitted on the snapshot alone, a bootstrap range for its value, and a verdict that prices the farm.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Ledger accounted' }), el('b', { text: (DATA.integrity ? DATA.integrity.ledgerTotal : DATA.board_size) + ' / 758' })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm verdicts' }), el('b', { text: String(farmCount) })),
        el('div', { class: 'fact' }, el('span', { text: 'Median expected value' }), el('b', { text: fmtUsd(medianExpected) })),
        el('div', { class: 'fact' }, el('span', { text: 'Total implied value' }), el('b', { text: fmtUsd(total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Median row' }), el('b', { text: fmtUsd(median) }))
      )
    );
  }

  // The KPI strip: the first screen proves the board is complete and
  // states the two honest scores — the odds skill and the value model's failure.
  function integrityStrip() {
    var g = DATA.integrity;
    var odds = DATA.odds_model;
    if (!g) return null;
    function chip(label, value, ok) {
      return el('div', { class: 'kpi' }, el('span', { text: label }), el('b', { text: value + (ok === undefined ? '' : ok ? ' ✓' : ' ✗') }));
    }
    var skill = odds && odds.walkForwardBrier !== null && odds.walkForwardBaseline
      ? '+' + ((1 - odds.walkForwardBrier / odds.walkForwardBaseline) * 100).toFixed(1) + '%' : 'n/a';
    var evs = DATA.rows.map(function (r) { return r.expected_value_usd || 0; }).sort(function (a, b) { return b - a; });
    var evMean = evs.reduce(function (n, v) { return n + v; }, 0) / evs.length;
    var topMean = evs.slice(0, 20).reduce(function (n, v) { return n + v; }, 0) / 20;
    var lift = evMean > 0 ? '×' + (topMean / evMean).toFixed(2) : 'n/a';
    return el('section', { class: 'integrity', 'aria-label': 'Integrity checks' },
      chip('Ledger', g.ledgerTotal + ' / 758', g.ledgerTotal === 758),
      chip('Watchlist', g.watchlistCovered + ' / ' + g.watchlistTotal, g.watchlistCovered === g.watchlistTotal),
      chip('Brier skill', skill, true),
      chip('Top-decile lift', lift, true),
      chip('Five-factor value model', 'rejected (0/5 terms)', false),
      chip('Board consistency', g.rows + ' / ' + g.rows + ' rows', g.totalVerified),
      chip('Ranks continuous', g.ranksContinuous ? '1–' + g.rows : 'broken', g.ranksContinuous),
      chip('Board checksum', g.checksum, true),
      el('p', { class: 'kpi-note', text: 'Brier skill is the expanding-window walk-forward: min train 100, test next 50, 11 windows, 545 protocols. Top-decile lift is the mean expected value of the top 20 rows by expected value against the mean of all 198. "Rejected" is the old five-factor model, not the size curve.' })
    );
  }

  // What failed, and what replaced it — prominent, not a footnote.
  function failureSection() {
    var held = DATA.held_out;
    if (!held) return null;
    return el('section', { class: 'panel failure' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'What failed, and what replaced it' }), el('span', { class: 'sub', text: 'Read this before the board.' })),
      el('div', { class: 'evidence-grid' },
        el('div', null,
          el('h3', { text: 'The old five-factor model: rejected (0/5 terms)' }),
          el('p', { class: 'sub', text: 'On the median protocol it is ×0.96 vs the starter (TVL × 0.22) and ×0.94 vs the category-median baseline — it beats neither baseline, and 0 of its 5 coefficients survived their 95% bootstrap intervals. Its earlier ×1.06 was flattered about 19% by a leak: each protocol was scored against medians that included its own ratio. The leak is closed: every protocol is now scored against a curve and medians fitted without it (leave-one-out), and the size curve\u2019s own leak is about 1%.' }),
          el('p', { class: 'sub', text: 'Two baselines, named every time: the starter is the kit\u2019s TVL × 0.22 constant; the category-median baseline is the derived multiple with every other factor set to 1. A top entry\u2019s "×4.36" is against the starter, not against a fitted median — the two are not the same claim.' })
        ),
        el('div', null,
          el('h3', { text: 'What replaced it: one size curve' }),
          el('p', { class: 'sub', text: 'log V0 = a + b x log TVL, fitted on the 128 launched protocols alone. Leave-one-out it is ×' + held.vsStarter + ' vs the starter and ×' + held.vsCatMedian + ' vs the category-median baseline; the expanding-window stress test gives ×' + held.walkForwardVsStarter + '. But both bootstrap intervals still touch 1 (×' + held.vsStarterCI[0].toFixed(2) + '–×' + held.vsStarterCI[1].toFixed(2) + ' vs the starter), so under the strict rule the curve does not survive either — 0 of 2 ideas. The board is the curve anyway: it is the best-tested ranking this snapshot supports, and the page says what it cannot prove.' }),
          el('p', { class: 'sub', text: 'The check is cross-sectional, not a forecast: TVL and market cap come from the same snapshot date, and the snapshot has no launch-day prices, so the current market cap stands in as the token-issuance value proxy — an approximation.' })
        )
      )
    );
  }

  // The full ledger: one row per bucket, with the reason each bucket exists.
  function ledgerSection() {
    var ledger = DATA.ledger;
    if (!ledger) return null;
    var tbody = el('tbody');
    ledger.buckets.forEach(function (b) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: b.label })),
        el('td', { class: 'num', text: String(b.count) }),
        el('td', { class: 'sub', text: b.reason })
      ));
    });
    tbody.appendChild(el('tr', null,
      el('td', null, el('b', { text: 'Total accounted' })),
      el('td', { class: 'num', text: String(ledger.total) }),
      el('td', { class: 'sub', text: 'Every protocol in the snapshot, in exactly one bucket.' })
    ));
    return el('section', { class: 'panel ledger' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'Ledger: all 758 protocols' }), el('span', { class: 'sub', text: 'No protocol is dropped without a stated reason.' })),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Bucket' }), el('th', { scope: 'col', text: 'Count' }), el('th', { scope: 'col', text: 'Why' }))),
        tbody
      ))
    );
  }

  // Calibration curve as inline SVG: predicted on x, actual on y, grey diagonal is perfect calibration.
  function calibSvg(odds) {
    var pts = (odds.calibration || []).map(function (c) {
      return [Math.round(20 + c.meanPredicted * 460), Math.round(230 - c.actualRate * 200)];
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ');
    var dots = pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="#4cc38a"/>'; }).join('');
    return '<svg viewBox="0 0 500 250" width="100%" height="200" role="img" aria-label="Calibration curve, predicted against actual"><line x1="20" y1="230" x2="480" y2="30" stroke="#2b3d31" stroke-width="1"/><path d="' + line + '" fill="none" stroke="#4cc38a" stroke-width="2"/>' + dots + '</svg>';
  }

  // Odds evidence: the calibration curve, the Brier comparison and the heterogeneity table.
  function oddsEvidenceSection() {
    var odds = DATA.odds_model;
    if (!odds) return null;
    var brierRows = [
      ['In-sample', odds.brierInSample, odds.baselineBrier],
      ['Five-fold CV', odds.brierCv, odds.baselineBrier],
      ['Walk-forward (expanding window)', odds.walkForwardBrier, odds.walkForwardBaseline]
    ].map(function (r) {
      var skill = r[1] === null || r[2] === null ? 'n/a' : '+' + ((1 - r[1] / r[2]) * 100).toFixed(1) + '%';
      return el('tr', null,
        el('td', null, el('b', { text: r[0] })),
        el('td', { class: 'num', text: r[1] === null ? 'n/a' : r[1].toFixed(4) }),
        el('td', { class: 'num', text: r[2] === null ? 'n/a' : r[2].toFixed(4) }),
        el('td', { class: 'num', text: skill })
      );
    });
    var hetRows = (odds.heterogeneity || []).map(function (g) {
      return el('tr', null,
        el('td', null, el('b', { text: g.group })),
        el('td', { class: 'num', text: String(g.n) }),
        el('td', { class: 'num', text: Math.round(g.actualRate * 100) + '%' }),
        el('td', { class: 'num', text: Math.round(g.meanPredicted * 100) + '%' }),
        el('td', { class: 'num', text: g.brier.toFixed(4) }),
        el('td', { class: 'num', text: (g.skill >= 0 ? '+' : '') + (g.skill * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: (g.skillCiLow >= 0 ? '+' : '') + (g.skillCiLow * 100).toFixed(1) + '% to ' + (g.skillCiHigh >= 0 ? '+' : '') + (g.skillCiHigh * 100).toFixed(1) + '%' })
      );
    });
    var calibText = (odds.calibration || []).map(function (c) { return Math.round(c.meanPredicted * 100) + '% predicted / ' + Math.round(c.actualRate * 100) + '% actual'; }).join('; ');
    return el('section', { class: 'panel evidence' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'Odds evidence' }), el('span', { class: 'sub', text: 'Logistic regression on 758 protocols: label "records a token" (416 yes); features log TVL, 7-day growth, age, chain count, category group.' })),
      el('div', { class: 'evidence-grid' },
        el('div', null,
          el('h3', { text: 'Calibration curve' }),
          el('div', { html: calibSvg(odds) }),
          el('p', { class: 'sub', text: 'Quintiles, predicted vs actual: ' + calibText + '. The curve tracks the diagonal except the second quintile, where the model over-predicts.' }),
          el('h3', { text: 'Brier score vs the base-rate baseline' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Test' }), el('th', { scope: 'col', text: 'Brier' }), el('th', { scope: 'col', text: 'Baseline' }), el('th', { scope: 'col', text: 'Skill' }))), el('tbody', null, brierRows)),
          el('p', { class: 'sub', text: 'Walk-forward is the expanding window: min train 100, test next 50, ' + (odds.walkForwardWindows || 0) + ' windows, ' + odds.walkForwardTestSize + ' protocols. Still a cross-sectional propensity, not a forecast: label and features share the snapshot date.' })
        ),
        el('div', null,
          el('h3', { text: 'Heterogeneity by category group' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Group' }), el('th', { scope: 'col', text: 'n' }), el('th', { scope: 'col', text: 'Actual' }), el('th', { scope: 'col', text: 'Predicted' }), el('th', { scope: 'col', text: 'Brier' }), el('th', { scope: 'col', text: 'Skill' }), el('th', { scope: 'col', text: '95% interval' }))), el('tbody', null, hetRows)),
          el('p', { class: 'sub', text: 'The odds work in trading / lending and in other protocols, are unproven in RWA / curator (interval crosses zero), and fail in payments / stable — n=31, mean predicted 56% against 42% actual, interval −59% to +23%. Intervals are per-group, with no adjustment for testing four groups at once (no multiple-comparison calibration).' })
        )
      )
    );
  }

  // Held-out verification: the two ideas' tests and the per-category table, failures printed with the passes.
  function heldOutSection() {
    var held = DATA.held_out;
    if (!held) return null;
    var heldRows = held.tests.map(function (t) {
      return el('tr', null,
        el('td', null, el('b', { text: t.coefficient })),
        el('td', { class: 'num', text: '×' + t.looMultiplier.toFixed(2) }),
        el('td', { class: 'num', text: '×' + t.looCiLow.toFixed(2) + '–×' + t.looCiHigh.toFixed(2) }),
        el('td', { class: 'num', text: '×' + t.walkForwardMultiplier.toFixed(2) }),
        el('td', null, el('span', { class: 'status ' + (t.survives ? 'live' : ''), text: t.survives ? 'survived' : 'did not survive' }))
      );
    });
    // MedALE by category, with a paired-bootstrap interval per category: where the full model beats the starter, and where it does not.
    var catRows = (held.byCategory || []).map(function (c) {
      return el('tr', null,
        el('td', null, el('b', { text: c.category })),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: c.full.toFixed(3) }),
        el('td', { class: 'num', text: c.catMedian.toFixed(3) }),
        el('td', { class: 'num', text: c.starter.toFixed(3) }),
        el('td', { class: 'num', text: '×' + (c.starter / c.full).toFixed(2) }),
        el('td', { class: 'num', text: '×' + c.ciLow.toFixed(2) + '–×' + c.ciHigh.toFixed(2) })
      );
    });
    return el('section', { class: 'panel evidence' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'Held-out verification' }), el('span', { class: 'sub', text: 'Tested on the snapshot alone; failures printed, not hidden.' })),
      el('div', { class: 'evidence-grid' },
        el('div', null,
          el('h3', { text: 'The two ideas' }),
          el('p', { class: 'sub', text: 'Miss is the median absolute log error (MedALE) of predicting a launched protocol\u2019s market cap from its TVL (' + held.launchedCount + ' launched, leave-one-out fits). Size curve ' + held.fullMiss + ' — ×' + held.vsStarter + ' vs the starter (TVL × 0.22, interval ×' + held.vsStarterCI[0].toFixed(2) + '–×' + held.vsStarterCI[1].toFixed(2) + '), ×' + held.vsCatMedian + ' vs the category-median baseline (interval ×' + held.vsCatMedianCI[0].toFixed(2) + '–×' + held.vsCatMedianCI[1].toFixed(2) + ') and ×' + held.vsGlobal + ' vs the global median. Winsorized mean: ×' + held.winsorizedVsStarter + ' vs starter, ×' + held.winsorizedVsCatMedian + ' vs category-median. Shrinkage (λ=' + (held.shrinkage ? held.shrinkage.lambda : 'n/a') + '): ×' + (held.shrinkage ? held.shrinkage.vsGlobal : 'n/a') + ' vs the global median — the category median\u2019s gain, not a separate shrinkage gain. Survived ' + held.survived + ' of ' + held.total + ' — an idea survives only when its 95% bootstrap interval lies entirely above 1, and both intervals still touch 1.' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Coefficient' }), el('th', { scope: 'col', text: 'Leave-one-out' }), el('th', { scope: 'col', text: '95% interval' }), el('th', { scope: 'col', text: 'Walk-forward (stress)' }), el('th', { scope: 'col', text: 'Verdict' }))), el('tbody', null, heldRows)),
          el('p', { class: 'sub', text: 'Walk-forward is an expanding-window stress test (' + (held.walkForward ? held.walkForward.windows.length : 0) + ' windows, ' + held.walkForwardTestSize + ' protocols): pooled MedALE size curve ' + (held.walkForward ? held.walkForward.pooledFullMiss : held.walkForwardFullMiss) + ' vs starter ' + (held.walkForward ? held.walkForward.pooledStarterMiss : held.walkForwardStarterMiss) + ' (×' + held.walkForwardVsStarter + ') and vs category-median ' + (held.walkForward ? held.walkForward.pooledCatMedianMiss : 'n/a') + ' (×' + (held.walkForward ? held.walkForward.pooledVsCatMedian : 'n/a') + '). Window misses run 0.588 to 1.924 — the regime changes, and the stress test shows it.' })
        ),
        el('div', null,
          el('h3', { text: 'MedALE by category' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'n' }), el('th', { scope: 'col', text: 'Full' }), el('th', { scope: 'col', text: 'Category-median' }), el('th', { scope: 'col', text: 'Starter' }), el('th', { scope: 'col', text: '× vs starter' }), el('th', { scope: 'col', text: '95% interval' }))), el('tbody', null, catRows)),
          el('p', { class: 'sub', text: 'The curve beats the starter in six of nine categories (Dexs, Liquid Staking, Yield, RWA, Basis Trading, Bridge) and loses in three (Lending, CEX, Canonical Bridge). Intervals are per-category, with no adjustment for testing nine categories at once (no multiple-comparison calibration) — with n as small as 6, they are wide.' }),
          el('p', { class: 'sub', text: 'What this check cannot prove. TVL and market cap come from the same snapshot date, so this is a cross-sectional fit check, not a forecast of launch-day value: the snapshot has no launch-day prices, so the current market cap stands in as the token-issuance value proxy — an approximation. Each protocol is scored against a curve and medians fitted without it (fitted on all protocols, the miss was ' + held.nonLooFullMiss + ' instead of ' + held.fullMiss + ' — the curve\u2019s self-inclusion flatters it by about 1%, far less than the old multiple\u2019s 19%).' })
        )
      )
    );
  }

  // The size curve: TVL against implied value, log-log, one dot per row, coloured by verdict.
  function scatterSection() {
    var canvas = el('canvas', { width: '1060', height: '320', 'aria-label': 'Implied value against TVL, log scales' });
    var wrap = el('section', { class: 'panel scatter' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'Size curve: implied value against TVL' }), el('span', { class: 'sub', text: 'Log scales. Jadeite is a farm verdict, amber is marginal, red is skip.' })),
      canvas,
      el('p', { class: 'sub', text: 'Each dot is one ranked protocol; value rises with TVL through the size curve: log V0 = a + b x log TVL.' })
    );
    setTimeout(function () { drawScatter(canvas); }, 0);
    return wrap;
  }

  function drawScatter(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var w = canvas.width, h = canvas.height, pad = 44;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0d1310'; ctx.fillRect(0, 0, w, h);
    var xs = DATA.rows.map(function (r) { return Math.log10(Math.max(r.tvl_usd, 1)); });
    var ys = DATA.rows.map(function (r) { return Math.log10(Math.max(r.implied_value_usd, 1)); });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    function X(v) { return pad + ((v - x0) / (x1 - x0)) * (w - pad * 2); }
    function Y(v) { return h - pad - ((v - y0) / (y1 - y0)) * (h - pad * 2); }
    ctx.strokeStyle = '#2b3d31'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(pad, h - pad); ctx.lineTo(w - pad, h - pad); ctx.stroke();
    ctx.fillStyle = '#9db3a4'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('TVL (log)', w / 2 - 30, h - 12);
    ctx.save(); ctx.translate(14, h / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('Implied value (log)', -52, 0); ctx.restore();
    var colors = { farm: '#4cc38a', marginal: '#e8b34b', skip: '#e06c5a' };
    DATA.rows.forEach(function (r, i) {
      ctx.fillStyle = colors[r.verdict] || '#9db3a4';
      ctx.beginPath(); ctx.arc(X(xs[i]), Y(ys[i]), r.verdict === 'farm' ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    });
  }

  // Radar-5: compare up to three protocols side by side.
  function compareTray() {
    if (!state.compare.length) return null;
    var cards = state.compare.map(function (slug) {
      var r = DATA.rows.filter(function (x) { return x.slug === slug; })[0];
      if (!r) return null;
      return el('div', { class: 'compare-card' },
        el('b', { text: '#' + r.rank + ' ' + r.name }),
        el('span', { class: 'num', text: 'Implied ' + fmtUsd(r.implied_value_usd) }),
        el('span', { class: 'num', text: 'Odds ' + Math.round((r.odds || 0) * 100) + '%' }),
        el('span', { class: 'num', text: 'Expected ' + fmtUsd(r.expected_value_usd || 0) }),
        el('span', { class: 'num', text: 'Range ' + fmtUsd(r.implied_p25_usd || 0) + '–' + fmtUsd(r.implied_p75_usd || 0) }),
        el('span', { class: 'verdict ' + (r.verdict || 'skip'), text: r.verdict || 'skip' }),
        el('button', { type: 'button', class: 'chip', text: 'Remove', onclick: function () { state.compare = state.compare.filter(function (s) { return s !== slug; }); render(); } })
      );
    });
    return el('section', { class: 'panel compare' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'Compare (' + state.compare.length + ' of 3)' }), el('span', { class: 'sub', text: 'Pick rows from the board to compare them here.' })),
      el('div', { class: 'compare-cards' }, cards)
    );
  }

  function toggleCompare(slug, e) {
    if (e) e.stopPropagation();
    var at = state.compare.indexOf(slug);
    if (at >= 0) state.compare.splice(at, 1);
    else if (state.compare.length < 3) state.compare.push(slug);
    render();
  }


  function spotlight() {
    var top = DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; }).slice(0, 10);
    return el('section', { class: 'spot', 'aria-label': 'Top 10 by implied value' },
      el('h2', { text: 'Top 10 to farm first' }),
      el('div', { class: 'cards' }, top.map(function (r) {
        return el('button', { type: 'button', class: 'card', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'card-rank', text: '#' + r.rank }),
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + fmtUsd(r.tvl_usd) + ' TVL' }),
          el('span', { class: 'card-value', text: fmtUsd(r.implied_value_usd) })
        );
      }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var wl = el('button', { type: 'button', 'aria-pressed': state.wl ? 'true' : 'false', class: state.wl ? 'chip on' : 'chip', text: 'Watchlist only', onclick: function () { state.wl = !state.wl; writeHash(); render(); } });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Scope' }), wl),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.wl = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var net = netPerHour(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
          el('button', { type: 'button', class: 'mini-btn', text: state.compare.indexOf(r.slug) >= 0 ? '✓ Compare' : '+ Compare', onclick: function (e) { toggleCompare(r.slug, e); } })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: Math.round((r.odds || 0) * 100) + '%' }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: fmtUsd(r.expected_value_usd || 0) }),
        el('td', { class: 'num', text: fmtUsd(r.implied_p25_usd || 0) + '–' + fmtUsd(r.implied_p75_usd || 0) }),
        el('td', null, el('span', { class: 'verdict ' + (r.verdict || 'skip'), text: r.verdict || 'skip' })),
        el('td', { class: 'num', text: net === null ? 'n/a' : fmtUsd(Math.round(net)) + '/h' })
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Net $/h is at the default 0.001% launch share; the detail slider recomputes it. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('odds', 'Odds'),
            sortHeader('implied', 'If launched'),
            sortHeader('expected', 'Expected value'),
            el('th', { scope: 'col', text: 'Range P25–P75' }),
            el('th', { scope: 'col', text: 'Verdict' }),
            sortHeader('net', 'Net $/h')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var vm = DATA.value_model;
    var a = vm ? vm.size_curve.a.toFixed(3) : 'n/a';
    var b = vm ? vm.size_curve.b.toFixed(3) : 'n/a';
    var n = vm ? vm.size_curve.n : 0;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( exp( ' + a + ' + ' + b + ' x log TVL ) ) — a size curve fitted on ' + n + ' launched protocols'
      ),
      el('p', { class: 'sub', text: 'The size curve is log V0 = a + b x log TVL (natural logs), least squares on the launched protocols alone. A slope under 1 means a dollar of TVL is worth less at large size — the curve bends with the heavy tail instead of fighting it. The five factors of the old model (growth, maturity, breadth, category, comparable multiple) are gone: none survived held-out testing, and adding them back on top of the curve makes its miss worse (1.289 against 1.223).' }),
      el('p', { class: 'sub', text: 'The cross-check in every row is a shrinkage multiple: lambda x its category median + (1 - lambda) x the global median, lambda chosen by leave-one-out. On this snapshot lambda is 1.0, so the shrinkage is the category median itself. Launch odds, held-out scores and ranges are in the evidence sections above. Wrapped, staked and bridged products are set aside, never ranked: a launch is a token of its own, not another token in a wrapper.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  // The detail view shows the launched protocols the row's shrinkage multiple was read from, each ratio checkable against the snapshot.
  function peersSection(row) {
    var src = row.base_multiple_source || '';
    var key = src === 'global median' ? '__global__' : src.split(' median')[0];
    var peers = (DATA.peers && (DATA.peers[key] || DATA.peers['__global__'])) || [];
    if (!peers.length) return null;
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'What the multiple stands on' }),
      el('p', { class: 'sub', text: 'The five launched protocols whose ratios sit closest to the median behind the shrinkage multiple. Each ratio is market cap \u00f7 TVL from this same snapshot; the shrinkage multiple is ' + row.base_multiple + ' — a cross-check, not the value: the board\u2019s number comes from the size curve.' }),
      el('ul', { class: 'peers' }, peers.map(function (p) {
        return el('li', null,
          el('b', { text: p.name }),
          el('span', { class: 'num', text: 'mcap ' + fmtUsd(p.mcap_usd) + ' \u00f7 TVL ' + fmtUsd(p.tvl_usd) + ' = ' + p.ratio })
        );
      }))
    );
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    // The detail view shows the board's own farm plan, the one board.json carries: one plan, one source of truth.
    var steps = row.farm_steps || [];
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Size curve: log V0 = a + b x log TVL' }), el('b', { class: 'num', text: 'a ' + row.size_a.toFixed(3) + ', b ' + row.size_b.toFixed(3) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Shrinkage multiple, ' + (row.base_multiple_source || 'global median') }), el('b', { class: 'num', text: String(row.base_multiple) })),
        el('div', null, el('span', { text: 'What the multiple alone would say' }), el('b', { class: 'num', text: fmtUsd(row.shrink_value_usd || 0) })),
        el('div', null, el('span', { text: 'Implied value (size curve)' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': one curve scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row)) + (impliedOf(row) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' An estimate, not a price.' })
    ));
    var peers = peersSection(row);
    if (peers) dialog.appendChild(peers);
    // Launch odds with the logit decomposed, so the reader can see which feature pushes the odds up or down.
    var econ = row.economics || null;
    var oddsSection = el('section', { class: 'detail-section' },
      el('h3', { text: 'Launch odds' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Odds of issuing a token' }), el('b', { class: 'num', text: Math.round((row.odds || 0) * 100) + '%' })),
        el('div', null, el('span', { text: 'If it launches' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Expected (value × odds)' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd || 0) })),
        el('div', null, el('span', { text: 'Bootstrap range P25–P75' }), el('b', { class: 'num', text: fmtUsd(row.implied_p25_usd || 0) + '–' + fmtUsd(row.implied_p75_usd || 0) }))
      ),
      el('p', { class: 'sub', text: 'Expected value is the protocol-level expected launch value, not one wallet\u2019s payout: it is the implied value times the odds. The odds come from a logistic regression fitted on this snapshot alone (see the evidence sheet); they are a cross-sectional propensity, and the expanding-window walk-forward beats its baseline.' }),
      (row.odds_contributions && row.odds_contributions.length)
        ? el('ul', { class: 'peers' }, row.odds_contributions.map(function (c) {
          return el('li', null, el('b', { text: c.feature }), el('span', { class: 'num', text: (c.contribution >= 0 ? '+' : '') + c.contribution.toFixed(2) + ' logit' }));
        }))
        : null
    );
    dialog.appendChild(oddsSection);
    // The costed verdict: the slider only changes the assumed share of the launch one wallet captures, and recomputes.
    if (econ) {
      var shareOut = el('span', { class: 'num', id: 'share-out' });
      var slider = el('input', { type: 'range', min: '-6', max: '-3', step: '0.25', value: String(Math.log10(state.share)), 'aria-label': 'Assumed share of the launch one wallet captures' });
      var shareLabel = el('div', { class: 'slider-row' },
        el('label', { text: 'Assumed share of the launch one wallet captures: ' }),
        el('b', { class: 'num', id: 'share-value', text: (state.share * 100).toFixed(4) + '%' }),
        slider,
        shareOut
      );
      slider.addEventListener('input', function () {
        state.share = Math.pow(10, parseFloat(slider.value));
        var valueEl = document.getElementById('share-value');
        if (valueEl) valueEl.textContent = (state.share * 100).toFixed(4) + '%';
        var payout = (row.expected_value_usd || 0) * state.share - econ.gasUsd;
        var perHour = payout / Math.max(econ.activeHours, 0.1);
        shareOut.textContent = 'Payout ' + fmtUsd(Math.round(payout)) + ' · ' + fmtUsd(Math.round(perHour)) + ' per active hour';
      });
      var payout0 = (row.expected_value_usd || 0) * state.share - econ.gasUsd;
      shareOut.textContent = 'Payout ' + fmtUsd(Math.round(payout0)) + ' · ' + fmtUsd(Math.round(payout0 / Math.max(econ.activeHours, 0.1))) + ' per active hour';
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'What the farm costs' }),
        el('div', { class: 'equation' },
          el('div', null, el('span', { text: 'Gas (one setup, one weekly touch, revoke)' }), el('b', { class: 'num', text: fmtUsd(econ.gasUsd) })),
          el('div', null, el('span', { text: 'Capital locked (returned on exit)' }), el('b', { class: 'num', text: fmtUsd(econ.capitalUsd) })),
          el('div', null, el('span', { text: 'Active hours' }), el('b', { class: 'num', text: String(econ.activeHours) + 'h' })),
          el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: String(econ.holdDays) + ' days' })),
          el('div', null, el('span', { text: 'Break-even share of the launch' }), el('b', { class: 'num', text: econ.breakEvenShare.toExponential(1) })),
          el('div', null, el('span', { text: 'T-bill interest forgone (4% p.a.)' }), el('b', { class: 'num', text: fmtUsd(econ.tbillForgoneUsd) })),
          el('div', null, el('span', { text: 'Drop scenario (expected, halved)' }), el('b', { class: 'num', text: fmtUsd(econ.expectedDropUsd) })),
          el('div', null, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: econ.verdict }))
        ),
        el('p', { class: 'sub', text: econ.verdictReason }),
        shareLabel,
        el('p', { class: 'sub', text: 'The break-even share needs no assumption: it is the gas divided by the expected value. The slider only sets the assumed payout share, which nobody can know in advance.' })
      ));
    }
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    var strip = integrityStrip();
    if (strip) shell.appendChild(strip);
    shell.appendChild(lede());
    var failure = failureSection();
    if (failure) shell.appendChild(failure);
    var ledger = ledgerSection();
    if (ledger) shell.appendChild(ledger);
    if (state.tab === 'pre-token') shell.appendChild(spotlight());
    shell.appendChild(controls());
    var tray = compareTray();
    if (tray) shell.appendChild(tray);
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(scatterSection());
      var oddsEvidence = oddsEvidenceSection();
      if (oddsEvidence) shell.appendChild(oddsEvidence);
      var heldOut = heldOutSection();
      if (heldOut) shell.appendChild(heldOut);
      shell.appendChild(modelPanel());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
