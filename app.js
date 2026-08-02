const STORAGE_KEY = "signalshelf-library-v2";
const DELETED_KEY = "signalshelf-deleted-items-v1";
const REPLACE_BACKUP_KEY = "signalshelf-replace-backup-v1";

const seedItems = [
  { id: "seed-1", title: "The consistency models that actually change your architecture", author: "Martin Kleppmann", origin: ["bookmarked"], status: "read-next", topics: ["distributed systems", "databases"], note: "A concise way to choose the trade-off before choosing the database.", capturedAt: "2026-07-29", source_post_url: "https://x.com/" },
  { id: "seed-2", title: "A visual guide to how caches fail in production", author: "Julia Evans", origin: ["liked", "bookmarked"], status: "inbox", topics: ["system design", "networking"], note: "Useful diagrams for cache invalidation and stampedes.", capturedAt: "2026-07-27", outbound_url: "https://jvns.ca/" },
  { id: "seed-3", title: "The most useful career advice is usually boring", author: "Gergely Orosz", origin: ["liked"], status: "read", topics: ["career", "general advice"], note: "A grounding reminder to build the habit, not chase the shortcut.", capturedAt: "2026-07-24", source_post_url: "https://x.com/" },
  { id: "seed-4", title: "Making database indexes feel less magical", author: "PlanetScale", origin: ["bookmarked"], status: "reference", topics: ["databases", "system design"], note: "Keep this for query-planning conversations.", capturedAt: "2026-07-21", outbound_url: "https://planetscale.com/" },
  { id: "seed-5", title: "A tiny mental model for retries, timeouts, and backoff", author: "Cory Doctorow", origin: ["liked"], status: "read-next", topics: ["distributed systems", "general advice"], note: "Small enough to turn into a personal checklist.", capturedAt: "2026-07-18", source_post_url: "https://x.com/" },
  { id: "seed-6", title: "The LLM evals loop I actually use", author: "Shreya Shankar", origin: ["captured"], status: "inbox", topics: ["AI", "tools"], note: "Worth revisiting before adding another benchmark.", capturedAt: "2026-07-16", outbound_url: "https://shreyashankar.com/" },
];

const state = {
  items: loadItems(),
  view: "all",
  selectedOrigins: new Set(["liked", "bookmarked", "captured"]),
  search: "",
  tag: "",
  sort: "newest",
  layout: "cards",
};
let editingId = null;
const deletedItemKeys = loadDeletedItemKeys();
const authState = { user: null, config: null, loading: false };
let localClassifierPromise;
const CLASSIFICATION_MODES = {
  topics: { label: "topics", labels: ["artificial intelligence", "engineering", "data", "design", "product", "career", "research", "security", "startups", "tools"], multiLabel: true, prefix: "" },
  format: { label: "content format", labels: ["article", "thread", "tutorial", "question", "announcement", "opinion", "resource"], multiLabel: false, prefix: "format: " },
  intent: { label: "reading intent", labels: ["learn", "reference", "news", "discussion", "inspiration", "career growth"], multiLabel: false, prefix: "intent: " },
  reading: { label: "reading shelf", labels: ["inbox", "read next", "reference"], multiLabel: false, shelf: true },
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const elements = {
  grid: $("#library-grid"),
  empty: $("#empty-state"),
  queue: $("#queue-card"),
  search: $("#search-input"),
  tag: $("#tag-filter"),
  sort: $("#sort-select"),
  title: $("#view-title"),
  dialog: $("#capture-dialog"),
  form: $("#capture-form"),
  toast: $("#toast"),
  authStatus: $("#auth-status"),
  googleSignin: $("#google-signin"),
  authLogout: $("#auth-logout"),
  classify: $("#classify-button"),
  classifyDialog: $("#classify-dialog"),
  classifyForm: $("#classify-form"),
  classifyCount: $("#classify-count"),
  customLabels: $("#custom-classification-labels"),
  customLabelsField: $("#custom-labels-field"),
};

function loadItems() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved.map(enrichTweetDate) : seedItems;
  } catch {
    return seedItems;
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
}

