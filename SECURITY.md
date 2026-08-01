# SignalShelf security notes

SignalShelf is intentionally narrow:

- The extension reads only X posts rendered in the active signed-in tab.
- No X password, X cookie, or X Developer API credential is collected.
- The library stays in browser storage unless the user explicitly exports it.
- Google ID tokens are verified server-side; they are not stored or sent to the extension.
- Session cookies are HttpOnly and short-lived.
- The OpenAI key is read only by the Vercel function and is never returned to the browser.
- AI requests accept compact title/author/note/topic fields only, with a 25-item batch limit.
- Post text is not logged, and classification uses `store: false`.
- AI decisions never delete local signals automatically; off-topic decisions are marked for review.

Before publishing a new server route, run the repository checks and verify that deployed browser assets contain no secret-pattern matches. Keep provider keys in Vercel Sensitive Environment Variables, rotate any key that is pasted into chat or source control, and redeploy after changing an environment variable.
