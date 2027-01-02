// Reviewing pull requests: the list, one of them with its checks and changes, and the review that is sent in one go.
// Lines, comments and questions are in DevPullLines.swift.
import SwiftUI

struct PRCheck: Decodable, Equatable { @L var name: String; @L var state: String; @L var url: String; @L var kind: String; @L var id: String; @L var job: String }
struct PRSaid: Decodable, Equatable { @L var id: Int; @L var who: String; @L var text: String; @L var at: Double; @L var verdict: String }
struct PRThread: Decodable, Equatable { @L var path: String; @L var line: Int; @L var start: Int; @L var side: String; @L var resolved: Bool; @L var outdated: Bool; @L var comments: [PRSaid] }
struct PR: Decodable, Equatable {
    @L var number: Int; @L var title: String; @L var author: String; @L var branch: String; @L var base: String; @L var draft: Bool; @L var url: String; @L var updatedAt: Double
    @L var decision: String; @L var added: Int; @L var removed: Int; @L var files: Int; @L var checks: [PRCheck]; @L var mine: Bool; @L var asked: Bool
    // Only for the one that is open.
    @L var body: String; @L var head: String; @L var diff: String; @L var note: String; @L var changed: [Changed]; @L var threads: [PRThread]; @L var talk: [PRSaid]
}
private struct PRList: Decodable { @L var items: [PR] }

// What was read for one folder, and which pull request is open there.
@MainActor @Observable final class PullDesk {
    private static var all: [String: PullDesk] = [:]
    static func of(_ folder: String) -> PullDesk { let d = all[folder] ?? PullDesk(); all[folder] = d; return d }
    var items: [PR]?
    var open: Int?
    var read: [Int: PR] = [:]
    var lines: [Int: [String: [DiffLine]]] = [:]
    var error = ""
    var looking = false

