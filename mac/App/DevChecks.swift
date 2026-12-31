// The checks of a folder: its own tests, and what the build servers say about its branch.
import AppKit
import SwiftUI

// How long something took or has been going, in words.
func span(_ ms: Double) -> String {
    let s = Int(max(0, ms) / 1000)
    if s < 60 { return "\(s) s" }
    if s < 3600 { return "\(s / 60) min \(s % 60) s" }
    if s < 86400 { return "\(s / 3600) h \(s / 60 % 60) min" }
    return plural(s / 86400, "day")
}

// A log that can be read and copied, shown at its end, with the way to hand the end of it to an agent when `say` is not empty.
struct LogBox: View {
    @Environment(Store.self) var store
    let text: String; var title = "", say = "", folder = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            LogText(text: text, ink: store.theme.ink, back: store.theme.bg).containerRelativeFrame(.vertical) { high, _ in max(300, high * 0.6) }.overlay(Rectangle().stroke(Color(store.theme.muted), lineWidth: 2))
            if !say.isEmpty { Button("Send to an agent") { store.sheet = .hand(Hand(title: title, text: text.split(separator: "\n", omittingEmptySubsequences: false).suffix(200).joined(separator: "\n"), say: say, folder: folder)) }.buttonStyle(.pixel) }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
private struct LogText: NSViewRepresentable {
    let text: String, ink: NSColor, back: NSColor
    var size = 12 * Comfort.shared.text
    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSTextView.scrollableTextView(), view = scroll.documentView as! NSTextView
        view.isEditable = false; view.linkTextAttributes = linkLook; view.textContainerInset = NSSize(width: 8, height: 8); view.setAccessibilityLabel("Log")
        return scroll
    }
    func updateNSView(_ scroll: NSScrollView, context: Context) {
        let view = scroll.documentView as! NSTextView
        view.textColor = ink; view.backgroundColor = back
        if view.font?.pointSize != size { view.font = .monospacedSystemFont(ofSize: size, weight: .regular) }
        guard view.string != text else { return }
        // Follows the end, unless the reader has gone back up.
        let atEnd = view.string.isEmpty || scroll.contentView.bounds.maxY >= view.frame.height - 30
        view.string = text; view.textColor = ink; linkify(view.textStorage!)
        if atEnd { DispatchQueue.main.async { view.layoutManager.map { $0.ensureLayout(for: view.textContainer!) }; view.scrollToEndOfDocument(nil) } }
    }
}

private struct Tests: Decodable, Equatable {
    struct Found: Decodable, Equatable { @L var command: String; @L var from: String }
    struct Run: Decodable, Equatable { @L var status: String; @L var command: String; var code: Int?; @L var startedAt: Double; @L var endedAt: Double; @L var output: String }
    struct Fill: Decodable, Equatable { @L var id: String; @L var status: String; @L var command: String }
    @L var project: String; @L var command: String; var found: Found?; var run: Run?; var fill: Fill?
}
private struct Build: Decodable, Equatable, Identifiable {
    @L var id: String; @L var kind: String; @L var name: String; @L var title: String; @L var state: String; @L var commit: String; @L var url: String; @L var at: Double; @L var took: Double
}
private struct Builds: Decodable, Equatable {
    struct Server: Decodable, Equatable { @L var url: String; @L var why: String; var items: [Build]? }
    @L var branch: String; var actions: Server; var jenkins: Server
    var running: Bool { ((actions.items ?? []) + (jenkins.items ?? [])).contains { $0.state == "running" } }
}

struct ChecksTab: View {
    let place: Place
    // What was typed and read belongs to one place.
    var body: some View { Checks(place: place).id("\(place.folder) \(place.agent ?? "")") }
}

