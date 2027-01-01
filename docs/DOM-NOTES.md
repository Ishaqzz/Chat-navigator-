# DOM Notes

Status for the chat provider adapters. These notes do not mean that a selector is verified until a real chat has been researched.

## Claude

**Status: removed from supported sites.**

- Host: `claude.ai`
- The adapter was removed from `chat-navigator/adapters.js` and the host pattern was dropped from `chat-navigator/manifest.json`.
- The former user-message selector (`[data-testid="user-message"]`) was never verified on a live site.
- Research file: `research/claude.ai.json`

## ChatGPT

**Status: verified live 2026-12-16.** The legacy selector below now returns `0` on the current DOM; the first three selectors each matched 1:1 per user prompt (4 out of 4) in the tested thread. Selectors are ordered — the first selector with matches wins.

- Host: `chatgpt.com`
- User-message selectors (ordered):
  1. `[data-conversation-role="user"]`
  2. `[data-user-message-bubble="true"]`
  3. `[data-transcript-key^="user-message-"]`
  4. `[data-message-author-role="user"]` (legacy trailing fallback; currently matches `0`)
- Conversation container: `main`
- Virtualized: `true` — the DOM exposes `[data-virtualized-turn]` attributes. In long threads only a few turns stay mounted at once, so the content script scans the scroll container from top to bottom and caches unmounted prompts. The rail then covers the full conversation and can jump to cached prompts that are not currently rendered.
- Research file: `research/chatgpt.com.json`

## Gemini

**Status: verified live 2026-12-16.** `user-query` inside `main` matched 3:3 with sent prompts, and the extension rail was verified working on the live page.

- Host: `gemini.google.com`
- User-message selector: `user-query`
- Conversation container: `main`
- Virtualized: `false`
- Research file: `research/gemini.google.com.json`
