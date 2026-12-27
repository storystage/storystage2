// A trial only: what the Mac's own web view can do, on a page served as the app serves the studio.
import AppKit
import WebKit

let html = """
<!doctype html><meta charset=utf-8><canvas id=c></canvas><script type=module>
const out = { ua: navigator.userAgent, secure: isSecureContext, isolated: crossOriginIsolated, sab: typeof SharedArrayBuffer };
const tryIt = async (name, f) => { try { out[name] = await f() } catch (e) { out[name] = 'error: ' + e } };
await tryIt('webgl2', () => { const g = document.getElementById('c').getContext('webgl2'); return g ? g.getParameter(g.VERSION) + ' max ' + g.getParameter(g.MAX_TEXTURE_SIZE) : 'none' });
for (const [w, h, c] of [[1280, 720, 'avc1.640028'], [1920, 1080, 'avc1.640028'], [3840, 2160, 'avc1.640033']])
  await tryIt('video' + h, async () => typeof VideoEncoder === 'undefined' ? 'no VideoEncoder' : (await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: 8e6, framerate: 24 })).supported);
await tryIt('aac', async () => typeof AudioEncoder === 'undefined' ? 'no AudioEncoder' : (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported);
await tryIt('aacEncoded', async () => { let n = 0, bytes = 0, bad = null;
  const e = new AudioEncoder({ output: (c) => { n++; bytes += c.byteLength }, error: (x) => (bad = String(x)) });
  e.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
  const data = new Float32Array(48000 * 2).map((_, i) => Math.sin(i / 20) / 3);
  e.encode(new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: 48000, numberOfChannels: 2, timestamp: 0, data }));
  await e.flush(); return bad ?? n + ' packets, ' + bytes + ' bytes' });
await tryIt('microphone', () => typeof navigator.mediaDevices?.getUserMedia);
await tryIt('opfs', () => typeof navigator.storage?.getDirectory);
await tryIt('offscreen', () => { const g = new OffscreenCanvas(8, 8).getContext('webgl2'); return !!g });
await tryIt('wasmSimd', () => WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11])));
await tryIt('memory', () => String(navigator.deviceMemory));
await tryIt('threads', () => navigator.hardwareConcurrency);
await tryIt('draws8K', () => { const c = new OffscreenCanvas(7680, 4320), g = c.getContext('webgl2', { antialias: false }); return g ? g.drawingBufferWidth + 'x' + g.drawingBufferHeight : 'none' });
await tryIt('gpu', () => { const g = new OffscreenCanvas(8, 8).getContext('webgl2'); const x = g.getExtension('WEBGL_debug_renderer_info'); return x && g.getParameter(x.UNMASKED_RENDERER_WEBGL) });
const speed = async (w, h, codec, frames) => { let n = 0, bytes = 0, bad = null;
  const e = new VideoEncoder({ output: (c) => { n++; bytes += c.byteLength }, error: (x) => (bad = String(x)) });
  e.configure({ codec, width: w, height: h, bitrate: 23e6, framerate: 24 });
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); const t = performance.now();
  for (let i = 0; i < frames && !bad; i++) { g.fillStyle = `hsl(${i * 9} 60% 50%)`; g.fillRect(0, 0, w, h); for (let k = 0; k < 300; k++) { g.fillStyle = `hsl(${k * 7 + i} 80% 60%)`; g.fillRect((k * 131 + i * 11) % w, (k * 97) % h, 160, 90) }
    const f = new VideoFrame(c, { timestamp: i * 41667 }); e.encode(f, { keyFrame: i % 48 === 0 }); f.close(); while (e.encodeQueueSize > 4 && !bad) await new Promise((z) => setTimeout(z, 2)) }
  await e.flush(); return bad ?? `${n} frames, ${bytes} bytes, ${((performance.now() - t) / frames).toFixed(0)} ms a frame` };
await tryIt('encode2160', () => speed(3840, 2160, 'avc1.640033', 48));
await tryIt('encode1080', () => speed(1920, 1080, 'avc1.640028', 48));
webkit.messageHandlers.out.postMessage(JSON.stringify(out, null, 1));
</script>
"""

final class Page: NSObject, WKURLSchemeHandler, WKScriptMessageHandler {
  func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
    let headers = ["Content-Type": "text/html", "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp"]
    task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(html.data(using: .utf8)!)
    task.didFinish()
  }
  func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { print(m.body); exit(0) }
}

let page = Page()
let config = WKWebViewConfiguration()
config.setURLSchemeHandler(page, forURLScheme: "tauri")
config.userContentController.add(page, name: "out")
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 800, height: 600), styleMask: [.titled], backing: .buffered, defer: false)
let view = WKWebView(frame: window.contentView!.bounds, configuration: config)
window.contentView!.addSubview(view)
window.makeKeyAndOrderFront(nil)
if CommandLine.arguments.count > 1 { try! html.write(toFile: "page/index.html", atomically: true, encoding: .utf8) }
view.load(URLRequest(url: URL(string: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "tauri://localhost/")!))
DispatchQueue.main.asyncAfter(deadline: .now() + 150) { print("no answer in 150 seconds"); exit(1) }
app.run()
