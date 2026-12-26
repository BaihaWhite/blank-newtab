import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";

const BIN = process.env.BIN;
const PROFILE = "G:\\workspace\\newtabextension\\.tmp-theme";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  for (let p = 9500; p < 9600; p++) {
    const free = await new Promise((res) => {
      const s = net.connect(p, "127.0.0.1");
      s.on("connect", () => { s.destroy(); res(false); });
      s.on("error", () => res(true));
    });
    if (free) return p;
  }
  throw new Error("no port");
}

const PORT = await freePort();
fs.rmSync(PROFILE, { recursive: true, force: true });
const child = spawn(BIN, ["--user-data-dir=" + PROFILE, "--remote-debugging-port=" + PORT,
  "--no-first-run", "--disable-gpu", "--headless=new", "--window-size=900,600", "about:blank"], { stdio: "ignore" });

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url); this.next = 1; this.pending = new Map();
    this.readyP = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data); const p = m.id && this.pending.get(m.id);
      if (!p) return; this.pending.delete(m.id);
      m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    };
  }
  send(method, params = {}, sessionId) {
    const id = this.next++; const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify(payload)); });
  }
}

let cdp = null;
function done(code, text) { try { console.log(text); } catch {} try { cdp.ws.close(); } catch {} try { child.kill("SIGKILL"); } catch {} process.exit(code); }
setTimeout(() => done(2, "[watchdog]"), 45000);

try {
  let ver = null;
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch("http://127.0.0.1:" + PORT + "/json/version"); if (r.ok) { ver = await r.json(); break; } } catch {}
    await sleep(250);
  }
  if (!ver) throw new Error("port never opened");
  cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.readyP;

  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Page.navigate", { url: "file:///G:/workspace/newtabextension/test/preview.html?settings" }, sessionId);
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const st = await cdp.send("Runtime.evaluate", { expression: "document.readyState + \"|\" + typeof applyTheme", returnByValue: true }, sessionId);
    if (String(st.result.value).indexOf("function") >= 0) break;
  }

  const ev = async (expr) => {
    const r = await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) return "ERR: " + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text);
    return r.result.value;
  };

  const sample = "getComputedStyle(document.documentElement).backgroundColor";
  const probe = `(async function(){
    const out = [];
    const t0 = performance.now();
    applyTheme("light", true);
    for (let i = 0; i < 11; i++) {
      out.push(Math.round(performance.now() - t0) + "ms " + getComputedStyle(document.documentElement).backgroundColor);
      await new Promise(r => setTimeout(r, 40));
    }
    return out.join(" ; ");
  })()`;

  const diag = await ev(`location.href + " | readyState=" + document.readyState + " | applyTheme=" + typeof applyTheme`);
  if (String(diag).indexOf("function") < 0) done(1, "[页面没加载] " + diag);

  const animated = await ev(probe);
  await sleep(600);
  const jump = await ev(`(async function(){
    const out = [];
    applyTheme("dark", false);
    for (let i = 0; i < 4; i++) {
      out.push(getComputedStyle(document.documentElement).backgroundColor);
      await new Promise(r => setTimeout(r, 40));
    }
    return out.join(" | ");
  })()`);

  done(0, ["带过渡（点滑块）：", animated, "", "不带过渡（首次应用）：", jump].join("\n"));
} catch (e) {
  done(1, "[异常] " + String(e && e.message || e));
}