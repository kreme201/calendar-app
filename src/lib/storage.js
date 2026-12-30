export const STORAGE_KEY = 'whodadak-calendar-tabs-v2';
export const LEGACY_STORAGE_KEY = 'whodadak-calendar-v1';
export const WORKSPACE_API_URL = '/api/workspace';
const IS_STATIC_HOST = import.meta.env?.VITE_STATIC_HOST === 'true';
export const MAX_ITEMS = 10;
export const MAX_TABS = 12;
export const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
// Display order for Monday-start calendar and weekday buttons (maps column 0..6 -> JS getDay 0..6)
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DEFAULT_PRAISE = '엄마의 칭찬 한마디';
export const DEFAULT_COLOR = '#1d5c58';
export const DEFAULT_LAYOUT = 'calendar';

export function normalizeLayout(value) {
  return value === 'todo' ? 'todo' : 'calendar';
}

export const COLOR_PALETTE = [
  { hex: '#1d5c58', label: '딥 틸' },
  { hex: '#2563eb', label: '블루' },
  { hex: '#7c3aed', label: '바이올렛' },
  { hex: '#db2777', label: '핑크' },
  { hex: '#e11d48', label: '레드' },
  { hex: '#d97706', label: '오렌지' },
  { hex: '#15803d', label: '그린' },
  { hex: '#334155', label: '슬레이트' }
];

export function normalizeHexColor(value, fallback = DEFAULT_COLOR) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  const match = trimmed.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!match) return fallback;
  const hex = match[1].toLowerCase();
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  return `#${hex}`;
}

export const PRESETS = [
  { label: '매일', days: [true, true, true, true, true, true, true] },
  { label: '평일', days: [false, true, true, true, true, true, false] },
  { label: '월수금', days: [false, true, false, true, false, true, false] },
  { label: '화목', days: [false, false, true, false, true, false, false] },
  { label: '주말', days: [true, false, false, false, false, false, true] }
];

let nextItemId = 1;
export function createId() {
  return nextItemId++;
}

let nextTabSeq = 1;
export function createTabId() {
  return `tab-${Date.now().toString(36)}-${nextTabSeq++}`;
}

export function createDefaultItems() {
  return [
    { id: createId(), text: '영어 듣기 30분', days: [true, true, true, true, true, true, true] },
    { id: createId(), text: '영어 읽기 30분', days: [true, true, true, true, true, true, true] },
    { id: createId(), text: '한글 읽기 10분', days: [true, true, true, true, true, true, true] },
    { id: createId(), text: '책 읽기 5권', days: [true, true, true, true, true, true, true] },
    { id: createId(), text: '연산 2장', days: [false, true, false, true, false, true, false] },
    { id: createId(), text: '파닉스', days: [false, false, true, false, true, false, false] }
  ];
}

export function daysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== 7 || b.length !== 7) {
    return false;
  }
  for (let i = 0; i < 7; i++) {
    if (Boolean(a[i]) !== Boolean(b[i])) return false;
  }
  return true;
}

function sanitizeItems(rawItems) {
  if (!Array.isArray(rawItems)) {
    return createDefaultItems();
  }
  return rawItems.slice(0, MAX_ITEMS).map((item) => ({
    id: createId(),
    text: typeof item?.text === 'string' ? item.text.slice(0, 14) : '',
    days:
      Array.isArray(item?.days) && item.days.length === 7
        ? item.days.map(Boolean)
        : [true, true, true, true, true, true, true]
  }));
}

export function createTab(overrides = {}) {
  const now = new Date();
  const rawYear = Number(overrides.year);
  const rawMonth = Number(overrides.month);

  return {
    id: typeof overrides.id === 'string' && overrides.id.trim() ? overrides.id.trim() : createTabId(),
    title: typeof overrides.title === 'string' ? overrides.title.slice(0, 16) : '',
    name: typeof overrides.name === 'string' ? overrides.name.slice(0, 8) : '',
    color: normalizeHexColor(overrides.color, DEFAULT_COLOR),
    layout: normalizeLayout(overrides.layout),
    year: Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : now.getFullYear(),
    month: Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : now.getMonth() + 1,
    items: overrides.items ? sanitizeItems(overrides.items) : createDefaultItems(),
    sticker: typeof overrides.sticker === 'boolean' ? overrides.sticker : true,
    praise: typeof overrides.praise === 'string' ? overrides.praise.slice(0, 16) : DEFAULT_PRAISE
  };
}

export function getTabLabel(tab, index) {
  const title = (tab?.title || '').trim();
  if (title) return title;
  const name = (tab?.name || '').trim();
  if (name) return name;
  return `달력 ${index + 1}`;
}

