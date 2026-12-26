"use strict";

var BUILTIN_ENGINES = {
  g:    ["Google",      "https://www.google.com/search?q="],
  bd:   ["百度",        "https://www.baidu.com/s?wd="],
  bing: ["Bing",        "https://www.bing.com/search?q="],
  ddg:  ["DuckDuckGo",  "https://duckduckgo.com/?q="],
  gh:   ["GitHub",      "https://github.com/search?q="],
  so:   ["StackOverflow", "https://stackoverflow.com/search?q="],
  npm:  ["npm",         "https://www.npmjs.com/search?q="],
  bili: ["哔哩哔哩",    "https://search.bilibili.com/all?keyword="],
  zh:   ["知乎",        "https://www.zhihu.com/search?type=content&q="],
  yt:   ["YouTube",     "https://www.youtube.com/results?search_query="],
  ydx:  ["Yandex",      "https://yandex.com/search/?text="],
  // /search?word= 无论带什么参数都返回 400，/tags/ 才是现在的入口
  px:   ["pixiv",       "https://www.pixiv.net/tags/%s"],
  iw:   ["iwara",       "https://www.iwara.tv/search?query=%s"]
};

// 运行时的合并表（内置 + 自定义），syncEngines() 会整体重建
var ENGINES = BUILTIN_ENGINES;
var DEFAULT_ENGINE = "g";
var MAX_ROWS = 40;

var $input = document.getElementById("q");
var $panel = document.getElementById("panel");
var $list = document.getElementById("list");
var $chipsWrap = document.getElementById("chips-wrap");
var $chips = document.getElementById("chips");
var $chipLabel = document.getElementById("chip-label");
var $chipsToggle = document.getElementById("chips-toggle");
var $chipsTri = document.getElementById("chips-tri");
var $veil = document.getElementById("veil");
var $veilText = document.getElementById("veil-text");
var $lock = document.getElementById("lock");
var $engine = document.getElementById("engine");
var $engineName = document.getElementById("engine-name");
var $engineMenu = document.getElementById("engine-menu");
var $bangs = document.getElementById("bangs");
var $go = document.getElementById("go");
var $gear = document.getElementById("gear");
var $settings = document.getElementById("settings");
var $pickWall = document.getElementById("pick-wall");
var $clearWall = document.getElementById("clear-wall");
var $wallName = document.getElementById("wall-name");
var $wallDim = document.getElementById("wall-dim");
var $swClock = document.getElementById("sw-clock");
var $swSecs = document.getElementById("sw-secs");
var $swBlur = document.getElementById("sw-blur");
var $swClosed = document.getElementById("sw-closed");
var $engineSel = document.getElementById("engine-sel");
var $themeSlider = document.getElementById("theme-slider");
var $customList = document.getElementById("engine-custom-list");
var $engineNameIn = document.getElementById("engine-name-in");
var $engineUrlIn = document.getElementById("engine-url-in");
var $engineAddBtn = document.getElementById("engine-add-btn");
var $segPill = document.getElementById("seg-pill");
var $bg = document.getElementById("bg");
var $bgv = document.getElementById("bgv");
var $bgi = document.getElementById("bgi");
var $clock = document.getElementById("clock");
var $timer = document.getElementById("timer");

var data = { items: [], closed: [], frequent: [] };
var view = [];
var sel = 0;

var ENGINE_KEYS = Object.keys(ENGINES);
var currentEngine = DEFAULT_ENGINE;
var menuOpen = false;
var chipsOpen = false;
var hard = false;
var bangOpen = false;
var bangIdx = 0;
var bangList = [];
var expandedGroups = new Set();

var THEME_ORDER = ["light", "auto", "dark"];
var themeAnimTimer = null;

var SETTINGS_DEFAULTS = {
  theme: "auto",
  engines: [],
  clock: true, seconds: false, dim: 55, blurOnBlur: true, showClosed: true,
  wall: null
};
var settings = Object.assign({}, SETTINGS_DEFAULTS);
var wallUrl = null;

/* ---------------- 基础工具 ---------------- */

function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}

function normUrl(u) {
  if (!u) return "";
  var s = u.replace(/#.*$/, "");
  try {
    var x = new URL(s);
    return (x.host + x.pathname + x.search).toLowerCase();
  } catch (e) {
    return s.toLowerCase();
  }
}

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
}

// chrome.sessions 的 lastModified 历史上用过秒，现在部分版本仍是秒；
// 按量级判断，1e11 毫秒 = 1973 年，秒级时间戳永远在它之下。
function toMs(v) {
  var n = Number(v) || 0;
  if (n <= 0) return 0;
  return n < 1e11 ? n * 1000 : n;
}

function timeAgo(ts) {
  if (!ts) return "";
  var min = Math.floor((Date.now() - ts) / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return min + " 分钟前";
  var h = Math.floor(min / 60);
  if (h < 24) return h + " 小时前";
  var d = Math.floor(h / 24);
  if (d === 1) return "昨天";
  if (d < 30) return d + " 天前";
  var mo = Math.floor(d / 30);
  return mo < 12 ? mo + " 个月前" : "很久以前";
}

function fmtDur(sec) {
  var h = Math.floor(sec / 3600);
  var m = Math.floor((sec % 3600) / 60);
  var s = sec % 60;
  var out = [];
  if (h) out.push(h + " 小时");
  if (m) out.push(m + " 分钟");
  if (s || !out.length) out.push(s + " 秒");
  return out.join(" ");
}

function fmtNum(v) {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1e8) / 1e8);
}

function toast(msg) {
  var t = el("div", null, msg);
  t.style.cssText = "position:fixed;left:50%;bottom:64px;transform:translateX(-50%);" +
    "padding:7px 14px;border-radius:999px;font-size:12.5px;pointer-events:none;" +
    "background:rgba(20,22,28,.88);color:#fff;opacity:0;transition:opacity .18s ease;z-index:9";
  document.body.appendChild(t);
  requestAnimationFrame(function () { t.style.opacity = "1"; });
  setTimeout(function () {
    t.style.opacity = "0";
    setTimeout(function () { t.remove(); }, 220);
  }, 1100);
}

function copy(text, msg) {
  navigator.clipboard.writeText(text).then(function () { toast(msg); }).catch(function () {});
}

/* ---------------- 模糊匹配 ---------------- */

