/**
 * exporter.js
 * canvas.captureStream() + MediaRecorder 기반 WebM 내보내기
 */

async function exportVideo(player, canvas, onProgress) {
  // 코덱 우선순위 탐지
  const codecs = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  const mimeType = codecs.find(c => {
    try { return MediaRecorder.isTypeSupported(c); }
    catch { return false; }
  });

  if (!mimeType) {
    alert('이 브라우저는 영상 내보내기를 지원하지 않습니다.\nChrome 또는 Firefox를 사용해주세요.');
    return;
  }

  const stream   = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 8_000_000,
  });

  const chunks = [];
  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };

  const done = new Promise(resolve => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      const ext  = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
      a.download = `ken-burns-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve();
    };
  });

  recorder.start(100); // 100ms 단위로 데이터 수집

  await player.playForExport(onProgress);

  // 짧은 대기 후 종료 (마지막 프레임 보장)
  await new Promise(r => setTimeout(r, 200));
  recorder.stop();

  await done;
}
