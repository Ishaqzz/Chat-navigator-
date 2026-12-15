# Project: Chat Prompt Navigator (Chrome MV3 extension, vanilla JS)

- Extension code is in chat-navigator/. Tests are in test/ and run with `npm test` (jsdom only).
- NEVER install or launch a browser. No Playwright, Puppeteer, or `npx playwright install`. Do not log in to any website.
- No network calls, analytics, or new dependencies in the extension itself.
- Keep site selectors only in chat-navigator/adapters.js. Prefer data-* attributes and roles over class names.
- Use LF line endings and UTF-8. Never force push.
- After changing code, run `npm test`. If it fails 3 times, stop and show me the output instead of retrying.
- Do not claim a selector is verified on a real site. I verify that manually.