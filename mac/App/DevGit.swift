// Git in the developer room: what changed in an agent's copy or a folder, file by file, and the way from there to a commit, a push and a pull request.
import AppKit
import SwiftUI

struct Changed: Decodable, Equatable, Identifiable { let path: String; @L var status: String; @L var added: Int; @L var removed: Int; @L var note: String; var id: String { path } }
private struct ChangesData: Decodable { @L var branch: String; @L var files: [Changed]; @L var diff: String; var defaultBranch: String?; @L var newBranch: String; @L var behind: Int; var unpushed: Int? } // unpushed: nil when there is nowhere to push to
struct Template: Decodable, Equatable { @L var name: String; @L var body: String }
private struct Pull: Decodable {
    struct There: Decodable { @L var number: Int; @L var title: String; @L var url: String }
    struct Fill: Decodable { @L var status: String; @L var title: String; @L var body: String }
    @L var ready: Bool; @L var why: String; @L var base: String; @L var bases: [String]; @L var title: String; @L var body: String; @L var templates: [Template]; var existing: There?; var fill: Fill?
}

// Everything the user typed or picked for one agent or folder, and what the engine said last. What was typed stays when they look elsewhere; what was read is let go.
@MainActor @Observable final class Changes {
    private static var kept: [String: Changes] = [:]
    static func of(_ place: Place) -> Changes { let id = place.agent ?? "folder \(place.folder)", c = kept[id] ?? Changes(place); kept[id] = c; return c }
    static func rest() { for c in kept.values { c.data = nil; c.lines = [:]; c.shown = [:]; c.readAt = .distantPast } }
    struct Offer { var title: String?; var body: String; var template: Int?; var say: String }
    let place: Place // without an agent: the folder itself
    init(_ place: Place) { self.place = place }

    fileprivate var data: ChangesData?
    var lines: [String: [DiffLine]] = [:]
    @ObservationIgnored var shown: [String: DiffText] = [:] // files that are open, laid out
    var error = ""
    var off: Set<String> = []        // files that are not ticked
    var open: Bool?                  // all of them, or none; nil: open while there are few
    var opened: [String: Bool] = [:]
    var whole: Set<String> = []      // long files that are shown to the end
    var message = ""
    var branch: String?
    var fresh = true
    var committing = false
    var commitNote = ""
    var commitBad = false
    var pushing = false
    var pushNote = (text: "", bad: false)
    fileprivate var pull: Pull?
    var title: String?
    var text = ""
    var template = 0
    var base = ""
    var draft = false
    var touched = false              // the user changed the title or the text
    var offer: Offer?                // a text that waits for a yes, because it would replace theirs
    var wants = false
    var later = false                // the steps after the next one are shown
    var opening = false
    var said = ""
    var pullError = ""
    @ObservationIgnored private var loading = false
    @ObservationIgnored private var pulling = false
    @ObservationIgnored var readAt = Date.distantPast

    private func path(_ what: String) -> String { place.agent.map { "/agents/\(API.part($0))/\(what)" } ?? "/dev/\(what == "pr" ? "pull" : what)" }
    private func read<T: Decodable>(_ type: T.Type, _ api: API, _ what: String) async throws -> T { try await api.get(type, path(what) + (place.agent == nil ? API.query(place.json) : "")) }
    private func send(_ api: API, _ what: String, _ body: [String: Any]) async throws { try await api.call("POST", path(what), place.agent == nil ? body.merging(place.json) { a, _ in a } : body) }
    func isOpen(_ f: Changed) -> Bool { opened[f.path] ?? open ?? ((data?.files.count ?? 0) <= 6) }
    var allOpen: Bool { data?.files.allSatisfy(isOpen) ?? false }
    var picked: [String] { data?.files.map(\.path).filter { !off.contains($0) } ?? [] }
    func load(_ api: API?) async {
        guard let api, !loading else { return }
        loading = true
        do {
            let now = try await read(ChangesData.self, api, "changes")
            if now.diff != data?.diff { let text = now.diff; lines = await Task.detached { diffs(text) }.value; shown = [:] }
            data = now; error = ""
        } catch { self.error = error.localizedDescription }
        loading = false; readAt = Date()
    }
    func commit(_ api: API?) async {
        guard let api, let data, !committing else { return }
        let words = message.trimmingCharacters(in: .whitespacesAndNewlines), own = data.branch == data.defaultBranch && fresh, name = (branch ?? data.newBranch).trimmingCharacters(in: .whitespaces)
        func tell(_ s: String, _ bad: Bool = false) { commitNote = s; commitBad = bad }
        if words.isEmpty { return tell("Write what changed first.", true) }
        if own && name.isEmpty { return tell("Give the new branch a name first.", true) }
        committing = true; tell("Committing")
        var body: [String: Any] = ["files": picked, "message": words]
        if own { body["branch"] = name }
        do {
            try await send(api, "commit", body)
            message = ""; branch = nil; off = []
            tell("Committed.")
            await load(api)
            if pull != nil { await loadPull(api, nil) }
        } catch { tell(error.localizedDescription, true) }
        committing = false
    }

