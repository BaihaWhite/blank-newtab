import fs from "node:fs";
import vm from "node:vm";

const noop = () => {};
const P = (v) => Promise.resolve(v);
const T0 = Date.now();

function makeEl(tag) {
  const e = {
    tagName: tag, children: [], dataset: {},
    style: { cssText: "", setProperty(k, v) { this[k] = String(v); }, removeProperty(k) { delete this[k]; } },
    className: "", value: "", hidden: false, type: "", title: "", alt: "", src: "",
    classList: {
      set: new Set(),
      add(c) { this.set.add(c); },
      remove(c) { this.set.delete(c); },
      toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); },
      contains(c) { return this.set.has(c); }
    },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
    attrs: {},
    remove() {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs && k in this.attrs ? this.attrs[k] : null; },
    contains(c) { return this.children.includes(c); },
    addEventListener() {}, focus() {}, scrollIntoView() {}, querySelector() { return null; }
  };
  let text = "";
  Object.defineProperty(e, "textContent", {
    get() { return text; },
    set(v) { text = String(v); if (text === "") e.children.length = 0; }
  });
  return e;
}

const ids = new Map();
const document = {
  getElementById(id) { if (!ids.has(id)) ids.set(id, makeEl("div")); return ids.get(id); },
  createElement: (t) => makeEl(t),
  createDocumentFragment: () => makeEl("frag"),
  body: makeEl("body"),
  addEventListener: noop,
  documentElement: makeEl("html"),
  hasFocus: () => true,
  activeElement: null
};

const chrome = {
  runtime: { getURL: (u) => "chrome-extension://x" + u, sendMessage: () => P({}),
             onMessage: { addListener: noop }, onStartup: { addListener: noop }, onInstalled: { addListener: noop } },
  history: { search: () => P([
    { url: "https://github.com/", title: "GitHub", lastVisitTime: T0 - 3600000, visitCount: 42 },
    { url: "https://developer.mozilla.org/en-US/docs/Web/API/URL", title: "URL - MDN", lastVisitTime: T0 - 86400000, visitCount: 9 }
  ]) },
  bookmarks: { getTree: () => P([{ children: [{ url: "https://news.ycombinator.com/", title: "Hacker News" }] }]) },
  tabs: { query: () => P([{ id: 1, windowId: 1, url: "https://stackoverflow.com/q/1", title: "SO Question" }]),
          create: noop, update: () => P({}) },
  sessions: { getRecentlyClosed: () => P([
    { lastModified: T0 - 600000,
      tab: { url: "https://closed.example/x", title: "刚关的页面", sessionId: 7 } },
    { lastModified: T0 - 3600000,
      window: { sessionId: 9, tabs: [
        { url: "https://a.example/1", title: "窗口里的 A", sessionId: 11 },
        { url: "https://b.example/2", title: "窗口里的 B", sessionId: 12 }
      ] } }
  ]),
              restore: () => P({}) },
  storage: {
    local: { get: () => P({}), set: () => P() },
    session: { get: () => P({}), set: () => P(), remove: () => P() }
  },
  windows: { update: () => P({}) },
  action: { setBadgeText: () => P(), setBadgeBackgroundColor: () => P(), onClicked: { addListener: noop } },
  alarms: { create: noop, clear: () => P(), onAlarm: { addListener: noop } }
};

const ctx = vm.createContext({
  document, chrome, location: { href: "" }, navigator: { clipboard: { writeText: () => P() } },
  window: { addEventListener: noop }, console, URL,
  setTimeout, setInterval, clearInterval, clearTimeout,
  requestAnimationFrame: (fn) => { fn(); return 1; }
});

const src = fs.readFileSync("newtab.js", "utf8");
vm.runInContext(src, ctx, { filename: "newtab.js" });
await new Promise((r) => setTimeout(r, 60));

let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  got=" + JSON.stringify(got) + " want=" + JSON.stringify(want)));
}

