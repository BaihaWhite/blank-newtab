import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";

const BIN = process.env.BIN;
const EXT = "G:\\workspace\\newtabextension";
const PROFILE = "G:\\workspace\\newtabextension\\.tmp-profile";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  for (let p = 9400; p < 9500; p++) {
    const free = await new Promise((res) => {
      const s = net.connect(p, "127.0.0.1");
      s.on("connect", () => { s.destroy(); res(false); });
      s.on("error", () => res(true));
    });
    if (free) return p;
  }
  throw new Error("no free port");
}

const PORT = await freePort();
fs.rmSync(PROFILE, { recursive: true, force: true });

const child = spawn(BIN, [
  "--user-data-dir=" + PROFILE,
  "--enable-unsafe-extension-debugging",
  "--disable-features=DisableLoadExtensionCommandLineSwitch",
  "--remote-debugging-port=" + PORT,
  "--no-first-run", "--no-default-browser-check", "--disable-gpu",
  "--headless=new", "--window-size=1200,800", "about:blank"
], { stdio: "ignore" });

const log = [];
const say = (s) => log.push(s);
let cdp = null;
function finish(code) {
  try { console.log(log.join("\n")); } catch {}
  try { cdp && cdp.ws.close(); } catch {}
  try { child.kill("SIGKILL"); } catch {}
  process.exit(code);
}
setTimeout(() => { say("[watchdog]"); finish(2); }, 60000);

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.next = 1;
    this.pending = new Map();
    this.readyP = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      const p = m.id && this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      m.error ? p.reject(new Error(JSON.stringify(m.error).slice(0, 200))) : p.resolve(m.result);
    };
  }
  send(method, params = {}, sessionId) {
    const id = this.next++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
}

async function waitPort() {
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch("http://127.0.0.1:" + PORT + "/json/version"); if (r.ok) return r.json(); } catch {}
    await sleep(250);
  }
  throw new Error("devtools port never opened");
}

try {
  const ver = await waitPort();
  cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.readyP;
  const loaded = await cdp.send("Extensions.loadUnpacked", { path: EXT });
  const extId = loaded.id;
  say("浏览器 " + ver.Browser + " · 扩展 " + extId);

  const openTab = async (url) => {
    const { targetId } = await cdp.send("Target.createTarget", { url });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    await sleep(900);
    return { targetId, sessionId };
  };
  const closeTab = async (t) => {
    try { await cdp.send("Target.closeTarget", { targetId: t.targetId }); } catch (e) { say("close err " + e.message); }
    await sleep(400);
  };
  const ev = async (sid, expr) => {
    const r = await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }, sid);
    return r.exceptionDetails ? { __err: r.exceptionDetails.text } : r.result.value;
  };
  const state = (t) => ev(t.sessionId, `(function(){
    var c = document.getElementById("chips");
    var t2 = document.getElementById("chips-toggle");
    var rows = [];
    if (c && !c.hidden) {
      for (var i = 0; i < c.children.length; i++) {
        var n = c.children[i], row = n.children[0];
        if (!row) continue;
        var ti = row.querySelector(".node-title"), tm = row.querySelector(".node-time");
        rows.push((row.classList.contains("is-group") ? "[组] " : "") + (ti ? ti.textContent : "?") + " | " + (tm ? tm.textContent : "-"));
      }
    }
    return { label: t2 ? t2.textContent.replace(/\s+/g, " ").trim() : "", open: c ? !c.hidden : null, rows: rows };
  })()`);

  const url = "chrome-extension://" + extId + "/newtab.html";

  // ---- 造数据：开 3 个页面再关掉 ----
  const seed = [];
  for (const u of ["https://example.com/", "https://www.iana.org/help/example-domains", "https://developer.mozilla.org/en-US/docs/Web/API"]) {
    seed.push(await openTab(u));
  }
  await sleep(1000);
  for (const t of seed) await closeTab(t);
  await sleep(900);

  // ---- 1. 新标签页首屏 ----
  const t1 = await openTab(url);
  await sleep(1200);
  say(""); say("[1] 首屏  " + JSON.stringify(await state(t1)));

  await ev(t1.sessionId, `document.getElementById("chips-toggle").click()`);
  await sleep(300);
  const expanded = await state(t1);
  say("[2] 展开  " + JSON.stringify(expanded));

  await cdp.send("Page.enable", {}, t1.sessionId);
  await cdp.send("Page.reload", {}, t1.sessionId);
  await sleep(1600);
  const afterReload = await state(t1);
  say("[3] 刷新后 " + JSON.stringify(afterReload));

  // ---- 4. 刷新后再展开，然后恢复第一条 ----
  await ev(t1.sessionId, `var b=document.getElementById("chips-toggle"); if(b && document.getElementById("chips").hidden) b.click();`);
  await sleep(300);
  const before = await state(t1);
  say("[4] 再展开 " + JSON.stringify(before));

  const clicked = await ev(t1.sessionId, `(function(){
    var rows = document.querySelectorAll("#chips .node-row");
    if (!rows.length) return "no rows";
    var t = rows[0].querySelector(".node-title");
    var name = t ? t.textContent : "?";
    rows[0].click();
    return "clicked: " + name;
  })()`);
  say("[5] 点第一条 " + clicked);
  await sleep(1200);
  const afterClick = await state(t1);
  say("[6] 点击后（同一页面，未刷新） " + JSON.stringify(afterClick));

  // ---- 7. 新开一个标签页看结果 ----
  const t2 = await openTab(url);
  await sleep(1200);
  say("[7] 新标签页（未点击，验证是否记住展开状态） " + JSON.stringify(await state(t2)));
  await ev(t2.sessionId, `document.getElementById("chips-toggle").click()`);
  await sleep(300);
  say("[8] 手动点一下后 " + JSON.stringify(await state(t2)));

  finish(0);
} catch (e) {
  say("[异常] " + String(e && e.stack || e).slice(0, 600));
  finish(1);
}