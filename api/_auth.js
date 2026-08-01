const crypto = require("node:crypto");

const DEFAULT_ORIGINS = ["https://x-extension.vercel.app", "http://localhost:4173"];
const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const SESSION_COOKIE = "signalshelf_session";
const NONCE_COOKIE = "signalshelf_oauth_nonce";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
const NONCE_MAX_AGE = 60 * 10;
const MAX_ACTIVE_NONCES = 5;

function base64url(value) {
  return Buffer.from(value).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeBase64url(value) {
  const padded = String(value).replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (String(value).length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

function randomToken(bytes = 32) {
  return base64url(crypto.randomBytes(bytes));
}

function json(res, status, payload, headers = {}) {
  res.statusCode = status;
  const defaults = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };
  Object.entries({ ...defaults, ...headers }).forEach(([name, value]) => res.setHeader(name, value));
  res.end(JSON.stringify(payload));
}

function getAllowedOrigins() {
  const configured = [process.env.APP_ORIGIN, process.env.VERCEL_PROJECT_PRODUCTION_URL]
    .filter(Boolean)
    .map((value) => String(value).replace(/^https?:\/\//, "").replace(/\/$/, ""))
    .map((value) => `https://${value}`);
  return new Set([...DEFAULT_ORIGINS, ...configured]);
}

function requestOrigin(req) {
  const origin = req.headers?.origin;
  return typeof origin === "string" ? origin : "";
}

function isSameOrigin(req) {
  const origin = requestOrigin(req);
  return !origin || getAllowedOrigins().has(origin);
}

function isSecureRequest(req) {
  const forwarded = String(req.headers?.["x-forwarded-proto"] || "").split(",")[0].trim();
  return forwarded === "https" || process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

function appendSetCookie(res, cookie) {
  const existing = res.getHeader?.("Set-Cookie");
  const values = existing ? (Array.isArray(existing) ? existing : [existing]) : [];
  res.setHeader("Set-Cookie", [...values, cookie]);
}

function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  parts.push(`Path=${options.path || "/"}`);
  if (options.httpOnly !== false) parts.push("HttpOnly");
  parts.push(`SameSite=${options.sameSite || "Lax"}`);
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

function setCookie(res, name, value, options = {}) {
  appendSetCookie(res, serializeCookie(name, value, { secure: isSecureRequest(options.req), ...options }));
}

function clearCookie(res, name, req) {
  appendSetCookie(res, serializeCookie(name, "", { maxAge: 0, secure: isSecureRequest(req), req }));
}

function parseCookies(header = "") {
  return Object.fromEntries(String(header).split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return [part, ""];
    return [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
  }));
}

function getCookie(req, name) {
  return parseCookies(req.headers?.cookie || "")[name] || "";
}

function readLoginNonces(value, now = Date.now()) {
  const cutoff = now - NONCE_MAX_AGE * 1000;
  return String(value || "").split(",").map((entry) => {
    const separator = entry.lastIndexOf(".");
    if (separator < 1) return null;
    const nonce = entry.slice(0, separator);
    const issuedAt = Number(entry.slice(separator + 1));
    return nonce && Number.isFinite(issuedAt) && issuedAt >= cutoff ? { nonce, issuedAt } : null;
  }).filter(Boolean);
}

function createLoginNonceValue(nonce, existing = "", now = Date.now()) {
  const active = readLoginNonces(existing, now).filter((entry) => entry.nonce !== nonce);
  return [{ nonce, issuedAt: now }, ...active]
    .slice(0, MAX_ACTIVE_NONCES)
    .map((entry) => `${entry.nonce}.${entry.issuedAt}`)
    .join(",");
}

function sign(value, secret) {
  return base64url(crypto.createHmac("sha256", secret).update(value).digest());
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createSessionToken(user, secret, now = Date.now()) {
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  const payload = {
    sub: String(user.sub),
    email: String(user.email).toLowerCase(),
    name: String(user.name || ""),
    picture: String(user.picture || ""),
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + SESSION_MAX_AGE,
  };
  const encoded = base64url(JSON.stringify(payload));
  return `${encoded}.${sign(encoded, secret)}`;
}

function readSessionToken(token, secret, now = Date.now()) {
  if (!token || !secret) return null;
  const [encoded, signature] = String(token).split(".");
  if (!encoded || !signature || !safeEqual(signature, sign(encoded, secret))) return null;
  try {
    const payload = JSON.parse(decodeBase64url(encoded).toString("utf8"));
    if (!payload.sub || !payload.email || !Number.isFinite(payload.exp) || payload.exp <= Math.floor(now / 1000)) return null;
    return { sub: payload.sub, email: payload.email, name: payload.name || "", picture: payload.picture || "" };
  } catch {
    return null;
  }
}

function getSession(req) {
  return readSessionToken(getCookie(req, SESSION_COOKIE), process.env.SESSION_SECRET);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const declared = Number(req.headers?.["content-length"] || 0);
  if (declared > maxBytes) throw Object.assign(new Error("Request body is too large"), { statusCode: 413 });
  if (req.body !== undefined) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
    const text = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
    if (Buffer.byteLength(text) > maxBytes) throw Object.assign(new Error("Request body is too large"), { statusCode: 413 });
    try { return JSON.parse(text || "{}"); } catch { throw Object.assign(new Error("Request body is not valid JSON"), { statusCode: 400 }); }
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > maxBytes) throw Object.assign(new Error("Request body is too large"), { statusCode: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { throw Object.assign(new Error("Request body is not valid JSON"), { statusCode: 400 }); }
}

let googleCertCache = { expiresAt: 0, keys: new Map() };

async function googleCertificates() {
  if (googleCertCache.expiresAt > Date.now() && googleCertCache.keys.size) return googleCertCache.keys;
  const response = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Google certificate lookup failed");
  const payload = await response.json();
  const keys = new Map((Array.isArray(payload.keys) ? payload.keys : []).filter((key) => key && key.kid).map((key) => [key.kid, key]));
  const maxAge = Number(String(response.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 300);
  googleCertCache = { expiresAt: Date.now() + Math.min(maxAge, 3600) * 1000, keys };
  return keys;
}

function decodeJwtPart(value) {
  return JSON.parse(decodeBase64url(value).toString("utf8"));
}

function googlePublicKey(key) {
  if (key?.kty === "RSA" && key.n && key.e) {
    return crypto.createPublicKey({
      key: { kty: "RSA", n: String(key.n), e: String(key.e) },
      format: "jwk",
    });
  }
  const certificate = key?.x5c?.[0];
  if (!certificate) throw new Error("Google signing key is unavailable");
  const pem = `-----BEGIN CERTIFICATE-----\n${certificate.match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----`;
  return new crypto.X509Certificate(pem).publicKey;
}

async function verifyGoogleIdToken(token, { clientId, nonces = [] }) {
  if (!clientId || typeof token !== "string") throw new Error("Invalid Google credential");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid Google credential");
  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported Google credential");
  const issuerValid = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  const audienceValid = Array.isArray(claims.aud) ? claims.aud.includes(clientId) : claims.aud === clientId;
  const now = Math.floor(Date.now() / 1000);
  if (!issuerValid || !audienceValid || !claims.sub || !claims.email || !Number.isFinite(claims.exp) || claims.exp <= now || Number(claims.iat || 0) > now + 60) throw new Error("Google credential claims are invalid");
  if (nonces.length && !nonces.includes(claims.nonce)) {
    throw Object.assign(new Error("Google credential nonce is invalid"), { code: "NONCE_MISMATCH" });
  }
  const keys = await googleCertificates();
  const publicKey = googlePublicKey(keys.get(header.kid));
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  if (!verifier.verify(publicKey, decodeBase64url(parts[2]))) throw new Error("Google credential signature is invalid");
  return { sub: String(claims.sub), email: String(claims.email).toLowerCase(), name: String(claims.name || ""), picture: String(claims.picture || "") };
}

function userIsAllowedForAi(user) {
  const allowedSub = String(process.env.AI_ALLOWED_SUB || "").trim();
  const allowedEmail = String(process.env.AI_ALLOWED_EMAIL || "").trim().toLowerCase();
  if (!allowedSub && !allowedEmail) return false;
  return (allowedSub && user.sub === allowedSub) || (allowedEmail && user.email === allowedEmail);
}

module.exports = {
  DEFAULT_ORIGINS,
  SESSION_COOKIE,
  NONCE_COOKIE,
  NONCE_MAX_AGE,
  createLoginNonceValue,
  SESSION_MAX_AGE,
  clearCookie,
  createSessionToken,
  getCookie,
  getSession,
  googlePublicKey,
  isSameOrigin,
  json,
  randomToken,
  readJsonBody,
  readLoginNonces,
  readSessionToken,
  setCookie,
  createSessionCookie: (res, token, req) => appendSetCookie(res, serializeCookie(SESSION_COOKIE, token, { maxAge: SESSION_MAX_AGE, secure: isSecureRequest(req), req })),
  verifyGoogleIdToken,
  userIsAllowedForAi,
};
