# SignalShelf

**A private, local-first reading library for X Likes, Bookmarks, and good finds worth returning to.**

SignalShelf uses no X developer API, no X credentials, and no application database. The web app is live at [x-extension.vercel.app](https://x-extension.vercel.app); the companion extension can be installed free from this repository in Chrome Developer Mode.

It works through a browser extension running in **your already signed-in X session**. The extension only reads posts X has rendered in that tab; it does not connect an account to a server, request your password, or bypass X’s normal access controls.

The project has two small pieces:

- The root folder is a static Vercel app. It stores your library in browser localStorage and supports JSON/CSV import and JSON export.
- [`extension/`](extension/) is a Chrome Manifest V3 extension. It captures new posts via a keyboard shortcut and exports currently loaded Likes/Bookmarks to JSON.

## Get started

### Use the hosted app

Open [x-extension.vercel.app](https://x-extension.vercel.app). Your library begins empty and stays in that browser profile.

### Install the extension for free

SignalShelf is not currently distributed through the Chrome Web Store. To use the extension, install it manually:

1. Download this repository with GitHub’s **Code → Download ZIP** option, then unzip it. You can also clone it with `git clone https://github.com/siddharthg2309/x-extension.git`.
2. In Chrome, open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose the unzipped [`extension/`](extension/) folder.
5. On an X post, press `Alt+Shift+S` (macOS: `Option+Shift+S`) or use **Save current X post** in the popup.
6. Choose **Open SignalShelf library** in the popup to move queued captures into the app on this device.

Chrome displays a Developer Mode warning for manually installed extensions. To update later, download the latest repository version and select **Reload** for SignalShelf in `chrome://extensions`.

## Use the app

Open `index.html` directly, or use any static server:

```bash
python3 -m http.server 4173
```

Visit `http://localhost:4173`.

## Deploy on Vercel

1. Push this folder to GitHub.
2. In Vercel, import the repository.
3. Choose the **Other** framework preset and leave the build command empty.
4. Deploy. No environment variables, database, or server-side runtime are required.

## Bring in historical Likes and Bookmarks

1. Open your X Likes page.
2. Open the SignalShelf extension and choose **Start collecting this page**.
3. Scroll through the history at a comfortable pace. SignalShelf retains each rendered post, so X can recycle older DOM elements without losing the posts already seen.
4. Repeat steps 1–3 on Bookmarks. The same collection keeps both sources.
5. Choose **Download collected history** in the extension.
6. In SignalShelf, choose **Import old Likes / Bookmarks** and select the downloaded JSON file.

The app preserves whether an item was liked, bookmarked, or both. Re-importing the same post merges its sources instead of creating a duplicate.

For a quick one-screen export, **Export loaded Likes / Bookmarks** remains available. It exports only the posts currently present in the X page; use the history collector for a full scroll-through backfill.

## Organize after capture

Every saved card has an **Organize** action. Set its topics (for example `distributed systems, databases`), reading state, note, author, and URLs. Search matches titles, authors, notes, sources, and topics; source filters keep Likes, Bookmarks, and direct captures separable.

## Import format

JSON imports accept either an array or an object containing `items`. Each item can have:

```json
{
  "title": "A useful systems thread",
  "author": "someone",
  "source_post_url": "https://x.com/someone/status/123",
  "outbound_url": "https://example.com/article",
  "origin": ["liked", "bookmarked"],
  "postedAt": "2025-07-31",
  "topics": ["distributed systems"],
  "status": "inbox",
  "note": "Why this is worth returning to",
  "capturedAt": "2026-07-31"
}
```

The CSV importer supports the same field names as columns. Export the SignalShelf library periodically; localStorage is browser-specific.

## Important limitation

Without the X developer API, no website can silently fetch your complete X history in the background. SignalShelf’s supported, private alternative is the signed-in extension plus scrolling: it collects only what X displays in your own tab. Keep the tab open while collecting, then export and import the resulting JSON.

## Privacy and architecture

SignalShelf is designed so that one person’s library does not become a service-side user record:

| Component | Where data lives | What leaves the browser |
| --- | --- | --- |
| Web library | `localStorage` for the SignalShelf site origin | Nothing unless the user explicitly starts AI classification, imports/exports, or opens an external link |
| Chrome extension | `chrome.storage.local` in that Chrome profile | Nothing; it passes captures to the local web app in the same browser |
| AI classification | SignalShelf’s browser app calls Sarvam Prism, OpenAI, Google Gemini, or OpenRouter directly with your matching API key | Post text, author, and note are sent to the selected provider for classification; SignalShelf has no AI server |
| Usage measurement | Vercel’s aggregated analytics service | Anonymous page-view metadata only—never library items or classifier input |

There are no SignalShelf accounts, remote user profiles, application database, X credentials, or server-side AI endpoint. See [SECURITY.md](SECURITY.md) for the security boundary and tradeoffs.

See the [SignalShelf privacy policy](privacy.html) for details about extension storage, the companion app, optional analytics, and AI classification.


## Verification

The repository includes dependency-free test loops for the extension’s core paths:

```bash
node tests/extension-background.test.cjs
node tests/content-extraction.test.cjs
node tests/client-security.test.cjs
```

They cover direct capture, Likes/Bookmarks source detection, concurrent scroll batches, source merging, export, reset, duplicate rendered posts, and rejection on unsupported X pages.

## AI classification with your own provider key

**Reorganize with AI** supports Sarvam Prism, OpenAI, Google Gemini, and OpenRouter. Choose the provider, enter the model ID when needed, and provide your own key for that provider. Keys are not interchangeable. Sarvam Prism uses typed decisions and calibrated probabilities; the other providers return structured JSON and self-reported confidence, which is not calibrated. SignalShelf uses a stricter threshold for those models, and uncertain posts go to **Needs review**. Posts confidently identified as non-CS move to **Out of scope**, where they remain available and can be restored. Reclassification replaces generated topics, while the previous topics remain available through **Restore previous topics**.

SignalShelf calls the selected provider directly from the browser, so post text, author, and note are sent to that provider. SignalShelf never receives the key and does not write it to local or session storage; the key stays in page memory and is discarded when the page closes or reloads. It can still be accessed by the page while in use and could be exposed by compromised page code or a browser extension. Use a separate key with a spending limit, and review the selected provider's data terms and model support. OpenRouter may route requests to the model provider you select there.

Each provider bills according to its own rates. Sarvam currently documents Prism at ₹4 per million input tokens and no output-token charge; check [Sarvam’s current pricing](https://docs.sarvam.ai/api/token-factory/decisions-api#limits-and-billing) before a large backfill.

## Anonymous usage measurement

The deployed Vercel app is prepared for Vercel Web Analytics. Once it is enabled in the project dashboard, it provides aggregate page views and cookie-free unique-visitor estimates so the maintainer can understand usage without creating SignalShelf accounts or sending saved posts off-device. Vercel receives anonymous page-view telemetry; library content and classification inputs remain in the browser.

## Contributing

Issues and pull requests are welcome. Please keep SignalShelf local-first: do not add tracking, user accounts, remote storage, or server-side AI without clearly documenting the privacy impact first.

Before opening a pull request, run:

```bash
node tests/extension-background.test.cjs
node tests/content-extraction.test.cjs
node tests/client-security.test.cjs
```

## License

The repository is intended for public collaboration, but a reuse license has not yet been selected. Making a GitHub repository public does not by itself grant permission to copy, modify, or redistribute it. Choose and add a license (MIT is a common permissive option) before inviting code reuse or external contributions.
