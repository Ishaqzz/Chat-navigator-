(() => {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    side: "right",
    showNumbers: false
  };

  const $ = (id) => document.getElementById(id);
  const popup = $("popup");
  const statusText = $("statusText");
  const errorLine = $("error");
  const masterSwitch = $("master");
  const numsSwitch = $("nums");
  const seg = $("seg");

  let current = { ...DEFAULTS };

  function showError(message) {
    errorLine.textContent = message || "";
    errorLine.hidden = !message;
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

    // Update segmented control
    seg.dataset.v = side;
    Array.from(seg.children).forEach((btn) => {
      btn.setAttribute("aria-checked", btn.dataset.v === side ? "true" : "false");
    });

    // Update numbers switch
    numsSwitch.setAttribute("aria-checked", showNumbers ? "true" : "false");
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