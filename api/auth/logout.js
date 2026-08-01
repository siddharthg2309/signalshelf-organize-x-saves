const { NONCE_COOKIE, SESSION_COOKIE, clearCookie, isSameOrigin, json } = require("../_auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" }, { Allow: "POST" });
  if (!isSameOrigin(req)) return json(res, 403, { error: "Origin not allowed" });
  clearCookie(res, SESSION_COOKIE, req);
  clearCookie(res, NONCE_COOKIE, req);
  return json(res, 200, { authenticated: false });
};
