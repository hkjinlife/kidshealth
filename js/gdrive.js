// 구글 드라이브 자동 동기화 (drive.file 권한: 앱으로 열거나 만든 단일 JSON 파일만 접근).
import { state } from './store.js';
import { CONFIG } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const LS_TOKEN = 'kidshealth.gdrive.token';
const LS_FILE = 'kidshealth.gdrive.file';
export const DEFAULT_FILENAME = '자녀건강_데이터.json';

export const drive = {
  token: null,
  tokenExpiry: 0,
  fileId: null,
  fileName: '',
  lastModified: '',
  status: '연결 안 됨',
  busy: false,
};

const listeners = [];
export function onDriveChange(fn) { listeners.push(fn); }
function emitDrive(status) {
  if (status) drive.status = status;
  listeners.forEach((f) => f());
}

export function isConfigured() {
  return !!(CONFIG.googleClientId && CONFIG.googleApiKey);
}

const loading = new Map();
function loadScript(src) {
  if (!loading.has(src)) {
    loading.set(src, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => {
        loading.delete(src);
        s.remove();
        rej(new Error('구글 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
      };
      document.head.appendChild(s);
    }));
  }
  return loading.get(src);
}

let tokenClient = null;
async function ensureTokenClient() {
  if (tokenClient) return tokenClient;
  await loadScript('https://accounts.google.com/gsi/client');
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.googleClientId,
    scope: SCOPE,
    callback: () => {},
  });
  return tokenClient;
}

export function preload() {
  if (isConfigured()) ensureTokenClient().catch(() => {});
}

export function hasValidToken() {
  if (drive.token && Date.now() < drive.tokenExpiry) return true;
  try {
    const saved = JSON.parse(localStorage.getItem(LS_TOKEN) || 'null');
    if (saved && Date.now() < saved.e) {
      drive.token = saved.t;
      drive.tokenExpiry = saved.e;
      return true;
    }
  } catch { /* 무시 */ }
  return false;
}

export function needsLogin() {
  return !!drive.fileId && !hasValidToken();
}

export async function connect() {
  if (!isConfigured()) throw new Error('구글 연동 설정이 없습니다. 설정 탭을 확인하세요.');
  const client = await ensureTokenClient();
  return new Promise((res, rej) => {
    client.callback = (resp) => {
      if (resp.error) { rej(new Error(resp.error_description || resp.error)); return; }
      drive.token = resp.access_token;
      drive.tokenExpiry = Date.now() + (Number(resp.expires_in || 3600) - 60) * 1000;
      try { localStorage.setItem(LS_TOKEN, JSON.stringify({ t: drive.token, e: drive.tokenExpiry })); } catch {}
      try { localStorage.setItem('kidshealth.gdrive.granted', '1'); } catch {}
      emitDrive('구글 연결됨');
      res(drive.token);
    };
    client.error_callback = (err) => rej(new Error(err?.type === 'popup_closed'
      ? '로그인 창이 닫혔습니다.' : '로그인 창을 열지 못했습니다. 다시 눌러주세요.'));
    try {
      client.requestAccessToken({ prompt: '' });
    } catch (e) { rej(e); }
  });
}

export class NeedLogin extends Error {
  constructor() { super('구글 연결이 필요합니다.'); this.name = 'NeedLogin'; }
}

async function token({ interactive = true } = {}) {
  if (hasValidToken()) return drive.token;
  if (!interactive) throw new NeedLogin();
  return connect();
}

export function signOut() {
  drive.token = null;
  drive.tokenExpiry = 0;
  try { localStorage.removeItem(LS_TOKEN); } catch {}
  emitDrive('연결 끊음');
}

const appId = () => String(CONFIG.googleClientId || '').split('-')[0];