export function serializeWorkspace({ activeTabId, tabs }) {
  return {
    version: 2,
    savedAt: new Date().toISOString(),
    activeTabId,
    tabs: tabs.map((tab) => ({
      id: tab.id,
      title: tab.title,
      name: tab.name,
      color: normalizeHexColor(tab.color, DEFAULT_COLOR),
      layout: normalizeLayout(tab.layout),
      year: tab.year,
      month: tab.month,
      sticker: tab.sticker,
      praise: tab.praise,
      items: tab.items.map(({ text, days }) => ({
        text,
        days: [...days]
      }))
    }))
  };
}

export function getWorkspaceFingerprint({ activeTabId, tabs }) {
  return JSON.stringify({
    activeTabId,
    tabs: tabs.map((tab) => ({
      id: tab.id,
      title: tab.title,
      name: tab.name,
      color: normalizeHexColor(tab.color, DEFAULT_COLOR),
      layout: normalizeLayout(tab.layout),
      year: tab.year,
      month: tab.month,
      sticker: tab.sticker,
      praise: tab.praise,
      items: tab.items.map(({ text, days }) => ({
        text,
        days: [...days]
      }))
    }))
  });
}

export function parseWorkspaceJson(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('올바른 달력 JSON 형식이 아니에요.');
  }

  // Multi-tab format (v2)
  if (Array.isArray(raw.tabs)) {
    if (raw.tabs.length === 0) {
      throw new Error('불러올 탭 데이터가 비어 있어요.');
    }

    const usedIds = new Set();
    const tabs = raw.tabs.slice(0, MAX_TABS).map((entry) => {
      const tab = createTab(entry && typeof entry === 'object' ? entry : {});
      if (usedIds.has(tab.id)) {
        tab.id = createTabId();
      }
      usedIds.add(tab.id);
      return tab;
    });

    const activeTabId =
      typeof raw.activeTabId === 'string' && tabs.some((t) => t.id === raw.activeTabId)
        ? raw.activeTabId
        : tabs[0].id;

    return { activeTabId, tabs };
  }

  // Legacy single-calendar JSON format (v1)
  if ('items' in raw || 'name' in raw || 'praise' in raw || 'sticker' in raw) {
    const tab = createTab(raw);
    return { activeTabId: tab.id, tabs: [tab] };
  }

  throw new Error('달력 데이터를 찾을 수 없는 JSON 파일이에요.');
}

export function loadWorkspace() {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      return parseWorkspaceJson(JSON.parse(rawV2));
    }

    // Migrate existing v1 single-calendar data into Tab 1
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1);
      const migrated = parseWorkspaceJson(parsedV1);
      saveWorkspace(migrated);
      return migrated;
    }
  } catch {
    // Fall back to default workspace if storage is unavailable or corrupted
  }

  const firstTab = createTab();
  return {
    activeTabId: firstTab.id,
    tabs: [firstTab]
  };
}

export function saveWorkspace(workspace) {
  try {
    const payload = serializeWorkspace(workspace);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Ignore storage quota or private browsing errors
    return false;
  }
}

export async function fetchWorkspaceFromServer() {
  if (IS_STATIC_HOST) {
    return { available: false, exists: false, workspace: null };
  }
  try {
    const res = await fetch(WORKSPACE_API_URL, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) {
      return { available: false, exists: false, workspace: null };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { available: false, exists: false, workspace: null };
    }
    const body = await res.json();
    if (body && body.exists && body.data) {
      return {
        available: true,
        exists: true,
        workspace: parseWorkspaceJson(body.data)
      };
    }
    if (body && body.exists === false) {
      return { available: true, exists: false, workspace: null };
    }
    return { available: false, exists: false, workspace: null };
  } catch {
    return { available: false, exists: false, workspace: null };
  }
}

export async function saveWorkspaceToServer(workspace, { keepalive = false } = {}) {
  if (IS_STATIC_HOST) {
    return false;
  }
  try {
    const payload = serializeWorkspace(workspace);
    const res = await fetch(WORKSPACE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function buildFilename(name, year, month, ext, layout = DEFAULT_LAYOUT) {
  const safeName = (name || '').trim().replace(/[\\/:*?"<>|]/g, '') || '우리아이';
  const kind = layout === 'todo' ? '투두리스트' : '체크달력';
  return `${safeName}_${year}년_${month}월_${kind}.${ext}`;
}

export function buildJsonFilename(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `매일체크달력_데이터_${y}-${m}-${d}.json`;
}
