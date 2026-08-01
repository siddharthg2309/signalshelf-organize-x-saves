const { classifyBatch, compactItem } = require("./_ai");
const { getSession, isSameOrigin, json, readJsonBody, userIsAllowedForAi } = require("./_auth");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" }, { Allow: "POST" });
  if (!isSameOrigin(req)) return json(res, 403, { error: "Origin not allowed" });
  const user = getSession(req);
  if (!user) return json(res, 401, { error: "Sign in is required" });
  if (!userIsAllowedForAi(user)) return json(res, 403, { error: "AI classification is not enabled for this account" });
  if (!process.env.OPENAI_API_KEY) return json(res, 503, { error: "AI classification is not configured" });
  try {
    const body = await readJsonBody(req, 1024 * 1024);
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 25) return json(res, 400, { error: "Send between 1 and 25 items per request" });
    const items = body.items.map(compactItem);
    const results = await classifyBatch(items, { apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL || "gpt-4o-mini" });
    return json(res, 200, { results, processed: items.length });
  } catch (error) {
    if (error.statusCode) return json(res, error.statusCode, { error: error.message });
    if (error.upstreamStatus === 429) return json(res, 429, { error: "AI provider rate limit reached" });
    if (error.upstreamStatus >= 500) return json(res, 502, { error: "AI provider is temporarily unavailable" });
    return json(res, 502, { error: "Classification failed" });
  }
};
