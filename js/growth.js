// 2017 소아청소년 성장도표 (0~35개월 WHO Child Growth Standards / 36~144개월 한국 소아청소년 표준) LMS 백분위수 및 성장곡선 엔진
import { ageMonthsOn, diffDaysISO } from './schedule.js';

// 각 행: [월령, L, M, S]
// 0~35개월: WHO 공식 Child Growth Standards / 36~144개월: 2017 소아청소년 성장도표 기준점 선형 보간
const LMS_TABLES = {
  F: {
    height: [
      [0, 1, 49.1477, 0.0379], [1, 1, 53.6872, 0.0364], [2, 1, 57.0673, 0.03568],
      [3, 1, 59.8029, 0.0352], [4, 1, 62.0899, 0.03486], [6, 1, 65.7311, 0.03448],
      [9, 1, 70.1435, 0.03452], [12, 1, 74.0150, 0.03479], [15, 1, 77.5099, 0.03517],
      [18, 1, 80.7079, 0.03554], [24, 1, 86.4153, 0.03734], [30, 1, 90.6922, 0.0378],
      [35, 1, 94.38, 0.0381], [36, 1.02, 95.18, 0.0385], [42, 0.98, 98.85, 0.0392],
      [48, 0.95, 102.50, 0.0398], [54, 0.92, 105.60, 0.0402], [60, 0.90, 108.90, 0.0408],
      [66, 0.88, 112.10, 0.0413], [72, 0.86, 115.20, 0.0418], [84, 0.85, 121.20, 0.0428],
      [96, 0.85, 127.10, 0.0440], [108, 0.88, 133.20, 0.0455], [120, 0.95, 139.60, 0.0468],
      [132, 1.05, 146.20, 0.0455], [144, 1.12, 152.00, 0.0425],
    ],
    weight: [
      [0, 0.3809, 3.2322, 0.14171], [1, 0.1714, 4.1873, 0.13724], [2, 0.0962, 5.1282, 0.13000],
      [3, 0.0402, 5.8458, 0.12619], [4, -0.0050, 6.4237, 0.12402], [6, -0.0756, 7.2970, 0.12204],
      [9, -0.1496, 8.2254, 0.12176], [12, -0.2024, 8.9481, 0.12268], [15, -0.2428, 9.6008, 0.12388],
      [18, -0.2756, 10.2315, 0.12500], [24, -0.3168, 11.4775, 0.12653], [30, -0.3260, 12.6900, 0.12880],
      [35, -0.3270, 13.7000, 0.13080], [36, -0.45, 13.95, 0.1260], [42, -0.52, 15.05, 0.1310],
      [48, -0.60, 16.10, 0.1360], [54, -0.68, 17.20, 0.1415], [60, -0.75, 18.35, 0.1475],
      [66, -0.80, 19.55, 0.1535], [72, -0.85, 20.80, 0.1600], [84, -0.88, 23.50, 0.1730],
      [96, -0.85, 26.60, 0.1860], [108, -0.78, 30.20, 0.1960], [120, -0.68, 34.50, 0.2020],
      [132, -0.55, 39.40, 0.1980], [144, -0.42, 44.20, 0.1880],
    ],
    head: [
      [0, 1, 33.8787, 0.03496], [1, 1, 36.5463, 0.03301], [2, 1, 38.2521, 0.03192],
      [3, 1, 39.5328, 0.03141], [4, 1, 40.5817, 0.03112], [6, 1, 42.1995, 0.03087],
      [9, 1, 43.8318, 0.03056], [12, 1, 44.8965, 0.03027], [15, 1, 45.6915, 0.03000],
      [18, 1, 46.3222, 0.02977], [24, 1, 47.1822, 0.02957], [30, 1, 47.9100, 0.02935],
      [35, 1, 48.4200, 0.02915], [36, 1, 48.55, 0.0285], [42, 1, 49.08, 0.0282],
      [48, 1, 49.55, 0.0280], [54, 1, 49.95, 0.0278], [60, 1, 50.32, 0.0276],
      [66, 1, 50.65, 0.0275], [72, 1, 50.95, 0.0275],
    ],
    bmi: [
      [24, -0.58, 15.68, 0.084], [30, -0.65, 15.52, 0.084], [36, -0.80, 15.42, 0.083],
      [42, -0.95, 15.36, 0.085], [48, -1.10, 15.32, 0.088], [54, -1.20, 15.29, 0.092],
      [60, -1.28, 15.28, 0.097], [66, -1.35, 15.32, 0.103], [72, -1.40, 15.40, 0.109],
      [84, -1.42, 15.68, 0.120], [96, -1.38, 16.15, 0.130], [108, -1.30, 16.78, 0.138],
      [120, -1.18, 17.55, 0.143], [132, -1.05, 18.40, 0.145], [144, -0.92, 19.25, 0.144],
    ],
  },
  M: {
    height: [
      [0, 1, 49.8842, 0.03795], [1, 1, 54.7244, 0.03557], [2, 1, 58.4249, 0.03424],
      [3, 1, 61.4292, 0.03328], [4, 1, 63.8860, 0.03257], [6, 1, 67.6236, 0.03165],
      [9, 1, 71.9687, 0.03117], [12, 1, 75.7488, 0.03137], [18, 1, 82.2587, 0.03250],
      [24, 1, 87.8161, 0.03479], [36, 1, 96.10, 0.0378], [48, 0.98, 103.50, 0.0392],
      [60, 0.95, 110.00, 0.0402], [72, 0.92, 116.30, 0.0412], [84, 0.90, 122.40, 0.0422],
      [96, 0.88, 128.30, 0.0435], [108, 0.88, 134.00, 0.0448], [120, 0.90, 139.80, 0.0462],
      [132, 0.95, 145.80, 0.0480], [144, 1.02, 152.50, 0.0495],
    ],
    weight: [
      [0, 0.3487, 3.3464, 0.14602], [1, 0.2297, 4.4709, 0.13395], [2, 0.1970, 5.5675, 0.12385],
      [3, 0.1738, 6.3762, 0.11727], [4, 0.1553, 7.0023, 0.11316], [6, 0.1257, 7.9340, 0.10865],
      [9, 0.0890, 8.9014, 0.10665], [12, 0.0568, 9.6479, 0.10691], [18, 0.0010, 10.9385, 0.10889],
      [24, -0.0460, 12.1515, 0.11170], [36, -0.45, 14.55, 0.1220], [48, -0.62, 16.65, 0.1330],
      [60, -0.75, 18.95, 0.1460], [72, -0.85, 21.45, 0.1600], [84, -0.90, 24.30, 0.1760],
      [96, -0.88, 27.60, 0.1900], [108, -0.82, 31.40, 0.2000], [120, -0.72, 35.80, 0.2060],
      [132, -0.60, 40.80, 0.2080], [144, -0.48, 46.50, 0.2040],
    ],
    head: [
      [0, 1, 34.4618, 0.03686], [2, 1, 39.1285, 0.03107], [4, 1, 41.6316, 0.02968],
      [6, 1, 43.3306, 0.02916], [9, 1, 44.9776, 0.02875], [12, 1, 46.0551, 0.02848],
      [18, 1, 47.3725, 0.02819], [24, 1, 48.2500, 0.02811], [36, 1, 49.45, 0.0278],
      [48, 1, 50.35, 0.0275], [60, 1, 51.05, 0.0273], [72, 1, 51.60, 0.0272],
    ],
    bmi: [
      [24, -0.60, 16.02, 0.081], [36, -0.85, 15.72, 0.081], [48, -1.10, 15.56, 0.086],
      [60, -1.30, 15.52, 0.096], [72, -1.42, 15.65, 0.109], [84, -1.45, 15.98, 0.122],
      [96, -1.40, 16.50, 0.134], [108, -1.30, 17.20, 0.144], [120, -1.18, 18.02, 0.150],
      [132, -1.05, 18.88, 0.152], [144, -0.92, 19.72, 0.150],
    ],
  },
};

