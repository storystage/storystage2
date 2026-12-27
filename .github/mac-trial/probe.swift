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
view.load(URLRequest(url: URL(string: "tauri://localhost/")!))
DispatchQueue.main.asyncAfter(deadline: .now() + 60) { print("no answer in 60 seconds"); exit(1) }
app.run()
