const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const syncStore = {};
const localStore = {};
const downloads = [];
const createdTabs = [];
let runtimeListener;
let installedListener;
let commandListener;
let currentPayload = {
  title: "A useful post",
  author: "Ada",
  origin: "liked",
  source_post_url: "https://x.com/ada/status/1",
  outbound_url: "https://example.com/article",
};

function storageArea(store) {
  return {
    async get(key) {
      if (typeof key === "string") return { [key]: store[key] };
      return Object.fromEntries(key.map((name) => [name, store[name]]));
    },
    async set(values) { Object.assign(store, values); },
  };
}

const chrome = {
  runtime: { onInstalled: { addListener(fn) { installedListener = fn; } }, onMessage: { addListener(fn) { runtimeListener = fn; } } },
  commands: { onCommand: { addListener(fn) { commandListener = fn; } } },
  storage: { sync: storageArea(syncStore), local: storageArea(localStore) },
  tabs: {
    async query() { return [{ id: 7, url: "https://x.com/i/bookmarks" }]; },
    async sendMessage(_tabId, message) {
      if (message.type === "extract-current-post") return currentPayload;
      if (message.type === "collect-loaded-posts") return { source: "bookmarked", items: [currentPayload] };
      return { ok: true };
    },
    async create(value) { createdTabs.push(value); },
  },
  downloads: { async download(value) { downloads.push(value); return downloads.length; } },
};

vm.runInNewContext(fs.readFileSync("extension/background.js", "utf8"), { chrome, URL, URLSearchParams, console, Promise, Set, Map, Date, encodeURIComponent });

function message(type, extra = {}) {
  return new Promise((resolve) => {
    const keepAlive = runtimeListener({ type, ...extra }, {}, resolve);
    assert.equal(keepAlive, true, `${type} keeps its async response channel open`);
  });
}

(async () => {
  await installedListener();
  assert.equal(syncStore.appUrl, "https://x-extension.vercel.app");

  const saved = await message("save-current-post");
  assert.equal(saved.ok, true);
  assert.equal(saved.origin, "liked");
  assert.equal(localStore.pendingCaptures.length, 1, "shortcut queues the post without leaving X");
  assert.equal(localStore.pendingCaptures[0].origin[0], "liked");
  assert.equal(createdTabs.length, 0, "shortcut does not open SignalShelf");

  const samePostBookmarked = { ...currentPayload, origin: "bookmarked" };
  const anotherPost = { ...currentPayload, title: "Another useful post", source_post_url: "https://x.com/ada/status/2", origin: "liked" };
  await Promise.all([
    message("append-history-items", { source: "liked", items: [currentPayload, anotherPost] }),
    message("append-history-items", { source: "bookmarked", items: [samePostBookmarked] }),
  ]);
  assert.equal(localStore.history.items.length, 2, "concurrent scroll batches retain both unique posts");
  const merged = localStore.history.items.find((item) => item.source_post_url.endsWith("/1"));
  assert.deepEqual([...merged.origin].sort(), ["bookmarked", "liked"], "sources merge across Likes and Bookmarks");

  const status = await message("get-history-status");
  assert.equal(status.count, 2);
  const finished = await message("finish-history-collection");
  assert.equal(finished.count, 2, "final scan and export preserve the collection");
  assert.equal(downloads.length, 1);
  const exported = JSON.parse(decodeURIComponent(downloads[0].url.split(",")[1]));
  assert.equal(exported.items.length, 2);

  const cleared = await message("clear-history-collection");
  assert.equal(cleared.count, 0);
  assert.equal(localStore.history.items.length, 0);
  assert.equal(typeof commandListener, "function");
  console.log("extension-background: 11 assertions passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
