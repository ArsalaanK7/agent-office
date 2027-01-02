// The side panel: the front desk, everyone at work, every chat there ever was, and what it all used.
import SwiftUI

struct Panel: View {
    static let tabs: [(id: String, label: String)] = [("desk", "New agent"), ("agents", "Agents"), ("history", "History"), ("usage", "Usage")]
    @Environment(Store.self) var store
    var body: some View {
        VStack(spacing: 0) {
            HStack { Heading("Front desk", 15); Spacer() }.padding(.horizontal, 18).frame(maxWidth: .infinity, minHeight: 40, alignment: .leading).background(Color(store.theme.bg))
            Tabs(tabs: Self.tabs, value: store.tab) { store.show($0) }
            switch store.tab {
            case "agents": AgentsPage()
            case "history": HistoryPage()
            case "usage": UsagePage()
            default: FrontDesk()
            }
        }.accessibilityElement(children: .contain).accessibilityLabel("Front desk")
    }
}
struct Tabs: View {
    @Environment(Store.self) var store
    let tabs: [(id: String, label: String)], value: String
    let pick: (String) -> Void
    var body: some View {
        ViewThatFits(in: .horizontal) { row(tight: false); row(tight: true) }.background(Color(store.theme.bg)).accessibilityElement(children: .contain).accessibilityAddTraits(.isTabBar)
    }
    private func row(tight: Bool) -> some View {
        let t = store.theme!
        return HStack(spacing: 0) {
            ForEach(tabs, id: \.id) { x in
                Button { pick(x.id) } label: { Text(x.label).font(t.head(tight ? 9 : 13)).lineLimit(1).fixedSize().padding(.horizontal, tight ? 2 : 6).frame(maxWidth: .infinity, minHeight: 46).background(Color(x.id == value ? t.panel : t.bg)).overlay(alignment: .bottom) { if x.id == value { Color(t.accent).frame(height: 4) } }.contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityAddTraits(x.id == value ? .isSelected : [])
            }
        }
    }
}

// What was picked in the form. It outlives the page, so that a look at another tab forgets nothing.
@MainActor @Observable private final class DeskForm {
    static let one = DeskForm()
    var editing: String?; var text = "" // the scheduled task in the form, and what is typed in it
    private var put: (() -> Void)?
    // What was in the form waits while a scheduled task is in it.
    func keep() {
        guard editing == nil else { return }
        let a = name, b = route, c = folder, d = mode, e = window, f = effort, g = worktree, h = start, i = at, j = every, k = sized
        put = { [unowned self] in (name, route, folder, mode, window, effort, worktree, start, at, every, sized) = (a, b, c, d, e, f, g, h, i, j, k) }
    }
    func back() { put?(); put = nil; editing = nil; text = "" }
    var name = ""; var route: Route?; var folder = FolderPick.unset; var mode: String?; var window = 0; var effort = ""; var worktree = false
    var start = "now" // or "at" a time, or the plan's limit that has to reset first
    var at = Date(); var every = ""
    @ObservationIgnored var started: String?; @ObservationIgnored var sized: Route? // the defaults that were filled in, and the model `window` belongs to
}
// ---- the form that starts an agent. What was typed stays there until an agent has started with it.
private struct FrontDesk: View {
    @Environment(Store.self) var store
    private struct Started: Decodable { let id: String }
    private struct Windows: Decodable { let items: [Int]; let efforts: [String] }
    @State private var task = ""
    @Bindable private var form = DeskForm.one
    @State private var windows: [Int] = []
    @State private var efforts: [String] = []
    @State private var status = (text: "", bad: false)
    @State private var sending = false
    @State private var more = false
    @FocusState private var focus: Bool
    @State private var before = "" // what was in the box when the user began to speak
    private let voice = Voice.one

