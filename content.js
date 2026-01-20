const ROW_SELECTOR = ".MuiDataGrid-row";
const SYMBOL_CELL_SELECTOR = '.MuiDataGrid-cell[data-field="symbol"]';
const NAME_CELL_SELECTOR = '.MuiDataGrid-cell[data-field="name"]';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_KEY = "jycnNameCache";
const EASTMONEY_UT = "fa5fd1943c7b386f172d6893dbfba10b";

const inflight = new Map();
let scanScheduled = false;
let localCacheLoaded = false;
let localCache = {};
let localSaveTimer = null;

start();

function start() {
  scheduleScan();
  const observer = new MutationObserver(() => scheduleScan());
  observer.observe(document.body, { childList: true, subtree: true });
}

function scheduleScan() {
  if (scanScheduled) {
    return;
  }
  scanScheduled = true;
  requestAnimationFrame(() => {
    scanScheduled = false;
    scanRows();
  });
}

function scanRows() {
  const rows = document.querySelectorAll(ROW_SELECTOR);
  rows.forEach(processRow);
}

function processRow(row) {
  const symbolCell = row.querySelector(SYMBOL_CELL_SELECTOR);
  const nameCell = row.querySelector(NAME_CELL_SELECTOR);
  if (!symbolCell || !nameCell) {
    return;
  }

  const rawSymbol = symbolCell.textContent.trim();
  const normalizedSymbol = normalizeSymbol(rawSymbol);
  if (!normalizedSymbol) {
    return;
  }

  if (
    nameCell.dataset.jycnSymbol === normalizedSymbol &&
    nameCell.dataset.jycnApplied === "1"
  ) {
    return;
  }

  nameCell.dataset.jycnSymbol = normalizedSymbol;
  nameCell.dataset.jycnApplied = "0";
  nameCell.dataset.jycnOriginal = nameCell.textContent.trim();

  getChineseName(normalizedSymbol)
    .then((name) => {
      if (!name) {
        return;
      }
      if (nameCell.dataset.jycnSymbol !== normalizedSymbol) {
        return;
      }
      nameCell.textContent = name;
      nameCell.title = name;
      nameCell.dataset.jycnApplied = "1";
    })
    .catch(() => {});
}

function normalizeSymbol(raw) {
  if (!raw) {
    return null;
  }
  const cleaned = raw.replace(/\s+/g, "");
  const match = cleaned.match(/^\$?([A-Za-z0-9.]+):([A-Za-z]+)$/);
  if (!match) {
    return null;
  }
  const code = match[1];
  const market = match[2].toUpperCase();

  if (market === "SS") {
    return `sh${code}`;
  }
  if (market === "SZ") {
    return `sz${code}`;
  }
  if (market === "HK") {
    return `hk${code.padStart(5, "0")}`;
  }

  return null;
}

function getChineseName(symbol) {
  if (inflight.has(symbol)) {
    return inflight.get(symbol);
  }

  const promise = (async () => {
    try {
      if (canUseRuntime()) {
        const name = await requestBackground(symbol);
        if (name) {
          return name;
        }
      }
    } catch (_error) {
      // Fall back to direct fetch when extension context is invalidated.
    }
    return fetchEastmoneyNameWithCache(symbol);
  })().catch(() => null);

  inflight.set(symbol, promise);
  promise.finally(() => inflight.delete(symbol));
  return promise;
}

function canUseRuntime() {
  try {
    return (
      typeof chrome !== "undefined" &&
      !!chrome.runtime &&
      typeof chrome.runtime.sendMessage === "function" &&
      !!chrome.runtime.id
    );
  } catch (_error) {
    return false;
  }
}

function requestBackground(symbol) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(
        { type: "jycn:getName", symbol },
        (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(response && response.name ? response.name : null);
        }
      );
    } catch (_error) {
      resolve(null);
    }
  });
}

async function fetchEastmoneyNameWithCache(symbol) {
  const cache = loadLocalCache();
  const cached = cache[symbol];
  if (isFresh(cached) && isUsableName(cached.name)) {
    return cached.name;
  }
  if (cached && !isUsableName(cached.name)) {
    delete cache[symbol];
    scheduleLocalSave(cache);
  }

  const name = await fetchEastmoneyName(symbol);
  if (name) {
    cache[symbol] = { name, ts: Date.now() };
    scheduleLocalSave(cache);
  }
  return name;
}

function loadLocalCache() {
  if (localCacheLoaded) {
    return localCache;
  }
  localCacheLoaded = true;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    localCache = raw ? JSON.parse(raw) : {};
  } catch (_error) {
    localCache = {};
  }
  return localCache;
}

function scheduleLocalSave(cache) {
  if (localSaveTimer) {
    clearTimeout(localSaveTimer);
  }
  localSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (_error) {
      return;
    }
  }, 500);
}

function isFresh(entry) {
  if (!entry || !entry.name || !entry.ts) {
    return false;
  }
  return Date.now() - entry.ts < CACHE_TTL_MS;
}

function isUsableName(name) {
  if (!name) {
    return false;
  }
  return !name.includes("\uFFFD");
}

async function fetchEastmoneyName(symbol) {
  const secid = buildEastmoneySecId(symbol);
  if (!secid) {
    return null;
  }

  const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${encodeURIComponent(
    secid
  )}&fields=f14&ut=${EASTMONEY_UT}`;
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const payload = await response.json();
    const name =
      payload && payload.data && payload.data.f14
        ? String(payload.data.f14).trim()
        : null;
    return isUsableName(name) ? name : null;
  } catch (_error) {
    return null;
  }
}

function buildEastmoneySecId(symbol) {
  if (symbol.startsWith("sh")) {
    return `1.${symbol.slice(2)}`;
  }
  if (symbol.startsWith("sz")) {
    return `0.${symbol.slice(2)}`;
  }
  if (symbol.startsWith("hk")) {
    return `116.${symbol.slice(2)}`;
  }
  return null;
}