private struct Checks: View {
    @Environment(Store.self) var store
    let place: Place
    private static var saved: Set<String> = [] // suggestions that were already taken
    private struct Made: Decodable { let id: String }
    @State private var tests: Tests?
    @State private var testsError = ""
    @State private var typed: String?
    @State private var helping: Bool? // nil: open while there is no command
    @State private var note = ""
    @State private var busy = false
    @State private var builds: Builds?
    @State private var buildsError = ""
    @State private var looking = 0
    @State private var logs: [String: (text: String, bad: Bool)] = [:]
    @State private var address: String?
    @State private var addressOpen = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                testing
                building
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
        .task {
            while !Task.isCancelled {
                await readTests()
                try? await Task.sleep(for: .seconds(tests?.run?.status == "running" ? 1 : tests?.fill?.status == "waiting" ? 2 : 4))
            }
        }
        .onReturn { if builds?.running != true { looking += 1 } }
        .task(id: looking) {
            await readBuilds()
            while builds?.running == true, (try? await Task.sleep(for: .seconds(20))) != nil { await readBuilds() }
        }
    }

    private func query(_ more: [String: String] = [:]) -> String { API.query(place.json.merging(more) { a, _ in a }) }
    private func readTests() async {
        guard let api = store.api else { return }
        do {
            let now = try await api.get(Tests.self, "/dev/tests" + query())
            // A found command takes the field once, also over what was typed: it was asked for.
            if tests?.fill?.status == "waiting", now.fill?.status == "done" { typed = nil }
            tests = now; testsError = ""
        } catch { if !Task.isCancelled { testsError = error.localizedDescription } }
    }
    private func readBuilds() async {
        guard let api = store.api else { return }
        do { builds = try await api.get(Builds.self, "/dev/ci" + query()); buildsError = "" } catch { if !Task.isCancelled { buildsError = error.localizedDescription } }
    }

    // ---- tests
    private var offered: String { guard let f = tests?.fill, f.status == "done", f.command != tests?.command, !Self.saved.contains(f.id) else { return "" }; return f.command }
    private var suggested: String { !offered.isEmpty ? offered : tests?.command.isEmpty == false ? tests!.command : tests?.found?.command ?? "" }
    private var command: String { typed ?? suggested }
    private var line: String { command.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var unsaved: Bool { tests != nil && line != tests?.command }

    private func save() async -> Bool {
        guard let project = tests?.project, !project.isEmpty else { return false }
        let ok = await store.change("tests") { try await $0.call("POST", "/settings", ["projects": [project: ["test": line]]]) }
        if ok { if let id = tests?.fill?.id { Self.saved.insert(id) }; await readTests(); typed = nil }
        return ok
    }
    private func act(_ what: String) {
        note = ""; busy = true
        Task {
            if what == "test" && unsaved, await !save() { busy = false; return }
            do { try await store.api?.call("POST", "/dev/\(what)", place.json); await readTests() } catch { note = error.localizedDescription }
            busy = false
        }
    }
    private func fill(_ route: Route) {
        note = ""; busy = true
        Task {
            do { try await store.api?.call("POST", "/dev/fill", (place.json as [String: Any]).merging(["route": route.json]) { a, _ in a }); await readTests() } catch { note = error.localizedDescription }
            busy = false
        }
    }

    @ViewBuilder private var testing: some View {
        let run = tests?.run, running = run?.status == "running", waiting = tests?.fill?.status == "waiting", route = store.settings.errand ?? store.state?.cheapest
        VStack(alignment: .leading, spacing: 12) {
            Heading("Tests")
            if tests == nil && testsError.isEmpty { Hint("Looking") }
            Outcome(testsError, bad: true)
            if tests != nil {
                LineField(label: "Command that runs the tests", placeholder: "make test", text: Binding(get: { command }, set: { if $0 != command { typed = $0 } }), submit: { Task { _ = await save() } }).frame(maxWidth: 560)
                Fold("Ask an agent for the command", open: Binding(get: { helping ?? suggested.isEmpty }, set: { helping = $0 })) {
                    HelperPicker(name: "Who is asked", folder: place.folder, value: route.map { .new($0) }, free: true) { if case .new(let r) = $0 { store.save("errand", ["errand": r.json]) } }.frame(maxWidth: 360)
                    Button("Ask") { if let route { fill(route) } }.buttonStyle(.pixel).disabled(route == nil || waiting || busy).fixedSize().help("This starts an agent that only reads.")
                    Outcome(store, "errand")
                }
                about
                HStack(spacing: 10) {
                    Button("Run tests") { act("test") }.buttonStyle(.go).disabled(busy || running || line.isEmpty || (typed == nil && !offered.isEmpty))
                    if unsaved { Button("Save") { Task { _ = await save() } }.buttonStyle(.pixel) }
                    if running { Button("Stop") { act("stoptest") }.buttonStyle(.pixel(.bad)).disabled(busy) }
                }
                Outcome(store, "tests")
                Outcome(note, bad: true)
                if let run {
                    TimelineView(.periodic(from: .now, by: 1)) { c in status(run, now: c.date) }
                    if run.command != line { Text(linked("Ran: \(run.command)")).font(monoFont(13)).textSelection(.enabled) }
                    LogBox(text: run.output, title: "Send the failed tests", say: run.status == "failed" ? "These tests fail. Find out why and fix it." : "", folder: place.folder)
                }
            }
        }
    }
    // Where the command in the field comes from, and how asking for one is going.
    @ViewBuilder private var about: some View {
        let f = tests?.fill, a = store.agent(f?.id), name = a?.title ?? "The agent"
        if f?.status == "waiting" {
            HStack(spacing: 12) {
                Hint(a?.asks == true ? "\(name) asks for something." : "\(name) is looking for it.")
                if let a { Button("Open \(name)") { store.openChat(a.id) }.buttonStyle(.pixel(.plain, small: true)) }
            }
        }
        if f?.status == "missing" { Hint("\(name) did not come back with a command. You can type it in.") }
        if typed == nil && !offered.isEmpty { Hint("\(name) found this command. It is not used before you save it.") }
        else if typed == nil, tests?.command.isEmpty == true, let found = tests?.found { Hint("Found in \(found.from). Running it saves it too.") }
    }
    private func status(_ run: Tests.Run, now: Date) -> some View {
        let took = span((run.endedAt > 0 ? run.endedAt : now.timeIntervalSince1970 * 1000) - run.startedAt)
        let words = switch run.status { case "running": "Running for \(took)"; case "passed": "Passed in \(took)"; case "stopped": "Stopped after \(took)"; default: "Failed after \(took)" + (run.code.map { " (exit code \($0))" } ?? "") }
        return Text(words).font(reading(16, .semibold)).foregroundStyle(Color(run.status == "passed" ? store.theme.good : run.status == "failed" ? store.theme.bad : store.theme.ink))
    }

    // ---- builds
    @ViewBuilder private var building: some View {
        VStack(alignment: .leading, spacing: 26) {
            HStack(alignment: .firstTextBaseline, spacing: 18) {
                Heading(builds.map { $0.branch.isEmpty ? "Builds" : "Builds of \($0.branch)" } ?? "Builds")
                Spacer(minLength: 0)
                LookAgain { let was = builds?.running; logs = [:]; await readBuilds(); if builds?.running == true && was != true { looking += 1 } }
            }
            if builds == nil && buildsError.isEmpty { Hint("Looking") }
            Outcome(buildsError, bad: true)
            if let b = builds {
                server("GitHub Actions", b.actions, b.branch)
                server("Jenkins", b.jenkins, b.branch)
            }
        }
    }
    private func server(_ title: String, _ s: Builds.Server, _ branch: String) -> some View {
        let items = s.items ?? [], jenkins = title == "Jenkins"
        return VStack(alignment: .leading, spacing: 8) {
            Heading(title, 13)
            Hint(s.why)
            if s.why.isEmpty && items.isEmpty && (!jenkins || !s.url.isEmpty) { Hint("No builds of \(branch) yet.") }
            ForEach(items) { row($0) }
            if jenkins && tests != nil {
                Fold(s.url.isEmpty ? "Add a Jenkins job" : "Change the Jenkins job", open: $addressOpen) { addressField(s.url) }
            }
        }
    }
    private func addressField(_ saved: String) -> some View {
        let value = address ?? saved
        func keep() {
            guard let project = tests?.project else { return }
            Task {
                if await store.change("jenkins", { try await $0.call("POST", "/settings", ["projects": [project: ["jenkins": value.trimmingCharacters(in: .whitespaces)]]]) }) { address = nil; addressOpen = false; looking += 1 }
            }
        }
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                LineField(label: "Address of the Jenkins job", placeholder: "https://jenkins.example.com/job/shop", text: Binding(get: { value }, set: { address = $0 }), submit: keep)
                Button("Save") { keep() }.buttonStyle(.pixel)
            }.field("Address of the Jenkins job", hint: "A multibranch job works too, its branch is found by itself. The sign-in comes from your own .netrc file, this app never sees it.")
            Outcome(store, "jenkins")
        }.frame(maxWidth: 640)
    }
    private func row(_ b: Build) -> some View {
        let t = store.theme!, key = "\(b.kind) \(b.id)", log = logs[key]
        let (word, symbol, colour) = switch b.state { case "passed": ("Passed", "checkmark", t.good); case "failed": ("Failed", "xmark", t.bad); case "running": ("Running", "arrow.triangle.2.circlepath", t.accent); case "stopped": ("Stopped", "stop", t.muted); default: ("Skipped", "forward", t.muted) }
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                Label(word, systemImage: symbol).font(reading(14, .semibold)).foregroundStyle(Color(colour)).frame(width: 90, alignment: .leading)
                VStack(alignment: .leading, spacing: 3) {
                    Text(linked([b.name, b.title].filter { !$0.isEmpty }.joined(separator: ": "))).font(reading(15, .semibold)).fixedSize(horizontal: false, vertical: true)
                    Text([b.commit, b.at > 0 ? when(b.at) : "", b.took > 0 ? "took \(span(b.took))" : ""].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(14)).foregroundStyle(Color(t.muted))
                }.textSelection(.enabled)
                Spacer(minLength: 0)
                if b.state == "failed" { Button(log == nil ? "Show the log" : "Hide the log") { show(b, key) }.buttonStyle(.quiet).fixedSize() }
                if b.url.hasPrefix("http"), let url = URL(string: b.url) { Link("Open", destination: url).underline().foregroundStyle(Color(t.ink)).accessibilityLabel("Open \(b.name) in the browser") }
            }
            if let log {
                if log.bad { Outcome(log.text, bad: true) } else if log.text.isEmpty { Hint("Reading the log") } else { LogBox(text: log.text, title: "Send the failed build", say: "This build failed. Find out why and fix it.", folder: place.folder) }
            }
        }.padding(12).background(Color(t.bg))
    }
    private func show(_ b: Build, _ key: String) {
        if logs[key] != nil { logs[key] = nil; return }
        logs[key] = ("", false)
        struct Text_: Decodable { @L var text: String }
        Task {
            do { let got = try await store.api?.get(Text_.self, "/dev/log" + query(["kind": b.kind, "id": b.id])); if logs[key] != nil { logs[key] = (got?.text ?? "", false) } } catch { logs[key] = (error.localizedDescription, true) }
        }
    }
}
