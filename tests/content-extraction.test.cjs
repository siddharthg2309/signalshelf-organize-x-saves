const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

let listener;
let path = "/ada/status/1";
const sent = [];

function makeArticle({ id, text, author = "Ada @ada", external = "https://example.com/article", postedAt = "2025-07-31T20:15:00.000Z" }) {
  const statusLink = { href: `https://x.com/ada/status/${id}?s=20`, getAttribute: () => `/ada/status/${id}` };
  const authorLink = { innerText: author, getAttribute: () => "/ada" };
  const externalLink = { href: external, getAttribute: () => external };
  const timestamp = { getAttribute: () => postedAt };
  const tweetText = { innerText: text, closest: () => article };
  const article = {
    innerText: `${author} ${text}`,
    getBoundingClientRect: () => ({ top: 120 }),
    querySelector(selector) {
      if (selector === '[data-testid="tweetText"]') return tweetText;
      if (selector === "time[datetime]") return timestamp;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'a[href*="/status/"]') return [statusLink];
      if (selector === "a[href]") return [statusLink, authorLink, externalLink];
      if (selector === 'a[href^="/"]') return [authorLink];
      return [];
    },
  };
  return article;
}

let articles = [makeArticle({ id: 1, text: "A post about cache invalidation" }), makeArticle({ id: 1, text: "A post about cache invalidation" })];
const document = {
  body: {},
  addEventListener() {},
  querySelector(selector) {
    if (selector === 'article [data-testid="tweetText"]') return { closest: () => articles[0] };
    if (selector === "article") return articles[0];
    return null;
  },
  querySelectorAll(selector) { return selector === "article" ? articles : []; },
};
const window = {
  get location() { return { pathname: path, origin: "https://x.com" }; },
  innerHeight: 900,
  setTimeout,
  clearTimeout,
};
const chrome = { runtime: { onMessage: { addListener(fn) { listener = fn; } }, sendMessage(message, callback) { sent.push(message); callback?.(); } } };
class MutationObserver { observe() {} disconnect() {} }

vm.runInNewContext(fs.readFileSync("extension/content.js", "utf8"), { chrome, document, window, MutationObserver, URL, Set, console });
function request(type) { let response; listener({ type }, {}, (value) => { response = value; }); return response; }

const direct = request("extract-current-post");
assert.equal(direct.origin, "captured");
assert.equal(direct.source_post_url, "https://x.com/ada/status/1");
assert.equal(direct.outbound_url, "https://example.com/article");
assert.equal(direct.postedAt, "2025-07-31", "the X timestamp is saved with the post");

path = "/ada/likes";
assert.equal(request("extract-current-post").origin, "liked");
path = "/i/bookmarks";
assert.equal(request("extract-current-post").origin, "bookmarked");

const loaded = request("collect-loaded-posts");
assert.equal(loaded.source, "bookmarked");
assert.equal(loaded.items.length, 1, "duplicate DOM articles collapse to one import item");

const started = request("start-history-collection");
assert.equal(started.ok, true);
assert.equal(started.source, "bookmarked");
path = "/home";
assert.equal(request("start-history-collection").ok, false, "history collection rejects non-history pages");
path = "/i/bookmarks";
setTimeout(() => {
  assert.ok(sent.some((message) => message.type === "append-history-items"), "collector retains visible posts after its debounce window");
  console.log("content-extraction: 11 assertions passed");
}, 550);