function fuzzy(q, text) {
  var t = (text || "").toLowerCase();
  if (!q) return 0;
  var qi = 0, score = 0, streak = 0, last = -2;
  for (var i = 0; i < t.length && qi < q.length; i++) {
    if (t.charAt(i) !== q.charAt(qi)) continue;
    score += 2;
    if (i === last + 1) { streak += 1; score += streak * 3; } else { streak = 0; }
    if (i === 0 || /[\s\-_/.:?&=#]/.test(t.charAt(i - 1))) score += 6;
    last = i;
    qi += 1;
  }
  if (qi < q.length) return -1;
  score -= Math.min(14, Math.max(0, t.length - q.length) * 0.2);
  return Math.max(1, score);
}

function recency(ts) {
  if (!ts) return 0;
  var days = (Date.now() - ts) / 86400000;
  return 45 * Math.exp(-days / 7);
}

/* ---------------- 内置计算器（无 eval，符合 MV3 CSP） ---------------- */

var PREC = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2, "^": 3 };

function tokenize(s) {
  var out = [];
  var num = "";
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if ((c >= "0" && c <= "9") || c === ".") { num += c; continue; }
    if ("+-*/%^()".indexOf(c) >= 0) {
      if (num) { out.push(num); num = ""; }
      out.push(c);
      continue;
    }
    if (c === " ") continue;
    return null;
  }
  if (num) out.push(num);
  if (!out.length) return null;
  var fixed = [];
  for (var j = 0; j < out.length; j++) {
    var tk = out[j];
    var prev = fixed.length ? fixed[fixed.length - 1] : null;
    if (tk === "-" && (prev === null || prev === "(" || "+-*/%^".indexOf(prev) >= 0)) fixed.push("0");
    fixed.push(tk);
  }
  return fixed;
}

function toRPN(tokens) {
  var out = [], ops = [];
  for (var i = 0; i < tokens.length; i++) {
    var tk = tokens[i];
    if (PREC[tk] === undefined && tk !== "(" && tk !== ")") { out.push(tk); continue; }
    if (tk === "(") { ops.push(tk); continue; }
    if (tk === ")") {
      while (ops.length && ops[ops.length - 1] !== "(") out.push(ops.pop());
      if (!ops.length) return null;
      ops.pop();
      continue;
    }
    while (ops.length && ops[ops.length - 1] !== "(" &&
           PREC[ops[ops.length - 1]] >= PREC[tk] && tk !== "^") out.push(ops.pop());
    ops.push(tk);
  }
  while (ops.length) {
    var o = ops.pop();
    if (o === "(") return null;
    out.push(o);
  }
  return out;
}

function evalRPN(rpn) {
  var st = [];
  for (var i = 0; i < rpn.length; i++) {
    var tk = rpn[i];
    if (PREC[tk] === undefined) { st.push(parseFloat(tk)); continue; }
    if (st.length < 2) return null;
    var b = st.pop(), a = st.pop(), r;
    if (tk === "+") r = a + b;
    else if (tk === "-") r = a - b;
    else if (tk === "*") r = a * b;
    else if (tk === "/") r = b === 0 ? NaN : a / b;
    else if (tk === "%") r = a % b;
    else r = Math.pow(a, b);
    st.push(r);
  }
  if (st.length !== 1 || !isFinite(st[0])) return null;
  return st[0];
}

function calc(expr) {
  try {
    var tk = tokenize(expr);
    if (!tk) return null;
    var rpn = toRPN(tk);
    if (!rpn) return null;
    return evalRPN(rpn);
  } catch (e) { return null; }
}

function isMath(q) {
  if (!/^[\d\s+\-*/().%^]+$/.test(q)) return false;
  if (!/[+\-*/%^]/.test(q) && q.indexOf("(") < 0) return false;
  if (!/\d/.test(q)) return false;
  if (/^\d{4}-\d{1,2}(-\d{1,2})?$/.test(q)) return false;
  return true;
}

/* ---------------- 倒计时解析 ---------------- */

function parseTimer(s) {
  var t = s.toLowerCase().replace(/\s+/g, "");
  if (!t) return null;
  var total = 0, hit = false;
  var rest = t.replace(/(\d+(?:\.\d+)?)(h|m|s)?/g, function (all, n, u) {
    hit = true;
    var v = parseFloat(n);
    if (u === "h") total += v * 3600;
    else if (u === "s") total += v;
    else total += v * 60;
    return "";
  });
  if (!hit || rest !== "") return null;
  total = Math.round(total);
  return total > 0 && total < 86400 ? total : null;
}

function isTimerCmd(q) { return /^(?:t|timer)\s+\S/i.test(q); }

/* ---------------- 数据加载 ---------------- */

function blocked(url) {
  return /^(chrome|chrome-extension|devtools|edge|about|javascript|data|view-source):/i.test(url || "");
}

function flattenBookmarks(nodes, out) {
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (n.url) out.push(n);
    if (n.children && n.children.length) flattenBookmarks(n.children, out);
  }
  return out;
}

function treeFromSessions(sess, sink) {
  var closed = [];
  for (var s = 0; s < sess.length; s += 1) {
    var e = sess[s];
    var ts = toMs(e.lastModified);

    if (e.tab && e.tab.url && !blocked(e.tab.url)) {
      closed.push({ kind: "tab", url: e.tab.url, title: e.tab.title || e.tab.url, sessionId: e.tab.sessionId, ts: ts });
      if (sink) sink(e.tab);
      continue;
    }

    if (e.window && e.window.tabs && e.window.tabs.length) {
      var kids = [];
      for (var w = 0; w < e.window.tabs.length; w += 1) {
        var ct = e.window.tabs[w];
        if (!ct.url || blocked(ct.url)) continue;
        kids.push({ url: ct.url, title: ct.title || ct.url, sessionId: ct.sessionId });
        if (sink) sink(ct);
      }
      if (kids.length === 1) {
        closed.push({ kind: "tab", url: kids[0].url, title: kids[0].title, sessionId: kids[0].sessionId, ts: ts });
      } else if (kids.length > 1) {
        closed.push({ kind: "group", sessionId: e.window.sessionId, tabs: kids, ts: ts });
      }
    }
  }
  return closed.slice(0, 8);
}

