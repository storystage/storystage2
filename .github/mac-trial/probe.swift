// A trial only: what the Mac's own web view can do, on a page served as the app serves the studio.
import AppKit
import WebKit



final class Page: NSObject, WKURLSchemeHandler, WKScriptMessageHandler {
  func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
    let path = task.request.url!.path == "/" ? "/index.html" : task.request.url!.path
    guard let body = FileManager.default.contents(atPath: "page" + path) else { print("missing", path); task.didFailWithError(URLError(.fileDoesNotExist)); return }
    let kind = path.hasSuffix(".js") ? "text/javascript" : path.hasSuffix(".css") ? "text/css" : path.hasSuffix(".svg") ? "image/svg+xml" : path.hasSuffix(".woff2") ? "font/woff2" : path.hasSuffix(".wasm") ? "application/wasm" : "text/html"
    let headers = ["Content-Type": kind, "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Content-Security-Policy": "default-src 'self'; img-src 'self' blob: data: backstage: http://backstage.localhost; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost backstage: http://backstage.localhost"]
    task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(body)
    task.didFinish()
  }
  func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { print(m.body); fflush(stdout); if (m.body as? String) == "DONE" { exit(0) } }
}

let page = Page()
let config = WKWebViewConfiguration()
config.setURLSchemeHandler(page, forURLScheme: "tauri")
config.userContentController.add(page, name: "out")
config.userContentController.addUserScript(WKUserScript(source: try! String(contentsOfFile: ".github/mac-trial/look.js", encoding: .utf8), injectionTime: .atDocumentStart, forMainFrameOnly: true))
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 800, height: 600), styleMask: [.titled], backing: .buffered, defer: false)
let view = WKWebView(frame: window.contentView!.bounds, configuration: config)
window.contentView!.addSubview(view)
window.makeKeyAndOrderFront(nil)
view.load(URLRequest(url: URL(string: "tauri://localhost/" + (CommandLine.arguments.count > 1 ? "?" + CommandLine.arguments[1] : ""))!))
DispatchQueue.main.asyncAfter(deadline: .now() + (CommandLine.arguments.count > 2 ? Double(CommandLine.arguments[2])! : 40)) { print("stopped after 40 seconds"); exit(1) }
app.run()
