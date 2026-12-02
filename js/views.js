// 전체 6개 탭 UI 렌더링, 차트 표시 및 사용자 인터랙션 모듈
import {
  state, saveUI, today, localDateTimeValue, touch,
  upsertRecord, softDeleteRecord, latestWeightKg, latestGrowthRow,
  exportFile, importFile, connectFile, canUseFileSystem, uid, isFreshTemplate, applyIncoming,
} from './store.js';
import * as gd from './gdrive.js';
import {
  formatAgeLabel, buildChildCheckups, buildChildVaccinations,
  buildFluSeasonStatus, COMBO_BUNDLES, ageMonthsOn, diffDaysISO, addMonthsISO,
} from './schedule.js';
import { enrichGrowthRows, buildGrowthReferenceCurve, calcPercentile } from './growth.js';
import {
  ANTIPYRETICS, calcDrugDose, classifyTemp,
  analyzeMedicationStatus, analyzeFeverSummary,
} from './fever.js';
import { emState, fetchEmergencyInfo, buildNavLinks, getCurrentGps } from './emergency.js';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modalRoot');
const toastEl = document.getElementById('toast');
const titleEl = document.getElementById('appTitle');

let activeChart = null;
let tempInputDraft = '38.2';
let weightOverrideDraft = {};
let selectedSymptoms = new Set();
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
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
}

function destroyChart() {
  if (activeChart) {
    activeChart.destroy();
    activeChart = null;
  }
}

function activeSingleChild() {
  const kids = state.data.children || [];
  if (!kids.length) return null;
  const found = kids.find((c) => c.id === state.ui.child);
  return found || kids[0];
}

function visibleChildren() {
  const kids = state.data.children || [];
  if (state.ui.child === 'all') return kids;
  return kids.filter((c) => c.id === state.ui.child);
}

export function renderHeaderControls() {
  if (titleEl && state.data?.settings?.appTitle) {
    titleEl.textContent = state.data.settings.appTitle;
  }
  const sw = document.getElementById('childSwitch');
  if (sw && state.data) {
    const buttons = [
      `<button type="button" data-child="all" class="${state.ui.child === 'all' ? 'is-active' : ''}">통합</button>`,
      ...(state.data.children || []).map((c) =>
        `<button type="button" data-child="${esc(c.id)}" class="${state.ui.child === c.id ? 'is-active' : ''}">${esc(c.shortName || c.name)}</button>`,
      ),
    ];
    sw.innerHTML = buttons.join('');
    sw.querySelectorAll('button').forEach((btn) => {
      btn.onclick = () => {
        state.ui.child = btn.dataset.child;
        saveUI();
        render();
      };
    });
  }
  document.querySelectorAll('#tabs .tab').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.view === state.ui.view);
  });
  const pullBtn = document.getElementById('pullBtn');
  if (pullBtn) pullBtn.hidden = !gd.drive.fileId;
}

export function switchView(view, childId = null) {
  state.ui.view = view;
  if (childId) state.ui.child = childId;
  saveUI();
  render();
}

export function render() {
  if (!state.data) return;
  destroyChart();
  renderHeaderControls();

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
   1. 홈 요약 탭
   ========================================================================== */
function stateBadgeHtml(item) {
  if (item.stateCode === 'done') return '<span class="badge badge-good">완료</span>';
  if (item.urgent) return `<span class="badge badge-bad">마감 임박 D-${item.daysToEnd}</span>`;
  if (item.stateCode === 'open') {
    return item.kind === 'checkup'
      ? `<span class="badge badge-info">검진 가능 · D-${item.daysToEnd}</span>`
      : `<span class="badge badge-info">접종 시기</span>`;
  }
  if (item.stateCode === 'overdue') return '<span class="badge badge-warn">접종 권장(미완료)</span>';
  if (item.stateCode === 'expired') return '<span class="badge badge-muted">기간경과</span>';
  return `<span class="badge badge-muted">예정 (D-${item.daysToStart})</span>`;
}

function nmcKeyExpiryBannerHtml(todayIso) {
  const exp = (state.data?.settings?.nmcKeyExpiresAt || '').trim();
  if (!exp) return '';
  const left = diffDaysISO(todayIso, exp);
  if (left > 45) return '';
  if (left < 0) {
    return `
      <div class="alert-banner danger">
        🔑 <b>공공데이터포털 인증키 유효기간(${esc(exp)})이 만료되었습니다.</b>
        실시간 응급실·달빛병원·약국 조회를 위해 <a href="https://www.data.go.kr" target="_blank" rel="noopener">data.go.kr 마이페이지 → 오픈API → 활용신청 현황</a>에서 3개 서비스 <b>변경신청(기간연장)</b> 후 설정 탭에서 만료일을 갱신해 주세요.
      </div>
    `;
  }
  return `
    <div class="alert-banner warn">
      🔑 <b>공공데이터포털 인증키 만료 D-${left} (${esc(exp)} 만료 예정)</b> · 만료 전에 <a href="https://www.data.go.kr" target="_blank" rel="noopener">data.go.kr 마이페이지 → 오픈API → 활용신청 현황</a>에서 3개 서비스 기간연장을 신청한 뒤 설정 탭에서 [+2년 연장 완료] 버튼을 눌러주세요.
    </div>
  `;
}

function renderHome() {
  const todayIso = today();
  const kids = visibleChildren();
  const parts = [];

  const keyBanner = nmcKeyExpiryBannerHtml(todayIso);
  if (keyBanner) parts.push(keyBanner);

  // 구글 드라이브 미연결 온보딩 안내
  if (!gd.drive.fileId && isFreshTemplate(state.data)) {
    parts.push(`
      <div class="card" style="border-color: var(--accent);">
        <h2>구글 드라이브로 시작하기</h2>
        <p class="muted" style="margin:4px 0 12px;">부부가 함께 쓰는 자녀 건강수첩입니다. 구글 드라이브에 있는 <b>자녀건강_데이터.json</b> 파일을 한 번만 선택하면 아이폰·맥에서 실시간으로 공유됩니다.</p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" id="homePickDriveBtn">구글로 시작하기 (파일 고르기)</button>
          <button type="button" class="btn" id="homeGoSettingsBtn">새 파일 만들기 / 설정</button>
        </div>
      </div>
    `);
  }

  // 최근 24시간 내 발열/투약 알림 배너
  (state.data.children || []).forEach((c) => {
    const fSum = analyzeFeverSummary(c.id, state.data.feverLogs);
    const wKg = latestWeightKg(c.id) || 10;
    const mSum = analyzeMedicationStatus(c.id, state.data.medLogs, wKg);
    const recentTemp = fSum.latest && (Date.now() - fSum.latest.ms < 24 * 3600000);
    if (recentTemp || mSum.hasRecent) {
      parts.push(`
        <div class="alert-banner ${fSum.latest?.tempC >= 38.0 ? 'danger' : 'info'}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <b>🌡️ ${esc(c.shortName)} 발열·투약 모니터링 중</b>
              <div style="font-size:13px;font-weight:400;margin-top:3px;color:var(--text-primary);">
                ${recentTemp ? `최근 체온 <b>${fSum.latest.tempC.toFixed(1)}°C</b> (${fSum.latestElapsed})` : '최근 체온 기록 없음'}
                ${mSum.hasRecent ? ` · 마지막 해열제: <b>${esc(mSum.last.productName)} ${mSum.last.doseMl}mL</b> (${mSum.elapsedLabel}, 교차 ${mSum.crossRemainLabel})` : ''}
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-jump-fever="${esc(c.id)}">발열 탭 열기</button>
          </div>
        </div>
      `);
    }
  });

  // 빠른 바로가기
  parts.push(`
    <div class="card">
      <div class="btn-row">
        <button type="button" class="btn btn-primary" id="quickFeverBtn">🌡️ 체온·해열제 기록</button>
        <button type="button" class="btn" id="quickGrowthBtn">📏 키·몸무게 입력</button>
        <button type="button" class="btn" id="quickErBtn">🚑 실시간 응급실·달빛·약국</button>
      </div>
    </div>
  `);

  // 자녀별 요약 카드
  kids.forEach((c) => {
    const ageStr = formatAgeLabel(c.birthDate, todayIso);
    const gRows = enrichGrowthRows(c, state.data.growth);
    const lastG = gRows[gRows.length - 1] || null;
    const checkups = buildChildCheckups(c, state.data, todayIso);
    const vaccs = buildChildVaccinations(c, state.data, todayIso);
    const flu = buildFluSeasonStatus(c, state.data, todayIso);

    const openCheckups = checkups.filter((x) => x.stateCode === 'open');
    const actionVaccs = vaccs.filter((x) => x.stateCode === 'open' || x.stateCode === 'overdue');
    const pendingFlu = (flu?.doses || []).filter((d) => d.status !== 'done' && todayIso >= d.startDate && todayIso <= d.endDate);

    const nextUpcoming = [
      ...checkups.filter((x) => x.stateCode === 'upcoming'),
      ...vaccs.filter((x) => x.stateCode === 'upcoming'),
    ].sort((a, b) => (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate)).slice(0, 3);

    const doneVaccCount = vaccs.filter((x) => x.stateCode === 'done').length;
    const doneChkCount = checkups.filter((x) => x.stateCode === 'done').length;

    parts.push(`
      <div class="card">
        <div class="card-head">
          <div>
            <h2 style="display:flex;align-items:center;gap:8px;">
              <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${esc(c.color)}"></span>
              ${esc(c.name)} <span class="muted">(${esc(c.birthDate)}생 · ${esc(ageStr)})</span>
            </h2>
          </div>
          <button type="button" class="btn btn-sm" data-jump-sched="${esc(c.id)}">전체 일정 보기 ›</button>
        </div>

        <div class="kpi-grid">
          <div class="kpi">
            <div class="k-label">최근 키</div>
            <div class="k-val">${lastG?.heightCm ? `${lastG.heightCm} cm` : '-'}</div>
            <div class="k-sub">${lastG?.pct?.height ? `${lastG.pct.height}백분위 (${lastG.date})` : '기록 없음'}</div>
          </div>
          <div class="kpi">
            <div class="k-label">최근 몸무게 (해열제 기준)</div>
            <div class="k-val">${lastG?.weightKg ? `${lastG.weightKg} kg` : '-'}</div>
            <div class="k-sub">${lastG?.pct?.weight ? `${lastG.pct.weight}백분위 (${lastG.date})` : '기록 없음'}</div>
          </div>
          <div class="kpi">
            <div class="k-label">국가예방접종</div>
            <div class="k-val">${doneVaccCount} / ${vaccs.length}</div>
            <div class="k-sub">지금 대상 ${actionVaccs.length}건</div>
          </div>
          <div class="kpi">
            <div class="k-label">영유아·구강검진</div>
            <div class="k-val">${doneChkCount} / ${checkups.length}</div>
            <div class="k-sub">현재 진행중 ${openCheckups.length}건</div>
          </div>
        </div>

        <h3>지금 바로 챙길 검진·예방접종 (${openCheckups.length + actionVaccs.length + pendingFlu.length}건)</h3>
        ${(openCheckups.length + actionVaccs.length + pendingFlu.length) === 0
          ? `<div class="muted" style="padding:8px 0;">현재 시기에 미완료된 필수 접종·검진이 없습니다.</div>`
          : `<div class="sched-list">
              ${openCheckups.map((it) => `
                <div class="sched-item is-open ${it.urgent ? 'is-urgent' : ''}" data-edit-checkup="${esc(it.id)}">
                  <div class="sched-main">
                    <div class="sched-title">🩺 ${esc(it.title)} <span class="muted">(${esc(it.ageLabel)})</span></div>
                    <div class="sched-meta">검진 기간: <b>${esc(it.periodStart)} ~ ${esc(it.periodEnd)}</b>${it.kdst ? ' · 방문 전 K-DST 문진표 작성 권장' : ''}</div>
                  </div>
                  <div class="sched-right">${stateBadgeHtml(it)}</div>
                </div>
              `).join('')}
              ${actionVaccs.slice(0, 6).map((it) => `
                <div class="sched-item is-open" data-edit-vacc="${esc(it.id)}">
                  <div class="sched-main">
                    <div class="sched-title">💉 ${esc(it.title)}</div>
                    <div class="sched-meta">권장 시기: ${esc(it.ageLabel)} (${esc(it.startDate)} ~ ${esc(it.endDate)})</div>
                    ${it.tip ? `<div class="sched-tip">${esc(it.tip)}</div>` : ''}
                  </div>
                  <div class="sched-right">${stateBadgeHtml(it)}</div>
                </div>
              `).join('')}
              ${actionVaccs.length > 6 ? `<div class="muted" style="padding:4px 6px;">외 미등록/대상 접종 ${actionVaccs.length - 6}건 더 있음 (접종·검진 탭에서 일괄 체크 가능)</div>` : ''}
              ${pendingFlu.map((fd) => `
                <div class="sched-item is-open" data-toggle-flu="${esc(fd.id)}">
                  <div class="sched-main">
                    <div class="sched-title">❄️ ${esc(fd.title)}</div>
                    <div class="sched-meta">절기 무료 지원 기간: ${esc(fd.startDate)} ~ ${esc(fd.endDate)} (클릭하여 접종 완료 기록)</div>
                  </div>
                  <div class="sched-right"><span class="badge badge-info">절기 독감</span></div>
                </div>
              `).join('')}
            </div>`
        }

        ${nextUpcoming.length ? `
          <h3 style="margin-top:14px;">다음 예정 일정 미리보기</h3>
          <div class="sched-list">
            ${nextUpcoming.map((it) => `
              <div class="sched-item" ${it.kind === 'checkup' ? `data-edit-checkup="${esc(it.id)}"` : `data-edit-vacc="${esc(it.id)}"`}>
                <div class="sched-main">
                  <div class="sched-title">${it.kind === 'checkup' ? '🩺' : '💉'} ${esc(it.title)}</div>
                  <div class="sched-meta">${esc(it.ageLabel)} · <b>${esc(it.periodStart || it.startDate)}</b> 개시 예정</div>
                </div>
                <div class="sched-right">${stateBadgeHtml(it)}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `);
  });

  appEl.innerHTML = parts.join('');
  bindHomeEvents();
}

function bindHomeEvents() {
  const pickBtn = document.getElementById('homePickDriveBtn');
  if (pickBtn) {
    pickBtn.onclick = async () => {
      try {
        const picked = await gd.pickFile();
        if (picked) {
          await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'merge', preferIncoming: true }) });
          toast('구글 드라이브 파일을 불러왔습니다.');
          render();
        }
      } catch (e) { toast(e.message); }
    };
  }
  const setBtn = document.getElementById('homeGoSettingsBtn');
  if (setBtn) setBtn.onclick = () => switchView('settings');

  const qFever = document.getElementById('quickFeverBtn');
  if (qFever) qFever.onclick = () => switchView('fever');
  const qGrowth = document.getElementById('quickGrowthBtn');
  if (qGrowth) qGrowth.onclick = () => switchView('growth');
  const qEr = document.getElementById('quickErBtn');
  if (qEr) qEr.onclick = () => switchView('emergency');

  appEl.querySelectorAll('[data-jump-fever]').forEach((el) => {
    el.onclick = () => switchView('fever', el.dataset.jumpFever);
  });
  appEl.querySelectorAll('[data-jump-sched]').forEach((el) => {
    el.onclick = () => switchView('schedule', el.dataset.jumpSched);
  });
  bindScheduleItemClicks(appEl);
}

