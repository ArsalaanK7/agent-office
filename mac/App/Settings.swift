// Settings and the first start.
import SwiftUI

private func way(_ x: PickItem) -> Route? { x.id == "ask" ? nil : x.route }
extension Store {
    // Picking a model for new agents sets both the provider to start with and how that provider runs.
    func saveUsual(_ route: Route?) async throws {
        guard let api else { return }
        if let route { try await saveRoute(route) }
        try await api.call("POST", "/settings", ["provider": route?.provider ?? ""])
    }
    func saveRoute(_ r: Route) async throws { try await api?.call("POST", "/routes/\(API.part(r.provider))", ["harness": r.harness, "account": r.account, "model": r.model]) }
    var usual: Route? { provider(settings.provider).flatMap { route(of: $0.id) } }
}
// The question the setup and the Defaults page share: what new agents use.
private struct UsualModel: View {
    @Environment(Store.self) var store
    let now: Route?; let changed: (Route?) -> Void
    var body: some View {
        let why = store.state.flatMap { readRoute($0, now)?.why } ?? ""
        VStack(alignment: .leading, spacing: 8) {
            ModelPicker(name: "New agents use", route: now, empty: "Ask me each time", extra: PickItem(id: "ask", label: "Ask me each time")) { changed(way($0)) }
            if !why.isEmpty { Outcome("Not ready any more. \(why)", bad: true) }
        }.field("New agents use", hint: "Filled in when you start one. You can pick another model each time.")
    }
}

struct SettingsSheet: View {
    static let groups: [(label: String, tabs: [(id: String, label: String)])] = [("Agents", [("defaults", "New agents"), ("helpers", "Helpers"), ("texts", "Instructions"), ("staff", "Alerts and breaks")]), ("Models and tools", [("providers", "Providers"), ("tools", "Tools"), ("mcp", "MCP servers"), ("usage", "Usage limits")]), ("Your office", [("look", "Appearance"), ("developer", "Your character")])]
    static let tabs = groups.flatMap(\.tabs)
    // What the search finds: the page, the title of the field on it ("" is the whole page), and other words for what is there.
    static let fields: [(page: String, title: String, words: String)] = [
        ("defaults", "New agents use", "default model provider"), ("defaults", "Start folder", "project directory"), ("defaults", "Permissions", "ask auto allow"), ("defaults", "Auto-compact window", "tokens context"), ("defaults", "Speak to the front desk", "voice microphone dictation speech shortcut keyboard hotkey"), ("defaults", "", "setup again welcome"),
        ("helpers", "Helpers", "use cheaper models on this mac local ollama other providers delegate subagents"),
        ("texts", "What new agents are told", "instructions prompt how to answer you hand on work"), ("texts", "What reviewers are asked", "review prompt rounds"),
        ("staff", "Show an alert when an agent", "alerts mac notifications"), ("staff", "Grey out after", "sleep asleep minutes"), ("staff", "Go to the break room after", "minutes memory"), ("staff", "Rest in the break room for", "minutes history"),
        ("providers", "", "models model claude openai gemini options open its agents in"),
        ("tools", "Terminals open in", "iterm cli"), ("tools", "Open CLI starts in", "terminal folder directory"), ("tools", "Open files in", "editor"), ("tools", "Keep this Mac awake", "sleep amphetamine screen"), ("tools", "On this Mac", "installed connect disconnect re-check claude code codex copilot opencode grok antigravity"),
        ("mcp", "MCP servers", "add remove"), ("usage", "", "warn stop plan percent tokens"),
        ("look", "Text size", "font bigger smaller"), ("look", "Chat", "width tool steps opened"), ("look", "Theme", "colours colors dark light"), ("look", "World", "office tower"), ("look", "Rooms", "by provider project split group"), ("look", "Time of day", "night light clock sky"), ("look", "Pet cat", "ginger calico grey"),
        ("developer", "Your character", "developer person hair skin glasses clothes show in the room duck robot"),
    ]
    @Environment(Store.self) var store
    @State var page: String
    @State private var find = ""
    @State private var goal = (title: "", turn: 0) // the field that was picked in the search; the turn counts, so that the same one can be picked again
    var body: some View {
        VStack(spacing: 0) {
            SheetHead(title: "Settings")
            HStack(spacing: 0) {
                SideTabs(groups: Self.groups, value: page, find: $find) { page = $0; goal = ($1, goal.turn + 1) }
                ScrollViewReader { view in ScrollView {
                    VStack(alignment: .leading, spacing: 30) {
                        switch page {
                        case "providers": ProvidersPage()
                        case "tools": ToolsPage()
                        case "mcp": McpPage()
                        case "staff": StaffPage()
                        case "usage": LimitsPage()
                        case "helpers": HelpersPage()
                        case "texts": TextsPage()
                        case "look": LookPage()
                        case "developer": DeveloperEditor().field("Your character", hint: "The person in the developer room. Each theme draws them in its own colours.")
                        default: DefaultsPage()
                        }
                    }.padding(22).frame(maxWidth: .infinity, alignment: .leading)
                }.id(page).onChange(of: goal.turn) { _, _ in let to = goal.title; if !to.isEmpty { DispatchQueue.main.async { view.scrollTo(to, anchor: .top) } } } }
            }
        }.frame(width: 860, height: 720).onAppear { store.notes = [:] }
    }
}

