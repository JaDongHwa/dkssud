/**
 * app.js
 * 이벤트 연결 및 상태 관리
 */

// ── 상태 ────────────────────────────────────────────────────────────────
const state = {
  items:         [], // [{ id, file, img, offscreen, presetId, durationMs, name, subtitle }]
  nextId:        0,
  showSubtitles: true,
};

// ── DOM 참조 ─────────────────────────────────────────────────────────────
const uploadZone      = document.getElementById('upload-zone');
const fileInput       = document.getElementById('file-input');
const imageListSection= document.getElementById('image-list-section');
const imageListEl     = document.getElementById('image-list');
const previewSection  = document.getElementById('preview-section');
const canvas          = document.getElementById('preview-canvas');
const placeholder     = document.getElementById('canvas-placeholder');
const btnPlay         = document.getElementById('btn-play');
const btnStop         = document.getElementById('btn-stop');
const chkLoop         = document.getElementById('chk-loop');
const scrubber        = document.getElementById('timeline-scrubber');
const timeCurrent     = document.getElementById('time-current');
const timeTotal       = document.getElementById('time-total');
const btnExport       = document.getElementById('btn-export');
const exportWrap      = document.getElementById('export-progress-wrap');
const exportBar       = document.getElementById('export-progress-bar');
const exportText      = document.getElementById('export-progress-text');
const globalDurationInput = document.getElementById('global-duration');
const btnApplyGlobal  = document.getElementById('apply-global-duration');
// Script section
const btnToggleScript = document.getElementById('btn-toggle-script');
const scriptBody      = document.getElementById('script-body');
const scriptInput     = document.getElementById('script-input');
const readingSpeed    = document.getElementById('reading-speed');
const chkSubtitles    = document.getElementById('chk-subtitles');
const btnApplyScript  = document.getElementById('btn-apply-script');
const scriptInfo      = document.getElementById('script-info');
const scriptBadge     = document.getElementById('script-badge');

// ── Player 초기화 ─────────────────────────────────────────────────────────
const player = new Player(canvas);
player._onTimeUpdate = updateTimeDisplay;

// ── 프리셋 옵션 HTML ──────────────────────────────────────────────────────
function buildPresetOptions(selectedId) {
  return getPresets().map(p =>
    `<option value="${p.id}"${p.id === selectedId ? ' selected' : ''}>${p.name}</option>`
  ).join('');
}

// ── 이미지 아이템 HTML ────────────────────────────────────────────────────
function buildItemHTML(item) {
  const sec = (item.durationMs / 1000).toFixed(1);
  const presetName = getPresets().find(p => p.id === item.presetId)?.name || '자동 (순환)';
  const sub = item.subtitle || '';
  const subPreview = sub
    ? `<span class="subtitle-preview">"${sub.length > 28 ? sub.slice(0, 28) + '…' : sub}"</span>`
    : '';
  return `
    <li class="image-item" data-id="${item.id}">
      <div class="image-item-header">
        <img class="item-thumb" src="${item.thumbSrc}" alt="${item.name}" />
        <span class="item-name">${item.name}</span>
        <div style="display:flex;flex-direction:column;gap:2px;overflow:hidden;">
          <span class="item-badge">${sec}초 · ${presetName}</span>
          ${subPreview}
        </div>
        <span class="item-expand-arrow">▼</span>
        <button class="item-remove" title="삭제">✕</button>
      </div>
      <div class="image-item-settings">
        <div class="settings-row">
          <span class="settings-label">지속시간</span>
          <input type="range" class="duration-slider"
            min="1" max="60" step="0.5"
            value="${item.durationMs / 1000}" />
          <input type="number" class="duration-number"
            min="1" max="60" step="0.5"
            value="${item.durationMs / 1000}" />
          <span style="font-size:0.8rem;color:#888;">초</span>
        </div>
        <div class="settings-row">
          <span class="settings-label">프리셋</span>
          <select class="preset-select">${buildPresetOptions(item.presetId)}</select>
        </div>
        <div class="settings-row" style="align-items:flex-start;">
          <span class="settings-label" style="padding-top:6px;">자막</span>
          <textarea class="subtitle-textarea" rows="2"
            placeholder="자막 없음 (비워두면 표시 안 됨)">${escapeHtml(sub)}</textarea>
        </div>
      </div>
    </li>`;
}

function escapeHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── 목록 렌더링 ───────────────────────────────────────────────────────────
function renderList() {
  imageListEl.innerHTML = state.items.map(buildItemHTML).join('');
  bindItemEvents();
  syncPlayer();

  const hasItems = state.items.length > 0;
  imageListSection.style.display = hasItems ? '' : 'none';
  previewSection.style.display   = hasItems ? '' : 'none';
  placeholder.classList.toggle('hidden', false);
}

