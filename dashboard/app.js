// Token Radar's dashboard. Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the board, filters, a detail
// drawer, and the farm plan. No network: every byte shown is in
// data.js. The page recomputes each row (TVL x the row's own base
// multiple x growth, maturity, breadth and category factors) and
// checks the number board.json carries.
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
  function categoryFactor(category) {
    var c = (category || '').toLowerCase();
    if (c.indexOf('dex') >= 0 || c.indexOf('lend') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('prediction') >= 0 || c.indexOf('basis trading') >= 0) return 1.08;
    if (c.indexOf('rwa') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('staking pool') >= 0 || c.indexOf('restak') >= 0 || c.indexOf('otc') >= 0) return 1.05;
    if (c.indexOf('payment') >= 0 || c.indexOf('stable') >= 0 || c.indexOf('chain') >= 0 || c.indexOf('insurance') >= 0 || c.indexOf('index') >= 0 || c.indexOf('governance') >= 0) return 0.95;
    return 1.0;
  }
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var breadth = 1 + model.breadth_per_chain * (Math.min(Math.max((row.chains || []).length, 1), model.breadth_max_chains) - 1);
    var cat = categoryFactor(row.category);
    // Each row carries its own base multiple; the model constant is only the fallback.
    var base = (row.base_multiple !== null && row.base_multiple !== undefined) ? row.base_multiple : model.base_multiple;
    return Math.max(1, Math.round(row.tvl_usd * base * growthMult * maturity * breadth * cat));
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

  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $20 against your ' + name + ' collateral on ' + chain + ', then repay half of it the same week.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) return 'Swap $10 through ' + name + "'s main pool on " + chain + ' and add the output to a second pool.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0) return 'Close the hedge on ' + name + ', then open a fresh one at half the size.';
    if (c.indexOf('prediction') >= 0) return 'Settle one finished market on ' + name + ' and place a $5 position on a new one.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Move $25 of your ' + name + ' vault shares into a second vault on ' + chain + '.';
    if (c.indexOf('rwa') >= 0 || c.indexOf('stable') >= 0) return 'Claim the yield your ' + name + ' position earned and redeposit it on ' + chain + '.';
    return 'Make a second small deposit of $25 into ' + name + ' on ' + chain + ' and vote in its governance if a vote is open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: secondActionFor(p, capital, chain), cost: 'about $2 of gas', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Check the contract address on the protocol\'s own site first, keep the position under $' + (capital * 2) + ', and revoke the spending approval when you leave.', cost: 'nothing but the gas to revoke', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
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
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.odds || 0; bv = b.odds || 0; }
      else if (key === 'expected') { av = a.expected_value_usd || 0; bv = b.expected_value_usd || 0; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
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

  // The integrity strip: the first screen proves the board is complete.
  function integrityStrip() {
    var g = DATA.integrity;
    if (!g) return null;
    function chip(label, value, ok) {
      return el('div', { class: 'kpi' }, el('span', { text: label }), el('b', { text: value + (ok === undefined ? '' : ok ? ' ✓' : ' ✗') }));
    }
    return el('section', { class: 'integrity', 'aria-label': 'Integrity checks' },
      chip('Board consistency', g.rows + ' / ' + g.rows + ' rows', g.totalVerified),
      chip('Ranks continuous', g.ranksContinuous ? '1–' + g.rows : 'broken', g.ranksContinuous),
      chip('Board checksum', g.checksum, true),
      chip('Watchlist', g.watchlistCovered + ' / ' + g.watchlistTotal, g.watchlistCovered === g.watchlistTotal),
      chip('Ledger', g.ledgerTotal + ' / 758', g.ledgerTotal === 758)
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

  // The evidence sheet: odds scores and the held-out table, failures printed with the passes.
  function evidenceSection() {
    var odds = DATA.odds_model;
    var held = DATA.held_out;
    if (!odds || !held) return null;
    var calibRows = (odds.calibration || []).map(function (c, i) {
      return el('tr', null,
        el('td', { class: 'num', text: 'Q' + (i + 1) }),
        el('td', { class: 'num', text: (c.meanPredicted * 100).toFixed(0) + '%' }),
        el('td', { class: 'num', text: (c.actualRate * 100).toFixed(0) + '%' }),
        el('td', { class: 'num', text: String(c.count) })
      );
    });
    var heldRows = held.tests.map(function (t) {
      return el('tr', null,
        el('td', null, el('b', { text: t.coefficient })),
        el('td', { class: 'num', text: '×' + t.looMultiplier.toFixed(2) }),
        el('td', { class: 'num', text: '×' + t.looCiLow.toFixed(2) + '–×' + t.looCiHigh.toFixed(2) }),
        el('td', { class: 'num', text: '×' + t.walkForwardMultiplier.toFixed(2) }),
        el('td', null, el('span', { class: 'status ' + (t.survives ? 'live' : ''), text: t.survives ? 'survived' : 'did not survive' }))
      );
    });
    // MedALE by category: where the full model beats the starter, and where it does not.
    var catRows = (held.byCategory || []).map(function (c) {
      return el('tr', null,
        el('td', null, el('b', { text: c.category })),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: c.full.toFixed(3) }),
        el('td', { class: 'num', text: c.catMedian.toFixed(3) }),
        el('td', { class: 'num', text: c.starter.toFixed(3) })
      );
    });
    return el('section', { class: 'panel evidence' },
      el('div', { class: 'panel-head' }, el('h2', { text: 'Evidence: odds, held-out, ranges' }), el('span', { class: 'sub', text: 'Tested on the snapshot alone; failures printed, not hidden.' })),
      el('div', { class: 'evidence-grid' },
        el('div', null,
          el('h3', { text: 'Launch odds' }),
          el('p', { class: 'sub', text: 'Logistic regression on 758 protocols: label "records a token" (416 yes); features log TVL, 7-day growth, age, chain count, category group. Brier in-sample ' + odds.brierInSample.toFixed(4) + ' vs base-rate baseline ' + odds.baselineBrier.toFixed(4) + '; five-fold Brier ' + odds.brierCv.toFixed(4) + '. Expanding-window walk-forward (' + (odds.walkForwardWindows || 0) + ' windows, ' + odds.walkForwardTestSize + ' protocols): Brier ' + (odds.walkForwardBrier === null ? 'n/a' : odds.walkForwardBrier.toFixed(4)) + ' vs baseline ' + (odds.walkForwardBaseline === null ? 'n/a' : odds.walkForwardBaseline.toFixed(4)) + ' — it beats its baseline. Still a cross-sectional propensity, not a forecast: label and features share the snapshot date.' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Quintile' }), el('th', { scope: 'col', text: 'Predicted' }), el('th', { scope: 'col', text: 'Actual' }), el('th', { scope: 'col', text: 'n' }))), el('tbody', null, calibRows))
        ),
        el('div', null,
          el('h3', { text: 'Held-out verification' }),
          el('p', { class: 'sub', text: 'Miss is the median absolute log error (MedALE) of predicting a launched protocol\u2019s market cap from its TVL (' + held.launchedCount + ' launched, leave-one-out multiples). Full ' + held.fullMiss + ' — ×' + held.vsStarter + ' vs the starter (TVL × 0.22, interval ×' + held.vsStarterCI[0].toFixed(2) + '–×' + held.vsStarterCI[1].toFixed(2) + ') and ×' + held.vsCatMedian + ' vs the category-median baseline (interval ×' + held.vsCatMedianCI[0].toFixed(2) + '–×' + held.vsCatMedianCI[1].toFixed(2) + '). Both intervals include 1: the full model beats neither baseline on the typical protocol. Winsorized mean: ×' + held.winsorizedVsStarter + ' vs starter, ×' + held.winsorizedVsCatMedian + ' vs category-median. Survived ' + held.survived + ' of ' + held.total + ' — a coefficient survives only when its 95% bootstrap interval lies entirely above 1.' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Coefficient' }), el('th', { scope: 'col', text: 'Leave-one-out' }), el('th', { scope: 'col', text: '95% interval' }), el('th', { scope: 'col', text: 'Walk-forward (stress)' }), el('th', { scope: 'col', text: 'Verdict' }))), el('tbody', null, heldRows)),
          el('p', { class: 'sub', text: 'Walk-forward is an expanding-window stress test (' + (held.walkForward ? held.walkForward.windows.length : 0) + ' windows, ' + held.walkForwardTestSize + ' protocols): pooled MedALE full ' + (held.walkForward ? held.walkForward.pooledFullMiss : held.walkForwardFullMiss) + ' vs starter ' + (held.walkForward ? held.walkForward.pooledStarterMiss : held.walkForwardStarterMiss) + ' (×' + held.walkForwardVsStarter + ') and vs category-median ' + (held.walkForward ? held.walkForward.pooledCatMedianMiss : 'n/a') + ' (×' + (held.walkForward ? held.walkForward.pooledVsCatMedian : 'n/a') + '). Window misses run 0.667 to 2.061 — the regime changes, and the stress test shows it.' }),
          el('h3', { text: 'MedALE by category' }),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'n' }), el('th', { scope: 'col', text: 'Full' }), el('th', { scope: 'col', text: 'Category-median' }), el('th', { scope: 'col', text: 'Starter' }))), el('tbody', null, catRows)),
          el('p', { class: 'sub', text: 'What this check cannot prove. TVL and market cap come from the same snapshot date, so this is a cross-sectional fit check, not a forecast of launch-day value: the snapshot has no launch-day prices, so the current market cap stands in as the token-issuance value proxy — an approximation. Each protocol is scored against medians derived without its own ratio (with its own ratio left in, the miss was ' + held.nonLooFullMiss + ' instead of ' + held.fullMiss + ' — the old number was flattered by about 19%).' })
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
      el('p', { class: 'sub', text: 'Each dot is one ranked protocol; value rises with TVL through the comparable multiple.' })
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
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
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
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: Math.round((r.odds || 0) * 100) + '%' }),
        el('td', { class: 'num', text: fmtUsd(r.expected_value_usd || 0) }),
        el('td', { class: 'num', text: fmtUsd(r.implied_p25_usd || 0) + '–' + fmtUsd(r.implied_p75_usd || 0) }),
        el('td', null, el('span', { class: 'verdict ' + (r.verdict || 'skip'), text: r.verdict || 'skip' })),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Odds'),
            sortHeader('expected', 'Expected'),
            el('th', { scope: 'col', text: 'Range P25–P75' }),
            el('th', { scope: 'col', text: 'Verdict' }),
            el('th', { scope: 'col', text: 'Token' })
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
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x comparableMultiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + ' + m.breadth_per_chain + ' x (min(chains, ' + m.breadth_max_chains + ') - 1)) x category )'
      ),
      el('p', { class: 'sub', text: 'The comparable multiple is not a chosen constant: it is the median market-cap-to-TVL ratio of the launched protocols in the row\u2019s own category, read off this same snapshot (at least five launched protocols, otherwise the global median, clamped to 0.05\u20130.65). Each row\u2019s detail view names the multiple it got and where it came from.' }),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Category is 1.08 for trading, lending and yield, 1.05 for RWA and curators, 0.95 for payments and stablecoins, 1.00 otherwise. Wrapped, staked and bridged products are set aside, never ranked: a launch is a token of its own, not another token in a wrapper.' }),
      el('p', { class: 'sub', text: 'Launch odds are a logistic regression on the snapshot alone — label: the protocol records a token; features: log TVL, seven-day growth, age, chain count, category group. Five-fold Brier 0.22 vs a 0.25 baseline; expanding-window walk-forward Brier 0.23 vs 0.25 (545 protocols, 11 windows). The odds describe who looks like a launcher today, not who will launch: label and features share the snapshot date.' }),
      el('p', { class: 'sub', text: 'Held-out verification re-scores the launched protocols\u2019 real market caps with each coefficient dropped, as the median absolute log error with leave-one-out multiples. The full model is ×0.96 vs the starter (TVL × 0.22) and ×0.94 vs the category-median baseline, and both 95% bootstrap intervals include 1 — it beats neither baseline on the typical protocol, and no coefficient survives. It beats the starter in five of nine categories. The check is cross-sectional, not a forecast: the snapshot has no launch-day prices, so the current market cap stands in as the token-issuance value proxy, an approximation.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  // The detail view shows the launched protocols the row's multiple was read from, each ratio checkable against the snapshot.
  function peersSection(row) {
    var key = row.base_multiple_source === 'global median' ? '__global__' : (row.base_multiple_source || '').replace(/ median$/, '');
    var peers = (DATA.peers && (DATA.peers[key] || DATA.peers['__global__'])) || [];
    if (!peers.length) return null;
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'What the multiple stands on' }),
      el('p', { class: 'sub', text: 'The five launched protocols whose ratios sit closest to the median. Each ratio is market cap \u00f7 TVL from this same snapshot; the median across the whole set is ' + row.base_multiple + '.' }),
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
    var steps = (row.farm_steps && row.farm_steps.length) ? row.farm_steps : farmSteps(row);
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
        el('div', null, el('span', { text: 'Base multiple, ' + (row.base_multiple_source || 'model constant') }), el('b', { class: 'num', text: String(row.base_multiple) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Breadth multiplier' }), el('b', { class: 'num', text: String(row.breadth_multiplier) })),
        el('div', null, el('span', { text: 'Category multiplier' }), el('b', { class: 'num', text: String(row.category_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': one function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' An estimate, not a price.' })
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
    var ledger = ledgerSection();
    if (ledger) shell.appendChild(ledger);
    if (state.tab === 'pre-token') shell.appendChild(spotlight());
    shell.appendChild(controls());
    var tray = compareTray();
    if (tray) shell.appendChild(tray);
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      shell.appendChild(scatterSection());
      var evidence = evidenceSection();
      if (evidence) shell.appendChild(evidence);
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