function loadDeletedItemKeys() {
  try {
    const saved = JSON.parse(localStorage.getItem(DELETED_KEY));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function persistDeletedItemKeys() {
  localStorage.setItem(DELETED_KEY, JSON.stringify([...deletedItemKeys]));
}

function itemIdentity(item) {
  const source = String(item.source_post_url || item.post_url || item.url || item.outbound_url || "").trim();
  if (source) return "url:" + source.split("?")[0];
  return "text:" + String(item.author || item.username || "").toLowerCase() + "|" + String(item.title || "").toLowerCase();
}

function normalizeOrigins(value) {
  const source = Array.isArray(value) ? value : String(value || "captured").split(",");
  const allowed = new Set(["liked", "bookmarked", "captured"]);
  const origins = source.map((origin) => String(origin).trim().toLowerCase()).filter((origin) => allowed.has(origin));
  return origins.length ? [...new Set(origins)] : ["captured"];
}

function normalizeTopics(value) {
  const source = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(source.map((topic) => String(topic).trim().toLowerCase()).filter(Boolean))];
}

function formatDate(date) {
  const candidate = new Date(`${date || new Date().toISOString().slice(0, 10)}T12:00:00`);
  return Number.isNaN(candidate.valueOf()) ? "Saved today" : new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(candidate);
}

function tweetPostedAtFromUrl(value) {
  const match = String(value || "").match(/\/status\/(\d+)/);
  if (!match) return "";
  try {
    const milliseconds = (BigInt(match[1]) >> 22n) + 1288834974657n;
    const timestamp = new Date(Number(milliseconds));
    const earliestTweet = new Date("2010-11-04T00:00:00Z");
    return Number.isNaN(timestamp.valueOf()) || timestamp < earliestTweet || timestamp > new Date(Date.now() + 86400000)
      ? ""
      : timestamp.toISOString().slice(0, 10);
  } catch {
    return "";
  }
}

function dateOnly(value) {
  const timestamp = new Date(String(value || ""));
  return Number.isNaN(timestamp.valueOf()) ? "" : timestamp.toISOString().slice(0, 10);
}

function enrichTweetDate(item) {
  if (!item || item.postedAt) return item;
  const postedAt = tweetPostedAtFromUrl(item.source_post_url || item.post_url || item.url);
  return postedAt ? { ...item, postedAt } : item;
}

function itemDate(item) {
  return item.postedAt || item.capturedAt || "";
}

function titleCase(value) {
  return String(value).replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? escapeAttribute(url.href) : "#";
  } catch {
    return "#";
  }
}

function escapeHtml(value = "") {
  const div = document.createElement("div");
  div.textContent = String(value);
  return div.innerHTML;
}

