// 발열 분석, 체중 기반 해열제 정밀 용량 산출 및 단독·교차복용 안전 타이머 엔진
import { ageMonthsOn } from './schedule.js';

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
    sameIntervalHours: 4,
    crossIntervalHours: 2,
    minAgeMonths: 4,
    note: '4~6시간 간격, 하루 최대 5회 (75mg/kg/일 이내)',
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
    crossIntervalHours: 2,
    minAgeMonths: 6,
    note: '6~8시간 간격 (생후 6개월 이상). 맥시부펜과 교차복용 금지!',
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
    sameIntervalHours: 4,
    crossIntervalHours: 2,
    minAgeMonths: 6,
    note: '4~6시간 간격 (생후 6개월 이상). 부루펜·이부펜과 교차복용 금지!',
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
    };
  }

  const minMl = (w * spec.minMgKg) / spec.concMgPerMl;
  const recMlRaw = (w * spec.recMgKg) / spec.concMgPerMl;
  const maxMl = (w * spec.maxMgKg) / spec.concMgPerMl;
  // 실제 복용 편의상 0.5mL 또는 0.1mL 단위 반올림 (1회 최대용량 내)
  const recMl = Math.min(maxMl, Math.round(recMlRaw * 10) / 10);
  const maxDailyMg = Math.min(spec.maxDailyMgAbs, w * spec.maxDailyMgKg);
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

