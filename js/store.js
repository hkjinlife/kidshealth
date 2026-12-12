// 데이터 보관·병합·저장 담당.
// 공개 저장소(배포용/)에는 개인정보가 전혀 들어가지 않으며, 실제 자녀 정보는 구글 드라이브의 자녀건강_데이터.json에만 보관된다.
const LS_KEY = 'kidshealth.data.v1';
const LS_UI = 'kidshealth.ui.v1';
const IDB_DB = 'kidshealth-app';
const IDB_STORE = 'handles';
const SECTIONS = ['children', 'settings'];

export const state = {
  data: null,
  fileHandle: null,
  dirty: false,
  ui: {
    child: 'all',          // 'all' | 'child1' | 'child2' ...
    view: 'home',          // 'home' | 'schedule' | 'fever' | 'growth' | 'emergency' | 'settings'
    autoSync: true,
    scheduleFilter: 'action', // 'action' | 'all' | 'vacc' | 'checkup'
    growthMetric: 'height',   // 'height' | 'weight' | 'head' | 'bmi'
    emTab: 'er',              // 'er' | 'moonlight' | 'pharmacy'
    parent: 'dad',
  },
  listeners: [],
};

export function onChange(fn) { state.listeners.push(fn); }
export function emit() { state.listeners.forEach((f) => f()); }

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbSet(key, val) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(IDB_STORE, 'readwrite');
    t.objectStore(IDB_STORE).put(val, key);
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
}
async function idbGet(key) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(IDB_STORE, 'readonly');
    const q = t.objectStore(IDB_STORE).get(key);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}

export const canUseFileSystem = 'showOpenFilePicker' in window;

export function nowIso() {
  return new Date().toISOString().slice(0, 19) + 'Z';
}

export function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function localDateTimeValue(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function emptyData() {
  const stamp = nowIso();
  return {
    version: 1,
    updatedAt: stamp,
    sectionMt: { children: '', settings: '' },
    settings: {
      appTitle: '건강수첩',
      proxyUrl: '',
      nmcServiceKey: '',
      nmcKeyExpiresAt: '',
      defaultAreaLabel: '서울 시청',
      defaultLat: 37.5665,
      defaultLon: 126.9780,
      parents: [{ id: 'dad', name: '아빠' }, { id: 'mom', name: '엄마' }],
    },
    children: [
      {
        id: 'child1',
        name: '첫째',
        shortName: '첫째',
        sex: 'F',
        birthDate: '2022-01-01',
        color: '#2a78d6',
        vaccOptions: { dtapCombo: 'penta5', rotaType: 'rv1', jevType: 'ijev', pcvType: 'pcv13' },
      },
      {
        id: 'child2',
        name: '둘째',
        shortName: '둘째',
        sex: 'F',
        birthDate: '2026-01-01',
        color: '#eb6834',
        vaccOptions: { dtapCombo: 'hexa6', rotaType: 'rv1', jevType: 'ijev', pcvType: 'pcv15' },
      },
    ],
    vaccinations: [],
    fluLogs: [],
    checkups: [],
    growth: [],
    feverLogs: [],
    medLogs: [],
    memos: [],
    feedback: [],
  };
}

const LIST_FIELDS = ['vaccinations', 'fluLogs', 'checkups', 'growth', 'feverLogs', 'medLogs', 'memos', 'feedback'];

export function normalize(d) {
  d.version ||= 1;
  d.settings ||= {};
  if (!d.settings.appTitle || d.settings.appTitle.includes('건강수첩')) {
    d.settings.appTitle = '건강수첩';
  }
  d.settings.proxyUrl ||= '';
  d.settings.nmcServiceKey ||= '';
  d.settings.nmcKeyExpiresAt ||= '';
  d.settings.defaultAreaLabel ||= '기본 위치';
  d.settings.defaultLat = Number(d.settings.defaultLat) || 37.5665;
  d.settings.defaultLon = Number(d.settings.defaultLon) || 126.9780;
  d.settings.parents ||= [{ id: 'dad', name: '아빠' }, { id: 'mom', name: '엄마' }];

  d.children ||= [];
  d.children.forEach((c, idx) => {
    c.id ||= `child${idx + 1}`;
    c.shortName ||= c.name || `아이${idx + 1}`;
    c.sex ||= 'F';
    c.color ||= idx === 0 ? '#2a78d6' : '#eb6834';
    c.vaccOptions ||= {};
    c.vaccOptions.dtapCombo ||= c.birthDate >= '2025-01-01' ? 'hexa6' : 'penta5';
    c.vaccOptions.rotaType ||= 'rv1';
    c.vaccOptions.jevType ||= 'ijev';
    c.vaccOptions.pcvType ||= 'pcv15';
  });

  LIST_FIELDS.forEach((k) => { d[k] ||= []; });

  d.sectionMt ||= {};
  SECTIONS.forEach((k) => { d.sectionMt[k] ??= d.updatedAt || ''; });

  // 정렬 유지
  d.growth.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  d.feverLogs.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  d.medLogs.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  d.memos.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

let sectionSnap = {};
const snapOf = (d, k) => JSON.stringify(d[k] ?? null);

export function snapshotSections(d = state.data) {
  if (!d) return;
  sectionSnap = Object.fromEntries(SECTIONS.map((k) => [k, snapOf(d, k)]));
}

function stampSections(d, at) {
  d.sectionMt ||= {};
  SECTIONS.forEach((k) => {
    const s = snapOf(d, k);
    if (s !== sectionSnap[k]) { d.sectionMt[k] = at; sectionSnap[k] = s; }
  });
}

let autoSaveTimer = null;

export function touch({ stamp } = {}) {
  state.dirty = true;
  state.data.updatedAt = stamp || nowIso();
  if (stamp) snapshotSections(); else stampSections(state.data, state.data.updatedAt);
  try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); } catch {}
  emit();
  if (state.fileHandle) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => { save().catch(() => {}); }, 2500);
  }
}

