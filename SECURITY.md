# SignalShelf security notes

SignalShelf is intentionally narrow:

- The extension reads only X posts rendered in the active signed-in tab.
- No X password, X cookie, or X Developer API credential is collected.
- The library stays in browser storage unless the user explicitly exports it.
- There is no application database, sign-in service, or server-side AI route.
- The deployed site is prepared for Vercel Web Analytics through Vercel's same-origin `/_vercel/insights/` endpoint. Once enabled in the Vercel project, it records anonymous page-view telemetry for aggregate visitor measurement; it does not receive library items, imports, exports, or classification input.
- The browser calls the selected AI provider directly for classification: Sarvam Prism, OpenAI, Google Gemini, or OpenRouter. Post text, author, and note leave the browser only when the user starts classification; SignalShelf does not store them on a server.
- Users enter their own matching provider key. The key remains in page memory only, is never written to local or session storage, and is discarded on page close/reload. This avoids persistent storage but is not secure secret storage: page code can access it while in use, and compromised page code or browser extensions could steal it. Users should use separate provider keys with spending limits.
- Content Security Policy permits executable scripts only from this app's origin and permits connections only to the supported provider API origins plus the same-origin app.
- AI decisions never delete local signals automatically. Confidently non-CS items move to a reversible Out of scope shelf, and uncertain items stay in Needs review.

Before publishing, run the repository checks and verify that deployed browser assets contain no secret-pattern matches. Browser storage is private to a browser profile, not encrypted application storage; use device and browser-profile protections accordingly.