async function loadAll() {
  var since = Date.now() - 1000 * 60 * 60 * 24 * 180;
  var res = await Promise.all([
    chrome.history.search({ text: "", startTime: since, maxResults: 5000 }).catch(function () { return []; }),
    chrome.bookmarks.getTree().catch(function () { return []; }),
    chrome.tabs.query({}).catch(function () { return []; }),
    chrome.sessions.getRecentlyClosed({ maxResults: 25 }).catch(function () { return []; })
  ]);
  var hist = res[0], tree = res[1], tabs = res[2], sess = res[3];

  var map = new Map();
  function upsert(url) {
    if (!url || blocked(url)) return null;
    var key = normUrl(url);
    var it = map.get(key);
    if (!it) {
      it = { url: url, key: key, title: "", ts: 0, visits: 0, prio: 0, src: {} };
      map.set(key, it);
    }
    return it;
  }

  for (var i = 0; i < hist.length; i++) {
    var h = hist[i];
    var it = upsert(h.url);
    if (!it) continue;
    if (!it.title) it.title = h.title || "";
    it.ts = Math.max(it.ts, h.lastVisitTime || 0);
    it.visits += h.visitCount || 1;
  }

  var bms = flattenBookmarks(tree, []);
  for (var b = 0; b < bms.length; b++) {
    var ib = upsert(bms[b].url);
    if (!ib) continue;
    if (!ib.title) ib.title = bms[b].title || "";
    ib.prio = Math.max(ib.prio, 12);
    ib.src.bm = true;
  }

  var openKeys = new Set();
  for (var t = 0; t < tabs.length; t++) {
    var tb = tabs[t];
    var itt = upsert(tb.url);
    if (!itt) continue;
    itt.title = tb.title || itt.title;
    itt.prio = Math.max(itt.prio, 26);
    itt.src.tab = true;
    itt.tabId = tb.id;
    itt.windowId = tb.windowId;
    itt.ts = Math.max(itt.ts, Date.now());
    openKeys.add(itt.key);
  }

  function rememberClosed(ct) {
    var ic = upsert(ct.url);
    if (!ic) return;
    if (!ic.title) ic.title = ct.title || "";
    ic.prio = Math.max(ic.prio, 14);
    ic.src.closed = true;
    if (ic.sessionId === undefined && !ic.src.tab) ic.sessionId = ct.sessionId;
  }

  var closed = treeFromSessions(sess, rememberClosed);

  var cutoff = Date.now() - 1000 * 60 * 60 * 24 * 30;
  var frequent = Array.from(map.values())
    .filter(function (x) { return x.ts > cutoff && !x.src.tab; })
    .sort(function (a, b) { return (b.visits * 1000000 + b.ts) - (a.visits * 1000000 + a.ts); })
    .slice(0, 8);

  return {
    items: Array.from(map.values()),
    closed: closed.slice(0, 8),
    frequent: frequent
  };
}

/* ---------------- 视图构建 ---------------- */

function engineFor(raw) {
  var m = raw.match(/^[!！]([a-z]+)\s+([\s\S]+)$/i);
  if (m && ENGINES[m[1].toLowerCase()]) {
    return { key: m[1].toLowerCase(), term: m[2].trim() };
  }
  return { key: currentEngine, term: raw };
}

function looksLikeUrl(q) {
  if (!q || /\s/.test(q)) return false;
  if (/^https?:\/\//i.test(q)) return true;
  if (/^about:|^chrome:|^file:\/\//i.test(q)) return true;
  if (/^localhost(:\d+)?(\/|$)/i.test(q)) return true;
  if (/^[\w-]+(\.[\w-]+)+(\/|:|\?|$)/.test(q)) return true;
  return false;
}

function toUrl(q) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(q)) return q;
  if (/^(about|chrome|file|data|mailto):/i.test(q)) return q;
  if (/^localhost(:\d+)?(\/|$)/i.test(q)) return "http://" + q;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(q)) return "http://" + q;
  return "https://" + q;
}

function go(url, mod) {
  if (mod && mod.background) { chrome.tabs.create({ url: url, active: false }); return; }
  if (mod && mod.newTab) { chrome.tabs.create({ url: url }); return; }
  location.href = url;
}

// 地址里写 %s 表示关键词位置；没写就自动接在末尾
function engineUrl(base, term) {
  var t = encodeURIComponent(term);
  var s = String(base || "");
  return s.indexOf("%s") >= 0 ? s.replace(/%s/g, t) : s + t;
}

function doSearch(engineKey, term, mod) {
  var e = ENGINES[engineKey] || ENGINES[currentEngine] || ENGINES[DEFAULT_ENGINE];
  go(engineUrl(e[1], term), mod);
}

function shortQ(s) {
  return s.length > 42 ? s.slice(0, 42) + "…" : s;
}

function buildView(raw) {
  var q = raw.trim();
  var out = [];
  if (!q) return out;

  var eng = engineFor(q);
  var term = eng.term || q;
  var entry = ENGINES[eng.key];

  if (looksLikeUrl(term)) {
    var url = toUrl(term);
    out.push({
      kind: "action", glyph: "→",
      title: "打开 " + url, sub: "直接访问 · " + hostOf(url),
      run: function (mod) { go(url, mod); }
    });
  }

  if (isMath(term)) {
    var v = calc(term);
    if (v !== null) {
      var txt = fmtNum(v);
      out.push({
        kind: "action", glyph: "=",
        title: "= " + txt, sub: "回车复制结果",
        run: function () { copy(txt, "已复制 " + txt); }
      });
    }
  }

  if (isTimerCmd(term)) {
    var sec = parseTimer(term.replace(/^(?:t|timer)\s+/i, ""));
    if (sec) {
      out.push({
        kind: "action", glyph: "⏱",
        title: "倒计时 " + fmtDur(sec), sub: "回车开始 · 徽标会一直显示剩余分钟",
        run: function () { startTimer(sec); }
      });
    }
  }

  out.push({
    kind: "action", glyph: "⌕",
    title: "在 " + entry[0] + " 搜索 “" + shortQ(term) + "”",
    sub: "⇧+回车 强制搜索 · !gh / !bili 切换站点",
    run: function (mod) { doSearch(eng.key, term, mod); }
  });

  var ql = term.toLowerCase();
  var scored = [];
  for (var i = 0; i < data.items.length; i++) {
    var it = data.items[i];
    var s = fuzzy(ql, (it.title || "") + " " + it.url);
    if (s < 0) continue;
    var total = s + it.prio + recency(it.ts) + Math.log2(1 + it.visits) * 6;
    scored.push([total, it]);
  }
  scored.sort(function (a, b) { return b[0] - a[0]; });
  var lim = Math.min(scored.length, MAX_ROWS);
  for (var k = 0; k < lim; k++) out.push({ kind: "item", it: scored[k][1] });
  return out;
}

