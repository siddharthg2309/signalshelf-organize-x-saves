const DEFAULT_APP_URL = "https://x-extension.vercel.app";
let historyWriteQueue = Promise.resolve();

chrome.runtime.onInstalled.addListener(async () => {
  const { appUrl } = await chrome.storage.sync.get("appUrl");
  if (!appUrl) await chrome.storage.sync.set({ appUrl: DEFAULT_APP_URL });
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "save-current-x-post") saveCurrentPost().catch(notifyCaptureError);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const actions = {
    "save-current-post": saveCurrentPost,
    "export-loaded-posts": exportLoadedPosts,
    "start-history-collection": startHistoryCollection,
    "finish-history-collection": finishHistoryCollection,
    "clear-history-collection": clearHistoryCollection,
    "get-history-status": getHistoryStatus,
  };

  if (message.type === "append-history-items") {
    appendHistoryItems(message.source, message.items).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  const action = actions[message.type];
  if (!action) return;
  action().then((result) => sendResponse({ ok: true, ...result })).catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

async function getActiveXTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/(www\.)?(x|twitter)\.com\//.test(tab.url || "")) throw new Error("Open an X post, Likes, or Bookmarks tab first.");
  return tab;
}

function getItemKey(item) {
  return item.source_post_url || `${String(item.author || "").toLowerCase()}|${String(item.title || "").toLowerCase()}`;
}

function mergeOrigins(first, second) {
  return [...new Set([...(Array.isArray(first) ? first : [first]).filter(Boolean), ...(Array.isArray(second) ? second : [second]).filter(Boolean)])];
}

async function saveCurrentPost() {
  const tab = await getActiveXTab();
  const payload = await chrome.tabs.sendMessage(tab.id, { type: "extract-current-post" });
  if (!payload?.title) throw new Error("Could not find an X post. Open a post or place it near the top of your X feed.");
  const result = await appendPendingCapture(payload);
  return { origin: payload.origin || "captured", pending: true, count: result.count };
}

async function appendPendingCapture(item) {
  const { pendingCaptures = [] } = await chrome.storage.local.get("pendingCaptures");
  const byKey = new Map(pendingCaptures.map((entry) => [getItemKey(entry), entry]));
  const key = getItemKey(item);
  const existing = byKey.get(key);
  if (existing) {
    existing.origin = mergeOrigins(existing.origin, item.origin);
    existing.outbound_url ||= item.outbound_url || "";
  } else {
    byKey.set(key, { ...item, origin: mergeOrigins([], item.origin) });
  }
  const next = [...byKey.values()];
  await chrome.storage.local.set({ pendingCaptures: next });
  return { count: next.length };
}

async function exportLoadedPosts() {
  const tab = await getActiveXTab();
  const payload = await chrome.tabs.sendMessage(tab.id, { type: "collect-loaded-posts" });
  const items = payload?.items || [];
  if (!items.length) throw new Error("No posts are currently loaded. Scroll the X page, then try again.");
  return downloadItems(items, payload.source || "x-posts");
}

async function startHistoryCollection() {
  const tab = await getActiveXTab();
  const response = await chrome.tabs.sendMessage(tab.id, { type: "start-history-collection" });
  if (!response?.ok) throw new Error(response?.error || "Could not start historical collection.");
  return { source: response.source, ...(await getHistoryStatus()) };
}

async function finishHistoryCollection() {
  const tab = await getActiveXTab();
  const payload = await chrome.tabs.sendMessage(tab.id, { type: "collect-loaded-posts" });
  if (payload?.items?.length) await appendHistoryItems(payload.source, payload.items);
  await chrome.tabs.sendMessage(tab.id, { type: "stop-history-collection" }).catch(() => undefined);
  await historyWriteQueue;
  const { history = emptyHistory() } = await chrome.storage.local.get("history");
  if (!history.items.length) throw new Error("Nothing has been collected yet. Start collection on Likes or Bookmarks, then scroll.");
  const result = await downloadItems(history.items, "x-history");
  return { ...result, retained: history.items.length };
}

function appendHistoryItems(source, items) {
  historyWriteQueue = historyWriteQueue.catch(() => undefined).then(() => appendHistoryItemsNow(source, items));
  return historyWriteQueue;
}

async function appendHistoryItemsNow(source, items) {
  if (!Array.isArray(items) || !items.length) return getHistoryStatus();
  const { history = emptyHistory() } = await chrome.storage.local.get("history");
  const byKey = new Map(history.items.map((item) => [getItemKey(item), item]));
  items.forEach((item) => {
    const key = getItemKey(item);
    if (!key) return;
    const existing = byKey.get(key);
    if (existing) {
      existing.origin = mergeOrigins(existing.origin, item.origin || source);
      existing.outbound_url ||= item.outbound_url || "";
    } else {
      byKey.set(key, { ...item, origin: mergeOrigins([], item.origin || source) });
    }
  });
  const next = { items: [...byKey.values()], updatedAt: new Date().toISOString() };
  await chrome.storage.local.set({ history: next });
  return { count: next.items.length };
}

async function getHistoryStatus() {
  const { history = emptyHistory() } = await chrome.storage.local.get("history");
  return { count: history.items.length, updatedAt: history.updatedAt || "" };
}

async function clearHistoryCollection() {
  await chrome.storage.local.set({ history: emptyHistory() });
  return { count: 0 };
}

function emptyHistory() {
  return { items: [], updatedAt: "" };
}

async function downloadItems(items, source) {
  const json = JSON.stringify({ exportedAt: new Date().toISOString(), source, items }, null, 2);
  const dataUrl = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
  const filename = `signalshelf-${source}-${new Date().toISOString().slice(0, 10)}.json`;
  await chrome.downloads.download({ url: dataUrl, filename, saveAs: true });
  return { count: items.length };
}

function notifyCaptureError(error) {
  console.warn("SignalShelf capture failed:", error.message);
}