function escapeAttribute(value = "") {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function getItemUrl(item) {
  return item.outbound_url || item.source_post_url || "";
}

function visibleItems() {
  const query = state.search.trim().toLowerCase();
  return state.items
    .filter((item) => {
      const matchesView = state.view === "all" || item.status === state.view;
      const matchesOrigin = normalizeOrigins(item.origin).some((origin) => state.selectedOrigins.has(origin));
      const matchesTag = !state.tag || normalizeTopics(item.topics).includes(state.tag);
      const searchable = [item.title, item.author, item.note, ...normalizeOrigins(item.origin), ...normalizeTopics(item.topics)].join(" ").toLowerCase();
      return matchesView && matchesOrigin && matchesTag && (!query || searchable.includes(query));
    })
    .sort((a, b) => {
      if (state.sort === "priority") {
        return (a.status === "read-next" ? -1 : 0) - (b.status === "read-next" ? -1 : 0) || String(itemDate(b)).localeCompare(String(itemDate(a)));
      }
      return state.sort === "oldest" ? String(itemDate(a)).localeCompare(String(itemDate(b))) : String(itemDate(b)).localeCompare(String(itemDate(a)));
    });
}

function renderQueue() {
  const next = state.items.find((item) => item.status === "read-next") || state.items[0];
  if (!next) {
    elements.queue.innerHTML = `<p class="queue-label">READ NEXT</p><h2>Your shelf is clear.</h2>`;
    return;
  }
  const url = getItemUrl(next);
  elements.queue.innerHTML = `<p class="queue-label">READ NEXT · ${escapeHtml((normalizeTopics(next.topics)[0] || "Uncategorized").toUpperCase())}</p><h2>${escapeHtml(next.title)}</h2>${url ? `<a href="${safeUrl(url)}" target="_blank" rel="noreferrer">Open when ready <span aria-hidden="true">↗</span></a>` : `<a href="#library" data-action="mark-queue-read">Mark as read <span aria-hidden="true">→</span></a>`}`;
}

function renderStats() {
  const topics = new Set(state.items.flatMap((item) => normalizeTopics(item.topics)));
  const readPercentage = state.items.length ? Math.round((state.items.filter((item) => item.status === "read").length / state.items.length) * 100) : 0;
  $("#stat-total").textContent = state.items.length;
  $("#stat-topics").textContent = topics.size;
  $("#stat-read").textContent = `${readPercentage}%`;
  $("#all-count").textContent = state.items.length;
  $("#next-count").textContent = state.items.filter((item) => item.status === "read-next").length;
  $("#inbox-count").textContent = state.items.filter((item) => item.status === "inbox").length;
  $("#reference-count").textContent = state.items.filter((item) => item.status === "reference").length;
}

function renderTagOptions() {
  const currentTag = state.tag;
  const topics = [...new Set(state.items.flatMap((item) => normalizeTopics(item.topics)))].sort((a, b) => a.localeCompare(b));
  elements.tag.innerHTML = `<option value="">All topics</option>${topics.map((topic) => `<option value="${escapeAttribute(topic)}">${escapeHtml(titleCase(topic))}</option>`).join("")}`;
  elements.tag.value = topics.includes(currentTag) ? currentTag : "";
  state.tag = elements.tag.value;
}

function renderLibrary() {
  const items = visibleItems();
  const labels = { all: "All saved", "read-next": "Read next", inbox: "Inbox", reference: "Reference" };
  elements.title.textContent = labels[state.view];
  $("#visible-count").textContent = items.length;
  elements.grid.classList.toggle("is-compact", state.layout === "compact");
  elements.grid.innerHTML = "";
  elements.empty.hidden = Boolean(items.length);
  items.forEach((item, index) => elements.grid.append(createCard(item, index)));
  renderQueue();
  renderStats();
}

function createCard(item, index) {
  const fragment = $("#item-template").content.cloneNode(true);
  const card = fragment.querySelector(".signal-card");
  card.style.animationDelay = `${Math.min(index * 35, 220)}ms`;
  const origins = normalizeOrigins(item.origin);
  const topics = normalizeTopics(item.topics);
  fragment.querySelector(".origin-pills").innerHTML = origins.map((origin) => `<span class="origin-pill ${escapeAttribute(origin)}">${escapeHtml(origin)}</span>`).join("");
  fragment.querySelector(".card-meta").textContent = `${item.author || "Saved find"} · ${formatDate(itemDate(item))}`;
  fragment.querySelector("h3").textContent = item.title;
  fragment.querySelector(".card-note").textContent = item.note || "No note yet—open it when you have a quiet moment.";
  fragment.querySelector(".tag-list").innerHTML = topics.slice(0, 3).map((topic) => `<span class="tag">${escapeHtml(titleCase(topic))}</span>`).join("");
  const url = getItemUrl(item);
  fragment.querySelector(".card-actions").innerHTML = `${url ? `<a class="action-button" href="${safeUrl(url)}" target="_blank" rel="noreferrer">Open</a>` : ""}<button class="action-button" type="button" data-action="edit" data-id="${escapeAttribute(item.id)}">Organize</button><button class="action-button" type="button" data-action="toggle-read" data-id="${escapeAttribute(item.id)}">${item.status === "read" ? "Unread" : "Read"}</button>`;
  fragment.querySelector(".more-button").addEventListener("click", (event) => openCardMenu(item.id, event.currentTarget));
  return fragment;
}

function cycleStatus(id) {
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return;
  const states = ["inbox", "read-next", "reference", "read"];
  item.status = states[(states.indexOf(item.status) + 1) % states.length];
  persist();
  renderLibrary();
  showToast(`Moved to ${titleCase(item.status)}.`);
}

let closeCardMenuListener;

function closeCardMenu() {
  document.querySelector(".card-menu")?.remove();
  closeCardMenuListener?.();
  closeCardMenuListener = undefined;
}

function openCardMenu(id, anchor) {
  closeCardMenu();
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return;
  const menu = document.createElement("div");
  menu.className = "card-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Actions for saved signal");
  [["organize", "Organize signal", false], ["cycle", "Move to next shelf", false], ["delete", "Delete signal", true]].forEach(([action, label, dangerous]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    button.dataset.cardMenuAction = action;
    button.textContent = label;
    if (dangerous) button.classList.add("is-danger");
    menu.append(button);
  });
  document.body.append(menu);
  const rect = anchor.getBoundingClientRect();
  const menuWidth = menu.offsetWidth;
  menu.style.left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)) + "px";
  menu.style.top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - menu.offsetHeight - 12)) + "px";
  menu.querySelector("button").focus();
  menu.addEventListener("click", (event) => {
    const action = event.target.closest("[data-card-menu-action]")?.dataset.cardMenuAction;
    if (!action) return;
    closeCardMenu();
    if (action === "organize") openCapture(id);
    if (action === "cycle") cycleStatus(id);
    if (action === "delete") deleteItem(id);
  });
  const onPointerDown = (event) => {
    if (menu.contains(event.target) || anchor.contains(event.target)) return;
    closeCardMenu();
  };
  document.addEventListener("pointerdown", onPointerDown);
  closeCardMenuListener = () => document.removeEventListener("pointerdown", onPointerDown);
}

