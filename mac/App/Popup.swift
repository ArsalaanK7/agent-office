// What hangs next to a worker when it is clicked.
import SwiftUI

// `foot`: what the user can do stays in sight at its lower edge, and what the agent said scrolls above it.
struct Popup: View {
    @Environment(Store.self) var store
    let id: String
    var foot = false
    @State private var last: Agent?      // someone who leaves while the user looks stays readable
    @State private var stopping = false
    @State private var context = false
    @State private var plan = false
    @State private var quotes = false
    @State private var asked = (id: "", text: "")   // what the user last wrote to it
    @State private var efforts: [String] = []
    private static var effortLists: [String: [String]] = [:]
    private struct Efforts: Decodable { let efforts: [String] }

    var body: some View { Group { if let a = store.agent(id) ?? last.map(store.current) { if foot { actions(a) } else { content(a) } } }.onChange(of: store.agent(id), initial: true) { _, now in if let now { last = now } }.onChange(of: id) { _, _ in stopping = false; context = false; plan = false } }

    @ViewBuilder private func content(_ a: Agent) -> some View {
        let t = store.theme!, said = clean(a.status == "error" || (a.said.isEmpty && !a.isBusy && !a.asks) ? a.line : a.said) // at work without an earlier reply: nothing yet
        VStack(alignment: .leading, spacing: 14) {
            let about = VStack(alignment: .leading, spacing: 6) {
                NamePlate(agent: a).id(a.id)
                HStack(spacing: 10) { StatusChip(agent: a); if let l = a.limit { PropView(name: "flag.\(l)") } }
                if a.pr == "changes" { ChangesChip() }
                HStack(spacing: 8) { MarkView(provider: a.provider, harness: a.harness); Hint(a.runs).lineLimit(2).help(a.runs) }
                let where_ = [a.project, a.git.map { "on \($0.branch)" } ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")
                if !where_.isEmpty { Text(where_).font(reading(15, .semibold)).foregroundStyle(Color(t.ink)).lineLimit(1).textSelection(.enabled).help(a.folder ?? "") }
                if hasUsage(a) { ContextButton(agent: a, open: $context) }
            }.frame(idealWidth: 220, maxWidth: .infinity, alignment: .leading)
            let tools = HStack(spacing: 2) {
                if a.parentId == nil && !a.gone { pin(a); IconButton(symbol: "trash", label: "Remove this agent") { store.sheet = .remove([a.id]) } }
                more(a)
                IconButton(symbol: "xmark", label: "Close") { store.selected = nil }
            }
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 14) { SpriteView(who: store.who(a)); about; tools }
                VStack(alignment: .leading, spacing: 10) { HStack(alignment: .top) { SpriteView(who: store.who(a)); Spacer(minLength: 0); tools }; about }
            }
            if context && hasUsage(a) { ContextFacts(agent: a) }
            if !a.gone, let n = a.images?.count, n > 0 {
                Text("\(plural(n, "image")) in the chat. Press Open chat below to see \(n == 1 ? "it" : "them").").font(reading(15, .semibold)).frame(maxWidth: .infinity, alignment: .leading).padding(10).background(Color(t.panel2)).overlay(alignment: .leading) { Color(t.accent).frame(width: 4) }
            }
            if a.asks { TalkBox(agent: a) }
            if !a.plan.isEmpty || !a.step.isEmpty { Progress(agent: a, open: $plan) }
            // While the agent shows what it is doing, the last message and response wait behind one line.
            if !a.step.isEmpty { Fold("Last message and response", open: $quotes) { quoteViews(a, said) } } else { quoteViews(a, said) }
            ReviewCard(agent: a)
        }.padding(20)
        .task(id: "\(a.id) \(a.updatedAt)") {
            // A helper is written to by its manager, not by the user.
            struct Asked: Decodable { var text: String }
            if a.parentId == nil, let got = try? await store.api?.get(Asked.self, "/agents/\(API.part(a.id))/asked") { asked = (a.id, got.text) }
        }
    }
    private func actions(_ a: Agent) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if !a.asks { TalkBox(agent: a) }
            if stopping && a.may.stop {
                HStack(spacing: 10) {
                    Button("Yes, stop it") { stopping = false; Task { await store.run(a.id, "stop", [:], done: "Stopped.") } }.buttonStyle(.pixel(.bad, wide: true))
                    Button("Keep it going") { stopping = false }.buttonStyle(.pixel(.plain, wide: true))
                }.accessibilityElement(children: .contain).accessibilityLabel("Stop this agent?")
            } else if !a.gone {
                let ways = Group {
                    Button { store.openChat(a.id) } label: { Text("Open chat").fixedSize() }.buttonStyle(.pixel(.plain, small: true, wide: true))
                    if let g = a.git, g.changed > 0 { Button { store.openDev(agent: a.id, tab: "git") } label: { Text(plural(g.changed, "change")).fixedSize() }.buttonStyle(.pixel(.plain, small: true, wide: true)) }
                    if store.canReview(a) { Button { store.sheet = .review(a.id) } label: { Text("Code review").fixedSize() }.buttonStyle(.pixel(.plain, small: true, wide: true)) }
                    if a.may.stop { Button { stopping = true } label: { Text("Stop").fixedSize() }.buttonStyle(.pixel(.plain, small: true, wide: true)) }
                    Opener(agent: a)
                }
                ViewThatFits(in: .horizontal) { HStack(spacing: 10) { ways }; LazyVGrid(columns: Array(repeating: GridItem(spacing: 10), count: 3), spacing: 10) { ways } }
            }
        }.padding(.horizontal, 20).padding(.vertical, 14)
    }
    @ViewBuilder private func quoteViews(_ a: Agent, _ said: String) -> some View {
        if asked.id == a.id && !asked.text.isEmpty { Quoted(label: "Last message", text: asked.text, place: store.place(of: a), key: "asked \(a.id) \(asked.text)").id("asked \(a.id) \(asked.text)") }
        if !said.isEmpty { Quoted(label: "Last response", text: said, place: store.place(of: a), key: "\(a.id) \(said)").id("\(a.id) \(said)") }
    }
    private func hasUsage(_ a: Agent) -> Bool { a.used?.context ?? 0 > 0 || a.used?.tokens ?? 0 > 0 }
    // What is needed now and then, so that the window itself shows only what the agent is doing.
    @ViewBuilder private func more(_ a: Agent) -> some View {
        let mode = a.permission ?? "", mine = a.parentId == nil && !a.gone, tests = mine && !a.isBusy && !a.asks && a.git != nil && !store.project(a.folder).test.isEmpty
        if tests || canRest(a) || !mode.isEmpty || a.effort != nil {
            Menu {
                if tests { Button("Run tests") { store.runTests(a) } }
                if canRest(a) { Button("Send to break room") { Task { await store.run(a.id, "rest", [:], done: "Sent to the break room.") } } }
                if !mode.isEmpty {
                    Section("Permissions") {
                        ForEach(permissionOptions(store.harness(a.harness), off: a.may.permission ? "" : "This cannot be changed while it runs.")) { o in
                            Button { store.setPermission(a, o.id) } label: { if o.id == mode { Label(o.label, systemImage: "checkmark") } else { Text(o.label) } }.disabled(!o.off.isEmpty).help(o.off)
                        }
                    }
                }
                if a.effort != nil && !a.may.readOnly && !efforts.isEmpty {
                    Section("Effort") {
                        ForEach(efforts, id: \.self) { level in
                            Button { store.setEffort(a, level) } label: { if level == a.effort { Label(level, systemImage: "checkmark") } else { Text(level) } }
                        }
                    }
                }
            } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .semibold)).frame(width: 30, height: 34) }
                .menuStyle(.button).buttonStyle(.bare).menuIndicator(.hidden).fixedSize().help("More").accessibilityLabel("More")
                .task(id: "\(a.harness) \(a.model) \(a.effort != nil)") {
                    let key = "\(a.harness) \(a.model)"
                    if let cached = Self.effortLists[key] { efforts = cached; return }
                    efforts = []
                    if a.effort != nil, let found = try? await store.api?.get(Efforts.self, "/windows" + API.query(["harness": a.harness, "model": a.model])), !Task.isCancelled {
                        efforts = found.efforts
                        Self.effortLists[key] = found.efforts
                    }
                }
        }
    }
    // Pins where the agent is now: the desk or the break room.
    @ViewBuilder private func pin(_ a: Agent) -> some View {
        if !a.pr.isEmpty && a.pinned.isEmpty && a.place == "desk" { // the engine keeps it there; there is nothing to unpin
            Image(systemName: "pin.fill").font(.system(size: 17, weight: .semibold)).foregroundStyle(Color(store.theme.muted)).frame(width: 30, height: 34)
                .help("At its desk until the pull request is merged").accessibilityLabel("Pinned until the pull request is merged")
        } else if ["desk", "break"].contains(a.place) {
            let on = !a.pinned.isEmpty, room = (on ? a.pinned : a.place) == "break" ? "break room" : "desk"
            Button { Task { await store.run(a.id, "pin", ["to": on ? "" : a.place], done: on ? "Unpinned." : "Pinned to the \(room).") } } label: {
                Image(systemName: on ? "pin.fill" : "pin").font(.system(size: 17, weight: .semibold)).foregroundStyle(Color(on ? store.theme.accent : store.theme.ink)).frame(width: 30, height: 34)
            }.buttonStyle(.bare).help(on ? "Pinned to the \(room)" : "Pin to the \(room)").accessibilityLabel(on ? "Pinned to the \(room)" : "Pin to the \(room)")
        }
    }
    // Only a manager at its desk with nothing going on, its employees included.
    private func canRest(_ a: Agent) -> Bool {
        let free = { (x: Agent) in !x.isBusy && !x.asks }
        return a.parentId == nil && !a.gone && a.pinned.isEmpty && a.pr.isEmpty && a.place == "desk" && free(a) && !store.agents.contains { $0.parentId == a.id && !free($0) }
    }
}
struct StatusChip: View {
    @Environment(Store.self) var store
    let agent: Agent
    // Only a state that needs the user is filled. The others are plain words behind a dot, so that none looks like a button.
    var body: some View {
        let t = store.theme!, words = Text(agent.gone ? "Gone" : agent.statusText).font(t.body())
        if agent.waits && !agent.gone { words.padding(.horizontal, 10).padding(.vertical, 5).foregroundStyle(Color(t.alertInk)).background(Color(t.alert)) } else {
            HStack(spacing: 8) { Color(agent.isBusy || agent.status == "done" ? t.good : t.muted).frame(width: 9, height: 9).accessibilityHidden(true); words }.padding(.vertical, 5)
        }
    }
}
struct ChangesChip: View {
    @Environment(Store.self) var store
    var body: some View { let t = store.theme!; Text("Changes requested").font(t.body()).padding(.horizontal, 10).padding(.vertical, 5).foregroundStyle(Color(t.alertInk)).background(Color(t.alert)) }
}
// A line that opens.
struct Fold<Content: View>: View {
    @Environment(Store.self) var store
    let label: String; @Binding var open: Bool
    @ViewBuilder let content: Content
    init(_ label: String, open: Binding<Bool>, @ViewBuilder content: () -> Content) { self.label = label; _open = open; self.content = content() }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { open.toggle() } label: { HStack(spacing: 8) { Image(systemName: "arrowtriangle.right.fill").font(.system(size: 9)).rotationEffect(.degrees(open ? 90 : 0)); Text(label).font(store.theme.body()) }.frame(minHeight: 36).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityValue(open ? "Open" : "Closed")
            if open { content }
        }
    }
}
// What it is at. The plan and the earlier steps wait behind one line that says how far it is.
private struct Progress: View {
    @Environment(Store.self) var store
    let agent: Agent; @Binding var open: Bool
    var body: some View {
        let plan = agent.plan, done = plan.filter { $0.status == "done" }.count, before = (agent.status == "working" ? agent.steps.dropLast() : agent.steps[...]).suffix(4).reversed()
        Framed(label: agent.step.isEmpty ? "Plan" : "Right now") {
            if !agent.step.isEmpty { Text(linked(agent.step)).font(reading(16, .semibold)).fixedSize(horizontal: false, vertical: true) }
            if !plan.isEmpty || !before.isEmpty {
                Fold(plan.isEmpty ? "Earlier steps" : "Plan, \(done) of \(plan.count) done", open: $open) {
                    if !plan.isEmpty { Capped(most: 200) { VStack(alignment: .leading, spacing: 8) { ForEach(Array(plan.enumerated()), id: \.offset) { item($1) } } } }
                    if !agent.step.isEmpty && !before.isEmpty { VStack(alignment: .leading, spacing: 4) { ForEach(Array(before.enumerated()), id: \.offset) { Hint($1).lineLimit(1) } }.accessibilityElement(children: .combine).accessibilityLabel("Before that: \(before.joined(separator: ", "))") }
                }
            }
        }
    }
    private func item(_ x: PlanItem) -> some View {
        let t = store.theme!
        return HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: ["done": "checkmark.square.fill", "now": "arrowtriangle.right.fill"][x.status] ?? "square").frame(width: 16).foregroundStyle(Color(x.status == "done" ? t.good : t.ink))
            Text(linked(x.text)).fixedSize(horizontal: false, vertical: true).foregroundStyle(Color(x.status == "now" ? t.ink : t.muted))
        }.font(reading(16, x.status == "now" ? .semibold : .regular))
            .accessibilityElement(children: .ignore).accessibilityLabel("\(x.text), \(["done": "done", "now": "at it now"][x.status] ?? "still to do")")
    }
}
private struct Quoted: View {
    let label: String, text: String, place: Place?, key: String
    @State private var height: CGFloat = 0
    var body: some View {
        Framed(label: label) { ScrollView { Prose(text, place: place).frame(maxWidth: .infinity, alignment: .leading).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }.keepsScroll(key) }.scrollBounceBehavior(.basedOnSize).frame(height: min(max(height, 20), 230)) }
    }
}
private struct ContextButton: View {
    @Environment(Store.self) var store
    let agent: Agent; @Binding var open: Bool
    var body: some View {
        let t = store.theme!, used = agent.contextUsed
        Button { open.toggle() } label: {
            HStack(spacing: 8) {
                Text(used.map { "Context \($0)%" } ?? "Usage").fixedSize()
                if let used { ZStack(alignment: .leading) { Color(t.panel2); Color(used >= 90 ? t.bad : t.good).frame(width: 48 * CGFloat(min(used, 100)) / 100) }.frame(width: 48, height: 8) }
                Image(systemName: "arrowtriangle.right.fill").font(.system(size: 9)).rotationEffect(.degrees(open ? 90 : 0))
            }.font(reading(15)).foregroundStyle(Color(t.muted)).frame(minHeight: 32).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(used.map { "Context, \($0)% full" } ?? "Usage").accessibilityValue(open ? "Open" : "Closed")
    }
}
private struct ContextFacts: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View {
        let all = usedText(agent.used, context: false)
        VStack(alignment: .leading, spacing: 4) {
            ForEach(contextLines(agent.used) + (all.isEmpty ? [] : ["Used in all: \(all)"]), id: \.self) { Hint($0) }
            Button("Change the auto-compact window") { store.sheet = .settings("defaults") }.buttonStyle(.quiet)
        }
    }
}
// Put on what is in a ScrollView: it comes back where it was left.
extension View {
    func keepsScroll(_ key: String) -> some View { background(ScrollKeeper(key: key)) }
}
private struct ScrollKeeper: NSViewRepresentable {
    @Environment(Store.self) var store
    let key: String
    func makeNSView(context: Context) -> Keeper { Keeper(store, key) }
    func updateNSView(_ v: Keeper, context: Context) {}
    final class Keeper: NSView {
        private let store: Store, key: String
        private var watch: NSObjectProtocol?
        private var restore: Task<Void, Never>?
        init(_ store: Store, _ key: String) { self.store = store; self.key = key; super.init(frame: .zero) }
        required init?(coder: NSCoder) { fatalError() }
        override func viewDidMoveToWindow() {
            restore?.cancel(); watch.map(NotificationCenter.default.removeObserver); watch = nil
            guard window != nil else { return }
            restore = Task { @MainActor [weak self] in
                let y = self.flatMap { $0.store.scrolls[$0.key] } ?? 0
                // What is in it gets its height a little later.
                for _ in 0..<10 {
                    try? await Task.sleep(for: .milliseconds(30))
                    guard !Task.isCancelled, let s = self?.enclosingScrollView else { return }
                    if (s.documentView?.frame.height ?? 0) - s.contentView.bounds.height >= y { break }
                }
                guard let self, let s = enclosingScrollView else { return }
                let clip = s.contentView
                clip.scroll(to: NSPoint(x: 0, y: min(y, max(0, (s.documentView?.frame.height ?? 0) - clip.bounds.height)))); s.reflectScrolledClipView(clip)
                clip.postsBoundsChangedNotifications = true
                watch = NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: clip, queue: nil) { [store, key, weak clip] _ in
                    MainActor.assumeIsolated { if let clip { store.scrolls[key] = clip.bounds.minY } }
                }
            }
        }
    }
}
