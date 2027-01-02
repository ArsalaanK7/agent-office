// Everything the window knows, and everything it can ask of the engine. Views read this and call it; they hold no truth of their own.
import AppKit
import Observation
import SwiftUI

enum Sheet: Equatable { case search, settings(String), setup, review(String?), rounds(String), remove([String]), hand(Hand) }
struct Place: Equatable { var folder = ""; var agent: String?; var tab = "git" } // agent: whose copy, nil for the folder itself
struct Sent: Equatable { enum Kind { case sending, sent, failed }; var text: String, note: String, kind: Kind }
struct TerminalOrder: Equatable { var id = UUID(); var folder: String?; var agent: String?; var args: [String]?; var title: String?; var type: String?; var show: String?; var reuse = false } // show: one that is open already. reuse: one that is open in `folder`, if there is one

@MainActor @Observable final class Store {
    private(set) var state: OfficeState?
    private(set) var seats = Seats()
    private(set) var order: [String] = []
    var theme: Theme!
    var notice = "Looking for agents."
    var world = "office"
    var time = "auto"
    var hour = Calendar.current.component(.hour, from: Date())
    var selected: String?       // whose pop-up is open
    @ObservationIgnored var scrolls: [String: CGFloat] = [:] // how far the pop-ups were scrolled
    var chat: String?           // whose chat fills the scene
    var dev: Place?             // the developer room, when it is open
    var terminalOrder: TerminalOrder? // a terminal someone asked for; the developer room opens it
    var sheet: Sheet?
    var big: String?            // the one room that is shown alone
    var panelOpen = true
    var tab = "desk"
    var editingName = false     // the pop-up's name is being changed
    var sent: [String: Sent] = [:]
    var drafts: [String: String] = [:]
    var formGiven: (task: String, folder: String?, route: Route?)? // for the front desk's form, from an agent that cannot take the work
    var formCalls = 0
    @ObservationIgnored private(set) var opens = 0 // how often a pop-up was asked for, also for who has it open already
    var narrow = false // too narrow for the panel beside a pop-up, a chat or the developer room
    private var covered: Bool { selected != nil || chat != nil || dev != nil }
    private var inside: Bool { chat != nil || dev != nil }
    var beside = false // the panel next to a chat or the developer room, which want the space: shut until it is asked for
    var panelShows: Bool { (inside ? beside : panelOpen) && !(narrow && covered) }
    var readNotice = ""
    var readWarnings: [String] = [] // usage warnings the user has put away
    @ObservationIgnored let prefs = Prefs()
    @ObservationIgnored var api: API?
    // Set by the scene: where a worker stands, from the top left of the world, and bringing one into view.
    @ObservationIgnored var frameOf: (String) -> CGRect? = { _ in nil }
    @ObservationIgnored var reveal: (String) -> Void = { _ in }
    @ObservationIgnored var bringForward: () -> Void = {} // the window, from behind other apps or the Dock
    var sceneMoved = 0          // counts up when the scene scrolled or was laid out, so the pop-up follows

    @ObservationIgnored private let seating = Seating()
    @ObservationIgnored private var latest: OfficeState?
    @ObservationIgnored private var byId: [String: Agent] = [:]
    @ObservationIgnored private var expected: [String: Date] = [:]
    @ObservationIgnored private var expectedHere: String?
    @ObservationIgnored private var expectedReview: String?
    @ObservationIgnored private var looks: [String: Int]
    @ObservationIgnored private var lookOrder: [String]
    private var replies: [String: String] // agent id -> the reply the user has seen, "" once it went back to work
    var putAway: [String]                 // reviews whose result was sent on or put away
    var answered: Set<String> = []        // questions already answered, until the agent moves on
    @ObservationIgnored private var seen: (theme: String, world: String, time: String) = ("", "", "")

