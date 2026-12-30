// The lines of a pull request's changes, and what hangs under them: threads, the user's unsent comments, questions to agents.
import AppKit
import SwiftUI

struct Draft: Codable, Equatable, Identifiable {
    var id = UUID().uuidString
    var path: String, line: Int, start: Int, side: String, text: String
}
// `key`: what the engine keeps the answer under. `lost`: there will be none, and `answer` says why.
struct Asked: Codable, Equatable, Identifiable {
    var id = UUID().uuidString
    var agent: String, name: String, question: String, path: String, line: Int, start: Int, side: String, key: String
    var answer = "", lost = false
    var at = Date().timeIntervalSince1970
}
struct KeptNotes: Codable, Equatable { var drafts: [Draft] = [], asks: [Asked] = [], typing: [String: String] = [:], head = "" }

// Picked rows of one file, by their place in its list.
struct Picked: Equatable { var path: String; var from: Int; var to: Int }
struct LineSpot: Equatable {
    var path: String, side: String, start: Int, line: Int, snippet: String
    var words: String { lineWords(start, line, side) }
}
func lineWords(_ start: Int, _ line: Int, _ side: String) -> String { line == 0 ? "a line that is gone" : "\(start > 0 && start < line ? "lines \(start) to \(line)" : "line \(line)"), \(side) side" }
// From one row towards another, never past the start of another part of the file: GitHub takes no comment across that.
func span(_ lines: [DiffLine], _ from: Int, _ to: Int) -> ClosedRange<Int> {
    var end = from
    while end != to, lines.indices.contains(end + (to > end ? 1 : -1)), lines[end + (to > end ? 1 : -1)].kind != .gap { end += to > end ? 1 : -1 }
    return min(from, end)...max(from, end)
}
// The old side only when every picked line was removed.
func spot(_ path: String, _ lines: [DiffLine], _ range: ClosedRange<Int>) -> LineSpot {
    let picked = lines[range], old = picked.allSatisfy { $0.kind == .del }, numbers = picked.map { old ? $0.old : $0.now }.filter { $0 > 0 }
    return LineSpot(path: path, side: old ? "old" : "new", start: numbers.first ?? 0, line: numbers.last ?? 0, snippet: picked.map { ([.add: "+", .del: "-"][$0.kind, default: " "]) + $0.text }.joined(separator: "\n"))
}

#if DEV
// A range stops at the next part of the file, and is on the old side only when all of it was removed.
private let checked: Void = {
    let l = [DiffLine(kind: .del, old: 4, text: "a"), DiffLine(kind: .add, now: 4, text: "b"), DiffLine(kind: .gap, text: ""), DiffLine(kind: .del, old: 9, text: "c")]
    assert(span(l, 0, 3) == 0...1 && span(l, 3, 0) == 3...3)
    assert(spot("", l, 0...1).side == "new" && spot("", l, 0...1).line == 4 && spot("", l, 3...3).side == "old" && spot("", l, 3...3).start == 9)
}()
#endif

// What the user has written for one pull request. Kept on disk, so it is there after a restart.
@MainActor @Observable final class PullNotes {
    private static var all: [String: PullNotes] = [:]
    static func of(_ folder: String, _ n: Int, _ prefs: Prefs) -> PullNotes {
        #if DEV
        _ = checked
        #endif
        let key = "\(folder)#\(n)", it = all[key] ?? PullNotes(key, prefs); all[key] = it; return it
    }
    var kept: KeptNotes { didSet { if kept != oldValue { save() } } }
    var picked: Picked?
    var dragging = false
    var asking = false // the panel under the lines: a question rather than a comment
    var verdict = "comment"
    var sending = false
    var say = ""
    var bad = false
    @ObservationIgnored private let key: String
    @ObservationIgnored private let prefs: Prefs
    private init(_ key: String, _ prefs: Prefs) {
        (self.key, self.prefs) = (key, prefs)
        kept = prefs["pulls", [String: [String: Any]]()][key].flatMap { try? JSONDecoder().decode(KeptNotes.self, from: JSONSerialization.data(withJSONObject: $0)) } ?? KeptNotes()
    }
    private func save() {
        var all = prefs["pulls", [String: [String: Any]]()]
        all[key] = kept == KeptNotes() ? nil : (try? JSONSerialization.jsonObject(with: JSONEncoder().encode(kept))) as? [String: Any]
        prefs["pulls", [String: [String: Any]]()] = all
    }
    func typing(_ what: String) -> Binding<String> { Binding(get: { self.kept.typing[what] ?? "" }, set: { self.kept.typing[what] = $0.isEmpty ? nil : $0 }) }
    // The engine waits for the answers and keeps them, also while nobody looks here.
    func hear(_ api: API?, _ place: Place) async {
        struct Heard: Decodable { struct One: Decodable, Equatable { let key: String; @L var status: String; @L var text: String }; @L var items: [One] }
        let open = kept.asks.filter { $0.answer.isEmpty }.map(\.key)
        guard !open.isEmpty, let got = try? await api?.get(Heard.self, "/dev/answers" + API.query(place.json.merging(["keys": open.joined(separator: ",")]) { a, _ in a })) else { return }
        for x in got.items where x.status != "waiting" { if let i = kept.asks.firstIndex(where: { $0.key == x.key }) { kept.asks[i].answer = x.text; kept.asks[i].lost = x.status == "lost" } }
    }
}