    private func put(_ o: Offer) { if let t = o.title { title = t }; text = o.body; if let t = o.template { template = t }; touched = false }
    // Text the user wrote is only replaced after a yes.
    private func suggest(_ o: Offer) { if touched { offer = o } else { put(o) } }
    func accept(_ yes: Bool) { if yes, let offer { put(offer) }; offer = nil }
    func use(template i: Int) { guard let t = pull?.templates, t.indices.contains(i) else { return }; suggest(Offer(body: t[i].body, template: i, say: "Use this template instead of what you wrote?")) }
    // `who`: the agent's name, for what is said about it.
    func loadPull(_ api: API?, _ who: String?) async {
        guard let api, !pulling else { return }
        pulling = true
        do {
            let now = try await read(Pull.self, api, "pr"), waited = pull?.fill?.status == "waiting", who = who ?? "It"
            if title == nil { put(Offer(title: now.title, body: now.body, template: 0, say: "")) }
            pull = now
            if base.isEmpty { base = now.base }
            if waited, let f = now.fill, f.status == "done" { suggest(Offer(title: f.title, body: f.body, say: "\(who) has filled it in. Replace what you wrote?")); said = "Filled in. Read it over before you open the pull request." }
            if waited, now.fill?.status == "missing" { said = "\(who) did not send a title and a description, so nothing was changed. Fill it in yourself, or ask again." }
            pullError = ""
        } catch { pullError = error.localizedDescription }
        pulling = false
    }
    var isWaiting: Bool { pull?.fill?.status == "waiting" }
    func ask(_ api: API?, _ who: String) async {
        guard let api, !isWaiting, let t = pull?.templates else { return }
        said = ""
        pull?.fill = Pull.Fill(status: "waiting", title: "", body: "")
        do { try await api.call("POST", path("pr/fill"), ["template": t.indices.contains(template) ? t[template].name : ""]); await loadPull(api, who) } catch { pull?.fill = nil; pullError = error.localizedDescription }
    }
    func push(_ api: API?) async {
        guard let api, !pushing else { return }
        pushing = true; pushNote = ("Pushing", false)
        do { try await api.call("POST", "/dev/push", place.json); pushNote = ("Pushed.", false) } catch { pushNote = (error.localizedDescription, true) }
        await load(api)
        if pull != nil { await loadPull(api, nil) }
        pushing = false
    }
    func openPull(_ api: API?) async {
        guard let api, !opening else { return }
        let t = (title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { pullError = "Give it a title first."; return }
        opening = true; pullError = ""; said = "Pushing, then opening the pull request"
        do {
            try await send(api, "pr", ["base": base, "title": t, "body": text, "draft": draft])
            said = "The pull request is open."
            opening = false
            await load(api)
            await loadPull(api, nil)
        } catch { said = ""; pullError = error.localizedDescription }
        opening = false
    }
}

struct ChangesView: View {
    @Environment(Store.self) var store
    let agent: Agent?, place: Place
    var commits: [FolderInfo.Git.Commit] = []
    @FocusState private var words: Bool
    @FocusState private var titled: Bool
    @FocusState private var body_: Bool
    @State private var chosen: Bool?
    private var sides: Bool { chosen ?? store.prefs["sides", false] }
    var body: some View {
        let s = Changes.of(Place(folder: place.folder, agent: agent?.id)), t = store.theme!
        GeometryReader { g in
            if g.size.width > 760 {
                HStack(spacing: 0) {
                    ScrollView { files(s).padding(EdgeInsets(top: 12, leading: 20, bottom: 20, trailing: 20)) }
                    Color(t.panel2).frame(width: 2)
                    ScrollView { steps(s).padding(EdgeInsets(top: 12, leading: 20, bottom: 20, trailing: 20)) }.frame(width: 360)
                }
            } else { ScrollView { VStack(alignment: .leading, spacing: 20) { files(s); Color(t.panel2).frame(height: 2); steps(s) }.padding(EdgeInsets(top: 12, leading: 20, bottom: 20, trailing: 20)) } }
        }
        // Read again when the agent has done something, at most every few seconds.
        .task(id: agent?.updatedAt) {
            let early = 4 - Date().timeIntervalSince(s.readAt)
            if early > 0 { try? await Task.sleep(for: .seconds(early)) }
            if !Task.isCancelled { let api = store.api; Task { await s.load(api) } }
        }
        .onReturn { await s.load(store.api) }
        .task(id: s.isWaiting) {
            if s.pull == nil { let api = store.api; Task { await s.loadPull(api, agent?.title) } }
            while s.isWaiting, (try? await Task.sleep(for: .seconds(2.5))) != nil { let api = store.api, who = agent?.title; await Task { await s.loadPull(api, who) }.value }
        }
    }

