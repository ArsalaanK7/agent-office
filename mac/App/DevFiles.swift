// A simple editor for the files of the place the developer room shows.
import AppKit
import SwiftUI

private struct Listing: Decodable, Equatable { @L var root: String; @L var files: [String]; @L var more: Int; @L var changed: [String: String] }
private struct OnDisk: Decodable { var text: String?; var version: String?; @L var note: String }
private struct Saved: Decodable { let version: String }
private struct Both: Decodable { @L var diff: String; @L var note: String }
private let unshown = ["large": "This file is too large to open here.", "binary": "This is not a text file, so it cannot be opened here."]

// One file that is open. What was typed lives in its text view until the file is closed.
@MainActor @Observable final class OpenFile: Identifiable {
    nonisolated let id = UUID()
    let path: String
    @ObservationIgnored var place: Place // where it is read and saved: the folder itself once that is known, so that it can be saved after its agent has left
    var guest = false      // it came from another folder's shelf
    @ObservationIgnored let box: CodeBox
    @ObservationIgnored private var saved = ""
    private(set) var version: String? // nil: not read yet
    var dirty = false
    var note = ""          // why there is no text
    var said = ""
    var bad = false
    var conflict = false   // someone else changed it since it was read
    var saving = false
    var compare = false
    var goTo = 0           // a line to jump to once the text shows
    var lines: [DiffLine]? // both sides against the last commit
    var sidesNote = ""
    var loaded: Bool { version != nil }
    func jump() {
        if goTo > 0 { box.go(to: goTo); goTo = 0 }
    }
    init(_ path: String, _ place: Place) {
        self.path = path; self.place = place
        box = CodeBox(path: path)
        box.changed = { [weak self] in self?.check() }
    }
    private func check() { let now = !(box.view.textStorage!.mutableString as NSString).isEqual(to: saved); if now != dirty { dirty = now }; if said == "Saved." && now { said = "" } }
    private func tell(_ s: String, _ bad: Bool = false) { said = s; self.bad = bad }
    private func take(_ text: String, _ version: String) {
        let at = box.view.selectedRange().location
        saved = text; self.version = version; box.text = text
        box.view.setSelectedRange(NSRange(location: min(at, box.view.textStorage!.length), length: 0))
        dirty = false; conflict = false; note = ""
    }
    // Reads the file again. Unsaved text is never replaced unless `theirs` says so.
    func read(_ api: API?, theirs: Bool = false) async {
        guard let api else { return }
        do {
            let now = try await api.get(OnDisk.self, "/dev/file" + API.query(place.json.merging(["path": path]) { a, _ in a }))
            guard theirs || !dirty else { return }
            if let text = now.text, let v = now.version { if theirs || v != version { take(text, v); tell("") } else if bad { tell("") } } else { note = unshown[now.note] ?? "This file cannot be opened here." }
        } catch { tell(error.localizedDescription, true) }
    }
    @discardableResult func save(_ api: API?, force: Bool = false) async -> Bool {
        guard let api, let version, !saving else { return false }
        saving = true; defer { saving = false }
        let text = String(box.text)
        var body: [String: Any] = place.json.merging(["path": path, "text": text, "version": version]) { a, _ in a }
        if force { body["force"] = true }
        do {
            let got = try await api.post(Saved.self, "/dev/save", body)
            self.version = got.version; saved = text; conflict = false; check()
            tell("Saved.")
            if compare { await sides(api) }
            return true
        } catch {
            conflict = (error as? Trouble)?.status == 412
            tell(error.localizedDescription, true)
            return false
        }
    }
    func sides(_ api: API?) async {
        guard let api else { return }
        do {
            let got = try await api.get(Both.self, "/dev/sides" + API.query(place.json.merging(["path": path]) { a, _ in a }))
            let text = got.diff
            lines = await Task.detached { diffs(text).values.first ?? [] }.value
            sidesNote = unshown[got.note] ?? (lines?.isEmpty == true ? "Nothing differs from the last commit." : "")
        } catch { lines = []; sidesNote = ""; tell(error.localizedDescription, true) }
    }
}