    init() {
        looks = prefs["looks", [:]]; lookOrder = prefs["lookOrder", []]; replies = prefs["replies", [:]]; putAway = prefs["reviews", []]; drafts = prefs["drafts", [:]]; readWarnings = prefs["warnings", []]
        (Comfort.shared.size, Comfort.shared.width, Comfort.shared.steps) = (prefs["textSize", "normal"], prefs["chatWidth", "normal"], prefs["stepsOpen", false])
        Voice.one.startsAfter = prefs["voiceStarts", true]; Voice.one.keys = { $0 == "off" ? nil : Keys($0) ?? .usual }(prefs["voiceKeys", ""])
        world = prefs["world", "office"]; time = prefs["time", "auto"]; tab = prefs["tab", "desk"]; panelOpen = prefs["panel", true]
        theme = Theme.load(prefs["theme", "original"]) ?? Theme.load("original")!
        dress()
    }

    // ---- reading
    var agents: [Agent] { state?.agents ?? [] }
    var settings: OfficeSettings { state?.settings ?? OfficeSettings() }
    var phase: String { time == "auto" ? phaseAt(hour) : time }
    func agent(_ id: String?) -> Agent? { guard let id else { return nil }; _ = state; return byId[id] }
    func harness(_ id: String?) -> Harness? { state?.harnesses.first { $0.id == id } }
    func provider(_ id: String?) -> Provider? { state?.providers.first { $0.id == id } }
    func review(_ id: String?) -> Review? { state?.reviews.first { $0.id == id } }
    func look(_ id: String) -> Int { looks[id] ?? 0 }
    func who(_ a: Agent, kind: String? = nil, status: String? = nil) -> Who { Who(provider: a.provider, kind: kind ?? (a.parentId == nil ? "boss" : "helper"), look: look(a.id), status: status ?? a.status, world: world, mcp: !a.mcp.isEmpty) }
    func isUnread(_ a: Agent) -> Bool { a.parentId == nil && !a.isBusy && !a.line.isEmpty && replies[a.id] != a.line }
    // Someone who left while the user was looking stays readable.
    func current(_ a: Agent) -> Agent {
        if let now = byId[a.id] { return now }
        var gone = a
        (gone.gone, gone.status, gone.ask, gone.review, gone.can, gone.why) = (true, "idle", nil, nil, Can(), "This agent has left the office. You find its chat in History.")
        return gone
    }
    func project(_ folder: String?) -> Project { folder.flatMap { settings.projects[$0] } ?? Project() }
    var waiting: [String] { roll(seats).filter { byId[$0]?.waits == true } }
    var routes: [Route] { state?.providers.compactMap { p in p.route.map { Route(provider: p.id, harness: $0.harness, account: $0.account, model: $0.model) } } ?? [] }
    func route(of provider: String?) -> Route? { routes.first { $0.provider == provider } }

