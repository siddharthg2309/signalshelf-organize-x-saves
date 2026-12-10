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
const SARVAM_API_URL = "https://api.sarvam.ai/v2/systemone";
const SARVAM_SESSION_KEY = "signalshelf-sarvam-key-session-v1";
const SARVAM_SAVED_KEY = "signalshelf-sarvam-key-v1";
const CS_TOPICS = [
  { id: "ai-ml", label: "artificial intelligence", description: "Artificial intelligence, machine learning, data science, or generative AI." },
  { id: "algorithms-theory", label: "algorithms & theory", description: "Algorithms, data structures, complexity, programming contests, or computer science theory." },
  { id: "data-databases", label: "data & databases", description: "Databases, data engineering, analytics infrastructure, or data management." },
  { id: "developer-tools", label: "developer tools", description: "Developer tools, editors, build systems, testing tools, or coding assistants." },
  { id: "security", label: "security & privacy", description: "Cybersecurity, application security, cryptography, or computing privacy." },
  { id: "programming-languages", label: "programming languages", description: "Programming languages, compilers, runtimes, or language design." },
  { id: "software-engineering", label: "software engineering", description: "Software architecture, code quality, testing practice, or engineering workflows." },
  { id: "systems-infrastructure", label: "systems & infrastructure", description: "Operating systems, cloud, infrastructure, DevOps, or performance engineering." },
  { id: "networks-distributed", label: "networks & distributed systems", description: "Computer networks, protocols, distributed systems, or reliability." },
  { id: "web-mobile", label: "web & mobile", description: "Web development, browsers, frontend engineering, or mobile software." },
  { id: "graphics-vision", label: "graphics & computer vision", description: "Computer graphics, visual computing, image processing, or computer vision." },
  { id: "hardware-architecture", label: "hardware & architecture", description: "Computer architecture, chips, embedded systems, or hardware design." },
  { id: "hci-product", label: "HCI & technical product", description: "Human-computer interaction, accessibility, UX research, or product design for software." },
  { id: "cs-careers", label: "CS careers & industry", description: "Careers, hiring, or industry news specifically about computing and software work." },
  { id: "other-computing", label: "other computing", description: "A meaningful computing or computer science topic not covered by the other labels." },
];
const CLASSIFICATION_BATCH_SIZE = 8;
const CS_RELEVANT_THRESHOLD = 0.9;
const CS_IRRELEVANT_THRESHOLD = 0.1;
const TOPIC_THRESHOLD = 0.7;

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
  classify: $("#classify-button"),
  classifyDialog: $("#classify-dialog"),
  classifyForm: $("#classify-form"),
  classifyCount: $("#classify-count"),
  apiKey: $("#sarvam-api-key"),
  rememberApiKey: $("#remember-sarvam-key"),
  forgetApiKey: $("#forget-sarvam-key"),
  restoreClassification: $("#restore-classification-button"),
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
      const classificationStatus = item.aiClassification?.status;
      const matchesView = state.view === "all"
        ? !["needs-review", "out-of-scope"].includes(classificationStatus)
        : state.view === "needs-review"
          ? classificationStatus === "needs-review"
          : state.view === "out-of-scope"
            ? classificationStatus === "out-of-scope"
            : item.status === state.view && !["needs-review", "out-of-scope"].includes(classificationStatus);
      const matchesOrigin = normalizeOrigins(item.origin).some((origin) => state.selectedOrigins.has(origin));
      const matchesTag = ["needs-review", "out-of-scope"].includes(state.view) || !state.tag || normalizeTopics(item.topics).includes(state.tag);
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
  const next = state.items.find((item) => item.status === "read-next" && !["needs-review", "out-of-scope"].includes(item.aiClassification?.status)) || state.items.find((item) => !["needs-review", "out-of-scope"].includes(item.aiClassification?.status));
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
  $("#all-count").textContent = state.items.filter((item) => !["needs-review", "out-of-scope"].includes(item.aiClassification?.status)).length;
  $("#next-count").textContent = state.items.filter((item) => item.status === "read-next" && !["needs-review", "out-of-scope"].includes(item.aiClassification?.status)).length;
  $("#inbox-count").textContent = state.items.filter((item) => item.status === "inbox" && !["needs-review", "out-of-scope"].includes(item.aiClassification?.status)).length;
  $("#reference-count").textContent = state.items.filter((item) => item.status === "reference" && !["needs-review", "out-of-scope"].includes(item.aiClassification?.status)).length;
  $("#review-count").textContent = state.items.filter((item) => item.aiClassification?.status === "needs-review").length;
  $("#out-of-scope-count").textContent = state.items.filter((item) => item.aiClassification?.status === "out-of-scope").length;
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
  const labels = { all: "CS library", "read-next": "Read next", inbox: "Inbox", reference: "Reference", "needs-review": "Needs review", "out-of-scope": "Out of scope" };
  elements.title.textContent = labels[state.view] || "CS library";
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
  const restoreButton = item.aiClassification?.status === "out-of-scope" ? `<button class="action-button" type="button" data-action="restore-scope" data-id="${escapeAttribute(item.id)}">Restore to library</button>` : "";
  fragment.querySelector(".card-actions").innerHTML = `${url ? `<a class="action-button" href="${safeUrl(url)}" target="_blank" rel="noreferrer">Open</a>` : ""}<button class="action-button" type="button" data-action="edit" data-id="${escapeAttribute(item.id)}">Organize</button><button class="action-button" type="button" data-action="toggle-read" data-id="${escapeAttribute(item.id)}">${item.status === "read" ? "Unread" : "Read"}</button>${restoreButton}`;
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

