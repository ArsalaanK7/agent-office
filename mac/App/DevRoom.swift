// The developer room: git, terminals and developer apps for one folder, over the scene.
import SwiftUI

struct FolderInfo: Decodable {
    struct Git: Decodable {
        struct Row: Decodable, Identifiable { let path: String; @L var status: String; var id: String { path } }
        struct Commit: Decodable, Identifiable { let id: String; @L var title: String; @L var who: String; @L var at: Double }
        @L var branch: String; @L var ahead: Int; @L var behind: Int; @L var changed: Int; var files: [Row]?; var commits: [Commit]?; @L var error: String
    }
    struct Python: Decodable { @L var version: String; @L var venv: String; @L var activate: String }
    struct Tool: Decodable, Identifiable { let id: String; @L var name: String; @L var folder: Bool; @L var installed: Bool }
    @L var folder: String; var git: Git?; var python: Python?; var apps: [Tool]?
}
extension Store {
    func team(_ folder: String) -> [Agent] { agents.filter { $0.parentId == nil && $0.folder == folder } }
    func first(_ folder: String) -> String? { let t = team(folder); return (t.first { $0.git != nil } ?? t.first)?.id }
}
extension Place { var json: [String: String] { agent.map { ["agent": $0] } ?? ["folder": folder] } }

// What the room knows about the place it shows. It outlives the room, so that one comes back to where one was.
@MainActor @Observable final class Desk {
    static let one = Desk()
    fileprivate(set) var info: FolderInfo?
    private(set) var error = ""
    fileprivate var say = ""
    fileprivate var sayBad = false
    @ObservationIgnored fileprivate var last: Place?
    @ObservationIgnored private var asked = 0
    func look(_ api: API?, _ place: Place) async {
        asked += 1
        let mine = asked
        info = nil; error = ""; say = ""
        guard let api, !place.folder.isEmpty else { return }
        do { let got = try await api.get(FolderInfo.self, "/dev" + API.query(place.json)); if mine == asked { info = got } } catch { if mine == asked { self.error = error.localizedDescription } }
    }
    fileprivate func tell(_ s: String, bad: Bool = false) { say = s; sayBad = bad }
}

