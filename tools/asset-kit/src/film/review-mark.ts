/**
 * The mark on every picture of a video the kit makes. The kit's video is for the people making the
 * film to check: the finished one is exported by them, in StoryStage (owner, 26 Dec 2026).
 */
export const REVIEW_MARK = 'FOR INTERNAL REVIEW ONLY';

/**
 * Runs in the page. Every picture goes through the browser's own video encoder on its way into the
 * MP4, so the mark is drawn there: on the title, the film and the credits alike. `__marked` counts
 * them, and `makeVideo` won't give over a video whose pictures weren't all counted.
 */
export const MARK_EVERY_PICTURE = `(() => {
  const words = 'FOR INTERNAL REVIEW ONLY';
  window.__marked = 0;
  const encoder = window.VideoEncoder && window.VideoEncoder.prototype;
  if (!encoder) return;
  const encode = encoder.encode;
  let canvas = null, pen = null;
  encoder.encode = function (frame, how) {
    const w = frame.displayWidth, h = frame.displayHeight;
    if (!canvas || canvas.width !== w || canvas.height !== h) {
      canvas = new OffscreenCanvas(w, h);
      pen = canvas.getContext('2d', { alpha: false });
    }
    pen.drawImage(frame, 0, 0, w, h);
    const size = Math.round(h / 28), gap = Math.round(size * 0.6);
    pen.font = '700 ' + size + 'px system-ui, sans-serif';
    const wide = pen.measureText(words).width;
    pen.fillStyle = 'rgba(0, 0, 0, 0.65)';
    pen.fillRect(w - wide - gap * 3, gap, wide + gap * 2, size + gap * 1.4);
    pen.fillStyle = '#ffffff';
    pen.textAlign = 'right';
    pen.textBaseline = 'middle';
    pen.fillText(words, w - gap * 2, gap + (size + gap * 1.4) / 2);
    const marked = new VideoFrame(canvas, { timestamp: frame.timestamp, ...(frame.duration ? { duration: frame.duration } : {}) });
    try { encode.call(this, marked, how); window.__marked++; } finally { marked.close(); }
  };
})();`;
