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
      gap: 8px;
      max-height: 80vh;
      overflow-y: auto;
      padding: 10px 14px;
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
      cursor: pointer;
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

  let entries = [];
  let entryByKey = new Map();
  let renderedSignature = "";
  let settings = { ...CONFIG.defaultSettings };
  let noMessagesTimer;
  let activeObserver;
  let activeKey = null;
  let navigationLockTimer;
  let navigationLocked = false;
  let currentUrl = location.href;
  let scrollContainer = null;
  let scanToken = 0;
  let scanScheduledUrl = null;
  let scanning = false;
  let navigationToken = 0;
  const visibleKeys = new Set();
  const messageTicks = new Map();
  const messageKeyMap = new WeakMap();
  let observedItems = [];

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
    if (root !== document.body && document.body) {
      for (const selector of selectors) {
        const matches = Array.from(document.body.querySelectorAll(selector));
        if (matches.length) return [...new Set(matches)];
      }
    }
    return [];
  }

  const HIDDEN_LABEL_SELECTOR = [
    ".sr-only",
    ".visually-hidden",
    ".cdk-visually-hidden",
    "[hidden]",
    "[aria-hidden='true']",
    "button",
    "svg",
    "style",
    "script"
  ].join(",");

  function rawPromptText(message) {
    let source = message;
    if (message?.cloneNode && message.querySelector?.(HIDDEN_LABEL_SELECTOR)) {
      source = message.cloneNode(true);
      source.querySelectorAll(HIDDEN_LABEL_SELECTOR).forEach((el) => el.remove());
    }
    return (source.innerText || source.textContent || "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripPromptLabel(text) {
    return text.replace(/\byou\s+said\b[\s:,-]*/gi, "").replace(/\s+/g, " ").trim();
  }

  function previewText(message, index) {
    const raw = rawPromptText(message);
    const text = stripPromptLabel(raw);
    if (!text) {
      const hasImage = message.querySelector?.("img, picture, [role='img']");
      return hasImage ? "image.png" : `Prompt ${index + 1}`;
    }

    const words = text.split(" ").filter(Boolean);
    let preview = words.slice(0, 2).join(" ");
    let truncated = words.length > 2;
    if (preview.length > 32) {
      preview = preview.slice(0, 29).trimEnd();
      truncated = true;
    }
    return truncated ? `${preview}...` : preview;
  }

  const KEY_ATTRIBUTES = [
    "data-transcript-key",
    "data-message-id",
    "data-turn-id",
    "data-testid",
    "data-test-id"
  ];

  function hashText(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function getMessageKey(message) {
    for (const attr of KEY_ATTRIBUTES) {
      const value = message.getAttribute?.(attr);
      if (value) return `${attr}:${value}`;
    }
    const selector = KEY_ATTRIBUTES.map((attr) => `[${attr}]`).join(",");
    const descendant = message.querySelector?.(selector);
    if (descendant) {
      for (const attr of KEY_ATTRIBUTES) {
        const value = descendant.getAttribute(attr);
        if (value) return `${attr}:${value}`;
      }
    }
    const ancestor = message.closest?.(selector);
    if (ancestor) {
      for (const attr of KEY_ATTRIBUTES) {
        const value = ancestor.getAttribute(attr);
        if (value) return `${attr}:${value}`;
      }
    }
    if (message.id) return `id:${message.id}`;
    const text = stripPromptLabel(rawPromptText(message)) || rawPromptText(message);
    return `text:${hashText(text)}`;
  }

  function isDocumentScroller(scroller) {
    if (!scroller) return false;
    const docScroller = document.scrollingElement || document.documentElement;
    return scroller === docScroller || scroller === document.documentElement || scroller === document.body;
  }

  function readScrollTop(scroller) {
    if (isDocumentScroller(scroller)) {
      return typeof window.scrollY === "number" ? window.scrollY : 0;
    }
    return scroller.scrollTop || 0;
  }

  function writeScrollTop(scroller, top) {
    if (isDocumentScroller(scroller)) {
      window.scrollTo(0, top);
    } else {
      scroller.scrollTop = top;
    }
  }

  function scrollerViewportHeight(scroller) {
    if (isDocumentScroller(scroller)) {
      return window.innerHeight || document.documentElement.clientHeight || 0;
    }
    return scroller.clientHeight || window.innerHeight || 0;
  }

  function scrollerMaxTop(scroller) {
    if (isDocumentScroller(scroller)) {
      const docScroller = document.scrollingElement || document.documentElement;
      return Math.max(0, docScroller.scrollHeight - (window.innerHeight || docScroller.clientHeight || 0));
    }
    return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  }

  function findScrollContainer(message) {
    if (!message) return null;
    let element = message.parentElement;
    let bestOverflow = null;
    let bestOverflowRange = 0;
    let bestFallback = null;
    let bestFallbackRange = 0;
    while (element && element !== document.documentElement) {
      const range = element.scrollHeight - element.clientHeight;
      if (element.clientHeight > 80 && range > 20) {
        const overflowY = getComputedStyle(element).overflowY;
        if (/(auto|scroll|overlay)/.test(overflowY)) {
          if (range > bestOverflowRange) {
            bestOverflow = element;
            bestOverflowRange = range;
          }
        } else if (range > bestFallbackRange) {
          bestFallback = element;
          bestFallbackRange = range;
        }
      }
      element = element.parentElement;
    }
    if (bestOverflow) return bestOverflow;
    const docScroller = document.scrollingElement || document.documentElement;
    if (docScroller && docScroller.scrollHeight > docScroller.clientHeight + 1) return docScroller;
    return bestFallback;
  }

  function messageOffset(scroller, message) {
    if (!scroller || !message?.getBoundingClientRect) return null;
    const rect = message.getBoundingClientRect();
    if (isDocumentScroller(scroller)) {
      return readScrollTop(scroller) + rect.top;
    }
    const scrollerRect = scroller.getBoundingClientRect();
    return readScrollTop(scroller) + rect.top - scrollerRect.top;
  }

  function nextFrame() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 16);
      }
    });
  }

  async function settleAfterScroll() {
    await nextFrame();
    await nextFrame();
    await new Promise((resolve) => setTimeout(resolve, 60));
  }

  function syncEntriesFromMounted(mountedMessages) {
    const mountedEntries = mountedMessages.map((message, index) => {
      const key = getMessageKey(message);
      messageKeyMap.set(message, key);
      if (!scrollContainer) scrollContainer = findScrollContainer(message);
      return {
        key,
        preview: previewText(message, index),
        message,
        offset: messageOffset(scrollContainer, message)
      };
    });

    if (!adapter.virtualized) {
      entries = mountedEntries;
      entryByKey = new Map(entries.map((entry) => [entry.key, entry]));
      return;
    }

    if (!entries.length) {
      entries = mountedEntries;
      entryByKey = new Map(entries.map((entry) => [entry.key, entry]));
      return;
    }

    mountedEntries.forEach((mounted, index) => {
      const existing = entryByKey.get(mounted.key);
      if (existing) {
        existing.message = mounted.message;
        existing.preview = mounted.preview;
        if (typeof mounted.offset === "number" && Number.isFinite(mounted.offset)) {
          existing.offset = mounted.offset;
        }
        return;
      }

      // Insert new prompts relative to their mounted neighbors so partial
      // windows scrolling in either direction keep full-chat ordering.
      let insertAt = entries.length;
      for (let i = index - 1; i >= 0; i -= 1) {
        const previous = entryByKey.get(mountedEntries[i].key);
        if (previous) {
          insertAt = entries.indexOf(previous) + 1;
          break;
        }
      }
      if (insertAt === entries.length) {
        for (let i = index + 1; i < mountedEntries.length; i += 1) {
          const next = entryByKey.get(mountedEntries[i].key);
          if (next) {
            insertAt = entries.indexOf(next);
            break;
          }
        }
      }
      entries.splice(insertAt, 0, mounted);
      entryByKey.set(mounted.key, mounted);
    });
  }

  function applyActiveKey(key) {
    activeKey = key || null;
    const activeIndex = entries.findIndex((entry) => entry.key === activeKey);
    messageTicks.forEach((tick, tickKey) => {
      const active = tickKey === activeKey;
      tick.classList.toggle("active", active);
      const row = tick.closest(".tick-row");
      row?.classList.toggle("is-active", active);
      if (active) {
        tick.setAttribute("aria-current", "location");
        if (activeIndex >= 0) host.dataset.activeTick = String(activeIndex + 1);
        row?.scrollIntoView?.({ block: "nearest" });
      } else {
        tick.removeAttribute("aria-current");
      }
    });
    startProximityLoop();
  }

  function setActiveKey(key) {
    if (!key) return;
    navigationLocked = true;
    clearTimeout(navigationLockTimer);
    navigationLockTimer = setTimeout(() => { navigationLocked = false; }, 1400);
    applyActiveKey(key);
  }

  function updateActiveEntry() {
    if (navigationLocked || scanning) return;
    const viewportMiddle = window.innerHeight / 2;
    let closestKey = null;
    let closestDistance = Infinity;
    visibleKeys.forEach((key) => {
      const entry = entryByKey.get(key);
      const message = entry?.message;
      if (!message || !message.isConnected) return;
      const distance = Math.abs(message.getBoundingClientRect().top - viewportMiddle);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestKey = key;
      }
    });
    if (!closestKey) return;
    applyActiveKey(closestKey);
  }

  function observeActiveMessages(items) {
    activeObserver?.disconnect();
    visibleKeys.clear();
    activeObserver = new IntersectionObserver((observerEntries) => {
      if (scanning) return;
      observerEntries.forEach((observerEntry) => {
        const key = messageKeyMap.get(observerEntry.target);
        if (!key) return;
        if (observerEntry.isIntersecting) visibleKeys.add(key);
        else visibleKeys.delete(key);
      });
      updateActiveEntry();
    }, { threshold: [0, 0.1, 0.5, 1] });
    items.forEach(({ key, message }) => {
      messageKeyMap.set(message, key);
      activeObserver.observe(message);
    });
  }

  function syncObserver(items) {
    const mounted = items.filter((entry) => entry.message && entry.message.isConnected);
    const changed = mounted.length !== observedItems.length ||
      mounted.some((entry, index) =>
        observedItems[index].key !== entry.key || observedItems[index].message !== entry.message
      );
    if (!changed) return;
    observedItems = mounted.map(({ key, message }) => ({ key, message }));
    observeActiveMessages(observedItems);
  }

  function collectScannedMessages(scroller, list, byKey) {
    getMessages().forEach((message) => {
      const key = getMessageKey(message);
      if (!key) return;
      const existing = byKey.get(key);
      const index = existing ? list.indexOf(existing) : list.length;
      const preview = previewText(message, index);
      const offset = messageOffset(scroller, message);
      if (existing) {
        existing.message = message;
        existing.preview = preview;
        if (typeof offset === "number" && Number.isFinite(offset)) existing.offset = offset;
      } else {
        const entry = { key, preview, message, offset };
        byKey.set(key, entry);
        list.push(entry);
      }
    });
  }

  async function scanConversation(token) {
    try {
      const initialMessages = getMessages();
      const scroller = initialMessages.length ? findScrollContainer(initialMessages[0]) : null;
      if (!scroller) {
        if (token === scanToken) scanning = false;
        return;
      }
      scrollContainer = scroller;
      const originalTop = readScrollTop(scroller);
      const previousBehavior = scroller.style?.scrollBehavior;
      if (scroller.style) scroller.style.scrollBehavior = "auto";

      const scanned = [];
      const scannedByKey = new Map();
      let prevHeight = scroller.scrollHeight;
      writeScrollTop(scroller, 0);
      await settleAfterScroll();
      for (let load = 0; load < 20; load += 1) {
        if (token !== scanToken) break;
        if (scroller.scrollHeight <= prevHeight + 2) break;
        prevHeight = scroller.scrollHeight;
        writeScrollTop(scroller, 0);
        await settleAfterScroll();
        await new Promise((resolve) => setTimeout(resolve, 120));
      }

      let bottomChecks = 0;
      const maxSteps = 2000;
      for (let step = 0; step < maxSteps; step += 1) {
        if (token !== scanToken) break;
        collectScannedMessages(scroller, scanned, scannedByKey);
        const maxTop = scrollerMaxTop(scroller);
        const top = readScrollTop(scroller);
        if (top >= maxTop - 2) {
          bottomChecks += 1;
          if (bottomChecks >= 2) break;
          await settleAfterScroll();
          continue;
        }
        bottomChecks = 0;
        const viewport = Math.max(scrollerViewportHeight(scroller), 200);
        const stepSize = Math.max(120, Math.floor(viewport * 0.65));
        const nextTop = Math.min(maxTop, top + stepSize);
        if (nextTop <= top + 1) {
          bottomChecks += 1;
          if (bottomChecks >= 2) break;
          await settleAfterScroll();
          continue;
        }
        writeScrollTop(scroller, nextTop);
        await settleAfterScroll();
      }

      if (scroller.style) scroller.style.scrollBehavior = previousBehavior || "";
      if (token !== scanToken) return;

      writeScrollTop(scroller, originalTop);
      await settleAfterScroll();
      if (token !== scanToken) return;

      if (scanned.length) {
        entries = scanned.map((entry) => ({ ...entry, message: null }));
        entryByKey = new Map(entries.map((entry) => [entry.key, entry]));
        renderedSignature = "";
        activeKey = entries.some((entry) => entry.key === activeKey) ? activeKey : null;
        observedItems = [];
      }
      scanning = false;
      refresh();
    } catch (error) {
      if (token === scanToken) {
        scanning = false;
        console.warn("[ChatNav] Full chat scan failed; showing mounted prompts only.", error);
      }
    }
  }

  function conversationFullyMounted(messages, scroller) {
    if (!messages.length) return true;
    const firstOffset = messageOffset(scroller, messages[0]);
    const lastMessage = messages[messages.length - 1];
    const lastOffset = messageOffset(scroller, lastMessage);
    if (typeof firstOffset !== "number" || typeof lastOffset !== "number") return false;
    const viewport = Math.max(scrollerViewportHeight(scroller), 1);
    const contentHeight = isDocumentScroller(scroller)
      ? (document.scrollingElement || document.documentElement).scrollHeight
      : scroller.scrollHeight;
    const lastHeight = lastMessage.getBoundingClientRect().height || 0;
    return firstOffset <= viewport * 0.75 &&
      lastOffset + lastHeight >= contentHeight - viewport * 0.75;
  }

  function maybeStartVirtualizedScan() {
    if (!adapter.virtualized || scanning || !settings.enabled) return;
    if (scanScheduledUrl === currentUrl) return;
    const mounted = getMessages();
    if (!mounted.length) return;
    const scroller = scrollContainer || findScrollContainer(mounted[0]);
    if (!scroller) return;
    scrollContainer = scroller;
    if (conversationFullyMounted(mounted, scroller)) return;
    scanScheduledUrl = currentUrl;

    const token = ++scanToken;
    scanning = true;
    setTimeout(() => {
      if (token !== scanToken) return;
      if (!settings.enabled) {
        scanning = false;
        return;
      }
      scanConversation(token);
    }, 0);
  }

  function findMountedMessageByKey(key) {
    for (const message of getMessages()) {
      if (getMessageKey(message) === key) return message;
    }
    return null;
  }

  async function jumpToVirtualizedEntry(entry) {
    let scroller = scrollContainer;
    if (!scroller) {
      const mounted = getMessages();
      scroller = mounted.length ? findScrollContainer(mounted[0]) : null;
    }
    if (!scroller) return;
    scrollContainer = scroller;
    const token = ++navigationToken;

    async function findEntryMessage() {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const current = entryByKey.get(entry.key) || entry;
        if (current.message && current.message.isConnected) return current.message;
        const found = findMountedMessageByKey(entry.key);
        if (found) return found;
        if (token !== navigationToken) return null;
        await nextFrame();
      }
      return null;
    }

    if (typeof entry.offset === "number" && Number.isFinite(entry.offset)) {
      writeScrollTop(scroller, Math.max(0, entry.offset - 8));
      await settleAfterScroll();
      if (token !== navigationToken) return;
      const message = await findEntryMessage();
      if (message) {
        scrollTargetIntoView(message);
        return;
      }
    }

    const index = entries.findIndex((candidate) => candidate.key === entry.key);
    if (index < 0) return;
    const maxTop = scrollerMaxTop(scroller);
    const estimate = Math.round((maxTop * index) / Math.max(1, entries.length - 1));
    writeScrollTop(scroller, estimate);
    await settleAfterScroll();
    if (token !== navigationToken) return;
    let message = await findEntryMessage();
    if (message) {
      message.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    // Guided search: compare target index against currently mounted indices
    // and step toward the target if dynamic turn heights threw off the estimate.
    const viewport = Math.max(scrollerViewportHeight(scroller), 200);
    const step = Math.max(140, Math.floor(viewport * 0.65));
    for (let hop = 0; hop < 30; hop += 1) {
      if (token !== navigationToken) return;
      const mountedIndices = getMessages()
        .map((m) => entries.findIndex((c) => c.key === getMessageKey(m)))
        .filter((idx) => idx >= 0);
      if (!mountedIndices.length) break;
      const minMounted = Math.min(...mountedIndices);
      const maxMounted = Math.max(...mountedIndices);
      const currentTop = readScrollTop(scroller);
      let nextTop = currentTop;
      if (index < minMounted) {
        if (currentTop <= 1) break;
        nextTop = Math.max(0, currentTop - step);
      } else if (index > maxMounted) {
        const curMax = scrollerMaxTop(scroller);
        if (currentTop >= curMax - 1) break;
        nextTop = Math.min(curMax, currentTop + step);
      } else {
        break;
      }
      writeScrollTop(scroller, nextTop);
      await settleAfterScroll();
      if (token !== navigationToken) return;
      message = await findEntryMessage();
      if (message) {
        scrollTargetIntoView(message);
        return;
      }
    }
  }

  function scrollTargetIntoView(message) {
    if (!message) return;
    const target = getComputedStyle(message).display === "contents" && message.firstElementChild
      ? message.firstElementChild
      : message;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function navigateToEntry(entry) {
    if (!entry) return;
    const message = entry.message;
    if (message && message.isConnected) {
      scrollTargetIntoView(message);
      return;
    }
    if (adapter.virtualized) jumpToVirtualizedEntry(entry);
  }

  function render(items, force = false) {
    host.style.left = settings.side === "left" ? "0" : "auto";
    host.style.right = settings.side === "left" ? "auto" : "0";
    if (!items.length) {
      clearTimeout(noMessagesTimer);
      noMessagesTimer = setTimeout(() => {
        if (getMessages().length) return;
        host.remove();
        resetProximity();
        entries = [];
        entryByKey = new Map();
        renderedSignature = "";
        activeKey = null;
        observedItems = [];
        scanScheduledUrl = null;
        scrollContainer = null;
        activeObserver?.disconnect();
        visibleKeys.clear();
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

    const signature = items.map((entry) => `${entry.key}\u0000${entry.preview}`).join("\u0001");
    const rebuild = signature !== renderedSignature || force;
    if (rebuild) {
      renderedSignature = signature;
      host.dataset.tickCount = String(items.length);
      const rebuildCount = Number(host.dataset.rebuildCount || 0) + 1;
      host.dataset.rebuildCount = String(rebuildCount);
      rail.replaceChildren();
      resetProximity();
      messageTicks.clear();

      items.forEach((entry, index) => {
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
        messageTicks.set(entry.key, tick);

        const preview = document.createElement("span");
        preview.className = "tick-preview";
        preview.textContent = entry.preview;

        row.addEventListener("click", () => {
          const current = entryByKey.get(entry.key);
          if (!current) return;
          setActiveKey(entry.key);
          navigateToEntry(current);
        });

        row.append(tick, preview);
        rail.append(row);
      });
      observedItems = [];
      startProximityLoop();
    }

    syncObserver(items);
    if (rebuild) {
      applyActiveKey(activeKey);
      updateActiveEntry();
    }
  }

  function refresh() {
    if (scanning) return;
    const mounted = getMessages();
    syncEntriesFromMounted(mounted);
    render(entries);
    if (mounted.length) maybeStartVirtualizedScan();
  }

  function resetConversationState() {
    scanToken += 1;
    navigationToken += 1;
    scanning = false;
    scanScheduledUrl = null;
    entries = [];
    entryByKey = new Map();
    renderedSignature = "";
    activeKey = null;
    observedItems = [];
    visibleKeys.clear();
    activeObserver?.disconnect();
    messageTicks.clear();
    scrollContainer = null;
    clearTimeout(noMessagesTimer);
  }

  function updateSettings(nextSettings) {
    settings = { ...settings, ...nextSettings };
    if (!settings.enabled) {
      host.remove();
      resetProximity();
      return;
    }
    if (!scanning) syncEntriesFromMounted(getMessages());
    render(entries, true);
    if (!scanning) maybeStartVirtualizedScan();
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
    resetConversationState();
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

    const direction = event.key === "ArrowDown" ? 1 : -1;
    const activeIndex = entries.findIndex((entry) => entry.key === activeKey);
    const nextIndex = activeIndex < 0
      ? (direction > 0 ? 0 : entries.length - 1)
      : activeIndex + direction;
    if (nextIndex < 0 || nextIndex >= entries.length) return;
    event.preventDefault();
    const nextEntry = entries[nextIndex];
    setActiveKey(nextEntry.key);
    navigateToEntry(nextEntry);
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
      if (getMessages().length) {
        clearInterval(pollInterval);
        refresh();
      }
    }, CONFIG.initialPollMs);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });

  refresh();
  startInitialPolling();
  observeDocument();
})();
