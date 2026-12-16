(() => {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    side: "right",
    showNumbers: false
  };

  const PREVIEW_COUNT = 7;
  let currentTick = 3;

  const $ = (id) => document.getElementById(id);
  const popup = $("popup");
  const stage = $("stage");
  const rail = $("rail");
  const statusText = $("statusText");
  const caption = $("caption");
  const errorLine = $("error");
  const masterSwitch = $("master");
  const numsSwitch = $("nums");
  const seg = $("seg");

  let current = { ...DEFAULTS };

  function showError(message) {
    errorLine.textContent = message || "";
    errorLine.hidden = !message;
  }

  function buildPreviewRail() {
    rail.innerHTML = "";
    for (let i = 0; i < PREVIEW_COUNT; i++) {
      const btn = document.createElement("button");
      btn.className = "tick";
      btn.dataset.i = i;
      btn.setAttribute("aria-label", `Prompt ${i + 1}`);
      btn.innerHTML = `<i></i><span>${i + 1}</span>`;
      rail.appendChild(btn);
    }
  }

  function render(settings) {
    current = { ...current, ...settings };
    const enabled = current.enabled !== false;
    const side = current.side === "left" ? "left" : "right";
    const showNumbers = current.showNumbers === true;

    // Update popup state classes
    popup.classList.toggle("on", enabled);
    popup.classList.toggle("off", !enabled);

    // Update master switch
    masterSwitch.setAttribute("aria-checked", enabled ? "true" : "false");

    // Update status text
    statusText.textContent = enabled ? "Active on chat pages" : "Paused";

    // Update preview stage
    stage.dataset.side = side;
    stage.classList.toggle("nonum", !showNumbers);

    // Update segmented control
    seg.dataset.v = side;
    Array.from(seg.children).forEach((btn) => {
      btn.setAttribute("aria-checked", btn.dataset.v === side ? "true" : "false");
    });

    // Update numbers switch
    numsSwitch.setAttribute("aria-checked", showNumbers ? "true" : "false");

    // Update preview ticks
    Array.from(rail.children).forEach((tick, i) => {
      if (i === currentTick) {
        tick.setAttribute("aria-current", "true");
      } else {
        tick.removeAttribute("aria-current");
      }
    });

    // Update caption
    caption.textContent = enabled
      ? `Prompt ${currentTick + 1} of ${PREVIEW_COUNT}. Use the keys below to step through.`
      : "Navigator is paused. Turn it on to show the rail.";
  }

  function save(key, value) {
    chrome.storage.sync.set({ [key]: value }, () => {
      if (chrome.runtime.lastError) {
        showError(`Could not save setting: ${chrome.runtime.lastError.message}`);
        return;
      }
      showError("");
    });
  }

  function stepPreview(direction) {
    if (!current.enabled) return;
    currentTick = Math.max(0, Math.min(PREVIEW_COUNT - 1, currentTick + direction));
    render({});
    
    // Flash the keyboard shortcut
    const kbd = $(direction < 0 ? "kUp" : "kDn");
    kbd.classList.add("hit");
    setTimeout(() => kbd.classList.remove("hit"), 160);
  }

  // Initialize preview rail
  buildPreviewRail();

  // Load settings
  chrome.storage.sync.get(DEFAULTS, (settings) => {
    if (chrome.runtime.lastError) {
      showError(`Could not load settings: ${chrome.runtime.lastError.message}`);
      render(DEFAULTS);
      return;
    }
    showError("");
    render(settings);
  });

  // Master switch
  masterSwitch.addEventListener("click", () => {
    const enabled = masterSwitch.getAttribute("aria-checked") !== "true";
    render({ enabled });
    save("enabled", enabled);
  });

  // Numbers switch
  numsSwitch.addEventListener("click", () => {
    const showNumbers = numsSwitch.getAttribute("aria-checked") !== "true";
    render({ showNumbers });
    save("showNumbers", showNumbers);
  });

  // Segmented control
  seg.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const side = btn.dataset.v === "left" ? "left" : "right";
    render({ side });
    save("side", side);
  });

  // Preview rail click
  rail.addEventListener("click", (e) => {
    const tick = e.target.closest(".tick");
    if (!tick) return;
    currentTick = Number(tick.dataset.i);
    render({});
  });

  // Keyboard shortcuts for preview
  document.addEventListener("keydown", (e) => {
    if (!e.altKey) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      stepPreview(-1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      stepPreview(1);
    }
  });

  // Listen for storage changes
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync") return;
    const next = { ...DEFAULTS };
    let touched = false;
    Object.keys(DEFAULTS).forEach((key) => {
      if (changes[key]) {
        next[key] = changes[key].newValue === undefined ? DEFAULTS[key] : changes[key].newValue;
        touched = true;
      }
    });
    if (touched) render(next);
  });
})();