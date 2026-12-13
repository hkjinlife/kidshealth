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

  // 코감기 시럽(콜대원 노즈에스): 24시간 누적(최대 4회)은 24h 추적하되, 상단 알람 바는 6시간 경과 시 자동 해제
  const noseSpec = ANTIPYRETICS.find((a) => a.key === 'nose_s');
  const noseDose = noseSpec ? calcDrugDose(noseSpec, w, childBirthDate, todayIso) : { maxDailyMl: 20 };
  const noseLogs = logs.filter((m) => m.drugKey === 'nose_s' || m.group === 'RHINITIS');
  const nose24 = recent24.filter((m) => m.drugKey === 'nose_s' || m.group === 'RHINITIS');
  const lastNose = noseLogs[0] || null;
  const noseMl24 = Number(nose24.reduce((s, m) => s + (Number(m.doseMl) || 0), 0).toFixed(1));
  const noseMaxDailyMl = noseDose.maxDailyMl || 20;
  let nose = {
    hasRecent: false,
    count24: nose24.length,
    ml24: noseMl24,
    maxDoses: 4,
    maxDailyMl: noseMaxDailyMl,
    limitReached: nose24.length >= 4 || noseMl24 >= noseMaxDailyMl,
  };
  if (lastNose) {
    const nElapsed = nowMs - lastNose.ms;
    const nNextAt = lastNose.ms + 4 * 3600 * 1000;
    nose = {
      ...nose,
      hasRecent: nElapsed >= 0 && nElapsed < ACTIVE_ALARM_MS,
      last: lastNose,
      atHm: fmtHM(lastNose.ms),
      elapsedLabel: fmtElapsed(nElapsed),
      sameReady: nowMs >= nNextAt,
      sameTimeLabel: fmtHM(nNextAt),
      sameRemainLabel: fmtRemain(nNextAt - nowMs),
    };
  }

  // 최근 6시간 내 복용한 해열제만 상단 약물 알람 바로 표시 (6시간이 지나면 자동으로 사라짐)
  const seenKeys = new Set();
  const activeAntipyretics = [];
  feverActive6.forEach((m) => {
    const dSpec = specOf(m);
    if (seenKeys.has(dSpec.key)) return;
    seenKeys.add(dSpec.key);

    const dElapsed = nowMs - m.ms;
    const groupLast = feverActive6.find((x) => specOf(x).group === dSpec.group) || m;
    const minHours = dSpec.minSameIntervalHours || dSpec.sameIntervalHours;
    const dRecAt = groupLast.ms + dSpec.sameIntervalHours * 3600 * 1000;
    const dMinAt = groupLast.ms + minHours * 3600 * 1000;
    const sameReady = nowMs >= dRecAt;
    const sameCaution = !sameReady && nowMs >= dMinAt;

    const maxDoses = dSpec.maxDailyDoses || (dSpec.group === 'APAP' ? 5 : 4);
    const count24 = dSpec.group === 'APAP' ? apapCount24 : nsaidCount24;
    const drugMl24 = Number(
      fever24.filter((x) => specOf(x).key === dSpec.key).reduce((s, x) => s + (Number(x.doseMl) || 0), 0).toFixed(1),
    );
    const maxDailyMl = Number((calcEffectiveMaxDailyMg(dSpec, w) / dSpec.concMgPerMl).toFixed(1));
    const mixedNsaid24 = dSpec.group === 'NSAID' && nsaidKeys24.size > 1;
    const groupPct24 = dSpec.group === 'APAP' ? apapPct : nsaidPct;
    const limitReached = count24 >= maxDoses || groupPct24 >= 100;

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
    });
  });

  // 마지막 해열제 복용 후 6시간이 지나면 상단 교차·동일 타이머 알람도 자동 초기화
  const last = feverActive6[0] || null;
  if (!last) {
    return {
      hasRecent: nose.hasRecent,
      last: null,
      activeAntipyretics: [],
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

  // 교차복용 가능 시각: 직전 해열제 + 2시간을 기본으로 하되, 반대 계열을 이전에 먹였다면 최소 안전 간격(4시간)만 함께 충족하면 가능
  const oppLast = feverActive6.find((m) => specOf(m).group !== spec.group);
  const oppSpec = oppLast ? specOf(oppLast) : null;
  const oppMinReadyMs = oppLast && oppSpec
    ? oppLast.ms + (oppSpec.minSameIntervalHours || 4) * 3600 * 1000
    : 0;

  const baseCrossMs = last.ms + spec.crossIntervalHours * 3600 * 1000;
  const crossAtMs = Math.max(baseCrossMs, oppMinReadyMs);
  const crossMinAtMs = crossAtMs;
  const crossReady = nowMs >= crossAtMs;
  const crossCaution = false;

  const minSameHours = spec.minSameIntervalHours || spec.sameIntervalHours;
  const sameAtMs = last.ms + spec.sameIntervalHours * 3600 * 1000;
  const sameMinAtMs = last.ms + minSameHours * 3600 * 1000;
  const sameReady = nowMs >= sameAtMs;
  const sameCaution = !sameReady && nowMs >= sameMinAtMs;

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
    nose,
    spec,
    elapsedLabel: fmtElapsed(elapsedMs),
    crossReady,
    crossCaution,
    crossTimeLabel: fmtHM(crossAtMs),
    crossRemainLabel: fmtRemain(crossAtMs - nowMs),
    crossMinTimeLabel: fmtHM(crossMinAtMs),
    crossGroupName,
    sameReady,
    sameCaution,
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
