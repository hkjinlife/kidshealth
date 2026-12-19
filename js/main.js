// 앱 시작점: 화면 핀치줌·더블탭 확대 원천 차단, 데이터 부팅, 영구 자동 동기화 연결
import { state, boot, onChange, save, saveUI, applyIncoming } from './store.js';
import { render, toast } from './views.js?v=21';
import * as gd from './gdrive.js';

/* ---------- iOS Safari / PWA 핀치 줌 & 더블탭 확대 원천 차단 ---------- */
['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
});

document.addEventListener('touchmove', (e) => {
  if (e.touches && e.touches.length > 1) {
    e.preventDefault();
  }
}, { passive: false });

let lastTouchEndAt = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouchEndAt <= 300 && e.cancelable) {
    if (!e.target?.closest('button, a, input, select, textarea, label')) {
      e.preventDefault();
    }
  }
  lastTouchEndAt = now;
}, { passive: false });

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
    saveStateEl.textContent = '자동 저장 중…';
    if (statusDotEl) statusDotEl.className = 'status-dot dirty';
  } else if (gd.isPermanentMode()) {
    saveStateEl.textContent = gd.drive.authError ? '암호 재확인 필요' : '실시간 동기화';
    if (statusDotEl) statusDotEl.className = gd.drive.authError ? 'status-dot dirty' : 'status-dot';
  } else if (gd.drive.fileId) {
    saveStateEl.textContent = gd.needsLogin() ? '재동기화 필요' : '드라이브 동기화';
    if (statusDotEl) statusDotEl.className = gd.needsLogin() ? 'status-dot dirty' : 'status-dot';
  } else {
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    saveStateEl.textContent = state.fileHandle ? '로컬 연결됨' : (isLocal ? '로컬 미리보기' : '잠금 상태');
    if (statusDotEl) statusDotEl.className = (state.fileHandle || isLocal) ? 'status-dot' : 'status-dot locked';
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
        else toast(`저장 실패: ${e.message}`);
      });
  }, 2500);
}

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
      if (gd.isPermanentMode()) {
        state.ui.view = 'settings';
        render();
        toast('설정 탭에서 접속 암호를 다시 확인해 주세요.');
        return;
      }
      await gd.connect();
      paintSyncBtn();
      if (state.dirty) {
        await gd.push({ merge: mergeIncoming, interactive: false });
      } else {
        await gd.pull({ merge: mergeIncoming, interactive: false });
      }
      render();
      toast('동기화 완료');
    } catch (e) { toast(e.message); }
  });
}

if (pullBtn) {
  pullBtn.addEventListener('click', async () => {
    try {
      await gd.pull({ merge: mergeIncoming, interactive: true });
      paintSyncBtn();
      render();
      toast('최신 기록을 동기화했습니다.');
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
        toast('즉시 저장 완료');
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

// 발열·홈 탭 열람 중일 때 30초마다 경과 시간·카운트다운 갱신 (입력칸·모달 열람 중에는 방해하지 않음)
setInterval(() => {
  const modalOpen = !!document.getElementById('modalRoot')?.children?.length;
  if ((state.ui.view === 'fever' || state.ui.view === 'home') && !modalOpen && !document.activeElement?.matches('input, select, textarea')) {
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
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    } else {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }
})();
