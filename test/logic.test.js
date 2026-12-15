// Browser-free logic test for Chat Prompt Navigator (jsdom, stubbed Chrome APIs).
// Usage: npm install --save-dev jsdom && node test/logic.test.js
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(__dirname, "mock-chat.html"), "utf8");
const adapters = fs.readFileSync(path.join(root, "chat-navigator", "adapters.js"), "utf8");
const content = fs.readFileSync(path.join(root, "chat-navigator", "content.js"), "utf8");

const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://claude.ai/chat/abc", pretendToBeVisual: true });
const w = dom.window;

// Stub chrome.storage
const store = { enabled: true, side: "right", showNumbers: false };
const listeners = [];
w.chrome = {
  runtime: { lastError: null },
  storage: {
    sync: {
      get(d, cb) { cb({ ...d, ...store }); },
      set(v, cb) {
        const ch = {};
        Object.entries(v).forEach(([k, x]) => { ch[k] = { newValue: x }; store[k] = x; });
        listeners.forEach((l) => l(ch, "sync"));
        cb && cb();
      }
    },
    onChanged: { addListener(l) { listeners.push(l); } }
  }
};
// jsdom has no layout: treat every observed element as visible, record scrolls
w.IntersectionObserver = class {
  constructor(cb) { this.cb = cb; }
  observe(el) { this.cb([{ target: el, isIntersecting: true }]); }
  disconnect() {}
};
w.Element.prototype.scrollIntoView = function () { w.__scrolled = this; };

w.eval(adapters);
w.eval(content);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const host = () => w.document.querySelector("#chat-prompt-navigator");
const ticks = () => host().shadowRoot.querySelectorAll(".tick");
const users = () => w.document.querySelectorAll('[data-testid="user-message"]');
const results = [];
function check(name, ok, extra = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " -> " + extra : ""}`);
}
const key = (k) => new w.KeyboardEvent("keydown", { key: k, altKey: true, bubbles: true });

(async () => {
  await sleep(100);
  check("rail injected with one tick per user prompt (30)", ticks().length === 30, `ticks=${ticks().length}`);

  ticks()[2].click();
  check("clicking tick 3 scrolls to prompt 3", w.__scrolled === users()[2]);

  w.document.dispatchEvent(key("ArrowDown"));
  check("Alt+Down moves to next prompt", w.__scrolled === users()[3]);
  w.document.dispatchEvent(key("ArrowUp"));
  w.document.dispatchEvent(key("ArrowUp"));
  check("Alt+Up moves to previous prompt", w.__scrolled === users()[1]);

  w.document.getElementById("add-message").click();
  await sleep(700);
  check("adding a user message adds exactly one tick", ticks().length === 31, `ticks=${ticks().length}`);

  w.chrome.storage.sync.set({ side: "left" });
  check("side=left applies live", host().style.left === "0px" && host().classList.contains("left"));
  w.chrome.storage.sync.set({ showNumbers: true });
  check("number labels apply live", ticks()[0].textContent === "1");
  w.chrome.storage.sync.set({ enabled: false });
  check("disabling removes the rail", host() === null);
  w.chrome.storage.sync.set({ enabled: true });
  check("re-enabling restores the rail", host() !== null && ticks().length === 31);

  // Streaming into an assistant message must not rebuild the rail
  const before = Number(host().dataset.rebuildCount);
  const lastAssistant = [...w.document.querySelectorAll('[data-testid="assistant-message"]')].pop();
  const p = lastAssistant.querySelector("p");
  const iv = setInterval(() => { p.textContent += " tok"; }, 50);
  await sleep(1500);
  clearInterval(iv);
  const rebuilds = Number(host().dataset.rebuildCount) - before;
  check("streaming causes no rebuild", rebuilds === 0, `rebuilds=${rebuilds}`);

  // A new prompt added WHILE streaming continues must get a tick within ~1s
  const iv2 = setInterval(() => { p.textContent += " tok"; }, 50);
  w.document.getElementById("add-message").click(); // assistant
  w.document.getElementById("add-message").click(); // user
  const n0 = ticks().length;
  await sleep(1000);
  const during = ticks().length;
  clearInterval(iv2);
  check("new prompt gets a tick while streaming continues", during === n0 + 1, `before=${n0} during=${during}`);

  // Switching to an empty chat removes the rail
  w.history.pushState({}, "", "/chat/xyz");
  w.document.getElementById("conversation").replaceChildren();
  await sleep(2300);
  check("empty chat removes the rail", host() === null);

  const ok = results.every(Boolean);
  console.log(ok ? "ALL PASS" : "SOME FAIL");
  process.exit(ok ? 0 : 1);
})();