struct DevRoom: View {
    static let tabs = [(id: "git", label: "Git"), ("worktrees", "Worktrees"), ("files", "Files"), ("prs", "Pull requests"), ("checks", "Checks"), ("terminal", "Terminal"), ("servers", "Servers"), ("cluster", "Cluster"), ("summary", "Summary"), ("tools", "Tools")]
    @Environment(Store.self) var store
    @State private var maker = false
    private struct Now: Equatable { var place: Place; var order: UUID? }
    private let desk = Desk.one, terminals = Terminals.one
    var body: some View {
        if let place = store.dev {
            let t = store.theme!, here = team(place.folder), a = store.agent(place.agent)
            VStack(spacing: 0) {
                let title = HStack(spacing: 18) { BackButton { store.dev = nil }; Heading("Developer room", 17).fixedSize() }, picks = HStack(spacing: 18) {
                    pick("Folder", folders(place).map { ($0, name($0, place)) }, place.folder) { store.dev = Place(folder: $0, agent: first($0), tab: place.tab) }.help(place.folder)
                    if !here.isEmpty { pick("Whose copy", here.map { ($0.id, $0.title + ($0.git.map { ", on \($0.branch)" } ?? "")) } + [("", "The folder itself")], place.agent ?? "") { store.dev?.agent = $0.isEmpty ? nil : $0 } }
                }
                ViewThatFits(in: .horizontal) { HStack(spacing: 18) { title; Spacer(minLength: 0); picks }; VStack(alignment: .leading, spacing: 10) { title; picks } }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.vertical, 12)
                ViewThatFits(in: .horizontal) { tabs(10, place); tabs(5, place); tabs(4, place) }
                Group {
                    switch place.tab {
                    case "terminal": TerminalTab(place: place)
                    case "worktrees": TreesTab(place: place)
                    case "files": FilesTab(place: place)
                    case "prs": PullsTab(place: place)
                    case "checks": ChecksTab(place: place)
                    case "servers": ServersTab(place: place)
                    case "cluster": ClusterTab(place: place)
                    case "summary": SummaryTab()
                    case "tools": ToolsTab(place: place)
                    default: if let a, a.git != nil { ChangesView(agent: a).id(a.id) } else { FolderGit(place: place) }
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .foregroundStyle(Color(t.ink)).accessibilityElement(children: .contain).accessibilityLabel("Developer room")
            // The plaque: its initials, and the full line after a click.
            .overlay(alignment: .bottomTrailing) {
                Button { maker.toggle() } label: { Text(maker ? Eggs.maker : Eggs.initials).font(reading(12)).foregroundStyle(Color(t.muted)).padding(.horizontal, 8).padding(.vertical, 2).background(Color(t.panel)).border(Color(t.muted).opacity(0.5)) }
                    .buttonStyle(.plain).accessibilityLabel(Eggs.maker).help(Eggs.maker).padding(12)
            }
            .onAppear {
                terminals.stay()
                if place.folder.isEmpty, var last = desk.last { if place.tab != "git" { last.tab = place.tab }; desk.last = last; store.dev = last } else { settle(place, new: true) } // back to where one was
            }
            .onDisappear { Changes.rest(); desk.info = nil; terminals.leave(store) }
            .onChange(of: here.map(\.id)) { _, _ in settle(place) }
            .onChange(of: place) { old, now in settle(now, new: old.folder != now.folder && now != desk.last); desk.last = store.dev }
            .onChange(of: Now(place: place, order: store.terminalOrder?.id), initial: true) { old, now in
                // An order says which terminal to show, also when the room finds its place right after it.
                if let order = store.terminalOrder {
                    store.terminalOrder = nil
                    Task { await terminals.open(store, place, order) }
                } else if now.place.tab == "terminal", !now.place.folder.isEmpty, old == now || (old.place != now.place && old.order == nil) { Task { await terminals.any(store, now.place) } }
            }
            .task(id: place) { if place.tab == "tools" || (place.tab == "git" && a?.git == nil) { let api = store.api; await Task { await desk.look(api, place) }.value } }
        }
    }
    // So many to a row that every word stays whole.
    private func tabs(_ n: Int, _ place: Place) -> some View {
        VStack(spacing: 0) { ForEach(Array(stride(from: 0, to: Self.tabs.count, by: n)), id: \.self) { i in Tabs(tabs: Array(Self.tabs[i..<min(i + n, Self.tabs.count)]), value: place.tab) { store.dev?.tab = $0 } } }
    }
    private func pick(_ label: String, _ options: [(id: String, label: String)], _ value: String, _ act: @escaping (String) -> Void) -> some View {
        HStack(spacing: 10) { Text(label).font(reading(15)).fixedSize().accessibilityHidden(true); Drop(label: label, options: options, value: value, pick: act).frame(minWidth: 130, maxWidth: 260) }
    }
    // ---- which folder, and whose copy of it: agents often work in a worktree of their own
    private func team(_ folder: String) -> [Agent] { store.team(folder) }
    private func first(_ folder: String) -> String? { store.first(folder) }
    private func folders(_ place: Place) -> [String] {
        var out: [String] = []
        // The Claude app's own folders, one for each chat without a project, are not places to look at.
        let used = store.agents.compactMap { $0.parentId == nil ? $0.folder : nil }.filter { !$0.contains("/Application Support/Claude/scratch-workspaces/") }
        for f in used + (store.state?.folders ?? []) + [place.folder] where !f.isEmpty && !out.contains(f) { out.append(f) }
        return out
    }
    private func name(_ f: String, _ place: Place) -> String { folders(place).filter { lastPart($0) == lastPart(f) }.count > 1 ? "\(lastPart(f)) (\(f))" : lastPart(f) }
    // A folder that was just picked shows the copy of whoever works there; someone who left makes room for the next one.
    private func settle(_ place: Place, new: Bool = false) {
        var now = place
        if now.folder.isEmpty { now.folder = folders(place).first ?? "" }
        if now.agent == nil ? new : !team(now.folder).contains(where: { $0.id == now.agent }) { now.agent = first(now.folder) }
        if now != store.dev { store.dev = now }
    }
}

// The state of a folder in which no agent works with git, to read.
private struct FolderGit: View {
    @Environment(Store.self) var store
    let place: Place
    private let desk = Desk.one
    var body: some View {
        let g = desk.info?.git, bad = desk.error.isEmpty ? g?.error ?? "" : desk.error
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack(alignment: .firstTextBaseline, spacing: 18) {
                    if bad.isEmpty { Text(says(g)).font(reading(16)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled) } else { Outcome(bad, bad: true) }
                    Spacer(minLength: 0)
                    Button("Look again") { Task { await desk.look(store.api, place) } }.buttonStyle(.quiet)
                }
                if bad.isEmpty, let g, let files = g.files, !files.isEmpty {
                    list("Changed since the last commit") {
                        ForEach(files) { f in row { Text(f.path).font(.system(size: 13, design: .monospaced)) } right: { ["new": "New", "added": "New", "deleted": "Deleted", "conflict": "Conflict"][f.status] ?? "Changed" } }
                        if g.changed > files.count { Hint("And \(g.changed - files.count) more.") }
                    }
                }
                if bad.isEmpty, let commits = g?.commits, !commits.isEmpty { list("Last commits") { ForEach(commits) { c in row { Text(linked(c.title)).font(reading(15, .semibold)) } right: { "\(c.id), \(c.who), \(when(c.at))" } } } }
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    private func says(_ g: FolderInfo.Git?) -> String {
        guard let g else { return place.folder.isEmpty ? "No folder to show yet. Start an agent in a folder first." : desk.info != nil ? "This folder is not a git repository." : "Looking" }
        let far = [g.ahead > 0 ? "\(plural(g.ahead, "commit")) to push" : "", g.behind > 0 ? "\(plural(g.behind, "commit")) to pull" : ""].filter { !$0.isEmpty }.joined(separator: ", ")
        return "\(g.branch == "(detached)" ? "Not on a branch" : "On \(g.branch)"). \(g.changed > 0 ? "\(plural(g.changed, "file")) changed" : "Nothing has changed since the last commit")\(far.isEmpty ? "" : ", \(far)")."
    }
    private func list<C: View>(_ title: String, @ViewBuilder _ c: () -> C) -> some View { VStack(alignment: .leading, spacing: 12) { Heading(title); LazyVStack(alignment: .leading, spacing: 6, content: c) } }
    private func row<L: View>(@ViewBuilder _ left: () -> L, right: () -> String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 16) { left(); Spacer(minLength: 0); Text(right()).font(reading(14)).foregroundStyle(Color(store.theme.muted)) }.textSelection(.enabled).padding(.horizontal, 12).padding(.vertical, 8).background(Color(store.theme.bg))
    }
}

// Apps that open the folder, the user's own buttons, which Python the folder uses, and keeping this Mac awake.
private struct ToolsTab: View {
    @Environment(Store.self) var store
    let place: Place
    private let desk = Desk.one, terminals = Terminals.one
    @State private var adding = false
    @State private var name = ""
    @State private var kind = "command"
    @State private var what = ""
    var body: some View {
        let apps = desk.info?.apps ?? [], here = apps.filter(\.installed), gone = apps.filter { !$0.installed }, p = desk.info?.python, own = store.settings.shortcuts
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                if !desk.error.isEmpty { Outcome(desk.error, bad: true) } else if desk.sayBad { Outcome(desk.say, bad: true) } else { Hint(desk.info == nil && !place.folder.isEmpty ? "Looking" : desk.say) }
                section("Open this folder in") { row(here.filter(\.folder)) }
                if here.contains(where: { !$0.folder }) { section("Open an app") { row(here.filter { !$0.folder }) } }
                section("Your own") {
                    ForEach(own) { x in
                        HStack(spacing: 8) {
                            Button(x.name) { use(x) }.buttonStyle(.pixel(.plain, wide: true)).frame(maxWidth: 300)
                            Text(linked(x.what)).font(.system(size: 13, design: .monospaced)).lineLimit(1).truncationMode(.middle).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
                            Button("Remove") { save(own.filter { $0.name != x.name }) }.buttonStyle(.quiet).accessibilityLabel("Remove \(x.name)")
                        }.padding(8).background(Color(store.theme.bg))
                    }
                    Fold("Add a button", open: $adding) {
                        VStack(alignment: .leading, spacing: 14) {
                            LineField(label: "Name", placeholder: "Start the dev server", text: $name, submit: add).field("Name")
                            Drop(label: "What it does", options: [("command", "Runs a command in the terminal"), ("app", "Opens the folder in an app")], value: kind) { kind = $0 }.field("What it does")
                            LineField(label: "Command or app name", placeholder: kind == "app" ? "Sublime Text" : "npm run dev", text: $what, submit: add).field("Command or app name")
                            Button("Add button") { add() }.buttonStyle(.go)
                        }.frame(maxWidth: 500)
                    }
                }
                if desk.info != nil {
                    section("Python") {
                        Text(p.map { ($0.version.isEmpty ? "Python" : "Python \($0.version)") + ($0.venv.isEmpty ? ". It has no virtual environment." : ", in the virtual environment \($0.venv)") } ?? "This folder does not say which Python it uses.").font(reading(16)).textSelection(.enabled)
                        if let go = p?.activate, !go.isEmpty { Button("Open a terminal with it") { terminal("\(go)\r") }.buttonStyle(.pixel) }
                    }
                }
                section("Keep this Mac awake") { AwakeTool() }
                if !gone.isEmpty { Hint("Not on this Mac: \(gone.map(\.name).joined(separator: ", ")).") }
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    private func section<C: View>(_ title: String, @ViewBuilder _ c: () -> C) -> some View { VStack(alignment: .leading, spacing: 12) { Heading(title); c() } }
    private func row(_ apps: [FolderInfo.Tool]) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 170, maximum: 260), spacing: 10)], alignment: .leading, spacing: 10) { ForEach(apps) { a in Button(a.name) { open(a.name, ["app": a.id]) }.buttonStyle(.pixel(.plain, wide: true)) } }
    }
    private func open(_ name: String, _ what: [String: Any]) {
        desk.tell("Opening \(name)")
        Task { do { try await store.api?.call("POST", "/dev/open", what.merging(place.json) { a, _ in a }); desk.tell("") } catch { desk.tell(error.localizedDescription, bad: true) } }
    }
    private func terminal(_ type: String, title: String? = nil) { store.terminalOrder = TerminalOrder(title: title, type: type); store.dev?.tab = "terminal" }
    private func use(_ x: Shortcut) { if x.kind == "command" { terminal("\(x.what)\r", title: x.name) } else { open(x.name, ["shortcut": x.name]) } }
    private func add() { save(store.settings.shortcuts + [Shortcut(kind: kind, name: name.trimmingCharacters(in: .whitespaces), what: what.trimmingCharacters(in: .whitespaces))]) { name = ""; what = "" } }
    private func save(_ list: [Shortcut], _ done: @escaping () -> Void = {}) {
        Task { do { try await store.api?.call("POST", "/settings", ["shortcuts": list.map(\.json)]); done(); desk.tell("") } catch { desk.tell(error.localizedDescription, bad: true) } }
    }
}

