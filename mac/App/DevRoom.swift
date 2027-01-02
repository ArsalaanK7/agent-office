// The developer room: git, terminals and developer apps for one folder, over the scene.
import SwiftUI

let noFolder = "No folder to show yet. Pick one under Folder."

struct FolderInfo: Decodable {
    struct Git: Decodable {
        struct Commit: Decodable, Identifiable { let id: String; @L var title: String; @L var who: String; @L var at: Double }
        var commits: [Commit]?; @L var error: String
    }
    struct Python: Decodable { @L var version: String; @L var venv: String; @L var activate: String }
    struct Tool: Decodable, Identifiable { let id: String; @L var name: String; @L var folder: Bool; @L var installed: Bool }
    @L var folder: String; var git: Git?; var python: Python?; var apps: [Tool]?
}
extension Store {
    func team(_ folder: String) -> [Agent] { agents.filter { $0.parentId == nil && $0.folder == folder } }
    // Where the developer room was last, also before a restart; else where somebody works. The panels on its wall show this place.
    var lastPlace: Place? {
        if var p = Desk.one.last, !p.folder.isEmpty { if agent(p.agent) == nil { p.agent = nil }; return p }
        let kept = prefs["devLast", ""], here = agents.lazy.filter { $0.parentId == nil }.compactMap(\.folder) + (state?.folders ?? [])
        return (FileManager.default.fileExists(atPath: kept) ? kept : here.first { !$0.isEmpty && !$0.contains("/scratch-workspaces/") }).map { Place(folder: $0, agent: first($0)) }
    }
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
    fileprivate(set) var last: Place? // where the room was last, which the panels on its wall show
    @ObservationIgnored fileprivate var pages: [Int: String] = [:] // the page last open in each tab
    @ObservationIgnored private var asked = 0
    @ObservationIgnored private var seen: [String: String] = [:]
    func look(_ api: API?, _ place: Place) async {
        asked += 1
        let mine = asked
        if seen != place.json { info = nil; seen = place.json } // looking again keeps what is there until the answer comes
        error = ""; say = ""
        guard let api, !place.folder.isEmpty else { return }
        do { let got = try await api.get(FolderInfo.self, "/dev" + API.query(place.json)); if mine == asked { info = got } } catch { if mine == asked { self.error = error.localizedDescription } }
    }
    fileprivate func tell(_ s: String, bad: Bool = false) { say = s; sayBad = bad }
}

