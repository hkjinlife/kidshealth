// 토스 · 애플 건강 스타일 에디토리얼 UI 렌더링 및 팝업(바텀시트) 인터랙션 모듈
// 이모지 0건 · 1.9px 단색 라인 SVG · 파스텔 2글자 배지(.brand-ava) · 무테 소프트 카드 · 2단 가로 리스트
import {
  state, saveUI, today, localDateTimeValue, touch,
  upsertRecord, softDeleteRecord, latestWeightKg,
  exportFile, importFile, connectFile, canUseFileSystem, uid, applyIncoming, clearDeviceCache,
} from './store.js';
import * as gd from './gdrive.js';
import { CONFIG } from './config.js';
import {
  formatAgeLabel, buildChildCheckups, buildChildVaccinations,
  buildFluSeasonStatus, COMBO_BUNDLES, ageMonthsOn, diffDaysISO, addMonthsISO,
} from './schedule.js';
import { enrichGrowthRows, buildGrowthReferenceCurve } from './growth.js';
import {
  ANTIPYRETICS, VISIBLE_DRUG_KEYS, calcDrugDose, classifyTemp,
  analyzeMedicationStatus, analyzeFeverSummary,
} from './fever.js?v=21';
import {
  emState, fetchEmergencyInfo, searchEmergencyInfo, clearEmergencySearch,
  buildNavLinks, getCurrentGps,
} from './emergency.js';
import { exportHealthReportPdf } from './pdf.js';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modalRoot');
const toastEl = document.getElementById('toast');
const titleEl = document.getElementById('appTitle');

let activeChart = null;
let tempInputDraft = '38.2';
let weightOverrideDraft = {};
let toastTimer = null;

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

function destroyChart() {
  if (activeChart) {
    activeChart.destroy();
    activeChart = null;
  }
}

/* ---------- 1.9px 단색 라인 SVG 아이콘 세트 ---------- */
const SVG = {
  lock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="11" width="15" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  therm: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0z"/><path d="M12 11v5"/></svg>',
  trend: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M16 7h5v5"/></svg>',
  chart: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M4 19h16"/><path d="M7 15v-5"/><path d="M12 15V7"/><path d="M17 15v-8"/></svg>',
  list: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M8 6h12"/><path d="M8 12h12"/><path d="M8 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>',
  doc: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
  hosp: '<svg class="action-svg" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>',
  shield: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M12 3l7.5 3.5v5c0 4.8-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.7-7.5-9.5v-5L12 3z"/><path d="M9 12.2l2.1 2.1 4.2-4.3"/></svg>',
  sliders: '<svg class="action-svg" viewBox="0 0 24 24"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/></svg>',
  calc: '<svg class="action-svg" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 7h8"/><path d="M8 12h2"/><path d="M14 12h2"/><path d="M8 16h2"/><path d="M14 16h2"/></svg>',
  backup: '<svg class="action-svg" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M8 11l4 4 4-4"/><path d="M4 19h16"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted);flex-shrink:0;"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  nav: '<svg viewBox="0 0 24 24"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>',
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
};

function actionPillHtml(id, iconSvg, label) {
  return `<button type="button" class="action-pill" id="${id}">
    <span class="action-pill-left">${iconSvg}<span>${esc(label)}</span></span>
    <span class="bank-chev">›</span>
  </button>`;
}

/* ---------- 공통 팝업 · 모바일 바텀시트 모달 ---------- */
let activeModalClose = null;

export function closeModal() {
  if (activeModalClose) {
    activeModalClose();
    activeModalClose = null;
  } else if (modalRoot) {
    modalRoot.innerHTML = '';
  }
}

function openHealthModal({ title, subtitle = '', subtitleHtml = '', size = '', bodyHtml = '', onMount = null, onClose = null }) {
  closeModal();
  const root = modalRoot || document.body;
  const box = document.createElement('div');
  box.className = 'modal-backdrop';
  const subBlock = subtitleHtml
    ? `<div class="modal-sub">${subtitleHtml}</div>`
    : (subtitle ? `<div class="modal-sub">${esc(subtitle)}</div>` : '');
  box.innerHTML = `<div class="modal${size ? ` ${size}` : ''}" role="dialog" aria-modal="true">
    <div class="modal-head">
      <div style="min-width:0;">
        <h2>${esc(title)}</h2>
        ${subBlock}
      </div>
      <button type="button" class="btn btn-quiet" data-hm-close aria-label="닫기" style="padding:4px 10px;font-size:16px">✕</button>
    </div>
    <div class="modal-body">${bodyHtml}</div>
  </div>`;
  root.appendChild(box);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    if (onClose) {
      try { onClose(); } catch {}
    }
    box.remove();
    if (activeModalClose === close) activeModalClose = null;
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  box.querySelectorAll('[data-hm-close]').forEach((b) => { b.onclick = close; });
  activeModalClose = close;

  const api = { box, close, q: (sel) => box.querySelector(sel), qa: (sel) => box.querySelectorAll(sel) };
  if (onMount) onMount(api);
  return api;
}

/* ---------- 자녀 선택 및 헤더 동기화 ---------- */
function activeSingleChild() {
  const kids = state.data?.children || [];
  if (!kids.length) return null;
  return kids.find((c) => c.id === state.ui.child) || kids[0];
}

function visibleChildren() {
  const kids = state.data?.children || [];
  if (state.ui.child === 'all') return kids;
  return kids.filter((c) => c.id === state.ui.child);
}

function shortAgeCompact(birthIso, todayIso) {
  const lbl = formatAgeLabel(birthIso, todayIso);
  return lbl.replace(/\s*\(\d+개월\)/, '');
}

function latestGrowthComposite(gRows) {
  if (!gRows || !gRows.length) return null;
  const rev = [...gRows].reverse();
  const lastAny = rev[0];
  const hRow = rev.find((r) => Number(r.heightCm) > 0) || null;
  const wRow = rev.find((r) => Number(r.weightKg) > 0) || null;
  const hcRow = rev.find((r) => Number(r.headCm) > 0) || null;
  const bmiRow = rev.find((r) => Number(r.bmiCalcVal) > 0) || null;
  return {
    date: lastAny.date,
    months: lastAny.months,
    source: lastAny.source,
    heightCm: hRow?.heightCm ?? null,
    heightDate: hRow?.date ?? '',
    weightKg: wRow?.weightKg ?? null,
    weightDate: wRow?.date ?? '',
    headCm: hcRow?.headCm ?? null,
    bmiCalcVal: bmiRow?.bmiCalcVal ?? null,
    heightVelocity: hRow?.heightVelocity ?? null,
    pct: {
      height: hRow?.pct?.height ?? null,
      weight: wRow?.pct?.weight ?? null,
      head: hcRow?.pct?.head ?? null,
      bmi: bmiRow?.pct?.bmi ?? null,
    },
  };
}

export function isAppUnlocked() {
  const isLocalDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  return !!(gd.drive.fileId || state.fileHandle || isLocalDev);
}

export function renderHeaderControls() {
  const unlocked = isAppUnlocked();
  if (titleEl) {
    titleEl.textContent = unlocked ? (state.data?.settings?.appTitle || '건강수첩') : '건강수첩';
  }

  const actionsWrap = document.getElementById('headerActions');
  const sw = document.getElementById('childSwitch');
  const topNav = document.getElementById('topTabs');
  const botNav = document.getElementById('bottomTabs');
  const saveBtn = document.getElementById('saveBtn');
  const pullBtn = document.getElementById('pullBtn');

  if (!unlocked) {
    if (actionsWrap) actionsWrap.style.display = 'none';
    if (topNav) topNav.style.display = 'none';
    if (botNav) botNav.style.display = 'none';
    if (saveBtn) saveBtn.hidden = true;
    if (pullBtn) pullBtn.hidden = true;
    return;
  }

  if (actionsWrap) actionsWrap.style.display = '';
  if (topNav) topNav.style.display = '';
  if (botNav) botNav.style.display = '';
  if (saveBtn) saveBtn.hidden = !state.dirty;
  if (pullBtn) pullBtn.hidden = !gd.drive.fileId;

  const kids = state.data?.children || [];
  const singleOnlyView = state.ui.view === 'fever' || state.ui.view === 'growth';
  const effectiveChildId = singleOnlyView ? (activeSingleChild()?.id || 'all') : state.ui.child;

  if (sw && state.data) {
    const pills = [];
    if (!singleOnlyView && kids.length > 1) {
      pills.push(`<button type="button" data-child="all" class="${state.ui.child === 'all' ? 'is-active' : ''}">통합</button>`);
    }
    kids.forEach((c) => {
      const isAct = effectiveChildId === c.id;
      pills.push(`<button type="button" data-child="${esc(c.id)}" class="${isAct ? 'is-active' : ''}">${esc(c.shortName || c.name)}</button>`);
    });
    sw.innerHTML = pills.join('');
    sw.querySelectorAll('button').forEach((btn) => {
      btn.onclick = () => {
        state.ui.child = btn.dataset.child;
        saveUI();
        render();
      };
    });
  }

  document.querySelectorAll('#topTabs .tab, #bottomTabs .bnav-item').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.view === state.ui.view);
  });
}

export function switchView(view, childId = null) {
  state.ui.view = view;
  if (childId) state.ui.child = childId;
  saveUI();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==========================================================================
   미로그인 잠금 게이트 (방식 B 부부 전용 접속 암호, 개인정보 노출 0%)
   ========================================================================== */
function renderLockedGate() {
  const defUrl = CONFIG.defaultWorkerUrl || '';
  appEl.innerHTML = `
    <div class="card lock-gate">
      <div style="text-align:center;margin-bottom:20px;">
        <div class="brand-ava tone-navy" style="margin:0 auto 12px;">${SVG.lock}</div>
        <h2 style="font-size:18px;margin-bottom:6px;">건강수첩 잠금 해제</h2>
        <div class="muted">부부 전용 접속 암호를 입력하면 영구 자동 동기화됩니다.</div>
      </div>

      <form id="gatePassForm">
        <label class="field">접속 암호
          <input type="password" id="gatePassInput" placeholder="접속 암호 입력" autocomplete="current-password">
        </label>
        <button type="submit" class="btn btn-primary" style="width:100%;padding:12px;" id="gateUnlockBtn">
          잠금 해제
        </button>
      </form>

      <details class="more" style="margin-top:14px;">
        <summary>중계 주소 확인 · 다른 연결 방식</summary>
        <div style="padding-top:10px;display:flex;flex-direction:column;gap:8px;">
          <label class="field" style="margin:0;">중계기(Cloudflare Worker) 주소
            <input type="url" id="gateWorkerUrl" value="${esc(defUrl)}" placeholder="https://...workers.dev">
          </label>
          ${gd.isConfigured() ? '<button type="button" class="btn" id="gatePickDriveBtn">기존 구글 계정 로그인 (파일 선택)</button>' : ''}
          ${canUseFileSystem ? '<button type="button" class="btn" id="gateLocalBtn">맥 로컬 JSON 파일 열기</button>' : ''}
        </div>
      </details>
    </div>
  `;

  document.getElementById('gatePassForm').onsubmit = async (e) => {
    e.preventDefault();
    const pass = document.getElementById('gatePassInput').value.trim();
    const wUrl = document.getElementById('gateWorkerUrl')?.value?.trim() || defUrl;
    const btn = document.getElementById('gateUnlockBtn');
    if (!pass) { toast('접속 암호를 입력해 주세요.'); return; }
    btn.disabled = true;
    btn.textContent = '연결 중…';
    try {
      await gd.connectWithPasscode({
        workerUrl: wUrl,
        passcode: pass,
        merge: (inc) => applyIncoming(inc, { mode: 'replace', preferIncoming: true }),
      });
      toast('영구 자동 동기화가 연결되었습니다.');
      render();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
      btn.textContent = '잠금 해제';
    }
  };

  const gatePickBtn = document.getElementById('gatePickDriveBtn');
  if (gatePickBtn) {
    gatePickBtn.onclick = async () => {
      try {
        const picked = await gd.pickFile();
        if (picked) {
          await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'replace', preferIncoming: true }) });
          toast('구글 드라이브 파일이 연결되었습니다.');
          render();
        }
      } catch (e) { toast(e.message); }
    };
  }

  const locBtn = document.getElementById('gateLocalBtn');
  if (locBtn) {
    locBtn.onclick = async () => {
      try {
        await connectFile({ create: false });
        render();
      } catch (e) { toast(e.message); }
    };
  }
}

export function render() {
  if (!state.data) return;
  destroyChart();
  renderHeaderControls();

  if (!isAppUnlocked()) {
    renderLockedGate();
    return;
  }

  const v = state.ui.view;
  if (v === 'home') renderHome();
  else if (v === 'schedule') renderSchedule();
  else if (v === 'fever') renderFever();
  else if (v === 'growth') renderGrowth();
  else if (v === 'emergency') renderEmergency();
  else if (v === 'settings') renderSettings();
  else renderHome();
}

/* ==========================================================================
   공통 도메인 배지 · 상태 헬퍼
   ========================================================================== */
function compactDueBadge(item) {
  if (item.kind === 'flu') {
    return item.status === 'done'
      ? '<span class="badge badge-good">완료</span>'
      : '<span class="badge badge-good">무료 대상</span>';
  }
  if (item.stateCode === 'done') return '<span class="badge badge-good">완료</span>';
  if (item.urgent) return `<span class="badge badge-bad">D-${item.daysToEnd}</span>`;
  if (item.stateCode === 'open') {
    return item.kind === 'checkup'
      ? `<span class="badge badge-info">D-${item.daysToEnd}</span>`
      : '<span class="badge badge-info">접종 시기</span>';
  }
  if (item.stateCode === 'overdue') return '<span class="badge badge-warn">권장</span>';
  if (item.stateCode === 'expired') return '<span class="badge badge-muted">기간 경과</span>';
  return `<span class="badge badge-muted">D-${item.daysToStart}</span>`;
}

function scheduleAvaMeta(item) {
  if (item.kind === 'flu') return { text: '독감', tone: 'green' };
  if (item.kind === 'checkup') {
    return item.type === 'dental'
      ? { text: '구강', tone: 'indigo' }
      : { text: '검진', tone: 'teal' };
  }
  return { text: '접종', tone: 'blue' };
}

function scheduleSubText(item, { showChild = false } = {}) {
  const prefix = showChild && item.childName ? `${item.childName} · ` : '';
  if (item.kind === 'flu') {
    if (item.status === 'done') {
      return `(${prefix}${[item.date, item.clinic].filter(Boolean).join(' · ') || '접종 완료'})`;
    }
    return `(${prefix}${item.startDate} ~ ${item.endDate})`;
  }
  if (item.stateCode === 'done') {
    const parts = [item.date, item.clinic, item.vaccineName || item.result].filter(Boolean);
    return `(${prefix}${parts.length ? parts.join(' · ') : item.ageLabel})`;
  }
  const range = item.kind === 'checkup'
    ? `${item.periodStart} ~ ${item.periodEnd}`
    : `${item.startDate} ~ ${item.endDate}`;
  return `(${prefix}${item.ageLabel} · ${range})`;
}

function nmcKeyExpiryBannerHtml(todayIso) {
  const exp = (state.data?.settings?.nmcKeyExpiresAt || '').trim();
  if (!exp) return '';
  const left = diffDaysISO(todayIso, exp);
  if (left > 45) return '';
  if (left < 0) {
    return `<div class="notice danger" style="margin-bottom:14px;">공공데이터 인증키 만료됨 (${esc(exp)}) · 설정 탭에서 기간 연장을 반영해 주세요.</div>`;
  }
  return `<div class="notice warn" style="margin-bottom:14px;">공공데이터 인증키 만료 D-${left} (${esc(exp)})</div>`;
}

function collectDueNowItems(child, todayIso) {
  const checkups = buildChildCheckups(child, state.data, todayIso);
  const vaccs = buildChildVaccinations(child, state.data, todayIso);
  const flu = buildFluSeasonStatus(child, state.data, todayIso);

  const openCheckups = checkups.filter((x) => x.stateCode === 'open');
  const dueVaccs = vaccs.filter((x) => x.stateCode === 'open' || x.stateCode === 'overdue');
  const dueFlu = (flu?.doses || [])
    .filter((d) => d.status !== 'done' && todayIso >= d.startDate && todayIso <= d.endDate)
    .map((d) => ({
      ...d,
      childId: child.id,
      childName: child.shortName || child.name,
      title: `절기 독감 ${d.dose}차`,
      kind: 'flu',
      stateCode: 'open',
      urgent: false,
    }));

  return { checkups, vaccs, flu, openCheckups, dueVaccs, dueFlu };
}

function scheduleRowHtml(item, { showChild = false } = {}) {
  const ava = scheduleAvaMeta(item);
  const attr = item.kind === 'checkup'
    ? `data-edit-checkup="${esc(item.id)}"`
    : (item.kind === 'flu' ? `data-toggle-flu="${esc(item.id)}"` : `data-edit-vacc="${esc(item.id)}"`);
  return `
    <button type="button" class="asset-row-item" ${attr}>
      <div class="asset-row-left">
        <div class="brand-ava sm tone-${ava.tone}">${ava.text}</div>
        <div class="asset-title-stack">
          <div class="asset-main-name">${esc(item.title)}</div>
          <div class="asset-sub-org">${esc(scheduleSubText(item, { showChild }))}</div>
        </div>
      </div>
      <div class="asset-row-right">
        ${compactDueBadge(item)}
        <span class="bank-chev">›</span>
      </div>
    </button>
  `;
}

/* ==========================================================================
   1. 홈 탭 (다크 네이비 히어로 요약 + 토스형 2단 일정 리스트 + 하단 유틸리티 바)
   ========================================================================== */