/* ---------------- 渲染 ---------------- */

function favicon(url) {
  var box = el("span", "favbox");
  // 字母兜底：绝对定位垫在底下，不参与 flex 排布，否则会把 img 挤出框外
  var letter = el("span", "fav-letter", (hostOf(url) || "?").charAt(0).toUpperCase());
  box.appendChild(letter);

  var img = document.createElement("img");
  img.alt = "";
  img.addEventListener("load", function () { letter.hidden = true; });
  img.addEventListener("error", function () { img.remove(); });
  img.src = chrome.runtime.getURL("/_favicon/?pageUrl=" + encodeURIComponent(url) + "&size=32");
  box.appendChild(img);
  if (img.complete && img.naturalWidth > 0) letter.hidden = true;
  return box;
}

function badgeFor(it) {
  if (it.src && it.src.tab) return "已打开";
  if (it.src && it.src.closed) return "刚关闭";
  if (it.src && it.src.bm) return "书签";
  return "";
}

function renderRow(v, idx) {
  var li = el("li", "row");
  li.setAttribute("role", "option");
  li.dataset.idx = String(idx);

  if (v.kind === "item") {
    li.appendChild(favicon(v.it.url));
    var main = el("div", "main");
    main.appendChild(el("div", "title", v.it.title || v.it.url));
    var sub = hostOf(v.it.url) + (v.it.ts ? " · " + timeAgo(v.it.ts) : "");
    main.appendChild(el("div", "sub", sub));
    li.appendChild(main);
    var bg = badgeFor(v.it);
    if (bg) li.appendChild(el("span", "badge", bg));
  } else {
    li.appendChild(el("span", "glyph", v.glyph));
    var m2 = el("div", "main");
    m2.appendChild(el("div", "title", v.title));
    if (v.sub) m2.appendChild(el("div", "sub", v.sub));
    li.appendChild(m2);
  }

  li.addEventListener("mouseenter", function () { sel = idx; applySel(); });
  li.addEventListener("mousedown", function (ev) {
    ev.preventDefault();
    sel = idx;
    commit({ metaKey: ev.metaKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey, shiftKey: ev.shiftKey });
  });
  return li;
}

function paint() {
  var frag = document.createDocumentFragment();
  for (var i = 0; i < view.length; i++) frag.appendChild(renderRow(view[i], i));
  $list.textContent = "";
  $list.appendChild(frag);
  applySel();
}

function applySel() {
  var rows = $list.children;
  for (var i = 0; i < rows.length; i++) {
    var on = i === sel;
    rows[i].setAttribute("aria-selected", on ? "true" : "false");
    if (on && rows[i].scrollIntoView) rows[i].scrollIntoView({ block: "nearest" });
  }
}

function stamp(ts) {
  var d = new Date(ts || Date.now());
  return (d.getMonth() + 1) + "月" + d.getDate() + "日 " +
    String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function buildLeaf(item, restore) {
  var node = el("div", "node");
  var row = el("div", "node-row");
  row.tabIndex = 0;
  row.title = item.title || item.url;
  row.appendChild(el("span", "twist", ""));
  row.appendChild(favicon(item.url));
  row.appendChild(el("span", "node-title", item.title || item.url));
  if (item.ts) {
    var when = el("span", "node-time", timeAgo(item.ts));
    when.title = (restore ? "关闭于 " : "最近访问 ") + stamp(item.ts);
    row.appendChild(when);
  }

  function open() {
    if (restore && item.sessionId) chrome.sessions.restore(item.sessionId).then(refreshClosed);
    else location.href = item.url;
  }
  row.addEventListener("click", open);
  row.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
  });
  node.appendChild(row);
  return node;
}

function toggleGroup(id) {
  if (expandedGroups.has(id)) expandedGroups.delete(id);
  else expandedGroups.add(id);
  paintChips();
}

function buildClosedNode(item) {
  if (item.kind !== "group") return buildLeaf(item, true);

  var open = expandedGroups.has(item.sessionId);
  var node = el("div", "node");
  var row = el("div", "node-row is-group");
  row.tabIndex = 0;
  row.setAttribute("aria-expanded", open ? "true" : "false");
  row.appendChild(el("span", "twist" + (open ? " open" : ""), "▸"));
  row.appendChild(el("span", "favbox node-count", String(item.tabs.length)));
  row.appendChild(el("span", "node-title", "窗口 · " + item.tabs.length + " 个标签"));
  var gtime = el("span", "node-time", timeAgo(item.ts));
  gtime.title = "整窗关闭于 " + stamp(item.ts);
  row.appendChild(gtime);

  var all = el("button", "node-restore", "恢复全部");
  all.type = "button";
  all.addEventListener("click", function (e) {
    e.stopPropagation();
    chrome.sessions.restore(item.sessionId).then(refreshClosed);
  });
  row.appendChild(all);

  row.addEventListener("click", function () { toggleGroup(item.sessionId); });
  row.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleGroup(item.sessionId); }
  });
  node.appendChild(row);

  if (open) {
    var kids = el("div", "node-children");
    for (var i = 0; i < item.tabs.length; i += 1) kids.appendChild(buildLeaf(item.tabs[i], true));
    node.appendChild(kids);
  }
  return node;
}

function paintChips() {
  var typing = $input.value.trim().length > 0;
  if (!settings.showClosed) {
    $chipsWrap.hidden = true;
    $chips.hidden = true;
    $chips.textContent = "";
    return;
  }
  var useClosed = !typing && data.closed.length > 0;
  var useFreq = !typing && !useClosed && data.frequent.length > 0;

  if (!useClosed && !useFreq) {
    $chipsWrap.hidden = true;
    $chips.hidden = true;
    $chips.textContent = "";
    return;
  }
  $chipsWrap.hidden = false;

  var count = useClosed ? data.closed.length : data.frequent.length;
  var head = useClosed ? "最近关闭的 " + count + " 个" : "常去 " + count + " 个";
  $chipLabel.textContent = head;
  $chipsToggle.setAttribute("aria-expanded", chipsOpen ? "true" : "false");

  if (!chipsOpen) {
    $chips.hidden = true;
    $chips.textContent = "";
    return;
  }

  $chips.hidden = false;
  $chips.textContent = "";
  $chips.className = "tree";

  if (useClosed) {
    for (var i = 0; i < data.closed.length; i += 1) $chips.appendChild(buildClosedNode(data.closed[i]));
  } else {
    for (var j = 0; j < data.frequent.length; j += 1) $chips.appendChild(buildLeaf(data.frequent[j], false));
  }
}

