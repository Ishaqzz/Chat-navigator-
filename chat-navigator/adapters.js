// Site selectors live here so adapter updates do not require changing navigation logic.
(() => {
  const adapters = {
    "claude.ai": {
      userMsg: '[data-testid="user-message"]',
      container: "main"
    },
    "chatgpt.com": {
      userMsg: '[data-message-author-role="user"]',
      container: "main"
    }
  };

  globalThis.ChatNavAdapters = adapters;
})();
