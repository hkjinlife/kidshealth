// V3 미니멀·아이콘 중심 UI 렌더링 및 상세 팝업(바텀시트) 인터랙션 모듈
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
  ANTIPYRETICS, calcDrugDose, classifyTemp,
  analyzeMedicationStatus, analyzeFeverSummary,
} from './fever.js';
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
let bandOpenOverride = {}; // `${childId}_${bandKey}` -> boolean
let showAllFeverLogs = false;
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

export function closeModal() {
  if (modalRoot) modalRoot.innerHTML = '';
}

function showSheet(titleHtml, subtitleHtml, bodyHtml) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal">
        <div class="modal-head">
          <div style="min-width:0;">
            <h2 style="font-size:16.5px;">${titleHtml}</h2>
            ${subtitleHtml ? `<div class="muted" style="margin-top:3px;">${subtitleHtml}</div>` : ''}
          </div>
          <button type="button" class="modal-close" id="modalCloseX" aria-label="닫기">✕</button>
        </div>
        <div>${bodyHtml}</div>
      </div>
    </div>
  `;
  document.getElementById('modalCloseX').onclick = closeModal;
  document.getElementById('modalBg').onclick = (e) => {
    if (e.target.id === 'modalBg') closeModal();
  };
}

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

function childEmoji(child, idx, todayIso) {
  const m = ageMonthsOn(child.birthDate, todayIso);
  if (m < 24) return '👶';
  return child.sex === 'M' ? '👦' : (idx === 0 ? '👧' : '🧒');
}

function shortAgeCompact(birthIso, todayIso) {
  const lbl = formatAgeLabel(birthIso, todayIso);
  return lbl.replace(/\s*\(\d+개월\)/, '');
}

function ringSvg(pct, strokeColor) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const off = c - (clamped / 100) * c;
  return `
    <svg width="42" height="42" viewBox="0 0 42 42" style="transform:rotate(-90deg);flex-shrink:0;">
      <circle cx="21" cy="21" r="${r}" fill="none" stroke="var(--border)" stroke-width="4"></circle>
      <circle cx="21" cy="21" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="4"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"></circle>
    </svg>
  `;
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

  const sw = document.getElementById('childSwitch');
  const topNav = document.getElementById('topTabs');
  const botNav = document.getElementById('bottomTabs');
  const saveBtn = document.getElementById('saveBtn');
  const pullBtn = document.getElementById('pullBtn');

  if (!unlocked) {
    document.body.dataset.childTheme = 'cool';
    if (sw) sw.style.display = 'none';
    if (topNav) topNav.style.display = 'none';
    if (botNav) botNav.style.display = 'none';
    if (saveBtn) saveBtn.hidden = true;
    if (pullBtn) pullBtn.hidden = true;
    return;
  }

  if (sw) sw.style.display = '';
  if (topNav) topNav.style.display = '';
  if (botNav) botNav.style.display = '';
  if (saveBtn) saveBtn.hidden = !state.dirty;
  if (pullBtn) pullBtn.hidden = !gd.drive.fileId;

  const kids = state.data?.children || [];
  const singleOnlyView = state.ui.view === 'fever' || state.ui.view === 'growth';
  const effectiveChildId = singleOnlyView ? (activeSingleChild()?.id || 'all') : state.ui.child;
  const selIdx = kids.findIndex((c) => c.id === effectiveChildId);
  document.body.dataset.childTheme = selIdx === 1 ? 'warm' : 'cool';

  if (sw && state.data) {
    const todayIso = today();
    const pills = [];
    if (!singleOnlyView && kids.length > 1) {
      pills.push(`
        <button type="button" data-child="all" class="cp-mini ${state.ui.child === 'all' ? 'is-active' : ''}">
          <span>전체</span>
        </button>
      `);
    }
    kids.forEach((c, idx) => {
      const isAct = effectiveChildId === c.id;
      pills.push(`
        <button type="button" data-child="${esc(c.id)}" class="cp-mini ${isAct ? 'is-active' : ''}">
          <span>${childEmoji(c, idx, todayIso)}</span>
          <span>${esc(c.shortName || c.name)}</span>
        </button>
      `);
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

  document.querySelectorAll('#topTabs .nav-pill, #bottomTabs .bnav-item').forEach((t) => {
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
   미로그인 잠금 게이트 (방식 B 부부 전용 접속 암호 기본 제공, 개인정보 노출 0%)
   ========================================================================== */
function renderLockedGate() {
  const defUrl = CONFIG.defaultWorkerUrl || '';
  appEl.innerHTML = `
    <div class="card" style="max-width:420px;margin:28px auto;padding:24px 20px;">
      <div style="text-align:center;margin-bottom:16px;">
        <div style="font-size:36px;line-height:1;margin-bottom:10px;">🔒</div>
        <h2 style="font-size:18px;">건강수첩 잠금 해제</h2>
        <div class="muted" style="margin-top:5px;">부부 전용 접속 암호를 한 번 입력하면 이후 로그인이 풀리지 않습니다.</div>
      </div>

      <form id="gatePassForm">
        <label class="field">부부 전용 접속 암호
          <input type="password" id="gatePassInput" placeholder="설정한 접속 암호 입력" autocomplete="current-password">
        </label>
        <button type="submit" class="btn btn-primary" style="width:100%;padding:12px;" id="gateUnlockBtn">
          잠금 해제 (영구 자동 동기화)
        </button>
      </form>

      <details class="fold" style="margin-top:14px;">
        <summary>중계 주소 확인 · 다른 연결 방식</summary>
        <div style="padding-top:8px;display:flex;flex-direction:column;gap:8px;">
          <label class="field" style="margin:0;">중계기(Cloudflare Worker) 주소
            <input type="url" id="gateWorkerUrl" value="${esc(defUrl)}" placeholder="https://...workers.dev">
          </label>
          ${gd.isConfigured() ? `<button type="button" class="btn btn-sm" id="gatePickDriveBtn">기존 구글 계정 로그인 (파일 직접 선택)</button>` : ''}
          ${canUseFileSystem ? `<button type="button" class="btn btn-sm btn-quiet" id="gateLocalBtn">맥 로컬 JSON 파일 열기</button>` : ''}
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
      btn.textContent = '잠금 해제 (영구 자동 동기화)';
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
   공통 미니 배지 & 인증키 만료 경고
   ========================================================================== */
function compactDueBadge(item) {
  if (item.stateCode === 'done') return '<span class="badge badge-good">완료</span>';
  if (item.urgent) return `<span class="badge badge-bad">D-${item.daysToEnd}</span>`;
  if (item.stateCode === 'open') {
    return item.kind === 'checkup'
      ? `<span class="badge badge-info">D-${item.daysToEnd}</span>`
      : `<span class="badge badge-info">지금</span>`;
  }
  if (item.stateCode === 'overdue') return '<span class="badge badge-warn">권장</span>';
  if (item.stateCode === 'expired') return '<span class="badge badge-muted">경과</span>';
  return `<span class="badge badge-muted">D-${item.daysToStart}</span>`;
}

function itemIcon(item) {
  if (item.stateCode === 'done') return '✅';
  if (item.stateCode === 'open' || item.stateCode === 'overdue') {
    if (item.kind === 'checkup') return item.type === 'dental' ? '🦷' : '🩺';
    return '🎯';
  }
  if (item.stateCode === 'expired') return '➖';
  return '🗓️';
}

function nmcKeyExpiryBannerHtml(todayIso) {
  const exp = (state.data?.settings?.nmcKeyExpiresAt || '').trim();
  if (!exp) return '';
  const left = diffDaysISO(todayIso, exp);
  if (left > 45) return '';
  if (left < 0) {
    return `<div class="alert-banner danger">🔑 공공데이터 인증키 만료됨 (${esc(exp)}) · 설정 탭에서 기간연장 반영 필요</div>`;
  }
  return `<div class="alert-banner warn">🔑 공공데이터 인증키 만료 D-${left} (${esc(exp)}) · data.go.kr 기간연장 필요</div>`;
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
      kind: 'flu',
      stateCode: 'open',
      urgent: false,
    }));

  return { checkups, vaccs, flu, openCheckups, dueVaccs, dueFlu };
}

/* ==========================================================================
   1. 홈 탭 (아이콘 + 핵심 숫자 + 클릭 시 팝업)
   ========================================================================== */
function renderHome() {
  const todayIso = today();
  const kids = visibleChildren();
  const allKids = state.data.children || [];
  const parts = [];

  const keyBanner = nmcKeyExpiryBannerHtml(todayIso);
  if (keyBanner) parts.push(keyBanner);

  // 최근 6시간 내 발열·투약 한 줄 실시간 알림 (6시간 경과 시 상단 알람 자동 해제)
  allKids.forEach((c) => {
    const fSum = analyzeFeverSummary(c.id, state.data.feverLogs);
    const wKg = latestWeightKg(c.id) || 10;
    const mSum = analyzeMedicationStatus(c.id, state.data.medLogs, wKg, Date.now(), c.birthDate, todayIso);
    const recentTemp = fSum.latest && (Date.now() - fSum.latest.ms < 6 * 3600000);
    if (recentTemp || mSum.hasRecent) {
      const crossNote = mSum.last
        ? (mSum.crossReady ? '교차 가능' : (mSum.crossCaution ? `4시간 경과·6h까지 ${mSum.crossRemainLabel}` : `교차 ${mSum.crossRemainLabel}`))
        : '';
      parts.push(`
        <button type="button" class="alert-banner ${fSum.latest?.tempC >= 38.0 ? 'danger' : 'info'}"
          style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:left;"
          data-jump-fever="${esc(c.id)}">
          <span>
            🌡️ <b>${esc(c.shortName)}</b>
            ${recentTemp ? ` ${fSum.latest.tempC.toFixed(1)}°C (${esc(fSum.latestElapsed)})` : ''}
            ${mSum.last ? ` · ${esc(mSum.last.productName)} ${esc(mSum.elapsedLabel)} (${esc(crossNote)})` : ''}
            ${mSum.nose?.hasRecent ? ` · 노즈에스 ${esc(mSum.nose.elapsedLabel)}` : ''}
          </span>
          <span class="badge badge-rose">열기 ›</span>
        </button>
      `);
    }
  });

  const kidCards = kids.map((c) => {
    const idx = allKids.findIndex((x) => x.id === c.id);
    const isWarm = idx === 1;
    const stroke = isWarm ? '#e11d48' : '#2563eb';
    const badgeCls = isWarm ? 'badge-rose' : 'badge-info';
    const avatarCls = isWarm ? 'rose' : 'blue';

    const ageStr = shortAgeCompact(c.birthDate, todayIso);
    const gRows = enrichGrowthRows(c, state.data.growth);
    const lastG = gRows[gRows.length - 1] || null;
    const { checkups, vaccs, openCheckups, dueVaccs, dueFlu } = collectDueNowItems(c, todayIso);

    const totalItems = checkups.filter((x) => x.stateCode !== 'expired').length + vaccs.filter((x) => x.stateCode !== 'expired').length;
    const doneItems = checkups.filter((x) => x.stateCode === 'done').length + vaccs.filter((x) => x.stateCode === 'done').length;
    const totalPct = totalItems ? Math.round((doneItems / totalItems) * 100) : 0;

    const dueChips = [
      ...openCheckups.map((it) => ({
        attr: `data-edit-checkup="${esc(it.id)}"`,
        icon: it.type === 'dental' ? '🦷' : '🩺',
        title: it.title,
        badge: compactDueBadge(it),
        urgent: it.urgent,
      })),
      ...dueVaccs.slice(0, 5).map((it) => ({
        attr: `data-edit-vacc="${esc(it.id)}"`,
        icon: '💉',
        title: it.title,
        badge: compactDueBadge(it),
        urgent: it.urgent,
      })),
      ...dueFlu.map((fd) => ({
        attr: `data-toggle-flu="${esc(fd.id)}"`,
        icon: '❄️',
        title: `독감 ${fd.dose}차`,
        badge: '<span class="badge badge-good">무료</span>',
        urgent: false,
      })),
    ];

    const extraDue = Math.max(0, dueVaccs.length - 5);
    const nextUpcoming = [
      ...checkups.filter((x) => x.stateCode === 'upcoming'),
      ...vaccs.filter((x) => x.stateCode === 'upcoming'),
    ].sort((a, b) => (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate))[0];

    return `
      <section class="card" style="margin-bottom:0;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <div class="kid-avatar ${avatarCls}">${childEmoji(c, idx, todayIso)}</div>
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <h2>${esc(c.name)}</h2>
                <span class="badge ${badgeCls}">${esc(ageStr)}</span>
              </div>
              <div class="muted" style="margin-top:1px;">${doneItems}/${totalItems} 완료</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:7px;">
            <span style="font-size:13.5px;font-weight:900;font-variant-numeric:tabular-nums;">${totalPct}%</span>
            ${ringSvg(totalPct, stroke)}
          </div>
        </div>

        <div class="stat-chip-pair">
          <button type="button" class="stat-chip" style="cursor:pointer;" data-jump-growth="${esc(c.id)}">
            <span class="stat-chip-val">📏 ${lastG?.heightCm ? `${lastG.heightCm}cm` : '-'}</span>
            ${lastG?.pct?.height ? `<span class="badge ${badgeCls}">${lastG.pct.height}p</span>` : ''}
          </button>
          <button type="button" class="stat-chip" style="cursor:pointer;" data-jump-growth="${esc(c.id)}">
            <span class="stat-chip-val">⚖️ ${lastG?.weightKg ? `${lastG.weightKg}kg` : '-'}</span>
            ${lastG?.pct?.weight ? `<span class="badge ${badgeCls}">${lastG.pct.weight}p</span>` : ''}
          </button>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px;">
          <h3>🎯 지금 챙길 항목 (${dueChips.length + extraDue})</h3>
          <button type="button" class="btn btn-sm btn-quiet" style="color:${stroke};padding:2px 6px;" data-jump-sched="${esc(c.id)}">전체 ›</button>
        </div>

        ${dueChips.length === 0
          ? `<div class="muted" style="padding:8px 2px;">현재 해야 할 필수 접종·검진이 없습니다 ✨</div>`
          : `<div class="due-chip-grid">
              ${dueChips.map((dc) => `
                <button type="button" class="due-chip ${dc.urgent ? 'is-urgent' : ''}" ${dc.attr}>
                  <span class="due-chip-left">
                    <span>${dc.icon}</span>
                    <span class="due-chip-title">${esc(dc.title)}</span>
                  </span>
                  ${dc.badge}
                </button>
              `).join('')}
            </div>
            ${extraDue > 0 ? `<button type="button" class="btn btn-sm btn-quiet" style="margin-top:6px;color:${stroke};" data-jump-sched="${esc(c.id)}">+ 외 ${extraDue}건 더보기 ›</button>` : ''}`}

        ${nextUpcoming ? `
          <div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border);display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--text-3);">
            <span>🗓️</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">다음: <b>${esc(nextUpcoming.title)}</b> (${esc(nextUpcoming.periodStart || nextUpcoming.startDate)}~)</span>
          </div>
        ` : ''}
      </section>
    `;
  });

  parts.push(`<div class="home-kids-grid ${kids.length >= 2 ? 'two-cols' : ''}" style="margin-bottom:11px;">${kidCards.join('')}</div>`);

  parts.push(`
    <div class="quick-actions-grid">
      <button type="button" class="quick-tile" id="quickFeverBtn">
        <span class="qt-icon">🌡️</span>
        <span class="qt-label">발열·투약</span>
      </button>
      <button type="button" class="quick-tile" id="quickGrowthBtn">
        <span class="qt-icon">📈</span>
        <span class="qt-label">성장곡선</span>
      </button>
      <button type="button" class="quick-tile" id="quickErBtn">
        <span class="qt-icon">🚑</span>
        <span class="qt-label">응급·검색</span>
      </button>
      <button type="button" class="quick-tile" id="quickPdfBtn">
        <span class="qt-icon">📄</span>
        <span class="qt-label">PDF 출력</span>
      </button>
    </div>
  `);

  appEl.innerHTML = parts.join('');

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
    el.onclick = () => switchView('schedule', el.dataset.jumpSched);
  });
  bindScheduleItemClicks(appEl);
}

