/* ADDITION Dec 15 2026: Track record scoreboard. Reads track-record.json. Additive; touches no other section. */
(function () {
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fd(v) { return v == null ? '—' : (v > 0 ? '+' + v : String(v)); }
  function u(v) { return v == null ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(2) + 'u'; }
  function card(label, t) {
    if (!t) return '';
    return '<div class="tr-card"><div class="tr-card-label">' + esc(label) + '</div><div class="tr-card-rec">' + esc(t.record) + '</div>' +
      '<div class="tr-card-sub">' + u(t.units) + ' · hit ' + (t.hitRate == null ? '—' : t.hitRate + '%') + ' vs fair ' + (t.avgFair == null ? '—' : t.avgFair + '%') + '</div>' +
      '<div class="tr-card-sub">settled ' + t.settled + ' · unsettled ' + t.unsettled + (t.void ? ' · void ' + t.void : '') + '</div></div>';
  }

  /* ADDITION Dec 28 2026 (Phase 3): unified parlay ledger, profit by market type, calibration & CLV panel. */
  function pct1(v) { return v == null ? '—' : Number(v).toFixed(1) + '%'; }
  function signedPct(v) { return v == null ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(1) + '%'; }
  function cls(v) { return v == null ? '' : (v > 0 ? ' tr-win' : (v < 0 ? ' tr-loss' : '')); }
  function ledgerCard(label, t, note) {
    if (!t) return '';
    return '<div class="tr-card"><div class="tr-card-label">' + esc(label) + '</div><div class="tr-card-rec">' + esc(t.record) + '</div>' +
      '<div class="tr-card-sub">Flat 1u <span class="' + cls(t.units).trim() + '">' + u(t.units) + '</span> · hit ' + pct1(t.hitRate) + ' · ROI ' + signedPct(t.roiPct) + '</div>' +
      '<div class="tr-card-sub">' + t.entries + ' tickets · settled ' + t.settled + (t.pending ? ' · pending ' + t.pending : '') + '</div>' +
      (note ? '<div class="tr-card-sub tr-card-note">' + esc(note) + '</div>' : '') + '</div>';
  }
  function parlayLedgerHtml(d) {
    var L = d.parlayLedger;
    if (!L) return '';
    var lg = L.legacySubset || {};
    var played = L.played || {};
    var playedNote = '';
    if (played.unitsFdPriceOnly != null && played.units != null && Math.abs(played.unitsFdPriceOnly - played.units) > 0.004) {
      playedNote = 'Parlays tab shows ' + u(played.unitsFdPriceOnly) + ' because it counts units only where a FanDuel parlay price was saved.';
    } else if ((played.storedUnitsUsedFor || []).length) {
      playedNote = (played.storedUnitsUsedFor || []).join(', ') + ' have no saved FanDuel parlay price; their stored flat-1u result (−1u each, losses) is counted here. The Parlays tab counts units only where a parlay price was saved, so it shows ' + u(played.unitsFdPriceOnly) + '.';
    }
    var h = '<section class="tr-panel" id="tr-parlay-ledger" aria-labelledby="tr-parlay-ledger-title">' +
      '<h3 class="tr-sub" id="tr-parlay-ledger-title">Parlay ledger · one source of truth</h3>' +
      '<p class="tr-note">Read from the full ' + L.entries + '-ticket parlay log (<code>parlay-log.json</code>). Research only; no bets placed.</p>' +
      '<div class="tr-cards">' + ledgerCard('All logged parlays', L.all) + ledgerCard('Played parlays', played, playedNote) +
      ledgerCard('Marked not played', L.notPlayed) + ledgerCard('Recommended · played status not recorded', L.unmarked) + '</div>';
    if (lg.entries) {
      h += '<p class="tr-note">Legacy subset folded in: the earlier ' + lg.entries + '-parlay list saved inside the track record (' + esc(String(lg.record || '').replace(/-0$/, '')) + ', ' + u(lg.units) + ') is part of the ' + L.entries + '-ticket log' +
        ((lg.matchedIds || []).length ? ' (' + esc(lg.matchedIds.join(', ')) + ')' : '') + '. It is not a separate tally.</p>';
    }
    h += '<p class="tr-note">' + esc(L.unitsRule || '') + '</p></section>';
    return h;
  }
  function marketRows(cats) {
    var order = ['moneyline', 'spread', 'total', 'main_prop', 'alt_prop', 'other'];
    var h = '';
    order.forEach(function (k) {
      var t = cats[k]; if (!t) return;
      h += '<tr><th scope="row" data-label="Market">' + esc(t.label) + '</th>' +
        '<td data-label="Record (W-L)">' + t.w + '-' + t.l + (t.pushes ? '-' + t.pushes : '') + '</td>' +
        '<td data-label="Hit rate">' + pct1(t.hitRate) + '</td>' +
        '<td data-label="Units" class="' + cls(t.units).trim() + '">' + u(t.units) + '</td>' +
        '<td data-label="ROI" class="' + cls(t.roiPct).trim() + '">' + signedPct(t.roiPct) + '</td>' +
        '<td data-label="Settled · priced">' + t.settled + ' · ' + t.unitsN + '</td></tr>';
    });
    return h;
  }
  function marketTable(cats, total, caption) {
    var h = '<div class="tr-scroll"><table class="tr-table tr-market-table"><caption class="sr-only">' + esc(caption) + '</caption><thead><tr><th>Market type</th><th>Record (W-L)</th><th>Hit rate</th><th>Units</th><th>ROI</th><th>Settled · priced</th></tr></thead><tbody>' + marketRows(cats);
    if (total) h += '<tr class="tr-total"><th scope="row" data-label="Market">All markets</th><td data-label="Record (W-L)">' + total.w + '-' + total.l + '</td><td data-label="Hit rate">' + pct1(total.hitRate) + '</td><td data-label="Units" class="' + cls(total.units).trim() + '">' + u(total.units) + '</td><td data-label="ROI" class="' + cls(total.roiPct).trim() + '">' + signedPct(total.roiPct) + '</td><td data-label="Settled · priced">' + total.settled + ' · ' + total.unitsN + '</td></tr>';
    return h + '</tbody></table></div>';
  }
  function marketTypeHtml(d) {
    var M = d.byMarketType;
    if (!M || !M.categories) return '';
    var h = '<section class="tr-panel" id="tr-market-type" aria-labelledby="tr-market-title">' +
      '<h3 class="tr-sub" id="tr-market-title">Profit by market type</h3>' +
      '<p class="tr-note">Settled picks with WATCH (info only) excluded, same population as the headline pick record. Flat 1u at the saved FanDuel price; ROI = units ÷ priced settled picks.</p>' +
      marketTable(M.categories, M.total, 'Profit by market type, picks excluding WATCH');
    var inc = M.inclWatchInfo;
    if (inc) {
      h += '<details class="tr-details"><summary>Same breakdown including WATCH info-only rows</summary>' + marketTable(inc.categories, inc.total, 'Profit by market type, all delivered rows including WATCH') + '</details>';
    }
    h += '<p class="tr-note">' + esc(M.classification || '') + ' Soccer both-teams-to-score is counted with Totals. "Settled · priced" shows settled rows and how many of them had a saved FanDuel price (only priced rows count in units).</p></section>';
    return h;
  }
  function binLabel(b) {
    var m = String(b || '').match(/^([\d.]+)-([\d.]+)$/);
    if (!m) return String(b || '');
    return Math.round(parseFloat(m[1]) * 100) + '–' + Math.round(parseFloat(m[2]) * 100) + '%';
  }
  function calibrationHtml(d) {
    var C = d.calibration || {};
    var O = C.overall || {};
    var rel = O.reliability || [];
    var clv = d.clvHeadline || {};
    var n = Number(clv.sample) || 0;
    var h = '<section class="tr-panel" id="tr-calibration" aria-labelledby="tr-cal-title">' +
      '<h3 class="tr-sub" id="tr-cal-title">Calibration &amp; CLV</h3>';
    if (rel.length) {
      h += '<p class="tr-note">Predicted fair % (Pinnacle no-vig saved with each pick) vs actual hit %, all delivered settled rows with a saved fair chance (n = ' + O.n + ', incl. WATCH info). Overall stated ' + pct1(O.statedAvgPct) + ' vs actual ' + pct1(O.actualPct) + ' (' + (O.gapPp > 0 ? '+' : '') + O.gapPp + ' pp).' + (C.generated ? ' Calibration generated ' + esc(String(C.generated).slice(0, 10)) + '.' : '') + '</p>' +
        '<div class="cal-legend"><span><i class="cal-swatch cal-stated"></i>Predicted fair %</span><span><i class="cal-swatch cal-actual"></i>Actual hit %</span></div>' +
        '<div class="cal-bars" role="table" aria-label="Calibration by probability bin">';
      rel.forEach(function (b) {
        var st = Math.max(0, Math.min(100, Number(b.statedPct) || 0));
        var ac = Math.max(0, Math.min(100, Number(b.actualPct) || 0));
        var gap = Math.round((Number(b.actualPct) - Number(b.statedPct)) * 10) / 10;
        h += '<div class="cal-row" role="row"><div class="cal-bin" role="cell">' + esc(binLabel(b.bin)) + '<span class="cal-n">n = ' + b.n + '</span></div>' +
          '<div class="cal-pair" role="cell">' +
          '<div class="cal-line"><span class="cal-track"><span class="cal-fill cal-stated" style="width:' + st + '%"></span></span><span class="cal-val">' + pct1(b.statedPct) + '</span></div>' +
          '<div class="cal-line"><span class="cal-track"><span class="cal-fill cal-actual" style="width:' + ac + '%"></span></span><span class="cal-val">' + pct1(b.actualPct) + '</span></div>' +
          '</div><div class="cal-gap" role="cell">' + (gap > 0 ? '+' : '') + gap.toFixed(1) + ' pp</div></div>';
      });
      h += '</div><p class="tr-note">Gap = actual − predicted. Small bins (n under 30) are noisy.</p>';
    } else {
      h += '<p class="tr-note">No calibration data saved yet.</p>';
    }
    if (C.empirical && C.empirical.nonWatch && C.empirical.nonWatch.metricsBefore) {
      var eb = C.empirical.nonWatch.metricsBefore;
      var ec = C.empirical.nonWatch.metricsAfterLodoCv || C.empirical.nonWatch.metricsAfterInSample || {};
      h += '<p class="tr-note"><strong>R-CAL empirical calibration (n=' + esc(eb.n) + ' settled non-WATCH):</strong> ' +
        'Before ECE ' + esc(eb.ecePp) + 'pp (bias ' + esc(eb.biasPp) + 'pp, Brier ' + esc(eb.brier) + ') &rarr; ' +
        'After LODO-CV ECE ' + esc(ec.ecePp) + 'pp (bias ' + esc(ec.biasPp) + 'pp, Brier ' + esc(ec.brier) + '). ' +
        'Downward-only Empirical-Bayes shrink (only buckets with n &ge; 25 and negative bias; capped at -2.5pp).</p>';
    }
    var bt = (C.backtest_model_vs_market || {}).model_above_market_3pp;
    if (bt) {
      h += '<div class="cal-callout"><b>Why U2 (alt-line model cap) was added:</b> when the shifted alt-line model rated a pick more than 3 points above the market, it claimed <b>' + pct1(bt.modelPct) + '</b> fair but those picks actually hit <b>' + pct1(bt.hitPct) + '</b> (market fair ' + pct1(bt.marketPct) + ', n = ' + bt.n + '). U2 caps the model\'s fair chance at market fair + 3.0 pp so that overconfidence cannot promote an alt line.</div>';
    }
    var avg = (n && clv.avgClvPp != null) ? (clv.avgClvPp > 0 ? '+' : '') + Number(clv.avgClvPp).toFixed(2) + ' pp' : 'Building';
    var beat = (n && clv.beatClosePct != null) ? Number(clv.beatClosePct).toFixed(1) + '%' : 'Building';
    var px = d.picksExclWatch || {};
    var roi = (px.unitsN ? Math.round(1000 * px.units / px.unitsN) / 10 : null);
    h += '<h4 class="tr-sub tr-sub-sm">CLV vs actual ROI</h4><div class="clv-strip">' +
      '<div class="clv-cell"><div class="tr-card-label">CLV sample</div><div class="clv-val">' + n + '</div><div class="tr-card-sub">of ' + (clv.picksInScope == null ? '—' : clv.picksInScope) + ' picks in scope</div></div>' +
      '<div class="clv-cell"><div class="tr-card-label">Average CLV</div><div class="clv-val">' + esc(avg) + '</div><div class="tr-card-sub">vs FanDuel close</div></div>' +
      '<div class="clv-cell"><div class="tr-card-label">Beat the close</div><div class="clv-val">' + esc(beat) + '</div><div class="tr-card-sub">' + (n ? clv.beatClose + ' of ' + n : 'no scored closes') + '</div></div>' +
      '<div class="clv-cell"><div class="tr-card-label">Actual ROI (picks, WATCH excluded)</div><div class="clv-val' + cls(roi) + '">' + signedPct(roi) + '</div><div class="tr-card-sub">' + u(px.units) + ' on ' + (px.unitsN == null ? '—' : px.unitsN) + ' priced picks</div></div>' +
      '</div>';
    if (!n) h += '<p class="clv-building">Building · 0 closing captures yet — run capture_close.py pre-tip to populate</p>';
    h += '<p class="tr-note">' + esc(clv.definition || '') + '</p></section>';
    return h;
  }

  function render(d) {
    var el = document.getElementById('track-record'); if (!el) return;
    var tiers = d.byTier || {};
    /* SUPERSEDED Dec 15 2026 (kept below, unused): the W-L cards led the scoreboard.
    //     var h = '<div class="tr-head"><h2 id="tr-title">Track record</h2><p class="tr-note">' + esc(d.method) + '</p></div><div class="tr-cards">' +
    //       card('All delivered picks', d.overall) + card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE · not a bet / info only', tiers.GAUGE) +
    //       card('Near-miss', tiers['NEAR-MISS']) + card('Watch', tiers.WATCH) + card('Parlays', d.parlaysTally) + '</div>' +
    //       '<p class="tr-note">Units: flat 1u at the saved FanDuel price (' + (d.overall.unitsN) + ' priced picks). CLV: ' + esc((d.clv || {}).status || '') + ' — ' + esc((d.clv || {}).note || '') + '</p>';
    */
    /* ADDITION Dec 15 2026 (Atlas approved): CLV leads; W-L / units secondary; WATCH shown as info-only. */
    var c = d.clvHeadline || {};
    var n = Number(c.sample) || 0;
    var avg = (n && c.avgClvPp != null) ? (c.avgClvPp > 0 ? '+' : '') + Number(c.avgClvPp).toFixed(2) + ' pp' : 'Building';
    var beat = (n && c.beatClosePct != null) ? Number(c.beatClosePct).toFixed(1) + '%' : 'Building';
    var px = d.picksExclWatch;
    var h = '<div class="tr-head"><h2 id="tr-title">Track record</h2><p class="tr-note">Headline: closing-line value (CLV). Win-loss and units are shown below as secondary.</p></div>' +
      '<div class="tr-clv" aria-label="Closing-line value headline">' +
      '<div class="tr-clv-item tr-clv-main"><div class="tr-card-label">Average CLV</div><div class="tr-clv-val">' + esc(avg) + '</div><div class="tr-card-sub">vs FanDuel close</div></div>' +
      '<div class="tr-clv-item"><div class="tr-card-label">Beat the close</div><div class="tr-clv-val">' + esc(beat) + '</div><div class="tr-card-sub">' + (n ? c.beatClose + ' of ' + n + ' scored' : 'no scored picks yet') + '</div></div>' +
      '<div class="tr-clv-item"><div class="tr-card-label">CLV sample</div><div class="tr-clv-val">' + n + '</div><div class="tr-card-sub">' + esc(c.status || 'building') + (n && n < 30 ? ' · small sample' : '') + '</div></div>' +
      '</div><p class="tr-note">' + esc(c.note || (d.clv || {}).note || '') + ' ' + esc(c.definition || '') + '</p>' +
      '<h3 class="tr-sub">Results (secondary)</h3>';
    if (px) h += '<div class="tr-cards">' + card('Picks (WATCH excluded)', px) + card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE · not a bet / info only', tiers.GAUGE) + card('Near-miss', tiers['NEAR-MISS']) + (d.parlayLedger ? ledgerCard('All logged parlays', d.parlayLedger.all) : card('Parlays', d.parlaysTally)) + '</div>';
    h += '<div class="tr-cards tr-cards-info">' + card('All delivered rows, incl. WATCH (history)', d.overall) + card('WATCH · info only, not picks', tiers.WATCH) + (px ? '' : card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE · not a bet / info only', tiers.GAUGE) + card('Near-miss', tiers['NEAR-MISS']) + (d.parlayLedger ? ledgerCard('All logged parlays', d.parlayLedger.all) : card('Parlays', d.parlaysTally))) + '</div>' +
      '<p class="tr-note">From Dec 15, 2026, WATCH-tier bets are not published as picks and are left out of pick counts; they stay visible here as info. Units: flat 1u at the saved FanDuel price (' + (d.overall.unitsN) + ' priced rows). CLV: ' + esc((d.clv || {}).status || '') + ' — ' + esc((d.clv || {}).note || '') + '</p>';
    h += '<details class="tr-details"><summary>Show every delivered row (' + d.rows.length + ', incl. WATCH info)</summary><div class="tr-scroll"><table class="tr-table"><thead><tr><th>Date</th><th>Sport</th><th>Tier</th><th>Pick</th><th>FD</th><th>Fair %</th><th>Result</th><th>Units</th><th>CLV (pp)</th></tr></thead><tbody>';
    d.rows.forEach(function (r) {
      h += '<tr><td data-label="Date">' + esc(r.date) + '</td><td data-label="Sport">' + esc(r.sport) + '</td><td data-label="Tier">' + (r.tier === 'WATCH' ? 'WATCH · info' : esc(r.tier)) + '</td><td data-label="Pick" title="' + esc(r.result_note) + '">' + esc(r.pick) + '<span class="tr-board"> · ' + esc(r.board) + '</span></td><td data-label="FD">' + fd(r.fd) + '</td><td data-label="Fair %">' + (r.fair == null ? '—' : r.fair) + '</td><td data-label="Result" class="tr-' + esc(r.result) + '">' + esc(r.result) + '</td><td data-label="Units">' + u(r.units) + '</td><td data-label="CLV (pp)">' + (r.clv == null ? 'tracking from Dec 15' : esc(typeof r.clv === 'object' ? (r.clv.clvPp == null ? (r.clv.pp == null ? 'unobserved' : r.clv.pp) : r.clv.clvPp) : r.clv)) + '</td></tr>';
    });
    h += '</tbody></table></div></details>';
    if (d.parlays && d.parlays.length) {
      h += '<details class="tr-details"><summary>Legacy parlay subset (' + d.parlays.length + ', folded into the ' + ((d.parlayLedger && d.parlayLedger.entries) || d.parlays.length) + '-ticket parlay log)</summary><ul class="tr-parlays">';
      d.parlays.forEach(function (p) { h += '<li>' + esc(p.date) + ' · ' + esc(p.title) + ' · ' + fd(p.price) + ' · <span class="tr-' + esc(p.result) + '">' + esc(p.result) + '</span> · ' + u(p.units) + '<br><span class="tr-board">' + p.legs.map(function (l) { return esc(l.leg) + ' (' + esc(l.result) + ')'; }).join('; ') + '</span></li>'; });
      h += '</ul></details>';
    }
    h += parlayLedgerHtml(d) + marketTypeHtml(d) + calibrationHtml(d);
    h += '<p class="tr-note">Research only; no bets placed.</p>';
    el.innerHTML = h; el.hidden = false;
  }
  function scrollToTrackRecord() {
    if (!/^#\/track-record\b/.test(location.hash || '')) return;
    var el = document.getElementById('track-record');
    if (el && !el.hidden) setTimeout(function () { el.scrollIntoView({ block: 'start' }); }, 60);
  }
  function start() {
    fetch('track-record.json?v=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d) { render(d); scrollToTrackRecord(); } }).catch(function () {});
    window.addEventListener('hashchange', scrollToTrackRecord);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