private struct AwakeTool: View {
    @Environment(Store.self) var store
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Hint("For every folder. Only while agents work, so that they can go on while you are away.")
            awake(store.state?.awake ?? Awake(), store.settings.awake.isEmpty ? "off" : store.settings.awake)
        }
    }
    private func awake(_ a: Awake, _ now: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Keep this Mac awake", options: [Choice(id: "off", label: "No"), Choice(id: "mac", label: "With macOS"), Choice(id: "amphetamine", label: "With Amphetamine", off: a.amphetamine ? "" : "Amphetamine is not installed.")], value: now) { store.save("awake", ["awake": $0]) }
            if now == "mac" { Hint("This Mac does not go to sleep by itself while an agent works, nor for a minute after. Its screen may turn off. Closing the lid still puts a MacBook to sleep.") }
            if now == "amphetamine" { Hint("Agent Office starts a session in Amphetamine when an agent works and ends it a minute after. A session you started yourself is left alone. macOS asks once if Agent Office may control Amphetamine: allow it. Closing the lid still puts a MacBook to sleep, unless you allow a closed lid in Amphetamine's own settings.") }
            if !a.amphetamine && now != "amphetamine" { Hint("Amphetamine is not installed. Get it from the App Store to use it here.") }
            Outcome(a.why, bad: true)
            if a.on { Hint("Awake now, \(a.by == "amphetamine" ? "with Amphetamine" : "with macOS itself").") }
            Outcome(store, "awake")
        }
    }
}