const C = ctx;
eq("calc 2+3*4", C.calc("2+3*4"), 14);
eq("calc (1+2)^3", C.calc("(1+2)^3"), 27);
eq("calc 2^3^2 right assoc", C.calc("2^3^2"), 512);
eq("calc 10/4", C.calc("10/4"), 2.5);
eq("calc -5+2", C.calc("-5+2"), -3);
eq("calc 7%3", C.calc("7%3"), 1);
eq("calc 1/0 null", C.calc("1/0"), null);
eq("timer 25", C.parseTimer("25"), 1500);
eq("timer 1h30m", C.parseTimer("1h30m"), 5400);
eq("timer 90s", C.parseTimer("90s"), 90);
eq("timer junk", C.parseTimer("abc"), null);
eq("fuzzy hit", C.fuzzy("github", "GitHub") > 0, true);
eq("fuzzy miss", C.fuzzy("zzzz", "GitHub"), -1);
eq("url example.com", C.looksLikeUrl("example.com"), true);
eq("url spaced", C.looksLikeUrl("hello world"), false);
eq("toUrl domain", C.toUrl("example.com"), "https://example.com");
eq("toUrl localhost", C.toUrl("localhost:3000"), "http://localhost:3000");
eq("toUrl https", C.toUrl("https://a.b/c"), "https://a.b/c");
eq("isMath date skip", C.isMath("2024-12-26"), false);
eq("isMath 10-3", C.isMath("10-3"), true);

const v1 = C.buildView("2+2");
eq("view has calc row first", v1[0].title, "= 4");
const v2 = C.buildView("git");
const itemTitles = v2.filter((x) => x.kind === "item").map((x) => x.it.title);
eq("view: github in items", itemTitles.includes("GitHub"), true);
eq("view: action row first", v2[0].kind, "action");
const v2b = C.buildView("closed");
const closedHit = v2b.filter((x) => x.kind === "item").some((x) => x.it.title === "刚关的页面");
eq("view: recently closed searchable", closedHit, true);
const v3 = C.buildView("t 25m");
eq("timer action", /倒计时 25 分钟/.test(v3[0].title), true);
const v4 = C.buildView("news.ycombinator.com");
eq("url action", /打开 https:\/\/news.ycombinator.com/.test(v4[0].title), true);
const v5 = C.buildView("!gh react hooks");
eq("bang engine", /GitHub/.test(v5[0].title), true);
eq("rows capped", C.buildView("e").length <= 45, true);

const D = ctx.document;
const $chips = D.getElementById("chips");
const $wrap = D.getElementById("chips-wrap");
const $veil = D.getElementById("veil");
const $menu = D.getElementById("engine-menu");
const $name = D.getElementById("engine-name");

eq("chips: bar visible", $wrap.hidden, false);
eq("chips: collapsed by default", $chips.hidden, true);
eq("chips: count in label", D.getElementById("chip-label").textContent, "最近关闭的 2 个");
eq("chips: no titles leaked", $chips.children.length, 0);
ctx.chipsOpen = true;
ctx.paintChips();
eq("chips: expand shows rows", $chips.hidden, false);
eq("tree: 两个节点（单页 + 窗口）", $chips.children.length, 2);
eq("tree: 单页只有一行", $chips.children[0].children.length, 1);
eq("tree: 单页标题", $chips.children[0].children[0].children[2].textContent, "刚关的页面");
eq("tree: 时间是相对时间", $chips.children[0].children[0].children[3].textContent, "10 分钟前");
eq("tree: 绝对时间进 tooltip", /关闭于 \d+月\d+日 \d\d:\d\d/.test($chips.children[0].children[0].children[3].title), true);
eq("tree: 组默认收起", $chips.children[1].children.length, 1);
eq("tree: 组行有 is-group", /is-group/.test($chips.children[1].children[0].className), true);
eq("tree: 组标题带数量", $chips.children[1].children[0].children[2].textContent, "窗口 · 2 个标签");
eq("tree: 组有恢复全部", $chips.children[1].children[0].children[4].className, "node-restore");
ctx.toggleGroup(9);
eq("tree: 展开后多一层", $chips.children[1].children.length, 2);
eq("tree: 子节点数", $chips.children[1].children[1].children.length, 2);
eq("tree: 子节点标题", $chips.children[1].children[1].children[1].children[0].children[2].textContent, "窗口里的 B");
ctx.toggleGroup(9);
eq("tree: 再点收起", $chips.children[1].children.length, 1);
eq("chips: 展开后不再带提示语", D.getElementById("chip-label").textContent, "最近关闭的 2 个");
ctx.chipsOpen = false;
ctx.paintChips();

eq("engine: default label", $name.textContent, "Google");
ctx.openMenu();
eq("engine: menu opens", $menu.hidden, false);
eq("engine: 13 engines", $menu.children.length, 13);
eq("engine: Yandex 预设", ctx.BUILTIN_ENGINES.ydx[1], "https://yandex.com/search/?text=");
eq("engine: pixiv 预设", ctx.BUILTIN_ENGINES.px[1], "https://www.pixiv.net/tags/%s");
eq("engine: pixiv 关键词编码", ctx.engineUrl(ctx.BUILTIN_ENGINES.px[1], "Evelyn test"), "https://www.pixiv.net/tags/Evelyn%20test");
eq("engine: iwara 预设", ctx.BUILTIN_ENGINES.iw[1], "https://www.iwara.tv/search?query=%s");
eq("engine: 无占位符接末尾", ctx.engineUrl("https://a.com/s?q=", "a b"), "https://a.com/s?q=a%20b");
eq("engine: %s 落中间", ctx.engineUrl("https://a.com/s/%s/p2", "a b"), "https://a.com/s/a%20b/p2");

