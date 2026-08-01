const { getSession, json } = require("../_auth");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "Method not allowed" }, { Allow: "GET" });
  const user = getSession(req);
  if (!user) return json(res, 401, { authenticated: false });
  return json(res, 200, { authenticated: true, user });
};
