(() => {
  "use strict";

  const CONFIG = {
    debounceMs: 400,
    urlPollMs: 750,
    defaultSettings: {
      enabled: true,
      side: "right",
      showNumbers: false
    }
  };

  const adapter = globalThis.ChatNavAdapters?.[location.hostname];
  if (!adapter) {
    console.warn("[ChatNav] No adapter is configured for this site.");
    return;
  }

  const styleText = `
    :host {
      position: fixed;
      top: 50%;
      right: 0;
      width: max-content;
      z-index: 2147483647;
      transform: translateY(-50%);
      pointer-events: none;
      color-scheme: light dark;
    }
    :host(.left) .rail { border-radius: 0 8px 8px 0; }
    .rail {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 5px;
      max-height: 80vh;
      overflow-y: auto;
      padding: 8px 7px;
      border-radius: 8px 0 0 8px;
      background: color-mix(in srgb, Canvas 88%, transparent);
      box-shadow: 0 1px 8px rgb(0 0 0 / 18%);
      pointer-events: auto;
      scrollbar-width: none;
    }
    .rail::-webkit-scrollbar { display: none; }
    .tick {
      position: relative;
      width: 14px;
      height: 16px;
      min-height: 16px;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
    }
    .tick::before {
      content: "";
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      height: 3px;
      transform: translateY(-50%);
      border-radius: 3px;
      background: color-mix(in srgb, CanvasText 35%, transparent);
    }
    .tick.labeled {
      width: auto;
      min-width: 20px;
      height: 18px;
      min-height: 18px;
      padding: 0 4px;
      border-radius: 4px;
      color: CanvasText;
      font: 600 11px/18px system-ui, sans-serif;
      text-align: center;
    }
    .tick.labeled::before {
      display: none;
    }
    .tick.labeled:hover,
    .tick.labeled:focus-visible,
    .tick.labeled.active {
      background: #4b8cff;
      color: #ffffff;
    }
    .tick:hover::before, .tick:focus-visible::before, .tick.active::before {
      background: #4b8cff;
    }
    .tick:focus-visible { outline: none; }
    .tooltip {
      position: fixed;
      right: 36px;
      width: max-content;
      max-width: 220px;
      padding: 5px 9px;
      border-radius: 6px;
      background: CanvasText;
      color: Canvas;
      font: 12px/1.3 system-ui, sans-serif;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: none;
      box-shadow: 0 2px 10px rgb(0 0 0 / 20%);
    }
    .tooltip[hidden] { display: none; }
  `;

  const host = document.createElement("div");
  host.id = "chat-prompt-navigator";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styleText;
  shadow.append(style);

  const rail = document.createElement("nav");
  rail.className = "rail";
  rail.setAttribute("aria-label", "User prompts");
  shadow.append(rail);

  const tooltip = document.createElement("div");
  tooltip.className = "tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  shadow.append(tooltip);

  let currentMessages = [];
  let settings = { ...CONFIG.defaultSettings };
  let noMessagesTimer;
  let activeObserver;
  let activeMessage = null;
  let navigationLockTimer;
  let navigationLocked = false;
  let currentUrl = location.href;
  const visibleMessages = new Set();
  const messageTicks = new Map();

  function resolveContainer() {
    const selectors = Array.isArray(adapter.container)
      ? adapter.container
      : [adapter.container].filter(Boolean);
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el) return el;
    }
    return document.body;
  }

  function getMessages() {
    const root = resolveContainer();
    const selectors = Array.isArray(adapter.userMsg)
      ? adapter.userMsg
      : [adapter.userMsg].filter(Boolean);

    for (const selector of selectors) {
      const matches = Array.from(root.querySelectorAll(selector));
      if (matches.length) return [...new Set(matches)];
    }
    return [];
  }

  function sameMessages(nextMessages) {
    return currentMessages.length === nextMessages.length &&
      currentMessages.every((message, index) => message === nextMessages[index]);
  }

  function applyActiveMessage(message) {
    if (!message) return;
    activeMessage = message;
    messageTicks.forEach((tick, candidate) => {
      const active = candidate === activeMessage;
      tick.classList.toggle("active", active);
      if (active) {
        tick.setAttribute("aria-current", "location");
        host.dataset.activeTick = String(currentMessages.indexOf(candidate) + 1);
      } else {
        tick.removeAttribute("aria-current");
      }
    });
  }

  function setActiveMessage(message) {
    if (!message) return;
    navigationLocked = true;
    clearTimeout(navigationLockTimer);
    navigationLockTimer = setTimeout(() => { navigationLocked = false; }, 1400);
    applyActiveMessage(message);
  }

  function updateActiveTick() {
    if (navigationLocked) return;
    const viewportMiddle = window.innerHeight / 2;
    const visible = currentMessages.filter((message) => visibleMessages.has(message));
    if (!visible.length) return;

    activeMessage = visible.reduce((closest, message) => {
      const closestDistance = Math.abs(closest.getBoundingClientRect().top - viewportMiddle);
      const messageDistance = Math.abs(message.getBoundingClientRect().top - viewportMiddle);
      return messageDistance < closestDistance ? message : closest;
    });

    applyActiveMessage(activeMessage);
  }

  function observeActiveMessages() {
    activeObserver?.disconnect();
    visibleMessages.clear();
    messageTicks.clear();
    activeObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visibleMessages.add(entry.target);
        else visibleMessages.delete(entry.target);
      });
      updateActiveTick();
    }, { threshold: [0, 0.1, 0.5, 1] });
  }

  function render(messages, force = false) {
    host.style.left = settings.side === "left" ? "0" : "auto";
    host.style.right = settings.side === "left" ? "auto" : "0";
    if (!messages.length) {
      clearTimeout(noMessagesTimer);
      noMessagesTimer = setTimeout(() => {
        if (getMessages().length) return;
        host.remove();
        currentMessages = [];
        activeObserver?.disconnect();
        visibleMessages.clear();
        messageTicks.clear();
        console.debug("[ChatNav] No user prompts found for this conversation.");
      }, 1500);
      return;
    }

    clearTimeout(noMessagesTimer);
    host.classList.toggle("left", settings.side === "left");
    if (!settings.enabled) {
      host.remove();
      return;
    }

    if (!host.isConnected) document.documentElement.append(host);
    if (sameMessages(messages) && !force) return;

    currentMessages = messages;
    host.dataset.tickCount = String(messages.length);
    const rebuildCount = Number(host.dataset.rebuildCount || 0) + 1;
    host.dataset.rebuildCount = String(rebuildCount);
    rail.replaceChildren();
    observeActiveMessages();
    messages.forEach((message, index) => {
      const tick = document.createElement("button");
      tick.className = "tick";
      tick.type = "button";
      if (settings.showNumbers) {
        tick.classList.add("labeled");
        tick.textContent = String(index + 1);
      }
      tick.setAttribute("aria-label", `Go to prompt ${index + 1}`);
      messageTicks.set(message, tick);

      function showTooltip() {
        const bounds = tick.getBoundingClientRect();
        const hostBounds = host.getBoundingClientRect();
        const prompt = (message.innerText || message.textContent || "").replace(/\s+/g, " ").trim();
        const words = prompt.split(" ").filter(Boolean);
        const shortPreview = words.slice(0, 5).join(" ");
        const tooltipText = words.length > 5 || shortPreview.length > 36
          ? `${shortPreview.slice(0, 36).trimEnd()}...`
          : shortPreview;
        tooltip.style.top = `${Math.max(4, bounds.top - hostBounds.top + bounds.height / 2 - 16)}px`;
        tooltip.style.left = settings.side === "left" ? "36px" : "auto";
        tooltip.style.right = settings.side === "left" ? "auto" : "36px";
        tooltip.textContent = tooltipText;
        tooltip.hidden = !tooltip.textContent;
      }

      tick.addEventListener("pointerenter", showTooltip);
      tick.addEventListener("pointerleave", () => { tooltip.hidden = true; });
      tick.addEventListener("focus", showTooltip);
      tick.addEventListener("blur", () => { tooltip.hidden = true; });
      tick.addEventListener("click", () => {
        setActiveMessage(message);
        message.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      rail.append(tick);
      activeObserver.observe(message);
    });
    updateActiveTick();

    if (!host.isConnected) document.documentElement.append(host);
  }

  function refresh() {
    render(getMessages());
  }

  function updateSettings(nextSettings) {
    settings = { ...settings, ...nextSettings };
    if (!settings.enabled) {
      host.remove();
      return;
    }
    render(getMessages(), true);
  }

  function observeDocument() {
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      setTimeout(() => {
        pending = false;
        refresh();
      }, CONFIG.debounceMs);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  setInterval(() => {
    if (location.href === currentUrl) return;
    currentUrl = location.href;
    refresh();
  }, CONFIG.urlPollMs);

  chrome.storage.sync.get(CONFIG.defaultSettings, (storedSettings) => {
    if (chrome.runtime.lastError) {
      console.warn("[ChatNav] Could not load settings; using defaults.", chrome.runtime.lastError.message);
      return;
    }
    updateSettings(storedSettings);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync") return;
    const changedSettings = {};
    Object.keys(CONFIG.defaultSettings).forEach((key) => {
      if (changes[key]) {
        changedSettings[key] = changes[key].newValue === undefined
          ? CONFIG.defaultSettings[key]
          : changes[key].newValue;
      }
    });
    if (Object.keys(changedSettings).length) updateSettings(changedSettings);
  });

  document.addEventListener("keydown", (event) => {
    if (!settings.enabled || !event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    const target = event.target;
    if (target instanceof HTMLElement &&
      (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;

    const activeIndex = currentMessages.indexOf(activeMessage);
    const nextIndex = activeIndex + (event.key === "ArrowDown" ? 1 : -1);
    if (nextIndex < 0 || nextIndex >= currentMessages.length) return;
    event.preventDefault();
    setActiveMessage(currentMessages[nextIndex]);
    currentMessages[nextIndex].scrollIntoView({ behavior: "smooth", block: "start" });
  });

  refresh();
  observeDocument();
})();