function toggleRead(id) {
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return;
  item.status = item.status === "read" ? "inbox" : "read";
  persist();
  renderLibrary();
  showToast(item.status === "read" ? "Marked as read." : "Moved back to Inbox.");
}

function deleteItem(id) {
  const item = state.items.find((entry) => entry.id === id);
  if (!item || !window.confirm("Delete this saved signal from your library? This cannot be undone.")) return;
  deletedItemKeys.add(itemIdentity(item));
  persistDeletedItemKeys();
  state.items = state.items.filter((entry) => entry.id !== id);
  persist();
  renderTagOptions();
  renderLibrary();
  showToast("Deleted from your library.");
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2600);
}

function setAuthUi(user) {
  authState.user = user || null;
  if (!elements.authStatus) return;
  if (user) {
    elements.authStatus.textContent = `Signed in as ${user.email}`;
    elements.googleSignin.hidden = true;
    elements.googleSignin.replaceChildren();
    elements.authLogout.hidden = false;
    return;
  }
  elements.authStatus.textContent = "";
  elements.authLogout.hidden = true;
  elements.googleSignin.hidden = false;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", ...options });
  let payload = {};
  try { payload = await response.json(); } catch { /* non-JSON response */ }
  return { response, payload };
}

function waitForGoogleIdentity(timeout = 8000) {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      if (window.google?.accounts?.id) return resolve(window.google);
      if (Date.now() - started >= timeout) return reject(new Error("Google sign-in script did not load"));
      window.setTimeout(check, 100);
    };
    check();
  });
}

async function showGoogleSignIn(config) {
  if (!elements.googleSignin) return;
  elements.googleSignin.hidden = false;
  elements.googleSignin.replaceChildren();
  try {
    const google = await waitForGoogleIdentity();
    google.accounts.id.initialize({
      client_id: config.clientId,
      nonce: config.nonce,
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_button: true,
      callback: async ({ credential }) => {
        if (!credential) return showToast("Google did not return a sign-in credential.");
        elements.authStatus.textContent = "Signing in…";
        try {
          const { response, payload } = await fetchJson("/api/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential }),
          });
          if (!response.ok) throw new Error(payload.error || "Google sign-in failed");
          setAuthUi(payload.user);
          showToast("Signed in securely.");
        } catch (error) {
          elements.authStatus.textContent = "";
          showToast(error.message);
          await initAuth();
        }
      },
    });
    google.accounts.id.renderButton(elements.googleSignin, { type: "standard", theme: "outline", size: "medium", text: "signin_with", shape: "pill", width: 210 });
  } catch (error) {
    elements.googleSignin.hidden = true;
    elements.authStatus.textContent = "Google sign-in could not load.";
    showToast(error.message);
  }
}

