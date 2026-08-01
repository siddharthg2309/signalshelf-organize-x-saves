const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const auth = require("../api/_auth");
const configHandler = require("../api/auth/config");
const sessionHandler = require("../api/auth/session");
const logoutHandler = require("../api/auth/logout");
const classifyHandler = require("../api/classify");

function makeResponse() {
  const headers = {};
  return {
    statusCode: 200,
    body: "",
    setHeader(name, value) { headers[name] = value; },
    getHeader(name) { return headers[name]; },
    end(value = "") { this.body = value; },
    headers,
  };
}

function makeRequest({ method = "GET", headers = {}, body } = {}) {
  return { method, headers, body, async *[Symbol.asyncIterator]() {} };
}

function parsed(response) {
  return JSON.parse(response.body || "{}");
}

(async () => {
  process.env.SESSION_SECRET = "test-session-secret";
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_ALLOWED_EMAIL;
  delete process.env.AI_ALLOWED_SUB;
  delete process.env.VERCEL;

  const user = { sub: "google-sub-1", email: "owner@example.com", name: "Owner", picture: "" };
  const token = auth.createSessionToken(user, process.env.SESSION_SECRET, Date.now());
  assert.deepEqual(auth.readSessionToken(token, process.env.SESSION_SECRET), user, "signed session round-trips");
  assert.equal(auth.readSessionToken(`${token}x`, process.env.SESSION_SECRET), null, "tampered session is rejected");
  assert.equal(auth.readSessionToken(token, process.env.SESSION_SECRET, Date.now() + auth.SESSION_MAX_AGE * 1000 + 1), null, "expired session is rejected");

  const signingKeys = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const signingPayload = "google-token-payload";
  const signature = crypto.createSign("RSA-SHA256").update(signingPayload).end().sign(signingKeys.privateKey);
  const googleJwk = signingKeys.publicKey.export({ format: "jwk" });
  assert.equal(crypto.createVerify("RSA-SHA256").update(signingPayload).end().verify(auth.googlePublicKey(googleJwk), signature), true, "Google JWK signing keys are accepted");

  let response = makeResponse();
  await configHandler(makeRequest(), response);
  assert.equal(response.statusCode, 503, "OAuth config fails closed when client ID is missing");

  process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
  response = makeResponse();
  await configHandler(makeRequest({ headers: { origin: "https://evil.example" } }), response);
  assert.equal(response.statusCode, 403, "cross-origin config request is rejected");

  response = makeResponse();
  await configHandler(makeRequest({ headers: { origin: "http://localhost:4173" } }), response);
  assert.equal(response.statusCode, 200, "same-origin config returns client ID");
  assert.equal(parsed(response).clientId, process.env.GOOGLE_CLIENT_ID);
  assert.ok(String(response.headers["Set-Cookie"]).includes("signalshelf_oauth_nonce="), "config sets a login nonce cookie");

  const firstNonce = parsed(response).nonce;
  const firstNonceCookie = String(response.headers["Set-Cookie"]);
  response = makeResponse();
  await configHandler(makeRequest({ headers: { origin: "http://localhost:4173", cookie: firstNonceCookie } }), response);
  assert.equal(response.statusCode, 200, "another tab can request a login nonce");
  const secondNonce = parsed(response).nonce;
  const activeNonces = auth.readLoginNonces(auth.getCookie(makeRequest({ headers: { cookie: String(response.headers["Set-Cookie"]) } }), auth.NONCE_COOKIE));
  assert.deepEqual(activeNonces.map((entry) => entry.nonce), [secondNonce, firstNonce], "active login nonces are retained across tabs");

  response = makeResponse();
  await sessionHandler(makeRequest(), response);
  assert.equal(response.statusCode, 401, "missing session is unauthorized");

  response = makeResponse();
  await sessionHandler(makeRequest({ headers: { cookie: `signalshelf_session=${encodeURIComponent(token)}` } }), response);
  assert.equal(response.statusCode, 200, "valid session is accepted");
  assert.equal(parsed(response).user.email, user.email);

  response = makeResponse();
  await classifyHandler(makeRequest({ method: "POST", body: { items: [{ id: "1", title: "test" }] } }), response);
  assert.equal(response.statusCode, 401, "classification requires a session");

  process.env.AI_ALLOWED_EMAIL = user.email;
  response = makeResponse();
  await classifyHandler(makeRequest({ method: "POST", headers: { cookie: `signalshelf_session=${encodeURIComponent(token)}`, origin: "http://localhost:4173" }, body: { items: [{ id: "1", title: "test" }] } }), response);
  assert.equal(response.statusCode, 503, "classification fails closed without an OpenAI key");

  response = makeResponse();
  await logoutHandler(makeRequest({ method: "POST", headers: { origin: "http://localhost:4173" } }), response);
  assert.equal(response.statusCode, 200, "logout succeeds same-origin");
  assert.ok(String(response.headers["Set-Cookie"]).includes("Max-Age=0"), "logout clears cookies");

  process.env.SESSION_SECRET = crypto.randomBytes(16).toString("hex");
  console.log("api-auth: 17 assertions passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
