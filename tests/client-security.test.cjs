const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const config = fs.readFileSync("vercel.json", "utf8");
const analyticsBootstrap = fs.readFileSync("analytics-bootstrap.js", "utf8");

assert.match(app, /import\("\/vendor\/transformers\.js"\)/, "the classifier runtime is loaded from this site");
assert.doesNotMatch(app, /cdn\.jsdelivr\.net|\/api\/classify|accounts\.google\.com/, "the public app has no remote executable AI or server-side classification route");
assert.doesNotMatch(html, /accounts\.google\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, "the page has no remote scripts or fonts");
assert.match(html, /<script src="analytics-bootstrap\.js"><\/script>/, "the analytics bootstrap is served locally without an inline-script exception");
assert.match(html, /<script defer src="\/_vercel\/insights\/script\.js"><\/script>/, "Vercel Web Analytics is loaded through this site's same-origin endpoint");
assert.match(analyticsBootstrap, /window\.va = window\.va \|\| function/, "the Vercel tracker bootstrap queues calls until its script loads");
assert.match(config, /script-src 'self' 'wasm-unsafe-eval'/, "CSP allows executable code only from this site");
assert.doesNotMatch(config, /accounts\.google\.com|cdn\.jsdelivr\.net/, "CSP excludes remote script providers");
assert.ok(fs.existsSync("vendor/transformers.js"), "the classifier runtime bundle is present");
assert.ok(fs.existsSync("vendor/ort-wasm-simd-threaded.jsep.wasm"), "the ONNX WebAssembly runtime is present");
assert.equal(fs.existsSync("api/classify.js"), false, "the dormant server-side classifier is removed");
console.log("client-security: 12 assertions passed");