async function initAuth() {
  if (!elements.authStatus || authState.loading) return;
  authState.loading = true;
  try {
    const session = await fetchJson("/api/auth/session");
    if (session.response.ok && session.payload.authenticated) {
      setAuthUi(session.payload.user);
      return;
    }
    setAuthUi(null);
    const config = await fetchJson("/api/auth/config");
    if (!config.response.ok || !config.payload.clientId || !config.payload.nonce) {
      elements.authStatus.textContent = "Google sign-in is not configured yet.";
      elements.googleSignin.hidden = true;
      return;
    }
    authState.config = config.payload;
    await showGoogleSignIn(config.payload);
  } catch {
    elements.authStatus.textContent = "Sign-in is unavailable right now.";
    elements.googleSignin.hidden = true;
  } finally {
    authState.loading = false;
  }
}

async function signOut() {
  try {
    const { response, payload } = await fetchJson("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error(payload.error || "Could not sign out");
    setAuthUi(null);
    showToast("Signed out.");
    const config = await fetchJson("/api/auth/config");
    if (config.response.ok) {
      authState.config = config.payload;
      await showGoogleSignIn(config.payload);
    }
  } catch (error) {
    showToast(error.message);
  }
}

function openClassificationDialog() {
  if (!state.items.length) return showToast("Your library is empty.");
  elements.classifyCount.textContent = `${state.items.length} saved signal${state.items.length === 1 ? "" : "s"} will be classified locally.`;
  if (!elements.classifyDialog.open) elements.classifyDialog.showModal();
}

function selectedClassificationConfig() {
  const mode = document.querySelector('input[name="classification-mode"]:checked')?.value || "topics";
  if (mode !== "custom") return CLASSIFICATION_MODES[mode];
  const labels = elements.customLabels.value.split(",").map((label) => label.trim()).filter(Boolean);
  if (labels.length < 2) throw new Error("Add at least two comma-separated labels.");
  if (labels.length > 20) throw new Error("Use 20 labels or fewer for a useful local classification.");
  return { label: "custom labels", labels, multiLabel: true, prefix: "" };
}

function classificationText(item) {
  return [item.title, item.note, item.author].filter(Boolean).join(". ").slice(0, 1200);
}

function applyLocalClassification(item, result, config) {
  if (!result || !Array.isArray(result.labels) || !Array.isArray(result.scores)) return;
  const accepted = result.labels.filter((label, index) => config.multiLabel ? result.scores[index] >= 0.55 : index === 0);
  if (!accepted.length) return;
  if (config.shelf) {
    const status = accepted[0].replace(" ", "-");
    item.status = status === "read-next" ? "read-next" : status;
  } else {
    const labels = accepted.map((label) => `${config.prefix || ""}${label}`);
    item.topics = normalizeTopics([...normalizeTopics(item.topics), ...labels]);
  }
  item.localClassification = { type: config.label, labels: accepted, updatedAt: new Date().toISOString() };
}

async function getLocalClassifier() {
  if (!localClassifierPromise) {
    localClassifierPromise = import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1")
      .then(({ pipeline }) => pipeline("zero-shot-classification", "Xenova/mobilebert-uncased-mnli", {
        progress_callback: (progress) => {
          if (progress?.status === "progress" && Number.isFinite(progress.progress)) {
            elements.classify.textContent = `Downloading model ${Math.round(progress.progress)}%`;
          }
        },
      }))
      .catch((error) => {
        localClassifierPromise = null;
        throw error;
      });
  }
  return localClassifierPromise;
}

async function classifyLibrary(config) {
  const originalLabel = elements.classify.textContent;
  elements.classify.disabled = true;
  let processed = 0;
  try {
    elements.classify.textContent = "Loading local model…";
    const classifier = await getLocalClassifier();
    for (let start = 0; start < state.items.length; start += 8) {
      const batch = state.items.slice(start, start + 8);
      const output = await classifier(batch.map(classificationText), config.labels, { multi_label: config.multiLabel });
      const results = Array.isArray(output) ? output : [output];
      batch.forEach((item, index) => applyLocalClassification(item, results[index], config));
      processed += batch.length;
      elements.classify.textContent = `Classifying ${processed}/${state.items.length}`;
    }
    persist();
    renderTagOptions();
    renderLibrary();
    showToast(`Classified ${processed} signals by ${config.label}, locally in this browser.`);
  } catch (error) {
    showToast(`Could not run the local model: ${error.message}`);
  } finally {
    elements.classify.disabled = false;
    elements.classify.textContent = originalLabel;
  }
}

function openCapture(itemId = null) {
  editingId = itemId;
  const item = itemId ? state.items.find((entry) => entry.id === itemId) : null;
  elements.form.reset();
  $("#capture-kicker").textContent = item ? "ORGANIZE SIGNAL" : "NEW SIGNAL";
  $("#capture-title").textContent = item ? "Give this a useful home." : "Save this for later.";
  $("#capture-submit").innerHTML = item ? `Save organization <span aria-hidden="true">→</span>` : `Save to library <span aria-hidden="true">→</span>`;
  if (item) {
    elements.form.elements.title.value = item.title;
    elements.form.elements.author.value = item.author || "";
    elements.form.elements.origin.value = normalizeOrigins(item.origin).join(",");
    elements.form.elements.status.value = item.status || "inbox";
    elements.form.elements.source_post_url.value = item.source_post_url || "";
    elements.form.elements.outbound_url.value = item.outbound_url || "";
    elements.form.elements.topics.value = normalizeTopics(item.topics).join(", ");
    elements.form.elements.note.value = item.note || "";
  }
  if (!elements.dialog.open) elements.dialog.showModal();
  elements.form.elements.title.focus();
}

function closeCapture() {
  if (elements.dialog.open) elements.dialog.close();
  editingId = null;
}

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : `signal-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeItem(rawItem) {
  const sourcePostUrl = String(rawItem.source_post_url || rawItem.post_url || rawItem.url || "").trim();
  const postedAt = dateOnly(rawItem.postedAt || rawItem.posted_at || rawItem.tweet_created_at || rawItem.created_at || rawItem.published_at) || tweetPostedAtFromUrl(sourcePostUrl);
  return {
    id: rawItem.id || makeId(),
    title: String(rawItem.title || "Untitled saved find").trim(),
    author: String(rawItem.author || rawItem.username || "Saved find").trim(),
    origin: normalizeOrigins(rawItem.origin || rawItem.source),
    status: ["inbox", "read-next", "reference", "read"].includes(rawItem.status) ? rawItem.status : "inbox",
    topics: normalizeTopics(rawItem.topics || rawItem.tags),
    note: String(rawItem.note || "").trim(),
    source_post_url: sourcePostUrl,
    outbound_url: String(rawItem.outbound_url || rawItem.article_url || "").trim(),
    postedAt,
    capturedAt: String(rawItem.capturedAt || rawItem.captured_at || new Date().toISOString().slice(0, 10)).slice(0, 10),
  };
}

function addItem(rawItem, { mergeDuplicate = true } = {}) {
  const item = normalizeItem(rawItem);
  const candidateUrl = item.source_post_url || item.outbound_url;
  const existing = candidateUrl && state.items.find((entry) => candidateUrl === entry.source_post_url || candidateUrl === entry.outbound_url);
  if (existing && mergeDuplicate) {
    existing.origin = [...new Set([...normalizeOrigins(existing.origin), ...item.origin])];
    existing.topics = [...new Set([...normalizeTopics(existing.topics), ...item.topics])];
    existing.note ||= item.note;
    existing.outbound_url ||= item.outbound_url;
    existing.postedAt ||= item.postedAt;
    return { added: false, item: existing };
  }
  state.items.unshift(item);
  return { added: true, item };
}

function submitCapture(event) {
  event.preventDefault();
  const data = new FormData(elements.form);
  const isEditing = Boolean(editingId);
  const rawItem = {
    title: data.get("title"), author: data.get("author"), origin: data.get("origin"), status: data.get("status"), source_post_url: data.get("source_post_url"), outbound_url: data.get("outbound_url"), topics: data.get("topics"), note: data.get("note"),
  };
  let result;
  if (editingId) {
    const original = state.items.find((entry) => entry.id === editingId);
    if (!original) return closeCapture();
    state.items = state.items.filter((entry) => entry.id !== editingId);
    result = addItem({ ...rawItem, id: original.id, capturedAt: original.capturedAt });
  } else {
    result = addItem(rawItem);
  }
  persist();
  renderTagOptions();
  renderLibrary();
  elements.form.reset();
  closeCapture();
  showToast(result.added ? (isEditing ? "Organization saved." : "Saved to your library.") : "That find already exists—its sources were merged.");
}

function parseCsv(text) {
  const rows = []; let row = []; let field = ""; let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]; const next = text[index + 1];
    if (char === '"' && quoted && next === '"') { field += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(field.trim()); field = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(field.trim()); if (row.some(Boolean)) rows.push(row); row = []; field = "";
    } else field += char;
  }
  row.push(field.trim()); if (row.some(Boolean)) rows.push(row);
  const [headers = [], ...body] = rows;
  return body.map((values) => Object.fromEntries(headers.map((header, index) => [header.trim().toLowerCase().replace(/\s+/g, "_"), values[index] || ""])));
}

function importItems(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = file.name.toLowerCase().endsWith(".csv") ? parseCsv(reader.result) : JSON.parse(reader.result);
      const records = Array.isArray(parsed) ? parsed : parsed.items || [];
      if (!Array.isArray(records)) throw new Error("This file does not contain a list of saved items.");
      const replaceLibrary = !Array.isArray(parsed) && parsed.replace === true;
      if (replaceLibrary) {
        if (!window.confirm(`Replace your current ${state.items.length} signals with ${records.length} cleaned signals? A backup will be kept in this browser.`)) return;
        localStorage.setItem(REPLACE_BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), items: state.items, deletedKeys: [...deletedItemKeys] }));
        const incomingKeys = new Set(records.map(itemIdentity));
        state.items.filter((item) => !incomingKeys.has(itemIdentity(item))).forEach((item) => deletedItemKeys.add(itemIdentity(item)));
        state.items = [];
        records.forEach((record) => addItem(record));
        persistDeletedItemKeys();
        persist();
        renderTagOptions();
        renderLibrary();
        renderReplaceBackupAction();
        showToast(`Replaced your library with ${state.items.length} cleaned signals.`);
        return;
      }
      let added = 0; let merged = 0;
      records.forEach((record) => {
        const fallbackOrigin = file.name.toLowerCase().includes("like") ? "liked" : file.name.toLowerCase().includes("bookmark") ? "bookmarked" : "captured";
        const result = addItem({ ...record, origin: record.origin || record.source || fallbackOrigin });
        result.added ? added += 1 : merged += 1;
      });
      persist(); renderTagOptions(); renderLibrary();
      showToast(`Imported ${added} item${added === 1 ? "" : "s"}${merged ? ` · merged ${merged} duplicate${merged === 1 ? "" : "s"}` : ""}.`);
    } catch (error) {
      showToast(`Could not import this file: ${error.message}`);
    }
  };
  reader.readAsText(file);
}

function exportLibrary() {
  const data = JSON.stringify({ exportedAt: new Date().toISOString(), items: state.items }, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `signalshelf-export-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  showToast("Library exported as JSON.");
}