/* ==========================================================================
   2. 예방접종 & 영유아검진 탭
   ========================================================================== */
function renderSchedule() {
  const todayIso = today();
  const kids = visibleChildren();
  const filter = state.ui.scheduleFilter || 'action';

  const parts = [`
    <div class="card">
      <div class="card-head">
        <h2>국가예방접종 & 영유아 건강검진 통합 일정</h2>
        <span class="muted">항목을 누르면 접종·검진일과 병원을 기록하거나 수정할 수 있습니다</span>
      </div>
      <div class="chip-bar" id="schedFilterBar" style="margin-bottom:0;">
        <button type="button" class="chip-btn ${filter === 'action' ? 'is-active' : ''}" data-filter="action">지금 할 일·예정</button>
        <button type="button" class="chip-btn ${filter === 'all' ? 'is-active' : ''}" data-filter="all">전체 타임라인 (완료 포함)</button>
        <button type="button" class="chip-btn ${filter === 'checkup' ? 'is-active' : ''}" data-filter="checkup">영유아·구강검진만 (12회)</button>
        <button type="button" class="chip-btn ${filter === 'vacc' ? 'is-active' : ''}" data-filter="vacc">국가예방접종만 (NIP)</button>
      </div>
    </div>
  `];

  kids.forEach((c) => {
    const checkups = buildChildCheckups(c, state.data, todayIso);
    const vaccs = buildChildVaccinations(c, state.data, todayIso);
    const flu = buildFluSeasonStatus(c, state.data, todayIso);
    const opts = c.vaccOptions || {};

    // 미완료된 혼합백신 원클릭 묶음 찾기
    const pendingBundles = Object.entries(COMBO_BUNDLES).filter(([, b]) => {
      const matched = vaccs.filter((v) => b.items.some(([code, dose]) => v.code === code && v.dose === dose));
      return matched.length === b.items.length && matched.some((v) => v.stateCode === 'open' || v.stateCode === 'overdue');
    });

    let merged = [];
    if (filter === 'checkup') merged = checkups;
    else if (filter === 'vacc') merged = vaccs;
    else if (filter === 'action') {
      merged = [
        ...checkups.filter((x) => x.stateCode === 'open' || x.stateCode === 'upcoming'),
        ...vaccs.filter((x) => x.stateCode === 'open' || x.stateCode === 'overdue' || x.stateCode === 'upcoming'),
      ];
    } else {
      merged = [...checkups, ...vaccs];
    }

    merged.sort((a, b) => {
      const rank = (x) => (x.urgent ? 0 : x.stateCode === 'open' ? 1 : x.stateCode === 'overdue' ? 2 : x.stateCode === 'upcoming' ? 3 : 4);
      if (filter === 'action' && rank(a) !== rank(b)) return rank(a) - rank(b);
      return (a.periodStart || a.startDate).localeCompare(b.periodStart || b.startDate);
    });

    parts.push(`
      <div class="card">
        <div class="card-head">
          <h2>${esc(c.name)} <span class="muted">(${esc(c.birthDate)}생 · ${esc(formatAgeLabel(c.birthDate, todayIso))})</span></h2>
        </div>

        <details class="fold" style="margin-bottom:10px;">
          <summary>⚙️ ${esc(c.shortName)} 백신 종류 설정 (${opts.dtapCombo === 'hexa6' ? '6가 헥사심' : '5가 혼합'} · ${opts.rotaType === 'rv5' ? '로타텍 3회' : '로타릭스 2회'} · ${opts.jevType === 'ljev' ? '일본뇌염 생백신' : '일본뇌염 사백신'})</summary>
          <div class="row-3" style="margin-top:8px;">
            <label class="field">기초 혼합백신 (2·4·6개월)
              <select data-vacc-opt="${esc(c.id)}" data-opt-key="dtapCombo">
                <option value="hexa6" ${opts.dtapCombo === 'hexa6' ? 'selected' : ''}>6가 혼합 (헥사심: B형간염 포함)</option>
                <option value="penta5" ${opts.dtapCombo === 'penta5' ? 'selected' : ''}>5가 혼합 (펜탁심 등 + B형간염 별도)</option>
              </select>
            </label>
            <label class="field">로타바이러스 백신
              <select data-vacc-opt="${esc(c.id)}" data-opt-key="rotaType">
                <option value="rv1" ${opts.rotaType === 'rv1' ? 'selected' : ''}>로타릭스 (RV1 · 총 2회)</option>
                <option value="rv5" ${opts.rotaType === 'rv5' ? 'selected' : ''}>로타텍 (RV5 · 총 3회)</option>
              </select>
            </label>
            <label class="field">일본뇌염 백신
              <select data-vacc-opt="${esc(c.id)}" data-opt-key="jevType">
                <option value="ijev" ${opts.jevType === 'ijev' ? 'selected' : ''}>불활성화 사백신 (총 5회)</option>
                <option value="ljev" ${opts.jevType === 'ljev' ? 'selected' : ''}>약독화 생백신 (총 2회)</option>
              </select>
            </label>
          </div>
        </details>

        ${pendingBundles.length && filter !== 'checkup' ? `
          <div class="alert-banner info" style="margin-bottom:12px;">
            <div style="font-weight:700;margin-bottom:6px;">✨ 혼합·동시접종 원클릭 일괄 체크</div>
            <div class="btn-row">
              ${pendingBundles.map(([bKey, b]) => `
                <button type="button" class="btn btn-sm btn-primary" data-bundle-child="${esc(c.id)}" data-bundle-key="${esc(bKey)}">
                  ✓ ${esc(b.label)}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${flu && filter !== 'checkup' ? `
          <div style="margin-bottom:12px;padding:10px 12px;border-radius:10px;background:var(--surface-2);">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">❄️ ${esc(flu.label)} (${flu.totalDoses === 2 ? '생애 첫 절기 4주 간격 2회 대상' : '연 1회 대상'})</div>
            <div class="btn-row">
              ${flu.doses.map((fd) => `
                <button type="button" class="btn btn-sm ${fd.status === 'done' ? 'btn-good' : ''}" data-toggle-flu="${esc(fd.id)}">
                  ${fd.status === 'done' ? `✓ ${fd.dose}차 완료${fd.date ? ` (${fd.date})` : ''}` : `□ ${fd.dose}차 미접종 (눌러서 기록)`}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="sched-list">
          ${merged.map((it) => {
            const isChk = it.kind === 'checkup';
            const doneInfo = it.stateCode === 'done'
              ? `완료${it.date ? ` · ${it.date}` : ''}${it.clinic ? ` · ${it.clinic}` : ''}${it.result ? ` (${it.result})` : ''}${it.vaccineName ? ` [${it.vaccineName}]` : ''}`
              : '';
            return `
              <div class="sched-item is-${esc(it.stateCode)} ${it.urgent ? 'is-urgent' : ''}" ${isChk ? `data-edit-checkup="${esc(it.id)}"` : `data-edit-vacc="${esc(it.id)}"`}>
                <div class="sched-main">
                  <div class="sched-title">
                    <span>${isChk ? (it.type === 'dental' ? '🦷' : '🩺') : '💉'} ${esc(it.title)}</span>
                    <span class="muted">${esc(it.ageLabel)}</span>
                  </div>
                  <div class="sched-meta">
                    표준 기간: ${esc(it.periodStart || it.startDate)} ~ ${esc(it.periodEnd || it.endDate)}
                    ${doneInfo ? ` · <b>${esc(doneInfo)}</b>` : ''}
                  </div>
                  ${it.memo ? `<div class="sched-tip">메모: ${esc(it.memo)}</div>` : (it.tip && it.stateCode !== 'done' ? `<div class="sched-tip">${esc(it.tip)}</div>` : '')}
                </div>
                <div class="sched-right">${stateBadgeHtml(it)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `);
  });

  appEl.innerHTML = parts.join('');

  document.querySelectorAll('#schedFilterBar .chip-btn').forEach((btn) => {
    btn.onclick = () => {
      state.ui.scheduleFilter = btn.dataset.filter;
      saveUI();
      renderSchedule();
    };
  });

  appEl.querySelectorAll('[data-vacc-opt]').forEach((sel) => {
    sel.onchange = () => {
      const child = state.data.children.find((x) => x.id === sel.dataset.vaccOpt);
      if (!child) return;
      child.vaccOptions ||= {};
      child.vaccOptions[sel.dataset.optKey] = sel.value;
      touch();
      toast('백신 일정 기준을 변경했습니다.');
    };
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

function closeModal() {
  modalRoot.innerHTML = '';
}

function openBundleModal(childId, bundleKey) {
  const child = state.data.children.find((c) => c.id === childId);
  const bundle = COMBO_BUNDLES[bundleKey];
  if (!child || !bundle) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal">
        <h2>${esc(child.shortName)} · ${esc(bundle.label)}</h2>
        <p class="muted" style="margin:0 0 12px;">아래 항목들이 한 번에 접종 완료로 기록됩니다.</p>
        <label class="field">접종일 (모르면 비워두셔도 완료 처리됩니다)
          <input type="date" id="bdDate" value="${today()}">
        </label>
        <label class="field">접종 의료기관 (선택)
          <input type="text" id="bdClinic" placeholder="예: 소아청소년과의원">
        </label>
        <label class="field">사용 백신명
          <input type="text" id="bdName" value="${esc(bundle.vaccineName)}">
        </label>
        <div class="btn-row" style="justify-content:flex-end;margin-top:14px;">
          <button type="button" class="btn" id="bdCancel">취소</button>
          <button type="button" class="btn btn-primary" id="bdSave">일괄 완료 저장</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('bdCancel').onclick = closeModal;
  document.getElementById('modalBg').onclick = (e) => { if (e.target.id === 'modalBg') closeModal(); };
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
    toast(`${bundle.items.length}개 접종 항목을 완료 처리했습니다.`);
  };
}

function openVaccModal(fullId) {
  const [childId, code, doseStr] = fullId.split('__');
  const dose = Number(doseStr);
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const list = buildChildVaccinations(child, state.data, today());
  const item = list.find((x) => x.id === fullId);
  if (!item) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal">
        <h2>💉 ${esc(child.shortName)} · ${esc(item.title)}</h2>
        <p class="muted" style="margin:0 0 12px;">권장 시기: ${esc(item.ageLabel)} (${esc(item.startDate)} ~ ${esc(item.endDate)})</p>
        <label class="field">접종 상태
          <select id="vmStatus">
            <option value="done" ${item.stateCode === 'done' ? 'selected' : ''}>접종 완료</option>
            <option value="pending" ${item.stateCode !== 'done' ? 'selected' : ''}>미접종 (예정)</option>
          </select>
        </label>
        <label class="field">접종일
          <input type="date" id="vmDate" value="${esc(item.date || today())}">
        </label>
        <label class="field">백신 제품/종류 (선택)
          <input type="text" id="vmName" value="${esc(item.vaccineName)}" placeholder="예: 헥사심, 프리베나15, 로타릭스 등">
        </label>
        <label class="field">접종 기관 (선택)
          <input type="text" id="vmClinic" value="${esc(item.clinic)}" placeholder="병원 이름">
        </label>
        <label class="field">메모
          <input type="text" id="vmMemo" value="${esc(item.memo)}" placeholder="특이사항이나 이상반응 메모">
        </label>
        <div class="btn-row" style="justify-content:space-between;margin-top:14px;">
          <button type="button" class="btn" id="vmCancel">닫기</button>
          <button type="button" class="btn btn-primary" id="vmSave">저장</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('vmCancel').onclick = closeModal;
  document.getElementById('modalBg').onclick = (e) => { if (e.target.id === 'modalBg') closeModal(); };
  document.getElementById('vmSave').onclick = () => {
    const st = document.getElementById('vmStatus').value;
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
    toast('예방접종 내역을 저장했습니다.');
  };
}

function openCheckupModal(fullId) {
  const [childId, code] = fullId.split('__');
  const child = state.data.children.find((c) => c.id === childId);
  if (!child) return;
  const list = buildChildCheckups(child, state.data, today());
  const item = list.find((x) => x.id === fullId);
  if (!item) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal">
        <h2>${item.type === 'dental' ? '🦷' : '🩺'} ${esc(child.shortName)} · ${esc(item.title)}</h2>
        <p class="muted" style="margin:0 0 12px;">공식 검진 기간: ${esc(item.periodStart)} ~ ${esc(item.periodEnd)}</p>
        <label class="field">검진 상태
          <select id="cmStatus">
            <option value="done" ${item.stateCode === 'done' ? 'selected' : ''}>수검 완료</option>
            <option value="pending" ${item.stateCode === 'open' || item.stateCode === 'upcoming' ? 'selected' : ''}>검진 예정/대상</option>
            <option value="expired" ${item.stateCode === 'expired' ? 'selected' : ''}>기간경과</option>
          </select>
        </label>
        <div class="row-2">
          <label class="field">검진일
            <input type="date" id="cmDate" value="${esc(item.date || today())}">
          </label>
          <label class="field">종합 판정
            <input type="text" id="cmResult" value="${esc(item.result || '양호')}" placeholder="예: 양호, 주의">
          </label>
        </div>
        <label class="field">검진 기관명
          <input type="text" id="cmClinic" value="${esc(item.clinic)}" placeholder="소아청소년과 / 치과 이름">
        </label>
        ${item.type === 'general' ? `
          <div style="padding:10px;border-radius:10px;background:var(--surface-2);margin-bottom:10px;">
            <div style="font-size:12.5px;font-weight:600;margin-bottom:6px;">📏 신체계측치 동시 등록 (입력 시 성장 기록 탭에 자동 추가)</div>
            <div class="row-3">
              <label class="field" style="margin:0;">키 (cm)
                <input type="number" step="0.1" id="cmH" placeholder="예: 75.2">
              </label>
              <label class="field" style="margin:0;">몸무게 (kg)
                <input type="number" step="0.1" id="cmW" placeholder="예: 9.4">
              </label>
              <label class="field" style="margin:0;">머리둘레 (cm)
                <input type="number" step="0.1" id="cmHC" placeholder="예: 45.0">
              </label>
            </div>
          </div>
        ` : ''}
        <label class="field">소견 및 메모
          <input type="text" id="cmMemo" value="${esc(item.memo)}" placeholder="의사 선생님 코멘트 등">
        </label>
        <div class="btn-row" style="justify-content:space-between;margin-top:14px;">
          <button type="button" class="btn" id="cmCancel">닫기</button>
          <button type="button" class="btn btn-primary" id="cmSave">저장</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('cmCancel').onclick = closeModal;
  document.getElementById('modalBg').onclick = (e) => { if (e.target.id === 'modalBg') closeModal(); };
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
    toast('영유아검진 기록을 저장했습니다.');
  };
}

function openFluModal(fluId) {
  const existing = (state.data.fluLogs || []).find((x) => !x.deleted && x.id === fluId);
  const [childId, seasonTag, doseStr] = fluId.split('__');
  const season = seasonTag.replace('FLU_', '');
  const dose = Number(doseStr);
  const child = state.data.children.find((c) => c.id === childId);

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal">
        <h2>❄️ ${esc(child?.shortName)} · ${esc(season)} 절기 독감 ${dose}차</h2>
        <label class="field">상태
          <select id="flStatus">
            <option value="done" ${existing?.status === 'done' ? 'selected' : ''}>접종 완료</option>
            <option value="pending" ${existing?.status !== 'done' ? 'selected' : ''}>미접종</option>
          </select>
        </label>
        <label class="field">접종일
          <input type="date" id="flDate" value="${esc(existing?.date || today())}">
        </label>
        <label class="field">접종 병원 (선택)
          <input type="text" id="flClinic" value="${esc(existing?.clinic || '')}">
        </label>
        <div class="btn-row" style="justify-content:space-between;margin-top:14px;">
          <button type="button" class="btn" id="flCancel">닫기</button>
          <button type="button" class="btn btn-primary" id="flSave">저장</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('flCancel').onclick = closeModal;
  document.getElementById('modalBg').onclick = (e) => { if (e.target.id === 'modalBg') closeModal(); };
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
   3. 발열 & 해열제 교차복용 트래커 탭
   ========================================================================== */
const SYMPTOM_OPTIONS = ['기침', '콧물·코막힘', '오한', '목통증', '구토', '설사', '발진', '보챔·처짐'];

function renderFever() {
  const child = activeSingleChild();
  if (!child) return;
  const todayIso = today();
  const autoWeight = latestWeightKg(child.id);
  const currentWeight = weightOverrideDraft[child.id] ?? autoWeight ?? 10.0;
  const ageM = ageMonthsOn(child.birthDate, todayIso);

  const fSum = analyzeFeverSummary(child.id, state.data.feverLogs);
  const mSum = analyzeMedicationStatus(child.id, state.data.medLogs, currentWeight);
  const doses = ANTIPYRETICS.map((sp) => calcDrugDose(sp, currentWeight, child.birthDate, todayIso));

  const parents = state.data.settings.parents || [{ id: 'dad', name: '아빠' }, { id: 'mom', name: '엄마' }];

  const parts = [`
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="chip-bar" style="margin:0;">
          ${(state.data.children || []).map((c) => `
            <button type="button" class="chip-btn ${c.id === child.id ? 'is-active' : ''}" data-fever-child="${esc(c.id)}">
              ${esc(c.name)} (${esc(formatAgeLabel(c.birthDate, todayIso))})
            </button>
          `).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:6px;font-size:13px;">
          <span class="muted">기록자:</span>
          ${parents.map((p) => `
            <button type="button" class="btn btn-sm ${state.ui.parent === p.id ? 'btn-primary' : ''}" data-parent="${esc(p.id)}">${esc(p.name)}</button>
          `).join('')}
        </div>
      </div>
    </div>
  `];

  if (ageM < 3 && fSum.latest && fSum.latest.tempC >= 38.0) {
    parts.push(`
      <div class="alert-banner danger">
        🚨 생후 3개월 미만 영아의 38.0°C 이상 발열은 해열제 임의 투여 전 즉시 소아응급실 진료가 필요합니다!
      </div>
    `);
  }

  // 교차복용 & 재복용 타이머 카드
  parts.push(`
    <div class="card">
      <div class="card-head">
        <h2>⏱️ 실시간 해열제 복용 간격 & 24시간 안전 한도</h2>
        <span class="muted">${esc(child.shortName)} 기준</span>
      </div>
      ${mSum.last ? `
        <div style="font-size:14px;margin-bottom:8px;">
          마지막 복용: <b>${esc(mSum.last.productName)} ${mSum.last.doseMl}mL (${mSum.last.doseMg}mg)</b>
          · <span class="badge badge-info">${esc(mSum.elapsedLabel)}</span>
          <span class="muted">(${esc(mSum.last.at.replace('T', ' ').slice(5, 16))}${mSum.last.by ? ` · ${esc(mSum.last.by)}` : ''})</span>
        </div>
        ${mSum.forbiddenNotice ? `<div class="alert-banner danger" style="margin-bottom:10px;">⚠️ ${esc(mSum.forbiddenNotice)}</div>` : ''}
        <div class="timer-grid">
          <div class="timer-box" style="border-color:${mSum.crossReady ? 'var(--good)' : 'var(--warn)'}">
            <div class="t-head">🔄 타 계열 교차복용 (+2시간, 열 지속 시)</div>
            <div class="t-main" style="color:${mSum.crossReady ? 'var(--good)' : 'var(--warn)'}">${esc(mSum.crossRemainLabel)} (${esc(mSum.crossTimeLabel)}~)</div>
            <div class="t-sub">가능 약제: <b>${esc(mSum.crossGroupName)}</b></div>
          </div>
          <div class="timer-box" style="border-color:${mSum.sameReady ? 'var(--good)' : 'var(--line)'}">
            <div class="t-head">🔁 동일 계열 재복용 (+${mSum.spec.sameIntervalHours}시간)</div>
            <div class="t-main" style="color:${mSum.sameReady ? 'var(--good)' : 'var(--text-primary)'}">${esc(mSum.sameRemainLabel)} (${esc(mSum.sameTimeLabel)}~)</div>
            <div class="t-sub">${esc(mSum.spec.shortName)} 기준</div>
          </div>
        </div>
      ` : `<div class="muted">최근 복용 기록이 없습니다. 아래 해열제 카드에서 원클릭으로 투약 시각과 용량을 기록하세요.</div>`}

      <div class="row-2" style="margin-top:12px;">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;">
            <span>아세트아미노펜 24시간 누적 (${mSum.apap24Mg}mg)</span>
            <b>${mSum.apapPct}%</b>
          </div>
          <div class="gauge-bar"><i style="width:${Math.min(100, mSum.apapPct)}%;background:${mSum.apapPct >= 85 ? 'var(--bad)' : '#e34948'}"></i></div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;">
            <span>이부·덱시부프로펜(NSAID) 24시간 누적 (${mSum.nsaid24Mg}mg)</span>
            <b>${mSum.nsaidPct}%</b>
          </div>
          <div class="gauge-bar"><i style="width:${Math.min(100, mSum.nsaidPct)}%;background:${mSum.nsaidPct >= 85 ? 'var(--bad)' : '#2a78d6'}"></i></div>
        </div>
      </div>
    </div>
  `);

  // 체온 입력 + 해열제 용량 계산 카드
  parts.push(`
    <div class="grid-2">
      <div class="card">
        <h2>🌡️ 빠른 체온 기록</h2>
        <div class="row-2">
          <label class="field">측정 시각
            <input type="datetime-local" id="fvAt" value="${localDateTimeValue()}">
          </label>
          <label class="field">측정 부위
            <select id="fvSite">
              <option value="고막">귀(고막)</option>
              <option value="이마">이마(비접촉)</option>
              <option value="겨드랑이">겨드랑이</option>
            </select>
          </label>
        </div>
        <label class="field">체온 (°C)
          <div style="display:flex;gap:6px;align-items:center;margin-top:4px;">
            <button type="button" class="btn btn-sm" data-temp-step="-0.5">-0.5</button>
            <button type="button" class="btn btn-sm" data-temp-step="-0.1">-0.1</button>
            <input type="number" step="0.1" min="34" max="42.5" id="fvTemp" value="${esc(tempInputDraft)}" style="margin:0;text-align:center;font-size:20px;font-weight:700;">
            <button type="button" class="btn btn-sm" data-temp-step="0.1">+0.1</button>
            <button type="button" class="btn btn-sm" data-temp-step="0.5">+0.5</button>
          </div>
        </label>
        <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:6px;">동반 증상 (선택)</div>
        <div class="chip-bar" id="symptomBar">
          ${SYMPTOM_OPTIONS.map((s) => `
            <button type="button" class="chip-btn ${selectedSymptoms.has(s) ? 'is-active' : ''}" data-sym="${esc(s)}">${esc(s)}</button>
          `).join('')}
        </div>
        <label class="field">메모 (오한, 해열패치, 물수건 등)
          <input type="text" id="fvMemo" placeholder="선택 입력">
        </label>
        <button type="button" class="btn btn-primary" style="width:100%;" id="saveFeverBtn">체온 기록 저장</button>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>💊 체중 연동 해열제 1회 적정 용량</h2>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;background:var(--surface-2);padding:8px 11px;border-radius:10px;">
          <span style="font-size:13px;font-weight:600;">기준 체중(kg):</span>
          <input type="number" step="0.1" id="fvWeightInput" value="${esc(currentWeight)}" style="width:90px;margin:0;padding:6px 8px;font-weight:700;">
          <span class="muted">${autoWeight ? `최근 기록(${autoWeight}kg) 자동 연동됨` : '체중을 입력하세요'}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;">
          ${doses.map((d) => `
            <div class="drug-card ${esc(d.badgeClass)}" style="padding:11px 12px;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                <div>
                  <div style="font-weight:700;font-size:14px;">${esc(d.name)}</div>
                  <div class="muted">${esc(d.shortName)} · ${esc(d.note)}</div>
                </div>
                <div style="text-align:right;flex-shrink:0;">
                  ${d.ageAllowed
                    ? `<div class="dose-highlight" style="color:${esc(d.color)}">${d.recMl} mL</div>
                       <div class="muted">허용 ${d.minMl}~${d.maxMl}mL (일 최대 ${d.maxDailyMl}mL)</div>`
                    : `<span class="badge badge-bad">생후 ${d.minAgeMonths}개월 미만 주의</span>`}
                </div>
              </div>
              <div class="btn-row" style="justify-content:flex-end;margin-top:4px;">
                <button type="button" class="btn btn-sm" data-custom-med="${esc(d.key)}" data-rec-ml="${d.recMl || 3}">시각·용량 직접 입력</button>
                <button type="button" class="btn btn-sm btn-primary" data-quick-med="${esc(d.key)}" data-rec-ml="${d.recMl || 3}" ${!d.ageAllowed ? 'disabled' : ''}>
                  지금 ${d.recMl}mL 복용 기록
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `);

  // 체온 그래프 & 발열 간격 요약
  parts.push(`
    <div class="card">
      <div class="card-head">
        <h2>📈 최근 48시간 체온 추이 & 발열 간격 분석</h2>
        <span class="badge ${fSum.maxTemp48 >= 39 ? 'badge-bad' : fSum.maxTemp48 >= 38 ? 'badge-warn' : 'badge-good'}">
          ${fSum.maxTemp48 ? `48시간 최고 ${fSum.maxTemp48.toFixed(1)}°C` : '최근 48시간 발열 없음'}
        </span>
      </div>
      <div class="muted" style="margin-bottom:10px;">📊 발열 간격 분석: <b>${esc(fSum.intervalText)}</b></div>
      ${fSum.recent48.length
        ? `<div class="chart-box"><canvas id="feverChartCanvas"></canvas></div>`
        : `<div class="muted" style="padding:18px 0;text-align:center;">최근 48시간 이내 기록된 체온 데이터가 없습니다.</div>`}
    </div>
  `);

  // 체온 + 투약 통합 타임라인
  const timeline = [
    ...(state.data.feverLogs || []).filter((x) => !x.deleted && x.childId === child.id).map((x) => ({ kind: 'fever', ...x })),
    ...(state.data.medLogs || []).filter((x) => !x.deleted && x.childId === child.id).map((x) => ({ kind: 'med', ...x })),
  ].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 40);

  parts.push(`
    <div class="card">
      <h2>📋 ${esc(child.shortName)} 체온·투약 상세 타임라인 (${timeline.length}건)</h2>
      ${timeline.length === 0
        ? `<div class="muted">아직 기록된 체온·투약 내역이 없습니다.</div>`
        : `<div class="table-wrap">
            <table>
              <thead><tr><th>시각</th><th>구분</th><th>수치 / 투약 내용</th><th>기록자·메모</th><th></th></tr></thead>
              <tbody>
                ${timeline.map((row) => {
                  if (row.kind === 'fever') {
                    const cl = classifyTemp(row.tempC);
                    return `<tr>
                      <td>${esc(row.at.replace('T', ' ').slice(0, 16))}</td>
                      <td><span class="badge" style="background:${cl.color}22;color:${cl.color}">🌡️ ${cl.label}</span></td>
                      <td><b>${Number(row.tempC).toFixed(1)}°C</b> <span class="muted">(${esc(row.site || '고막')})</span></td>
                      <td>${esc([row.by, (row.symptoms || []).join(', '), row.memo].filter(Boolean).join(' · '))}</td>
                      <td><button type="button" class="btn btn-sm btn-quiet" data-del-fever="${esc(row.id)}">✕</button></td>
                    </tr>`;
                  }
                  return `<tr>
                    <td>${esc(row.at.replace('T', ' ').slice(0, 16))}</td>
                    <td><span class="badge badge-info">💊 해열제</span></td>
                    <td><b>${esc(row.productName)} ${row.doseMl}mL</b> <span class="muted">(${row.doseMg}mg)</span></td>
                    <td>${esc([row.by, row.memo].filter(Boolean).join(' · '))}</td>
                    <td><button type="button" class="btn btn-sm btn-quiet" data-del-med="${esc(row.id)}">✕</button></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    </div>
  `);

  appEl.innerHTML = parts.join('');
  bindFeverEvents(child, currentWeight, fSum);
}

function bindFeverEvents(child, currentWeight, fSum) {
  appEl.querySelectorAll('[data-fever-child]').forEach((btn) => {
    btn.onclick = () => {
      state.ui.child = btn.dataset.feverChild;
      saveUI();
      renderFever();
    };
  });
  appEl.querySelectorAll('[data-parent]').forEach((btn) => {
    btn.onclick = () => {
      state.ui.parent = btn.dataset.parent;
      saveUI();
      renderFever();
    };
  });

  const tempInput = document.getElementById('fvTemp');
  appEl.querySelectorAll('[data-temp-step]').forEach((btn) => {
    btn.onclick = () => {
      const cur = parseFloat(tempInput.value) || 37.5;
      const next = Math.min(42.5, Math.max(34.0, cur + parseFloat(btn.dataset.tempStep)));
      tempInput.value = next.toFixed(1);
      tempInputDraft = tempInput.value;
    };
  });
  if (tempInput) tempInput.oninput = () => { tempInputDraft = tempInput.value; };

  appEl.querySelectorAll('[data-sym]').forEach((btn) => {
    btn.onclick = () => {
      const s = btn.dataset.sym;
      if (selectedSymptoms.has(s)) selectedSymptoms.delete(s); else selectedSymptoms.add(s);
      btn.classList.toggle('is-active', selectedSymptoms.has(s));
    };
  });

  const wInput = document.getElementById('fvWeightInput');
  if (wInput) {
    wInput.onchange = () => {
      const v = parseFloat(wInput.value);
      if (v > 1 && v < 120) {
        weightOverrideDraft[child.id] = v;
        renderFever();
      }
    };
  }

  const saveFeverBtn = document.getElementById('saveFeverBtn');
  if (saveFeverBtn) {
    saveFeverBtn.onclick = () => {
      const tVal = parseFloat(document.getElementById('fvTemp').value);
      if (!tVal || tVal < 34 || tVal > 43) { toast('올바른 체온(34~43°C)을 입력하세요.'); return; }
      const parentObj = (state.data.settings.parents || []).find((p) => p.id === state.ui.parent);
      upsertRecord('feverLogs', {
        id: uid('fv'),
        childId: child.id,
        at: document.getElementById('fvAt').value || localDateTimeValue(),
        tempC: Number(tVal.toFixed(1)),
        site: document.getElementById('fvSite').value,
        symptoms: [...selectedSymptoms],
        memo: document.getElementById('fvMemo').value.trim(),
        by: parentObj?.name || '',
      });
      selectedSymptoms.clear();
      toast(`${child.shortName} 체온 ${tVal.toFixed(1)}°C 기록됨`);
    };
  }

  appEl.querySelectorAll('[data-quick-med]').forEach((btn) => {
    btn.onclick = () => {
      const spec = ANTIPYRETICS.find((a) => a.key === btn.dataset.quickMed);
      if (!spec) return;
      const ml = parseFloat(btn.dataset.recMl);
      const parentObj = (state.data.settings.parents || []).find((p) => p.id === state.ui.parent);
      upsertRecord('medLogs', {
        id: uid('md'),
        childId: child.id,
        at: localDateTimeValue(),
        drugKey: spec.key,
        group: spec.group,
        productName: spec.shortName.split(' ')[0],
        concMgPerMl: spec.concMgPerMl,
        doseMl: ml,
        doseMg: Math.round(ml * spec.concMgPerMl),
        weightKgUsed: currentWeight,
        by: parentObj?.name || '',
        memo: '',
      });
      toast(`${spec.shortName.split(' ')[0]} ${ml}mL 복용 기록됨`);
    };
  });

  appEl.querySelectorAll('[data-custom-med]').forEach((btn) => {
    btn.onclick = () => openCustomMedModal(child, btn.dataset.customMed, parseFloat(btn.dataset.recMl), currentWeight);
  });

  appEl.querySelectorAll('[data-del-fever]').forEach((btn) => {
    btn.onclick = () => { softDeleteRecord('feverLogs', btn.dataset.delFever); toast('체온 기록을 삭제했습니다.'); };
  });
  appEl.querySelectorAll('[data-del-med]').forEach((btn) => {
    btn.onclick = () => { softDeleteRecord('medLogs', btn.dataset.delMed); toast('투약 기록을 삭제했습니다.'); };
  });

  // 체온 차트 그리기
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
            label: '체온 (°C)',
            data: temps,
            borderColor: '#e34948',
            backgroundColor: 'rgba(227, 73, 72, 0.14)',
            pointRadius: 5,
            pointBackgroundColor: temps.map((t) => classifyTemp(t).color),
            tension: 0.25,
            fill: true,
          },
          {
            label: '발열 기준 (38.0°C)',
            data: labels.map(() => 38.0),
            borderColor: '#d97706',
            borderDash: [5, 5],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false,
          },
          {
            label: '고열 기준 (39.0°C)',
            data: labels.map(() => 39.0),
            borderColor: '#dc2626',
            borderDash: [3, 3],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { suggestedMin: 36.2, suggestedMax: 40.2 },
        },
      },
    });
  }
}

function openCustomMedModal(child, drugKey, defaultMl, currentWeight) {
  const spec = ANTIPYRETICS.find((a) => a.key === drugKey) || ANTIPYRETICS[0];
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modalBg">
      <div class="modal">
        <h2>💊 ${esc(child.shortName)} · 해열제 복용 기록</h2>
        <p class="muted" style="margin:0 0 12px;">${esc(spec.name)} (${spec.concMgPerMl}mg/mL)</p>
        <label class="field">복용 시각
          <input type="datetime-local" id="cmAt" value="${localDateTimeValue()}">
        </label>
        <label class="field">제품명
          <input type="text" id="cmProd" value="${esc(spec.shortName.split(' ')[0])}">
        </label>
        <label class="field">복용량 (mL)
          <input type="number" step="0.1" id="cmMl" value="${defaultMl}">
        </label>
        <label class="field">메모 (선택, 예: 토해서 절반 다시 먹임 등)
          <input type="text" id="cmNote" placeholder="메모">
        </label>
        <div class="btn-row" style="justify-content:space-between;margin-top:14px;">
          <button type="button" class="btn" id="cmCancel">취소</button>
          <button type="button" class="btn btn-primary" id="cmSave">기록 저장</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('cmCancel').onclick = closeModal;
  document.getElementById('modalBg').onclick = (e) => { if (e.target.id === 'modalBg') closeModal(); };
  document.getElementById('cmSave').onclick = () => {
    const ml = parseFloat(document.getElementById('cmMl').value) || defaultMl;
    const parentObj = (state.data.settings.parents || []).find((p) => p.id === state.ui.parent);
    upsertRecord('medLogs', {
      id: uid('md'),
      childId: child.id,
      at: document.getElementById('cmAt').value || localDateTimeValue(),
      drugKey: spec.key,
      group: spec.group,
      productName: document.getElementById('cmProd').value.trim() || spec.shortName.split(' ')[0],
      concMgPerMl: spec.concMgPerMl,
      doseMl: ml,
      doseMg: Math.round(ml * spec.concMgPerMl),
      weightKgUsed: currentWeight,
      by: parentObj?.name || '',
      memo: document.getElementById('cmNote').value.trim(),
    });
    closeModal();
    toast('해열제 복용 기록을 저장했습니다.');
  };
}

/* ==========================================================================
   4. 성장 기록 (2017 소아청소년 성장도표 백분위수 곡선) 탭
   ========================================================================== */
const METRIC_META = {
  height: { label: '신장 (키)', unit: 'cm', field: 'heightCm' },
  weight: { label: '체중 (몸무게)', unit: 'kg', field: 'weightKg' },
  head:   { label: '머리둘레', unit: 'cm', field: 'headCm' },
  bmi:    { label: '체질량지수 (BMI)', unit: 'kg/m²', field: 'bmiCalcVal' },
};

function renderGrowth() {
  const child = activeSingleChild();
  if (!child) return;
  const todayIso = today();
  const metric = state.ui.growthMetric || 'height';
  const meta = METRIC_META[metric] || METRIC_META.height;
  const rows = enrichGrowthRows(child, state.data.growth);
  const last = rows[rows.length - 1] || null;

  const parts = [`
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="chip-bar" style="margin:0;">
          ${(state.data.children || []).map((c) => `
            <button type="button" class="chip-btn ${c.id === child.id ? 'is-active' : ''}" data-gr-child="${esc(c.id)}">
              ${esc(c.name)} (${esc(formatAgeLabel(c.birthDate, todayIso))})
            </button>
          `).join('')}
        </div>
        <div class="chip-bar" style="margin:0;">
          ${Object.entries(METRIC_META).map(([k, m]) => `
            <button type="button" class="chip-btn ${metric === k ? 'is-active' : ''}" data-gr-metric="${k}">${esc(m.label)}</button>
          `).join('')}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>📈 ${esc(child.shortName)} ${esc(meta.label)} 성장곡선 (2017 소아청소년 성장도표)</h2>
        <span class="muted">36개월 미만 WHO 표준 · 36개월 이상 한국 표준 (5·25·50·75·95 백분위선)</span>
      </div>
      ${last ? `
        <div class="kpi-grid">
          <div class="kpi">
            <div class="k-label">최근 키 (${last.date})</div>
            <div class="k-val">${last.heightCm ?? '-'} cm</div>
            <div class="k-sub">${last.pct.height ? `${last.pct.height}백분위` : '-'}${last.heightVelocity ? ` · 연 +${last.heightVelocity}cm/yr` : ''}</div>
          </div>
          <div class="kpi">
            <div class="k-label">최근 몸무게</div>
            <div class="k-val">${last.weightKg ?? '-'} kg</div>
            <div class="k-sub">${last.pct.weight ? `${last.pct.weight}백분위 (해열제 자동 연동)` : '-'}</div>
          </div>
          <div class="kpi">
            <div class="k-label">최근 머리둘레</div>
            <div class="k-val">${last.headCm ?? '-'} cm</div>
            <div class="k-sub">${last.pct.head ? `${last.pct.head}백분위` : '-'}</div>
          </div>
          <div class="kpi">
            <div class="k-label">체질량지수 (BMI)</div>
            <div class="k-val">${last.bmiCalcVal ?? '-'}</div>
            <div class="k-sub">${last.pct.bmi ? `${last.pct.bmi}백분위` : '만 2세 이후 산출'}</div>
          </div>
        </div>
      ` : ''}
      <div class="chart-box tall"><canvas id="growthChartCanvas"></canvas></div>
    </div>

    <div class="card">
      <h2>➕ 새 키·몸무게 기록 추가</h2>
      <div class="row-2">
        <label class="field">측정일
          <input type="date" id="grDate" value="${todayIso}">
        </label>
        <label class="field">측정처 / 구분
          <input type="text" id="grSource" placeholder="예: 가정 측정, 소아과 진료">
        </label>
      </div>
      <div class="row-3">
        <label class="field">키 (cm)
          <input type="number" step="0.1" id="grH" placeholder="예: 108.2">
        </label>
        <label class="field">몸무게 (kg)
          <input type="number" step="0.1" id="grW" placeholder="예: 17.0">
        </label>
        <label class="field">머리둘레 (cm, 선택)
          <input type="number" step="0.1" id="grHC" placeholder="예: 51.2">
        </label>
      </div>
      <div class="btn-row" style="justify-content:flex-end;">
        <button type="button" class="btn btn-primary" id="saveGrowthBtn">성장 기록 저장</button>
      </div>
    </div>

    <div class="card">
      <h2>📋 ${esc(child.shortName)} 신체계측 전체 기록 (${rows.length}건)</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>측정일</th><th>월령</th><th class="num">키 (백분위)</th><th class="num">연간 성장률</th>
              <th class="num">몸무게 (백분위)</th><th class="num">머리둘레</th><th class="num">BMI</th><th>출처·메모</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${[...rows].reverse().map((r) => `
              <tr>
                <td>${esc(r.date)}</td>
                <td>${r.months}개월</td>
                <td class="num">${r.heightCm ? `<b>${r.heightCm}cm</b> (${r.pct.height ?? '-'}p)` : '-'}</td>
                <td class="num">${r.heightVelocity ? `+${r.heightVelocity} cm/yr` : '-'}</td>
                <td class="num">${r.weightKg ? `<b>${r.weightKg}kg</b> (${r.pct.weight ?? '-'}p)` : '-'}</td>
                <td class="num">${r.headCm ? `${r.headCm}cm (${r.pct.head ?? '-'}p)` : '-'}</td>
                <td class="num">${r.bmiCalcVal ? `${r.bmiCalcVal} (${r.pct.bmi ?? '-'}p)` : '-'}</td>
                <td>${esc([r.source, r.memo].filter(Boolean).join(' · '))}</td>
                <td><button type="button" class="btn btn-sm btn-quiet" data-del-gr="${esc(r.id)}">✕</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `];

  appEl.innerHTML = parts.join('');

  appEl.querySelectorAll('[data-gr-child]').forEach((btn) => {
    btn.onclick = () => { state.ui.child = btn.dataset.grChild; saveUI(); renderGrowth(); };
  });
  appEl.querySelectorAll('[data-gr-metric]').forEach((btn) => {
    btn.onclick = () => { state.ui.growthMetric = btn.dataset.grMetric; saveUI(); renderGrowth(); };
  });
  appEl.querySelectorAll('[data-del-gr]').forEach((btn) => {
    btn.onclick = () => { softDeleteRecord('growth', btn.dataset.delGr); toast('성장 기록을 삭제했습니다.'); };
  });

  document.getElementById('saveGrowthBtn').onclick = () => {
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
    toast('성장 기록이 저장되었으며 해열제 기준 체중도 자동 갱신되었습니다.');
  };

  // 성장곡선 차트 렌더링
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
          {
            label: `${child.shortName} 실측치`,
            data: childPts,
            borderColor: child.color || '#1d4ed8',
            backgroundColor: child.color || '#1d4ed8',
            borderWidth: 3,
            pointRadius: 5.5,
            tension: 0.2,
          },
          { label: '95백분위', data: ref.p95, borderColor: 'rgba(148,163,184,0.45)', borderWidth: 1.2, borderDash: [4, 4], pointRadius: 0 },
          { label: '75백분위', data: ref.p75, borderColor: 'rgba(148,163,184,0.6)', borderWidth: 1.2, pointRadius: 0 },
          { label: '50백분위(표준 중앙값)', data: ref.p50, borderColor: 'rgba(16,185,129,0.75)', borderWidth: 2, borderDash: [6, 3], pointRadius: 0 },
          { label: '25백분위', data: ref.p25, borderColor: 'rgba(148,163,184,0.6)', borderWidth: 1.2, pointRadius: 0 },
          { label: '5백분위', data: ref.p5, borderColor: 'rgba(148,163,184,0.45)', borderWidth: 1.2, borderDash: [4, 4], pointRadius: 0 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        parsing: false,
        scales: {
          x: { type: 'linear', title: { display: true, text: '월령 (개월)' }, min: metric === 'bmi' ? 24 : 0, max: metric === 'head' ? Math.min(72, maxM) : maxM },
          y: { title: { display: true, text: `${meta.label} (${meta.unit})` } },
        },
      },
    });
  }
}

/* ==========================================================================
   5. 실시간 소아응급실 · 달빛어린이병원 · 영업 중 약국 탭
   ========================================================================== */
function renderBedPill(label, avail, total) {
  if (avail === null || avail === undefined || Number.isNaN(avail)) return '';
  const isOk = avail > 0;
  const txt = avail < 0 ? `포화(대기 ${Math.abs(avail)})` : `${avail}${total ? ` / ${total}` : ''}석`;
  return `<span class="bed-pill ${isOk ? 'ok' : 'zero'}">${esc(label)}: ${esc(txt)}</span>`;
}

function navButtonsHtml(item) {
  const links = buildNavLinks(item);
  return `
    <div class="btn-row" style="margin-top:8px;">
      ${links.tel ? `<a class="btn btn-sm btn-primary" href="${esc(links.tel)}">📞 전화 (${esc(item.tel)})</a>` : ''}
      ${links.tmap ? `<a class="btn btn-sm" href="${esc(links.tmap)}">🧭 티맵</a>` : ''}
      <a class="btn btn-sm" href="${esc(links.naver)}" target="_blank" rel="noopener">🗺️ 네이버지도</a>
      <a class="btn btn-sm" href="${esc(links.kakao)}" target="_blank" rel="noopener">📍 카카오맵</a>
    </div>
  `;
}

function renderEmergency() {
  if (!emState.data && !emState.loading && !emState.error) {
    fetchEmergencyInfo({ useGps: true }).then(() => {
      if (state.ui.view === 'emergency') renderEmergency();
    });
  }

  const sub = state.ui.emTab || 'er';
  const d = emState.data;
  const erCount = d?.erList?.length ?? 0;
  const mlCount = d?.moonlightList?.length ?? 0;
  const phCount = d?.pharmacyList?.length ?? 0;

  const parts = [];
  const keyBanner = nmcKeyExpiryBannerHtml(today());
  if (keyBanner) parts.push(keyBanner);

  parts.push(`
    <div class="card">
      <div class="card-head">
        <div>
          <h2>🚑 내 위치 기반 실시간 소아응급 · 달빛병원 · 약국</h2>
          <div class="muted">
            기준 위치: <b>${esc(emState.coords?.label || state.data.settings.defaultAreaLabel)}</b>
            ${emState.lastFetchedAt ? ` · 마지막 조회 ${esc(emState.lastFetchedAt)}` : ''}
          </div>
          ${emState.coords?.gpsNotice ? `<div style="font-size:12px;color:var(--warn);margin-top:2px;">ℹ️ ${esc(emState.coords.gpsNotice)}</div>` : ''}
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-primary" id="emRefreshGpsBtn" ${emState.loading ? 'disabled' : ''}>📍 내 GPS로 새로고침</button>
          <button type="button" class="btn btn-sm" id="emRefreshHomeBtn" ${emState.loading ? 'disabled' : ''}>🏠 기본 위치 조회</button>
        </div>
      </div>

      <div class="chip-bar" style="margin-bottom:0;">
        <button type="button" class="chip-btn ${sub === 'er' ? 'is-active' : ''}" data-em-tab="er">🚑 실시간 응급실 ${d ? `(${erCount})` : ''}</button>
        <button type="button" class="chip-btn ${sub === 'moonlight' ? 'is-active' : ''}" data-em-tab="moonlight">🌙 달빛어린이병원 ${d ? `(${mlCount})` : ''}</button>
        <button type="button" class="chip-btn ${sub === 'pharmacy' ? 'is-active' : ''}" data-em-tab="pharmacy">💊 지금 문 연 약국 ${d ? `(${phCount})` : ''}</button>
      </div>
    </div>
  `);

  if (emState.loading) {
    parts.push(`<div class="card" style="text-align:center;padding:32px 16px;">⏳ 국립중앙의료원 실시간 응급의료정보망(E-Gen) 데이터를 조회하는 중입니다…</div>`);
  } else if (emState.error === 'SETUP_NEEDED') {
    parts.push(`
      <div class="card">
        <h2>🔧 실시간 응급실 중계 주소(Cloudflare Worker) 연결이 필요합니다</h2>
        <p class="muted">공공데이터포털은 웹 브라우저 직접 호출을 차단하므로 무료 Cloudflare Worker 주소 1개를 설정 탭에 입력해 주세요. 한 번 입력하면 구글 드라이브에 저장되어 아내분 폰에도 자동 적용됩니다.</p>
        <button type="button" class="btn btn-primary" id="emGoSetupBtn">설정 탭에서 중계 주소 입력하기</button>
      </div>
    `);
  } else if (emState.error) {
    parts.push(`<div class="alert-banner danger">조회 오류: ${esc(emState.error)}</div>`);
  } else if (d) {
    if (sub === 'er') {
      parts.push(`
        <div class="alert-banner warn">
          💡 병상 여유가 표시되어도 응급실 사정이 시시각각 변할 수 있으니, 빨간색 <b>응급실 실시간 공지</b>를 먼저 확인하시고 출발 전 전화로 소아 수용 여부를 확인하세요.
        </div>
        ${d.erList.map((h) => `
          <div class="hosp-card">
            <div class="hosp-head">
              <div>
                <div class="hosp-name">${esc(h.name)} <span class="muted">${esc(h.divName)}</span></div>
                <div class="muted">${esc(h.addr)} ${h.updatedLabel ? `· <b>${esc(h.updatedLabel)}</b>` : ''}</div>
              </div>
              <div class="hosp-dist">${h.distanceKm} km</div>
            </div>
            <div class="bed-row">
              ${h.pedBeds !== null
                ? renderBedPill('소아응급 병상', h.pedBeds, h.pedBedsTotal)
                : '<span class="bed-pill">소아전용 별도표기 없음 (일반응급 확인)</span>'}
              ${renderBedPill('일반응급 병상', h.genBeds, h.genBedsTotal)}
              ${h.nicBeds !== null ? renderBedPill('신생아중환자실', h.nicBeds, null) : ''}
            </div>
            ${h.pedAlerts?.length ? `
              <div class="er-msg-box">
                <b>⚠️ 응급실·소아 실시간 공지 (${h.pedAlerts.length}건)</b>
                ${h.pedAlerts.map((m) => `<div>• ${esc(m)}</div>`).join('')}
              </div>
            ` : ''}
            ${h.otherAlerts?.length ? `
              <details class="fold">
                <summary>기타 진료과 공지 ${h.otherAlerts.length}건 보기</summary>
                <div class="muted" style="padding:4px 0;">${h.otherAlerts.map((m) => `<div>• ${esc(m)}</div>`).join('')}</div>
              </details>
            ` : ''}
            ${navButtonsHtml(h)}
          </div>
        `).join('')}
      `);
    } else if (sub === 'moonlight') {
      parts.push(`
        <div class="alert-banner info">
          🌙 <b>달빛어린이병원</b>은 평일 야간·주말·공휴일에 경증 소아 환자가 외래 진료를 받을 수 있는 지정 병원입니다. 대기 환자 급증 시 조기 마감될 수 있으니 출발 전 <b>전화 버튼</b>으로 접수 마감 여부를 꼭 확인하세요.
        </div>
        ${d.moonlightList.map((m) => {
          const bClass = m.openState === 'open' ? 'badge-good' : m.openState === 'closing' ? 'badge-warn' : 'badge-muted';
          return `
            <div class="hosp-card">
              <div class="hosp-head">
                <div>
                  <div class="hosp-name" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    ${esc(m.name)}
                    <span class="badge ${bClass}">${esc(m.statusLabel)}</span>
                  </div>
                  <div class="muted">${esc(m.addr)}</div>
                  <div class="muted" style="margin-top:3px;">🕒 ${esc(m.scheduleSummary || m.todayHours)}</div>
                </div>
                <div class="hosp-dist">${m.distanceKm} km</div>
              </div>
              ${navButtonsHtml(m)}
            </div>
          `;
        }).join('')}
      `);
    } else {
      parts.push(`
        <div class="alert-banner info">
          💊 국립중앙의료원 기준 <b>현재 요일·현재 시각에 영업 중인 주변 약국</b>을 가까운 순으로 보여줍니다.
        </div>
        ${d.pharmacyList.length === 0
          ? `<div class="card muted">현재 시각 기준 반경 내 영업 중인 약국 정보가 없습니다.</div>`
          : d.pharmacyList.map((p) => `
            <div class="hosp-card">
              <div class="hosp-head">
                <div>
                  <div class="hosp-name" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    ${esc(p.name)}
                    <span class="badge badge-good">영업 중 (${esc(p.endTimeLabel)} 마감)</span>
                  </div>
                  <div class="muted">${esc(p.addr)} · 오늘 운영 ${esc(p.todayHours)}</div>
                </div>
                <div class="hosp-dist">${p.distanceKm} km</div>
              </div>
              ${navButtonsHtml(p)}
            </div>
          `).join('')}
      `);
    }
  }

  appEl.innerHTML = parts.join('');

  appEl.querySelectorAll('[data-em-tab]').forEach((btn) => {
    btn.onclick = () => { state.ui.emTab = btn.dataset.emTab; saveUI(); renderEmergency(); };
  });
  const gpsBtn = document.getElementById('emRefreshGpsBtn');
  if (gpsBtn) {
    gpsBtn.onclick = async () => {
      renderEmergency();
      const promise = fetchEmergencyInfo({ useGps: true });
      renderEmergency();
      await promise;
      if (state.ui.view === 'emergency') renderEmergency();
    };
  }
  const homeBtn = document.getElementById('emRefreshHomeBtn');
  if (homeBtn) {
    homeBtn.onclick = async () => {
      emState.coords = null;
      const promise = fetchEmergencyInfo({ useGps: false });
      renderEmergency();
      await promise;
      if (state.ui.view === 'emergency') renderEmergency();
    };
  }
  const setupBtn = document.getElementById('emGoSetupBtn');
  if (setupBtn) setupBtn.onclick = () => switchView('settings');
}

/* ==========================================================================
   6. 설정 · 부부 공유 메모 탭
   ========================================================================== */
function renderSettings() {
  const s = state.data.settings;
  const memos = (state.data.memos || []).filter((m) => !m.deleted);

  appEl.innerHTML = `
    <div class="card">
      <h2>📝 부부 공유 진료·육아 메모장</h2>
      <p class="muted" style="margin:0 0 10px;">소아과 선생님 안내사항, 항생제 복용 기간, 알레르기·특이사항 등을 적어두면 부부 폰에 자동 공유됩니다.</p>
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <input type="text" id="memoInput" placeholder="공유할 메모 입력..." style="margin:0;">
        <button type="button" class="btn btn-primary" id="addMemoBtn" style="flex-shrink:0;">추가</button>
      </div>
      ${memos.length === 0
        ? `<div class="muted">등록된 메모가 없습니다.</div>`
        : `<div class="sched-list">
            ${memos.map((m) => `
              <div class="sched-item" style="cursor:default;">
                <div class="sched-main">
                  <div style="font-size:14px;">${esc(m.text)}</div>
                  <div class="muted">${esc((m.at || '').replace('T', ' ').slice(0, 16))}</div>
                </div>
                <button type="button" class="btn btn-sm btn-quiet" data-del-memo="${esc(m.id)}">✕</button>
              </div>
            `).join('')}
          </div>`}
    </div>

    <div class="card">
      <div class="card-head">
        <h2>☁️ 구글 드라이브 자동 동기화</h2>
        <span class="badge ${gd.drive.fileId ? 'badge-good' : 'badge-muted'}">${esc(gd.drive.status)}</span>
      </div>
      <p class="muted" style="margin:0 0 12px;">
        가계부 앱과 동일한 방식으로 내 구글 드라이브의 <b>${esc(gd.drive.fileName || gd.DEFAULT_FILENAME)}</b> 파일 하나만 읽고 씁니다.
      </p>
      <div class="btn-row" style="margin-bottom:10px;">
        <button type="button" class="btn btn-primary" id="gdPickBtn">구글 로그인 & 기존 파일 고르기</button>
        <button type="button" class="btn" id="gdCreateFolderBtn">폴더 골라서 새 파일 올리기</button>
        <button type="button" class="btn" id="gdCreateRootBtn">내 드라이브 맨 위에 새 파일 올리기</button>
      </div>
      ${gd.drive.fileId ? `
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="gdPullNowBtn">지금 드라이브에서 받아오기</button>
          <button type="button" class="btn btn-sm" id="gdPushNowBtn">지금 드라이브에 저장하기</button>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;margin-left:6px;">
            <input type="checkbox" id="autoSyncToggle" ${state.ui.autoSync !== false ? 'checked' : ''}> 입력 3초 뒤 자동 저장
          </label>
        </div>
      ` : ''}
    </div>

    <div class="card">
      <h2>🚑 실시간 응급실·달빛병원·약국 연동 설정</h2>
      <p class="muted" style="margin:0 0 10px;">아래 값들은 공개 코드가 아닌 개인 구글 드라이브 JSON 파일에만 저장되어 부부 기기 간에 자동 공유됩니다.</p>
      <label class="field">Cloudflare Worker 중계 주소 (배포 웹앱에서 실시간 조회 시 필수)
        <input type="url" id="stProxyUrl" value="${esc(s.proxyUrl)}" placeholder="예: https://kids-er-proxy.아이디.workers.dev">
      </label>
      <label class="field">공공데이터포털 일반 인증키 (Decoding)
        <input type="password" id="stNmcKey" value="${esc(s.nmcServiceKey)}" placeholder="국립중앙의료원 오픈API 인증키">
      </label>
      <div class="row-2" style="align-items:end;margin-bottom:4px;">
        <label class="field">인증키 만료 예정일 (만료 45일 전부터 홈·응급실 탭 자동 알림)
          <input type="date" id="stNmcExp" value="${esc(s.nmcKeyExpiresAt || '')}">
        </label>
        <div class="field" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${s.nmcKeyExpiresAt ? (() => {
            const left = diffDaysISO(today(), s.nmcKeyExpiresAt);
            const cls = left < 0 ? 'badge-bad' : left <= 45 ? 'badge-warn' : 'badge-good';
            const txt = left < 0 ? `만료됨 (${Math.abs(left)}일 경과)` : `D-${left} 남음`;
            return `<span class="badge ${cls}">${txt}</span>`;
          })() : '<span class="muted">발급일로부터 기본 2년</span>'}
          <button type="button" class="btn btn-sm" id="stExtend2YrBtn">+2년 연장 완료 반영</button>
        </div>
      </div>
      <div class="row-3">
        <label class="field">기본 위치 이름
          <input type="text" id="stAreaLabel" value="${esc(s.defaultAreaLabel)}">
        </label>
        <label class="field">기본 위도 (Latitude)
          <input type="number" step="0.0001" id="stLat" value="${esc(s.defaultLat)}">
        </label>
        <label class="field">기본 경도 (Longitude)
          <input type="number" step="0.0001" id="stLon" value="${esc(s.defaultLon)}">
        </label>
      </div>
      <div class="btn-row" style="justify-content:space-between;">
        <button type="button" class="btn btn-sm" id="stSetCurrentGpsBtn">📍 현재 GPS 좌표를 기본 위치로 채우기</button>
        <button type="button" class="btn btn-primary" id="stSaveApiBtn">응급실 설정 저장</button>
      </div>
    </div>

    <div class="card">
      <h2>👶 자녀 프로필 및 앱 제목 설정</h2>
      <label class="field">앱 상단 표시 제목
        <input type="text" id="stAppTitle" value="${esc(s.appTitle)}">
      </label>
      ${(state.data.children || []).map((c, i) => `
        <div style="padding:10px;border:1px solid var(--line);border-radius:10px;margin-bottom:10px;">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">자녀 ${i + 1}</div>
          <div class="row-3">
            <label class="field" style="margin:0;">이름
              <input type="text" data-ch-idx="${i}" data-ch-key="name" value="${esc(c.name)}">
            </label>
            <label class="field" style="margin:0;">상단 탭 짧은 이름
              <input type="text" data-ch-idx="${i}" data-ch-key="shortName" value="${esc(c.shortName)}">
            </label>
            <label class="field" style="margin:0;">생년월일
              <input type="date" data-ch-idx="${i}" data-ch-key="birthDate" value="${esc(c.birthDate)}">
            </label>
          </div>
        </div>
      `).join('')}
      <div class="btn-row" style="justify-content:flex-end;">
        <button type="button" class="btn btn-primary" id="stSaveProfileBtn">프로필 저장</button>
      </div>
    </div>

    <div class="card">
      <h2>💾 JSON 데이터 파일 백업 / 불러오기</h2>
      <div class="btn-row">
        <button type="button" class="btn" id="exportJsonBtn">JSON 파일 내려받기(백업)</button>
        <label class="btn" style="margin:0;">
          JSON 파일 불러와 합치기
          <input type="file" id="importJsonInput" accept=".json,application/json" hidden>
        </label>
        ${canUseFileSystem ? `<button type="button" class="btn" id="connectLocalBtn">맥 로컬 JSON 파일 직접 연결</button>` : ''}
      </div>
    </div>
  `;

  // 메모 이벤트
  document.getElementById('addMemoBtn').onclick = () => {
    const inp = document.getElementById('memoInput');
    const txt = inp.value.trim();
    if (!txt) return;
    upsertRecord('memos', { id: uid('mm'), text: txt, at: localDateTimeValue() });
    inp.value = '';
    toast('메모를 추가했습니다.');
  };
  appEl.querySelectorAll('[data-del-memo]').forEach((btn) => {
    btn.onclick = () => { softDeleteRecord('memos', btn.dataset.delMemo); toast('메모를 삭제했습니다.'); };
  });

  // 구글 드라이브 이벤트
  document.getElementById('gdPickBtn').onclick = async () => {
    try {
      const f = await gd.pickFile();
      if (f) {
        await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'merge', preferIncoming: true }) });
        toast(`드라이브 파일(${f.name})을 연결했습니다.`);
        render();
      }
    } catch (e) { toast(e.message); }
  };
  document.getElementById('gdCreateFolderBtn').onclick = async () => {
    try {
      const folder = await gd.pickFolder();
      if (!folder) return;
      const created = await gd.createFile(gd.DEFAULT_FILENAME, folder.id);
      toast(`구글 드라이브에 ${created.name} 파일을 생성했습니다.`);
      render();
    } catch (e) { toast(e.message); }
  };
  document.getElementById('gdCreateRootBtn').onclick = async () => {
    try {
      const created = await gd.createFile(gd.DEFAULT_FILENAME, null);
      toast(`내 드라이브 최상위에 ${created.name} 파일을 생성했습니다.`);
      render();
    } catch (e) { toast(e.message); }
  };
  const pullNow = document.getElementById('gdPullNowBtn');
  if (pullNow) {
    pullNow.onclick = async () => {
      try {
        await gd.pull({ merge: (inc) => applyIncoming(inc, { mode: 'merge' }) });
        toast('최신 데이터를 불러왔습니다.');
        render();
      } catch (e) { toast(e.message); }
    };
  }
  const pushNow = document.getElementById('gdPushNowBtn');
  if (pushNow) {
    pushNow.onclick = async () => {
      try {
        await gd.push({ merge: (inc) => applyIncoming(inc, { mode: 'merge' }) });
        toast('구글 드라이브에 저장했습니다.');
        render();
      } catch (e) { toast(e.message); }
    };
  }
  const autoToggle = document.getElementById('autoSyncToggle');
  if (autoToggle) {
    autoToggle.onchange = () => {
      state.ui.autoSync = autoToggle.checked;
      saveUI();
    };
  }

  // 응급실 설정 저장
  document.getElementById('stSetCurrentGpsBtn').onclick = async () => {
    try {
      const pos = await getCurrentGps();
      document.getElementById('stLat').value = pos.lat;
      document.getElementById('stLon').value = pos.lon;
      toast('현재 GPS 좌표를 입력칸에 채웠습니다. 저장 버튼을 눌러 확정하세요.');
    } catch (e) { toast(e.message); }
  };
  document.getElementById('stExtend2YrBtn').onclick = () => {
    const base = document.getElementById('stNmcExp').value || today();
    const nextExp = addMonthsISO(base < today() ? today() : base, 24);
    document.getElementById('stNmcExp').value = nextExp;
    s.nmcKeyExpiresAt = nextExp;
    touch();
    toast(`인증키 만료 예정일을 ${nextExp}로 2년 연장 반영했습니다.`);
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
    toast('실시간 응급실 연동 설정을 저장했습니다.');
  };

  // 프로필 저장
  document.getElementById('stSaveProfileBtn').onclick = () => {
    s.appTitle = document.getElementById('stAppTitle').value.trim() || '자녀 건강수첩';
    appEl.querySelectorAll('[data-ch-idx]').forEach((inp) => {
      const idx = Number(inp.dataset.chIdx);
      const key = inp.dataset.chKey;
      if (state.data.children[idx]) state.data.children[idx][key] = inp.value.trim();
    });
    touch();
    toast('자녀 프로필을 저장했습니다.');
  };

  // 파일 백업/복원
  document.getElementById('exportJsonBtn').onclick = () => exportFile().then(() => toast('백업 파일을 내려받았습니다.'));
  document.getElementById('importJsonInput').onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await importFile(f, { mode: 'merge' });
      toast('JSON 파일을 합쳐서 반영했습니다.');
      render();
    } catch (err) { toast(err.message); }
  };
  const localBtn = document.getElementById('connectLocalBtn');
  if (localBtn) {
    localBtn.onclick = async () => {
      try {
        const name = await connectFile({ create: false });
        toast(`로컬 파일(${name})과 연결되었습니다.`);
        render();
      } catch (e) { toast(e.message); }
    };
  }
}
