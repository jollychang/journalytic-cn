const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_KEY = "jycnNameCache";
const EASTMONEY_UT = "fa5fd1943c7b386f172d6893dbfba10b";

const inflight = new Map();
let cacheLoaded = false;
let cacheStore = {};
let saveTimer = null;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "jycn:getName") {
    return;
  }

  const symbol = message.symbol;
  if (!symbol) {
    sendResponse({ name: null });
    return;
  }

  getChineseName(symbol)
    .then((name) => sendResponse({ name }))
    .catch((error) => sendResponse({ name: null, error: error.message }));

  return true;
});

async function getChineseName(symbol) {
  const cache = await loadCache();
  const cached = cache[symbol];
  if (isFresh(cached) && isUsableName(cached.name)) {
    return cached.name;
  }
  if (cached && !isUsableName(cached.name)) {
    delete cache[symbol];
    scheduleSave(cache);
  }

  if (inflight.has(symbol)) {
    return inflight.get(symbol);
  }

  const promise = (async () => {
    let name = await fetchEastmoneyName(symbol);
    if (!name) {
      name = await fetchTencentName(symbol);
    }
    if (name) {
      cache[symbol] = { name, ts: Date.now() };
      scheduleSave(cache);
    }
    return name;
  })();

  inflight.set(symbol, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(symbol);
  }
}

async function loadCache() {
  if (cacheLoaded) {
    return cacheStore;
  }
  const result = await chrome.storage.local.get(CACHE_KEY);
  cacheStore = result[CACHE_KEY] || {};
  cacheLoaded = true;
  return cacheStore;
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

function scheduleSave(cache) {
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    chrome.storage.local.set({ [CACHE_KEY]: cache });
  }, 500);
}

async function fetchTencentName(symbol) {
  const urls = [
    `https://qt.gtimg.cn/q=${encodeURIComponent(symbol)}`,
    `http://qt.gtimg.cn/q=${encodeURIComponent(symbol)}`,
  ];

  for (const url of urls) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        continue;
      }
      const buffer = await response.arrayBuffer();
      const text = decodeTencentPayload(buffer);
      const name = parseTencentName(text);
      if (name) {
        return name;
      }
    } catch (_error) {
      continue;
    }
  }

  return null;
}

async function fetchEastmoneyName(symbol) {
  const secid = buildEastmoneySecId(symbol);
  if (!secid) {
    return null;
  }

  const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${encodeURIComponent(
    secid
  )}&fields=f14&ut=${EASTMONEY_UT}`;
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

function decodeTencentPayload(buffer) {
  if (typeof TextDecoder === "undefined") {
    return new TextDecoder("utf-8").decode(buffer);
  }

  const labels = ["gb18030", "gbk", "utf-8"];
  for (const label of labels) {
    try {
      return new TextDecoder(label).decode(buffer);
    } catch (_error) {
      continue;
    }
  }

  return new TextDecoder("utf-8").decode(buffer);
}

function parseTencentName(payload) {
  const match = payload.match(/="([^"]*)"/);
  if (!match) {
    return null;
  }
  const parts = match[1].split("~");
  if (!parts.length) {
    return null;
  }
  const first = parts[0].trim();
  if (parts.length > 1 && first && /^[0-9.+-]+$/.test(first)) {
    return parts[1] ? parts[1].trim() : null;
  }
  return first || null;
}