    // ---- files
    private func files(_ s: Changes) -> some View {
        let t = store.theme!, d = s.data
        return LazyVStack(alignment: .leading, spacing: 8) {
            let said = Group { if let d { Text(d.files.isEmpty ? "Nothing has changed on \(d.branch) since the last commit." : "\(plural(d.files.count, "file")) changed on \(d.branch)").font(reading(16)).fixedSize(horizontal: false, vertical: true) } else if s.error.isEmpty { Text("Looking at the changes").font(reading(16)) } }
            let controls = HStack(spacing: 12) {
                if d?.files.isEmpty == false {
                    Choices(label: "How to show changes", options: [Choice(id: "one", label: "One column"), Choice(id: "sides", label: "Side by side")], value: sides ? "sides" : "one") { chosen = $0 == "sides"; store.prefs["sides", false] = $0 == "sides" }.fixedSize()
                    Button(s.allOpen ? "Close all" : "Open all") { s.open = !s.allOpen; s.opened = [:] }.buttonStyle(.quiet).fixedSize()
                }
                LookAgain { await s.load(store.api) }
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 18) { said; Spacer(minLength: 0); controls }
                VStack(alignment: .leading, spacing: 8) { said; controls }.frame(maxWidth: .infinity, alignment: .leading)
            }
            if let d, d.behind > 0 { Hint("\(plural(d.behind, "commit")) on the remote \(d.behind == 1 ? "is" : "are") not here yet. Pull in a terminal.") }
            Outcome(s.error, bad: true)
            ForEach(d?.files ?? []) { f in file(f, s, t) }
            if !commits.isEmpty {
                Heading("Last commits").padding(.top, 18)
                ForEach(commits) { c in
                    HStack(alignment: .firstTextBaseline, spacing: 16) { Text(linked(c.title)).font(reading(15, .semibold)); Spacer(minLength: 0); Text("\(c.id), \(c.who), \(when(c.at))").font(reading(14)).foregroundStyle(Color(t.muted)) }
                        .textSelection(.enabled).padding(.horizontal, 12).padding(.vertical, 8).background(Color(t.bg))
                }
            }
        }
    }
    private func file(_ f: Changed, _ s: Changes, _ t: Theme) -> some View {
        let open = s.isOpen(f), cut = f.path.lastIndex(of: "/").map { f.path.index(after: $0) } ?? f.path.startIndex
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 2) {
                Check(label: "", on: !s.off.contains(f.path)) { if $0 { s.off.remove(f.path) } else { s.off.insert(f.path) } }.fixedSize().accessibilityLabel("Commit \(f.path)")
                Button { s.opened[f.path] = !open } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "arrowtriangle.right.fill").font(.system(size: 9)).rotationEffect(.degrees(open ? 90 : 0))
                        (Text(f.path[..<cut]).foregroundStyle(Color(t.muted)) + Text(f.path[cut...]).fontWeight(.semibold)).font(monoFont(13)).lineLimit(1).truncationMode(.head).frame(maxWidth: .infinity, alignment: .leading)
                        Group {
                            if let state = ["added": "New", "new": "New", "deleted": "Deleted", "conflict": "Conflict"][f.status] { Text(state).foregroundStyle(Color(t.muted)) }
                            if f.added > 0 { Text("+\(f.added)").foregroundStyle(Color(t.good)) }
                            if f.removed > 0 { Text("-\(f.removed)").foregroundStyle(Color(t.bad)) }
                        }.font(reading(13)).fixedSize()
                    }.padding(.trailing, 14).frame(minHeight: 40).contentShape(Rectangle())
                }.buttonStyle(.plain).help(f.path).accessibilityValue(open ? "Open" : "Closed")
                if f.status != "deleted", let place = store.dev { IconButton(symbol: "doc.text", label: "Open file \(f.path)") { Shelf.of(place).open(f.path); store.dev?.tab = "files" }.fixedSize() }
            }.padding(.leading, 12)
            if open { diff(f, s, t).overlay(alignment: .top) { Color(t.panel).frame(height: 2) }.padding(.bottom, 8).accessibilityElement(children: .contain).accessibilityLabel("Changes in \(f.path)") }
        }.background(Color(t.bg))
    }
    private static let why = ["large": "This file is too large to show here.", "binary": "This is not a text file, so it is not shown here.", "link": "This is a link to another file.", "not a file": "This is a folder with its own repository, so it is not shown here."]
    private static let many = 500 // lines of one file shown before the user asks for the rest
    @ViewBuilder private func diff(_ f: Changed, _ s: Changes, _ t: Theme) -> some View {
        if let all = s.lines[f.path], !all.isEmpty {
            let whole = s.whole.contains(f.path) || all.count <= Self.many
            if sides { SidesView(lines: whole ? all : Array(all.prefix(Self.many)), path: f.path) } else { DiffView(diff: laid(f.path, all, whole, s, t)) }
            if !whole { Button("Show all \(all.count) lines") { s.whole.insert(f.path) }.buttonStyle(.pixel(.plain, small: true)).padding(8) }
        } else { Hint(Self.why[f.note] ?? (s.lines[f.path] != nil ? "Nothing in it changed." : "This file is too large or not text, so it is not shown here.")).padding(12) }
    }
    private func laid(_ path: String, _ all: [DiffLine], _ whole: Bool, _ s: Changes, _ t: Theme) -> DiffText {
        let key = "\(whole) \(t.id)"
        if let old = s.shown[path], old.key == key { return old }
        let now = DiffText(whole ? all : Array(all.prefix(Self.many)), t, key: key)
        s.shown[path] = now
        return now
    }

    // ---- commit, push, pull request: the next one in full, those after it behind one line. Then the review.
    private func steps(_ s: Changes) -> some View {
        VStack(alignment: .leading, spacing: 26) {
            let dirty = s.data?.files.isEmpty == false, ahead = (s.data?.unpushed ?? 0) > 0, pulls = (s.data != nil || !s.error.isEmpty) && (s.pull != nil || !s.pullError.isEmpty)
            let pushLater = dirty && ahead, pullLater = pulls && s.pull?.existing == nil && !s.wants && (dirty || ahead) // a form that is being filled in stays
            if dirty { commit(s) } else if !s.commitNote.isEmpty { Outcome(s.commitNote, bad: s.commitBad) }
            if ahead && !dirty { push(s) } else if !ahead && !s.pushNote.text.isEmpty { Outcome(s.pushNote.text, bad: s.pushNote.bad) }
            if pulls && !pullLater { pull(s) }
            if pushLater || pullLater {
                Fold(pushLater && pullLater ? "Push or pull request" : pushLater ? "Push" : "Pull request", open: Binding(get: { s.later }, set: { s.later = $0 })) {
                    VStack(alignment: .leading, spacing: 26) { if pushLater { push(s) }; if pullLater { pull(s) } }
                }
            }
            if let agent { VStack(alignment: .leading, spacing: 12) {
                Heading("Review")
                ReviewCard(agent: agent)
                if store.canReview(agent) { Button("Start a review") { store.sheet = .review(agent.id) }.buttonStyle(.pixel) }
            } }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
    private func commit(_ s: Changes) -> some View {
        @Bindable var s = s
        let all = s.data?.files.count ?? 0, on = s.picked.count
        return VStack(alignment: .leading, spacing: 12) {
            Heading("Commit")
            if let d = s.data {
                WriteBox(label: "Commit message", placeholder: "What changed, in one line", text: Binding(get: { s.message }, set: { if $0 != s.message { s.message = $0; s.commitNote = "" } }), lines: 2...8, skills: false, focused: $words) {}
                if d.branch == d.defaultBranch {
                    Check(label: "You are on \(d.branch). Put this on a new branch", on: s.fresh) { s.fresh = $0 }
                    if s.fresh { LineField(label: "Name of the new branch", text: Binding(get: { s.branch ?? d.newBranch }, set: { s.branch = $0 })) }
                }
                Button(on == all ? "Commit \(plural(on, "file"))" : "Commit \(on) of \(plural(all, "file"))") { if s.message.isEmpty { words = true }; Task { await s.commit(store.api); if agent == nil { await Desk.one.look(store.api, place) } } }.buttonStyle(.go).disabled(on == 0 || s.committing)
                if let agent, agent.isBusy { Hint("\(agent.title) is still working, so more may change.") }
            }
            Outcome(s.commitNote, bad: s.commitBad)
        }
    }
    private func push(_ s: Changes) -> some View {
        let n = s.data?.unpushed ?? 0, branch = s.data?.branch ?? ""
        return VStack(alignment: .leading, spacing: 12) {
            Heading("Push")
            Button("Push \(plural(n, "commit"))") { Task { await s.push(store.api) } }.buttonStyle(.pixel(s.data?.files.isEmpty == true ? .go : .plain)).disabled(s.pushing || s.opening)
            Hint(branch == s.data?.defaultBranch ? "This goes straight to \(branch) on the remote." : "This sends \(branch) to the remote, without a pull request.")
            Outcome(s.pushNote.text, bad: s.pushNote.bad)
        }
    }
    @ViewBuilder private func pull(_ s: Changes) -> some View {
        let p = s.pull, there = p?.existing, ready = p?.ready == true && there == nil
        VStack(alignment: .leading, spacing: 12) {
            Heading("Pull request")
            if let there {
                if there.url.hasPrefix("https://"), let url = URL(string: there.url) { Link(destination: url) { Text("#\(there.number) \(there.title)").font(reading(16)).underline().multilineTextAlignment(.leading) }.foregroundStyle(Color(store.theme.ink)) } else { Text("#\(there.number) \(there.title)").font(reading(16)) }
            }
            if ready && !s.wants { Button("Create a pull request") { s.wants = true; titled = true }.buttonStyle(.pixel) }
            if let p, !p.ready { Hint(p.why) }
            if ready && s.wants, let p { form(s, p) }
            Outcome(s.pullError.isEmpty ? s.said : s.pullError, bad: !s.pullError.isEmpty)
        }
    }
    @ViewBuilder private func form(_ s: Changes, _ p: Pull) -> some View {
        @Bindable var s = s
        let left = s.data?.files.count ?? 0
        Drop(label: "Into", options: p.bases.map { ($0, $0) }, value: s.base) { s.base = $0 }.field("Into")
        if p.templates.count > 1 { Drop(label: "Template", options: p.templates.enumerated().map { ("\($0)", $1.name) }, value: "\(s.template)") { s.use(template: Int($0)!) }.field("Template") }
        LineField(label: "Title", text: Binding(get: { s.title ?? "" }, set: { if $0 != s.title { s.title = $0; s.touched = true } })).focused($titled).field("Title")
        WriteBox(label: "Description", text: Binding(get: { s.text }, set: { if $0 != s.text { s.text = $0; s.touched = true } }), lines: 9...16, skills: false, focused: $body_) {}.field("Description")
        if let o = s.offer {
            VStack(alignment: .leading, spacing: 10) {
                Text(linked(o.say)).font(reading(16)).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 10) { Button("Replace") { s.accept(true) }.buttonStyle(.pixel); Button("Keep mine") { s.accept(false) }.buttonStyle(.pixel) }
            }.padding(12).frame(maxWidth: .infinity, alignment: .leading).background(Color(store.theme.bg)).accessibilityElement(children: .contain).accessibilityLabel("Replace what you wrote?")
        }
        if let agent, agent.may.send || agent.may.queue { Button(s.isWaiting ? "\(agent.title) is writing it" : "Ask \(agent.title) to fill this in") { Task { await s.ask(store.api, agent.title) } }.buttonStyle(.pixel).disabled(s.isWaiting).help("This sends the agent one message.") }
        Check(label: "Open it as a draft", on: s.draft) { s.draft = $0 }
        Button("Push and open the pull request") { Task { await s.openPull(store.api) } }.buttonStyle(.go).disabled(s.opening)
        Hint("This pushes \(s.data?.branch ?? "the branch") to GitHub and opens a pull request into \(s.base). Nothing is sent before you press it.\(left > 0 ? " The \(plural(left, "file")) you have not committed \(left == 1 ? "is" : "are") not in it." : "")")
    }
}

