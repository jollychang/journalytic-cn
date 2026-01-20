# Journalytic CN Names

Chrome extension that replaces English company names with Chinese names on the
Journalytic Ideas list page.

## Features
- Works on `/ideas` pages only.
- Uses public market data APIs to fetch Chinese names.
- Caches results for 7 days to reduce network calls.
- Handles virtualized rows by observing DOM changes.

## Install (Unpacked)
1. Clone this repo.
2. Open `chrome://extensions`.
3. Enable Developer mode.
4. Click "Load unpacked" and select the repo folder.

## Usage
- Open the Journalytic Ideas page.
- Company names in the Name column should be replaced with Chinese names.

## Data Sources
- Eastmoney (primary): `https://push2.eastmoney.com/api/qt/stock/get`
- Tencent (fallback): `https://qt.gtimg.cn/q=...`

## Caching
- Key: `jycnNameCache`
- TTL: 7 days
- Background cache uses `chrome.storage.local`
- Content fallback cache uses `localStorage`

## Troubleshooting
- If names do not appear:
  - Reload the extension and hard-refresh the page.
  - Clear cache:
    - `chrome.storage.local.clear()` in the extension service worker console
    - `localStorage.removeItem("jycnNameCache")` in the page console

## Project Structure
- `manifest.json` - extension manifest (MV3)
- `content.js` - DOM scanning, symbol normalization, name replacement
- `background.js` - API fetch, decoding, caching, fallback

## Notes
- Supported markets: `SS`, `SZ`, `HK` (mapped to `sh`, `sz`, `hk`).
