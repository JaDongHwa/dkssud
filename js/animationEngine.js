/**
 * animationEngine.js
 * Ken Burns 효과 파라미터 생성 및 캔버스 렌더링
 */

const CANVAS_W = 1280;
const CANVAS_H = 720;

// ── 프리셋 정의 (10종 + Auto) ──────────────────────────────────────────────
// startPan / endPan: -0.5 ~ +0.5 (overflow 대비 비율)
// startScale / endScale: 1.0 ~ 1.5
const PRESETS = [
  {
    id: 'zoom-in-left-right',
    name: '줌인 + 좌→우',
    startScale: 1.3, endScale: 1.0,
    startPanX: -0.4, startPanY: 0,
    endPanX:    0.4, endPanY:  0,
  },
  {
    id: 'zoom-in-right-left',
    name: '줌인 + 우→좌',
    startScale: 1.0, endScale: 1.3,
    startPanX:  0.4, startPanY: 0,
    endPanX:   -0.4, endPanY:  0,
  },
  {
    id: 'zoom-in-top-bottom',
    name: '줌인 + 위→아래',
    startScale: 1.0, endScale: 1.3,
    startPanX: 0, startPanY: -0.4,
    endPanX:   0, endPanY:    0.4,
  },
  {
    id: 'zoom-in-bottom-top',
    name: '줌인 + 아래→위',
    startScale: 1.0, endScale: 1.3,
    startPanX: 0, startPanY:  0.4,
    endPanX:   0, endPanY:   -0.4,
  },
  {
    id: 'zoom-out-left-right',
    name: '줌아웃 + 좌→우',
    startScale: 1.35, endScale: 1.0,
    startPanX: -0.35, startPanY: 0,
    endPanX:    0.35, endPanY:  0,
  },
  {
    id: 'zoom-out-right-left',
    name: '줌아웃 + 우→좌',
    startScale: 1.35, endScale: 1.0,
    startPanX:  0.35, startPanY: 0,
    endPanX:   -0.35, endPanY:  0,
  },
  {
    id: 'zoom-in-diag-tl-br',
    name: '줌인 + 대각선 (좌상→우하)',
    startScale: 1.0, endScale: 1.35,
    startPanX: -0.3, startPanY: -0.3,
    endPanX:    0.3, endPanY:    0.3,
  },
  {
    id: 'zoom-out-diag-br-tl',
    name: '줌아웃 + 대각선 (우하→좌상)',
    startScale: 1.35, endScale: 1.0,
    startPanX:  0.3, startPanY:  0.3,
    endPanX:   -0.3, endPanY:   -0.3,
  },
  {
    id: 'zoom-in-center',
    name: '중앙 줌인 (고정)',
    startScale: 1.0, endScale: 1.4,
    startPanX: 0, startPanY: 0,
    endPanX:   0, endPanY:   0,
  },
  {
    id: 'zoom-out-center',
    name: '중앙 줌아웃 (고정)',
    startScale: 1.4, endScale: 1.0,
    startPanX: 0, startPanY: 0,
    endPanX:   0, endPanY:   0,
  },
];

const PRESET_AUTO_ID = 'auto';

/**
 * 모든 프리셋 목록 반환 (Auto 포함)
 */
function getPresets() {
  return [{ id: PRESET_AUTO_ID, name: '자동 (순환)' }, ...PRESETS];
}

/**
 * 프리셋 ID와 이미지 인덱스를 받아 Ken Burns 파라미터 계산
 * @param {string} presetId
 * @param {number} imageIndex  - auto 순환용
 * @param {number} durationMs
 * @returns {{ startScale, endScale, startX, startY, endX, endY, duration }}
 */
function generateKenBurnsParams(presetId, imageIndex, durationMs) {
  let preset;
  if (presetId === PRESET_AUTO_ID) {
    preset = PRESETS[imageIndex % PRESETS.length];
  } else {
    preset = PRESETS.find(p => p.id === presetId) || PRESETS[0];
  }

  const overflowX = s => CANVAS_W * (s - 1);
  const overflowY = s => CANVAS_H * (s - 1);

  return {
    duration:   durationMs,
    startScale: preset.startScale,
    endScale:   preset.endScale,
    startX: preset.startPanX * overflowX(preset.startScale),
    startY: preset.startPanY * overflowY(preset.startScale),
    endX:   preset.endPanX   * overflowX(preset.endScale),
    endY:   preset.endPanY   * overflowY(preset.endScale),
  };
}