// The pages down the side: room for whole words, and for more of them.
private struct SideTabs: View {
    @Environment(Store.self) var store
    let groups: [(label: String, tabs: [(id: String, label: String)])], value: String
    @Binding var find: String
    let pick: (_ page: String, _ field: String) -> Void
    private var hits: [(page: String, title: String, label: String)] {
        let words = find.split(whereSeparator: \.isWhitespace).map(String.init)
        return SettingsSheet.fields.compactMap { f in
            let page = SettingsSheet.tabs.first { $0.id == f.page }?.label ?? ""
            return has("\(f.title) \(page) \(f.words)", words) ? (f.page, f.title, page) : nil
        }
    }
    var body: some View {
        let t = store.theme!
        VStack(spacing: 0) {
            LineField(label: "Search settings", placeholder: "Search settings", text: $find) { if let x = hits.first { pick(x.page, x.title) } }.padding(.horizontal, 12).padding(.bottom, 8)
            if find.allSatisfy(\.isWhitespace) { pages(t) } else { found(t) }
            Spacer(minLength: 0)
        }.padding(.top, 12).frame(width: 200 * max(1, Comfort.shared.text)).background(Color(t.bg))
    }
    private func found(_ t: Theme) -> some View {
        let hits = hits
        return ScrollView {
            VStack(spacing: 0) {
                if hits.isEmpty { Hint("No setting matches.").padding(18).frame(maxWidth: .infinity, alignment: .leading) }
                ForEach(hits.indices, id: \.self) { i in
                    let x = hits[i]
                    Button { pick(x.page, x.title) } label: {
                        VStack(alignment: .leading, spacing: 2) { Text(x.title.isEmpty ? x.label : x.title).font(reading(15, .semibold)); if !x.title.isEmpty { Text(x.label).font(reading(13)).foregroundStyle(Color(t.muted)) } }
                            .multilineTextAlignment(.leading).padding(.horizontal, 18).padding(.vertical, 7).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
        }
    }
    private func pages(_ t: Theme) -> some View {
        VStack(spacing: 0) {
            ForEach(groups.indices, id: \.self) { i in
                let group = groups[i]
                Text(group.label).font(reading(13, .semibold)).foregroundStyle(Color(t.muted)).padding(.leading, 18).padding(.top, i == 0 ? 4 : 16).padding(.bottom, 4).frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
                ForEach(group.tabs, id: \.id) { x in
                    Button { pick(x.id, "") } label: { Text(x.label).font(t.body(min(t.rem, 21))).lineLimit(1).padding(.horizontal, 18).frame(maxWidth: .infinity, minHeight: 38, alignment: .leading).background(Color(x.id == value ? t.panel : t.bg)).overlay(alignment: .leading) { if x.id == value { Color(t.accent).frame(width: 4) } }.contentShape(Rectangle()) }
                        .buttonStyle(.plain).accessibilityAddTraits(x.id == value ? .isSelected : [])
                }
            }
        }.accessibilityElement(children: .contain).accessibilityAddTraits(.isTabBar).accessibilityLabel("Settings pages")
    }
}

private struct DefaultsPage: View {
    @Environment(Store.self) var store
    @State private var picked: Route??
    var body: some View {
        let s = store.settings, able = (store.state?.harnesses ?? []).filter { $0.installed && $0.canStart }
        UsualModel(now: picked ?? store.usual) { r in picked = .some(r); Task { await store.change("agents") { _ in try await store.saveUsual(r) }; picked = nil } }
        Outcome(store, "agents")
        VStack(alignment: .leading, spacing: 8) {
            let f = store.settings.folder
            FolderPicker(value: f == "none" ? .none : f.isEmpty ? .last : .path(f), last: true) { v in
                store.save("folder", ["folder": { switch v { case .none: "none"; case .path(let p): p; default: "" } }()])
            }
            Outcome(store, "folder")
        }.field("Start folder", hint: "Where new agents work unless you pick something else.")
        VStack(alignment: .leading, spacing: 14) {
            if able.isEmpty { Hint("No tool on this Mac can start agents yet.") }
            ForEach(able) { h in
                HStack(alignment: .top, spacing: 12) {
                    BadgeView(harness: h.id).frame(width: 24)
                    VStack(alignment: .leading, spacing: 2) { Text(h.label); Hint(h.auto?.note ?? ""); Outcome(store, "mode \(h.id)") }
                    Spacer(minLength: 8)
                    Choices(label: "Permissions for \(h.label)", options: permissionOptions(h), value: s.permission[h.id] ?? "auto") { store.save("mode \(h.id)", ["permission": [h.id: $0]]) }.fixedSize()
                }
            }
        }.field("Permissions", hint: "What new agents start with. You can change it for each one.")
        VStack(alignment: .leading, spacing: 8) {
            Drop(label: "Auto-compact window", options: [0, 200_000, 400_000, 600_000, 800_000, 1_000_000].map { (String($0), $0 == 0 ? "Let the tool decide" : "\(count(Double($0))) tokens") }, value: String(s.compactWindow)) { store.save("compact", ["compactWindow": Int($0) ?? 0], done: "Saved. New agents get it.") }.frame(maxWidth: 340)
            Outcome(store, "compact")
        }.field("Auto-compact window", hint: "How many tokens a chat may hold before it auto-compacts. For Claude Code and Codex, up to what the model allows. You can pick another one for each new agent.")
        VoiceSettings()
        Button("Go through the setup again") { store.sheet = .setup }.buttonStyle(.quiet)
    }
}

private struct ProvidersPage: View {
    @Environment(Store.self) var store
    @State private var picks: [String: Route] = [:] // what the user just chose, until the engine's state has it
    @State private var ticks: [String]?             // the ticks as the user left them, for the same reason
    @State private var open: Set<String> = []
    private var off: [String] { ticks ?? store.settings.modelsOff }
    var body: some View {
        let all = store.state?.providers ?? []
        Hint("Which model each provider starts with, and what it runs in. This affects new agents only. Running agents stay where they are.")
        ForEach(all.filter(\.isReady)) { p in one(p); Color(store.theme.panel2).frame(height: 2) }
        let rest = all.filter { !$0.isReady }
        if !rest.isEmpty {
            VStack(alignment: .leading, spacing: 8) { ForEach(rest) { p in HStack(alignment: .firstTextBaseline, spacing: 10) { Text(p.label).fixedSize(); Hint(p.options.first { !$0.why.isEmpty }?.why ?? "No tool on this Mac runs these yet.") } } }.field("Not set up yet")
        }
    }
    private func one(_ p: Provider) -> some View {
        let now = picks[p.id] ?? store.route(of: p.id), why = store.state.flatMap { readRoute($0, now)?.why } ?? "", ready = p.options.filter { $0.ready && !$0.models.isEmpty }
        return HStack(alignment: .top, spacing: 16) {
            SpriteView(who: Who(provider: p.id), height: 60).frame(width: 64)
            VStack(alignment: .leading, spacing: 10) {
                Heading(p.label + (store.settings.provider == p.id ? ", your default" : ""))
                ModelPicker(name: "Model for \(p.label)", route: now, recent: false, only: p.id) { x in
                    guard let r = x.route else { return }
                    picks[p.id] = r
                    Task { await store.change(p.id) { _ in try await store.saveRoute(r) }; if picks[p.id] == r { picks[p.id] = nil } }
                }
                if !why.isEmpty { Outcome("What you chose is not ready any more. \(why)", bad: true) }
                Outcome(store, p.id)
                Fold(ready.isEmpty ? "Options" : "Options, \(tally(ready.flatMap(\.models))) models on", open: binding(p.id)) {
                    HStack { Text("Open its agents in").font(reading(16)); Drop(label: "Open the agents of \(p.label) in", options: [("", "The tool that runs it")] + (store.state?.harnesses ?? []).filter(\.installed).map { ($0.id, $0.app?.installed == true ? "\($0.app!.label) or \($0.cli)" : $0.cli) }, value: store.settings.openWith[p.id] ?? "") { store.save(p.id, ["openWith": [p.id: $0]]) } }
                    ForEach(p.options.filter { !$0.ready }) { o in HStack(spacing: 8) { BadgeView(harness: o.harness); Hint("\(o.label) is not ready. \(o.why)") } }
                    if !ready.isEmpty {
                        Hint("Only ticked models can be picked for new agents and helpers.")
                        ForEach(ready) { o in
                            if ready.count > 1 { Fold("\(o.label): \(tally(o.models))", open: binding("\(p.id) \(o.id)")) { boxes(p, o) }.padding(.leading, 12) } else { boxes(p, o) }
                        }
                    }
                }
            }
        }
    }
    private func binding(_ k: String) -> Binding<Bool> { Binding(get: { open.contains(k) }, set: { if $0 { open.insert(k) } else { open.remove(k) } }) }
    private func tally(_ m: [Model]) -> String { let ids = Set(m.map(\.id)); return "\(ids.subtracting(off).count) of \(ids.count)" }
    private func boxes(_ p: Provider, _ o: Way) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(o.models) { m in
                Check(label: m.id == "auto" ? "\(o.label) auto" : m.label, on: !off.contains(m.id)) { on in
                    let next = on ? off.filter { $0 != m.id } : off + [m.id]
                    ticks = next
                    Task { let ok = await store.change(p.id) { try await $0.call("POST", "/settings", ["modelsOff": next]) }; if ok { try? await Task.sleep(for: .milliseconds(600)) }; if ticks == next { ticks = nil } }
                }
            }
        }
    }
}

private struct ToolsPage: View {
    @Environment(Store.self) var store
    @State private var missing = false
    var body: some View {
        VStack(alignment: .leading, spacing: 8) { Choices(label: "Terminals open in", options: [Choice(id: "cli", label: "Your terminal app"), Choice(id: "here", label: "Agent Office")], value: store.settings.terminal) { store.save("term", ["terminal": $0]) }; Outcome(store, "term") }.field("Terminals open in")
        VStack(alignment: .leading, spacing: 8) { CliFolder(); Outcome(store, "cli") }.field("Open CLI starts in", hint: "The folder that Open CLI, at the top of the window, and the Terminal panel in the developer room open.")
        VStack(alignment: .leading, spacing: 8) { Drop(label: "Open files in", options: [("", "The developer room")] + (store.state?.editors ?? []).map { ($0.id, $0.name) }, value: store.settings.filesIn) { store.save("files", ["filesIn": $0]) }; Outcome(store, "files") }.field("Open files in", hint: "Where a file that an agent names opens.")
        AwakeTool().field("Keep this Mac awake", hint: "Until you turn it off, so that agents can go on while you are away.")
        let all = store.state?.harnesses ?? [], rest = all.filter { !$0.installed }
        VStack(alignment: .leading, spacing: 18) {
            ForEach(all.filter(\.installed)) { tool($0) }
            HStack(spacing: 12) { Button("Re-check installed tools") { Task { await store.change("again", busy: "Looking", done: "Up to date.") { try await $0.call("POST", "/refresh") } } }.buttonStyle(.pixel(.plain, small: true)); Outcome(store, "again") }
            if !rest.isEmpty { Fold("Not installed: \(rest.count)", open: $missing) { ForEach(rest) { tool($0) } } }
        }.field("On this Mac")
    }
    private func tool(_ h: Harness) -> some View {
        let can = h.installed && h.needsConnect
        let logins = (store.state?.providers ?? []).flatMap(\.options).filter { $0.harness == h.id && $0.ready && !$0.account.isEmpty }.map { $0.label.replacingOccurrences(of: "\(h.label), ", with: "") }.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        let facts = !h.installed ? (h.why.isEmpty ? "Not installed" : "") : ["Installed\(h.version.isEmpty ? "" : " " + h.version)", can ? (h.connected ? "connected" : "not connected") : "", logins.isEmpty ? "" : "signed in to \(logins.joined(separator: " and "))"].filter { !$0.isEmpty }.joined(separator: ", ")
        return HStack(alignment: .top, spacing: 16) {
            BadgeView(harness: h.id).frame(width: 24)
            VStack(alignment: .leading, spacing: 4) {
                Text(h.label).font(store.theme.body()); Hint(facts)
                if h.installed && h.app?.installed == true {
                    HStack(spacing: 8) { Hint("Open chats in").fixedSize(); Choices(label: "Open chats in \(h.label)", options: [Choice(id: "cli", label: "CLI"), Choice(id: "app", label: "App")], value: store.settings.openIn[h.id] ?? "cli") { store.save("openin", ["openIn": [h.id: $0]]) }.fixedSize() }
                }
                if h.installed { Outcome(h.why, bad: true) } else { Hint(h.why) }
                Hint(h.installed ? h.app?.note ?? "" : "")
                if can && !h.connected { Hint(connectNote(h, true)) }
                Outcome(store, h.id)
            }
            Spacer(minLength: 8)
            if can { Button(h.connected ? "Disconnect" : "Connect") { Task { await store.change(h.id, busy: "Working on it", done: h.connected ? "Disconnected" : "Connected") { try await $0.call("POST", "/connect/\(API.part(h.id))", ["on": !h.connected]) } } }.buttonStyle(.pixel(h.connected ? .plain : .go, small: true)).fixedSize().help(connectNote(h, !h.connected)).accessibilityLabel("\(h.connected ? "Disconnect" : "Connect") \(h.label)") }
        }
    }
}

private struct CliFolder: View {
    @Environment(Store.self) var store
    private static let choose = " choose"
    var body: some View {
        let now = store.settings.cliFolder, known = (store.state?.folders ?? []) + [now]
        let paths = known.enumerated().filter { !$1.isEmpty && known.firstIndex(of: $1) == $0 }.map(\.element)
        Drop(label: "Open CLI starts in", options: [("", "Your home folder")] + paths.map { ($0, "\(lastPart($0))  (\(($0 as NSString).abbreviatingWithTildeInPath))") } + [(Self.choose, "Choose a folder…")], value: now) { v in
            if v == Self.choose { chooseFolder("Choose the folder that Open CLI starts in") { if let path = $0 { save(path) } } } else { save(v) }
        }
    }
    private func save(_ folder: String) { store.save("cli", ["cliFolder": folder]) }
}

private struct AwakeTool: View {
    @Environment(Store.self) var store
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            awake(store.state?.awake ?? Awake(), store.settings.awake.isEmpty ? "off" : store.settings.awake)
        }
    }
    private func awake(_ a: Awake, _ now: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Keep this Mac awake", options: [Choice(id: "off", label: "No"), Choice(id: "mac", label: "With macOS"), Choice(id: "amphetamine", label: "With Amphetamine", off: a.amphetamine ? "" : "Amphetamine is not installed.")], value: now) { store.save("awake", ["awake": $0]) }
            if now == "mac" { Hint("This Mac does not go to sleep by itself until you turn this off. Closing the lid still puts a MacBook to sleep.") }
            if now == "amphetamine" { Hint("Agent Office starts a session without an end in Amphetamine and ends it when you turn this off or quit. A session you started yourself is left alone. macOS asks once if Agent Office may control Amphetamine: allow it. Closing the lid still puts a MacBook to sleep, unless you allow a closed lid in Amphetamine's own settings.") }
            if now != "off" { Check(label: "Keep the screen on too", on: store.settings.awakeScreen == true) { store.save("awake", ["awakeScreen": $0]) } }
            if !a.amphetamine && now != "amphetamine" { Hint("Amphetamine is not installed. You do not need it: With macOS works without it. Get it from the App Store to use it here.") }
            Outcome(a.why, bad: true)
            if a.on { Hint("Awake now, \(a.by == "amphetamine" ? "with Amphetamine" : "with macOS itself").") }
            Outcome(store, "awake")
        }
    }
}

