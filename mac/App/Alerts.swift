// Small cards in the corner of the screen while Agent Office is not in front: an agent needs the user, or is done. They can be
// answered right there, or lead to the agent. A panel of our own instead of the system's notifications: those hide the text box
// and the buttons behind a menu, and want a permission first.
import AppKit
import SwiftUI

@MainActor @Observable final class Alerts {
    static let one = Alerts()
    private(set) var ids: [String] = [] // whose cards are up, the newest first
    @ObservationIgnored private(set) var moved = Date() // when the cards last changed places
    @ObservationIgnored private(set) var panel: NSPanel?
    @ObservationIgnored private weak var store: Store?

    // Every state of the engine comes by here, with the agents of the one before it.
    func hear(_ store: Store, _ before: [Agent], _ now: [Agent]) {
        self.store = store
        #if DEV
        return // made-up agents raise no cards over the user's screen; "alert:" in Dev.swift still does
        #endif
        let was = Dictionary(before.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), here = Dictionary(now.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let left = ids.filter { id in here[id].map { !$0.isBusy } ?? false } // back at work: nothing to say any more
        let news = NSApp.isActive ? [] : now.filter { isNews(was[$0.id], $0, store.settings.alerts, inReview: store.review($0.review)?.isGoing == true) }.map(\.id)
        set(news + left.filter { !news.contains($0) })
        for id in news { if let a = here[id] { AccessibilityNotification.Announcement("\(a.title). \(a.statusText).").post() } }
    }
    func show(_ store: Store, _ ids: [String]) { self.store = store; set(ids) }
    func close(_ id: String) { set(ids.filter { $0 != id }) }
    func clear() { set([]) }
    func open(_ id: String?) {
        clear()
        store?.bringForward()
        store?.sheet = nil
        if let id { store?.go(id) }
    }

    private func set(_ now: [String]) {
        if now != ids { ids = now; moved = Date() }
        if now.isEmpty { panel?.orderOut(nil); panel = nil } else if panel == nil, let store { raise(store) }
    }
    private func raise(_ store: Store) {
        let p = Panel(contentRect: NSRect(x: 0, y: 0, width: AlertCards.width, height: 10), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        // Over everything and on every desktop, but the keyboard stays where it is until the user clicks into a text box.
        (p.level, p.collectionBehavior, p.hidesOnDeactivate, p.becomesKeyOnlyIfNeeded, p.isReleasedWhenClosed) = (.statusBar, [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary], false, true, false)
        (p.isOpaque, p.backgroundColor, p.hasShadow, p.title) = (false, .clear, true, "Agent Office alerts")
        // The Mac look follows the Mac; the window follows its theme.
        if store.settings.macAlerts { p.appearance = NSAppearance(named: UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark" ? .darkAqua : .aqua) }
        let area = NSScreen.main?.visibleFrame ?? .zero
        p.contentView = Host(rootView: AlertCards(most: area.height - 24) { [weak p] h in
            p?.setFrame(NSRect(x: area.maxX - AlertCards.width - 12, y: area.maxY - h - 12, width: AlertCards.width, height: h), display: true)
            p?.invalidateShadow()
        }.environment(store))
        panel = p
        p.orderFrontRegardless()
    }
    private final class Panel: NSPanel { override var canBecomeKey: Bool { true } }
    // Without this the first click would only wake the panel up.
    private final class Host<V: View>: NSHostingView<V> { override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } }
}

private struct AlertCards: View {
    @Environment(Store.self) var store
    static let width: CGFloat = 350
    let most: CGFloat, fit: (CGFloat) -> Void
    @State private var height: CGFloat = 10
    var body: some View {
        let ids = Alerts.one.ids, mac = store.settings.macAlerts
        ScrollView {
            VStack(spacing: 8) {
                ForEach(ids.prefix(3), id: \.self) { id in if let a = store.agent(id) { AlertCard(agent: a) } }
                if ids.count > 3 { Button("And \(ids.count - 3) more") { Alerts.one.open(nil) }.buttonStyle(AlertButton(wide: true)).padding(4).modifier(AlertBack(mac: mac, loud: false)) }
            }.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = min($0, most); fit(height) }
        }.scrollBounceBehavior(.basedOnSize).frame(width: Self.width, height: height)
            .foregroundStyle(mac ? Color.primary : Color(store.theme.ink)).tint(mac ? .accentColor : Color(store.theme.accent))
            .onExitCommand { if let id = ids.first { Alerts.one.close(id) } }
    }
}

private struct AlertCard: View {
    @Environment(Store.self) var store
    let agent: Agent
    @State private var over = false
    @State private var all = false      // the whole command is shown
    @State private var since = Date()   // since when it asks this
    private var text: String { store.draft(agent.id).trimmingCharacters(in: .whitespacesAndNewlines) }
    private var ask: Ask? { agent.asks ? agent.ask.flatMap { store.answered.contains($0.id) ? nil : $0 } : nil }

    var body: some View {
        let a = agent, t = store.theme!, mac = store.settings.macAlerts, sent = store.sent[a.id], held = a.waits || over || !text.isEmpty
        let soft = mac ? Color.secondary : Color(t.muted), says = ask?.text ?? (a.asks ? "" : clean(a.line))
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Button { Alerts.one.open(a.id) } label: {
                    HStack(spacing: 10) {
                        if mac { Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 36, height: 36).accessibilityHidden(true) } else { SpriteView(who: store.who(a), height: 44).frame(width: 44) }
                        VStack(alignment: .leading, spacing: 1) {
                            Text(a.title).font(reading(14, .semibold)).lineLimit(1)
                            Text([a.statusText, a.project].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(13)).foregroundStyle(soft).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).help("Open it in Agent Office").accessibilityLabel("Open \(a.title) in Agent Office. \(a.statusText)")
                Button { Alerts.one.close(a.id) } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).foregroundStyle(soft).frame(width: 36, height: 36).contentShape(Rectangle()) }.buttonStyle(.plain).help("Dismiss").accessibilityLabel("Dismiss")
            }
            if !says.isEmpty { Text(linked(says)).font(reading(14)).lineLimit(all ? nil : 3).fixedSize(horizontal: false, vertical: true).help(says) }
            if let ask {
                if !ask.detail.isEmpty { detail(ask.detail, mac) }
                if a.may.answer { answers(ask) } else { Text("Open it to answer.").font(reading(13)).foregroundStyle(soft) }
            } else if !a.asks && !a.isBusy && a.may.send { field(a.status == "error" ? "Tell it what to do" : "Reply") { if !text.isEmpty { store.giveTask(a.id, text) } } }
            if sent?.kind == .failed { Outcome(sent!.note, bad: true) }
        }.padding(12).modifier(AlertBack(mac: mac, loud: a.waits)).disabled(sent?.kind == .sending).onHover { over = $0 }
            .accessibilityElement(children: .contain).accessibilityLabel("Alert from \(a.title)")
            .onChange(of: a.ask?.id) { _, _ in since = Date(); all = false }
            // Good news leaves by itself, unless the user is reading or typing.
            .task(id: held) { if !held, (try? await Task.sleep(for: .seconds(12))) != nil { Alerts.one.close(a.id) } }
    }
    // Nobody should allow what they cannot see, so a long command says that there is more of it.
    private func detail(_ text: String, _ mac: Bool) -> some View {
        let long = text.count > 110 || text.filter { $0 == "\n" }.count > 2
        return VStack(alignment: .leading, spacing: 0) {
            if all { ScrollView { code(text) }.frame(maxHeight: 220).fixedSize(horizontal: false, vertical: text.count < 400) } else { code(text).lineLimit(3) }
            if long { Button(all ? "Show less" : "Show all of it") { all.toggle() }.buttonStyle(.plain).font(reading(13, .semibold)).underline().frame(minHeight: 28).contentShape(Rectangle()) }
        }.padding(.horizontal, 8).padding(.vertical, 6).frame(maxWidth: .infinity, alignment: .leading).background(mac ? Color.primary.opacity(0.07) : Color(store.theme.bg)).clipShape(RoundedRectangle(cornerRadius: mac ? 8 : 0))
    }
    private func code(_ text: String) -> some View { Text(linked(text)).font(.system(size: 12, design: .monospaced)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }
    @ViewBuilder private func answers(_ ask: Ask) -> some View {
        let buttons = ForEach(Array(ask.options.enumerated()), id: \.element.id) { i, o in
            Button(o.label) { answer(ask, o) }.buttonStyle(AlertButton(go: ask.kind == "permission" && i == 0)).help(o.description).lineLimit(1)
        }
        if ask.kind == "permission" {
            HStack(spacing: 8) { if ask.allowText { field("Or say what to do") { answer(ask) } } else { Spacer() }; buttons.fixedSize() }
        } else {
            if !ask.options.isEmpty { ViewThatFits(in: .horizontal) { HStack(spacing: 8) { buttons }; VStack(alignment: .leading, spacing: 6) { buttons } } }
            if ask.allowText || ask.options.isEmpty { field(ask.options.isEmpty ? "Your answer" : "Or type your own") { answer(ask) } }
        }
    }
    private func field(_ hint: String, _ send: @escaping () -> Void) -> some View { AlertField(id: agent.id, hint: hint, send: send) }
    // Cards move up when one leaves, and questions change: a click that was meant for what stood there before is ignored.
    private func answer(_ ask: Ask, _ o: Ask.Option? = nil) {
        guard Date().timeIntervalSince(max(since, Alerts.one.moved)) > 0.6, o != nil || !text.isEmpty else { return }
        store.answer(agent.id, ask, o, text: text)
    }
}
// What one looks like, for Settings. Nothing in it can be pressed.
struct AlertPreview: View {
    private static let agent = try! JSONDecoder().decode(Agent.self, from: Data(#"{"id":" preview","provider":"anthropic","name":"Tidy up the tests","project":"my-app","status":"alert","can":{"answer":true},"ask":{"id":"1","kind":"permission","text":"Can I run this command?","detail":"npm test","allowText":true,"options":[{"id":"allow","label":"Allow"},{"id":"deny","label":"Deny"}]}}"#.utf8))
    var body: some View { AlertCard(agent: Self.agent).frame(width: AlertCards.width).disabled(true).accessibilityHidden(true) }
}
private struct AlertField: View {
    @Environment(Store.self) var store
    let id: String, hint: String, send: () -> Void
    @FocusState private var focus: Bool
    var body: some View {
        let t = store.theme!, mac = store.settings.macAlerts, empty = store.draft(id).isEmpty
        HStack(spacing: 4) {
            TextField("", text: Binding(get: { store.draft(id) }, set: { store.setDraft(id, $0) }), axis: .vertical).lineLimit(1...4).textFieldStyle(.plain).font(reading(14)).focused($focus).onSubmit(send).accessibilityLabel(hint)
                .overlay(alignment: .leading) { if empty { Text(hint).font(reading(14)).foregroundStyle(mac ? Color.secondary : Color(t.muted)).lineLimit(1).allowsHitTesting(false).accessibilityHidden(true) } }
            if !empty { Button(action: send) { Image(systemName: "arrow.up.circle.fill").font(.system(size: 18)).frame(width: 28, height: 28).contentShape(Rectangle()) }.buttonStyle(.plain).foregroundStyle(.tint).help("Send").accessibilityLabel("Send") }
        }.padding(.leading, 10).padding(.trailing, 4).padding(.vertical, 4).frame(minHeight: 36).background(mac ? Color.primary.opacity(0.07) : Color(t.bg))
            .overlay { RoundedRectangle(cornerRadius: mac ? 9 : 0).strokeBorder(focus ? AnyShapeStyle(.tint) : AnyShapeStyle(mac ? Color.primary.opacity(0.2) : Color(t.muted)), lineWidth: focus ? 2 : mac ? 1 : 2) }.clipShape(RoundedRectangle(cornerRadius: mac ? 9 : 0))
    }
}
private struct AlertButton: ButtonStyle {
    @Environment(Store.self) private var store
    var go = false, wide = false
    func makeBody(configuration c: Configuration) -> some View {
        let t = store.theme!, mac = store.settings.macAlerts
        c.label.font(reading(14, .semibold)).padding(.horizontal, 12).frame(maxWidth: wide ? .infinity : nil, minHeight: 36).foregroundStyle(go ? (mac ? .white : Color(t.accentInk)) : mac ? .primary : Color(t.ink))
            .background(go ? (mac ? Color(red: 0, green: 0.4, blue: 0.85) : Color(t.accent)) : mac ? Color.primary.opacity(0.1) : Color(t.panel2)).clipShape(RoundedRectangle(cornerRadius: mac ? 9 : 0)).contentShape(Rectangle()).opacity(c.isPressed ? 0.7 : 1)
    }
}
// What a card lies on: the theme's own panel, or the frosted, rounded one of a Mac notification.
private struct AlertBack: ViewModifier {
    @Environment(Store.self) var store
    let mac: Bool, loud: Bool
    func body(content: Content) -> some View {
        if mac { content.background(Frost()).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)).overlay { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.primary.opacity(0.15), lineWidth: 1) } }
        else { content.background(Color(store.theme.panel)).border(Color(loud ? store.theme.accent : store.theme.muted), width: 2) }
    }
    private struct Frost: NSViewRepresentable {
        func makeNSView(context: Context) -> NSVisualEffectView { let v = NSVisualEffectView(); (v.material, v.blendingMode, v.state) = (.popover, .behindWindow, .active); return v }
        func updateNSView(_ v: NSVisualEffectView, context: Context) {}
    }
}