// ── Easing ────────────────────────────────────────────────────────────────
function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ── Image pre-fitting ──────────────────────────────────────────────────────
/**
 * HTMLImageElement를 1280×720 오프스크린 캔버스에 object-fit:cover로 그린다.
 * @param {HTMLImageElement} img
 * @returns {HTMLCanvasElement}
 */
function createOffscreenCanvas(img) {
  const oc = document.createElement('canvas');
  oc.width  = CANVAS_W;
  oc.height = CANVAS_H;
  const ctx = oc.getContext('2d');

  const scale  = Math.max(CANVAS_W / img.naturalWidth, CANVAS_H / img.naturalHeight);
  const fitW   = img.naturalWidth  * scale;
  const fitH   = img.naturalHeight * scale;
  const offsetX = (CANVAS_W - fitW) / 2;
  const offsetY = (CANVAS_H - fitH) / 2;

  ctx.drawImage(img, offsetX, offsetY, fitW, fitH);
  return oc;
}

// ── Frame render ───────────────────────────────────────────────────────────
/**
 * 단일 프레임을 ctx에 렌더링
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLCanvasElement} offscreen  - createOffscreenCanvas 결과
 * @param {{ startScale, endScale, startX, startY, endX, endY, duration }} params
 * @param {number} elapsed  - 경과 ms (0 ~ params.duration)
 * @param {number} [alpha]  - globalAlpha (크로스페이드용, 기본 1)
 */
function renderFrame(ctx, offscreen, params, elapsed, alpha = 1) {
  const t      = Math.min(elapsed / params.duration, 1);
  const easedT = easeInOut(t);

  const scale  = lerp(params.startScale, params.endScale, easedT);
  const dx     = lerp(params.startX,     params.endX,     easedT);
  const dy     = lerp(params.startY,     params.endY,     easedT);

  const drawW  = CANVAS_W * scale;
  const drawH  = CANVAS_H * scale;
  const x      = (CANVAS_W - drawW) / 2 + dx;
  const y      = (CANVAS_H - drawH) / 2 + dy;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(offscreen, x, y, drawW, drawH);
  ctx.restore();
}

// ── Subtitle render ────────────────────────────────────────────────────────
/**
 * 캔버스 하단에 자막 텍스트를 렌더링
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} [alpha] - 투명도 (크로스페이드용, 기본 1)
 */
function renderSubtitle(ctx, text, alpha = 1) {
  if (!text || !text.trim()) return;

  const FONT_SIZE   = 34;
  const LINE_HEIGHT = FONT_SIZE * 1.45;
  const H_PADDING   = 48;
  const V_PADDING   = 16;
  const MAX_WIDTH   = CANVAS_W - H_PADDING * 2;
  const BOTTOM_GAP  = 28;

  ctx.save();
  ctx.font = `bold ${FONT_SIZE}px 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif`;
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'alphabetic';

  // 글자 단위 줄바꿈 (한국어/영어 혼합 대응)
  const lines = [];
  let line = '';
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > MAX_WIDTH && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  const blockH = lines.length * LINE_HEIGHT + V_PADDING * 2;
  const blockY = CANVAS_H - BOTTOM_GAP - blockH;

  // 반투명 배경
  ctx.globalAlpha = alpha * 0.72;
  ctx.fillStyle   = '#000';
  ctx.beginPath();
  const radius = 8;
  const bx = H_PADDING - 12, bw = CANVAS_W - (H_PADDING - 12) * 2;
  ctx.roundRect
    ? ctx.roundRect(bx, blockY, bw, blockH, radius)
    : ctx.rect(bx, blockY, bw, blockH);
  ctx.fill();

  // 텍스트
  ctx.globalAlpha = alpha;
  ctx.fillStyle   = '#fff';
  lines.forEach((ln, i) => {
    ctx.fillText(
      ln,
      CANVAS_W / 2,
      blockY + V_PADDING + FONT_SIZE + i * LINE_HEIGHT,
    );
  });

  ctx.restore();
}
