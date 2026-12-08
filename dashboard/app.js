/* Pre-Token Radar dashboard. Reads window.RADAR (written by main.ts as data.js),
   renders the ranked board, filters it, and shows a protocol's value breakdown and
   farm plan. No network: everything comes from data.js already on the page. */
(function () {
  'use strict';

  var DATA = window.RADAR || { rows: [], live: [] };

  /* data.js writes rows as arrays with one shared field list (it keeps the source
     whole inside the dossier's 65,536-byte text cap): reshape them into objects. */
  function hydrate(rows, fields) {
    if (!Array.isArray(fields) || !rows.length || !Array.isArray(rows[0])) return rows || [];
    return rows.map(function (a) {
      var o = {};
      for (var i = 0; i < fields.length; i++) o[fields[i]] = a[i];
      return o;
    });
  }
  var ROWS = hydrate(Array.isArray(DATA.rows) ? DATA.rows.slice() : [], DATA.fields);
  var WATCH = new Set();
  var MODEL = DATA.model || {};
  var state = { q: '', cat: '', watch: false, sort: 'rank', slug: null };
  var maxImplied = ROWS.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);

  function $(id) { return document.getElementById(id); }
  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  }
  function pctClass(v) { return v === null || Math.abs(v) < 0.01 ? 'flat' : v > 0 ? 'pos' : 'neg'; }
  function fmtAge(days) {
    if (days === null || days === undefined) return '—';
    if (days < 60) return days + 'd';
    if (days < 730) return Math.round(days / 30) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---------- header, kpis, footer ---------- */
  function renderChrome() {
    $('subtitle').textContent =
      'Every protocol that records no token, ranked by the value a token would carry on its own record.';
    $('meta').innerHTML =
      'Snapshot <b>' + esc(DATA.as_of || '—') + '</b><br>Model <b>' +
      esc(DATA.model_version || '—') + '</b> · ' + ROWS.length + ' rows';
    $('foot-model').textContent =
      'Model ' + (DATA.model_version || '—') +
      ': implied = TVL × category multiple × growth × maturity × float ' + (MODEL.float_share || 0.4) + '.';
    $('foot-date').textContent = DATA.as_of || '—';
    $('foot-src').textContent = DATA.source || '—';

    var watched = ROWS.filter(function (r) { return r.category !== null; });
    var top = ROWS[0];
    var growthPos = ROWS.filter(function (r) { return (r.change_7d || 0) > 0; }).length;
    var youngest = ROWS.reduce(function (m, r) {
      return r.age_days !== null && (m === null || r.age_days < m) ? r.age_days : m;
    }, null);
    var cards = [
      ['Protocols ranked', String(ROWS.length), 'watchlist ' + (DATA.watchlist_size || 0) + ' + early radar'],
      ['Largest implied value', top ? fmtUsd(top.implied_value_usd) : '—', top ? esc(top.name) : '—'],
      ['Growing in 7d', growthPos + ' / ' + ROWS.length, 'TVL up over the week'],
      ['Youngest tracked', youngest === null ? '—' : fmtAge(youngest), ROWS.length ? 'age since DefiLlama listed it' : '—']
    ];
    $('kpis').innerHTML = cards.map(function (c) {
      return '<div class="kpi"><div class="label">' + esc(c[0]) + '</div><div class="value">' +
        c[1] + '</div><div class="hint">' + c[2] + '</div></div>';
    }).join('');
    void watched;
  }

  /* ---------- filters ---------- */
  function categories() {
    var set = {};
    ROWS.forEach(function (r) { if (r.category) set[r.category] = (set[r.category] || 0) + 1; });
    return Object.keys(set).sort(function (a, b) { return set[b] - set[a]; });
  }

  function fillCategories() {
    var sel = $('cat');
    categories().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      sel.appendChild(o);
    });
  }

  function visible() {
    var q = state.q.toLowerCase();
    var out = ROWS.filter(function (r) {
      if (state.watch && !WATCH.has(r.slug)) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (!q) return true;
      return (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) !== -1;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || -1e9) - (a.change_7d || -1e9); },
      age: function (a, b) { return (a.age_days === null ? 1e9 : a.age_days) - (b.age_days === null ? 1e9 : b.age_days); }
    }[state.sort];
    return out.sort(by);
  }

  /* ---------- table ---------- */
  function renderTable() {
    var rows = visible();
    $('count').textContent = rows.length + ' of ' + ROWS.length + ' protocols';
    $('rows').innerHTML = rows.map(function (r) {
      var w = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      var badge = WATCH.has(r.slug) ? '<span class="badge">watchlist</span>' : '';
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.slug === r.slug ? ' class="active"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><div class="name">' + esc(r.name) + badge + '</div>' +
        '<div class="chains">' + esc(r.chains.slice(0, 3).join(' · ') || '—') + '</div></td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num"><div>' + fmtUsd(r.implied_value_usd) + '</div>' +
        '<div class="bar"><i style="width:' + w + '%"></i></div></td>' +
        '</tr>';
    }).join('');
  }

  /* ---------- detail ---------- */
  function farmSteps(row) {
    var cat = (row.category || '').toLowerCase();
    var chain = row.chains.length ? row.chains[0] : 'its main chain';
    var capital = row.tvl_usd >= 5e9 ? 250 : row.tvl_usd >= 1e9 ? 150 : row.tvl_usd >= 1e8 ? 100 : 50;
    var hold = row.age_days === null ? 30 : row.age_days < 180 ? 60 : row.age_days < 365 ? 45 : 30;
    var action;
    if (/lend|cdp|collateral/.test(cat)) action = 'Supply $' + capital + ' of USDC to ' + row.name + ' on ' + chain + ' and keep the position open.';
    else if (/dex|yield|leveraged/.test(cat)) action = 'Provide $' + capital + ' of liquidity to ' + row.name + ' on ' + chain + ' and keep the position open.';
    else if (/bridge/.test(cat)) action = 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + row.name + ' and use the funds in its app.';
    else if (/staking|restak/.test(cat)) action = 'Stake $' + capital + " of the chain's staking asset through " + row.name + ' and keep the receipt.';
    else if (/perpetual|derivative|options/.test(cat)) action = 'Deposit $' + capital + ' of USDC as margin on ' + row.name + ' and open one small hedge.';
    else if (/curator|allocator|vault/.test(cat)) action = 'Deposit $' + capital + ' into a ' + row.name + ' vault on ' + chain + ' and keep the shares.';
    else action = 'Deposit $' + capital + ' of USDC into ' + row.name + ' on ' + chain + ' and keep the position open.';
    var gas = capital >= 150 ? 8 : 4;
    return [
      'Create a fresh wallet for this farm only, fund it from an exchange withdrawal and keep the seed phrase offline.',
      action + ' Cost: $' + capital + ' of capital and about $' + gas + ' of gas.',
      'Log the transaction hash and position size the same day so a later snapshot can be matched to it.',
      'Make one qualifying action each week (deposit, borrow, swap or governance vote) on ' + chain + '. Cost: about $2 of gas a week.',
      'Hold for at least ' + hold + ' days so the activity shows up in more than one weekly snapshot.',
      'Claim only from the domain the protocol publishes itself, and never pay a fee to claim.',
      'Before withdrawing, sweep back to the exchange and write down what the position earned.'
    ];
  }

  function renderDetail() {
    var box = $('detail');
    if (!state.slug) {
      box.innerHTML = '<p class="empty">Select a protocol to see the value breakdown and its farm plan.</p>';
      return;
    }
    var r = ROWS.filter(function (x) { return x.slug === state.slug; })[0];
    if (!r) { box.innerHTML = '<p class="empty">No row selected.</p>'; return; }
    var steps = farmSteps(r);
    box.innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="rankline">#' + r.rank + ' of ' + ROWS.length + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || '—') + '</div>' +
      '<div class="value">' + fmtUsd(r.implied_value_usd) + '<small>implied token value</small></div>' +
      '<div class="breakdown">' +
        '<div><span>TVL</span><span>' + fmtUsd(r.tvl_usd) + '</span></div>' +
        '<div><span>Category multiple</span><span>×' + r.category_multiple.toFixed(2) + '</span></div>' +
        '<div><span>Float share</span><span>×' + (MODEL.float_share || 0.4) + '</span></div>' +
        '<div><span>7d growth (' + fmtPct(r.change_7d) + ')</span><span>×' + r.growth_multiplier.toFixed(2) + '</span></div>' +
        '<div><span>Maturity (' + fmtAge(r.age_days) + ')</span><span>×' + r.maturity_multiplier.toFixed(2) + '</span></div>' +
        '<div><span>Listed</span><span>' + esc(r.listed_at || '—') + '</span></div>' +
      '</div>' +
      '<h3>Farm plan</h3><ol class="steps">' +
      steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol>';
  }

  /* ---------- events ---------- */
  function select(slug) {
    state.slug = slug;
    renderTable();
    renderDetail();
  }

  $('q').addEventListener('input', function (e) { state.q = e.target.value.trim(); renderTable(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; renderTable(); });
  $('watch').addEventListener('change', function (e) { state.watch = e.target.checked; renderTable(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderTable(); });
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('tr') : null;
    if (tr) select(tr.getAttribute('data-slug'));
  });

  /* ---------- boot ---------- */
  ROWS.forEach(function (r) { if (r.rank <= 0) r.rank = 0; });
  (DATA.watchlist || []).forEach(function (s) { WATCH.add(s); });
  if (WATCH.size === 0) {
    /* data.js carries no watchlist array; fall back to the model's own watchlist rows */
    ROWS.forEach(function (r) { if (r.tvl_usd >= (DATA.floor_usd || 5e7) && r.mcap_usd === null) WATCH.add(r.slug); });
  }
  renderChrome();
  fillCategories();
  renderTable();
  renderDetail();
  /* a deterministic first pick for the detail pane, so the page never opens empty */
  if (ROWS.length) select(ROWS[0].slug);
})();