private struct McpPage: View {
    @Environment(Store.self) var store
    @State private var server = ""
    @State private var asking = "" // the server that is about to go
    @FocusState private var focus: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(store.state?.mcp ?? []) { s in HStack { Text(s.name); Hint(s.what); Spacer(); if asking != s.name { Button("Remove") { asking = s.name }.buttonStyle(.quiet).accessibilityLabel("Remove \(s.name)") } }
                if asking == s.name {
                    Hint("Its settings go with it, and any key in them. There is no way back.")
                    HStack(spacing: 10) {
                        Button("Yes, remove it") { asking = ""; Task { await store.change("mcp", done: "Removed.") { try await $0.call("POST", "/mcp", ["remove": s.name]) } } }.buttonStyle(.pixel(.bad, small: true))
                        Button("Keep it") { asking = "" }.buttonStyle(.pixel(.plain, small: true))
                    }
                }
            }
            Text("Add a server").font(store.theme.body())
            WriteBox(label: "Add a server", placeholder: #"{ "mcpServers": { "name": { "command": "npx", "args": ["..."] } } }"#, text: $server, lines: 4...12, skills: false, focused: $focus, send: add)
            Button("Add", action: add).buttonStyle(.go); Outcome(store, "mcp")
        }.field("MCP servers", hint: "Every agent you start here can use these, on top of the ones its own tool already has.")
    }
    private func add() { let text = server; Task { if await store.change("mcp", done: "Added. New agents can use it.", { try await $0.call("POST", "/mcp", ["add": text]) }) { server = "" } } }
}