function render() {
  view = buildView($input.value);
  if (sel >= view.length) sel = 0;
  if (!view.length) {
    $panel.hidden = true;
    $list.textContent = "";
  } else {
    $panel.hidden = false;
    paint();
  }
  paintChips();
  paintBangs();
}

/* ---------------- 交互 ---------------- */

async function openItem(it, mod) {
  if (it.sessionId && !(it.src && it.src.tab)) { await chrome.sessions.restore(it.sessionId); refreshClosed(); return; }
  if (it.tabId !== undefined && it.tabId !== null && !(mod && (mod.background || mod.newTab))) {
    await chrome.tabs.update(it.tabId, { active: true });
    if (it.windowId !== undefined && it.windowId !== null) {
      await chrome.windows.update(it.windowId, { focused: true });
    }
    return;
  }
  go(it.url, mod);
}

function commit(e) {
  var mod = {
    background: !!(e.metaKey || e.ctrlKey),
    newTab: !!e.altKey,
    forceSearch: !!e.shiftKey
  };
  if (mod.forceSearch) {
    var eng = engineFor($input.value.trim());
    doSearch(eng.key, eng.term, mod);
    return;
  }
  var v = view[sel];
  if (!v) return;
  if (v.kind === "item") openItem(v.it, mod);
  else v.run(mod);
}

function move(d) {
  if (!view.length) return;
  sel = (sel + d + view.length) % view.length;
  applySel();
}

$input.addEventListener("input", function () { sel = 0; render(); });

$input.addEventListener("keydown", function (e) {
  if (bangOpen) {
    if (e.key === "ArrowDown") { e.preventDefault(); moveBang(1); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); moveBang(-1); return; }
    if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); completeBang(); return; }
    if (e.key === "Escape") { e.preventDefault(); closeBangs(); return; }
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (view.length) move(1); else expandChips();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    move(-1);
  } else if (e.key === "Enter") {
    e.preventDefault();
    commit(e);
  } else if (e.key === "Tab") {
    e.preventDefault();
    cycleEngine(e.shiftKey ? -1 : 1);
  } else if (e.key === "Escape") {
    e.preventDefault();
    if (!$settings.hidden) { closeSettings(); return; }
    if ($input.value) { $input.value = ""; sel = 0; render(); return; }
    if (chipsOpen) { chipsOpen = false; paintChips(); return; }
    lockNow();
  }
});

window.addEventListener("focus", function () {
  if (hard) return;
  syncVeil();
  if (document.activeElement !== $input) $input.focus();
});

window.addEventListener("blur", function () { syncVeil(); });
document.addEventListener("visibilitychange", function () {
  syncVeil();
  if (document.hidden) pauseBg();
  else { playBg(); refreshClosed(); }
});

document.addEventListener("keydown", function (e) {
  if (e.defaultPrevented) return;
  if (e.key === "Escape") {
    if (menuOpen) { closeMenu(); $input.focus(); e.preventDefault(); return; }
    if (hard) { unlockNow(); e.preventDefault(); }
    return;
  }
  if (menuOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    var items = Array.prototype.slice.call($engineMenu.children);
    if (!items.length) return;
    var cur = items.indexOf(document.activeElement);
    if (cur < 0) cur = e.key === "ArrowDown" ? -1 : 0;
    var next = (cur + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }
});

document.addEventListener("mousedown", function (e) {
  if (!$settings.hidden && !$settings.contains(e.target) && !$gear.contains(e.target)) closeSettings();
  if (!menuOpen) return;
  if ($engineMenu.contains(e.target) || $engine.contains(e.target)) return;
  closeMenu();
});

/* ---------------- 搜索引擎切换 ---------------- */

function paintEngine() {
  var e = ENGINES[currentEngine] || ENGINES[DEFAULT_ENGINE];
  $engineName.textContent = e[0];
  if ($engineSel) $engineSel.value = currentEngine;
}

function setEngine(key, quiet) {
  if (!ENGINES[key]) return;
  currentEngine = key;
  chrome.storage.local.set({ engine: key }).catch(function () {});
  paintEngine();
  render();
  if (!quiet) toast("搜索引擎 · " + ENGINES[key][0]);
}

function cycleEngine(dir) {
  var i = ENGINE_KEYS.indexOf(currentEngine);
  if (i < 0) i = 0;
  var n = (i + dir + ENGINE_KEYS.length) % ENGINE_KEYS.length;
  setEngine(ENGINE_KEYS[n]);
}

function paintMenu() {
  $engineMenu.textContent = "";
  for (var i = 0; i < ENGINE_KEYS.length; i++) {
    var k = ENGINE_KEYS[i];
    var b = el("button", "engine-item");
    b.type = "button";
    b.setAttribute("aria-selected", k === currentEngine ? "true" : "false");
    b.appendChild(el("span", null, ENGINES[k][0]));
    b.appendChild(el("span", "k", k === currentEngine ? "✓" : "!" + k));
    (function (key) {
      b.addEventListener("click", function () {
        setEngine(key);
        closeMenu();
        $input.focus();
      });
    })(k);
    $engineMenu.appendChild(b);
  }
}

function openMenu() {
  menuOpen = true;
  $engineMenu.hidden = false;
  $engine.setAttribute("aria-expanded", "true");
  paintMenu();
}

function closeMenu() {
  menuOpen = false;
  $engineMenu.hidden = true;
  $engine.setAttribute("aria-expanded", "false");
}

$engine.addEventListener("click", function (e) {
  e.stopPropagation();
  if (menuOpen) { closeMenu(); $input.focus(); return; }
  closeBangs();
  openMenu();
});

/* ---------------- ！命令补全 ---------------- */

function bangStem() {
  var m = $input.value.match(/^[!！]([a-z0-9]*)$/i);
  return m ? m[1].toLowerCase() : null;
}

function bangMatches(stem) {
  var out = [];
  for (var i = 0; i < ENGINE_KEYS.length; i += 1) {
    var k = ENGINE_KEYS[i];
    var name = ENGINES[k][0];
    var score = stem ? fuzzy(stem, k + " " + name) : 1;
    if (score < 0) continue;
    out.push([score, i, k, name]);
  }
  out.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; });
  return out.map(function (r) { return { key: r[2], name: r[3] }; });
}