function renderHome() {
  const todayIso = today();
  const kids = visibleChildren();
  const allKids = state.data.children || [];
  const parts = [];

  const keyBanner = nmcKeyExpiryBannerHtml(todayIso);
  if (keyBanner) parts.push(keyBanner);

  // 최근 6시간 내 발열·투약 활성 알림 스트립 (6시간 경과 시 자동 숨김)
  allKids.forEach((c) => {
    const fSum = analyzeFeverSummary(c.id, state.data.feverLogs);
    const wKg = latestWeightKg(c.id) || 10;
    const mSum = analyzeMedicationStatus(c.id, state.data.medLogs, wKg, Date.now(), c.birthDate, todayIso);
    const recentTemp = fSum.latest && (Date.now() - fSum.latest.ms < 6 * 3600000);
    if (recentTemp || mSum.hasRecent) {
      const crossNote = mSum.last
        ? (mSum.crossReady ? '교차 가능' : `교차 ${mSum.crossRemainLabel}`)
        : '';
      const isFever = fSum.latest?.tempC >= 38.0;
      const summaryParts = [
        recentTemp ? `${fSum.latest.tempC.toFixed(1)}°C (${fSum.latestElapsed})` : '',
        mSum.last ? `${mSum.last.productName} ${mSum.elapsedLabel}${crossNote ? ` · ${crossNote}` : ''}` : '',
      ].filter(Boolean).join(' · ');

      parts.push(`
        <button type="button" class="sold-strip tap" data-jump-fever="${esc(c.id)}">
          <div class="asset-row-left">
            <div class="brand-ava sm tone-${isFever ? 'rose' : 'blue'}">${recentTemp ? '체온' : '투약'}</div>
            <div class="asset-title-stack">
              <div class="asset-main-name">${esc(c.name)} 실시간 모니터링</div>
              <div class="asset-sub-org">(${esc(summaryParts)})</div>
            </div>
          </div>
          <div class="asset-row-right">
            <span class="badge ${isFever ? 'badge-bad' : 'badge-info'}">열기</span>
            <span class="bank-chev">›</span>
          </div>
        </button>
      `);
    }
  });

  // 자녀별 집계
  const kidSummaries = kids.map((c) => {
    const ageStr = shortAgeCompact(c.birthDate, todayIso);
    const gRows = enrichGrowthRows(c, state.data.growth);
    const lastG = latestGrowthComposite(gRows);
    const dueBundle = collectDueNowItems(c, todayIso);
    const totalItems = dueBundle.checkups.filter((x) => x.stateCode !== 'expired').length
      + dueBundle.vaccs.filter((x) => x.stateCode !== 'expired').length;
    const doneItems = dueBundle.checkups.filter((x) => x.stateCode === 'done').length
      + dueBundle.vaccs.filter((x) => x.stateCode === 'done').length;
    const totalPct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;
    const dueList = [...dueBundle.openCheckups, ...dueBundle.dueVaccs, ...dueBundle.dueFlu];
    const nextUpcoming = [
      ...dueBundle.checkups.filter((x) => x.stateCode === 'upcoming'),
      ...dueBundle.vaccs.filter((x) => x.stateCode === 'upcoming'),
    ].sort((a, b) => (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate))[0] || null;
    return { child: c, ageStr, lastG, totalItems, doneItems, totalPct, dueList, nextUpcoming };
  });

  const combinedDue = kidSummaries.flatMap((ks) => ks.dueList);
  const allTotal = kidSummaries.reduce((s, x) => s + x.totalItems, 0);
  const allDone = kidSummaries.reduce((s, x) => s + x.doneItems, 0);
  const allPct = allTotal ? Math.round((allDone / allTotal) * 100) : 0;

  // 1. 에디토리얼 히어로 카드
  if (kidSummaries.length >= 2) {
    const [k1, k2] = kidSummaries;
    const boxHtml = (ks) => {
      const hw = ks.lastG
        ? `${ks.lastG.heightCm ? `${ks.lastG.heightCm}cm` : '-'} · ${ks.lastG.weightKg ? `${ks.lastG.weightKg}kg` : '-'}`
        : '계측 대기';
      const pctTxt = ks.lastG && (ks.lastG.pct?.height || ks.lastG.pct?.weight)
        ? `키 ${ks.lastG.pct.height ?? '-'}p · 체중 ${ks.lastG.pct.weight ?? '-'}p`
        : `완료 ${ks.doneItems}/${ks.totalItems}건 (${ks.totalPct}%)`;
      return `
        <div class="wh-box tap" data-jump-growth="${esc(ks.child.id)}" role="button" tabindex="0">
          <div class="wh-box-top">
            <div class="wh-kicker">${esc(ks.child.name)}</div>
            <span class="wh-rate-badge info">${esc(ks.ageStr)}</span>
          </div>
          <div class="wh-num">${esc(hw)}</div>
          <div class="wh-exact">${esc(pctTxt)}</div>
        </div>
      `;
    };
    parts.push(`
      <section class="wealth-hero">
        <div class="wh-main">
          <div class="wh-kicker">건강 일정 요약</div>
          <div class="wh-val">${combinedDue.length > 0 ? `지금 챙길 일정 ${combinedDue.length}건` : '필수 일정 모두 완료'}</div>
          <div class="wh-sub">국가 접종 · 영유아검진 ${allDone} / ${allTotal}건 완료 (${allPct}%)</div>
        </div>
        ${boxHtml(k1)}
        ${boxHtml(k2)}
      </section>
    `);
  } else if (kidSummaries.length === 1) {
    const ks = kidSummaries[0];
    const hw = ks.lastG
      ? `${ks.lastG.heightCm ? `${ks.lastG.heightCm}cm` : '-'} · ${ks.lastG.weightKg ? `${ks.lastG.weightKg}kg` : '-'}`
      : '계측 기록 없음';
    parts.push(`
      <section class="wealth-hero">
        <div class="wh-main">
          <div class="wh-kicker">${esc(ks.child.name)} · ${esc(ks.ageStr)}</div>
          <div class="wh-val">${esc(hw)}</div>
          <div class="wh-sub">${ks.lastG ? `최근 계측일 ${esc(ks.lastG.date)}` : '성장 탭에서 계측치를 기록하세요'}</div>
        </div>
        <div class="wh-box tap" data-jump-growth="${esc(ks.child.id)}" role="button" tabindex="0">
          <div class="wh-box-top">
            <div class="wh-kicker">신체 백분위</div>
            <span class="wh-rate-badge up">${ks.lastG?.pct?.height ? `${ks.lastG.pct.height}p` : '-'}</span>
          </div>
          <div class="wh-num">키 ${ks.lastG?.pct?.height ?? '-'}p · 체중 ${ks.lastG?.pct?.weight ?? '-'}p</div>
          <div class="wh-exact">표준 성장곡선 확인</div>
        </div>
        <div class="wh-box tap" data-jump-sched="${esc(ks.child.id)}" role="button" tabindex="0">
          <div class="wh-box-top">
            <div class="wh-kicker">접종 · 검진</div>
            <span class="wh-rate-badge info">${ks.totalPct}%</span>
          </div>
          <div class="wh-num">${ks.doneItems} / ${ks.totalItems}건 완료</div>
          <div class="wh-exact">${ks.dueList.length > 0 ? `지금 챙길 항목 ${ks.dueList.length}건` : '현재 밀린 일정 없음'}</div>
        </div>
      </section>
    `);
  }

  // 2. 지금 챙길 일정 카드 (토스형 1~2열 2단 리스트)
  const upcomingFallbacks = kidSummaries.map((ks) => ks.nextUpcoming).filter(Boolean);
  parts.push(`
    <section class="card">
      <div class="card-head">
        <div style="display:flex;align-items:center;gap:8px;">
          <h2>${combinedDue.length > 0 ? '지금 챙길 일정' : '다가오는 다음 일정'}</h2>
          <span class="chip">${combinedDue.length > 0 ? `${combinedDue.length}건` : `${upcomingFallbacks.length}건`}</span>
        </div>
        <button type="button" class="btn btn-sm btn-quiet" id="homeGoScheduleBtn">전체 일정 ›</button>
      </div>
      ${combinedDue.length > 0
        ? `<div class="asset-list-grid ${combinedDue.length === 1 ? 'single-col' : ''}">
            ${combinedDue.slice(0, 8).map((it) => scheduleRowHtml(it, { showChild: kids.length > 1 })).join('')}
          </div>`
        : (upcomingFallbacks.length > 0
          ? `<div class="asset-list-grid ${upcomingFallbacks.length === 1 ? 'single-col' : ''}">
              ${upcomingFallbacks.map((it) => scheduleRowHtml(it, { showChild: kids.length > 1 })).join('')}
            </div>`
          : '<div class="muted">예정된 필수 접종 · 검진이 모두 완료되었습니다.</div>')}
    </section>
  `);

  // 3. 하단 1줄 심플 유틸리티 바
  parts.push(`
    <div class="action-strip">
      ${actionPillHtml('quickFeverBtn', SVG.therm, '체온 · 투약 기록')}
      ${actionPillHtml('quickGrowthBtn', SVG.trend, '표준 성장곡선')}
      ${actionPillHtml('quickErBtn', SVG.hosp, '소아응급실 · 약국')}
      ${actionPillHtml('quickPdfBtn', SVG.doc, '건강수첩 PDF 출력')}
    </div>
  `);

  appEl.innerHTML = parts.join('');

  document.getElementById('homeGoScheduleBtn').onclick = () => switchView('schedule');
  document.getElementById('quickFeverBtn').onclick = () => switchView('fever');
  document.getElementById('quickGrowthBtn').onclick = () => switchView('growth');
  document.getElementById('quickErBtn').onclick = () => switchView('emergency');
  document.getElementById('quickPdfBtn').onclick = () => openPdfExportSheet({ defaultScope: 'all', defaultChildId: state.ui.child });

  appEl.querySelectorAll('[data-jump-fever]').forEach((el) => {
    el.onclick = () => switchView('fever', el.dataset.jumpFever);
  });
  appEl.querySelectorAll('[data-jump-growth]').forEach((el) => {
    el.onclick = () => switchView('growth', el.dataset.jumpGrowth);
  });
  appEl.querySelectorAll('[data-jump-sched]').forEach((el) => {
    el.onclick = () => switchView('schedule', el.dataset.jumpSched || null);
  });
  bindScheduleItemClicks(appEl);
}

/* ==========================================================================
   2. 접종·검진 탭 (첫 화면 핵심 요약 + 연령대·전체 체크표 바텀시트 분리)
   ========================================================================== */
const AGE_BANDS = [
  { key: 'infant',    badge: '기초', label: '0~11개월 영아 기초', minM: 0,   maxM: 11.9 },
  { key: 'toddler',   badge: '유아', label: '돌~만 3세',         minM: 12,  maxM: 41.9 },
  { key: 'preschool', badge: '아동', label: '만 4~6세',          minM: 42,  maxM: 95.9 },
  { key: 'preteen',   badge: '학령', label: '만 11~12세',        minM: 96,  maxM: 999 },
];

function itemMonthAnchor(child, it) {
  if (it.sortMonth !== undefined) return it.sortMonth;
  return ageMonthsOn(child.birthDate, it.periodStart || it.startDate);
}

function renderSchedule() {
  const todayIso = today();
  const kids = visibleChildren();
  const filter = state.ui.scheduleFilter === 'checkup' || state.ui.scheduleFilter === 'vacc'
    ? state.ui.scheduleFilter
    : 'all';

  const parts = [];
  const primaryChild = activeSingleChild();

  // 상단 서브 캡슐 스위치
  parts.push(`
    <div class="subnav-bar">
      <div class="subnav">
        <button type="button" class="${filter === 'all' ? 'is-active' : ''}" data-filter="all">전체</button>
        <button type="button" class="${filter === 'vacc' ? 'is-active' : ''}" data-filter="vacc">예방접종</button>
        <button type="button" class="${filter === 'checkup' ? 'is-active' : ''}" data-filter="checkup">영유아검진</button>
      </div>
      <div class="btn-row">
        ${primaryChild ? `<button type="button" class="btn btn-sm" data-vacc-opt-modal="${esc(primaryChild.id)}">백신 기준</button>` : ''}
        <button type="button" class="btn btn-sm btn-primary" id="topOpenSchedLedgerBtn">전체 체크표</button>
      </div>
    </div>
  `);

  kids.forEach((c) => {
    const curM = ageMonthsOn(c.birthDate, todayIso);
    const { checkups, vaccs, flu, openCheckups, dueVaccs, dueFlu } = collectDueNowItems(c, todayIso);

    const pendingBundles = Object.entries(COMBO_BUNDLES).filter(([, b]) => {
      const matched = vaccs.filter((v) => b.items.some(([code, dose]) => v.code === code && v.dose === dose));
      return matched.length === b.items.length && matched.some((v) => v.stateCode === 'open' || v.stateCode === 'overdue');
    });

    const dueItems = [
      ...(filter !== 'vacc' ? openCheckups : []),
      ...(filter !== 'checkup' ? dueVaccs : []),
      ...(filter !== 'checkup' ? dueFlu : []),
    ];

    // 카드 1: 지금 챙길 접종·검진 (2단 가로 리스트)
    parts.push(`
      <section class="card">
        <div class="card-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2>${kids.length > 1 ? `${esc(c.name)} · ` : ''}지금 챙길 항목</h2>
            <span class="chip">${dueItems.length}건</span>
          </div>
          <div class="btn-row">
            ${flu && filter !== 'checkup' ? flu.doses.map((fd) => `
              <button type="button" class="btn btn-sm ${fd.status === 'done' ? 'btn-good' : ''}" data-toggle-flu="${esc(fd.id)}">
                독감${flu.totalDoses > 1 ? ` ${fd.dose}차` : ''}${fd.status === 'done' ? ' 완료' : ''}
              </button>
            `).join('') : ''}
            ${pendingBundles.length && filter !== 'checkup' ? pendingBundles.map(([bKey, b]) => `
              <button type="button" class="btn btn-sm btn-primary" data-bundle-child="${esc(c.id)}" data-bundle-key="${esc(bKey)}">
                ${esc(b.label)}
              </button>
            `).join('') : ''}
          </div>
        </div>

        ${dueItems.length === 0
          ? '<div class="muted">현재 시기에 밀린 필수 접종 · 검진이 없습니다.</div>'
          : `<div class="asset-list-grid ${dueItems.length === 1 ? 'single-col' : ''}">
              ${dueItems.map((it) => scheduleRowHtml(it)).join('')}
            </div>`}
      </section>
    `);

    // 카드 2: 연령대별 진행 요약 (클릭 시 해당 연령대 상세 체크표 바텀시트)
    let pool = [];
    if (filter === 'checkup') pool = checkups;
    else if (filter === 'vacc') pool = vaccs;
    else pool = [...checkups, ...vaccs];
    pool.sort((a, b) => (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate));

    const validTotal = pool.filter((x) => x.stateCode !== 'expired').length;
    const doneTotal = pool.filter((x) => x.stateCode === 'done').length;

    const bandRowsHtml = AGE_BANDS.map((band) => {
      const items = pool.filter((it) => {
        const m = itemMonthAnchor(c, it);
        return m >= band.minM && m <= band.maxM;
      });
      if (!items.length) return '';

      const activeCnt = items.filter((x) => x.stateCode === 'open' || x.stateCode === 'overdue').length;
      const doneCnt = items.filter((x) => x.stateCode === 'done').length;
      const validCnt = items.filter((x) => x.stateCode !== 'expired').length || items.length;
      const isCur = curM >= band.minM && curM <= band.maxM;
      const tone = isCur || activeCnt > 0 ? 'blue' : (doneCnt >= validCnt ? 'green' : 'slate');

      const lastDone = [...items].filter((x) => x.stateCode === 'done' && x.date).sort((a, b) => b.date.localeCompare(a.date))[0];
      const firstOpen = items.find((x) => x.stateCode === 'open' || x.stateCode === 'overdue' || x.stateCode === 'upcoming');
      const subSummary = firstOpen
        ? `(${firstOpen.title}${activeCnt > 1 ? ` 외 ${activeCnt - 1}건 진행 중` : ` · ${firstOpen.ageLabel}`})`
        : (lastDone ? `(최근 완료 ${lastDone.date}${lastDone.clinic ? ` · ${lastDone.clinic}` : ''})` : `(${items.length}개 항목 완료)`);

      return `
        <button type="button" class="bank-row" data-open-band="${esc(c.id)}__${esc(band.key)}">
          <div class="bank-row-left">
            <div class="brand-ava sm tone-${tone}">${band.badge}</div>
            <div class="bank-title-wrap">
              <div class="bank-title">
                <span>${esc(band.label)}</span>
                ${isCur ? '<span class="badge badge-info">현재 시기</span>' : ''}
              </div>
              <div class="bank-desc">${esc(subSummary)}</div>
            </div>
          </div>
          <div class="bank-row-right">
            <div>
              <div class="bank-amt">${doneCnt} / ${validCnt}</div>
              ${activeCnt > 0 ? `<div class="bank-amt-sub" style="color:var(--brand);font-weight:750;">진행 ${activeCnt}건</div>` : '<div class="bank-amt-sub">완료</div>'}
            </div>
            <span class="bank-chev">›</span>
          </div>
        </button>
      `;
    }).join('');

    parts.push(`
      <section class="card">
        <div class="card-head" style="margin-bottom:6px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <h2>${kids.length > 1 ? `${esc(c.name)} · ` : ''}연령대별 진행 현황</h2>
            <span class="chip">${doneTotal} / ${validTotal} 완료</span>
          </div>
          ${kids.length > 1 ? `<button type="button" class="btn btn-sm btn-quiet" data-vacc-opt-modal="${esc(c.id)}">백신 기준 ›</button>` : ''}
        </div>
        <div class="bank-list">${bandRowsHtml}</div>
      </section>
    `);
  });

  // 하단 1줄 심플 유틸리티 바
  parts.push(`
    <div class="action-strip">
      ${actionPillHtml('actOpenSchedLedger', SVG.list, '예방접종 · 검진 전체 체크표')}
      ${primaryChild ? actionPillHtml('actOpenVaccOpt', SVG.sliders, '혼합백신 종류 설정') : ''}
      ${actionPillHtml('actSchedPdf', SVG.doc, '접종 · 검진 내역 PDF')}
    </div>
  `);

  appEl.innerHTML = parts.join('');

  appEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.ui.scheduleFilter = btn.dataset.filter;
      saveUI();
      renderSchedule();
    };
  });

  appEl.querySelectorAll('[data-open-band]').forEach((btn) => {
    btn.onclick = () => {
      const [cid, bKey] = btn.dataset.openBand.split('__');
      openAgeBandModal(cid, bKey, filter);
    };
  });

  appEl.querySelectorAll('[data-vacc-opt-modal]').forEach((btn) => {
    btn.onclick = () => openVaccOptionsModal(btn.dataset.vaccOptModal);
  });

  appEl.querySelectorAll('[data-bundle-key]').forEach((btn) => {
    btn.onclick = () => openBundleModal(btn.dataset.bundleChild, btn.dataset.bundleKey);
  });

  const openLedgerFn = () => openScheduleLedgerModal(state.ui.child, filter);
  document.getElementById('topOpenSchedLedgerBtn').onclick = openLedgerFn;
  document.getElementById('actOpenSchedLedger').onclick = openLedgerFn;
  const optAct = document.getElementById('actOpenVaccOpt');
  if (optAct && primaryChild) optAct.onclick = () => openVaccOptionsModal(primaryChild.id);
  document.getElementById('actSchedPdf').onclick = () => openPdfExportSheet({ defaultScope: 'growth_sched', defaultChildId: state.ui.child });

  bindScheduleItemClicks(appEl);
}