    // ---- the engine's state comes in
    func connect(_ api: API) {
        self.api = api
        Task {
            while !Task.isCancelled {
                do {
                    try await api.events("/events") { event, data in
                        guard event == "state", let s = try? JSONDecoder().decode(OfficeState.self, from: Data(data.utf8)) else { return }
                        self.take(s)
                    }
                } catch let e as Trouble { notice = e.text } catch { notice = "Lost the connection to Agent Office. Trying again." }
                if notice.isEmpty { notice = "Lost the connection to Agent Office. Trying again." }
                try? await Task.sleep(for: .seconds(2))
            }
        }
    }
    func take(_ s: OfficeState) {
        let first = latest == nil, before = seen, was = latest?.agents
        latest = s
        notice = ""
        seen = (s.settings.theme, s.settings.world, s.settings.time)
        ingest()
        // Only follow the engine when its setting changed, so a click is never undone by a state that was already on its way.
        if !seen.world.isEmpty && seen.world != before.world { world = seen.world; prefs["world", ""] = world }
        if !seen.theme.isEmpty && seen.theme != before.theme && seen.theme != theme.id { wear(seen.theme) }
        if !seen.time.isEmpty && seen.time != before.time { time = seen.time; prefs["time", ""] = time }
        if first && !s.settings.setupDone { sheet = .setup }
        if let was { Alerts.one.hear(self, was, s.agents) }
    }
    func ingest() {
        guard var s = latest else { return }
        markRead(s.agents)
        s.agents = s.agents.map { a in
            var a = a
            guard let until = expected[a.id] else {
                if a.place == "break" && a.pinned.isEmpty && isUnread(a) { a.place = "desk" } // nobody with an unread reply is shown in the break room
                return a
            }
            if a.isBusy || a.asks || Date() > until { expected[a.id] = nil; return a }
            a.status = "working"; a.starting = true
            if a.place == "break" { a.place = "desk" }
            return a
        }
        byId = Dictionary(s.agents.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        order = s.providers.sorted { $0.label.localizedCompare($1.label) == .orderedAscending }.map(\.id)
        if s != state { state = s }
        let now = seating.arrange(s.agents, order, groupBy: s.settings.groupBy, split: s.settings.splitRooms ?? true)
        if now != seats { seats = now }
        assignLooks(s.agents)
        if let id = expectedHere, byId[id] != nil { expectedHere = nil; go(id) }
        if let id = expectedReview, review(id) != nil { expectedReview = nil; sheet = .rounds(id) }
    }
    // One first met already resting is old news, and so is whoever the user is looking at.
    private func markRead(_ agents: [Agent]) {
        var changed = replies
        for a in agents {
            let now: String? = a.isBusy ? "" : (a.id == selected && NSApp.isActive) || a.id == chat || (changed[a.id] == nil && a.status == "idle") ? a.line : nil
            if let now, changed[a.id] != now { changed[a.id] = now }
        }
        guard changed != replies else { return }
        if changed.count > 900 { let here = Set(agents.map(\.id)); changed = changed.filter { here.contains($0.key) } }
        replies = changed
        prefs["replies", [:]] = replies
    }
    // Gives every agent one of n looks and never takes it back.
    private func assignLooks(_ agents: [Agent]) {
        let n = max(1, theme.file.workers.looks), room = { (a: Agent) in a.parentId.flatMap { self.byId[$0]?.id } ?? a.id }
        func hash(_ s: String) -> Int { Int(s.unicodeScalars.reduce(UInt32(7)) { ($0 &* 31) &+ $1.value } % 9973) }
        var added = false
        for a in agents.sorted(by: { ($0.startedAt, $0.id) < ($1.startedAt, $1.id) }) where looks[a.id] == nil {
            let kin = agents.filter { looks[$0.id] != nil && $0.provider == a.provider }, first = hash(a.id) % n
            func cost(_ look: Int) -> [Int] {
                let worn = kin.filter { looks[$0.id]! % n == look }
                return [worn.contains { room($0) == room(a) } ? 1 : 0, worn.count, worn.map { lookOrder.firstIndex(of: $0.id) ?? -1 }.max() ?? -1]
            }
            var best = first, least = cost(first)
            for i in 1..<max(2, n) { let l = (first + i) % n, c = cost(l); if c.lexicographicallyPrecedes(least) { (best, least) = (l, c) } }
            looks[a.id] = best; lookOrder.append(a.id); added = true
        }
        guard added else { return }
        if lookOrder.count > 600 { for id in lookOrder.prefix(lookOrder.count - 600) where byId[id] == nil { looks[id] = nil }; lookOrder.removeAll { looks[$0] == nil } }
        prefs["looks", [:]] = looks; prefs["lookOrder", []] = lookOrder
    }

    // ---- moving around
    func open(_ id: String) { opens += 1; if selected != id && sent[id]?.kind != .sending { sent[id] = nil }; chat = nil; dev = nil; selected = id; editingName = false; ingest() }
    func toggle(_ id: String) { if selected == id { selected = nil } else { open(id) } }
    // From a list or a button, where the worker may be out of sight. While a chat is open, that is where the next one opens.
    func go(_ id: String) { if chat != nil { openChat(id) } else { reveal(id); open(id) } }
    func goWhenHere(_ id: String) { if byId[id] != nil { go(id) } else { expectedHere = id } }
    func reviewWhenHere(_ id: String) { expectedReview = id; ingest() }
    func openChat(_ id: String) { guard byId[id] != nil else { return }; selected = nil; dev = nil; chat = id; ingest() }
    func openDev(folder: String? = nil, agent: String? = nil, tab: String? = nil) {
        let from = agent ?? (folder == nil ? chat ?? selected : nil), a = self.agent(from)
        var place = dev ?? Place()
        if let a, let f = a.folder { place.folder = f; place.agent = a.id } else if let folder { if folder != place.folder { place.agent = nil }; place.folder = folder }
        if let tab { place.tab = tab }
        (chat, selected) = (nil, nil)
        dev = place
    }
    // Where an agent's paths are looked up. A helper, or one who left, has no copy of its own to pick in the room.
    func place(of a: Agent?) -> Place? {
        guard let a, let folder = a.folder else { return nil }
        return Place(folder: folder, agent: a.parentId == nil && byId[a.id] != nil ? a.id : first(folder))
    }
    var editorName: String? { state?.editors.first { $0.id == settings.filesIn }?.name ?? (settings.filesIn.isEmpty ? nil : "your editor") }
    // A file named in a text: in the editor chosen in Settings, else in the developer room.
    func openPath(_ place: Place, _ path: String, _ line: Int) {
        var room = place
        room.tab = "files"
        let show = { (self.chat, self.selected, self.sheet, self.dev) = (nil, nil, nil, room) }
        guard !settings.filesIn.isEmpty else { show(); Task { await Shelf.of(room).show(api, room, path, line) }; return }
        Task {
            do { try await api?.call("POST", "/dev/openfile", (place.json as [String: Any]).merging(["path": path, "line": line] as [String: Any]) { a, _ in a }) }
            catch { show(); Shelf.of(room).missed = error.localizedDescription }
        }
    }
    func openTerminal(_ order: TerminalOrder) { openDev(folder: order.folder, agent: order.agent, tab: "terminal"); terminalOrder = order }
    // A plain terminal in the folder picked in Settings: in the user's terminal app, or where they chose to have their terminals.
    func openCli() {
        if settings.terminal == "here" { return openCliHere() }
        Task { do { try await api?.call("POST", "/dev/cli") } catch { sheet = nil; let box = NSAlert(); box.messageText = "The terminal did not open."; box.informativeText = error.localizedDescription; box.runModal() } }
    }
    func openCliHere() { selected = nil; chat = nil; openDev(tab: "terminal"); terminalOrder = TerminalOrder(folder: settings.cliFolder.isEmpty ? NSHomeDirectory() : settings.cliFolder, reuse: true) }
    func show(_ tab: String) { if narrow { (selected, chat, dev) = (nil, nil, nil) }; self.tab = tab; prefs["tab", ""] = tab; if inside { beside = true } else { panelOpen = true; prefs["panel", true] = true } }
    func togglePanel() { if narrow && covered { return show(tab) }; if inside { beside.toggle(); return }; panelOpen.toggle(); prefs["panel", true] = panelOpen }
    func newAgent(task: String = "", folder: String? = nil, route: Route? = nil) { sheet = nil; formCalls += 1; if route != nil || !task.isEmpty { formGiven = (task, folder, route) }; show("desk") }
    // The shortcut for speaking, from any app: the first press listens, the next one is the end of it.
    func speak() {
        guard NSApp.modalWindow == nil else { return }
        if Voice.one.stage == .off { bringForward(); newAgent() }
        Voice.one.asked = true
    }
    func nextWaiting() { let ids = waiting; guard !ids.isEmpty else { return }; go(ids[((ids.firstIndex(of: selected ?? chat ?? "") ?? -1) + 1) % ids.count]) }
    // Escape takes one step back.
    func back() { if Voice.one.stage != .off { Voice.one.drop() } else if sheet != nil { sheet = nil } else if dev != nil { dev = nil } else if chat != nil { chat = nil } else if selected != nil { selected = nil } else { big = nil } }

    var warning: Warning? { state?.plans.flatMap(\.warnings).first { !readWarnings.contains($0.id) } }
    func read(_ w: Warning) { readWarnings = Array((readWarnings + [w.id]).suffix(100)); prefs["warnings", []] = readWarnings }

    // ---- how it looks
    func wear(_ id: String) { guard let t = Theme.load(id) else { return }; theme = t; prefs["theme", ""] = id; Theme.forget(but: id); dress() }
    private func dress() {
        NSApp?.appearance = NSAppearance(named: theme.isLight ? .aqua : .darkAqua)
        let t = theme!
        Task { if await Fonts.fetch(t.families, into: Prefs.dir), theme === t { let again = Theme(t.file); theme = again } } // the letters are here now: draw again
    }
    func setTheme(_ id: String) { wear(id); save("look", ["theme": id]) }
    func setWorld(_ w: String) { world = w; prefs["world", ""] = w; save("look", ["world": w]) }
    func setTime(_ t: String) { time = t; prefs["time", ""] = t; save("look", ["time": t]) }

    // ---- asking the engine. `notes` says under a setting how saving it went.
    var notes: [String: (text: String, bad: Bool)] = [:]
    @discardableResult func change(_ id: String, busy: String = "Saving", done: String = "Saved", _ work: @escaping (API) async throws -> Void) async -> Bool {
        guard let api else { return false }
        notes[id] = (busy, false)
        do { try await work(api); notes[id] = (done, false); return true } catch { notes[id] = (error.localizedDescription, true); return false }
    }
    func save(_ id: String, _ part: [String: Any], done: String = "Saved") { Task { await change(id, done: done) { try await $0.call("POST", "/settings", part) } } }

    // Shows an agent at work from the moment its task is sent, or takes that back.
    func expect(_ id: String, _ on: Bool = true) {
        expected[id] = on ? Date().addingTimeInterval(20) : nil
        if on { DispatchQueue.main.asyncAfter(deadline: .now() + 20.1) { self.ingest() } }
        ingest()
    }
    private struct Answer: Decodable { var note: String?; var id: String?; struct Terminal: Decodable { let folder: String; var args: [String]?; var title: String? }; var terminal: Terminal? }
    // Runs one request for an agent and shows how it went. The text stays in the box until it has arrived.
    @discardableResult func run(_ id: String, _ text: String = "", _ what: String, _ body: [String: Any] = [:], to: String? = nil, done: String = "Sent.") async -> Bool {
        guard let api, sent[id]?.kind != .sending else { return false }
        sent[id] = Sent(text: text, note: "Sending", kind: .sending)
        do {
            let r = try await api.post(Answer.self, "/agents/\(API.part(to ?? id))/\(what)", body)
            sent[id] = Sent(text: text, note: r.note.flatMap { $0.isEmpty ? nil : $0 } ?? done, kind: .sent)
            if !text.isEmpty && draft(id).trimmingCharacters(in: .whitespacesAndNewlines) == text { setDraft(id, "") }
            if let t = r.terminal { openTerminal(TerminalOrder(folder: t.folder, args: t.args, title: t.title)) }
            if !text.isEmpty { said += 1 }
            if let new = r.id { goWhenHere(new) } // it went to a copy
            return true
        } catch { sent[id] = Sent(text: text, note: error.localizedDescription, kind: .failed); return false }
    }
    var said = 0 // counts up when the user has said something: an open chat reads again
    func draft(_ id: String) -> String { drafts[id] ?? "" }
    func setDraft(_ id: String, _ text: String) { drafts[id] = text.isEmpty ? nil : text; prefs["drafts", [:]] = drafts }
}