export async function pickFile() {
  const tk = await token();
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise((res) => gapi.load('picker', res));
  return new Promise((res) => {
    const mine = new google.picker.DocsView(google.picker.ViewId.DOCS)
      .setMimeTypes('application/json')
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false);
    const shared = new google.picker.DocsView(google.picker.ViewId.DOCS)
      .setMimeTypes('application/json')
      .setOwnedByMe(false);
    const picker = new google.picker.PickerBuilder()
      .setOAuthToken(tk)
      .setDeveloperKey(CONFIG.googleApiKey)
      .setAppId(appId())
      .setLocale('ko')
      .addView(mine)
      .addView(shared)
      .setTitle(`${DEFAULT_FILENAME} 고르기`)
      .setCallback((data) => {
        if (data.action === google.picker.Action.PICKED) {
          const doc = data.docs[0];
          setFile(doc.id, doc.name);
          res({ id: doc.id, name: doc.name });
        } else if (data.action === google.picker.Action.CANCEL) {
          res(null);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

export async function pickFolder() {
  const tk = await token();
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise((res) => gapi.load('picker', res));
  return new Promise((res) => {
    const folders = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setMimeTypes('application/vnd.google-apps.folder');
    const picker = new google.picker.PickerBuilder()
      .setOAuthToken(tk)
      .setDeveloperKey(CONFIG.googleApiKey)
      .setAppId(appId())
      .setLocale('ko')
      .addView(folders)
      .setTitle('데이터 파일을 둘 폴더 고르기')
      .setCallback((data) => {
        if (data.action === google.picker.Action.PICKED) {
          const f = data.docs[0];
          res({ id: f.id, name: f.name });
        } else if (data.action === google.picker.Action.CANCEL) {
          res(null);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

function setFile(id, name) {
  drive.fileId = id;
  drive.fileName = name;
  try { localStorage.setItem(LS_FILE, JSON.stringify({ id, name })); } catch {}
  emitDrive(`파일 연결됨: ${name}`);
}

export function restoreFile() {
  try {
    const f = JSON.parse(localStorage.getItem(LS_FILE) || 'null');
    if (f) { drive.fileId = f.id; drive.fileName = f.name; return true; }
  } catch {}
  return false;
}

export async function createFile(name = DEFAULT_FILENAME, folderId = null) {
  const tk = await token();
  const upload = async (parents) => {
    const meta = { name, mimeType: 'application/json', ...(parents ? { parents } : {}) };
    const body = new FormData();
    body.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    body.append('file', new Blob([JSON.stringify(state.data, null, 1)], { type: 'application/json' }));
    return fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,parents', {
      method: 'POST', headers: { Authorization: `Bearer ${tk}` }, body,
    });
  };
  let r = await upload(folderId ? [folderId] : null);
  let movedToRoot = false;
  if (!r.ok && folderId) {
    r = await upload(null);
    movedToRoot = true;
  }
  if (!r.ok) throw new Error(`파일을 만들지 못했습니다 (${r.status})`);
  const f = await r.json();
  setFile(f.id, f.name);
  drive.lastModified = f.modifiedTime;
  return { ...f, movedToRoot };
}

async function meta() {
  const tk = await token();
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${drive.fileId}?fields=modifiedTime,name`, {
    headers: { Authorization: `Bearer ${tk}` },
  });
  if (!r.ok) throw new Error(`파일 정보를 읽지 못했습니다 (${r.status})`);
  return r.json();
}

export async function pull({ merge, interactive = true }) {
  if (!drive.fileId) throw new Error('먼저 파일을 고르세요.');
  const tk = await token({ interactive });
  drive.busy = true; emitDrive('불러오는 중…');
  try {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${drive.fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${tk}` },
    });
    if (r.status === 404) throw new Error('앱이 이 파일을 열 권한이 없습니다 (404). 설정 → 드라이브 파일 고르기로 다시 선택해 주세요.');
    if (!r.ok) throw new Error(`파일을 읽지 못했습니다 (${r.status})`);
    const incoming = await r.json();
    const info = await meta();
    drive.lastModified = info.modifiedTime;
    const result = merge(incoming);
    emitDrive(`불러옴 (${new Date(info.modifiedTime).toLocaleString('ko-KR')})`);
    return result;
  } finally {
    drive.busy = false; emitDrive();
  }
}

export async function push({ merge, force = false, interactive = true } = {}) {
  if (!drive.fileId) throw new Error('먼저 파일을 고르세요.');
  const tk = await token({ interactive });
  drive.busy = true; emitDrive('저장 중…');
  try {
    if (!force) {
      const info = drive.lastModified ? await meta() : null;
      if (!info || info.modifiedTime !== drive.lastModified) {
        emitDrive('다른 기기의 변경을 먼저 합치는 중…');
        await pull({ merge, interactive: false });
      }
    }
    const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${drive.fileId}?uploadType=media&fields=modifiedTime`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(state.data, null, 1),
    });
    if (!r.ok) throw new Error(`저장하지 못했습니다 (${r.status})`);
    const info = await r.json();
    drive.lastModified = info.modifiedTime;
    state.dirty = false;
    emitDrive(`드라이브에 저장됨 (${new Date(info.modifiedTime).toLocaleTimeString('ko-KR')})`);
    return info;
  } finally {
    drive.busy = false; emitDrive();
  }
}