// Where the rows are, for dragging over their numbers. Not observed: only the drag reads it.
final class RowFrames { var all: [String: [Int: CGRect]] = [:] }

struct LineRow: View {
    @Environment(Store.self) var store
    let place: Place, desk: PullDesk, pr: PR
    let notes: PullNotes
    let path: String, lines: [DiffLine], at: Int, frames: RowFrames
    @State private var over = false
    @FocusState private var focus: Bool
    var body: some View {
        let t = store.theme!, l = lines[at], range = notes.picked.flatMap { $0.path == path && lines.indices.contains($0.from) ? span(lines, $0.from, $0.to) : nil }
        VStack(alignment: .leading, spacing: 0) {
            if l.kind == .gap {
                Text(l.text.isEmpty ? "…" : "… \(l.text)").font(.system(size: 12, design: .monospaced)).foregroundStyle(Color(t.muted)).padding(.horizontal, 12).padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading).background(Color(t.panel2)).accessibilityLabel("Lines left out. \(l.text)")
            } else {
                row(l, t, picked: range?.contains(at) == true)
                let mine = ["old \(l.old)", "new \(l.now)"].filter { !$0.hasSuffix(" 0") }
                Notes(place: place, desk: desk, n: pr.number, notes: notes, threads: pr.threads.filter { $0.path == path && mine.contains("\($0.side) \($0.line)") },
                      drafts: notes.kept.drafts.filter { $0.path == path && mine.contains("\($0.side) \($0.line)") }, asks: notes.kept.asks.filter { $0.path == path && mine.contains("\($0.side) \($0.line)") })
                if let range, range.upperBound == at, !notes.dragging { LinePanel(place: place, pr: pr, notes: notes, spot: spot(path, lines, range)) }
            }
        }
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frames.all[path, default: [:]][at] = $0 }
        .onDisappear { frames.all[path]?[at] = nil }
    }
    private func row(_ l: DiffLine, _ t: Theme, picked: Bool) -> some View {
        let number = l.now > 0 ? l.now : l.old, side = l.kind == .del ? "removed line" : "line"
        // A line past 4000 letters is cut, as in the Git tab.
        let text = l.text.utf8.count > 4000 ? l.text.prefix(4000) + " …" : l.text
        return HStack(alignment: .top, spacing: 0) {
            // For the keyboard and VoiceOver. Faint rather than hidden, so that it can still be reached.
            Button { pick(NSEvent.modifierFlags.contains(.shift)) } label: { Image(systemName: "plus").font(.system(size: 10, weight: .black)).frame(width: 18, height: 17).foregroundStyle(Color(t.accentInk)).background(Color(t.accent)) }
                .buttonStyle(.plain).focused($focus).opacity(over || focus ? 1 : 0.02).accessibilityLabel("Comment or ask about \(side) \(number)")
            HStack(spacing: 0) {
                Text(l.old > 0 ? "\(l.old)" : "").frame(width: 42, alignment: .trailing)
                Text(l.now > 0 ? "\(l.now)" : "").frame(width: 42, alignment: .trailing)
            }.foregroundStyle(Color(t.muted)).padding(.trailing, 6).frame(maxHeight: .infinity, alignment: .top).contentShape(Rectangle()).accessibilityHidden(true)
                .gesture(DragGesture(minimumDistance: 0, coordinateSpace: .global).onChanged(drag).onEnded { _ in notes.dragging = false })
            Text([.add: "+", .del: "-"][l.kind, default: " "]).foregroundStyle(Color(l.kind == .add || l.kind == .del ? t.ink : t.muted)).frame(width: 14)
            Text(linked(text.isEmpty ? " " : String(text))).foregroundStyle(Color(t.ink)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
        }
        .font(.system(size: 12, design: .monospaced)).padding(.vertical, 1)
        .background(Color(t.bg))
        .overlay { (picked ? Color(t.accent).opacity(0.25) : l.kind == .add ? Color(t.good).opacity(0.16) : l.kind == .del ? Color(t.bad).opacity(0.16) : Color.clear).allowsHitTesting(false) }
        .overlay(alignment: .leading) { if picked { Color(t.accent).frame(width: 3) } }
        .onHover { over = $0 }
    }
    private func pick(_ more: Bool) {
        if more, let p = notes.picked, p.path == path { notes.picked?.to = at } else { notes.picked = Picked(path: path, from: at, to: at) }
    }
    private func drag(_ g: DragGesture.Value) {
        if !notes.dragging { notes.dragging = true; pick(NSEvent.modifierFlags.contains(.shift)); return }
        // A click that shakes is not a drag: the rows may just have moved because another panel closed.
        guard abs(g.translation.height) > 4 else { return }
        if let i = frames.all[path]?.first(where: { $0.value.minY <= g.location.y && g.location.y < $0.value.maxY })?.key { notes.picked?.to = i }
    }
}