function openClassificationDialog() {
  if (!state.items.length) return showToast("Your library is empty.");
  elements.classifyCount.textContent = `${state.items.length} saved signal${state.items.length === 1 ? "" : "s"} will be sent to Sarvam for classification.`;
  elements.restoreClassification.hidden = !state.items.some((item) => item.aiClassification);
  if (!elements.classifyDialog.open) elements.classifyDialog.showModal();
}

function loadSarvamApiKey() {
  return localStorage.getItem(SARVAM_SAVED_KEY) || sessionStorage.getItem(SARVAM_SESSION_KEY) || "";
}

function saveSarvamApiKey(value) {
  const apiKey = value.trim();
  if (!apiKey) throw new Error("Enter your Sarvam API key first.");
  sessionStorage.setItem(SARVAM_SESSION_KEY, apiKey);
  if (elements.rememberApiKey.checked) localStorage.setItem(SARVAM_SAVED_KEY, apiKey);
  else localStorage.removeItem(SARVAM_SAVED_KEY);
  return apiKey;
}

async function classifySarvamBatch(items, apiKey) {
  const stateItems = items.map((item, index) => ({
    index,
    title: String(item.title || "").slice(0, 800),
    author: String(item.author || "").slice(0, 120),
    note: String(item.note || "").slice(0, 500),
  }));
  const questions = {};
  items.forEach((_item, index) => {
    const prefix = `item_${index}`;
    questions[`${prefix}_cs_related`] = {
      type: "noul",
      instructions: `Is item ${index} primarily about computer science, computing, software, or technology? Do not count generic lifestyle, politics, entertainment, or career advice as CS-related.`,
      criteria: {
        true: "The post is meaningfully about computer science, software, computing, or a technical field.",
        false: "The post is not meaningfully about computer science, software, computing, or a technical field.",
      },
    };
    CS_TOPICS.forEach((topic) => {
      questions[`${prefix}_topic_${topic.id}`] = {
        type: "noul",
        instructions: `Is item ${index} substantially about this topic: ${topic.label}?`,
        criteria: {
          true: topic.description,
          false: `The post is not substantially about ${topic.label}.`,
        },
      };
    });
  });

  const response = await fetch(SARVAM_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
    body: JSON.stringify({ model: "sarvam-prism", state: { items: stateItems }, questions }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.message || payload.error?.message || payload.error || `HTTP ${response.status}`;
    throw new Error(`Sarvam request failed: ${detail}`);
  }
  if (!payload.answers || typeof payload.answers !== "object") throw new Error("Sarvam returned an invalid classification response.");
  return { answers: payload.answers, inputTokens: Number(payload.usage?.input_tokens) || 0 };
}

function answerProbability(answer) {
  const probability = Number(answer?.noul);
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new Error("Sarvam returned a missing or invalid probability.");
  }
  return probability;
}

function classifyItemResult(item, answers, index) {
  const prefix = `item_${index}`;
  const csProbability = answerProbability(answers[`${prefix}_cs_related`]);
  const topicProbabilities = Object.fromEntries(CS_TOPICS.map((topic) => [
    topic.label,
    answerProbability(answers[`${prefix}_topic_${topic.id}`]),
  ]));
  let status = "needs-review";
  let topics = normalizeTopics(item.topics);
  if (csProbability <= CS_IRRELEVANT_THRESHOLD) {
    status = "out-of-scope";
    topics = [];
  } else if (csProbability >= CS_RELEVANT_THRESHOLD) {
    const acceptedTopics = Object.entries(topicProbabilities)
      .filter(([, probability]) => probability >= TOPIC_THRESHOLD)
      .map(([topic]) => topic);
    if (acceptedTopics.length) {
      status = "in-scope";
      topics = acceptedTopics;
    }
  }
  const previousTopics = item.aiClassification?.previousTopics || normalizeTopics(item.topics);
  const classified = {
    ...item,
    topics,
    aiClassification: {
      provider: "Sarvam",
      model: "sarvam-prism",
      status,
      csRelatedProbability: csProbability,
      topicProbabilities,
      previousTopics,
      updatedAt: new Date().toISOString(),
    },
  };
  delete classified.localClassification;
  return classified;
}