private struct StaffPage: View {
    @Environment(Store.self) var store
    var body: some View {
        let s = store.settings
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Alerts", options: [Choice(id: "all", label: "Needs me or is done"), Choice(id: "asks", label: "Needs me"), Choice(id: "off", label: "Never")], value: s.alerts) { store.save("alerts", ["alerts": $0]) }
            Check(label: "Make alerts look like Mac notifications", on: s.macAlerts, disabled: s.alerts == "off") { store.save("alerts", ["macAlerts": $0]) }
            if s.alerts != "off" { AlertPreview() }
            Outcome(store, "alerts")
        }.field("Show an alert when an agent", hint: "A small card in the corner of the screen while Agent Office is not in front. You can answer right there, or click it to open the agent.")
        Minutes(id: "sleep", key: "sleepMinutes", least: 1, now: s.sleepMinutes).field("Grey out after", hint: "How long a finished agent sits at its desk before it falls asleep. 1 to 300 minutes.")
        Minutes(id: "break", key: "breakMinutes", least: 1, now: s.breakMinutes).field("Go to the break room after", hint: "How long a finished agent sleeps at its desk. 1 to 300 minutes. In the break room its program is closed, so a lower number frees memory on this Mac sooner. Your next message starts it again.")
        Minutes(id: "rest", key: "restMinutes", least: 0, now: s.restMinutes).field("Rest in the break room for", hint: "After that you find it in History. Up to 300 minutes, and 0 keeps it there.")
    }
}
private struct HelpersPage: View {
    @Environment(Store.self) var store
    var body: some View {
        let d = store.settings.delegate ?? Delegate(), offer = store.state?.delegation?.offer ?? []
        let local = (store.state?.providers ?? []).contains { $0.options.contains { $0.ready && $0.models.contains(where: \.local) } }
        VStack(alignment: .leading, spacing: 18) {
            Check(label: "Use cheaper helpers", hint: "Smaller models of the same company, in the agent's own tool.", on: d.cheaper) { help("cheaper", $0) }
            Check(label: "Use models on this Mac", hint: local ? "They cost nothing, and nothing leaves this Mac." : "No model found on this Mac. Install Ollama from ollama.com and download a model with it. It shows up here by itself.", on: d.local && local, disabled: !local) { help("local", $0) }
            Check(label: "Use my other providers too", hint: "They choose by themselves\(offer.isEmpty ? "" : " among: \(offer.map { "\($0.label) (\($0.models.count))" }.joined(separator: ", "))"). Whoever they pick sees the task and your code. Untick single models under Providers.", on: d.elsewhere) { help("elsewhere", $0) }
            Outcome(store, "help")
        }.field("Helpers", hint: "Helpers cost extra, so agents you start here are told to use one only when a task really needs it.")
    }
    private func help(_ key: String, _ on: Bool) { store.save("help", ["delegate": [key: on]]) }
}
private struct TextsPage: View {
    @Environment(Store.self) var store
    var body: some View {
        let s = store.settings
        VStack(alignment: .leading, spacing: 10) {
            Told(id: "told", label: "How to answer you", own: s.told, usual: store.state?.delegation?.told ?? "")
            Told(id: "handoff", label: "How to hand on work", own: s.handoff, usual: store.state?.delegation?.handoff ?? "")
            if let note = store.state?.delegation?.note, !note.isEmpty { Framed(label: "Added by itself") { Text(note).font(reading(15)).textSelection(.enabled) } }
        }.field("What new agents are told")
        VStack(alignment: .leading, spacing: 10) {
            Told(id: "reviewer", label: "First round, without a skill", own: s.reviewer, usual: store.state?.delegation?.reviewer ?? "", done: "Saved. New reviews use it.")
            Told(id: "reviewAgain", label: "Later rounds, after the fixes", own: s.reviewAgain, usual: store.state?.delegation?.reviewAgain ?? "", done: "Saved. The next round uses it.")
        }.field("What reviewers are asked", hint: "The changes, \u{201C}change nothing\u{201D} and how to end the reply are always added. To use a review skill for the first round, pick it under How when you start a review.")
    }
}
// Minutes are typed. They are saved when the user leaves the box or presses Return.
private struct Minutes: View {
    @Environment(Store.self) var store
    let id: String, key: String, least: Int, now: Int
    @State private var text = ""
    @FocusState private var focus: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) { TextField("", text: $text).textFieldStyle(.plain).font(reading(16)).padding(.horizontal, 10).frame(width: 90, height: 38).focused($focus).modifier(Boxed(focused: focus)).onSubmit(save).accessibilityLabel("Minutes"); Hint("minutes") }
            Outcome(store, id)
        }.onAppear { text = String(now) }.onChange(of: now) { _, n in if !focus { text = String(n) } }.onChange(of: focus) { _, on in if !on { save() } }
    }
    private func save() {
        guard let n = Int(text.trimmingCharacters(in: .whitespaces)), (least...300).contains(n) else { store.notes[id] = ("Type a whole number of minutes from \(least) to 300.", true); return }
        if n != now { store.save(id, [key: n]) } else if store.notes[id]?.bad == true { store.notes[id] = nil }
    }
}
private struct Told: View {
    @Environment(Store.self) var store
    let id: String, label: String; let own: String?; let usual: String; var done = "Saved. New agents are told this."
    @State private var text = ""
    @State private var open = false
    @FocusState private var focus: Bool
    var body: some View {
        Fold(own == nil ? label : "\(label), changed by you", open: $open) {
            WriteBox(label: label, text: $text, lines: 4...14, skills: false, focused: $focus, send: save)
            HStack(spacing: 14) { Button("Save", action: save).buttonStyle(.go).disabled(text == own ?? usual); if own != nil { Button("Use the original text") { text = usual; store.save(id, [id: NSNull()], done: "Back to the original text.") }.buttonStyle(.quiet) } }
            Outcome(store, id)
        }.onChange(of: own ?? usual, initial: true) { was, now in if text.isEmpty || text == was { text = now } } // what is being typed stays, whatever arrives from the engine
            .onDisappear { if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text != own ?? usual { save() } }
    }
    private func save() { store.save(id, [id: text], done: done) }
}