// 표준정규분포 CDF (Abramowitz & Stegun 7.1.26)
function normCdf(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

const Z_FOR_PCT = {
  5: -1.64485,
  25: -0.67449,
  50: 0,
  75: 0.67449,
  95: 1.64485,
};

function interpolateLMS(sex, metric, months) {
  const table = LMS_TABLES[sex === 'M' ? 'M' : 'F']?.[metric];
  if (!table || !table.length) return null;
  if (months < table[0][0] - 0.5 || months > table[table.length - 1][0] + 6) return null;
  if (months <= table[0][0]) return { L: table[0][1], M: table[0][2], S: table[0][3] };
  if (months >= table[table.length - 1][0]) {
    const last = table[table.length - 1];
    return { L: last[1], M: last[2], S: last[3] };
  }
  // 35->36개월 경계(WHO 누운키 -> 한국 선키)는 섞지 않고 해당 기준을 그대로 사용
  for (let i = 0; i < table.length - 1; i += 1) {
    const [m0, l0, mu0, s0] = table[i];
    const [m1, l1, mu1, s1] = table[i + 1];
    if (months >= m0 && months <= m1) {
      if (m0 === 35 && m1 === 36) {
        return months < 36 ? { L: l0, M: mu0, S: s0 } : { L: l1, M: mu1, S: s1 };
      }
      const r = (months - m0) / (m1 - m0);
      return {
        L: l0 + (l1 - l0) * r,
        M: mu0 + (mu1 - mu0) * r,
        S: s0 + (s1 - s0) * r,
      };
    }
  }
  return null;
}

export function calcPercentile(sex, metric, months, val) {
  const v = Number(val);
  if (!v || v <= 0) return null;
  const lms = interpolateLMS(sex, metric, months);
  if (!lms) return null;
  const { L, M, S } = lms;
  const z = Math.abs(L) < 1e-6 ? Math.log(v / M) / S : (Math.pow(v / M, L) - 1) / (L * S);
  const clampedZ = Math.max(-4, Math.min(4, z));
  const pct = Math.round(normCdf(clampedZ) * 100);
  return { z: Number(z.toFixed(2)), pct: Math.max(1, Math.min(99, pct)), median: Number(M.toFixed(1)) };
}

export function valueAtPercentile(sex, metric, months, pctKey) {
  const lms = interpolateLMS(sex, metric, months);
  if (!lms) return null;
  const z = Z_FOR_PCT[pctKey] ?? 0;
  const { L, M, S } = lms;
  const val = Math.abs(L) < 1e-6 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L);
  return Number(val.toFixed(2));
}

