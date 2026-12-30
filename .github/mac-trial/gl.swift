// A trial only: whether this Mac's web view can make a 3D picture at all, and who draws it.
import AppKit
import WebKit
let js = """
(() => { const out = {}; for (const kind of ['webgl2', 'webgl']) { const c = document.createElement('canvas'); c.width = c.height = 8; const gl = c.getContext(kind); if (!gl) { out[kind] = 'none'; continue; } const i = gl.getExtension('WEBGL_debug_renderer_info'); gl.clearColor(1, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); const p = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); out[kind] = `${i ? gl.getParameter(i.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}, textures to ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}, drew ${[...p]}`; } return JSON.stringify(out); })()
"""
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 300), styleMask: [.titled], backing: .buffered, defer: false)
let view = WKWebView(frame: window.contentView!.bounds)
window.contentView!.addSubview(view)
window.makeKeyAndOrderFront(nil)
view.loadHTMLString("<h1>Trial</h1>", baseURL: nil)
DispatchQueue.main.asyncAfter(deadline: .now() + 5) { view.evaluateJavaScript(js) { r, e in print("3D here:", r ?? "nothing", e.map { "\($0)" } ?? ""); exit(0) } }
DispatchQueue.main.asyncAfter(deadline: .now() + 30) { print("3D here: no answer"); exit(1) }
app.run()
