// The window: the top bar, the world with whatever lies over it, and the side panel.
import SwiftUI

struct RootView: View {
    @Environment(Store.self) var store
    @State private var wide: CGFloat = 1360
    var body: some View {
        @Bindable var store = store
        let t = store.theme!
        VStack(spacing: 0) {
            TopBar()
            HStack(spacing: 0) {
                VStack(spacing: 0) {
                    Notice()
                    World()
                }
                Rail()
                if store.panelShows { Panel().frame(width: min(420 * max(1, Comfort.shared.text), max(380, wide - 374))).frame(maxHeight: .infinity).background(Color(t.panel)) } // the scene keeps enough room for readable names
            }
        }
        .foregroundStyle(Color(t.ink)).font(t.body()).background(Color(t.bg)).tint(Color(t.accent))
        .sheet(isPresented: Binding(get: { store.sheet != nil }, set: { if !$0 { store.sheet = nil } })) { SheetView().environment(store) }
        .onChange(of: store.waiting.count, initial: true) { _, n in NSApp.dockTile.badgeLabel = n > 0 ? String(n) : nil }
        .onExitCommand { store.back() }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { wide = $0; store.narrow = $0 < 900 }
    }
}

// The edge between the scene and the panel, always there: a click anywhere on it shows or hides the panel.
private struct Rail: View {
    @Environment(Store.self) var store
    @State private var over = false
    var body: some View {
        let t = store.theme!, on = store.panelShows
        Button { store.togglePanel() } label: {
            VStack(spacing: 14) {
                Image(systemName: on ? "chevron.right.2" : "chevron.left.2").font(.system(size: 13, weight: .black)).foregroundStyle(Color(t.accentInk)).frame(width: 30, height: 46).background(Color(over ? (t.accent.blended(withFraction: 0.14, of: t.ink) ?? t.accent) : t.accent))
                if !on { Text("Front desk").font(t.body()).fixedSize().rotationEffect(.degrees(90)).frame(width: 30).padding(.top, 50) }
                Spacer(minLength: 0)
            }.frame(width: 30).background(Color(over ? t.panel2 : t.bg)).overlay(alignment: .leading) { Color(t.line).frame(width: 3) }.contentShape(Rectangle())
        }.buttonStyle(.plain).onHover { over = $0 }.help("\(on ? "Hide the front desk" : "Show the front desk") (Command+0)").accessibilityLabel(on ? "Hide front desk" : "Show front desk")
    }
}

private struct SheetView: View {
    @Environment(Store.self) var store
    var body: some View {
        let t = store.theme!
        Group {
            switch store.sheet {
            case .search: SearchSheet()
            case .settings(let page): SettingsSheet(page: page)
            case .setup: SetupSheet()
            case .review(let agent): ReviewSheet(agent: agent)
            case .rounds(let id): RoundsSheet(id: id)
            case .remove(let ids): RemoveSheet(ids: ids)
            case .hand(let hand): HandSheet(hand: hand)
            case nil: EmptyView()
            }
        }.foregroundStyle(Color(t.ink)).font(t.body()).background(Color(t.panel)).tint(Color(t.accent)).onExitCommand { store.sheet = nil }
    }
}
// The head every sheet has: what it is, and a way out.
struct SheetHead: View {
    @Environment(Store.self) var store
    let title: String
    var body: some View { HStack(alignment: .top) { Heading(title, 17).padding(.top, 11); Spacer(); IconButton(symbol: "xmark", label: "Close") { store.sheet = nil } }.padding(EdgeInsets(top: 16, leading: 20, bottom: 8, trailing: 12)) }
}