    func load(_ api: API?, _ place: Place) async {
        guard let api else { return }
        looking = true
        let n = open
        do {
            if let n {
                let now = try await api.get(PR.self, "/dev/pr" + API.query(place.json.merging(["n": "\(n)"]) { a, _ in a }))
                if now.diff != read[n]?.diff || lines[n] == nil { let text = now.diff; lines[n] = await Task.detached { diffs(text) }.value }
                read[n] = now
            } else { items = try await api.get(PRList.self, "/dev/prs" + API.query(place.json)).items }
            error = ""
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
        looking = false
    }
}

private let DECISION = ["approved": "Approved", "changes": "Changes asked for", "waiting": "Waiting for review"]
private let STATES = [("failed", "Failed"), ("passed", "Passed"), ("running", "Running"), ("stopped", "Stopped"), ("skipped", "Skipped")]
struct WebLink: View {
    @Environment(Store.self) var store
    let label: String, url: String
    var body: some View { if url.hasPrefix("https://"), let u = URL(string: url) { Link(destination: u) { Text(label).font(reading(15)).underline().frame(minHeight: 36).contentShape(Rectangle()) }.foregroundStyle(Color(store.theme.ink)) } }
}

struct PullsTab: View {
    @Environment(Store.self) var store
    let place: Place
    private struct Which: Equatable { var folder: String; var agent: String?; var open: Int? }
    var body: some View {
        let desk = PullDesk.of(place.folder)
        Group {
            if let n = desk.open { PullView(place: place, desk: desk, n: n).id("\(place.folder)#\(n)") } else { list(desk) }
        }.task(id: Which(folder: place.folder, agent: place.agent, open: desk.open)) { if !place.folder.isEmpty { await desk.load(store.api, place) } }
        .onReturn { if desk.open == nil, !desk.looking, !place.folder.isEmpty { await desk.load(store.api, place) } } // an open one stays as it is while it is read
    }
    private func list(_ desk: PullDesk) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 10) {
                Waiting(desk: desk).padding(.bottom, 16)
                HStack(alignment: .firstTextBaseline) {
                    Heading("Open pull requests here"); Spacer()
                    LookAgain { await desk.load(store.api, place) }
                }
                if place.folder.isEmpty { Hint(noFolder) }
                else if !desk.error.isEmpty { Outcome(desk.error, bad: true) }
                else if desk.items == nil && desk.looking { Hint("Looking") }
                else if desk.items?.isEmpty == true { Hint("No pull request is open here.") }
                ForEach(desk.items ?? [], id: \.number) { p in row(p, desk) }
            }.padding(20)
        }
    }
    private func row(_ p: PR, _ desk: PullDesk) -> some View {
        let t = store.theme!
        let checks = STATES.compactMap { s in let n = p.checks.filter { $0.state == s.0 }.count; return n > 0 ? "\(n) \(s.0)" : nil }.joined(separator: ", ")
        return Button { desk.error = ""; desk.open = p.number } label: {
            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text("#\(p.number) \(p.title)").font(reading(16, .semibold)).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    if p.asked { Text("Asks for your review").font(reading(13, .semibold)).padding(.horizontal, 8).padding(.vertical, 2).foregroundStyle(Color(t.alertInk)).background(Color(t.alert)).fixedSize() }
                }
                Text([p.mine ? "Yours" : p.author, "\(p.branch) into \(p.base)", when(p.updatedAt), p.draft ? "Draft" : "", DECISION[p.decision] ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(14)).foregroundStyle(Color(t.muted))
                HStack(spacing: 10) {
                    Text("+\(p.added)").foregroundStyle(Color(t.good)); Text("-\(p.removed)").foregroundStyle(Color(t.bad))
                    Text(checks.isEmpty ? "No checks" : "Checks: \(checks)").foregroundStyle(Color(p.checks.contains { $0.state == "failed" } ? t.bad : t.muted))
                }.font(reading(14))
            }.multilineTextAlignment(.leading).padding(12).frame(maxWidth: .infinity, alignment: .leading).background(Color(t.bg)).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

// What waits for the user's own review, in every repository. One of this folder opens here, any other on GitHub.
private struct Waiting: View {
    private struct Row: Decodable, Equatable { @L var number: Int; @L var title: String; @L var author: String; @L var repo: String; @L var url: String; @L var draft: Bool; @L var updatedAt: Double }
    private struct Rows: Decodable { @L var items: [Row]; @L var count: Int }
    @Environment(Store.self) var store
    @Environment(\.openURL) private var openURL
    let desk: PullDesk
    @State private var rows: Rows?
    @State private var error = ""
    var body: some View {
        let t = store.theme!
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) { Heading("Waiting for your review"); Spacer(); LookAgain { await load() } }
            if !error.isEmpty { Outcome(error, bad: true) } else if rows == nil { Hint("Looking") } else if rows?.items.isEmpty == true { Hint("Nobody waits for your own review. Reviews asked of a team of yours are not counted.") }
            ForEach(rows?.items ?? [], id: \.url) { p in
                Button { if desk.items?.contains(where: { $0.url == p.url }) == true { desk.error = ""; desk.open = p.number } else if p.url.hasPrefix("https://"), let u = URL(string: p.url) { openURL(u) } } label: {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("#\(p.number) \(p.title)").font(reading(16, .semibold)).fixedSize(horizontal: false, vertical: true)
                        Text([p.repo, p.author, when(p.updatedAt), p.draft ? "Draft" : ""].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(14)).foregroundStyle(Color(t.muted))
                    }.multilineTextAlignment(.leading).padding(12).frame(maxWidth: .infinity, alignment: .leading).background(Color(t.bg)).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
            if let r = rows, r.count > r.items.count { Hint("And \(r.count - r.items.count) more on GitHub.") }
        }.task { await load() }
    }
    private func load() async {
        guard let api = store.api else { return }
        do { rows = try await api.get(Rows.self, "/dev/reviews"); error = "" } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
}

private struct PullView: View {
    @Environment(Store.self) var store
    let place: Place, desk: PullDesk, n: Int
    @State private var logs: [String: (text: String, bad: Bool)] = [:]
    @State private var shown: Set<String> = []
    @State private var opened: [String: Bool] = [:]
    @State private var whole: Set<String> = []
    @State private var sides = false
    @State private var rows = RowFrames()
    private static let many = 500 // lines of one file shown before the user asks for the rest

    var body: some View {
        let notes = PullNotes.of(place.folder, n, store.prefs), p = desk.read[n]
        VStack(spacing: 0) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 14) {
                        Button("Back to the list") { desk.error = ""; desk.open = nil }.buttonStyle(.pixel).fixedSize()
                        Spacer()
                        if let p { WebLink(label: "Open on GitHub", url: p.url) }
                        LookAgain { await desk.load(store.api, place) }
                    }
                    if !desk.error.isEmpty { Outcome(desk.error, bad: true).padding(.top, 10) } else if p == nil && desk.looking { Hint("Looking").padding(.top, 10) }
                    if let p { about(p, notes); changes(p, notes) }
                }.padding(20)
            }
            if let p { SendBar(place: place, desk: desk, pr: p, notes: notes) }
        }
        .onAppear { sides = store.prefs["pullsSides", false] }
        .task(id: notes.kept.asks.contains { $0.answer.isEmpty }) {
            while notes.kept.asks.contains(where: { $0.answer.isEmpty }), !Task.isCancelled { await notes.hear(store.api, place); try? await Task.sleep(for: .seconds(2)) }
        }
    }

    private func about(_ p: PR, _ notes: PullNotes) -> some View {
        VStack(alignment: .leading, spacing: 22) {
            VStack(alignment: .leading, spacing: 6) {
                Heading("#\(p.number) \(p.title)", 16).textSelection(.enabled)
                Hint([p.mine ? "Yours" : "By \(p.author)", "\(p.branch) into \(p.base)", when(p.updatedAt), p.draft ? "Draft" : "", DECISION[p.decision] ?? "", p.asked ? "Asks for your review" : ""].filter { !$0.isEmpty }.joined(separator: ", "))
            }
            if !p.body.isEmpty { Prose(p.body, size: 15, place: store.dev) }
            if !p.talk.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Heading("Talk")
                    ForEach(Array(p.talk.enumerated()), id: \.offset) { _, c in SaidView(said: c) }
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                Heading("Checks")
                if p.checks.isEmpty { Hint("This pull request has no checks.") }
                ForEach(Array(p.checks.enumerated()), id: \.offset) { _, c in check(c, p) }
            }
            VStack(alignment: .leading, spacing: 10) {
                Heading("Ask about the whole pull request")
                ForEach(notes.kept.asks.filter { $0.path.isEmpty }) { AskCard(ask: $0, notes: notes) }
                AskBox(place: place, n: n, notes: notes, spot: nil)
            }
        }.padding(.top, 14).padding(.bottom, 22).frame(maxWidth: .infinity, alignment: .leading)
    }
    private func check(_ c: PRCheck, _ p: PR) -> some View {
        let t = store.theme!, key = "\(c.id) \(c.job) \(c.name)", word = STATES.first { $0.0 == c.state }?.1 ?? c.state
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Text(word).font(reading(14, .semibold)).foregroundStyle(Color(c.state == "failed" ? t.bad : c.state == "passed" ? t.good : t.muted)).frame(width: 70, alignment: .leading)
                Text(c.name).font(reading(15)).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
                if c.state == "failed" && c.kind == "actions" { Button(shown.contains(key) ? "Hide the log" : "Show the log") { toggle(c, key) }.buttonStyle(.pixel(.plain, small: true)) }
                WebLink(label: "Open", url: c.url).accessibilityLabel("Open \(c.name)")
            }
            if shown.contains(key) {
                if let log = logs[key], !log.bad {
                    ScrollView { Text(linked(log.text)).font(monoFont(12)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding(8) }.frame(height: 240).background(Color(t.panel))
                    Button("Send to an agent") { store.sheet = .hand(Hand(title: "Send the failed log", text: log.text, say: "The check \(c.name) failed on pull request #\(n), branch \(p.branch). Find out why.", folder: place.folder)) }.buttonStyle(.pixel)
                } else if let log = logs[key] { Outcome(log.text, bad: true) } else { Hint("Reading the log") }
            }
        }.padding(10).background(Color(t.bg))
    }
    private func toggle(_ c: PRCheck, _ key: String) {
        if shown.remove(key) != nil { return }
        shown.insert(key)
        if logs[key]?.bad == false { return }
        logs[key] = nil
        struct Log: Decodable { let text: String }
        Task { do { if let got = try await store.api?.get(Log.self, "/dev/log" + API.query(place.json.merging(["kind": "actions", "id": c.id, "step": c.job]) { a, _ in a })) { logs[key] = (got.text, false) } } catch { logs[key] = (error.localizedDescription, true) } }
    }

    // ---- changes. Every line is its own child of the lazy stack, so that long files stay smooth.
    @ViewBuilder private func changes(_ p: PR, _ notes: PullNotes) -> some View {
        let t = store.theme!, all = desk.lines[n] ?? [:]
        HStack(spacing: 14) {
            Heading("Changes, \(plural(p.changed.count, "file"))")
            Spacer()
            Choices(label: "How the changes are shown", options: [Choice(id: "one", label: "One column"), Choice(id: "two", label: "Side by side")], value: sides ? "two" : "one") { sides = $0 == "two"; store.prefs["pullsSides", false] = sides }.fixedSize()
        }.padding(.bottom, 6)
        Hint(p.note.isEmpty ? (sides ? "To comment on lines or ask about them, switch to One column." : "Click a line number to comment or ask. Shift-click or drag over the numbers for more lines.") : p.note).padding(.bottom, 8)
        let paths = Set(p.changed.map(\.path))
        Notes(place: place, desk: desk, n: n, notes: notes, threads: p.threads.filter { !paths.contains($0.path) }, drafts: notes.kept.drafts.filter { !paths.contains($0.path) }, asks: notes.kept.asks.filter { !$0.path.isEmpty && !paths.contains($0.path) }, label: true)
        ForEach(p.changed) { f in
            let open = opened[f.path] ?? (p.changed.count <= 6), lines = all[f.path] ?? []
            let count = whole.contains(f.path) ? lines.count : min(lines.count, Self.many)
            fileHead(f, open, t)
            if open {
                // What has no line here comes first: its line is gone, is past the part shown, or the view is side by side.
                let here: Set<String> = sides ? [] : Set(lines.prefix(count).flatMap { ["old \($0.old)", "new \($0.now)"] }.filter { !$0.hasSuffix(" 0") })
                Notes(place: place, desk: desk, n: n, notes: notes, threads: p.threads.filter { $0.path == f.path && !here.contains("\($0.side) \($0.line)") },
                      drafts: notes.kept.drafts.filter { $0.path == f.path && !here.contains("\($0.side) \($0.line)") }, asks: notes.kept.asks.filter { $0.path == f.path && !here.contains("\($0.side) \($0.line)") }, label: true)
                if lines.isEmpty { Hint(f.note == "binary" ? "This is not a text file, so it is not shown here." : f.status == "renamed" ? "Nothing in it changed." : "There are no lines to show.").padding(12) }
                else if sides { SidesView(lines: Array(lines.prefix(count)), path: f.path).background(Color(t.bg)) }
                else {
                    ForEach(0..<count, id: \.self) { i in
                        LineRow(place: place, desk: desk, pr: p, notes: notes, path: f.path, lines: lines, at: i, frames: rows)
                    }
                }
                if count < lines.count { Button("Show all \(lines.count) lines") { whole.insert(f.path) }.buttonStyle(.pixel(.plain, small: true)).padding(8) }
                Color.clear.frame(height: 10)
            }
        }
    }
    private func fileHead(_ f: Changed, _ open: Bool, _ t: Theme) -> some View {
        Button { opened[f.path] = !open } label: {
            HStack(spacing: 10) {
                Image(systemName: "arrowtriangle.right.fill").font(.system(size: 9)).rotationEffect(.degrees(open ? 90 : 0))
                Text(f.path).font(monoFont(13, .semibold)).lineLimit(1).truncationMode(.head).frame(maxWidth: .infinity, alignment: .leading)
                if let state = ["added": "New", "deleted": "Deleted", "renamed": "Renamed"][f.status] { Text(state).foregroundStyle(Color(t.muted)) }
                Text("+\(f.added)").foregroundStyle(Color(t.good)); Text("-\(f.removed)").foregroundStyle(Color(t.bad))
            }.font(reading(13)).padding(.horizontal, 12).frame(minHeight: 40).background(Color(t.bg)).contentShape(Rectangle())
        }.buttonStyle(.plain).help(f.path).accessibilityValue(open ? "Open" : "Closed").accessibilityAddTraits(.isHeader).padding(.top, 6)
    }
}

