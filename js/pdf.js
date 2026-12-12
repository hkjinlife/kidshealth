// 고해상도 그래프(체온·투약 추이, 2017 표준 성장곡선) + 전체 기록 표 일괄 PDF 생성 모듈
// 외부 폰트/서버 의존성 0% (네이티브 Canvas 고해상도 A4 렌더링 -> 표준 PDF 1.4 바이너리 패키징)
import { state, today, latestWeightKg } from './store.js';
import {
  formatAgeLabel, buildChildCheckups, buildChildVaccinations,
  buildFluSeasonStatus, ageMonthsOn,
} from './schedule.js';
import { enrichGrowthRows, buildGrowthReferenceCurve } from './growth.js';
import { classifyTemp, analyzeFeverSummary } from './fever.js';

const W_PT = 595.28; // A4 가로 (pt)
const H_PT = 841.89; // A4 세로 (pt)
const SCALE = 2.6;   // 약 187 DPI 고해상도 출력 (선명한 한글·그래프 및 적정 용량 균형)
const MARGIN = 36;
const CONTENT_W = W_PT - MARGIN * 2;
const BOTTOM_LIMIT = H_PT - 46;
const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", sans-serif';

function setFont(ctx, weight, sizePt) {
  ctx.font = `${weight} ${sizePt}px ${FONT_SANS}`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(ctx, text, maxW) {
  const s = String(text ?? '');
  if (!s) return '';
  if (ctx.measureText(s).width <= maxW) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${s.slice(0, mid)}…`).width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return `${s.slice(0, Math.max(1, lo))}…`;
}

class PdfDocBuilder {
  constructor(reportTitle) {
    this.reportTitle = reportTitle;
    this.pages = [];
    this.ctx = null;
    this.y = MARGIN;
    this.newPage(true);
  }

  newPage(isFirst = false) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W_PT * SCALE);
    canvas.height = Math.round(H_PT * SCALE);
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W_PT, H_PT);
    ctx.textBaseline = 'middle';

    // 상단 포인트 라인
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(0, 0, W_PT, 5);

    this.pages.push({ canvas, ctx });
    this.ctx = ctx;
    this.y = isFirst ? 28 : 30;

    if (!isFirst) {
      setFont(ctx, '700', 9.5);
      ctx.fillStyle = '#64748b';
      ctx.fillText(this.reportTitle, MARGIN, this.y);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(MARGIN, this.y + 12);
      ctx.lineTo(W_PT - MARGIN, this.y + 12);
      ctx.stroke();
      this.y += 24;
    }
  }

  ensureSpace(h) {
    if (this.y + h > BOTTOM_LIMIT) {
      this.newPage(false);
      return true;
    }
    return false;
  }

  drawSectionTitle(title, rightText = '') {
    this.ensureSpace(44);
    const { ctx } = this;
    this.y += 6;
    roundRectPath(ctx, MARGIN, this.y, 4, 15, 2);
    ctx.fillStyle = '#2563eb';
    ctx.fill();

    setFont(ctx, '800', 12.5);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(title, MARGIN + 10, this.y + 7.5);

    if (rightText) {
      setFont(ctx, '600', 9.5);
      ctx.fillStyle = '#64748b';
      const rw = ctx.measureText(rightText).width;
      ctx.fillText(rightText, W_PT - MARGIN - rw, this.y + 7.5);
    }
    this.y += 23;
  }

  drawTable(columns, rows, emptyMsg = '기록된 내역이 없습니다.') {
    const rowH = 20;
    const headH = 22;
    this.ensureSpace(headH + rowH + 8);
    const { ctx } = this;

    if (!rows.length) {
      roundRectPath(ctx, MARGIN, this.y, CONTENT_W, 28, 6);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      setFont(ctx, '500', 9.5);
      ctx.fillStyle = '#64748b';
      ctx.fillText(emptyMsg, MARGIN + 12, this.y + 14);
      this.y += 36;
      return;
    }

    const paintHeader = () => {
      const c = this.ctx;
      roundRectPath(c, MARGIN, this.y, CONTENT_W, headH, 5);
      c.fillStyle = '#eff6ff';
      c.fill();
      setFont(c, '700', 9);
      c.fillStyle = '#1e3a8a';
      let cx = MARGIN;
      columns.forEach((col) => {
        const tx = col.align === 'right' ? cx + col.w - 6 - c.measureText(col.label).width : cx + 6;
        c.fillText(col.label, tx, this.y + headH / 2);
        cx += col.w;
      });
      this.y += headH;
    };

    paintHeader();

    rows.forEach((r, idx) => {
      if (this.y + rowH > BOTTOM_LIMIT) {
        this.newPage(false);
        paintHeader();
      }
      const c = this.ctx;
      if (idx % 2 === 1) {
        c.fillStyle = '#f8fafc';
        c.fillRect(MARGIN, this.y, CONTENT_W, rowH);
      }
      c.strokeStyle = '#eef2f7';
      c.lineWidth = 0.6;
      c.beginPath();
      c.moveTo(MARGIN, this.y + rowH);
      c.lineTo(W_PT - MARGIN, this.y + rowH);
      c.stroke();

      let cx = MARGIN;
      columns.forEach((col) => {
        const cell = r[col.key];
        const txt = typeof cell === 'object' && cell !== null ? cell.text : String(cell ?? '');
        const color = (typeof cell === 'object' && cell?.color) || '#1e293b';
        const bold = (typeof cell === 'object' && cell?.bold) || col.bold;
        setFont(c, bold ? '700' : '500', 8.8);
        c.fillStyle = color;
        const fitted = fitText(c, txt, col.w - 10);
        const tx = col.align === 'right' ? cx + col.w - 6 - c.measureText(fitted).width : cx + 6;
        c.fillText(fitted, tx, this.y + rowH / 2);
        cx += col.w;
      });
      this.y += rowH;
    });
    this.y += 10;
  }

  async toPdfBlob() {
    const stamp = new Date().toLocaleString('ko-KR', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    const total = this.pages.length;

    const jpegPages = [];
    for (let i = 0; i < total; i += 1) {
      const { canvas, ctx } = this.pages[i];
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(MARGIN, H_PT - 32);
      ctx.lineTo(W_PT - MARGIN, H_PT - 32);
      ctx.stroke();

      setFont(ctx, '500', 8.5);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`건강수첩 리포트 · 생성일시 ${stamp}`, MARGIN, H_PT - 19);
      const pgTxt = `${i + 1} / ${total}`;
      ctx.fillText(pgTxt, W_PT - MARGIN - ctx.measureText(pgTxt).width, H_PT - 19);

      // eslint-disable-next-line no-await-in-loop
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
      // eslint-disable-next-line no-await-in-loop
      const buf = await blob.arrayBuffer();
      jpegPages.push({
        bytes: new Uint8Array(buf),
        pxW: canvas.width,
        pxH: canvas.height,
      });
    }

    return buildPdfFromJpegs(jpegPages);
  }
}

/* ---------- 표준 PDF 1.4 바이너리 패키저 ---------- */
function buildPdfFromJpegs(pages) {
  const enc = new TextEncoder();
  const chunks = [];
  let offset = 0;

  const pushStr = (s) => {
    const b = enc.encode(s);
    chunks.push(b);
    offset += b.byteLength;
  };
  const pushBytes = (b) => {
    chunks.push(b);
    offset += b.byteLength;
  };

  // 객체 번호 할당: 1=Catalog, 2=Pages, 페이지당 3개(Page, Content, Image)
  const totalObjs = 2 + pages.length * 3;
  const offsets = new Array(totalObjs + 1).fill(0);

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const pageObjIds = pages.map((_, i) => 3 + i * 3);
  offsets[2] = offset;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((pg, i) => {
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imgId = pageId + 2;

    const streamCmd = `q\n${W_PT.toFixed(2)} 0 0 ${H_PT.toFixed(2)} 0 0 cm\n/Im${i} Do\nQ\n`;
    const streamBytes = enc.encode(streamCmd);

    offsets[pageId] = offset;
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W_PT.toFixed(2)} ${H_PT.toFixed(2)}] `
      + `/Resources << /XObject << /Im${i} ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );

    offsets[contentId] = offset;
    pushStr(`${contentId} 0 obj\n<< /Length ${streamBytes.byteLength} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('\nendstream\nendobj\n');

    offsets[imgId] = offset;
    pushStr(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.pxW} /Height ${pg.pxH} `
      + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.byteLength} >>\nstream\n`,
    );
    pushBytes(pg.bytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefPos = offset;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjs; id += 1) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}

