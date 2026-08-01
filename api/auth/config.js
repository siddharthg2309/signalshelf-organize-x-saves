const { NONCE_COOKIE, NONCE_MAX_AGE, createLoginNonceValue, getCookie, isSameOrigin, json, randomToken, setCookie } = require("../_auth");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "Method not allowed" }, { Allow: "GET" });
  if (!isSameOrigin(req)) return json(res, 403, { error: "Origin not allowed" });
  const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  if (!clientId) return json(res, 503, { error: "Google OAuth is not configured" });
  const nonce = randomToken(24);
  const nonceCookie = createLoginNonceValue(nonce, getCookie(req, NONCE_COOKIE));
  setCookie(res, NONCE_COOKIE, nonceCookie, { maxAge: NONCE_MAX_AGE, req });
  return json(res, 200, { clientId, nonce, expiresIn: NONCE_MAX_AGE });
};