// Whether something covers the world completely.
private struct World: View {
    @Environment(Store.self) var store
    @State private var height: CGFloat = 0
    @State private var foot: CGFloat = 0
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .topLeading) {
                SceneView().frame(maxWidth: .infinity, maxHeight: .infinity).accessibilityHidden(store.chat != nil || store.dev != nil)
                if let id = store.chat { ChatView(id: id).id(id).frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(store.theme.panel)) }
                if store.dev != nil { DevRoom().frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(store.theme.panel)) }
                if let id = store.selected { popup(id, g.size) }
            }
        }.clipped()
    }
    // Beside its worker where it fits, else over it.
    private func popup(_ id: String, _ size: CGSize) -> some View {
        _ = store.sceneMoved
        let width = min(580, size.width - 28), most = size.height - 28, low = most < 560 ? 0 : min(foot, most * 0.6), h = min(height + low + 2, most) // in a low window all of it scrolls together
        let at = place(store.frameOf(id) ?? CGRect(x: 0, y: 14, width: 0, height: 0), CGSize(width: width, height: h), CGRect(x: 14, y: 14, width: size.width - 28, height: most))
        return VStack(spacing: 0) {
            ScrollView { VStack(spacing: 0) { Popup(id: id); if most < 560 { Popup(id: id, foot: true) } }.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }.keepsScroll(id) }.scrollBounceBehavior(.basedOnSize)
            if most >= 560 {
                Color(store.theme.rim).frame(height: 2)
                ScrollView { Popup(id: id, foot: true).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { foot = $0 } }.scrollBounceBehavior(.basedOnSize).frame(height: low)
            }
        }
            .id(id).frame(width: width, height: max(h, 60)).background(Color(store.theme.panel)).border(Color(store.theme.ink), width: 3).overlay(Rectangle().stroke(Color(store.theme.line), lineWidth: 4).padding(-2))
            .background(ClickAway { [store] in let n = store.opens; return { if store.selected == id && store.opens == n { store.selected = nil } } })
            .offset(x: at.x, y: at.y).accessibilityElement(children: .contain).accessibilityAddTraits(.isModal)
    }
}
// A click elsewhere in the window: `pressed` is called when the mouse goes down outside this view, and what it returns when it
// is up again and the click has done what it does, so that whoever opened something else with it is not undone.
private struct ClickAway: NSViewRepresentable {
    let pressed: () -> () -> Void
    func makeNSView(context: Context) -> Ground { Ground() }
    func updateNSView(_ v: Ground, context: Context) { v.pressed = pressed }
    final class Ground: NSView {
        var pressed: (() -> () -> Void)?
        private var monitor: Any?, then: (() -> Void)?
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let monitor { NSEvent.removeMonitor(monitor) }
            monitor = window == nil ? nil : NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .leftMouseUp]) { [weak self] e in self?.saw(e); return e }
        }
        private func saw(_ e: NSEvent) {
            if e.type == .leftMouseUp { return finish() }
            guard let window, e.window === window, window.isKeyWindow, window.childWindows?.contains(where: \.isVisible) != true, // not the click that only wakes the window or closes a list
                  let content = window.contentView, content.bounds.contains(content.convert(e.locationInWindow, from: nil)), !bounds.contains(convert(e.locationInWindow, from: nil)) else { then = nil; return }
            then = pressed?()
            RunLoop.main.perform { [weak self] in if NSEvent.pressedMouseButtons & 1 == 0 { self?.finish() } } // a text field keeps the end of the click to itself
        }
        private func finish() { guard let act = then else { return }; then = nil; DispatchQueue.main.async(execute: act) }
    }
}
// Where a box of `size` goes next to `anchor` without covering it, if there is room.
func place(_ anchor: CGRect, _ size: CGSize, _ a: CGRect, gap: CGFloat = 12) -> CGPoint {
    func clamp(_ v: CGFloat, _ lo: CGFloat, _ hi: CGFloat) -> CGFloat { max(lo, min(v, hi)) }
    let y = clamp(anchor.minY, a.minY, a.maxY - size.height), x = clamp(anchor.minX, a.minX, a.maxX - size.width)
    if size.height <= a.height {
        if anchor.maxX + gap + size.width <= a.maxX { return CGPoint(x: max(a.minX, anchor.maxX + gap), y: y) }
        if anchor.minX - gap - size.width >= a.minX { return CGPoint(x: min(anchor.minX - gap, a.maxX) - size.width, y: y) }
    }
    if size.width <= a.width {
        if anchor.maxY + gap + size.height <= a.maxY { return CGPoint(x: x, y: max(a.minY, anchor.maxY + gap)) }
        if anchor.minY - gap - size.height >= a.minY { return CGPoint(x: x, y: min(anchor.minY - gap, a.maxY) - size.height) }
    }
    return CGPoint(x: anchor.midX > a.midX ? a.minX : max(a.minX, a.maxX - size.width), y: clamp(anchor.minY, a.minY, max(a.minY, a.maxY - size.height)))
}