async function classifyLibrary() {
  const originalLabel = elements.classify.textContent;
  elements.classify.disabled = true;
  const startButton = $("#start-classification");
  startButton.disabled = true;
  let processed = 0;
  let inputTokens = 0;
  try {
    const apiKey = saveSarvamApiKey(elements.apiKey.value);
    const reclassified = [];
    for (let start = 0; start < state.items.length; start += CLASSIFICATION_BATCH_SIZE) {
      if (start > 0) await new Promise((resolve) => window.setTimeout(resolve, 1050));
      const batch = state.items.slice(start, start + CLASSIFICATION_BATCH_SIZE);
      const result = await classifySarvamBatch(batch, apiKey);
      inputTokens += result.inputTokens;
      const answers = result.answers;
      const results = batch.map((_item, index) => classifyItemResult(batch[index], answers, index));
      reclassified.push(...results);
      processed += batch.length;
      elements.classify.textContent = `Classifying ${processed}/${state.items.length}`;
      elements.classifyCount.textContent = `Classifying ${processed} of ${state.items.length} saved signals…`;
    }
    state.items = reclassified;
    persist();
    renderTagOptions();
    renderLibrary();
    const needsReview = state.items.filter((item) => item.aiClassification?.status === "needs-review").length;
    const outOfScope = state.items.filter((item) => item.aiClassification?.status === "out-of-scope").length;
    const estimatedCost = (inputTokens * 4 / 1_000_000).toFixed(4);
    showToast(`Reorganized ${processed} signals. ${outOfScope} out of scope; ${needsReview} need review. Estimated Sarvam cost ₹${estimatedCost}.`);
    elements.classifyDialog.close();
  } catch (error) {
    showToast(`Could not reorganize the library: ${error.message}`);
  } finally {
    elements.classify.disabled = false;
    elements.classify.textContent = originalLabel;
    startButton.disabled = false;
    elements.classifyCount.textContent = `${state.items.length} saved signal${state.items.length === 1 ? "" : "s"} will be sent to Sarvam for classification.`;
  }
}

function restorePreviousClassification() {
  let restored = 0;
  state.items.forEach((item) => {
    if (!item.aiClassification) return;
    item.topics = normalizeTopics(item.aiClassification.previousTopics);
    delete item.aiClassification;
    restored += 1;
  });
  if (!restored) return showToast("There is no previous organization to restore.");
  persist();
  renderTagOptions();
  renderLibrary();
  elements.classifyDialog.close();
  showToast(`Restored the previous topics for ${restored} signals.`);
}

function restoreOutOfScopeItem(id) {
  const item = state.items.find((entry) => entry.id === id);
  if (!item || item.aiClassification?.status !== "out-of-scope") return;
  item.topics = normalizeTopics(item.aiClassification.previousTopics);
  delete item.aiClassification;
  persist();
  renderTagOptions();
  renderLibrary();
  showToast("Restored to the CS library.");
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
    ...(rawItem.aiClassification && typeof rawItem.aiClassification === "object" ? { aiClassification: rawItem.aiClassification } : {}),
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
  const restoreScope = event.target.closest("[data-action='restore-scope']");
  if (restoreScope) restoreOutOfScopeItem(restoreScope.dataset.id);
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
elements.classify?.addEventListener("click", openClassificationDialog);
$$('[data-close-classify]').forEach((button) => button.addEventListener("click", () => elements.classifyDialog.close()));
elements.classifyForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  classifyLibrary();
});
elements.forgetApiKey?.addEventListener("click", () => {
  localStorage.removeItem(SARVAM_SAVED_KEY);
  sessionStorage.removeItem(SARVAM_SESSION_KEY);
  elements.apiKey.value = "";
  elements.rememberApiKey.checked = false;
  showToast("Forgot the Sarvam API key.");
});
elements.restoreClassification?.addEventListener("click", restorePreviousClassification);
document.addEventListener("keydown", (event) => {
  const editable = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (event.key === "/" && !editable) { event.preventDefault(); elements.search.focus(); }
  if (event.key.toLowerCase() === "n" && !event.metaKey && !event.ctrlKey && !editable) { event.preventDefault(); openCapture(); }
  if (event.key === "Escape") { closeCapture(); closeCardMenu(); }
});

const rememberedSarvamKey = localStorage.getItem(SARVAM_SAVED_KEY) || "";
elements.apiKey.value = rememberedSarvamKey || sessionStorage.getItem(SARVAM_SESSION_KEY) || "";
elements.rememberApiKey.checked = Boolean(rememberedSarvamKey);
consumeExtensionCapture();
renderTagOptions();
renderLibrary();
renderReplaceBackupAction();
