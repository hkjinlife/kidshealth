// 앱 시작점: 데이터 부팅, 구글 드라이브 3초 자동 동기화, 탭 전환 연결
import { state, boot, onChange, save, saveUI, applyIncoming } from './store.js';
import { render, toast } from './views.js';
import * as gd from './gdrive.js';

const saveStateEl = document.getElementById('saveState');
const syncBtn = document.getElementById('syncBtn');
const pullBtn = document.getElementById('pullBtn');
const saveBtn = document.getElementById('saveBtn');

function paintSaveState() {
  if (!saveStateEl) return;
  if (gd.drive.busy) {
    saveStateEl.textContent = gd.drive.status;
    saveStateEl.className = 'save-state';
    return;
  }
  if (state.dirty) {
    saveStateEl.textContent = '저장 대기 중';
    saveStateEl.className = 'save-state dirty';
  } else if (gd.drive.fileId) {
    saveStateEl.textContent = '구글 드라이브 저장됨';
    saveStateEl.className = 'save-state saved';
  } else {
    saveStateEl.textContent = state.fileHandle ? '로컬 파일 저장됨' : '기기에 임시 저장됨';
    saveStateEl.className = 'save-state saved';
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

// 상단 탭 전환
document.querySelectorAll('#tabs .tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.ui.view = btn.dataset.view;
    saveUI();
    render();
  });
});

// 동기화(권한 재연결) 버튼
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

// 새로고침(풀) 버튼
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

// 수동 저장 버튼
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

// 앱이 다시 화면 앞으로 올라올 때 최신 내용 확인
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && gd.drive.fileId) {
    paintSyncBtn();
    if (gd.hasValidToken() && !state.dirty && !gd.drive.busy) {
      gd.pull({ merge: mergeIncoming, interactive: false }).then(render).catch(() => paintSyncBtn());
    }
  }
});

// 초기 구동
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