    var body: some View {
        let h = store.harness(form.route?.harness), able = h?.auto?.available ?? true, now = able ? form.mode ?? store.settings.permission[form.route?.harness ?? ""] ?? "auto" : "ask", note = problem()
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    LineField(label: "Name", placeholder: "Named after its task if left empty", text: $form.name).field("Name")
                    Scheduled(edit: edit)
                    if form.editing != nil { HStack(spacing: 12) { Heading("Edit the scheduled task"); Spacer(); Button("Cancel", action: done).buttonStyle(.quiet) } } else { Heading("What should a new agent do?") }
                    WriteBox(label: "Task", placeholder: "Describe the task. The more it knows, the better it works.", text: $task, lines: 6...18, folder: folderPath, focused: $focus, send: send).disabled(voice.stage != .off)
                    speaking
                    ModelPicker(route: form.route) { form.route = $0.route }.field("Model")
                    if !note.isEmpty { VStack(alignment: .leading, spacing: 8) { Outcome(note, bad: true); Button("Open Settings") { store.sheet = .settings("providers") }.buttonStyle(.pixel) } }
                    HStack(alignment: .bottom, spacing: 24) {
                        Drop(label: "Effort", options: [("", form.route == nil ? "Pick a model" : "Tool decides")] + efforts.map { ($0, $0) }, value: form.effort) { form.effort = $0 }.disabled(efforts.isEmpty).opacity(efforts.isEmpty ? 0.6 : 1).help(form.route != nil && efforts.isEmpty ? "This model has no effort setting here." : "").field("Effort")
                        if folderPath != nil { Check(label: "Use a worktree", on: form.worktree) { form.worktree = $0 }.frame(maxWidth: .infinity, alignment: .leading) }
                    }
                    FolderPicker(value: form.folder) { form.folder = $0; status = ("", false) }.field("Folder")
                    startField.field("Start")
                    Fold("Permissions: \(now == "auto" ? "Auto" : "Ask me")\(windows.isEmpty ? "" : ", and auto-compact")", open: $more) {
                        VStack(alignment: .leading, spacing: 16) {
                            if !windows.isEmpty {
                                let usual = store.settings.compactWindow
                                Drop(label: "Auto-compact window", options: [("0", usual > 0 ? "As in Settings, \(count(Double(usual)))" : "Let the tool decide")] + windows.map { (String($0), "\(count(Double($0))) tokens") }, value: String(form.window)) { form.window = Int($0) ?? 0 }.field("Auto-compact window")
                            }
                            VStack(alignment: .leading, spacing: 8) { Choices(label: "Permissions", options: permissionOptions(h), value: now) { form.mode = $0 }; if now == "auto" || !able { Hint(h?.auto?.note ?? "") } }.field("Permissions")
                        }.padding(.top, 8)
                    }
                }.padding(18)
            }
            VStack(alignment: .leading, spacing: 8) {
                if let due { due > Date().timeIntervalSince1970 * 1000 ? Outcome("Starts \(comes(due))\(repeats.isEmpty ? "" : ", then every \(["weekdays": "weekday"][repeats] ?? repeats)").") : Outcome("That time has passed. Pick a later one.", bad: true) }
                HStack(spacing: 14) { Button(form.editing != nil ? "Save changes" : due == nil ? "Start agent" : "Schedule", action: send).buttonStyle(.go).fixedSize().disabled(sending); Hint("Command+Return").lineLimit(1) }
                Outcome(status.text, bad: status.bad)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 18).padding(.vertical, 14).overlay(alignment: .top) { Color(store.theme.panel2).frame(height: 2) }
        }
        .onAppear { task = form.editing == nil ? store.prefs["task", ""] : form.text; defaults(); given(); asked(); soon() }.onDisappear { voice.cancel() }.onChange(of: store.formCalls) { _, _ in soon() }
        .onChange(of: task) { _, now in if form.editing == nil { store.prefs["task", ""] = now } else { form.text = now }; if !now.isEmpty { status = ("", false) } }
        .onChange(of: voice.asked) { _, _ in asked() }.onChange(of: voice.heard) { _, now in if voice.stage != .off { task = spoken(before, now) } }
        .onChange(of: limits.map(\.id)) { _, now in if form.start != "at" && !now.contains(form.start) { form.start = "now" } } // it has reset, or another tool was picked
        .onChange(of: store.state?.settings) { _, _ in defaults() }.onChange(of: store.state?.providers) { _, _ in defaults() }
        .onChange(of: store.formGiven?.task) { _, _ in given() }.onChange(of: store.formGiven?.route) { _, _ in given() }
        .task(id: form.route) { windows = []; efforts = []; if form.sized != form.route { form.window = 0; form.effort = ""; form.sized = form.route }; if let r = form.route, let w = try? await store.api?.get(Windows.self, "/windows" + API.query(["harness": r.harness, "model": r.model])), !Task.isCancelled { windows = w.items; efforts = w.efforts } }
    }
    @ViewBuilder private var speaking: some View {
        let keys = voice.keys.map { " or press \($0.label)" } ?? ""
        VStack(alignment: .leading, spacing: 8) {
            if voice.stage == .off {
                Button { listen() } label: { Label("Speak", systemImage: "mic.fill") }.buttonStyle(.pixel(.plain, small: true)).disabled(sending).help("Say the task instead of typing it\(voice.keys.map { " (\($0.label))" } ?? "")")
            } else {
                HStack(spacing: 14) {
                    Button { heardAll() } label: { Label("Done", systemImage: "stop.fill") }.buttonStyle(.pixel(.go, small: true)).disabled(voice.stage != .on)
                    Button("Cancel") { voice.drop() }.buttonStyle(.quiet)
                }
                Outcome(voice.stage == .on ? "Listening. Click Done\(keys) to \(starts ? "start the agent" : "stop")." : voice.stage == .ending ? "Writing down the last words." : "Turning on the microphone.")
            }
            Outcome(voice.trouble, bad: true)
        }
    }
    private var starts: Bool { voice.startsAfter && form.editing == nil } // a scheduled task is never saved by voice alone
    private func asked() {
        guard voice.asked else { return }
        voice.asked = false
        if voice.stage == .off { listen() } else { heardAll() }
    }
    private func listen() {
        guard !sending else { return }
        before = task; status = ("", false)
        voice.dropped = { task = before; soon() }
        Task { await voice.start() }
    }
    private func heardAll(send now: Bool = false) {
        Task {
            guard await voice.finish() else { return }
            guard !voice.heard.isEmpty else { status = ("Nothing was heard. Try again.", true); return }
            task = spoken(before, voice.heard)
            if now || starts { send() } else { soon() }
        }
    }
    // After the click or key that asked for it, which would take the cursor away again.
    private func soon() { Task { try? await Task.sleep(for: .milliseconds(80)); focus = true } }
    // The one reset of the picked model's plan worth waiting for: the short one, or the weekly one where a plan has no other.
    private var limits: [Limit] { store.state?.plans.first { $0.id == form.route?.harness }.map { p in Array((p.limits.filter { !$0.label.hasPrefix("This week") } + p.limits).prefix(1)).filter { $0.resets + 60_000 > Date().timeIntervalSince1970 * 1000 } } ?? [] }
    private var due: Double? { form.start == "at" ? form.at.timeIntervalSince1970 * 1000 : limits.first { $0.id == form.start }.map { $0.resets + 60_000 } } // nil: now
    private var repeats: String { form.start == "at" ? form.every : "" }
    private var startField: some View {
        VStack(alignment: .leading, spacing: 10) {
            Drop(label: "Start", options: (form.editing == nil ? [("now", "Now")] : []) + limits.map { ($0.id, "When \(store.harness(form.route?.harness)?.label ?? "") resets (\($0.label))\($0.id == form.start ? "" : ", \(comes($0.resets))")") } + [("at", "At a time")], value: form.start) { v in
                if v == "at" && form.at < Date() { form.at = Calendar.current.nextDate(after: Date(), matching: DateComponents(minute: 0), matchingPolicy: .nextTime) ?? form.at }
                form.start = v; status = ("", false)
            }
            if form.start == "at" {
                DatePicker("Date and time", selection: $form.at, displayedComponents: [.date, .hourAndMinute]).datePickerStyle(.compact).labelsHidden().controlSize(.large)
                HStack { Text("Repeat").font(reading(16)); Drop(label: "Repeat", options: EVERY, value: form.every) { form.every = $0 } }
            }
            if due != nil { Hint("If this Mac sleeps or Agent Office is closed then, it starts once, as soon as both are back.") }
        }
    }
    private var folderPath: String? { if case .path(let p) = form.folder { p } else { nil } }
    // The defaults fill in what the user has not picked, and follow Settings until then.
    private func defaults() {
        guard form.editing == nil, let s = store.state else { return }
        let p = store.provider(s.settings.provider), key = "\(s.settings.provider) \(p?.route?.id ?? "") \(p?.isReady ?? false) \(s.settings.folder)"
        guard key != form.started else { return }
        form.started = key
        form.route = p?.isReady == true ? store.route(of: p?.id) : nil
        if let r = form.route, !modelEntries(s, store.order, using: [r]).contains(where: { $0.id == r.id }) { form.route = nil }
        form.folder = s.settings.folder == "none" ? .none : !s.settings.folder.isEmpty ? .path(s.settings.folder) : s.folders.first.map { .path($0) } ?? .none
    }
    // From a resting agent that cannot take the work itself.
    private func given() {
        guard let g = store.formGiven else { return }
        store.formGiven = nil
        voice.cancel()
        if form.editing != nil { done() }
        if !g.task.isEmpty { task = [task.trimmingCharacters(in: .whitespacesAndNewlines), g.task].reduce(into: [String]()) { if !$1.isEmpty && !$0.contains($1) { $0.append($1) } }.joined(separator: "\n\n") }
        form.folder = g.folder.map { .path($0) } ?? .none
        if let r = g.route, let s = store.state, modelEntries(s, store.order, using: [r]).contains(where: { $0.id == r.id }) { form.route = r }
        soon()
    }
    // All of it, which the list does not hold.
    private struct Planned: Decodable { @L var provider: String; @L var harness: String; @L var account: String; @L var model: String; var folder: String?; @L var task: String; @L var name: String; @L var permission: String; var compactWindow: Int?; var effort: String?; @L var worktree: Bool; @L var at: Double; @L var every: String }
    private func edit(_ id: String) {
        guard let api = store.api else { return }
        store.notes["later"] = nil
        Task {
            do {
                let x = try await api.get(Planned.self, "/later/\(API.part(id))")
                voice.cancel(); form.keep(); form.editing = id
                form.route = Route(provider: x.provider, harness: x.harness, account: x.account, model: x.model); form.sized = form.route
                form.folder = x.folder.map { .path($0) } ?? .none
                form.name = x.name; form.mode = x.permission; form.window = x.compactWindow ?? 0; form.effort = x.effort ?? ""; form.worktree = x.worktree
                form.start = "at"; form.at = Date(timeIntervalSince1970: x.at / 1000); form.every = x.every
                form.text = x.task; task = x.task; status = ("", false); soon()
            } catch { store.notes["later"] = (error.localizedDescription, true) }
        }
    }
    private func done() { voice.cancel(); form.back(); task = store.prefs["task", ""]; status = ("", false); defaults() }
    private func problem() -> String {
        guard let s = store.state else { return "" }
        if !s.providers.contains(where: \.isReady) { return "Nothing on this Mac can start agents yet. Open Settings to see what is missing." }
        if let r = form.route { let why = readRoute(s, r)?.why ?? ""; return why.isEmpty ? "" : "This model is not ready. \(why)" }
        if let mine = store.provider(s.settings.provider), !mine.isReady { return "\(mine.label) is your default, but it is not ready. \(mine.options.first { !$0.why.isEmpty }?.why ?? "")" }
        return ""
    }
    private func send() {
        let text = task.trimmingCharacters(in: .whitespacesAndNewlines), called = form.name.trimmingCharacters(in: .whitespaces)
        if voice.stage != .off { return heardAll(send: true) }
        guard !sending, let api = store.api else { return }
        guard !text.isEmpty else { status = ("Say what it should do first.", true); focus = true; return }
        guard let r = form.route else { status = ("Choose a model first.", true); return }
        let h = store.harness(r.harness), able = h?.auto?.available ?? true
        var body: [String: Any] = ["provider": r.provider, "harness": r.harness, "account": r.account, "task": text, "permission": able ? form.mode ?? store.settings.permission[r.harness] ?? "auto" : "ask"]
        body["folder"] = folderPath ?? NSNull()
        if form.worktree && folderPath != nil { body["worktree"] = true }
        if !r.model.isEmpty { body["model"] = r.model }
        if !called.isEmpty { body["name"] = String(called.prefix(80)) }
        if form.window > 0 { body["compactWindow"] = form.window }
        if !form.effort.isEmpty { body["effort"] = form.effort }
        let due = due
        if let due { body["at"] = due.rounded(); body["every"] = repeats }
        let editing = form.editing
        sending = true; status = (editing != nil ? "Saving" : due == nil ? "Starting" : "Scheduling", false)
        Task {
            do {
                let s = try await api.post(Started.self, editing.map { "/later/\(API.part($0))/edit" } ?? (due == nil ? "/agents" : "/later"), body)
                if let editing { // unless it was cancelled meanwhile
                    if form.editing == editing { done(); store.notes["later"] = ("Saved.", false) }
                    sending = false; return
                }
                if task.trimmingCharacters(in: .whitespacesAndNewlines) == text { task = ""; form.name = "" }
                form.mode = nil; form.worktree = false; form.start = "now"; form.every = ""
                if let due { status = ("Scheduled. It starts \(comes(due)).", false) } else { status = ("Started. It walks in now.", false); store.goWhenHere(s.id) }
            } catch { status = (error.localizedDescription, true) }
            sending = false
        }
    }
}