export function saveUI() {
  try { localStorage.setItem(LS_UI, JSON.stringify(state.ui)); } catch {}
}

export async function clearDeviceCache() {
  state.data = emptyData();
  state.fileHandle = null;
  state.dirty = false;
  try { localStorage.removeItem(LS_KEY); } catch {}
  try { await idbSet('dataFile', null); } catch {}
  emit();
}

export async function boot() {
  try {
    const saved = localStorage.getItem(LS_UI);
    if (saved) Object.assign(state.ui, JSON.parse(saved));
  } catch {}

  const hasWorkerAuth = !!localStorage.getItem('kidshealth.worker.auth.v1');
  const hasDriveFile = !!localStorage.getItem('kidshealth.gdrive.file');
  const isLocalDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  if (canUseFileSystem) {
    try {
      const handle = await idbGet('dataFile');
      if (handle && (await handle.queryPermission({ mode: 'readwrite' })) === 'granted') {
        state.fileHandle = handle;
        const file = await handle.getFile();
        state.data = JSON.parse(await file.text());
      }
    } catch {}
  }
  // 영구 암호 인증 또는 드라이브 파일이 연결된 기기이거나 로컬 개발 환경일 때만 캐시 데이터를 복원한다 (미로그인 상태 노출 0%)
  if (!state.data && (hasWorkerAuth || hasDriveFile || isLocalDev)) {
    try {
      const cached = localStorage.getItem(LS_KEY);
      if (cached) state.data = JSON.parse(cached);
    } catch {}
  }
  if (!state.data && window.__SEED__) state.data = window.__SEED__;
  if (!state.data && isLocalDev) {
    try {
      const res = await fetch('자녀건강_데이터.json', { cache: 'no-store' });
      if (res.ok) state.data = await res.json();
    } catch {}
  }
  if (!state.data) state.data = emptyData();

  normalize(state.data);
  if (state.ui.child !== 'all' && !state.data.children.some((c) => c.id === state.ui.child)) {
    state.ui.child = 'all';
  }
  snapshotSections();
  emit();
}

/* ---------- 레코드 병합 (id + mt UTC 기준) ---------- */
function mergeByMt(field, incomingList, target) {
  if (!Array.isArray(incomingList)) return { added: 0, updated: 0 };
  target[field] ||= [];
  const byId = new Map(target[field].map((item) => [item.id, item]));
  let added = 0;
  let updated = 0;
  incomingList.forEach((inc) => {
    if (!inc || !inc.id) return;
    const cur = byId.get(inc.id);
    if (!cur) {
      const copy = { ...inc };
      target[field].push(copy);
      byId.set(copy.id, copy);
      added += 1;
      return;
    }
    if ((inc.mt || '') >= (cur.mt || '') && JSON.stringify(inc) !== JSON.stringify(cur)) {
      Object.assign(cur, inc);
      updated += 1;
    }
  });
  return { added, updated };
}

export function isFreshTemplate(d) {
  if (!d) return true;
  const hasRecords = LIST_FIELDS.some((k) => (d[k] || []).length > 0);
  const isDefaultChild = d.children?.[0]?.name === '첫째';
  return !hasRecords && isDefaultChild;
}

