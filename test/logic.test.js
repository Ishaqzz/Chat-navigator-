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

  // --- LineSidebar-style rail: markers, cursor proximity, horizontal tooltip ---
  const railEl = host().shadowRoot.querySelector(".rail");
  check("every tick renders a .tick-marker", host().shadowRoot.querySelectorAll(".tick .tick-marker").length === during);

  const firstTick = ticks()[0];
  railEl.dispatchEvent(new w.MouseEvent("pointermove", { clientY: 10, bubbles: true }));
  await sleep(300);
  const effect = Number(firstTick.style.getPropertyValue("--effect") || 0);
  check("pointer proximity drives --effect", effect > 0 && effect <= 1, `effect=${effect}`);

  railEl.dispatchEvent(new w.MouseEvent("pointerleave", { bubbles: true }));
  await sleep(1500);
  const settledEffect = Number(ticks()[5].style.getPropertyValue("--effect") || 0);
  check("proximity decays back toward zero", settledEffect < 0.05, `effect=${settledEffect}`);
  const activeEffect = Number(firstTick.style.getPropertyValue("--effect") || 0);
  check("active tick stays fully lit", activeEffect > 0.95, `effect=${activeEffect}`);

  users()[0].innerHTML = "<p>alpha beta gamma delta epsilon zeta eta theta</p>";
  firstTick.dispatchEvent(new w.MouseEvent("pointerenter", { bubbles: true }));
  const tooltipEl = host().shadowRoot.querySelector(".tooltip");
  check("tooltip shows on hover", tooltipEl.hidden === false);
  check("tooltip keeps only the first five words", tooltipEl.textContent === "alpha beta gamma delta epsilon…",
    `text="${tooltipEl.textContent}"`);
  check("tooltip text is at most 36 chars", tooltipEl.textContent.length <= 36, `len=${tooltipEl.textContent.length}`);
  firstTick.dispatchEvent(new w.MouseEvent("pointerleave", { bubbles: true }));
  check("tooltip hides on leave", tooltipEl.hidden === true);

  // Switching to an empty chat removes the rail
  w.history.pushState({}, "", "/chat/xyz");
  w.document.getElementById("conversation").replaceChildren();
  await sleep(2300);
  check("empty chat removes the rail", host() === null);

  // --- Gemini / ChatGPT adapter fixtures (jsdom only, no live sites) ---
  const mockGeminiHtml = fs.readFileSync(path.join(__dirname, "mock-gemini.html"), "utf8");
  const mockChatgptHtml = fs.readFileSync(path.join(__dirname, "mock-chatgpt.html"), "utf8");

  function createEnv(url, htmlText) {
    const envDom = new JSDOM(htmlText, { runScripts: "dangerously", url, pretendToBeVisual: true });
    const envW = envDom.window;
    envW.chrome = {
      runtime: { lastError: null },
      storage: {
        sync: {
          get(d, cb) { cb({ ...d }); },
          set(v, cb) { cb && cb(); }
        },
        onChanged: { addListener() {} }
      }
    };
    envW.IntersectionObserver = class {
      constructor(cb) { this.cb = cb; }
      observe(el) { this.cb([{ target: el, isIntersecting: true }]); }
      disconnect() {}
    };
    envW.Element.prototype.scrollIntoView = function () { envW.__scrolled = this; };
    envW.eval(adapters);
    envW.eval(content);
    return envW;
  }

  const envTicks = (envW) => envW.document.querySelector("#chat-prompt-navigator")?.shadowRoot.querySelectorAll(".tick");

  const adapterCfg = w.ChatNavAdapters;
  check("chatgpt adapter: virtualized with 4 ordered selectors in main",
    adapterCfg["chatgpt.com"].virtualized === true &&
    adapterCfg["chatgpt.com"].userMsg.length === 4 &&
    adapterCfg["chatgpt.com"].container.join(",") === "main");
  check("gemini adapter: not virtualized, single selector in main",
    adapterCfg["gemini.google.com"].virtualized === false &&
    adapterCfg["gemini.google.com"].userMsg.length === 1 &&
    adapterCfg["gemini.google.com"].container.join(",") === "main");
  check("claude adapter: not virtualized (selector unverified, unchanged)",
    adapterCfg["claude.ai"].virtualized === false && adapterCfg["claude.ai"].userMsg.length === 1);

  // Gemini: user-query inside main, 1 tick per prompt
  const gemW = createEnv("https://gemini.google.com/app/abc", mockGeminiHtml);
  await sleep(100);
  const gemUsers = gemW.document.querySelectorAll(adapterCfg["gemini.google.com"].userMsg[0]);
  check("gemini rail has one tick per user prompt (3)", envTicks(gemW).length === 3 && gemUsers.length === 3,
    `ticks=${envTicks(gemW).length}`);
  envTicks(gemW)[1].click();
  check("gemini tick 2 scrolls to prompt 2", gemW.__scrolled === gemUsers[1]);

  // ChatGPT (current DOM): legacy selector matches 0, primary selector matches 4/4
  const gptW = createEnv("https://chatgpt.com/c/abc", mockChatgptHtml);
  await sleep(100);
  const gptAdapter = adapterCfg["chatgpt.com"];
  const gptPrimary = gptW.document.querySelectorAll(gptAdapter.userMsg[0]);
  const gptLegacyCount = gptW.document.querySelectorAll(gptAdapter.userMsg[gptAdapter.userMsg.length - 1]).length;
  check("chatgpt legacy selector matches 0 on current DOM", gptLegacyCount === 0, `legacy=${gptLegacyCount}`);
  check("chatgpt rail has one tick per user prompt (4)", envTicks(gptW).length === 4 && gptPrimary.length === 4,
    `ticks=${envTicks(gptW).length}`);
  envTicks(gptW)[2].click();
  check("chatgpt tick 3 scrolls to prompt 3", gptW.__scrolled === gptPrimary[2]);

  // ChatGPT fallback: only the 2nd selector present
  const bubbleW = createEnv("https://chatgpt.com/c/def",
    `<!doctype html><body><main><div data-user-message-bubble="true"><p>Q1</p></div><div><p>A1</p></div><div data-user-message-bubble="true"><p>Q2</p></div></main></body>`);
  await sleep(100);
  check("chatgpt falls back to bubble selector (2 ticks)", envTicks(bubbleW).length === 2,
    `ticks=${envTicks(bubbleW).length}`);

  // ChatGPT fallback: only the legacy trailing selector present
  const legacyW = createEnv("https://chatgpt.com/c/ghi",
    `<!doctype html><body><main><div data-message-author-role="user"><p>Q1</p></div><div><p>A1</p></div><div data-message-author-role="user"><p>Q2</p></div></main></body>`);
  await sleep(100);
  check("chatgpt falls back to legacy selector (2 ticks)", envTicks(legacyW).length === 2,
    `ticks=${envTicks(legacyW).length}`);

  // Ordered arrays: first matching selector wins (no merging across selectors)
  const precW = createEnv("https://chatgpt.com/c/jkl",
    `<!doctype html><body><main><div data-conversation-role="user"><p>Q1</p></div><div data-message-author-role="user"><p>X1</p></div><div data-conversation-role="user"><p>Q2</p></div><div data-message-author-role="user"><p>X2</p></div><div data-message-author-role="user"><p>X3</p></div></main></body>`);
  await sleep(100);
  check("chatgpt first selector wins over legacy (2 ticks, not 5)", envTicks(precW).length === 2,
    `ticks=${envTicks(precW).length}`);

  const ok = results.every(Boolean);
  console.log(ok ? "ALL PASS" : "SOME FAIL");
  process.exit(ok ? 0 : 1);
})();