function bindScheduleItemClicks(root) {
  root.querySelectorAll('[data-edit-checkup]').forEach((el) => {
    el.onclick = () => openCheckupModal(el.dataset.editCheckup);
  });
  root.querySelectorAll('[data-edit-vacc]').forEach((el) => {
    el.onclick = () => openVaccModal(el.dataset.editVacc);
  });
  root.querySelectorAll('[data-toggle-flu]').forEach((el) => {
    el.onclick = () => openFluModal(el.dataset.toggleFlu);
  });
}

function openAgeBandModal(childId, bandKey, initFilter = 'all') {
  const child = state.data.children.find((c) => c.id === childId);
  const band = AGE_BANDS.find((b) => b.key === bandKey);
  if (!child || !band) return;

  const todayIso = today();
  const checkups = buildChildCheckups(child, state.data, todayIso);
  const vaccs = buildChildVaccinations(child, state.data, todayIso);
  let pool = initFilter === 'checkup' ? checkups : (initFilter === 'vacc' ? vaccs : [...checkups, ...vaccs]);
  pool = pool
    .filter((it) => {
      const m = itemMonthAnchor(child, it);
      return m >= band.minM && m <= band.maxM;
    })
    .sort((a, b) => (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate));

  const doneCnt = pool.filter((x) => x.stateCode === 'done').length;

  openHealthModal({
    title: `${child.name} · ${band.label}`,
    subtitle: `총 ${pool.length}건 중 ${doneCnt}건 완료`,
    size: 'wide',
    bodyHtml: `
      <div class="bank-list">
        ${pool.map((it) => scheduleRowHtml(it)).join('')}
      </div>
    `,
    onMount: ({ box }) => {
      bindScheduleItemClicks(box);
    },
  });
}

