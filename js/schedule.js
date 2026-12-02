// 질병관리청(KDCA) 어린이 국가예방접종(NIP) 표준일정 및 국민건강보험공단 영유아 건강검진 산출 엔진

/* ---------- 순수 ISO 날짜 유틸 (타임존 밀림 방지) ---------- */
export function parseISO(s) {
  if (!s || typeof s !== 'string') return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export function fmtISO(dt) {
  return dt.toISOString().slice(0, 10);
}

export function addDaysISO(iso, days) {
  const dt = parseISO(iso);
  if (!dt) return '';
  dt.setUTCDate(dt.getUTCDate() + days);
  return fmtISO(dt);
}

export function addMonthsISO(iso, months) {
  const dt = parseISO(iso);
  if (!dt) return '';
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth();
  const d = dt.getUTCDate();
  const targetMonth = m + months;
  const res = new Date(Date.UTC(y, targetMonth, 1));
  const maxDay = new Date(Date.UTC(res.getUTCFullYear(), res.getUTCMonth() + 1, 0)).getUTCDate();
  res.setUTCDate(Math.min(d, maxDay));
  return fmtISO(res);
}

export function diffDaysISO(fromIso, toIso) {
  const a = parseISO(fromIso);
  const b = parseISO(toIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function ageMonthsOn(birthIso, refIso) {
  const d = diffDaysISO(birthIso, refIso);
  return d / 30.4375;
}

export function formatAgeLabel(birthIso, refIso) {
  const totalDays = diffDaysISO(birthIso, refIso);
  if (totalDays < 0) return '출생 전';
  if (totalDays < 60) return `생후 ${totalDays}일`;
  const b = parseISO(birthIso);
  const r = parseISO(refIso);
  let months = (r.getUTCFullYear() - b.getUTCFullYear()) * 12 + (r.getUTCMonth() - b.getUTCMonth());
  if (r.getUTCDate() < b.getUTCDate()) months -= 1;
  if (months < 36) return `생후 ${months}개월`;
  const years = Math.floor(months / 12);
  const remM = months % 12;
  return remM > 0 ? `만 ${years}세 ${remM}개월 (${months}개월)` : `만 ${years}세 (${months}개월)`;
}

/* ---------- 국민건강보험공단 영유아 건강검진 (일반 8회 + 구강 4회) ---------- */
export const CHECKUP_SPECS = [
  { code: 'gen1', type: 'general', order: 1, title: '1차 영유아 건강검진', ageLabel: '생후 14~35일', mode: 'days', s: 13, e: 34, kdst: false },
  { code: 'gen2', type: 'general', order: 2, title: '2차 영유아 건강검진', ageLabel: '생후 4~6개월', mode: 'months', s: 4, e: 6, kdst: false },
  { code: 'gen3', type: 'general', order: 3, title: '3차 영유아 건강검진', ageLabel: '생후 9~12개월', mode: 'months', s: 9, e: 12, kdst: true },
  { code: 'gen4', type: 'general', order: 4, title: '4차 영유아 건강검진', ageLabel: '생후 18~24개월 (2세)', mode: 'months', s: 18, e: 24, kdst: true },
  { code: 'den1', type: 'dental',  order: 1, title: '1차 영유아 구강검진', ageLabel: '생후 18~29개월 (2세)', mode: 'months', s: 18, e: 29, kdst: false },
  { code: 'gen5', type: 'general', order: 5, title: '5차 영유아 건강검진', ageLabel: '생후 30~36개월 (3세)', mode: 'months', s: 30, e: 36, kdst: true },
  { code: 'den2', type: 'dental',  order: 2, title: '2차 영유아 구강검진', ageLabel: '생후 30~41개월 (3세)', mode: 'months', s: 30, e: 41, kdst: false },
  { code: 'gen6', type: 'general', order: 6, title: '6차 영유아 건강검진', ageLabel: '생후 42~48개월 (4세)', mode: 'months', s: 42, e: 48, kdst: true },
  { code: 'den3', type: 'dental',  order: 3, title: '3차 영유아 구강검진', ageLabel: '생후 42~53개월 (4세)', mode: 'months', s: 42, e: 53, kdst: false },
  { code: 'gen7', type: 'general', order: 7, title: '7차 영유아 건강검진', ageLabel: '생후 54~60개월 (5세)', mode: 'months', s: 54, e: 60, kdst: true },
  { code: 'den4', type: 'dental',  order: 4, title: '4차 영유아 구강검진', ageLabel: '생후 54~65개월 (5세)', mode: 'months', s: 54, e: 65, kdst: false },
  { code: 'gen8', type: 'general', order: 8, title: '8차 영유아 건강검진', ageLabel: '생후 66~71개월 (6세)', mode: 'months71', s: 66, e: 71, kdst: true },
];

export function computeCheckupPeriod(birthDate, spec) {
  if (spec.mode === 'days') {
    return {
      periodStart: addDaysISO(birthDate, spec.s),
      periodEnd: addDaysISO(birthDate, spec.e),
    };
  }
  if (spec.mode === 'months71') {
    return {
      periodStart: addMonthsISO(birthDate, 66),
      periodEnd: addDaysISO(addMonthsISO(birthDate, 72), -1),
    };
  }
  return {
    periodStart: addMonthsISO(birthDate, spec.s),
    periodEnd: addDaysISO(addMonthsISO(birthDate, spec.e + 1), -1),
  };
}

export function buildChildCheckups(child, data, todayIso) {
  const savedMap = new Map(
    (data.checkups || [])
      .filter((r) => !r.deleted && r.childId === child.id)
      .map((r) => [r.code, r]),
  );

  return CHECKUP_SPECS.map((spec) => {
    const saved = savedMap.get(spec.code);
    const calc = computeCheckupPeriod(child.birthDate, spec);
    const periodStart = saved?.periodStart || calc.periodStart;
    const periodEnd = saved?.periodEnd || calc.periodEnd;

    let stateCode = 'upcoming'; // 'done' | 'open' | 'upcoming' | 'expired'
    if (saved?.status === 'done') {
      stateCode = 'done';
    } else if (saved?.status === 'expired' || todayIso > periodEnd) {
      stateCode = 'expired';
    } else if (todayIso >= periodStart && todayIso <= periodEnd) {
      stateCode = 'open';
    }

    const daysToStart = diffDaysISO(todayIso, periodStart);
    const daysToEnd = diffDaysISO(todayIso, periodEnd);

    return {
      kind: 'checkup',
      id: `${child.id}__${spec.code}`,
      childId: child.id,
      childName: child.shortName || child.name,
      code: spec.code,
      type: spec.type,
      order: spec.order,
      title: spec.title,
      ageLabel: spec.ageLabel,
      kdst: spec.kdst,
      periodStart,
      periodEnd,
      stateCode,
      urgent: stateCode === 'open' && daysToEnd <= 30,
      daysToStart,
      daysToEnd,
      date: saved?.date || '',
      clinic: saved?.clinic || '',
      doctor: saved?.doctor || '',
      result: saved?.result || '',
      memo: saved?.memo || '',
    };
  });
}

/* ---------- 질병관리청(KDCA) 어린이 국가예방접종(NIP) 표준 일정표 ---------- */
export function buildChildVaccinations(child, data, todayIso) {
  const opts = child.vaccOptions || {};
  const isHexa6 = opts.dtapCombo === 'hexa6';
  const isRv5 = opts.rotaType === 'rv5';
  const isLjev = opts.jevType === 'ljev';
  const b = child.birthDate;

  const savedMap = new Map(
    (data.vaccinations || [])
      .filter((r) => !r.deleted && r.childId === child.id)
      .map((r) => [`${r.code}__${r.dose}`, r]),
  );

  const mWindow = (mStart, mEnd) => ({
    startDate: mStart === 0 ? b : addMonthsISO(b, mStart),
    endDate: addDaysISO(addMonthsISO(b, mEnd + 1), -1),
  });

  const specs = [];

  // 1. 결핵 (BCG)
  specs.push({
    code: 'BCG', dose: 1, disease: '결핵', title: 'BCG 1회',
    ageLabel: '생후 4주 이내', startDate: b, endDate: addDaysISO(b, 30),
    nip: true, tip: '피내용(국가무료) 또는 경피용 중 1회 접종', sortMonth: 0.2,
  });

  // 2. B형간염 (HepB) - 6가 혼합(헥사심) vs 단독/5가 혼합 분기
  specs.push({
    code: 'HEPB', dose: 1, disease: 'B형간염', title: 'B형간염 1차',
    ageLabel: '출생 직후 (24시간 이내)', startDate: b, endDate: addDaysISO(b, 7),
    nip: true, tip: '출산 병원에서 출생 직후 단독 백신 접종', sortMonth: 0.0,
  });
  if (isHexa6) {
    specs.push({
      code: 'HEPB', dose: 2, disease: 'B형간염', title: 'B형간염 2차 (6가 헥사심 포함)',
      ageLabel: '생후 2개월 (헥사심 1차)', ...mWindow(2, 2),
      nip: true, comboGroup: '2m_hexa', tip: '6가 혼합백신(헥사심) 선택 시 생후 1개월 단독 접종을 건너뛰고 2·4·6개월에 접종 (산모 HBsAg 양성 제외)', sortMonth: 2.0,
    });
    specs.push({
      code: 'HEPB', dose: 3, disease: 'B형간염', title: 'B형간염 3차 (6가 헥사심 포함)',
      ageLabel: '생후 4개월 (헥사심 2차)', ...mWindow(4, 4),
      nip: true, comboGroup: '4m_hexa', tip: '6가 혼합백신(헥사심) 2차에 포함', sortMonth: 4.0,
    });
    specs.push({
      code: 'HEPB', dose: 4, disease: 'B형간염', title: 'B형간염 4차 (6가 헥사심 완료)',
      ageLabel: '생후 6개월 (헥사심 3차)', ...mWindow(6, 6),
      nip: true, comboGroup: '6m_hexa', tip: '6가 혼합백신(헥사심) 3차로 B형간염 완료', sortMonth: 6.0,
    });
  } else {
    specs.push({
      code: 'HEPB', dose: 2, disease: 'B형간염', title: 'B형간염 2차',
      ageLabel: '생후 1개월', ...mWindow(1, 1),
      nip: true, minDaysFromPrev: 28, tip: '1차 접종 후 최소 4주 간격', sortMonth: 1.0,
    });
    specs.push({
      code: 'HEPB', dose: 3, disease: 'B형간염', title: 'B형간염 3차',
      ageLabel: '생후 6개월', ...mWindow(6, 6),
      nip: true, minDaysFromPrev: 56, tip: '1차와 최소 16주 간격, 2차와 최소 8주 간격 (생후 24주 이후)', sortMonth: 6.0,
    });
  }

  // 3. DTaP (디프테리아·파상풍·백일해) 1~5차 + Tdap 6차
  const comboLabel = isHexa6 ? '6가 혼합(헥사심)' : '5가 혼합(펜탁심 등)';
  [
    { dose: 1, m: 2, grp: isHexa6 ? '2m_hexa' : '2m_penta' },
    { dose: 2, m: 4, grp: isHexa6 ? '4m_hexa' : '4m_penta', minDays: 28 },
    { dose: 3, m: 6, grp: isHexa6 ? '6m_hexa' : '6m_penta', minDays: 28 },
  ].forEach((x) => {
    specs.push({
      code: 'DTAP', dose: x.dose, disease: '디프테리아·파상풍·백일해',
      title: `DTaP ${x.dose}차 (${comboLabel})`,
      ageLabel: `생후 ${x.m}개월`, ...mWindow(x.m, x.m),
      nip: true, comboGroup: x.grp, minDaysFromPrev: x.minDays || 0,
      tip: '기초 1~3차는 동일 제조사 혼합백신으로 접종 권장 (최소 간격 4주)', sortMonth: x.m + 0.01,
    });
  });
  specs.push({
    code: 'DTAP', dose: 4, disease: '디프테리아·파상풍·백일해', title: 'DTaP 4차 (추가)',
    ageLabel: '생후 15~18개월', ...mWindow(15, 18),
    nip: true, minDaysFromPrev: 180, tip: 'DTaP 단독 백신 사용 (3차 접종 후 최소 6개월 경과 필수)', sortMonth: 15.0,
  });
  specs.push({
    code: 'DTAP', dose: 5, disease: '디프테리아·파상풍·백일해', title: 'DTaP 5차 (만 4~6세 추가)',
    ageLabel: '만 4~6세', ...mWindow(48, 83),
    nip: true, comboGroup: '4to6y_dtap_ipv', minDaysFromPrev: 180,
    tip: '폴리오(IPV) 4차와 동시접종 또는 4가 혼합백신(DTaP-IPV, 테트락심 등) 1회로 통합 접종 가능', sortMonth: 48.0,
  });
  specs.push({
    code: 'TDAP', dose: 6, disease: '파상풍·디프테리아·백일해', title: 'Tdap (또는 Td) 6차',
    ageLabel: '만 11~12세', ...mWindow(132, 155),
    nip: true, tip: '초등학교 6학년 전후 Tdap 추가접종 (이후 10년마다 성인 추가접종)', sortMonth: 132.0,
  });

  // 4. 폴리오 (IPV) 1~4차
  [
    { dose: 1, m: 2, grp: isHexa6 ? '2m_hexa' : '2m_penta' },
    { dose: 2, m: 4, grp: isHexa6 ? '4m_hexa' : '4m_penta', minDays: 28 },
    { dose: 3, m: 6, grp: isHexa6 ? '6m_hexa' : '6m_penta', minDays: 28 },
  ].forEach((x) => {
    specs.push({
      code: 'IPV', dose: x.dose, disease: '폴리오(소아마비)',
      title: `폴리오(IPV) ${x.dose}차 (${comboLabel})`,
      ageLabel: `생후 ${x.m}개월`, ...mWindow(x.m, x.m),
      nip: true, comboGroup: x.grp, minDaysFromPrev: x.minDays || 0,
      tip: `${comboLabel}에 포함되어 동시 접종됨`, sortMonth: x.m + 0.02,
    });
  });
  specs.push({
    code: 'IPV', dose: 4, disease: '폴리오(소아마비)', title: '폴리오(IPV) 4차 (만 4~6세 추가)',
    ageLabel: '만 4~6세', ...mWindow(48, 83),
    nip: true, comboGroup: '4to6y_dtap_ipv', minDaysFromPrev: 180,
    tip: 'DTaP 5차와 같은 날 접종하거나 DTaP-IPV 4가 혼합백신 1회로 완료 가능', sortMonth: 48.01,
  });

  // 5. b형 헤모필루스 인플루엔자 (Hib) 1~4차
  [
    { dose: 1, m: 2, grp: isHexa6 ? '2m_hexa' : '2m_penta' },
    { dose: 2, m: 4, grp: isHexa6 ? '4m_hexa' : '4m_penta', minDays: 28 },
    { dose: 3, m: 6, grp: isHexa6 ? '6m_hexa' : '6m_penta', minDays: 28 },
  ].forEach((x) => {
    specs.push({
      code: 'HIB', dose: x.dose, disease: 'b형 헤모필루스 인플루엔자',
      title: `Hib ${x.dose}차 (${comboLabel})`,
      ageLabel: `생후 ${x.m}개월`, ...mWindow(x.m, x.m),
      nip: true, comboGroup: x.grp, minDaysFromPrev: x.minDays || 0,
      tip: `${comboLabel}에 포함되어 동시 접종됨`, sortMonth: x.m + 0.03,
    });
  });
  specs.push({
    code: 'HIB', dose: 4, disease: 'b형 헤모필루스 인플루엔자', title: 'Hib 4차 (추가)',
    ageLabel: '생후 12~15개월', ...mWindow(12, 15),
    nip: true, minDaysFromPrev: 56, tip: '돌 직후 MMR 1차·수두·폐렴구균 4차와 묶어서 계획', sortMonth: 12.02,
  });

  // 6. 폐렴구균 단백결합백신 (PCV) 1~4차
  const pcvLabel = (opts.pcvType || 'pcv15').toUpperCase();
  [
    { dose: 1, m: 2 },
    { dose: 2, m: 4, minDays: 28 },
    { dose: 3, m: 6, minDays: 28 },
  ].forEach((x) => {
    specs.push({
      code: 'PCV', dose: x.dose, disease: '폐렴구균',
      title: `폐렴구균(${pcvLabel}) ${x.dose}차`,
      ageLabel: `생후 ${x.m}개월`, ...mWindow(x.m, x.m),
      nip: true, minDaysFromPrev: x.minDays || 0,
      tip: 'PCV13·PCV15·PCV20 중 시작 백신과 동일 계열 유지 권장', sortMonth: x.m + 0.04,
    });
  });
  specs.push({
    code: 'PCV', dose: 4, disease: '폐렴구균', title: `폐렴구균(${pcvLabel}) 4차 (추가)`,
    ageLabel: '생후 12~15개월', ...mWindow(12, 15),
    nip: true, minDaysFromPrev: 56, tip: '3차 접종 후 최소 8주 이상 경과 및 생후 12개월 이후 접종', sortMonth: 12.03,
  });

  // 7. 로타바이러스 (RV1 2회 vs RV5 3회)
  const rotaMax = isRv5 ? 3 : 2;
  const rotaLabel = isRv5 ? '로타텍(5가·3회)' : '로타릭스(2가·2회)';
  for (let d = 1; d <= rotaMax; d += 1) {
    const m = d * 2;
    specs.push({
      code: 'ROTA', dose: d, disease: '로타바이러스 감염증',
      title: `로타바이러스 ${d}차 (${rotaLabel})`,
      ageLabel: `생후 ${m}개월`, ...mWindow(m, m),
      nip: true, minDaysFromPrev: d > 1 ? 28 : 0,
      tip: '경구 투여 백신. 1차는 생후 14주 6일 이내 시작, 최종 차수는 생후 8개월 0일 이내 완료 필수', sortMonth: m + 0.05,
    });
  }

  // 8. MMR (홍역·유행성이하선염·풍진) 1~2차
  specs.push({
    code: 'MMR', dose: 1, disease: '홍역·유행성이하선염·풍진', title: 'MMR 1차',
    ageLabel: '생후 12~15개월', ...mWindow(12, 15),
    nip: true, tip: '생백신. 수두 1차와 같은 날 동시접종하지 않을 경우 최소 4주(28일) 간격 필요', sortMonth: 12.0,
  });
  specs.push({
    code: 'MMR', dose: 2, disease: '홍역·유행성이하선염·풍진', title: 'MMR 2차',
    ageLabel: '만 4~6세', ...mWindow(48, 83),
    nip: true, minDaysFromPrev: 28, tip: '취학 전 추가접종', sortMonth: 48.02,
  });

  // 9. 수두 (VAR) 1차 (NIP 필수) + 선택 2차(기접종 시 또는 전체 보기 시 표시)
  specs.push({
    code: 'VAR', dose: 1, disease: '수두', title: '수두(VAR) 1회',
    ageLabel: '생후 12~15개월', ...mWindow(12, 15),
    nip: true, tip: '생백신. MMR 1차와 동시접종 가능 (다른 날 접종 시 4주 간격 유지)', sortMonth: 12.01,
  });
  if (savedMap.has('VAR_OPT__1')) {
    specs.push({
      code: 'VAR_OPT', dose: 1, disease: '수두(선택 추가)', title: '수두 2차 (선택 추가접종)',
      ageLabel: '만 4~6세', ...mWindow(48, 83),
      nip: false, tip: '선택 추가접종 완료', sortMonth: 48.03,
    });
  }

  // 10. A형간염 (HepA) 1~2차
  const hepa1Saved = savedMap.get('HEPA__1');
  specs.push({
    code: 'HEPA', dose: 1, disease: 'A형간염', title: 'A형간염 1차',
    ageLabel: '생후 12~23개월', ...mWindow(12, 23),
    nip: true, tip: '돌 이후 시작, 1차 접종 최소 6개월 뒤 2차 접종', sortMonth: 12.5,
  });
  const hepa2Start = hepa1Saved?.date ? addMonthsISO(hepa1Saved.date, 6) : addMonthsISO(b, 18);
  specs.push({
    code: 'HEPA', dose: 2, disease: 'A형간염', title: 'A형간염 2차',
    ageLabel: '생후 18~35개월 (1차 후 6개월+)', startDate: hepa2Start, endDate: addDaysISO(addMonthsISO(b, 36), -1),
    nip: true, minDaysFromPrev: 180, tip: '1차 접종일로부터 최소 6개월 이상 간격 필수', sortMonth: 18.0,
  });

  // 11. 일본뇌염 (불활성화 사백신 5회 vs 약독화 생백신 2회)
  if (isLjev) {
    const j1 = savedMap.get('JEV__1');
    specs.push({
      code: 'JEV', dose: 1, disease: '일본뇌염', title: '일본뇌염 생백신 1차',
      ageLabel: '생후 12~23개월', ...mWindow(12, 23),
      nip: true, tip: '약독화 생백신은 총 2회로 종결 (사백신과 교차접종 불가)', sortMonth: 13.0,
    });
    specs.push({
      code: 'JEV', dose: 2, disease: '일본뇌염', title: '일본뇌염 생백신 2차 (완료)',
      ageLabel: '생후 24~35개월 (1차 12개월 후)',
      startDate: j1?.date ? addMonthsISO(j1.date, 12) : addMonthsISO(b, 24),
      endDate: addDaysISO(addMonthsISO(b, 36), -1),
      nip: true, minDaysFromPrev: 365, tip: '1차 접종 12개월 후 2차 접종으로 완료', sortMonth: 24.0,
    });
  } else {
    const j1 = savedMap.get('JEV__1');
    const j2 = savedMap.get('JEV__2');
    specs.push({
      code: 'JEV', dose: 1, disease: '일본뇌염', title: '일본뇌염 사백신 1차',
      ageLabel: '생후 12~23개월', ...mWindow(12, 23),
      nip: true, tip: '불활성화 백신(사백신)은 1~2차를 7~30일 간격으로 접종', sortMonth: 13.0,
    });
    specs.push({
      code: 'JEV', dose: 2, disease: '일본뇌염', title: '일본뇌염 사백신 2차',
      ageLabel: '1차 후 7~30일 간격 (12~24개월)',
      startDate: j1?.date ? addDaysISO(j1.date, 7) : addDaysISO(addMonthsISO(b, 12), 14),
      endDate: j1?.date ? addDaysISO(j1.date, 30) : addDaysISO(addMonthsISO(b, 24), -1),
      nip: true, minDaysFromPrev: 7, tip: '1차 접종 후 7~30일 사이에 2차 접종', sortMonth: 13.5,
    });
    specs.push({
      code: 'JEV', dose: 3, disease: '일본뇌염', title: '일본뇌염 사백신 3차',
      ageLabel: '2차 접종 12개월 후 (24~35개월)',
      startDate: j2?.date ? addMonthsISO(j2.date, 12) : addMonthsISO(b, 24),
      endDate: addDaysISO(addMonthsISO(b, 36), -1),
      nip: true, minDaysFromPrev: 330, tip: '2차 접종 12개월 후 3차 기초접종 완료', sortMonth: 24.0,
    });
    specs.push({
      code: 'JEV', dose: 4, disease: '일본뇌염', title: '일본뇌염 사백신 4차 (만 6세 추가)',
      ageLabel: '만 6세', ...mWindow(72, 83),
      nip: true, tip: '만 6세 추가접종', sortMonth: 72.0,
    });
    specs.push({
      code: 'JEV', dose: 5, disease: '일본뇌염', title: '일본뇌염 사백신 5차 (만 12세 추가)',
      ageLabel: '만 12세', ...mWindow(144, 155),
      nip: true, tip: '만 12세 최종 추가접종', sortMonth: 144.0,
    });
  }

  // 12. HPV (사람유두종바이러스, 여아 만 11~12세 NIP 무료 2회)
  if (child.sex === 'F') {
    const hpv1 = savedMap.get('HPV__1');
    specs.push({
      code: 'HPV', dose: 1, disease: '사람유두종바이러스(HPV)', title: 'HPV 1차',
      ageLabel: '만 11~12세', ...mWindow(132, 155),
      nip: true, tip: '국가 무료 지원 (1차 접종 6개월 후 2차 접종)', sortMonth: 132.1,
    });
    specs.push({
      code: 'HPV', dose: 2, disease: '사람유두종바이러스(HPV)', title: 'HPV 2차',
      ageLabel: '1차 접종 6개월 후',
      startDate: hpv1?.date ? addMonthsISO(hpv1.date, 6) : addMonthsISO(b, 138),
      endDate: addDaysISO(addMonthsISO(b, 162), -1),
      nip: true, minDaysFromPrev: 150, tip: '1차 접종 후 최소 5~6개월 간격', sortMonth: 138.1,
    });
  }

  // 상태 판별
  return specs.map((sp) => {
    const saved = savedMap.get(`${sp.code}__${sp.dose}`);
    let stateCode = 'upcoming'; // 'done' | 'open' | 'overdue' | 'upcoming'
    if (saved?.status === 'done') {
      stateCode = 'done';
    } else if (todayIso > sp.endDate) {
      // 예방접종은 검진과 달리 시기가 지나도 따라잡기(지연 접종) 가능 (단 로타는 8개월 제한)
      stateCode = sp.code === 'ROTA' && ageMonthsOn(b, todayIso) > 8.1 ? 'expired' : 'overdue';
    } else if (todayIso >= sp.startDate) {
      stateCode = 'open';
    }

    return {
      kind: 'vacc',
      id: `${child.id}__${sp.code}__${sp.dose}`,
      childId: child.id,
      childName: child.shortName || child.name,
      ...sp,
      stateCode,
      daysToStart: diffDaysISO(todayIso, sp.startDate),
      daysToEnd: diffDaysISO(todayIso, sp.endDate),
      date: saved?.date || '',
      vaccineName: saved?.vaccineName || '',
      clinic: saved?.clinic || '',
      memo: saved?.memo || '',
    };
  }).sort((a, b) => a.sortMonth - b.sortMonth);
}

/* ---------- 절기 인플루엔자(독감) 상태 계산 ---------- */
export function currentFluSeason(todayIso) {
  const [y, m] = todayIso.split('-').map(Number);
  // 7월 기준 새 절기 전환 (예: 2026-09 ~ 2027-04 => '2026-2027')
  const startYear = m >= 7 ? y : y - 1;
  return {
    season: `${startYear}-${startYear + 1}`,
    label: `${startYear}~${startYear + 1} 절기 인플루엔자(독감)`,
    windowStart: `${startYear}-09-20`,
    windowEnd: `${startYear + 1}-04-30`,
  };
}

export function buildFluSeasonStatus(child, data, todayIso) {
  const flu = currentFluSeason(todayIso);
  const sixMonthDate = addMonthsISO(child.birthDate, 6);
  const eligible = sixMonthDate <= flu.windowEnd;
  if (!eligible) return null;

  // 과거 누적 독감 접종 수 확인 (만 9세 미만 첫 접종 해에는 4주 간격 2회 필요)
  const ageYears = diffDaysISO(child.birthDate, todayIso) / 365.25;
  const pastCount = (data.vaccinations || []).filter((v) => !v.deleted && v.childId === child.id && v.code === 'FLU').length
    + (data.fluLogs || []).filter((f) => !f.deleted && f.childId === child.id && f.season < flu.season && f.status === 'done').length;

  // child1(2021년생)은 이미 과거 3회 접종 완료, 생후 6~24개월 영아는 기본 2회 대상
  const needsTwoDoses = ageYears < 9 && pastCount < 2 && ageMonthsOn(child.birthDate, todayIso) < 24;
  const totalDoses = needsTwoDoses ? 2 : 1;

  const doses = [];
  for (let d = 1; d <= totalDoses; d += 1) {
    const id = `${child.id}__FLU_${flu.season}__${d}`;
    const saved = (data.fluLogs || []).find((x) => !x.deleted && x.id === id);
    const start = sixMonthDate > flu.windowStart ? sixMonthDate : flu.windowStart;
    doses.push({
      id,
      childId: child.id,
      season: flu.season,
      dose: d,
      totalDoses,
      title: totalDoses === 2 ? `${flu.label} ${d}차 (첫 해 4주 간격 2회)` : `${flu.label} (연 1회)`,
      startDate: start,
      endDate: flu.windowEnd,
      status: saved?.status === 'done' ? 'done' : 'pending',
      date: saved?.date || '',
      clinic: saved?.clinic || '',
    });
  }
  return { ...flu, totalDoses, doses };
}

/* ---------- 혼합백신 원클릭 묶음 정의 ---------- */
export const COMBO_BUNDLES = {
  '2m_hexa': { label: '생후 2개월 6가 혼합(헥사심) 1차 일괄 완료', vaccineName: '헥사심(DTaP-IPV-Hib-HepB)', items: [['DTAP', 1], ['IPV', 1], ['HIB', 1], ['HEPB', 2]] },
  '4m_hexa': { label: '생후 4개월 6가 혼합(헥사심) 2차 일괄 완료', vaccineName: '헥사심(DTaP-IPV-Hib-HepB)', items: [['DTAP', 2], ['IPV', 2], ['HIB', 2], ['HEPB', 3]] },
  '6m_hexa': { label: '생후 6개월 6가 혼합(헥사심) 3차 일괄 완료', vaccineName: '헥사심(DTaP-IPV-Hib-HepB)', items: [['DTAP', 3], ['IPV', 3], ['HIB', 3], ['HEPB', 4]] },
  '2m_penta': { label: '생후 2개월 5가 혼합 1차 일괄 완료', vaccineName: '5가 혼합(DTaP-IPV/Hib)', items: [['DTAP', 1], ['IPV', 1], ['HIB', 1]] },
  '4m_penta': { label: '생후 4개월 5가 혼합 2차 일괄 완료', vaccineName: '5가 혼합(DTaP-IPV/Hib)', items: [['DTAP', 2], ['IPV', 2], ['HIB', 2]] },
  '6m_penta': { label: '생후 6개월 5가 혼합 3차 일괄 완료', vaccineName: '5가 혼합(DTaP-IPV/Hib)', items: [['DTAP', 3], ['IPV', 3], ['HIB', 3]] },
  '4to6y_dtap_ipv': { label: '만 4~6세 DTaP 5차 + 폴리오 4차 일괄 완료', vaccineName: 'DTaP 5차 + IPV 4차 (또는 테트락심)', items: [['DTAP', 5], ['IPV', 4]] },
};