private struct LinePanel: View {
    @Environment(Store.self) var store
    let place: Place, pr: PR
    let notes: PullNotes
    let spot: LineSpot
    @FocusState private var focus: Bool
    var body: some View {
        let t = store.theme!
        VStack(alignment: .leading, spacing: 10) {
            let title = Heading(spot.words.prefix(1).uppercased() + spot.words.dropFirst(), 13), how = HStack(spacing: 14) {
                Choices(label: "What to do with these lines", options: [Choice(id: "comment", label: "Comment"), Choice(id: "ask", label: "Ask an agent")], value: notes.asking ? "ask" : "comment") { notes.asking = $0 == "ask" }.fixedSize()
                Button("Close") { notes.picked = nil }.buttonStyle(.quiet).fixedSize()
            }
            ViewThatFits(in: .horizontal) { HStack(spacing: 14) { title.fixedSize(); Spacer(minLength: 0); how }; VStack(alignment: .leading, spacing: 8) { title; how } }
            if notes.asking { AskBox(place: place, n: pr.number, notes: notes, spot: spot) } else {
                WriteBox(label: "Comment on \(spot.words)", placeholder: "Your comment", text: notes.typing("comment"), lines: 2...8, skills: false, focused: $focus, send: add).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 12) {
                    Button("Add to your review", action: add).buttonStyle(.go).disabled((notes.kept.typing["comment"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    Hint("Sent only with the review.")
                }
            }
        }.padding(12).frame(maxWidth: .infinity, alignment: .leading).background(Color(t.panel)).overlay(Rectangle().stroke(Color(t.accent), lineWidth: 2)).padding(.vertical, 6)
            // A moment later: before the box is in the window the focus goes to another one, and what is typed with it.
            .task(id: notes.asking) { try? await Task.sleep(for: .milliseconds(80)); if !notes.asking { focus = true } }
    }
    private func add() {
        let text = (notes.kept.typing["comment"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        if notes.kept.drafts.isEmpty { notes.kept.head = pr.head }
        notes.kept.drafts.append(Draft(path: spot.path, line: spot.line, start: spot.start, side: spot.side, text: text))
        notes.kept.typing["comment"] = nil; notes.picked = nil; notes.say = ""
    }
}

// A question to an agent: about the whole pull request, or the picked lines.
struct AskBox: View {
    @Environment(Store.self) var store
    let place: Place, n: Int
    let notes: PullNotes
    let spot: LineSpot?
    @State private var who: Helper?
    @State private var sending = false
    @State private var trouble = ""
    @FocusState private var focus: Bool
    private var key: String { spot == nil ? "whole" : "question" }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            WriteBox(label: spot.map { "Question about \($0.words)" } ?? "Question about the whole pull request", placeholder: "Your question", text: notes.typing(key), lines: 2...6, skills: false, focused: $focus, send: send).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 12) {
                HelperPicker(name: "Who to ask", folder: place.folder, value: who) { who = $0 }.frame(maxWidth: 360)
                Button("Ask", action: send).buttonStyle(.go).disabled(sending || (notes.kept.typing[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                if sending { Hint("Asking") }
            }
            Outcome(trouble, bad: true)
        }.onAppear { if who == nil { who = store.helper("askRoute") } }
            .task { if spot != nil { try? await Task.sleep(for: .milliseconds(80)); focus = true } }
    }
    private func send() {
        let text = (notes.kept.typing[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !sending, !text.isEmpty, let api = store.api else { return }
        guard let who else { trouble = "Pick who to ask first."; return }
        var body: [String: Any] = ["n": n, "text": text]
        if let s = spot { body.merge(["path": s.path, "lines": s.words, "snippet": s.snippet]) { a, _ in a } }
        sending = true; trouble = ""
        struct Made: Decodable { let id: String, key: String }
        Task {
            do {
                let made = try await api.post(Made.self, "/dev/ask", (place.json as [String: Any]).merging(body) { a, _ in a }.merging(who.json) { a, _ in a })
                notes.kept.asks.append(Asked(agent: made.id, name: store.helperName(who), question: text, path: spot?.path ?? "", line: spot?.line ?? 0, start: spot?.start ?? 0, side: spot?.side ?? "", key: made.key))
                store.remember("askRoute", who)
                if case .here = who { store.expect(made.id) }
                if notes.kept.typing[key]?.trimmingCharacters(in: .whitespacesAndNewlines) == text { notes.kept.typing[key] = nil }
                if spot != nil { notes.picked = nil }
            } catch { trouble = error.localizedDescription }
            sending = false
        }
    }
}

// What hangs under a line, or at the top of a file (`label`: then each says which line it is about).
struct Notes: View {
    let place: Place, desk: PullDesk, n: Int
    let notes: PullNotes
    let threads: [PRThread], drafts: [Draft], asks: [Asked]
    var label = false
    var body: some View {
        if !(threads.isEmpty && drafts.isEmpty && asks.isEmpty) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Array(threads.enumerated()), id: \.offset) { ThreadCard(place: place, desk: desk, n: n, notes: notes, thread: $0.element, label: label) }
                ForEach(drafts) { DraftCard(notes: notes, draft: $0, label: label) }
                ForEach(asks) { AskCard(ask: $0, notes: notes, label: label) }
            }.padding(.vertical, 6).padding(.leading, label ? 0 : 24)
        }
    }
}
struct SaidView: View {
    @Environment(Store.self) var store
    let said: PRSaid
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text([said.who, ["approved": "approved", "changes": "asked for changes"][said.verdict] ?? "", when(said.at)].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(13, .semibold)).foregroundStyle(Color(store.theme.muted))
            if !said.text.isEmpty { Prose(said.text, size: 15, place: store.dev) }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
private extension View {
    func card(_ t: Theme) -> some View { padding(10).frame(maxWidth: .infinity, alignment: .leading).background(Color(t.bg)).overlay(Rectangle().stroke(Color(t.panel2), lineWidth: 2)) }
}
private struct ThreadCard: View {
    @Environment(Store.self) var store
    let place: Place, desk: PullDesk, n: Int
    let notes: PullNotes
    let thread: PRThread, label: Bool
    @State private var open = false
    @State private var sending = false
    @State private var trouble = ""
    @FocusState private var focus: Bool
    var body: some View {
        let done = [thread.resolved ? "Resolved" : "", thread.outdated ? "Outdated" : ""].filter { !$0.isEmpty }.joined(separator: ", ")
        VStack(alignment: .leading, spacing: 8) {
            if label { Hint("On \(lineWords(thread.start, thread.line, thread.side))") }
            if done.isEmpty { all } else { Fold("\(done), \(plural(thread.comments.count, "comment")) by \(thread.comments.first?.who ?? "someone")", open: $open) { all } }
        }.card(store.theme)
    }
    @ViewBuilder private var all: some View {
        let id = thread.comments.first?.id ?? 0, key = "reply \(id)"
        ForEach(Array(thread.comments.enumerated()), id: \.offset) { _, c in SaidView(said: c) }
        WriteBox(label: "Reply", placeholder: "Reply", text: notes.typing(key), lines: 1...6, skills: false, focused: $focus) { send(id, key) }.fixedSize(horizontal: false, vertical: true)
        if !(notes.kept.typing[key] ?? "").isEmpty || sending { HStack(spacing: 12) { Button("Send reply to GitHub") { send(id, key) }.buttonStyle(.pixel).disabled(sending); if sending { Hint("Sending") } } }
        Outcome(trouble, bad: true)
    }
    private func send(_ id: Int, _ key: String) {
        let text = (notes.kept.typing[key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !sending, !text.isEmpty, let api = store.api else { return }
        sending = true; trouble = ""
        Task {
            do {
                try await api.call("POST", "/dev/reply", (place.json as [String: Any]).merging(["n": n, "to": id, "text": text] as [String: Any]) { a, _ in a })
                notes.kept.typing[key] = nil
                await desk.load(api, place)
            } catch { trouble = error.localizedDescription }
            sending = false
        }
    }
}
private struct DraftCard: View {
    @Environment(Store.self) var store
    let notes: PullNotes, draft: Draft, label: Bool
    @State private var editing = false
    @FocusState private var focus: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Text("Your comment, not sent yet" + (label || draft.start < draft.line ? ", on \(lineWords(draft.start, draft.line, draft.side))" : "")).font(reading(13, .semibold)).foregroundStyle(Color(store.theme.muted))
                Spacer(minLength: 0)
                Button(editing ? "Done" : "Edit") { editing.toggle(); focus = editing }.buttonStyle(.quiet)
                Button("Remove") { notes.kept.drafts.removeAll { $0.id == draft.id } }.buttonStyle(.quiet).accessibilityLabel("Remove your comment")
            }
            if editing { WriteBox(label: "Your comment", text: Binding(get: { draft.text }, set: { v in if let i = notes.kept.drafts.firstIndex(where: { $0.id == draft.id }) { notes.kept.drafts[i].text = v } }), lines: 2...8, skills: false, focused: $focus) { editing = false }.fixedSize(horizontal: false, vertical: true) }
            else { Prose(draft.text, size: 15, place: store.dev) }
        }.card(store.theme)
    }
}
struct AskCard: View {
    @Environment(Store.self) var store
    let ask: Asked
    let notes: PullNotes
    var label = false
    var body: some View {
        let who = store.agent(ask.agent)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                Text("You asked \(ask.name)" + (label && !ask.path.isEmpty ? " about \(lineWords(ask.start, ask.line, ask.side))" : "")).font(reading(13, .semibold)).foregroundStyle(Color(store.theme.muted))
                Spacer(minLength: 0)
                if who != nil { Button("Open chat") { store.openChat(ask.agent) }.buttonStyle(.quiet) }
                Button("Remove") { notes.kept.asks.removeAll { $0.id == ask.id } }.buttonStyle(.quiet).accessibilityLabel("Remove this question")
            }
            Text(linked(ask.question)).font(reading(15, .semibold)).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
            if ask.lost { Outcome("No answer came. \(ask.answer)", bad: true) } else if !ask.answer.isEmpty { Prose(ask.answer, size: 15, place: store.dev) }
            else if let who, who.asks { HStack(spacing: 12) { Text("\(ask.name) needs you before it can answer.").font(reading(15)); Button("Answer it") { store.openChat(ask.agent) }.buttonStyle(.pixel) } }
            else if let who, who.isBusy || who.starting { Hint("\(ask.name) is still working on it.") }
            else { Hint(Date().timeIntervalSince1970 - ask.at < 30 ? "Starting" : "No answer yet.") }
        }.card(store.theme)
    }
}
