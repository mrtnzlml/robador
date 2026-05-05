const listEl = document.getElementById("list");
const emptyEl = document.getElementById("empty");
const emptyTitleEl = document.getElementById("empty-title");
const emptyHintEl = document.getElementById("empty-hint");
const refreshBtn = document.getElementById("refresh");
const downloadAllBtn = document.getElementById("downloadAll");
const filterBtns = document.querySelectorAll("#filters .chip[data-filter]");
const counts = {
  all: document.getElementById("count-all"),
  audio: document.getElementById("count-audio"),
  video: document.getElementById("count-video"),
};

const ICONS = {
  audio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  video: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
};

let state = { items: [], filter: "all", tabId: null, restricted: false };

const RESTRICTED_PROTOCOL = /^(chrome|edge|brave|about|chrome-search|view-source|devtools):/i;
const RESTRICTED_HOST = /^https?:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com)/i;
function isRestrictedTab(url) {
  if (!url) return true;
  if (RESTRICTED_PROTOCOL.test(url)) return true;
  if (RESTRICTED_HOST.test(url)) return true;
  return false;
}

function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function filenameFromUrl(url) {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop() || "";
    const decoded = decodeURIComponent(last);
    return decoded || u.hostname || "download";
  } catch {
    return "download";
  }
}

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

const CT_TO_EXT = {
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/aac": "aac",
  "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav", "audio/flac": "flac",
  "audio/webm": "webm", "audio/opus": "opus", "audio/3gpp": "3gp", "audio/midi": "mid",
  "application/ogg": "ogg", "audio/mpegurl": "m3u8", "audio/x-mpegurl": "m3u8",
  "application/vnd.apple.mpegurl": "m3u8", "application/x-mpegurl": "m3u8",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
  "video/x-matroska": "mkv", "video/ogg": "ogv", "video/3gpp": "3gp",
  "video/x-msvideo": "avi", "application/mp4": "mp4", "application/dash+xml": "mpd",
};

function displayName(item) {
  const fromDisp = parseDispositionFilename(item.contentDisposition);
  if (fromDisp) return fromDisp;
  if (item.title) return item.title;
  return filenameFromUrl(item.url);
}

function downloadFilename(item) {
  const fromDisp = parseDispositionFilename(item.contentDisposition);
  let name = (fromDisp || filenameFromUrl(item.url)).trim();
  name = name.replace(/[\x00-\x1f\\/:*?"<>|]/g, "_").replace(/^[. ]+|[. ]+$/g, "");
  if (!name) name = "download";
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
    const ct = (item.contentType || "").toLowerCase().split(";")[0].trim();
    const ext = CT_TO_EXT[ct] || (item.kind === "video" ? "mp4" : "mp3");
    name = `${name}.${ext}`;
  }
  return name;
}

function prettyHost(url) {
  try { return new URL(url).hostname; } catch { return ""; }
}

function setEmptyMessage() {
  if (state.restricted) {
    emptyTitleEl.textContent = "This page can't be scanned.";
    emptyHintEl.textContent = "Browser system pages and the Chrome Web Store are off-limits to extensions.";
  } else {
    emptyTitleEl.textContent = "No audio or video detected yet.";
    emptyHintEl.innerHTML = "Some sites only load media once you press play. Start the media, then hit <b>Rescan</b>.";
  }
}

function render() {
  const all = state.items;
  counts.all.textContent = all.length;
  counts.audio.textContent = all.filter((x) => x.kind === "audio").length;
  counts.video.textContent = all.filter((x) => x.kind === "video").length;

  const visible = state.filter === "all" ? all : all.filter((x) => x.kind === state.filter);
  downloadAllBtn.disabled = visible.length === 0;
  refreshBtn.disabled = state.restricted;

  listEl.innerHTML = "";
  if (all.length === 0) {
    setEmptyMessage();
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  for (const item of visible) {
    const li = document.createElement("li");
    li.className = "item";

    const kind = document.createElement("div");
    kind.className = `kind ${item.kind}`;
    kind.innerHTML = item.kind === "video" ? ICONS.video : ICONS.audio;

    const meta = document.createElement("div");
    meta.className = "meta";

    const nameText = displayName(item);
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = nameText;
    name.title = nameText;

    const sub = document.createElement("div");
    sub.className = "sub";
    if (item.size) {
      const size = document.createElement("span");
      size.className = "size";
      size.textContent = formatBytes(item.size);
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.textContent = "·";
      sub.append(size, dot);
    }
    const host = document.createElement("span");
    host.className = "host";
    host.textContent = prettyHost(item.url);
    host.title = item.url;
    sub.append(host);

    meta.append(name, sub);

    const actions = document.createElement("div");
    actions.className = "actions";
    const copyBtn = document.createElement("button");
    copyBtn.className = "icon-btn";
    copyBtn.title = "Copy URL";
    copyBtn.setAttribute("aria-label", "Copy URL");
    copyBtn.innerHTML = ICONS.copy;
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(item.url).catch(() => {});
      copyBtn.innerHTML = ICONS.check;
      copyBtn.classList.add("copied");
      setTimeout(() => {
        copyBtn.innerHTML = ICONS.copy;
        copyBtn.classList.remove("copied");
      }, 1200);
    });
    const dlBtn = document.createElement("button");
    dlBtn.className = "icon-btn dl";
    dlBtn.title = "Download";
    dlBtn.setAttribute("aria-label", "Download");
    dlBtn.innerHTML = ICONS.download;
    dlBtn.addEventListener("click", () => downloadOne(item));
    actions.append(copyBtn, dlBtn);

    li.append(kind, meta, actions);
    listEl.append(li);
  }
}