struct TreeRow: Identifiable, Equatable { let path: String, name: String, depth: Int, folder: Bool; var id: String { folder ? path + "/" : path } }
// The folders and files of a listing, ready to be shown as far as folders are open.
struct Tree {
    private var folders: [String: [String]] = [:], files: [String: [String]] = [:]
    private(set) var marked: Set<String> = [] // folders that hold a change
    init(_ paths: [String] = [], changed: [String] = []) {
        var seen: Set<String> = []
        for p in paths {
            var at = p.lastIndex(of: "/")
            files[at.map { String(p[..<$0]) } ?? "", default: []].append(p)
            while let i = at {
                let folder = String(p[..<i])
                if !seen.insert(folder).inserted { break }
                at = folder.lastIndex(of: "/")
                folders[at.map { String(folder[..<$0]) } ?? "", default: []].append(folder)
            }
        }
        for p in changed { var s = p[...]; while let i = s.lastIndex(of: "/") { s = s[..<i]; marked.insert(String(s)) } }
    }
    func rows(_ open: Set<String>) -> [TreeRow] {
        var out: [TreeRow] = []
        func add(_ folder: String, _ depth: Int) {
            for f in (folders[folder] ?? []).sorted() { out.append(TreeRow(path: f, name: lastPart(f), depth: depth, folder: true)); if open.contains(f) { add(f, depth + 1) } }
            for f in files[folder] ?? [] { out.append(TreeRow(path: f, name: lastPart(f), depth: depth, folder: false)) }
        }
        add("", 0)
        return out
    }
}
// Every word typed has to be in the path. A name that starts with them comes first, then one that holds them, then the shorter path.
func matches(_ query: String, _ paths: [(path: String, low: String)]) -> [String] {
    let words = query.lowercased().split { $0 == " " || $0 == "/" }.map(String.init), whole = query.lowercased().trimmingCharacters(in: .whitespaces)
    guard !words.isEmpty else { return [] }
    var out: [(rank: Int, length: Int, path: String)] = []
    for p in paths where words.allSatisfy({ p.low.range(of: $0, options: .literal) != nil }) {
        let name = p.low[(p.low.lastIndex(of: "/").map { p.low.index(after: $0) } ?? p.low.startIndex)...]
        out.append((name.hasPrefix(whole) ? 0 : words.allSatisfy { name.contains($0) } ? 1 : 2, p.low.utf8.count, p.path))
    }
    return out.sorted { ($0.rank, $0.length, $0.path) < ($1.rank, $1.length, $1.path) }.map(\.path)
}

