# DOM Research

Use the local DOM probe to record structural information from a supported AI chat without logging prompt text.

## Steps

1. Open a long chat on Claude, ChatGPT, or Gemini.
2. Open DevTools and select the Console tab.
3. Open `tools/dom-probe.js`, copy its contents, and paste it into the console.
4. Press Enter to run the probe. It prints JSON and attempts to copy the JSON to the clipboard.
5. Save the copied JSON as `research/<hostname>.json`, where `<hostname>` is the value reported by `location.hostname`.

For example:

- `research/claude.ai.json`
- `research/chatgpt.com.json`
- `research/gemini.google.com.json`

The probe reports element counts, stable attributes, container candidates, and scrollable elements. It does not copy prompt or response text.
