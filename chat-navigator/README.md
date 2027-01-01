# Chat Prompt Navigator

Chat Prompt Navigator is a lightweight Chrome extension that adds a slim, scrollable rail to supported AI chat pages. Each dash represents a prompt you sent. Hover the rail to expand a floating card that previews each prompt, click a dash to scroll to that message, and use the highlighted dash to see which prompt is currently in view.

Supported sites:

- [gemini.google.com](https://gemini.google.com/) (primary target)
- [chatgpt.com](https://chatgpt.com/)

The Claude adapter was removed. Only Gemini and ChatGPT are covered.

The extension processes page content locally in the content script. It does not send data anywhere and makes no network requests.

## Demo

<!-- Add a short demo GIF here. -->

![Demo GIF placeholder](demo.gif)

## Install

1. Download `chat-prompt-navigator-v1.1.0.zip` from the [latest release](https://github.com/Ishaqzz/Chat-navigator-/releases/latest) and unzip it, or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Select **Load unpacked** and choose the unzipped folder (or the `chat-navigator` folder when installing from source).
5. Open a supported chat. Use the extension action to enable or disable the rail, change its side, or show prompt numbers.

## Find a selector with DevTools

Selectors can drift when a site's interface changes. To find or verify one:

1. Open a chat and right-click one of your prompts, then choose **Inspect**.
2. In DevTools Elements, inspect the prompt element and its ancestors. Prefer stable attributes such as `data-*` attributes or semantic roles; avoid generated or hashed class names.
3. In the Console, test a candidate with `document.querySelectorAll('YOUR_SELECTOR')` and check that it returns one element per user prompt, not the assistant response or composer.
4. Find the scrolling chat container similarly. Prefer a stable element that contains the conversation; `main` is used as the current default.
5. Update the site's `userMsg` and `container` selectors in `adapters.js`, reload the extension at `chrome://extensions`, and reload the chat tab.

## Add a site adapter

1. Add the site's HTTPS match pattern to `content_scripts.matches` in `manifest.json`.
2. Add a hostname entry to the `ChatNavAdapters` map in `adapters.js`, with a `userMsg` selector and a chat `container` selector.
3. If the site needs a fallback, add a narrowly scoped heuristic for it in `content.js`; keep site-specific selectors in `adapters.js`.
4. Load or reload the unpacked extension and verify prompt counts, navigation, active highlighting, and chat switching.

## Settings and shortcuts

- **Enable Navigator** toggles the rail.
- **Rail Position** places it on the left or right edge.
- **Show Prompt Numbers** labels each prompt tick by order.
- **Alt+Up** jumps to the previous prompt; **Alt+Down** jumps to the next prompt. Shortcuts are ignored while typing in an editable field.

Settings are stored with `chrome.storage.sync` and applied live in open tabs.

## Known limitations

- Site markup and selectors can drift. Verify adapters after major site updates.
- On virtualized chats the rail scans the scroll container on load to collect the full conversation. Very long chats may take a moment to finish indexing, and prompts not currently rendered are navigated to by their saved scroll offset.
- The current active marker uses viewport visibility; nested or independently scrolling site layouts may affect which prompt is considered active.

## Roadmap

- Search prompts
- Bookmark prompts
- Add ticks for AI responses

## Development

This is a Manifest V3 extension using vanilla JavaScript and has no build step or external dependencies. The rail and its styles live in an open Shadow DOM.