// A coffee cup in the same big pixels as the app's art, filled with the button's ink.
struct PixelCup: Shape {
    static let art = ["..#..#......", "..#..#......", "............", "###########.", "########..#.", "########..#.", "###########.", "########....", ".######.....", "............", "############"]
    func path(in r: CGRect) -> Path {
        let rows = Self.art, w = r.width / 12, h = r.height / CGFloat(rows.count)
        var p = Path()
        for (y, row) in rows.enumerated() { for (x, c) in row.enumerated() where c == "#" { p.addRect(CGRect(x: r.minX + CGFloat(x) * w, y: r.minY + CGFloat(y) * h, width: w + 0.5, height: h + 0.5)) } }
        return p
    }
}

private struct TopBar: View {
    @Environment(Store.self) var store
    var body: some View {
        let t = store.theme!, n = store.waiting.count
        // Words where they fit, then pictures, then only the plan that is closest to running out, then none.
        ViewThatFits(in: .horizontal) { bar(t, n, words: true, rings: 99); bar(t, n, words: false, rings: 99); bar(t, n, words: false, rings: 1); bar(t, n, words: false, rings: 0) }
            .lineLimit(1).padding(.horizontal, 14).padding(.vertical, 9).frame(maxWidth: .infinity).background(Color(t.panel)).overlay(alignment: .bottom) { Color(t.line).frame(height: 3) }
    }
    private func bar(_ t: Theme, _ n: Int, words: Bool, rings: Int) -> some View {
        let plans = store.state?.plans ?? [], shown = rings >= plans.count ? plans : Array(plans.sorted { ($0.limits.map(\.used).max() ?? 0) > ($1.limits.map(\.used).max() ?? 0) }.prefix(rings))
        return HStack(spacing: 10) {
            Choices(label: "World", options: [Choice(id: "office", label: "Office"), Choice(id: "tower", label: "Tower")], value: store.chat == nil && store.dev == nil ? store.world : "") { (store.chat, store.dev) = (nil, nil); store.setWorld($0) }.fixedSize()
            Button(n > 0 ? "\(n) \(n == 1 ? "needs" : "need") you" : "All good") { store.nextWaiting() }.buttonStyle(.pixel(n > 0 ? .alert : .bare)).disabled(n == 0).help(n > 0 ? "Go to the next one (Command+J)" : "")
            HStack(spacing: 28) { ForEach(shown) { PlanRing(plan: $0) } }.padding(.horizontal, 6).accessibilityElement(children: .contain).accessibilityLabel("Plan usage")
            Spacer(minLength: 4)
            cup
            button("Developer room", "hammer.fill", words, store.dev != nil ? .pixel(.on) : .pixel, key: "Command+Shift+D") { store.dev == nil ? store.openDev() : (store.dev = nil) }.accessibilityAddTraits(store.dev != nil ? .isSelected : [])
            button("Open CLI", "terminal.fill", words, .pixel, key: "Command+Shift+T") { store.openCli() }
            button("New agent", "plus", words, store.panelShows && store.tab == "desk" && store.state?.agents.isEmpty == false ? .pixel : .go, key: "Command+N") { store.newAgent() }
            IconButton(symbol: "magnifyingglass", label: "Search") { store.sheet = .search }.help("Search everything (Command+F)")
            IconButton(symbol: "gearshape.fill", label: "Settings") { store.sheet = .settings("defaults") }.help("Settings (Command+comma)")
        }
    }
    // The same setting as in the developer room's Tools, on or off with one click: with Amphetamine where it is installed.
    private var cup: some View {
        let a = store.state?.awake ?? Awake(), on = !["", "off"].contains(store.settings.awake), note = store.notes["awake"]
        let bad = note?.bad == true ? note?.text ?? "" : a.why
        let says = !bad.isEmpty ? bad : on ? "On: this Mac stays awake, \(store.settings.awakeScreen == true ? "and so does its screen" : "its screen may turn off"). Click to let it sleep." : "Keep this Mac awake, \(a.amphetamine ? "with Amphetamine" : "with macOS")"
        return Button { store.save("awake", ["awake": on ? "off" : a.amphetamine ? "amphetamine" : "mac"]) } label: { HStack(spacing: 6) { if bad.isEmpty { PixelCup().frame(width: 18, height: 16) } else { Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 16, weight: .semibold)) }; if on { Text("Awake ON").fixedSize() } } }
            .buttonStyle(.pixel(on ? .awake : .plain)).help(says).accessibilityLabel("Keep this Mac awake").accessibilityValue(on ? "On" : "Off").accessibilityHint(says).accessibilityAddTraits(on ? .isSelected : [])
    }
    private func button(_ label: String, _ symbol: String, _ words: Bool, _ look: Pixel, key: String = "", _ act: @escaping () -> Void) -> some View {
        Button(action: act) { if words { Text(label) } else { Image(systemName: symbol).font(.system(size: 16, weight: .semibold)) } }.buttonStyle(look).help(key.isEmpty ? label : "\(label) (\(key))").accessibilityLabel(label)
    }
}
// One ring for each plan: its agents' mark, then the limit closest to running out, in its agents' colour. A click shows the rest.
private struct PlanRing: View {
    @Environment(Store.self) var store
    let plan: Plan
    @State private var open = false
    var body: some View {
        let t = store.theme!, colour = t.provider(plan.provider)?.main ?? t.good, used = plan.limits.map(\.used).max() ?? 0, hot = used >= 90 || !plan.warnings.isEmpty, says = ((plan.limits.isEmpty ? [spentText(plan)] : plan.limits.map { [$0.label, "\(Int($0.used.rounded()))% used", resets($0.resets)].filter { !$0.isEmpty }.joined(separator: ", ") }) + plan.warnings.map(\.text)).joined(separator: "\n")
        Button { open = true } label: {
            HStack(spacing: 10) {
                MarkView(provider: plan.provider, harness: plan.id).overlay(Color(colour)).mask(MarkView(provider: plan.provider, harness: plan.id))
                ZStack {
                    Circle().stroke(Color(t.panel2), lineWidth: 4)
                    Circle().trim(from: 0, to: min(used, 100) / 100).stroke(Color(plan.warnings.isEmpty ? colour : t.bad), style: StrokeStyle(lineWidth: 4, lineCap: .butt)).rotationEffect(.degrees(-90))
                    Text(plan.limits.isEmpty ? count(plan.spent ?? 0) : String(Int(used.rounded()))).font(reading(plan.limits.isEmpty ? 10 : 12, hot ? .heavy : .semibold)).minimumScaleFactor(0.7).foregroundStyle(Color(hot ? t.bad : t.ink)).frame(width: 26)
                }.frame(width: 34, height: 34)
            }.padding(.vertical, 2).contentShape(Rectangle())
        }.buttonStyle(.plain).help("\(plan.label)\n\(says)").accessibilityLabel("Plan usage of \(plan.label). \(says.replacingOccurrences(of: "\n", with: ". "))")
            .popover(isPresented: $open, arrowEdge: .bottom) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        PlanSummary(plan: plan)
                        PlanLimits(plan: plan)
                        HStack { Button("All usage") { open = false; store.show("usage") }.buttonStyle(.quiet); Spacer() }
                    }.padding(16)
                }.frame(width: 340, height: plan.limits.isEmpty ? 300 : min(600, 350 + CGFloat(plan.limits.count) * 50)).foregroundStyle(Color(t.ink)).background(Color(t.panel)).environment(store).onAppear { store.notes = [:] }
            }
    }
}
func spentText(_ p: Plan) -> String { "\(count(p.spent ?? 0)) tokens today. It does not report a limit." }

