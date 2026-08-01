const status = document.querySelector("#status");
const appUrl = document.querySelector("#app-url");
const historyCount = document.querySelector("#history-count");

chrome.storage.sync.get("appUrl", ({ appUrl: savedUrl }) => { appUrl.value = savedUrl || "https://x-extension.vercel.app"; });
refreshHistoryStatus();

document.querySelector("#save-url").addEventListener("click", async () => {
  try {
    const url = new URL(appUrl.value.trim());
    if (!/^https?:$/.test(url.protocol)) throw new Error();
    await chrome.storage.sync.set({ appUrl: url.toString().replace(/\/$/, "") });
    setStatus("App URL saved.");
  } catch { setStatus("Enter a valid http or https URL.", true); }
});

document.querySelector("#capture").addEventListener("click", () => send("save-current-post", "Saved. Keep reading—open SignalShelf later to organize."));
document.querySelector("#export").addEventListener("click", () => send("export-loaded-posts", "Exported currently loaded posts."));
document.querySelector("#start-history").addEventListener("click", () => send("start-history-collection", "Collection is running. Scroll this X page; every visible post will be retained."));
document.querySelector("#finish-history").addEventListener("click", () => send("finish-history-collection", "Downloaded collected history. Import it in SignalShelf."));
document.querySelector("#clear-history").addEventListener("click", () => send("clear-history-collection", "Cleared collected history."));

function send(type, fallback) {
  setStatus("Working…");
  chrome.runtime.sendMessage({ type }, (response) => {
    if (chrome.runtime.lastError) return setStatus(chrome.runtime.lastError.message, true);
    if (!response?.ok) return setStatus(response?.error || "Something went wrong.", true);
    if (typeof response.count === "number") historyCount.textContent = `${response.count} collected`;
    setStatus(response.count && type !== "get-history-status" ? `${fallback} ${response.count} total.` : fallback);
  });
}

function refreshHistoryStatus() {
  chrome.runtime.sendMessage({ type: "get-history-status" }, (response) => {
    if (chrome.runtime.lastError || !response?.ok) return;
    historyCount.textContent = `${response.count || 0} collected`;
  });
}

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}