function bindItemEvents() {
  imageListEl.querySelectorAll('.image-item').forEach(el => {
    const id = Number(el.dataset.id);

    // 아코디언 토글 (헤더 클릭 - 삭제 버튼 제외)
    el.querySelector('.image-item-header').addEventListener('click', e => {
      if (e.target.closest('.item-remove')) return;
      const wasExpanded = el.classList.contains('expanded');
      // 다른 항목 접기
      imageListEl.querySelectorAll('.image-item.expanded').forEach(o => o.classList.remove('expanded'));
      if (!wasExpanded) el.classList.add('expanded');
    });

    // 삭제
    el.querySelector('.item-remove').addEventListener('click', e => {
      e.stopPropagation();
      state.items = state.items.filter(i => i.id !== id);
      renderList();
    });

    // 지속시간 슬라이더
    const slider = el.querySelector('.duration-slider');
    const numInput = el.querySelector('.duration-number');
    const applyDuration = val => {
      const ms = Math.max(1, Math.min(30, parseFloat(val) || 5)) * 1000;
      const item = state.items.find(i => i.id === id);
      if (!item) return;
      item.durationMs = ms;
      item.params = generateKenBurnsParams(item.presetId, state.items.indexOf(item), ms);
      slider.value  = ms / 1000;
      numInput.value = ms / 1000;
      updateBadge(el, item);
      syncPlayer();
    };
    slider.addEventListener('input', () => applyDuration(slider.value));
    numInput.addEventListener('change', () => applyDuration(numInput.value));

    // 프리셋 선택
    el.querySelector('.preset-select').addEventListener('change', e => {
      const item = state.items.find(i => i.id === id);
      if (!item) return;
      item.presetId = e.target.value;
      item.params   = generateKenBurnsParams(item.presetId, state.items.indexOf(item), item.durationMs);
      updateBadge(el, item);
      syncPlayer();
    });

    // 자막 직접 편집
    el.querySelector('.subtitle-textarea').addEventListener('input', e => {
      const item = state.items.find(i => i.id === id);
      if (!item) return;
      item.subtitle = e.target.value;
      // 미리보기 배지 업데이트
      const sub = item.subtitle;
      const preview = el.querySelector('.subtitle-preview');
      if (sub) {
        const txt = `"${sub.length > 28 ? sub.slice(0, 28) + '…' : sub}"`;
        if (preview) {
          preview.textContent = txt;
        } else {
          const badge = el.querySelector('.item-badge');
          const span = document.createElement('span');
          span.className = 'subtitle-preview';
          span.textContent = txt;
          badge.insertAdjacentElement('afterend', span);
        }
      } else if (preview) {
        preview.remove();
      }
      syncPlayer();
    });
  });
}

function updateBadge(el, item) {
  const sec = (item.durationMs / 1000).toFixed(1);
  const presetName = getPresets().find(p => p.id === item.presetId)?.name || '자동';
  el.querySelector('.item-badge').textContent = `${sec}초 · ${presetName}`;
}

// ── Player 동기화 ─────────────────────────────────────────────────────────
function syncPlayer() {
  const images = state.items.map(item => ({
    img:      item.img,
    offscreen:item.offscreen,
    params:   item.params,
    name:     item.name,
    subtitle: item.subtitle || '',
  }));
  player.loop          = chkLoop.checked;
  player.showSubtitles = state.showSubtitles;
  player.setImages(images);
  updateTimeDisplay();
}

// ── 시간 표시 업데이트 ────────────────────────────────────────────────────
function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function updateTimeDisplay() {
  const cur   = player.getCurrentTimeSec();
  const total = player.getTotalTimeSec();
  timeCurrent.textContent = fmtTime(cur);
  timeTotal.textContent   = fmtTime(total);
  scrubber.value = total > 0 ? (player.getProgress() * 1000) : 0;
}

// ── 파일 로드 ─────────────────────────────────────────────────────────────
async function loadFiles(files) {
  const promises = Array.from(files).map(file => new Promise(resolve => {
    if (!file.type.startsWith('image/')) { resolve(null); return; }
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const id       = state.nextId++;
        const idx      = state.items.length; // before push
        const presetId = 'auto';
        const durationMs = 5000;
        const params   = generateKenBurnsParams(presetId, idx, durationMs);
        const offscreen = createOffscreenCanvas(img);
        state.items.push({
          id, file, img, offscreen, params,
          presetId, durationMs,
          name: file.name,
          thumbSrc: e.target.result,
        });
        resolve();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }));
  await Promise.all(promises);
  renderList();
}

// ── Upload events ─────────────────────────────────────────────────────────
uploadZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', e => { if (e.target.files.length) loadFiles(e.target.files); fileInput.value = ''; });

uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  if (e.dataTransfer.files.length) loadFiles(e.dataTransfer.files);
});

