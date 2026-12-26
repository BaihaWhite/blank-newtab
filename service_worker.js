"use strict";

var ALARM_TICK = "blank-timer-tick";
var ALARM_DONE = "blank-timer-done";

async function paintBadge() {
  var st = await chrome.storage.session.get("timer").catch(function () { return {}; });
  var t = st && st.timer;
  if (!t || !t.deadline) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }
  var left = t.deadline - Date.now();
  if (left <= 0) {
    await chrome.action.setBadgeText({ text: "✓" });
    await chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
    return;
  }
  var min = Math.max(1, Math.ceil(left / 60000));
  await chrome.action.setBadgeText({ text: min + "m" });
  await chrome.action.setBadgeBackgroundColor({ color: "#146eff" });
}

async function apply(deadline) {
  if (deadline) await chrome.storage.session.set({ timer: { deadline: deadline } });
  else await chrome.storage.session.remove("timer");
  await chrome.alarms.clear(ALARM_TICK);
  await chrome.alarms.clear(ALARM_DONE);
  if (deadline && deadline > Date.now()) {
    chrome.alarms.create(ALARM_DONE, { when: deadline });
    chrome.alarms.create(ALARM_TICK, { periodInMinutes: 1, delayInMinutes: 1 });
  }
  await paintBadge();
}

chrome.runtime.onMessage.addListener(function (msg, sender, respond) {
  if (!msg || !msg.type) return;
  if (msg.type === "timer:set") {
    apply(msg.deadline).then(function () { respond({ ok: true }); });
    return true;
  }
  if (msg.type === "timer:clear") {
    apply(null).then(function () { respond({ ok: true }); });
    return true;
  }
});

chrome.alarms.onAlarm.addListener(function (a) {
  if (a.name === ALARM_DONE) {
    chrome.action.setBadgeText({ text: "✓" });
    chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
    return;
  }
  if (a.name === ALARM_TICK) paintBadge();
});

chrome.action.onClicked.addListener(function () {
  chrome.tabs.create({ url: "chrome://newtab/" });
});

chrome.runtime.onStartup.addListener(function () { paintBadge(); });
chrome.runtime.onInstalled.addListener(function () { paintBadge(); });