export function applyIncoming(incoming, { mode = 'merge', preferIncoming = false } = {}) {
  if (!incoming || !Array.isArray(incoming.children)) {
    throw new Error('올바른 자녀 건강 데이터 파일이 아닙니다.');
  }
  normalize(incoming);

  if (mode === 'replace' || isFreshTemplate(state.data)) {
    state.data = incoming;
    normalize(state.data);
    if (mode !== 'replace') snapshotSections();
    touch({ stamp: mode === 'replace' ? undefined : incoming.updatedAt });
    return { mode: 'replace', added: 0, updated: 0 };
  }

  const mine = state.data;
  let added = 0;
  let updated = 0;

  LIST_FIELDS.forEach((field) => {
    const r = mergeByMt(field, incoming[field], mine);
    added += r.added;
    updated += r.updated;
  });

  // 설정·자녀 프로필 병합 (sectionMt 최신 우선, 빈 API 키/프록시는 채워진 값 보존)
  const keepProxy = mine.settings?.proxyUrl || incoming.settings?.proxyUrl || '';
  const keepKey = mine.settings?.nmcServiceKey || incoming.settings?.nmcServiceKey || '';
  const keepExp = mine.settings?.nmcKeyExpiresAt || incoming.settings?.nmcKeyExpiresAt || '';

  mine.sectionMt ||= {};
  SECTIONS.forEach((k) => {
    if (incoming[k] === undefined) return;
    const theirs = incoming.sectionMt?.[k] || '';
    const ours = mine.sectionMt[k] || '';
    if (preferIncoming || theirs >= ours) {
      mine[k] = incoming[k];
      mine.sectionMt[k] = theirs;
    }
  });

  if (!mine.settings.proxyUrl && keepProxy) mine.settings.proxyUrl = keepProxy;
  if (!mine.settings.nmcServiceKey && keepKey) mine.settings.nmcServiceKey = keepKey;
  if (!mine.settings.nmcKeyExpiresAt && keepExp) mine.settings.nmcKeyExpiresAt = keepExp;

  normalize(mine);
  const latestStamp = [mine.updatedAt || '', incoming.updatedAt || ''].sort().pop();
  touch({ stamp: latestStamp });
  return { mode: 'merge', added, updated };
}

/* ---------- 로컬 파일 연결 / 내보내기 / 가져오기 ---------- */
export async function connectFile({ create = false } = {}) {
  if (!canUseFileSystem) throw new Error('이 브라우저는 로컬 파일 직접 연결을 지원하지 않습니다. 구글 드라이브 연결이나 파일 가져오기를 이용해 주세요.');
  const opts = {
    suggestedName: '자녀건강_데이터.json',
    types: [{ description: '자녀 건강 데이터', accept: { 'application/json': ['.json'] } }],
  };
  const handle = create ? await window.showSaveFilePicker(opts) : (await window.showOpenFilePicker(opts))[0];
  state.fileHandle = handle;
  await idbSet('dataFile', handle);
  if (create) {
    await writeHandle();
  } else {
    const file = await handle.getFile();
    state.data = JSON.parse(await file.text());
    normalize(state.data);
    snapshotSections();
  }
  state.dirty = false;
  try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); } catch {}
  emit();
  return handle.name;
}

async function writeHandle() {
  const w = await state.fileHandle.createWritable();
  await w.write(JSON.stringify(state.data, null, 1));
  await w.close();
}

export async function save() {
  if (state.fileHandle) {
    const perm = await state.fileHandle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('파일 쓰기 권한이 없습니다.');
    await writeHandle();
    state.dirty = false;
    emit();
    return '로컬 파일에 저장했습니다.';
  }
  const how = await exportFile();
  state.dirty = false;
  emit();
  return how === 'share' ? '공유 창에서 파일로 저장하세요.' : 'JSON 파일을 내려받았습니다.';
}

export async function exportFile() {
  const file = new File([JSON.stringify(state.data, null, 1)], '자녀건강_데이터.json', { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: '자녀건강 데이터' });
      return 'share';
    } catch (e) {
      if (e.name === 'AbortError') return 'share';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = `자녀건강_데이터_${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'download';
}

export async function importFile(file, { mode = 'merge' } = {}) {
  const text = await file.text();
  const incoming = JSON.parse(text);
  return applyIncoming(incoming, { mode, preferIncoming: true });
}

/* ---------- 도메인 데이터 조작 헬퍼 ---------- */
export function uid(prefix = 'r') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function upsertRecord(field, record) {
  const list = state.data[field];
  const mt = nowIso();
  const idx = list.findIndex((x) => x.id === record.id);
  if (idx >= 0) {
    Object.assign(list[idx], record, { deleted: false, mt });
  } else {
    list.push({ ...record, id: record.id || uid(field.slice(0, 3)), deleted: false, mt });
  }
  normalize(state.data);
  touch();
}

export function softDeleteRecord(field, id) {
  const item = (state.data[field] || []).find((x) => x.id === id);
  if (item && !item.deleted) {
    item.deleted = true;
    item.mt = nowIso();
    touch();
  }
}

export function latestWeightKg(childId) {
  const rows = (state.data.growth || [])
    .filter((g) => !g.deleted && g.childId === childId && Number(g.weightKg) > 0)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return rows.length ? Number(rows[0].weightKg) : null;
}

export function latestGrowthRow(childId) {
  const rows = (state.data.growth || [])
    .filter((g) => !g.deleted && g.childId === childId)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return rows[0] || null;
}