// ── Player controls ───────────────────────────────────────────────────────
btnPlay.addEventListener('click', () => {
  if (player.state === 'playing') {
    player.pause();
    btnPlay.innerHTML = '&#9654; 재생';
  } else {
    player.play();
    btnPlay.innerHTML = '&#9646;&#9646; 일시정지';
    placeholder.classList.add('hidden');
  }
});

btnStop.addEventListener('click', () => {
  player.stop();
  btnPlay.innerHTML = '&#9654; 재생';
});

chkLoop.addEventListener('change', () => { player.loop = chkLoop.checked; });

scrubber.addEventListener('input', () => {
  player.seekTo(scrubber.value / 1000);
});

// ── Global duration apply ─────────────────────────────────────────────────
btnApplyGlobal.addEventListener('click', () => {
  const sec = parseFloat(globalDurationInput.value) || 5;
  const ms  = Math.max(1, Math.min(30, sec)) * 1000;
  state.items.forEach((item, idx) => {
    item.durationMs = ms;
    item.params = generateKenBurnsParams(item.presetId, idx, ms);
  });
  renderList();
});

// ── Script section toggle ─────────────────────────────────────────────────
let scriptOpen = false;
btnToggleScript.addEventListener('click', () => {
  scriptOpen = !scriptOpen;
  scriptBody.style.display       = scriptOpen ? 'flex' : 'none';
  btnToggleScript.textContent    = scriptOpen ? '접기 ▲' : '펼치기 ▼';
});

// 자막 체크박스
chkSubtitles.addEventListener('change', () => {
  state.showSubtitles = chkSubtitles.checked;
  syncPlayer();
});

// ── Script apply ──────────────────────────────────────────────────────────
btnApplyScript.addEventListener('click', () => {
  const text = scriptInput.value.trim();
  if (!text) {
    scriptInfo.textContent = '';
    scriptInfo.className   = 'script-info error';
    scriptInfo.textContent = '대본을 입력해주세요.';
    return;
  }
  if (state.items.length === 0) {
    scriptInfo.className   = 'script-info error';
    scriptInfo.textContent = '이미지를 먼저 업로드해주세요.';
    return;
  }

  const segments = parseScript(text);
  if (segments.length === 0) {
    scriptInfo.className   = 'script-info error';
    scriptInfo.textContent = '유효한 장면이 없습니다. 빈 줄로 장면을 구분해주세요.';
    return;
  }

  const speed = readingSpeed.value;

  // segments 수만큼 슬롯 생성 (이미지 순환)
  const newItems = segments.map((seg, i) => {
    const src        = state.items[i % state.items.length];
    const durationMs = calcDurationFromText(seg, speed);
    const params     = generateKenBurnsParams(src.presetId, i, durationMs);
    return {
      ...src,
      id:         i < state.items.length ? src.id : state.nextId++,
      durationMs, params,
      subtitle:   seg,
    };
  });

  // 세그먼트보다 남은 이미지는 자막 비우고 유지
  if (state.items.length > segments.length) {
    for (let i = segments.length; i < state.items.length; i++) {
      newItems.push({ ...state.items[i], subtitle: '' });
    }
  }

  state.items = newItems;
  renderList();

  // 배지 & 안내 메시지
  const totalMs  = newItems.reduce((s, x) => s + x.durationMs, 0);
  const timeStr  = fmtDuration(totalMs);
  const msg      = `✓ ${segments.length}개 장면 적용 완료 · 총 ${timeStr}`;
  scriptInfo.className   = 'script-info';
  scriptInfo.textContent = msg;
  scriptBadge.textContent = `${segments.length}장면`;
  scriptBadge.style.display = '';
});

// ── Export ────────────────────────────────────────────────────────────────
btnExport.addEventListener('click', async () => {
  if (state.items.length === 0) return;
  if (player.state === 'playing') { player.pause(); btnPlay.innerHTML = '&#9654; 재생'; }

  btnExport.disabled = true;
  exportWrap.style.display = 'flex';
  exportBar.style.setProperty('--progress', '0%');
  exportText.textContent = '0%';

  // export 전용 player 복사 (메인 player와 분리)
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width  = CANVAS_W;
  exportCanvas.height = CANVAS_H;
  const exportPlayer = new Player(exportCanvas);
  exportPlayer.loop   = false;
  exportPlayer.setImages(player.images);

  try {
    await exportVideo(exportPlayer, exportCanvas, progress => {
      const pct = Math.round(progress * 100) + '%';
      exportBar.style.setProperty('--progress', pct);
      exportText.textContent = pct;
    });
  } catch (err) {
    console.error('Export error:', err);
    alert('내보내기 중 오류가 발생했습니다: ' + err.message);
  } finally {
    btnExport.disabled = false;
    exportWrap.style.display = 'none';
  }
});