ctx.settings.engines = [{ id: "zed", label: "Zed", url: "https://z.com/?q=" }];
ctx.syncEngines();
eq("engine: 自定义并入", ctx.ENGINES.zed[0], "Zed");
eq("engine: 自定义写进键表", ctx.ENGINE_KEYS.indexOf("zed") >= 0, true);
ctx.settings.engines = [];
ctx.syncEngines();
eq("engine: 移除后消失", ctx.ENGINE_KEYS.indexOf("zed"), -1);
eq("engine: 移除后回落内置", ctx.ENGINES[ctx.DEFAULT_ENGINE][0], "Google");

ctx.settings.engines = [];
eq("engine: 加一个", ctx.addCustomEngine("Zed", "z.com/?q="), true);
eq("engine: 自动补协议", ctx.ENGINES.zed[1], "https://z.com/?q=");
eq("engine: 简写取名字", ctx.settings.engines[0].id, "zed");
eq("engine: 空名被拒", ctx.addCustomEngine("", "z.com"), false);
eq("engine: 乱地址被拒", ctx.addCustomEngine("Bad", "not a url"), false);
ctx.removeCustomEngine("zed");
eq("engine: 删干净了", ctx.settings.engines.length, 0);
eq("engine: 删完键表复原", ctx.ENGINE_KEYS.length, 13);
ctx.setEngine("bd", true);
eq("engine: switch to baidu", $name.textContent, "百度");
eq("engine: search row follows", /百度/.test(ctx.buildView("rust")[0].title), true);
ctx.setEngine("gh", true);
eq("engine: bang still wins", /GitHub/.test(ctx.buildView("!gh react")[0].title), true);
eq("engine: plain query uses current", /GitHub/.test(ctx.buildView("react")[0].title), true);
ctx.setEngine("g", true);

eq("veil: hidden while focused", $veil.hidden, true);
ctx.lockNow();
eq("veil: lock shows", $veil.hidden, false);
eq("veil: body masked", D.body.classList.contains("masked"), true);
ctx.unlockNow();
eq("veil: unlock hides", $veil.hidden, true);
eq("veil: body unmasked", D.body.classList.contains("masked"), false);

/* ---- 全角 ！ 与半角 ! 等价 ---- */
const $q = D.getElementById("q");
const $bangs = D.getElementById("bangs");

$q.value = "!";
ctx.render();
eq("bang: 半角打开补全", $bangs.hidden, false);
eq("bang: 半角十条", $bangs.children.length, 10);

$q.value = "！";
ctx.render();
eq("bang: 全角打开补全", $bangs.hidden, false);
eq("bang: 全角十条", $bangs.children.length, 10);
eq("bang: 全角 stem", ctx.bangStem(), "");

$q.value = "！g";
ctx.render();
eq("bang: 全角也过滤", ctx.bangList.length > 0, true);
eq("bang: 全角过滤到 GitHub/Google 一带", ctx.bangList.length < 10, true);

$q.value = "！gh";
ctx.render();
ctx.bangIdx = 0;
ctx.completeBang();
eq("bang: 全角补全写回半角", $q.value, "!gh ");
eq("bang: 补全后收起", $bangs.hidden, true);

eq("bang: 全角进入 engineFor", ctx.engineFor("！gh react").key, "gh");
eq("bang: 全角进入 engineFor 的 term", ctx.engineFor("！gh react").term, "react");
eq("bang: 全角 bang 影响搜索行", /哔哩哔哩/.test(ctx.buildView("！bili 舞蹈")[0].title), true);
eq("bang: 全角空格也认", ctx.buildView("！bili\u3000舞蹈")[0].title.indexOf("哔哩哔哩") >= 0, true);

$q.value = "";
ctx.render();
eq("bang: 清空后收起", $bangs.hidden, true);

/* ---- 设置 ---- */
const $settingsEl = D.getElementById("settings");
const $gearEl = D.getElementById("gear");
const $clockEl = D.getElementById("clock");
const $wrapEl = D.getElementById("chips-wrap");
const $engineSel = D.getElementById("engine-sel");

