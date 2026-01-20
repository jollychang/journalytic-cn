# Journalytic CN Names Extension - Design

## Overview
- A Chrome MV3 extension that replaces English company names with Chinese names
  on the Journalytic Ideas list page.
- Targets the DataGrid rows on `/ideas` pages and updates only the name column.

## Goals
- Show Chinese company names for listed symbols on the Ideas page.
- Use public market data APIs for name lookup.
- Cache mappings to avoid repeated network calls.

## Non-goals
- No changes to Journalytic backend or APIs.
- No changes to non-Ideas pages or detail views.
- No UI beyond the name replacement.

## Architecture
- Content script (`content.js`)
  - Observes DOM changes (virtualized rows).
  - Finds symbol and name cells in each row.
  - Normalizes symbols and replaces name cell text.
  - Uses dataset markers to avoid reprocessing.
  - Falls back to direct Eastmoney fetch if extension context is invalid.
- Background service worker (`background.js`)
  - Fetches Chinese names from Eastmoney.
  - Falls back to Tencent when Eastmoney fails.
  - Caches results in `chrome.storage.local` with TTL.
  - De-duplicates in-flight requests.

## Data Flow
1. Content script finds a row and extracts the symbol.
2. Symbol is normalized to API format.
3. Content script requests a name from background (or direct fetch fallback).
4. API response is parsed to a Chinese name.
5. Name is cached and rendered in the name cell.

## Symbol Normalization
- Inputs from page: `$688659:SS`, `$300866:SZ`, `$09988:HK`
- Normalized forms:
  - `SS` -> `sh{code}`
  - `SZ` -> `sz{code}`
  - `HK` -> `hk{code}` (pad to 5 digits)

## External APIs
- Eastmoney (primary):
  - `https://push2.eastmoney.com/api/qt/stock/get`
  - Params: `secid`, `fields=f14`, `ut=fa5fd1943c7b386f172d6893dbfba10b`
  - Response: `data.f14` is the Chinese name
- Tencent (fallback):
  - `https://qt.gtimg.cn/q={symbol}`
  - Response: a `~`-delimited string; name extracted from the first fields

## Caching
- Key: `jycnNameCache`
- TTL: 7 days
- Stored in:
  - Background: `chrome.storage.local`
  - Content fallback: `localStorage`
- Names containing replacement characters are discarded.

## Error Handling
- Skip rows without symbol/name cells.
- Ignore invalid symbol formats.
- Guard extension runtime calls with try/catch.
- Fallback to direct fetch when extension context is invalidated.

## Permissions
- `storage`
- Host permissions:
  - `https://qt.gtimg.cn/*`
  - `http://qt.gtimg.cn/*`
  - `https://push2.eastmoney.com/*`

## Testing Checklist
- Load the unpacked extension and open the Ideas page.
- Confirm name column shows Chinese names.
- Scroll to trigger virtualized rows and verify updates.

## Future Improvements
- Add a small toggle for showing both English and Chinese.
- Expand symbol mapping for other exchanges.
- Provide a simple cache clear action in the extension UI.
