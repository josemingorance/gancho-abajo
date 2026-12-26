// Loads the page in Safari's engine, in a nearly transparent window, and reports whether it starts, draws and pauses.
// macOS only. Usage: swiftc -parse-as-library -O tests/webkit.swift -o /tmp/ga-webkit && /tmp/ga-webkit "$PWD/index.html"
import Cocoa
import WebKit

@MainActor
final class Probe: NSObject, WKNavigationDelegate {
    let web: WKWebView
    let window: NSWindow
    let url: URL
    var started = false
    init(url: URL) {
        self.url = url
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let hook = "window.__errs=[];window.addEventListener('error',e=>__errs.push(String(e.message)+' @'+e.lineno));window.addEventListener('unhandledrejection',e=>__errs.push('rejection '+e.reason));window.__frames=0;(function f(){window.__frames++;requestAnimationFrame(f)})();"
        config.userContentController.addUserScript(WKUserScript(source: hook, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1100, height: 700), configuration: config)
        window = NSWindow(contentRect: CGRect(x: 60, y: 60, width: 1100, height: 700), styleMask: [.borderless], backing: .buffered, defer: false)
        super.init()
        window.contentView = web
        window.alphaValue = 0.02
        window.ignoresMouseEvents = true
        window.orderFrontRegardless()
        web.navigationDelegate = self
    }
    func start() { web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent()) }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if started { return }
        started = true
        Task { @MainActor in
            do {
                let js = """
                const wait = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id);
                const key = k => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); window.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true })); };
                const inked = () => { let n = 0; for (const c of document.querySelectorAll('canvas')) { let g = null; try { g = c.getContext('2d'); } catch (e) {} if (!g || c.width < 200) continue; const d = g.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4 * 97) if (d[i]) n++; } return n; };
                await wait(1500);
                const out = { visible: document.visibilityState, engine: (navigator.userAgent.match(/AppleWebKit\\/[\\d.]+/) || ['?'])[0], frames0: __frames, webglRefused: !$('no-gl').hidden, startDisabled: $('b-start').disabled };
                const gl = document.createElement('canvas').getContext('webgl'); out.webgl = !!gl;
                $('b-school').click(); await wait(2500);
                out.mode = $('g-mode').textContent; out.frames1 = __frames; out.hudPixels = inked();
                key('p'); await wait(300); out.pauseShown = !$('card-pause').hidden; key('p'); await wait(300); out.pauseGone = $('card-pause').hidden;
                key('k'); await wait(300); out.helpShown = !$('help').hidden; $('b-help-close').click(); await wait(200);
                key('v'); await wait(600); out.frames2 = __frames;
                out.errs = __errs; return JSON.stringify(out);
                """
                let result = try await web.callAsyncJavaScript(js, arguments: [:], in: nil, contentWorld: .page)
                print(result as? String ?? "no result")
                exit(0)
            } catch { print("WebKit error", error as NSError); exit(1) }
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { print("load failed", error); exit(1) }
}
@main struct Runner { @MainActor static func main() {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let probe = Probe(url: URL(fileURLWithPath: CommandLine.arguments[1]))
    probe.start()
    DispatchQueue.main.asyncAfter(deadline: .now() + 40) { print("WebKit timeout"); exit(1) }
    withExtendedLifetime(probe) { app.run() }
}}
