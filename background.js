const MEDIA_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|mp4|m4v|webm|mov|avi|mkv|ogv|ts|m3u8|mpd|3gp|3gpp|amr|aiff|mid|midi)(?:$|[?#])/i;
const VIDEO_EXT = /\.(mp4|m4v|webm|mov|avi|mkv|ogv|ts|m3u8|mpd|3gp|3gpp)(?:$|[?#])/i;

function parseDispositionFilename(cd) {
  if (!cd) return null;
  const star = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(cd);
  if (star) {
    try { return decodeURIComponent(star[2].trim().replace(/^"|"$/g, "")); } catch {}
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd);
  if (plain) return plain[1].trim().replace(/^"|"$/g, "");
  return null;
}

function classify(details, contentType, contentDisposition) {
  const ct = (contentType || "").toLowerCase().split(";")[0].trim();
  if (ct.startsWith("audio/")) return "audio";
  if (ct.startsWith("video/")) return "video";

  const hints = [];
  const dispName = parseDispositionFilename(contentDisposition);
  if (dispName) hints.push(dispName);
  try { hints.push(new URL(details.url).pathname); } catch {}
  for (const h of hints) {
    if (VIDEO_EXT.test(h)) return "video";
    if (MEDIA_EXT.test(h)) return "audio";
  }

  if (ct === "application/ogg" || ct === "application/x-ogg") return "audio";
  if (ct === "application/mp4") return "video";
  if (ct === "application/vnd.apple.mpegurl" || ct === "application/x-mpegurl" || ct === "audio/mpegurl" || ct === "audio/x-mpegurl") return "audio";
  if (ct === "application/dash+xml") return "video";

  if (details.type === "media") return "audio";

  return null;
}

function sizeFromHeaders(contentLength, contentRange) {
  if (Number.isFinite(contentLength) && contentLength > 0) return contentLength;
  if (contentRange) {
    const m = /\/(\d+)\s*$/.exec(contentRange);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

const memory = new Map();
let restored = false;
let restorePromise = null;

function restoreOnce() {
  if (restored) return Promise.resolve();
  if (restorePromise) return restorePromise;
  restorePromise = (async () => {
    try {
      const all = await chrome.storage.session.get(null);
      for (const [key, value] of Object.entries(all || {})) {
        if (!key.startsWith("tab_")) continue;
        const tabId = parseInt(key.slice(4), 10);
        if (!Number.isFinite(tabId)) continue;
        const inner = new Map();
        for (const [url, entry] of Object.entries(value || {})) inner.set(url, entry);
        memory.set(tabId, inner);
      }
    } catch (e) { console.error("[robador] restore failed", e); }
    restored = true;
  })();
  return restorePromise;
}

let writeQueue = Promise.resolve();
function persistTab(tabId) {
  writeQueue = writeQueue.then(async () => {
    const inner = memory.get(tabId);
    if (!inner || inner.size === 0) {
      await chrome.storage.session.remove(`tab_${tabId}`);
      return;
    }
    const obj = {};
    for (const [url, entry] of inner) obj[url] = entry;
    await chrome.storage.session.set({ [`tab_${tabId}`]: obj });
  }).catch((e) => console.error("[robador] persist failed", e));
  return writeQueue;
}

chrome.action.setBadgeBackgroundColor({ color: "#d62828" }).catch(() => {});

function updateBadge(tabId, count) {
  const text = count > 0 ? String(count) : "";
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
}

async function addEntries(tabId, entries) {
  if (tabId < 0 || !entries || !entries.length) return;
  await restoreOnce();
  let inner = memory.get(tabId);
  if (!inner) { inner = new Map(); memory.set(tabId, inner); }
  let changed = false;
  for (const entry of entries) {
    if (!entry || !entry.url) continue;
    const prev = inner.get(entry.url);
    const merged = { ...(prev || {}), ...entry };
    if (prev && prev.source === "dom" && entry.source === "network") merged.source = "both";
    if (prev && prev.source === "network" && entry.source === "dom") merged.source = "both";
    inner.set(entry.url, merged);
    if (!prev) { changed = true; continue; }
    for (const k of Object.keys(merged)) {
      if (merged[k] !== prev[k]) { changed = true; break; }
    }
  }
  if (changed) {
    persistTab(tabId);
    updateBadge(tabId, inner.size);
  }
}

async function clearTab(tabId) {
  await restoreOnce();
  memory.delete(tabId);
  persistTab(tabId);
  updateBadge(tabId, 0);
}

async function tabsForOrigin(origin) {
  if (!origin || origin === "null") return [];
  try {
    const tabs = await chrome.tabs.query({});
    const out = [];
    for (const t of tabs) {
      if (t.id == null || t.id < 0 || !t.url) continue;
      try { if (new URL(t.url).origin === origin) out.push(t.id); } catch {}
    }
    return out;
  } catch { return []; }
}

// onResponseStarted (not onHeadersReceived) so we also fire for HTTP-cache hits,
// where no headers actually arrive over the wire. We accept tabId === -1 too
// because a page's Service Worker that re-issues fetches via respondWith()
// surfaces those requests with no tab — we attribute them by initiator origin.
chrome.webRequest.onResponseStarted.addListener(
  (details) => {
    if (details.statusCode >= 400) return;
    let contentType = "", contentDisposition = "", contentRange = "";
    let contentLength = null;
    for (const h of details.responseHeaders || []) {
      const n = h.name.toLowerCase();
      if (n === "content-type") contentType = h.value || "";
      else if (n === "content-length" && h.value) contentLength = parseInt(h.value, 10);
      else if (n === "content-disposition") contentDisposition = h.value || "";
      else if (n === "content-range" && h.value) contentRange = h.value;
    }
    const kind = classify(details, contentType, contentDisposition);
    if (!kind) return;
    const entry = {
      url: details.url,
      kind,
      contentType,
      contentDisposition: contentDisposition || null,
      size: sizeFromHeaders(contentLength, contentRange),
      source: "network",
      requestType: details.type,
      statusCode: details.statusCode,
    };
    if (details.tabId >= 0) {
      addEntries(details.tabId, [entry]);
      return;
    }
    tabsForOrigin(details.initiator).then((tabIds) => {
      for (const tid of tabIds) addEntries(tid, [entry]);
    });
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId >= 0) clearTab(details.tabId);
  },
  { urls: ["<all_urls>"], types: ["main_frame"] }
);

chrome.tabs.onRemoved.addListener((tabId) => { clearTab(tabId); });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    await restoreOnce();
    if (msg?.type === "getMedia" && typeof msg.tabId === "number") {
      const inner = memory.get(msg.tabId);
      sendResponse({ media: inner ? Array.from(inner.values()) : [] });
      return;
    }
    if (msg?.type === "addFromDom" && typeof msg.tabId === "number") {
      await addEntries(msg.tabId, msg.entries || []);
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === "clear" && typeof msg.tabId === "number") {
      await clearTab(msg.tabId);
      sendResponse({ ok: true });
      return;
    }
    sendResponse({});
  })();
  return true;
});