/* ==========================================================================
   2. 접종·검진 탭 (최상단 '지금 해야 할 것' 분리 박스 + 2열 아이콘 칩 타임라인)
   ========================================================================== */
const AGE_BANDS = [
  { key: 'infant',    label: '0~11개월 (영아 기초)', minM: 0,   maxM: 11.9 },
  { key: 'toddler',   label: '돌~만 3세',           minM: 12,  maxM: 41.9 },
  { key: 'preschool', label: '만 4~6세',            minM: 42,  maxM: 95.9 },
  { key: 'preteen',   label: '만 11~12세',          minM: 96,  maxM: 999 },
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

  kids.forEach((c) => {
    const curM = ageMonthsOn(c.birthDate, todayIso);
    const { checkups, vaccs, flu, openCheckups, dueVaccs, dueFlu } = collectDueNowItems(c, todayIso);

    const pendingBundles = Object.entries(COMBO_BUNDLES).filter(([, b]) => {
      const matched = vaccs.filter((v) => b.items.some(([code, dose]) => v.code === code && v.dose === dose));
      return matched.length === b.items.length && matched.some((v) => v.stateCode === 'open' || v.stateCode === 'overdue');
    });

    const nowChips = [
      ...(filter !== 'vacc' ? openCheckups.map((it) => ({
        attr: `data-edit-checkup="${esc(it.id)}"`,
        icon: it.type === 'dental' ? '🦷' : '🩺',
        title: it.title,
        badge: compactDueBadge(it),
        urgent: it.urgent,
      })) : []),
      ...(filter !== 'checkup' ? dueVaccs.map((it) => ({
        attr: `data-edit-vacc="${esc(it.id)}"`,
        icon: '💉',
        title: it.title,
        badge: compactDueBadge(it),
        urgent: it.urgent,
      })) : []),
      ...(filter !== 'checkup' ? dueFlu.map((fd) => ({
        attr: `data-toggle-flu="${esc(fd.id)}"`,
        icon: '❄️',
        title: `절기 독감 ${fd.dose}차`,
        badge: '<span class="badge badge-good">무료</span>',
        urgent: false,
      })) : []),
    ];

    // 1. 최상단 고정: 지금 바로 해야 할 접종·검진 박스
    parts.push(`
      <section class="due-now-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div style="font-size:14.5px;font-weight:850;color:var(--brand);">
            🎯 ${kids.length > 1 ? `${esc(c.shortName)} · ` : ''}지금 해야 할 접종·검진 (${nowChips.length})
          </div>
          <span class="muted">눌러서 상세·완료</span>
        </div>

        ${nowChips.length === 0
          ? `<div style="margin-top:8px;font-size:13px;font-weight:700;">✅ 현재 시기에 밀린 필수 접종·검진이 없습니다.</div>`
          : `<div class="due-chip-grid">
              ${nowChips.map((nc) => `
                <button type="button" class="due-chip ${nc.urgent ? 'is-urgent' : ''}" ${nc.attr}>
                  <span class="due-chip-left">
                    <span>${nc.icon}</span>
                    <span class="due-chip-title">${esc(nc.title)}</span>
                  </span>
                  ${nc.badge}
                </button>
              `).join('')}
            </div>`}

        ${pendingBundles.length && filter !== 'checkup' ? `
          <div class="btn-row" style="margin-top:9px;">
            ${pendingBundles.map(([bKey, b]) => `
              <button type="button" class="btn btn-sm btn-primary" data-bundle-child="${esc(c.id)}" data-bundle-key="${esc(bKey)}">
                ✨ ${esc(b.label)} 일괄완료
              </button>
            `).join('')}
          </div>
        ` : ''}
      </section>
    `);

    // 2. 하단: 간결한 2열 아이콘 칩 연령 타임라인
    let pool = [];
    if (filter === 'checkup') pool = checkups;
    else if (filter === 'vacc') pool = vaccs;
    else pool = [...checkups, ...vaccs];
    pool.sort((a, b) => (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate));

    const bandHtml = AGE_BANDS.map((band) => {
      const items = pool.filter((it) => {
        const m = itemMonthAnchor(c, it);
        return m >= band.minM && m <= band.maxM;
      });
      if (!items.length) return '';

      const activeCnt = items.filter((x) => x.stateCode === 'open' || x.stateCode === 'overdue').length;
      const doneCnt = items.filter((x) => x.stateCode === 'done').length;
      const isCur = curM >= band.minM && curM <= band.maxM;
      const defOpen = isCur || activeCnt > 0;
      const ovKey = `${c.id}_${band.key}`;
      const isOpen = bandOpenOverride[ovKey] !== undefined ? bandOpenOverride[ovKey] : defOpen;
      const dotCls = isCur || activeCnt > 0 ? 'current' : (doneCnt === items.length ? 'done' : '');

      return `
        <div class="band-box ${isCur ? 'is-current' : ''}">
          <button type="button" class="band-head" data-toggle-band="${esc(ovKey)}" data-default-open="${defOpen ? '1' : '0'}">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="band-dot ${dotCls}"></span>
              <span style="font-size:13.5px;font-weight:800;">${esc(band.label)}${isCur ? ' · 현재' : ''}</span>
            </div>
            <span class="muted" style="font-weight:750;">${doneCnt}/${items.length} ${isOpen ? '▲' : '▼'}</span>
          </button>
          ${isOpen ? `
            <div class="band-grid">
              ${items.map((it) => {
                const isChk = it.kind === 'checkup';
                const stCls = it.urgent ? 'st-urgent' : `st-${it.stateCode}`;
                return `
                  <button type="button" class="mini-item-chip ${esc(stCls)}"
                    ${isChk ? `data-edit-checkup="${esc(it.id)}"` : `data-edit-vacc="${esc(it.id)}"`}>
                    <span class="mini-item-icon">${itemIcon(it)}</span>
                    <span class="mini-item-name">${esc(it.title)}</span>
                  </button>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    parts.push(`
      <section class="card">
        <div class="card-head">
          <div class="chip-bar">
            <button type="button" class="chip-btn ${filter === 'all' ? 'is-active' : ''}" data-filter="all">전체</button>
            <button type="button" class="chip-btn ${filter === 'vacc' ? 'is-active' : ''}" data-filter="vacc">💉 접종</button>
            <button type="button" class="chip-btn ${filter === 'checkup' ? 'is-active' : ''}" data-filter="checkup">🩺 검진</button>
          </div>
          <div class="btn-row">
            ${flu && filter !== 'checkup' ? flu.doses.map((fd) => `
              <button type="button" class="btn btn-sm ${fd.status === 'done' ? 'btn-good' : ''}" data-toggle-flu="${esc(fd.id)}">
                ❄️ 독감${flu.totalDoses > 1 ? ` ${fd.dose}차` : ''} ${fd.status === 'done' ? '✓' : ''}
              </button>
            `).join('') : ''}
            <button type="button" class="btn btn-sm" data-vacc-opt-modal="${esc(c.id)}" title="백신 종류 설정">⚙️ 백신설정</button>
          </div>
        </div>
        ${bandHtml}
      </section>
    `);
  });

  appEl.innerHTML = parts.join('');

  appEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.ui.scheduleFilter = btn.dataset.filter;
      saveUI();
      renderSchedule();
    };
  });

  appEl.querySelectorAll('[data-toggle-band]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.toggleBand;
      const defOpen = btn.dataset.defaultOpen === '1';
      const cur = bandOpenOverride[k] !== undefined ? bandOpenOverride[k] : defOpen;
      bandOpenOverride[k] = !cur;
      renderSchedule();
    };
  });

  appEl.querySelectorAll('[data-vacc-opt-modal]').forEach((btn) => {
    btn.onclick = () => openVaccOptionsModal(btn.dataset.vaccOptModal);
  });

  appEl.querySelectorAll('[data-bundle-key]').forEach((btn) => {
    btn.onclick = () => openBundleModal(btn.dataset.bundleChild, btn.dataset.bundleKey);
  });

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

function openVaccOptionsModal(childId) {
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const opts = child.vaccOptions || {};
  showSheet(
    `⚙️ ${esc(child.shortName)} 백신 종류 설정`,
    '선택한 백신 종류에 맞춰 총 차수와 일정이 자동 계산됩니다.',
    `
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
      <button type="button" class="btn btn-primary" style="width:100%;margin-top:6px;" id="voSaveBtn">저장</button>
    `,
  );
  document.getElementById('voSaveBtn').onclick = () => {
    child.vaccOptions ||= {};
    child.vaccOptions.dtapCombo = document.getElementById('voCombo').value;
    child.vaccOptions.rotaType = document.getElementById('voRota').value;
    child.vaccOptions.pcvType = document.getElementById('voPcv').value;
    child.vaccOptions.jevType = document.getElementById('voJev').value;
    touch();
    closeModal();
    toast('백신 기준이 변경되었습니다.');
  };
}

function openBundleModal(childId, bundleKey) {
  const child = state.data.children.find((c) => c.id === childId);
  const bundle = COMBO_BUNDLES[bundleKey];
  if (!child || !bundle) return;

  showSheet(
    `✨ ${esc(child.shortName)} · ${esc(bundle.label)}`,
    '포함된 백신 항목들이 한 번에 완료 처리됩니다.',
    `
      <label class="field">접종일
        <input type="date" id="bdDate" value="${today()}">
      </label>
      <label class="field">사용 백신명
        <input type="text" id="bdName" value="${esc(bundle.vaccineName)}">
      </label>
      <label class="field">접종 병원 (선택)
        <input type="text" id="bdClinic" placeholder="소아청소년과의원">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;margin-top:6px;" id="bdSave">✓ 일괄 완료 저장</button>
    `,
  );
  document.getElementById('bdSave').onclick = () => {
    const dt = document.getElementById('bdDate').value;
    const clinic = document.getElementById('bdClinic').value.trim();
    const vName = document.getElementById('bdName').value.trim();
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
    closeModal();
    toast(`${bundle.items.length}개 접종 항목 완료`);
  };
}

function openVaccModal(fullId) {
  const [childId, code, doseStr] = fullId.split('__');
  const dose = Number(doseStr);
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const item = buildChildVaccinations(child, state.data, today()).find((x) => x.id === fullId);
  if (!item) return;

  showSheet(
    `💉 ${esc(child.shortName)} · ${esc(item.title)}`,
    `권장 시기: ${esc(item.ageLabel)} (${esc(item.startDate)} ~ ${esc(item.endDate)})`,
    `
      ${item.tip ? `<div class="alert-banner info" style="margin-bottom:10px;">💡 ${esc(item.tip)}</div>` : ''}
      <label class="field">접종 상태
        <select id="vmStatus">
          <option value="done" ${item.stateCode === 'done' ? 'selected' : ''}>✅ 접종 완료</option>
          <option value="pending" ${item.stateCode !== 'done' ? 'selected' : ''}>🗓️ 미접종 (예정)</option>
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
        <label class="field">접종 병원 (선택)
          <input type="text" id="vmClinic" value="${esc(item.clinic)}" placeholder="병원명">
        </label>
        <label class="field">메모 (선택)
          <input type="text" id="vmMemo" value="${esc(item.memo)}" placeholder="특이사항">
        </label>
      </div>
      <div class="btn-row" style="margin-top:8px;">
        ${item.stateCode !== 'done' ? `<button type="button" class="btn btn-good" style="flex:1;" id="vmQuickDone">✓ 오늘 접종 완료</button>` : ''}
        <button type="button" class="btn btn-primary" style="flex:1;" id="vmSave">저장</button>
      </div>
    `,
  );

  const saveFn = (forceDone = false) => {
    const st = forceDone ? 'done' : document.getElementById('vmStatus').value;
    upsertRecord('vaccinations', {
      id: fullId,
      childId,
      code,
      dose,
      status: st,
      date: st === 'done' ? document.getElementById('vmDate').value : '',
      vaccineName: document.getElementById('vmName').value.trim(),
      clinic: document.getElementById('vmClinic').value.trim(),
      memo: document.getElementById('vmMemo').value.trim(),
    });
    closeModal();
    toast('예방접종 상태가 저장되었습니다.');
  };
  document.getElementById('vmSave').onclick = () => saveFn(false);
  const qBtn = document.getElementById('vmQuickDone');
  if (qBtn) qBtn.onclick = () => saveFn(true);
}

function openCheckupModal(fullId) {
  const [childId, code] = fullId.split('__');
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const item = buildChildCheckups(child, state.data, today()).find((x) => x.id === fullId);
  if (!item) return;

  showSheet(
    `${item.type === 'dental' ? '🦷' : '🩺'} ${esc(child.shortName)} · ${esc(item.title)}`,
    `공식 기간: ${esc(item.periodStart)} ~ ${esc(item.periodEnd)} (${esc(item.ageLabel)})`,
    `
      ${item.kdst && item.stateCode !== 'done' ? `<div class="alert-banner info" style="margin-bottom:10px;">💡 방문 전 건강보험공단(The건강보험) 앱에서 K-DST 발달선별 문진표를 미리 작성하세요.</div>` : ''}
      <label class="field">검진 상태
        <select id="cmStatus">
          <option value="done" ${item.stateCode === 'done' ? 'selected' : ''}>✅ 수검 완료</option>
          <option value="pending" ${item.stateCode === 'open' || item.stateCode === 'upcoming' ? 'selected' : ''}>🗓️ 검진 예정/대상</option>
          <option value="expired" ${item.stateCode === 'expired' ? 'selected' : ''}>➖ 기간경과</option>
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
        <input type="text" id="cmClinic" value="${esc(item.clinic)}" placeholder="소아청소년과 / 소아치과">
      </label>
      ${item.type === 'general' ? `
        <div style="padding:10px 12px;border-radius:13px;background:var(--subtle);margin-bottom:9px;border:1px solid var(--border);">
          <div style="font-size:12px;font-weight:800;margin-bottom:6px;">📏 계측치 동시 기록 (성장곡선·해열제 체중 자동 반영)</div>
          <div class="row-3">
            <label class="field" style="margin:0;">키(cm)<input type="number" step="0.1" id="cmH" placeholder="cm"></label>
            <label class="field" style="margin:0;">체중(kg)<input type="number" step="0.1" id="cmW" placeholder="kg"></label>
            <label class="field" style="margin:0;">머리둘레<input type="number" step="0.1" id="cmHC" placeholder="cm"></label>
          </div>
        </div>
      ` : ''}
      <label class="field">메모
        <input type="text" id="cmMemo" value="${esc(item.memo)}" placeholder="의사 소견 등">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;margin-top:4px;" id="cmSave">저장</button>
    `,
  );

  document.getElementById('cmSave').onclick = () => {
    const st = document.getElementById('cmStatus').value;
    const dt = document.getElementById('cmDate').value;
    const clinic = document.getElementById('cmClinic').value.trim();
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
      result: document.getElementById('cmResult').value.trim(),
      memo: document.getElementById('cmMemo').value.trim(),
    });

    if (item.type === 'general' && st === 'done' && dt) {
      const h = parseFloat(document.getElementById('cmH')?.value || '');
      const w = parseFloat(document.getElementById('cmW')?.value || '');
      const hc = parseFloat(document.getElementById('cmHC')?.value || '');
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
    closeModal();
    toast('영유아검진 기록이 저장되었습니다.');
  };
}

function openFluModal(fluId) {
  const existing = (state.data.fluLogs || []).find((x) => !x.deleted && x.id === fluId);
  const [childId, seasonTag, doseStr] = fluId.split('__');
  const season = seasonTag.replace('FLU_', '');
  const dose = Number(doseStr);
  const child = state.data.children.find((c) => c.id === childId);

  showSheet(
    `❄️ ${esc(child?.shortName)} · ${esc(season)} 절기 독감 ${dose}차`,
    '어린이 국가 무료 인플루엔자 예방접종',
    `
      <label class="field">접종 상태
        <select id="flStatus">
          <option value="done" ${existing?.status === 'done' ? 'selected' : ''}>✅ 접종 완료</option>
          <option value="pending" ${existing?.status !== 'done' ? 'selected' : ''}>🗓️ 미접종</option>
        </select>
      </label>
      <label class="field">접종일
        <input type="date" id="flDate" value="${esc(existing?.date || today())}">
      </label>
      <label class="field">접종 병원 (선택)
        <input type="text" id="flClinic" value="${esc(existing?.clinic || '')}">
      </label>
      <button type="button" class="btn btn-primary" style="width:100%;margin-top:6px;" id="flSave">저장</button>
    `,
  );
  document.getElementById('flSave').onclick = () => {
    const st = document.getElementById('flStatus').value;
    upsertRecord('fluLogs', {
      id: fluId,
      childId,
      season,
      dose,
      status: st,
      date: st === 'done' ? document.getElementById('flDate').value : '',
      clinic: document.getElementById('flClinic').value.trim(),
    });
    closeModal();
    toast('독감 접종 상태를 저장했습니다.');
  };
}

/* ==========================================================================
   3. 발열·투약 탭 (최상단에 카운트다운 + 최근 열·투약 내역 배치, 원터치 4타일)
   ========================================================================== */
const SYMPTOM_OPTIONS = ['오한', '기침', '콧물·코막힘', '목통증', '구토', '설사', '발진', '처짐'];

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

  const visibleLogs = showAllFeverLogs ? timeline.slice(0, 40) : timeline.slice(0, 6);
  const parts = [];

  if (ageM < 3 && fSum.latest && fSum.latest.tempC >= 38.0) {
    parts.push(`<div class="alert-banner danger">🚨 생후 3개월 미만 영아 38.0°C 이상 발열은 해열제 임의 투여 전 즉시 소아응급실 진료가 필요합니다!</div>`);
  }

  // 1순위 최상단: 실시간 상태 3칸 + 최근 열·투약 내역 리스트
  const tempValTxt = fSum.latest ? `${fSum.latest.tempC.toFixed(1)}°C` : '-';
  const tempSubTxt = fSum.latest ? fSum.latestElapsed : '기록 없음';
  const tempTone = fSum.latest?.tempC >= 38.0 ? 'tone-orange' : '';

  const lastDrugCol = mSum.last
    ? (mSum.last.drugKey === 'apap' ? 'var(--rose)' : (mSum.last.drugKey === 'ibu' ? 'var(--brand)' : 'var(--purple)'))
    : 'var(--text-3)';

  const crossValTxt = mSum.last
    ? (mSum.crossReady ? '가능' : mSum.crossRemainLabel.replace(' 남음', ''))
    : '-';
  const crossSubTxt = mSum.last
    ? (mSum.crossQuotaLocked
      ? `🔒24h한도 ${mSum.crossTimeLabel}~`
      : (mSum.crossCaution
        ? `⏳ 4시간 경과 (${mSum.crossTimeLabel}~)`
        : `${mSum.crossTimeLabel}~ ${mSum.last.group === 'APAP' ? '파랑/보라' : '빨강'}`))
    : '투약 없음';
  const crossTone = mSum.last ? (mSum.crossReady ? 'tone-good' : (mSum.crossCaution ? '' : 'tone-warn')) : '';
  const crossValColor = mSum.last
    ? (mSum.crossReady ? 'var(--good)' : (mSum.crossQuotaLocked ? 'var(--bad)' : (mSum.crossCaution ? 'var(--brand)' : 'var(--warn)')))
    : 'var(--text-3)';

  const sameLblTxt = '🔁 동일(6h권장)';
  const sameValTxt = mSum.last
    ? (mSum.sameReady ? '가능' : mSum.sameRemainLabel.replace(' 남음', ''))
    : '-';
  const sameSubTxt = mSum.last
    ? (mSum.sameReady
      ? '6시간 권장간격 충족'
      : (mSum.sameQuotaLocked
        ? `🔒24h한도 ${mSum.sameTimeLabel}~ 해제`
        : (mSum.sameCaution
          ? `⏳ 4시간 경과 (${mSum.sameTimeLabel}~)`
          : `6h ${mSum.sameTimeLabel}~ (4h ${mSum.sameMinTimeLabel})`)))
    : '기본 6시간 (4h 경과 표시)';
  const sameTone = mSum.last && mSum.sameReady ? 'tone-good' : '';
  const sameValColor = mSum.last
    ? (mSum.sameReady ? 'var(--good)' : (mSum.sameQuotaLocked ? 'var(--bad)' : (mSum.sameCaution ? lastDrugCol : 'var(--text-1)')))
    : 'var(--text-3)';

  parts.push(`
    <section class="card">
      <div class="fever-status-3">
        <div class="fstat-tile ${tempTone}">
          <div class="fstat-lbl">🌡️ 최근 체온</div>
          <div class="fstat-val" style="color:${fSum.latest?.tempC >= 38 ? 'var(--orange)' : 'var(--text-1)'}">${esc(tempValTxt)}</div>
          <div class="fstat-sub">${esc(tempSubTxt)}</div>
        </div>
        <div class="fstat-tile ${crossTone}">
          <div class="fstat-lbl">🔄 교차(+2h)</div>
          <div class="fstat-val" style="color:${crossValColor}">${esc(crossValTxt)}</div>
          <div class="fstat-sub">${esc(crossSubTxt)}</div>
        </div>
        <div class="fstat-tile ${sameTone}">
          <div class="fstat-lbl">${esc(sameLblTxt)}</div>
          <div class="fstat-val" style="color:${sameValColor}">${esc(sameValTxt)}</div>
          <div class="fstat-sub">${esc(sameSubTxt)}</div>
        </div>
      </div>

      ${(mSum.activeAntipyretics || []).map((ap) => {
        const dot = ap.drugKey === 'apap' ? '🔴' : (ap.drugKey === 'ibu' ? '🔵' : '🟣');
        const bg = ap.drugKey === 'apap' ? 'var(--rose-soft)' : (ap.drugKey === 'ibu' ? 'var(--brand-soft)' : 'var(--purple-soft)');
        const col = ap.drugKey === 'apap' ? 'var(--rose)' : (ap.drugKey === 'ibu' ? 'var(--brand)' : 'var(--purple)');
        const quotaTxt = ap.mixedNsaid24
          ? `24h ${ap.count24}/${ap.maxDoses}회 (${ap.groupPct24}%)`
          : `24h ${ap.count24}/${ap.maxDoses}회 (${ap.drugMl24}/${ap.maxDailyMl}mL)`;
        const remainShort = ap.sameRemainLabel.replace(' 남음', '');
        let timerTxt = '';
        let timerColor = col;
        if (ap.limitReached) {
          timerColor = 'var(--bad)';
          if (ap.unlockTimeLabel) {
            const unlockRemShort = (ap.unlockRemainLabel || '').replace(' 남음', '');
            if (ap.playableAtMs > ap.unlockAtMs) {
              timerTxt = `🔒 한도해제 ${ap.unlockTimeLabel}(+${ap.unlockFreedMl}mL) · 교차포함 ${ap.playableTimeLabel}~`;
            } else {
              timerTxt = `🔒 ${ap.unlockTimeLabel} 한도 해제 · ${unlockRemShort} 남음 (+${ap.unlockFreedMl}mL)`;
            }
          } else {
            timerTxt = '🚨 24시간 최대 한도 도달';
          }
        } else if (ap.sameReady) {
          timerColor = 'var(--good)';
          timerTxt = '✅ 재복용 가능 (6h 경과)';
        } else if (ap.sameCaution) {
          timerColor = col;
          timerTxt = `⏳ 4시간 경과 · 6h까지 ${remainShort} (${ap.sameTimeLabel}~)`;
        } else {
          timerColor = col;
          timerTxt = `⏳ 6h까지 ${remainShort} (${ap.sameTimeLabel}~)`;
        }
        const barCls = ap.limitReached ? 'is-limit' : '';
        return `
          <div class="med-live-bar ${barCls}" style="background:${bg};">
            <div class="med-live-top">
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${dot} <b>${esc(ap.productName)} ${ap.doseMl}mL</b> · <b style="color:${ap.isQuotaHold ? 'var(--bad)' : col};">${ap.isQuotaHold ? '24h 한도 대기' : esc(ap.elapsedLabel)}</b></span>
              <span class="muted" style="flex-shrink:0;">${esc(ap.atHm)} 복용</span>
            </div>
            <div class="med-live-sub">
              <span style="color:${timerColor};overflow:hidden;text-overflow:ellipsis;">${esc(timerTxt)}</span>
              <span class="med-live-quota" style="color:${ap.limitReached ? 'var(--bad)' : 'var(--text-2)'};">${esc(quotaTxt)}</span>
            </div>
          </div>
        `;
      }).join('')}

      ${mSum.nose?.hasRecent ? `
        <div class="med-live-bar ${mSum.nose.limitReached ? 'is-limit' : ''}" style="background:var(--good-soft);">
          <div class="med-live-top">
            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🟢 <b>${esc(mSum.nose.last.productName || '콜대원 노즈에스')} ${mSum.nose.last.doseMl}mL</b> · <b style="color:${mSum.nose.limitReached ? 'var(--bad)' : 'var(--good)'};">${esc(mSum.nose.elapsedLabel)}</b></span>
            <span class="muted" style="flex-shrink:0;">${esc(mSum.nose.atHm)} 복용</span>
          </div>
          <div class="med-live-sub">
            <span style="color:${mSum.nose.limitReached ? 'var(--bad)' : 'var(--good)'};overflow:hidden;text-overflow:ellipsis;">
              ${mSum.nose.limitReached
                ? (mSum.nose.unlockTimeLabel
                  ? `🔒 ${esc(mSum.nose.unlockTimeLabel)} 한도 해제 (${esc(mSum.nose.unlockRemainLabel)})`
                  : '🚨 24시간 최대 한도(4회) 도달')
                : (mSum.nose.sameReady
                  ? '✅ 다음 복용 가능 (4h 경과)'
                  : `⏳ 다음까지 ${esc(mSum.nose.sameRemainLabel.replace(' 남음', ''))} (${esc(mSum.nose.sameTimeLabel)}~)`)}
            </span>
            <span class="med-live-quota" style="color:${mSum.nose.limitReached ? 'var(--bad)' : 'var(--text-2)'};">
              24h ${mSum.nose.count24}/4회 (${mSum.nose.ml24}/${mSum.nose.maxDailyMl}mL)
            </span>
          </div>
        </div>
      ` : ''}

      ${mSum.forbiddenNotice ? `
        <div style="margin-top:7px;font-size:11.5px;font-weight:750;color:var(--bad);">
          ⚠️ 파랑(이부프로펜)과 보라(맥시부펜)는 같은 계열이므로 서로 교차복용하지 마세요.
        </div>
      ` : ''}
    </section>
  `);

  // 2순위: 타이머 바로 아래 원터치 빠른 기록 5타일 (체온 + 해열제 3종 + 콜대원 노즈에스)
  const dApap = doses.find((d) => d.key === 'apap');
  const dIbu = doses.find((d) => d.key === 'ibu');
  const dDex = doses.find((d) => d.key === 'dex');
  const dNose = doses.find((d) => d.key === 'nose_s');

  parts.push(`
    <section class="card">
      <div class="card-head" style="margin-bottom:9px;">
        <span style="font-size:13px;font-weight:800;">➕ 빠른 기록 (${currentWeight}kg)</span>
        <button type="button" class="btn btn-sm btn-quiet" style="color:var(--brand);padding:2px 6px;" id="openDoseGuideBtn">ⓘ 용량·24h 한도</button>
      </div>

      <div class="quick-med-5">
        <button type="button" class="qmed-btn temp" id="openTempSheetBtn">
          <span class="qmed-top">🌡️ 체온</span>
          <span class="qmed-lbl">체온 기록</span>
        </button>
        <button type="button" class="qmed-btn apap" data-open-med="apap">
          <span class="qmed-top">🔴 ${dApap.ageAllowed ? `${dApap.recMl}mL` : '주의'}</span>
          <span class="qmed-lbl">아세트아미노펜</span>
        </button>
        <button type="button" class="qmed-btn ibu" data-open-med="ibu">
          <span class="qmed-top">🔵 ${dIbu.ageAllowed ? `${dIbu.recMl}mL` : '6m미만'}</span>
          <span class="qmed-lbl">이부프로펜</span>
        </button>
        <button type="button" class="qmed-btn dex" data-open-med="dex">
          <span class="qmed-top">🟣 ${dDex.ageAllowed ? `${dDex.recMl}mL` : '6m미만'}</span>
          <span class="qmed-lbl">맥시부펜</span>
        </button>
        <button type="button" class="qmed-btn nose" data-open-med="nose_s">
          <span class="qmed-top">🟢 ${dNose.ageAllowed ? `${dNose.recMl}mL` : '2세미만'}</span>
          <span class="qmed-lbl">콜대원 노즈에스</span>
        </button>
      </div>
    </section>
  `);

  // 3순위: 최근 열·투약 내역 리스트 (클릭 수정 + PDF 출력)
  parts.push(`
    <section class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span style="font-size:13px;font-weight:800;color:var(--text-1);">📋 최근 열·투약 내역 (${timeline.length})</span>
          <span class="muted">눌러서 수정</span>
        </div>
        <button type="button" class="btn btn-sm" id="feverPdfExportBtn">📄 PDF</button>
      </div>

      ${timeline.length === 0
        ? `<div class="muted" style="padding:14px 4px;text-align:center;">아직 기록된 체온·투약 내역이 없습니다.</div>`
        : `<div class="flog-list">
            ${visibleLogs.map((row) => {
              const hhmm = (row.at || '').replace('T', ' ').slice(5, 16);
              if (row.kind === 'fever') {
                const cl = classifyTemp(row.tempC);
                const sub = [row.site || '고막', ...(row.symptoms || []), row.memo].filter(Boolean).join(' · ');
                return `
                  <button type="button" class="flog-row" data-flog-kind="fever" data-flog-id="${esc(row.id)}">
                    <span class="flog-left">
                      <span class="flog-time">${esc(hhmm)}</span>
                      <span class="flog-icon" style="background:${cl.color}20;color:${cl.color};">🌡️</span>
                      <span class="flog-title">${Number(row.tempC).toFixed(1)}°C</span>
                    </span>
                    <span class="flog-sub">${esc(sub)}</span>
                  </button>
                `;
              }
              const dot = row.drugKey === 'apap' ? '🔴' : row.drugKey === 'ibu' ? '🔵' : (row.drugKey === 'nose_s' ? '🟢' : '🟣');
              const bg = row.drugKey === 'apap'
                ? 'var(--rose-soft)'
                : row.drugKey === 'ibu'
                  ? 'var(--brand-soft)'
                  : (row.drugKey === 'nose_s' ? 'var(--good-soft)' : 'var(--purple-soft)');
              const sub = row.memo || (row.drugKey === 'nose_s' ? '코감기 시럽' : `${row.doseMg}mg`);
              return `
                <button type="button" class="flog-row" data-flog-kind="med" data-flog-id="${esc(row.id)}">
                  <span class="flog-left">
                    <span class="flog-time">${esc(hhmm)}</span>
                    <span class="flog-icon" style="background:${bg};">${dot}</span>
                    <span class="flog-title">${esc(row.productName)} ${row.doseMl}mL</span>
                  </span>
                  <span class="flog-sub">${esc(sub)}</span>
                </button>
              `;
            }).join('')}
          </div>
          ${timeline.length > 6 ? `
            <button type="button" class="btn btn-sm btn-quiet" style="width:100%;margin-top:6px;" id="toggleAllFeverLogsBtn">
              ${showAllFeverLogs ? '최근 6건만 접어 보기 ▲' : `이전 기록 더보기 (총 ${timeline.length}건) ▼`}
            </button>
          ` : ''}`}
    </section>
  `);

  // 3순위: 최근 48시간 내 체온 기록이 있을 때만 컴팩트 추이 그래프 표시
  if (fSum.recent48.length > 0) {
    parts.push(`
      <section class="card">
        <div class="card-head">
          <span style="font-size:13.5px;font-weight:800;">📈 48시간 체온 곡선</span>
          <span class="badge ${fSum.maxTemp48 >= 39 ? 'badge-bad' : 'badge-warn'}">최고 ${fSum.maxTemp48.toFixed(1)}°C · ${esc(fSum.intervalText)}</span>
        </div>
        <div class="chart-box"><canvas id="feverChartCanvas"></canvas></div>
      </section>
    `);
  }

  appEl.innerHTML = parts.join('');

  const moreBtn = document.getElementById('toggleAllFeverLogsBtn');
  if (moreBtn) {
    moreBtn.onclick = () => { showAllFeverLogs = !showAllFeverLogs; renderFever(); };
  }

  document.getElementById('openTempSheetBtn').onclick = () => openTempInputSheet(child);
  document.getElementById('openDoseGuideBtn').onclick = () => openDoseGuideSheet(child, currentWeight, doses, mSum);
  document.getElementById('feverPdfExportBtn').onclick = () => openPdfExportSheet({ defaultScope: 'fever', defaultChildId: child.id });

  appEl.querySelectorAll('[data-open-med]').forEach((btn) => {
    btn.onclick = () => {
      const d = doses.find((x) => x.key === btn.dataset.openMed);
      if (d) openQuickMedSheet(child, d, currentWeight, mSum);
    };
  });

  appEl.querySelectorAll('[data-flog-id]').forEach((btn) => {
    btn.onclick = () => openFeverLogDetailSheet(btn.dataset.flogKind, btn.dataset.flogId);
  });

  const canvas = document.getElementById('feverChartCanvas');
  if (canvas && window.Chart && fSum.recent48.length) {
    const labels = fSum.recent48.map((p) => p.at.slice(5, 16).replace('T', ' '));
    const temps = fSum.recent48.map((p) => p.tempC);
    activeChart = new window.Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: '체온(°C)',
            data: temps,
            borderColor: '#e11d48',
            backgroundColor: 'rgba(225, 29, 72, 0.13)',
            pointRadius: 4.5,
            pointBackgroundColor: temps.map((t) => classifyTemp(t).color),
            tension: 0.25,
            fill: true,
          },
          {
            label: '38.0°C',
            data: labels.map(() => 38.0),
            borderColor: '#d97706',
            borderDash: [4, 4],
            borderWidth: 1.3,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { suggestedMin: 36.4, suggestedMax: 40.0 } },
      },
    });
  }
}

function openTempInputSheet(child) {
  const syms = new Set();
  const cl = classifyTemp(tempInputDraft);
  showSheet(
    `🌡️ ${esc(child.shortName)} 체온 입력`,
    `<span id="sheetTempBadge" class="badge" style="background:${cl.color}22;color:${cl.color}">${cl.label}</span>`,
    `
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
        <label class="field">부위
          <select id="sheetTempSite">
            <option value="고막">귀(고막)</option>
            <option value="이마">이마(비접촉)</option>
            <option value="겨드랑이">겨드랑이</option>
          </select>
        </label>
      </div>
      <div class="chip-bar" style="margin-bottom:9px;">
        ${SYMPTOM_OPTIONS.map((s) => `<button type="button" class="chip-btn" data-sheet-sym="${esc(s)}">${esc(s)}</button>`).join('')}
      </div>
      <label class="field">메모 (선택)
        <input type="text" id="sheetTempMemo" placeholder="오한, 해열패치 등">
      </label>
      <button type="button" class="btn btn-rose" style="width:100%;padding:12px;" id="sheetTempSaveBtn">✓ 체온 기록 저장</button>
    `,
  );

  const inp = document.getElementById('sheetTempVal');
  const badge = document.getElementById('sheetTempBadge');
  const sync = () => {
    tempInputDraft = inp.value;
    const c = classifyTemp(tempInputDraft);
    badge.textContent = c.label;
    badge.style.background = `${c.color}22`;
    badge.style.color = c.color;
  };
  inp.oninput = sync;
  modalRoot.querySelectorAll('[data-tstep]').forEach((b) => {
    b.onclick = () => {
      const cur = parseFloat(inp.value) || 38.0;
      inp.value = Math.min(42.5, Math.max(34.0, cur + parseFloat(b.dataset.tstep))).toFixed(1);
      sync();
    };
  });
  modalRoot.querySelectorAll('[data-sheet-sym]').forEach((b) => {
    b.onclick = () => {
      const s = b.dataset.sheetSym;
      if (syms.has(s)) syms.delete(s); else syms.add(s);
      b.classList.toggle('is-active', syms.has(s));
    };
  });
  document.getElementById('sheetTempSaveBtn').onclick = () => {
    const tVal = parseFloat(inp.value);
    if (!tVal || tVal < 34 || tVal > 43) { toast('34~43°C 범위로 입력해 주세요.'); return; }
    upsertRecord('feverLogs', {
      id: uid('fv'),
      childId: child.id,
      at: document.getElementById('sheetTempAt').value || localDateTimeValue(),
      tempC: Number(tVal.toFixed(1)),
      site: document.getElementById('sheetTempSite').value,
      symptoms: [...syms],
      memo: document.getElementById('sheetTempMemo').value.trim(),
      by: '',
    });
    closeModal();
    toast(`${child.shortName} ${tVal.toFixed(1)}°C 기록됨`);
  };
}

function openQuickMedSheet(child, doseObj, currentWeight, mSum = null) {
  const isNose = doseObj.key === 'nose_s' || doseObj.group === 'RHINITIS';
  const isNsaid = doseObj.group === 'NSAID';
  if (!doseObj.ageAllowed && !isNose) {
    showSheet(
      `⚠️ ${esc(doseObj.shortName)} 연령 주의`,
      `${esc(child.shortName)} 기준`,
      `<div class="alert-banner danger">생후 ${doseObj.minAgeMonths}개월 미만 영아에게는 전문의 처방 없이 투여하지 않습니다.</div>`,
    );
    return;
  }
  const dot = doseObj.key === 'apap' ? '🔴' : doseObj.key === 'ibu' ? '🔵' : (isNose ? '🟢' : '🟣');
  const btnCls = doseObj.key === 'apap' ? 'btn-rose' : doseObj.key === 'ibu' ? 'btn-primary' : (isNose ? 'btn-good' : 'btn-purple');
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
    ? `${currentWeight}kg 기준 1회 권장 ${doseObj.recMl}mL · 4~6시간 간격 · 24h 최대 4회 (${doseObj.maxDailyMl}mL)`
    : `${currentWeight}kg 기준 권장 ${doseObj.recMl}mL (허용 ${doseObj.minMl}~${doseObj.maxMl}mL) · 24h 최대 ${maxDoses}회 (${doseObj.maxDailyMl}mL)`;

  const qInfo = mSum?.quotas?.[doseObj.key] || null;
  const intervalTxt = '권장 6시간 (4h~ 주의)';
  const quotaHintTail = qInfo && qInfo.count24 > 0 && !qInfo.quotaBlocked
    ? ` · 잔여 ${qInfo.remainMl}mL(${qInfo.remainDoses}회), ${qInfo.nextDropTimeLabel}에 +${qInfo.nextDropFreedMl}mL 회복`
    : '';
  const defaultHintTxt = isNose
    ? `1회 정량 ${doseObj.recMl}mL · 24시간 최대 4회(${doseObj.maxDailyMl}mL)${quotaHintTail}`
    : `1회 허용 ${doseObj.minMl}~${doseObj.maxMl}mL · 하루 최대 ${maxDoses}회(${doseObj.maxDailyMl}mL)${quotaHintTail}`;

  // 실시간 복용 간격 및 24시간 최대 한도·해제 시각 안내 배너
  let statusBannerHtml = '';
  if (mSum) {
    if (isNose && mSum.nose) {
      if (mSum.nose.limitReached) {
        statusBannerHtml = `<div class="alert-banner danger" style="margin-bottom:10px;">🔒 24시간 한도 도달 (${mSum.nose.count24}/4회 · ${mSum.nose.ml24}/${mSum.nose.maxDailyMl}mL)<br><b>${esc(mSum.nose.unlockTimeLabel)}</b> (${esc(mSum.nose.unlockRemainLabel)})에 <b>+${mSum.nose.unlockFreedMl}mL</b> 한도가 풀립니다.</div>`;
      } else if (mSum.nose.hasRecent && !mSum.nose.sameReady) {
        statusBannerHtml = `<div class="alert-banner warn" style="margin-bottom:10px;">⏳ 직전 복용 후 ${esc(mSum.nose.elapsedLabel)} · 다음 권장 ${esc(mSum.nose.sameTimeLabel)}~ (${esc(mSum.nose.sameRemainLabel)})</div>`;
      }
    } else if (!isNose) {
      const sameGrp = (mSum.activeAntipyretics || []).find((a) => a.group === doseObj.group);
      const grpCount = doseObj.group === 'APAP' ? (mSum.apapCount24 || 0) : (mSum.nsaidCount24 || 0);
      const grpPct = doseObj.group === 'APAP' ? (mSum.apapPct || 0) : (mSum.nsaidPct || 0);
      const crossWait = mSum.last && mSum.spec?.group !== doseObj.group
        && (Date.now() < mSum.last.ms + (mSum.spec?.crossIntervalHours || 2) * 3600 * 1000);

      if (qInfo?.quotaBlocked) {
        const extraCross = qInfo.playableAtMs > qInfo.unlockAtMs
          ? `<br>직전 해열제 교차간격(+2h)까지 합치면 <b>${esc(qInfo.playableTimeLabel)}</b> (${esc(qInfo.playableRemainLabel)})부터 복용 가능합니다.`
          : ` (해제 후 최대 <b>${Math.min(doseObj.maxMl, qInfo.unlockAfterRemainMl)}mL</b> 가능)`;
        statusBannerHtml = `<div class="alert-banner danger" style="margin-bottom:10px;">🔒 24시간 한도 대기 (${grpCount}/${maxDoses}회 · 잔여 ${qInfo.remainMl}mL)<br><b>${esc(qInfo.unlockTimeLabel)}</b> (${esc(qInfo.unlockRemainLabel)})에 <b>+${qInfo.unlockFreedMl}mL</b> 한도가 풀립니다.${extraCross}</div>`;
      } else if (grpPct >= 75 || (qInfo && qInfo.remainDoses === 1)) {
        statusBannerHtml = `<div class="alert-banner warn" style="margin-bottom:10px;">⚠️ 24시간 잔여 한도 <b>${qInfo?.remainMl ?? '-'}mL (${qInfo?.remainDoses ?? '-'}회)</b> 남음 · 첫 한도 회복 <b>${esc(qInfo?.nextDropTimeLabel || '')}</b> (${esc(qInfo?.nextDropRemainLabel || '')} · +${qInfo?.nextDropFreedMl || 0}mL)</div>`;
      } else if (crossWait) {
        statusBannerHtml = `<div class="alert-banner danger" style="margin-bottom:10px;">🚨 직전 ${esc(mSum.last.productName)} ${esc(mSum.elapsedLabel)} · 교차 최소 2시간(${esc(mSum.crossTimeLabel)}~) 전</div>`;
      } else if (sameGrp && !sameGrp.sameReady) {
        if (sameGrp.sameCaution) {
          statusBannerHtml = `<div class="alert-banner info" style="margin-bottom:10px;">⏳ 직전 ${esc(sameGrp.productName)} <b>${esc(sameGrp.elapsedLabel)}</b> · 4시간 경과 · 6h까지 ${esc(sameGrp.sameRemainLabel.replace(' 남음', ''))} (${esc(sameGrp.sameTimeLabel)}~)</div>`;
        } else {
          statusBannerHtml = `<div class="alert-banner danger" style="margin-bottom:10px;">🚨 직전 ${esc(sameGrp.productName)} <b>${esc(sameGrp.elapsedLabel)}</b> (최소 4h ${esc(sameGrp.minTimeLabel)}~ · 권장 6h ${esc(sameGrp.sameTimeLabel)}~)</div>`;
        }
      }
    }
  }

  showSheet(
    `${dot} ${esc(child.shortName)} · ${esc(doseObj.shortName)}`,
    subtitleTxt,
    `
      ${!doseObj.ageAllowed && isNose ? `
        <div class="alert-banner warn" style="margin-bottom:10px;">
          ⚠️ 식약처 기준 만 2세(24개월) 미만은 원칙적으로 임의 투여하지 않습니다. 의사 처방 용량이 있는 경우에만 아래에 입력해 주세요.
        </div>
      ` : ''}
      ${statusBannerHtml}
      <form id="directMedForm">
        <label class="field">실제 먹인 용량 (mL)
          <input type="number" step="0.1" min="0.1" max="50" inputmode="decimal" id="qmMl"
            value="" placeholder="먹인 용량 직접 입력 (예: ${isNose ? doseObj.recMl : `${doseObj.minMl}~${doseObj.maxMl}`})"
            style="font-size:21px !important;font-weight:900;padding:11px 13px;">
        </label>
        <div id="qmDoseHint" class="muted" style="margin:-4px 0 8px;">${esc(defaultHintTxt)}</div>
        <div class="chip-bar" style="margin-bottom:11px;">
          ${chipCandidates.map((c) => `
            <button type="button" class="chip-btn" data-fill-ml="${c.val}">${esc(c.label)}</button>
          `).join('')}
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
          <input type="text" id="qmMemo" placeholder="예: 스틱 1포, 일부 뱉음 등">
        </label>
        <button type="submit" class="btn ${btnCls}" style="width:100%;padding:13px;font-size:14.5px;margin-top:4px;">
          ✓ 복용 기록 저장
        </button>
      </form>
    `,
  );

  const mlInp = document.getElementById('qmMl');
  const hintEl = document.getElementById('qmDoseHint');
  const updateHint = () => {
    const v = parseFloat(mlInp.value);
    if (!v || v <= 0) {
      hintEl.style.color = 'var(--text-3)';
      hintEl.textContent = defaultHintTxt;
      return;
    }
    if (isNose) {
      const nextNoseMl = Number(((mSum?.nose?.ml24 || 0) + v).toFixed(1));
      if (v > doseObj.maxMl) {
        hintEl.style.color = 'var(--bad)';
        hintEl.textContent = `⚠️ 입력량 ${v}mL가 연령·체중 기준 1회 정량(${doseObj.maxMl}mL)을 초과합니다.`;
      } else if (nextNoseMl > doseObj.maxDailyMl) {
        hintEl.style.color = 'var(--bad)';
        hintEl.textContent = `⚠️ 이번 복용 시 24시간 누적량(${nextNoseMl}mL)이 일일 최대 한도(${doseObj.maxDailyMl}mL)를 초과합니다.`;
      } else {
        hintEl.style.color = 'var(--text-2)';
        hintEl.textContent = `입력 용량 ${v}mL (슈도에페드린 ${(v * 3).toFixed(1)}mg · 클로르페니라민 ${(v * 0.2).toFixed(1)}mg)`;
      }
      return;
    }
    const mg = Math.round(v * doseObj.concMgPerMl);
    const nextApapMl = Number(((mSum?.apapMl24 || 0) + v).toFixed(1));
    const nextNsaidPct = Math.round((mSum?.nsaidPct || 0) + ((v * doseObj.concMgPerMl) / (doseObj.maxDailyMg || 300)) * 100);
    if (v < doseObj.minMl) {
      hintEl.style.color = 'var(--warn)';
      hintEl.textContent = `⚠️ 입력량 ${v}mL(${mg}mg)가 체중 기준 최소 유효량(${doseObj.minMl}mL, ${doseObj.minMgKg}mg/kg)보다 적습니다.`;
    } else if (v > doseObj.maxMl) {
      hintEl.style.color = 'var(--bad)';
      hintEl.textContent = `⚠️ 입력량 ${v}mL(${mg}mg)가 체중 기준 1회 최대량(${doseObj.maxMl}mL)을 초과합니다.`;
    } else if (doseObj.group === 'APAP' && nextApapMl > doseObj.maxDailyMl) {
      hintEl.style.color = 'var(--bad)';
      hintEl.textContent = `⚠️ 이번 복용 시 24시간 누적량(${nextApapMl}mL)이 식약처 일일 최대량(${doseObj.maxDailyMl}mL)을 초과합니다.`;
    } else if (doseObj.group === 'NSAID' && nextNsaidPct > 100) {
      hintEl.style.color = 'var(--bad)';
      hintEl.textContent = `⚠️ 이번 복용 시 24시간 브루펜 계열 누적량(${nextNsaidPct}%)이 식약처 일일 상한(${doseObj.maxDailyMl}mL)을 초과합니다.`;
    } else {
      hintEl.style.color = 'var(--text-2)';
      hintEl.textContent = `입력 용량 ${v}mL (${mg}mg, ${(mg / currentWeight).toFixed(1)}mg/kg) · 적정 범위 내`;
    }
  };

  mlInp.oninput = updateHint;
  modalRoot.querySelectorAll('[data-fill-ml]').forEach((b) => {
    b.onclick = () => {
      mlInp.value = b.dataset.fillMl;
      updateHint();
    };
  });
  setTimeout(() => mlInp.focus(), 60);

  document.getElementById('directMedForm').onsubmit = (e) => {
    e.preventDefault();
    const ml = parseFloat(mlInp.value);
    if (!ml || ml <= 0 || ml > 60) {
      toast('실제 먹인 복용량(mL)을 입력해 주세요.');
      mlInp.focus();
      return;
    }
    const prod = document.getElementById('qmProd').value.trim() || defaultProd;
    upsertRecord('medLogs', {
      id: uid('md'),
      childId: child.id,
      at: document.getElementById('qmAt').value || localDateTimeValue(),
      drugKey: doseObj.key,
      group: doseObj.group,
      productName: prod,
      concMgPerMl: doseObj.concMgPerMl,
      doseMl: Number(ml.toFixed(1)),
      doseMg: Math.round(ml * doseObj.concMgPerMl),
      weightKgUsed: currentWeight,
      by: '',
      memo: document.getElementById('qmMemo').value.trim(),
    });
    closeModal();
    toast(`${prod} ${Number(ml.toFixed(1))}mL 복용 기록됨`);
  };
}

function openDoseGuideSheet(child, currentWeight, doses, mSum) {
  showSheet(
    `💊 ${esc(child.shortName)} 해열제 안전 용량 · 24h 누적`,
    '체중 변경 시 1회 권장 용량이 즉시 재계산됩니다.',
    `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:13px;background:var(--subtle);margin-bottom:10px;">
        <span style="font-size:13px;font-weight:750;">계산 기준 체중 (kg)</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <input type="number" step="0.1" id="guideWeightInp" value="${esc(currentWeight)}" style="width:82px;margin:0;padding:6px 8px;text-align:right;font-weight:800;">
          <button type="button" class="btn btn-sm btn-primary" id="guideWeightApplyBtn">적용</button>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
        ${(() => {
          const qa = mSum.quotas?.apap;
          const qn = mSum.quotas?.nsaid;
          const qnose = mSum.quotas?.nose_s;
          const subLine = (q) => {
            if (!q || !q.count24) return '';
            if (q.quotaBlocked && q.unlockTimeLabel) {
              const playNote = q.playableAtMs > q.unlockAtMs ? ` · 교차포함 ${esc(q.playableTimeLabel)}~ 가능` : '';
              return `<div style="margin-top:5px;font-size:11.5px;font-weight:800;color:var(--bad);">🔒 ${esc(q.unlockTimeLabel)} (${esc(q.unlockRemainLabel)})에 +${q.unlockFreedMl}mL 한도 해제${playNote}</div>`;
            }
            return `<div class="muted" style="margin-top:4px;font-size:11.5px;">잔여 <b>${q.remainMl}mL (${q.remainDoses}회)</b> · 첫 회복 <b>${esc(q.nextDropTimeLabel)}</b> (${esc(q.nextDropRemainLabel)} · +${q.nextDropFreedMl}mL)</div>`;
          };
          return `
            <div style="padding:9px 12px;border-radius:12px;border:1px solid var(--border);">
              <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:750;">
                <span>🔴 아세트아미노펜 24시간 (최대 5회)</span>
                <span>${mSum.apapCount24 || 0}/5회 (${mSum.apapMl24 || 0}/${mSum.apapMaxDailyMl || '-'}mL · ${mSum.apapPct}%)</span>
              </div>
              <div class="gauge-bar"><i style="width:${Math.min(100, Math.max(mSum.apapPct, ((mSum.apapCount24 || 0) / 5) * 100))}%;background:${qa?.quotaBlocked ? 'var(--bad)' : 'var(--rose)'}"></i></div>
              ${subLine(qa)}
            </div>
            <div style="padding:9px 12px;border-radius:12px;border:1px solid var(--border);">
              <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:750;">
                <span>🔵🟣 이부·덱시부프로펜(NSAID) 24시간 (최대 4회)</span>
                <span>${mSum.nsaidCount24 || 0}/4회 (누적 ${mSum.nsaidPct}%)</span>
              </div>
              <div class="gauge-bar"><i style="width:${Math.min(100, Math.max(mSum.nsaidPct, ((mSum.nsaidCount24 || 0) / 4) * 100))}%;background:${qn?.quotaBlocked ? 'var(--bad)' : 'var(--brand)'}"></i></div>
              ${subLine(qn)}
            </div>
            <div style="padding:9px 12px;border-radius:12px;border:1px solid var(--border);">
              <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:750;">
                <span>🟢 콜대원 노즈에스 24시간 (최대 4회)</span>
                <span>${mSum.nose?.count24 || 0}/4회 (${mSum.nose?.ml24 || 0}/${mSum.nose?.maxDailyMl || 20}mL)</span>
              </div>
              <div class="gauge-bar"><i style="width:${Math.min(100, ((mSum.nose?.count24 || 0) / 4) * 100)}%;background:${mSum.nose?.limitReached ? 'var(--bad)' : 'var(--good)'}"></i></div>
              ${subLine(qnose)}
            </div>
          `;
        })()}
      </div>

      <div style="font-size:12.5px;line-height:1.6;display:flex;flex-direction:column;gap:6px;">
        ${doses.map((d) => {
          const dot = d.key === 'apap' ? '🔴' : d.key === 'ibu' ? '🔵' : (d.key === 'nose_s' ? '🟢' : '🟣');
          if (d.key === 'nose_s') {
            return `<div style="padding:9px 11px;border-radius:12px;background:var(--subtle);">
              <b>${dot} ${esc(d.shortName)}</b> (콧물·코막힘 · 해열성분 없음)<br>
              1회 정량 <b>${d.recMl}mL</b> · 24시간 최대 4회(${d.maxDailyMl}mL) · 4~6시간 간격 (만 2세 이상)
            </div>`;
          }
          const intvNote = '기본 6시간 권장 (4시간 경과 시 주의 표시)';
          return `<div style="padding:9px 11px;border-radius:12px;background:var(--subtle);">
            <b>${dot} ${esc(d.shortName)}</b> (${d.concMgPerMl}mg/mL)<br>
            1회 권장 <b>${d.recMl}mL</b> (허용 ${d.minMl}~${d.maxMl}mL) · 24시간 최대 ${d.maxDailyDoses}회(${d.maxDailyMl}mL)<br>
            <span class="muted">${intvNote}</span>
          </div>`;
        }).join('')}
        <div class="muted">⚠️ 파랑(이부프로펜)과 보라(덱시부프로펜)는 같은 NSAID 계열이므로 서로 교차복용하지 마세요.</div>
      </div>
    `,
  );

  document.getElementById('guideWeightApplyBtn').onclick = () => {
    const v = parseFloat(document.getElementById('guideWeightInp').value);
    if (v > 1 && v < 120) {
      weightOverrideDraft[child.id] = v;
      closeModal();
      renderFever();
      toast(`기준 체중 ${v}kg 적용됨`);
    }
  };
}

function openFeverLogDetailSheet(kind, id) {
  const list = kind === 'fever' ? state.data.feverLogs : state.data.medLogs;
  const row = (list || []).find((x) => !x.deleted && x.id === id);
  if (!row) return;

  if (kind === 'fever') {
    const syms = new Set(row.symptoms || []);
    const cl = classifyTemp(row.tempC);
    showSheet(
      `🌡️ 체온 기록 수정`,
      `<span id="efTempBadge" class="badge" style="background:${cl.color}22;color:${cl.color}">${cl.label}</span>`,
      `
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
          <label class="field">부위
            <select id="efSite">
              ${['고막', '이마', '겨드랑이'].map((st) => `<option value="${st}" ${(row.site || '고막') === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="chip-bar" style="margin-bottom:9px;">
          ${SYMPTOM_OPTIONS.map((s) => `<button type="button" class="chip-btn ${syms.has(s) ? 'is-active' : ''}" data-ef-sym="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
        <label class="field">메모 (선택)
          <input type="text" id="efMemo" value="${esc(row.memo || '')}" placeholder="오한, 해열패치 등">
        </label>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn btn-rose" id="delLogConfirmBtn">삭제</button>
          <button type="button" class="btn btn-primary" style="flex:1;" id="efSaveBtn">✓ 수정 저장</button>
        </div>
      `,
    );

    const inp = document.getElementById('efTempVal');
    const badge = document.getElementById('efTempBadge');
    const sync = () => {
      const c = classifyTemp(inp.value);
      badge.textContent = c.label;
      badge.style.background = `${c.color}22`;
      badge.style.color = c.color;
    };
    inp.oninput = sync;
    modalRoot.querySelectorAll('[data-ef-step]').forEach((b) => {
      b.onclick = () => {
        const cur = parseFloat(inp.value) || 38.0;
        inp.value = Math.min(42.5, Math.max(34.0, cur + parseFloat(b.dataset.efStep))).toFixed(1);
        sync();
      };
    });
    modalRoot.querySelectorAll('[data-ef-sym]').forEach((b) => {
      b.onclick = () => {
        const s = b.dataset.efSym;
        if (syms.has(s)) syms.delete(s); else syms.add(s);
        b.classList.toggle('is-active', syms.has(s));
      };
    });

    document.getElementById('efSaveBtn').onclick = () => {
      const tVal = parseFloat(inp.value);
      if (!tVal || tVal < 34 || tVal > 43) { toast('34~43°C 범위로 입력해 주세요.'); return; }
      upsertRecord('feverLogs', {
        ...row,
        at: document.getElementById('efAt').value || row.at,
        tempC: Number(tVal.toFixed(1)),
        site: document.getElementById('efSite').value,
        symptoms: [...syms],
        by: '',
        memo: document.getElementById('efMemo').value.trim(),
      });
      closeModal();
      toast('체온 기록을 수정했습니다.');
    };
    document.getElementById('delLogConfirmBtn').onclick = () => {
      softDeleteRecord('feverLogs', id);
      closeModal();
      toast('체온 기록을 삭제했습니다.');
    };
    return;
  }

  let selectedKey = row.drugKey || 'apap';
  const child = state.data.children.find((c) => c.id === row.childId) || activeSingleChild();
  const wUsed = row.weightKgUsed || latestWeightKg(row.childId) || 10;

  showSheet(
    `💊 투약 기록 수정`,
    `기준 체중 ${wUsed}kg · 시각이나 용량을 바꾸면 복용 간격 타이머도 자동 갱신됩니다.`,
    `
      <div class="seg-4" style="margin-bottom:10px;" id="emDrugSeg">
        <button type="button" class="seg-btn ${selectedKey === 'apap' ? 'is-active' : ''}" data-em-drug="apap">🔴 아세트아미노펜</button>
        <button type="button" class="seg-btn ${selectedKey === 'ibu' ? 'is-active' : ''}" data-em-drug="ibu">🔵 이부프로펜</button>
        <button type="button" class="seg-btn ${selectedKey === 'dex' ? 'is-active' : ''}" data-em-drug="dex">🟣 맥시부펜</button>
        <button type="button" class="seg-btn ${selectedKey === 'nose_s' ? 'is-active' : ''}" data-em-drug="nose_s">🟢 콜대원 노즈</button>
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
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-rose" id="delLogConfirmBtn">삭제</button>
        <button type="button" class="btn btn-primary" style="flex:1;" id="emSaveBtn">✓ 수정 저장</button>
      </div>
    `,
  );

  modalRoot.querySelectorAll('[data-em-drug]').forEach((b) => {
    b.onclick = () => {
      const prevSpec = ANTIPYRETICS.find((a) => a.key === selectedKey);
      selectedKey = b.dataset.emDrug;
      const nextSpec = ANTIPYRETICS.find((a) => a.key === selectedKey) || ANTIPYRETICS[0];
      modalRoot.querySelectorAll('[data-em-drug]').forEach((x) => x.classList.toggle('is-active', x.dataset.emDrug === selectedKey));
      const prodInp = document.getElementById('emProd');
      const prevDefault = prevSpec?.defaultProduct || prevSpec?.shortName.split(' ')[0];
      const nextDefault = nextSpec?.defaultProduct || nextSpec?.shortName.split(' ')[0];
      if (!prodInp.value || prodInp.value === prevDefault || prodInp.value === prevSpec?.shortName.split(' ')[0]) {
        prodInp.value = nextDefault;
      }
    };
  });

  document.getElementById('emSaveBtn').onclick = () => {
    const ml = parseFloat(document.getElementById('emMl').value);
    if (!ml || ml <= 0 || ml > 60) { toast('올바른 복용량(mL)을 입력해 주세요.'); return; }
    const spec = ANTIPYRETICS.find((a) => a.key === selectedKey) || ANTIPYRETICS[0];
    const prod = document.getElementById('emProd').value.trim() || spec.defaultProduct || spec.shortName.split(' ')[0];
    upsertRecord('medLogs', {
      ...row,
      childId: child?.id || row.childId,
      at: document.getElementById('emAt').value || row.at,
      drugKey: spec.key,
      group: spec.group,
      productName: prod,
      concMgPerMl: spec.concMgPerMl,
      doseMl: Number(ml.toFixed(1)),
      doseMg: Math.round(ml * spec.concMgPerMl),
      weightKgUsed: wUsed,
      by: '',
      memo: document.getElementById('emMemo').value.trim(),
    });
    closeModal();
    toast('투약 기록을 수정했습니다.');
  };

  document.getElementById('delLogConfirmBtn').onclick = () => {
    softDeleteRecord('medLogs', id);
    closeModal();
    toast('투약 기록을 삭제했습니다.');
  };
}

/* ==========================================================================
   4. 성장 탭 (컴팩트 차트 + 핵심 백분위 칩 + 팝업 입력/상세)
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
  const metric = state.ui.growthMetric || 'height';
  const meta = METRIC_META[metric] || METRIC_META.height;
  const rows = enrichGrowthRows(child, state.data.growth);
  const last = rows[rows.length - 1] || null;
  const isWarm = (state.data.children || []).findIndex((x) => x.id === child.id) === 1;
  const lineCol = isWarm ? '#e11d48' : '#2563eb';
  const badgeCls = isWarm ? 'badge-rose' : 'badge-info';

  appEl.innerHTML = `
    <section class="card">
      <div class="card-head">
        <div class="chip-bar">
          ${Object.entries(METRIC_META).map(([k, m]) => `
            <button type="button" class="chip-btn ${metric === k ? 'is-active' : ''}" data-gr-metric="${k}">${esc(m.short)}</button>
          `).join('')}
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="growthPdfExportBtn">📄 PDF</button>
          <button type="button" class="btn btn-sm btn-primary" id="openAddGrowthBtn">+ 기록 추가</button>
        </div>
      </div>

      ${last ? `
        <div class="stat-chip-pair">
          <div class="stat-chip">
            <span class="stat-chip-val">📏 ${last.heightCm ?? '-'}cm</span>
            <span class="badge ${badgeCls}">${last.pct.height ? `${last.pct.height}p` : '-'}</span>
          </div>
          <div class="stat-chip">
            <span class="stat-chip-val">⚖️ ${last.weightKg ?? '-'}kg</span>
            <span class="badge ${badgeCls}">${last.pct.weight ? `${last.pct.weight}p` : '-'}</span>
          </div>
        </div>
      ` : ''}

      <div class="chart-box tall"><canvas id="growthChartCanvas"></canvas></div>
    </section>

    <section class="card">
      <div class="card-head" style="margin-bottom:6px;">
        <span style="font-size:13px;font-weight:800;">📋 계측 이력 (${rows.length})</span>
        <span class="muted">눌러서 백분위·속도 상세</span>
      </div>
      ${rows.length === 0
        ? `<div class="muted">등록된 성장 기록이 없습니다.</div>`
        : `<div class="flog-list">
            ${[...rows].reverse().map((r) => `
              <button type="button" class="flog-row" data-gr-row="${esc(r.id)}">
                <span class="flog-left">
                  <span class="flog-time">${esc(r.date)}</span>
                  <span class="flog-title">
                    ${r.heightCm ? `${r.heightCm}cm` : ''}${r.heightCm && r.weightKg ? ' · ' : ''}${r.weightKg ? `${r.weightKg}kg` : ''}
                  </span>
                </span>
                <span class="badge badge-muted">${r.months}m</span>
              </button>
            `).join('')}
          </div>`}
    </section>
  `;

  appEl.querySelectorAll('[data-gr-metric]').forEach((btn) => {
    btn.onclick = () => { state.ui.growthMetric = btn.dataset.grMetric; saveUI(); renderGrowth(); };
  });

  document.getElementById('openAddGrowthBtn').onclick = () => openAddGrowthSheet(child, todayIso);
  document.getElementById('growthPdfExportBtn').onclick = () => openPdfExportSheet({ defaultScope: 'growth_sched', defaultChildId: child.id });

  appEl.querySelectorAll('[data-gr-row]').forEach((btn) => {
    btn.onclick = () => {
      const r = rows.find((x) => x.id === btn.dataset.grRow);
      if (r) openGrowthRowDetailSheet(child, r);
    };
  });

  const canvas = document.getElementById('growthChartCanvas');
  if (canvas && window.Chart) {
    const curAgeM = ageMonthsOn(child.birthDate, todayIso);
    const maxM = Math.min(144, Math.max(24, Math.ceil((curAgeM + 12) / 12) * 12));
    const ref = buildGrowthReferenceCurve(child.sex, metric, maxM);
    const childPts = rows
      .filter((r) => r[meta.field] !== null && r[meta.field] !== undefined)
      .map((r) => ({ x: r.months, y: Number(r[meta.field]) }));

    activeChart = new window.Chart(canvas, {
      type: 'line',
      data: {
        datasets: [
          { label: child.shortName, data: childPts, borderColor: lineCol, backgroundColor: lineCol, borderWidth: 3, pointRadius: 5, tension: 0.2 },
          { label: '95p', data: ref.p95, borderColor: 'rgba(148,163,184,0.4)', borderWidth: 1.1, borderDash: [4, 4], pointRadius: 0 },
          { label: '50p', data: ref.p50, borderColor: 'rgba(5,150,105,0.75)', borderWidth: 1.8, borderDash: [5, 3], pointRadius: 0 },
          { label: '5p', data: ref.p5, borderColor: 'rgba(148,163,184,0.4)', borderWidth: 1.1, borderDash: [4, 4], pointRadius: 0 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        parsing: false,
        plugins: { legend: { labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: {
          x: { type: 'linear', title: { display: true, text: '개월' }, min: metric === 'bmi' ? 24 : 0, max: metric === 'head' ? Math.min(72, maxM) : maxM },
          y: { title: { display: true, text: `${meta.short} (${meta.unit})` } },
        },
      },
    });
  }
}

function openAddGrowthSheet(child, todayIso) {
  showSheet(
    `📏 ${esc(child.shortName)} 성장 기록 추가`,
    '입력한 체중은 해열제 자동 용량에도 즉시 반영됩니다.',
    `
      <div class="row-2">
        <label class="field">측정일
          <input type="date" id="grDate" value="${todayIso}">
        </label>
        <label class="field">측정처 (선택)
          <input type="text" id="grSource" placeholder="가정 측정 / 소아과">
        </label>
      </div>
      <div class="row-3">
        <label class="field">키 (cm)
          <input type="number" step="0.1" id="grH" placeholder="예: 108.2">
        </label>
        <label class="field">몸무게 (kg)
          <input type="number" step="0.1" id="grW" placeholder="예: 17.0">
        </label>
        <label class="field">머리둘레 (cm)
          <input type="number" step="0.1" id="grHC" placeholder="선택">
        </label>
      </div>
      <button type="button" class="btn btn-primary" style="width:100%;margin-top:6px;" id="saveGrowthSheetBtn">저장</button>
    `,
  );
  document.getElementById('saveGrowthSheetBtn').onclick = () => {
    const dt = document.getElementById('grDate').value;
    const h = parseFloat(document.getElementById('grH').value);
    const w = parseFloat(document.getElementById('grW').value);
    const hc = parseFloat(document.getElementById('grHC').value);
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
      source: document.getElementById('grSource').value.trim() || '가정 측정',
      memo: '',
    });
    delete weightOverrideDraft[child.id];
    closeModal();
    toast('성장 기록이 저장되었습니다.');
  };
}

function openGrowthRowDetailSheet(child, r) {
  showSheet(
    `📊 ${esc(child.shortName)} · ${esc(r.date)} (${r.months}개월)`,
    `${r.pct?.height ? `키 ${r.pct.height}p` : ''}${r.pct?.height && r.pct?.weight ? ' · ' : ''}${r.pct?.weight ? `체중 ${r.pct.weight}p` : ''}${r.heightVelocity ? ` · 성장속도 +${r.heightVelocity}cm/yr` : ''}`,
    `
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
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-rose" id="delGrBtn">삭제</button>
        <button type="button" class="btn btn-primary" style="flex:1;" id="saveEditGrBtn">✓ 수정 저장</button>
      </div>
    `,
  );
  document.getElementById('saveEditGrBtn').onclick = () => {
    const dt = document.getElementById('egDate').value;
    const h = parseFloat(document.getElementById('egH').value);
    const w = parseFloat(document.getElementById('egW').value);
    const hc = parseFloat(document.getElementById('egHC').value);
    if (!dt || (!h && !w && !hc)) { toast('키 또는 몸무게를 입력해 주세요.'); return; }
    upsertRecord('growth', {
      ...r,
      date: dt,
      heightCm: h > 0 ? h : null,
      weightKg: w > 0 ? w : null,
      headCm: hc > 0 ? hc : null,
      source: document.getElementById('egSource').value.trim(),
    });
    delete weightOverrideDraft[child.id];
    closeModal();
    toast('성장 기록을 수정했습니다.');
  };
  document.getElementById('delGrBtn').onclick = () => {
    softDeleteRecord('growth', r.id);
    closeModal();
    toast('성장 기록을 삭제했습니다.');
  };
}

/* ==========================================================================
   5. 응급·검색 탭 (전국 병원·약국 실시간 검색 + 한 줄 신호등 카드 + 클릭 시 상세)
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

  parts.push(`
    <section class="card" style="padding:12px;">
      <form id="emSearchForm" class="search-bar-box">
        <span>🔍</span>
        <input type="search" id="emSearchInp" value="${esc(emState.searchQuery)}" placeholder="원하는 병원·약국 검색 (예: 삼성서울, 인하대)">
        ${emState.searchQuery ? `<button type="button" class="btn btn-sm btn-quiet" id="emClearSearchBtn" style="padding:4px 7px;">✕</button>` : ''}
        <button type="submit" class="btn btn-sm btn-primary" style="flex-shrink:0;">검색</button>
      </form>

      <div class="seg-3" style="margin-top:9px;">
        <button type="button" class="seg-btn ${sub === 'er' ? 'is-active' : ''}" data-em-tab="er">
          🚑 응급실 ${activeBundle ? `(${erCount})` : ''}
        </button>
        <button type="button" class="seg-btn ${sub === 'moonlight' ? 'is-active' : ''}" data-em-tab="moonlight">
          ${isSearching ? '🏥 병·의원' : '🌙 달빛'} ${activeBundle ? `(${mlCount})` : ''}
        </button>
        <button type="button" class="seg-btn ${sub === 'pharmacy' ? 'is-active' : ''}" data-em-tab="pharmacy">
          💊 약국 ${activeBundle ? `(${phCount})` : ''}
        </button>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;padding:0 2px;">
        <span class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          ${isSearching
            ? `'<b>${esc(emState.searchQuery)}</b>' 전국 실시간 검색`
            : `📍 ${esc(emState.coords?.label || state.data.settings.defaultAreaLabel)}${emState.lastFetchedAt ? ` · ${esc(emState.lastFetchedAt)}` : ''}`}
        </span>
        <div class="btn-row" style="flex-shrink:0;">
          ${isSearching
            ? `<button type="button" class="btn btn-sm" id="emBackNearbyBtn">내 주변 보기</button>`
            : `<button type="button" class="btn btn-sm" id="emRefreshGpsBtn" ${emState.loading ? 'disabled' : ''}>📍 GPS</button>
               <button type="button" class="btn btn-sm" id="emRefreshHomeBtn" ${emState.loading ? 'disabled' : ''}>🏠 기본</button>`}
        </div>
      </div>
    </section>
  `);

  const busy = isSearching ? emState.searchLoading : emState.loading;
  const err = isSearching ? emState.searchError : emState.error;

  if (busy) {
    parts.push(`<div class="card" style="text-align:center;padding:28px 14px;">⏳ 실시간 의료기관 현황을 불러오는 중…</div>`);
  } else if (err === 'SETUP_NEEDED') {
    parts.push(`
      <div class="card">
        <div style="font-weight:800;margin-bottom:6px;">🔧 중계기 주소 확인 필요</div>
        <button type="button" class="btn btn-primary btn-sm" id="emGoSetupBtn">설정 탭 열기</button>
      </div>
    `);
  } else if (err) {
    parts.push(`<div class="alert-banner danger">${esc(err)}</div>`);
  } else if (activeBundle) {
    const list = sub === 'er'
      ? activeBundle.erList
      : (sub === 'moonlight' ? activeBundle.moonlightList : activeBundle.pharmacyList);

    if (!list || list.length === 0) {
      parts.push(`<div class="card muted" style="text-align:center;padding:22px;">해당 조건의 의료기관·약국 결과가 없습니다.</div>`);
    } else {
      list.forEach((item, idx) => {
        parts.push(renderMinimalHospitalRow(item, sub, idx));
      });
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
      // 결과가 있는 첫 탭으로 자동 전환
      if ((res.erList?.length || 0) > 0) state.ui.emTab = 'er';
      else if ((res.moonlightList?.length || 0) > 0) state.ui.emTab = 'moonlight';
      else if ((res.pharmacyList?.length || 0) > 0) state.ui.emTab = 'pharmacy';
    }
    if (state.ui.view === 'emergency') renderEmergency();
  };

  const clrBtn = document.getElementById('emClearSearchBtn');
  if (clrBtn) {
    clrBtn.onclick = () => { clearEmergencySearch(); renderEmergency(); };
  }
  const backBtn = document.getElementById('emBackNearbyBtn');
  if (backBtn) {
    backBtn.onclick = () => { clearEmergencySearch(); renderEmergency(); };
  }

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

function renderMinimalHospitalRow(item, kind, idx) {
  const links = buildNavLinks(item);
  const distTxt = item.distanceKm !== null && item.distanceKm !== undefined ? `${item.distanceKm}km` : '';
  let dotColor = 'green';
  const chips = [];

  if (kind === 'er') {
    const hasPed = item.pedBeds !== null && item.pedBeds !== undefined;
    const hasAvail = hasPed ? item.pedBeds > 0 : (item.genBeds ?? 0) > 0;
    dotColor = hasAvail ? (item.pedAlerts?.length ? 'amber' : 'green') : 'red';

    if (hasPed) {
      const cls = item.pedBeds > 0 ? 'badge-good' : 'badge-bad';
      const txt = item.pedBeds < 0 ? `소아 대기${Math.abs(item.pedBeds)}` : `소아 ${item.pedBeds}${item.pedBedsTotal ? `/${item.pedBedsTotal}` : ''}석`;
      chips.push(`<span class="badge ${cls}">${esc(txt)}</span>`);
    }
    if (item.genBeds !== null && item.genBeds !== undefined) {
      const cls = item.genBeds > 0 ? (hasPed ? 'badge-muted' : 'badge-good') : 'badge-bad';
      const txt = item.genBeds < 0 ? `일반 대기${Math.abs(item.genBeds)}` : `일반 ${item.genBeds}석`;
      chips.push(`<span class="badge ${cls}">${esc(txt)}</span>`);
    }
    if (item.pedAlerts?.length) {
      chips.push(`<span class="badge badge-bad">⚠️ 공지 ${item.pedAlerts.length}</span>`);
    }
  } else {
    const isOpen = item.openState === 'open';
    const isClosing = item.openState === 'closing';
    dotColor = isOpen ? 'green' : isClosing ? 'amber' : 'red';
    const cls = isOpen ? 'badge-good' : isClosing ? 'badge-warn' : 'badge-muted';
    chips.push(`<span class="badge ${cls}">${esc(item.statusLabel || item.todayHours || '운영정보')}</span>`);
    if (item.isMoonlight) chips.push(`<span class="badge badge-info">🌙 달빛</span>`);
  }

  return `
    <div class="hosp-mini-row">
      <button type="button" class="hosp-mini-main" data-hosp-idx="${idx}">
        <div class="hosp-line1">
          <span class="traffic-dot ${dotColor}"></span>
          <span class="hosp-mini-name">${esc(item.name)}</span>
          ${distTxt ? `<span class="hosp-mini-dist">${esc(distTxt)}</span>` : ''}
        </div>
        <div class="hosp-line2">${chips.join('')}</div>
      </button>
      <div class="hosp-mini-actions">
        ${links.tel ? `<a class="icon-sq-btn call" href="${esc(links.tel)}" aria-label="전화">📞</a>` : ''}
        ${links.tmap
          ? `<a class="icon-sq-btn" href="${esc(links.tmap)}" aria-label="티맵 길안내">🧭</a>`
          : `<button type="button" class="icon-sq-btn" data-hosp-idx="${idx}" aria-label="지도 보기">🧭</button>`}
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

  let detailHtml = `<div style="font-size:13px;line-height:1.6;">📍 ${esc(item.addr || '주소 정보 없음')}</div>`;

  if (kind === 'er') {
    detailHtml += `
      <div class="stat-chip-pair" style="margin:10px 0;">
        <div class="stat-chip">
          <span class="muted">소아응급</span>
          <span class="stat-chip-val">${item.pedBeds !== null ? `${item.pedBeds}${item.pedBedsTotal ? `/${item.pedBedsTotal}` : ''}석` : '별도표기 없음'}</span>
        </div>
        <div class="stat-chip">
          <span class="muted">일반응급</span>
          <span class="stat-chip-val">${item.genBeds !== null ? `${item.genBeds}${item.genBedsTotal ? `/${item.genBedsTotal}` : ''}석` : '-'}</span>
        </div>
      </div>
      ${item.pedAlerts?.length ? `
        <div class="er-msg-box">
          <b>⚠️ 소아·응급 실시간 공지 (${item.pedAlerts.length}건)</b>
          ${item.pedAlerts.map((m) => `<div>• ${esc(m)}</div>`).join('')}
        </div>
      ` : ''}
      ${item.otherAlerts?.length ? `
        <details class="fold" style="margin-bottom:8px;">
          <summary>기타 진료과 공지 (${item.otherAlerts.length}건)</summary>
          <div class="muted" style="padding-top:4px;">${item.otherAlerts.map((m) => `<div>• ${esc(m)}</div>`).join('')}</div>
        </details>
      ` : ''}
    `;
  } else {
    detailHtml += `
      <div style="padding:10px 12px;border-radius:13px;background:var(--subtle);margin:10px 0;font-size:12.5px;line-height:1.6;">
        <div>• 현재 상태: <b>${esc(item.statusLabel || '-')}</b></div>
        ${item.scheduleSummary ? `<div>• 운영 시간: ${esc(item.scheduleSummary)}</div>` : (item.todayHours ? `<div>• 오늘 시간: ${esc(item.todayHours)}</div>` : '')}
      </div>
    `;
  }

  detailHtml += `
    <div class="nav-action-grid">
      ${links.tel ? `<a class="btn btn-primary" href="${esc(links.tel)}">📞 전화 (${esc(item.tel)})</a>` : ''}
      ${links.tmap ? `<a class="btn" href="${esc(links.tmap)}">🧭 티맵 길안내</a>` : ''}
      <a class="btn" href="${esc(links.naver)}" target="_blank" rel="noopener">🗺️ 네이버지도</a>
      <a class="btn" href="${esc(links.kakao)}" target="_blank" rel="noopener">📍 카카오맵</a>
    </div>
  `;

  showSheet(esc(item.name), esc(subParts), detailHtml);
}

/* ==========================================================================
   6. 설정 · 부부 공유 메모 탭 (영구 암호 동기화 관리 + 접이식 세부 설정)
   ========================================================================== */
function renderSettings() {
  const s = state.data.settings;
  const memos = (state.data.memos || []).filter((m) => !m.deleted);
  const permOn = gd.isPermanentMode();
  const workerDefault = gd.drive.workerUrl || s.proxyUrl || CONFIG.defaultWorkerUrl || '';

  appEl.innerHTML = `
    <section class="card">
      <div class="card-head">
        <h2>🔐 영구 클라우드 동기화</h2>
        <span class="badge ${permOn ? 'badge-good' : (gd.drive.fileId ? 'badge-warn' : 'badge-muted')}">
          ${permOn ? '영구 연결됨 (만료 없음)' : (gd.drive.fileId ? '1시간 임시 구글연결' : '연결 안 됨')}
        </span>
      </div>

      ${!permOn ? `
        <div class="muted" style="margin-bottom:10px;">부부 전용 접속 암호를 연결하면 1시간마다 풀리는 재로그인 없이 평생 자동 동기화됩니다.</div>
        <div class="row-2">
          <label class="field">접속 암호
            <input type="password" id="stPasscodeInp" placeholder="부부 전용 암호 입력">
          </label>
          <label class="field">중계기 주소
            <input type="url" id="stWorkerAuthUrl" value="${esc(workerDefault)}">
          </label>
        </div>
        <button type="button" class="btn btn-primary" style="width:100%;margin-bottom:10px;" id="stConnectPermBtn">
          🔐 부부 암호로 영구 동기화 켜기
        </button>
      ` : ''}

      <div class="btn-row">
        ${gd.drive.fileId ? `
          <button type="button" class="btn btn-sm" id="gdPullNowBtn">↻ 지금 받아오기</button>
          <button type="button" class="btn btn-sm" id="gdPushNowBtn">💾 지금 저장하기</button>
          <button type="button" class="btn btn-sm btn-rose" id="gdSignOutLockBtn">🔒 이 기기 연결 해제·잠금</button>
        ` : ''}
      </div>
    </section>

    <section class="card">
      <div class="card-head" style="margin-bottom:6px;">
        <h2>📄 그래프 · 전체 내역 PDF 출력</h2>
        <button type="button" class="btn btn-sm btn-primary" id="settingsPdfExportBtn">📄 PDF 뽑기</button>
      </div>
      <div class="muted">체온·해열제 추이 그래프, 표준 성장곡선, 검진·예방접종 내역을 진료 제출이나 보관용 PDF로 한 번에 생성합니다.</div>
    </section>

    <section class="card">
      <h2 style="margin-bottom:8px;">📝 부부 공유 메모장</h2>
      <form id="memoForm" style="display:flex;gap:7px;margin-bottom:10px;">
        <input type="text" id="memoInput" placeholder="진료 코멘트·복약 메모 입력..." style="margin:0;">
        <button type="submit" class="btn btn-primary" style="flex-shrink:0;">추가</button>
      </form>
      ${memos.length === 0
        ? `<div class="muted">등록된 메모가 없습니다.</div>`
        : `<div class="flog-list">
            ${memos.map((m) => `
              <div class="flog-row" style="cursor:default;">
                <div style="min-width:0;">
                  <div style="font-size:13.5px;font-weight:700;">${esc(m.text)}</div>
                  <div class="muted">${esc((m.at || '').replace('T', ' ').slice(0, 16))}</div>
                </div>
                <button type="button" class="btn btn-sm btn-quiet" data-del-memo="${esc(m.id)}">✕</button>
              </div>
            `).join('')}
          </div>`}
    </section>

    <section class="card">
      <details class="fold">
        <summary>👶 자녀 프로필 설정</summary>
        <div style="padding-top:10px;">
          ${(state.data.children || []).map((c, i) => `
            <div style="padding:10px;border:1px solid var(--border);border-radius:13px;margin-bottom:8px;background:var(--subtle);">
              <div class="row-3">
                <label class="field" style="margin:0;">이름<input type="text" data-ch-idx="${i}" data-ch-key="name" value="${esc(c.name)}"></label>
                <label class="field" style="margin:0;">짧은 이름<input type="text" data-ch-idx="${i}" data-ch-key="shortName" value="${esc(c.shortName)}"></label>
                <label class="field" style="margin:0;">생년월일<input type="date" data-ch-idx="${i}" data-ch-key="birthDate" value="${esc(c.birthDate)}"></label>
              </div>
            </div>
          `).join('')}
          <button type="button" class="btn btn-primary btn-sm" id="stSaveProfileBtn">프로필 저장</button>
        </div>
      </details>
    </section>

    <section class="card">
      <details class="fold">
        <summary>🚑 응급실 기본 위치 · 공공데이터 인증키 (${s.nmcKeyExpiresAt ? `만료 ${esc(s.nmcKeyExpiresAt)}` : '설정'})</summary>
        <div style="padding-top:10px;">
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
            <div class="field"><button type="button" class="btn btn-sm" id="stExtend2YrBtn">+2년 연장 완료 반영</button></div>
          </div>
          <div class="row-3">
            <label class="field">기본 위치명<input type="text" id="stAreaLabel" value="${esc(s.defaultAreaLabel)}"></label>
            <label class="field">위도<input type="number" step="0.0001" id="stLat" value="${esc(s.defaultLat)}"></label>
            <label class="field">경도<input type="number" step="0.0001" id="stLon" value="${esc(s.defaultLon)}"></label>
          </div>
          <div class="btn-row" style="justify-content:space-between;">
            <button type="button" class="btn btn-sm" id="stSetCurrentGpsBtn">📍 현재 GPS 채우기</button>
            <button type="button" class="btn btn-primary btn-sm" id="stSaveApiBtn">저장</button>
          </div>
        </div>
      </details>
    </section>

    <section class="card">
      <details class="fold">
        <summary>💾 JSON 백업 · 기존 구글 파일 선택</summary>
        <div class="btn-row" style="padding-top:10px;">
          <button type="button" class="btn btn-sm" id="exportJsonBtn">JSON 백업 내려받기</button>
          <label class="btn btn-sm" style="margin:0;">
            JSON 불러와 합치기
            <input type="file" id="importJsonInput" accept=".json,application/json" hidden>
          </label>
          ${gd.isConfigured() ? `<button type="button" class="btn btn-sm" id="gdPickBtn">구글 파일 선택기 열기</button>` : ''}
          ${canUseFileSystem ? `<button type="button" class="btn btn-sm" id="connectLocalBtn">맥 로컬 파일 연결</button>` : ''}
        </div>
      </details>
    </section>
  `;

  const permBtn = document.getElementById('stConnectPermBtn');
  if (permBtn) {
    permBtn.onclick = async () => {
      const pass = document.getElementById('stPasscodeInp').value.trim();
      const wUrl = document.getElementById('stWorkerAuthUrl').value.trim();
      if (!pass) { toast('접속 암호를 입력해 주세요.'); return; }
      permBtn.disabled = true;
      try {
        await gd.connectWithPasscode({
          workerUrl: wUrl,
          passcode: pass,
          merge: (inc) => applyIncoming(inc, { mode: 'merge' }),
        });
        toast('영구 자동 동기화로 전환되었습니다!');
        render();
      } catch (e) {
        toast(e.message);
        permBtn.disabled = false;
      }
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
  const lockBtn = document.getElementById('gdSignOutLockBtn');
  if (lockBtn) {
    lockBtn.onclick = async () => {
      gd.signOut();
      await clearDeviceCache();
      toast('이 기기의 연결을 해제하고 잠금 상태로 전환했습니다.');
      render();
    };
  }

  document.getElementById('stSaveProfileBtn').onclick = () => {
    appEl.querySelectorAll('[data-ch-idx]').forEach((inp) => {
      const idx = Number(inp.dataset.chIdx);
      const key = inp.dataset.chKey;
      if (state.data.children[idx]) state.data.children[idx][key] = inp.value.trim();
    });
    touch();
    toast('프로필을 저장했습니다.');
  };

  document.getElementById('stSetCurrentGpsBtn').onclick = async () => {
    try {
      const pos = await getCurrentGps();
      document.getElementById('stLat').value = pos.lat;
      document.getElementById('stLon').value = pos.lon;
      toast('현재 GPS 좌표를 채웠습니다.');
    } catch (e) { toast(e.message); }
  };

  document.getElementById('stExtend2YrBtn').onclick = () => {
    const base = document.getElementById('stNmcExp').value || today();
    const nextExp = addMonthsISO(base < today() ? today() : base, 24);
    document.getElementById('stNmcExp').value = nextExp;
    s.nmcKeyExpiresAt = nextExp;
    touch();
    toast(`만료일을 ${nextExp}로 2년 연장했습니다.`);
  };

  document.getElementById('stSaveApiBtn').onclick = () => {
    s.proxyUrl = document.getElementById('stProxyUrl').value.trim();
    s.nmcServiceKey = document.getElementById('stNmcKey').value.trim();
    s.nmcKeyExpiresAt = document.getElementById('stNmcExp').value.trim();
    s.defaultAreaLabel = document.getElementById('stAreaLabel').value.trim() || '기본 위치';
    s.defaultLat = parseFloat(document.getElementById('stLat').value) || 37.5665;
    s.defaultLon = parseFloat(document.getElementById('stLon').value) || 126.9780;
    emState.data = null;
    emState.error = '';
    touch();
    toast('응급실 설정을 저장했습니다.');
  };

  document.getElementById('exportJsonBtn').onclick = () => exportFile().then(() => toast('백업 파일을 내려받았습니다.'));
  document.getElementById('importJsonInput').onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await importFile(f, { mode: 'merge' });
      toast('JSON 파일을 병합했습니다.');
      render();
    } catch (err) { toast(err.message); }
  };
  const gdPickBtn = document.getElementById('gdPickBtn');
  if (gdPickBtn) {
    gdPickBtn.onclick = async () => {
      try {
        const f = await gd.pickFile();
        if (f) {
          await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'merge', preferIncoming: true }) });
          toast('구글 드라이브 파일을 연결했습니다.');
          render();
        }
      } catch (e) { toast(e.message); }
    };
  }
  const localBtn = document.getElementById('connectLocalBtn');
  if (localBtn) {
    localBtn.onclick = async () => {
      try {
        const name = await connectFile({ create: false });
        toast(`로컬 파일(${name}) 연결됨`);
        render();
      } catch (e) { toast(e.message); }
    };
  }
  const stPdfBtn = document.getElementById('settingsPdfExportBtn');
  if (stPdfBtn) {
    stPdfBtn.onclick = () => openPdfExportSheet({ defaultScope: 'all', defaultChildId: state.ui.child });
  }
}

/* ==========================================================================
   공통 PDF 리포트 내보내기 옵션 시트
   ========================================================================== */
function openPdfExportSheet({ defaultScope = 'fever', defaultChildId = null } = {}) {
  const kids = state.data?.children || [];
  let selChild = defaultChildId || activeSingleChild()?.id || 'all';
  let selScope = defaultScope; // 'fever' | 'growth_sched' | 'all'
  let selDays = defaultScope === 'fever' ? 7 : 0;

  showSheet(
    '📄 건강기록 · 그래프 PDF 내보내기',
    '아이폰에서는 카톡 공유·파일 저장 창이 열리고, 맥에서는 PDF가 바로 다운로드됩니다.',
    `
      <label class="field">출력할 자녀
        <div class="chip-bar" id="pdfChildBar" style="margin-top:5px;">
          ${kids.map((c) => `
            <button type="button" class="chip-btn ${selChild === c.id ? 'is-active' : ''}" data-pdf-child="${esc(c.id)}">${esc(c.name)}</button>
          `).join('')}
          ${kids.length > 1 ? `<button type="button" class="chip-btn ${selChild === 'all' ? 'is-active' : ''}" data-pdf-child="all">두 아이 함께</button>` : ''}
        </div>
      </label>

      <label class="field">포함할 내용 및 그래프
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:5px;" id="pdfScopeBar">
          <button type="button" class="flog-row ${selScope === 'fever' ? 'st-open' : ''}" style="border-color:${selScope === 'fever' ? 'var(--brand)' : 'var(--border)'};" data-pdf-scope="fever">
            <span class="flog-left"><span style="font-size:16px;">🌡️</span><span class="flog-title">발열 · 해열제 리포트 (체온·투약 그래프 + 내역)</span></span>
          </button>
          <button type="button" class="flog-row" style="border-color:${selScope === 'all' ? 'var(--brand)' : 'var(--border)'};" data-pdf-scope="all">
            <span class="flog-left"><span style="font-size:16px;">📚</span><span class="flog-title">전체 통합 건강수첩 (발열 + 성장곡선 + 검진 + 접종)</span></span>
          </button>
          <button type="button" class="flog-row" style="border-color:${selScope === 'growth_sched' ? 'var(--brand)' : 'var(--border)'};" data-pdf-scope="growth_sched">
            <span class="flog-left"><span style="font-size:16px;">📈</span><span class="flog-title">성장 · 검진 · 접종 요약 (성장곡선 2종 + 전체 표)</span></span>
          </button>
        </div>
      </label>

      <div id="pdfPeriodWrap" style="margin-bottom:12px;${selScope === 'growth_sched' ? 'display:none;' : ''}">
        <label class="field" style="margin:0;">발열 · 투약 조회 기간
          <div class="chip-bar" id="pdfDaysBar" style="margin-top:5px;">
            ${[
              { d: 3, lbl: '최근 3일' },
              { d: 7, lbl: '최근 7일' },
              { d: 30, lbl: '최근 30일' },
              { d: 0, lbl: '전체 기록' },
            ].map((p) => `
              <button type="button" class="chip-btn ${selDays === p.d ? 'is-active' : ''}" data-pdf-days="${p.d}">${p.lbl}</button>
            `).join('')}
          </div>
        </label>
      </div>

      <button type="button" class="btn btn-primary" style="width:100%;padding:13px;font-size:14.5px;" id="runPdfExportBtn">
        📄 PDF 파일 생성하기
      </button>
    `,
  );

  modalRoot.querySelectorAll('[data-pdf-child]').forEach((b) => {
    b.onclick = () => {
      selChild = b.dataset.pdfChild;
      modalRoot.querySelectorAll('[data-pdf-child]').forEach((x) => x.classList.toggle('is-active', x.dataset.pdfChild === selChild));
    };
  });

  modalRoot.querySelectorAll('[data-pdf-scope]').forEach((b) => {
    b.onclick = () => {
      selScope = b.dataset.pdfScope;
      modalRoot.querySelectorAll('[data-pdf-scope]').forEach((x) => {
        x.style.borderColor = x.dataset.pdfScope === selScope ? 'var(--brand)' : 'var(--border)';
      });
      const pw = document.getElementById('pdfPeriodWrap');
      if (pw) pw.style.display = selScope === 'growth_sched' ? 'none' : '';
    };
  });

  modalRoot.querySelectorAll('[data-pdf-days]').forEach((b) => {
    b.onclick = () => {
      selDays = Number(b.dataset.pdfDays);
      modalRoot.querySelectorAll('[data-pdf-days]').forEach((x) => x.classList.toggle('is-active', Number(x.dataset.pdfDays) === selDays));
    };
  });

  document.getElementById('runPdfExportBtn').onclick = async () => {
    const btn = document.getElementById('runPdfExportBtn');
    btn.disabled = true;
    btn.textContent = '고해상도 그래프·PDF 생성 중…';
    try {
      const how = await exportHealthReportPdf({
        scope: selScope,
        childId: selChild,
        periodDays: selDays,
      });
      closeModal();
      if (how === 'downloaded') toast('PDF 파일을 다운로드했습니다.');
      else if (how === 'shared') toast('PDF 공유 창을 열었습니다.');
    } catch (e) {
      toast(`PDF 생성 실패: ${e.message}`);
      btn.disabled = false;
      btn.textContent = '📄 PDF 파일 생성하기';
    }
  };
}
