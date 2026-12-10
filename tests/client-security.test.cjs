const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const config = fs.readFileSync("vercel.json", "utf8");
const analyticsBootstrap = fs.readFileSync("analytics-bootstrap.js", "utf8");

assert.match(app, /https:\/\/api\.sarvam\.ai\/v2\/systemone/, "classification uses Sarvam's decision API");
assert.doesNotMatch(app, /\/vendor\/transformers\.js|mobilebert-uncased-mnli|huggingface\.co/, "the browser no longer downloads or runs a local language model");
assert.doesNotMatch(app, /cdn\.jsdelivr\.net|\/api\/classify|accounts\.google\.com/, "the app has no third-party script or server-side classification route");
assert.doesNotMatch(html, /accounts\.google\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, "the page has no remote scripts or fonts");
assert.match(html, /<script src="analytics-bootstrap\.js"><\/script>/, "the analytics bootstrap is served locally without an inline-script exception");
assert.match(html, /<script defer src="\/_vercel\/insights\/script\.js"><\/script>/, "Vercel Web Analytics is loaded through this site's same-origin endpoint");
assert.match(analyticsBootstrap, /window\.va = window\.va \|\| function/, "the Vercel tracker bootstrap queues calls until its script loads");
assert.match(config, /script-src 'self'/, "CSP allows executable code only from this site");
assert.match(config, /connect-src 'self' https:\/\/api\.sarvam\.ai/, "CSP permits classification requests only to Sarvam's API");
assert.doesNotMatch(config, /wasm-unsafe-eval|huggingface/, "CSP no longer permits the local model runtime or downloads");
assert.doesNotMatch(config, /accounts\.google\.com|cdn\.jsdelivr\.net/, "CSP excludes remote script providers");
assert.equal(fs.existsSync("vendor"), false, "the local classifier runtime and WebAssembly files are removed");
assert.equal(fs.existsSync("api/classify.js"), false, "the dormant server-side classifier is removed");
console.log("client-security: 12 assertions passed");