export function analyzeMedicationStatus(childId, medLogs, weightKg, nowMs = Date.now()) {
  const logs = (medLogs || [])
    .filter((m) => !m.deleted && m.childId === childId && m.at)
    .map((m) => ({ ...m, ms: new Date(m.at).getTime() }))
    .filter((m) => !Number.isNaN(m.ms))
    .sort((a, b) => b.ms - a.ms);

  // 최근 24시간 계열별 누적량 (해열제 APAP/NSAID vs 코감기 시럽 RHINITIS 분리 집계)
  const since24h = nowMs - 24 * 3600 * 1000;
  const recent24 = logs.filter((m) => m.ms >= since24h);

  const apap24Mg = recent24.filter((m) => m.group === 'APAP').reduce((s, m) => s + (Number(m.doseMg) || 0), 0);
  const nsaid24Mg = recent24.filter((m) => m.group === 'NSAID').reduce((s, m) => s + (Number(m.doseMg) || 0), 0);
  const w = Number(weightKg) || 10;
  const apapPct = Math.round((apap24Mg / Math.min(4000, w * 75)) * 100);
  const nsaidPct = Math.round(recent24.filter((m) => m.group === 'NSAID').reduce((sum, m) => {
    const spec = ANTIPYRETICS.find((a) => a.key === m.drugKey) || ANTIPYRETICS[2];
    const maxMg = Math.min(spec.maxDailyMgAbs, w * spec.maxDailyMgKg);
    return sum + ((Number(m.doseMg) || 0) / maxMg) * 100;
  }, 0));

  // 코감기 시럽(콜대원 노즈에스) 독립 타이머 및 24시간 횟수(최대 4회) 추적
  const noseLogs = logs.filter((m) => m.drugKey === 'nose_s' || m.group === 'RHINITIS');
  const nose24 = recent24.filter((m) => m.drugKey === 'nose_s' || m.group === 'RHINITIS');
  const lastNose = noseLogs[0] || null;
  let nose = {
    hasRecent: false,
    count24: nose24.length,
    ml24: Number(nose24.reduce((s, m) => s + (Number(m.doseMl) || 0), 0).toFixed(1)),
    maxDoses: 4,
  };
  if (lastNose) {
    const nElapsed = nowMs - lastNose.ms;
    const nNextAt = lastNose.ms + 4 * 3600 * 1000;
    nose = {
      ...nose,
      hasRecent: nElapsed <= 24 * 3600 * 1000,
      last: lastNose,
      atHm: fmtHM(lastNose.ms),
      elapsedLabel: fmtElapsed(nElapsed),
      sameReady: nowMs >= nNextAt,
      sameTimeLabel: fmtHM(nNextAt),
      sameRemainLabel: fmtRemain(nNextAt - nowMs),
    };
  }

  // 해열제 교차·동일 타이머 및 약물별 경과시간은 해열제(APAP / NSAID) 기록 기준으로 계산
  const isFeverMed = (m) => m.group === 'APAP' || m.group === 'NSAID' || (!m.group && m.drugKey !== 'nose_s');
  const feverMedLogs = logs.filter(isFeverMed);
  const fever24 = recent24.filter(isFeverMed);

  // 최근 24시간 내 복용한 해열제 종류별(🔴/🔵/🟣) 경과 시간 및 동일약 재복용 타이머 (최신 복용순)
  const seenKeys = new Set();
  const activeAntipyretics = [];
  fever24.forEach((m) => {
    const dSpec = ANTIPYRETICS.find((a) => a.key === m.drugKey) || ANTIPYRETICS[0];
    if (seenKeys.has(dSpec.key)) return;
    seenKeys.add(dSpec.key);
    const dElapsed = nowMs - m.ms;
    const dSameAt = m.ms + dSpec.sameIntervalHours * 3600 * 1000;
    const count24 = fever24.filter((x) => (x.drugKey || 'apap') === dSpec.key).length;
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
      sameIntervalHours: dSpec.sameIntervalHours,
      sameReady: nowMs >= dSameAt,
      sameTimeLabel: fmtHM(dSameAt),
      sameRemainLabel: fmtRemain(dSameAt - nowMs),
      count24,
    });
  });

  const last = feverMedLogs[0] || null;
  if (!last) {
    return {
      hasRecent: nose.hasRecent,
      last: null,
      activeAntipyretics: [],
      nose,
      apap24Mg: Math.round(apap24Mg),
      nsaid24Mg: Math.round(nsaid24Mg),
      apapPct,
      nsaidPct,
    };
  }

  const spec = ANTIPYRETICS.find((a) => a.key === last.drugKey) || ANTIPYRETICS[0];
  const elapsedMs = nowMs - last.ms;

  // 반대 계열을 이전에 이미 복용한 적이 있다면 그 계열의 최소 재복용 간격(4h/6h)도 함께 충족해야 교차 가능
  const oppLast = feverMedLogs.find((m) => {
    const mSpec = ANTIPYRETICS.find((a) => a.key === m.drugKey) || ANTIPYRETICS[0];
    return mSpec.group !== spec.group;
  });
  const oppSpec = oppLast ? (ANTIPYRETICS.find((a) => a.key === oppLast.drugKey) || ANTIPYRETICS[0]) : null;
  const oppReadyMs = oppLast && oppSpec ? oppLast.ms + oppSpec.sameIntervalHours * 3600 * 1000 : 0;

  const crossAtMs = Math.max(last.ms + spec.crossIntervalHours * 3600 * 1000, oppReadyMs);
  const sameAtMs = last.ms + spec.sameIntervalHours * 3600 * 1000;

  const crossGroupName = spec.group === 'APAP'
    ? '이부프로펜 또는 덱시부프로펜(맥시부펜) 중 1종'
    : '아세트아미노펜(챔프빨강·타이레놀) 계열만 가능';

  const forbiddenNotice = spec.group === 'NSAID'
    ? '주의: 이부프로펜(부루펜·챔프파랑)과 덱시부프로펜(맥시부펜)은 같은 NSAID 계열이므로 서로 교차복용하면 안 됩니다!'
    : '';

  return {
    hasRecent: elapsedMs <= 24 * 3600 * 1000 || nose.hasRecent,
    last,
    lastAtHm: fmtHM(last.ms),
    activeAntipyretics,
    nose,
    spec,
    elapsedLabel: fmtElapsed(elapsedMs),
    crossReady: nowMs >= crossAtMs,
    crossTimeLabel: fmtHM(crossAtMs),
    crossRemainLabel: fmtRemain(crossAtMs - nowMs),
    crossGroupName,
    sameReady: nowMs >= sameAtMs,
    sameTimeLabel: fmtHM(sameAtMs),
    sameRemainLabel: fmtRemain(sameAtMs - nowMs),
    forbiddenNotice,
    apap24Mg: Math.round(apap24Mg),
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
