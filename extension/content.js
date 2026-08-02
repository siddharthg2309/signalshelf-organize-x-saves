const X_HOSTS = new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com"]);
let historyCollectionActive = false;
let historyCollectionSource = "";
let collectionObserver;
let collectionTimer;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "extract-current-post") {
    sendResponse(extractCurrentPost());
  }
  if (message.type === "collect-loaded-posts") {
    sendResponse(collectLoadedPosts());
  }
  if (message.type === "start-history-collection") {
    const source = sourceForPage();
    if (!isHistoricalSource(source)) {
      sendResponse({ ok: false, error: "Open X Likes or Bookmarks before collecting history." });
      return;
    }
    historyCollectionActive = true;
    historyCollectionSource = source;
    startCollectionObserver();
    queueHistoryCollection();
    sendResponse({ ok: true, source });
  }
  if (message.type === "stop-history-collection") {
    queueHistoryCollection();
    historyCollectionActive = false;
    collectionObserver?.disconnect();
    collectionObserver = undefined;
    sendResponse({ ok: true, source: historyCollectionSource });
  }
});

function isXUrl(value) {
  try { return X_HOSTS.has(new URL(value).hostname); } catch { return false; }
}

function canonicalPostUrl(article) {
  const link = [...article.querySelectorAll('a[href*="/status/"]')].find((anchor) => /\/status\/\d+/.test(anchor.getAttribute("href") || ""));
  return link ? new URL(link.href, window.location.origin).href.split("?")[0] : "";
}

function outboundUrl(article) {
  const links = [...article.querySelectorAll("a[href]")];
  const external = links.map((link) => link.href).find((href) => href && !isXUrl(href) && !href.startsWith("mailto:"));
  return external || "";
}

function articleText(article) {
  return (article.querySelector('[data-testid="tweetText"]')?.innerText || article.innerText || "").replace(/\s+/g, " ").trim();
}

function authorName(article) {
  const userLink = [...article.querySelectorAll('a[href^="/"]')].find((link) => /^\/[A-Za-z0-9_]+$/.test(link.getAttribute("href") || ""));
  return userLink?.innerText?.replace(/\s+/g, " ").trim() || "X post";
}

function postedAt(article) {
  const value = article.querySelector("time[datetime]")?.getAttribute("datetime") || "";
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.valueOf()) ? "" : timestamp.toISOString().slice(0, 10);
}

function sourceForPage() {
  if (window.location.pathname.includes("/likes")) return "liked";
  if (window.location.pathname.includes("/bookmarks")) return "bookmarked";
  return "captured";
}

function isHistoricalSource(source) {
  return source === "liked" || source === "bookmarked";
}

function closestPostArticle() {
  const direct = document.querySelector('article [data-testid="tweetText"]')?.closest("article");
  if (window.location.pathname.includes("/status/")) return direct || document.querySelector("article");
  const centered = [...document.querySelectorAll("article")].find((article) => {
    const rect = article.getBoundingClientRect();
    return rect.top >= 0 && rect.top < window.innerHeight * 0.55;
  });
  return centered || document.querySelector("article");
}

function toItem(article, origin = sourceForPage()) {
  const title = articleText(article);
  if (!title) return null;
  return {
    title: title.slice(0, 800),
    author: authorName(article),
    source_post_url: canonicalPostUrl(article),
    outbound_url: outboundUrl(article),
    origin,
    status: "inbox",
    topics: [],
    note: "",
    postedAt: postedAt(article),
    capturedAt: new Date().toISOString().slice(0, 10),
  };
}

function extractCurrentPost() {
  const article = closestPostArticle();
  return article ? toItem(article, sourceForPage()) : null;
}

function collectLoadedPosts() {
  const origin = sourceForPage();
  const known = new Set();
  const items = [...document.querySelectorAll("article")]
    .map((article) => toItem(article, origin))
    .filter(Boolean)
    .filter((item) => {
      const key = item.source_post_url || item.title;
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
  return { source: origin, items };
}

function queueHistoryCollection() {
  if (!historyCollectionActive && !historyCollectionSource) return;
  window.clearTimeout(collectionTimer);
  collectionTimer = window.setTimeout(() => {
    const payload = collectLoadedPosts();
    if (!isHistoricalSource(payload.source) || !payload.items.length) return;
    chrome.runtime.sendMessage({ type: "append-history-items", source: payload.source, items: payload.items }, () => void chrome.runtime.lastError);
  }, 500);
}

function startCollectionObserver() {
  collectionObserver?.disconnect();
  collectionObserver = new MutationObserver(() => queueHistoryCollection());
  collectionObserver.observe(document.body, { childList: true, subtree: true });
}

// Arc opens extension popups for command shortcuts, so this direct page shortcut saves immediately.
document.addEventListener("keydown", (event) => {
  const editable = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  const isQuickSave = event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === "KeyS";
  if (editable || !isQuickSave) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  chrome.runtime.sendMessage({ type: "save-current-post" }, () => void chrome.runtime.lastError);
}, true);