private struct LookPage: View {
    @Environment(Store.self) var store
    @State private var each = false
    var body: some View {
        let s = store.settings
        let comfort = Comfort.shared
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Text size", options: Comfort.sizes.map { Choice(id: $0.id, label: $0.label) }, value: comfort.size) { comfort.size = $0; store.prefs["textSize", ""] = $0 }
        }.field("Text size", hint: "Words across the app. The office drawing and the terminal stay as they are.")
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Chat width", options: Comfort.widths.map { Choice(id: $0.id, label: $0.label) }, value: comfort.width) { comfort.width = $0; store.prefs["chatWidth", ""] = $0 }
            Check(label: "Show tool steps opened", on: comfort.steps) { comfort.steps = $0; store.prefs["stepsOpen", false] = $0 }
        }.field("Chat")
        ThemeCards(columns: 2).field("Theme")
        Choices(label: "World", options: [Choice(id: "office", label: "Office"), Choice(id: "tower", label: "Tower")], value: store.world) { store.setWorld($0) }.field("World")
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Rooms", options: [Choice(id: "provider", label: "By provider"), Choice(id: "folder", label: "By project")], value: s.groupBy.isEmpty ? "provider" : s.groupBy) { store.save("group", ["groupBy": $0]) }
            Check(label: "Split project rooms by provider", hint: "Off, everyone on a project sits together and is told apart by their looks.", on: s.splitRooms ?? true, disabled: s.groupBy != "folder") { store.save("group", ["splitRooms": $0]) }
            Outcome(store, "group")
        }.field("Rooms", hint: "One room for each provider, or one for each project with everyone who works on it.")
        Drop(label: "Time of day", options: [("auto", "Follow this Mac's clock")] + PHASES.map { ($0.id, $0.label) }, value: store.time) { store.setTime($0) }.frame(maxWidth: 340).field("Time of day", hint: "The light in the office and the sky outside change through the day.")
        VStack(alignment: .leading, spacing: 8) {
            Choices(label: "Pet cat", options: [Choice(id: "ginger", label: "Ginger"), Choice(id: "calico", label: "Calico"), Choice(id: "grey", label: "Grey and white")], value: store.settings.cat.isEmpty ? "ginger" : store.settings.cat) { store.save("pet", ["cat": $0]) }
            Outcome(store, "pet")
        }.field("Pet cat", hint: "It lives in the developer room.")
        Outcome(store, "look")
    }
}