function closeBangs() {
  if (!bangOpen && $bangs.hidden) return;
  bangOpen = false;
  bangIdx = 0;
  bangList = [];
  $bangs.hidden = true;
  $bangs.textContent = "";
}

function paintBangs() {
  var stem = bangStem();
  if (stem === null) { closeBangs(); return; }
  bangList = bangMatches(stem).slice(0, 10);
  if (!bangList.length) { closeBangs(); return; }
  if (!bangOpen) { bangOpen = true; bangIdx = 0; }
  if (bangIdx >= bangList.length) bangIdx = 0;

  $bangs.textContent = "";
  for (var i = 0; i < bangList.length; i += 1) {
    var item = bangList[i];
    var row = el("button", "bang-item");
    row.type = "button";
    row.setAttribute("aria-selected", i === bangIdx ? "true" : "false");
    row.appendChild(el("span", "bang-key", "!" + item.key));
    row.appendChild(el("span", "bang-name", item.name));
    row.appendChild(el("span", "bang-hint", i === bangIdx ? "Tab 补全" : ""));
    (function (idx) {
      row.addEventListener("mouseenter", function () { bangIdx = idx; paintBangs(); });
      row.addEventListener("mousedown", function (ev) {
        ev.preventDefault();
        bangIdx = idx;
        completeBang();
      });
    })(i);
    $bangs.appendChild(row);
  }
  $bangs.hidden = false;
}

function moveBang(d) {
  if (!bangList.length) return;
  bangIdx = (bangIdx + d + bangList.length) % bangList.length;
  paintBangs();
}

function completeBang() {
  var item = bangList[bangIdx];
  if (!item) { closeBangs(); return false; }
  // 统一回半角：命令语法用 ASCII，输入法状态不影响后续查询
  $input.value = "!" + item.key + " ";
  closeBangs();
  sel = 0;
  render();
  return true;
}

$go.addEventListener("mousedown", function (e) { e.preventDefault(); });
$go.addEventListener("click", function () {
  if (!$input.value.trim()) { $input.focus(); return; }
  commit({});
});

/* ---------------- 隐私遮罩 ---------------- */

function isAway() {
  return typeof document.hasFocus === "function" ? !document.hasFocus() : false;
}

function syncVeil() {
  var on = hard || (settings.blurOnBlur && isAway());
  $veil.hidden = !on;
  $veilText.textContent = hard ? "已遮罩 · 点一下或按 Esc 解除" : "已切走 · 自动遮罩";
  $lock.textContent = hard ? "解除" : "遮罩";
  if (document.body && document.body.classList) document.body.classList.toggle("masked", on);
  if (on) pauseBg(); else playBg();
}

function lockNow() {
  hard = true;
  chipsOpen = false;
  syncVeil();
}

function unlockNow() {
  hard = false;
  syncVeil();
  $input.focus();
}

function expandChips() {
  if (chipsOpen) return;
  if (!data.closed.length && !data.frequent.length) return;
  chipsOpen = true;
  paintChips();
}

$chipsToggle.addEventListener("click", function () {
  chipsOpen = !chipsOpen;
  try { chrome.storage.local.set({ chipsOpen: chipsOpen }); } catch (e) {}
  paintChips();
});

$veil.addEventListener("click", function () { unlockNow(); });

$lock.addEventListener("click", function () {
  hard = !hard;
  syncVeil();
});

/* ---------------- 壁纸与设置 ---------------- */

var dbPromise = null;

function idbOpen() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(function (resolve, reject) {
    if (typeof indexedDB === "undefined") { reject(new Error("no idb")); return; }
    var req = indexedDB.open("blank-wall", 1);
    req.onupgradeneeded = function () { req.result.createObjectStore("f"); };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
  return dbPromise;
}

function idbSet(key, val) {
  return idbOpen().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction("f", "readwrite");
      tx.objectStore("f").put(val, key);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  });
}

function idbGet(key) {
  return idbOpen().then(function (db) {
    return new Promise(function (resolve, reject) {
      var req = db.transaction("f", "readonly").objectStore("f").get(key);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error); };
    });
  });
}

function idbDel(key) {
  return idbOpen().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction("f", "readwrite");
      tx.objectStore("f").delete(key);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  });
}

function saveSettings() {
  try { chrome.storage.local.set({ settings: settings }); } catch (e) {}
}

async function loadSettings() {
  try {
    var st = await chrome.storage.local.get("settings");
    if (st && st.settings) settings = Object.assign({}, SETTINGS_DEFAULTS, st.settings);
  } catch (e) {}
}

function setSwitch(node, on) {
  if (!node || !node.setAttribute) return;
  node.setAttribute("aria-checked", on ? "true" : "false");
}

function pauseBg() {
  try { if ($bgv && !$bgv.paused) $bgv.pause(); } catch (e) {}
}

function playBg() {
  if (!settings.wall || settings.wall.type !== "video") return;
  if (hard || (typeof document.hasFocus === "function" && !document.hasFocus())) return;
  try {
    var p = $bgv.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) {}
}

function showWall(on) {
  if (!document.body || !document.body.classList) return;
  document.body.classList.toggle("has-wall", !!on);
  if (!on) {
    pauseBg();
    if ($bgv) $bgv.hidden = true;
    if ($bgi) $bgi.hidden = true;
  }
}