// What starts later, in one line on top of the form. It opens by itself when something did not start.
private struct Scheduled: View {
    @Environment(Store.self) var store
    let edit: (String) -> Void
    private struct Begun: Decodable { @L var id: String }
    @State private var open = false
    var body: some View {
        let all = store.state?.later ?? [], failed = all.filter { !$0.error.isEmpty }.count, next = all.first { $0.error.isEmpty || !$0.every.isEmpty }
        if !all.isEmpty {
            Fold(["Scheduled: \(all.count)", failed > 0 ? "\(failed) did not start" : next.map { "next \(comes($0.at))" } ?? ""].filter { !$0.isEmpty }.joined(separator: ", "), open: $open) {
                ForEach(all) { row($0) }
                Outcome(store, "later")
            }.onChange(of: failed, initial: true) { _, now in if now > 0 { open = true } }
            Color(store.theme.panel2).frame(height: 2)
        }
    }
    private func row(_ x: Later) -> some View {
        let title = x.name.isEmpty ? x.task : x.name, over = x.every.isEmpty && !x.error.isEmpty, time = over ? when(x.at) : comes(x.at)
        return VStack(alignment: .leading, spacing: 6) {
            Text(title).lineLimit(1).help(x.task)
            Hint([over ? "Was to start \(time.prefix(1).lowercased())\(time.dropFirst())" : "\(time.prefix(1).uppercased())\(time.dropFirst())", x.every.isEmpty ? "" : EVERY.first { $0.id == x.every }?.label.lowercased() ?? "", x.folder.map(lastPart) ?? "no folder"].filter { !$0.isEmpty }.joined(separator: ", "))
            Outcome(x.error.isEmpty || over ? x.error : "Last time: \(x.error)", bad: true)
            HStack(spacing: 12) {
                Button(x.starting ? "Starting" : "Start now") { act(x, "now") }.buttonStyle(.pixel(.plain, small: true)).accessibilityLabel("Start \(title) now")
                Button("Edit") { edit(x.id) }.buttonStyle(.quiet).accessibilityLabel("Edit \(title)")
                Button("Remove") { act(x, "remove") }.buttonStyle(.quiet).accessibilityLabel("Remove \(title)")
            }.disabled(x.starting)
        }.padding(.leading, 17)
    }
    private func act(_ x: Later, _ what: String) {
        guard let api = store.api else { return }
        store.notes["later"] = nil
        Task { do { let r = try await api.post(Begun.self, "/later/\(API.part(x.id))/\(what)", [:]); if !r.id.isEmpty { store.goWhenHere(r.id) } } catch { store.notes["later"] = (error.localizedDescription, true) } }
    }
}