private struct Notice: View {
    @Environment(Store.self) var store
    var body: some View {
        let t = store.theme!, news = store.state?.notice ?? ""
        if !store.notice.isEmpty { bar { Text(store.notice).foregroundStyle(Color(t.ink)) } }
        else if let w = store.warning {
            bar {
                Text(w.text).foregroundStyle(Color(w.level == "stop" ? t.bad : t.ink))
                Button("Limits") { store.sheet = .settings("usage") }.buttonStyle(.go)
                Button("OK") { store.read(w) }.buttonStyle(.pixel)
            }
        }
        else if !news.isEmpty && news != store.readNotice { bar { Text(news).textSelection(.enabled); Button("OK") { store.readNotice = news }.buttonStyle(.pixel) } }
        else if let r = store.notes["removed"], !r.text.isEmpty, !(store.panelShows && store.tab == "agents") { bar { Text(r.text); Button("OK") { store.notes["removed"] = nil }.buttonStyle(.pixel) } }
        else if store.state?.agents.isEmpty == true && store.dev == nil { bar { Text("Nobody is at work yet. Say what you need at the front desk, or open an agent in any tool and it walks in by itself."); Button("Start an agent") { store.newAgent() }.buttonStyle(.go) } }
    }
    private func bar<C: View>(@ViewBuilder _ c: () -> C) -> some View { HStack(spacing: 18, content: c).font(reading(17)).frame(maxWidth: .infinity).padding(.horizontal, 16).padding(.vertical, 10).background(Color(store.theme.panel2)) }
}