private let limitsIntro = "Get a warning, or stop, when this much of a plan is used. Leave a box empty for no limit. After a stop, Agent Office starts no agents and sends no messages on that plan. Agents already at work go on."
private let limitsTimingHint = "Plans are read every 5 minutes. ‘Today’ counts from midnight while Agent Office runs."

private struct LimitsPage: View {
    @Environment(Store.self) var store
    var body: some View {
        let plans = store.state?.plans ?? []
        Hint(plans.isEmpty ? "No plan limits to show. Tools share them once you are signed in." : limitsIntro)
        Hint(plans.isEmpty ? "" : limitsTimingHint)
        ForEach(plans) { p in
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) { MarkView(provider: p.provider, harness: p.id); Heading(p.label) }
                Hint(p.limits.isEmpty ? spentText(p) : (p.limits.map { "\($0.label) \(Int($0.used.rounded()))%" } + ["today \(Int(p.today.rounded()))%"]).joined(separator: ", "))
                PlanLimits(plan: p, hint: false)
            }
        }
    }
}

// The four numbers of one plan. A plan that only counts tokens has days, not cycles.
struct PlanLimits: View {
    @Environment(Store.self) var store
    let plan: Plan
    var hint = true
    var body: some View {
        let tokens = plan.limits.isEmpty
        VStack(alignment: .leading, spacing: 8) {
            Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 8) {
                GridRow { Color.clear.gridCellUnsizedAxes([.horizontal, .vertical]); Text("Warn at"); Text("Stop at") }
                row("Each day", "day", tokens)
                if !tokens { row("Each limit period", "cycle", false) }
            }.font(reading(15))
            Outcome(store, "usage \(plan.id)")
            if hint { Hint(limitsIntro); Hint(limitsTimingHint) }
        }
    }
    private func row(_ name: String, _ key: String, _ tokens: Bool) -> some View {
        GridRow {
            Text(name)
            LimitBox(plan: plan.id, key: key, tokens: tokens, label: "\(plan.label), \(name.lowercased()), warn at")
            LimitBox(plan: plan.id, key: key + "Stop", tokens: tokens, label: "\(plan.label), \(name.lowercased()), stop at")
        }
    }
}
// Saved when the user leaves the box, presses Return or closes what it is in.
private struct LimitBox: View {
    @Environment(Store.self) var store
    let plan: String, key: String, tokens: Bool, label: String
    @State private var text = ""
    @FocusState private var focus: Bool
    private var now: Int { store.settings.usage[plan]?[key] ?? 0 }
    var body: some View {
        HStack(spacing: 6) {
            TextField("", text: $text).textFieldStyle(.plain).font(reading(16)).padding(.horizontal, 8).frame(width: tokens ? 110 : 60, height: 32).focused($focus).modifier(Boxed(focused: focus)).onSubmit(save).accessibilityLabel("\(label), \(tokens ? "tokens" : "percent")")
            Text(tokens ? "tokens" : "%")
        }.onChange(of: now, initial: true) { _, n in if !focus { text = n == 0 ? "" : String(n) } }.onChange(of: focus) { _, on in if !on { save() } }.onDisappear(perform: save)
    }
    private func save() {
        let typed = text.trimmingCharacters(in: .whitespaces)
        guard let n = typed.isEmpty ? 0 : Int(typed), n >= 0, tokens || n <= 100 else { store.notes["usage \(plan)"] = (tokens ? "Type a whole number of tokens, or leave it empty." : "Type a number from 1 to 100, or leave it empty.", true); return }
        if n != now { store.save("usage \(plan)", ["usage": [plan: [key: n]]]) }
    }
}