function downloadOne(item) {
  const filename = downloadFilename(item);
  chrome.downloads.download({ url: item.url, filename, saveAs: false }).catch(() => {
    chrome.downloads.download({ url: item.url }).catch(() => {});
  });
}

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Store-mode ZIP encoder (no compression — audio/video is already compressed
// and we avoid bundling a deflate library). One pass: emit local headers + data,
// then central directory, then EOCD.
function buildZip(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const size = data.length;

    const lh = new ArrayBuffer(30);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh), nameBytes, data);

    const cd = new ArrayBuffer(46);
    const cv = new DataView(cd);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.push(new Uint8Array(cd), nameBytes);

    offset += 30 + nameBytes.length + size;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const p of central) cdSize += p.length;

  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...parts, ...central, new Uint8Array(eocd)], { type: "application/zip" });
}

function dedupeName(name, used) {
  if (!used.has(name)) { used.add(name); return name; }
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let i = 2, candidate;
  do { candidate = `${base} (${i})${ext}`; i++; } while (used.has(candidate));
  used.add(candidate);
  return candidate;
}

function safeFilenamePart(s) {
  return (s || "").replace(/[^a-zA-Z0-9-_.]/g, "_");
}

// ZIP (without ZIP64) caps each file's size and the central-directory offset
// at 2^32 - 1. We watch both — anything that would overflow falls back to a
// direct chrome.downloads.download.
const ZIP_LIMIT = 0xFFFFFFFF;

async function downloadAll() {
  const visible = state.filter === "all" ? state.items : state.items.filter((x) => x.kind === state.filter);
  if (visible.length === 0) return;
  if (visible.length === 1) { downloadOne(visible[0]); return; }

  const original = downloadAllBtn.textContent;
  const restore = () => { downloadAllBtn.textContent = original; downloadAllBtn.disabled = false; };
  downloadAllBtn.disabled = true;

  let blobUrl = null;
  try {
    const used = new Set();
    const files = [];
    const oversize = [];
    const enc = new TextEncoder();
    let zipOffset = 0;
    for (let i = 0; i < visible.length; i++) {
      downloadAllBtn.textContent = `Fetching ${i + 1}/${visible.length}…`;
      const item = visible[i];
      try {
        const resp = await fetch(item.url, { credentials: "include" });
        if (!resp.ok) continue;
        const buf = new Uint8Array(await resp.arrayBuffer());
        const name = dedupeName(downloadFilename(item), used);
        const entrySize = 30 + enc.encode(name).length + buf.length;
        if (buf.length > ZIP_LIMIT || zipOffset + entrySize > ZIP_LIMIT) {
          oversize.push(item);
          continue;
        }
        files.push({ name, data: buf });
        zipOffset += entrySize;
      } catch (e) {
        console.error("[robador] fetch failed", item.url, e);
      }
    }

    if (files.length === 0 && oversize.length === 0) {
      downloadAllBtn.textContent = "Nothing to download";
      setTimeout(restore, 1500);
      return;
    }

    if (files.length > 0) {
      downloadAllBtn.textContent = "Zipping…";
      const blob = buildZip(files);
      blobUrl = URL.createObjectURL(blob);

      let host = "media";
      try { host = new URL(visible[0].url).hostname; } catch {}
      const ts = new Date().toISOString().slice(0, 10);
      const zipName = `robador-${safeFilenamePart(host)}-${ts}.zip`;

      await chrome.downloads.download({ url: blobUrl, filename: zipName, saveAs: false });
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }

    for (const item of oversize) downloadOne(item);

    const total = files.length + oversize.length;
    const note = oversize.length > 0 ? ` (${oversize.length} too large for zip)` : "";
    downloadAllBtn.textContent = `Saved ${total} files${note}`;
    setTimeout(restore, 1800);
  } catch (e) {
    console.error("[robador] zip download failed", e);
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    downloadAllBtn.textContent = "Failed";
    setTimeout(restore, 1800);
  }
}

