const {
  NONCE_COOKIE,
  SESSION_COOKIE,
  clearCookie,
  createSessionToken,
  createSessionCookie,
  getCookie,
  isSameOrigin,
  json,
  readLoginNonces,
  readJsonBody,
  verifyGoogleIdToken,
} = require("../_auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" }, { Allow: "POST" });
  if (!isSameOrigin(req)) return json(res, 403, { error: "Origin not allowed" });
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.SESSION_SECRET) return json(res, 503, { error: "Authentication is not configured" });
  try {
    const body = await readJsonBody(req, 64 * 1024);
    const credential = typeof body.credential === "string" ? body.credential : "";
    const nonces = readLoginNonces(getCookie(req, NONCE_COOKIE)).map((entry) => entry.nonce);
    if (!credential || !nonces.length) return json(res, 400, { error: "Your sign-in request expired. Please try again." });
    const user = await verifyGoogleIdToken(credential, { clientId: process.env.GOOGLE_CLIENT_ID, nonces });
    const token = createSessionToken(user, process.env.SESSION_SECRET);
    createSessionCookie(res, token, req);
    clearCookie(res, NONCE_COOKIE, req);
    return json(res, 200, { authenticated: true, user });
  } catch (error) {
    const status = error.statusCode || 401;
    const errorMessage = status === 401 && error.code === "NONCE_MISMATCH"
      ? "This sign-in request was replaced by another SignalShelf tab. Please try again."
      : status === 401 ? "Google sign-in could not be verified" : "Could not complete sign-in";
    return json(res, status, { error: errorMessage });
  }
};
