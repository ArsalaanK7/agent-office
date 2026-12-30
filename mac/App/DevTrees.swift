// The worktrees of the project: who is in them, what they hold that is nowhere else, and putting one in the Trash.
import SwiftUI

private struct Worktree: Decodable, Equatable, Identifiable {
    struct Person: Decodable, Equatable { @L var id: String; @L var name: String; @L var busy: Bool }
    @L var path: String; @L var branch: String; @L var head: String; @L var main: Bool; @L var locked: Bool; @L var gone: Bool; @L var finished: Bool
    var changed: Int?; var ahead: Int?; var unpushed: Int? // nil: git cannot tell
    @L var at: Double; @L var who: [Person]; @L var why: String
    var id: String { path }
    var name: String { lastPart(path) }
}
private struct Worktrees: Decodable { @L var base: String; @L var items: [Worktree] }

struct TreesTab: View {
    let place: Place
    // A question that is open belongs to one project.
    var body: some View { TreeList(folder: place.folder).id(place.folder) }
}

private struct TreeList: View {
    @Environment(Store.self) var store
    let folder: String // the project's own: a copy that is looked at could be the one that goes
    @State private var trees: Worktrees?
    @State private var error = ""
    @State private var asking = "" // a path, or "all"
    @State private var which = "" // all, "going" or "finished"
    @State private var branchToo = false
    @State private var unsaved: [String: String] = [:] // what the engine said about changed files, until the second yes
    @State private var notes: [String: String] = [:]
    @State private var busy = ""
    @State private var done = (text: "", bad: false)