// ---- everyone who is here, by provider and folder, with those that need the user on top
private struct AgentsPage: View {
    @Environment(Store.self) var store
    @State private var find = ""
    @State private var byProvider = ""
    @State private var byHarness = ""
    @State private var picking = false
    @State private var picked: Set<String> = []
    @State private var opened: String?
    @State private var legend = false
    private static let LEGEND = ["thinking", "question", "input", "alert", "done", "idle", "error"] // what can stand above a sprite
    private struct Group: Identifiable { let id: String, label: String; let folders: [(name: String, bosses: [Agent])] }

    private func known(_ a: Agent) -> String { store.provider(a.provider) != nil ? a.provider : "other" }
    private func matches(_ a: Agent) -> Bool {
        let q = find.trimmingCharacters(in: .whitespaces).lowercased()
        return (byProvider.isEmpty || known(a) == byProvider) && (byHarness.isEmpty || a.harness == byHarness) && (q.isEmpty || [a.label, a.via, a.project, a.name, a.role, a.line, a.statusText, a.modelLabel, a.git?.branch ?? ""].contains { $0.lowercased().contains(q) })
    }
    var body: some View {
        let t = store.theme!, all = roll(store.seats).compactMap { store.agent($0) }, bosses = all.filter { $0.parentId == nil || store.agent($0.parentId) == nil }, shown = all.filter(matches).count
        let providers = (store.state?.providers ?? []).filter { p in all.contains { known($0) == p.id } }, tools = (store.state?.harnesses ?? []).filter { h in all.contains { $0.harness == h.id } }
        let groups: [Group] = (store.order + ["other"]).reduce(into: []) { out, p in
            guard !out.contains(where: { $0.id == p }) else { return }
            let rows = bosses.filter { known($0) == p && (matches($0) || !kids($0, all).isEmpty) }
            guard !rows.isEmpty else { return }
            let folders = rows.reduce(into: [String]()) { if !$0.contains($1.folder ?? "") { $0.append($1.folder ?? "") } }
            out.append(Group(id: p, label: store.provider(p)?.label ?? "Other", folders: folders.map { f in let mine = rows.filter { ($0.folder ?? "") == f }; return (mine[0].project, mine) }))
        }
        VStack(alignment: .leading, spacing: 12) {
            LineField(label: "Search agents", placeholder: "Search", text: $find)
            if providers.count > 1 || tools.count > 1 {
                HStack(spacing: 10) {
                    if providers.count > 1 { Drop(label: "Provider", options: [("", "Any provider")] + providers.map { ($0.id, $0.label) }, value: byProvider) { byProvider = $0 } }
                    if tools.count > 1 { Drop(label: "Runs in", options: [("", "Any tool")] + tools.map { ($0.id, $0.label) }, value: byHarness) { byHarness = $0 } }
                }
            }
            HStack { Text(all.isEmpty ? "Nobody is here yet." : shown == 0 ? "No agents match. Clear the search or the filters." : picking ? "Pick who to remove." : shown == all.count ? plural(shown, "agent") : "\(shown) of \(plural(all.count, "agent"))"); Spacer(); if !bosses.isEmpty { if !picking && store.anyoneToReview { Button("Start a review") { store.sheet = .review(nil) }.buttonStyle(.quiet) }; Button(picking ? "Cancel" : "Remove several") { picking.toggle(); picked = [] }.buttonStyle(.quiet) } }
            Outcome(store, "removed")
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 26) {
                    if !picking {
                        let need = all.filter { $0.waits && matches($0) }
                        if !need.isEmpty { section("Needs you", t.alert) { ForEach(need) { Row(agent: $0, pinned: true) } } }
                        if find.isEmpty && !store.openReviews.isEmpty { section("Reviews", t.muted) { ForEach(store.openReviews) { review($0) } } }
                    }
                    ForEach(groups) { g in
                        section(g.label, t.provider(g.id)?.main ?? t.accent) {
                            ForEach(Array(g.folders.enumerated()), id: \.offset) { _, f in
                                if !f.name.isEmpty { Hint(f.name).padding(.leading, 8).padding(.top, 4) }
                                ForEach(f.bosses) { a in boss(a, all) }
                            }
                        }
                    }
                    if !picking && find.isEmpty && byProvider.isEmpty && byHarness.isEmpty { section("Left the office", t.muted) { LeftLately() } }
                    if !picking { Fold("What the icons mean", open: $legend) {
                        VStack(alignment: .leading, spacing: 6) {
                            ForEach(Self.LEGEND, id: \.self) { status in
                                HStack(spacing: 10) {
                                    PropView(name: "legend.\(status)").frame(width: 32).accessibilityHidden(true)
                                    Text(STATUS[status] ?? status)
                                }.accessibilityElement(children: .combine)
                            }
                        }.frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6)
                    }.padding(.horizontal, 18) }
                }.padding(.vertical, 4)
            }.padding(.horizontal, -18) // the headings run from edge to edge
            if picking { Button(picked.isEmpty ? "Remove" : "Remove \(plural(picked.count, "agent"))") { store.sheet = .remove(Array(picked)); picking = false }.buttonStyle(.pixel(.go, wide: true)).disabled(picked.isEmpty) }
        }.padding(18).frame(maxHeight: .infinity, alignment: .top)
    }
    private func kids(_ a: Agent, _ all: [Agent]) -> [Agent] { all.filter { $0.parentId == a.id && matches($0) } }
    private func section<C: View>(_ title: String, _ colour: NSColor, @ViewBuilder _ c: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Color(colour).frame(width: 18, height: 4)
                Text(title).font(store.theme.head(14)).lineLimit(1).layoutPriority(1).accessibilityAddTraits(.isHeader)
                Color(colour).frame(maxWidth: .infinity).frame(height: 4)
            }
            VStack(alignment: .leading, spacing: 4) { c() }.padding(.horizontal, 18)
        }
    }
    @ViewBuilder private func boss(_ a: Agent, _ all: [Agent]) -> some View {
        let on = opened == a.id, free = !a.isBusy && !a.asks
        HStack(spacing: 0) {
            Row(agent: a, picked: picking ? picked.contains(a.id) : nil) { if picking { if picked.remove(a.id) == nil { picked.insert(a.id) } } else { store.go(a.id) } }
            if !picking { IconButton(symbol: "ellipsis", label: "More for \(a.title)") { opened = on ? nil : a.id }.accessibilityValue(on ? "Open" : "Closed") }
        }
        if !picking && (on || a.place == "break") {
            HStack(spacing: 8) {
                if free { Button("Give it a task") { store.go(a.id) } }
                if on { Button("Open chat") { store.openChat(a.id) }; if a.may.rename { Button("Rename") { store.go(a.id); store.editingName = true } }; Button("Remove") { store.sheet = .remove([a.id]) } }
            }.buttonStyle(.pixel(.plain, small: true)).padding(.leading, 20).padding(.bottom, 8)
        }
        let crew = kids(a, all)
        if !crew.isEmpty { VStack(spacing: 2) { ForEach(crew) { Row(agent: $0) } }.padding(.leading, 10).overlay(alignment: .leading) { Color(store.theme.panel2).frame(width: 3) }.padding(.leading, 22) }
    }
    private func review(_ r: Review) -> some View {
        Button { store.sheet = .rounds(r.id) } label: {
            VStack(alignment: .leading, spacing: 2) { Text(store.reviewTitle(r)).lineLimit(1); HStack(spacing: 8) { Text(store.reviewRounds(r)).font(reading(14, .semibold)).foregroundStyle(Color(r.status == "paused" ? store.theme.alert : store.theme.ink)); Hint(store.reviewSay(r)).lineLimit(1) } }.frame(maxWidth: .infinity, alignment: .leading).padding(8).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}
private struct Row: View {
    @Environment(Store.self) var store
    let agent: Agent
    var pinned = false
    var picked: Bool?
    var act: (() -> Void)?
    @State private var over = false
    var body: some View {
        let a = agent, t = store.theme!, resting = a.place == "break", boss = store.agent(a.parentId), on = store.selected == a.id || picked == true
        let says = [pinned ? a.project : "", boss.map { $0.provider != a.provider ? a.label : "" } ?? "", a.ask?.text ?? clean(a.line)].filter { !$0.isEmpty }.joined(separator: ", ")
        Button { act.map { $0() } ?? store.go(a.id) } label: {
            HStack(spacing: 10) {
                if let picked { Image(systemName: picked ? "checkmark.square.fill" : "square").font(.system(size: 20)).foregroundStyle(Color(t.ink)) }
                SpriteView(who: store.who(a, kind: resting ? "rest" : nil, status: resting ? "idle" : nil), height: 44).frame(width: 48)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 8) { if store.isUnread(a) { Image(systemName: "envelope.fill").font(.system(size: 13)).foregroundStyle(Color(t.accent)).accessibilityLabel("New reply") }; Text(a.title).lineLimit(1); if !a.pinned.isEmpty || !a.pr.isEmpty { Image(systemName: "pin.fill").font(.system(size: 13)).foregroundStyle(Color(t.muted)).accessibilityLabel("Pinned") } }
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(a.statusText).font(reading(14)).padding(.horizontal, a.waits ? 6 : 0).foregroundStyle(Color(a.waits ? t.alertInk : t.ink)).background(Color(a.waits ? t.alert : .clear)).fixedSize()
                        if a.pr == "changes" { Text("Changes requested").font(reading(14)).padding(.horizontal, 6).foregroundStyle(Color(t.alertInk)).background(Color(t.alert)).fixedSize() }
                        if !pinned { Text(says).font(reading(14)).foregroundStyle(Color(t.muted)).lineLimit(1) }
                    }
                    if pinned && !says.isEmpty { Text(says).font(reading(14)).foregroundStyle(Color(t.muted)).lineLimit(2).multilineTextAlignment(.leading) }
                }
                Spacer(minLength: 4)
                if let l = a.limit { PropView(name: "flag.\(l)") }
                MarkView(provider: a.provider, harness: a.harness)
            }.padding(8).background(Color(on || over ? t.panel2 : .clear)).overlay(alignment: .leading) { if on { Color(t.accent).frame(width: 4) } }.contentShape(Rectangle())
        }.buttonStyle(.plain).onHover { over = $0 }.help("\(a.title), \(a.runs)").accessibilityAddTraits(on ? .isSelected : [])
    }
}