// What is open for one place. It outlives the view, so nothing typed is lost by looking elsewhere.
@MainActor @Observable final class Shelf {
    private static var kept: [String: Shelf] = [:]
    static func of(_ place: Place) -> Shelf { let k = place.agent ?? place.folder; let s = kept[k] ?? Shelf(place); kept[k] = s; return s }
    static var all: [OpenFile] { kept.values.flatMap(\.files).sorted { ($0.path, $0.place.folder) < ($1.path, $1.place.folder) } }
    static var unsaved: [OpenFile] { all.filter(\.dirty) }
    // Opens the room at a file that is open somewhere. Where the room would not stay at the file's own place (see `settle` there), the file comes along.
    static func show(_ f: OpenFile, _ at: NSRange?, _ store: Store) {
        guard var place = kept.values.first(where: { s in s.files.contains { $0 === f } })?.place else { return }
        if !store.team(place.folder).contains(where: { $0.id == place.agent }), place.agent != nil || store.dev?.folder != place.folder { place.agent = store.first(place.folder) }
        let s = of(place)
        if s.files.contains(where: { $0 === f }) { s.current = f.id } else { s.bring(f) }
        place.tab = "files"
        (store.chat, store.selected, store.dev) = (nil, nil, place)
        // Once it is in the window: before that there is nothing to scroll.
        if let at { Task { try? await Task.sleep(for: .milliseconds(100)); if NSMaxRange(at) <= f.box.view.textStorage!.length { f.box.view.setSelectedRange(at); f.box.view.scrollRangeToVisible(at) } } }
    }
    @ObservationIgnored private let place: Place
    private init(_ place: Place) { self.place = place }
    // Unsaved files on other shelves: of another folder, or of an agent that is no longer here.
    var elsewhere: [OpenFile] { Self.kept.values.filter { $0 !== self }.flatMap(\.files).filter(\.dirty).sorted { ($0.path, $0.place.folder) < ($1.path, $1.place.folder) } }
    func bring(_ f: OpenFile) { for s in Self.kept.values where s !== self { s.close(f) }; f.guest = true; files.append(f); current = f.id }
    fileprivate var list: Listing?
    var files: [OpenFile] = []
    var current: UUID?
    var error = ""
    var missed = ""       // why a file named in a text did not open
    var query = "" { didSet { if query != oldValue { find() } } }
    var found: [String] = []
    var openFolders: Set<String> = [] { didSet { rows = tree.rows(openFolders) } }
    var rows: [TreeRow] = []
    var tree = Tree()
    var hidden: Bool?      // nil: the tree hides where there is little room
    var naming = false
    var name = ""
    var nameNote = ""
    var closing: OpenFile?
    @ObservationIgnored private var lows: [(path: String, low: String)] = []
    var file: OpenFile? { files.first { $0.id == current } }
    func open(_ path: String) {
        let f = files.first { $0.path == path && !$0.guest } ?? OpenFile(path, list.map { Place(folder: $0.root) } ?? place)
        if !files.contains(where: { $0 === f }) { files.append(f) }
        current = f.id
    }
    // A path as an agent wrote it: the engine knows which file of this place it means.
    func show(_ api: API?, _ place: Place, _ path: String, _ line: Int) async {
        struct Found: Decodable { let path: String }
        missed = ""
        do {
            guard let found = try await api?.get(Found.self, "/dev/find" + API.query(place.json.merging(["path": path]) { a, _ in a })) else { return }
            open(found.path)
            if line > 0 { file?.compare = false; file?.goTo = line }
        } catch { missed = error.localizedDescription }
    }
    func close(_ f: OpenFile) {
        guard let i = files.firstIndex(where: { $0 === f }) else { return }
        files.remove(at: i)
        if current == f.id { current = files.isEmpty ? nil : files[min(i, files.count - 1)].id }
    }
    func find() { found = matches(query, lows) }
    func load(_ api: API?, _ place: Place) async {
        guard let api else { return }
        do {
            let now = try await api.get(Listing.self, "/dev/files" + API.query(place.json))
            error = ""
            for f in files where !f.guest { f.place = Place(folder: now.root) }
            guard now != list else { return }
            let changed = Array(now.changed.keys)
            let made = await Task.detached { (Tree(now.files, changed: changed), now.files.map { (path: $0, low: $0.lowercased()) }) }.value
            let first = list == nil
            (tree, lows, list) = (made.0, made.1, now)
            if first && now.files.count <= 50 { openFolders = Set(now.files.flatMap { p in p.indices.filter { p[$0] == "/" }.map { String(p[..<$0]) } }) } else { rows = tree.rows(openFolders) }
            find()
        } catch is CancellationError {} catch let e { if !Task.isCancelled { error = e.localizedDescription } }
    }
    func create(_ api: API?, _ place: Place) async {
        let path = name.trimmingCharacters(in: .whitespaces)
        guard let api, !path.isEmpty else { nameNote = "Type a name for the file first."; return }
        do {
            try await api.call("POST", "/dev/save", place.json.merging(["path": path, "text": "", "version": ""]) { a, _ in a })
            naming = false; name = ""; nameNote = ""
            open(path)
            await load(api, place)
        } catch { nameNote = error.localizedDescription }
    }
}

struct FilesTab: View {
    @Environment(Store.self) var store
    let place: Place
    @FocusState private var naming: Bool
    var body: some View {
        if place.folder.isEmpty { Hint("No folder to show yet. Start an agent in a folder first.").padding(20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading) } else {
            let s = Shelf.of(place), t = store.theme!
            GeometryReader { g in
                let hidden = s.hidden ?? (g.size.width < 600)
                HStack(spacing: 0) {
                    if !hidden { side(s, t).frame(width: min(260, g.size.width * 0.45)); Color(t.panel2).frame(width: 2) }
                    main(s, t, hidden).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                }
            }
            // Again when the agent has done something.
            .task(id: "\(place.agent ?? place.folder) \(store.agent(place.agent)?.updatedAt ?? 0)") { await s.load(store.api, place) }
            .confirmationDialog("Close \(s.closing.map { lastPart($0.path) } ?? "") without saving?", isPresented: Binding(get: { s.closing != nil }, set: { if !$0 { s.closing = nil } }), presenting: s.closing) { f in
                Button("Save and close") { Task { if await f.save(store.api) { s.close(f) } else { s.current = f.id } } }
                Button("Close without saving", role: .destructive) { s.close(f) }
                Button("Cancel", role: .cancel) {}
            } message: { _ in Text("What you typed and did not save will be lost.") }
        }
    }