export function enrichGrowthRows(child, rows) {
  const sorted = [...rows]
    .filter((r) => !r.deleted && r.childId === child.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  return sorted.map((r, idx) => {
    const months = Number(ageMonthsOn(child.birthDate, r.date).toFixed(1));
    const hVal = Number(r.heightCm) || null;
    const wVal = Number(r.weightKg) || null;
    const hcVal = Number(r.headCm) || null;
    const bmiVal = r.bmi ? Number(r.bmi) : (hVal && wVal && months >= 24 ? Number((wVal / Math.pow(hVal / 100, 2)).toFixed(1)) : null);

    const hCalc = hVal ? calcPercentile(child.sex, 'height', months, hVal) : null;
    const wCalc = wVal ? calcPercentile(child.sex, 'weight', months, wVal) : null;
    const hcCalc = hcVal ? calcPercentile(child.sex, 'head', months, hcVal) : null;
    const bmiCalc = bmiVal ? calcPercentile(child.sex, 'bmi', months, bmiVal) : null;

    // 공식 검진 결과통보서 백분위수가 기록되어 있으면 우선 사용
    const hPct = r.officialPct?.height ?? hCalc?.pct ?? null;
    const wPct = r.officialPct?.weight ?? wCalc?.pct ?? null;
    const hcPct = r.officialPct?.head ?? hcCalc?.pct ?? null;
    const bmiPct = r.officialPct?.bmi ?? bmiCalc?.pct ?? null;

    // 직전 측정 대비 변화 및 연간 성장속도(cm/yr)
    let heightVelocity = null;
    let deltaH = null;
    let deltaW = null;
    if (idx > 0) {
      const prev = sorted[idx - 1];
      const dtDays = diffDaysISO(prev.date, r.date);
      if (hVal && prev.heightCm) {
        deltaH = Number((hVal - Number(prev.heightCm)).toFixed(1));
        if (dtDays >= 60) heightVelocity = Number(((deltaH / dtDays) * 365.25).toFixed(1));
      }
      if (wVal && prev.weightKg) {
        deltaW = Number((wVal - Number(prev.weightKg)).toFixed(2));
      }
    }

    return {
      ...r,
      months,
      bmiCalcVal: bmiVal,
      pct: { height: hPct, weight: wPct, head: hcPct, bmi: bmiPct },
      z: { height: hCalc?.z, weight: wCalc?.z, head: hcCalc?.z, bmi: bmiCalc?.z },
      deltaH,
      deltaW,
      heightVelocity,
    };
  });
}

export function buildGrowthReferenceCurve(sex, metric, maxMonth = 72) {
  const startM = metric === 'bmi' ? 24 : 0;
  const endM = metric === 'head' ? Math.min(72, maxMonth) : Math.max(startM + 12, maxMonth);
  const step = endM <= 36 ? 1 : 2;
  const xs = [];
  for (let m = startM; m <= endM; m += step) xs.push(m);
  if (xs[xs.length - 1] !== endM) xs.push(endM);

  const series = (p) => xs.map((m) => ({ x: m, y: valueAtPercentile(sex, metric, m, p) })).filter((pt) => pt.y !== null);
  return {
    p5: series(5),
    p25: series(25),
    p50: series(50),
    p75: series(75),
    p95: series(95),
  };
}
