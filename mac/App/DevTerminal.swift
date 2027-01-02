// The shells of the developer room. The engine runs them and keeps what they said; web/terminal.html shows them, in the one web view this app has, which is there only while there is a terminal to look at.
import SwiftUI
import WebKit

@MainActor @Observable final class Terminals: NSObject {
    static let one = Terminals()
    private(set) var web: WKWebView?
    private(set) var note = ""
    private(set) var none = false // this folder has no terminal
    @ObservationIgnored private weak var store: Store?
    @ObservationIgnored private var home: URL?
    @ObservationIgnored private var leaving: Task<Void, Never>?
    @ObservationIgnored private var opening = false
    private struct Made: Decodable { let id: String }
    private struct Row: Decodable, Equatable { let id: String; @L var folder: String; @L var ended: Bool }
    private struct Rows: Decodable { @L var items: [Row] }
    private static let colours = ["bg", "panel", "panel2", "ink", "muted", "accent", "accentInk", "bad"]

    // Opens a shell, or the program in the order's `args`. `type` is typed into it.
    func open(_ store: Store, _ place: Place, _ order: TerminalOrder = TerminalOrder()) async {
        if let id = order.show { return await front(id, store) }
        guard let api = store.api, !opening else { return }
        opening = true; note = ""; none = false
        defer { opening = false }
        do {
            if order.reuse, let one = try await api.get(Rows.self, "/terminals").items.last(where: { !$0.ended && $0.folder == order.folder }) { return await front(one.id, store) }
            var body: [String: Any] = order.agent.map { ["agent": $0] } ?? order.folder.map { ["folder": $0] } ?? place.json
            body["args"] = order.args; body["title"] = order.title
            let made = try await api.post(Made.self, "/terminals", body)
            if let type = order.type { try await api.call("POST", "/terminals/\(API.part(made.id))/input", ["text": type]) }
            await front(made.id, store)
        } catch { note = error.localizedDescription }
    }
    // The last terminal of this folder, or else of any. A new one starts only when the user asks.
    func any(_ store: Store, _ place: Place) async {
        guard let api = store.api, !opening else { return }
        note = ""
        do {
            let at = try await api.get(FolderInfo.self, "/dev" + API.query(place.json)).folder, all = try await api.get(Rows.self, "/terminals").items
            guard store.dev?.tab == "terminal", !opening else { return }
            let going = all.filter { !$0.ended }, mine = going.last { $0.folder == at }
            none = mine == nil
            if let one = mine ?? (web == nil ? going.last : nil) { await front(one.id, store) }
        } catch { note = error.localizedDescription }
    }
    private func front(_ id: String, _ store: Store) async {
        guard let api = store.api, id.allSatisfy(\.isHexDigit) else { return }
        if let web { _ = try? await web.evaluateJavaScript("location.replace('#\(id)')"); web.window?.makeFirstResponder(web); return }
        self.store = store; home = api.base
        let request = api.request("GET", "/"), pair = (request.value(forHTTPHeaderField: "Cookie") ?? "").split(separator: "=", maxSplits: 1).map(String.init)
        guard pair.count == 2, let host = api.base.host, let cookie = HTTPCookie(properties: [.name: pair[0], .value: pair[1], .domain: host, .path: "/", .sameSitePolicy: HTTPCookieStringPolicy.sameSiteStrict, HTTPCookiePropertyKey("HttpOnly"): "TRUE"]) else { return }
        let setup = WKWebViewConfiguration()
        setup.websiteDataStore = .nonPersistent()
        setup.userContentController.add(Ear(self), name: "office")
        // The page gets its colours, says when its last terminal is closed, and hands over the links that a program wrote.
        setup.userContentController.addUserScript(WKUserScript(source: """
            \(paint(store.theme))
            \(NSWorkspace.shared.isVoiceOverEnabled ? "window.officeReads = true;" : "")
            const tell = (m) => webkit.messageHandlers.office.postMessage(m);
            window.open = () => ({ location: { set href(to) { tell(String(to)); } } });
            addEventListener('DOMContentLoaded', () => { let had = false; new MutationObserver(() => { const n = document.getElementById('tabs').childElementCount; if (had && !n) tell('empty'); had = n > 0; }).observe(document.getElementById('tabs'), { childList: true }); });
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        await setup.websiteDataStore.httpCookieStore.setCookie(cookie)
        let web = WKWebView(frame: .zero, configuration: setup)
        web.navigationDelegate = self; web.uiDelegate = self
        web.underPageBackgroundColor = store.theme.bg
        web.setAccessibilityLabel("Terminal")
        var first = URLRequest(url: URL(string: "/terminal.html#\(id)", relativeTo: api.base)!)
        first.setValue(request.value(forHTTPHeaderField: "Cookie"), forHTTPHeaderField: "Cookie")
        web.load(first)
        self.web = web
    }
    private func paint(_ t: Theme) -> String { Self.colours.map { "document.documentElement.style.setProperty('--\($0)', '\((t.file.css["--\($0)"] ?? "").filter { $0.isLetter || $0.isNumber || $0 == "#" })');" }.joined() }
    func wear(_ t: Theme) { web?.underPageBackgroundColor = t.bg; web?.evaluateJavaScript(paint(t)) }

    // What is selected in the terminal in front, or else the last lines it shows.
    func words() async -> String { (try? await web?.evaluateJavaScript("window.officeWords?.() ?? ''")) as? String ?? "" }

    // A minute after the room was left the page goes. The shells stay with the engine, and so does what they said.
    func stay() { leaving?.cancel() }
    func leave(_ store: Store) { leaving = Task { if (try? await Task.sleep(for: .seconds(60))) != nil, store.dev == nil { drop() } } }
    fileprivate func drop() { web?.configuration.userContentController.removeAllScriptMessageHandlers(); web?.stopLoading(); web?.removeFromSuperview(); web = nil }
    fileprivate func heard(_ m: String) {
        switch m {
        case "empty": drop()
        case "back": store?.back()
        default: outside(URL(string: m))
        }
    }
    private func outside(_ url: URL?) { if let url, ["http", "https"].contains(url.scheme) { NSWorkspace.shared.open(url) } }
}
// The page's messages; it holds the terminals weakly, since a web view keeps this for as long as it lives.
private final class Ear: NSObject, WKScriptMessageHandler {
    weak var of: Terminals?
    init(_ t: Terminals) { of = t }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { if let text = m.body as? String { of?.heard(text) } }
}
extension Terminals: WKNavigationDelegate, WKUIDelegate {
    // Nothing but the engine's own page.
    func webView(_ web: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        if let url = a.request.url, let home, url.scheme == home.scheme, url.host == home.host, url.port == home.port, a.targetFrame?.isMainFrame == true { return .allow }
        if a.navigationType == .linkActivated { outside(a.request.url) }
        return .cancel
    }
    func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.reload() }
    // Asked before a link that a program wrote is followed.
    func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage text: String, initiatedByFrame: WKFrameInfo) async -> Bool {
        let box = NSAlert()
        box.messageText = text
        box.addButton(withTitle: "Open"); box.addButton(withTitle: "Cancel")
        return box.runModal() == .alertFirstButtonReturn
    }
}

struct TerminalTab: View {
    @Environment(Store.self) var store
    let place: Place
    private let terminals = Terminals.one
    @State private var empty = false
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 16) { Button("New terminal") { Task { await terminals.open(store, place) } }.buttonStyle(.go).disabled(place.folder.isEmpty);
                if terminals.web != nil { Button("Send to an agent") { Task { let text = await terminals.words(); if text.isEmpty { empty = true } else { empty = false; store.sheet = .hand(Hand(title: "Send this from the terminal", text: text, say: "Please look at this output from my terminal and tell me what is wrong.", folder: place.folder)) } } }.buttonStyle(.pixel).help("What you selected in the terminal, or else its last lines") }
                if terminals.none { Hint("No terminal in this folder yet.") }
                if empty { Hint("There is nothing in the terminal yet.") }
                Outcome(terminals.note, bad: true) }.padding(.horizontal, 20).padding(.vertical, 12)
            if let web = terminals.web { Pane(web: web).id(ObjectIdentifier(web)) } else { Spacer(minLength: 0) }
        }.frame(maxWidth: .infinity, alignment: .leading).onChange(of: store.theme.id) { _, _ in terminals.wear(store.theme) }
    }
}
private struct Pane: NSViewRepresentable {
    let web: WKWebView
    func makeNSView(context: Context) -> NSView { let v = NSView(); put(v); return v }
    func updateNSView(_ v: NSView, context: Context) { if web.superview !== v { put(v) } }
    private func put(_ v: NSView) {
        web.frame = v.bounds; web.autoresizingMask = [.width, .height]
        v.addSubview(web)
        DispatchQueue.main.async { web.window?.makeFirstResponder(web) }
    }
}
