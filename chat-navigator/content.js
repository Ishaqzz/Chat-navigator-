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

  const PROXIMITY = {
    radius: 90,
    smoothingMs: 100,
    settleEpsilon: 0.0015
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

      --accent-color: #4b8cff;
      --marker-color: color-mix(in srgb, CanvasText 45%, transparent);
      --marker-length: 22px;
      --tick-scale: 0.5;
      --max-shift: 10px;
      --item-gap: 10px;
    }

    .rail {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: var(--item-gap);
      max-height: 80vh;
      overflow-y: auto;
      padding: 10px 8px;
      border-radius: 8px 0 0 8px;
      background: color-mix(in srgb, Canvas 82%, transparent);
      box-shadow: 0 1px 8px rgb(0 0 0 / 18%);
      pointer-events: auto;
      scrollbar-width: none;
    }
    .rail::-webkit-scrollbar { display: none; }

    :host(.left) .rail {
      align-items: flex-start;
      border-radius: 0 8px 8px 0;
    }

    .tick {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      height: 12px;
      min-height: 12px;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      --effect: 0;
      transform: translateX(calc(var(--effect, 0) * var(--max-shift) * -1));
    }

    :host(.left) .tick {
      justify-content: flex-start;
      transform: translateX(calc(var(--effect, 0) * var(--max-shift)));
    }

    .tick-marker {
      display: block;
      width: var(--marker-length);
      height: 3px;
      border-radius: 3px;
      background: color-mix(in srgb, var(--accent-color) calc(var(--effect, 0) * 100%), var(--marker-color));
      transform: translateY(-50%) scaleX(calc(0.65 + var(--effect, 0) * 0.55));
      transform-origin: right center;
    }
    :host(.left) .tick-marker { transform-origin: left center; }
    .tick:focus-visible { outline: none; }
    .tick:focus-visible .tick-marker {
      background: color-mix(in srgb, var(--accent-color) 70%, var(--marker-color));
    }
    .tick.labeled .tick-marker { display: none; }

    .tick:not(:last-child)::after {
      content: "";
      position: absolute;
      top: calc(100% + (var(--item-gap) - 2px) / 2);
      right: 0;
      width: calc(var(--marker-length) * var(--tick-scale));
      height: 2px;
      border-radius: 2px;
      background: color-mix(in srgb, var(--accent-color) calc(var(--effect, 0) * 100%), var(--marker-color));
      transform: scaleX(calc(0.7 + var(--effect, 0) * 0.6));
      transform-origin: right center;
    }
    :host(.left) .tick:not(:last-child)::after {
      right: auto;
      left: 0;
      transform-origin: left center;
    }

    .tick-index {
      display: block;
      min-width: 1.6ch;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      line-height: 12px;
      text-align: right;
      color: color-mix(in srgb, var(--accent-color) calc(var(--effect, 0) * 100%), CanvasText);
      opacity: calc(0.55 + var(--effect, 0) * 0.45);
    }
    :host(.left) .tick-index { text-align: left; }

    .tooltip {
      position: fixed;
      right: 36px;
      width: max-content;
      max-width: 220px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: 7px 9px;
      border-radius: 6px;
      background: CanvasText;
      color: Canvas;
      font: 12px/1.4 system-ui, sans-serif;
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

  // Proximity animation state (one shared rAF loop for every tick).
  let proximityFrame = null;
  let proximityLastTime = 0;
  const proximityTargets = new Map();
  const proximityValues = new Map();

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

  function now() {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  function cancelProximityLoop() {
    if (proximityFrame !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(proximityFrame);
    }
    proximityFrame = null;
    proximityLastTime = 0;
  }

  function resetProximity() {
    cancelProximityLoop();
    proximityTargets.clear();
    proximityValues.clear();
  }

  function startProximityLoop() {
    if (proximityFrame !== null) return;
    if (typeof requestAnimationFrame !== "function") return;
    proximityLastTime = now();
    proximityFrame = requestAnimationFrame(runProximityFrame);
  }

  function runProximityFrame(timestamp) {
    proximityFrame = null;
    const dt = Math.min(Math.max(timestamp - proximityLastTime, 0), 100);
    proximityLastTime = timestamp;
    const k = 1 - Math.exp(-dt / PROXIMITY.smoothingMs);
    let settled = true;

    rail.querySelectorAll(".tick").forEach((tick) => {
      const target = Math.max(
        proximityTargets.get(tick) || 0,
        tick.classList.contains("active") ? 1 : 0
      );
      const current = proximityValues.get(tick) || 0;
      const next = current + (target - current) * k;
      if (Math.abs(target - next) >= PROXIMITY.settleEpsilon) settled = false;
      proximityValues.set(tick, next);
      tick.style.setProperty("--effect", next.toFixed(4));
    });

    if (settled) {
      proximityLastTime = 0;
      return;
    }
    proximityFrame = requestAnimationFrame(runProximityFrame);
  }

  function updateProximityTargets(clientY) {
    rail.querySelectorAll(".tick").forEach((tick) => {
      const bounds = tick.getBoundingClientRect();
      const center = bounds.top + bounds.height / 2;
      const distance = Math.abs(clientY - center);
      const linear = Math.max(0, Math.min(1, 1 - distance / PROXIMITY.radius));
      proximityTargets.set(tick, linear * linear * (3 - 2 * linear));
    });
    startProximityLoop();
  }

  function clearProximityTargets() {
    proximityTargets.forEach((_value, tick) => proximityTargets.set(tick, 0));
    startProximityLoop();
  }

  rail.addEventListener("pointermove", (event) => {
    updateProximityTargets(event.clientY);
  });
  rail.addEventListener("pointerleave", () => {
    clearProximityTargets();
  });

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
    startProximityLoop();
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

  function shortPromptText(message) {
    const prompt = (message.innerText || message.textContent || "").replace(/\s+/g, " ").trim();
    if (!prompt) return "";
    const words = prompt.split(" ").filter(Boolean);
    let short = words.slice(0, 5).join(" ");
    if (words.length > 5) short += "…";
    if (short.length > 36) short = `${short.slice(0, 35).trimEnd()}…`;
    return short;
  }

  function render(messages, force = false) {
    host.style.left = settings.side === "left" ? "0" : "auto";
    host.style.right = settings.side === "left" ? "auto" : "0";
    if (!messages.length) {
      clearTimeout(noMessagesTimer);
      noMessagesTimer = setTimeout(() => {
        if (getMessages().length) return;
        host.remove();
        resetProximity();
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
      resetProximity();
      return;
    }

    if (!host.isConnected) document.documentElement.append(host);
    if (sameMessages(messages) && !force) return;

    currentMessages = messages;
    host.dataset.tickCount = String(messages.length);
    const rebuildCount = Number(host.dataset.rebuildCount || 0) + 1;
    host.dataset.rebuildCount = String(rebuildCount);
    rail.replaceChildren();
    resetProximity();
    observeActiveMessages();
    messages.forEach((message, index) => {
      const tick = document.createElement("button");
      tick.className = "tick";
      tick.type = "button";

      const marker = document.createElement("span");
      marker.className = "tick-marker";
      marker.setAttribute("aria-hidden", "true");
      tick.append(marker);

      if (settings.showNumbers) {
        tick.classList.add("labeled");
        const indexLabel = document.createElement("span");
        indexLabel.className = "tick-index";
        indexLabel.textContent = String(index + 1);
        tick.append(indexLabel);
      }

      tick.setAttribute("aria-label", `Go to prompt ${index + 1}`);
      messageTicks.set(message, tick);

      function showTooltip() {
        const bounds = tick.getBoundingClientRect();
        const tooltipText = shortPromptText(message);
        tooltip.style.top = `${Math.max(4, bounds.top + bounds.height / 2 - 16)}px`;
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
    startProximityLoop();

    if (!host.isConnected) document.documentElement.append(host);
  }

  function refresh() {
    render(getMessages());
  }

  function updateSettings(nextSettings) {
    settings = { ...settings, ...nextSettings };
    if (!settings.enabled) {
      host.remove();
      resetProximity();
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
