// What hangs next to a worker when it is clicked.
import SwiftUI

struct Popup: View {
    @Environment(Store.self) var store
    let id: String
    @State private var last: Agent?      // someone who leaves while the user looks stays readable
    @State private var stopping = false
    @State private var context = false
    @State private var more = false

    var body: some View { Group { if let a = store.agent(id) ?? last.map(store.current) { content(a) } }.onChange(of: store.agent(id), initial: true) { _, now in if let now { last = now } }.onChange(of: id) { _, _ in stopping = false; context = false; more = false } }

    @ViewBuilder private func content(_ a: Agent) -> some View {
        let t = store.theme!, said = clean(a.status == "error" || a.said.isEmpty ? a.line : a.said)
        VStack(alignment: .leading, spacing: 14) {
            let about = VStack(alignment: .leading, spacing: 6) {
                NamePlate(agent: a).id(a.id)
                HStack(spacing: 10) { StatusChip(agent: a); if let l = a.limit { PropView(name: "flag.\(l)") } }
                HStack(spacing: 8) { MarkView(provider: a.provider, harness: a.harness); Hint(a.runs) }
                Hint([a.project, a.git.map { "on \($0.branch)" } ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")).help(a.folder ?? "")
            }.frame(idealWidth: 220, maxWidth: .infinity, alignment: .leading)
            let tools = HStack(spacing: 14) {
                if a.parentId == nil && !a.gone { pin(a); IconButton(symbol: "trash", label: "Remove this agent") { store.sheet = .remove([a.id]) } }
                IconButton(symbol: "xmark", label: "Close") { store.selected = nil }
            }
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .top, spacing: 14) { SpriteView(who: store.who(a)); about; tools }
                VStack(alignment: .leading, spacing: 10) { HStack(alignment: .top) { SpriteView(who: store.who(a)); Spacer(minLength: 0); tools }; about }
            }
            if a.used?.context ?? 0 > 0 || a.used?.tokens ?? 0 > 0 { ContextBar(agent: a, open: $context) }
            if a.asks { TalkBox(agent: a) }
            if !a.plan.isEmpty { PlanList(plan: a.plan) }
            if !a.step.isEmpty { StepList(agent: a) }
            if !said.isEmpty { LastResponse(text: said, place: store.place(of: a)) }
            if !a.shares.isEmpty {
                Framed(label: "Same copy") {
                    Text("\(a.shares.compactMap { store.agent($0)?.title }.formatted(.list(type: .and))) \(a.shares.count == 1 ? "is" : "are") also working in this copy of \(a.project), so they can overwrite each other.").font(reading(16)).fixedSize(horizontal: false, vertical: true)
                    if a.may.steer || a.may.queue || a.may.send { Button("Ask it to use its own worktree") { Task { await store.run(a.id, "apart", [:], done: "Asked. It makes a worktree of its own.") } }.buttonStyle(.pixel).help("This sends the agent one message.") }
                }
            }
            ReviewCard(agent: a)
            if !a.asks { TalkBox(agent: a) }
            Color(t.panel2).frame(height: 2)
            if !a.gone {
                HStack(spacing: 10) {
                    Button("Open chat") { store.openChat(a.id) }.buttonStyle(.pixel(.plain, wide: true))
                    if let g = a.git, g.changed > 0 { Button(plural(g.changed, "change")) { store.openDev(agent: a.id, tab: "git") }.buttonStyle(.pixel(.plain, wide: true)) }
                    if a.parentId == nil && !a.isBusy && !a.asks && a.git != nil && !store.project(a.folder).test.isEmpty { Button("Run tests") { store.runTests(a) }.buttonStyle(.pixel(.plain, wide: true)) }
                    if a.may.stop && !stopping { Button("Stop") { stopping = true }.buttonStyle(.pixel(.plain, wide: true)) }
                }
            }
            if stopping && a.may.stop {
                HStack(spacing: 10) {
                    Button("Yes, stop it") { stopping = false; Task { await store.run(a.id, "stop", [:], done: "Stopped.") } }.buttonStyle(.pixel(.bad, wide: true))
                    Button("Keep it going") { stopping = false }.buttonStyle(.pixel(.plain, wide: true))
                }.accessibilityElement(children: .contain).accessibilityLabel("Stop this agent?")
            }
            Opener(agent: a)
            if !(a.permission ?? "").isEmpty || store.canReview(a) || canRest(a) {
                Fold("More", open: $more) {
                    PermissionSwitch(agent: a)
                    HStack(spacing: 18) {
                        if store.canReview(a) { Button("Start a review") { store.sheet = .review(a.id) }.buttonStyle(.quiet) }
                        if canRest(a) { Button("Send to break room") { Task { await store.run(a.id, "rest", [:], done: "Sent to the break room.") } }.buttonStyle(.quiet) }
                    }
                }
            }
        }.padding(20)
    }
    private func pin(_ a: Agent) -> some View {
        let places = [("desk", "desk"), ("break", "break room")], now = places.first { $0.0 == a.pinned }.map { "Pinned to the \($0.1)" } ?? "Pin"
        return Menu { ForEach(places, id: \.0) { to, room in
            let on = a.pinned == to
            Button(on ? "Unpin from \(room)" : "Pin to \(room)") { Task { await store.run(a.id, "pin", ["to": on ? "" : to], done: on ? "Unpinned." : "Pinned to the \(room).") } }
        } } label: { Image(systemName: a.pinned.isEmpty ? "pin" : "pin.fill").font(.system(size: 17, weight: .semibold)).frame(width: 30) }
            .menuStyle(.button).buttonStyle(.bare).menuIndicator(.hidden).fixedSize().help(now).accessibilityLabel(now)
    }
    // Only a manager at its desk with nothing going on, its employees included.
    private func canRest(_ a: Agent) -> Bool {
        let free = { (x: Agent) in !x.isBusy && !x.asks }
        return a.parentId == nil && !a.gone && a.pinned.isEmpty && a.place == "desk" && free(a) && !store.agents.contains { $0.parentId == a.id && !free($0) }
    }
}
struct StatusChip: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View { let t = store.theme!; Text(agent.gone ? "Gone" : agent.statusText).font(t.body()).padding(.horizontal, 10).padding(.vertical, 5).foregroundStyle(Color(agent.waits ? t.accentInk : t.ink)).background(Color(agent.waits ? t.accent : t.panel2)) }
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
private struct PlanList: View {
    @Environment(Store.self) var store
    let plan: [PlanItem]
    @State private var height: CGFloat = 0
    var body: some View {
        let t = store.theme!
        Framed(label: "Plan, \(plan.filter { $0.status == "done" }.count) of \(plan.count) done") {
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(plan.enumerated()), id: \.offset) { _, x in
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Image(systemName: ["done": "checkmark.square.fill", "now": "arrowtriangle.right.fill"][x.status] ?? "square").frame(width: 16).foregroundStyle(Color(x.status == "done" ? t.good : t.ink))
                            Text(linked(x.text)).fixedSize(horizontal: false, vertical: true).foregroundStyle(Color(x.status == "now" ? t.ink : t.muted))
                        }.font(reading(16, x.status == "now" ? .semibold : .regular))
                            .accessibilityElement(children: .ignore).accessibilityLabel("\(x.text), \(["done": "done", "now": "at it now"][x.status] ?? "still to do")")
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
            }.scrollBounceBehavior(.basedOnSize).frame(height: min(max(height, 20), 200))
        }
    }
}
private struct StepList: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View {
        let before = agent.status == "working" ? agent.steps.dropLast() : agent.steps[...]
        Framed(label: "Right now") {
            Text(linked(agent.step)).font(reading(16, .semibold)).fixedSize(horizontal: false, vertical: true)
            if !before.isEmpty { VStack(alignment: .leading, spacing: 4) { ForEach(Array(before.suffix(4).reversed().enumerated()), id: \.offset) { Hint($1).lineLimit(1) } }.accessibilityElement(children: .combine).accessibilityLabel("Before that: \(before.suffix(4).reversed().joined(separator: ", "))") }
        }
    }
}
private struct LastResponse: View {
    let text: String, place: Place?
    @State private var height: CGFloat = 0
    var body: some View {
        Framed(label: "Last response") { ScrollView { Prose(text, place: place).frame(maxWidth: .infinity, alignment: .leading).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 } }.scrollBounceBehavior(.basedOnSize).frame(height: min(max(height, 20), 230)) }
    }
}
private struct ContextBar: View {
    @Environment(Store.self) var store
    let agent: Agent; @Binding var open: Bool
    var body: some View {
        let t = store.theme!, used = agent.contextUsed
        VStack(alignment: .leading, spacing: 6) {
            Button { open.toggle() } label: {
                HStack(spacing: 10) {
                    Image(systemName: "arrowtriangle.right.fill").font(.system(size: 9)).rotationEffect(.degrees(open ? 90 : 0))
                    Text("Context")
                    if let used { GeometryReader { g in ZStack(alignment: .leading) { Color(t.panel2); Color(used >= 90 ? t.bad : t.good).frame(width: g.size.width * CGFloat(used) / 100) } }.frame(height: 8) } else { Spacer(minLength: 0) }
                    Text(used.map { "\($0)% full" } ?? "not reported")
                }.font(reading(15)).frame(minHeight: 36).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("Context, \(used.map { "\($0)% full" } ?? "not reported")").accessibilityValue(open ? "Open" : "Closed")
            if open {
                VStack(alignment: .leading, spacing: 4) {
                    let all = usedText(agent.used, context: false)
                    ForEach(contextLines(agent.used) + (all.isEmpty ? [] : ["Used in all: \(all)"]), id: \.self) { Hint($0) }
                    Button("Change the auto-compact window") { store.sheet = .settings("staff") }.buttonStyle(.quiet)
                }.padding(.leading, 18)
            }
        }
    }
}