// ---- the lines of one file: numbers that stay, code that scrolls sideways, and a colour behind each run of lines
@MainActor final class DiffText {
    let key: String, gutter: Rich, code: Rich, bands: [(from: Int, count: Int, colour: NSColor)], line: CGFloat = Rich.tall(12)
    init(_ lines: [DiffLine], _ t: Theme, key: String) {
        self.key = key
        let left = NSMutableAttributedString(), right = NSMutableAttributedString(), quiet = Rich.mono(12, t.muted), ink = Rich.mono(12, t.ink), colour: [DiffLine.Kind: NSColor] = [.add: t.good, .del: t.bad]
        var bands: [(from: Int, count: Int, colour: NSColor)] = [], last: DiffLine.Kind?
        func number(_ n: Int) -> String { let s = n > 0 ? String(n) : ""; return String(repeating: " ", count: max(0, 5 - s.count)) + s }
        for (i, l) in lines.enumerated() {
            let end = i == lines.count - 1 ? "" : "\n"
            left.append(NSAttributedString(string: "\(number(l.old)) \(number(l.now)) ", attributes: quiet))
            left.append(NSAttributedString(string: [.add: "+", .del: "-"][l.kind, default: " "] + end, attributes: colour[l.kind] == nil ? quiet : ink)) // the band behind it has the colour
            // One line has to stay one line. shortcut: a line past 4000 letters is cut, raise it when someone needs to read one.
            let text = l.text.utf8.count > 4000 ? l.text.prefix(4000) + " …" : l.text
            right.append(NSAttributedString(string: String(String.UnicodeScalarView(text.unicodeScalars.map { $0 != "\t" && CharacterSet.newlines.contains($0) ? " " : $0 })) + end, attributes: l.kind == .gap ? quiet : ink))
            if let c = colour[l.kind] { if last == l.kind { bands[bands.count - 1].count += 1 } else { bands.append((i, 1, c.withAlphaComponent(0.16))) } } else if l.kind == .gap && i > 0 { bands.append((i, 0, t.panel)) }
            last = l.kind
        }
        linkify(right)
        (gutter, code, self.bands) = (Rich(lines: left), Rich(lines: right), bands)
    }
}
private struct DiffView: View {
    let diff: DiffText
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            Sideways(rich: diff.gutter, inset: .zero, fills: false).fixedSize().allowsHitTesting(false).accessibilityHidden(true)
            Sideways(rich: diff.code, inset: NSSize(width: 8, height: 0))
        }.background(Bands(diff: diff)).padding(.vertical, 4)
    }
}
// Plain layers of one colour: a drawing this high would take a picture of its own size.
private struct Bands: NSViewRepresentable {
    let diff: DiffText
    func makeNSView(context: Context) -> BandsView { BandsView() }
    func updateNSView(_ v: BandsView, context: Context) { if v.diff !== diff { v.diff = diff; v.needsLayout = true } }
}
private final class BandsView: NSView {
    var diff: DiffText?
    override init(frame: NSRect) { super.init(frame: frame); layer = CALayer(); wantsLayer = true }
    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override func layout() {
        super.layout()
        guard let diff, let layer else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        layer.isGeometryFlipped = true
        layer.sublayers = diff.bands.map { b in
            let l = CALayer()
            l.backgroundColor = b.colour.cgColor
            l.frame = CGRect(x: 0, y: CGFloat(b.from) * diff.line - (b.count == 0 ? 1 : 0), width: bounds.width, height: b.count == 0 ? 2 : CGFloat(b.count) * diff.line)
            return l
        }
        CATransaction.commit()
    }
}