/* ---------- 리포트 헤더 & 요약 카드 렌더링 ---------- */
function drawChildBanner(doc, child, subtitle, todayIso) {
  doc.ensureSpace(74);
  const { ctx } = doc;
  const gRows = enrichGrowthRows(child, state.data.growth);
  const lastG = gRows[gRows.length - 1] || null;
  const wKg = latestWeightKg(child.id);

  roundRectPath(ctx, MARGIN, doc.y, CONTENT_W, 60, 10);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  setFont(ctx, '800', 16);
  ctx.fillStyle = '#0f172a';
  ctx.fillText(`${child.name} 건강기록 리포트`, MARGIN + 14, doc.y + 21);

  setFont(ctx, '600', 10);
  ctx.fillStyle = '#2563eb';
  const subW = ctx.measureText(subtitle).width;
  ctx.fillText(subtitle, W_PT - MARGIN - 14 - subW, doc.y + 21);

  const infoParts = [
    `생년월일 ${child.birthDate} (${formatAgeLabel(child.birthDate, todayIso)})`,
    lastG?.heightCm ? `최근 신장 ${lastG.heightCm}cm (${lastG.pct.height ?? '-'}p)` : '',
    wKg ? `최근 체중 ${wKg}kg (${lastG?.pct?.weight ?? '-'}p)` : '',
  ].filter(Boolean).join('   ·   ');

  setFont(ctx, '500', 9.5);
  ctx.fillStyle = '#475569';
  ctx.fillText(infoParts, MARGIN + 14, doc.y + 42);

  doc.y += 72;
}