// ---- every chat on this Mac, from every tool, newest first
private struct Past: Decodable, Identifiable, Equatable { let id: String; @L var provider: String; @L var label: String; @L var via: String; @L var name: String; var folder: String?; @L var project: String; @L var updatedAt: Double; @L var removed: Bool }
private struct PastPage: Decodable { let items: [Past]; let before: String? }
// One chat that is not in the office, and the two ways back in. `say` gets how that went, `came` that it is back.
private struct PastRow: View {
    @Environment(Store.self) var store
    let x: Past, say: (String, Bool) -> Void, came: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) { Text(x.name.isEmpty ? "Chat without a title" : x.name).lineLimit(1); Hint([x.removed ? "Removed" : "", x.project, x.label, when(x.updatedAt)].filter { !$0.isEmpty }.joined(separator: ", ")) }
                Spacer(minLength: 8)
                MarkView(provider: x.provider, harness: String(x.id.prefix { $0 != ":" })).help("via \(x.via)")
            }
            HStack(spacing: 10) { Button("Bring back") { bring(task: false) }.buttonStyle(.pixel(.plain, small: true)).accessibilityLabel("Bring back \(x.name)"); Button("Give it a task") { bring(task: true) }.buttonStyle(.quiet).accessibilityLabel("Give \(x.name) a task") }
        }.padding(.vertical, 10).padding(.horizontal, 8).overlay(alignment: .bottom) { Color(store.theme.panel2).frame(height: 2) }
    }
    private func bring(task: Bool) {
        say("Bringing back \(x.name)", false)
        Task {
            do {
                try await store.api?.call("POST", "/history/\(API.part(x.id))/activate")
                came()
                say(task ? "" : "\(x.name) is in the break room, ready for a task.", false)
                if task { store.goWhenHere(x.id) }
            } catch { say(error.localizedDescription, true) }
        }
    }
}
// Those who left most lately, at the end of the Agents page. All others are in History.
private struct LeftLately: View {
    @Environment(Store.self) var store
    @State private var items: [Past] = []
    @State private var note = (text: "", bad: false)
    var body: some View {
        let gone = items.filter { x in !x.removed && store.agent(x.id) == nil }.prefix(5)
        VStack(alignment: .leading, spacing: 4) {
            Outcome(note.text, bad: note.bad)
            if gone.isEmpty { Hint("Nobody has left.") }
            ForEach(gone) { x in PastRow(x: x, say: { note = ($0, $1) }, came: { items.removeAll { $0.id == x.id } }) }
            Button("Show every chat") { store.show("history") }.buttonStyle(.quiet)
        }.task(id: store.agents.filter { $0.parentId == nil }.map(\.id)) { if let page = try? await store.api?.get(PastPage.self, "/history"), !Task.isCancelled { items = page.items } }
    }
}
private struct HistoryPage: View {
    @Environment(Store.self) var store
    @State private var find = ""
    @State private var provider = ""
    @State private var folder = ""
    @State private var items: [Past]?
    @State private var before: String?
    @State private var folders: [String: String] = [:]
    @State private var note = (text: "", bad: false)
    @State private var more = false

