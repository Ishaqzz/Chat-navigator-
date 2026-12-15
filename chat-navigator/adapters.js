// Site selectors live here so adapter updates do not require changing navigation logic.
(() => {
  const adapters = {
    // UNVERIFIED on a live site as of 2026-12-16 — selector kept as-is pending manual verification.
    "claude.ai": {
      userMsg: ['[data-testid="user-message"]'],
      container: ["main"],
      virtualized: false
    },
    "chatgpt.com": {
      userMsg: [
        '[data-conversation-role="user"]',
        '[data-user-message-bubble="true"]',
        '[data-transcript-key^="user-message-"]',
        '[data-message-author-role="user"]'
      ],
      container: ["main"],
      virtualized: true
    },
    "gemini.google.com": {
      userMsg: ["user-query"],
      container: ["main"],
      virtualized: false
    }
  };

  globalThis.ChatNavAdapters = adapters;
})();