struct DevRoom: View {
    private static let groups: [(label: String, pages: [(id: String, label: String)])] = [
        ("Code", [("git", "Git"), ("files", "Files"), ("worktrees", "Worktrees")]), ("Pull requests", [("prs", "Pull requests")]),
        ("Run", [("checks", "Checks"), ("servers", "Servers"), ("cluster", "Cluster")]), ("Terminal", [("terminal", "Terminal")]), ("More", [("summary", "GitHub summary"), ("tools", "Apps")])]
    static let tabs = groups.flatMap(\.pages)
    private static func group(_ page: String) -> Int { groups.firstIndex { $0.pages.contains { $0.id == page } } ?? 0 }
    @Environment(Store.self) var store
    private struct Now: Equatable { var place: Place; var order: UUID? }
    private let desk = Desk.one, terminals = Terminals.one
    var body: some View {
        if let place = store.dev {
            let t = store.theme!, here = team(place.folder), a = store.agent(place.agent)
            VStack(spacing: 0) {
                let back = BackButton { store.dev = nil }.fixedSize(), picks = Group {
                    if place.tab != "summary" { pick("Folder", (place.folder.isEmpty ? [("", "None yet")] : []) + folders(place).map { ($0, name($0, place)) } + [(Self.choose, "Choose a folder…")], place.folder) { $0 == Self.choose ? choose() : show($0) }.help(place.folder) } // the summary is about all repositories
                    if !here.isEmpty && place.tab != "summary" { pick("Whose copy", here.map { ($0.id, $0.title + ($0.git.map { ", on \($0.branch)" } ?? "")) } + [("", "The folder itself")], place.agent ?? "") { store.dev?.agent = $0.isEmpty ? nil : $0 } }
                }
                // One row when it fits; then the tabs go under it, and on the narrowest window the pickers go under each other too.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 18) { back; mainTabs(place).fixedSize(horizontal: true, vertical: false); Spacer(minLength: 0); HStack(spacing: 18) { picks } }
                    VStack(alignment: .leading, spacing: 8) { HStack(spacing: 18) { back; picks }; mainTabs(place) }
                    VStack(alignment: .leading, spacing: 8) { HStack(alignment: .top, spacing: 18) { back; VStack(alignment: .leading, spacing: 8) { picks } }; mainTabs(place) }
                }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.vertical, 8)
                tabs(place)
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
                    default: if let a, a.git != nil { ChangesView(agent: a, place: place).id(a.id) } else { FolderGit(place: place) }
                    }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .foregroundStyle(Color(t.ink)).accessibilityElement(children: .contain).accessibilityLabel("Developer room")
            .onAppear {
                terminals.stay()
                if place.folder.isEmpty, var last = store.lastPlace { if place.tab != "git" { last.tab = place.tab }; keep(last); store.dev = last } else { settle(place, new: true) } // back to where one was
            }
            .onDisappear { Changes.rest(); desk.info = nil; terminals.leave(store) }
            .onChange(of: here.map(\.id)) { _, _ in settle(place) }
            .onChange(of: place) { old, now in desk.pages[Self.group(old.tab)] = old.tab; settle(now, new: old.folder != now.folder && now != desk.last); keep(store.dev) }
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
    // A tab goes back to the page that was last open in it. Its pages stand under it when there are more than one.
    private func mainTabs(_ place: Place) -> some View {
        let on = Self.group(place.tab)
        return Tabs(tabs: Self.groups.enumerated().map { ("\($0)", $1.label) }, value: "\(on)") { let i = Int($0)!; if i != on { store.dev?.tab = desk.pages[i] ?? Self.groups[i].pages[0].id } }
    }
    @ViewBuilder private func tabs(_ place: Place) -> some View {
        let on = Self.group(place.tab), pages = Self.groups[on].pages
        if pages.count > 1 {
            Choices(label: "\(Self.groups[on].label) pages", options: pages.map { Choice(id: $0.id, label: $0.label) }, value: place.tab) { store.dev?.tab = $0 }
                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.vertical, 8)
        }
    }
    private func pick(_ label: String, _ options: [(id: String, label: String)], _ value: String, _ act: @escaping (String) -> Void) -> some View {
        HStack(spacing: 10) { Text(label).font(reading(15)).fixedSize().accessibilityHidden(true); Drop(label: label, options: options, value: value, pick: act).frame(minWidth: 130, maxWidth: 260) }
    }
    // ---- which folder, and whose copy of it: agents often work in a worktree of their own
    private func team(_ folder: String) -> [Agent] { store.team(folder) }
    private func first(_ folder: String) -> String? { store.first(folder) }
    private static let choose = " choose"
    private func show(_ folder: String) { store.dev = Place(folder: folder, agent: first(folder), tab: store.dev?.tab ?? "git") }
    private func choose() {
        chooseFolder("Choose a folder to look at") { path in
            guard let path, store.dev != nil else { return }
            store.prefs["devFolders", [String]()] = Array(([path] + store.prefs["devFolders", [String]()].filter { $0 != path }).prefix(10))
            show(path)
        }
    }
    private func folders(_ place: Place) -> [String] {
        var out: [String] = []
        // The Claude app's own folders, one for each chat without a project, are not places to look at.
        let used = store.agents.compactMap { $0.parentId == nil ? $0.folder : nil }.filter { !$0.contains("/Application Support/Claude/scratch-workspaces/") }
        let chosen = store.prefs["devFolders", [String]()].filter { FileManager.default.fileExists(atPath: $0) }
        for f in used + (store.state?.folders ?? []) + chosen + [place.folder] where !f.isEmpty && !out.contains(f) { out.append(f) }
        return out
    }
    private func name(_ f: String, _ place: Place) -> String { folders(place).filter { lastPart($0) == lastPart(f) }.count > 1 ? "\(lastPart(f)) (\(f))" : lastPart(f) }
    private func keep(_ p: Place?) { desk.last = p; if let f = p?.folder, !f.isEmpty { store.prefs["devLast", ""] = f } }
    // A folder that was just picked shows the copy of whoever works there; someone who left makes room for the next one.
    private func settle(_ place: Place, new: Bool = false) {
        var now = place
        if now.folder.isEmpty { now.folder = folders(place).first ?? "" }
        if now.agent == nil ? new : !team(now.folder).contains(where: { $0.id == now.agent }) { now.agent = first(now.folder) }
        if now != store.dev { store.dev = now }
    }
}

// The git page of a folder in which no agent works with git.
private struct FolderGit: View {
    @Environment(Store.self) var store
    let place: Place
    private let desk = Desk.one
    var body: some View {
        let g = desk.info?.git, bad = desk.error.isEmpty ? g?.error ?? "" : desk.error
        if let g, bad.isEmpty { ChangesView(agent: nil, place: place, commits: g.commits ?? []).id(place.json) } else {
            HStack(alignment: .firstTextBaseline, spacing: 18) {
                if bad.isEmpty { Hint(place.folder.isEmpty ? noFolder : desk.info != nil ? "This folder is not a git repository." : "Looking") } else { Outcome(bad, bad: true) }
                Spacer(minLength: 0)
                if !place.folder.isEmpty { LookAgain { await desk.look(store.api, place) } }
            }.padding(EdgeInsets(top: 12, leading: 20, bottom: 20, trailing: 20)).frame(maxHeight: .infinity, alignment: .top)
        }
    }
}

// Apps that open the folder, the user's own buttons, and which Python the folder uses.
private struct ToolsTab: View {
    @Environment(Store.self) var store
    let place: Place
    private let desk = Desk.one, terminals = Terminals.one
    @State private var adding = false
    @State private var asking = "" // the button that is about to go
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
                            Text(linked(x.what)).font(monoFont(13)).lineLimit(1).truncationMode(.middle).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
                            if asking == x.name {
                                Button("Yes, remove it") { asking = ""; save(own.filter { $0.name != x.name }) }.buttonStyle(.pixel(.bad, small: true)).fixedSize()
                                Button("Keep it") { asking = "" }.buttonStyle(.pixel(.plain, small: true)).fixedSize()
                            } else { Button("Remove") { asking = x.name }.buttonStyle(.quiet).accessibilityLabel("Remove \(x.name)") }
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
                if !gone.isEmpty { Hint("Not on this Mac: \(gone.map(\.name).joined(separator: ", ")).") }
            }.padding(EdgeInsets(top: 12, leading: 20, bottom: 20, trailing: 20)).frame(maxWidth: .infinity, alignment: .leading)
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