struct SetupSheet: View {
    @Environment(Store.self) var store
    @State private var choice: Route?
    @State private var touched = false
    @State private var note = (text: "", bad: false)
    var body: some View {
        let all = store.state?.providers ?? [], ready = all.filter(\.isReady), rest = (store.state?.harnesses ?? []).filter { h in h.installed && !ready.contains { $0.options.contains { $0.ready && $0.harness == h.id } } }
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Heading("Welcome to Agent Office", 17)
                Text("This is what I found on this Mac. Pick what to use when you do not say otherwise. You can change it any time in Settings.").font(reading(17)).fixedSize(horizontal: false, vertical: true)
                ForEach(ready) { p in HStack(spacing: 14) { SpriteView(who: Who(provider: p.id), height: 66); VStack(alignment: .leading, spacing: 2) { Text(p.label); Hint("Ready in " + p.options.filter(\.ready).map(\.label).joined(separator: ", ")) } } }
                ForEach(rest) { h in VStack(alignment: .leading, spacing: 2) { Text(h.label); Hint(h.why.isEmpty ? "Installed, but it has no model it can use yet." : h.why) } }
                if ready.isEmpty && rest.isEmpty { VStack(alignment: .leading, spacing: 2) { Text("Nothing yet"); Hint("Install a tool such as Claude Code, Codex, Copilot CLI or opencode and sign in. It shows up here by itself.") } }
                UsualModel(now: choice) { choice = $0; touched = true }
                Outcome(note.text, bad: note.bad)
                HStack(spacing: 14) { Button("Done") { finish(true) }.buttonStyle(.go); Button("Skip for now") { finish(false) }.buttonStyle(.quiet) }
            }.padding(26)
        }.frame(width: 640, height: 680)
            .onChange(of: ready, initial: true) { _, now in
                guard !touched else { return }
                choice = store.usual
                // With one way to go it is filled in, but still shown before anything is saved.
                let ways = now.flatMap { p in p.options.filter(\.ready).map { Route(provider: p.id, harness: $0.harness, account: $0.account) } }
                if choice == nil && ways.count == 1 { choice = ways[0] }
            }
    }
    private func finish(_ save: Bool) {
        note = ("Saving", false)
        Task { do { if save { try await store.saveUsual(choice) }; try await store.api?.call("POST", "/settings", ["setupDone": true]); store.sheet = nil } catch { note = (error.localizedDescription, true) } }
    }
}
