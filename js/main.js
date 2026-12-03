// 앱 시작점: 데이터 부팅, 구글 드라이브 3초 자동 동기화, 모바일 하단/데스크톱 상단 탭 전환 연결
import { state, boot, onChange, save, saveUI, applyIncoming } from './store.js';
import { render, toast } from './views.js';
import * as gd from './gdrive.js';

const saveStateEl = document.getElementById('saveState');
const statusDotEl = document.getElementById('statusDot');
const syncBtn = document.getElementById('syncBtn');
const pullBtn = document.getElementById('pullBtn');
const saveBtn = document.getElementById('saveBtn');

function paintSaveState() {
  if (!saveStateEl) return;
  if (gd.drive.busy) {
    saveStateEl.textContent = gd.drive.status;
    if (statusDotEl) statusDotEl.className = 'status-dot dirty';
    return;
  }
  if (state.dirty) {
    saveStateEl.textContent = '자동 저장 대기 중…';
    if (statusDotEl) statusDotEl.className = 'status-dot dirty';
  } else if (gd.drive.fileId) {
    saveStateEl.textContent = '구글 드라이브 실시간 동기화됨';
    if (statusDotEl) statusDotEl.className = 'status-dot';
  } else {
    saveStateEl.textContent = state.fileHandle ? '로컬 파일 연결됨' : '기기 임시 보관 (드라이브 미연결)';
    if (statusDotEl) statusDotEl.className = 'status-dot';
  }
}

function paintSyncBtn() {
  if (!syncBtn) return;
  syncBtn.hidden = !gd.needsLogin();
}

const mergeIncoming = (incoming) => applyIncoming(incoming, { mode: 'merge' });
let pushTimer = null;

function scheduleDrivePush() {
  if (!gd.drive.fileId || state.ui.autoSync === false) return;
  if (gd.needsLogin()) { paintSyncBtn(); return; }
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    gd.push({ merge: mergeIncoming, interactive: false })
      .then(render)
      .catch((e) => {
        if (e.name === 'NeedLogin') paintSyncBtn();
        else toast(`드라이브 저장 실패: ${e.message}`);
      });
  }, 3000);
}

// 데스크톱 상단 탭 & 모바일 하단 탭 모두 바인딩
document.querySelectorAll('#topTabs [data-view], #bottomTabs [data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.ui.view = btn.dataset.view;
    saveUI();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

if (syncBtn) {
  syncBtn.addEventListener('click', async () => {
    try {
      await gd.connect();
      paintSyncBtn();
      if (state.dirty) {
        await gd.push({ merge: mergeIncoming, interactive: false });
      } else {
        await gd.pull({ merge: mergeIncoming, interactive: false });
      }
      render();
      toast('구글 드라이브와 동기화되었습니다.');
    } catch (e) { toast(e.message); }
  });
}

if (pullBtn) {
  pullBtn.addEventListener('click', async () => {
    try {
      await gd.pull({ merge: mergeIncoming, interactive: true });
      paintSyncBtn();
      render();
      toast('드라이브 최신 내용을 불러왔습니다.');
    } catch (e) { toast(e.message); }
  });
}

if (saveBtn) {
  saveBtn.addEventListener('click', async () => {
    try {
      if (gd.drive.fileId) {
        await gd.push({ merge: mergeIncoming, interactive: true });
        paintSyncBtn();
        render();
        toast('구글 드라이브에 즉시 저장했습니다.');
      } else {
        const msg = await save();
        toast(msg);
      }
    } catch (e) { toast(e.message); }
  });
}

onChange(() => {
  paintSaveState();
  render();
  if (state.dirty) scheduleDrivePush();
});

gd.onDriveChange(() => {
  paintSaveState();
  paintSyncBtn();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && gd.drive.fileId) {
    paintSyncBtn();
    if (gd.hasValidToken() && !state.dirty && !gd.drive.busy) {
      gd.pull({ merge: mergeIncoming, interactive: false }).then(render).catch(() => paintSyncBtn());
    }
  }
});

// 발열 탭 열람 중일 때 30초마다 남은 카운트다운(분) 갱신 (단, 사용자가 입력칸에 포커스 중이면 방해하지 않음)
setInterval(() => {
  if (state.ui.view === 'fever' && !document.activeElement?.matches('input, select, textarea')) {
    render();
  }
}, 30000);

(async function init() {
  gd.preload();
  gd.restoreFile();
  await boot();
  paintSaveState();
  paintSyncBtn();
  render();

  if (gd.drive.fileId && gd.hasValidToken()) {
    gd.pull({ merge: mergeIncoming, interactive: false })
      .then(render)
      .catch(() => paintSyncBtn());
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
