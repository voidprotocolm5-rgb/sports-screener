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
  function render(d) {
    var el = document.getElementById('track-record'); if (!el) return;
    var tiers = d.byTier || {};
    /* SUPERSEDED Dec 15 2026 (kept below, unused): the W-L cards led the scoreboard.
    //     var h = '<div class="tr-head"><h2 id="tr-title">Track record</h2><p class="tr-note">' + esc(d.method) + '</p></div><div class="tr-cards">' +
    //       card('All delivered picks', d.overall) + card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE', tiers.GAUGE) +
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
    if (px) h += '<div class="tr-cards">' + card('Picks (WATCH excluded)', px) + card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE', tiers.GAUGE) + card('Near-miss', tiers['NEAR-MISS']) + card('Parlays', d.parlaysTally) + '</div>';
    h += '<div class="tr-cards tr-cards-info">' + card('All delivered rows, incl. WATCH (history)', d.overall) + card('WATCH · info only, not picks', tiers.WATCH) + (px ? '' : card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE', tiers.GAUGE) + card('Near-miss', tiers['NEAR-MISS']) + card('Parlays', d.parlaysTally)) + '</div>' +
      '<p class="tr-note">From Dec 15, 2026, WATCH-tier bets are not published as picks and are left out of pick counts; they stay visible here as info. Units: flat 1u at the saved FanDuel price (' + (d.overall.unitsN) + ' priced rows). CLV: ' + esc((d.clv || {}).status || '') + ' — ' + esc((d.clv || {}).note || '') + '</p>';
    h += '<details class="tr-details"><summary>Show every delivered row (' + d.rows.length + ', incl. WATCH info)</summary><div class="tr-scroll"><table class="tr-table"><thead><tr><th>Date</th><th>Sport</th><th>Tier</th><th>Pick</th><th>FD</th><th>Fair %</th><th>Result</th><th>Units</th><th>CLV (pp)</th></tr></thead><tbody>';
    d.rows.forEach(function (r) {
      h += '<tr><td>' + esc(r.date) + '</td><td>' + esc(r.sport) + '</td><td>' + (r.tier === 'WATCH' ? 'WATCH · info' : esc(r.tier)) + '</td><td title="' + esc(r.result_note) + '">' + esc(r.pick) + '<span class="tr-board"> · ' + esc(r.board) + '</span></td><td>' + fd(r.fd) + '</td><td>' + (r.fair == null ? '—' : r.fair) + '</td><td class="tr-' + esc(r.result) + '">' + esc(r.result) + '</td><td>' + u(r.units) + '</td><td>' + (r.clv == null ? 'tracking from Dec 15' : esc(typeof r.clv === 'object' ? (r.clv.clvPp == null ? (r.clv.pp == null ? 'unobserved' : r.clv.pp) : r.clv.clvPp) : r.clv)) + '</td></tr>';
    });
    h += '</tbody></table></div></details>';
    if (d.parlays && d.parlays.length) {
      h += '<details class="tr-details"><summary>Parlays (' + d.parlays.length + ')</summary><ul class="tr-parlays">';
      d.parlays.forEach(function (p) { h += '<li>' + esc(p.date) + ' · ' + esc(p.title) + ' · ' + fd(p.price) + ' · <span class="tr-' + esc(p.result) + '">' + esc(p.result) + '</span> · ' + u(p.units) + '<br><span class="tr-board">' + p.legs.map(function (l) { return esc(l.leg) + ' (' + esc(l.result) + ')'; }).join('; ') + '</span></li>'; });
      h += '</ul></details>';
    }
    h += '<p class="tr-note">Research only; no bets placed.</p>';
    el.innerHTML = h; el.hidden = false;
  }
  function start() {
    fetch('track-record.json?v=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d) render(d); }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