function restoreReplaceBackup() {
  let backup;
  try {
    backup = JSON.parse(localStorage.getItem(REPLACE_BACKUP_KEY) || "null");
  } catch {
    backup = null;
  }
  if (!backup?.items || !window.confirm(`Restore the ${backup.items.length} signals from before the last replacement?`)) return;
  state.items = backup.items;
  deletedItemKeys.clear();
  (backup.deletedKeys || []).forEach((key) => deletedItemKeys.add(key));
  localStorage.removeItem(REPLACE_BACKUP_KEY);
  persistDeletedItemKeys();
  persist();
  renderTagOptions();
  renderLibrary();
  renderReplaceBackupAction();
  showToast("Previous library restored.");
}

function renderReplaceBackupAction() {
  const button = $("#restore-backup-button");
  if (button) button.hidden = !localStorage.getItem(REPLACE_BACKUP_KEY);
}

function importQueuedExtensionCaptures(message) {
  if (!Array.isArray(message.items)) return;
  let added = 0;
  let merged = 0;
  message.items
    .filter((rawItem) => !deletedItemKeys.has(itemIdentity(rawItem)))
    .forEach((rawItem) => {
      const result = addItem({ ...rawItem, status: rawItem.status || "inbox" });
      result.added ? added += 1 : merged += 1;
    });
  if (added || merged) {
    persist();
    renderTagOptions();
    renderLibrary();
  }
  window.postMessage({ type: "signalshelf-extension-ack", token: message.token }, window.location.origin);
  if (added || merged) {
    window.setTimeout(() => showToast(added ? "Saved " + added + " X post" + (added === 1 ? "" : "s") + " from your extension." : "Merged queued X posts already in your library."), 180);
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin || event.data?.type !== "signalshelf-extension-pending") return;
  importQueuedExtensionCaptures(event.data);
});