    private var base: String { trees.map { $0.base.isEmpty ? "the default branch" : $0.base } ?? "" }
    var body: some View {
        let items = trees?.items ?? [], finished = items.filter(\.finished)
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack(alignment: .firstTextBaseline, spacing: 18) {
                    Text(folder.isEmpty ? noFolder : trees == nil ? (error.isEmpty ? "Looking" : "") : "Every folder with a copy of this repository. Agents make worktrees, so that they do not get in each other’s way.").font(reading(16)).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    LookAgain { done.text = ""; await read() }
                }
                Outcome(error, bad: true)
                Outcome(done.text, bad: done.bad)
                if !finished.isEmpty { all(finished) }
                if items.count == 1 { Hint("There are no worktrees besides the repository’s own folder.") }
                if !finished.isEmpty && items.count > 5 {
                    Choices(label: "Which worktrees", options: [Choice(id: "", label: "All \(items.count)"), Choice(id: "going", label: "Not finished \(items.count - finished.count)"), Choice(id: "finished", label: "Finished \(finished.count)")], value: which) { which = $0 }
                }
                LazyVStack(alignment: .leading, spacing: 8) { ForEach(finished.isEmpty || items.count <= 5 || which.isEmpty ? items : items.filter { $0.finished == (which == "finished") }) { row($0) } }
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }.task { await read() }.onReturn { await read() }
    }
    private func read() async {
        guard let api = store.api, !folder.isEmpty else { return }
        do { trees = try await api.get(Worktrees.self, "/dev/worktrees" + API.query(["folder": folder])); error = "" } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }

    // ---- taking away
    private struct Answer: Decodable { @L var note: String }
    private func drop(_ x: Worktree, _ more: [String: Any]) async throws -> String {
        guard let api = store.api else { return "" }
        return try await api.post(Answer.self, "/dev/dropworktree", ["folder": folder, "path": x.path].merging(more) { a, _ in a }).note
    }
    private func ask(_ id: String) { asking = id; branchToo = false; unsaved = [:]; notes = [:]; done.text = "" }
    private func remove(_ x: Worktree, sure: Bool = false) {
        busy = x.path; notes[x.path] = nil
        Task {
            do {
                let note = try await drop(x, x.gone ? ["forget": true] : ["sure": sure, "branch": branchToo])
                asking = ""; done = ([x.gone ? "Git has forgotten \(x.name)." : "\(x.name) is in the Trash.", note].filter { !$0.isEmpty }.joined(separator: " "), false)
            } catch let e as Trouble where e.status == 412 { unsaved[x.path] = e.text } catch { asking = ""; notes[x.path] = error.localizedDescription }
            if unsaved[x.path] == nil || asking.isEmpty { await read() }
            busy = ""
        }
    }
    private func removeAll(_ list: [Worktree]) {
        busy = "all"
        Task {
            var stayed: [String] = []
            for x in list { do { _ = try await drop(x, [:]) } catch { stayed.append("\(x.name) stayed. \(error.localizedDescription)") } }
            asking = ""; done = ((["\(plural(list.count - stayed.count, "worktree")) moved to the Trash."] + stayed).joined(separator: "\n"), !stayed.isEmpty)
            await read()
            busy = ""
        }
    }
    @ViewBuilder private func all(_ list: [Worktree]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if asking == "all" {
                Text("Remove \(list.count == 1 ? "this worktree" : "these \(list.count) worktrees")? \(list.map(\.name).joined(separator: ", "))").font(reading(16, .semibold)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                Hint("\(list.count == 1 ? "Its folder goes" : "Their folders go") to the Trash with everything in \(list.count == 1 ? "it" : "them"), and git takes \(list.count == 1 ? "it" : "them") off its list. Branches stay. \(Self.ignored)")
                yes(busy == "all" ? "Removing" : "Yes, remove \(list.count == 1 ? "it" : "all \(list.count)")") { removeAll(list) }
            } else {
                Button("Remove all finished (\(list.count))") { ask("all") }.buttonStyle(.pixel).disabled(!busy.isEmpty)
                Hint("Finished: nothing in it has changed, it has no commits that are not in \(base), and no agent is there.")
            }
        }
    }
    private static let ignored = "Files that git ignores, such as .env, go along. You can get them back from the Trash until you empty it."
    private func yes(_ label: String, _ act: @escaping () -> Void) -> some View {
        HStack(spacing: 10) {
            Button(label, action: act).buttonStyle(.pixel(.bad, small: true))
            Button("Keep \(asking == "all" ? "them" : "it")") { asking = "" }.buttonStyle(.pixel(.plain, small: true))
        }.disabled(!busy.isEmpty)
    }

    // ---- one of them
    private func row(_ x: Worktree) -> some View {
        let t = store.theme!
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text(x.name).font(reading(16, .semibold)).fixedSize(horizontal: false, vertical: true)
                        ForEach(marks(x), id: \.0) { m in Label(m.0, systemImage: m.1).font(reading(13, .semibold)).fixedSize() }
                    }
                    Text((x.path as NSString).abbreviatingWithTildeInPath).font(.system(size: 12, design: .monospaced)).foregroundStyle(Color(t.muted)).lineLimit(1).truncationMode(.middle).help(x.path)
                    Text(([x.branch.isEmpty ? "Not on a branch, at \(x.head)" : "On \(x.branch)", x.at > 0 ? "last commit: \(when(x.at))" : "no commit yet"]).joined(separator: ", ")).font(reading(14)).foregroundStyle(Color(t.muted)).fixedSize(horizontal: false, vertical: true)
                    if !holds(x).isEmpty { Text(holds(x)).font(reading(14)).fixedSize(horizontal: false, vertical: true) }
                    ForEach(x.who.filter { !x.why.hasPrefix("\($0.name) ") }, id: \.id) { p in Label("\(p.name) \(p.busy ? "is at work here" : "rests here")", systemImage: p.busy ? "person.fill" : "person").font(reading(14)).fixedSize(horizontal: false, vertical: true) }
                    Hint(x.main ? "" : x.why)
                }.frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
                if x.why.isEmpty && asking != x.path { Button(x.gone ? "Forget it" : "Remove") { ask(x.path) }.buttonStyle(.pixel(.plain, small: true)).disabled(!busy.isEmpty).accessibilityLabel("\(x.gone ? "Forget" : "Remove") \(x.name)") }
            }
            if asking == x.path { question(x) }
            Outcome(notes[x.path] ?? "", bad: true)
        }.padding(12).background(Color(t.bg))
    }
    private func marks(_ x: Worktree) -> [(String, String)] {
        [x.main ? ("The repository’s own folder, always stays", "house") : nil, x.finished ? ("Finished", "checkmark") : nil, x.locked ? ("Locked", "lock") : nil, x.gone ? ("Its folder is gone", "questionmark.folder") : nil].compactMap { $0 }
    }
    // What would be missed. "Not in main" and never "not merged": a pull request that was squashed leaves its commits outside too.
    private func holds(_ x: Worktree) -> String {
        let out = [x.changed.map { $0 > 0 ? "\(plural($0, "file")) changed" : "nothing changed" } ?? "",
                   x.main && x.branch == trees?.base ? "" : x.ahead.map { $0 > 0 ? "\(plural($0, "commit")) not in \(base)" : "all commits are in \(base)" } ?? "",
                   x.unpushed.map { $0 > 0 ? "\(plural($0, "commit")) not pushed anywhere" : "" } ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")
        return out.prefix(1).uppercased() + out.dropFirst()
    }
    @ViewBuilder private func question(_ x: Worktree) -> some View {
        if x.gone {
            Text("Forget \(x.name)? Git takes it off its list, and nothing else changes.\(x.branch.isEmpty ? "" : " The branch \(x.branch) stays.") If the folder is only on a disk that is not plugged in, keep it.").font(reading(15)).fixedSize(horizontal: false, vertical: true)
            yes(busy == x.path ? "Forgetting it" : "Yes, forget it") { remove(x) }
        } else if let more = unsaved[x.path] {
            Outcome(more, bad: true)
            yes(busy == x.path ? "Removing it" : "Remove it with the changes") { remove(x, sure: true) }
        } else {
            Text("Remove \(x.name)? Its folder goes to the Trash with everything in it, and git takes it off its list.\(x.branch.isEmpty ? "" : branchToo ? " The branch \(x.branch) is deleted too: all its commits are in \(base)." : " The branch \(x.branch) stays, with its commits.")\(x.who.isEmpty ? "" : " Whoever rests here keeps their chat, but cannot go on in this folder.")").font(reading(15)).fixedSize(horizontal: false, vertical: true)
            Hint("Files that are not committed, and those that git ignores, such as .env, go along. You can get them back from the Trash until you empty it.")
            if !x.branch.isEmpty && x.branch != trees?.base && x.ahead == 0 { Check(label: "Also delete the branch \(x.branch)", on: branchToo, disabled: !busy.isEmpty) { branchToo = $0 } }
            yes(busy == x.path ? "Removing it" : "Yes, remove it") { remove(x) }
        }
    }
}
