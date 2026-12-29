// Agent Office as a Mac app: one window around the same local server that start.command runs.
import Cocoa
import WebKit

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    let server = Process()
    let leash = Pipe() // the server leaves when this closes, so it never outlives the app
    var window: NSWindow!
    var web: WKWebView!
    var link: URL?
    var stopping = false

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Agent Office"
        window.minSize = NSSize(width: 760, height: 520)
        window.contentView = web
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        startServer()
    }

    // MARK: the server

    func startServer() {
        let inside = Bundle.main.bundleURL.appendingPathComponent("Contents")
        server.executableURL = inside.appendingPathComponent("MacOS/node")
        // A small young generation keeps Node from growing its heap for the steady churn of polling.
        server.arguments = ["--max-semi-space-size=1", inside.appendingPathComponent("Resources/server/index.js").path, "--in-app"]
        server.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser
        server.standardInput = leash
        let out = Pipe()
        server.standardOutput = out
        var said = ""
        // It prints its address, and then either keeps running or leaves because another one already runs.
        out.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            said += String(decoding: data, as: UTF8.self)
            guard let r = said.range(of: #"http://127\.0\.0\.1:\d+/\?token=[\w-]+(?=\s)"#, options: .regularExpression), let url = URL(string: String(said[r])) else { return }
            handle.readabilityHandler = { if $0.availableData.isEmpty { $0.readabilityHandler = nil } }
            DispatchQueue.main.async { self.link = url; self.web.load(URLRequest(url: url)) }
        }
        server.terminationHandler = { p in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                if self.stopping || (p.terminationStatus == 0 && self.link != nil) { return }
                self.trouble("Agent Office stopped unexpectedly.", "Quit it and open it again. Your agents and settings are safe.")
            }
        }
        do { try server.run() } catch { trouble("Agent Office could not start.", "Move it to your Applications folder and open it again.") }
    }

    func trouble(_ title: String, _ text: String) {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = text
        box.addButton(withTitle: "Quit")
        box.runModal()
        stopping = true
        NSApp.terminate(nil)
    }

    // MARK: leaving

    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }

    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        guard server.isRunning, !stopping else { return .terminateNow } // someone else's server stays
        busyAgents { count in
            if count > 0 {
                let box = NSAlert()
                box.messageText = count == 1 ? "One agent is still working." : "\(count) agents are still working."
                box.informativeText = "Quitting stops them. Their chats are kept, and a message brings them back."
                box.addButton(withTitle: "Quit")
                box.addButton(withTitle: "Keep working")
                if box.runModal() != .alertFirstButtonReturn { app.reply(toApplicationShouldTerminate: false); return }
            }
            self.stopping = true
            self.server.terminate()
            DispatchQueue.global().async {
                self.server.waitUntilExit()
                DispatchQueue.main.async { app.reply(toApplicationShouldTerminate: true) }
            }
        }
        return .terminateLater
    }

    func busyAgents(_ done: @escaping (Int) -> Void) {
        let finish = { n in DispatchQueue.main.async { done(n) } }
        guard let link, let token = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems?.first?.value, let url = URL(string: "/api/state", relativeTo: link) else { return finish(0) }
        var ask = URLRequest(url: url, timeoutInterval: 2)
        ask.httpShouldHandleCookies = false
        ask.setValue("agent_office=\(token)", forHTTPHeaderField: "Cookie")
        URLSession.shared.dataTask(with: ask) { data, _, _ in
            let state = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
            let agents = state?["agents"] as? [[String: Any]] ?? []
            finish(agents.filter { $0["owned"] as? Bool == true && ["working", "thinking", "question", "input", "alert"].contains($0["status"] as? String ?? "") }.count)
        }.resume()
    }

    // MARK: the page

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let link else { return decisionHandler(.cancel) }
        if url.host == link.host && url.port == link.port { return decisionHandler(.allow) }
        if ["http", "https"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ view: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https"].contains(url.scheme) { NSWorkspace.shared.open(url) }
        return nil
    }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { reload(nil) }

    @objc func reload(_ sender: Any?) { if let link { web.load(URLRequest(url: link)) } }
    // The page already knows this key, so the menu just presses it.
    @objc func settings(_ sender: Any?) {
        web.evaluateJavaScript("(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: ',', code: 'Comma', metaKey: true, bubbles: true, cancelable: true }))")
    }
}

// MARK: menus

func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
    let top = NSMenuItem(), menu = NSMenu(title: title)
    items.forEach(menu.addItem)
    top.submenu = menu
    return top
}
func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
    let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
    i.keyEquivalentModifierMask = mods
    return i
}

let app = NSApplication.shared
let office = App()
app.delegate = office
app.setActivationPolicy(.regular)
let bar = NSMenu()
bar.addItem(menu("Agent Office", [
    item("About Agent Office", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
    item("Settings…", #selector(App.settings(_:)), ","), .separator(),
    item("Hide Agent Office", #selector(NSApplication.hide(_:)), "h"), item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(),
    item("Quit Agent Office", #selector(NSApplication.terminate(_:)), "q"),
]))
bar.addItem(menu("Edit", [
    item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
    item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a"),
]))
bar.addItem(menu("View", [item("Reload", #selector(App.reload(_:)), "r"), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])]))
let windows = menu("Window", [item("Close", #selector(NSWindow.performClose(_:)), "w"), item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:)))])
bar.addItem(windows)
app.mainMenu = bar
app.windowsMenu = windows.submenu
app.run()
