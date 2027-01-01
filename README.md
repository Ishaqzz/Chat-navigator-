# Chat Prompt Navigator

A lightweight Chrome extension (Manifest V3) that adds a slim, scrollable rail to AI chat pages so you can jump between your prompts in long conversations.

Each dash on the rail represents a user prompt:

- **Hover the rail** to expand a floating card that previews each prompt.
- **Click** a dash to scroll that prompt into view.
- The **highlighted dash** shows which prompt is currently in view.

The extension runs entirely in the content script. It makes no network requests and sends no data anywhere.

## Supported sites

- [gemini.google.com](https://gemini.google.com/) (primary target)
- [chatgpt.com](https://chatgpt.com/)

The Claude adapter was removed. Only Gemini and ChatGPT are covered.

## Install

### Download the package

1. Download `chat-prompt-navigator-v1.1.0.zip` from the [latest release](https://github.com/Ishaqzz/Chat-navigator-/releases/latest).
2. Unzip it into a folder you want to keep.
3. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
4. Click **Load unpacked** and select the unzipped folder (the one containing `manifest.json`).
5. Open a supported chat and use the extension icon to configure the rail.

### From source

Clone this repository, then load the `chat-navigator` folder with **Load unpacked** at `chrome://extensions`. There is no build step and no runtime dependencies.

To rebuild the downloadable ZIP yourself, run `npm run package`. The output is written to `dist/chat-prompt-navigator-v<version>.zip`.

## Usage and settings

Click the extension icon in Chrome's toolbar to open the popup:

- **Enable Navigator** — show or hide the rail.
- **Rail Position** — place the rail on the left or right edge.
- **Show Prompt Numbers** — label each dash with its prompt number.

Settings are saved with `chrome.storage.sync` and applied live to open tabs.

### Keyboard shortcuts

- **Alt+Up** — jump to the previous prompt.
- **Alt+Down** — jump to the next prompt.

Shortcuts are ignored while typing in editable fields.

## Project structure

```
chat-navigator/       Unpacked Chrome extension
  manifest.json       Extension manifest (MV3)
  adapters.js         Per-site selectors for user prompts and chat container
  content.js          Rail UI, scrolling, active tracking, shortcuts
  popup.html          Settings popup markup
  popup.js            Settings popup logic
  README.md           Extension-specific documentation
test/                 Browser-free jsdom logic test and mock chat page
```

## Development

### Adding or fixing a site adapter

1. Add the site's HTTPS match pattern to `content_scripts.matches` in `chat-navigator/manifest.json`.
2. Add a hostname entry to `ChatNavAdapters` in `chat-navigator/adapters.js` with:
   - `userMsg` — a CSS selector that matches one element per user prompt.
   - `container` — a CSS selector for the scrolling chat container.
3. Reload the extension at `chrome://extensions` and refresh the chat tab.

To find stable selectors with DevTools:

1. Right-click one of your prompts and choose **Inspect**.
2. Prefer stable attributes such as `data-*` attributes or semantic roles over generated class names.
3. Test the selector in the Console with `document.querySelectorAll('YOUR_SELECTOR')` and confirm it matches only user prompts.
4. Update `adapters.js`, reload the extension, and verify prompt counts, navigation, active highlighting, and chat switching.

### Testing

Run the browser-free logic test with:

```bash
npm install
npm test
```

The test suite uses jsdom and stubbed Chrome APIs against `test/mock-chat.html`, `test/mock-gemini.html`, and `test/mock-chatgpt.html`. It checks rail injection, ticks, scrolling, shortcuts, live settings, streaming rebuild behavior, empty-chat cleanup, and the Gemini and ChatGPT adapters.

To verify a Gemini or ChatGPT adapter on a real chat, open DevTools on the conversation page and run:

```javascript
document.querySelectorAll('YOUR_USER_MESSAGE_SELECTOR')
```

Confirm the result contains one element per user prompt and no assistant responses or composer elements. Do not assume the selector is valid until you verify it manually.

## Known limitations

- Site markup changes can break selectors; adapters may need updates after major site redesigns.
- On virtualized chats the rail scans the scroll container on load to collect the full conversation. Very long chats may take a moment to finish indexing, and prompts not currently rendered are navigated to by their saved scroll offset.
- Active prompt detection is based on viewport visibility and may be affected by nested scrolling layouts.

## Roadmap

- Search prompts
  - Bookmark prompts
- Add ticks for AI responses

## License

See [chat-navigator/LICENSE](chat-navigator/LICENSE).
