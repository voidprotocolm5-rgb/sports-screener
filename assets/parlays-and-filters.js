/* ADDITION (Dec 28, 2026): Parlay Tracker (Played vs Recommended), Interactive 2/3-Leg Parlay Builder,
   Board Filters (Sport, Tier, Main vs Alt Line, Search), and Plain-English Book Rule Tooltips.
   Research only — never places bets. */
(function () {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // Plain-English rule dictionary (exact meanings from /workspace/bet-board/BOOKS-RULES-v2.md & RULEBOOK.md)
  var RULE_DICT = window.BB_RULE_DICTIONARY || {
    B1: "Price edge (required gate since Dec 15): pick must be +EV at FanDuel vs Pinnacle no-vig fair under every de-vig method.",
    B2: "Market-maker fair price: fair probability must come from Pinnacle no-vig, an exchange, or a 3+ book consensus (never a single retail book).",
    B3: "Synthetic hold max: combined market hold above 5.0% fails the gate.",
    B4: "High synthetic hold: market hold between 4.0% and 5.0% demotes the pick one tier.",
    B04: "High synthetic hold (B4): market hold between 4.0% and 5.0% demotes the pick one tier.",
    B5: "Low hold / scalp: synthetic hold at or below 1.0% earns a rank boost.",
    B6: "Prop fair-book hold: player props de-vigged from a market with 6%+ hold and no model fail the gate.",
    B7: "Implausible edge: EV over 8% (main markets) or 15% (props) demotes one tier to guard against stale lines.",
    B8: "Market resistance: in liquid markets, Pinnacle pick-side fair dropping 2.0+ percentage points fails the gate.",
    B9: "Market agreement: Pinnacle fair rising 1.5+ pp while card EV stays positive earns a rank boost.",
    B10: "Illiquid move ignored: in props and illiquid markets, line movement alone is not sharp agreement or resistance.",
    B11: "Mode outlier: card line meaningfully beats the market's most common (mode) line.",
    B12: "Big favorite vs mode: heavy favorites shorter than -170 need substantial price superiority vs market mode.",
    B13: "Public NFL road favorite: NFL road favorites with 60%+ of tickets are demoted one tier.",
    B14: "Home underdog spread: NFL/CFB home underdogs on the spread earn a rank boost.",
    B15: "Soccer away underdog: soccer 1X2 away teams at plus money are demoted one tier.",
    B16: "Soccer Shin de-vig: soccer 1X2 picks must also be +EV under the Shin de-vig method.",
    B17: "Soccer draw / exact score: capped at WATCH (info only).",
    B18: "Longshot complex market: +300 or longer on props or multi-way markets is demoted one tier.",
    B19: "Reverse favorite-longshot bias (info): MLB/NHL +100 to +200 moneyline dogs historically slightly underbet.",
    B20: "Efficient totals: NFL/NBA game totals are highly efficient; only a verified price edge counts.",
    B21: "Published model not an edge: a public model projection without positive EV vs sharp fair is not an edge.",
    B22: "Marquee public bias: marquee events with 70%+ of tickets on the pick are demoted one tier.",
    B23: "Trend / streak angle: ATS or recent streak citations are not an edge without out-of-sample testing.",
    B24: "Parlay / teaser caution: 4+ leg parlays and non-Wong teasers are capped at WATCH.",
    B25: "Futures time value: futures carry 10–30% hold and tie up capital; WATCH only.",
    B26: "In-play price: prices captured after start stay WATCH; pre-game published tier is preserved.",
    B27: "Key number half-point: buying a half-point is only worthwhile on/off 3 (and 7 in NFL).",
    B28: "Spread vs ML instrument: flags when spread-implied win chance differs from moneyline by > 3 pp.",
    B29: "NFL big dog + low total: NFL underdog > 5.5 with total < 41 angle flag.",
    B30: "Early line -2.5/-6.5: early favorites sitting just off key numbers 3 or 7 tend to drift toward them.",
    B31: "Super Bowl champion fade: defending champion early-season fade flag.",
    B32: "Same-game correlation: two picks from the same game are correlated — never stack as independent legs.",
    B33: "Fractional Kelly (info only): Kelly fraction shown for reference only; no stakes or sizing.",
    B34: "Model uses market odds: models trained with market odds as input get half weight.",
    R1: "Key numbers 3 / 7 / 10: penalizes laying through or taking short of NFL key numbers.",
    R2: "CLV logging: track open, publish, and closing prices; target average CLV >= half the hold.",
    R3: "Public-bias discount: 70%+ of tickets on one side triggers a penalty; public share is never positive.",
    R4: "Echo discount: repeated/tailed picks count 0.25x toward independent sources.",
    R5: "Source ROI/CLV weighting: shrink source weight until 50 graded picks.",
    R6: "Model agreement: model probability should sit 0–8 pp above market fair; > 8 pp flags probable model error.",
    R7: "Home-dog lean: annotates home underdogs (NFL/CFB/NBA).",
    R8: "Longshot caution: flags +300 or longer prices for favorite-longshot bias.",
    R9: "No hot-hand credit: recent win streaks or heaters are not an edge by themselves.",
    R10: "Fair price anchor: fair odds must come from Pinnacle no-vig or a 3+ book consensus.",
    R11: "Exchange fallback fair: exchange midpoint used only when Pinnacle is unavailable.",
    R12: "Size simultaneous bets together: correlated/same-slate plays share risk.",
    R13: "No chasing losses: never add late-slate bets or loosen rules after earlier losses.",
    R14: "Prefer weaker markets: major liquid markets require stronger price edge.",
    R15: "One side per game: keep only the stronger side/total per matchup.",
    R16: "-200 favorite cap: prices shorter than -200 fail the standard single-bet cap.",
    R17: "Sharp/RLM move: sharp line movement toward the pick adds credit; against subtracts.",
    R18: "EV display: positive EV vs sharp fair is flagged and ranked first.",
    R19: "Pre-game evidence only: started games stay visible as LIVE without changing pre-game tier.",
    R20: "Publish floor: historical minimum source floor (superseded by Dec 15 price-led clearing).",
    R21: "Firm picks only: no leans, AI scripts, or duplicate speakers.",
    R22: "Never invent numbers: missing prices, models, or closes stay unobserved.",
    R23: "Zero stake without edge: research only; never places bets.",
    U1: "Usage floor (Dec 28): requires minimum recent L5 usage (NBA >=18 avg min or 4/5 >=15m; NFL WR/TE >=3 targets or 45% snaps; RB >=8 touches or 40% snaps; NHL >=13m TOI).",
    U2: "Alt-line model cap (Dec 28): caps shifted alt-line model fair probability at market fair + 3.0 pp to prevent overconfidence.",
    U3: "NFL prop EV floor (Dec 28): NFL player props require >= +3.0% FanDuel EV (vs > 0% for NBA/NHL and game lines)."
  };
  window.BB_RULE_DICTIONARY = RULE_DICT;

  function renderRuleChip(code) {
    var key = String(code || "").toUpperCase();
    var desc = RULE_DICT[key];
    if (!desc) return esc(code);
    return '<span class="rule-chip" tabindex="0" data-rule="' + esc(key) + '" title="' + esc(key + " — " + desc) + '" aria-label="' + esc(key + ": " + desc) + '">' +
      esc(key) + '<span class="rule-tip" role="tooltip"><b>' + esc(key) + "</b> — " + esc(desc) + "</span></span>";
  }

  function decorateRuleText(rawText) {
    var safe = esc(rawText);
    return safe.replace(/\b((?:B04|B[1-9]|B[12]\d|B3[0-4]|R[1-9]|R1\d|R2[0-3]|U[1-3]))\b/g, function (m) {
      return RULE_DICT[m] ? renderRuleChip(m) : m;
    });
  }
  window.bbDecorateRuleCodes = decorateRuleText;
  window.bbRenderRuleChip = renderRuleChip;

  // Odds math helpers
  function parseAm(v) {
    if (v == null) return null;
    if (typeof v === "number" && isFinite(v)) return Math.abs(v) >= 100 ? Math.round(v) : null;
    var s = String(v).replace(/[−–]/g, "-").trim();
    var m = s.match(/([+-]?\d{3,4})/);
    if (!m) return null;
    var n = parseInt(m[1], 10);
    return Math.abs(n) >= 100 ? n : null;
  }
  function amToDec(a) {
    return a > 0 ? 1 + a / 100 : 1 + 100 / Math.abs(a);
  }
  function decToAm(d) {
    if (!isFinite(d) || d <= 1.0001) return null;
    return d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1));
  }
  function fmtAm(a) {
    if (a == null || !isFinite(a)) return "—";
    return a > 0 ? "+" + a : String(a);
  }
  function parseFairProb(v) {
    if (v == null) return null;
    if (typeof v === "number" && isFinite(v)) return v > 1 ? v / 100 : v;
    var m = String(v).match(/(\d+(?:\.\d+)?)\s*%/);
    if (m) return parseFloat(m[1]) / 100;
    return null;
  }

  function normKey(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }
  function cleanGameKey(gameStr) {
    var g = String(gameStr || "").split("·")[0].split("(")[0].trim();
    return normKey(g);
  }
  function detectLineType(item) {
    var txt = ((item.prop || "") + " " + (item.rationale || "") + " " + (item.pick || "")).toLowerCase();
    if (/\b\d+\+/.test(txt) || /\(alt\)|\balt\b|alt-line|rung|fitted from/.test(txt)) return "alt";
    return "main";
  }
  function detectTierBucket(tierStr) {
    var t = String(tierStr || "").toUpperCase();
    if (t.indexOf("CLEARED") !== -1) return "CLEARED";
    if (t.indexOf("GAUGE") !== -1) return "GAUGE";
    if (t.indexOf("WATCH") !== -1) return "WATCH";
    return "OTHER";
  }
  function extractRuleCodes(item) {
    var txt = String(item.rationale || "") + " " + JSON.stringify(item.rules || []);
    var matches = txt.match(/\b(?:B04|B[1-9]|B[12]\d|B3[0-4]|R[1-9]|R1\d|R2[0-3]|U[1-3])\b/g) || [];
    var seen = {}, out = [];
    matches.forEach(function (c) {
      if (RULE_DICT[c] && !seen[c]) { seen[c] = true; out.push(c); }
    });
    return out;
  }

  // Extract active current-slate picks from data.json (bets + latest non-archived playerProps groups)
  function collectActiveBoardItems(data) {
    var items = [];
    var seen = {};
    if (!data) return items;

    (data.bets || []).forEach(function (b, i) {
      var pick = b.pick || b.selection || "";
      if (!pick) return;
      var k = normKey(pick + "|" + (b.game || ""));
      if (seen[k]) return;
      seen[k] = true;
      var am = parseAm(b.line || b.odds || b.fdOdds);
      var fairP = parseFairProb(b.fair || b.simWinPct);
      var ev = typeof b.evPct === "number" ? b.evPct : (am && fairP ? +((fairP * amToDec(am) - 1) * 100).toFixed(2) : null);
      items.push({
        id: "bet-" + i,
        sport: String(b.sport || data.sport || "Other").toUpperCase(),
        tier: String(b.tier || "GAUGE").toUpperCase(),
        tierBucket: detectTierBucket(b.tier),
        player: b.player || pick.split(/\s+(?:Over|Under|\d+\+)/i)[0].trim(),
        prop: pick,
        odds: am,
        oddsDisplay: am != null ? fmtAm(am) : (b.line || "—"),
        fairProb: fairP,
        fairDisplay: fairP != null ? (fairP * 100).toFixed(1) + "%" : "—",
        evPct: ev,
        game: b.game || "",
        gameKey: cleanGameKey(b.game),
        lineType: detectLineType({ prop: pick, rationale: b.why || "" }),
        rationale: b.why || b.rationale || "",
        groupLabel: "Main Board",
        rules: extractRuleCodes({ rationale: b.why || "", rules: b.rules || [] })
      });
    });

    var pp = data.playerProps || {};
    var order = pp.order || Object.keys(pp.groups || {});
    var groups = pp.groups || {};
    var firstDated = order.find(function (g) {
      return !/^Archived/i.test(g) && /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/i.test(g);
    });
    var datePrefix = firstDated ? firstDated.match(/^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/i)[0] : null;
    var latestGroups = datePrefix
      ? order.filter(function (g) { return !/^Archived/i.test(g) && g.toLowerCase().indexOf(datePrefix.toLowerCase()) === 0; })
      : order.filter(function (g) { return !/^Archived/i.test(g); }).slice(0, 6);
    if (!latestGroups.length) {
      latestGroups = order.filter(function (g) { return !/^Archived/i.test(g); }).slice(0, 6);
    }

    latestGroups.forEach(function (gName) {
      var list = groups[gName] || [];
      list.forEach(function (c, idx) {
        var tierU = String(c.tier || "").toUpperCase();
        if (tierU.indexOf("NO +EV") !== -1) return;
        var am = parseAm(c.odds);
        if (am == null) return;
        var propText = c.prop || c.pick || "";
        var k = normKey(propText + "|" + (c.game || ""));
        if (seen[k]) return;
        seen[k] = true;
        var fairP = parseFairProb(c.fair);
        var ev = c.evPct != null ? Number(c.evPct) : (fairP ? +((fairP * amToDec(am) - 1) * 100).toFixed(2) : null);
        items.push({
          id: "pp-" + items.length + "-" + idx,
          sport: String(c.sport || "Other").toUpperCase(),
          tier: c.tier || "GAUGE",
          tierBucket: detectTierBucket(c.tier),
          player: c.player || propText.split(/\s+(?:Over|Under|\d+\+)/i)[0].trim(),
          prop: propText,
          odds: am,
          oddsDisplay: fmtAm(am),
          fairProb: fairP,
          fairDisplay: c.fair || (fairP != null ? (fairP * 100).toFixed(1) + "%" : "—"),
          evPct: ev,
          game: c.game || "",
          gameKey: cleanGameKey(c.game),
          lineType: detectLineType(c),
          rationale: c.rationale || "",
          groupLabel: gName,
          rules: extractRuleCodes(c)
        });
      });
    });

    return items;
  }

  // ---- 1. Main Board Filter Bar + Active Slate Explorer ----
  var boardFilterState = { sport: "ALL", tier: "ALL", lineType: "ALL", query: "" };

  function renderExplorerCard(it) {
    var tierCls = it.tierBucket === "CLEARED" ? "tg-cleared" : (it.tierBucket === "GAUGE" ? "tg-gauge" : "tg-near");
    var evTxt = it.evPct != null ? ((it.evPct >= 0 ? "+" : "") + it.evPct.toFixed(2) + "% EV") : "—";
    var evCls = it.evPct != null && it.evPct > 0 ? "up" : "muted";
    var chips = it.rules.length
      ? '<div class="bb-rule-chips">' + it.rules.map(renderRuleChip).join(" ") + "</div>"
      : "";
    return '<article class="bb-card" data-sport="' + esc(it.sport) + '" data-tier="' + esc(it.tierBucket) + '" data-linetype="' + esc(it.lineType) + '">' +
      '<div class="bb-card-top">' +
        '<span class="tg-tier ' + tierCls + '">' + esc(it.tier) + "</span>" +
        '<span class="bb-tag">' + esc(it.sport) + "</span>" +
        '<span class="bb-tag bb-tag-line">' + (it.lineType === "alt" ? "Alt line" : "Main line") + "</span>" +
        '<span class="bb-ev ' + evCls + '">' + esc(evTxt) + "</span>" +
      "</div>" +
      '<div class="bb-card-pick">' + esc(it.prop) + "</div>" +
      '<div class="bb-card-meta"><b>FanDuel ' + esc(it.oddsDisplay) + "</b> · Fair " + esc(it.fairDisplay) + " · " + esc(it.game) + "</div>" +
      chips +
      (it.rationale ? '<p class="bb-card-why">' + decorateRuleText(it.rationale) + "</p>" : "") +
    "</article>";
  }

  function mountBoardEnhancements(data) {
    var main = document.querySelector("#board-view .main");
    if (!main || !data) return;

    var host = document.getElementById("bb-board-explorer");
    if (!host) {
      host = document.createElement("section");
      host.id = "bb-board-explorer";
      host.className = "bb-explorer";
      host.setAttribute("aria-label", "Active slate board filters");
      main.insertBefore(host, main.firstChild);
    }

    var allItems = collectActiveBoardItems(data);
    var sports = ["ALL"];
    allItems.forEach(function (it) {
      if (it.sport && sports.indexOf(it.sport) === -1) sports.push(it.sport);
    });

    function paint() {
      var q = boardFilterState.query.toLowerCase().trim();
      var filtered = allItems.filter(function (it) {
        if (boardFilterState.sport !== "ALL" && it.sport !== boardFilterState.sport) return false;
        if (boardFilterState.tier !== "ALL" && it.tierBucket !== boardFilterState.tier) return false;
        if (boardFilterState.lineType !== "ALL" && it.lineType !== boardFilterState.lineType) return false;
        if (q) {
          var hay = (it.prop + " " + it.player + " " + it.game + " " + it.sport + " " + it.tier + " " + it.rationale).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      var sportPills = sports.map(function (sp) {
        var active = boardFilterState.sport === sp ? " is-active" : "";
        return '<button type="button" class="bb-pill' + active + '" data-f-sport="' + esc(sp) + '">' + esc(sp === "ALL" ? "All sports" : sp) + "</button>";
      }).join("");

      var tierPills = [["ALL", "All tiers"], ["CLEARED", "CLEARED"], ["GAUGE", "GAUGE"], ["WATCH", "WATCH"]].map(function (t) {
        var active = boardFilterState.tier === t[0] ? " is-active" : "";
        return '<button type="button" class="bb-pill' + active + '" data-f-tier="' + esc(t[0]) + '">' + esc(t[1]) + "</button>";
      }).join("");

      var linePills = [["ALL", "All lines"], ["main", "Main line"], ["alt", "Alt line"]].map(function (t) {
        var active = boardFilterState.lineType === t[0] ? " is-active" : "";
        return '<button type="button" class="bb-pill' + active + '" data-f-line="' + esc(t[0]) + '">' + esc(t[1]) + "</button>";
      }).join("");

      host.innerHTML =
        '<div class="bb-exp-head">' +
          '<div><h2 class="bb-exp-title">Active Slate Board <span class="tab-count">' + filtered.length + " / " + allItems.length + "</span></h2>" +
          '<p class="bb-exp-sub">Filter by sport, tier, or main vs. alt line. Hover or tap any rule chip (' + renderRuleChip("B1") + " " + renderRuleChip("B32") + " " + renderRuleChip("U1") + " " + renderRuleChip("U2") + " " + renderRuleChip("U3") + ') for its plain-English meaning. <a href="#/parlays">Open Parlay Tracker &amp; Builder →</a></p></div>' +
        "</div>" +
        '<div class="bb-filter-bar" role="region" aria-label="Board filters">' +
          '<div class="bb-filter-group"><span class="bb-filter-lbl">Sport</span><div class="bb-pills">' + sportPills + "</div></div>" +
          '<div class="bb-filter-group"><span class="bb-filter-lbl">Tier</span><div class="bb-pills">' + tierPills + "</div></div>" +
          '<div class="bb-filter-group"><span class="bb-filter-lbl">Line</span><div class="bb-pills">' + linePills + "</div></div>" +
          '<div class="bb-filter-group bb-filter-search"><label class="bb-filter-lbl" for="bb-search-input">Search</label><input id="bb-search-input" class="bb-search" type="search" placeholder="Player, team, market…" value="' + esc(boardFilterState.query) + '" /></div>' +
        "</div>" +
        '<div class="bb-card-grid">' +
          (filtered.length ? filtered.map(renderExplorerCard).join("") : '<p class="muted bb-empty">No picks match the current filters.</p>') +
        "</div>";

      host.querySelectorAll("[data-f-sport]").forEach(function (btn) {
        btn.addEventListener("click", function () { boardFilterState.sport = btn.getAttribute("data-f-sport"); paint(); });
      });
      host.querySelectorAll("[data-f-tier]").forEach(function (btn) {
        btn.addEventListener("click", function () { boardFilterState.tier = btn.getAttribute("data-f-tier"); paint(); });
      });
      host.querySelectorAll("[data-f-line]").forEach(function (btn) {
        btn.addEventListener("click", function () { boardFilterState.lineType = btn.getAttribute("data-f-line"); paint(); });
      });
      var inp = host.querySelector("#bb-search-input");
      if (inp) {
        inp.addEventListener("input", function () {
          var pos = inp.selectionStart;
          boardFilterState.query = inp.value;
          paint();
          var nextInp = host.querySelector("#bb-search-input");
          if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch (e) {} }
        });
      }
    }

    paint();
  }
  window.bbMountBoardEnhancements = mountBoardEnhancements;

  // ---- 2. Enhance #/props with rule tooltips ----
  function mountPropsEnhancements(pv) {
    if (!pv) return;
    pv.querySelectorAll(".pp-rule, .pp-prop, .pp-game").forEach(function (el) {
      if (el.getAttribute("data-bb-ruled")) return;
      el.setAttribute("data-bb-ruled", "1");
      var html = el.innerHTML;
      var updated = html.replace(/\b((?:B04|B[1-9]|B[12]\d|B3[0-4]|R[1-9]|R1\d|R2[0-3]|U[1-3]))\b/g, function (m) {
        return RULE_DICT[m] ? renderRuleChip(m) : m;
      });
      if (updated !== html) el.innerHTML = updated;
    });
  }
  window.bbMountPropsEnhancements = mountPropsEnhancements;

  // ---- 3. Parlays Page (#/parlays): Played vs Recommended KPIs + 36-Entry Log + Interactive 2/3-Leg Builder ----
  function inferParlaySport(entry) {
    var txt = ((entry.title || "") + " " + JSON.stringify(entry.legs || [])).toUpperCase();
    var hits = [];
    if (/\bNBA\b|POINTS|REBOUNDS|ASSISTS|THREES|KNICKS|LAKERS|CELTICS|WARRIORS|NUGGETS|CAVS|BUCKS|HEAT|SUNS|MAVS|BULLS|PISTONS|JAZZ|KINGS|PACERS|NETS|HORNETS|HAWKS|RAPTORS|MAGIC|PELICANS|GRIZZLIES|CLIPPERS|SPURS|WIZARDS|TIMBERWOLVES/.test(txt)) hits.push("NBA");
    if (/\bNFL\b|RECEIVING|RUSHING|PASSING|RECEPTIONS|TOUCHDOWN|BENGALS|COLTS|COMMANDERS|VIKINGS|TEXANS|EAGLES|CHIEFS|BILLS|PACKERS|LIONS|COWBOYS|STEELERS|RAVENS|49ERS|RAMS|BRONCOS|CHARGERS|DOLPHINS|JETS|PATRIOTS|BROWNS|RAIDERS|SAINTS|BUCS|FALCONS|PANTHERS|SEAHAWKS|CARDINALS|BEARS|GIANTS|TITANS|JAGUARS/.test(txt)) hits.push("NFL");
    if (/\bNHL\b|SHOTS ON GOAL|\bSOG\b|PUCK|LIGHTNING|PANTHERS|CAPITALS|BLUE JACKETS|BRUINS|RANGERS|LEAFS|OILERS/.test(txt)) hits.push("NHL");
    if (hits.length > 1) return "Multi";
    return hits[0] || "Other";
  }

  function tallyParlays(entries) {
    var w = 0, l = 0, pending = 0, units = 0, unitsN = 0;
    entries.forEach(function (e) {
      var r = String(e.result || "").toLowerCase();
      var am = parseAm(e.fd_parlay_price);
      if (r === "win") {
        w++;
        if (am != null) { units += (amToDec(am) - 1); unitsN++; }
      } else if (r === "loss") {
        l++;
        if (am != null) { units -= 1; unitsN++; }
      } else {
        pending++;
      }
    });
    var settled = w + l;
    return {
      total: entries.length,
      w: w,
      l: l,
      settled: settled,
      pending: pending,
      record: w + "-" + l,
      hitRate: settled ? (100 * w / settled).toFixed(1) + "%" : "—",
      units: unitsN ? ((units >= 0 ? "+" : "") + units.toFixed(2) + "u") : "—",
      unitsVal: units
    };
  }

  var parlayLogFilter = { played: "ALL", result: "ALL", sport: "ALL", query: "" };
  var builderState = { targetLegs: 2, selectedIds: [] };

  function renderParlaysPage() {
    return '<div id="bb-parlays-root"><p class="muted">Loading Parlay Tracker &amp; Builder…</p></div>';
  }
  window.bbRenderParlaysPage = renderParlaysPage;

  function mountParlaysPage(pv, boardData) {
    var root = pv && pv.querySelector("#bb-parlays-root");
    if (!root) return;

    function hydrate(plData) {
      var entries = (plData && plData.entries) || [];
      var playedEntries = entries.filter(function (e) { return e.played === true; });
      var kpiPlayed = tallyParlays(playedEntries);
      var kpiAll = tallyParlays(entries);
      var boardLegs = collectActiveBoardItems(boardData);

      function renderAll() {
        var selected = builderState.selectedIds.map(function (id) {
          return boardLegs.find(function (x) { return x.id === id; });
        }).filter(Boolean);

        var selectedGames = {};
        var selectedPlayers = {};
        selected.forEach(function (s) {
          if (s.gameKey) selectedGames[s.gameKey] = s.prop;
          if (s.player) selectedPlayers[normKey(s.player)] = s.prop;
        });

        var combDec = selected.length ? selected.reduce(function (acc, s) { return acc * amToDec(s.odds); }, 1) : null;
        var combAm = combDec ? decToAm(combDec) : null;
        var allHaveFair = selected.length > 0 && selected.every(function (s) { return s.fairProb != null; });
        var combFair = allHaveFair ? selected.reduce(function (acc, s) { return acc * s.fairProb; }, 1) : null;
        var beProb = combDec ? 1 / combDec : null;
        var combEv = (combDec && combFair != null) ? (combFair * combDec - 1) * 100 : null;
        var minAm = combFair ? decToAm(1 / combFair) : null;

        var builderSummaryHtml = selected.length
          ? '<div class="pb-slip-stats">' +
              '<div class="pb-stat"><span>Combined FD Odds</span><strong>' + esc(fmtAm(combAm)) + "</strong><small>" + combDec.toFixed(2) + "x dec</small></div>" +
              '<div class="pb-stat"><span>Indep. Fair Chance</span><strong>' + (combFair != null ? (combFair * 100).toFixed(1) + "%" : "—") + "</strong><small>BE " + (beProb != null ? (beProb * 100).toFixed(1) + "%" : "—") + "</small></div>" +
              '<div class="pb-stat"><span>Combined EV</span><strong class="' + (combEv != null && combEv > 0 ? "up" : "down") + '">' + (combEv != null ? (combEv >= 0 ? "+" : "") + combEv.toFixed(1) + "%" : "—") + "</strong><small>Skip below " + esc(fmtAm(minAm)) + "</small></div>" +
            "</div>" +
            '<ul class="pb-selected-list">' + selected.map(function (s) {
              return '<li><span><b>' + esc(s.prop) + "</b> (" + esc(s.oddsDisplay) + ") · " + esc(s.game) + '</span><button type="button" class="pb-rm" data-pb-toggle="' + esc(s.id) + '" aria-label="Remove leg">✕</button></li>';
            }).join("") + "</ul>" +
            '<div class="pb-actions">' +
              '<button type="button" class="bb-btn bb-btn-primary" id="pb-copy-btn">Copy Research Slip</button>' +
              '<button type="button" class="bb-btn" id="pb-clear-btn">Clear</button>' +
              '<span id="pb-copy-msg" class="muted" style="font-size:13px"></span>' +
            "</div>"
          : '<p class="muted" style="margin:8px 0 0">Click ' + builderState.targetLegs + ' legs below to price an uncorrelated ticket. Same-game correlation (' + renderRuleChip("B32") + ') and repeated players are blocked automatically.</p>';

        var builderLegsHtml = boardLegs.length
          ? boardLegs.map(function (leg) {
              var isSel = builderState.selectedIds.indexOf(leg.id) !== -1;
              var sameGame = !isSel && leg.gameKey && selectedGames[leg.gameKey];
              var samePlayer = !isSel && leg.player && selectedPlayers[normKey(leg.player)];
              var atMax = !isSel && selected.length >= builderState.targetLegs;
              var blockReason = samePlayer ? "Blocked: repeated player" : (sameGame ? "Blocked (B32): same-game correlation" : (atMax ? "Ticket full (" + builderState.targetLegs + " legs)" : ""));
              var cls = "pb-leg-row" + (isSel ? " is-selected" : "") + (blockReason ? " is-blocked" : "");
              return '<button type="button" class="' + cls + '" data-pb-toggle="' + esc(leg.id) + '"' + (blockReason ? ' disabled title="' + esc(blockReason) + '"' : "") + ">" +
                '<span class="pb-leg-main">' +
                  '<span class="pb-leg-pick">' + esc(leg.prop) + "</span>" +
                  '<span class="pb-leg-sub">' + esc(leg.sport) + " · " + esc(leg.tier) + " · " + esc(leg.game) + "</span>" +
                "</span>" +
                '<span class="pb-leg-right">' +
                  '<strong>' + esc(leg.oddsDisplay) + "</strong>" +
                  '<small>Fair ' + esc(leg.fairDisplay) + (leg.evPct != null ? " · " + (leg.evPct >= 0 ? "+" : "") + leg.evPct.toFixed(1) + "%" : "") + "</small>" +
                  (blockReason ? '<span class="pb-block-badge">' + esc(blockReason) + "</span>" : (isSel ? '<span class="pb-sel-badge">Selected ✓</span>' : "")) +
                "</span>" +
              "</button>";
            }).join("")
          : '<p class="muted">No active priced board legs available right now.</p>';

        var q = parlayLogFilter.query.toLowerCase().trim();
        var filteredLog = entries.filter(function (e) {
          var sp = inferParlaySport(e);
          if (parlayLogFilter.played === "PLAYED" && e.played !== true) return false;
          if (parlayLogFilter.played === "NOT_PLAYED" && e.played !== false) return false;
          if (parlayLogFilter.played === "UNMARKED" && e.played !== null && e.played !== undefined) return false;
          var r = String(e.result || "pending").toLowerCase();
          if (parlayLogFilter.result !== "ALL" && r !== parlayLogFilter.result) return false;
          if (parlayLogFilter.sport !== "ALL" && sp !== parlayLogFilter.sport) return false;
          if (q) {
            var hay = ((e.title || "") + " " + (e.date || "") + " " + (e.notes || "") + " " + JSON.stringify(e.legs || [])).toLowerCase();
            if (hay.indexOf(q) === -1) return false;
          }
          return true;
        }).slice().reverse();

        var logCardsHtml = filteredLog.length
          ? filteredLog.map(function (e) {
              var sp = inferParlaySport(e);
              var r = String(e.result || "pending").toLowerCase();
              var rCls = r === "win" ? "pl-win" : (r === "loss" ? "pl-loss" : "pl-pending");
              var playedBadge = e.played === true
                ? '<span class="pl-badge pl-played">Played</span>'
                : (e.played === false ? '<span class="pl-badge pl-notplayed">Not played</span>' : '<span class="pl-badge">Recommended</span>');
              var legsHtml = (e.legs || []).map(function (lg) {
                var lr = lg.result ? ' <span class="pl-leg-res pl-' + esc(String(lg.result).toLowerCase()) + '">' + esc(lg.result) + "</span>" : "";
                return "<li>" + esc(lg.leg || lg.pick || "") + (lg.fd != null ? " <b>(" + esc(fmtAm(lg.fd)) + ")</b>" : "") + (lg.game ? ' <span class="muted">· ' + esc(lg.game) + "</span>" : "") + lr + "</li>";
              }).join("");
              return '<article class="parlay-card">' +
                '<div class="parlay-card-top">' +
                  '<span class="pl-id">' + esc(e.id || "") + "</span>" +
                  '<span class="pl-date">' + esc(e.date || "") + (e.time_ct ? " · " + esc(e.time_ct) : "") + "</span>" +
                  '<span class="bb-tag">' + esc(sp) + "</span>" +
                  playedBadge +
                  '<span class="pl-res ' + rCls + '">' + esc(r.toUpperCase()) + "</span>" +
                "</div>" +
                '<div class="parlay-card-title">' + esc(e.title || "Parlay") + "</div>" +
                '<div class="parlay-card-metrics">' +
                  "<span>FD <b>" + esc(fmtAm(parseAm(e.fd_parlay_price))) + "</b></span>" +
                  "<span>Fair <b>" + (e.estimated_chance_pct != null ? esc(e.estimated_chance_pct) + "%" : "—") + "</b></span>" +
                  "<span>EV <b>" + (e.ev_pct != null ? (e.ev_pct >= 0 ? "+" : "") + esc(e.ev_pct) + "%" : "—") + "</b></span>" +
                  (e.label ? '<span class="muted">' + esc(e.label) + "</span>" : "") +
                "</div>" +
                '<ul class="parlay-legs">' + legsHtml + "</ul>" +
                (e.notes ? '<p class="parlay-notes">' + decorateRuleText(e.notes) + "</p>" : "") +
              "</article>";
            }).join("")
          : '<p class="muted bb-empty">No logged parlays match the selected filters.</p>';

        root.innerHTML =
          '<p class="page-kicker">Bearish Bulls Picks · Parlay Lab</p>' +
          "<h1>Parlay Tracker &amp; Builder.</h1>" +
          '<p class="muted">Full log of all ' + entries.length + ' parlays synced from <code>parlay-log.json</code> (separate from the official single-pick track record). Research only — never places bets.</p>' +

          '<section class="parlay-kpis" aria-label="Parlay summary KPIs">' +
            '<div class="pk-card">' +
              '<div class="pk-kicker">Played by Atlas</div>' +
              '<div class="pk-rec">' + esc(kpiPlayed.record) + ' <span class="pk-sub">(' + kpiPlayed.total + ' logged)</span></div>' +
              '<div class="pk-meta">Hit rate <b>' + esc(kpiPlayed.hitRate) + '</b> · Flat 1u <b class="' + (kpiPlayed.unitsVal >= 0 ? "up" : "down") + '">' + esc(kpiPlayed.units) + "</b> · Pending " + kpiPlayed.pending + "</div>" +
            "</div>" +
            '<div class="pk-card">' +
              '<div class="pk-kicker">Recommended (All Logged)</div>' +
              '<div class="pk-rec">' + esc(kpiAll.record) + ' <span class="pk-sub">(' + kpiAll.total + ' total)</span></div>' +
              '<div class="pk-meta">Hit rate <b>' + esc(kpiAll.hitRate) + '</b> · Flat 1u <b class="' + (kpiAll.unitsVal >= 0 ? "up" : "down") + '">' + esc(kpiAll.units) + "</b> · Pending " + kpiAll.pending + "</div>" +
            "</div>" +
          "</section>" +

          '<section class="parlay-builder" aria-label="Interactive parlay builder">' +
            '<div class="pb-head">' +
              '<div><h2>Interactive Parlay Builder</h2><p class="muted">Build a 2-leg or 3-leg research ticket from the active board. Zero repeated players &amp; zero same-game correlation (' + renderRuleChip("B32") + ') enforced live.</p></div>' +
              '<div class="bb-pills">' +
                '<button type="button" class="bb-pill' + (builderState.targetLegs === 2 ? " is-active" : "") + '" data-pb-size="2">2-Leg</button>' +
                '<button type="button" class="bb-pill' + (builderState.targetLegs === 3 ? " is-active" : "") + '" data-pb-size="3">3-Leg</button>' +
              "</div>" +
            "</div>" +
            '<div class="pb-slip">' + builderSummaryHtml + "</div>" +
            '<div class="pb-legs-grid">' + builderLegsHtml + "</div>" +
          "</section>" +

          '<section class="parlay-log-section" aria-label="Logged parlays">' +
            '<h2>All Logged Parlays <span class="tab-count">' + filteredLog.length + " / " + entries.length + "</span></h2>" +
            '<div class="bb-filter-bar">' +
              '<div class="bb-filter-group"><span class="bb-filter-lbl">Status</span><div class="bb-pills">' +
                [["ALL", "All"], ["PLAYED", "Played"], ["NOT_PLAYED", "Not played"], ["UNMARKED", "Recommended"]].map(function (o) {
                  return '<button type="button" class="bb-pill' + (parlayLogFilter.played === o[0] ? " is-active" : "") + '" data-pl-played="' + o[0] + '">' + o[1] + "</button>";
                }).join("") +
              "</div></div>" +
              '<div class="bb-filter-group"><span class="bb-filter-lbl">Result</span><div class="bb-pills">' +
                [["ALL", "All"], ["win", "Win"], ["loss", "Loss"], ["pending", "Pending"]].map(function (o) {
                  return '<button type="button" class="bb-pill' + (parlayLogFilter.result === o[0] ? " is-active" : "") + '" data-pl-res="' + o[0] + '">' + o[1] + "</button>";
                }).join("") +
              "</div></div>" +
              '<div class="bb-filter-group"><span class="bb-filter-lbl">Sport</span><div class="bb-pills">' +
                ["ALL", "NBA", "NFL", "NHL", "Multi"].map(function (sp) {
                  return '<button type="button" class="bb-pill' + (parlayLogFilter.sport === sp ? " is-active" : "") + '" data-pl-sport="' + sp + '">' + (sp === "ALL" ? "All" : sp) + "</button>";
                }).join("") +
              "</div></div>" +
              '<div class="bb-filter-group bb-filter-search"><label class="bb-filter-lbl" for="pl-search">Search</label><input id="pl-search" class="bb-search" type="search" placeholder="Player, title, date…" value="' + esc(parlayLogFilter.query) + '" /></div>' +
            "</div>" +
            '<div class="parlay-list">' + logCardsHtml + "</div>" +
          "</section>";

        root.querySelectorAll("[data-pb-size]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            builderState.targetLegs = parseInt(btn.getAttribute("data-pb-size"), 10);
            builderState.selectedIds = builderState.selectedIds.slice(0, builderState.targetLegs);
            renderAll();
          });
        });
        root.querySelectorAll("[data-pb-toggle]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-pb-toggle");
            var idx = builderState.selectedIds.indexOf(id);
            if (idx !== -1) builderState.selectedIds.splice(idx, 1);
            else if (builderState.selectedIds.length < builderState.targetLegs) builderState.selectedIds.push(id);
            renderAll();
          });
        });
        var clearBtn = root.querySelector("#pb-clear-btn");
        if (clearBtn) clearBtn.addEventListener("click", function () { builderState.selectedIds = []; renderAll(); });
        var copyBtn = root.querySelector("#pb-copy-btn");
        if (copyBtn) {
          copyBtn.addEventListener("click", function () {
            var lines = [
              "Bearish Bulls Picks — Research Parlay Slip (" + selected.length + "-Leg, Uncorrelated)",
              "Combined FanDuel: " + fmtAm(combAm) + (combFair != null ? " | Fair: " + (combFair * 100).toFixed(1) + "%" : "") + (combEv != null ? " | EV: " + (combEv >= 0 ? "+" : "") + combEv.toFixed(1) + "%" : ""),
              ""
            ].concat(selected.map(function (s, i) {
              return (i + 1) + ". " + s.prop + " (" + s.oddsDisplay + ") — " + s.game + " [" + s.sport + ", " + s.tier + "]";
            })).concat(["", "Research only; no bets placed."]);
            var text = lines.join("\n");
            var msg = root.querySelector("#pb-copy-msg");
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(function () {
                if (msg) msg.textContent = "Copied research slip!";
              }).catch(function () {
                if (msg) msg.textContent = "Ready (copy blocked by browser).";
              });
            } else if (msg) {
              msg.textContent = "Slip formatted in console.";
              console.log(text);
            }
          });
        }

        root.querySelectorAll("[data-pl-played]").forEach(function (btn) {
          btn.addEventListener("click", function () { parlayLogFilter.played = btn.getAttribute("data-pl-played"); renderAll(); });
        });
        root.querySelectorAll("[data-pl-res]").forEach(function (btn) {
          btn.addEventListener("click", function () { parlayLogFilter.result = btn.getAttribute("data-pl-res"); renderAll(); });
        });
        root.querySelectorAll("[data-pl-sport]").forEach(function (btn) {
          btn.addEventListener("click", function () { parlayLogFilter.sport = btn.getAttribute("data-pl-sport"); renderAll(); });
        });
        var plInp = root.querySelector("#pl-search");
        if (plInp) {
          plInp.addEventListener("input", function () {
            var pos = plInp.selectionStart;
            parlayLogFilter.query = plInp.value;
            renderAll();
            var nextInp = root.querySelector("#pl-search");
            if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch (e) {} }
          });
        }
      }

      renderAll();
    }

    if (window.PARLAY_LOG_DATA) {
      hydrate(window.PARLAY_LOG_DATA);
    } else {
      fetch("parlays-data.json?v=" + Date.now())
        .then(function (r) { return r.json(); })
        .then(hydrate)
        .catch(function () { root.innerHTML = '<p class="muted">Could not load parlay log data.</p>'; });
    }
  }
  window.bbMountParlaysPage = mountParlaysPage;
})();
