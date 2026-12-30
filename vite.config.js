import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'calendar-data.json');
const HOLIDAYS_DIR = path.join(DATA_DIR, 'holidays');
const HOLIDAYS_UPSTREAM = 'https://holidays.hyunbin.page';
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

let writeQueue = Promise.resolve();
const inflightHolidayLoads = new Map();

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', reject);
  });
}

function writeFileAtomically(filePath, text) {
  writeQueue = writeQueue
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const tmpFile = `${filePath}.tmp`;
      await fs.writeFile(tmpFile, text, 'utf8');
      await fs.rename(tmpFile, filePath);
    });
  return writeQueue;
}

async function loadOrFetchHolidaysYear(year) {
  const filePath = path.join(HOLIDAYS_DIR, `${year}.json`);

  // 1. Return local file immediately if it already exists
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { status: 200, source: 'local', data: parsed };
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      // Corrupt or unreadable file will be re-fetched below
    }
  }

  // 2. Fetch upstream once (deduplicated per year) and persist locally
  if (!inflightHolidayLoads.has(year)) {
    const job = (async () => {
      const upstreamRes = await fetch(`${HOLIDAYS_UPSTREAM}/${year}.json`, {
        headers: { Accept: 'application/json' }
      });
      if (upstreamRes.status === 404) {
        return { status: 404, source: 'upstream', data: null };
      }
      if (!upstreamRes.ok) {
        return { status: 502, source: 'upstream', data: null };
      }
      const parsed = await upstreamRes.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { status: 502, source: 'upstream', data: null };
      }
      await writeFileAtomically(filePath, `${JSON.stringify(parsed, null, 2)}\n`);
      return { status: 200, source: 'upstream', data: parsed };
    })().finally(() => {
      inflightHolidayLoads.delete(year);
    });
    inflightHolidayLoads.set(year, job);
  }

  return inflightHolidayLoads.get(year);
}

function createWorkspaceMiddleware() {
  return async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];

    // Local-cached yearly Korean public holidays: GET /api/holidays/:year
    const holidayMatch = urlPath.match(/^\/api\/holidays\/(\d{4})$/);
    if (holidayMatch) {
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('Allow', 'GET');
        res.end();
        return;
      }
      const year = Number(holidayMatch[1]);
      if (year < 1900 || year > 2200) {
        sendJson(res, 400, { error: 'Invalid year.' });
        return;
      }
      try {
        const result = await loadOrFetchHolidaysYear(year);
        if (result.status === 200) {
          sendJson(res, 200, { ok: true, source: result.source, data: result.data });
        } else {
          sendJson(res, result.status, { ok: false, error: 'Holiday data not available.' });
        }
      } catch {
        sendJson(res, 502, { ok: false, error: 'Failed to load holiday data.' });
      }
      return;
    }

    if (urlPath !== '/api/workspace') {
      next();
      return;
    }

    if (req.method === 'GET') {
      try {
        const raw = await fs.readFile(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        sendJson(res, 200, { exists: true, data: parsed });
      } catch (err) {
        if (err && err.code === 'ENOENT') {
          sendJson(res, 200, { exists: false, data: null });
          return;
        }
        sendJson(res, 500, { error: 'Failed to read calendar JSON file.' });
      }
      return;
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const body = await readRequestBody(req);
        const parsed = JSON.parse(body);
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tabs)) {
          sendJson(res, 400, { error: 'Invalid workspace JSON payload.' });
          return;
        }
        const formatted = `${JSON.stringify(parsed, null, 2)}\n`;
        await writeFileAtomically(DATA_FILE, formatted);
        sendJson(res, 200, { ok: true, savedAt: parsed.savedAt || new Date().toISOString() });
      } catch (err) {
        if (err && err.message === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Payload too large.' });
          return;
        }
        sendJson(res, 400, { error: 'Failed to save calendar JSON file.' });
      }
      return;
    }

    res.statusCode = 405;
    res.setHeader('Allow', 'GET, POST, PUT');
    res.end();
  };
}

function calendarJsonStoragePlugin() {
  return {
    name: 'calendar-json-storage',
    configureServer(server) {
      server.middlewares.use(createWorkspaceMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createWorkspaceMiddleware());
    }
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [svelte(), calendarJsonStoragePlugin()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    watch: {
      ignored: ['**/data/**']
    }
  }
});
