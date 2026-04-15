/**
 * player.js
 * 재생 상태 머신: idle → playing ↔ paused
 */

const TRANSITION_MS = 300; // 이미지 간 크로스페이드 시간

class Player {
  constructor(canvas) {
    this.canvas       = canvas;
    this.ctx          = canvas.getContext('2d');
    this.images       = []; // [{ img, offscreen, params, name, subtitle }]
    this.state        = 'idle'; // 'idle' | 'playing' | 'paused'
    this.loop         = true;
    this.showSubtitles = true;

    this.currentIndex = 0;
    this.elapsed      = 0;   // ms, 현재 이미지 내 경과 (전환 포함)
    this.lastTs       = null;
    this.rafId        = null;

    this._onTimeUpdate = null; // 외부 콜백 (시간 표시 업데이트)
  }

  // ── 공개 API ──────────────────────────────────────────────────────────

  /** 이미지 데이터 배열 세팅 (재생 전 반드시 호출) */
  setImages(images) {
    this.images = images;
    this.currentIndex = 0;
    this.elapsed = 0;
    this.lastTs  = null;
    if (this.state !== 'idle') this.stop();
    this._drawFirst();
  }

  play() {
    if (this.images.length === 0) return;
    if (this.state === 'playing') return;
    this.state  = 'playing';
    this.lastTs = null;
    this.rafId  = requestAnimationFrame(ts => this._loop(ts));
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
  }

  stop() {
    this.state = 'idle';
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = null; }
    this.currentIndex = 0;
    this.elapsed      = 0;
    this.lastTs       = null;
    this._drawFirst();
    this._notifyTime();
  }

  /** 타임라인 스크러버: 전체 진행 비율 0~1 */
  seekTo(ratio) {
    if (this.images.length === 0) return;
    const total = this._totalDuration();
    let   target = ratio * total;
    let   idx = 0;
    while (idx < this.images.length - 1) {
      const dur = this.images[idx].params.duration + TRANSITION_MS;
      if (target <= dur) break;
      target -= dur;
      idx++;
    }
    this.currentIndex = idx;
    this.elapsed      = Math.min(target, this.images[idx].params.duration + TRANSITION_MS);
    this._renderCurrentFrame();
    this._notifyTime();
  }

  /** 현재 재생 위치 (0~1) */
  getProgress() {
    if (this.images.length === 0) return 0;
    let done = 0;
    for (let i = 0; i < this.currentIndex; i++) {
      done += this.images[i].params.duration + TRANSITION_MS;
    }
    return (done + this.elapsed) / this._totalDuration();
  }

  /** 현재 위치 초 반환 */
  getCurrentTimeSec() {
    if (this.images.length === 0) return 0;
    let done = 0;
    for (let i = 0; i < this.currentIndex; i++) {
      done += this.images[i].params.duration + TRANSITION_MS;
    }
    return (done + this.elapsed) / 1000;
  }

  getTotalTimeSec() { return this._totalDuration() / 1000; }

  // ── Export 전용 ────────────────────────────────────────────────────────
  /**
   * 고정 타임스텝으로 전체 재생 (MediaRecorder 녹화용)
   * @param {function(progress: number)} onProgress - 0~1
   */
  async playForExport(onProgress) {
    const STEP_MS = 1000 / 30;
    const total   = this._totalDuration();
    this.currentIndex = 0;
    this.elapsed      = 0;

    while (true) {
      this._renderCurrentFrame();
      onProgress((this.getCurrentTimeSec() * 1000) / total);

      this.elapsed += STEP_MS;
      const curDur = this.images[this.currentIndex].params.duration + TRANSITION_MS;
      if (this.elapsed >= curDur) {
        this.elapsed -= curDur;
        this.currentIndex++;
        if (this.currentIndex >= this.images.length) break;
      }

      // yield to browser so MediaRecorder can capture the frame
      await new Promise(r => requestAnimationFrame(r));
    }
    // Render last frame fully
    this.elapsed = this.images[this.images.length - 1].params.duration;
    this._renderCurrentFrame();
    onProgress(1);
  }

  // ── 내부 ──────────────────────────────────────────────────────────────

  _loop(ts) {
    if (this.state !== 'playing') return;

    if (this.lastTs !== null) {
      const delta = ts - this.lastTs;
      this.elapsed += delta;
    }
    this.lastTs = ts;

    const curDur = this.images[this.currentIndex].params.duration + TRANSITION_MS;
    if (this.elapsed >= curDur) {
      this.elapsed -= curDur;
      this.currentIndex++;
      if (this.currentIndex >= this.images.length) {
        if (this.loop) {
          this.currentIndex = 0;
        } else {
          this.state = 'idle';
          this.currentIndex = this.images.length - 1;
          this.elapsed = this.images[this.currentIndex].params.duration;
          this._renderCurrentFrame();
          this._notifyTime();
          return;
        }
      }
    }

    this._renderCurrentFrame();
    this._notifyTime();
    this.rafId = requestAnimationFrame(ts => this._loop(ts));
  }

  _renderCurrentFrame() {
    const ctx    = this.ctx;
    const images = this.images;
    if (images.length === 0) return;

    const idx     = this.currentIndex;
    const cur     = images[idx];
    const elapsed = this.elapsed;
    const dur     = cur.params.duration;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    if (elapsed <= dur) {
      // 일반 구간
      renderFrame(ctx, cur.offscreen, cur.params, elapsed);
      if (this.showSubtitles && cur.subtitle) {
        renderSubtitle(ctx, cur.subtitle);
      }
    } else {
      // 크로스페이드 구간
      const fadeT = (elapsed - dur) / TRANSITION_MS;
      const next  = images[(idx + 1) % images.length];

      renderFrame(ctx, cur.offscreen,  cur.params,  dur, 1 - fadeT);
      renderFrame(ctx, next.offscreen, next.params,  0,  fadeT);

      // 자막도 페이드
      if (this.showSubtitles) {
        if (cur.subtitle)  renderSubtitle(ctx, cur.subtitle,  1 - fadeT);
        if (next.subtitle) renderSubtitle(ctx, next.subtitle, fadeT);
      }
    }
  }

  _drawFirst() {
    if (this.images.length === 0) {
      this.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      return;
    }
    renderFrame(this.ctx, this.images[0].offscreen, this.images[0].params, 0);
  }

  _totalDuration() {
    return this.images.reduce((sum, img) => sum + img.params.duration + TRANSITION_MS, 0);
  }

  _notifyTime() {
    if (typeof this._onTimeUpdate === 'function') this._onTimeUpdate();
  }
}
