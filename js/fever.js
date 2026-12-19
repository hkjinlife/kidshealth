// 발열 분석, 체중 기반 해열제 정밀 용량 산출 및 단독·교차복용 안전 타이머 엔진
import { ageMonthsOn } from './schedule.js';

// 보드에 상시 노출할 활성 약물 목록 (추후 'ibu', 'nose_s' 또는 신규 약물 키만 추가하면 동일 방식으로 자동 노출됨)
export const VISIBLE_DRUG_KEYS = ['apap', 'dex'];

export const ANTIPYRETICS = [
  {
    key: 'apap',
    group: 'APAP', // 아세트아미노펜 계열
    groupLabel: '아세트아미노펜 계열',
    color: '#e34948',
    badgeClass: 'drug-apap',
    name: '챔프 시럽(빨강) / 어린이 타이레놀 현탁액',
    shortName: '아세트아미노펜 (32mg/mL)',
    concMgPerMl: 32, // 100mL 중 3.2g
    minMgKg: 10,
    recMgKg: 12.5,
    maxMgKg: 15,
    maxDailyMgKg: 75,
    maxDailyMgAbs: 4000,
    sameIntervalHours: 6,
    minSameIntervalHours: 4,
    crossIntervalHours: 2,
    maxDailyDoses: 5,
    minAgeMonths: 4,
    note: '기본 6시간 간격 권장 (4시간 경과 시 주의 가능), 24시간 최대 5회 (75mg/kg/일 이내)',
  },
  {
    key: 'ibu',
    group: 'NSAID', // NSAID 계열 (덱시부프로펜과 서로 교차복용 금지!)
    groupLabel: '이부프로펜 (NSAID 계열)',
    color: '#2a78d6',
    badgeClass: 'drug-ibu',
    name: '어린이 부루펜 시럽 / 챔프 이부펜(파랑)',
    shortName: '이부프로펜 (20mg/mL)',
    concMgPerMl: 20, // 100mL 중 2.0g
    minMgKg: 5,
    recMgKg: 8,
    maxMgKg: 10,
    maxDailyMgKg: 40,
    maxDailyMgAbs: 2400,
    sameIntervalHours: 6,
    minSameIntervalHours: 4,
    crossIntervalHours: 2,
    maxDailyDoses: 4,
    sub30kgMaxDailyMg: 500, // 식약처 허가사항: 체중 30kg 미만 소아 1일 최대 500mg(25mL)
    minAgeMonths: 6,
    note: '기본 6시간 권장 (4시간 경과 시 주의 가능), 24시간 최대 4회·25mL(30kg 미만). 맥시부펜과 교차 금지!',
  },
  {
    key: 'dex',
    group: 'NSAID', // NSAID 계열 (이부프로펜과 동일 계열 취급!)
    isAntipyretic: true,
    groupLabel: '덱시부프로펜 (NSAID 계열)',
    color: '#6d4aff',
    badgeClass: 'drug-dex',
    name: '맥시부펜 시럽 / 애니펜 시럽',
    shortName: '덱시부프로펜 (12mg/mL)',
    defaultProduct: '덱시부프로펜',
    concMgPerMl: 12, // 100mL 중 1.2g
    minMgKg: 5,
    recMgKg: 6,
    maxMgKg: 7,
    maxDailyMgKg: 28,
    maxDailyMgAbs: 1200,
    sameIntervalHours: 6,
    minSameIntervalHours: 4,
    crossIntervalHours: 2,
    maxDailyDoses: 4,
    sub30kgMaxDailyMg: 300, // 식약처 허가사항: 체중 30kg 이하 소아 1일 최대 300mg(25mL)
    minAgeMonths: 6,
    note: '기본 6시간 권장 (4시간 경과 시 주의 가능), 24시간 최대 4회·25mL(30kg 이하). 부루펜·이부펜과 교차 금지!',
  },
  {
    key: 'nose_s',
    group: 'RHINITIS', // 코감기 시럽 (해열 성분 없음, 해열제 교차 타이머와 독립 작동)
    isAntipyretic: false,
    dosingMode: 'tiered',
    groupLabel: '코감기 시럽 (비충혈제거·항히스타민)',
    color: '#059669',
    badgeClass: 'drug-nose',
    name: '콜대원키즈 노즈에스시럽 (초록 · 콧물·코막힘)',
    shortName: '콜대원 노즈에스 (5mL/포)',
    defaultProduct: '콜대원 노즈에스',
    concMgPerMl: 3, // 슈도에페드린염산염 15mg/5mL (클로르페니라민말레산염 1mg/5mL 복합)
    sameIntervalHours: 4,
    minSameIntervalHours: 4,
    crossIntervalHours: 0,
    maxDailyDoses: 4,
    minAgeMonths: 24, // 식약처 기준 만 2세 미만 원칙적 투여 금지 (필요 시 의사 진료)
    note: '4~6시간 간격, 24시간 최대 4회 (해열 성분 없음 · 다른 감기약과 중복 주의)',
  },
];

export function classifyTemp(tempC) {
  const t = Number(tempC);
  if (t >= 39.0) return { level: 'high', label: '고열', color: '#d92d20' };
  if (t >= 38.0) return { level: 'fever', label: '발열', color: '#eb6834' };
  if (t >= 37.5) return { level: 'mild', label: '미열', color: '#d98200' };
  return { level: 'normal', label: '정상', color: '#008300' };
}

