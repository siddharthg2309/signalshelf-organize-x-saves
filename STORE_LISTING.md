# Chrome Web Store listing draft

## Product details

- **Name:** SignalShelf Capture
- **Short description (under 132 characters):** Save X posts to your SignalShelf reading library. Capture posts and collect Likes or Bookmarks as you scroll.
- **Category:** Productivity
- **Language:** English
- **Homepage:** https://x-extension.vercel.app
- **Privacy policy:** https://x-extension.vercel.app/privacy
- **Support:** https://github.com/siddharthg2309/x-extension/issues

## Detailed description

Save X posts you want to return to in SignalShelf, your personal reading library.

Use the keyboard shortcut or popup to save the post you are viewing. On your Likes or Bookmarks page, start a history collection and scroll; SignalShelf keeps the rendered posts locally even when X recycles older page elements. Export loaded posts or download the collected history as JSON, then open SignalShelf to organize your library.

SignalShelf reads visible post text only when you use a capture, export, or history-collection feature. It does not use the X API, request your X password or cookies, or fetch hidden history. Captures stay in Chrome's local storage until you clear them or pass them to the SignalShelf app on this device. The extension does not send your posts to SignalShelf servers.

SignalShelf is an independent project and is not affiliated with or endorsed by X Corp.

## Permission justifications

- **X host access:** Read visible post content on X and Twitter pages for the extension's capture, export, and history-collection features.
- **SignalShelf app host access:** Transfer queued captures to the SignalShelf page in the same browser when you open the app.
- **storage:** Keep pending captures and user-started history collections locally between popup and tab sessions.
- **unlimitedStorage:** Allow long Likes and Bookmarks scroll collections to exceed Chrome's default extension storage quota.
- **downloads:** Download JSON only when you choose an export action.

## Privacy practices dashboard notes

The extension does not transmit saved post content to a developer-controlled server, sell it, or share it with analytics or advertising providers. It stores captured content locally and transfers pending items to the companion web app using an in-browser message. The separate web app can optionally send selected post text, author, and note directly to a user-selected AI provider (Sarvam Prism, OpenAI, Google Gemini, or OpenRouter) when the user starts classification. Each user supplies their own matching provider key; the SignalShelf server does not receive or store it. Keys are held in page memory only and are not persisted. See the linked privacy policy for the client-side key risk and provider data disclosures.

## Required image assets

- Store icon: `extension/icons/icon128.png` (128×128 PNG)
- At least one screenshot: 640×400 or 1280×800 PNG/JPEG (still to prepare)
- Optional promo tiles: not required
