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
    U3: "NFL prop EV floor (Dec 28, superseded for Price A/B by U5 on Dec 30): legacy >= +3.0% FanDuel EV floor for NFL player props.",
    U4: "Lineup context (Dec 29): checks the player's hit rate in past games matching tonight's lineup (rotation teammates out or returning). Below the FanDuel break-even with 3+ such games, or more than 10 points below with 2, drops one grade; fewer than 2 matching games is tagged thin and not downgraded.",
    "R-SC": "Sharp consensus for high-hold props (Dec 29): when Pinnacle's prop hold is above 5%, the one-grade drop is waived only if a second low-hold source (Kalshi) gives a consensus fair and FanDuel is +EV against Pinnacle's fair, the consensus fair and the more conservative of the two. Otherwise the drop stays.",
    U5: "Losing-market EV floor (Dec 30, supersedes U3 for Price A/B): moneylines (all sports) and NFL player props (main and alt) require at least +4.5% FanDuel EV at the conservative fair to reach Price A/B; otherwise Price grade is capped at C (cannot clear).",
    U6: "High-hold prop discount (Dec 30): when Pinnacle's hold on a player prop exceeds 6.0%, the conservative fair probability is discounted by 0.5x the excess hold (e.g. -0.50 pp at 7.0% hold) and must still show at least +4.0% FanDuel EV to reach Price A/B; otherwise Price grade is capped at C.",
    "R-CAL": "Empirical calibration shrink (Dec 30): applies a downward-only Empirical-Bayes shrink fitted from our settled non-WATCH track record (only buckets with n >= 25 and actual hit rate below predicted, capped at -2.5 pp; hot buckets are never inflated). Calibrated FanDuel EV must stay above 0% to reach Price A/B.",
    "R-BET": "Bettable-only policy (Dec 30): only CLEARED picks (Price A/B and Sports Scout News A/B) are bettable. GAUGE is not a bet / info only (tracked separately). When nothing clears, the default answer is pass; any parlay using non-CLEARED legs is explicitly labeled a lean."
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
    return safe.replace(/\b((?:B04|B[1-9]|B[12]\d|B3[0-4]|R[1-9]|R1\d|R2[0-3]|U[1-6]|R-SC|R-CAL|R-BET))\b/g, function (m) {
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
    var m = s.match(/([+-]?\d{3,})/);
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
        rules: extractRuleCodes({ rationale: b.why || "", rules: b.rules || [] }),
        steam: b.steam || null,
        steamDir: b.steamDir || null,
        uGates: b.uGates || null,
        team: b.team || null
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
          market: c.market || null,
          rules: extractRuleCodes(c),
          steam: c.steam || null,
          steamDir: c.steamDir || null,
          uGates: c.uGates || null,
          team: c.team || null
        });
      });
    });

    return items;
  }


  // ---- ADDITION (Dec 28, 2026, Phase 2): Steam badges (Open -> Current) and U1-U3 gate badges ----
  function fmtAmNum(a) {
    if (a == null || !isFinite(a)) return "n/a";
    var n = Math.round(a);
    return n > 0 ? "+" + n : String(n);
  }
  function fmtLineNum(x) {
    if (x == null || !isFinite(x)) return "";
    return (Math.round(x * 10) / 10).toString();
  }
  function steamBadge(it) {
    var st = it.steam;
    if (!st || !st.lineMove) return "";
    var lm = st.lineMove;
    var dir = String(it.steamDir || st.steamDir || "");
    var openTxt = (lm.openLine != null ? fmtLineNum(lm.openLine) + " " : "") + fmtAmNum(lm.openPrice);
    var curTxt = (lm.currentLine != null ? fmtLineNum(lm.currentLine) + " " : "") + fmtAmNum(lm.currentPrice);
    var cls = "steam-flat", label = "Flat", tip = "";
    if (dir === "no_open") {
      cls = "steam-none"; label = "Open recorded";
      tip = "First seen on this slate. This snapshot is the open; movement shows after a later refresh. Nothing is estimated.";
      return '<span class="steam-badge ' + cls + '" tabindex="0" title="' + esc(tip) + '">Open ' + esc(curTxt) + ' · ' + label + '</span>';
    }
    if (dir === "with_us") { cls = "steam-with"; label = "Steaming With"; }
    else if (dir === "with_us_minor") { cls = "steam-with"; label = "Moved toward (minor)"; }
    else if (dir === "against_us") { cls = "steam-against"; label = st.gradeDropped ? "Steaming Against (−1 grade)" : "Steaming Against"; }
    else if (dir === "against_us_minor") { cls = "steam-against-minor"; label = "Moved against (minor)"; }
    var bits = [];
    if (lm.openFairPct != null && lm.currentFairPct != null) bits.push("Pinnacle fair " + Number(lm.openFairPct).toFixed(1) + "% → " + Number(lm.currentFairPct).toFixed(1) + "%");
    if (st.pinnacleTag) bits.push(st.pinnacleTag);
    tip = "Open " + openTxt + " → Current " + curTxt + (bits.length ? " · " + bits.join(" · ") : "") +
      ". Dec 5 rule: a line move of 1.0+ or a FanDuel price 15+ cents worse against the pick drops one letter grade.";
    return '<span class="steam-badge ' + cls + '" tabindex="0" title="' + esc(tip) + '">Open ' + esc(openTxt) + ' → Now ' + esc(curTxt) + ' · ' + esc(label) + '</span>';
  }
  function uGateBadges(it) {
    var u = it.uGates;
    if (!u) return "";
    var out = [];
    function chip(code, state, text, tip) {
      return '<span class="ugate-badge ug-' + state + '" tabindex="0" title="' + esc(tip || "") + '">' + code + " " + esc(text) + "</span>";
    }
    var u1 = u.u1 || {};
    if (u1.applicable) {
      if (u1.needs_data) out.push(chip("U1", "na", "usage n/a", u1.reason));
      else out.push(chip("U1", u1.passed ? "pass" : "fail", u1.passed ? "usage ok" : "low usage", u1.reason + (u1.usageSource ? " · " + u1.usageSource : "")));
    }
    var u2 = u.u2 || {};
    if (u2.applicable) out.push(chip("U2", u2.passed === false ? "fail" : (u2.was_capped ? "cap" : "pass"), u2.was_capped ? "model capped" : "model ok",
      "Model fair " + (u2.raw_model_fair != null ? (u2.raw_model_fair * 100).toFixed(1) + "%" : "n/a") + " vs market " + (u2.market_fair != null ? (u2.market_fair * 100).toFixed(1) + "%" : "n/a") + (u2.was_capped ? "; capped at market + 3.0 pp" : "")));
    var u3 = u.u3 || {};
    if (u3.is_nfl_prop) out.push(chip("U3", u3.passed === false ? "fail" : "pass", u3.passed === false ? "EV < +3%" : "EV ≥ +3%", u3.reason));
    if (u.downgraded) out.push('<span class="ugate-badge ug-fail" title="' + esc("Downgraded from " + u.tierBefore) + '">Downgraded from ' + esc(u.tierBefore) + "</span>");
    return out.join(" ");
  }
  function steamBucket(it) {
    var d = String(it.steamDir || (it.steam && it.steam.steamDir) || "");
    if (d.indexOf("against") === 0) return "against";
    if (d.indexOf("with") === 0) return "with";
    if (d === "flat") return "flat";
    return "none";
  }
  // ---- 1. Main Board Filter Bar + Active Slate Explorer ----
  var boardFilterState = { sport: "ALL", tier: "ALL", lineType: "ALL", steam: "ALL", query: "" };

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
      (steamBadge(it) || uGateBadges(it) ? '<div class="bb-badge-row">' + steamBadge(it) + " " + uGateBadges(it) + "</div>" : "") +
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
        if (boardFilterState.steam !== "ALL" && steamBucket(it) !== boardFilterState.steam) return false;
        if (q) {
          var hay = (it.prop + " " + it.player + " " + it.game + " " + it.sport + " " + it.tier + " " + it.rationale).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      if (data.date === "2026-12-29" || data.date === "2026-12-30") {
        var marketOrder = function (it) {
          if (it.market === "ML" || it.market === "ML3") return 0;
          if (it.market === "PROP") return 2;
          if (it.market === "SPREAD" || it.market === "TOTAL") return 1;
          return 3;
        };
        filtered = filtered.map(function (it, i) { return { it: it, i: i }; })
          .sort(function (a, b) { return marketOrder(a.it) - marketOrder(b.it) || a.i - b.i; })
          .map(function (x) { return x.it; });
      }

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

      var steamPills = [["ALL", "All moves"], ["with", "Steaming with"], ["against", "Against us"], ["flat", "Flat"], ["none", "Open only"]].map(function (t) {
        var active = boardFilterState.steam === t[0] ? " is-active" : "";
        return '<button type="button" class="bb-pill' + active + '" data-f-steam="' + esc(t[0]) + '">' + esc(t[1]) + "</button>";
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
          '<div class="bb-filter-group"><span class="bb-filter-lbl">Steam</span><div class="bb-pills">' + steamPills + "</div></div>" +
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
      host.querySelectorAll("[data-f-steam]").forEach(function (btn) {
        btn.addEventListener("click", function () { boardFilterState.steam = btn.getAttribute("data-f-steam"); paint(); });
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
      var updated = html.replace(/\b((?:B04|B[1-9]|B[12]\d|B3[0-4]|R[1-9]|R1\d|R2[0-3]|U[1-4]|R-SC))\b/g, function (m) {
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

  // ---- ADDITION (Dec 28, 2026, Phase 2): FanDuel Profit Boost + SGP correlation calculator ----
  // Correlation priors match quantlib.py RHO_DEFAULT: same_player +0.50, teammates_same_stat -0.10, same_game_other +0.08.
  var RHO = { same_player: 0.50, teammates: -0.10, opponents: 0.08, same_game_unknown: 0.08, different_games: 0 };

  function boostedDecimal(dec, boostPct) {
    if (dec == null) return null;
    var b = Math.max(0, Number(boostPct) || 0) / 100;
    return 1 + (dec - 1) * (1 + b);
  }

  function legSide(leg) {
    var prop = String(leg.prop || "");
    var player = String(leg.player || "");
    var rest = player && prop.indexOf(player + " ") === 0 ? prop.slice(player.length + 1).trim() : prop;
    if (/^(Over|Under)\b/i.test(rest) && !player) return "total";
    if (/^ML\b/i.test(rest)) return "team";
    if (/^[+\-\u2212]\d/.test(rest)) return "team";
    return "player";
  }
  function marketKeyOf(leg) {
    var prop = String(leg.prop || "");
    var player = String(leg.player || "");
    var rest = player && prop.indexOf(player + " ") === 0 ? prop.slice(player.length + 1) : prop;
    return normKey(rest.replace(/\b\d+(\.\d+)?\+?/g, " ").replace(/\b(over|under)\b/gi, " ").replace(/\(.*?\)/g, " "));
  }
  function sameDuplicate(a, b) {
    return normKey(a.player) === normKey(b.player) && marketKeyOf(a) === marketKeyOf(b);
  }
  function pairRelation(a, b) {
    if (!a.gameKey || !b.gameKey || a.gameKey !== b.gameKey) return { rel: "different_games", rho: RHO.different_games };
    if (normKey(a.player) && normKey(a.player) === normKey(b.player)) return { rel: "same_player", rho: RHO.same_player };
    var ta = a.team ? normKey(a.team) : (legSide(a) === "team" ? normKey(a.player) : null);
    var tb = b.team ? normKey(b.team) : (legSide(b) === "team" ? normKey(b.player) : null);
    if (ta && tb) return ta === tb ? { rel: "teammates", rho: RHO.teammates } : { rel: "opponents", rho: RHO.opponents };
    return { rel: "same_game_unknown", rho: RHO.same_game_unknown };
  }
  function relLabel(rel) {
    return { same_player: "same player (+0.50)", teammates: "teammates (−0.10)", opponents: "same-game opponents (+0.08)",
      same_game_unknown: "same game, teams not listed (+0.08 same-game prior)", different_games: "different games (0)" }[rel] || rel;
  }

  // Deterministic RNG + normal helpers for an in-browser Gaussian copula
  function mulberry32(seed) {
    var t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      var r = t;
      r = Math.imul(r ^ (r >>> 15), r | 1);
      r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randNormal(rng) {
    var u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function invNorm(p) {
    // Acklam's approximation
    var a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    var b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    var c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    var d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    var pl = 0.02425, q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p <= 1 - pl) { q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  function cholJS(A) {
    var n = A.length, L = [], i, j, k;
    for (i = 0; i < n; i++) L.push(new Array(n).fill(0));
    for (i = 0; i < n; i++) {
      for (j = 0; j <= i; j++) {
        var sum = 0;
        for (k = 0; k < j; k++) sum += L[i][k] * L[j][k];
        if (i === j) {
          var v = A[i][i] - sum;
          if (v <= 1e-12) return null;
          L[i][j] = Math.sqrt(v);
        } else L[i][j] = (A[i][j] - sum) / L[j][j];
      }
    }
    return L;
  }
  function copulaJointJS(probs, rho, n, seed) {
    var k = probs.length;
    var L = cholJS(rho);
    if (!L) { // shrink toward identity until positive definite
      for (var f = 0.95; f > 0 && !L; f -= 0.05) {
        var B = rho.map(function (row, i) { return row.map(function (v, j) { return i === j ? 1 : v * f; }); });
        L = cholJS(B);
      }
      if (!L) return null;
    }
    var rng = mulberry32(seed || 7);
    var cut = probs.map(function (p) { return invNorm(Math.min(Math.max(p, 1e-6), 1 - 1e-6)); });
    var hit = 0;
    for (var t = 0; t < n; t++) {
      var z = [], i, j;
      for (i = 0; i < k; i++) z.push(randNormal(rng));
      var ok = true;
      for (i = 0; i < k; i++) {
        var x = 0;
        for (j = 0; j <= i; j++) x += L[i][j] * z[j];
        if (!(x < cut[i])) { ok = false; break; }
      }
      if (ok) hit++;
    }
    return hit / n;
  }
  function correlatedFair(selected) {
    var k = selected.length;
    var probs = selected.map(function (x) { return x.fairProb; });
    if (probs.some(function (p) { return p == null; })) return { joint: null, pairs: [] };
    var rho = [], pairs = [];
    for (var i = 0; i < k; i++) {
      rho.push(new Array(k).fill(0));
      rho[i][i] = 1;
    }
    for (var a = 0; a < k; a++) {
      for (var b = a + 1; b < k; b++) {
        var pr = pairRelation(selected[a], selected[b]);
        rho[a][b] = rho[b][a] = pr.rho;
        if (pr.rel !== "different_games") pairs.push({ a: selected[a].prop, b: selected[b].prop, rel: pr.rel, rho: pr.rho });
      }
    }
    var ind = probs.reduce(function (acc, p) { return acc * p; }, 1);
    if (!pairs.length) return { joint: ind, independent: ind, pairs: pairs };
    var joint = k === 1 ? probs[0] : copulaJointJS(probs, rho, 40000, 7);
    return { joint: joint, independent: ind, pairs: pairs };
  }
  window.bbParlayMath = { boostedDecimal: boostedDecimal, correlatedFair: correlatedFair, pairRelation: pairRelation, copulaJointJS: copulaJointJS };
  var builderState = { targetLegs: 2, selectedIds: [], mode: "cross", boost: 0, customBoost: "" };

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
        var sgpMode = builderState.mode === "sgp";
        var corr = selected.length ? correlatedFair(selected) : { joint: null, pairs: [] };
        var corrFair = corr.joint;
        var usedFair = sgpMode && corrFair != null ? corrFair : combFair;
        var boostPct = Math.max(0, Number(builderState.boost) || 0);
        var boostDec = combDec ? boostedDecimal(combDec, boostPct) : null;
        var boostAm = boostDec ? decToAm(boostDec) : null;
        var boostBe = boostDec ? 1 / boostDec : null;
        var boostEv = (boostDec && usedFair != null) ? (usedFair * boostDec - 1) * 100 : null;
        var plainEvUsed = (combDec && usedFair != null) ? (usedFair * combDec - 1) * 100 : null;

        var builderSummaryHtml = selected.length
          ? '<div class="pb-slip-stats">' +
              '<div class="pb-stat"><span>Combined FD Odds</span><strong>' + esc(fmtAm(combAm)) + "</strong><small>" + combDec.toFixed(2) + "x dec</small></div>" +
              '<div class="pb-stat"><span>Indep. Fair Chance</span><strong>' + (combFair != null ? (combFair * 100).toFixed(1) + "%" : "—") + "</strong><small>BE " + (beProb != null ? (beProb * 100).toFixed(1) + "%" : "—") + "</small></div>" +
              '<div class="pb-stat"><span>Combined EV</span><strong class="' + (combEv != null && combEv > 0 ? "up" : "down") + '">' + (combEv != null ? (combEv >= 0 ? "+" : "") + combEv.toFixed(1) + "%" : "—") + "</strong><small>Skip below " + esc(fmtAm(minAm)) + "</small></div>" +
            "</div>" +
            '<div class="pb-slip-stats pb-slip-stats-boost" id="pb-boost-stats">' +
              (sgpMode ? '<div class="pb-stat"><span>Correlated Fair %</span><strong id="pb-corr-fair">' + (corrFair != null ? (corrFair * 100).toFixed(1) + "%" : "—") + "</strong><small>Gaussian copula, 40k draws, seed 7</small></div>" +
                '<div class="pb-stat"><span>Independent Fair %</span><strong id="pb-ind-fair">' + (combFair != null ? (combFair * 100).toFixed(1) + "%" : "—") + "</strong><small>product of leg fairs</small></div>" : "") +
              '<div class="pb-stat"><span>Boosted Odds' + (boostPct ? " (+" + boostPct + "%)" : "") + '</span><strong id="pb-boost-odds">' + esc(fmtAm(boostPct ? boostAm : combAm)) + "</strong><small>" + (boostDec ? boostDec.toFixed(2) + "x dec" : "") + (boostPct ? "" : " · no boost") + "</small></div>" +
              '<div class="pb-stat"><span>Boosted Break-even</span><strong id="pb-boost-be">' + (boostBe != null ? (boostBe * 100).toFixed(1) + "%" : "—") + "</strong><small>" + (beProb != null ? "unboosted " + (beProb * 100).toFixed(1) + "%" : "") + "</small></div>" +
              '<div class="pb-stat"><span>Boosted EV %</span><strong id="pb-boost-ev" class="' + (boostEv != null && boostEv > 0 ? "up" : "down") + '">' + (boostEv != null ? (boostEv >= 0 ? "+" : "") + boostEv.toFixed(1) + "%" : "—") + "</strong><small>" + (sgpMode ? "uses correlated fair" : "uses independent fair") + (plainEvUsed != null && boostPct ? " · unboosted " + (plainEvUsed >= 0 ? "+" : "") + plainEvUsed.toFixed(1) + "%" : "") + "</small></div>" +
            "</div>" +
            (sgpMode ? '<p class="pb-corr-note" id="pb-corr-pairs">' + (corr.pairs && corr.pairs.length ? "Correlation used: " + corr.pairs.map(function (p) { return esc(p.a) + " × " + esc(p.b) + " = " + esc(relLabel(p.rel)); }).join("; ") : "All selected legs are in different games (correlation 0), so correlated fair equals independent fair.") + " SGP prices shown are multiplied leg prices, not a FanDuel SGP quote.</p>" : "") +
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
              var dupLeg = !isSel && sgpMode && selected.some(function (x) { return sameDuplicate(x, leg); });
              var atMax = !isSel && selected.length >= builderState.targetLegs;
              var blockReason = sgpMode
                ? (dupLeg ? "Blocked: identical player + market" : (atMax ? "Ticket full (" + builderState.targetLegs + " legs)" : ""))
                : (samePlayer ? "Blocked: repeated player" : (sameGame ? "Blocked (B32): same-game correlation" : (atMax ? "Ticket full (" + builderState.targetLegs + " legs)" : "")));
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
              '<div><h2>Interactive Parlay Builder</h2><p class="muted">Build a 2-leg or 3-leg research ticket from the active board. Zero repeated players &amp; zero same-game correlation (' + renderRuleChip("B32") + ') enforced live in Cross-Game mode; SGP mode allows same-game legs and prices the correlation.</p></div>' +
              '<div class="bb-pills">' +
                '<button type="button" class="bb-pill' + (builderState.targetLegs === 2 ? " is-active" : "") + '" data-pb-size="2">2-Leg</button>' +
                '<button type="button" class="bb-pill' + (builderState.targetLegs === 3 ? " is-active" : "") + '" data-pb-size="3">3-Leg</button>' +
              "</div>" +
            "</div>" +
            '<div class="pb-controls" id="pb-controls">' +
              '<div class="bb-filter-group"><span class="bb-filter-lbl">Mode</span><div class="bb-pills">' +
                '<button type="button" class="bb-pill' + (!sgpMode ? " is-active" : "") + '" data-pb-mode="cross">Cross-Game Only (Zero Correlation)</button>' +
                '<button type="button" class="bb-pill' + (sgpMode ? " is-active" : "") + '" data-pb-mode="sgp">Allow SGP (Correlated)</button>' +
              "</div></div>" +
              '<div class="bb-filter-group"><span class="bb-filter-lbl">FanDuel Profit Boost</span><div class="bb-pills">' +
                [0, 25, 30, 50].map(function (b) {
                  var active = !builderState.customBoost && boostPct === b ? " is-active" : "";
                  return '<button type="button" class="bb-pill' + active + '" data-pb-boost="' + b + '">' + (b === 0 ? "No boost" : b + "%") + "</button>";
                }).join("") +
                '<label class="pb-custom-boost">Custom <input id="pb-boost-custom" type="number" min="0" max="200" step="1" inputmode="decimal" placeholder="%" value="' + esc(builderState.customBoost) + '" /> %</label>' +
              "</div></div>" +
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
        root.querySelectorAll("[data-pb-mode]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var m = btn.getAttribute("data-pb-mode");
            builderState.mode = m;
            if (m === "cross") {
              // Drop legs that would break the cross-game rules (same game or repeated player).
              var kept = [], games = {}, players = {};
              builderState.selectedIds.forEach(function (id) {
                var leg = boardLegs.find(function (x) { return x.id === id; });
                if (!leg) return;
                if (leg.gameKey && games[leg.gameKey]) return;
                if (leg.player && players[normKey(leg.player)]) return;
                kept.push(id);
                if (leg.gameKey) games[leg.gameKey] = true;
                if (leg.player) players[normKey(leg.player)] = true;
              });
              builderState.selectedIds = kept;
            }
            renderAll();
          });
        });
        root.querySelectorAll("[data-pb-boost]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            builderState.boost = parseFloat(btn.getAttribute("data-pb-boost")) || 0;
            builderState.customBoost = "";
            renderAll();
          });
        });
        var customBoost = root.querySelector("#pb-boost-custom");
        if (customBoost) {
          customBoost.addEventListener("input", function () {
            var v = customBoost.value;
            builderState.customBoost = v;
            builderState.boost = v === "" ? 0 : Math.max(0, Math.min(200, parseFloat(v) || 0));
            var pos = customBoost.selectionStart;
            renderAll();
            var again = root.querySelector("#pb-boost-custom");
            if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
          });
        }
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