function consumeExtensionCapture() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("capture") !== "1") return;
  const title = params.get("title");
  if (!title) return;
  const result = addItem({
    title, author: params.get("author") || "X post", origin: params.get("origin") || "captured", status: "inbox", source_post_url: params.get("post") || "", outbound_url: params.get("outbound") || "", note: params.get("note") || "", topics: params.get("topics") || "",
  });
  persist();
  window.history.replaceState({}, "", window.location.pathname);
  window.setTimeout(() => showToast(result.added ? "Saved from X to Inbox. Categorize it whenever you’re ready." : "That X post was already in your library."), 180);
}

$("#open-capture").addEventListener("click", openCapture);
$("#open-capture-primary").addEventListener("click", openCapture);
$("#open-capture-banner").addEventListener("click", openCapture);
$("#empty-capture").addEventListener("click", openCapture);
$("#close-capture").addEventListener("click", closeCapture);
elements.form.addEventListener("submit", submitCapture);
$$('.shelf-link').forEach((button) => button.addEventListener("click", () => {
  state.view = button.dataset.view;
  $$('.shelf-link').forEach((link) => link.classList.toggle("is-active", link === button));
  renderLibrary();
}));
$$('.source-option input').forEach((input) => input.addEventListener("change", () => {
  input.checked ? state.selectedOrigins.add(input.value) : state.selectedOrigins.delete(input.value);
  renderLibrary();
}));
elements.search.addEventListener("input", () => { state.search = elements.search.value; renderLibrary(); });
elements.tag.addEventListener("change", () => { state.tag = elements.tag.value; renderLibrary(); });
elements.sort.addEventListener("change", () => { state.sort = elements.sort.value; renderLibrary(); });
$$('.view-switcher button').forEach((button) => button.addEventListener("click", () => {
  state.layout = button.dataset.layout;
  $$('.view-switcher button').forEach((control) => control.classList.toggle("is-active", control === button));
  renderLibrary();
}));
elements.grid.addEventListener("click", (event) => {
  const toggle = event.target.closest("[data-action='toggle-read']");
  if (toggle) toggleRead(toggle.dataset.id);
  const edit = event.target.closest("[data-action='edit']");
  if (edit) openCapture(edit.dataset.id);
  const remove = event.target.closest("[data-action=delete]");
  if (remove) deleteItem(remove.dataset.id);
});
elements.queue.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action='mark-queue-read']");
  if (!action) return;
  event.preventDefault();
  const next = state.items.find((item) => item.status === "read-next");
  if (next) toggleRead(next.id);
});
$("#import-button").addEventListener("click", () => $("#import-file").click());
$("#rail-import").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", (event) => { if (event.target.files[0]) importItems(event.target.files[0]); event.target.value = ""; });
$("#export-button").addEventListener("click", exportLibrary);
$("#restore-backup-button")?.addEventListener("click", restoreReplaceBackup);
elements.authLogout?.addEventListener("click", signOut);
elements.classify?.addEventListener("click", openClassificationDialog);
$$('[data-close-classify]').forEach((button) => button.addEventListener("click", () => elements.classifyDialog.close()));
elements.classifyForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const config = selectedClassificationConfig();
    elements.classifyDialog.close();
    classifyLibrary(config);
  } catch (error) {
    showToast(error.message);
  }
});
$$('input[name="classification-mode"]').forEach((input) => input.addEventListener("change", () => {
  elements.customLabelsField.hidden = document.querySelector('input[name="classification-mode"]:checked')?.value !== "custom";
}));
document.addEventListener("keydown", (event) => {
  const editable = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (event.key === "/" && !editable) { event.preventDefault(); elements.search.focus(); }
  if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !editable) { event.preventDefault(); openCapture(); }
  if (event.key === "Escape") { closeCapture(); closeCardMenu(); }
});

consumeExtensionCapture();
renderTagOptions();
renderLibrary();
renderReplaceBackupAction();
initAuth();