// Stays in view: nothing goes to GitHub before the button here.
private struct SendBar: View {
    @Environment(Store.self) var store
    let place: Place, desk: PullDesk, pr: PR
    let notes: PullNotes
    @FocusState private var focus: Bool
    @State private var open = false // the changes need the room until the user is done with them
    var body: some View {
        let t = store.theme!, count = notes.kept.drafts.count, why = pr.mine ? "GitHub does not let you do this on your own pull request." : ""
        let stale = count > 0 && !notes.kept.head.isEmpty && notes.kept.head != pr.head
        VStack(alignment: .leading, spacing: 8) {
          if !open {
            HStack(spacing: 14) {
                Text(count == 0 ? "No unsent comments" : "\(plural(count, "comment")) not sent yet").font(reading(15)).fixedSize()
                if !notes.say.isEmpty { Outcome(notes.say, bad: notes.bad) }
                Spacer(minLength: 0)
                Button("Finish your review") { open = true; focus = true }.buttonStyle(.pixel(count > 0 ? .go : .plain)).fixedSize()
            }
          } else {
            WriteBox(label: "Summary of your review", placeholder: "Summary of your review", text: notes.typing("summary"), lines: 1...3, skills: false, focused: $focus, send: send).fixedSize(horizontal: false, vertical: true)
            let verdicts = Choices(label: "Verdict", options: [Choice(id: "comment", label: "Comment"), Choice(id: "approve", label: "Approve", off: why), Choice(id: "changes", label: "Ask for changes", off: why)], value: pr.mine ? "comment" : notes.verdict) { notes.verdict = $0 }.fixedSize()
            let go = HStack(spacing: 14) { Text("\(plural(count, "comment")) not sent").font(reading(15)).fixedSize(); Button("Not now") { open = false }.buttonStyle(.quiet).fixedSize(); Button("Send review", action: send).buttonStyle(.go).disabled(notes.sending).fixedSize() }
            ViewThatFits(in: .horizontal) { HStack(spacing: 14) { verdicts; Spacer(minLength: 0); go }; VStack(alignment: .leading, spacing: 8) { verdicts; go } }
            Hint("Nothing is sent to GitHub before you press Send review." + (pr.mine ? " This is your own pull request, so GitHub only lets you comment." : ""))
            if stale { Outcome("The pull request has changed since you wrote your comments. Check that they are still on the right lines.", bad: true) }
            Outcome(notes.say, bad: notes.bad)
          }
        }.padding(EdgeInsets(top: 10, leading: 20, bottom: 12, trailing: 20)).background(Color(t.panel)).overlay(alignment: .top) { Color(t.panel2).frame(height: 2) }
    }
    private func send() {
        guard !notes.sending, let api = store.api else { return }
        let drafts = notes.kept.drafts, summary = notes.kept.typing["summary"] ?? "", verdict = pr.mine ? "comment" : notes.verdict
        let comments: [[String: Any]] = drafts.map { d in
            var c: [String: Any] = ["path": d.path, "line": d.line, "side": d.side, "text": d.text]
            if d.start < d.line { c["start"] = d.start }
            return c
        }
        notes.sending = true; notes.say = "Sending"; notes.bad = false
        Task {
            do {
                try await api.call("POST", "/dev/review", (place.json as [String: Any]).merging(["n": pr.number, "head": pr.head, "verdict": verdict, "body": summary, "comments": comments] as [String: Any]) { a, _ in a })
                // Only what was sent is cleared: more may have been written meanwhile.
                notes.kept.drafts.removeAll { drafts.contains($0) }
                if notes.kept.typing["summary"] == summary { notes.kept.typing["summary"] = nil }
                notes.verdict = "comment"; notes.say = "Your review is on GitHub."; open = false
                await desk.load(api, place)
            } catch { notes.say = error.localizedDescription; notes.bad = true }
            notes.sending = false
        }
    }
}
