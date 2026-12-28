/**
 * Bearish Bulls Picks — multi-sport research dashboard.
 * Loads data.json (or window.BET_BOARD_DATA), filters by sport category,
 * renders cards by market, auto-refreshes every 60s.
 */
(function () {
  "use strict";

  var REFRESH_MS = 60000;
  var DATA_URL = "data.json";
  var MARKETS = [
    { key: "moneyline", id: "cards-moneyline", label: "moneyline" },
    { key: "spread", id: "cards-spread", label: "spread / total" },
    { key: "prop", id: "cards-prop", label: "prop" }
  ];
  var DEFAULT_SPORTS = [
    { id: "MLB", label: "Baseball", nav: "Baseball", short: "MLB" },
    { id: "NFL", label: "Football (NFL)", nav: "Football", short: "NFL" },
    { id: "CFB", label: "NCAA Football", nav: "NCAA Football", short: "CFB" },
    { id: "Soccer", label: "Soccer", nav: "Soccer", short: "Soccer" },
    { id: "NBA", label: "Basketball (NBA)", nav: "NBA", short: "NBA" },
    { id: "NHL", label: "Hockey (NHL)", nav: "NHL", short: "NHL" },
    { id: "TENNIS", label: "Tennis", nav: "Tennis", short: "Tennis" }
  ];
  // Category tabs always render from sports[] / DEFAULT_SPORTS — empty counts OK.

  var lastPayload = null;
  var lastFetchAt = null;
  var activeSport = null;
  var activeSub = null; // null | "lines" | "props" (Basketball only)

  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeMarket(type) {
    var t = String(type || "").toLowerCase().trim();
    if (t === "ml" || t === "moneyline") return "moneyline";
    if (t === "spreads" || t === "spread" || t === "total" || t === "totals") return "spread";
    if (t === "props" || t === "prop") return "prop";
    return t;
  }

  function normalizeSport(s) {
    var t = String(s || "").toUpperCase().trim();
    if (t === "BASEBALL" || t === "MLB") return "MLB";
    if (t === "FOOTBALL" || t === "NFL") return "NFL";
    if (t === "NCAA" || t === "NCAAF" || t === "CFB" || t === "COLLEGE FOOTBALL") return "CFB";
    if (t === "SOCCER" || t === "FOOTBALL (SOCCER)" || t === "MLS" || t === "EPL") return "Soccer";
    if (t === "HOCKEY" || t === "NHL") return "NHL";
    if (t === "NBA" || t === "BASKETBALL" || t === "BASKETBALL (NBA)") return "NBA";
    if (t === "TENNIS" || t === "ATP" || t === "WTA") return "TENNIS";
    if (t === "UFC" || t === "MMA") return "UFC";
    return t || "MLB";
  }

  function parseUpdatedAt(iso) {
    if (!iso) return null;
    var d = new Date(iso);
    return isNaN(d.getTime()) ? null : d;
  }

  function formatAge(fromDate) {
    if (!fromDate) return "unknown";
    var sec = Math.max(0, Math.floor((Date.now() - fromDate.getTime()) / 1000));
    if (sec < 5) return "Updated just now";
    if (sec < 60) return "Updated " + sec + "s ago";
    var min = Math.floor(sec / 60);
    if (min < 60) return "Updated " + min + "m ago";
    var hr = Math.floor(min / 60);
    return "Updated " + hr + "h " + (min % 60) + "m ago";
  }

  function statusClass(status) {
    var s = String(status || "").toLowerCase();
    if (s === "live") return "status-live";
    if (s === "refreshing") return "status-refreshing";
    if (s === "gauge") return "status-gauge";
    if (s === "example") return "status-example";
    return "status-stale";
  }

  function statusLabel(status) {
    var s = String(status || "stale").toLowerCase();
    if (s === "example") return "EXAMPLE";
    if (s === "gauge") return "NEAR MISS";
    return s.toUpperCase();
  }

  function confidenceBarClass(n) {
    if (n >= 70) return "";
    if (n >= 50) return "mid";
    return "low";
  }

  function evClass(ev) {
    var s = String(ev || "").trim();
    if (s.indexOf("-") === 0) return "ev-neg";
    if (s.indexOf("+") !== -1 || /^\d/.test(s)) return "ev-pos";
    return "";
  }

  function sortBets(list) {
    return list.slice().sort(function (a, b) {
      var ra = Number(a.rank), rb = Number(b.rank);
      if (!isNaN(ra) && !isNaN(rb) && ra !== rb) return ra - rb;
      return (Number(b.confidence) || 0) - (Number(a.confidence) || 0);
    });
  }

  function hasExampleContent(data) {
    if (!data) return false;
    if (String(data.status || "").toLowerCase() === "example") return true;
    return (data.bets || []).some(function (b) { return b.example === true; });
  }

  function sourcesBooksFail(bet) {
    var s = bet.sources || {};
    return typeof s.booksAlign === "boolean" && s.booksAlign === false;
  }


  function fmtOdds(obs, nullLabel) {
    if (obs == null) return nullLabel || "pending";
    if (typeof obs !== "object") {
      var s = String(obs).trim();
      return s || (nullLabel || "pending");
    }
    if (obs.line != null && String(obs.line).trim() !== "") return String(obs.line);
    if (obs.american != null && obs.american !== "" && !isNaN(Number(obs.american))) {
      var a = Number(obs.american);
      return a > 0 ? "+" + a : String(a);
    }
    return nullLabel || "unobserved";
  }

  function clvTagClass(tag) {
    var t = String(tag || "").toLowerCase();
    if (t === "beat") return "clv-tag-beat";
    if (t === "match") return "clv-tag-match";
    if (t === "lose") return "clv-tag-lose";
    if (t === "pending") return "clv-tag-pending";
    if (t === "unobserved") return "clv-tag-unobserved";
    return "clv-tag-muted";
  }

  function truncateText(str, max) {
    var s = String(str == null ? "" : str).trim();
    if (!s) return "";
    if (s.length <= max) return s;
    return s.slice(0, Math.max(0, max - 1)).trim() + "…";
  }

  function renderClvBlock(clv) {
    if (!clv || typeof clv !== "object") return "";
    var tag = String(clv.tag || "pending").toLowerCase();
    var closeFallback = tag === "unobserved" ? "unobserved" : "pending";
    var openStr = fmtOdds(clv.open, "unobserved");
    var pubStr = fmtOdds(clv.atPublish, "unobserved");
    var closeStr = fmtOdds(clv.close, closeFallback);
    var centsHtml = "";
    if (typeof clv.clvCents === "number" && !isNaN(clv.clvCents)) {
      var c = clv.clvCents;
      var centsLabel = (c > 0 ? "+" : "") + String(c) + "¢";
      centsHtml = '<span class="clv-cents">' + escapeHtml(centsLabel) + "</span>";
    }
    return (
      '<div class="clv-block">' +
        '<span class="clv-label">CLV</span>' +
        '<span class="clv-path">' +
          '<span class="clv-leg" title="open">' + escapeHtml(openStr) + "</span>" +
          '<span class="clv-arrow" aria-hidden="true">→</span>' +
          '<span class="clv-leg" title="at publish">' + escapeHtml(pubStr) + "</span>" +
          '<span class="clv-arrow" aria-hidden="true">→</span>' +
          '<span class="clv-leg" title="close">' + escapeHtml(closeStr) + "</span>" +
        "</span>" +
        '<span class="clv-tag ' + clvTagClass(tag) + '">' + escapeHtml(tag) + "</span>" +
        centsHtml +
      "</div>"
    );
  }

  function renderMinEdgeChip(ledger) {
    if (!ledger || typeof ledger !== "object") return "";
    var me = ledger.minEdge;
    if (!me || typeof me !== "object") {
      if (typeof ledger.booksAlign === "boolean") {
        return (
          '<span class="source-chip minedge-chip ' +
          (ledger.booksAlign ? "minedge-pass" : "minedge-fail") + '">' +
          "MinEdge " + (ledger.booksAlign ? "align" : "no model") +
          "</span>"
        );
      }
      return "";
    }
    var path = String(me.path || "").toLowerCase();
    var align = ledger.booksAlign === true;
    var pass = path === "pass" || align;
    var detail = "";
    if (pass && typeof me.edgeVsBePct === "number" && !isNaN(me.edgeVsBePct)) {
      var e = me.edgeVsBePct;
      detail = (e > 0 ? "+" : "") + (Math.round(e * 100) / 100) + "pp";
    } else if (me.missReason) {
      detail = truncateText(me.missReason, 52);
    } else if (path === "fail") {
      detail = "fail";
    } else {
      detail = "unobserved";
    }
    var label = pass ? "MinEdge pass" : "MinEdge miss";
    return (
      '<span class="source-chip minedge-chip ' +
      (pass ? "minedge-pass" : "minedge-fail") +
      '" title="' + escapeHtml(me.missReason || detail) + '">' +
      escapeHtml(label) +
      (detail ? " · " + escapeHtml(detail) : "") +
      "</span>"
    );
  }

  function renderProcessBar(data) {
    var el = $("process-bar");
    if (!el) return;
    // CLV/MinEdge process bar disabled per Atlas 10/13 8:52 PM CT; set true to restore.
    var CLV_BAR_ENABLED = true; // re-enabled per Atlas 10/15 12:53 PM CT
    if (!CLV_BAR_ENABLED) { el.hidden = true; el.innerHTML = ""; return; }
    var perfT = data && data.performance && data.performance.tally;
    if (perfT && perfT.all) {
      var tg = perfT.clvTags || {}; var A = perfT.all;
      var scored = (tg.beat || 0) + (tg.match || 0) + (tg.lose || 0);
      var mep = data.minEdgeProcess;
      el.hidden = false; el.className = "process-bar";
      el.innerHTML = '<div class="process-section process-clv"><span class="process-title">CLV · graded main cards</span>' +
        '<span class="process-stat clv-tag-beat">beat <b>' + (tg.beat || 0) + "</b></span>" +
        '<span class="process-stat">match <b>' + (tg.match || 0) + "</b></span>" +
        '<span class="process-stat clv-tag-lose">lose <b>' + (tg.lose || 0) + "</b></span>" +
        '<span class="process-stat">no close <b>' + (tg.unobserved || 0) + "</b></span>" +
        '<span class="process-stat">beat rate <b>' + (scored ? Math.round(100 * (tg.beat || 0) / scored) + "% (" + (tg.beat || 0) + "/" + scored + ")" : "n/a") + "</b></span>" +
        (A.avgClvPp != null ? '<span class="process-stat">avg <b>' + (A.avgClvPp > 0 ? "+" : "") + A.avgClvPp + "pp</b> (n=" + A.clvN + ")</span>" : "") +
        (A.avgClvPts != null ? '<span class="process-stat">avg <b>' + (A.avgClvPts > 0 ? "+" : "") + A.avgClvPts + " pts</b> (n=" + A.clvPtsN + ")</span>" : "") +
        "</div>" +
        (mep ? '<div class="process-section process-minedge"><span class="process-title">MinEdge (this slate)</span><span class="process-stat minedge-pass">passed <b>' + escapeHtml(mep.passed) + '</b></span><span class="process-stat minedge-fail">failed <b>' + escapeHtml(mep.failed) + "</b></span></div>" : "");
      return;
    }
    var clv = data && data.clvProcess;
    var me = data && data.minEdgeProcess;
    var hasClv = clv && typeof clv === "object";
    var hasMe = me && typeof me === "object";
    if (!hasClv && !hasMe) {
      el.hidden = false;
      el.innerHTML = '<p class="process-empty">no process data</p>';
      el.className = "process-bar is-empty";
      return;
    }
    el.hidden = false;
    el.className = "process-bar";
    var parts = [];
    if (hasClv) {
      parts.push(
        '<div class="process-section process-clv">' +
          '<span class="process-title">CLV</span>' +
          '<span class="process-stat">scored <b>' + escapeHtml(clv.scored) + "</b></span>" +
          '<span class="process-stat clv-tag-beat">beat <b>' + escapeHtml(clv.beat) + "</b></span>" +
          '<span class="process-stat clv-tag-match">match <b>' + escapeHtml(clv.match) + "</b></span>" +
          '<span class="process-stat clv-tag-lose">lose <b>' + escapeHtml(clv.lose) + "</b></span>" +
          '<span class="process-stat clv-tag-pending">pending <b>' + escapeHtml(clv.pending) + "</b></span>" +
          '<span class="process-stat clv-tag-unobserved">unobserved <b>' + escapeHtml(clv.unobserved) + "</b></span>" +
          '<span class="process-stat">beatRate <b>' + escapeHtml(clv.beatRate != null ? clv.beatRate : "n/a") + "</b></span>" +
        "</div>"
      );
    } else {
      parts.push('<div class="process-section process-muted">CLV · no process data</div>');
    }
    if (hasMe) {
      parts.push(
        '<div class="process-section process-minedge">' +
          '<span class="process-title">MinEdge</span>' +
          '<span class="process-stat minedge-pass">passed <b>' + escapeHtml(me.passed) + "</b></span>" +
          '<span class="process-stat minedge-fail">failed <b>' + escapeHtml(me.failed) + "</b></span>" +
          '<span class="process-stat clv-tag-unobserved">unobservedModel <b>' + escapeHtml(me.unobservedModel) + "</b></span>" +
        "</div>"
      );
    } else {
      parts.push('<div class="process-section process-muted">MinEdge · no process data</div>');
    }
    el.innerHTML = parts.join("");
  }


  function sportsList(data) {
    if (data && Array.isArray(data.sports) && data.sports.length) return data.sports;
    return DEFAULT_SPORTS;
  }

  function betsForSport(bets, sportId) {
    var want = normalizeSport(sportId);
    return (bets || []).filter(function (b) {
      var s = b.sport != null ? normalizeSport(b.sport) : normalizeSport((lastPayload && lastPayload.sport) || "MLB");
      // Legacy single-sport payloads without per-bet sport
      if (b.sport == null && lastPayload && String(lastPayload.sport || "").toLowerCase() === "multi") {
        return false;
      }
      return s === want;
    });
  }

  function countBySport(bets, sportId) {
    return betsForSport(bets, sportId).length;
  }

  var SUB_SPORTS = { NBA: true, NHL: true, UFC: true, NFL: true };
  function hasSub(sp) { return !!SUB_SPORTS[String(sp || "").toUpperCase()]; }
  function subTabsFor(data, sp) { var t = data && data.subTabs && data.subTabs[String(sp || "").toUpperCase()]; return Array.isArray(t) && t.length ? t : ["lines", "props"]; }
  function onlySubFor(data, sp) { var t = subTabsFor(data, sp); return t.length === 1 ? t[0] : null; }
  function defaultSubFor(data, sp) { return (data && data.defaultSub && data.defaultSub[String(sp || "").toUpperCase()]) || subTabsFor(data, sp)[0] || "lines"; }

  function parseHash() {
    var h = (location.hash || "").replace(/^#/, "").trim();
    if (!h) return { sport: null, sub: null };
    var raw = decodeURIComponent(h).trim();
    var u = raw.toUpperCase().replace(/_/g, "-");
    if (u === "NBA-PROPS" || u === "NBAPROPS") {
      return { sport: "NBA", sub: "props" };
    }
    if (u === "NBA-LINES" || u === "NBALINES" || u === "NBA-GAMELINES") {
      return { sport: "NBA", sub: "lines" };
    }
    if (u === "NBA") {
      return { sport: "NBA", sub: "lines" };
    }
    if (u === "NHL-PROPS" || u === "NHLPROPS") return { sport: "NHL", sub: "props" };
    if (u === "UFC-PROPS" || u === "UFCPROPS") return { sport: "UFC", sub: "props" };
    if (u === "UFC-FIGHTS" || u === "UFC") return { sport: "UFC", sub: "lines" };
    if (u === "NHL-LINES" || u === "NHL") return { sport: "NHL", sub: "lines" };
    if (u === "NFL-PROPS" || u === "NFLPROPS") return { sport: "NFL", sub: "props" };
    if (u === "NFL-LINES" || u === "NFL") return { sport: "NFL", sub: "lines" };
    return { sport: normalizeSport(raw), sub: null };
  }

  function hashSport() {
    return parseHash().sport;
  }

  function setHash(sportId, sub) {
    if (pageRoute()) return;
    if (/^#\/track-record\b/.test(location.hash || "")) return; // Phase 3: keep #/track-record so the Track Record section can be linked directly
    var token = sportId;
    var nsp = normalizeSport(sportId);
    if (hasSub(nsp)) {
      token = sub === "props" ? nsp + "-PROPS" : nsp;
    }
    var next = "#" + encodeURIComponent(token);
    if (location.hash !== next) {
      try {
        history.replaceState(null, "", next);
      } catch (e) {
        location.hash = token;
      }
    }
  }

  function isPropBet(b) {
    var m = normalizeMarket(b && b.marketType);
    if (m === "prop") return true;
    if (b && (b.subcategory === "playerProp" || b.playerProp === true)) return true;
    return false;
  }

  function isGameLineBet(b) {
    return !isPropBet(b);
  }

  function filterBySub(bets, sportId, sub) {
    var list = betsForSport(bets, sportId);
    if (!hasSub(normalizeSport(sportId)) || !sub) return list;
    if (sub === "props") return list.filter(isPropBet);
    if (sub === "lines") return list.filter(isGameLineBet);
    return list;
  }

  function resolveActiveSport(data) {
    var sports = sportsList(data);
    var ids = sports.map(function (s) { return normalizeSport(s.id); });
    var parsed = parseHash();
    if (parsed.sport && ids.indexOf(parsed.sport) !== -1) {
      activeSub = hasSub(parsed.sport) ? (onlySubFor(lastPayload, parsed.sport) || parsed.sub || "lines") : null;
      return parsed.sport;
    }
    if (activeSport && ids.indexOf(normalizeSport(activeSport)) !== -1) {
      var s = normalizeSport(activeSport);
      if (hasSub(s) && !activeSub) activeSub = "lines";
      if (!hasSub(s)) activeSub = null;
      return s;
    }
    var def = data && data.defaultSport ? normalizeSport(data.defaultSport) : null;
    if (def && ids.indexOf(def) !== -1) {
      activeSub = hasSub(def) ? defaultSubFor(data, def) : null;
      return def;
    }
    var bets = data && data.bets ? data.bets : [];
    for (var i = 0; i < ids.length; i++) {
      if (countBySport(bets, ids[i]) > 0) {
        activeSub = hasSub(ids[i]) ? "lines" : null;
        return ids[i];
      }
    }
    activeSub = null;
    return ids[0] || "MLB";
  }

  function renderSportNav(data) {
    var nav = $("sport-nav");
    if (!nav) return;
    var sports = sportsList(data);
    var bets = data.bets || [];
    // Always render all category tabs (even at count 0) with full labels.
    var html = sports.map(function (s) {
      var id = normalizeSport(s.id);
      var selected = id === activeSport;
      var count = countBySport(bets, id);
      // Prefer human nav labels: Baseball / Football / NCAA Football / Soccer
      var name = escapeHtml(s.nav || s.label || s.short || id);
      return (
        '<button type="button" class="sport-tab" role="tab" data-sport="' + escapeHtml(id) + '"' +
        ' aria-selected="' + (selected ? "true" : "false") + '"' +
        ' aria-controls="board-content"' +
        ' id="tab-' + escapeHtml(id) + '" title="' + name + ' (' + count + ')">' +
        '<span class="tab-name">' + name + "</span>" +
        '<span class="tab-count">' + count + "</span>" +
        "</button>"
      );
    }).join("");
    nav.innerHTML = html;
  }

  function renderSubNav(data) {
    var sub = $("sub-nav");
    if (!sub) return;
    var show = hasSub(activeSport);
    if (!show) {
      sub.hidden = true;
      sub.innerHTML = "";
      return;
    }
    var bets = data.bets || [];
    var allNba = betsForSport(bets, activeSport);
    var linesN = allNba.filter(isGameLineBet).length;
    var propsN = allNba.filter(isPropBet).length;
    if (!activeSub) activeSub = defaultSubFor(data, activeSport);
    var allow = subTabsFor(data, activeSport);
    var chips = [
      { id: "lines", label: activeSport === "UFC" ? "Fights" : "Game lines", count: linesN },
      { id: "props", label: "Player props", count: propsN }
    ].filter(function (c) { return allow.indexOf(c.id) !== -1; });
    sub.hidden = false;
    sub.innerHTML = chips.map(function (c) {
      var selected = activeSub === c.id;
      return (
        '<button type="button" class="sub-chip" role="tab" data-sub="' + c.id + '"' +
        ' aria-selected="' + (selected ? "true" : "false") + '"' +
        ' title="' + escapeHtml(c.label) + ' (' + c.count + ')">' +
        '<span class="sub-name">' + escapeHtml(c.label) + "</span>" +
        '<span class="sub-count">' + c.count + "</span>" +
        "</button>"
      );
    }).join("");
  }

  function renderResultBadge(r) {
    if (!r || !r.status) return "";
    var st = String(r.status);
    var cls = st === "WIN" ? "res-win" : st === "LOSS" ? "res-loss" : st === "PUSH" ? "res-push" : st === "LIVE" ? "res-live" : "res-pending";
    var txt = st === "pending" ? "RESULT PENDING" : st === "ungraded" ? "UNGRADED" : st;
    return '<span class="res-badge ' + cls + '">' + escapeHtml(txt) + "</span>";
  }
  function renderResultLine(r) {
    if (!r || !r.status) return "";
    var bits = [];
    if (r.status === "LIVE") bits.push("LIVE " + (r.score || "") + (r.detail ? " · " + r.detail : ""));
    else if (r.final) bits.push(r.final);
    else if (r.score) bits.push(r.score);
    if (r.how) bits.push(r.how);
    if (r.note) bits.push(r.note);
    if (r.checkedAt) bits.push("checked " + r.checkedAt);
    return '<p class="result-line">' + escapeHtml(bits.join(" · ")) + "</p>";
  }

  // ---- v2 helpers: confidence meter, source ledger drawer, performance strip, live strip, theme ----
  function edgePpOf(obj) {
    var me = ((obj && obj.ledger) || {}).minEdge || {};
    if (typeof me.edgeVsBePct === "number") return me.edgeVsBePct;
    var txt = String((obj && (obj.edge || obj.ev || obj.booksAlignWhy)) || "");
    var m = txt.match(/([+\-\u2212]?\d+(?:\.\d+)?)\s*pp/);
    return m ? parseFloat(m[1].replace("\u2212", "-")) : null;
  }
  function meterScore(yt, x, edgePp, align) {
    var n = (Number(yt) || 0) + (Number(x) || 0);
    var src = Math.min(n / 10, 1) * 55;              // sources: 10+ = full
    var mix = (Number(yt) >= 3 && Number(x) >= 2) ? 10 : 0; // both source classes present
    var edge = edgePp == null ? 0 : Math.max(0, Math.min(edgePp / 10, 1)) * 25;
    var al = align ? 10 : 0;
    return Math.round(src + mix + edge + al);
  }
  function meterHtml(score, caption) {
    var cls = score >= 70 ? "m-high" : score >= 45 ? "m-mid" : "m-low";
    return '<div class="meter ' + cls + '" title="Confidence = sources (55) + YT/X mix (10) + model edge (25) + books align (10)">' +
      '<div class="meter-head"><span>' + escapeHtml(caption || "Confidence") + '</span><span class="meter-val">' + score + '</span></div>' +
      '<div class="meter-track" role="progressbar" aria-valuenow="' + score + '" aria-valuemin="0" aria-valuemax="100"><div class="meter-fill" style="width:' + score + '%"></div></div></div>';
  }
  function listHtml(arr) {
    if (!arr || !arr.length) return '<p class="dr-none">None recorded.</p>';
    return "<ul>" + arr.map(function (t) { return "<li>" + escapeHtml(t) + "</li>"; }).join("") + "</ul>";
  }
  function splitWho(s) { return s ? String(s).split(/;\s*/).filter(Boolean) : []; }
  function consensusList(o) {
    var lg = o.ledger || {};
    var c = lg.consensus || o.consensus || [];
    return Array.isArray(c) ? c : [];
  }
  function consensusCol(o) {
    var c = consensusList(o);
    var items = c.map(function (r) { return typeof r === "string" ? r : (r.site || "") + (r.pick ? ": " + r.pick : "") + (r.author ? " (" + r.author + ")" : ""); });
    return '<div class="dr-col"><h4>Consensus sites (' + c.length + ')</h4>' + listHtml(items) +
      '<p class="dr-muted">Separate class — not counted toward the 5+ combined-source rule.</p></div>';
  }
  function splitsOf(o) { return o.splits || (o.ledger || {}).splits || null; }
  function rlmOf(o) { return o.rlm || (o.ledger || {}).rlm || null; }
  function splitsCol(o) {
    var sp = splitsOf(o), r = rlmOf(o);
    if (!sp && !r) return '<div class="dr-col"><h4>Betting splits</h4><p class="dr-none">Not pulled for this pick.</p></div>';
    var h = '<div class="dr-col"><h4>Betting splits</h4>';
    if (sp) {
      h += '<div class="split-row"><span>Bets</span><div class="split-track"><div class="split-fill" style="width:' + (Number(sp.publicBetsPct) || 0) + '%"></div></div><b>' + escapeHtml(sp.publicBetsPct) + '%</b></div>' +
        '<div class="split-row"><span>Money</span><div class="split-track"><div class="split-fill money" style="width:' + (Number(sp.moneyPct) || 0) + '%"></div></div><b>' + escapeHtml(sp.moneyPct) + "%</b></div>" +
        '<p class="dr-muted">' + escapeHtml((sp.side ? "On " + sp.side + " · " : "") + (sp.source || "source n/a") + (sp.observedAt ? " · " + sp.observedAt : "")) + "</p>";
    }
    if (r) h += '<p class="' + (r.flag ? "rlm-yes" : "dr-muted") + '">' + (r.flag ? "⚑ Reverse line move" : "No reverse line move") + (r.note ? " — " + escapeHtml(r.note) : "") + "</p>";
    return h + "</div>";
  }
  // ---- Source weights (Atlas 10/15): YT 1.0, unique X 1.0, named consensus site 0.75, splits/RLM 0.5 (max 1) ----
  var SOURCE_WEIGHTS = { youtube: 1.0, xSendIt: 1.0, consensus: 0.75, splits: 0.5 };
  var PUBLISH_WEIGHT = 6.0;
  function weightedSources(o) {
    var s = o.sources || {}, sp = splitsOf(o), r = rlmOf(o);
    var yt = +(s.youtube || o.youtube || 0) || 0, x = +(s.xSendIt || o.xSendIt || 0) || 0;
    var c = consensusList(o).filter(function (e) { return e && e.site; }).length;
    var spl = ((sp && sp.publicBetsPct != null && sp.moneyPct != null && (sp.moneyPct - sp.publicBetsPct) >= 10) || (r && r.flag && r.note)) ? 1 : 0;
    var total = yt * SOURCE_WEIGHTS.youtube + x * SOURCE_WEIGHTS.xSendIt + c * SOURCE_WEIGHTS.consensus + spl * SOURCE_WEIGHTS.splits;
    var classes = (yt ? 1 : 0) + (x ? 1 : 0) + (c ? 1 : 0) + (spl ? 1 : 0);
    return { yt: yt, x: x, consensus: c, splits: spl, total: Math.round(total * 100) / 100, classes: classes, publishable: total >= PUBLISH_WEIGHT && classes >= 2 };
  }
  function weightLine(o) {
    var w = weightedSources(o);
    return '<p class="dr-muted"><b>Weighted sources: ' + w.total.toFixed(2) + '</b> = ' + w.yt + ' YT × 1.0 + ' + w.x + ' X × 1.0 + ' + w.consensus + ' consensus × 0.75 + ' + w.splits + ' splits/RLM × 0.5 · ' + w.classes + ' source classes · publish bar 6.0 with ≥2 classes ' + (w.publishable ? '✓' : '✗') + '</p>';
  }
  function extraChips(o) {
    var c = consensusList(o).length, sp = splitsOf(o), r = rlmOf(o), h = "";
    if (c) h += '<span class="source-chip chip-consensus" title="Counted at 0.75 each toward the 6.0 weighted bar">Consensus ' + c + "</span>";
    if (sp && sp.publicBetsPct != null) h += '<span class="source-chip">Bets ' + escapeHtml(sp.publicBetsPct) + "% / $ " + escapeHtml(sp.moneyPct) + "%</span>";
    if (r && r.flag) h += '<span class="source-chip chip-rlm">RLM</span>';
    return h;
  }
  function drawerHtml(o) {
    var lg = o.ledger || {}; var me = lg.minEdge || {};
    var yt = (lg.yt && lg.yt.channels) || splitWho(o.ytWho);
    var xs = (lg.sendIt && lg.sendIt.whoOdds) || splitWho(o.xWho);
    var math = "";
    if (me.breakEvenPct != null) {
      math = "Best " + (me.bestLine || "") + (me.bestSource ? " (" + me.bestSource + ")" : "") + " → break-even " + me.breakEvenPct + "%. " +
        (me.modelWinPct != null ? (me.modelSource || "Model") + " " + me.modelWinPct + "% → " + (me.edgeVsBePct >= 0 ? "+" : "") + me.edgeVsBePct + "pp vs 2.5pp bar. " : "No cited model. ") +
        (me.missReason ? me.missReason : "");
    }
    var why = lg.booksAlignWhy || o.booksAlignWhy || "";
    return '<details class="drawer"><summary>Source ledger</summary><div class="dr-body">' +
      '<div class="dr-col"><h4>YouTube (' + yt.length + ')</h4>' + listHtml(yt) + "</div>" +
      '<div class="dr-col"><h4>Send-it list (' + xs.length + ')</h4>' + listHtml(xs) + "</div>" +
      consensusCol(o) + splitsCol(o) +
      '<div class="dr-col dr-wide"><h4>Weighting</h4>' + weightLine(o) + '</div>' +
      '<div class="dr-col dr-wide"><h4>Books check</h4><p>' + escapeHtml(math || why || "No books math recorded.") + "</p>" +
        (math && why ? '<p class="dr-muted">' + escapeHtml(why) + "</p>" : "") +
        (lg.notes ? '<p class="dr-muted">' + escapeHtml(lg.notes) + "</p>" : "") + "</div>" +
      "</div></details>";
  }
  function fmtRec(t) { return t ? t.record : "0-0-0"; }
  function renderPerformance(data) {
    var el = $("perf-strip"); if (!el) return;
    var p = data && data.performance; var T = p && p.tally;
    if (!T || !PERF_STRIP_ENABLED) { el.hidden = true; return; }
    function cell(label, t, extra) {
      t = t || {};
      var roi = t.roiPct == null ? "—" : (t.roiPct > 0 ? "+" : "") + t.roiPct + "%";
      var hr = t.hitRate == null ? "—" : t.hitRate + "%";
      var cls = t.roiPct == null ? "" : (t.roiPct >= 0 ? "up" : "down");
      return '<div class="perf-cell"><span class="perf-label">' + escapeHtml(label) + '</span><span class="perf-big">' + escapeHtml(fmtRec(t)) + "</span>" +
        '<span class="perf-meta"><span class="' + cls + '">' + roi + " ROI</span> · " + hr + " hit · n=" + (t.n || 0) + (extra || "") + "</span></div>";
    }
    var a = T.all || {};
    var clv = a.clvScored ? " · CLV beat " + a.clvBeat + "/" + a.clvScored : "";
    el.hidden = false;
    el.innerHTML = '<div class="perf-head"><h2>Track record</h2><span class="perf-sub">' + (DEMO ? "EXAMPLE DATA — invented for layout" : "Graded from ESPN finals · flat 1u at published price · since Oct 10, 2026") + '</span></div>' +
      '<div class="perf-grid">' + cell("All main cards", a, clv) + cell("CLEARED", (T.byTier || {}).cleared) + cell("GAUGE", (T.byTier || {}).gauge) +
      cell("Near misses (separate)", T.nearMiss) + "</div>" +
      '<p class="perf-note">' + escapeHtml(p.note || "") + (a.n < 100 ? " Current sample n=" + (a.n || 0) + " main cards." : "") + "</p>";
  }
  function renderMonteCarlo(data) {
    var el = $("mc-strip"); if (!el) return;
    var m = data && data.monteCarlo; var lr = data && data.lastResults;
    if (DEMO || (!m && !lr)) { el.hidden = true; el.innerHTML = ""; return; }
    var h = "";
    if (lr && lr.items && lr.items.length) {
      h += '<div class="perf-head"><h2>' + escapeHtml(lr.title || "Last night\u2019s results") + '</h2><span class="perf-sub">' + escapeHtml(lr.sub || "") + "</span></div>" +
        '<div class="perf-grid">' + lr.items.map(function (r) {
          var u = r.units; var cls = u == null ? "" : (u >= 0 ? "up" : "down");
          return '<div class="perf-cell"><span class="perf-label">' + escapeHtml(r.label || "") + '</span><span class="perf-big">' + escapeHtml(String(r.result || "").toUpperCase()) + ' <span class="' + cls + '">' + (u == null ? "" : (u > 0 ? "+" : "") + escapeHtml(String(u)) + "u") + "</span></span>" +
            '<span class="perf-meta">' + escapeHtml(r.meta || "") + "</span></div>";
        }).join("") + "</div>" + (lr.note ? '<p class="perf-note">' + escapeHtml(lr.note) + "</p>" : "");
    }
    if (m) {
      var cell = function (c) { return '<div class="perf-cell"><span class="perf-label">' + escapeHtml(c.label) + '</span><span class="perf-big">' + escapeHtml(c.value) + '</span><span class="perf-meta">' + escapeHtml(c.meta || "") + "</span></div>"; };
      h += '<div class="perf-head mc-head"><h2>' + escapeHtml(m.title || "Monte Carlo backtest") + '</h2><span class="perf-sub">' + escapeHtml(m.sub || "") + "</span></div>";
      (m.blocks || []).forEach(function (b) {
        h += '<h3 class="mc-block-title">' + escapeHtml(b.title || "") + "</h3>" + '<div class="perf-grid mc-grid">' + (b.cells || []).map(cell).join("") + "</div>" +
          (b.note ? '<p class="perf-note">' + escapeHtml(b.note) + "</p>" : "");
      });
      if (m.note) h += '<p class="perf-note">' + escapeHtml(m.note) + "</p>";
    }
    el.hidden = false; el.innerHTML = h;
  }
  function renderLive(sportId, data) {
    var el = $("live-slot"); if (!el) return;
    var lg = (data && data.liveGames) || {};
    var rows = Object.keys(lg).map(function (k) { return lg[k]; }).filter(function (g) { return normalizeSport(g.sport) === normalizeSport(sportId); });
    if (!rows.length) { el.innerHTML = ""; return; }
    el.innerHTML = '<section class="live-strip" aria-label="Live games"><h3 class="live-head"><span class="live-dot"></span>Live — info only, not counted</h3>' +
      rows.map(function (g) {
        return '<div class="live-item"><div class="live-game">' + escapeHtml(g.game || "") + (g.state ? ' <span class="live-state">' + escapeHtml(g.state) + "</span>" : "") + "</div>" +
          (g.lean ? '<p class="live-lean">' + escapeHtml(g.lean) + "</p>" : "") +
          (g.liveOdds ? '<p class="live-meta">' + escapeHtml(g.liveOdds) + "</p>" : "") +
          (g.winProb ? '<p class="live-meta">' + escapeHtml(g.winProb) + "</p>" : "") +
          (g.picks && g.picks.length ? '<p class="live-meta">Pregame rows moved here: ' + escapeHtml(g.picks.join("; ")) + "</p>" : "") +
          (g.sources ? '<p class="live-meta">Sources: ' + escapeHtml(g.sources) + "</p>" : "") + "</div>";
      }).join("") + "</section>";
  }
  // ---- Phase 3: hash pages (#/methodology, #/performance, #/disclaimer) + demo mode (?demo=1) ----
  // Demo mode + performance strip disabled per Atlas 10/13 8:23 PM CT; set true to restore.
  var DEMO_ENABLED = false, PERF_STRIP_ENABLED = true; // re-enabled per Atlas 10/15 12:53 PM CT
  var DEMO = DEMO_ENABLED && /(?:^|[?&])demo=1(?:&|$)/.test(location.search);
  // Private pages (Performance, Disclaimer) disabled per Atlas 10/13 8:16 PM CT; set true to restore.
  var PRIVATE_PAGES_ENABLED = false; // Disclaimer stays private
  var PERFORMANCE_PAGE_ENABLED = true; // public Performance approved by Atlas 10/15 12:53 PM CT
  function pageRoute() {
    var m = (location.hash || "").match(/^#\/(methodology|performance|disclaimer|props|parlays)/);
    if (!m) return null;
    if (m[1] === "parlays") return "parlays";
    if (m[1] === "props") return propsEnabled(lastPayload) ? "props" : null;
    if (m[1] === "performance" && PERFORMANCE_PAGE_ENABLED) return m[1];
    if (m[1] !== "methodology" && !PRIVATE_PAGES_ENABLED) return null;
    return m[1];
  }
  function hidePrivateLinks() {
    if (PRIVATE_PAGES_ENABLED) return;
    document.querySelectorAll((PERFORMANCE_PAGE_ENABLED ? '' : 'a[href="#/performance"],') + 'a[href="#/disclaimer"]' + (DEMO_ENABLED ? "" : ',a[href="?demo=1"]')).forEach(function (a) {
      var p = a.previousSibling, n = a.nextSibling;
      if (n && n.nodeType === 3 && /^\s*·\s*$/.test(n.nodeValue)) n.remove();
      else if (p && p.nodeType === 3 && /^\s*·\s*$/.test(p.nodeValue)) p.remove();
      a.remove();
    });
  }
  function pct(v) { return v == null ? "—" : v + "%"; }
  function signed(v, suf) { return v == null ? "—" : (v > 0 ? "+" : "") + v + (suf || ""); }
  function perfRow(label, t) {
    t = t || {};
    return "<tr><th>" + escapeHtml(label) + "</th><td>" + escapeHtml(t.record || "0-0-0") + "</td><td>" + (t.n || 0) + "</td><td>" + pct(t.hitRate) +
      '</td><td class="' + (t.units >= 0 ? "up" : "down") + '">' + signed(t.units, "u") + "</td><td>" + signed(t.roiPct, "%") + "</td><td>" +
      (t.clvScored ? (t.clvBeat || 0) + "/" + t.clvScored : "—") + "</td></tr>";
  }
  function sixTime(v) { if (!v) return "Not observed"; var d = new Date(v); return isNaN(d) ? "Not observed" : d.toLocaleString("en-US", {timeZone:"America/Chicago", dateStyle:"medium", timeStyle:"short"}) + " CT"; }
  function sixNum(v, suffix, digits) { return typeof v !== "number" || !isFinite(v) ? "n/a" : (v > 0 ? "+" : "") + v.toFixed(digits == null ? 1 : digits) + (suffix || ""); }
  function sixSafeUrl(url) { return typeof url === "string" && /^https:\/\/www\.espn\.com\//.test(url) ? url : ""; }
  function sixLink(e) { var s = e && e.settlement, u = sixSafeUrl(s && s.url); return u ? '<a href="'+escapeHtml(u)+'" target="_blank" rel="noopener noreferrer">ESPN final ↗</a>' : "No cited final"; }
  function sixEmptyStats() { return {record:"0-0-0",n:0,units:0,hitRatePct:null,roiPct:null,clv:{scored:0,beat:0,match:0,lose:0,pending:0,unobserved:0,avgPp:null}}; }
  function sixLaneRow(label, t, tag) {
    t = t || sixEmptyStats(); var c=t.clv||sixEmptyStats().clv;
    return '<tr><th>'+escapeHtml(label)+(tag?'<span class="i6-tag">'+escapeHtml(tag)+'</span>':'')+'</th><td>'+escapeHtml(t.record)+'</td><td>'+Number(t.n||0)+'</td><td>'+sixNum(t.hitRatePct,"%")+'</td><td>'+sixNum(t.units,"u",2)+'</td><td>'+sixNum(t.roiPct,"%")+'</td><td>'+(c.scored?c.beat+" / "+c.scored:"Not observed")+'</td><td>'+sixNum(c.avgPp,"pp",2)+'</td></tr>';
  }
  function sixSettlement(r) {
    var e=r.entry||{},s=e.settlement||{},status=r.result;
    if(status in {win:1,loss:1,push:1,void:1}) {
      return '<details class="i6-settle"><summary><span class="res-badge res-'+escapeHtml(status)+'">FINAL · '+escapeHtml(status.toUpperCase())+'</span></summary><p>'+escapeHtml(e.grade_note||'ESPN final')+' · '+sixLink(e)+'</p><p><b>Reported final:</b> '+escapeHtml(s.final_score||'Not observed')+' <b>Stat:</b> '+escapeHtml(s.stat_value==null?'see cited settlement':s.stat_value)+'</p><small>Units are flat 1u at the recorded published price, not money wagered.</small></details>';
    }
    return '<span class="i6-unobserved">NOT SETTLED / NO-ACTION</span><br><small>'+escapeHtml(e.grade_note||'No cited settlement')+'</small>'+(e.settlement&&e.settlement.event_id?'<br>'+sixLink(e):'');
  }
  function sixLegacyRow(e) {
    var d=e.date?new Date(e.date+'T12:00:00-06:00').toLocaleDateString("en-US",{timeZone:"America/Chicago",month:"short",day:"numeric",year:"numeric"}):'Date not observed';
    var c=e.clv;
    return '<tr><td>'+escapeHtml(d)+'</td><td>'+escapeHtml(e.sport||'n/a')+'</td><td>'+escapeHtml(String(e.lane_at_publish||'near miss').toUpperCase())+'</td><td>'+escapeHtml(e.pick||'Unavailable')+'</td><td>'+(e.published_american==null?'Not priced':(e.published_american>0?'+':'')+e.published_american)+'</td><td>'+sixSettlement({entry:e,result:e.result})+'</td><td>'+(e.units==null?'n/a':sixNum(e.units,'u',3))+'</td><td>'+(c?escapeHtml(c.clv_tag)+(c.clv_pp!=null?' '+sixNum(c.clv_pp,'pp',2):'')+'<br><small>'+escapeHtml((c.closing_price&&c.closing_price.basis||c.clv_tag).replace(/_/g,' '))+'</small>':'Not observed')+'</td></tr>';
  }
  function sixFilters(kind) {
    return '<div class="i6-filters'+(kind?'':' i6-filter-single')+'" role="group" aria-label="Settlement filters"><label>Population<select id="i6-population"><option value="published">Published picks</option><option value="near">Near misses — separate research</option></select></label><label>Sport<select id="i6-sport"><option value="">All sports</option></select></label><label>Lane<select id="i6-lane"><option value="">All recorded lanes</option></select></label><label class="i6-search">Find pick<input id="i6-find" type="search" placeholder="Player or team"></label></div>';
  }
  function pagePerformance(data) {
    if(!data.performance_feed) return '<h1>Performance</h1><p>Live ledger unavailable · n/a</p>';
    if(data.qiPerfInit===data.performance_feed.generated_at) return data.qiPerfHtml;
    var f=data.performance_feed;
    if(!f||!f.summary) return '<p class="page-kicker">Track record</p><h1>Performance.</h1><div class="callout warn"><b>Live ledger unavailable.</b> No headline or CLV totals inferred.</div>';
    var u=f.summary,l=f.publication_policy||{},sc=f.source_scorecard||{};
    var previousState=data.qiPerfState||{};data.qiPerfState={population:previousState.population||'published',sport:previousState.sport||'',lane:previousState.lane||'',find:previousState.find||'',page:previousState.page||0};data.qiPerfInit=data.performance_feed.generated_at;
    var head='<tr><th>Lane</th><th>W-L-P</th><th>n</th><th>Hit</th><th>Units</th><th>ROI</th><th>CLV beat / scored</th><th>Avg CLV pp</th></tr>';
    var main=f.entries.filter(function(e){return e['class']==='main'&&['win','loss','push','void'].includes(e.result)});
    var fresh=f.refresh_status==='success'?'Refresh completed':'Refresh degraded — retaining last cited ledger';
    var diagnostics=(f.current_research||[]),curSport=diagnostics.map(function(r){return r.sport}).filter(function(v,i,a){return a.indexOf(v)===i}).sort();
    var sportA=f.entries.map(function(e){return e.sport}).filter(Boolean).filter(function(v,i,a){return a.indexOf(v)===i}).sort();
    var near=f.summary.near_miss_separate||sixEmptyStats();
    var scoreFind=data.qiScoreFind||'';
    var html='<p class="page-kicker">Live ledger · Performance + closing-line value</p><h1>Performance.</h1><p class="page-lede">Published-pick record from the cited ledger—not from every research candidate. Results update on refresh when a final citation is observed; missing remains <b>n/a / Not observed</b>.</p>'+
      '<section class="i6-status" aria-live="polite"><div><span class="i6-live-dot"></span><b>Auto LIVE → FINAL on refresh</b><p>Page checks every 60s · final must carry an ESPN schedule/box-score citation.</p></div><dl><dt>Ledger refreshed</dt><dd>'+escapeHtml(sixTime(f.generated_at))+'</dd><dt>Tool refresh</dt><dd>'+escapeHtml(fresh)+'</dd><dt>Ledger coverage</dt><dd>'+escapeHtml((u.coverage_start||'Not observed')+' → '+(u.coverage_end||'Not observed'))+'</dd></dl></section>'+
      '<div class="callout warn"><b>Coverage ≠ every game.</b> '+escapeHtml(l.coverage_note||'')+' <b>Historical published-card coverage is limited, not today’s research.</b> '+escapeHtml(f.refresh_note||'')+'</div>'+
      '<section class="i6-section"><div class="i6-section-head"><div><p class="page-kicker">Headline record</p><h2>Published picks only</h2></div><span class="i6-tag">Flat 1u · historical ledger</span></div><p>Includes settled <code>bets</code> main-card ledger records. Near misses, excluded/split rows, and current Highest likelihood props are <b>not in these totals</b>.</p><div class="table-wrap i6-table"><table class="ptable small">'+head+
      sixLaneRow('All published picks',u.all)+sixLaneRow('CLEARED',(u.by_lane||{}).cleared,'historical lane-at-publish')+sixLaneRow('GAUGE',(u.by_lane||{}).gauge,'historical lane-at-publish')+
      '</table></div><p class="i6-footnote">Columns share the ledger lane-at-publish. GAUGE is retained as a historical label, not promoted to a fourth current lane. Published picks: '+main.length+'; priced unit sample: '+Number((u.all||{}).pricedN||0)+'. n includes pushes/voids; hit excludes pushes/voids. CLV only appears when observed.</p></section>'+
      '<section class="i6-section i6-research"><h2>Near misses — separate research, not headline.</h2><p>These records belong to candidates rather than published picks. Their record is displayed only for completeness and cannot be added to the headline.</p><div class="table-wrap i6-table"><table class="ptable small">'+head+sixLaneRow('Near misses, all legacy research classes',near)+'</table></div></section>'+
      '<section class="i6-section i6-research"><div class="i6-section-head"><div><h2>Current NBA/NFL research status</h2><p>Not the official published-card record · no actual published origin for these current research rows.</p></div><span class="i6-tag">Live game status</span></div>'+
        '<p>Player props can become FINAL only with a matched final schedule <i>and</i> box-score stat. “Ungraded” is an honest state—not a win, loss, push or zero. ESPN does not provide a prop close; current prop CLV is <b>Not observed</b>.</p>'+
        '<label class="i6-toggle"><input type="checkbox" id="i6-current"> Show current research diagnostics ('+diagnostics.length+' rows)</label><div id="i6-current-panel" hidden><label>Sport <select id="i6-current-sport"><option value="">All current sports</option>'+curSport.map(function(s){return '<option '+(data.qiCurrentSport===s?'selected':'')+'>'+escapeHtml(s)+'</option>'}).join('')+'</select></label><div class="table-wrap i6-table"><table class="ptable small"><thead><tr><th>Game / pick</th><th>Lane</th><th>Game event</th><th>Settlement</th><th>Published price</th><th>CLV</th></tr></thead><tbody id="i6-current-body"></tbody></table></div></div></section>'+
      '<section class="i6-section"><h2>Ledger & cited settlement</h2><p>Filter ten historical samples at a time, or search the entire public ledger. Click FINAL details for its ESPN citation.</p>'+sixFilters('legacy')+
        '<div class="table-wrap i6-table"><table class="ptable small"><thead><tr><th>Date</th><th>Sport</th><th>Lane at publish</th><th>Pick</th><th>Published price</th><th>Settlement</th><th>Units</th><th>CLV</th></tr></thead><tbody id="i6-ledger-body"></tbody></table></div><div class="i6-pagination"><button type="button" id="i6-prev" class="i6-button" aria-label="Previous settlements">← Previous</button><span id="i6-count"></span><button type="button" id="i6-next" class="i6-button" aria-label="Next settlements">Next →</button></div></section>'+
      '<section class="i6-section" id="i6-scorecard"><div class="i6-section-head"><div><p class="page-kicker">Source scorecard</p><h2>Historical source performance</h2></div><span class="i6-tag">'+(sc.loaded?'HISTORICAL ONLY':'Not observed')+'</span></div><p>'+escapeHtml(sc.window||sc.note||'')+' · generated '+escapeHtml(sixTime(sc.asOf))+'. '+escapeHtml(sc.note||'')+'</p><div class="callout warn"><b>Small sample ≠ predictive.</b> '+escapeHtml(sc.shrinkage||'')+' '+escapeHtml(sc.autoCutRule||'')+'</div><details class="i6-score-details"><summary>Show complete historical source roster ('+(sc.sources||[]).length+' priced / '+Number(sc.unpriced||0)+' incomplete'+'</summary><label class="i6-search">Filter source<input id="i6-score-find" type="search" placeholder="Channel or handle" value="'+escapeHtml(scoreFind)+'"></label><div id="i6-score-grid" class="i6-score-grid"></div></details></section>'+
      '<section class="i6-section"><details><summary>Method, unit and CLV definitions</summary><p>'+escapeHtml(l.settlement_rule||'')+' '+escapeHtml(l.clv_rule||'')+' Units win at the actual published American price, risk 1u; loss −1u, push/void 0u. CLV percentage points use the legacy line comparison; same-line displayed percentage uses published/closing decimal, within 0.005 price tolerance for beat/match/lose.</p><p>No bets were placed. Historical results and source samples are not betting advice or proof of future performance.</p></details></section>';
    data.qiPerfHtml=html;
    // Item 6 listeners are mounted below on current controls: each gets current payload.
    setTimeout(function(){sixLedgerRender(data);sixCurrentRender(data,data.qiCurrentSport||'');sixScoreRender(data,data.qiScoreFind||'');var ct=document.getElementById('i6-current');if(ct)ct.addEventListener('change',function(){document.getElementById('i6-current-panel').hidden=!ct.checked;});var c=document.getElementById('i6-current-sport');if(c)c.addEventListener('change',function(){sixCurrentRender(lastPayload,c.value);});var sf=document.getElementById('i6-score-find');if(sf)sf.addEventListener('input',function(){lastPayload.qiScoreFind=sf.value;sixScoreRender(lastPayload,sf.value);});var find=document.getElementById('i6-find');if(find)find.addEventListener('input',function(){lastPayload.qiPerfState.find=find.value;lastPayload.qiPerfState.page=0;sixLedgerRender(lastPayload);});['i6-population','i6-sport','i6-lane'].forEach(function(id){var el=document.getElementById(id);if(el)el.addEventListener('change',function(){lastPayload.qiPerfState[id.substring(3).toLowerCase()]=el.value;lastPayload.qiPerfState.page=0;sixLedgerRender(lastPayload);});});['i6-prev','i6-next'].forEach(function(id){var el=document.getElementById(id);if(el)el.addEventListener('click',function(){lastPayload.qiPerfState.page=Math.max(0,(lastPayload.qiPerfState.page||0)+(id==='i6-next'?1:-1));sixLedgerRender(lastPayload);});});},0);return html;
  }
  function sixCurrentRender(data,sport) {
    
    data.qiCurrentSport=sport||'';
    var host=document.getElementById('i6-current-body');if(!host)return;var rows=(data.performance_feed.current_research||[]).filter(function(e){return !sport||e.sport===sport});
    host.innerHTML=rows.map(function(e){return '<tr><td>'+escapeHtml((e.game||'')+' · '+(e.selection||''))+'</td><td>'+escapeHtml(String(e.lane||'').replace('_',' '))+'</td><td><span class="i6-event-'+escapeHtml(e.status)+'">'+escapeHtml(e.status.toUpperCase())+'</span><br><small>'+escapeHtml(e.event_note||'')+'</small></td><td>'+sixSettlement({entry:{result:e.result,grade_note:e.gradeReason,settlement:e.settlement,units:e.units},result:e.result})+'</td><td>'+(e.priced?(e.published_american>0?'+':'')+e.published_american:'No action · unpriced')+'</td><td>Not observed</td></tr>'}).join('');
  }
  function sixLedgerRender(data) {
    var f=data.performance_feed,st=data.qiPerfState||{},host=document.getElementById('i6-ledger-body');if(!host)return;
    var sport=document.getElementById('i6-sport'),lane=document.getElementById('i6-lane'),kv={cleared:'CLEARED',gauge:'GAUGE','near miss':'Near miss','props near miss':'Props near miss'};
    var rows=f.entries.filter(function(e){return st.population==='near'?e['class']!=='main':e['class']==='main'}).filter(function(e){return (!st.sport||e.sport===st.sport)&&(!st.lane||String(e.lane_at_publish||'').toLowerCase()===st.lane)&&(!st.find||String(e.pick+' '+e.game).toLowerCase().includes(st.find.toLowerCase()))});
    rows.sort(function(a,b){return String(b.date)+String(b.key) > String(a.date)+String(a.key)?1:-1});
    var sports=rows.map(function(e){return e.sport}).filter(function(v,i,a){return a.indexOf(v)===i}).sort(),lanes=rows.map(function(e){return String(e.lane_at_publish||'').toLowerCase()}).filter(function(v,i,a){return a.indexOf(v)===i}).sort();
    sport.innerHTML='<option value="">All sports</option>'+sports.map(function(s){return '<option value="'+escapeHtml(s)+'" '+(st.sport===s?'selected':'')+'>'+escapeHtml(s)+'</option>'}).join('');
    lane.innerHTML='<option value="">All recorded lanes</option>'+lanes.map(function(l){return '<option value="'+escapeHtml(l)+'" '+(st.lane===l?'selected':'')+'>'+escapeHtml(kv[l]||l)+'</option>'}).join('');
    var pages=Math.max(1,Math.ceil(rows.length/10));st.page=Math.min(st.page||0,pages-1);
    host.innerHTML=rows.slice(st.page*10,st.page*10+10).map(sixLegacyRow).join('')||'<tr><td colspan="8">No entries match · no totals inferred.</td></tr>';
    document.getElementById('i6-count').textContent=(rows.length?(st.page*10+1)+'–'+Math.min((st.page+1)*10,rows.length):'0')+' of '+rows.length;
    document.getElementById('i6-prev').disabled=st.page===0;document.getElementById('i6-next').disabled=st.page>=pages-1;
  }
  function sixScoreRender(data,find) {
    var host=document.getElementById('i6-score-grid');if(!host)return;var sc=data.performance_feed.source_scorecard||{};
    host.innerHTML=(sc.sources||[]).concat(sc.unpriced_sources||[]).filter(function(e){return !find||(e.name||'').toLowerCase().includes(find.toLowerCase())}).map(function(e){return '<article><span class="i6-tag">'+escapeHtml((e.platform||'unknown').toUpperCase())+'</span><h3>'+escapeHtml(e.name)+'</h3>'+(e.incomplete?'<p class="callout warn"><b>Incomplete · unpriced observations: '+(e.unpricedN||e.picks||0)+'.</b> Units, ROI, shrinkage and CLV are n/a; no results inferred.</p>':'')+'<dl><dt>Record · sample</dt><dd>'+escapeHtml(e.record||'n/a')+' · n='+e.picks+'</dd><dt>Units / ROI</dt><dd>'+sixNum(e.units,'u',2)+' / '+sixNum(e.roiPct,'%')+'</dd><dt>Shrunk ROI</dt><dd>'+sixNum(e.shrunkRoiPct,'%',2)+(e.nSmall?' · n<50':'')+'</dd><dt>CLV observations</dt><dd>'+(e.clvN||0)+' · '+sixNum(e.avgClvPp,'pp',2)+'</dd></dl>'+(e.autoCut?'<p><b>Cut proposal:</b> '+escapeHtml(e.autoCut)+'</p>':'')+'</article>'}).join('');
  }

  function pageMethodology() {
    return '<p class="page-kicker">How it works</p><h1>Methodology.</h1><p class="page-lede">A normalized research view. Older payloads still render through the legacy reader without changing their source, price or gate outcomes.</p>'+
      '<h2>Three display lanes</h2><ul><li><b>CLEARED:</b> verified independent YouTube ≥3, unique X ≥2, combined sources ≥5, booksAlign, all applicable gates pass, valid sharp fair, and EV &gt; 0. The 25-transcript YouTube funnel applies per sport.</li><li><b>Highest likelihood:</b> ordered parlay research when requested, for sourced rows with sharp fair and an observed price; hit % first, EV as tiebreaker. Not a publish approval.</li><li><b>Near miss:</b> all other sourced in-scope research, including source gaps, nonpositive EV, split markets, R16, no sharp fair or no price. Four-lane/excluded diagnostics are not included in tab totals.</li></ul>'+
      '<p><b>Publish rule remains 5+ combined sources and the required price edge; CLEARED maintains the additional 3 YouTube + 2 X + booksAlign requirement.</b> Filters and sorting never delimit or promote a pick.</p>'+
      '<h2>Fair prices and availability</h2><p>Prefer Pinnacle no-vig, then an exchange, then a validated three-book de-vig consensus. A rough estimate cannot enter Highest likelihood and is labeled indicative-only. Unknown quote times and opening lines stay unknown; the UI does not infer them.</p>'+
      '<h2>Live and historical records</h2><p>Started rows retain their pre-publication lane. Live/final status does not rewrite why a row failed. Earlier performance labels, including GAUGE, are historical ledger fields and not a fourth active lane.</p>'+
      '<h2>Research only</h2><p>No sportsbook links, betting instructions or bets placed. Details on fair de-vig, sources and blocked gates are shown per row. Model skepticism and independent source verification stay unchanged.</p>';
  }

  function pageDisclaimer() {
    return '<p class="page-kicker">Please read</p><h1>Disclaimer.</h1>' +
      '<div class="callout warn"><b>21+ only.</b> Gambling problem? Call <a href="tel:18004262537">1-800-GAMBLER</a> (1-800-426-2537) or visit <a href="https://www.ncpgambling.org" rel="noopener">ncpgambling.org</a>.</div>' +
      "<ul><li>Bearish Bulls Picks is a <b>research and education</b> tool. It is not betting, financial or investment advice.</li>" +
      "<li>We <b>do not place bets</b>, take wagers, or handle money, and we are not a sportsbook or a paid pick service.</li>" +
      "<li>Odds, lines, injuries and model outputs change and can be wrong or stale. Always confirm prices with a licensed sportsbook.</li>" +
      "<li>Past results do not predict future results. The track record is small and is shown with its sample size.</li>" +
      "<li>Sports betting is legal only in some jurisdictions. You are responsible for following the laws where you live.</li>" +
      "<li>Third-party names (YouTube channels, X accounts, models, sites) are cited for attribution only and do not endorse this site.</li></ul>" +
      '<p>Set limits, never chase losses, and take breaks. Self-exclusion programs are available in every legal state.</p>';
  }
  // ---- Player Props page (#/props) — staged Oct 20 2026; enabled only when data.playerProps.enabled === true ----
  function propsEnabled(data) { return !!(data && data.playerProps && data.playerProps.enabled === true); }
  function propCard(c) {
    var started = c.gameState === "live" || (c.startCT && new Date(c.startCT) <= new Date());
    var tierCls = String(c.tier || "").toLowerCase();
    var rules = (c.rules || []).map(function (r) {
      return '<li class="pp-rule pp-' + escapeHtml(r.result) + '"><b>' + escapeHtml(r.result === "pass" ? "✓" : r.result === "fail" ? "✗" : "–") + "</b> " + escapeHtml(r.rule) + (r.reason ? ' <span class="muted">' + escapeHtml(r.reason) + "</span>" : "") + "</li>";
    }).join("");
    var yt = (c.ytWho || []).map(escapeHtml).join(", ") || "—";
    var xl = (c.xList || []).map(function (u) { return "@" + escapeHtml(u); }).join(", ");
    var xo = (c.xOutside || []).map(function (u) { return "@" + escapeHtml(u); }).join(", ");
    return '<li class="pp-card pp-tier-' + tierCls + '">' +
      '<div class="pp-head"><span class="pp-rank">#' + escapeHtml(c.rank) + '</span><span class="pp-tier tier-' + tierCls + '">' + escapeHtml(c.tier) + "</span>" +
      (started ? '<span class="pp-live">LIVE</span>' : "") + '<span class="pp-time">' + escapeHtml(c.timeCT || "") + "</span></div>" +
      '<div class="pp-player">' + escapeHtml(c.player) + "</div>" +
      (c.edgeLabel ? '<div class="pp-edge"><span class="tier-tag ' + (c.edgeStatus === "edge" ? "etier-edge" : (c.edgeStatus === "close" ? "etier-close" : "")) + '">' + escapeHtml(String(c.edgeLabel).toUpperCase()) + "</span> <span class=\"muted\">" + escapeHtml(String(c.combined != null ? c.combined : "")) + " combined sources \u00b7 under the 5+ floor</span></div>" : "") +
      '<div class="pp-prop">' + escapeHtml(c.prop) + "</div>" +
      '<div class="pp-price"><b>' + escapeHtml(c.odds || "—") + "</b> " + escapeHtml(c.book || "") + ' <span class="muted">· ' + escapeHtml(c.fairLabel || "fair") + " " + escapeHtml(c.fair || "n/a") + (c.evPct != null ? " · EV " + (c.evPct > 0 ? "+" : "") + escapeHtml(c.evPct) + "%" : "") + "</span></div>" +
      '<div class="pp-game muted">' + escapeHtml(c.game) + "</div>" +
      '<div class="pp-src"><span>YouTube ' + escapeHtml(c.yt) + ":</span> " + yt + "</div>" +
      '<div class="pp-src"><span>X send-it list ' + escapeHtml((c.xList || []).length) + ":</span> " + (xl || "—") + "</div>" +
      '<div class="pp-src"><span>X outside list ' + escapeHtml((c.xOutside || []).length) + ":</span> " + (xo || "—") + "</div>" +
      '<details class="pp-rules"><summary>Rules: ' + escapeHtml(c.passCount) + " passed · " + escapeHtml(c.failCount) + " failed</summary><ul>" + rules + "</ul></details>" +
      "</li>";
  }
  function pageProps(data) {
    var P = (data && data.playerProps) || {};
    var order = P.order || ["NBA", "NHL", "Soccer"];
    var groups = P.groups || {};
    var body = order.map(function (sp) {
      var list = groups[sp] || [];
      var label = { NBA: "NBA player props", MLB: "MLB (World Series) player props", CFB: "College football player props", Soccer: "Soccer player props" }[sp] || sp;
      return '<section class="pp-group" id="pp-' + escapeHtml(sp) + '"><h2>' + escapeHtml(label) + ' <span class="tab-count">' + list.length + "</span></h2>" +
        (list.length ? '<ol class="pp-list">' + list.map(propCard).join("") + "</ol>" : '<p class="muted">' + escapeHtml((P.emptyText || {})[sp] || "No " + sp + " props reached the board today.") + "</p>") + "</section>";
    }).join("");
    return "<p class='page-kicker'>" + escapeHtml(siteName(data)) + "</p><h1>Player Props.</h1><p class='muted'>" + escapeHtml(P.note || "Research only. Ranked by engine tier, then combined sources. Start times CT.") + "</p>" +
      "<p class='muted'>Updated " + escapeHtml(P.updatedAtLabel || "") + "</p>" + renderAttd(null, data) + renderOvers("NBA", data) + renderOvers("NFL", data) + body;
  }
  var SITE_NAME = "Bearish Bulls Picks";
  function siteName(data) { return (data && data.siteName) || SITE_NAME; }
  function applySiteName(data, r) {
    var n = siteName(data);
    var names = { props: "Player Props", performance: "Performance", methodology: "Methodology", disclaimer: "Disclaimer" };
    document.title = r && names[r] ? names[r] + " · " + n : n;
    var wm = document.querySelector(".wordmark");
    if (wm && wm.lastChild && wm.lastChild.nodeType === 3 && wm.lastChild.nodeValue !== n) { wm.lastChild.nodeValue = n; wm.setAttribute("aria-label", n + " home"); }
  }
  // SCHEMA v3.0.0 normalized board — UI consumes Screener outcomes; no gate recomputation.
  var N3_LANES = [
    {id:"cleared", label:"CLEARED"},
    {id:"likely", label:"Highest likelihood"},
    {id:"near_miss", label:"Near miss"}
  ];
  var n3State = {sport:null,game:"",market:"",lane:"",minSources:0,evPositive:false,sharp:false,time:"",hideLive:false,sort:"hit",direction:"desc",view:"table"};
  var n3Bound = false;

  function n3Rows(data) {
    var out=[];
    if (Array.isArray(data.normalized_rows)) out = data.normalized_rows;
    else if (Array.isArray(data.normalizedRows)) out = data.normalizedRows;
    else if (String(data.schema_version||"").split(".")[0]==="3" && Array.isArray(data.rows)) out=data.rows;
    else if (Array.isArray(data.normalized_passes)) {
      data.normalized_passes.forEach(function(p){ if(p&&Array.isArray(p.rows)) out=out.concat(p.rows); });
    }
    // Public serialization never carries private evidence/provenance/ref paths.
    return out.map(function(r){ return r; });
  }
  function n3Visible(data) { return n3Rows(data).filter(function(r){ return r.lane!=="excluded"; }); }
  function n3Lane(id) { return N3_LANES.filter(function(l){return l.id===id;})[0] || N3_LANES[2]; }
  function n3Time(r) {
    if (!r.start_time) return "Start unavailable";
    return new Date(r.start_time).toLocaleString("en-US",{timeZone:"America/Chicago",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+" CT";
  }
  function n3Market(m) { return String(m||"").replace(/_/g," ").replace(/\b\w/g,function(c){return c.toUpperCase();}); }
  function n3Num(v) { return v==null || Number.isNaN(Number(v)) ? null : Number(v); }
  function n3Pct(v) { var n=n3Num(v); return n==null ? "—" : n.toFixed(1)+"%"; }
  function n3Ev(v) { var n=n3Num(v); return n==null ? "—" : (n>0?"+":"")+n.toFixed(2)+"%"; }
  function n3Fair(r) { return r.price && r.price.fair_source && r.price.fair_source!=="none"; }
  function n3Blockers(r) {
    return (r.blockers||[]).map(function(b){return '<span class="n3-blocker" title="'+escapeHtml(b.gate||"")+(b.rule_id?" · "+escapeHtml(b.rule_id):"")+'">'+escapeHtml(b.human||b.code)+"</span>";}).join("") || '<span class="n3-blocker n3-pass">All CLEARED gates passed</span>';
  }
  function n3FilterControls(data, rows) {
    var games=Array.from(new Set(rows.map(function(r){return r.game||r.game_id;}))).sort();
    var markets=Array.from(new Set(rows.map(function(r){return r.market;}))).sort();
    var times=Array.from(new Set(rows.map(function(r){return r.start_time;}).filter(Boolean))).sort();
    var timeOpts='<option value="">All start times</option>';
    if(times.length>1) {
      var mid=times[Math.floor(times.length/2)];
      timeOpts+='<option value="early">Before '+n3Time({start_time:mid})+'</option><option value="late">At/after '+n3Time({start_time:mid})+'</option>';
    }
    n3State.timeCutoff=times.length>1?times[Math.floor(times.length/2)]:null;
    return '<section class="n3-controls" aria-label="Board filters">'+
      '<div class="n3-controls-top"><div><p class="page-kicker">Normalized research board</p><h2>Every prop, one sortable view.</h2></div><div class="n3-view-switch" aria-label="Display mode"><button type="button" data-n3-view="table">Table</button><button type="button" data-n3-view="cards">Cards</button></div></div>'+
      '<div class="n3-filter-grid">'+
      '<label>Sport<select id="n3-sport"><option value="all">All sports</option>'+sportsList(data).map(function(s){return '<option value="'+escapeHtml(normalizeSport(s.id))+'">'+escapeHtml(s.nav||s.id)+'</option>';}).join("")+'</select></label>'+
      '<label>Game<select id="n3-game"><option value="">All games</option>'+games.map(function(g){return '<option>'+escapeHtml(g)+'</option>';}).join("")+'</select></label>'+
      '<label>Market<select id="n3-market"><option value="">All markets</option>'+markets.map(function(m){return '<option>'+escapeHtml(m)+'</option>';}).join("")+'</select></label>'+
      '<label>Lane<select id="n3-lane"><option value="">All three lanes</option>'+N3_LANES.map(function(l){return '<option value="'+l.id+'">'+l.label+'</option>';}).join("")+'</select></label>'+
      '<label>Minimum sources<input id="n3-min" type="number" min="0" step="1" value="0" inputmode="numeric"></label>'+
      '<label>Start time<select id="n3-time">'+timeOpts+'</select></label>'+
      '</div><div class="n3-checks"><label><input id="n3-ev" type="checkbox"> EV &gt; 0 only</label><label><input id="n3-sharp" type="checkbox"> Has sharp fair</label><label><input id="n3-live" type="checkbox"> Hide LIVE</label><button type="button" id="n3-reset">Reset filters</button></div>'+
      '</section>';
  }
  function n3Apply(rows) {
    
    n3State.sport=$("n3-sport").value;
    n3State.game=$("n3-game").value; n3State.market=$("n3-market").value; n3State.lane=$("n3-lane").value;
    n3State.minSources=Math.max(0,Number($("n3-min").value)||0); n3State.evPositive=$("n3-ev").checked;
    n3State.sharp=$("n3-sharp").checked; n3State.time=$("n3-time").value; n3State.hideLive=$("n3-live").checked;
    return rows.filter(function(r){
      var price=r.price||{}, counts=(r.evidence||{}).counts||{};
      if(n3State.sport!=="all" && normalizeSport(r.sport)!==normalizeSport(n3State.sport))return false;
      if(n3State.game && (r.game||r.game_id)!==n3State.game)return false;
      if(n3State.market && r.market!==n3State.market)return false;
      if(n3State.lane && r.lane!==n3State.lane)return false;
      var combined=n3Num(counts.combined_raw);if(combined===null || combined<n3State.minSources)return false;
      if(n3State.evPositive && !(n3Num(price.ev_pct)>0))return false;
      if(n3State.sharp && !n3Fair(r))return false;
      if(n3State.hideLive && r.status==="live")return false;
      if(n3State.time && n3State.timeCutoff) {
        if(n3State.time==="early" && r.start_time>=n3State.timeCutoff)return false;
        if(n3State.time==="late" && r.start_time<n3State.timeCutoff)return false;
      }
      return true;
    });
  }
  function n3SortRows(rows) {
    var keyMap={hit:"hit_pct",ev:"ev_pct",sources:"combined_sources",start:"start_time"};
    var key=keyMap[n3State.sort]||"hit_pct", dir=n3State.direction==="asc"?1:-1;
    return rows.slice().sort(function(a,b){
      if(n3State.sort==="hit"||n3State.sort==="ev") {
        var pg={sharp:0,no_sharp_fair:1,unpriced:2};
        var pd=(pg[a.price.price_group]||0)-(pg[b.price.price_group]||0);
        if(pd)return pd;
      }
      var av=(a.sort||{})[key], bv=(b.sort||{})[key];
      if(key==="start_time") {av=Date.parse(a.start_time);bv=Date.parse(b.start_time);}
      av=n3Num(av);bv=n3Num(bv);
      if(av===null&&bv!==null)return 1;if(bv===null&&av!==null)return -1;
      if(av!==null&&bv!==null&&av!==bv)return (av-bv)*dir;
      var an=(a.evidence.counts||{}).combined_raw||0,bn=(b.evidence.counts||{}).combined_raw||0;
      return bn-an || String(a.row_id).localeCompare(String(b.row_id));
    });
  }
  function n3QuoteClock(ts) {
    if(!ts) return {label:"Not observed · stale age unavailable",cls:"n3-stale-unknown",title:"Exact quote timestamp was not observed; no elapsed clock can be calculated."};
    var ms=Date.parse(ts);
    if(!Number.isFinite(ms)||ms<=0) return {label:"Not observed · stale age unavailable",cls:"n3-stale-unknown",title:"Exact quote timestamp was not observed; no elapsed clock can be calculated."};
    var mins=Math.max(0,Math.floor((Date.now()-ms)/60000)), age=mins<60?mins+"m old":Math.floor(mins/60)+"h "+mins%60+"m old";
    return {label:n3Time({start_time:ts})+" · "+age,cls:mins>60?"n3-stale-old":"n3-stale-fresh",title:"Stale age is calculated only from the observed exact quote timestamp, never from payload generation time."};
  }
  function n3Price(r) {
    var p=r.price||{},sharp=n3Fair(r),odd=p.best_price&&p.best_price.american!=null?(p.best_price.american>0?"+":"")+p.best_price.american:"Not observed";
    var clock=n3QuoteClock(p.quote_ts),move=p.line_move?p.line_move.classification.replace(/_/g," "):"Not observed",fair=p.fair_source==="pinnacle"?"Pinnacle":p.fair_source==="exchange"?"Exchange":p.fair_source==="consensus3"?"3-book consensus":"No sharp fair";
    return '<div class="n3-price"><dl><div><dt>Fair hit <i title="Canonical sharp de-vig probability. Indicative estimates remain separate.">?</i></dt><dd>'+n3Pct(p.fair_hit_pct)+(!sharp?'<span class="n3-no-fair">NO SHARP FAIR</span>':'')+'</dd></div><div><dt>Best price · book</dt><dd>'+escapeHtml(odd)+' <small>'+escapeHtml(p.best_book||"unpriced")+'</small></dd></div><div><dt>EV at best</dt><dd class="n3-numeric '+(n3Num(p.ev_pct)>0?"ev-pos":n3Num(p.ev_pct)<0?"ev-neg":"")+'">'+n3Ev(p.ev_pct)+'</dd></div><div><dt>Fair source</dt><dd>'+escapeHtml(fair)+'</dd></div><div><dt>Line move</dt><dd>'+escapeHtml(move)+'</dd></div><div><dt>Quote / stale clock <i title="'+escapeHtml(clock.title)+'">?</i></dt><dd class="n3-stale '+escapeHtml(clock.cls)+'">'+escapeHtml(clock.label)+'</dd></div></dl>'+
      (!sharp?'<details class="n3-indicative-box"><summary>Indicative estimate — never sharp fair</summary><p><b>Hit '+n3Pct(p.indicative_hit_pct)+' · EV '+n3Ev(p.indicative_ev_pct)+'</b></p></details>':"")+
      '<details class="n3-quote-note"><summary>Price provenance</summary><p>'+escapeHtml(p.quote_note||"No quote provenance text recorded.")+' '+(!p.line_move?'No same-market opening/current line observation was retained. ':'')+(p.best_is_sharp_only?'Best quote is Pinnacle-only and flagged accordingly.':'')+'</p></details></div>';
  }
  function n3SourcesButton(r) {
    var c=(r.evidence||{}).counts||{},n=n3Num(c.combined_raw);
    if(n===null||n<=0)return '<strong>0</strong><div class="n3-subline no-source">No independent sources. This row is outside the board population.</div>';
    return '<button type="button" class="n3-source-count" data-n3-ledger="'+escId(r.row_id)+'" aria-expanded="false"><strong>'+escId(n)+'</strong><span>counted sources <b>Open ledger ↗</b></span></button><div class="n3-subline">YT '+escId(c.yt)+' · X '+escId(c.x)+'</div>';
  }
  function escId(v){return escapeHtml(v==null?'':v);}
  function n3Ledger(r){return typeof window.n3SourceLedger==='function'?window.n3SourceLedger(r):'<div class="n3-ledger-empty">Source ledger not loaded.</div>';}
  function n3RowHtml(r) {
    var hit=n3Fair(r)?r.price.fair_hit_pct:r.price.indicative_hit_pct,flags=(r.flags||[]).concat(r.migration_warnings||[]);
    return '<tr data-row-id="'+escapeHtml(r.row_id)+'" class="n3-row-'+(r.price.price_group||"sharp")+(r.example===true?' n3-demo-row':'')+'">'+
      '<td data-label="Pick"><strong>'+escapeHtml(r.selection)+'</strong>'+(r.example===true?'<span class="n3-demo">DEMO</span>':'')+'<div class="n3-subline">'+escapeHtml(r.market_type||"")+'</div></td>'+
      '<td data-label="Game / start">'+escapeHtml(r.game||r.game_id)+'<div class="n3-subline">'+escapeHtml(n3Time(r))+(r.status==="live"?' · <span class="nm-live">LIVE</span>':'')+'</div></td>'+
      '<td data-label="Market">'+escapeHtml(n3Market(r.market))+'</td>'+
      '<td data-label="Lane / why"><span class="n3-lane n3-'+r.lane+'">'+n3Lane(r.lane).label+'</span><div class="n3-blockers">'+n3Blockers(r)+'</div></td>'+
      '<td data-label="Price · fair / EV / quote">'+n3Price(r)+"</td>"+
      '<td data-label="Sources" class="n3-numeric">'+n3SourcesButton(r)+'</td></tr>'+
      '<tr class="n3-ledger-row" data-ledger-id="'+escapeHtml(r.row_id)+'" hidden><td colspan="6"><div><button type="button" class="n3-ledger-close" data-n3-close-ledger aria-label="Close source ledger">Close ×</button>'+n3Ledger(r)+(flags.length?'<details class="n3-notes"><summary>Research notes</summary>'+flags.map(function(f){return '<p>'+escapeHtml(f)+'</p>';}).join("")+'</details>':'')+'</div></td></tr>';
  }
  function n3Table(rows) {
    var h='<div class="n3-table-scroll"><table class="n3-table"><caption class="sr-only">Normalized rows with uniform fair price, best price, EV, fair source, line move, stale clock and public source ledger</caption><thead><tr>';
    [["Pick",null],["Game / start","start"],["Market",null],["Lane / why",null],["Price · fair / EV / quote",null],["Sources","sources"]].forEach(function(c){h+='<th scope="col">'+(c[1]?'<button type="button" data-n3-sort="'+c[1]+'">'+c[0]+'<span aria-hidden="true"> '+(n3State.sort===c[1]?(n3State.direction==="asc"?"↑":"↓"):"↕")+'</span></button>':c[0])+'</th>';});
    h+='</tr></thead><tbody>';
    var descriptions={cleared:'Price-led (Dec 15): +EV at FanDuel vs Pinnacle no-vig under all de-vig methods · booksAlign · all gates pass · YouTube/X downgrade-only (old 3+ YT / 2+ X floors retired).',likely:'Parlay research, one leg per player. Sharp-fair hit % first, EV tiebreak. All blockers stay visible.',near_miss:'Every other in-scope candidate; fair-price groups are subordinate to this single Near miss lane.'};
    N3_LANES.forEach(function(l){var total=rows.filter(function(r){return r.lane===l.id;}).length;h+='<tr class="n3-lane-heading" data-lane="'+l.id+'"><th colspan="6"><div><span>'+l.label+'</span><b>'+total+'</b></div><p>'+descriptions[l.id]+'</p></th></tr>';
      if(!total){h+='<tr class="n3-empty-lane" data-lane="'+l.id+'"><td colspan="6">'+(l.id==='cleared'?'No rows cleared: every candidate missed at least one required source, booksAlign, sharp-fair, gate or EV &gt; 0 condition. Read its blocker chips below.':'No rows match this lane and current filters.')+'</td></tr>';return;}
      [['sharp','Sharp fair','Validated Pinnacle or exchange fair; not automatically publishable.'],['no_sharp_fair','No sharp fair · indicative only','Aggregate or insufficient per-book de-vig; canonical fair hit and EV stay null.'],['unpriced','Unpriced / no same-line quote','No observed best same-line price; exact quote time remains unobserved.']].forEach(function(g){var gr=rows.filter(function(r){return r.lane===l.id&&r.price.price_group===g[0];});if(!gr.length)return;h+='<tr class="n3-price-group" data-price-group="'+g[0]+'"><th colspan="6"><b>'+g[1]+' <small>'+gr.length+'</small></b><p>'+g[2]+'</p></th></tr>'+gr.map(n3RowHtml).join("");});
    });return h+'</tbody></table></div>';
  }

  var parlayState={ids:[],warnings:[],errors:[]};
  function parlayRows(data){return n3Rows(data).filter(function(r){return r.lane==="likely"&&r.price&&r.price.fair_hit_pct!=null&&r.price.best_price&&r.price.best_price.decimal>1&&r.example!==true;});}
  function parlayPair(a,b,feed){
    var rel=a.game_id!==b.game_id?"independent":a.team&&a.team===b.team?"same_team":"same_game";
    var rho=rel==="independent"?0:a.player===b.player?.15:rel==="same_team"?-.05:.1,basis=rel==="independent"?"different games; independent":a.player===b.player?"same player documented default":rel==="same_team"?"same-team documented default":"same-game opponent documented default";
    if(a.game_id===b.game_id&&a.sport==="NFL"&&b.sport==="NFL"){
      rho=0;basis="TNF non-specified source pair";
      var keys=[a.player+'|'+a.market+'|'+b.player+'|'+b.market,b.player+'|'+b.market+'|'+a.player+'|'+a.market];
      var model=(feed.model&&feed.model.same_game_pair_rho)||{};
      keys.some(function(k){if(Object.prototype.hasOwnProperty.call(model,k)){rho=model[k];basis='signed TNF event-specific pair';return true;}return false;});
      // The signed TNF four-leg matrix intentionally has zero for unspecified pairs.
      // Unlike the generic NFL fallback, preserve that observed provenance in the signed subset.
    }
    return {left_row_id:a.row_id,right_row_id:b.row_id,relation:rel,rho:rho,basis:basis};
  }
  function parlaySig(rows){return rows.map(function(r){return r.row_id;}).slice().sort().join('|');}
  function parlayRules(rows,feed){
    rows=Array.isArray(rows)?rows.slice().sort(function(a,b){return String(a&&a.row_id).localeCompare(String(b&&b.row_id));}):rows;
    if(!feed)throw new Error('Parlay projection unavailable; no probabilities will be fabricated.');
    if(!Array.isArray(rows)||rows.length<2||rows.length>4)throw new Error('Select between two and four unique legs.');
    if(rows.some(function(r){return !r||r.lane!=="likely"||r.price.fair_hit_pct==null||!r.price.best_price||r.price.best_price.decimal<=1||r.example===true;}))throw new Error('Only real Highest-likelihood canonical rows with valid fair probability and recorded price are eligible.');
    if(new Set(rows.map(function(r){return r.row_id;})).size!==rows.length)throw new Error('BLOCKED EXACT DUPLICATE row_id. Remove the repeated selection.');
    var pairs=[],matrix=[],games=[],repeated={},i,j;
    for(i=0;i<rows.length;i++){
      var a=rows[i];if(games.indexOf(a.game_id)<0)games.push(a.game_id);matrix[i]=[];
      if(!repeated[a.player])repeated[a.player]=[];repeated[a.player].push(a);
      var oneSide=rows.some(function(b){return b.row_id!==a.row_id&&a.game_id===b.game_id&&a.player===b.player&&a.market===b.market&&a.line===b.line&&(({over:'under',under:'over',yes:'no',no:'yes'})[a.side]===b.side);});
      if(oneSide)throw new Error('BLOCKED OPPOSITE SIDES: '+a.player+' '+n3Market(a.market)+', same game and '+a.line+', R15. No conflicting ticket was calculated.');
      for(j=0;j<=i;j++)matrix[i][j]=i===j?1:0;
    }
    for(i=0;i<rows.length;i++)for(j=i+1;j<rows.length;j++){var pair=parlayPair(rows[i],rows[j],feed);pairs.push(pair);matrix[i][j]=matrix[j][i]=pair.rho;}
    var flags=Object.keys(repeated).filter(function(p){return repeated[p].length>1;}).map(function(p){return {player:p,markets:repeated[p].map(function(r){return r.market;}),ids:repeated[p].map(function(r){return r.row_id;})};});
    var productP=rows.reduce(function(p,r){return p*r.price.fair_hit_pct/100;},1),decimal=rows.reduce(function(d,r){return d*r.price.best_price.decimal;},1);
    var method=pairs.every(function(p){return p.relation==="independent";})?'product':'copula';
    return {legs:rows.map(function(r){return r.row_id;}),games:games,pairs:pairs,matrix:matrix,repeated:flags,productP:productP,decimal:decimal,method:method,
      indepEV:productP*decimal-1,watchOnly:rows.length===4,
      blockerCodes:Array.from(new Set(rows.reduce(function(out,r){return out.concat((r.blockers||[]).map(function(b){return b.code;}));},[]))) };
  }
  function parlayCompute(rows,feed,rulesIn){
    var rules=rulesIn||parlayRules(rows,feed),key=parlaySig(rows),entry=feed.ticket_catalog&&feed.ticket_catalog[key];
    if(!entry)throw new Error('No deterministic one-unit ticket projection exists for this exact selection. No result fabricated.');
    var signed=feed.signed_set_catalog&&feed.signed_set_catalog[key],ref=signed&&signed.reference_object;
    var copula=rules.pairs.every(function(p){return p.relation==='independent';})?ref.p_all/100:entry.p_all;
    var decimal=ref?ref.decimal_odds:entry.decimal;
    var ev=(signed&&ref&&ref.parity_kind==='tnf_mc_parlay')?ref.mc.ev_units:entry.mc_expected_units;
    var hit=(signed&&ref&&ref.parity_kind==='tnf_mc_parlay')?ref.mc.p_all_hit/100:entry.mc_p_all_hit;
    return {p_all:copula,decimal:decimal,basis:ref&&signed?'signed Screener copula with separately retained replayed/catalogued ticket':rules.method==='product'?'signed product / analytical cross-game product plus separate 1u ticket MC':'PCG64 Gaussian copula across all legs with zero cross-game rho',seed:entry.seed,sims:10000,source_kind:entry.kind,analytic_ev:ref?ref.fair_ev_units:entry.analytic_ev,mc_expected_units:ev,mc_p_all_hit:hit,signature:key};
  }
  function parlayRoundTrip(){
    return parlayState.ids.length>=2&&parlayState.result&&parlayState.result.signature===parlayState.ids.slice().sort().join('|');
  }
  window.parlayCalculate=function(){
    try{
      var rows=parlayState.ids.map(function(id){return parlayRows(lastPayload).find(function(r){return r.row_id===id;});}),feed=parlayData(lastPayload);
      var rs=parlayRules(rows,feed),result=parlayCompute(rows,feed,rs);parlayState.result=result;parlayState.computedRules=rs;parlayState.errors=[];
    }catch(err){parlayState.result=null;parlayState.computedRules=null;parlayState.errors=[err.message];}
    renderParlay(lastPayload);
  };
  window.parlayRulesForQA=function(ids){if(typeof lastPayload==='undefined')return null;var rows=ids.map(function(id){return n3Rows(lastPayload).find(function(r){return r.row_id===id;});});return parlayRules(rows,lastPayload.parlay_builder);};
  window.parlaySelect=function(id){
    var rows=parlayRows(lastPayload),r=rows.find(function(row){return row.row_id===id;});if(!r)return;
    if(parlayState.ids.indexOf(id)>=0){parlayState.ids=parlayState.ids.filter(function(x){return x!==id;});parlayState.errors=[];parlayState.result=null;parlayState.computedRules=null;parlayState.warnings=[];return renderParlay(lastPayload);}
    if(parlayState.ids.length>=4){parlayState.errors=['Maximum four legs. Deselect a leg before adding another.'];return renderParlay(lastPayload);}
    var next=parlayState.ids.concat(id);parlayState.result=null;parlayState.computedRules=null;
    try{if(next.length>=2)parlayRules(next.map(function(x){return rows.find(function(r){return r.row_id===x;});}),lastPayload.parlay_builder);parlayState.ids=next;parlayState.errors=[];}
    catch(err){parlayState.errors=[err.message];}
    renderParlay(lastPayload);
  };
  window.parlayTextExport=function(){
    var rows=parlayState.ids.map(function(id){return n3Rows(lastPayload).find(function(r){return r.row_id===id;});});
    if(rows.length<2)return;
    try{
      if(!parlayRoundTrip())throw new Error('Calculate this selection first.');
      var feed=lastPayload.parlay_builder,rules=parlayState.computedRules,result=parlayState.result;
      var lines=['BEARISH BULLS PICKS — RESEARCH-ONLY PARLAY','Frozen Nov 5, 2026 audited inputs. Not a wager, recommendation or sportsbook link.','Original row gates and research lanes are unchanged.','','LEGS'];
      rows.forEach(function(r,i){lines.push((i+1)+'. '+r.selection,'   '+r.game+' | game_id '+r.game_id,'   fair hit '+r.price.fair_hit_pct.toFixed(2)+'% | recorded decimal '+r.price.best_price.decimal.toFixed(6));if(r.blockers.length)lines.push('   existing row blockers: '+r.blockers.map(function(b){return b.code;}).join(', '));});
      lines=lines.concat(['','METHOD: '+(rules.method==='copula'?'Gaussian copula across all legs; zero cross-game rho':'straight product across independent games'),'PAIR TAGS: '+rules.pairs.map(function(p){return p.left_row_id+' / '+p.right_row_id+' => '+p.relation+', rho '+p.rho;}).join('; '),'Ticket decimal: '+rules.decimal.toFixed(6),'P(all hit) / '+result.basis+': '+(100*result.p_all).toFixed(4)+'%','Independent comparison: '+(100*rules.productP).toFixed(4)+'%','MC ticket: '+result.sims+' sims; seed '+result.seed+'; one-unit full parlay ticket','MC ticket EV: '+result.mc_expected_units.toFixed(3)+'u; MC actual all-hit '+(100*result.mc_p_all_hit).toFixed(2)+'%','Analytic ticket EV from copula/product probability: '+result.analytic_ev.toFixed(6)+'u','This is not flat-singles portfolio EV or proof of edge.','']);
      lines.push(rows.length===4?'WATCH ONLY — four legs (WONG #10 / B24). No protection kicker; no wager action.':'RESEARCH ONLY — no new CLEARED or publish decision is assigned.');
      if(rules.repeated.length)lines.push('REPEATED PLAYER FLAG: '+rules.repeated.map(function(x){return x.player+' ('+x.markets.join(', ')+')';}).join('; ')+'. Flagged; not silently blocked.');
      if(rules.blockerCodes.length)lines.push('Existing underlying row blockers retained: '+rules.blockerCodes.join(', '));
      lines.push(result.source_kind,'Signed source copulas are reconciled in the parity report; calculations here keep the separate MC ticket draw explicit.','No sportsbook links. Model estimates are not guarantees; prices are the historical Nov 5 snapshot.');
      var text=lines.join('\n'),blob=new Blob([text],{type:'text/plain;charset=utf-8'}),a=document.createElement('a'),url=URL.createObjectURL(blob);
      window.__parlayLastExport=text;a.href=url;a.download='parlay-research-2026-11-05.txt';a.textContent='Download plain text';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},2000);
      var f=$('parlay-export-feedback');if(f)f.textContent='Plain-text export prepared. No sportsbook or share links were added.';return text;
    }catch(err){parlayState.errors=[err.message];renderParlay(lastPayload);}
  };
  function renderParlay(data){
    var el=$('parlay-research');if(!el||!data)return;
    var all=parlayRows(data),selected=parlayState.ids.map(function(id){return all.find(function(r){return r.row_id===id;});}),feed=parlayData&&parlayData(data),has=!!feed;
    if(selected.some(function(r){return !r;})){parlayState.ids=[];selected=[];parlayState.errors=['Selection expired with the new frozen projection; cleared rather than substitute rows.'];parlayState.result=null;parlayState.computedRules=null;}
    var heading='<div class="parlay-heading"><div><h2>Research-only parlay builder</h2><p>Choose 2–4 legs from this frozen Highest-likelihood lane. Modeling worksheet only; no wager, recommendation, bet or sportsbook link.</p></div><div class="parlay-toolbar"><button type="button" id="parlay-clear" '+(parlayState.ids.length?'':'disabled')+'>Clear</button><button type="button" id="parlay-calculate" '+(parlayState.ids.length>=2&&has?'':'disabled')+'>Calculate MC</button><button type="button" id="parlay-export" '+(parlayState.ids.length>=2&&has&&parlayRoundTrip()?'':'disabled')+'>Export plain text</button></div></div>';
    var chips=all.map(function(r){return '<label class="parlay-leg '+(parlayState.ids.includes(r.row_id)?'is-selected':'')+'"><input type="checkbox" data-parlay-leg="'+escapeHtml(r.row_id)+'" '+(parlayState.ids.includes(r.row_id)?'checked':'')+(parlayState.ids.length===4&&!parlayState.ids.includes(r.row_id)?' disabled':'')+(has?'':' disabled')+'>'+escapeHtml(r.selection)+'<span class="pl-sub">'+escapeHtml(r.game_id)+' · '+escapeHtml(r.sport)+' · fair '+r.price.fair_hit_pct+'% · '+r.price.best_price.american+'</span></label>';}).join('');
    var ticket='<p>Select two legs for a full-ticket calculation. Up to four legs; existing gates do not change.</p>';
    if(!has)ticket='<p>Parlay model not observed; no invented result.</p>';
    if(parlayState.errors.length)ticket='<div class="parlay-risk" role="alert">'+parlayState.errors.map(escapeHtml).join('<br>')+'</div>';
    if(selected.length>=2&&has&&!parlayRoundTrip()&&!parlayState.errors.length)ticket='<p>'+selected.length+' eligible legs selected. Choose Calculate MC to run/replay the fixed-seed projection for this exact unordered set.</p>';
    if(selected.length===1)ticket='<p>'+escapeHtml(selected[0].selection)+' selected. Add one eligible leg to calculate a full-ticket MC.</p>';
    if(selected.length>=2&&has&&parlayRoundTrip()){
      try{var rules=parlayState.computedRules,result=parlayState.result;
        ticket='<p class="parlay-games">game_id: '+escapeHtml(rules.games.join(' · '))+'<br>Method: <b>'+rules.method+'</b>; ticket decimal <b>'+rules.decimal.toFixed(6)+'</b>.</p>';
        if(rules.watchOnly)ticket+='<div class="parlay-risk"><span class="parlay-watch">WATCH ONLY — four legs (WONG #10 / B24).</span> No protective kicker; no placement action.</div>';
        ticket+='<dl class="parlay-metrics"><div><dt>Copula / product P(all)</dt><dd>'+(100*result.p_all).toFixed(2)+'%</dd></div><div><dt>Independent comparison</dt><dd>'+(100*rules.productP).toFixed(2)+'%</dd></div><div><dt>1u ticket EV<br>(analytic)</dt><dd>'+result.analytic_ev.toFixed(3)+'u</dd></div><div><dt>MC ticket EV</dt><dd>'+result.mc_expected_units.toFixed(3)+'u</dd></div><div><dt>MC actual all-hit</dt><dd>'+(100*result.mc_p_all_hit).toFixed(2)+'%</dd></div><div><dt>Series limits</dt><dd>10,000</dd></div></dl>';
        if(selected.length===4||selected.length===2||selected.length===3)ticket+='<p class="parlay-explain">Seed '+result.seed+'; 10,000 Gaussian draws for correlated P(all), or analytical product across games; a subsequent 10,000-trial full-ticket draw for MC EV. MC all-hit need not equal copula P(all). Not flat-singles EV.</p>';
        if(rules.repeated.length)ticket+='<div class="parlay-risk parlay-duplicate">REPEATED PLAYER (flagged, not silently blocked): '+escapeHtml(rules.repeated.map(function(x){return x.player+' · '+x.markets.map(n3Market).join(' + ');}).join('; '))+'</div>';
        ticket+='<p class="parlay-explain">Existing row blockers retained: '+escapeHtml(rules.blockerCodes.join(', ')||'none')+'. Highest likelihood is not a publication gate pass.</p><p class="parlay-explain">'+escapeHtml(result.source_kind)+'. Signed NBA product definitions retain source rounded probability for parity; recorded raw leg product also appears as Independent comparison.</p>';
        ticket+='<details class="parlay-research-details"><summary>Game IDs, pair correlations & assumptions</summary><div class="parlay-basis"><table class="parlay-pairs"><thead><tr><th>Left · right</th><th>Relation / rho</th></tr></thead><tbody>'+rules.pairs.map(function(p){return '<tr><td>'+escapeHtml(p.left_row_id)+'<br>'+escapeHtml(p.right_row_id)+'</td><td>'+escapeHtml(p.relation)+'<br>rho '+p.rho+'<br>'+escapeHtml(p.basis)+'</td></tr>';}).join('')+'</tbody></table></div><ul>'+((feed.model||{}).assumptions||[]).map(function(a){return '<li>'+escapeHtml(a)+'</li>';}).join('')+'</ul></details>';
      }catch(err){ticket='<div class="parlay-risk" role="alert">'+escapeHtml(err.message)+'</div>';}
    }
    var open=el.open;
    el.innerHTML='<summary>Parlay research <small>'+parlayState.ids.length+' / 4 legs selected · model probabilities and historical prices; no book action</small></summary>'+heading+'<p class="parlay-status" id="parlay-selection-status" aria-live="polite">'+parlayState.ids.length+' eligible legs selected. '+all.length+' candidates from Highest likelihood only.</p><div class="parlay-grid"><div class="parlay-legs">'+chips+'</div><section class="parlay-ticket" data-parlay-legs="'+parlayState.ids.length+'" '+(rules&&rules.watchOnly?'data-watch-only="true"':'')+' aria-label="Research parlay ticket">'+ticket+'</section></div><p id="parlay-export-feedback" role="status"></p><p class="parlay-disclaimer">Fixed Nov 5 audit snapshot, not a new slate. Cross-game legs use straight product. Same-game legs use Gaussian copula across the whole ticket with zero cross-game rho. Exact duplicates and opposite sides are rejected; repeated players across different markets are marked, not hidden. Four legs is Watch only.</p>';
    el.open=open;
    el.querySelectorAll('[data-parlay-leg]').forEach(function(box){box.addEventListener('change',function(){parlaySelect(box.getAttribute('data-parlay-leg'));});});
    var clear=$('parlay-clear');if(clear)clear.addEventListener('click',function(){parlayState={ids:[],warnings:[],errors:[],result:null,computedRules:null};renderParlay(lastPayload);});var ex=$('parlay-export');if(ex)ex.addEventListener('click',window.parlayTextExport);var calc=$('parlay-calculate');if(calc)calc.addEventListener('click',window.parlayCalculate);
  }
  function parlayData(data){return data&&data.parlay_builder||null;}
  function n3Legacy(data,sport) {
    var L=data.oversNearMiss&&data.oversNearMiss[sport];
    if(!L)return "";
    return '<details class="n3-legacy"><summary>Original research notes · '+escapeHtml(L.title||sport)+'</summary>'+
      '<p>'+escapeHtml(L.lead||"")+'</p><p>'+escapeHtml(L.updated||"")+'</p><p>'+escapeHtml(L.label||"")+'</p><p>'+escapeHtml(L.note||"")+'</p><p>'+escapeHtml(L.caveat||"")+'</p>'+
      '<p class="n3-subline">This retains the signed-off narrative. The normalized table above is sourced from Screener’s structured audit, not from parsing these notes. Historical tier prose is replaced by the three-lane legend.</p></details>';
  }
  function n3Legend() {
    return '<section class="n3-legend" aria-label="Lane definitions"><h2>One legend. Three research lanes.</h2><div class="n3-legend-grid">'+
      '<div><span class="n3-lane n3-cleared">CLEARED</span><p>All source, book, gate, sharp-fair and positive-EV requirements passed. No row is upgraded by the UI.</p></div>'+
      '<div><span class="n3-lane n3-likely">Highest likelihood</span><p>Sharp-fair parlay research ordered by hit %. It is not the publish floor and can still have source or EV blockers.</p></div>'+
      '<div><span class="n3-lane n3-near_miss">Near miss</span><p>Other sourced in-scope research. Chips explain failed floors, price limits, splits or unvalidated fair prices.</p></div>'+
      '</div></section>';
  }
  function renderNormalized(data) {
    lastPayload=data; renderProvisional(data); renderPerformance(data); renderMonteCarlo(data);
    $("hero-gauge").innerHTML='<div class="hg-empty"><p class="hg-empty-title">Read the blockers, not just the hit rate.</p><p>'+escapeHtml(data.summary||'')+'</p></div>';
    activeSport=resolveActiveSport(data); activeSub=hasSub(activeSport)?(onlySubFor(data,activeSport)||defaultSubFor(data,activeSport)):null; setHash(activeSport,activeSub);
    $("slate-name").textContent=data.slate||"Normalized research slate";
    var parsed=parseUpdatedAt(data.updatedAt);$("updated-at").textContent=data.updatedAtLabel||(parsed?parsed.toLocaleString():"—");$("age").textContent=formatAge(lastFetchAt||parsed);
    $("summary").textContent="SCHEMA v3.0.0 · legacy research preserved · original publish and CLEARED floors unchanged.";
    $("status-pill").textContent="RESEARCH";$("status-pill").className="status-pill status-live";
    $("gauge-banner").hidden=true;$("example-banner").hidden=!hasExampleContent(data);
    n3State.sport=activeSport;
    var sportRows=n3Visible(data), rows=sportRows.filter(function(r){return normalizeSport(r.sport)===normalizeSport(activeSport);});
    $("sport-empty").hidden=true;$("board-content").hidden=true;var slot=$("near-miss-slot");if(slot)slot.innerHTML="";
    var old=$("normalized-board");if(old)old.remove();
    renderSportNavNormalized(data,sportRows);
    var host=document.createElement("div");host.id="normalized-board";
    n3ScorecardPublic(data);host.innerHTML=n3FilterControls(data,rows)+n3Legend()+'<details id="parlay-research" class="parlay-research" aria-label="Research-only parlay builder"></details><details id="n3-pass-ledger" class="n3-pass-shell"><summary>Pass source ledger · YouTube funnel · Screener sign-off</summary></details><section class="n3-board"><div id="n3-results" aria-live="polite"></div><div id="n3-table-host"></div></section>'+n3Legacy(data,activeSport);
    var main=document.querySelector(".main");main.insertBefore(host,$("live-slot"));
    renderSportNavNormalized(data,sportRows);
    var subNav=$("sub-nav");if(subNav){subNav.hidden=true;subNav.innerHTML="";}
    $("n3-sport").value=n3State.sport&&Array.from($("n3-sport").options).some(function(o){return o.value===n3State.sport;})?n3State.sport:activeSport;
    ["game","market","lane","time"].forEach(function(k){$("n3-"+k).value=n3State[k]||"";});
    $("n3-min").value=n3State.minSources;$("n3-ev").checked=n3State.evPositive;$("n3-sharp").checked=n3State.sharp;$("n3-live").checked=n3State.hideLive;
    host.addEventListener("input",n3Update);host.addEventListener("change",n3Update);host.addEventListener("click",n3Click);
    n3Bound=true;
    renderPassLedger(data);renderParlay(data);
    n3Update();
    /* ADDITION Dec 28 2026 (Phase 2): the normalized board returns early, so mount the Active Slate Board explorer (filters, rule tooltips, steam + U1-U3 badges) here too. */
    if (window.bbMountBoardEnhancements) window.bbMountBoardEnhancements(data);
  }
  function n3ScorecardPublic(data){window.n3Scorecard=data&&data.source_scorecard||null;}
  function renderPassLedger(data){
    var el=$("n3-pass-ledger");
    if(!el)return;
    var open=el.open;
    el.innerHTML='<summary>Pass source ledger · YouTube funnel · Screener sign-off</summary><div id="n3-ledger-content">'+n3PassLedger(data,n3State.sport)+'</div>';
    el.open=open;
    if(typeof window.n3BindPassLedger==='function')window.n3BindPassLedger();
  }
  function toggleLedger(id){
    var root=$("n3-table-host"),ledger=root&&Array.from(root.querySelectorAll('[data-ledger-id]')).filter(function(e){return e.getAttribute('data-ledger-id')===id;})[0];
    var button=root&&Array.from(root.querySelectorAll('[data-n3-ledger]')).filter(function(e){return e.getAttribute('data-n3-ledger')===id;})[0];
    if(ledger){var isOpen=!ledger.hidden;root.querySelectorAll('[data-ledger-id]').forEach(function(el){el.hidden=true;});root.querySelectorAll('[data-n3-ledger]').forEach(function(el){el.setAttribute('aria-expanded','false');});ledger.hidden=isOpen;if(button)button.setAttribute('aria-expanded',isOpen?'false':'true');if(!isOpen)ledger.scrollIntoView({block:'nearest',behavior:'smooth'});}
  }
  function n3Click(e) {
    var ledger=e.target.closest('[data-n3-ledger]');if(ledger){toggleLedger(ledger.getAttribute('data-n3-ledger'));return;}
    if(e.target.closest('[data-n3-close-ledger]')){var row=e.target.closest('[data-ledger-id]');if(row)toggleLedger(row.getAttribute('data-ledger-id'));return;}
    var s=e.target.closest("[data-n3-sort]");
    if(s) {var k=s.getAttribute("data-n3-sort"); if(n3State.sort===k)n3State.direction=n3State.direction==="asc"?"desc":"asc";else{n3State.sort=k;n3State.direction=k==="start"?"asc":"desc";} n3Update();}
    var v=e.target.closest("[data-n3-view]");
    if(v){n3State.view=v.getAttribute("data-n3-view");n3Update();}
    if(e.target.closest("#n3-reset")) {
      n3State.game=n3State.market=n3State.lane=n3State.time="";n3State.minSources=0;n3State.evPositive=n3State.sharp=n3State.hideLive=false;
      ["game","market","lane","time"].forEach(function(k){$("n3-"+k).value="";});$("n3-min").value=0;$("n3-ev").checked=false;$("n3-sharp").checked=false;$("n3-live").checked=false;n3Update();
    }
  }
  function n3Update() {
    if(!$("normalized-board"))return;
    var previousSport=n3State.sport;
    n3State.sport=$("n3-sport").value;
    if(previousSport!==n3State.sport && $("n3-pass-ledger") && typeof window.n3PassLedger==="function")renderPassLedger(lastPayload);
    var scoped=n3Visible(lastPayload).filter(function(r){return n3State.sport==="all"||normalizeSport(r.sport)===normalizeSport(n3State.sport);});
    function options(id,values,label,formatter) {
      var el=$(id),old=el.value;
      el.innerHTML='<option value="">'+label+'</option>'+values.map(function(v){return '<option>'+escapeHtml(v)+'</option>';}).join("");
      el.value=values.indexOf(old)!==-1?old:"";
    }
    options("n3-game",Array.from(new Set(scoped.map(function(r){return r.game||r.game_id;}))).sort(),"All games");
    options("n3-market",Array.from(new Set(scoped.map(function(r){return r.market;}))).sort(),"All markets");
    var filtered=n3SortRows(n3Apply(n3Visible(lastPayload)));
    var table=$("n3-table-host");table.innerHTML=n3Table(filtered);table.className=n3State.view==="cards"?"n3-view-cards":"n3-view-table";
    $("n3-results").innerHTML='<p><strong>'+filtered.length+'</strong> of '+scoped.length+' in-scope rows shown · sort: '+n3State.sort+' '+n3State.direction+'</p>'+(!filtered.length?'<div class="n3-no-results"><h3>No rows match these filters.</h3><p>Nothing was hidden by a source or publish gate. Reset filters to restore the preserved slate.</p><button type="button" id="n3-empty-reset">Reset filters</button></div>':"");
    var er=$("n3-empty-reset");if(er)er.addEventListener("click",function(){$("n3-reset").click();});
    document.querySelectorAll("[data-n3-view]").forEach(function(b){b.setAttribute("aria-pressed",b.getAttribute("data-n3-view")===n3State.view?"true":"false");});
  }
  function renderSportNavNormalized(data, rows) {
    $("sport-nav").innerHTML=sportsList(data).map(function(sp){var id=normalizeSport(sp.id),n=rows.filter(function(r){return normalizeSport(r.sport)===id;}).length;return '<span class="sport-tab-static"><span>'+escapeHtml(sp.nav||id)+'</span><span class="tab-count">'+n+' rows</span></span>';}).join("");
  }

  function pageMethodology() {
    return '<p class="page-kicker">How it works</p><h1>Methodology.</h1><p class="page-lede">A normalized view of Screener-signed research. The UI never re-derives a source floor, fair price, CLEARED result, or parlay outcome.</p>'+
      '<h2>Schema and lanes</h2><p>Payload contract: <b>SCHEMA v3.0.0</b>, engine v1.2.0. Three presentation lanes are CLEARED, Highest likelihood and Near miss. Historical performance retains the old tier labels only as historical ledger records.</p>'+
      '<ul><li><b>CLEARED:</b> raw verified independent YT ≥3, unique X ≥2, combined raw ≥5, booksAlign v2, all applicable gates pass, valid sharp fair, EV &gt; 0 at best eligible same-line price, and the per-sport 25-transcript funnel passes.</li><li><b>Highest likelihood:</b> a parlay-research view for non-excluded rows with counted sources, a sharp fair probability, an observed same-line price and no R16 failure. This is not permission to publish and does not relax gates.</li><li><b>Near miss:</b> all remaining sourced in-scope rows, including rough no-sharp estimates. Splits and zero-source/removed rows are excluded from the three lanes.</li></ul>'+
      '<h2>Sources and prices</h2><p>Previous CT day plus game-day YouTube uploads, verified and deduplicated by person/network; X send-it posters remain separate. Leans, parlay legs, demos and excluded sources do not become counted sources. Fair priority is Pinnacle no-vig → exchange no-vig → validated three-book consensus. Aggregate text is not enough to claim sharp fair; those rows remain indicative-only.</p>'+
      '<p>EV uses signed-off percent values. No GUI sorting or filtering changes the original price, probability, source count, lane, blocker or price group. Unknown exact quote timestamps remain unknown.</p>'+
      '<h2>Availability and grading</h2><p>LIVE/FINAL does not change a pregame lane at publication. Grading is separate, cited, and does not rewrite which gates failed. The frozen lane-at-publish is what future Performance/CLV reporting partitions on.</p>'+
      '<h2>Research, not betting</h2><p>No sportsbook links or bets are placed. The correlation-aware research builder uses only frozen Highest-likelihood canonical rows, with straight cross-game products and Gaussian copula for every same-game component. Four-leg Watch-only composition, opposite-side rejection and explicit repeated-player flags are enforced without changing any source gate. The public export is plain research text with no sportsbook links.</p>';
  }

  function renderPage(data) {
    var r = pageRoute(), pv = $("page-view"), bv = $("board-view");
    applySiteName(data, r);
    var ppl = document.querySelector('a.navlink[href="#/props"]'); if (ppl) ppl.hidden = !propsEnabled(data);
    if (!pv || !bv) return false;
    document.querySelectorAll(".navlink").forEach(function (a) { a.setAttribute("aria-current", a.getAttribute("href") === "#/" + r ? "page" : "false"); });
    if (!r) { pv.hidden = true; bv.hidden = false; return false; }
    pv.innerHTML = '<article class="page">' + (r === "parlays" ? (window.bbRenderParlaysPage ? window.bbRenderParlaysPage(data) : "<p class='muted'>Loading parlays…</p>") : r === "props" ? pageProps(data) : r === "performance" ? pagePerformance(data) : r === "methodology" ? pageMethodology() : pageDisclaimer()) +
      '<p><a class="back-link" href="#">← Back to the board</a></p></article>';
    if (r === "parlays" && window.bbMountParlaysPage) window.bbMountParlaysPage(pv, data);
    if (r === "props" && window.bbMountPropsEnhancements) window.bbMountPropsEnhancements(pv, data);
    pv.hidden = false; bv.hidden = true; window.scrollTo(0, 0);
    return true;
  }
  function demoData() {
    var ex = function (o) { return Object.assign({ example: true, gameState: "pre" }, o); };
    return {
      updatedAt: new Date().toISOString(), updatedAtLabel: "EXAMPLE DATA · demo mode", slate: "Demo slate — EXAMPLE DATA", status: "example",
      summary: "EXAMPLE DATA. Every pick, source, split and result below is invented to show the layout. Nothing here is a real recommendation.",
      sports: [{ id: "NHL", label: "Hockey (NHL)", nav: "NHL" }, { id: "NFL", label: "Football (NFL)", nav: "NFL" }, { id: "Soccer", label: "Soccer", nav: "Soccer" }],
      bets: [
        ex({ id: "demo-1", sport: "NHL", tier: "cleared", marketType: "moneyline", pick: "Example Team A ML", line: "−125", game: "Example A @ Example B · 7:00 PM CT", consensusPct: 75, simWinPct: 61, ev: "+5.4pp vs BE",
          why: "EXAMPLE: 5 YouTube + 3 send-it picks on the same side; cited model clears break-even by 5.4pp.", sources: { youtube: 5, xSendIt: 3, booksAlign: true },
          splits: { publicBetsPct: 38, moneyPct: 61, side: "Team A", source: "Example splits feed", observedAt: "6:15 PM CT" }, rlm: { flag: true, note: "EXAMPLE: line moved toward Team A with only 38% of bets." },
          ledger: { booksAlign: true, consensus: [{ site: "Example Consensus Site", pick: "Team A ML", author: "Analyst X" }, { site: "Example Picks Hub", pick: "Team A ML" }],
            yt: { channels: ["Example Channel 1: Team A", "Example Channel 2: Team A", "Example Channel 3: Team A", "Example Channel 4: Team A", "Example Channel 5: Team A"] },
            sendIt: { whoOdds: ["@example1: Team A −125", "@example2: Team A ML", "@example3: Team A −120"] },
            minEdge: { bestLine: "A −125", bestSource: "Example Book", breakEvenPct: 55.6, modelWinPct: 61.0, modelSource: "Example Model", edgeVsBePct: 5.4 } } }),
        ex({ id: "demo-2", sport: "NHL", tier: "gauge", marketType: "spread", pick: "Over 6.5", line: "o6.5 −110", game: "Example C @ Example D · 8:00 PM CT", consensusPct: 67, simWinPct: "n/a", ev: "n/a",
          why: "EXAMPLE: no cited model clears break-even, so it is a near miss.", sources: { youtube: 4, xSendIt: 2, booksAlign: false },
          splits: { publicBetsPct: 72, moneyPct: 70, side: "Over", source: "Example splits feed" }, rlm: { flag: false },
          ledger: { booksAlign: false, booksAlignWhy: "EXAMPLE: best o6.5 −110 → BE 52.4%; no cited model." } }),
        ex({ id: "demo-3", sport: "NHL", tier: "gauge", marketType: "prop", pick: "Example Player o2.5 SOG", line: "−130", game: "Example C @ Example D · 8:00 PM CT", consensusPct: 100, ev: "n/a",
          why: "EXAMPLE prop card.", sources: { youtube: 5, xSendIt: 1, booksAlign: false }, ledger: {} })
      ],
      nearMiss: { NHL: [{ pick: "Example Team E ML", game: "Example E @ Example F · 9:00 PM CT", yt: 3, x: 1, total: 4, booksAlign: true, booksAlignWhy: "EXAMPLE: model +3.1pp", gap: "EXAMPLE: needs 2 more sources.",
        consensus: [{ site: "Example Consensus Site", pick: "Team E ML" }], splits: { publicBetsPct: 45, moneyPct: 52, side: "Team E", source: "Example splits feed" } }] },
      todaysGauge: { title: "Today's research", label: "EXAMPLE DATA", items: [
        { rank: 1, tier: "CLEARED", pick: "Example Team A ML", line: "−125", sport: "NHL", game: "Example A @ Example B", timeCT: "7:00 PM CT", yt: 5, x: 3, booksAlign: true, edge: "+5.4pp", rationale: "EXAMPLE rationale." },
        { rank: 2, tier: "NEAR MISS", pick: "Over 6.5", line: "−110", sport: "NHL", game: "Example C @ Example D", timeCT: "8:00 PM CT", yt: 4, x: 2, booksAlign: false, rationale: "EXAMPLE rationale." }] },
      performance: { note: "EXAMPLE DATA — invented track record for layout only.", tally: {
        all: { record: "12-8-1", n: 21, hitRate: 60, units: 2.4, roiPct: 11.4, clvScored: 15, clvBeat: 9, clvN: 15, avgClvPp: 1.2 },
        byTier: { cleared: { record: "5-2-0", n: 7, hitRate: 71.4, units: 2.6, roiPct: 37.1 }, gauge: { record: "7-6-1", n: 14, hitRate: 53.8, units: -0.2, roiPct: -1.4 } },
        bySport: { NHL: { record: "12-8-1", n: 21, hitRate: 60, units: 2.4, roiPct: 11.4 } }, nearMiss: { record: "10-9-0", n: 19, hitRate: 52.6, units: -0.5, roiPct: -2.6 },
        clvTags: { beat: 9, match: 2, lose: 4, unobserved: 6 }, pending: 0, ungraded: 0, updatedAt: "EXAMPLE" }, recent: [] }
    };
  }

  function setupTheme() {
    var btn = $("theme-toggle"); if (!btn) return;
    btn.addEventListener("click", function () {
      var root = document.documentElement;
      var cur = root.getAttribute("data-theme") || (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      var next = cur === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("ss-theme", next); } catch (e) {}
    });
  }


  // Legacy engine tier reader; active v3 rows use the three display lanes above.
  function isFinalRow(o) { return !!o && (o.final === true || String(o.status || "").toUpperCase() === "FINAL"); }
  function isLiveRow(o) {
    if (!o || isFinalRow(o)) return false;
    if (o.live === true || String(o.gameState || "") === "live") return true;
    var t = Date.parse(o.startCT || o.start_ct || "");
    return !isNaN(t) && t <= Date.now();
  }
  function liveBadge(o) { return isLiveRow(o) ? '<span class="nm-live" title="Started: pre-game tier and sources shown">LIVE</span> ' : ""; }
  function engineBadge(t) {
    var k = String(t || "").toLowerCase();
    if (!k) return "";
    return '<span class="tier-tag etier etier-' + escapeHtml(k) + '">' + escapeHtml(String(t).toUpperCase()) + "</span>";
  }
  function rulesHtml(rules, open) {
    if (!rules || !rules.length) return "";
    var icon = { pass: "\u2713", fail: "\u2717", na: "\u2013" };
    var nPass = rules.filter(function (r) { return r.result === "pass"; }).length;
    var nFail = rules.filter(function (r) { return r.result === "fail"; }).length;
    var items = rules.map(function (r) {
      return '<li class="rule rule-' + escapeHtml(r.result) + '"><span class="rule-ic">' + (icon[r.result] || "?") + '</span><span class="rule-id">' +
        escapeHtml(String(r.rule).replace(/_/g, " ")) + '</span><span class="rule-why">' + escapeHtml(r.reason || "") + "</span></li>";
    }).join("");
    return '<details class="rules"' + (open ? " open" : "") + '><summary>Rules: ' + nPass + " passed \u00b7 " + nFail + " failed \u00b7 " + (rules.length - nPass - nFail) + " n/a</summary><ul>" + items + "</ul></details>";
  }
  function engineChips(o) {
    var s = o.sources || {};
    var c = '<span class="source-chip">YT ' + escapeHtml(String(s.youtube != null ? s.youtube : o.yt)) + (s.ytRaw && s.ytRaw !== s.youtube ? " (" + escapeHtml(String(s.ytRaw)) + " raw)" : "") + "</span>" +
      '<span class="source-chip">X ' + escapeHtml(String(s.xSendIt != null ? s.xSendIt : o.x)) + "</span>" +
      '<span class="source-chip">Combined ' + escapeHtml(String(o.combined)) + "</span>";
    if (o.edgePlus) c += '<span class="source-chip chip-edge">edge+' + (o.evPct != null ? " " + escapeHtml(String(o.evPct)) + "% EV" : "") + "</span>";
    if (o.ytWithUnverified != null && o.ytWithUnverified > (s.youtube || 0)) c += '<span class="source-chip chip-warn">with unverified: ' + o.ytWithUnverified + '</span>';
    return '<div class="sources">' + c + "</div>";
  }
  function renderEngineCard(bet) {
    var cls = "card is-engine etier-card-" + String(bet.engineTier || "").toLowerCase();
    if (isFinalRow(bet)) return "";
    var badges = liveBadge(bet) + engineBadge(bet.engineTier) + (bet.edgeLabel ? '<span class="tier-tag ' + (bet.edgeStatus === "edge" ? "etier-edge" : "etier-close") + '">' + escapeHtml(String(bet.edgeLabel).toUpperCase()) + "</span>" : (bet.edgePlus ? '<span class="tier-tag etier-edge">EDGE+</span>' : "")) + (bet.rank != null ? '<span class="rank-badge">#' + escapeHtml(bet.rank) + "</span>" : "") + renderResultBadge(bet.result);
    return '<article class="' + cls + '" data-id="' + escapeHtml(bet.id) + '">' +
      '<div class="card-top"><div class="pick-block"><p class="pick">' + escapeHtml(bet.pick) + '</p><span class="line">' + escapeHtml(bet.line) + "</span></div>" +
      '<div class="badges">' + badges + "</div></div>" +
      '<p class="game">' + escapeHtml(bet.game) + "</p>" + renderResultLine(bet.result) +
      '<div class="stats">' +
        '<div class="stat"><span class="stat-label">Starts</span><span class="stat-value">' + escapeHtml(bet.timeCT || "\u2014") + "</span></div>" +
        '<div class="stat"><span class="stat-label">Best price</span><span class="stat-value">' + escapeHtml(String(bet.bestOdds || "\u2014") + (bet.bestBook ? " " + bet.bestBook : "")) + "</span></div>" +
        '<div class="stat"><span class="stat-label">Sharp fair</span><span class="stat-value">' + escapeHtml(String(bet.fairOdds || "n/a")) + "</span></div>" +
        (bet.evPct != null ? '<div class="stat"><span class="stat-label">EV</span><span class="stat-value ' + (bet.evPct > 0 ? "ev-pos" : "ev-neg") + '">' + (bet.evPct > 0 ? "+" : "") + escapeHtml(String(bet.evPct)) + "%</span></div>" : "") +
      "</div>" +
      (bet.booksComparedText || bet.floorText ? '<p class="game">' + escapeHtml([bet.booksComparedText ? "Books compared: " + bet.booksComparedText : "", bet.floorText || ""].filter(Boolean).join(" \u00b7 ")) + "</p>" : "") +
      '<div class="why-block"><span class="why-label">Why it\u2019s here</span><p class="why">' + escapeHtml(bet.rationale || "") + '</p><p class="why">' + escapeHtml(bet.why || "") + "</p></div>" +
      engineChips(bet) + rulesHtml(bet.rules, true) +
      "</article>";
  }
  function renderEngineNm(n) {
    if (isFinalRow(n)) return "";
    return '<li class="nm-item is-engine">' +
      '<div class="nm-pick">' + liveBadge(n) + engineBadge(n.engineTier) + (n.edgePlus ? ' <span class="tier-tag etier-edge">EDGE+</span>' : "") + " " + escapeHtml(n.pick || "") + ' <span class="nm-price">' + escapeHtml(n.line || "") + "</span></div>" +
      '<div class="nm-game">' + escapeHtml(n.game || "") + "</div>" +
      engineChips(n) +
      '<div class="nm-gap">' + escapeHtml(n.gap || "") + "</div>" +
      (n.why ? '<div class="nm-line">' + escapeHtml(n.why) + "</div>" : "") +
      rulesHtml(n.rules, false) + "</li>";
  }
  function renderProvisional(data) {
    var pv = data && data.provisional; var el = $("provisional-banner");
    if (!el) { var hg = $("hero-gauge"); if (!hg || !hg.parentNode) return; el = document.createElement("div"); el.id = "provisional-banner"; el.className = "provisional-banner"; el.setAttribute("role", "note"); hg.parentNode.insertBefore(el, hg); }
    if (!pv || !pv.show) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = "<b>" + escapeHtml(pv.title || "PROVISIONAL") + "</b> \u2014 " + escapeHtml(pv.text || "");
  }
  function renderCard(bet) {
    if (bet.engineTier) return renderEngineCard(bet);
    var isEx = bet.example === true;
    var tier = String(bet.tier || "").toLowerCase();
    var isGauge = !isEx && (tier === "gauge" || (tier !== "cleared" && sourcesBooksFail(bet)));
    var conf = Math.max(0, Math.min(100, Number(bet.confidence) || 0));
    var sources = bet.sources || {};
    var ledger = bet.ledger || {};
    var yt = sources.youtube != null ? sources.youtube : "—";
    var send = sources.xSendIt != null ? sources.xSendIt : "—";
    var alignRaw = typeof sources.booksAlign === "boolean"
      ? sources.booksAlign
      : ledger.booksAlign;
    var alignKnown = typeof alignRaw === "boolean";
    var align = alignRaw === true;

    var badges = "";
    if (isEx) badges += '<span class="example-tag">EXAMPLE</span>';
    if (tier === "cleared") badges += '<span class="tier-tag tier-cleared">CLEARED</span>';
    else if (isGauge || tier === "gauge") badges += '<span class="tier-tag tier-gauge">NEAR MISS</span>';
    if (bet.rank != null) badges += '<span class="rank-badge">#' + escapeHtml(bet.rank) + "</span>";
    badges += renderResultBadge(bet.result);

    var cardClass = "card";
    if (isEx) cardClass += " is-example";
    if (isGauge || tier === "gauge") cardClass += " is-gauge";
    if (tier === "cleared") cardClass += " is-cleared";

    var sim = bet.simWinPct;
    var simDisplay = (sim == null || String(sim).toLowerCase() === "n/a")
      ? "n/a"
      : escapeHtml(sim) + (String(sim).indexOf("%") >= 0 ? "" : "%");

    return (
      '<article class="' + cardClass + '" data-id="' + escapeHtml(bet.id) + '">' +
        '<div class="card-top">' +
          '<div class="pick-block">' +
            '<p class="pick">' + escapeHtml(bet.pick) + "</p>" +
            '<span class="line">' + escapeHtml(bet.line) + "</span>" +
          "</div>" +
          '<div class="badges">' + badges + "</div>" +
        "</div>" +
        '<p class="game">' + escapeHtml(bet.game) + "</p>" +
        renderResultLine(bet.result) +
        '<div class="stats">' +
          '<div class="stat"><span class="stat-label">Consensus</span><span class="stat-value">' + escapeHtml(bet.consensusPct) + "%</span></div>" +
          '<div class="stat"><span class="stat-label">Sim win</span><span class="stat-value">' + simDisplay + "</span></div>" +
          '<div class="stat"><span class="stat-label">EV</span><span class="stat-value ' + evClass(bet.ev) + '">' + escapeHtml(bet.ev) + "</span></div>" +
        "</div>" +
        meterHtml(meterScore(sources.youtube, sources.xSendIt, edgePpOf(bet), align), "Confidence · sources + edge") +
        '<div class="why-block">' +
          '<span class="why-label">Why sources like it</span>' +
          '<p class="why">' + escapeHtml(bet.why || "No consensus note for this pick yet.") + "</p>" +
          (bet.xNote ? '<p class="why x-note"><strong>Send-it list:</strong> ' + escapeHtml(bet.xNote) + "</p>" : "") +
        "</div>" +
        renderClvBlock(ledger.clv) +
        '<div class="sources">' +
          '<span class="source-chip">YT ' + escapeHtml(yt) + "</span>" +
          '<span class="source-chip">Send-it ' + escapeHtml(send) + "</span>" +
          '<span class="source-chip ' + (alignKnown ? (align ? "align-yes" : "align-no") : "") + '">' +
            "Books " + (alignKnown ? (align ? "align" : "mixed") : "—") +
          "</span>" +
          renderMinEdgeChip(ledger) + extraChips(bet) +
        "</div>" +
        drawerHtml(bet) +
      "</article>"
    );
  }

  function renderEmpty(label) {
    return '<div class="empty">No ' + escapeHtml(label) + " picks on this slate.</div>";
  }

  function renderNearMiss(sportId, data) {
    var nm = (data && data.nearMiss) || {};
    if (hasSub(normalizeSport(sportId)) && activeSub === "props") sportId = normalizeSport(sportId) + "-PROPS";
    var list = nm[sportId] || nm[normalizeSport(sportId)] || [];
    if (!list.length) return "";
    var rows = list.map(function (n) {
      if (n.engineTier) return renderEngineNm(n);
      var live = n.result ? renderResultBadge(n.result) + " " : liveBadge(n);
      return (
        '<li class="nm-item">' +
          '<div class="nm-pick">' + live + escapeHtml(n.pick || "") + (n.modelOnly ? ' <span class="nm-tag">model-only, 0 sources</span>' : "") + "</div>" +
          '<div class="nm-game">' + escapeHtml(n.game || "") + "</div>" +
          renderResultLine(n.result) +
          '<div class="nm-line">YT ' + escapeHtml(String(n.yt)) + (n.ytWho ? " (" + escapeHtml(n.ytWho) + ")" : "") +
            " · X " + escapeHtml(String(n.x)) + (n.xWho ? " (" + escapeHtml(n.xWho) + ")" : "") +
            " · total " + escapeHtml(String(n.total)) + "</div>" +
          '<div class="nm-line">booksAlign ' + (n.booksAlign ? "true" : "false") + " — " + escapeHtml(n.booksAlignWhy || "") + "</div>" +
          '<div class="nm-gap">' + escapeHtml(n.gap || "") + "</div>" +
          (extraChips(n) ? '<div class="sources">' + extraChips(n) + "</div>" : "") +
          meterHtml(meterScore(n.yt, n.x, edgePpOf(n), n.booksAlign), "Confidence · sources + edge") +
          drawerHtml(n) +
        "</li>"
      );
    }).join("");
    return (
      '<section class="near-miss" aria-label="Near misses">' +
        (list.some(function (n) { return n.engineTier; }) ? '<h3 class="nm-head"><span class="nm-pill">NEAR MISS</span> Rated by the engine, but under the board’s source floor, so not on the main board</h3>' : '<h3 class="nm-head"><span class="nm-pill">NEAR MISS</span> Near misses (under the 5-source floor), not in the CLEARED lane</h3>') +
        '<p class="nm-note">Research only. Not counted in gauge/cleared totals or board status.</p>' +
        '<ul class="nm-list">' + rows + "</ul>" +
      "</section>"
    );
  }

  // ---- Spotlight box (e.g. El Clasico), Oct 25 2026: data.spotlight[sport] = {title, sub, label, tables:[{title, cols, rows}], note} ----
  function renderSpotlight(sportId, data) {
    var sp = data && data.spotlight && (data.spotlight[sportId] || data.spotlight[normalizeSport(sportId)]);
    if (!sp) return "";
    var h = '<section class="near-miss spotlight" aria-label="' + escapeHtml(sp.title || "Spotlight") + '">' +
      '<h3 class="nm-head"><span class="nm-pill">SPOTLIGHT</span> ' + escapeHtml(sp.title || "") + "</h3>" +
      (sp.sub ? '<p class="nm-note">' + escapeHtml(sp.sub) + "</p>" : "") +
      (sp.label ? '<p class="tg-noedge"><b>Nothing clears.</b> ' + escapeHtml(sp.label) + "</p>" : "");
    (sp.tables || []).forEach(function (t) {
      h += '<h4 class="mc-block-title">' + escapeHtml(t.title || "") + "</h4>" +
        '<div style="overflow-x:auto"><table class="spot-table" style="width:100%;border-collapse:collapse;font-size:0.9em"><thead><tr>' +
        (t.cols || []).map(function (c) { return '<th style="text-align:left;padding:4px 6px;border-bottom:1px solid rgba(128,128,128,.4)">' + escapeHtml(c) + "</th>"; }).join("") +
        "</tr></thead><tbody>" + (t.rows || []).map(function (r) {
          return "<tr>" + r.map(function (v, i) { return '<td data-label="' + escapeHtml((t.cols || [])[i] || "") + '" style="padding:4px 6px;border-bottom:1px solid rgba(128,128,128,.15)">' + escapeHtml(v == null ? "" : String(v)) + "</td>"; }).join("") + "</tr>";
        }).join("") + "</tbody></table></div>";
    });
    if (sp.note) h += '<p class="nm-note">' + escapeHtml(sp.note) + "</p>";
    return h + "</section>";
  }
  function ovTable(t) {
    return '<div style="overflow-x:auto"><table class="spot-table" style="width:100%;min-width:' + (t.cols && t.cols.length > 8 ? "1250px" : "0") + ';border-collapse:collapse;font-size:0.85em"><thead><tr>' +
      (t.cols || []).map(function (c) { return '<th style="text-align:left;padding:4px 6px;border-bottom:1px solid rgba(128,128,128,.4);white-space:nowrap">' + escapeHtml(c) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + (t.rows || []).map(function (r) {
        return "<tr>" + r.map(function (v, i) { var w = r.length > 8 ? ({3: "170px", 8: "240px", 10: "230px"}[i] || "") : ""; return '<td data-label="' + escapeHtml((t.cols || [])[i] || "") + '" style="padding:4px 6px;border-bottom:1px solid rgba(128,128,128,.15);vertical-align:top' + (w ? ";min-width:" + w : "") + '">' + escapeHtml(v == null ? "" : String(v)) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }
  function renderOvers(sp, data) {
    var o = data && data.oversNearMiss; if (!o || !o[sp]) return "";
    var L = o[sp];
    return '<section class="near-miss overs-nm" id="overs-' + escapeHtml(sp) + '" aria-label="' + escapeHtml(L.title || o.title) + '">' +
      '<h3 class="nm-head"><span class="nm-pill">' + escapeHtml(L.pill || "NEAR MISS") + '</span> ' + escapeHtml(L.title || o.title) + " · " + escapeHtml(sp) + "</h3>" +
      '<p class="tg-noedge"><b>' + escapeHtml(L.lead || "No edge today.") + '</b> ' + escapeHtml(L.label || o.label || "") + "</p>" +
      ((L.updated || o.updated) ? '<p class="nm-note">' + escapeHtml(L.updated || o.updated) + "</p>" : "") +
      (L.note ? '<p class="nm-note">' + escapeHtml(L.note) + "</p>" : "") +
      ovTable(L) +
      (o.mc && !L.noMc ? '<h4 class="mc-block-title">' + escapeHtml(o.mc.title || "") + "</h4>" + ovTable(o.mc) + (o.mc.note ? '<p class="nm-note">' + escapeHtml(o.mc.note) + "</p>" : "") : "") +
      (L.caveat ? '<p class="nm-note"><b>' + escapeHtml(L.caveat) + "</b></p>" : "") +
      (o.caveat && !L.noMc ? '<p class="nm-note"><b>' + escapeHtml(o.caveat) + "</b></p>" : "") +
      "</section>";
  }
  function renderAttd(sportId, data) {
    // NFL Anytime TD near-miss section (Oct 25 2026, engine v1.2.0 + 10,000-sim MC): data.attdNfl = {title, pill, noEdgeNote, label, updated, note, cards[], mc{title, cols, rows, note}, extra[], caveat}
    var o = data && data.attdNfl; if (!o || !o.cards) return "";
    if (sportId && normalizeSport(sportId) !== "NFL") return "";
    var cards = o.cards.map(function (c) {
      return '<li class="nm-item attd-card" data-rank="' + escapeHtml(String(c.rank)) + '">' +
        '<div class="nm-pick">#' + escapeHtml(String(c.rank)) + " · " + escapeHtml(c.player || "") + (c.team ? " (" + escapeHtml(c.team) + ")" : "") + " · Anytime TD" +
          ' <span class="nm-tag">' + escapeHtml(c.label || "") + "</span>" + (c.status ? ' <span class="nm-tag">' + escapeHtml(c.status) + "</span>" : "") + "</div>" +
        '<div class="nm-game">' + escapeHtml(c.game || "") + " · " + escapeHtml(c.start || "") + "</div>" +
        '<div class="nm-line">Best ' + escapeHtml(c.price || "") + " · fair " + escapeHtml(c.fair || "") + " · EV " + escapeHtml(c.ev || "") + (c.evPower ? " (power de-vig " + escapeHtml(c.evPower) + ")" : "") + "</div>" +
        '<div class="nm-line">' + escapeHtml(c.sources || "") + "</div>" +
        '<div class="nm-line">Sim win ' + escapeHtml(c.simWin || "") + " · sim EV " + escapeHtml(c.simEv || "") + " (10,000 sims)</div>" +
        '<div class="nm-gap">Blocker: ' + escapeHtml(c.blocker || "") + "</div>" +
      "</li>";
    }).join("");
    return '<section class="near-miss attd-nm" id="attd-NFL" aria-label="' + escapeHtml(o.title || "NFL Anytime TD") + '">' +
      '<h3 class="nm-head"><span class="nm-pill">' + escapeHtml(o.pill || "NEAR MISS") + '</span> ' + escapeHtml(o.title || "NFL Anytime TD") + "</h3>" +
      (o.noEdgeNote ? '<p class="tg-noedge"><b>' + escapeHtml(o.noEdgeNote) + "</b></p>" : "") +
      (o.label ? '<p class="nm-note">' + escapeHtml(o.label) + "</p>" : "") +
      (o.updated ? '<p class="nm-note">' + escapeHtml(o.updated) + "</p>" : "") +
      (o.note ? '<p class="nm-note">' + escapeHtml(o.note) + "</p>" : "") +
      '<ul class="nm-list attd-list">' + cards + "</ul>" +
      (o.mc ? '<h4 class="mc-block-title">' + escapeHtml(o.mc.title || "") + "</h4>" + (o.mc.summary ? '<p class="nm-note"><b>' + escapeHtml(o.mc.summary) + "</b></p>" : "") + (o.mc.cols ? ovTable(o.mc) : "") + (o.mc.note ? '<p class="nm-note">' + escapeHtml(o.mc.note) + "</p>" : "") : "") +
      (o.extra || []).map(function (x) { return '<p class="nm-note">' + escapeHtml(x) + "</p>"; }).join("") +
      (o.caveat ? '<p class="nm-note"><b>' + escapeHtml(o.caveat) + "</b></p>" : "") +
      "</section>";
  }
  function renderSportEmpty(sportId, data) {
    var archives = (data && data.archives) || {};
    var arch = archives[sportId] || archives[normalizeSport(sportId)] || null;
    var labelMap = { MLB: "Baseball", NFL: "Football (NFL)", CFB: "NCAA Football", Soccer: "Soccer", NBA: "Basketball (NBA)", NHL: "Hockey (NHL)", TENNIS: "Tennis", UFC: "UFC" };
    var label = labelMap[sportId] || sportId;
    var isNba = hasSub(normalizeSport(sportId));
    var isRealNba = normalizeSport(sportId) === "NBA";
    if (isNba && activeSub === "props" && archives[normalizeSport(sportId) + "-PROPS"]) arch = archives[normalizeSport(sportId) + "-PROPS"];
    var subLabel = "";
    if (isNba && activeSub === "props") {
      label = "Player props";
      subLabel = " (" + (isRealNba ? "Basketball" : (normalizeSport(sportId) === "UFC" ? "UFC" : (normalizeSport(sportId) === "NFL" ? "Football" : "Hockey"))) + " · " + (normalizeSport(sportId) === "UFC" ? "Props" : "Player props") + ")";
    } else if (isNba && activeSub === "lines") {
      label = normalizeSport(sportId) === "UFC" ? "UFC fights" : (isRealNba ? "NBA" : (normalizeSport(sportId) === "NFL" ? "NFL" : "NHL")) + " game lines";
      subLabel = normalizeSport(sportId) === "UFC" ? " (UFC · Fights)" : " (" + (isRealNba ? "Basketball" : (normalizeSport(sportId) === "NFL" ? "Football" : "Hockey")) + " · Game lines)";
    }

    var archiveHtml = "";
    if (arch) {
      var bits = [];
      if (arch.lastSlate) bits.push('<div class="sport-empty-slate">' + escapeHtml(arch.lastSlate) + "</div>");
      if (arch.lastUpdatedAtLabel) bits.push('<div class="sport-empty-when">' + escapeHtml(arch.lastUpdatedAtLabel) + "</div>");
      if (arch.note) bits.push('<p class="sport-empty-note">' + escapeHtml(arch.note) + "</p>");
      if (bits.length) {
        archiveHtml =
          '<div class="sport-empty-archive">' +
            "<strong>Research note</strong>" +
            bits.join("") +
          "</div>";
      }
    }

    var body =
      "No countable YouTube or send-it sources for " + escapeHtml(label) +
      " on this slate — hollow YT0/X0 cards are not shown. Check back after the next pre-slate run.";
    var nmAll = (data && data.nearMiss) || {};
    var nmKey = (isNba && activeSub === "props") ? normalizeSport(sportId) + "-PROPS" : normalizeSport(sportId);
    if ((nmAll[nmKey] || []).some(function (n) { return n.engineTier; })) {
      body = "Nothing for " + escapeHtml(label) + " cleared the price-led gates this pass (CLEARED needs +EV at FanDuel vs Pinnacle no-vig under every de-vig method, booksAlign and clean injury/line-move/model checks; YouTube/X can only downgrade). The engine-rated watch list is below, with the rules each pick passed and failed.";
    } else if (isRealNba) {
      body =
        (activeSub === "props"
          ? "No NBA props meet the rules yet tonight"
          : "No NBA game lines meet the rules yet tonight") +
        ". Empty on purpose — not fake zero badges.";
    }

    return (
      '<div class="sport-empty-icon" aria-hidden="true">○</div>' +
      '<p class="sport-empty-title">' + (((data && data.nearMiss) || {})[(isNba && activeSub === "props") ? normalizeSport(sportId) + "-PROPS" : normalizeSport(sportId)] ? "Nothing on the board yet" : "No live research this slate") + escapeHtml(subLabel) + "</p>" +
      '<p class="sport-empty-body">' + body + "</p>" +
      archiveHtml +
      renderSpotlight(sportId, data) +
      renderAttd(sportId, data) +
      (isNba && activeSub === "props" ? renderOvers(normalizeSport(sportId), data) : "") +
      renderNearMiss(sportId, data)
    );
  }

  function sportLabel(data, sportId) {
    var sports = sportsList(data);
    for (var i = 0; i < sports.length; i++) {
      if (normalizeSport(sports[i].id) === sportId) {
        return sports[i].label || sports[i].nav || sportId;
      }
    }
    return sportId;
  }

  function renderTonightGauge(data) {
    var g = data && (data.todaysGauge || data.tonightsGauge);
    var el = $("hero-gauge") || document.getElementById("tonight-gauge");
    var nav = $("sport-nav");
    if (!g || !g.items || !g.items.length) {
      if (el && el.id === "hero-gauge") { el.innerHTML = '<div class="hg-empty"><p class="hg-empty-title">Nothing qualifies right now.</p><p>' + escapeHtml((g && g.emptyText) || "No unstarted play meets all CLEARED requirements. Near misses and likelihood research remain visible below with their blockers.") + '</p></div>'; return; }
      if (el) el.remove(); return;
    }
    if (!el && nav && nav.parentNode) {
      el = document.createElement("section");
      el.id = "tonight-gauge";
      el.className = "tonight-gauge";
      el.setAttribute("aria-label", (g.title || "Today's research"));
      nav.parentNode.insertBefore(el, nav);
    }
    if (!el) return;
    var rows = g.items.filter(function (it) { return !isFinalRow(it); }).map(function (it) {
      var tier = String(it.tier || "").toUpperCase();
      var tcls = (tier === "CLEARED" || tier === "CLEAR") ? "tg-cleared" : ((tier === "GAUGE" || tier === "SOFT") ? "tg-gauge" : "tg-near");
      var edge = (it.edge === null || it.edge === undefined || it.edge === "") ? "no cited model" : it.edge;
      var sc = meterScore(it.yt, it.x, edgePpOf(it), it.booksAlign);
      return (
        '<li class="tg-item ' + tcls + '-item">' +
          '<span class="tg-rank">' + escapeHtml(String(it.rank)) + "</span>" + liveBadge(it) +
          '<div class="tg-body">' +
            '<div class="tg-top"><span class="tg-tier ' + tcls + '">' + escapeHtml(tier) + "</span>" + (it.edgeLabel ? ' <span class="tier-tag ' + (it.edgeStatus === "edge" ? "etier-edge" : (it.edgeStatus === "close" ? "etier-close" : "")) + '">' + escapeHtml(String(it.edgeLabel).toUpperCase()) + (it.evPct != null ? " \u00b7 EV " + (it.evPct > 0 ? "+" : "") + escapeHtml(String(it.evPct)) + "%" : "") + "</span> " : "") +
              '<strong class="tg-pick">' + escapeHtml(it.pick || "") + "</strong>" +
              (it.line ? ' <span class="tg-line">' + escapeHtml(it.line) + "</span>" : "") + "</div>" +
            '<div class="tg-meta">' + escapeHtml((it.sport ? it.sport + " · " : "") + (it.game || "") + (it.timeCT ? " · " + it.timeCT : "")) + "</div>" +
            (it.onBoard !== undefined ? '<div class="tg-meta">YT ' + escapeHtml(String(it.yt)) + " · X " + escapeHtml(String(it.x)) + (it.edge ? " · edge+" : "") + " · " + (it.onBoard ? "on the board" : "near miss") + "</div>" :
            '<div class="tg-meta">YT ' + escapeHtml(String(it.yt)) + " · X " + escapeHtml(String(it.x)) +
              " · booksAlign " + (it.booksAlign ? "✓" : "✗") + " · " + escapeHtml(String(edge)) + "</div>") +
            (it.blockedBy ? '<div class="tg-why tg-blocked"><b>Blocked by:</b> ' + escapeHtml(it.blockedBy) + "</div>" : "") +
            (it.rationale ? '<div class="tg-why">' + escapeHtml(it.rationale) + "</div>" : "") +
            (it.xNote ? '<div class="tg-why tg-xnote">X: ' + escapeHtml(it.xNote) + "</div>" : "") +
            meterHtml(sc, "Confidence") +
          "</div>" +
        "</li>"
      );
    }).join("");
    el.innerHTML =
      '<div class="tg-head"><h2 class="tg-title">' + escapeHtml(g.title || "Today\u2019s research") + '</h2>' +
      '<span class="tg-sub">' + escapeHtml(g.label || "") + "</span></div>" +
      (g.noEdgeNote ? '<p class="tg-noedge"><b>No edge today.</b> ' + escapeHtml(g.noEdgeNote) + "</p>" : "") +
      '<ol class="tg-list">' + rows + "</ol>" +
      (g.note ? '<p class="tg-note">' + escapeHtml(g.note) + "</p>" : "");
  }

  function render(data) {
    if (DEMO) { data = demoData(); }
    lastPayload = data;
    lastFetchAt = lastFetchAt || new Date();
    var db = $("demo-banner"); if (db) db.hidden = !DEMO;
    if (renderPage(data)) return;
    if (n3Rows(data).length) { renderNormalized(data); return; }
    renderProvisional(data);
    renderTonightGauge(data);
    renderPerformance(data);
    renderMonteCarlo(data);
    activeSport = resolveActiveSport(data);
    if (hasSub(activeSport) && !activeSub) activeSub = defaultSubFor(data, activeSport);
    if (hasSub(activeSport) && onlySubFor(data, activeSport)) activeSub = onlySubFor(data, activeSport);
    if (!hasSub(activeSport)) activeSub = null;
    setHash(activeSport, activeSub);
    renderSportNav(data);
    renderSubNav(data);

    var status = data.status || "stale";
    var pill = $("status-pill");
    pill.textContent = statusLabel(status);
    pill.className = "status-pill " + statusClass(status);

    var sportBets = filterBySub(data.bets || [], activeSport, hasSub(activeSport) ? activeSub : null);
    var hasBets = sportBets.length > 0;

    // Header meta: prefer sport-scoped slate when filtering empty, keep global summary
    var slateText = data.slate || "Untitled slate";
    if (!hasBets) {
      slateText = sportLabel(data, activeSport) + " · no live cards";
    } else if (String(data.sport || "").toLowerCase() === "multi" || sportsList(data).length > 1) {
      // Keep global slate; optionally prefix active sport
      slateText = data.slate || sportLabel(data, activeSport);
    }
    $("slate-name").textContent = slateText;
    $("summary").textContent = hasBets ? (data.summary || "") : "";
    var sumEl = $("summary");
    var tallyEl = document.getElementById("results-tally");
    if (!tallyEl && sumEl && sumEl.parentNode) {
      tallyEl = document.createElement("p");
      tallyEl.id = "results-tally";
      tallyEl.className = "results-tally";
      sumEl.parentNode.insertBefore(tallyEl, sumEl.nextSibling);
    }
    if (tallyEl) {
      var rt = data.resultsTally;
      tallyEl.hidden = !rt;
      tallyEl.textContent = rt ? (rt.label || ("CLEARED " + rt.cleared + " · published research " + rt.gauge + " · Near misses " + rt.nearMiss)) : "";
    }
    renderProcessBar(data);
    renderLive(activeSport, data);

    var label = data.updatedAtLabel;
    var parsed = parseUpdatedAt(data.updatedAt);
    $("updated-at").textContent = label || (parsed ? parsed.toLocaleString() : "—");
    $("age").textContent = formatAge(lastFetchAt || parsed);

    var showExample = hasExampleContent(data) && hasBets;
    var showGauge = hasBets && (
      String(data.status || "").toLowerCase() === "gauge" ||
      sportBets.some(function (b) { return String(b.tier || "").toLowerCase() === "gauge"; })
    );
    $("example-banner").hidden = !showExample;
    var gaugeEl = $("gauge-banner");
    if (gaugeEl) {
      gaugeEl.hidden = !showGauge || showExample;
      if (showGauge) {
        var cleared = sportBets.filter(function (b) {
          return String(b.tier || "").toLowerCase() === "cleared";
        }).length;
        var gaugeN = sportBets.filter(function (b) {
          return String(b.tier || "").toLowerCase() === "gauge";
        }).length;
        if (cleared === 0 && gaugeN === 0) {
          cleared = data.clearedCount != null ? data.clearedCount : 0;
          gaugeN = data.gaugeCount != null ? data.gaugeCount : sportBets.length;
        }
        gaugeEl.textContent = "RESEARCH BOARD — " +
          cleared + " cleared floors · " +
          gaugeN +
          " sourced non-CLEARED rows. Not full-floor consensus.";
      }
    }

    var emptyEl = $("sport-empty");
    var boardEl = $("board-content");
    var nmSlot = document.getElementById("near-miss-slot");
    if (!nmSlot && boardEl && boardEl.parentNode) {
      nmSlot = document.createElement("div");
      nmSlot.id = "near-miss-slot";
      boardEl.parentNode.insertBefore(nmSlot, boardEl.nextSibling);
    }
    if (nmSlot) nmSlot.innerHTML = hasBets ? renderAttd(activeSport, data) + renderNearMiss(activeSport, data) : "";
    if (!hasBets) {
      emptyEl.hidden = false;
      emptyEl.innerHTML = renderSportEmpty(activeSport, data);
      boardEl.hidden = true;
    } else {
      emptyEl.hidden = true;
      emptyEl.innerHTML = "";
      boardEl.hidden = false;

      MARKETS.forEach(function (market) {
        var container = $(market.id);
        var section = container && container.closest
          ? container.closest(".market-section")
          : document.querySelector('.market-section[data-market="' + market.key + '"]');
        var countEl = document.querySelector('[data-count="' + market.key + '"]');
        var filtered = sortBets(sportBets.filter(function (b) {
          return normalizeMarket(b.marketType) === market.key;
        }));
        // Basketball sub-filter: hide irrelevant market sections
        var hideSection = false;
        if (hasSub(activeSport) && activeSub === "props") {
          hideSection = market.key !== "prop";
        } else if (hasSub(activeSport) && activeSub === "lines") {
          hideSection = market.key === "prop";
        }
        if (section) section.hidden = hideSection;
        if (countEl) countEl.textContent = String(filtered.length);
        if (!container) return;
        if (hideSection) {
          container.innerHTML = "";
          return;
        }
        container.innerHTML = filtered.length
          ? filtered.map(renderCard).join("")
          : renderEmpty(market.label);
      });

      var skipped = $("skipped-note");
      if (data.skippedNote && hasBets) {
        skipped.hidden = false;
        skipped.innerHTML = "<strong>Also on radar:</strong> " + escapeHtml(data.skippedNote);
      } else {
        skipped.hidden = true;
        skipped.textContent = "";
      }
    }
    if (window.bbMountBoardEnhancements) window.bbMountBoardEnhancements(data);
  }

  function onNavClick(e) {
    var btn=e.target.closest&&e.target.closest(".sport-tab");
    if(!btn||!lastPayload)return;
    var sport=btn.getAttribute("data-sport");if(!sport)return;
    activeSport=normalizeSport(sport);activeSub=hasSub(activeSport)?(onlySubFor(lastPayload,activeSport)||"lines"):null;
    setHash(activeSport,activeSub);render(lastPayload);
  }

  function onSubNavClick(e) {
    var btn = e.target.closest && e.target.closest(".sub-chip");
    if (!btn || !lastPayload) return;
    var sub = btn.getAttribute("data-sub");
    if (!sub) return;
    if (!hasSub(activeSport)) activeSport = "NBA";
    activeSub = sub === "props" ? "props" : "lines";
    setHash(activeSport, activeSub);
    render(lastPayload);
  }

  function tickAge() {
    var parsed = lastPayload ? parseUpdatedAt(lastPayload.updatedAt) : null;
    $("age").textContent = formatAge(lastFetchAt || parsed);
  }

  function loadFromEmbedded() {
    if (window.BET_BOARD_DATA && typeof window.BET_BOARD_DATA === "object") {
      return window.BET_BOARD_DATA;
    }
    throw new Error("No embedded BET_BOARD_DATA");
  }

  function refresh() {
    return fetch(DATA_URL, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .catch(function (err) {
        console.info("Bearish Bulls Picks: using embedded data.js fallback.", err && err.message ? err.message : err);
        return loadFromEmbedded();
      })
      .then(function (data) {
        lastFetchAt = new Date();
        render(data);
      })
      .catch(function (err) {
        console.error("Bearish Bulls Picks load failed:", err);
        if (!lastPayload) {
          $("slate-name").textContent = "Unable to load board";
          $("summary").innerHTML = '<div class="load-error">Could not load data.json or data.js. Serve this folder over HTTP or ensure data.js is present.</div>';
          $("status-pill").textContent = "ERROR";
          $("status-pill").className = "status-pill status-stale";
        }
      });
  }

  function start() {
    hidePrivateLinks();
    if (/^#\/(performance|disclaimer)/.test(location.hash) && !PRIVATE_PAGES_ENABLED && !(PERFORMANCE_PAGE_ENABLED && /^#\/performance/.test(location.hash))) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} }
    setupTheme();
    var nav = $("sport-nav");
    if (nav) nav.addEventListener("click", onNavClick);
    var subNav = $("sub-nav");
    if (subNav) subNav.addEventListener("click", onSubNavClick);
    window.addEventListener("hashchange", function () {
      if (!lastPayload) return;
      if (pageRoute() || $("board-view").hidden) { render(lastPayload); if (pageRoute()) return; }
      var parsed = parseHash();
      if (n3Rows(lastPayload).length && $("normalized-board")) { render(lastPayload); return; }
      if (parsed.sport) {
        activeSport = parsed.sport;
        activeSub = hasSub(parsed.sport) ? (onlySubFor(lastPayload, parsed.sport) || parsed.sub || "lines") : null;
        render(lastPayload);
      }
    });
    refresh();
    setInterval(refresh, REFRESH_MS);
    setInterval(tickAge, 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
// Overhaul item 4 source ledger: public, closed-by-default evidence only.
(function(){
 'use strict';
 var card=null, loading=false;
 function pub(w){return w&&w.public?w.public:w;}
 function esc(v){return window.escapeHtml?escapeHtml(v):String(v==null?'':v);}
 function time(iso){return iso?n3Time({start_time:iso}):'Time not observed';}
 function entry(w,zero){
   var p=pub(w)||{},who=p.platform==='x'?p.handle:p.channel;
   var z=zero===true||w.zero===true||p.weight===0;
   return '<details class="n3-evidence-item"><summary><span>'+esc(p.platform==='x'?'X':'YT')+'</span><strong>'+esc(who||'Unavailable name')+'</strong><small>'+esc(p.posted_at?time(p.posted_at):'Time unavailable')+(z?'<b>ZERO</b>':'')+'</summary><div class="n3-evidence-copy"><p>'+(p.url?'<a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer">Open public source ↗</a><br><small>'+esc(p.url)+'</small>':'Public link not observed.')+'</p><p><b>Posted:</b> '+esc(p.posted_at?time(p.posted_at):'Not observed.')+' <b>Independent weight:</b> '+esc(p.weight==null?0:p.weight)+'</p><p><b>Pick quote:</b> '+esc(p.pick_text||'No short verbatim pick quote was retained.')+'</p><p><b>Source line:</b> '+esc(p.line_taken==null?'Not observed':p.line_taken)+'</p>'+(z?'<p><b>Zero reason:</b> '+esc((p.reason||'other').replace(/_/g,' '))+'. '+esc(p.note||'')+'</p>':'')+(p.scorecard_shrunk===true?'<p><span class="n3-score-flag">Historical scorecard shrunk · n &lt;50</span></p>':'')+'</div></details>';
 }
 window.n3EvidenceEntry=entry;
 window.n3SourceLedger=function(r){
   var ev=r.evidence||{},accept=ev.counted||[],zero=ev.zeroed||[],dd=ev.dedup||[];
   return '<div class="n3-ledger-body"><h4>Counted source ledger</h4><p>Every independent YouTube / X source retained in the signed-off audit. The number comes from Screener’s engine fields after identity collapse, not a recount of fragments.</p>'+(accept.length?accept.map(function(w){return entry(w,false);}).join(''):'<div class="n3-ledger-empty">No counted sources; this row is outside the three-lane population.</div>')+(dd.length?'<div class="n3-dedup"><h4>Independent-source dedup</h4>'+dd.map(function(d){return '<p>'+esc(d.type)+': '+esc(d.note||'Repeated identity gets zero additional independent credit.')+'</p>';}).join('')+'</div>':'')+'<h4>Zeroed mentions mapped to this row</h4>'+(zero.length?zero.map(function(w){return entry(w,true);}).join(''):'<div class="n3-ledger-empty">No row-specific rejected mentions were retained. Pass-level zeroes appear above and are not guessed onto this card.</div>')+'</div>';
 };
 function scorecard(data,zeroPayload){
   return '<details class="n3-scorecard" id="n3-scorecard"><summary>Historical source scorecard · Oct 17–28, 2026 · stale</summary><p>Load actual graded historical values for relevant sources. This is not a live result feed and does not re-rank picks. Samples under 50 use shrinkage.</p><button type="button" id="n3-scorecard-open" '+(loading?'disabled':'')+'>'+(loading?'Loading historical scorecard…':'Load historical source scorecard')+'</button><div id="n3-scorecard-status" aria-live="polite"></div></details>';
 }
 function scoreTable(payload,sport){
   if(!payload||!payload.loaded)return '<div class="n3-ledger-empty">Historical scorecard is not present in this payload.</div>';
   var sources=(payload.sources||[]).filter(function(v){return sport==='all'||!sport||v.platform.toUpperCase()==='UNK'||true;});
   return '<p class="n3-pass-note"><b>Historical, not fresh evidence:</b> '+esc(payload.note||'')+' '+esc(payload.window||'')+'</p><div class="n3-score-grid">'+sources.map(function(v){return '<article><h4>'+esc(v.name)+'</h4><p>'+esc(v.platform.toUpperCase())+' · <b>'+esc(v.record)+'</b> · '+esc(v.picks)+' picks</p><p>ROI '+n3Ev(v.roiPct)+' · shrunk '+n3Ev(v.shrunkRoiPct)+'</p><p>CLV '+esc(v.avgClvPp==null?'not observed':(v.avgClvPp>0?'+':'')+v.avgClvPp+'pp')+' · '+esc(v.clvN)+' observations</p><p>Observation dates '+esc(v.firstDate)+' → '+esc(v.lastDate)+'</p>'+(v.nSmall?'<p class="n3-score-flag">n &lt;50 · shrunk historical estimate</p>':'')+(v.autoCut?'<p>Cut proposal (never automatic): '+esc(v.autoCut)+'</p>':'')+'</article>';}).join('')+'</div>';
 }
 function loadCard(){
   if(card||loading)return;
   if(lastPayload&&lastPayload.source_scorecard&&lastPayload.source_scorecard.loaded){card=lastPayload.source_scorecard;openCard(card);return;}
   loading=true;var b=$('n3-scorecard-open');if(b)b.textContent='Loading historical scorecard…';
   fetch((window.SS_DATA_URL||'data.json').split('?')[0]+'?scorecard='+encodeURIComponent((lastPayload&&lastPayload.updatedAt)||Date.now()),{cache:'no-store'}).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(function(d){card=d.source_scorecard;openCard(card);}).catch(function(e){loading=false;var el=$('n3-scorecard-status');if(el)el.textContent='Could not load: '+e.message+' — retry below.';});
 }
 function openCard(payload){
   loading=false;var root=document.createElement('section');root.id='n3-scorecard-result';root.innerHTML='<button type="button" class="n3-ledger-close" id="n3-scorecard-close">Close historical scorecard ×</button>'+scoreTable(payload,n3State.sport);var old=$('n3-scorecard-result');if(old)old.remove();var host=$('n3-scorecard');if(host)host.appendChild(root);
 }
 function passBlock(data,sp){
   var p=data.pass_meta&&data.pass_meta[sp];if(!p)return '';
   var f=p.yt_funnel||{},s=p.signoff||{},z=p.zero_inventory||{},entries=(z.youtube||[]).concat(z.x||[]);
   var metrics=[['Found',f.found],['In window',f.in_window],['Transcribed · gate',f.transcribed],['Real transcript files',f.transcribed_files],['Usable with picks',f.usable],['Captions',f.captions],['Whisper',f.whisper],['Not transcribed',f.failed],['AI excluded',f.excluded_ai]];
   return '<section class="n3-pass" data-pass-sport="'+sp+'"><h3>'+sp+' <span class="n3-funnel '+(f.pass===true?'is-pass':'is-fail')+'">25+ transcripts: '+(f.pass===true?'PASS':'FAIL')+'</span></h3><div class="n3-funnel-math"><b>'+esc(f.transcribed)+' / '+esc(f.floor==null?25:f.floor)+'</b><span>in-window after documented exclusions</span></div><dl class="n3-funnel-grid">'+metrics.map(function(m){return '<div><dt>'+m[0]+'</dt><dd>'+esc(m[1]==null?'Not observed':m[1])+'</dd></div>';}).join('')+'</dl><p class="n3-pass-note">'+esc(f.window_start?time(f.window_start):'Window start unavailable')+' → '+esc(f.window_end?time(f.window_end):'Window end unavailable')+'. '+esc((f.notes||[]).join(' '))+'</p><div class="n3-sign-stamp"><b>Screener sign-off · '+esc(s.status||'not observed')+'</b><span>'+esc(s.at?time(s.at):'Exact stamp unavailable')+'</span><small>'+esc(s.by||'—')+'</small></div><p class="n3-pass-note">'+esc((s.notes||[]).join(' '))+'</p><details class="n3-zero-inventory"><summary>Zeroed / rejected / duplicate source inventory · '+entries.length+' entries</summary><p>'+esc(z.scope||'')+' '+esc(z.youtube_note||z.x_note||'')+'</p>'+entries.map(function(w){return entry(w,true);}).join('')+'</details><details class="n3-excluded-pass"><summary>Excluded split / zero-source diagnostics</summary>'+n3Rows(data).filter(function(r){return r.lane==='excluded'&&r.sport===sp;}).map(function(r){return '<article><b>'+esc(r.selection)+'</b><p>'+n3Blockers(r)+'</p>'+window.n3SourceLedger(r)+'</article>';}).join('')+'</details></section>';
 }
 window.n3PassLedger=function(data,sport){
   var s=sport==='all'?['NBA','NFL']:[sport||'NBA'];
   return '<div class="n3-pass-ledger"><p class="page-kicker">Source ledger · per-pass audit</p><h2>Where every source count comes from.</h2><p>Quotes and handles remain behind closed expanders. Pass zero inventories do not belong to every row. Exact counted sources and row-specific rejections appear through each count button.</p>'+s.map(function(sp){return passBlock(data,sp);}).join('')+scorecard(data)+'</div>';
 };
 window.n3BindPassLedger=function(){
   var current=$('n3-scorecard-open');if(current&&!current.dataset.bound){current.dataset.bound='1';current.addEventListener('click',loadCard);}
   var close=$('n3-scorecard-close');if(close)close.addEventListener('click',function(){var x=$('n3-scorecard-result');if(x)x.remove();});
 };
})();

})();