function mergeEntries(a, b) {
  const map = new Map();
  for (const e of [...a, ...b]) {
    const prev = map.get(e.url) || {};
    map.set(e.url, { ...prev, ...e });
  }
  return Array.from(map.values()).sort((x, y) => {
    if (x.kind !== y.kind) return x.kind === "video" ? -1 : 1;
    return displayName(x).localeCompare(displayName(y));
  });
}

async function scanDomInTab(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const out = [];
        const extRegex = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|mp4|m4v|webm|mov|avi|mkv|ogv|ts|m3u8|mpd|3gp|3gpp|amr|aiff|mid|midi)(?:$|[?#])/i;
        const videoExt = /\.(mp4|m4v|webm|mov|avi|mkv|ogv|ts|m3u8|mpd|3gp|3gpp)(?:$|[?#])/i;
        const push = (url, kind, title) => {
          if (!url) return;
          if (url.startsWith("blob:") || url.startsWith("data:")) return;
          try {
            const abs = new URL(url, document.baseURI).href;
            out.push({ url: abs, kind, title: title || null, source: "dom" });
          } catch {}
        };
        for (const el of document.querySelectorAll("audio")) {
          const t = el.getAttribute("title") || el.getAttribute("aria-label") || null;
          if (el.currentSrc) push(el.currentSrc, "audio", t);
          if (el.src) push(el.src, "audio", t);
          for (const s of el.querySelectorAll("source")) push(s.src, "audio", t);
        }
        for (const el of document.querySelectorAll("video")) {
          const t = el.getAttribute("title") || el.getAttribute("aria-label") || null;
          if (el.currentSrc) push(el.currentSrc, "video", t);
          if (el.src) push(el.src, "video", t);
          for (const s of el.querySelectorAll("source")) push(s.src, "video", t);
        }
        for (const a of document.querySelectorAll("a[href]")) {
          let href;
          try { href = new URL(a.getAttribute("href"), document.baseURI).href; } catch { continue; }
          if (!extRegex.test(href)) continue;
          const kind = videoExt.test(href) ? "video" : "audio";
          const title = (a.textContent || "").trim().slice(0, 120) || null;
          push(href, kind, title);
        }
        return out;
      },
    });
    const flat = [];
    for (const r of results || []) if (Array.isArray(r.result)) flat.push(...r.result);
    return flat;
  } catch {
    return [];
  }
}

async function load() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  state.tabId = tab.id;
  state.restricted = isRestrictedTab(tab.url);

  if (state.restricted) {
    state.items = [];
    render();
    return;
  }

  const domEntries = await scanDomInTab(tab.id);
  if (domEntries.length) {
    await chrome.runtime.sendMessage({ type: "addFromDom", tabId: tab.id, entries: domEntries });
  }

  const { media = [] } = (await chrome.runtime.sendMessage({ type: "getMedia", tabId: tab.id })) || {};
  state.items = mergeEntries(media, domEntries);
  render();
}

refreshBtn.addEventListener("click", load);
downloadAllBtn.addEventListener("click", downloadAll);
filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach((b) => {
      const on = b === btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    state.filter = btn.dataset.filter;
    render();
  });
});

load();
