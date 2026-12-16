(() => {
  "use strict";

  const CONFIG = {
    debounceMs: 150,
    urlPollMs: 750,
    initialPollMs: 100,
    initialPollDurationMs: 4000,
    defaultSettings: {
      enabled: true,
      side: "right",
      showNumbers: false
    }
  };

  const PROXIMITY = {
    radius: 100,
    smoothingMs: 90,
    settleEpsilon: 0.002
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
      color-scheme: dark;
    }

    :host(.left) {
      left: 0;
      right: auto;
    }

    .rail {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 14px;
      max-height: 80vh;
      overflow-y: auto;
      padding: 14px 16px;
      border: 1px solid transparent;
      border-radius: 16px;
      background: transparent;
      pointer-events: auto;
      scrollbar-width: none;
      transition: background-color 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;
    }
    .rail::-webkit-scrollbar { display: none; }

    :host(.left) .rail { align-items: flex-start; }

    .rail:hover,
    .rail:focus-within {
      background: #202124;
      border-color: #303134;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }

    .tick-row {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 12px;
      max-width: 100%;
    }

    :host(.left) .tick-row { justify-content: flex-start; }

    .tick {
      order: 2;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
    }

    :host(.left) .tick { order: 1; }

    .tick:focus-visible { outline: none; }
    .tick:focus-visible .tick-dash {
      background: #669DF6;
      box-shadow: 0 0 6px rgba(102, 157, 246, 0.55);
    }

    .tick-dash {
      order: 2;
      display: block;
      width: calc(10px + var(--effect, 0) * 8px);
      height: calc(2.5px + var(--effect, 0) * 1px);
      border-radius: 2px;
      background: color-mix(in srgb, #669DF6 calc(var(--effect, 0) * 100%), #5F6368);
      box-shadow: 0 0 calc(var(--effect, 0) * 8px) rgba(102, 157, 246, calc(var(--effect, 0) * 0.6));
      transition: width 0.12s ease, height 0.12s ease, background-color 0.12s ease, box-shadow 0.12s ease;
    }

    :host(.left) .tick-dash { order: 1; }

    .tick-row:hover .tick-dash { background: #9AA0A6; }

    .tick[aria-current="location"] .tick-dash,
    .tick-row.is-active .tick-dash {
      width: 14px;
      background: #669DF6;
      box-shadow: 0 0 6px rgba(102, 157, 246, 0.55);
    }

    .tick-index {
      order: 1;
      max-width: 0;
      overflow: hidden;
      white-space: nowrap;
      color: #9AA0A6;
      font: 500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
      opacity: 0;
      transition: max-width 0.22s ease, opacity 0.18s ease, color 0.18s ease;
    }

    :host(.left) .tick-index { order: 2; }

    .rail:hover .tick-index,
    .rail:focus-within .tick-index {
      max-width: 3ch;
      opacity: 1;
    }

    .tick-row.is-active .tick-index { color: #669DF6; font-weight: 600; }

    .tick-preview {
      order: 1;
      max-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: #9AA0A6;
      font: 500 13px/1.3 system-ui, -apple-system, sans-serif;
      text-align: right;
      opacity: 0;
      pointer-events: none;
      transition: max-width 0.24s ease, opacity 0.18s ease, color 0.18s ease;
    }

    :host(.left) .tick-preview { order: 2; text-align: left; }

    .rail:hover .tick-preview,
    .rail:focus-within .tick-preview {
      max-width: 220px;
      opacity: 1;
    }

    .tick-row:hover .tick-preview { color: #E8EAED; }

    .tick-row.is-active .tick-preview {
      color: #669DF6;
      font-weight: 600;
    }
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

  // Proximity wave animation state
  let proximityFrame = null;
  let proximityLastTime = 0;
  const proximityTargets = new Map();
  const proximityValues = new Map();

  function now() {
    return typeof performance !== "undefined" && performance.now
      ? performance.now()
      : Date.now();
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

    rail.querySelectorAll(".tick-row").forEach((row) => {
      const target = Math.max(
        proximityTargets.get(row) || 0,
        row.classList.contains("is-active") ? 0.6 : 0
      );
      const current = proximityValues.get(row) || 0;
      const next = current + (target - current) * k;
      if (Math.abs(target - next) >= PROXIMITY.settleEpsilon) settled = false;
      proximityValues.set(row, next);
      row.style.setProperty("--effect", next.toFixed(4));
    });

    if (settled) {
      proximityLastTime = 0;
      return;
    }
    proximityFrame = requestAnimationFrame(runProximityFrame);
  }

  function updateProximityTargets(clientY) {
    rail.querySelectorAll(".tick-row").forEach((row) => {
      const bounds = row.getBoundingClientRect();
      const center = bounds.top + bounds.height / 2;
      const distance = Math.abs(clientY - center);
      const linear = Math.max(0, Math.min(1, 1 - distance / PROXIMITY.radius));
      // Smoothstep for natural falloff
      proximityTargets.set(row, linear * linear * (3 - 2 * linear));
    });
    startProximityLoop();
  }

  function clearProximityTargets() {
    proximityTargets.forEach((_v, row) => proximityTargets.set(row, 0));
    startProximityLoop();
  }

  rail.addEventListener("pointermove", (event) => {
    updateProximityTargets(event.clientY);
  });
  rail.addEventListener("pointerleave", () => {
    clearProximityTargets();
  });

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

  function previewText(message, index) {
    const raw = (message.innerText || message.textContent || "").replace(/\s+/g, " ").trim();
    if (!raw) {
      const hasImage = message.querySelector?.("img, picture, [role='img']");
      return hasImage ? "image.png" : `Prompt ${index + 1}`;
    }

    const words = raw.split(" ").filter(Boolean);
    let preview = words.slice(0, 5).join(" ");
    let truncated = words.length > 5;
    if (preview.length > 32) {
      preview = preview.slice(0, 29).trimEnd();
      truncated = true;
    }
    return truncated ? `${preview}...` : preview;
  }

  function applyActiveMessage(message) {
    if (!message) return;
    activeMessage = message;
    messageTicks.forEach((tick, candidate) => {
      const active = candidate === activeMessage;
      tick.classList.toggle("active", active);
      tick.closest(".tick-row")?.classList.toggle("is-active", active);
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
      const row = document.createElement("div");
      row.className = "tick-row";

      const tick = document.createElement("button");
      tick.className = "tick";
      tick.type = "button";

      const dash = document.createElement("span");
      dash.className = "tick-dash";
      dash.setAttribute("aria-hidden", "true");
      tick.append(dash);

      if (settings.showNumbers) {
        const indexLabel = document.createElement("span");
        indexLabel.className = "tick-index";
        indexLabel.textContent = String(index + 1);
        tick.append(indexLabel);
      }

      tick.setAttribute("aria-label", `Go to prompt ${index + 1}`);
      messageTicks.set(message, tick);

      const preview = document.createElement("span");
      preview.className = "tick-preview";
      preview.textContent = previewText(message, index);

      tick.addEventListener("click", () => {
        setActiveMessage(message);
        message.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      row.append(tick, preview);
      rail.append(row);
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

  // Fast initial polling: check for messages every 100ms for first 4 seconds.
  // This catches SPA-rendered content much faster than MutationObserver + debounce.
  function startInitialPolling() {
    const startTime = now();
    const pollInterval = setInterval(() => {
      const elapsed = now() - startTime;
      if (elapsed >= CONFIG.initialPollDurationMs) {
        clearInterval(pollInterval);
        return;
      }
      const messages = getMessages();
      if (messages.length) {
        clearInterval(pollInterval);
        render(messages);
      }
    }, CONFIG.initialPollMs);
  }

  refresh();
  startInitialPolling();
  observeDocument();
})();