    // ---- the tree
    private func side(_ s: Shelf, _ t: Theme) -> some View {
        @Bindable var s = s
        return VStack(alignment: .leading, spacing: 8) {
            LineField(label: "Search files", placeholder: "Search files", text: $s.query) { if let p = s.found.first { s.open(p) } }.padding(.horizontal, 10).padding(.top, 10)
            HStack(spacing: 14) {
                Button("New file") { s.naming = true }.buttonStyle(.quiet)
                Button("Look again") { Task { await s.load(store.api, place) } }.buttonStyle(.quiet)
            }.padding(.horizontal, 10)
            if s.naming {
                VStack(alignment: .leading, spacing: 8) {
                    LineField(label: "Name of the new file, with its folders", placeholder: "src/name.js", text: $s.name) { Task { await s.create(store.api, place) } }.focused($naming).onAppear { naming = true }
                    HStack(spacing: 10) {
                        Button("Create") { Task { await s.create(store.api, place) } }.buttonStyle(.pixel(.plain, small: true))
                        Button("Cancel") { s.naming = false; s.nameNote = "" }.buttonStyle(.quiet)
                    }
                    Outcome(s.nameNote, bad: true)
                }.padding(.horizontal, 10)
            }
            Outcome(s.error, bad: true).padding(.horizontal, 10)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if s.query.isEmpty { ForEach(s.rows) { r in row(r, s, t) } } else {
                        ForEach(s.found.prefix(200), id: \.self) { p in row(TreeRow(path: p, name: p, depth: 0, folder: false), s, t) }
                        if s.found.isEmpty { Hint("Nothing matches.").padding(10) } else if s.found.count > 200 { Hint("\(s.found.count - 200) more. Type more to narrow it down.").padding(10) }
                    }
                    if s.list == nil && s.error.isEmpty { Hint("Looking").padding(10) }
                    if let more = s.list?.more, more > 0 { Hint("This folder has more files than are listed here.").padding(10) }
                }
            }
        }
    }
    private func row(_ r: TreeRow, _ s: Shelf, _ t: Theme) -> some View {
        let state = ["new": "New", "added": "Added", "changed": "Changed", "deleted": "Deleted", "conflict": "Conflict"][s.list?.changed[r.path] ?? ""], open = s.openFolders.contains(r.path), dot = r.folder && s.tree.marked.contains(r.path)
        return Button { if r.folder { if open { s.openFolders.remove(r.path) } else { s.openFolders.insert(r.path) } } else { s.open(r.path) } } label: {
            HStack(spacing: 6) {
                Image(systemName: r.folder ? "arrowtriangle.right.fill" : "doc").font(.system(size: r.folder ? 8 : 10)).rotationEffect(.degrees(r.folder && open ? 90 : 0)).frame(width: 12).accessibilityHidden(true)
                Text(r.name).font(.system(size: 13, design: .monospaced)).lineLimit(1).truncationMode(.head).frame(maxWidth: .infinity, alignment: .leading)
                if let state { Text(state).font(reading(12)).foregroundStyle(Color(readable(state == "Conflict" || state == "Deleted" ? t.bad : state == "Changed" ? t.accent : t.good, on: t))).fixedSize() }
                if dot { Text("•").foregroundStyle(Color(readable(t.accent, on: t))).accessibilityLabel("Holds changes") }
            }.padding(.leading, 10 + CGFloat(r.depth) * 14).padding(.trailing, 10).frame(minHeight: 30).background(Color(s.file?.path == r.path && s.file?.guest == false && !r.folder ? t.panel2 : .clear)).contentShape(Rectangle())
        }.buttonStyle(.plain).help(r.path).accessibilityValue(r.folder ? open ? "Open" : "Closed" : "")
    }

    // ---- the open files
    private func main(_ s: Shelf, _ t: Theme, _ hidden: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                IconButton(symbol: "sidebar.left", label: hidden ? "Show files" : "Hide files") { s.hidden = !hidden }
                ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 0) { ForEach(s.files) { f in tab(f, s, t) } } }
            }.background(Color(t.bg))
            let others = s.elsewhere
            if !others.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) { Hint("Not saved yet, in other folders:").fixedSize(); ForEach(others) { f in Button("\(lastPart(f.path)) in \(lastPart(f.place.folder))") { s.bring(f) }.buttonStyle(.quiet).fixedSize().help("\(f.place.folder)/\(f.path)") } }.padding(.horizontal, 14)
                }.frame(height: 34).background(Color(t.panel2))
            }
            Outcome(s.missed, bad: true).padding(.horizontal, 14).padding(.vertical, s.missed.isEmpty ? 0 : 8)
            if let f = s.file { open(f, s, t).id(f.id) } else { Hint("Pick a file on the left to read or change it.").padding(20) }
        }
    }
    private func tab(_ f: OpenFile, _ s: Shelf, _ t: Theme) -> some View {
        let name = lastPart(f.path), twice = s.files.filter { lastPart($0.path) == name }.count > 1, on = s.current == f.id
        return HStack(spacing: 0) {
            Button { s.current = f.id } label: {
                HStack(spacing: 6) {
                    Text(f.guest ? "\(name) in \(lastPart(f.place.folder))" : twice ? f.path : name).font(.system(size: 13, design: .monospaced)).lineLimit(1)
                    if f.dirty { Text("• unsaved").font(reading(12)).foregroundStyle(Color(t.muted)) }
                }.padding(.leading, 12).frame(minHeight: 38).contentShape(Rectangle())
            }.buttonStyle(.plain).help(f.path).accessibilityAddTraits(on ? .isSelected : [])
            Button { if f.dirty { s.closing = f } else { s.close(f) } } label: { Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).frame(width: 28, height: 38).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("Close \(f.path)").help("Close")
        }.background(Color(on ? t.panel : t.bg)).overlay(alignment: .bottom) { if on { Color(t.accent).frame(height: 3) } }
    }
    private func open(_ f: OpenFile, _ s: Shelf, _ t: Theme) -> some View {
        let differs = !f.guest && s.list?.changed[f.path] != nil, compare = f.compare && differs
        return VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                Text(f.guest ? "\(f.place.folder)/\(f.path)" : f.path).font(.system(size: 13, design: .monospaced)).lineLimit(1).truncationMode(.head).help(f.path).textSelection(.enabled)
                let buttons = Group {
                    Button("Save") { Task { if await f.save(store.api) { await s.load(store.api, place) } } }.buttonStyle(.go).disabled(!f.dirty || f.saving)
                    if differs { Choices(label: "How to show the file", options: [Choice(id: "edit", label: "Edit"), Choice(id: "compare", label: "Compare")], value: compare ? "compare" : "edit") { f.compare = $0 == "compare" } }
                    Button("Send to an agent") { hand(f, s) }.buttonStyle(.pixel)
                    if let editor = store.editorName { Button("Open in \(editor)") { openOutside(f) }.buttonStyle(.quiet) }
                }
                ViewThatFits(in: .horizontal) { HStack(spacing: 12) { buttons }.fixedSize(); VStack(alignment: .leading, spacing: 8) { buttons } }
                Outcome(f.said, bad: f.bad)
                if f.conflict {
                    HStack(spacing: 10) {
                        Button("Load theirs") { Task { await theirs(f, s) } }.buttonStyle(.pixel).help("Throws away what you typed here.")
                        Button("Keep mine") { Task { if await f.save(store.api, force: true) { await s.load(store.api, place) } } }.buttonStyle(.pixel(.bad)).help("Saves your text over theirs.")
                    }
                }
                if !f.loaded && f.bad { Button("Try again") { Task { await f.read(store.api) } }.buttonStyle(.pixel) }
            }.padding(EdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14))
            Color(t.panel2).frame(height: 2)
            if compare {
                ScrollView {
                    VStack(alignment: .leading, spacing: 8) {
                        if f.dirty { Hint("This compares what is saved. Save to see what you just typed.").padding(.horizontal, 14) }
                        if let lines = f.lines { if lines.isEmpty { Hint(f.sidesNote).padding(14) } else { SidesView(lines: lines, path: f.path) } } else { Hint("Looking").padding(14) }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.task { await f.sides(store.api) }
            } else if !f.note.isEmpty { Hint(f.note).padding(14) }
            else if f.loaded { CodeHost(box: f.box, theme: t).onAppear { f.box.view.save = { [weak f] in Task { if let f, await f.save(store.api) { await s.load(store.api, place) } } } }.task(id: f.goTo) { if f.goTo > 0, (try? await Task.sleep(for: .milliseconds(100))) != nil { f.jump() } } }
            else if !f.bad { Hint("Looking").padding(14) }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        // Each time the file is shown: what changed on disk comes in, unless there is unsaved text.
        .task { await f.read(store.api) }
    }
    // For a file that was deleted there is nothing of theirs to load, so it is closed.
    private func theirs(_ f: OpenFile, _ s: Shelf) async {
        await f.read(store.api, theirs: true)
        if f.conflict && f.said.hasPrefix("That file is not there") { s.close(f) }
        await s.load(store.api, place)
    }
    private func openOutside(_ f: OpenFile) {
        Task { do { try await store.api?.call("POST", "/dev/openfile", (f.place.json as [String: Any]).merging(["path": f.path, "line": f.box.line] as [String: Any]) { a, _ in a }) } catch { f.said = error.localizedDescription; f.bad = true } }
    }
    private func hand(_ f: OpenFile, _ s: Shelf) {
        let picked = f.box.selected
        store.sheet = .hand(Hand(title: "Send to an agent", text: picked.isEmpty ? f.path : picked, say: picked.isEmpty ? "" : "In \(f.path):", folder: f.place.folder))
    }
}
