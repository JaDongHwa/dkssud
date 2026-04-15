/**
 * script.js
 * 대본 파싱 및 이미지별 지속시간 계산
 */

// 읽기 속도 옵션 (글자/초)
const READING_SPEEDS = {
  slow:   3.5,  // 느리게 — 자막 낭독, 설명 영상
  normal: 5.0,  // 보통  — 일반 나레이션
  fast:   7.0,  // 빠르게 — 빠른 진행
};

/**
 * 대본 텍스트를 장면(세그먼트) 배열로 파싱
 * 빈 줄(엔터 두 번) 기준으로 분리하고, 단락 내 개행은 공백으로 합침
 *
 * @param {string} text
 * @returns {string[]}
 */
function parseScript(text) {
  return text
    .split(/\n{2,}/)
    .map(para => para.replace(/\n/g, ' ').trim())
    .filter(s => s.length > 0);
}

/**
 * 텍스트 길이 기반으로 지속시간(ms) 계산
 * 한국어 기준: 글자 수 / 속도 + 문장부호 추가 휴지
 *
 * @param {string} text
 * @param {string} speed - 'slow' | 'normal' | 'fast'
 * @returns {number} ms (최소 2초, 최대 60초)
 */
function calcDurationFromText(text, speed = 'normal') {
  const charsPerSec = READING_SPEEDS[speed] ?? READING_SPEEDS.normal;
  const chars   = text.trim().length;
  const pauses  = (text.match(/[.!?。！？,，、]/g) ?? []).length * 300; // 부호당 0.3초
  const baseMs  = Math.ceil((chars / charsPerSec) * 1000);
  return Math.max(2000, Math.min(60000, baseMs + pauses));
}

/**
 * ms → "M분 S초" 문자열
 * @param {number} totalMs
 * @returns {string}
 */
function fmtDuration(totalMs) {
  const m = Math.floor(totalMs / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  return m > 0 ? `${m}분 ${s}초` : `${s}초`;
}
