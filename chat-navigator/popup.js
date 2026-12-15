(() => {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    side: "right",
    showNumbers: false
  };
  const controls = {
    enabled: document.getElementById("enabled"),
    side: document.getElementById("side"),
    showNumbers: document.getElementById("showNumbers")
  };
  const status = document.getElementById("status");

  function showError(message) {
    status.textContent = message;
  }

  chrome.storage.sync.get(DEFAULTS, (settings) => {
    if (chrome.runtime.lastError) {
      showError(`Could not load settings: ${chrome.runtime.lastError.message}`);
      return;
    }
    controls.enabled.checked = settings.enabled;
    controls.side.value = settings.side;
    controls.showNumbers.checked = settings.showNumbers;
  });

  function save(key, value) {
    chrome.storage.sync.set({ [key]: value }, () => {
      if (chrome.runtime.lastError) {
        showError(`Could not save setting: ${chrome.runtime.lastError.message}`);
        return;
      }
      status.textContent = "Settings saved.";
    });
  }

  controls.enabled.addEventListener("change", () => save("enabled", controls.enabled.checked));
  controls.side.addEventListener("change", () => save("side", controls.side.value));
  controls.showNumbers.addEventListener("change", () => save("showNumbers", controls.showNumbers.checked));
})();
