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
    var h = '<div class="tr-head"><h2 id="tr-title">Track record</h2><p class="tr-note">' + esc(d.method) + '</p></div><div class="tr-cards">' +
      card('All delivered picks', d.overall) + card('CLEARED', tiers.CLEARED || { record: '0-0-0', settled: 0, unsettled: 0 }) + card('GAUGE', tiers.GAUGE) +
      card('Near-miss', tiers['NEAR-MISS']) + card('Watch', tiers.WATCH) + card('Parlays', d.parlaysTally) + '</div>' +
      '<p class="tr-note">Units: flat 1u at the saved FanDuel price (' + (d.overall.unitsN) + ' priced picks). CLV: ' + esc((d.clv || {}).status || '') + ' — ' + esc((d.clv || {}).note || '') + '</p>';
    h += '<details class="tr-details"><summary>Show every pick (' + d.rows.length + ')</summary><div class="tr-scroll"><table class="tr-table"><thead><tr><th>Date</th><th>Sport</th><th>Tier</th><th>Pick</th><th>FD</th><th>Fair %</th><th>Result</th><th>Units</th><th>CLV</th></tr></thead><tbody>';
    d.rows.forEach(function (r) {
      h += '<tr><td>' + esc(r.date) + '</td><td>' + esc(r.sport) + '</td><td>' + esc(r.tier) + '</td><td title="' + esc(r.result_note) + '">' + esc(r.pick) + '<span class="tr-board"> · ' + esc(r.board) + '</span></td><td>' + fd(r.fd) + '</td><td>' + (r.fair == null ? '—' : r.fair) + '</td><td class="tr-' + esc(r.result) + '">' + esc(r.result) + '</td><td>' + u(r.units) + '</td><td>' + (r.clv == null ? 'tracking from Dec 15' : esc(r.clv)) + '</td></tr>';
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