async function applyWallpaper() {
  if (!settings.wall) { showWall(false); return; }
  var blob = null;
  try { blob = await idbGet("wall"); } catch (e) { blob = null; }
  if (!blob) { showWall(false); return; }

  if (wallUrl) { try { URL.revokeObjectURL(wallUrl); } catch (e) {} }
  try { wallUrl = URL.createObjectURL(blob); } catch (e) { showWall(false); return; }

  if (settings.wall.type === "video") {
    if ($bgi) { $bgi.hidden = true; if ($bgi.removeAttribute) $bgi.removeAttribute("src"); }
    $bgv.hidden = false;
    $bgv.src = wallUrl;
    playBg();
  } else {
    pauseBg();
    if ($bgv) { $bgv.hidden = true; if ($bgv.removeAttribute) $bgv.removeAttribute("src"); }
    $bgi.hidden = false;
    $bgi.src = wallUrl;
  }
  showWall(true);
}

async function setWallpaper(file) {
  if (!file) return;
  var type = (file.type || "").indexOf("video/") === 0 ? "video" : ((file.type || "").indexOf("image/") === 0 ? "image" : "");
  if (!type) { toast("只支持视频或图片"); return; }
  if (file.size > 60 * 1024 * 1024) { toast("太大了，限制 60MB"); return; }
  try { await idbSet("wall", file); }
  catch (e) { toast("存不进去，浏览器空间可能不够"); return; }

  settings.wall = { type: type, name: file.name || "壁纸" };
  saveSettings();
  applySettings();
  await applyWallpaper();
  toast("壁纸已设置");
}

async function clearWallpaper() {
  try { await idbDel("wall"); } catch (e) {}
  settings.wall = null;
  saveSettings();
  applySettings();
  showWall(false);
  toast("壁纸已清除");
}

async function refreshClosed() {
  try {
    var sess = await chrome.sessions.getRecentlyClosed({ maxResults: 25 });
    data.closed = treeFromSessions(sess);
    render();
    return data.closed.length;
  } catch (e) {
    return -1;
  }
}

function retryClosed(tries) {
  if (data.closed.length) return;
  if (tries > 3) return;
  setTimeout(async function () {
    var n = await refreshClosed();
    if (n <= 0) retryClosed(tries + 1);
  }, 400 * tries);
}

function applyTheme(theme, animate) {
  var t = THEME_ORDER.indexOf(theme) >= 0 ? theme : "auto";
  var root = document.documentElement;

  if (root) {
    // 先把上一次的过渡窗清掉，再决定要不要为这次开一个
    if (themeAnimTimer) { clearTimeout(themeAnimTimer); themeAnimTimer = null; }
    root.classList.remove("theme-anim");

    if (animate) {
      root.classList.add("theme-anim");
      // 强制样式计算：让「有 transition」成为上一个已计算样式，
      // 否则和改属性落在同一帧，浏览器不会生成过渡。
      void root.offsetWidth;
      themeAnimTimer = setTimeout(function () {
        root.classList.remove("theme-anim");
        themeAnimTimer = null;
      }, 360);
    }

    root.setAttribute("data-theme", t);
    if (root.style) root.style.colorScheme = t === "auto" ? "light dark" : t;
  }

  var idx = THEME_ORDER.indexOf(t);
  if ($segPill && $segPill.style) $segPill.style.transform = "translateX(" + idx * 100 + "%)";

  if ($themeSlider && $themeSlider.children) {
    for (var i = 0; i < $themeSlider.children.length; i += 1) {
      var b = $themeSlider.children[i];
      if (b && b.dataset && b.dataset.v) {
        b.setAttribute("aria-checked", b.dataset.v === t ? "true" : "false");
      }
    }
  }
}

function applySettings() {
  if ($clock) $clock.hidden = !settings.clock;
  if ($wallDim && $wallDim.value !== undefined) $wallDim.value = String(settings.dim);
  if (document.documentElement && document.documentElement.style) {
    document.documentElement.style.setProperty("--wall-dim", String(settings.dim / 100));
  }
  setSwitch($swClock, settings.clock);
  setSwitch($swSecs, settings.seconds);
  applyTheme(settings.theme);
  scheduleClock();
  setSwitch($swBlur, settings.blurOnBlur);
  setSwitch($swClosed, settings.showClosed);
  if ($wallName) $wallName.textContent = settings.wall ? settings.wall.name : "未设置";
  if ($clearWall) $clearWall.hidden = !settings.wall;
  syncVeil();
  paintChips();
  paintCustomEngines();
}

function engineSlug(label) {
  var base = String(label).toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (!base) base = "x";
  var id = base;
  var n = 2;
  while (ENGINES[id]) { id = base + n; n += 1; }
  return id;
}

function syncEngines() {
  var merged = {};
  var k;
  for (k in BUILTIN_ENGINES) merged[k] = BUILTIN_ENGINES[k];
  var list = Array.isArray(settings && settings.engines) ? settings.engines : [];
  for (var i = 0; i < list.length; i += 1) {
    var e = list[i];
    if (e && e.id && e.label && e.url && !BUILTIN_ENGINES[e.id]) {
      merged[e.id] = [e.label, e.url];
    }
  }
  ENGINES = merged;
  ENGINE_KEYS = Object.keys(ENGINES);
  if (!ENGINES[currentEngine]) currentEngine = DEFAULT_ENGINE;
}

function addCustomEngine(label, url) {
  label = String(label || "").trim();
  url = String(url || "").trim();
  if (!label) { toast("先给引擎起个名字"); return false; }
  if (!url) { toast("地址还没填"); return false; }
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  if (!/^https?:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(url)) { toast("这个地址看着不像网址"); return false; }
  if (!Array.isArray(settings.engines)) settings.engines = [];
  if (settings.engines.length >= 12) { toast("自定义引擎最多 12 个"); return false; }

  var id = engineSlug(label);
  settings.engines.push({ id: id, label: label.slice(0, 18), url: url });
  saveSettings();
  syncEngines();
  buildEngineSelect();
  paintMenu();
  paintCustomEngines();
  paintEngine();
  toast("已添加 " + label + " · !" + id);
  return true;
}

function removeCustomEngine(id) {
  if (!Array.isArray(settings.engines)) return;
  var next = [];
  for (var i = 0; i < settings.engines.length; i += 1) {
    if (settings.engines[i].id !== id) next.push(settings.engines[i]);
  }
  settings.engines = next;
  saveSettings();
  syncEngines();
  buildEngineSelect();
  paintMenu();
  paintCustomEngines();
  paintEngine();
}

