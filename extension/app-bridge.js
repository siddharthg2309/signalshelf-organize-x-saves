const PENDING_KEY = "pendingCaptures";

function itemKey(item) {
  return item.source_post_url || `${String(item.author || "").toLowerCase()}|${String(item.title || "").toLowerCase()}`;
}

async function deliverPendingCaptures() {
  const { pendingCaptures = [] } = await chrome.storage.local.get(PENDING_KEY);
  if (!pendingCaptures.length) return;
  const keys = pendingCaptures.map(itemKey);
  const token = crypto.randomUUID();
  window.postMessage({ type: "signalshelf-extension-pending", token, keys, items: pendingCaptures }, window.location.origin);

  window.addEventListener("message", async (event) => {
    if (event.source !== window || event.origin !== window.location.origin || event.data?.type !== "signalshelf-extension-ack" || event.data.token !== token) return;
    const { pendingCaptures: current = [] } = await chrome.storage.local.get(PENDING_KEY);
    await chrome.storage.local.set({ pendingCaptures: current.filter((item) => !keys.includes(itemKey(item))) });
  }, { once: true });
}

deliverPendingCaptures().catch((error) => console.warn("SignalShelf sync failed:", error));

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.pendingCaptures) {
    deliverPendingCaptures().catch((error) => console.warn("SignalShelf live sync failed:", error));
  }
});