    var body: some View {
        let known = (items ?? []).filter { store.agent($0.id) == nil }
        VStack(alignment: .leading, spacing: 12) {
            LineField(label: "Search your chats", placeholder: "Search every chat on this Mac", text: $find)
            HStack(spacing: 10) {
                Drop(label: "Provider", options: [("", "Any provider")] + (store.state?.providers ?? []).map { ($0.id, $0.label) }, value: provider) { provider = $0 }
                Drop(label: "Folder", options: [("", "Any folder")] + folders.sorted { $0.value.localizedCompare($1.value) == .orderedAscending }.map { ($0.key, $0.value) }, value: folder) { folder = $0 }
            }
            if !note.text.isEmpty { Outcome(note.text, bad: note.bad) }
            if items == nil { if note.text.isEmpty { Hint("Reading your chats") } }
            else if known.isEmpty { Hint(find.isEmpty && provider.isEmpty && folder.isEmpty ? "No chats yet. Everything you do with an agent shows up here." : "No chats match. Clear the search or the filters.") }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(known) { x in
                        PastRow(x: x, say: { note = ($0, $1) }, came: { items?.removeAll { $0.id == x.id } })
                            .onAppear { if x.id == known.last?.id { Task { await load(next: true) } } }
                    }
                }
            }
        }.padding(18).frame(maxHeight: .infinity, alignment: .top)
            .task(id: "\(find)|\(provider)|\(folder)|\(store.api != nil)") { if items != nil { try? await Task.sleep(for: .milliseconds(200)) }; if !Task.isCancelled { await load() } }
    }
    private func load(next: Bool = false) async {
        guard let api = store.api, !(next && (before == nil || more)) else { return }
        more = next
        defer { more = false }
        var q: [String: String] = [:]
        for (k, v) in [("q", find.trimmingCharacters(in: .whitespaces)), ("provider", provider), ("folder", folder), ("before", next ? before ?? "" : "")] where !v.isEmpty { q[k] = v }
        do {
            let page = try await api.get(PastPage.self, "/history" + API.query(q))
            guard !Task.isCancelled else { return }
            items = next ? (items ?? []) + page.items : page.items
            before = page.before
            for x in page.items { if let f = x.folder, !f.isEmpty { folders[f] = x.project.isEmpty ? lastPart(f) : x.project } }
            if note.bad { note = ("", false) }
        } catch { if !Task.isCancelled { note = (error.localizedDescription, true) } }
    }
}

