// Handing something to an agent the user picks: one that is here, or a new one on any model.
import SwiftUI

struct Hand: Equatable { var title: String; var text: String; var say: String; var folder: String }

enum Helper: Equatable {
    case here(String), new(Route)
    var json: [String: Any] { switch self { case .here(let id): ["to": id]; case .new(let r): ["route": r.json] } }
}
extension Store {
    // The last one picked for this kind of thing, `key`, stays picked.
    func helper(_ key: String) -> Helper? {
        let r = prefs[key, [String: String]()], last = Route(provider: r["provider"] ?? "", harness: r["harness"] ?? "", account: r["account"] ?? "", model: r["model"] ?? "")
        let all = state.map { modelEntries($0, order, using: [last] + routes) } ?? []
        return [last, state?.cheapest].compactMap { $0 }.lazy.compactMap { r in all.first { $0.id == r.id }?.route }.first.map { .new($0) }
    }
    func remember(_ key: String, _ h: Helper) { if case .new(let r) = h { prefs[key, [String: String]()] = r.json as? [String: String] ?? [:] } }
    func helperName(_ h: Helper?) -> String {
        switch h { case .here(let id): agent(id)?.title ?? "It"; case .new(let r): state.flatMap { readRoute($0, r)?.item.label } ?? r.model; case nil: "It" }
    }
    // Runs the project's saved tests in this agent's copy, and shows them.
    func runTests(_ a: Agent) { openDev(agent: a.id, tab: "checks"); Task { try? await api?.call("POST", "/dev/test", ["agent": a.id]) } }
}
// One list with everyone who is here and every model. `free`: leaves out those who are here, for errands that need a fresh agent.
struct HelperPicker: View {
    @Environment(Store.self) var store
    var name = "Who"
    let folder: String, value: Helper?
    var free = false
    let pick: (Helper) -> Void
    private func here(_ a: Agent) -> PickItem { PickItem(id: "agent \(a.id)", label: a.title, quiet: [a.label, a.project, a.statusText.lowercased()].filter { !$0.isEmpty }.joined(separator: ", "), group: "Here now") }
    var body: some View {
        let able = free ? [] : store.agents.filter { $0.parentId == nil && ($0.may.send || $0.may.queue || $0.may.steer) }.sorted { ($0.folder == folder ? 0 : 1, $0.title) < ($1.folder == folder ? 0 : 1, $1.title) }
        let now: PickItem? = switch value { case .here(let id): store.agent(id).map(here); case .new(let r): store.state.flatMap { readRoute($0, r)?.item }; case nil: nil }
        SearchPicker(name: name, search: "Search agents and models", current: now, empty: "Pick who", items: {
            let route: [Route] = if case .new(let r) = value { [r] } else { [] }
            return able.map(here) + (store.state.map { modelEntries($0, store.order, using: store.routes + route) } ?? []).map { var x = $0; x.group = free ? x.group : "New agent, \(x.group)"; return x }
        }) { x in if let r = x.route { pick(.new(r)) } else { pick(.here(String(x.id.dropFirst(6)))) } }
    }
}

struct HandSheet: View {
    @Environment(Store.self) var store
    let hand: Hand
    private struct Made: Decodable { let id: String }
    @State private var say = ""
    @State private var text = ""
    @State private var who: Helper?
    @State private var note = (text: "", bad: false)
    @State private var sending = false
    @FocusState private var focus: Bool
    @FocusState private var typing: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SheetHead(title: hand.title)
            Capped(most: 600) {
                VStack(alignment: .leading, spacing: 22) {
                    HelperPicker(name: "Who gets it", folder: hand.folder, value: who) { who = $0 }.field("Who gets it")
                    WriteBox(label: "Message", text: $say, lines: 2...8, skills: false, focused: $focus, send: send).field("What to say")
                    TextEditor(text: $text).font(.system(size: 13, design: .monospaced)).scrollContentBackground(.hidden).focused($typing).padding(8).frame(height: 220).modifier(Boxed(focused: typing)).accessibilityLabel("What goes with it").field("What goes with it", hint: "Take out what it should not see.")
                }.padding(EdgeInsets(top: 8, leading: 20, bottom: 20, trailing: 20))
            }
            VStack(alignment: .leading, spacing: 10) {
                Outcome(note.text, bad: note.bad)
                HStack(spacing: 12) {
                    Button("Send") { send() }.buttonStyle(.go).keyboardShortcut(.return, modifiers: .command).disabled(sending)
                    Button("Cancel") { store.sheet = nil }.buttonStyle(.pixel).keyboardShortcut(.cancelAction)
                }
            }.padding(EdgeInsets(top: 14, leading: 20, bottom: 20, trailing: 20)).frame(maxWidth: .infinity, alignment: .leading).overlay(alignment: .top) { Color(store.theme.panel2).frame(height: 2) }
        }.frame(width: 620).onAppear { say = hand.say; text = hand.text; who = store.helper("handRoute"); focus = true }
    }
    private func send() {
        guard !sending, let api = store.api else { return }
        guard let who else { note = ("Pick who gets it first.", true); return }
        // Longer than any run of backticks inside, so that the text cannot end its own block.
        let fence = String(repeating: "`", count: max(3, (text.split { $0 != "`" }.map(\.count).max() ?? 0) + 1)), whole = [say.trimmingCharacters(in: .whitespacesAndNewlines), text.isEmpty ? "" : "\(fence)\n\(text)\n\(fence)"].filter { !$0.isEmpty }.joined(separator: "\n\n")
        sending = true; note = ("Sending", false)
        Task {
            do {
                switch who {
                case .here(let id):
                    let a = store.agent(id)
                    try await api.call("POST", "/agents/\(API.part(id))/message", ["text": whole, "when": a?.isBusy == true && a?.may.steer == false ? "done" : "now"])
                    store.sheet = nil; store.expect(id); store.goWhenHere(id)
                case .new(let r):
                    let made = try await api.post(Made.self, "/agents", r.json.merging(["task": whole, "folder": hand.folder.isEmpty ? NSNull() : hand.folder, "permission": store.settings.permission[r.harness] ?? "auto"]) { a, _ in a })
                    store.remember("handRoute", who); store.sheet = nil; store.goWhenHere(made.id)
                }
            } catch { note = (error.localizedDescription, true) }
            sending = false
        }
    }
}