// 식약처 소아 1일 최대 총량 산출 (체중 비례 상한과 식약처 30kg 이하 25mL 절대 상한 중 더 엄격한 기준 적용)
export function calcEffectiveMaxDailyMg(spec, weightKg) {
  const w = Number(weightKg) || 10;
  let cap = Math.min(spec.maxDailyMgAbs, w * spec.maxDailyMgKg);
  if (spec.key === 'dex' && w <= 30) cap = Math.min(cap, 300); // 맥시부펜: 30kg 이하 1일 최대 300mg(25mL)
  if (spec.key === 'ibu' && w < 30) cap = Math.min(cap, 500);  // 이부프로펜: 30kg 미만 1일 최대 500mg(25mL)
  return cap;
}

export function calcDrugDose(spec, weightKg, childBirthDate, todayIso) {
  const w = Number(weightKg) || 0;
  const ageM = childBirthDate ? ageMonthsOn(childBirthDate, todayIso) : 24;
  const ageAllowed = ageM >= spec.minAgeMonths;
  if (w <= 0) {
    return { ...spec, valid: false, ageAllowed };
  }

  // 식약처 연령·체중 구간별 정량 시럽 (콜대원키즈 노즈에스: 11~21kg/만2~5세 5mL, 22~43kg/만6~11세 10mL, 44kg+/만12세+ 20mL)
  if (spec.dosingMode === 'tiered') {
    let recMl = 5;
    if (w >= 44 || ageM >= 144) recMl = 20;
    else if (w >= 22 || ageM >= 72) recMl = 10;
    const minMl = Number((recMl * 0.5).toFixed(1));
    const maxMl = recMl;
    const maxDailyMl = recMl * (spec.maxDailyDoses || 4);
    const maxDailyMg = Math.round(maxDailyMl * spec.concMgPerMl);
    return {
      ...spec,
      valid: true,
      ageAllowed,
      weightKg: w,
      minMl,
      recMl,
      maxMl,
      recMg: Math.round(recMl * spec.concMgPerMl),
      maxDailyMg,
      maxDailyMl,
      maxDailyDoses: spec.maxDailyDoses || 4,
      minSameIntervalHours: spec.minSameIntervalHours || spec.sameIntervalHours,
    };
  }

  const minMl = (w * spec.minMgKg) / spec.concMgPerMl;
  const recMlRaw = (w * spec.recMgKg) / spec.concMgPerMl;
  const maxMl = (w * spec.maxMgKg) / spec.concMgPerMl;
  // 실제 복용 편의상 0.5mL 또는 0.1mL 단위 반올림 (1회 최대용량 내)
  const recMl = Math.min(maxMl, Math.round(recMlRaw * 10) / 10);
  const maxDailyMg = calcEffectiveMaxDailyMg(spec, w);
  const maxDailyMl = maxDailyMg / spec.concMgPerMl;

  return {
    ...spec,
    valid: true,
    ageAllowed,
    weightKg: w,
    minMl: Number(minMl.toFixed(1)),
    recMl: Number(recMl.toFixed(1)),
    maxMl: Number(maxMl.toFixed(1)),
    recMg: Math.round(recMl * spec.concMgPerMl),
    maxDailyMg: Math.round(maxDailyMg),
    maxDailyMl: Number(maxDailyMl.toFixed(1)),
    maxDailyDoses: spec.maxDailyDoses || (spec.group === 'APAP' ? 5 : 4),
    minSameIntervalHours: spec.minSameIntervalHours || spec.sameIntervalHours,
  };
}