function paintCustomEngines() {
  if (!$customList) return;
  $customList.textContent = "";
  var list = Array.isArray(settings && settings.engines) ? settings.engines : [];
  for (var i = 0; i < list.length; i += 1) {
    var e = list[i];
    var tag = el("span", "engine-tag");
    tag.appendChild(el("span", "engine-tag-name", e.label));
    tag.appendChild(el("span", "engine-tag-key", "!" + e.id));
    var x = el("button", "engine-tag-x", "×");
    x.type = "button";
    x.title = "移除";
    (function (eid) {
      x.addEventListener("click", function () { removeCustomEngine(eid); });
    })(e.id);
    tag.appendChild(x);
    $customList.appendChild(tag);
  }
}

function buildEngineSelect() {
  if (!$engineSel) return;
  $engineSel.textContent = "";
  for (var i = 0; i < ENGINE_KEYS.length; i += 1) {
    var k = ENGINE_KEYS[i];
    var o = document.createElement("option");
    o.value = k;
    o.textContent = ENGINES[k][0];
    $engineSel.appendChild(o);
  }
  $engineSel.value = currentEngine;
}

function openSettings() {
  $settings.hidden = false;
  $gear.setAttribute("aria-expanded", "true");
  buildEngineSelect();
}

function closeSettings() {
  if ($settings.hidden) return;
  $settings.hidden = true;
  $gear.setAttribute("aria-expanded", "false");
}

$gear.addEventListener("click", function (e) {
  e.stopPropagation();
  if ($settings.hidden) openSettings(); else closeSettings();
});

$pickWall.addEventListener("click", function () {
  var inp = document.createElement("input");
  inp.type = "file";
  inp.accept = "video/*,image/*";
  inp.addEventListener("change", function () {
    if (inp.files && inp.files[0]) setWallpaper(inp.files[0]);
  });
  inp.click();
});

$clearWall.addEventListener("click", function () { clearWallpaper(); });

$swClock.addEventListener("click", function () { settings.clock = !settings.clock; saveSettings(); applySettings(); });
$swSecs.addEventListener("click", function () { settings.seconds = !settings.seconds; saveSettings(); applySettings(); });
$swBlur.addEventListener("click", function () { settings.blurOnBlur = !settings.blurOnBlur; saveSettings(); applySettings(); });
$swClosed.addEventListener("click", function () { settings.showClosed = !settings.showClosed; saveSettings(); applySettings(); });

$wallDim.addEventListener("input", function () {
  settings.dim = Number($wallDim.value) || 0;
  if (document.documentElement && document.documentElement.style) {
    document.documentElement.style.setProperty("--wall-dim", String(settings.dim / 100));
  }
  saveSettings();
});

  $engineSel.addEventListener("change", function () { setEngine($engineSel.value, true); });

  if ($engineAddBtn) {
  $engineAddBtn.addEventListener("click", function () {
    if (addCustomEngine($engineNameIn.value, $engineUrlIn.value)) {
      $engineNameIn.value = "";
      $engineUrlIn.value = "";
      $engineNameIn.focus();
    }
  });
  var onSubmit = function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      $engineAddBtn.click();
    }
  };
  $engineNameIn.addEventListener("keydown", onSubmit);
  $engineUrlIn.addEventListener("keydown", onSubmit);
}

$themeSlider.addEventListener("click", function (e) {
  var t = e.target;
  if (!t || !t.dataset || !t.dataset.v) return;
  settings.theme = t.dataset.v;
  saveSettings();
  applyTheme(settings.theme, true);
});


document.addEventListener("dragover", function (e) { e.preventDefault(); });
document.addEventListener("drop", function (e) {
  e.preventDefault();
  var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) setWallpaper(f);
});

/* ---------------- 时钟与倒计时 ---------------- */

var clockTimer = null;

function tickClock() {
  var d = new Date();
  var hh = String(d.getHours()).padStart(2, "0");
  var mm = String(d.getMinutes()).padStart(2, "0");
  var ss = String(d.getSeconds()).padStart(2, "0");
  var wk = "日一二三四五六".charAt(d.getDay());
  var time = settings.seconds ? hh + ":" + mm + ":" + ss : hh + ":" + mm;
  $clock.textContent = time + " · " + (d.getMonth() + 1) + "月" + d.getDate() + "日 周" + wk;
}

function scheduleClock() {
  if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  clockTimer = setInterval(tickClock, settings.seconds ? 1000 : 10000);
}

function startTimer(sec) {
  var deadline = Date.now() + sec * 1000;
  chrome.storage.session.set({ timer: { deadline: deadline, seconds: sec } });
  chrome.runtime.sendMessage({ type: "timer:set", deadline: deadline }).catch(function () {});
  $input.value = "";
  sel = 0;
  render();
  syncTimer();
  toast("倒计时已开始：" + fmtDur(sec));
}

async function syncTimer() {
  var st = await chrome.storage.session.get("timer").catch(function () { return {}; });
  var t = st && st.timer;
  if (!t || !t.deadline) { $timer.hidden = true; return; }
  var left = t.deadline - Date.now();
  $timer.hidden = false;
  if (left <= 0) { $timer.textContent = "计时结束 · 点击清除"; return; }
  var s = Math.ceil(left / 1000);
  var m = Math.floor(s / 60);
  var ss = s % 60;
  $timer.textContent = (m > 0 ? m + ":" + String(ss).padStart(2, "0") : s + " 秒") + " · 点击清除";
}

$timer.addEventListener("click", function () {
  chrome.storage.session.remove("timer");
  chrome.runtime.sendMessage({ type: "timer:clear" }).catch(function () {});
  $timer.hidden = true;
});

setInterval(syncTimer, 1000);

/* ---------------- 启动 ---------------- */

(async function init() {
  tickClock();
  scheduleClock();
  syncTimer();
  paintEngine();
  try {
    var saved = await chrome.storage.local.get("engine");
    if (saved && saved.engine && ENGINES[saved.engine]) currentEngine = saved.engine;
  } catch (e) {}
  paintEngine();

  await loadSettings();
  syncEngines();
  try {
    var stOpen = await chrome.storage.local.get("chipsOpen");
    if (stOpen && stOpen.chipsOpen) chipsOpen = true;
  } catch (e) {}
  applySettings();
  buildEngineSelect();
  await applyWallpaper();

  syncVeil();
  $input.focus();
  try {
    data = await loadAll();
  } catch (e) {
    data = { items: [], closed: [], frequent: [] };
  }
  render();
  retryClosed(1);
  $input.focus();
})();