// 桩不会解析 HTML 属性，这里手动对齐 markup 的初始 hidden
$settingsEl.hidden = true;
eq("set: 面板默认关闭", $settingsEl.hidden, true);
ctx.openSettings();
eq("set: 打开面板", $settingsEl.hidden, false);
eq("set: 引擎下拉 13 项", $engineSel.children.length, 13);
ctx.closeSettings();
eq("set: 关闭面板", $settingsEl.hidden, true);

ctx.settings.clock = false;
ctx.applySettings();
eq("set: 关时钟", $clockEl.hidden, true);
ctx.settings.clock = true;
ctx.applySettings();
eq("set: 开时钟", $clockEl.hidden, false);

ctx.settings.showClosed = false;
ctx.paintChips();
eq("set: 关掉最近关闭", $wrapEl.hidden, true);
ctx.settings.showClosed = true;
ctx.paintChips();
eq("set: 恢复最近关闭", $wrapEl.hidden, false);

ctx.settings.blurOnBlur = false;
D.hasFocus = () => false;
ctx.syncVeil();
eq("set: 关掉自动遮罩后失焦不遮", D.getElementById("veil").hidden, true);
ctx.settings.blurOnBlur = true;
ctx.syncVeil();
eq("set: 打开后失焦要遮", D.getElementById("veil").hidden, false);
D.hasFocus = () => true;
ctx.syncVeil();
eq("set: 回到前台解除", D.getElementById("veil").hidden, true);

eq("set: 默认值", ctx.SETTINGS_DEFAULTS.clock, true);
eq("set: 设置项只剩壁纸相关", "glass" in ctx.SETTINGS_DEFAULTS, false);

/* ---- 主题 ---- */
eq("theme: 默认自动", ctx.SETTINGS_DEFAULTS.theme, "auto");
eq("theme: 顺序", ctx.THEME_ORDER.join(","), "light,auto,dark");
ctx.applyTheme("dark");
eq("theme: 选暗写属性", D.documentElement.attrs["data-theme"], "dark");
eq("theme: 暗色 color-scheme", D.documentElement.style.colorScheme, "dark");
ctx.applyTheme("light");
eq("theme: 选亮写属性", D.documentElement.attrs["data-theme"], "light");
ctx.applyTheme("auto");
eq("theme: 自动交还给系统", D.documentElement.style.colorScheme, "light dark");
ctx.applyTheme("bogus");
eq("theme: 非法值回落自动", D.documentElement.attrs["data-theme"], "auto");
ctx.applyTheme("dark", true);
eq("theme: 切换时挂过渡类", D.documentElement.classList.contains("theme-anim"), true);
ctx.applyTheme("light");
eq("theme: 非切换不加过渡", D.documentElement.classList.contains("theme-anim"), false);

/* ---- 会话时间戳单位 ---- */
eq("ts: 秒级时间戳被放大", ctx.toMs(1796460000), 1796460000000);
eq("ts: 毫秒级原样保留", ctx.toMs(1796460000000), 1796460000000);
eq("ts: 0 保持 0", ctx.toMs(0), 0);
eq("ts: 空值不炸", ctx.toMs(undefined), 0);
eq("ts: 秒解释后落在 2026 年", new Date(ctx.toMs(1796460000)).getUTCFullYear(), 2026);

/* ---- 秒显 ---- */
const $clock2 = D.getElementById("clock");
eq("clock: 默认不显秒", ctx.SETTINGS_DEFAULTS.seconds, false);
ctx.settings.seconds = false;
ctx.applySettings();
ctx.tickClock();
eq("clock: 无秒格式", /^\d\d:\d\d · /.test($clock2.textContent), true);
ctx.settings.seconds = true;
ctx.applySettings();
ctx.tickClock();
eq("clock: 有秒格式", /^\d\d:\d\d:\d\d · /.test($clock2.textContent), true);
eq("clock: 秒与当前时间一致", $clock2.textContent.slice(6, 8), String(new Date().getSeconds()).padStart(2, "0"));

/* ---- 会话树：数量上限 ---- */
{
  const sess = [];
  for (let i = 0; i < 20; i++) {
    sess.push({ lastModified: Math.floor(Date.now() / 1000) - i * 60, tab: { url: "https://e" + i + ".example/", title: "T" + i, sessionId: 100 + i } });
  }
  const tree = ctx.treeFromSessions(sess);
  eq("tree: 最多 8 条", tree.length, 8);
  eq("tree: 顺序不变", tree[0].title, "T0");
  eq("tree: 秒级时间被归一化", new Date(tree[0].ts).getUTCFullYear(), new Date().getUTCFullYear());
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