// ---- how much of each plan is gone, and what each chat in the office has used
private struct UsagePage: View {
    @Environment(Store.self) var store
    var body: some View {
        let plans = store.state?.plans ?? [], used = store.agents.filter { $0.used?.tokens ?? 0 > 0 }.sorted { $0.used!.tokens! > $1.used!.tokens! }
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Heading("Your plans", 17)
                if plans.isEmpty { Hint("No plan limits to show. Tools share them once you are signed in.") }
                else { Button("Warnings and limits") { store.sheet = .settings("usage") }.buttonStyle(.quiet) }
                ForEach(plans) { p in
                    PlanSummary(plan: p).padding(.bottom, 8)
                    Color(store.theme.line).frame(height: 2).accessibilityHidden(true)
                }
                Heading("Chats in the office", 17)
                Hint("Tokens count everything a chat has read and written, so the same text read again counts again.")
                if used.isEmpty { Hint("No chat here says what it has used yet.") }
                ForEach(used) { a in Button { store.go(a.id) } label: { VStack(alignment: .leading, spacing: 2) { Text(a.title).lineLimit(1); Hint("\(a.label), \(usedText(a.used))") }.frame(maxWidth: .infinity, alignment: .leading).padding(8).contentShape(Rectangle()) }.buttonStyle(.plain) }
            }.padding(18)
        }
    }
}