function fmtHM(ms) {
  const d = new Date(ms);
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function fmtRemain(diffMs) {
  if (diffMs <= 0) return '지금 가능';
  const mins = Math.ceil(diffMs / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}시간 ${m}분 남음` : `${m}분 남음`;
}

function fmtElapsed(diffMs) {
  if (diffMs < 60000) return '방금 전';
  const mins = Math.floor(diffMs / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 48) return `${Math.floor(h / 24)}일 전`;
  return h > 0 ? `${h}시간 ${m}분 경과` : `${m}분 경과`;
}

export function analyzeMedicationStatus(childId, medLogs, weightKg, nowMs = Date.now(), childBirthDate = null, todayIso = null) {
  const logs = (medLogs || [])
    .filter((m) => !m.deleted && m.childId === childId && m.at)
    .map((m) => ({ ...m, ms: new Date(m.at).getTime() }))
    .filter((m) => !Number.isNaN(m.ms))
    .sort((a, b) => b.ms - a.ms);

  const specOf = (m) => ANTIPYRETICS.find((a) => a.key === m.drugKey)
    || (m.group === 'NSAID' ? ANTIPYRETICS[1] : ANTIPYRETICS[0]);

  // 상단 실시간 약물 알람 유효 시간: 복용 후 6시간 이내만 상단 알람 표시 (24시간 누적 횟수·용량 집계는 24h 유지)
  const ACTIVE_ALARM_MS = 6 * 3600 * 1000;
  const since24h = nowMs - 24 * 3600 * 1000;
  const since6h = nowMs - ACTIVE_ALARM_MS;
  const recent24 = logs.filter((m) => m.ms >= since24h);
  const isFeverMed = (m) => m.group === 'APAP' || m.group === 'NSAID' || (!m.group && m.drugKey !== 'nose_s');
  const fever24 = recent24.filter(isFeverMed);
  const feverActive6 = fever24.filter((m) => m.ms >= since6h);

  const w = Number(weightKg) || 10;
  const apap24Logs = fever24.filter((m) => specOf(m).group === 'APAP');
  const nsaid24Logs = fever24.filter((m) => specOf(m).group === 'NSAID');

  const apapCount24 = apap24Logs.length;
  const apapMl24 = Number(apap24Logs.reduce((s, m) => s + (Number(m.doseMl) || 0), 0).toFixed(1));
  const apap24Mg = apap24Logs.reduce((s, m) => s + (Number(m.doseMg) || 0), 0);
  const apapMaxDailyMg = Math.min(4000, w * 75);
  const apapMaxDailyMl = Number((apapMaxDailyMg / 32).toFixed(1));
  const apapPct = Math.round((apap24Mg / apapMaxDailyMg) * 100);

  const nsaidCount24 = nsaid24Logs.length;
  const nsaid24Mg = nsaid24Logs.reduce((s, m) => s + (Number(m.doseMg) || 0), 0);
  const nsaidKeys24 = new Set(nsaid24Logs.map((m) => specOf(m).key));
  const nsaidPct = Math.round(nsaid24Logs.reduce((sum, m) => {
    const sp = specOf(m);
    const maxMg = calcEffectiveMaxDailyMg(sp, w);
    return sum + ((Number(m.doseMg) || 0) / maxMg) * 100;
  }, 0));

  // 약물별 24시간 잔여 한도 및 한도 해제(회복) 시각 정밀 계산
  const buildQuotaWindow = (groupLogs24, repSpec) => {
    const doseInfo = calcDrugDose(repSpec, w, childBirthDate, todayIso);
    const maxDoses = doseInfo.maxDailyDoses || (repSpec.group === 'APAP' ? 5 : 4);
    const maxDailyMl = doseInfo.maxDailyMl || 25;
    const isNoseDrug = repSpec.key === 'nose_s' || repSpec.group === 'RHINITIS';
    const minDoseMl = isNoseDrug ? Math.min(2.5, doseInfo.recMl) : doseInfo.minMl;
    const asc = [...groupLogs24].sort((a, b) => a.ms - b.ms);
    const fracOf = (x) => {
      if (isNoseDrug) return (Number(x.doseMl) || 0) / maxDailyMl;
      return (Number(x.doseMg) || 0) / calcEffectiveMaxDailyMg(specOf(x), w);
    };
    const usedFrac = asc.reduce((s, x) => s + fracOf(x), 0);
    const rawDailyMl = isNoseDrug
      ? maxDailyMl
      : (calcEffectiveMaxDailyMg(repSpec, w) / repSpec.concMgPerMl);
    const remainMl = Number(Math.max(0, (1 - usedFrac) * rawDailyMl).toFixed(1));
    const remainDoses = Math.max(0, maxDoses - asc.length);
    const quotaBlocked = asc.length >= maxDoses || (remainMl + 0.05 < minDoseMl);

    let nextDropAtMs = 0;
    let nextDropTimeLabel = '';
    let nextDropRemainLabel = '';
    let nextDropFreedMl = 0;
    if (asc.length > 0) {
      nextDropAtMs = asc[0].ms + 24 * 3600 * 1000;
      nextDropTimeLabel = fmtHM(nextDropAtMs);
      nextDropRemainLabel = fmtRemain(nextDropAtMs - nowMs);
      nextDropFreedMl = Number((fracOf(asc[0]) * rawDailyMl).toFixed(1));
    }

    let unlockAtMs = 0;
    let unlockTimeLabel = '';
    let unlockRemainLabel = '';
    let unlockFreedMl = 0;
    let unlockAfterRemainMl = remainMl;
    if (quotaBlocked && asc.length > 0) {
      for (let k = 0; k < asc.length; k += 1) {
        const rem = asc.slice(k + 1);
        const afterFrac = rem.reduce((s, x) => s + fracOf(x), 0);
        const afterRemMl = Number(Math.max(0, (1 - afterFrac) * rawDailyMl).toFixed(1));
        if (rem.length < maxDoses && afterRemMl + 0.05 >= minDoseMl) {
          unlockAtMs = asc[k].ms + 24 * 3600 * 1000;
          unlockTimeLabel = fmtHM(unlockAtMs);
          unlockRemainLabel = fmtRemain(unlockAtMs - nowMs);
          unlockAfterRemainMl = afterRemMl;
          unlockFreedMl = Number(Math.max(0, afterRemMl - remainMl).toFixed(1));
          break;
        }
      }
    }

    // 동일계열 최소 간격 및 직전 반대계열 교차 간격까지 합산한 실제 최소 복용 가능 시각
    let playableAtMs = unlockAtMs;
    if (!isNoseDrug && unlockAtMs > 0) {
      const grpLast = groupLogs24[0];
      const grpMinAt = grpLast
        ? grpLast.ms + (repSpec.minSameIntervalHours || 4) * 3600 * 1000
        : 0;
      const oppActive = feverActive6.find((x) => specOf(x).group !== repSpec.group);
      const oppCrossAt = oppActive
        ? oppActive.ms + (specOf(oppActive).crossIntervalHours || 2) * 3600 * 1000
        : 0;
      playableAtMs = Math.max(unlockAtMs, grpMinAt, oppCrossAt);
    } else if (isNoseDrug && unlockAtMs > 0 && groupLogs24[0]) {
      playableAtMs = Math.max(unlockAtMs, groupLogs24[0].ms + 4 * 3600 * 1000);
    }

    return {
      count24: asc.length,
      maxDoses,
      maxDailyMl,
      minDoseMl,
      remainMl,
      remainDoses,
      quotaBlocked,
      nextDropAtMs,
      nextDropTimeLabel,
      nextDropRemainLabel,
      nextDropFreedMl,
      unlockAtMs,
      unlockTimeLabel,
      unlockRemainLabel,
      unlockFreedMl,
      unlockAfterRemainMl,
      playableAtMs,
      playableTimeLabel: playableAtMs ? fmtHM(playableAtMs) : '',
      playableRemainLabel: playableAtMs ? fmtRemain(playableAtMs - nowMs) : '',
    };
  };

  // 코감기 시럽(콜대원 노즈에스): 6시간 경과 시 상단 알람 해제하되, 24h 한도 도달 상태면 해제 시각까지 상단에 표시
  const noseSpec = ANTIPYRETICS.find((a) => a.key === 'nose_s');
  const noseLogs = logs.filter((m) => m.drugKey === 'nose_s' || m.group === 'RHINITIS');
  const nose24 = recent24.filter((m) => m.drugKey === 'nose_s' || m.group === 'RHINITIS');
  const lastNose = noseLogs[0] || null;
  const noseMl24 = Number(nose24.reduce((s, m) => s + (Number(m.doseMl) || 0), 0).toFixed(1));
  const qApap = buildQuotaWindow(apap24Logs, ANTIPYRETICS[0]);
  const qIbu = buildQuotaWindow(nsaid24Logs, ANTIPYRETICS[1]);
  const qDex = buildQuotaWindow(nsaid24Logs, ANTIPYRETICS[2]);
  const qNose = noseSpec ? buildQuotaWindow(nose24, noseSpec) : { maxDailyMl: 20, quotaBlocked: false };
  const repNsaidKey = nsaid24Logs[0] && specOf(nsaid24Logs[0]).key === 'ibu' ? 'ibu' : 'dex';
  const qNsaid = repNsaidKey === 'ibu' ? qIbu : qDex;
  const quotas = { apap: qApap, ibu: qIbu, dex: qDex, nose_s: qNose, nsaid: qNsaid };

  // 4개 약물 상시 라이브 카드(2x2 통합 보드용): 가능 여부, 실제 가능 시각, 24h 잔여량 게이지, 클릭 시 상세 사유 통합 산출
  const CARD_NAMES = {
    apap: '아세트아미노펜',
    ibu: '이부프로펜',
    dex: '맥시부펜',
    nose_s: '콜대원 노즈에스',
  };
  const CARD_BADGES = {
    apap: { text: '해열', tone: 'rose' },
    ibu: { text: '소염', tone: 'blue' },
    dex: { text: '소염', tone: 'indigo' },
    nose_s: { text: '비염', tone: 'green' },
  };

  const drugCards = ANTIPYRETICS.map((dSpec) => {
    const isNose = dSpec.key === 'nose_s' || dSpec.group === 'RHINITIS';
    const doseInfo = calcDrugDose(dSpec, w, childBirthDate, todayIso);
    const q = quotas[dSpec.key] || qApap;
    const labelName = CARD_NAMES[dSpec.key] || dSpec.defaultProduct || dSpec.shortName;
    const badgeMeta = CARD_BADGES[dSpec.key] || { text: '투약', tone: 'blue' };

    const ownLast = isNose
      ? (nose24[0] || null)
      : (fever24.find((x) => specOf(x).key === dSpec.key) || null);
    const grpLast = isNose
      ? (nose24[0] || null)
      : (fever24.find((x) => specOf(x).group === dSpec.group) || null);
    const oppLast = isNose
      ? null
      : (fever24.find((x) => specOf(x).group !== dSpec.group) || null);

    const sameMinAtMs = grpLast
      ? grpLast.ms + (isNose ? 4 : (dSpec.minSameIntervalHours || 4)) * 3600 * 1000
      : 0;
    const sameRecAtMs = grpLast
      ? grpLast.ms + (isNose ? 4 : dSpec.sameIntervalHours) * 3600 * 1000
      : 0;
    const oppCrossAtMs = oppLast
      ? oppLast.ms + (specOf(oppLast).crossIntervalHours || 2) * 3600 * 1000
      : 0;
    const quotaUnlockAtMs = q.quotaBlocked ? (q.unlockAtMs || 0) : 0;

    const earliestAllowedMs = Math.max(sameMinAtMs, oppCrossAtMs, quotaUnlockAtMs);
    const fullRecAllowedMs = Math.max(sameRecAtMs, oppCrossAtMs, quotaUnlockAtMs);

    let state = 'ready';
    let badgeTxt = '지금 가능';
    let mainTxt = '';
    let subTxt = '';
    let reasonHtml = '';

    if (!doseInfo.ageAllowed && !isNose) {
      state = 'age_blocked';
      badgeTxt = `${dSpec.minAgeMonths}개월 미만`;
      mainTxt = '처방 확인';
      subTxt = `생후 ${dSpec.minAgeMonths}개월 미만 주의`;
      reasonHtml = `생후 ${dSpec.minAgeMonths}개월 미만 영아는 전문의 처방 없이 임의 투여하지 않습니다.`;
    } else if (q.quotaBlocked && nowMs < earliestAllowedMs) {
      state = 'locked';
      badgeTxt = '한도 대기';
      mainTxt = `${fmtHM(earliestAllowedMs)} 가능`;
      const remWait = fmtRemain(earliestAllowedMs - nowMs).replace(' 남음', '');
      subTxt = earliestAllowedMs > quotaUnlockAtMs
        ? `${remWait} 후 (${q.unlockTimeLabel} 한도 해제)`
        : `${remWait} 후 (+${q.unlockFreedMl}mL 회복)`;
      const extraPlay = earliestAllowedMs > quotaUnlockAtMs
        ? `<br>교차·복용 간격 포함 가능 시각 <b>${fmtHM(earliestAllowedMs)}</b>`
        : ` (해제 후 최대 <b>${Number(Math.min(doseInfo.maxMl, q.unlockAfterRemainMl).toFixed(1))}mL</b>)`;
      reasonHtml = `최근 24시간 한도 도달 (${q.count24}/${q.maxDoses}회 · 잔여 ${q.remainMl}/${q.maxDailyMl}mL)<br>한도 해제 <b>${q.unlockTimeLabel}</b> (${q.unlockRemainLabel})에 <b>+${q.unlockFreedMl}mL</b> 회복${extraPlay}`;
    } else if (nowMs < earliestAllowedMs) {
      state = 'wait';
      const remWait = fmtRemain(earliestAllowedMs - nowMs).replace(' 남음', '');
      badgeTxt = `${remWait} 후`;
      mainTxt = `${fmtHM(earliestAllowedMs)} 가능`;
      if (oppCrossAtMs > sameMinAtMs && oppLast) {
        subTxt = `${oppLast.productName} 교차 대기 (${fmtHM(oppLast.ms)})`;
        reasonHtml = `직전 ${oppLast.productName} (${fmtHM(oppLast.ms)}, ${oppLast.doseMl}mL) 복용 후 <b>${fmtElapsed(nowMs - oppLast.ms)}</b> 경과<br>교차복용 최소 2시간 간격 기준 <b>${fmtHM(earliestAllowedMs)}</b> (${fmtRemain(earliestAllowedMs - nowMs)})부터 가능`;
      } else if (ownLast && grpLast && ownLast.id === grpLast.id) {
        subTxt = `${fmtHM(ownLast.ms)} · ${ownLast.doseMl}mL (${fmtElapsed(nowMs - ownLast.ms)})`;
        reasonHtml = isNose
          ? `직전 ${fmtHM(ownLast.ms)}에 ${ownLast.doseMl}mL 복용 (${fmtElapsed(nowMs - ownLast.ms)}) · 4시간 간격 기준 <b>${fmtHM(earliestAllowedMs)}</b>부터 가능`
          : `직전 ${fmtHM(ownLast.ms)}에 ${ownLast.doseMl}mL 복용 (${fmtElapsed(nowMs - ownLast.ms)})<br>최소 4시간 <b>${fmtHM(sameMinAtMs)}</b> · 권장 6시간 <b>${fmtHM(sameRecAtMs)}</b>`;
      } else if (grpLast) {
        subTxt = `${grpLast.productName} 동일계열 대기 (${fmtHM(grpLast.ms)})`;
        reasonHtml = `동일 NSAID 계열 ${grpLast.productName} (${fmtHM(grpLast.ms)}, ${grpLast.doseMl}mL) 복용 후 <b>${fmtElapsed(nowMs - grpLast.ms)}</b> 경과<br>최소 4시간 <b>${fmtHM(sameMinAtMs)}</b> · 권장 6시간 <b>${fmtHM(sameRecAtMs)}</b>`;
      } else {
        subTxt = '복용 간격 대기 중';
        reasonHtml = `<b>${fmtHM(earliestAllowedMs)}</b>부터 복용 가능`;
      }
    } else if (isNose && !doseInfo.ageAllowed) {
      state = 'age_caution';
      badgeTxt = '2세 미만';
      mainTxt = '처방 시 입력';
      subTxt = '만 24개월 이상 권장';
      reasonHtml = '식약처 기준 만 2세(24개월) 미만은 의사 처방 용량이 있는 경우에만 투여합니다.';
    } else if (!isNose && nowMs >= earliestAllowedMs && nowMs < fullRecAllowedMs) {
      state = 'caution_ready';
      badgeTxt = '4h 경과';
      const capRec = Number(Math.min(doseInfo.recMl, q.remainMl).toFixed(1));
      mainTxt = `가능 · ${capRec}mL`;
      subTxt = `6시간 권장 ${fmtHM(fullRecAllowedMs)} (${fmtRemain(fullRecAllowedMs - nowMs).replace(' 남음', '')})`;
      reasonHtml = `직전 ${grpLast ? grpLast.productName : labelName}${grpLast ? ` (${fmtHM(grpLast.ms)}, ${grpLast.doseMl}mL)` : ''} 복용 후 <b>${grpLast ? fmtElapsed(nowMs - grpLast.ms) : '4시간 이상'}</b> 경과<br>최소 4시간 충족으로 투여 가능 · 권장 6시간 시각 <b>${fmtHM(fullRecAllowedMs)}</b>`;
    } else {
      state = 'ready';
      badgeTxt = '지금 가능';
      if (q.remainMl < doseInfo.recMl) {
        mainTxt = `최대 ${q.remainMl}mL 가능`;
      } else if (dSpec.key === 'apap' && doseInfo.minMl <= 7.5 && doseInfo.maxMl >= 7.5 && Math.abs(doseInfo.recMl - 7.5) >= 0.3) {
        mainTxt = `권장 ${doseInfo.recMl}~7.5mL`;
      } else {
        mainTxt = `권장 ${doseInfo.recMl}mL`;
      }
      if (ownLast) {
        subTxt = `마지막 ${fmtElapsed(nowMs - ownLast.ms)} (${ownLast.doseMl}mL)`;
      } else if (grpLast && !isNose) {
        subTxt = `${grpLast.productName} ${fmtElapsed(nowMs - grpLast.ms)}`;
      } else if (isNose) {
        subTxt = '콧물 · 코막힘 시럽';
      } else {
        subTxt = `허용 ${doseInfo.minMl}~${doseInfo.maxMl}mL`;
      }
      reasonHtml = `복용 간격과 24시간 한도를 충족해 지금 바로 투여 가능합니다.${ownLast ? ` (마지막 ${fmtHM(ownLast.ms)} · ${ownLast.doseMl}mL, ${fmtElapsed(nowMs - ownLast.ms)})` : ''}`;
    }

    const pctLeft = q.maxDailyMl > 0
      ? Math.max(0, Math.min(100, Math.round((q.remainMl / q.maxDailyMl) * 100)))
      : 100;
    let remTxt = `잔여 ${q.remainMl}mL (${q.remainDoses}회)`;
    if (q.quotaBlocked && q.unlockTimeLabel) {
      remTxt = `잔여 ${q.remainMl}mL (${q.unlockTimeLabel} +${q.unlockFreedMl}mL)`;
    } else if (dSpec.group === 'NSAID' && nsaidKeys24.size > 1) {
      remTxt = `합산 잔여 ${q.remainMl}mL (${q.remainDoses}회)`;
    }

    const quotaDetailHtml = `24h 잔여 한도 <b>${q.remainMl} / ${q.maxDailyMl}mL</b> (${q.remainDoses}/${q.maxDoses}회 남음)${q.count24 > 0 && !q.quotaBlocked ? ` · 첫 회복 <b>${q.nextDropTimeLabel}</b> (+${q.nextDropFreedMl}mL)` : ''}`;

    return {
      key: dSpec.key,
      group: dSpec.group,
      badgeText: badgeMeta.text,
      badgeTone: badgeMeta.tone,
      labelName,
      doseInfo,
      quota: q,
      state,
      badgeTxt,
      mainTxt,
      subTxt,
      remTxt,
      pctLeft,
      earliestAllowedMs,
      earliestTimeLabel: earliestAllowedMs ? fmtHM(earliestAllowedMs) : '',
      fullRecAllowedMs,
      reasonHtml,
      quotaDetailHtml,
    };
  });

  const visibleDrugCards = drugCards.filter((c) => VISIBLE_DRUG_KEYS.includes(c.key));
  const noseMaxDailyMl = qNose.maxDailyMl || 20;
  let nose = {
    ...qNose,
    hasRecent: false,
    count24: nose24.length,
    ml24: noseMl24,
    maxDoses: 4,
    maxDailyMl: noseMaxDailyMl,
    limitReached: qNose.quotaBlocked,
  };
  if (lastNose) {
    const nElapsed = nowMs - lastNose.ms;
    const nNextAt = lastNose.ms + 4 * 3600 * 1000;
    nose = {
      ...nose,
      hasRecent: (nElapsed >= 0 && nElapsed < ACTIVE_ALARM_MS) || qNose.quotaBlocked,
      last: lastNose,
      atHm: fmtHM(lastNose.ms),
      elapsedLabel: fmtElapsed(nElapsed),
      sameReady: nowMs >= nNextAt && !qNose.quotaBlocked,
      sameTimeLabel: fmtHM(nNextAt),
      sameRemainLabel: fmtRemain(nNextAt - nowMs),
    };
  }

  // 최근 6시간 내 복용한 해열제 + 6시간이 지났더라도 24시간 한도에 걸려 대기 중인 해열제는 해제 시각까지 상단에 표시
  const displayCandidates = [...feverActive6];
  if (qApap.quotaBlocked && apap24Logs[0] && !displayCandidates.some((x) => specOf(x).group === 'APAP')) {
    displayCandidates.push(apap24Logs[0]);
  }
  if (qNsaid.quotaBlocked && nsaid24Logs[0] && !displayCandidates.some((x) => specOf(x).group === 'NSAID')) {
    displayCandidates.push(nsaid24Logs[0]);
  }

  const seenKeys = new Set();
  const activeAntipyretics = [];
  displayCandidates.forEach((m) => {
    const dSpec = specOf(m);
    if (seenKeys.has(dSpec.key)) return;
    seenKeys.add(dSpec.key);

    const q = quotas[dSpec.key] || qApap;
    const dElapsed = nowMs - m.ms;
    const groupLast = fever24.find((x) => specOf(x).group === dSpec.group) || m;
    const minHours = dSpec.minSameIntervalHours || dSpec.sameIntervalHours;
    const dRecAt = groupLast.ms + dSpec.sameIntervalHours * 3600 * 1000;
    const dMinAt = groupLast.ms + minHours * 3600 * 1000;
    const sameReady = nowMs >= dRecAt && !q.quotaBlocked;
    const sameCaution = !q.quotaBlocked && !sameReady && nowMs >= dMinAt;

    const maxDoses = dSpec.maxDailyDoses || (dSpec.group === 'APAP' ? 5 : 4);
    const count24 = dSpec.group === 'APAP' ? apapCount24 : nsaidCount24;
    const drugMl24 = Number(
      fever24.filter((x) => specOf(x).key === dSpec.key).reduce((s, x) => s + (Number(x.doseMl) || 0), 0).toFixed(1),
    );
    const maxDailyMl = Number((calcEffectiveMaxDailyMg(dSpec, w) / dSpec.concMgPerMl).toFixed(1));
    const mixedNsaid24 = dSpec.group === 'NSAID' && nsaidKeys24.size > 1;
    const groupPct24 = dSpec.group === 'APAP' ? apapPct : nsaidPct;
    const limitReached = q.quotaBlocked;

    activeAntipyretics.push({
      drugKey: dSpec.key,
      group: dSpec.group,
      productName: m.productName || dSpec.defaultProduct || dSpec.shortName,
      doseMl: m.doseMl,
      doseMg: m.doseMg,
      at: m.at,
      ms: m.ms,
      atHm: fmtHM(m.ms),
      elapsedMs: dElapsed,
      elapsedLabel: fmtElapsed(dElapsed),
      isQuotaHold: dElapsed >= ACTIVE_ALARM_MS && q.quotaBlocked,
      sameIntervalHours: dSpec.sameIntervalHours,
      minSameIntervalHours: minHours,
      sameReady,
      sameCaution,
      sameTimeLabel: fmtHM(dRecAt),
      sameRemainLabel: fmtRemain(dRecAt - nowMs),
      minTimeLabel: fmtHM(dMinAt),
      minRemainLabel: fmtRemain(dMinAt - nowMs),
      count24,
      maxDoses,
      drugMl24,
      maxDailyMl,
      mixedNsaid24,
      groupPct24,
      limitReached,
      remainMl: q.remainMl,
      remainDoses: q.remainDoses,
      nextDropTimeLabel: q.nextDropTimeLabel,
      nextDropRemainLabel: q.nextDropRemainLabel,
      nextDropFreedMl: q.nextDropFreedMl,
      unlockAtMs: q.unlockAtMs,
      unlockTimeLabel: q.unlockTimeLabel,
      unlockRemainLabel: q.unlockRemainLabel,
      unlockFreedMl: q.unlockFreedMl,
      unlockAfterRemainMl: q.unlockAfterRemainMl,
      playableAtMs: q.playableAtMs,
      playableTimeLabel: q.playableTimeLabel,
      playableRemainLabel: q.playableRemainLabel,
    });
  });

  // 마지막 해열제 복용 후 6시간이 지나면 상단 교차·동일 타이머는 초기화하되, 한도 대기 바(activeAntipyretics)는 그대로 반환
  const last = feverActive6[0] || null;
  if (!last) {
    return {
      hasRecent: nose.hasRecent || activeAntipyretics.length > 0,
      last: null,
      activeAntipyretics,
      drugCards,
      visibleDrugCards,
      quotas,
      nose,
      apapCount24,
      apapMl24,
      apapMaxDailyMl,
      apap24Mg: Math.round(apap24Mg),
      nsaidCount24,
      nsaid24Mg: Math.round(nsaid24Mg),
      apapPct,
      nsaidPct,
    };
  }

  const spec = specOf(last);
  const elapsedMs = nowMs - last.ms;

  // 교차복용 가능 시각: 직전 해열제 + 2시간, 반대 계열 최소 4시간, 그리고 반대 계열 24시간 한도 해제 시각을 모두 충족해야 가능
  const oppLast = feverActive6.find((m) => specOf(m).group !== spec.group);
  const oppSpec = oppLast ? specOf(oppLast) : null;
  const oppMinReadyMs = oppLast && oppSpec
    ? oppLast.ms + (oppSpec.minSameIntervalHours || 4) * 3600 * 1000
    : 0;
  const oppQuota = spec.group === 'APAP' ? qNsaid : qApap;
  const oppQuotaUnlockMs = oppQuota.quotaBlocked ? (oppQuota.unlockAtMs || 0) : 0;

  const baseCrossMs = last.ms + spec.crossIntervalHours * 3600 * 1000;
  const intervalCrossMs = Math.max(baseCrossMs, oppMinReadyMs);
  const crossAtMs = Math.max(intervalCrossMs, oppQuotaUnlockMs);
  const crossQuotaLocked = oppQuotaUnlockMs > intervalCrossMs && nowMs < oppQuotaUnlockMs;
  const crossMinAtMs = crossAtMs;
  const crossReady = nowMs >= crossAtMs;
  const crossCaution = false;

  const sameQuota = spec.group === 'APAP' ? qApap : qNsaid;
  const sameQuotaUnlockMs = sameQuota.quotaBlocked ? (sameQuota.unlockAtMs || 0) : 0;
  const minSameHours = spec.minSameIntervalHours || spec.sameIntervalHours;
  const baseSameAtMs = last.ms + spec.sameIntervalHours * 3600 * 1000;
  const sameAtMs = Math.max(baseSameAtMs, sameQuotaUnlockMs);
  const sameQuotaLocked = sameQuotaUnlockMs > baseSameAtMs && nowMs < sameQuotaUnlockMs;
  const sameMinAtMs = Math.max(last.ms + minSameHours * 3600 * 1000, sameQuotaUnlockMs);
  const sameReady = nowMs >= sameAtMs;
  const sameCaution = !sameQuotaLocked && !sameReady && nowMs >= sameMinAtMs;

  const crossGroupName = spec.group === 'APAP'
    ? '이부프로펜 또는 덱시부프로펜(맥시부펜) 중 1종'
    : '아세트아미노펜(챔프빨강·타이레놀) 계열만 가능';

  const forbiddenNotice = spec.group === 'NSAID'
    ? '주의: 이부프로펜(부루펜·챔프파랑)과 덱시부프로펜(맥시부펜)은 같은 NSAID 계열이므로 서로 교차복용하면 안 됩니다!'
    : '';

  return {
    hasRecent: true,
    last,
    lastAtHm: fmtHM(last.ms),
    activeAntipyretics,
    drugCards,
    visibleDrugCards,
    quotas,
    nose,
    spec,
    elapsedLabel: fmtElapsed(elapsedMs),
    crossReady,
    crossCaution,
    crossQuotaLocked,
    crossTimeLabel: fmtHM(crossAtMs),
    crossRemainLabel: fmtRemain(crossAtMs - nowMs),
    crossMinTimeLabel: fmtHM(crossMinAtMs),
    crossGroupName,
    sameReady,
    sameCaution,
    sameQuotaLocked,
    sameTimeLabel: fmtHM(sameAtMs),
    sameRemainLabel: fmtRemain(sameAtMs - nowMs),
    sameMinTimeLabel: fmtHM(sameMinAtMs),
    sameMinRemainLabel: fmtRemain(sameMinAtMs - nowMs),
    forbiddenNotice,
    apapCount24,
    apapMl24,
    apapMaxDailyMl,
    apap24Mg: Math.round(apap24Mg),
    nsaidCount24,
    nsaid24Mg: Math.round(nsaid24Mg),
    apapPct,
    nsaidPct,
  };
}

export function analyzeFeverSummary(childId, feverLogs, nowMs = Date.now()) {
  const since48h = nowMs - 48 * 3600 * 1000;
  const logs = (feverLogs || [])
    .filter((f) => !f.deleted && f.childId === childId && f.at)
    .map((f) => ({ ...f, ms: new Date(f.at).getTime(), tempC: Number(f.tempC) }))
    .filter((f) => !Number.isNaN(f.ms) && f.tempC > 30)
    .sort((a, b) => b.ms - a.ms);

  const latest = logs[0] || null;
  const recent48 = logs.filter((f) => f.ms >= since48h).sort((a, b) => a.ms - b.ms);
  const maxTemp48 = recent48.length ? Math.max(...recent48.map((x) => x.tempC)) : null;

  // 발열 피크(>=38.0°C) 간 간격 계산 (최소 1.5시간 이상 떨어진 재발열 스파이크 기준)
  const spikes = [];
  recent48.forEach((pt) => {
    if (pt.tempC >= 38.0) {
      const prev = spikes[spikes.length - 1];
      if (!prev || pt.ms - prev.ms >= 90 * 60000) {
        spikes.push(pt);
      } else if (pt.tempC > prev.tempC) {
        spikes[spikes.length - 1] = pt;
      }
    }
  });

  let intervalText = '최근 48시간 내 반복 발열 간격 데이터 없음';
  if (spikes.length >= 2) {
    const diffsH = [];
    for (let i = 1; i < spikes.length; i += 1) {
      diffsH.push((spikes[i].ms - spikes[i - 1].ms) / 3600000);
    }
    const lastGap = diffsH[diffsH.length - 1];
    const avgGap = diffsH.reduce((a, b) => a + b, 0) / diffsH.length;
    intervalText = diffsH.length >= 2
      ? `최근 발열 간격 ${lastGap.toFixed(1)}시간 (평균 ${avgGap.toFixed(1)}시간, ${lastGap >= diffsH[0] ? '간격 벌어지는 추세' : '간격 좁음 주의'})`
      : `직전 발열(≥38°C) 간격 약 ${lastGap.toFixed(1)}시간`;
  }

  return {
    latest,
    latestElapsed: latest ? fmtElapsed(nowMs - latest.ms) : null,
    latestClass: latest ? classifyTemp(latest.tempC) : null,
    recent48,
    maxTemp48,
    spikeCount48: spikes.length,
    intervalText,
  };
}
