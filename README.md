# Robador

A Chrome extension that exposes every audio and video resource on the current page so you can click to download them.

The name comes from Spanish *robar* — "to steal." Robador lists the media, you do the stealing.

## What it finds

- `<audio>`, `<video>`, and `<source>` elements in the DOM, scanned across all frames (same-origin and cross-origin)
- `<a href>` links pointing at media files
- Any network response with an `audio/*` or `video/*` `Content-Type` — catches streams loaded by XHR/fetch that never appear in the DOM, including responses served from the HTTP cache or through the page's Service Worker

Detected file types: `mp3`, `wav`, `ogg`, `oga`, `m4a`, `aac`, `flac`, `opus`, `mp4`, `m4v`, `webm`, `mov`, `avi`, `mkv`, `ogv`, plus HLS/DASH manifests (`m3u8`, `mpd`, `ts`).

The toolbar badge shows how many resources have been detected on the active tab.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this `robador/` folder.
4. Pin the extension to the toolbar.

## Use

1. Open a page with audio or video.
2. Click the Robador icon.
3. Filter by **All / Audio / Video**, click the download icon on a row, or **Download all** to bundle the current filter into a single ZIP.
4. Some sites only fetch media once you press play. Start playback, then click **Rescan**.

## Limits

- Blob URLs from MediaSource Extensions (common on YouTube, Netflix, etc.) are intentionally skipped — they're stream-constructed in the page and can't be saved directly. Robador still catches underlying `.mp4`/`.webm` fragments when the site loads them as normal HTTP responses.
- DRM-protected content is never accessible to extensions.
- Keep the popup open during **Download all** — fetching and zipping run in the popup, so dismissing it cancels the operation.
