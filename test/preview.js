/* 预览用：把 chrome.* 换成假数据，其余代码不动 */
(function () {
  var P = function (v) { return Promise.resolve(v); };
  var now = Date.now();
  window.chrome = {
    runtime: {
      getURL: function (u) { return "about:blank" + u; },
      sendMessage: function () { return P({}); },
      onMessage: { addListener: function () {} },
      onStartup: { addListener: function () {} },
      onInstalled: { addListener: function () {} }
    },
    history: {
      search: function () {
        return P([
          { url: "https://github.com/vercel/next.js", title: "vercel/next.js: The React Framework", lastVisitTime: now - 3600000, visitCount: 42 },
          { url: "https://developer.mozilla.org/docs/Web/API/URL", title: "URL - Web APIs | MDN", lastVisitTime: now - 86400000, visitCount: 9 },
          { url: "https://chat.openai.com/", title: "ChatGPT", lastVisitTime: now - 7200000, visitCount: 120 },
          { url: "https://www.figma.com/files", title: "Figma", lastVisitTime: now - 1800000, visitCount: 31 }
        ]);
      }
    },
    bookmarks: {
      getTree: function () {
        return P([{ children: [
          { url: "https://news.ycombinator.com/", title: "Hacker News" },
          { url: "https://www.notion.so/", title: "Notion" }
        ] }]);
      }
    },
    tabs: {
      query: function () {
        return P([{ id: 1, windowId: 1, url: "https://stackoverflow.com/q/1", title: "How to debounce in React?" }]);
      },
      create: function () {},
      update: function () { return P({}); }
    },
    sessions: {
      getRecentlyClosed: function () {
        return P([
          { lastModified: now - 600000, tab: { url: "https://example.com/a", title: "某份不太方便被人看到的搜索记录", sessionId: 7 } },
          { lastModified: now - 1800000, tab: { url: "https://news.ycombinator.com/", title: "Hacker News", sessionId: 8 } },
          { lastModified: Math.floor((now - 3600000) / 1000), window: { sessionId: 9, tabs: [
            { url: "https://doc.example/spec", title: "接口设计草稿", sessionId: 11 },
            { url: "https://figma.example/file", title: "Figma · 首页改版", sessionId: 12 },
            { url: "http://127.0.0.1:8080/", title: "127.0.0.1:8080", sessionId: 13 }
          ] } }
        ]);
      },
      restore: function () { return P({}); }
    },
    storage: {
      local: { get: function () { return P({}); }, set: function () { return P(); } },
      session: { get: function () { return P({}); }, set: function () { return P(); }, remove: function () { return P(); } }
    },
    windows: { update: function () { return P({}); } },
    action: { setBadgeText: function () { return P(); }, setBadgeBackgroundColor: function () { return P(); }, onClicked: { addListener: function () {} } },
    alarms: { create: function () {}, clear: function () { return P(); }, onAlarm: { addListener: function () {} } }
  };
})();
/* 有细节的壁纸：模糊才看得见 */
function busyWall() {
  var c = document.createElement("canvas");
  c.width = 1400;
  c.height = 800;
  var x = c.getContext("2d");
  var g = x.createLinearGradient(0, 0, 1400, 800);
  g.addColorStop(0, "#141726");
  g.addColorStop(0.5, "#2a1b4a");
  g.addColorStop(1, "#0f3d3e");
  x.fillStyle = g;
  x.fillRect(0, 0, 1400, 800);
  var cols = ["#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff", "#b983ff", "#ff9f1c", "#00c2a8"];
  for (var i = 0; i < 110; i++) {
    x.globalAlpha = 0.1 + Math.random() * 0.3;
    x.fillStyle = cols[i % cols.length];
    x.beginPath();
    x.arc(Math.random() * 1400, Math.random() * 800, 20 + Math.random() * 170, 0, Math.PI * 2);
    x.fill();
  }
  x.globalAlpha = 1;
  return c.toDataURL("image/png");
}

/* 状态驱动：?chips / ?menu / ?veil 用于截图核对 */
window.addEventListener("load", function () {
  var q = String(location.search || "");
  setTimeout(function () {
    if (q.indexOf("chips") >= 0 || q.indexOf("tree") >= 0) {
      var t = document.getElementById("chips-toggle");
      if (t) t.click();
      if (q.indexOf("tree") >= 0) {
        setTimeout(function () {
          var g = document.querySelector(".node-row.is-group");
          if (g) g.click();
        }, 60);
      }
    }
    if (q.indexOf("menu") >= 0) {
      var e = document.getElementById("engine");
      if (e) e.click();
    }
    if (q.indexOf("bang") >= 0) {
      var inp = document.getElementById("q");
      if (inp) {
        inp.value = q.indexOf("bangf") >= 0 ? "！" : "!";
        inp.dispatchEvent(new Event("input"));
      }
    }
    if (q.indexOf('settings') >= 0) {
      var g = document.getElementById("gear");
      if (g) g.click();
    }
    if (q.indexOf('wall') >= 0) {
      var bg = document.getElementById("bg");
      if (bg) {
        bg.style.backgroundImage = 'url(' + busyWall() + ')';
        bg.style.backgroundSize = 'cover';
        document.body.classList.add("has-wall");
        document.documentElement.style.setProperty('--wall-dim', '0.45');
      }
    }
    if (q.indexOf('light') >= 0 && window.applyTheme) window.applyTheme('light');
    if (q.indexOf('secs') >= 0 && window.settings) {
      window.settings.seconds = true;
      window.applySettings();
      window.tickClock();
    }
    if (q.indexOf("veil") >= 0) {
      document.hasFocus = function () { return false; };
      window.dispatchEvent(new Event("blur"));
    }
  }, 250);
});