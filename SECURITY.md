# SignalShelf security notes

SignalShelf is intentionally narrow:

- The extension reads only X posts rendered in the active signed-in tab.
- No X password, X cookie, or X Developer API credential is collected.
- The library stays in browser storage unless the user explicitly exports it.
- There is no application database, sign-in service, or server-side AI route.
- The deployed site is prepared for Vercel Web Analytics through Vercel's same-origin `/_vercel/insights/` endpoint. Once enabled in the Vercel project, it records anonymous page-view telemetry for aggregate visitor measurement; it does not receive library items, imports, exports, or classification input.
- The browser calls Sarvam Prism directly for classification. Post text, author, and note leave the browser for Sarvam; SignalShelf does not store them on a server.
- A user-provided Sarvam key stays in session storage unless the user opts into browser local storage. Browser storage is not encrypted and same-origin scripts can read it.
- Content Security Policy permits executable scripts only from this app's origin and permits API connections only to Sarvam.
- AI decisions never delete local signals automatically. Confidently non-CS items move to a reversible Out of scope shelf, and uncertain items stay in Needs review.

Before publishing, run the repository checks and verify that deployed browser assets contain no secret-pattern matches. Browser storage is private to a browser profile, not encrypted application storage; use device and browser-profile protections accordingly.