function openScheduleLedgerModal(initChild = 'all', initKind = 'all') {
  const kids = state.data?.children || [];
  let selChild = initChild === 'all' && kids.length === 1 ? kids[0].id : (initChild || 'all');
  let selState = 'all'; // 'all' | 'due' | 'done'
  let selKind = initKind === 'vacc' || initKind === 'checkup' ? initKind : 'all';

  openHealthModal({
    title: '예방접종 · 영유아검진 전체 체크표',
    subtitle: '항목을 선택하면 접종일·병원·백신명을 기록하거나 수정할 수 있습니다',
    size: 'wide',
    bodyHtml: '<div id="schedLedgerWrap"></div>',
    onMount: ({ q }) => {
      const paint = () => {
        const todayIso = today();
        const targetKids = selChild === 'all' ? kids : kids.filter((c) => c.id === selChild);
        let rows = [];
        targetKids.forEach((c) => {
          const { checkups, vaccs, flu } = collectDueNowItems(c, todayIso);
          if (selKind !== 'vacc') rows.push(...checkups);
          if (selKind !== 'checkup') {
            rows.push(...vaccs);
            if (flu?.doses) {
              flu.doses.forEach((fd) => rows.push({
                ...fd,
                childId: c.id,
                childName: c.shortName || c.name,
                title: `${flu.season} 절기 독감 ${fd.dose}차`,
                kind: 'flu',
                stateCode: fd.status === 'done' ? 'done' : 'open',
              }));
            }
          }
        });

        if (selState === 'due') {
          rows = rows.filter((x) => x.stateCode === 'open' || x.stateCode === 'overdue');
        } else if (selState === 'done') {
          rows = rows.filter((x) => x.stateCode === 'done');
        }

        rows.sort((a, b) => (a.periodStart || a.startDate || '').localeCompare(b.periodStart || b.startDate || ''));

        const wrap = q('#schedLedgerWrap');
        wrap.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            ${kids.length > 1 ? `
              <div class="filter-chips">
                <button type="button" class="filter-chip ${selChild === 'all' ? 'is-on' : ''}" data-sl-child="all">통합</button>
                ${kids.map((c) => `<button type="button" class="filter-chip ${selChild === c.id ? 'is-on' : ''}" data-sl-child="${esc(c.id)}">${esc(c.shortName)}</button>`).join('')}
              </div>
            ` : ''}
            <div class="filter-chips">
              <button type="button" class="filter-chip ${selKind === 'all' ? 'is-on' : ''}" data-sl-kind="all">전체</button>
              <button type="button" class="filter-chip ${selKind === 'vacc' ? 'is-on' : ''}" data-sl-kind="vacc">예방접종</button>
              <button type="button" class="filter-chip ${selKind === 'checkup' ? 'is-on' : ''}" data-sl-kind="checkup">영유아검진</button>
            </div>
            <div class="filter-chips">
              <button type="button" class="filter-chip ${selState === 'all' ? 'is-on' : ''}" data-sl-st="all">전체 상태 (${rows.length})</button>
              <button type="button" class="filter-chip ${selState === 'due' ? 'is-on' : ''}" data-sl-st="due">진행·권장</button>
              <button type="button" class="filter-chip ${selState === 'done' ? 'is-on' : ''}" data-sl-st="done">완료</button>
            </div>
          </div>
          ${rows.length === 0
            ? '<div class="muted" style="padding:18px 4px;text-align:center;">조건에 해당하는 항목이 없습니다.</div>'
            : `<div class="bank-list" style="max-height:60vh;overflow:auto;">
                ${rows.map((it) => scheduleRowHtml(it, { showChild: selChild === 'all' && kids.length > 1 })).join('')}
              </div>`}
        `;

        wrap.querySelectorAll('[data-sl-child]').forEach((b) => { b.onclick = () => { selChild = b.dataset.slChild; paint(); }; });
        wrap.querySelectorAll('[data-sl-kind]').forEach((b) => { b.onclick = () => { selKind = b.dataset.slKind; paint(); }; });
        wrap.querySelectorAll('[data-sl-st]').forEach((b) => { b.onclick = () => { selState = b.dataset.slSt; paint(); }; });
        bindScheduleItemClicks(wrap);
      };
      paint();
    },
  });
}

function openVaccOptionsModal(childId) {
  const child = state.data.children.find((c) => c.id === childId) || activeSingleChild();
  if (!child) return;
  const opts = child.vaccOptions || {};

  openHealthModal({
    title: `${child.name} 백신 종류 설정`,
    subtitle: '선택한 백신 기준에 맞춰 총 차수와 권장 일정이 자동 산출됩니다',
    bodyHtml: `
      <label class="field">기초 혼합백신 (생후 2·4·6개월)
        <select id="voCombo">
          <option value="hexa6" ${opts.dtapCombo === 'hexa6' ? 'selected' : ''}>6가 혼합 (헥사심 · B형간염 포함)</option>
          <option value="penta5" ${opts.dtapCombo === 'penta5' ? 'selected' : ''}>5가 혼합 (펜탁심 등 + B형간염 별도)</option>
        </select>
      </label>
      <label class="field">로타바이러스 경구 백신
        <select id="voRota">
          <option value="rv1" ${opts.rotaType === 'rv1' ? 'selected' : ''}>로타릭스 (RV1 · 총 2회)</option>
          <option value="rv5" ${opts.rotaType === 'rv5' ? 'selected' : ''}>로타텍 (RV5 · 총 3회)</option>
        </select>
      </label>
      <label class="field">폐렴구균 단백결합백신
        <select id="voPcv">
          <option value="pcv20" ${opts.pcvType === 'pcv20' ? 'selected' : ''}>PCV20 (프리베나20 · 20가)</option>
          <option value="pcv15" ${!opts.pcvType || opts.pcvType === 'pcv15' ? 'selected' : ''}>PCV15 (박스뉴반스 · 15가)</option>
          <option value="pcv13" ${opts.pcvType === 'pcv13' ? 'selected' : ''}>PCV13 (프리베나13 · 13가)</option>
        </select>
      </label>
      <label class="field">일본뇌염 백신
        <select id="voJev">
          <option value="ijev" ${opts.jevType === 'ijev' ? 'selected' : ''}>불활성화 사백신 (총 5회)</option>
          <option value="ljev" ${opts.jevType === 'ljev' ? 'selected' : ''}>약독화 생백신 (총 2회)</option>
        </select>
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11px;margin-top:6px;" id="voSaveBtn">기준 저장</button>
    `,
    onMount: ({ q, close }) => {
      q('#voSaveBtn').onclick = () => {
        child.vaccOptions ||= {};
        child.vaccOptions.dtapCombo = q('#voCombo').value;
        child.vaccOptions.rotaType = q('#voRota').value;
        child.vaccOptions.pcvType = q('#voPcv').value;
        child.vaccOptions.jevType = q('#voJev').value;
        touch();
        close();
        toast('백신 기준이 저장되었습니다.');
      };
    },
  });
}

function openBundleModal(childId, bundleKey) {
  const child = state.data.children.find((c) => c.id === childId);
  const bundle = COMBO_BUNDLES[bundleKey];
  if (!child || !bundle) return;

  openHealthModal({
    title: `${child.shortName} · ${bundle.label}`,
    subtitle: '포함된 백신 항목이 한 번에 완료 처리됩니다',
    bodyHtml: `
      <label class="field">접종일
        <input type="date" id="bdDate" value="${today()}">
      </label>
      <label class="field">사용 백신명
        <input type="text" id="bdName" value="${esc(bundle.vaccineName)}">
      </label>
      <label class="field">접종 병원 (선택)
        <input type="text" id="bdClinic" placeholder="소아청소년과의원">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11px;margin-top:6px;" id="bdSave">일괄 완료 저장</button>
    `,
    onMount: ({ q, close }) => {
      q('#bdSave').onclick = () => {
        const dt = q('#bdDate').value;
        const clinic = q('#bdClinic').value.trim();
        const vName = q('#bdName').value.trim();
        bundle.items.forEach(([code, dose]) => {
          upsertRecord('vaccinations', {
            id: `${child.id}__${code}__${dose}`,
            childId: child.id,
            code,
            dose,
            status: 'done',
            date: dt,
            vaccineName: vName,
            clinic,
            memo: '',
          });
        });
        close();
        toast(`${bundle.items.length}개 접종 항목을 완료 처리했습니다.`);
      };
    },
  });
}

function openVaccModal(fullId) {
  const [childId, code, doseStr] = fullId.split('__');
  const dose = Number(doseStr);
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const item = buildChildVaccinations(child, state.data, today()).find((x) => x.id === fullId);
  if (!item) return;

  openHealthModal({
    title: `${child.shortName} · ${item.title}`,
    subtitle: `권장 시기 ${item.ageLabel} (${item.startDate} ~ ${item.endDate})`,
    bodyHtml: `
      ${item.tip ? `<div class="notice info" style="margin-bottom:12px;">${esc(item.tip)}</div>` : ''}
      <label class="field">접종 상태
        <select id="vmStatus">
          <option value="done" ${item.stateCode === 'done' ? 'selected' : ''}>접종 완료</option>
          <option value="pending" ${item.stateCode !== 'done' ? 'selected' : ''}>미접종 (예정)</option>
        </select>
      </label>
      <div class="row-2">
        <label class="field">접종일
          <input type="date" id="vmDate" value="${esc(item.date || today())}">
        </label>
        <label class="field">백신명 (선택)
          <input type="text" id="vmName" value="${esc(item.vaccineName)}" placeholder="예: 헥사심, 로타릭스">
        </label>
      </div>
      <div class="row-2">
        <label class="field">접종 기관 (선택)
          <input type="text" id="vmClinic" value="${esc(item.clinic)}" placeholder="병원명">
        </label>
        <label class="field">메모 (선택)
          <input type="text" id="vmMemo" value="${esc(item.memo)}" placeholder="특이사항">
        </label>
      </div>
      <div class="btn-row" style="margin-top:10px;">
        ${item.stateCode !== 'done' ? '<button type="button" class="btn btn-good" style="flex:1;padding:11px;" id="vmQuickDone">오늘 접종 완료</button>' : ''}
        <button type="button" class="btn btn-primary" style="flex:1;padding:11px;" id="vmSave">저장</button>
      </div>
    `,
    onMount: ({ q, close }) => {
      const saveFn = (forceDone = false) => {
        const st = forceDone ? 'done' : q('#vmStatus').value;
        upsertRecord('vaccinations', {
          id: fullId,
          childId,
          code,
          dose,
          status: st,
          date: st === 'done' ? q('#vmDate').value : '',
          vaccineName: q('#vmName').value.trim(),
          clinic: q('#vmClinic').value.trim(),
          memo: q('#vmMemo').value.trim(),
        });
        close();
        toast('예방접종 상태를 저장했습니다.');
      };
      q('#vmSave').onclick = () => saveFn(false);
      if (q('#vmQuickDone')) q('#vmQuickDone').onclick = () => saveFn(true);
    },
  });
}

function openCheckupModal(fullId) {
  const [childId, code] = fullId.split('__');
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const item = buildChildCheckups(child, state.data, today()).find((x) => x.id === fullId);
  if (!item) return;

  openHealthModal({
    title: `${child.shortName} · ${item.title}`,
    subtitle: `공식 기간 ${item.periodStart} ~ ${item.periodEnd} (${item.ageLabel})`,
    bodyHtml: `
      ${item.kdst && item.stateCode !== 'done' ? '<div class="notice info" style="margin-bottom:12px;">방문 전 국민건강보험(The건강보험) 앱에서 K-DST 발달선별 문진표를 미리 작성해 주세요.</div>' : ''}
      <label class="field">검진 상태
        <select id="cmStatus">
          <option value="done" ${item.stateCode === 'done' ? 'selected' : ''}>수검 완료</option>
          <option value="pending" ${item.stateCode === 'open' || item.stateCode === 'upcoming' ? 'selected' : ''}>검진 예정 · 대상</option>
          <option value="expired" ${item.stateCode === 'expired' ? 'selected' : ''}>기간 경과</option>
        </select>
      </label>
      <div class="row-2">
        <label class="field">검진일
          <input type="date" id="cmDate" value="${esc(item.date || today())}">
        </label>
        <label class="field">종합 판정
          <input type="text" id="cmResult" value="${esc(item.result || '양호')}">
        </label>
      </div>
      <label class="field">검진 기관명
        <input type="text" id="cmClinic" value="${esc(item.clinic)}" placeholder="소아청소년과 · 소아치과">
      </label>
      ${item.type === 'general' ? `
        <div class="tile" style="margin-bottom:10px;">
          <div style="font-size:12.5px;font-weight:750;margin-bottom:8px;color:var(--text-primary);">신체계측 동시 기록 (선택)</div>
          <div class="row-3">
            <label class="field" style="margin:0;">키 (cm)<input type="number" step="0.1" id="cmH" placeholder="cm"></label>
            <label class="field" style="margin:0;">체중 (kg)<input type="number" step="0.1" id="cmW" placeholder="kg"></label>
            <label class="field" style="margin:0;">머리둘레<input type="number" step="0.1" id="cmHC" placeholder="cm"></label>
          </div>
        </div>
      ` : ''}
      <label class="field">메모
        <input type="text" id="cmMemo" value="${esc(item.memo)}" placeholder="의사 소견 등">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11px;margin-top:4px;" id="cmSave">저장</button>
    `,
    onMount: ({ q, close }) => {
      q('#cmSave').onclick = () => {
        const st = q('#cmStatus').value;
        const dt = q('#cmDate').value;
        const clinic = q('#cmClinic').value.trim();
        upsertRecord('checkups', {
          id: fullId,
          childId,
          code,
          type: item.type,
          order: item.order,
          periodStart: item.periodStart,
          periodEnd: item.periodEnd,
          status: st,
          date: st === 'done' ? dt : '',
          clinic,
          result: q('#cmResult').value.trim(),
          memo: q('#cmMemo').value.trim(),
        });

        if (item.type === 'general' && st === 'done' && dt) {
          const h = parseFloat(q('#cmH')?.value || '');
          const w = parseFloat(q('#cmW')?.value || '');
          const hc = parseFloat(q('#cmHC')?.value || '');
          if (h > 0 || w > 0 || hc > 0) {
            upsertRecord('growth', {
              id: `gr_${childId}_${dt.replace(/-/g, '')}`,
              childId,
              date: dt,
              heightCm: h > 0 ? h : null,
              weightKg: w > 0 ? w : null,
              headCm: hc > 0 ? hc : null,
              source: `${item.title}${clinic ? ` (${clinic})` : ''}`,
              memo: '',
            });
          }
        }
        close();
        toast('영유아검진 기록을 저장했습니다.');
      };
    },
  });
}

function openFluModal(fluId) {
  const existing = (state.data.fluLogs || []).find((x) => !x.deleted && x.id === fluId);
  const [childId, seasonTag, doseStr] = fluId.split('__');
  const season = seasonTag.replace('FLU_', '');
  const dose = Number(doseStr);
  const child = state.data.children.find((c) => c.id === childId);

  openHealthModal({
    title: `${child?.shortName || ''} · ${season} 절기 독감 ${dose}차`,
    subtitle: '어린이 국가 무료 인플루엔자 예방접종',
    bodyHtml: `
      <label class="field">접종 상태
        <select id="flStatus">
          <option value="done" ${existing?.status === 'done' ? 'selected' : ''}>접종 완료</option>
          <option value="pending" ${existing?.status !== 'done' ? 'selected' : ''}>미접종</option>
        </select>
      </label>
      <label class="field">접종일
        <input type="date" id="flDate" value="${esc(existing?.date || today())}">
      </label>
      <label class="field">접종 기관 (선택)
        <input type="text" id="flClinic" value="${esc(existing?.clinic || '')}">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11px;margin-top:6px;" id="flSave">저장</button>
    `,
    onMount: ({ q, close }) => {
      q('#flSave').onclick = () => {
        const st = q('#flStatus').value;
        upsertRecord('fluLogs', {
          id: fluId,
          childId,
          season,
          dose,
          status: st,
          date: st === 'done' ? q('#flDate').value : '',
          clinic: q('#flClinic').value.trim(),
        });
        close();
        toast('독감 접종 상태를 저장했습니다.');
      };
    },
  });
}

/* ==========================================================================
   3. 발열·투약 탭 (라이브 해열제 칵핏 + 2단 최근 내역 + 차트·원장 바텀시트)
   ========================================================================== */
const SYMPTOM_OPTIONS = ['오한', '기침', '콧물·코막힘', '목통증', '구토', '설사', '발진', '처짐'];

function feverLogRowHtml(row) {
  const hhmm = (row.at || '').replace('T', ' ').slice(5, 16);
  if (row.kind === 'fever') {
    const cl = classifyTemp(row.tempC);
    const tone = row.tempC >= 38.0 ? 'rose' : (row.tempC >= 37.5 ? 'amber' : 'slate');
    const badgeCls = row.tempC >= 38.5 ? 'badge-bad' : (row.tempC >= 37.5 ? 'badge-warn' : 'badge-good');
    const subParts = [hhmm, row.site || '고막', ...(row.symptoms || []), row.memo].filter(Boolean).join(' · ');
    return `
      <button type="button" class="bank-row" data-flog-kind="fever" data-flog-id="${esc(row.id)}">
        <div class="bank-row-left">
          <div class="brand-ava sm tone-${tone}">체온</div>
          <div class="bank-title-wrap">
            <div class="bank-title">${Number(row.tempC).toFixed(1)}°C</div>
            <div class="bank-desc">(${esc(subParts)})</div>
          </div>
        </div>
        <div class="bank-row-right">
          <span class="badge ${badgeCls}">${esc(cl.label)}</span>
          <span class="bank-chev">›</span>
        </div>
      </button>
    `;
  }

  const tone = row.drugKey === 'apap'
    ? 'rose'
    : (row.drugKey === 'ibu' ? 'blue' : (row.drugKey === 'nose_s' ? 'green' : 'indigo'));
  const badgeTxt = row.drugKey === 'apap'
    ? '해열'
    : (row.drugKey === 'nose_s' ? '비염' : '소염');
  const subParts = [
    hhmm,
    row.drugKey === 'nose_s' ? '코감기 시럽' : `${row.doseMg}mg`,
    row.memo,
  ].filter(Boolean).join(' · ');

  return `
    <button type="button" class="bank-row" data-flog-kind="med" data-flog-id="${esc(row.id)}">
      <div class="bank-row-left">
        <div class="brand-ava sm tone-${tone}">${badgeTxt}</div>
        <div class="bank-title-wrap">
          <div class="bank-title">${esc(row.productName)}</div>
          <div class="bank-desc">(${esc(subParts)})</div>
        </div>
      </div>
      <div class="bank-row-right">
        <div>
          <div class="bank-amt">${row.doseMl}mL</div>
        </div>
        <span class="bank-chev">›</span>
      </div>
    </button>
  `;
}

function renderFever() {
  const child = activeSingleChild();
  if (!child) return;
  const todayIso = today();
  const autoWeight = latestWeightKg(child.id);
  const currentWeight = weightOverrideDraft[child.id] ?? autoWeight ?? 10.0;
  const ageM = ageMonthsOn(child.birthDate, todayIso);

  const fSum = analyzeFeverSummary(child.id, state.data.feverLogs);
  const mSum = analyzeMedicationStatus(child.id, state.data.medLogs, currentWeight, Date.now(), child.birthDate, todayIso);
  const doses = ANTIPYRETICS.map((sp) => calcDrugDose(sp, currentWeight, child.birthDate, todayIso));

  const timeline = [
    ...(state.data.feverLogs || []).filter((x) => !x.deleted && x.childId === child.id).map((x) => ({ kind: 'fever', ...x })),
    ...(state.data.medLogs || []).filter((x) => !x.deleted && x.childId === child.id).map((x) => ({ kind: 'med', ...x })),
  ].sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const recentLogs = timeline.slice(0, 6);
  const parts = [];

  if (ageM < 3 && fSum.latest && fSum.latest.tempC >= 38.0) {
    parts.push('<div class="notice danger" style="margin-bottom:14px;">생후 3개월 미만 영아의 38.0°C 이상 발열은 해열제 임의 투여 전 즉시 소아응급실 진료가 필요합니다.</div>');
  }

  const tempCl = fSum.latest ? classifyTemp(fSum.latest.tempC) : null;
  const tempValTxt = fSum.latest ? `${fSum.latest.tempC.toFixed(1)}°C` : '-.-°C';
  const isHighTemp = fSum.latest && fSum.latest.tempC >= 37.5;
  const tempValCol = isHighTemp ? 'var(--bad)' : 'var(--text-primary)';
  const tempAvaTone = fSum.latest ? (fSum.latest.tempC >= 38.0 ? 'rose' : (fSum.latest.tempC >= 37.5 ? 'amber' : 'green')) : 'slate';
  const tempSubTxt = fSum.latest
    ? `${fSum.latest.site || '고막'} · ${fSum.latestElapsed} · ${currentWeight}kg`
    : `체온 기록 없음 · ${currentWeight}kg`;

  const drugCards = mSum.visibleDrugCards
    || (mSum.drugCards || []).filter((c) => VISIBLE_DRUG_KEYS.includes(c.key));
  const gridColsCls = `cols-${Math.min(4, Math.max(2, drugCards.length))}`;
  const hasBothNsaids = drugCards.some((c) => c.key === 'ibu') && drugCards.some((c) => c.key === 'dex');

  // 1. 통합 체온 · 해열제 라이브 칵핏 카드 (안내 줄글 제로)
  parts.push(`
    <section class="card">
      <div class="cockpit-temp-row">
        <div class="cockpit-temp-left">
          <div class="brand-ava tone-${tempAvaTone}">체온</div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="cockpit-temp-val" style="color:${tempValCol};">${esc(tempValTxt)}</span>
              ${tempCl ? `<span class="badge ${fSum.latest.tempC >= 38.0 ? 'badge-bad' : (fSum.latest.tempC >= 37.5 ? 'badge-warn' : 'badge-good')}">${esc(tempCl.label)}</span>` : ''}
            </div>
            <div class="cockpit-temp-sub">${esc(tempSubTxt)}</div>
          </div>
        </div>
        <div class="cockpit-temp-actions">
          <button type="button" class="btn btn-sm" id="openDoseGuideBtn">한도 · 체중</button>
          <button type="button" class="btn btn-primary" id="openTempSheetBtn">체온 기록</button>
        </div>
      </div>

      <div class="drug-cockpit-grid ${gridColsCls}">
        ${drugCards.map((dc) => {
          const accent = dc.key === 'apap'
            ? 'var(--bad)'
            : (dc.key === 'ibu' ? 'var(--brand)' : (dc.key === 'dex' ? 'var(--indigo)' : 'var(--good)'));
          const pillCls = (dc.state === 'age_blocked' || dc.state === 'age_caution')
            ? 'st-age'
            : `st-${dc.state}`;
          const mainCol = dc.state === 'locked'
            ? 'var(--bad)'
            : (dc.state === 'caution_ready' ? accent : 'var(--text-primary)');
          const lowQuota = dc.pctLeft <= 15 || dc.state === 'locked';
          const barCol = lowQuota ? 'var(--bad)' : accent;
          return `
            <button type="button" class="dc-card ${esc(dc.key)} ${dc.state === 'locked' ? 'is-locked' : ''}" data-open-med="${esc(dc.key)}">
              <div class="dc-head">
                <div class="dc-title-group">
                  <div class="brand-ava sm tone-${esc(dc.badgeTone || 'rose')}">${esc(dc.badgeText || '해열')}</div>
                  <span class="dc-name">${esc(dc.labelName)}</span>
                </div>
                <span class="dc-pill ${pillCls}">${esc(dc.badgeTxt)}</span>
              </div>
              <div class="dc-body">
                <div class="dc-main" style="color:${mainCol};">${esc(dc.mainTxt)}</div>
                <div class="dc-sub">${esc(dc.subTxt)}</div>
              </div>
              <div class="dc-foot">
                <div class="dc-rem" style="color:${lowQuota ? 'var(--bad)' : 'var(--text-secondary)'};">${esc(dc.remTxt)}</div>
                <div class="dc-meter"><i style="width:${Math.max(4, dc.pctLeft)}%;background:${barCol};"></i></div>
              </div>
            </button>
          `;
        }).join('')}
      </div>

      ${hasBothNsaids ? '<div class="notice danger" style="margin-top:12px;">이부프로펜 · 맥시부펜 교차복용 금지</div>' : ''}
    </section>
  `);

  // 2. 최근 열 · 투약 내역 요약 카드 (최신 6건)
  parts.push(`
    <section class="card">
      <div class="card-head" style="margin-bottom:6px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <h2>최근 열 · 투약 기록</h2>
          <span class="chip">${timeline.length}건</span>
        </div>
        ${timeline.length > 6 ? '<button type="button" class="btn btn-sm btn-quiet" id="openFeverLedgerTopBtn">전체 보기 ›</button>' : ''}
      </div>
      ${timeline.length === 0
        ? '<div class="muted" style="padding:10px 2px;">기록된 체온 · 투약 내역이 없습니다.</div>'
        : `<div class="bank-list">${recentLogs.map((r) => feverLogRowHtml(r)).join('')}</div>`}
    </section>
  `);

  // 3. 하단 1줄 심플 유틸리티 바
  parts.push(`
    <div class="action-strip">
      ${actionPillHtml('actFeverChart', SVG.chart, '48시간 체온 곡선')}
      ${actionPillHtml('actFeverLedger', SVG.list, `전체 열 · 투약 원장 (${timeline.length}건)`)}
      ${actionPillHtml('actDoseGuide', SVG.calc, '안전 용량 · 24시간 한도')}
      ${actionPillHtml('actFeverPdf', SVG.doc, '발열 리포트 PDF 출력')}
    </div>
  `);

  appEl.innerHTML = parts.join('');

  document.getElementById('openTempSheetBtn').onclick = () => openTempInputSheet(child);
  document.getElementById('openDoseGuideBtn').onclick = () => openDoseGuideSheet(child, currentWeight, doses, mSum);
  document.getElementById('actDoseGuide').onclick = () => openDoseGuideSheet(child, currentWeight, doses, mSum);
  document.getElementById('actFeverChart').onclick = () => openFeverChartModal(child, fSum);
  document.getElementById('actFeverLedger').onclick = () => openFeverLedgerModal(child, timeline);
  const topLedgerBtn = document.getElementById('openFeverLedgerTopBtn');
  if (topLedgerBtn) topLedgerBtn.onclick = () => openFeverLedgerModal(child, timeline);
  document.getElementById('actFeverPdf').onclick = () => openPdfExportSheet({ defaultScope: 'fever', defaultChildId: child.id });

  appEl.querySelectorAll('[data-open-med]').forEach((btn) => {
    btn.onclick = () => {
      const d = doses.find((x) => x.key === btn.dataset.openMed);
      if (d) openQuickMedSheet(child, d, currentWeight, mSum);
    };
  });

  appEl.querySelectorAll('[data-flog-id]').forEach((btn) => {
    btn.onclick = () => openFeverLogDetailSheet(btn.dataset.flogKind, btn.dataset.flogId);
  });
}

function openFeverChartModal(child, fSum) {
  let modalChart = null;
  openHealthModal({
    title: `${child.name} · 48시간 체온 곡선`,
    subtitle: fSum.recent48.length
      ? `최고 ${fSum.maxTemp48.toFixed(1)}°C · ${fSum.intervalText}`
      : '최근 48시간 내 기록된 체온 데이터가 없습니다',
    size: 'wide',
    bodyHtml: fSum.recent48.length
      ? '<div class="chart-box" style="height:290px;"><canvas id="modalFeverCanvas"></canvas></div>'
      : '<div class="muted" style="padding:24px 4px;text-align:center;">최근 48시간 이내 측정된 체온이 없습니다.</div>',
    onClose: () => { if (modalChart) modalChart.destroy(); },
    onMount: ({ q }) => {
      const canvas = q('#modalFeverCanvas');
      if (!canvas || !window.Chart || !fSum.recent48.length) return;
      requestAnimationFrame(() => {
        const labels = fSum.recent48.map((p) => p.at.slice(5, 16).replace('T', ' '));
        const temps = fSum.recent48.map((p) => p.tempC);
        modalChart = new window.Chart(canvas, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: '체온(°C)',
                data: temps,
                borderColor: '#f04452',
                backgroundColor: 'rgba(240, 68, 82, 0.12)',
                pointRadius: 4.5,
                pointBackgroundColor: temps.map((t) => classifyTemp(t).color),
                tension: 0.25,
                fill: true,
              },
              {
                label: '38.0°C 기준',
                data: labels.map(() => 38.0),
                borderColor: '#e67700',
                borderDash: [4, 4],
                borderWidth: 1.3,
                pointRadius: 0,
                fill: false,
              },
            ],
          },
          options: {
            animation: { duration: 180 },
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { suggestedMin: 36.4, suggestedMax: 40.0 } },
          },
        });
      });
    },
  });
}

function openFeverLedgerModal(child, timeline) {
  let selKind = 'all';
  openHealthModal({
    title: `${child.name} · 열 · 투약 전체 원장`,
    subtitle: `총 ${timeline.length}건 · 항목을 선택하면 수정하거나 삭제할 수 있습니다`,
    size: 'wide',
    bodyHtml: '<div id="feverLedgerWrap"></div>',
    onMount: ({ q }) => {
      const paint = () => {
        const filtered = selKind === 'all' ? timeline : timeline.filter((x) => x.kind === selKind);
        const wrap = q('#feverLedgerWrap');
        wrap.innerHTML = `
          <div class="filter-chips" style="margin-bottom:10px;">
            <button type="button" class="filter-chip ${selKind === 'all' ? 'is-on' : ''}" data-fl-kind="all">전체 (${timeline.length})</button>
            <button type="button" class="filter-chip ${selKind === 'fever' ? 'is-on' : ''}" data-fl-kind="fever">체온</button>
            <button type="button" class="filter-chip ${selKind === 'med' ? 'is-on' : ''}" data-fl-kind="med">투약</button>
          </div>
          ${filtered.length === 0
            ? '<div class="muted" style="padding:18px 4px;text-align:center;">해당 기록이 없습니다.</div>'
            : `<div class="bank-list" style="max-height:60vh;overflow:auto;">${filtered.map((r) => feverLogRowHtml(r)).join('')}</div>`}
        `;
        wrap.querySelectorAll('[data-fl-kind]').forEach((b) => { b.onclick = () => { selKind = b.dataset.flKind; paint(); }; });
        wrap.querySelectorAll('[data-flog-id]').forEach((btn) => {
          btn.onclick = () => openFeverLogDetailSheet(btn.dataset.flogKind, btn.dataset.flogId);
        });
      };
      paint();
    },
  });
}

function openTempInputSheet(child) {
  const syms = new Set();
  const cl = classifyTemp(tempInputDraft);

  openHealthModal({
    title: `${child.shortName} 체온 기록`,
    subtitleHtml: `<span id="sheetTempBadge" class="badge" style="background:${cl.color}20;color:${cl.color}">${esc(cl.label)}</span>`,
    bodyHtml: `
      <div class="temp-dial-row">
        <button type="button" class="dial-btn" data-tstep="-0.5">-0.5</button>
        <button type="button" class="dial-btn" data-tstep="-0.1">−</button>
        <input type="number" step="0.1" min="34" max="42.5" id="sheetTempVal" class="dial-input" value="${esc(tempInputDraft)}">
        <button type="button" class="dial-btn" data-tstep="0.1">+</button>
        <button type="button" class="dial-btn" data-tstep="0.5">+0.5</button>
      </div>
      <div class="row-2">
        <label class="field">측정 시각
          <input type="datetime-local" id="sheetTempAt" value="${localDateTimeValue()}">
        </label>
        <label class="field">측정 부위
          <select id="sheetTempSite">
            <option value="고막">귀 (고막)</option>
            <option value="이마">이마 (비접촉)</option>
            <option value="겨드랑이">겨드랑이</option>
          </select>
        </label>
      </div>
      <div class="chip-bar" style="margin-bottom:10px;">
        ${SYMPTOM_OPTIONS.map((s) => `<button type="button" class="chip-btn" data-sheet-sym="${esc(s)}">${esc(s)}</button>`).join('')}
      </div>
      <label class="field">메모 (선택)
        <input type="text" id="sheetTempMemo" placeholder="오한, 해열패치 등">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;padding:12px;" id="sheetTempSaveBtn">체온 기록 저장</button>
    `,
    onMount: ({ q, qa, close }) => {
      const inp = q('#sheetTempVal');
      const badge = q('#sheetTempBadge');
      const sync = () => {
        tempInputDraft = inp.value;
        const c = classifyTemp(tempInputDraft);
        badge.textContent = c.label;
        badge.style.background = `${c.color}20`;
        badge.style.color = c.color;
      };
      inp.oninput = sync;
      qa('[data-tstep]').forEach((b) => {
        b.onclick = () => {
          const cur = parseFloat(inp.value) || 38.0;
          inp.value = Math.min(42.5, Math.max(34.0, cur + parseFloat(b.dataset.tstep))).toFixed(1);
          sync();
        };
      });
      qa('[data-sheet-sym]').forEach((b) => {
        b.onclick = () => {
          const s = b.dataset.sheetSym;
          if (syms.has(s)) syms.delete(s); else syms.add(s);
          b.classList.toggle('is-active', syms.has(s));
        };
      });
      q('#sheetTempSaveBtn').onclick = () => {
        const tVal = parseFloat(inp.value);
        if (!tVal || tVal < 34 || tVal > 43) { toast('34~43°C 범위로 입력해 주세요.'); return; }
        upsertRecord('feverLogs', {
          id: uid('fv'),
          childId: child.id,
          at: q('#sheetTempAt').value || localDateTimeValue(),
          tempC: Number(tVal.toFixed(1)),
          site: q('#sheetTempSite').value,
          symptoms: [...syms],
          memo: q('#sheetTempMemo').value.trim(),
          by: '',
        });
        close();
        toast(`${child.shortName} ${tVal.toFixed(1)}°C 기록됨`);
      };
    },
  });
}

function openQuickMedSheet(child, doseObj, currentWeight, mSum = null) {
  const isNose = doseObj.key === 'nose_s' || doseObj.group === 'RHINITIS';
  if (!doseObj.ageAllowed && !isNose) {
    openHealthModal({
      title: `${doseObj.shortName} 연령 확인`,
      subtitle: `${child.shortName} 기준`,
      bodyHtml: `<div class="notice danger">생후 ${doseObj.minAgeMonths}개월 미만 영아에게는 전문의 처방 없이 투여하지 않습니다.</div>`,
    });
    return;
  }

  const defaultProd = doseObj.defaultProduct || doseObj.shortName.split(' ')[0];
  const chipCandidates = [];
  const addChip = (label, val) => {
    const num = Number(val);
    if (num > 0 && !chipCandidates.some((c) => Math.abs(c.val - num) < 0.05)) {
      chipCandidates.push({ label, val: num });
    }
  };
  if (isNose) {
    addChip('2.5mL (반포)', 2.5);
    addChip('5mL (1포)', 5);
    if (doseObj.recMl >= 10) addChip('10mL (2포)', 10);
  } else {
    if (doseObj.minMl <= 5 && doseObj.maxMl >= 4.8) addChip('5mL (1포)', 5);
    if (doseObj.minMl <= 7.5 && doseObj.maxMl >= 7.5) addChip('7.5mL (1.5포)', 7.5);
    addChip(`권장 ${doseObj.recMl}mL`, doseObj.recMl);
    addChip(`최대 ${doseObj.maxMl}mL`, doseObj.maxMl);
  }

  const maxDoses = doseObj.maxDailyDoses || (doseObj.group === 'APAP' ? 5 : 4);
  const subtitleTxt = isNose
    ? `${currentWeight}kg · 1회 정량 ${doseObj.recMl}mL · 24시간 최대 4회 (${doseObj.maxDailyMl}mL)`
    : `${currentWeight}kg · 권장 ${doseObj.recMl}mL (허용 ${doseObj.minMl}~${doseObj.maxMl}mL) · 24시간 최대 ${maxDoses}회 (${doseObj.maxDailyMl}mL)`;

  const qInfo = mSum?.quotas?.[doseObj.key] || null;
  const quotaHintTail = qInfo && qInfo.count24 > 0 && !qInfo.quotaBlocked
    ? ` · 잔여 ${qInfo.remainMl}mL (${qInfo.remainDoses}회), ${qInfo.nextDropTimeLabel}에 +${qInfo.nextDropFreedMl}mL 회복`
    : '';
  const defaultHintTxt = isNose
    ? `1회 정량 ${doseObj.recMl}mL · 24시간 최대 4회 (${doseObj.maxDailyMl}mL)${quotaHintTail}`
    : `1회 허용 ${doseObj.minMl}~${doseObj.maxMl}mL · 일일 상한 ${doseObj.maxDailyMl}mL${quotaHintTail}`;

  const dcCard = (mSum?.drugCards || []).find((x) => x.key === doseObj.key) || null;
  let statusBannerHtml = '';
  if (dcCard) {
    const toneCls = dcCard.state === 'locked'
      ? 'danger'
      : (dcCard.state === 'wait' ? 'warn' : 'info');
    statusBannerHtml = `
      <div class="notice ${toneCls}" style="margin-bottom:12px;">
        <div>${dcCard.reasonHtml}</div>
        <div style="margin-top:6px;padding-top:6px;border-top:1px solid color-mix(in srgb, currentColor 18%, transparent);font-size:12px;">
          ${dcCard.quotaDetailHtml}
        </div>
      </div>
    `;
  }

  openHealthModal({
    title: `${child.shortName} · ${doseObj.shortName}`,
    subtitle: subtitleTxt,
    bodyHtml: `
      ${!doseObj.ageAllowed && isNose ? '<div class="notice warn" style="margin-bottom:10px;">식약처 기준 만 2세(24개월) 미만은 의사 처방 용량이 있는 경우에만 입력해 주세요.</div>' : ''}
      ${statusBannerHtml}
      <form id="directMedForm">
        <label class="field">실제 복용량 (mL)
          <input type="number" step="0.1" min="0.1" max="50" inputmode="decimal" id="qmMl"
            value="" placeholder="복용량 직접 입력 (${isNose ? `${doseObj.recMl}mL` : `${doseObj.minMl}~${doseObj.maxMl}mL`})"
            style="font-size:20px !important;font-weight:850;padding:11px 13px;">
        </label>
        <div id="qmDoseHint" class="muted" style="margin:-4px 0 9px;">${esc(defaultHintTxt)}</div>
        <div class="chip-bar" style="margin-bottom:12px;">
          ${chipCandidates.map((c) => `<button type="button" class="chip-btn" data-fill-ml="${c.val}">${esc(c.label)}</button>`).join('')}
        </div>
        <div class="row-2">
          <label class="field">복용 시각
            <input type="datetime-local" id="qmAt" value="${localDateTimeValue()}">
          </label>
          <label class="field">제품명
            <input type="text" id="qmProd" value="${esc(defaultProd)}">
          </label>
        </div>
        <label class="field">메모 (선택)
          <input type="text" id="qmMemo" placeholder="스틱 1포, 일부 뱉음 등">
        </label>
        <button type="submit" class="btn btn-primary" style="width:100%;padding:12.5px;font-size:14.5px;margin-top:4px;">
          복용 기록 저장
        </button>
      </form>
    `,
    onMount: ({ q, qa, close }) => {
      const mlInp = q('#qmMl');
      const hintEl = q('#qmDoseHint');
      const updateHint = () => {
        const v = parseFloat(mlInp.value);
        if (!v || v <= 0) {
          hintEl.style.color = 'var(--text-muted)';
          hintEl.textContent = defaultHintTxt;
          return;
        }
        if (isNose) {
          const nextNoseMl = Number(((mSum?.nose?.ml24 || 0) + v).toFixed(1));
          if (v > doseObj.maxMl) {
            hintEl.style.color = 'var(--bad)';
            hintEl.textContent = `입력량 ${v}mL가 1회 정량(${doseObj.maxMl}mL)을 초과합니다.`;
          } else if (nextNoseMl > doseObj.maxDailyMl) {
            hintEl.style.color = 'var(--bad)';
            hintEl.textContent = `이번 복용 시 24시간 누적량(${nextNoseMl}mL)이 일일 상한(${doseObj.maxDailyMl}mL)을 초과합니다.`;
          } else {
            hintEl.style.color = 'var(--text-secondary)';
            hintEl.textContent = `입력 용량 ${v}mL (슈도에페드린 ${(v * 3).toFixed(1)}mg · 클로르페니라민 ${(v * 0.2).toFixed(1)}mg)`;
          }
          return;
        }
        const mg = Math.round(v * doseObj.concMgPerMl);
        const nextApapMl = Number(((mSum?.apapMl24 || 0) + v).toFixed(1));
        const nextNsaidPct = Math.round((mSum?.nsaidPct || 0) + ((v * doseObj.concMgPerMl) / (doseObj.maxDailyMg || 300)) * 100);
        if (v < doseObj.minMl) {
          hintEl.style.color = 'var(--warn)';
          hintEl.textContent = `입력량 ${v}mL(${mg}mg)가 최소 유효량(${doseObj.minMl}mL, ${doseObj.minMgKg}mg/kg)보다 적습니다.`;
        } else if (v > doseObj.maxMl) {
          hintEl.style.color = 'var(--bad)';
          hintEl.textContent = `입력량 ${v}mL(${mg}mg)가 1회 최대량(${doseObj.maxMl}mL)을 초과합니다.`;
        } else if (doseObj.group === 'APAP' && nextApapMl > doseObj.maxDailyMl) {
          hintEl.style.color = 'var(--bad)';
          hintEl.textContent = `이번 복용 시 24시간 누적량(${nextApapMl}mL)이 일일 상한(${doseObj.maxDailyMl}mL)을 초과합니다.`;
        } else if (doseObj.group === 'NSAID' && nextNsaidPct > 100) {
          hintEl.style.color = 'var(--bad)';
          hintEl.textContent = `이번 복용 시 24시간 NSAID 누적량(${nextNsaidPct}%)이 일일 상한(${doseObj.maxDailyMl}mL)을 초과합니다.`;
        } else {
          hintEl.style.color = 'var(--text-secondary)';
          hintEl.textContent = `입력 용량 ${v}mL (${mg}mg · ${(mg / currentWeight).toFixed(1)}mg/kg) · 적정 범위`;
        }
      };

      mlInp.oninput = updateHint;
      qa('[data-fill-ml]').forEach((b) => {
        b.onclick = () => {
          mlInp.value = b.dataset.fillMl;
          updateHint();
        };
      });
      setTimeout(() => mlInp.focus(), 60);

      q('#directMedForm').onsubmit = (e) => {
        e.preventDefault();
        const ml = parseFloat(mlInp.value);
        if (!ml || ml <= 0 || ml > 60) {
          toast('실제 복용량(mL)을 입력해 주세요.');
          mlInp.focus();
          return;
        }
        const prod = q('#qmProd').value.trim() || defaultProd;
        upsertRecord('medLogs', {
          id: uid('md'),
          childId: child.id,
          at: q('#qmAt').value || localDateTimeValue(),
          drugKey: doseObj.key,
          group: doseObj.group,
          productName: prod,
          concMgPerMl: doseObj.concMgPerMl,
          doseMl: Number(ml.toFixed(1)),
          doseMg: Math.round(ml * doseObj.concMgPerMl),
          weightKgUsed: currentWeight,
          by: '',
          memo: q('#qmMemo').value.trim(),
        });
        close();
        toast(`${prod} ${Number(ml.toFixed(1))}mL 복용 기록됨`);
      };
    },
  });
}

function openDoseGuideSheet(child, currentWeight, doses, mSum) {
  const visibleDoses = doses.filter((d) => VISIBLE_DRUG_KEYS.includes(d.key));
  const showIbu = VISIBLE_DRUG_KEYS.includes('ibu');
  const showNose = VISIBLE_DRUG_KEYS.includes('nose_s');
  const qa = mSum.quotas?.apap;
  const qn = showIbu ? mSum.quotas?.nsaid : (mSum.quotas?.dex || mSum.quotas?.nsaid);
  const qnose = mSum.quotas?.nose_s;
  const nsaidUsedMl = qn ? Number(Math.max(0, qn.maxDailyMl - qn.remainMl).toFixed(1)) : 0;

  const subLine = (q) => {
    if (!q || !q.count24) return '';
    if (q.quotaBlocked && q.unlockTimeLabel) {
      const playNote = q.playableAtMs > q.unlockAtMs ? ` · 교차 포함 ${esc(q.playableTimeLabel)} 가능` : '';
      return `<div style="margin-top:6px;font-size:12px;font-weight:750;color:var(--bad);">${esc(q.unlockTimeLabel)} (${esc(q.unlockRemainLabel)})에 +${q.unlockFreedMl}mL 한도 해제${playNote}</div>`;
    }
    return `<div class="muted" style="margin-top:5px;">잔여 <b>${q.remainMl}mL (${q.remainDoses}회)</b> · 첫 회복 <b>${esc(q.nextDropTimeLabel)}</b> (+${q.nextDropFreedMl}mL)</div>`;
  };

  openHealthModal({
    title: `${child.shortName} 안전 용량 · 24시간 누적`,
    subtitle: '체중 변경 시 1회 권장량과 일일 상한이 즉시 재계산됩니다',
    bodyHtml: `
      <div class="tile" style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">
        <span style="font-size:13.5px;font-weight:750;">계산 기준 체중 (kg)</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <input type="number" step="0.1" id="guideWeightInp" value="${esc(currentWeight)}" style="width:88px;margin:0;padding:7px 9px;text-align:right;font-weight:800;">
          <button type="button" class="btn btn-sm btn-primary" id="guideWeightApplyBtn">적용</button>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
        <div class="tile">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:750;">
            <span>아세트아미노펜 (24시간 최대 5회)</span>
            <span>${mSum.apapCount24 || 0}/5회 · ${mSum.apapMl24 || 0}/${mSum.apapMaxDailyMl || '-'}mL (${mSum.apapPct}%)</span>
          </div>
          <div class="gauge-bar"><i style="width:${Math.min(100, Math.max(mSum.apapPct, ((mSum.apapCount24 || 0) / 5) * 100))}%;background:${qa?.quotaBlocked ? 'var(--bad)' : 'var(--bad)'}"></i></div>
          ${subLine(qa)}
        </div>

        <div class="tile">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:750;">
            <span>${showIbu ? '이부 · 덱시부프로펜 (24시간 최대 4회)' : '맥시부펜 · 덱시부프로펜 (24시간 최대 4회)'}</span>
            <span>${mSum.nsaidCount24 || 0}/4회 · ${showIbu ? `누적 ${mSum.nsaidPct}%` : `${nsaidUsedMl}/${qn?.maxDailyMl || 25}mL (${mSum.nsaidPct}%)`}</span>
          </div>
          <div class="gauge-bar"><i style="width:${Math.min(100, Math.max(mSum.nsaidPct, ((mSum.nsaidCount24 || 0) / 4) * 100))}%;background:${qn?.quotaBlocked ? 'var(--bad)' : 'var(--indigo)'}"></i></div>
          ${subLine(qn)}
        </div>

        ${showNose ? `
          <div class="tile">
            <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:750;">
              <span>콜대원 노즈에스 (24시간 최대 4회)</span>
              <span>${mSum.nose?.count24 || 0}/4회 · ${mSum.nose?.ml24 || 0}/${mSum.nose?.maxDailyMl || 20}mL</span>
            </div>
            <div class="gauge-bar"><i style="width:${Math.min(100, ((mSum.nose?.count24 || 0) / 4) * 100)}%;background:${mSum.nose?.limitReached ? 'var(--bad)' : 'var(--good)'}"></i></div>
            ${subLine(qnose)}
          </div>
        ` : ''}
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:1.55;">
        ${visibleDoses.map((d) => {
          if (d.key === 'nose_s') {
            return `<div class="tile">
              <b>${esc(d.shortName)}</b><br>
              1회 정량 <b>${d.recMl}mL</b> · 24시간 최대 4회 (${d.maxDailyMl}mL) · 4~6시간 간격
            </div>`;
          }
          return `<div class="tile">
            <b>${esc(d.shortName)}</b><br>
            1회 권장 <b>${d.recMl}mL</b> (허용 ${d.minMl}~${d.maxMl}mL) · 24시간 상한 ${d.maxDailyDoses}회 (${d.maxDailyMl}mL)<br>
            <span class="muted">권장 6시간 간격 (최소 4시간 · 반대 계열 교차 2시간)</span>
          </div>`;
        }).join('')}
      </div>
    `,
    onMount: ({ q, close }) => {
      q('#guideWeightApplyBtn').onclick = () => {
        const v = parseFloat(q('#guideWeightInp').value);
        if (v > 1 && v < 120) {
          weightOverrideDraft[child.id] = v;
          close();
          renderFever();
          toast(`기준 체중 ${v}kg 적용됨`);
        }
      };
    },
  });
}

function openFeverLogDetailSheet(kind, id) {
  const list = kind === 'fever' ? state.data.feverLogs : state.data.medLogs;
  const row = (list || []).find((x) => !x.deleted && x.id === id);
  if (!row) return;

  if (kind === 'fever') {
    const syms = new Set(row.symptoms || []);
    const cl = classifyTemp(row.tempC);

    openHealthModal({
      title: '체온 기록 수정',
      subtitleHtml: `<span id="efTempBadge" class="badge" style="background:${cl.color}20;color:${cl.color}">${esc(cl.label)}</span>`,
      bodyHtml: `
        <div class="temp-dial-row">
          <button type="button" class="dial-btn" data-ef-step="-0.5">-0.5</button>
          <button type="button" class="dial-btn" data-ef-step="-0.1">−</button>
          <input type="number" step="0.1" min="34" max="42.5" id="efTempVal" class="dial-input" value="${Number(row.tempC).toFixed(1)}">
          <button type="button" class="dial-btn" data-ef-step="0.1">+</button>
          <button type="button" class="dial-btn" data-ef-step="0.5">+0.5</button>
        </div>
        <div class="row-2">
          <label class="field">측정 시각
            <input type="datetime-local" id="efAt" value="${esc((row.at || '').slice(0, 16))}">
          </label>
          <label class="field">측정 부위
            <select id="efSite">
              ${['고막', '이마', '겨드랑이'].map((st) => `<option value="${st}" ${(row.site || '고막') === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="chip-bar" style="margin-bottom:10px;">
          ${SYMPTOM_OPTIONS.map((s) => `<button type="button" class="chip-btn ${syms.has(s) ? 'is-active' : ''}" data-ef-sym="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
        <label class="field">메모 (선택)
          <input type="text" id="efMemo" value="${esc(row.memo || '')}" placeholder="오한, 해열패치 등">
        </label>
        <div class="btn-row" style="margin-top:10px;">
          <button type="button" class="btn btn-danger" id="delLogConfirmBtn">삭제</button>
          <button type="button" class="btn btn-primary" style="flex:1;padding:11px;" id="efSaveBtn">수정 저장</button>
        </div>
      `,
      onMount: ({ q, qa, close }) => {
        const inp = q('#efTempVal');
        const badge = q('#efTempBadge');
        const sync = () => {
          const c = classifyTemp(inp.value);
          badge.textContent = c.label;
          badge.style.background = `${c.color}20`;
          badge.style.color = c.color;
        };
        inp.oninput = sync;
        qa('[data-ef-step]').forEach((b) => {
          b.onclick = () => {
            const cur = parseFloat(inp.value) || 38.0;
            inp.value = Math.min(42.5, Math.max(34.0, cur + parseFloat(b.dataset.efStep))).toFixed(1);
            sync();
          };
        });
        qa('[data-ef-sym]').forEach((b) => {
          b.onclick = () => {
            const s = b.dataset.efSym;
            if (syms.has(s)) syms.delete(s); else syms.add(s);
            b.classList.toggle('is-active', syms.has(s));
          };
        });
        q('#efSaveBtn').onclick = () => {
          const tVal = parseFloat(inp.value);
          if (!tVal || tVal < 34 || tVal > 43) { toast('34~43°C 범위로 입력해 주세요.'); return; }
          upsertRecord('feverLogs', {
            ...row,
            at: q('#efAt').value || row.at,
            tempC: Number(tVal.toFixed(1)),
            site: q('#efSite').value,
            symptoms: [...syms],
            by: '',
            memo: q('#efMemo').value.trim(),
          });
          close();
          toast('체온 기록을 수정했습니다.');
        };
        q('#delLogConfirmBtn').onclick = () => {
          softDeleteRecord('feverLogs', id);
          close();
          toast('체온 기록을 삭제했습니다.');
        };
      },
    });
    return;
  }

  let selectedKey = row.drugKey || 'apap';
  const child = state.data.children.find((c) => c.id === row.childId) || activeSingleChild();
  const wUsed = row.weightKgUsed || latestWeightKg(row.childId) || 10;
  const editDrugMeta = [
    { key: 'apap', label: '아세트아미노펜' },
    { key: 'ibu', label: '이부프로펜' },
    { key: 'dex', label: '맥시부펜' },
    { key: 'nose_s', label: '콜대원 노즈' },
  ].filter((x) => VISIBLE_DRUG_KEYS.includes(x.key) || x.key === selectedKey);

  openHealthModal({
    title: '투약 기록 수정',
    subtitle: `기준 체중 ${wUsed}kg`,
    bodyHtml: `
      <div class="subnav" style="display:grid;grid-template-columns:repeat(${Math.min(4, editDrugMeta.length)},minmax(0,1fr));margin-bottom:12px;">
        ${editDrugMeta.map((dm) => `
          <button type="button" class="${selectedKey === dm.key ? 'is-active' : ''}" data-em-drug="${dm.key}">${esc(dm.label)}</button>
        `).join('')}
      </div>
      <div class="row-2">
        <label class="field">복용량 (mL)
          <input type="number" step="0.1" min="0.1" max="50" inputmode="decimal" id="emMl"
            value="${esc(row.doseMl)}" style="font-size:18px !important;font-weight:800;">
        </label>
        <label class="field">복용 시각
          <input type="datetime-local" id="emAt" value="${esc((row.at || '').slice(0, 16))}">
        </label>
      </div>
      <div class="row-2">
        <label class="field">제품명
          <input type="text" id="emProd" value="${esc(row.productName || '')}">
        </label>
        <label class="field">메모 (선택)
          <input type="text" id="emMemo" value="${esc(row.memo || '')}" placeholder="특이사항 메모">
        </label>
      </div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-danger" id="delLogConfirmBtn">삭제</button>
        <button type="button" class="btn btn-primary" style="flex:1;padding:11px;" id="emSaveBtn">수정 저장</button>
      </div>
    `,
    onMount: ({ q, qa, close }) => {
      qa('[data-em-drug]').forEach((b) => {
        b.onclick = () => {
          const prevSpec = ANTIPYRETICS.find((a) => a.key === selectedKey);
          selectedKey = b.dataset.emDrug;
          const nextSpec = ANTIPYRETICS.find((a) => a.key === selectedKey) || ANTIPYRETICS[0];
          qa('[data-em-drug]').forEach((x) => x.classList.toggle('is-active', x.dataset.emDrug === selectedKey));
          const prodInp = q('#emProd');
          const prevDefault = prevSpec?.defaultProduct || prevSpec?.shortName.split(' ')[0];
          const nextDefault = nextSpec?.defaultProduct || nextSpec?.shortName.split(' ')[0];
          if (!prodInp.value || prodInp.value === prevDefault || prodInp.value === prevSpec?.shortName.split(' ')[0]) {
            prodInp.value = nextDefault;
          }
        };
      });

      q('#emSaveBtn').onclick = () => {
        const ml = parseFloat(q('#emMl').value);
        if (!ml || ml <= 0 || ml > 60) { toast('올바른 복용량(mL)을 입력해 주세요.'); return; }
        const spec = ANTIPYRETICS.find((a) => a.key === selectedKey) || ANTIPYRETICS[0];
        const prod = q('#emProd').value.trim() || spec.defaultProduct || spec.shortName.split(' ')[0];
        upsertRecord('medLogs', {
          ...row,
          childId: child?.id || row.childId,
          at: q('#emAt').value || row.at,
          drugKey: spec.key,
          group: spec.group,
          productName: prod,
          concMgPerMl: spec.concMgPerMl,
          doseMl: Number(ml.toFixed(1)),
          doseMg: Math.round(ml * spec.concMgPerMl),
          weightKgUsed: wUsed,
          by: '',
          memo: q('#emMemo').value.trim(),
        });
        close();
        toast('투약 기록을 수정했습니다.');
      };

      q('#delLogConfirmBtn').onclick = () => {
        softDeleteRecord('medLogs', id);
        close();
        toast('투약 기록을 삭제했습니다.');
      };
    },
  });
}

/* ==========================================================================
   4. 성장 탭 (히어로 요약 + 최근 계측 2단 리스트 + 성장곡선·원장 팝업 분리)
   ========================================================================== */
const METRIC_META = {
  height: { label: '신장(키)', short: '키', unit: 'cm', field: 'heightCm' },
  weight: { label: '체중', short: '몸무게', unit: 'kg', field: 'weightKg' },
  head:   { label: '머리둘레', short: '머리둘레', unit: 'cm', field: 'headCm' },
  bmi:    { label: 'BMI', short: 'BMI', unit: 'kg/m²', field: 'bmiCalcVal' },
};

function renderGrowth() {
  const child = activeSingleChild();
  if (!child) return;
  const todayIso = today();
  const rows = enrichGrowthRows(child, state.data.growth);
  const last = latestGrowthComposite(rows);
  const recentRows = [...rows].reverse().slice(0, 6);

  const heroHw = last
    ? `${last.heightCm ? `${last.heightCm}cm` : '-'} · ${last.weightKg ? `${last.weightKg}kg` : '-'}`
    : '계측 기록 없음';
  const heroSub = last
    ? `${last.date} (${last.months}개월${last.source ? ` · ${last.source}` : ''})`
    : '새 신체계측 기록을 추가해 주세요';

  appEl.innerHTML = `
    <section class="wealth-hero">
      <div class="wh-main">
        <div class="wh-kicker">${esc(child.name)} 최근 신체계측</div>
        <div class="wh-val">${esc(heroHw)}</div>
        <div class="wh-sub">${esc(heroSub)}</div>
      </div>
      <div class="wh-box tap" data-open-gr-chart="height" role="button" tabindex="0">
        <div class="wh-box-top">
          <div class="wh-kicker">신장 백분위</div>
          <span class="wh-rate-badge info">${last?.pct?.height ? `${last.pct.height}p` : '-'}</span>
        </div>
        <div class="wh-num">${last?.heightCm ? `${last.heightCm}cm` : '-'}</div>
        <div class="wh-exact">${last?.heightVelocity ? `연간 성장속도 +${last.heightVelocity}cm` : '신장 성장곡선 보기'}</div>
      </div>
      <div class="wh-box tap" data-open-gr-chart="weight" role="button" tabindex="0">
        <div class="wh-box-top">
          <div class="wh-kicker">체중 백분위</div>
          <span class="wh-rate-badge up">${last?.pct?.weight ? `${last.pct.weight}p` : '-'}</span>
        </div>
        <div class="wh-num">${last?.weightKg ? `${last.weightKg}kg` : '-'}</div>
        <div class="wh-exact">${last?.bmiCalcVal ? `BMI ${last.bmiCalcVal} kg/m²` : (last?.headCm ? `머리둘레 ${last.headCm}cm` : '체중 성장곡선 보기')}</div>
      </div>
    </section>

    <section class="card">
      <div class="card-head" style="margin-bottom:6px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <h2>최근 계측 기록</h2>
          <span class="chip">${rows.length}건</span>
        </div>
        <button type="button" class="btn btn-sm btn-primary" id="openAddGrowthBtn">+ 계측 추가</button>
      </div>
      ${rows.length === 0
        ? '<div class="muted" style="padding:10px 2px;">등록된 성장 기록이 없습니다.</div>'
        : `<div class="bank-list">
            ${recentRows.map((r) => {
              const titleParts = [
                r.heightCm ? `${r.heightCm}cm` : '',
                r.weightKg ? `${r.weightKg}kg` : '',
                !r.heightCm && !r.weightKg && r.headCm ? `머리둘레 ${r.headCm}cm` : '',
              ].filter(Boolean).join(' · ');
              const subParts = [r.date, `${r.months}개월`, r.source].filter(Boolean).join(' · ');
              const pctParts = [
                r.pct?.height ? `키 ${r.pct.height}p` : '',
                r.pct?.weight ? `체중 ${r.pct.weight}p` : '',
              ].filter(Boolean).join(' · ');
              return `
                <button type="button" class="bank-row" data-gr-row="${esc(r.id)}">
                  <div class="bank-row-left">
                    <div class="brand-ava sm tone-blue">성장</div>
                    <div class="bank-title-wrap">
                      <div class="bank-title">${esc(titleParts)}</div>
                      <div class="bank-desc">(${esc(subParts)})</div>
                    </div>
                  </div>
                  <div class="bank-row-right">
                    <div>
                      <div class="bank-amt" style="font-size:14.5px;">${esc(pctParts || `${r.months}개월`)}</div>
                      ${r.heightVelocity ? `<div class="bank-amt-sub">+${r.heightVelocity}cm/년</div>` : ''}
                    </div>
                    <span class="bank-chev">›</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>`}
    </section>

    <div class="action-strip">
      ${actionPillHtml('actGrowthChart', SVG.trend, '표준 성장곡선 그래프')}
      ${actionPillHtml('actGrowthLedger', SVG.list, `전체 신체계측 원장 (${rows.length}건)`)}
      ${actionPillHtml('actGrowthPdf', SVG.doc, '성장 · 검진 리포트 PDF')}
    </div>
  `;

  document.getElementById('openAddGrowthBtn').onclick = () => openAddGrowthSheet(child, todayIso);
  document.getElementById('actGrowthChart').onclick = () => openGrowthChartModal(child, state.ui.growthMetric || 'height');
  document.getElementById('actGrowthLedger').onclick = () => openGrowthLedgerModal(child, rows);
  document.getElementById('actGrowthPdf').onclick = () => openPdfExportSheet({ defaultScope: 'growth_sched', defaultChildId: child.id });

  appEl.querySelectorAll('[data-open-gr-chart]').forEach((box) => {
    box.onclick = () => openGrowthChartModal(child, box.dataset.openGrChart);
  });

  appEl.querySelectorAll('[data-gr-row]').forEach((btn) => {
    btn.onclick = () => {
      const r = rows.find((x) => x.id === btn.dataset.grRow);
      if (r) openGrowthRowDetailSheet(child, r);
    };
  });
}

function openGrowthChartModal(child, initMetric = 'height') {
  let metric = METRIC_META[initMetric] ? initMetric : 'height';
  let modalChart = null;
  const todayIso = today();
  const rows = enrichGrowthRows(child, state.data.growth);
  const isSecond = (state.data.children || []).findIndex((x) => x.id === child.id) === 1;
  const lineCol = isSecond ? '#e64980' : '#3182f6';

  openHealthModal({
    title: `${child.name} · 표준 성장곡선`,
    subtitle: '2017 소아청소년 성장도표 · WHO 백분위 기준 (5p · 50p · 95p)',
    size: 'xwide',
    bodyHtml: `
      <div class="subnav-bar" style="margin-bottom:12px;">
        <div class="subnav" id="grModalMetricBar">
          ${Object.entries(METRIC_META).map(([k, m]) => `
            <button type="button" class="${metric === k ? 'is-active' : ''}" data-gm-key="${k}">${esc(m.short)}</button>
          `).join('')}
        </div>
      </div>
      <div class="chart-box tall"><canvas id="modalGrowthCanvas"></canvas></div>
    `,
    onClose: () => { if (modalChart) modalChart.destroy(); },
    onMount: ({ q, qa }) => {
      const paintChart = () => {
        state.ui.growthMetric = metric;
        saveUI();
        if (modalChart) {
          modalChart.destroy();
          modalChart = null;
        }
        const canvas = q('#modalGrowthCanvas');
        if (!canvas || !window.Chart) return;
        const meta = METRIC_META[metric] || METRIC_META.height;
        const curAgeM = ageMonthsOn(child.birthDate, todayIso);
        const maxM = Math.min(144, Math.max(24, Math.ceil((curAgeM + 12) / 12) * 12));
        const ref = buildGrowthReferenceCurve(child.sex, metric, maxM);
        const childPts = rows
          .filter((r) => r[meta.field] !== null && r[meta.field] !== undefined)
          .map((r) => ({ x: r.months, y: Number(r[meta.field]) }));

        modalChart = new window.Chart(canvas, {
          type: 'line',
          data: {
            datasets: [
              { label: child.shortName, data: childPts, borderColor: lineCol, backgroundColor: lineCol, borderWidth: 3, pointRadius: 5, tension: 0.2 },
              { label: '95백분위', data: ref.p95, borderColor: 'rgba(139,149,161,0.45)', borderWidth: 1.1, borderDash: [4, 4], pointRadius: 0 },
              { label: '50백분위', data: ref.p50, borderColor: 'rgba(12,166,120,0.8)', borderWidth: 1.8, borderDash: [5, 3], pointRadius: 0 },
              { label: '5백분위', data: ref.p5, borderColor: 'rgba(139,149,161,0.45)', borderWidth: 1.1, borderDash: [4, 4], pointRadius: 0 },
            ],
          },
          options: {
            animation: { duration: 180 },
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { boxWidth: 12, font: { size: 11.5 } } } },
            scales: {
              x: { type: 'linear', title: { display: true, text: '월령 (개월)' }, min: metric === 'bmi' ? 24 : 0, max: metric === 'head' ? Math.min(72, maxM) : maxM },
              y: { type: 'linear', title: { display: true, text: `${meta.short} (${meta.unit})` } },
            },
          },
        });
      };

      qa('[data-gm-key]').forEach((btn) => {
        btn.onclick = () => {
          metric = btn.dataset.gmKey;
          qa('[data-gm-key]').forEach((x) => x.classList.toggle('is-active', x.dataset.gmKey === metric));
          paintChart();
        };
      });
      requestAnimationFrame(paintChart);
    },
  });
}

function openGrowthLedgerModal(child, rows) {
  const ordered = [...rows].reverse();
  openHealthModal({
    title: `${child.name} · 신체계측 전체 원장`,
    subtitle: `총 ${rows.length}건 · 행을 선택하면 기록을 수정할 수 있습니다`,
    size: 'xwide',
    bodyHtml: ordered.length === 0
      ? '<div class="muted" style="padding:18px 4px;text-align:center;">등록된 계측 기록이 없습니다.</div>'
      : `
        <div class="table-wrap" style="max-height:62vh;overflow:auto;">
          <table>
            <thead>
              <tr>
                <th>측정일</th>
                <th class="num">월령</th>
                <th class="num">신장 (백분위)</th>
                <th class="num">체중 (백분위)</th>
                <th class="num">머리둘레</th>
                <th class="num">BMI</th>
                <th>측정처</th>
              </tr>
            </thead>
            <tbody>
              ${ordered.map((r) => `
                <tr class="tap-row" data-gl-id="${esc(r.id)}">
                  <td><b>${esc(r.date)}</b></td>
                  <td class="num">${r.months}개월</td>
                  <td class="num">${r.heightCm ? `<b>${r.heightCm}cm</b>${r.pct?.height ? ` <span class="muted">(${r.pct.height}p)</span>` : ''}` : '-'}</td>
                  <td class="num">${r.weightKg ? `<b>${r.weightKg}kg</b>${r.pct?.weight ? ` <span class="muted">(${r.pct.weight}p)</span>` : ''}` : '-'}</td>
                  <td class="num">${r.headCm ? `${r.headCm}cm` : '-'}</td>
                  <td class="num">${r.bmiCalcVal ?? '-'}</td>
                  <td class="muted">${esc(r.source || '-')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `,
    onMount: ({ qa }) => {
      qa('[data-gl-id]').forEach((tr) => {
        tr.onclick = () => {
          const r = rows.find((x) => x.id === tr.dataset.glId);
          if (r) openGrowthRowDetailSheet(child, r);
        };
      });
    },
  });
}

function openAddGrowthSheet(child, todayIso) {
  openHealthModal({
    title: `${child.shortName} 계측 기록 추가`,
    subtitle: '입력한 최신 체중은 해열제 권장 용량에 즉시 반영됩니다',
    bodyHtml: `
      <div class="row-2">
        <label class="field">측정일
          <input type="date" id="grDate" value="${todayIso}">
        </label>
        <label class="field">측정처 (선택)
          <input type="text" id="grSource" placeholder="가정 측정 · 소아청소년과">
        </label>
      </div>
      <div class="row-3">
        <label class="field">키 (cm)
          <input type="number" step="0.1" id="grH" placeholder="예: 108.2">
        </label>
        <label class="field">몸무게 (kg)
          <input type="number" step="0.1" id="grW" placeholder="예: 17.3">
        </label>
        <label class="field">머리둘레 (cm)
          <input type="number" step="0.1" id="grHC" placeholder="선택">
        </label>
      </div>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11.5px;margin-top:6px;" id="saveGrowthSheetBtn">저장</button>
    `,
    onMount: ({ q, close }) => {
      q('#saveGrowthSheetBtn').onclick = () => {
        const dt = q('#grDate').value;
        const h = parseFloat(q('#grH').value);
        const w = parseFloat(q('#grW').value);
        const hc = parseFloat(q('#grHC').value);
        if (!dt || (!h && !w && !hc)) { toast('키 또는 몸무게를 입력해 주세요.'); return; }
        upsertRecord('growth', {
          id: uid('gr'),
          childId: child.id,
          date: dt,
          heightCm: h > 0 ? h : null,
          weightKg: w > 0 ? w : null,
          headCm: hc > 0 ? hc : null,
          bmi: null,
          officialPct: null,
          source: q('#grSource').value.trim() || '가정 측정',
          memo: '',
        });
        delete weightOverrideDraft[child.id];
        close();
        toast('성장 기록을 저장했습니다.');
      };
    },
  });
}

function openGrowthRowDetailSheet(child, r) {
  const subParts = [
    r.pct?.height ? `키 ${r.pct.height}백분위` : '',
    r.pct?.weight ? `체중 ${r.pct.weight}백분위` : '',
    r.heightVelocity ? `성장속도 +${r.heightVelocity}cm/년` : '',
  ].filter(Boolean).join(' · ');

  openHealthModal({
    title: `${child.shortName} · ${r.date} (${r.months}개월)`,
    subtitle: subParts,
    bodyHtml: `
      <div class="row-2">
        <label class="field">측정일
          <input type="date" id="egDate" value="${esc(r.date)}">
        </label>
        <label class="field">측정처
          <input type="text" id="egSource" value="${esc(r.source || '')}">
        </label>
      </div>
      <div class="row-3">
        <label class="field">키 (cm)
          <input type="number" step="0.1" id="egH" value="${r.heightCm ?? ''}">
        </label>
        <label class="field">몸무게 (kg)
          <input type="number" step="0.1" id="egW" value="${r.weightKg ?? ''}">
        </label>
        <label class="field">머리둘레 (cm)
          <input type="number" step="0.1" id="egHC" value="${r.headCm ?? ''}">
        </label>
      </div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-danger" id="delGrBtn">삭제</button>
        <button type="button" class="btn btn-primary" style="flex:1;padding:11px;" id="saveEditGrBtn">수정 저장</button>
      </div>
    `,
    onMount: ({ q, close }) => {
      q('#saveEditGrBtn').onclick = () => {
        const dt = q('#egDate').value;
        const h = parseFloat(q('#egH').value);
        const w = parseFloat(q('#egW').value);
        const hc = parseFloat(q('#egHC').value);
        if (!dt || (!h && !w && !hc)) { toast('키 또는 몸무게를 입력해 주세요.'); return; }
        upsertRecord('growth', {
          ...r,
          date: dt,
          heightCm: h > 0 ? h : null,
          weightKg: w > 0 ? w : null,
          headCm: hc > 0 ? hc : null,
          source: q('#egSource').value.trim(),
        });
        delete weightOverrideDraft[child.id];
        close();
        toast('성장 기록을 수정했습니다.');
      };
      q('#delGrBtn').onclick = () => {
        softDeleteRecord('growth', r.id);
        close();
        toast('성장 기록을 삭제했습니다.');
      };
    },
  });
}

/* ==========================================================================
   5. 응급·약국 탭 (단색 검색바 + 캡슐 스위치 + 토스형 2단 의료기관 리스트)
   ========================================================================== */
function renderEmergency() {
  if (!emState.data && !emState.loading && !emState.error) {
    fetchEmergencyInfo({ useGps: true }).then(() => {
      if (state.ui.view === 'emergency') renderEmergency();
    });
  }

  const isSearching = !!emState.searchQuery;
  const activeBundle = isSearching ? emState.searchData : emState.data;
  const sub = state.ui.emTab || 'er';

  const erCount = activeBundle?.erList?.length ?? 0;
  const mlCount = activeBundle?.moonlightList?.length ?? 0;
  const phCount = activeBundle?.pharmacyList?.length ?? 0;

  const parts = [];
  const keyBanner = nmcKeyExpiryBannerHtml(today());
  if (keyBanner) parts.push(keyBanner);

  const areaTxt = isSearching
    ? `'${emState.searchQuery}' 전국 실시간 검색`
    : `${emState.coords?.label || state.data.settings.defaultAreaLabel}${emState.lastFetchedAt ? ` · ${emState.lastFetchedAt}` : ''}`;

  parts.push(`
    <section class="card" style="padding:16px 18px;">
      <form id="emSearchForm" class="search-bar-box">
        ${SVG.search}
        <input type="search" id="emSearchInp" value="${esc(emState.searchQuery)}" placeholder="병원 · 약국 이름 검색 (예: 삼성서울, 인하대)">
        ${emState.searchQuery ? '<button type="button" class="btn btn-sm btn-quiet" id="emClearSearchBtn" style="padding:4px 8px;">✕</button>' : ''}
        <button type="submit" class="btn btn-sm btn-primary" style="flex-shrink:0;">검색</button>
      </form>

      <div class="subnav-bar" style="margin:12px 0 0;">
        <div class="subnav">
          <button type="button" class="${sub === 'er' ? 'is-active' : ''}" data-em-tab="er">
            응급실${activeBundle ? ` (${erCount})` : ''}
          </button>
          <button type="button" class="${sub === 'moonlight' ? 'is-active' : ''}" data-em-tab="moonlight">
            ${isSearching ? '병·의원' : '달빛병원'}${activeBundle ? ` (${mlCount})` : ''}
          </button>
          <button type="button" class="${sub === 'pharmacy' ? 'is-active' : ''}" data-em-tab="pharmacy">
            약국${activeBundle ? ` (${phCount})` : ''}
          </button>
        </div>

        <div class="btn-row">
          <span class="chip" style="display:inline-flex;align-items:center;gap:4px;">${SVG.pin}<span>${esc(areaTxt)}</span></span>
          ${isSearching
            ? '<button type="button" class="btn btn-sm" id="emBackNearbyBtn">주변 보기</button>'
            : `<button type="button" class="btn btn-sm" id="emRefreshGpsBtn" ${emState.loading ? 'disabled' : ''}>내 위치</button>
               <button type="button" class="btn btn-sm" id="emRefreshHomeBtn" ${emState.loading ? 'disabled' : ''}>기본 위치</button>`}
        </div>
      </div>
    </section>
  `);

  const busy = isSearching ? emState.searchLoading : emState.loading;
  const err = isSearching ? emState.searchError : emState.error;

  if (busy) {
    parts.push('<div class="card muted" style="text-align:center;padding:30px 16px;">실시간 의료기관 현황을 조회하는 중입니다…</div>');
  } else if (err === 'SETUP_NEEDED') {
    parts.push(`
      <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <h2>중계기 주소 설정 필요</h2>
          <div class="muted" style="margin-top:3px;">설정 탭에서 Cloudflare Worker 주소를 확인해 주세요.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="emGoSetupBtn">설정 열기</button>
      </div>
    `);
  } else if (err) {
    parts.push(`<div class="notice danger">${esc(err)}</div>`);
  } else if (activeBundle) {
    const list = sub === 'er'
      ? activeBundle.erList
      : (sub === 'moonlight' ? activeBundle.moonlightList : activeBundle.pharmacyList);

    if (!list || list.length === 0) {
      parts.push('<div class="card muted" style="text-align:center;padding:24px;">조건에 해당하는 의료기관 · 약국이 없습니다.</div>');
    } else {
      parts.push(`
        <section class="card" style="padding:12px 14px;">
          <div class="bank-list">
            ${list.map((item, idx) => renderHospitalRow(item, sub, idx)).join('')}
          </div>
        </section>
      `);
    }
  }

  appEl.innerHTML = parts.join('');

  document.getElementById('emSearchForm').onsubmit = async (e) => {
    e.preventDefault();
    const q = document.getElementById('emSearchInp').value.trim();
    if (!q) {
      clearEmergencySearch();
      renderEmergency();
      return;
    }
    const p = searchEmergencyInfo(q);
    renderEmergency();
    const res = await p;
    if (res) {
      if ((res.erList?.length || 0) > 0) state.ui.emTab = 'er';
      else if ((res.moonlightList?.length || 0) > 0) state.ui.emTab = 'moonlight';
      else if ((res.pharmacyList?.length || 0) > 0) state.ui.emTab = 'pharmacy';
    }
    if (state.ui.view === 'emergency') renderEmergency();
  };

  const clrBtn = document.getElementById('emClearSearchBtn');
  if (clrBtn) clrBtn.onclick = () => { clearEmergencySearch(); renderEmergency(); };
  const backBtn = document.getElementById('emBackNearbyBtn');
  if (backBtn) backBtn.onclick = () => { clearEmergencySearch(); renderEmergency(); };

  appEl.querySelectorAll('[data-em-tab]').forEach((btn) => {
    btn.onclick = () => { state.ui.emTab = btn.dataset.emTab; saveUI(); renderEmergency(); };
  });

  const gpsBtn = document.getElementById('emRefreshGpsBtn');
  if (gpsBtn) {
    gpsBtn.onclick = async () => {
      const p = fetchEmergencyInfo({ useGps: true });
      renderEmergency();
      await p;
      if (state.ui.view === 'emergency') renderEmergency();
    };
  }
  const homeBtn = document.getElementById('emRefreshHomeBtn');
  if (homeBtn) {
    homeBtn.onclick = async () => {
      emState.coords = null;
      const p = fetchEmergencyInfo({ useGps: false });
      renderEmergency();
      await p;
      if (state.ui.view === 'emergency') renderEmergency();
    };
  }
  const setupBtn = document.getElementById('emGoSetupBtn');
  if (setupBtn) setupBtn.onclick = () => switchView('settings');

  appEl.querySelectorAll('[data-hosp-idx]').forEach((btn) => {
    btn.onclick = () => {
      const list = sub === 'er'
        ? activeBundle?.erList
        : (sub === 'moonlight' ? activeBundle?.moonlightList : activeBundle?.pharmacyList);
      const item = list?.[Number(btn.dataset.hospIdx)];
      if (item) openHospitalDetailSheet(item, sub);
    };
  });
}

function renderHospitalRow(item, kind, idx) {
  const links = buildNavLinks(item);
  const distTxt = item.distanceKm !== null && item.distanceKm !== undefined ? `${item.distanceKm}km` : '';
  let dotColor = 'green';
  let avaText = '진료';
  let avaTone = 'blue';
  let primaryBadge = '';
  const subParts = [];
  if (distTxt) subParts.push(distTxt);

  if (kind === 'er') {
    const hasPed = item.pedBeds !== null && item.pedBeds !== undefined;
    const hasAvail = hasPed ? item.pedBeds > 0 : (item.genBeds ?? 0) > 0;
    dotColor = hasAvail ? (item.pedAlerts?.length ? 'amber' : 'green') : 'red';
    avaText = '응급';
    avaTone = dotColor === 'green' ? 'green' : (dotColor === 'amber' ? 'amber' : 'rose');

    if (hasPed) {
      const cls = item.pedBeds > 0 ? 'badge-good' : 'badge-bad';
      const txt = item.pedBeds < 0 ? `소아 대기 ${Math.abs(item.pedBeds)}` : `소아 ${item.pedBeds}${item.pedBedsTotal ? `/${item.pedBedsTotal}` : ''}석`;
      primaryBadge = `<span class="badge ${cls}">${esc(txt)}</span>`;
    } else if (item.genBeds !== null && item.genBeds !== undefined) {
      const cls = item.genBeds > 0 ? 'badge-good' : 'badge-bad';
      const txt = item.genBeds < 0 ? `일반 대기 ${Math.abs(item.genBeds)}` : `일반 ${item.genBeds}석`;
      primaryBadge = `<span class="badge ${cls}">${esc(txt)}</span>`;
    }

    if (hasPed && item.genBeds !== null && item.genBeds !== undefined) {
      subParts.push(item.genBeds < 0 ? `일반 대기 ${Math.abs(item.genBeds)}` : `일반 ${item.genBeds}석`);
    }
    if (item.pedAlerts?.length) subParts.push(`실시간 공지 ${item.pedAlerts.length}건`);
    if (!subParts.length && item.addr) subParts.push(item.addr);
  } else {
    const isOpen = item.openState === 'open';
    const isClosing = item.openState === 'closing';
    dotColor = isOpen ? 'green' : isClosing ? 'amber' : 'red';
    avaText = kind === 'pharmacy' ? '약국' : (item.isMoonlight ? '달빛' : '진료');
    avaTone = kind === 'pharmacy'
      ? (isOpen ? 'teal' : 'slate')
      : (item.isMoonlight ? 'indigo' : (isOpen ? 'blue' : 'slate'));
    const cls = isOpen ? 'badge-good' : isClosing ? 'badge-warn' : 'badge-muted';
    primaryBadge = `<span class="badge ${cls}">${esc(item.statusLabel || '운영정보')}</span>`;
    if (item.todayHours) subParts.push(item.todayHours);
    else if (item.addr) subParts.push(item.addr);
  }

  return `
    <div class="bank-row static" style="padding:12px 8px;">
      <button type="button" class="bank-row-left" data-hosp-idx="${idx}" style="border:0;background:transparent;padding:0;cursor:pointer;text-align:left;font-family:inherit;color:inherit;">
        <div class="brand-ava tone-${avaTone}">${avaText}</div>
        <div class="bank-title-wrap">
          <div class="bank-title">
            <span class="traffic-dot ${dotColor}"></span>
            <span>${esc(item.name)}</span>
          </div>
          <div class="bank-desc">(${esc(subParts.join(' · ') || '상세 정보 보기')})</div>
        </div>
      </button>
      <div class="bank-row-right">
        ${primaryBadge}
        <div class="hosp-actions">
          ${links.tel ? `<a class="icon-sq-btn call" href="${esc(links.tel)}" aria-label="전화 걸기">${SVG.phone}</a>` : ''}
          ${links.tmap
            ? `<a class="icon-sq-btn" href="${esc(links.tmap)}" aria-label="길안내">${SVG.nav}</a>`
            : `<button type="button" class="icon-sq-btn" data-hosp-idx="${idx}" aria-label="상세 위치">${SVG.nav}</button>`}
        </div>
      </div>
    </div>
  `;
}

function openHospitalDetailSheet(item, kind) {
  const links = buildNavLinks(item);
  const subParts = [
    item.divName || '',
    item.distanceKm !== null && item.distanceKm !== undefined ? `${item.distanceKm}km` : '',
    item.updatedLabel || '',
  ].filter(Boolean).join(' · ');

  let detailHtml = `<div class="tile" style="margin-bottom:12px;font-size:13.5px;line-height:1.5;">${esc(item.addr || '주소 정보 없음')}</div>`;

  if (kind === 'er') {
    detailHtml += `
      <div class="row-2" style="margin-bottom:12px;">
        <div class="tile">
          <div class="label">소아응급 가용 병상</div>
          <div class="value">${item.pedBeds !== null && item.pedBeds !== undefined ? `${item.pedBeds}${item.pedBedsTotal ? ` / ${item.pedBedsTotal}` : ''}석` : '별도 표기 없음'}</div>
        </div>
        <div class="tile">
          <div class="label">일반응급 가용 병상</div>
          <div class="value">${item.genBeds !== null && item.genBeds !== undefined ? `${item.genBeds}${item.genBedsTotal ? ` / ${item.genBedsTotal}` : ''}석` : '-'}</div>
        </div>
      </div>
      ${item.pedAlerts?.length ? `
        <div class="notice danger" style="margin-bottom:10px;">
          <div style="font-weight:800;margin-bottom:4px;">소아 · 응급 실시간 공지 (${item.pedAlerts.length}건)</div>
          ${item.pedAlerts.map((m) => `<div>· ${esc(m)}</div>`).join('')}
        </div>
      ` : ''}
      ${item.otherAlerts?.length ? `
        <details class="more" style="margin-bottom:10px;">
          <summary>기타 진료과 공지 (${item.otherAlerts.length}건)</summary>
          <div class="muted" style="padding-top:6px;line-height:1.5;">${item.otherAlerts.map((m) => `<div>· ${esc(m)}</div>`).join('')}</div>
        </details>
      ` : ''}
    `;
  } else {
    detailHtml += `
      <div class="tile" style="margin-bottom:12px;font-size:13px;line-height:1.6;">
        <div>운영 상태 · <b>${esc(item.statusLabel || '-')}</b></div>
        ${item.scheduleSummary ? `<div>진료 시간 · ${esc(item.scheduleSummary)}</div>` : (item.todayHours ? `<div>오늘 시간 · ${esc(item.todayHours)}</div>` : '')}
      </div>
    `;
  }

  detailHtml += `
    <div class="nav-action-grid">
      ${links.tel ? `<a class="btn btn-primary" href="${esc(links.tel)}">전화 (${esc(item.tel)})</a>` : ''}
      ${links.tmap ? `<a class="btn" href="${esc(links.tmap)}">티맵 길안내</a>` : ''}
      <a class="btn" href="${esc(links.naver)}" target="_blank" rel="noopener">네이버지도</a>
      <a class="btn" href="${esc(links.kakao)}" target="_blank" rel="noopener">카카오맵</a>
    </div>
  `;

  openHealthModal({
    title: item.name,
    subtitle: subParts,
    bodyHtml: detailHtml,
  });
}

/* ==========================================================================
   6. 설정 · 공유 메모 탭 (첫 화면 요약 리스트 + 세부 설정 바텀시트 분리)
   ========================================================================== */
function renderSettings() {
  const s = state.data.settings;
  const kids = state.data.children || [];
  const memos = (state.data.memos || []).filter((m) => !m.deleted);
  const permOn = gd.isPermanentMode();

  const syncDesc = permOn
    ? 'Cloudflare Worker 영구 연결 · 재로그인 불필요'
    : (gd.drive.fileId ? '구글 드라이브 1시간 임시 연결' : '접속 암호 연결 필요');
  const kidsDesc = kids.map((c) => `${c.name} (${c.birthDate})`).join(' · ') || '자녀 정보 없음';
  const apiDesc = [s.defaultAreaLabel, s.nmcKeyExpiresAt ? `인증키 만료 ${s.nmcKeyExpiresAt}` : '공공데이터 인증키'].filter(Boolean).join(' · ');

  appEl.innerHTML = `
    <section class="card">
      <div class="card-head" style="margin-bottom:6px;">
        <h2>동기화 및 환경 설정</h2>
        ${gd.drive.fileId ? `
          <div class="btn-row">
            <button type="button" class="btn btn-sm" id="gdPullNowBtn">받아오기</button>
            <button type="button" class="btn btn-sm" id="gdPushNowBtn">저장하기</button>
          </div>
        ` : ''}
      </div>

      <div class="bank-list">
        <button type="button" class="bank-row" id="openSyncModalRow">
          <div class="bank-row-left">
            <div class="brand-ava sm tone-${permOn ? 'green' : 'amber'}">연동</div>
            <div class="bank-title-wrap">
              <div class="bank-title">클라우드 실시간 동기화</div>
              <div class="bank-desc">(${esc(syncDesc)})</div>
            </div>
          </div>
          <div class="bank-row-right">
            <span class="badge ${permOn ? 'badge-good' : (gd.drive.fileId ? 'badge-warn' : 'badge-muted')}">
              ${permOn ? '영구 연결' : (gd.drive.fileId ? '임시 연결' : '미연결')}
            </span>
            <span class="bank-chev">›</span>
          </div>
        </button>

        <button type="button" class="bank-row" id="openProfileModalRow">
          <div class="bank-row-left">
            <div class="brand-ava sm tone-blue">자녀</div>
            <div class="bank-title-wrap">
              <div class="bank-title">자녀 프로필</div>
              <div class="bank-desc">(${esc(kidsDesc)})</div>
            </div>
          </div>
          <div class="bank-row-right">
            <span class="muted">${kids.length}명</span>
            <span class="bank-chev">›</span>
          </div>
        </button>

        <button type="button" class="bank-row" id="openApiModalRow">
          <div class="bank-row-left">
            <div class="brand-ava sm tone-teal">위치</div>
            <div class="bank-title-wrap">
              <div class="bank-title">응급실 기본 위치 · 공공데이터 키</div>
              <div class="bank-desc">(${esc(apiDesc)})</div>
            </div>
          </div>
          <div class="bank-row-right">
            <span class="muted">관리</span>
            <span class="bank-chev">›</span>
          </div>
        </button>
      </div>
    </section>

    <section class="card">
      <div class="card-head" style="margin-bottom:10px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <h2>공유 메모</h2>
          <span class="chip">${memos.length}건</span>
        </div>
      </div>

      <form id="memoForm" style="display:flex;gap:8px;margin-bottom:12px;">
        <input type="text" id="memoInput" placeholder="진료 코멘트 · 복약 메모 추가" style="margin:0;">
        <button type="submit" class="btn btn-primary" style="flex-shrink:0;">추가</button>
      </form>

      ${memos.length === 0
        ? '<div class="muted" style="padding:6px 2px;">등록된 메모가 없습니다.</div>'
        : `<div class="bank-list">
            ${memos.map((m) => `
              <div class="bank-row static" style="padding:11px 8px;">
                <div class="bank-row-left">
                  <div class="brand-ava sm tone-amber">메모</div>
                  <div class="bank-title-wrap">
                    <div class="bank-title">${esc(m.text)}</div>
                    <div class="bank-desc">(${esc((m.at || '').replace('T', ' ').slice(0, 16))})</div>
                  </div>
                </div>
                <button type="button" class="btn btn-sm btn-quiet" data-del-memo="${esc(m.id)}" aria-label="메모 삭제">✕</button>
              </div>
            `).join('')}
          </div>`}
    </section>

    <div class="action-strip">
      ${actionPillHtml('settingsPdfExportBtn', SVG.doc, '건강수첩 통합 PDF 출력')}
      ${actionPillHtml('openBackupModalBtn', SVG.backup, '데이터 백업 · 기기 잠금')}
    </div>
  `;

  document.getElementById('openSyncModalRow').onclick = () => openSyncConfigModal();
  document.getElementById('openProfileModalRow').onclick = () => openProfileModal();
  document.getElementById('openApiModalRow').onclick = () => openApiSettingsModal();
  document.getElementById('settingsPdfExportBtn').onclick = () => openPdfExportSheet({ defaultScope: 'all', defaultChildId: state.ui.child });
  document.getElementById('openBackupModalBtn').onclick = () => openBackupModal();

  const pullNow = document.getElementById('gdPullNowBtn');
  if (pullNow) {
    pullNow.onclick = async () => {
      try {
        await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'merge' }) });
        toast('최신 데이터를 동기화했습니다.');
        render();
      } catch (e) { toast(e.message); }
    };
  }
  const pushNow = document.getElementById('gdPushNowBtn');
  if (pushNow) {
    pushNow.onclick = async () => {
      try {
        await gd.push({ merge: (inc) => applyIncoming(inc, { mode: 'merge' }) });
        toast('저장이 완료되었습니다.');
        render();
      } catch (e) { toast(e.message); }
    };
  }

  document.getElementById('memoForm').onsubmit = (e) => {
    e.preventDefault();
    const inp = document.getElementById('memoInput');
    const txt = inp.value.trim();
    if (!txt) return;
    upsertRecord('memos', { id: uid('mm'), text: txt, at: localDateTimeValue() });
    inp.value = '';
    toast('메모가 추가되었습니다.');
  };
  appEl.querySelectorAll('[data-del-memo]').forEach((btn) => {
    btn.onclick = () => { softDeleteRecord('memos', btn.dataset.delMemo); toast('메모를 삭제했습니다.'); };
  });
}

function openSyncConfigModal() {
  const s = state.data.settings;
  const permOn = gd.isPermanentMode();
  const workerDefault = gd.drive.workerUrl || s.proxyUrl || CONFIG.defaultWorkerUrl || '';

  openHealthModal({
    title: '클라우드 실시간 동기화',
    subtitle: permOn ? '현재 Cloudflare Worker 영구 동기화가 활성화되어 있습니다' : '부부 전용 접속 암호로 영구 동기화를 연결합니다',
    bodyHtml: `
      <label class="field">중계기(Cloudflare Worker) 주소
        <input type="url" id="stWorkerAuthUrl" value="${esc(workerDefault)}" placeholder="https://...workers.dev">
      </label>
      <label class="field">부부 전용 접속 암호
        <input type="password" id="stPasscodeInp" placeholder="${permOn ? '암호 재입력 시 재연결' : '부부 전용 암호 입력'}">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11.5px;margin-top:4px;" id="stConnectPermBtn">
        ${permOn ? '영구 동기화 재검증' : '영구 동기화 연결'}
      </button>
      ${gd.drive.fileId ? `
        <div class="btn-row" style="margin-top:12px;justify-content:space-between;">
          <span class="muted">현재 기기 연결 상태</span>
          <button type="button" class="btn btn-sm btn-danger" id="gdSignOutLockBtn">이 기기 연결 해제 · 잠금</button>
        </div>
      ` : ''}
    `,
    onMount: ({ q, close }) => {
      q('#stConnectPermBtn').onclick = async () => {
        const pass = q('#stPasscodeInp').value.trim();
        const wUrl = q('#stWorkerAuthUrl').value.trim();
        if (!pass) { toast('접속 암호를 입력해 주세요.'); return; }
        const btn = q('#stConnectPermBtn');
        btn.disabled = true;
        try {
          await gd.connectWithPasscode({
            workerUrl: wUrl,
            passcode: pass,
            merge: (inc) => applyIncoming(inc, { mode: 'merge' }),
          });
          close();
          toast('영구 자동 동기화가 연결되었습니다.');
          render();
        } catch (e) {
          toast(e.message);
          btn.disabled = false;
        }
      };

      if (q('#gdSignOutLockBtn')) {
        q('#gdSignOutLockBtn').onclick = async () => {
          gd.signOut();
          await clearDeviceCache();
          close();
          toast('이 기기의 연결을 해제하고 잠금 상태로 전환했습니다.');
          render();
        };
      }
    },
  });
}

function openProfileModal() {
  const kids = state.data.children || [];
  openHealthModal({
    title: '자녀 프로필 설정',
    subtitle: '생년월일을 기준으로 예방접종과 영유아검진 시기가 자동 계산됩니다',
    bodyHtml: `
      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:12px;">
        ${kids.map((c, i) => `
          <div class="tile">
            <div class="row-3">
              <label class="field" style="margin:0;">이름<input type="text" data-ch-idx="${i}" data-ch-key="name" value="${esc(c.name)}"></label>
              <label class="field" style="margin:0;">표시 이름<input type="text" data-ch-idx="${i}" data-ch-key="shortName" value="${esc(c.shortName)}"></label>
              <label class="field" style="margin:0;">생년월일<input type="date" data-ch-idx="${i}" data-ch-key="birthDate" value="${esc(c.birthDate)}"></label>
            </div>
          </div>
        `).join('')}
      </div>
      <button type="button" class="btn btn-primary" style="width:100%;padding:11.5px;" id="stSaveProfileBtn">프로필 저장</button>
    `,
    onMount: ({ q, qa, close }) => {
      q('#stSaveProfileBtn').onclick = () => {
        qa('[data-ch-idx]').forEach((inp) => {
          const idx = Number(inp.dataset.chIdx);
          const key = inp.dataset.chKey;
          if (state.data.children[idx]) state.data.children[idx][key] = inp.value.trim();
        });
        touch();
        close();
        toast('자녀 프로필을 저장했습니다.');
      };
    },
  });
}

function openApiSettingsModal() {
  const s = state.data.settings;
  const workerDefault = gd.drive.workerUrl || s.proxyUrl || CONFIG.defaultWorkerUrl || '';

  openHealthModal({
    title: '응급실 기본 위치 · 공공데이터 키',
    subtitle: 'GPS 미사용 시 기본 위치 좌표를 기준으로 주변 의료기관을 조회합니다',
    bodyHtml: `
      <label class="field">Cloudflare Worker 주소
        <input type="url" id="stProxyUrl" value="${esc(s.proxyUrl || workerDefault)}">
      </label>
      <label class="field">공공데이터포털 일반 인증키 (Decoding)
        <input type="password" id="stNmcKey" value="${esc(s.nmcServiceKey)}">
      </label>
      <div class="row-2" style="align-items:end;">
        <label class="field">인증키 만료일
          <input type="date" id="stNmcExp" value="${esc(s.nmcKeyExpiresAt || '')}">
        </label>
        <div class="field"><button type="button" class="btn" style="width:100%;" id="stExtend2YrBtn">+2년 연장 반영</button></div>
      </div>
      <div class="row-3">
        <label class="field">기본 위치명<input type="text" id="stAreaLabel" value="${esc(s.defaultAreaLabel)}"></label>
        <label class="field">위도<input type="number" step="0.0001" id="stLat" value="${esc(s.defaultLat)}"></label>
        <label class="field">경도<input type="number" step="0.0001" id="stLon" value="${esc(s.defaultLon)}"></label>
      </div>
      <div class="btn-row" style="justify-content:space-between;margin-top:6px;">
        <button type="button" class="btn" id="stSetCurrentGpsBtn">현재 GPS 채우기</button>
        <button type="button" class="btn btn-primary" style="padding:9px 22px;" id="stSaveApiBtn">저장</button>
      </div>
    `,
    onMount: ({ q, close }) => {
      q('#stSetCurrentGpsBtn').onclick = async () => {
        try {
          const pos = await getCurrentGps();
          q('#stLat').value = pos.lat;
          q('#stLon').value = pos.lon;
          toast('현재 GPS 좌표를 반영했습니다.');
        } catch (e) { toast(e.message); }
      };
      q('#stExtend2YrBtn').onclick = () => {
        const base = q('#stNmcExp').value || today();
        const nextExp = addMonthsISO(base < today() ? today() : base, 24);
        q('#stNmcExp').value = nextExp;
        toast(`만료일을 ${nextExp}로 갱신했습니다. 저장을 눌러 반영해 주세요.`);
      };
      q('#stSaveApiBtn').onclick = () => {
        s.proxyUrl = q('#stProxyUrl').value.trim();
        s.nmcServiceKey = q('#stNmcKey').value.trim();
        s.nmcKeyExpiresAt = q('#stNmcExp').value.trim();
        s.defaultAreaLabel = q('#stAreaLabel').value.trim() || '기본 위치';
        s.defaultLat = parseFloat(q('#stLat').value) || 37.5665;
        s.defaultLon = parseFloat(q('#stLon').value) || 126.9780;
        emState.data = null;
        emState.error = '';
        touch();
        close();
        toast('응급실 설정을 저장했습니다.');
      };
    },
  });
}

function openBackupModal() {
  openHealthModal({
    title: '데이터 백업 · 기기 잠금',
    subtitle: 'JSON 백업 파일을 내려받거나 다른 연결 수단을 관리합니다',
    bodyHtml: `
      <div style="display:flex;flex-direction:column;gap:8px;">
        <button type="button" class="btn" style="width:100%;justify-content:space-between;padding:12px 14px;" id="exportJsonBtn">
          <span>JSON 백업 파일 내려받기</span><span>›</span>
        </button>
        <label class="btn" style="width:100%;justify-content:space-between;padding:12px 14px;margin:0;">
          <span>JSON 백업 파일 불러와 병합</span><span>›</span>
          <input type="file" id="importJsonInput" accept=".json,application/json" hidden>
        </label>
        ${gd.isConfigured() ? `
          <button type="button" class="btn" style="width:100%;justify-content:space-between;padding:12px 14px;" id="gdPickBtn">
            <span>구글 드라이브 파일 선택기</span><span>›</span>
          </button>
        ` : ''}
        ${canUseFileSystem ? `
          <button type="button" class="btn" style="width:100%;justify-content:space-between;padding:12px 14px;" id="connectLocalBtn">
            <span>맥 로컬 JSON 파일 직접 연결</span><span>›</span>
          </button>
        ` : ''}
        ${gd.drive.fileId ? `
          <button type="button" class="btn btn-danger" style="width:100%;padding:12px 14px;margin-top:8px;" id="modalLockDeviceBtn">
            이 기기 연결 해제 · 잠금 전환
          </button>
        ` : ''}
      </div>
    `,
    onMount: ({ q, close }) => {
      q('#exportJsonBtn').onclick = () => exportFile().then(() => toast('백업 파일을 내려받았습니다.'));
      q('#importJsonInput').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          await importFile(f, { mode: 'merge' });
          close();
          toast('JSON 파일을 병합했습니다.');
          render();
        } catch (err) { toast(err.message); }
      };
      if (q('#gdPickBtn')) {
        q('#gdPickBtn').onclick = async () => {
          try {
            const f = await gd.pickFile();
            if (f) {
              await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'merge', preferIncoming: true }) });
              close();
              toast('구글 드라이브 파일을 연결했습니다.');
              render();
            }
          } catch (e) { toast(e.message); }
        };
      }
      if (q('#connectLocalBtn')) {
        q('#connectLocalBtn').onclick = async () => {
          try {
            const name = await connectFile({ create: false });
            close();
            toast(`로컬 파일(${name}) 연결됨`);
            render();
          } catch (e) { toast(e.message); }
        };
      }
      if (q('#modalLockDeviceBtn')) {
        q('#modalLockDeviceBtn').onclick = async () => {
          gd.signOut();
          await clearDeviceCache();
          close();
          toast('이 기기의 연결을 해제하고 잠금 상태로 전환했습니다.');
          render();
        };
      }
    },
  });
}

/* ==========================================================================
   공통 PDF 리포트 내보내기 옵션 모달
   ========================================================================== */
function openPdfExportSheet({ defaultScope = 'fever', defaultChildId = null } = {}) {
  const kids = state.data?.children || [];
  let selChild = defaultChildId || activeSingleChild()?.id || 'all';
  let selScope = defaultScope; // 'fever' | 'growth_sched' | 'all'
  let selDays = defaultScope === 'fever' ? 7 : 0;

  const scopeItems = [
    { key: 'fever', badge: '투약', tone: 'rose', title: '발열 · 해열제 리포트', desc: '(체온 · 투약 그래프 및 상세 내역)' },
    { key: 'all', badge: '통합', tone: 'navy', title: '전체 통합 건강수첩', desc: '(발열 + 성장곡선 + 검진 + 예방접종)' },
    { key: 'growth_sched', badge: '성장', tone: 'blue', title: '성장 · 검진 · 접종 요약', desc: '(표준 성장곡선 2종 및 전체 체크표)' },
  ];

  openHealthModal({
    title: '건강수첩 PDF 출력',
    subtitle: '진료실 제출 또는 보관용 고해상도 A4 리포트를 생성합니다',
    bodyHtml: `
      <div class="field">출력 대상
        <div class="chip-bar" id="pdfChildBar" style="margin-top:6px;">
          ${kids.map((c) => `
            <button type="button" class="chip-btn ${selChild === c.id ? 'is-active' : ''}" data-pdf-child="${esc(c.id)}">${esc(c.name)}</button>
          `).join('')}
          ${kids.length > 1 ? `<button type="button" class="chip-btn ${selChild === 'all' ? 'is-active' : ''}" data-pdf-child="all">두 아이 함께</button>` : ''}
        </div>
      </div>

      <div class="field">리포트 구성
        <div class="bank-list" id="pdfScopeBar" style="margin-top:6px;">
          ${scopeItems.map((sc) => `
            <button type="button" class="bank-row" data-pdf-scope="${sc.key}"
              style="background:${selScope === sc.key ? 'var(--brand-soft)' : 'var(--subtle)'};margin-bottom:6px;">
              <div class="bank-row-left">
                <div class="brand-ava sm tone-${sc.tone}">${sc.badge}</div>
                <div class="bank-title-wrap">
                  <div class="bank-title">${esc(sc.title)}</div>
                  <div class="bank-desc">${esc(sc.desc)}</div>
                </div>
              </div>
              <span class="badge ${selScope === sc.key ? 'badge-info' : 'badge-muted'}" data-pdf-check="${sc.key}">${selScope === sc.key ? '선택됨' : '선택'}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div id="pdfPeriodWrap" style="margin-bottom:14px;${selScope === 'growth_sched' ? 'display:none;' : ''}">
        <div class="field" style="margin:0;">발열 · 투약 조회 기간
          <div class="chip-bar" id="pdfDaysBar" style="margin-top:6px;">
            ${[
              { d: 3, lbl: '최근 3일' },
              { d: 7, lbl: '최근 7일' },
              { d: 30, lbl: '최근 30일' },
              { d: 0, lbl: '전체 기록' },
            ].map((p) => `
              <button type="button" class="chip-btn ${selDays === p.d ? 'is-active' : ''}" data-pdf-days="${p.d}">${p.lbl}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <button type="button" class="btn btn-primary" style="width:100%;padding:13px;font-size:14.5px;" id="runPdfExportBtn">
        PDF 리포트 생성
      </button>
    `,
    onMount: ({ q, qa, close }) => {
      qa('[data-pdf-child]').forEach((b) => {
        b.onclick = () => {
          selChild = b.dataset.pdfChild;
          qa('[data-pdf-child]').forEach((x) => x.classList.toggle('is-active', x.dataset.pdfChild === selChild));
        };
      });

      qa('[data-pdf-scope]').forEach((b) => {
        b.onclick = () => {
          selScope = b.dataset.pdfScope;
          qa('[data-pdf-scope]').forEach((x) => {
            const on = x.dataset.pdfScope === selScope;
            x.style.background = on ? 'var(--brand-soft)' : 'var(--subtle)';
          });
          qa('[data-pdf-check]').forEach((chk) => {
            const on = chk.dataset.pdfCheck === selScope;
            chk.className = `badge ${on ? 'badge-info' : 'badge-muted'}`;
            chk.textContent = on ? '선택됨' : '선택';
          });
          const pw = q('#pdfPeriodWrap');
          if (pw) pw.style.display = selScope === 'growth_sched' ? 'none' : '';
        };
      });

      qa('[data-pdf-days]').forEach((b) => {
        b.onclick = () => {
          selDays = Number(b.dataset.pdfDays);
          qa('[data-pdf-days]').forEach((x) => x.classList.toggle('is-active', Number(x.dataset.pdfDays) === selDays));
        };
      });

      q('#runPdfExportBtn').onclick = async () => {
        const btn = q('#runPdfExportBtn');
        btn.disabled = true;
        btn.textContent = '고해상도 PDF 생성 중…';
        try {
          const how = await exportHealthReportPdf({
            scope: selScope,
            childId: selChild,
            periodDays: selDays,
          });
          close();
          if (how === 'downloaded') toast('PDF 파일을 내려받았습니다.');
          else if (how === 'shared') toast('PDF 공유 창을 열었습니다.');
        } catch (e) {
          toast(`PDF 생성 실패: ${e.message}`);
          btn.disabled = false;
          btn.textContent = 'PDF 리포트 생성';
        }
      };
    },
  });
}
