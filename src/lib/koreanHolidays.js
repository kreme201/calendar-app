// Yearly South Korean public holidays (from https://github.com/hyunbinseo/holidays-kr)
// Cached locally in localStorage + local disk (data/holidays/{year}.json) so each year is fetched only once.
const LOCAL_API_BASE = '/api/holidays';
const UPSTREAM_API_BASE = 'https://holidays.hyunbin.page';
const CACHE_STORAGE_KEY = 'whodadak-holidays-kr-v1';
const IS_STATIC_HOST = import.meta.env?.VITE_STATIC_HOST === 'true';

/** @type {Map<number, Record<string, string[]>>} */
const memoryCache = new Map();
/** @type {Set<number>} */
const unavailableInSession = new Set();
/** @type {Map<number, Promise<boolean>>} */
const inflightRequests = new Map();

function readStorageCache() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorageCache(year, data) {
  try {
    const all = readStorageCache();
    all[String(year)] = data;
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function normalizeYearPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  /** @type {Record<string, string[]>} */
  const normalized = {};
  for (const [dateKey, value] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    if (Array.isArray(value)) {
      normalized[dateKey] = value.map(String);
    } else if (typeof value === 'string') {
      normalized[dateKey] = [value];
    }
  }
  return normalized;
}

function getYearDataSync(year) {
  if (memoryCache.has(year)) {
    return memoryCache.get(year);
  }
  const stored = readStorageCache()[String(year)];
  const normalized = normalizeYearPayload(stored);
  if (normalized) {
    memoryCache.set(year, normalized);
    return normalized;
  }
  return null;
}

async function fetchFromLocalServer(year) {
  try {
    const res = await fetch(`${LOCAL_API_BASE}/${year}`, {
      headers: { Accept: 'application/json' }
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { handled: false, data: null };
    }
    if (res.status === 404) {
      return { handled: true, notFound: true, data: null };
    }
    if (!res.ok) {
      return { handled: false, data: null };
    }
    const body = await res.json();
    const normalized = normalizeYearPayload(body?.data);
    return { handled: Boolean(normalized), data: normalized };
  } catch {
    return { handled: false, data: null };
  }
}

async function fetchFromUpstream(year) {
  try {
    const res = await fetch(`${UPSTREAM_API_BASE}/${year}.json`, {
      headers: { Accept: 'application/json' }
    });
    if (res.status === 404) {
      return { notFound: true, data: null };
    }
    if (!res.ok) {
      return { notFound: false, data: null };
    }
    const raw = await res.json();
    return { notFound: false, data: normalizeYearPayload(raw) };
  } catch {
    return { notFound: false, data: null };
  }
}

/**
 * Ensure holiday data for `year` exists locally.
 * Skips any network request if the year is already cached locally.
 * Returns true if new data was loaded and calendar should re-render.
 * @param {number} year
 * @returns {Promise<boolean>}
 */
export function ensureHolidaysForYear(year) {
  // Already stored locally (memory or localStorage) -> no request needed
  if (getYearDataSync(year)) {
    return Promise.resolve(false);
  }
  if (unavailableInSession.has(year)) {
    return Promise.resolve(false);
  }
  if (inflightRequests.has(year)) {
    return inflightRequests.get(year);
  }

  const req = (async () => {
    // 1. Try local Vite server (reads data/holidays/{year}.json or fetches & saves it once)
    if (!IS_STATIC_HOST) {
      const localRes = await fetchFromLocalServer(year);
      if (localRes.handled) {
        if (localRes.notFound) {
          unavailableInSession.add(year);
          return false;
        }
        if (localRes.data) {
          memoryCache.set(year, localRes.data);
          writeStorageCache(year, localRes.data);
          return true;
        }
      }
    }

    // 2. Fallback for static hosting without local server: fetch upstream once & save to localStorage
    const upstreamRes = await fetchFromUpstream(year);
    if (upstreamRes.notFound) {
      unavailableInSession.add(year);
      return false;
    }
    if (upstreamRes.data) {
      memoryCache.set(year, upstreamRes.data);
      writeStorageCache(year, upstreamRes.data);
      return true;
    }

    return false;
  })().finally(() => {
    inflightRequests.delete(year);
  });

  inflightRequests.set(year, req);
  return req;
}

/**
 * Synchronously return cached holidays for a given year & 1-indexed month.
 * @param {number} year
 * @param {number} month
 * @returns {Map<number, string[]>}
 */
export function getCachedHolidaysForMonth(year, month) {
  const yearly = getYearDataSync(year);
  const monthly = new Map();
  if (!yearly) return monthly;

  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  for (const [dateKey, names] of Object.entries(yearly)) {
    if (dateKey.startsWith(prefix)) {
      monthly.set(Number(dateKey.slice(8, 10)), names);
    }
  }
  return monthly;
}
