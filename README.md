# SignalShelf

SignalShelf is a lightweight, private reading library for your X Likes, Bookmarks, and new finds. It uses no X developer API, no X credentials, and no database.

It works through a browser extension running in **your already signed-in X session**. The extension only reads posts X has rendered in that tab; it does not connect an account to a server, request your password, or bypass X’s normal access controls.

The project has two small pieces:

- The root folder is a static Vercel app. It stores your library in browser localStorage and supports JSON/CSV import and JSON export.
- [`extension/`](extension/) is a Chrome Manifest V3 extension. It captures new posts via a keyboard shortcut and exports currently loaded Likes/Bookmarks to JSON.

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
4. Deploy. The included [`vercel.json`](vercel.json) provides the static-app rewrite.

## Install the X extension

1. In Chrome, open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select the [`extension/`](extension/) folder.
4. Open the extension popup and set **SignalShelf app URL** to your Vercel URL, for example `https://signalshelf.vercel.app`.
5. While viewing an X post, use `Option+Shift+S` on macOS (Arc-safe) or `Alt+Shift+S` elsewhere. The post saves locally in the extension and you remain on X. The next time you open SignalShelf, queued posts are added to Inbox automatically; Likes and Bookmarks keep their original source.

You can also use **Save current X post** in the extension popup if the browser shortcut is already used by another extension.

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


## AI cleanup for imported history

For a one-time cleanup of an exported library, use the local script so your OpenAI API key never enters the public Vercel app or browser bundle:

```bash
export OPENAI_API_KEY="sk-..."
node scripts/clean-library.mjs ~/Downloads/signalshelf-x-history-2026-08-01.json
```

The script keeps high-confidence CS, CP, Dev, and AI signals, marks ambiguous items as `needs review`, and writes two files beside the input:

- `*-cleaned.json` — safe replacement import with `replace: true`
- `*-removed.json` — removed items and the model's reason, for recovery/review

In SignalShelf, choose **Import old Likes / Bookmarks** and select the cleaned JSON. Confirm the replacement. The app keeps a browser backup and exposes **Restore previous library** if you change your mind. The original export is never modified.

## Verification

The repository includes dependency-free test loops for the extension’s core paths:

```bash
node tests/extension-background.test.cjs
node tests/content-extraction.test.cjs
```

They cover direct capture, Likes/Bookmarks source detection, concurrent scroll batches, source merging, export, reset, duplicate rendered posts, and rejection on unsupported X pages.

## Local, public AI classification

Anyone can use **Classify with AI** without an account or an API key. SignalShelf downloads the open-source `Xenova/mobilebert-uncased-mnli` model to the visitor's browser, then runs classification locally. The first run takes longer while the model downloads; later runs reuse the browser cache. Saved posts are not sent to SignalShelf or an AI API.

People choose the kind of classification they want before running it:

- Topics
- Content format
- Reading intent
- Reading shelf
- Custom, comma-separated labels

Google sign-in remains optional for any future server-side features; the extension never receives a Google token and never asks for X credentials.

Add these variables to Vercel only if you want to keep the optional Google sign-in button:

```text
GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
SESSION_SECRET=a-long-random-value
```

`GOOGLE_CLIENT_ID` is safe to return to the browser. Keep `SESSION_SECRET` server-only. Public local classification does not need any Vercel environment variable.

Google OAuth requires a Web application client with the deployed origin (`https://x-extension.vercel.app`) and the local origin (`http://localhost:4173`) configured in Google Cloud. Environment variables alone do not enable login; the Vercel `/api/auth/*` functions verify Google ID tokens and issue an HttpOnly session cookie.