// Theme cards, each dressed in its own colours. Used by the Theme menu and the Look page.
struct ThemeCards: View {
    @Environment(Store.self) var store
    var columns = 1
    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(spacing: 8), count: columns), spacing: 8) {
            ForEach(Theme.list) { x in
                if let t = x.id == store.theme.id ? store.theme : Theme.load(x.id) {
                    Button { store.setTheme(x.id) } label: {
                        HStack(spacing: 14) { ThemeFace(theme: t, provider: store.order.first ?? "anthropic"); Text(x.name).font(t.body()); Spacer(minLength: 0) }.frame(minHeight: 88)
                            .foregroundStyle(Color(t.ink)).padding(10).background(Color(t.bg)).border(Color(x.id == store.theme.id ? t.accent : t.line), width: x.id == store.theme.id ? 4 : 2).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityAddTraits(x.id == store.theme.id ? .isSelected : [])
                }
            }
        }.onDisappear { Theme.forget(but: store.theme.id) }
            .task { if await Fonts.fetch(Theme.list.compactMap { Theme.load($0.id) }.flatMap(\.families), into: Prefs.dir) { store.wear(store.theme.id) } }
    }
}
private struct ThemeFace: View {
    let theme: Theme, provider: String
    var body: some View {
        let scale = max(1, (72 / theme.pose("boss").h).rounded()), s = theme.sprite(Who(provider: provider), scale: scale)
        if let f = s.frames.first { Image(decorative: f, scale: 1).resizable().interpolation(theme.fine > 1 ? .high : .none).frame(width: s.size.width, height: s.size.height) }
    }
}