// One plan: what is gone of each of its limits, and of it today. For the panel and under a ring in the top bar.
struct PlanSummary: View {
    @Environment(Store.self) var store
    let plan: Plan
    var body: some View {
        let t = store.theme!, p = plan
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) { MarkView(provider: p.provider, harness: p.id); Heading([p.label, p.plan.isEmpty ? "" : "\(p.plan.prefix(1).uppercased())\(p.plan.dropFirst()) plan"].filter { !$0.isEmpty }.joined(separator: ", ")) }
            ForEach(p.limits) { l in
                VStack(alignment: .leading, spacing: 5) {
                    HStack(alignment: .firstTextBaseline) { Text(l.label); Spacer(); Text("\(Int(l.used.rounded()))% used\(l.used >= 90 ? ", nearly gone" : "")").font(reading(17, .heavy)).foregroundStyle(Color(l.used >= 90 ? t.bad : t.ink)) }.font(reading(15)).accessibilityElement(children: .combine)
                    GeometryReader { g in ZStack(alignment: .leading) { Color(t.panel2); Color(l.used >= 90 ? t.bad : t.good).frame(width: g.size.width * min(1, l.used / 100)) } }.frame(height: 10).accessibilityHidden(true)
                    let back = resets(l.resets)
                    if !back.isEmpty { Hint(back.prefix(1).uppercased() + back.dropFirst()) }
                }
            }
            if !p.limits.isEmpty { HStack { Text("Today"); Spacer(); Text("\(Int(p.today.rounded()))% used") }.font(reading(15)).accessibilityElement(children: .combine) }
            ForEach(p.warnings) { Outcome($0.text, bad: true) }
            Hint("\(p.limits.isEmpty ? spentText(p) + " " : "")Read \({ $0.prefix(1).lowercased() + $0.dropFirst() }(when(p.at)))")
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

// ---- removing
struct RemoveSheet: View {
    @Environment(Store.self) var store
    let ids: [String]
    private struct Done: Decodable { var note: String? }
    @State private var chat = false
    @State private var working = false
    @State private var failed = ""
    @State private var who: [Agent] = []
    private let trash = ["claude", "copilot"] // tools whose chats go to the Trash; the others delete for good
    var body: some View {
        let one = who.count == 1
        VStack(alignment: .leading, spacing: 14) {
            Heading(one ? "Remove \(who[0].title)?" : "Remove \(who.count) agents?", 17)
            if !one { Text(who.map(\.title).formatted(.list(type: .and)) + ".").font(reading(16)) }
            if failed.isEmpty { Check(label: "Also delete the chat from its history", on: chat) { chat = $0 }; Hint(explain()) } else { Outcome(failed, bad: true) }
            HStack(spacing: 12) {
                if failed.isEmpty { Button(chat ? "Remove and delete \(one ? "chat" : "chats")" : "Remove") { remove() }.buttonStyle(.pixel(chat ? .bad : .go)).disabled(working) }
                Button(failed.isEmpty ? "Cancel" : "Close") { store.sheet = nil }.buttonStyle(.pixel).keyboardShortcut(.cancelAction)
            }
        }.padding(24).frame(width: 520, alignment: .leading).onAppear { who = ids.compactMap { store.agent($0) } }
    }
    private func names(_ from: [Agent]) -> String { from.map { store.harness($0.harness)?.label ?? $0.label }.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }.formatted(.list(type: .and)) }
    private func explain() -> String {
        let one = who.count == 1, stops = who.filter { $0.owned && $0.isBusy }.count, crew = store.agents.filter { a in who.contains { $0.id == a.parentId } }.count
        let kept = who.filter { trash.contains($0.harness) }, lost = who.filter { !trash.contains($0.harness) }, chats = one ? "Its chat" : "Chats"
        var out = [stops > 0 ? (one ? "It is busy: it stops and leaves this app." : "\(plural(stops, "busy one stops", "busy ones stop")), and they all leave this app.") : one ? "It leaves this app." : "They leave this app."]
        if crew > 0 { out.append("\(plural(crew, "employee leaves", "employees leave")) too.") }
        if chat {
            if !kept.isEmpty { out.append("\(chats) in \(names(kept)) \(one ? "goes" : "go") to the Trash.") }
            if !lost.isEmpty { out.append("\(chats) in \(names(lost)) \(one ? "is" : "are") deleted for good. This cannot be undone.") }
        } else { out.append("\(one ? "Its chat stays" : "Their chats stay") in \(names(who)), and you find \(one ? "it" : "them") in History.") }
        return out.joined(separator: " ")
    }
    private func remove() {
        guard let api = store.api else { return }
        working = true
        Task {
            var bad: [String] = [], said: [String] = []
            for a in who {
                do {
                    let r = try await api.post(Done.self, "/agents/\(API.part(a.id))/remove", ["deleteChat": chat])
                    if let n = r.note, !said.contains(n) { said.append(n) }
                    if store.selected == a.id { store.selected = nil }
                    if store.chat == a.id { store.chat = nil }
                } catch { bad.append("\(a.title): \(error.localizedDescription)") }
            }
            working = false
            let text = said.joined(separator: " ")
            store.notes["removed"] = (text, false)
            Task { try? await Task.sleep(for: .seconds(3)); if store.notes["removed"]?.text == text { store.notes["removed"] = nil } } // the banner goes after 3 seconds
            if bad.isEmpty { store.sheet = nil } else { failed = bad.joined(separator: "\n") } // say what stayed and why, and leave only a way out
        }
    }
}