/* ---------- 1. 체온 곡선 & 해열제 투약 시점 통합 그래프 ---------- */
function drawFeverAndMedChart(doc, feverRows, medRows) {
  const pts = [...feverRows]
    .map((f) => ({ ...f, ms: new Date(f.at).getTime(), t: Number(f.tempC) }))
    .filter((f) => !Number.isNaN(f.ms) && f.t > 33)
    .sort((a, b) => a.ms - b.ms);

  const meds = [...medRows]
    .map((m) => ({ ...m, ms: new Date(m.at).getTime() }))
    .filter((m) => !Number.isNaN(m.ms))
    .sort((a, b) => a.ms - b.ms);

  if (pts.length === 0 && meds.length === 0) return;

  const boxH = 195;
  doc.ensureSpace(boxH + 12);
  const { ctx } = doc;
  const bx = MARGIN;
  const by = doc.y;

  roundRectPath(ctx, bx, by, CONTENT_W, boxH, 9);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  const padL = 40;
  const padR = 18;
  const padT = 22;
  const padB = 42; // 하단 투약 마커 트랙 + 시간축
  const plotX = bx + padL;
  const plotY = by + padT;
  const plotW = CONTENT_W - padL - padR;
  const plotH = boxH - padT - padB;

  const allMs = [...pts.map((p) => p.ms), ...meds.map((m) => m.ms)];
  let minMs = Math.min(...allMs);
  let maxMs = Math.max(...allMs);
  if (maxMs - minMs < 3600 * 1000) {
    minMs -= 1800 * 1000;
    maxMs += 1800 * 1000;
  } else {
    const padMs = (maxMs - minMs) * 0.05;
    minMs -= padMs;
    maxMs += padMs;
  }

  const temps = pts.map((p) => p.t);
  const minT = Math.min(36.2, ...(temps.length ? temps : [36.5])) - 0.2;
  const maxT = Math.max(39.6, ...(temps.length ? temps : [39.5])) + 0.3;

  const xOf = (ms) => plotX + ((ms - minMs) / (maxMs - minMs)) * plotW;
  const yOf = (t) => plotY + plotH - ((t - minT) / (maxT - minT)) * plotH;

  // 가로 눈금 및 발열 기준선
  [36.5, 37.5, 38.0, 39.0, 40.0].forEach((gv) => {
    if (gv < minT || gv > maxT) return;
    const gy = yOf(gv);
    ctx.save();
    if (gv === 38.0 || gv === 39.0) {
      ctx.strokeStyle = gv === 39.0 ? '#ef4444' : '#f59e0b';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.0;
    } else {
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 0.7;
    }
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
    ctx.restore();

    setFont(ctx, gv >= 38 ? '700' : '500', 8);
    ctx.fillStyle = gv === 39.0 ? '#dc2626' : (gv === 38.0 ? '#d97706' : '#64748b');
    ctx.fillText(`${gv.toFixed(1)}°`, bx + 6, gy);
  });

  // 시간축 눈금 (최대 6개)
  const tickCount = 5;
  setFont(ctx, '500', 7.8);
  ctx.fillStyle = '#64748b';
  for (let i = 0; i <= tickCount; i += 1) {
    const tMs = minMs + ((maxMs - minMs) * i) / tickCount;
    const tx = xOf(tMs);
    const d = new Date(tMs);
    const lbl = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const lw = ctx.measureText(lbl).width;
    ctx.fillText(lbl, Math.min(bx + CONTENT_W - lw - 6, Math.max(plotX, tx - lw / 2)), by + boxH - 11);
  }

  // 체온 꺾은선 및 포인트
  if (pts.length > 0) {
    if (pts.length >= 2) {
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = xOf(p.ms);
        const py = yOf(p.t);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    const labelStep = Math.max(1, Math.ceil(pts.length / 12));
    pts.forEach((p, i) => {
      const px = xOf(p.ms);
      const py = yOf(p.t);
      const cl = classifyTemp(p.t);
      ctx.beginPath();
      ctx.arc(px, py, 3.3, 0, Math.PI * 2);
      ctx.fillStyle = cl.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();

      if (i % labelStep === 0 || p.t >= 38.5 || i === pts.length - 1) {
        setFont(ctx, '700', 8);
        ctx.fillStyle = '#0f172a';
        const tStr = `${p.t.toFixed(1)}°`;
        ctx.fillText(tStr, px - ctx.measureText(tStr).width / 2, py - 8);
      }
    });
  }

  // 투약 시점 수직 점선 + 하단 약물 컬러 마커
  const medTrackY = plotY + plotH + 12;
  meds.forEach((m, idx) => {
    const mx = xOf(m.ms);
    const col = m.drugKey === 'apap' ? '#e11d48' : (m.drugKey === 'ibu' ? '#2563eb' : (m.drugKey === 'nose_s' ? '#059669' : '#7c3aed'));
    ctx.save();
    ctx.strokeStyle = `${col}55`;
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(mx, plotY);
    ctx.lineTo(mx, medTrackY - 4);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(mx, medTrackY, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();

    if (meds.length <= 12 || idx % Math.ceil(meds.length / 10) === 0) {
      setFont(ctx, '700', 7.3);
      ctx.fillStyle = col;
      const mLbl = `${m.doseMl}mL`;
      const yOff = idx % 2 === 0 ? 0 : -8;
      ctx.fillText(mLbl, mx - ctx.measureText(mLbl).width / 2, medTrackY + 9 + yOff);
    }
  });

  // 범례
  setFont(ctx, '600', 8);
  ctx.fillStyle = '#475569';
  const legend = '● 체온(°C)   ● 아세트아미노펜(빨강)   ● 이부프로펜(파랑)   ● 덱시부프로펜(보라)   ● 노즈에스(초록)';
  ctx.fillText(legend, plotX, by + 11);

  doc.y += boxH + 12;
}

/* ---------- 2. 신장·체중 2017 소아청소년 백분위 성장곡선 2열 그래프 ---------- */
function drawGrowthChartsPair(doc, child, todayIso) {
  const rows = enrichGrowthRows(child, state.data.growth);
  if (!rows.length) return;

  const boxH = 188;
  doc.ensureSpace(boxH + 12);
  const { ctx } = doc;
  const gap = 11;
  const cardW = (CONTENT_W - gap) / 2;
  const curAgeM = ageMonthsOn(child.birthDate, todayIso);
  const maxM = Math.min(144, Math.max(24, Math.ceil((curAgeM + 12) / 12) * 12));

  [
    { metric: 'height', title: '신장(키) 백분위 성장곡선 (cm)', field: 'heightCm', color: '#2563eb' },
    { metric: 'weight', title: '체중(몸무게) 백분위 성장곡선 (kg)', field: 'weightKg', color: '#e11d48' },
  ].forEach((cfg, idx) => {
    const bx = MARGIN + idx * (cardW + gap);
    const by = doc.y;

    roundRectPath(ctx, bx, by, cardW, boxH, 9);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    setFont(ctx, '700', 9);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(cfg.title, bx + 10, by + 13);

    const ref = buildGrowthReferenceCurve(child.sex, cfg.metric, maxM);
    const childPts = rows
      .filter((r) => r[cfg.field] !== null && r[cfg.field] !== undefined)
      .map((r) => ({ x: r.months, y: Number(r[cfg.field]) }));

    const allY = [
      ...ref.p5.map((p) => p.y),
      ...ref.p95.map((p) => p.y),
      ...childPts.map((p) => p.y),
    ];
    const minY = Math.floor(Math.min(...allY) * 0.94);
    const maxY = Math.ceil(Math.max(...allY) * 1.04);

    const pL = 30;
    const pR = 10;
    const pT = 26;
    const pB = 22;
    const pw = cardW - pL - pR;
    const ph = boxH - pT - pB;
    const px0 = bx + pL;
    const py0 = by + pT;

    const xOf = (m) => px0 + (m / maxM) * pw;
    const yOf = (v) => py0 + ph - ((v - minY) / (maxY - minY || 1)) * ph;

    // Y축 눈금 4단계
    setFont(ctx, '500', 7.3);
    for (let s = 0; s <= 3; s += 1) {
      const yv = minY + ((maxY - minY) * s) / 3;
      const gy = yOf(yv);
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(px0, gy);
      ctx.lineTo(px0 + pw, gy);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.fillText(String(Math.round(yv)), bx + 6, gy);
    }

    // X축 월령 눈금
    const mStep = maxM <= 36 ? 6 : 12;
    for (let m = 0; m <= maxM; m += mStep) {
      const gx = xOf(m);
      ctx.fillStyle = '#64748b';
      const lbl = `${m}m`;
      ctx.fillText(lbl, gx - ctx.measureText(lbl).width / 2, by + boxH - 10);
    }

    // 표준 백분위 곡선 (5p, 50p, 95p)
    const drawCurve = (arr, stroke, dash, width) => {
      if (!arr.length) return;
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      arr.forEach((p, i) => {
        const cx = xOf(p.x);
        const cy = yOf(p.y);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      ctx.restore();
    };

    drawCurve(ref.p95, '#cbd5e1', [3, 3], 1.0);
    drawCurve(ref.p50, '#10b981', [4, 2], 1.3);
    drawCurve(ref.p5, '#cbd5e1', [3, 3], 1.0);

    // 아이 실측 곡선
    if (childPts.length) {
      drawCurve(childPts, cfg.color, null, 2.2);
      childPts.forEach((p, i) => {
        const cx = xOf(p.x);
        const cy = yOf(p.y);
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fillStyle = cfg.color;
        ctx.fill();
        if (i === childPts.length - 1) {
          setFont(ctx, '700', 8);
          ctx.fillStyle = cfg.color;
          const vTxt = `${p.y}`;
          ctx.fillText(vTxt, Math.min(px0 + pw - 22, cx - 6), cy - 8);
        }
      });
    }
  });

  doc.y += boxH + 12;
}

/* ---------- 자녀별 섹션 작성 ---------- */
function appendFeverReportForChild(doc, child, periodDays, todayIso) {
  const cutoffMs = periodDays > 0 ? Date.now() - periodDays * 86400000 : 0;
  const fLogs = (state.data.feverLogs || [])
    .filter((x) => !x.deleted && x.childId === child.id && (!cutoffMs || new Date(x.at).getTime() >= cutoffMs))
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const mLogs = (state.data.medLogs || [])
    .filter((x) => !x.deleted && x.childId === child.id && (!cutoffMs || new Date(x.at).getTime() >= cutoffMs))
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const fSum = analyzeFeverSummary(child.id, fLogs);
  const periodLabel = periodDays > 0 ? `최근 ${periodDays}일` : '전체 기간';

  doc.drawSectionTitle(
    `발열 · 해열제 투약 추이 및 상세 기록 (${periodLabel})`,
    `체온 ${fLogs.length}건 · 투약 ${mLogs.length}건${fSum.maxTemp48 ? ` · 48h 최고 ${fSum.maxTemp48.toFixed(1)}°C` : ''}`,
  );

  drawFeverAndMedChart(doc, fLogs, mLogs);

  const combined = [
    ...fLogs.map((x) => ({ kind: 'fever', ...x })),
    ...mLogs.map((x) => ({ kind: 'med', ...x })),
  ].sort((a, b) => (b.at || '').localeCompare(a.at || ''));

  const tableRows = combined.map((r) => {
    const dt = (r.at || '').replace('T', ' ').slice(0, 16);
    if (r.kind === 'fever') {
      const cl = classifyTemp(r.tempC);
      return {
        at: dt,
        type: { text: `체온 (${cl.label})`, color: cl.color, bold: true },
        val: { text: `${Number(r.tempC).toFixed(1)} °C`, bold: true },
        detail: r.site || '고막',
        note: [r.by ? `[${r.by}]` : '', ...(r.symptoms || []), r.memo].filter(Boolean).join(' · '),
      };
    }
    const isNose = r.drugKey === 'nose_s' || r.group === 'RHINITIS';
    const col = r.drugKey === 'apap' ? '#e11d48' : (r.drugKey === 'ibu' ? '#2563eb' : (isNose ? '#059669' : '#7c3aed'));
    return {
      at: dt,
      type: { text: isNose ? '코감기약 투약' : '해열제 투약', color: col, bold: true },
      val: { text: isNose ? `${r.doseMl} mL` : `${r.doseMl} mL (${r.doseMg}mg)`, bold: true },
      detail: isNose ? `${r.productName || '콜대원 노즈에스'}` : `${r.productName || ''} (${r.concMgPerMl}mg/mL)`,
      note: [r.by ? `[${r.by}]` : '', r.memo].filter(Boolean).join(' · '),
    };
  });

  doc.drawTable(
    [
      { key: 'at', label: '일시', w: 92 },
      { key: 'type', label: '구분', w: 78 },
      { key: 'val', label: '체온 / 복용량', w: 96 },
      { key: 'detail', label: '부위 / 제품명', w: 115 },
      { key: 'note', label: '기록자 · 증상 · 메모', w: CONTENT_W - 381 },
    ],
    tableRows,
    `${periodLabel} 내 기록된 체온·투약 내역이 없습니다.`,
  );
}

function appendGrowthAndScheduleForChild(doc, child, todayIso) {
  const gRows = enrichGrowthRows(child, state.data.growth);
  doc.drawSectionTitle('신체 성장곡선 및 계측 이력', `총 ${gRows.length}회 기록`);
  drawGrowthChartsPair(doc, child, todayIso);

  doc.drawTable(
    [
      { key: 'date', label: '측정일', w: 76 },
      { key: 'months', label: '월령', w: 48 },
      { key: 'h', label: '신장 (백분위)', w: 92 },
      { key: 'w', label: '체중 (백분위)', w: 92 },
      { key: 'hc', label: '머리둘레', w: 72 },
      { key: 'src', label: '측정처 · 비고', w: CONTENT_W - 380 },
    ],
    [...gRows].reverse().map((r) => ({
      date: r.date,
      months: `${r.months}개월`,
      h: r.heightCm ? `${r.heightCm}cm (${r.pct.height ?? '-'}p)` : '-',
      w: r.weightKg ? `${r.weightKg}kg (${r.pct.weight ?? '-'}p)` : '-',
      hc: r.headCm ? `${r.headCm}cm` : '-',
      src: [r.source, r.memo].filter(Boolean).join(' · '),
    })),
    '등록된 신체계측 기록이 없습니다.',
  );

  // 영유아 건강검진·구강검진
  const checkups = buildChildCheckups(child, state.data, todayIso);
  const chkDone = checkups.filter((c) => c.stateCode === 'done').length;
  doc.drawSectionTitle('영유아 건강검진 · 구강검진 현황', `${chkDone} / ${checkups.length} 완료`);
  doc.drawTable(
    [
      { key: 'title', label: '검진 차수', w: 125, bold: true },
      { key: 'period', label: '공식 검진 기간', w: 132 },
      { key: 'st', label: '상태', w: 68 },
      { key: 'info', label: '검진일 · 기관 · 판정', w: CONTENT_W - 325 },
    ],
    checkups.map((c) => ({
      title: c.title,
      period: `${c.periodStart} ~ ${c.periodEnd}`,
      st: c.stateCode === 'done'
        ? { text: '완료', color: '#059669', bold: true }
        : (c.stateCode === 'open' ? { text: '진행중', color: '#2563eb', bold: true } : (c.stateCode === 'expired' ? '기간경과' : '예정')),
      info: c.stateCode === 'done'
        ? [c.date, c.clinic, c.result ? `(${c.result})` : ''].filter(Boolean).join(' · ')
        : c.ageLabel,
    })),
  );

  // 국가예방접종
  const vaccs = buildChildVaccinations(child, state.data, todayIso);
  const flu = buildFluSeasonStatus(child, state.data, todayIso);
  const vaccDone = vaccs.filter((v) => v.stateCode === 'done').length;
  doc.drawSectionTitle('국가예방접종(NIP) 이력 및 예정표', `${vaccDone} / ${vaccs.length} 완료`);

  const vRows = vaccs.map((v) => ({
    title: v.title,
    age: v.ageLabel,
    st: v.stateCode === 'done'
      ? { text: '접종완료', color: '#059669', bold: true }
      : (v.stateCode === 'open' || v.stateCode === 'overdue' ? { text: '접종대상', color: '#2563eb', bold: true } : '예정'),
    info: v.stateCode === 'done'
      ? [v.date, v.vaccineName, v.clinic].filter(Boolean).join(' · ') || '완료 확인'
      : `${v.startDate} ~ ${v.endDate}`,
  }));

  if (flu?.doses?.length) {
    flu.doses.forEach((fd) => {
      vRows.push({
        title: fd.title,
        age: '절기 무료',
        st: fd.status === 'done' ? { text: '접종완료', color: '#059669', bold: true } : { text: '접종대상', color: '#2563eb', bold: true },
        info: fd.status === 'done' ? [fd.date, fd.clinic].filter(Boolean).join(' · ') || '완료' : `${fd.startDate} ~ ${fd.endDate}`,
      });
    });
  }

  doc.drawTable(
    [
      { key: 'title', label: '백신 · 차수', w: 165, bold: true },
      { key: 'age', label: '권장 시기', w: 96 },
      { key: 'st', label: '상태', w: 68 },
      { key: 'info', label: '접종 백신명 · 일자 / 권장 기간', w: CONTENT_W - 329 },
    ],
    vRows,
  );
}

/* ---------- 외부 호출용: PDF 생성 및 기기 맞춤 저장/공유 ---------- */
export async function exportHealthReportPdf({
  scope = 'fever', // 'fever' | 'growth_sched' | 'all'
  childId = 'child1', // 'child1' | 'child2' | 'all'
  periodDays = 0, // 0 = 전체, 3, 7, 30
} = {}) {
  const todayIso = today();
  const allKids = state.data?.children || [];
  const targets = childId === 'all' ? allKids : allKids.filter((c) => c.id === childId);
  if (!targets.length) throw new Error('출력할 자녀 정보가 없습니다.');

  const scopeTitle = scope === 'fever'
    ? '발열·투약 리포트'
    : (scope === 'growth_sched' ? '성장·검진·접종 리포트' : '통합 건강수첩');

  const nameTag = targets.map((c) => c.shortName || c.name).join('_');
  const doc = new PdfDocBuilder(`${nameTag} ${scopeTitle} (${todayIso})`);

  targets.forEach((child, idx) => {
    if (idx > 0) doc.newPage(false);
    drawChildBanner(doc, child, scopeTitle, todayIso);
    if (scope === 'fever' || scope === 'all') {
      appendFeverReportForChild(doc, child, periodDays, todayIso);
    }
    if (scope === 'growth_sched' || scope === 'all') {
      appendGrowthAndScheduleForChild(doc, child, todayIso);
    }
  });

  const blob = await doc.toPdfBlob();
  const filename = `${nameTag}_${scopeTitle.replace(/·/g, '')}_${todayIso}.pdf`;
  return deliverPdfBlob(blob, filename);
}

async function deliverPdfBlob(blob, filename) {
  const file = new File([blob], filename, { type: 'application/pdf' });
  const isTouchMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (isTouchMobile && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
