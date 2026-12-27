const g2 = document.getElementById('a').getContext('2d'); g2.fillStyle = '#0a0'; g2.fillRect(0, 0, 180, 180);
const make = (id, o) => document.getElementById(id).getContext('webgl2', o);
const all = [[make('b', {}), [1, 0, 0]], [make('c', { antialias: true, alpha: false }), [0, 0, 1]], [make('d', { preserveDrawingBuffer: true }), [1, 1, 0]]];
let n = 0;
const draw = () => { n++; for (const [g, c] of all) { g.clearColor(...c, 1); g.clear(g.COLOR_BUFFER_BIT); } requestAnimationFrame(draw); }; draw();
setTimeout(() => webkit.messageHandlers.out.postMessage(`drawn ${n} times, lost ${all.map(([g]) => g.isContextLost())}, visible ${document.visibilityState}`), 8000);
setTimeout(() => webkit.messageHandlers.out.postMessage('DONE'), 20000);
