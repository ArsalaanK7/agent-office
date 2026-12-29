// Search everything: the app's own screens, the agents here, open files and terminals, and what was said in every chat.
import SwiftUI

private struct Found: Decodable {
    struct Terminal: Decodable, Equatable { let id: String; @L var title: String; @L var folder: String; @L var text: String }
    struct Chat: Decodable, Equatable { let id: String; @L var provider: String; @L var label: String; @L var name: String; @L var project: String; @L var updatedAt: Double; @L var removed: Bool; @L var who: String; @L var text: String }
    @L var items: [Chat]; @L var terminals: [Terminal]; @L var byName: [String]; @L var stopped: String; @L var back: Double
}
private struct Hit: Identifiable { let id: String, group: String, title: String; var quiet = "", text = "", provider = "", symbol = ""; let act: () -> Void }

private func has(_ text: String, _ words: [String]) -> Bool { words.allSatisfy { text.range(of: $0, options: .caseInsensitive) != nil } }
// Some of the text around the first word that is in it, on one line.
private func around(_ text: String, _ words: [String]) -> String {
    let flat = text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    let hit = words.compactMap { flat.range(of: $0, options: .caseInsensitive)?.lowerBound }.min() ?? flat.startIndex, from = flat.index(hit, offsetBy: -60, limitedBy: flat.startIndex) ?? flat.startIndex
    return (from > flat.startIndex ? "…" : "") + flat[from...].prefix(220)
}
// The first line with every word in it, and where its first word is.
private func line(_ words: [String], in text: NSString) -> (text: String, at: NSRange)? {
    var from = 0
    while from < text.length {
        let at = text.range(of: words[0], options: .caseInsensitive, range: NSRange(location: from, length: text.length - from))
        guard at.location != NSNotFound else { return nil }
        let whole = text.lineRange(for: at), line = text.substring(with: whole)
        if has(line, words) { return (line, at) }
        from = NSMaxRange(whole)
    }
    return nil
}

struct SearchSheet: View {
    @Environment(Store.self) var store
    @State private var query = ""
    @State private var files: [Hit] = [] // read when a letter is typed, not each time this is drawn
    @State private var found: (query: String, all: Found)?
    @State private var trouble = ""
    @State private var bringing: Found.Chat? // on its way back to the office, to be opened there
    @State private var at = 0
    @State private var over: String?
    @FocusState private var focus: Bool
    private var asked: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var words: [String] { asked.split(whereSeparator: \.isWhitespace).map(String.init) }
    private var now: Found? { found?.query == asked ? found?.all : nil }
    private var hits: [Hit] { let words = words, now = now; return words.isEmpty ? [] : screens(words) + agents(words) + files + (now.map { terminals($0) + chats($0) } ?? []) }

    var body: some View {
        let t = store.theme!, words = words, now = now, hits = hits, says = status(hits.count, now)
        VStack(alignment: .leading, spacing: 0) {
            SheetHead(title: "Search")
            VStack(alignment: .leading, spacing: 8) {
                TextField("", text: $query).faded("Screens, agents, files, terminals and chats", query.isEmpty).textFieldStyle(.plain).font(reading(18)).padding(.horizontal, 12).frame(minHeight: 44).focused($focus).modifier(Boxed(focused: focus)).accessibilityLabel("Search everything")
                    // Asked for again: the box does not always notice that results came in after its last letter.
                    .onSubmit { let hits = self.hits; if hits.indices.contains(at) { hits[at].act() } }
                    .onKeyPress(.downArrow) { move(1); return .handled }.onKeyPress(.upArrow) { move(-1); return .handled }
                if trouble.isEmpty { Hint(says) } else { Outcome(trouble, bad: true) }
            }.padding(.horizontal, 20).padding(.bottom, 8)
            ScrollViewReader { reader in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(hits.enumerated()), id: \.element.id) { i, h in
                            if i == 0 || hits[i - 1].group != h.group { Text(h.group).font(t.head(12)).foregroundStyle(Color(t.muted)).padding(EdgeInsets(top: 14, leading: 12, bottom: 6, trailing: 12)).accessibilityAddTraits(.isHeader) }
                            row(h, i == at, words)
                        }
                        if let by = now?.byName, !by.isEmpty { Hint("Chats in \(by.map { store.harness($0)?.label ?? $0 }.formatted(.list(type: .and))) are found by name only.").padding(EdgeInsets(top: 10, leading: 12, bottom: 0, trailing: 12)) }
                    }.padding(EdgeInsets(top: 0, leading: 8, bottom: 16, trailing: 8))
                }.onChange(of: at) { _, now in if hits.indices.contains(now) { reader.scrollTo(hits[now].id) } }
            }
        }.frame(width: 700, height: 620)
            .onAppear { focus = true }
            .onChange(of: query) { _, _ in at = 0; trouble = ""; bringing = nil; files = words.isEmpty ? [] : openFiles(words) }
            .onChange(of: says) { _, now in if !now.hasPrefix("Searching") && !now.isEmpty { AccessibilityNotification.Announcement(now).post() } }
            .onChange(of: store.agent(bringing?.id) != nil) { _, here in if here, let c = bringing { leave { store.openChat(c.id) } } }
            // A new letter ends the search before it, here and in the engine, so an older answer never comes last.
            .task(id: asked) {
                guard asked.count > 1, let api = store.api else { return }
                try? await Task.sleep(for: .milliseconds(200))
                guard !Task.isCancelled else { return }
                do { let all = try await api.get(Found.self, "/search" + API.query(["q": asked])); if !Task.isCancelled { found = (asked, all) } } catch { if !Task.isCancelled { trouble = error.localizedDescription } }
            }
    }
    private func status(_ n: Int, _ now: Found?) -> String {
        if let c = bringing { return "Bringing back \(c.name)" }
        if words.isEmpty { return "Several words find only what has all of them. Arrow keys move, Return opens, Escape closes." }
        if asked.count < 2 { return "Type one more letter to search terminals and chats too." }
        guard let now else { return "Searching terminals and chats" }
        let rest = now.stopped == "hits" ? " There may be more chats than these. Add a word to narrow it down." : now.stopped == "time" ? " This took long, so chats from before \(when(now.back)) were not read. Try a longer word." : ""
        return n == 0 ? "Nothing found.\(rest.isEmpty ? " Check the spelling, or use fewer words." : rest)" : plural(n, "result") + (rest.isEmpty ? "" : ".\(rest)")
    }
    private func move(_ by: Int) {
        let hits = hits
        guard !hits.isEmpty else { return }
        at = max(0, min(at + by, hits.count - 1))
        AccessibilityNotification.Announcement("\(hits[at].title), \(hits[at].group)").post()
    }
    private func leave(_ act: () -> Void) { store.sheet = nil; act() }

    // ---- what there is
    private func screens(_ words: [String]) -> [Hit] {
        func group(_ name: String, _ symbol: String, _ tabs: [(id: String, label: String)], _ go: @escaping (String) -> Void) -> [Hit] { tabs.filter { has("\($0.label) \(name)", words) }.map { x in Hit(id: "\(name) \(x.id)", group: "Screens", title: x.label, quiet: name, symbol: symbol) { go(x.id) } } }
        return group("Side panel", "sidebar.right", Panel.tabs) { id in leave { store.show(id) } } + group("Settings", "gearshape.fill", SettingsSheet.tabs) { store.sheet = .settings($0) } + group("Developer room", "hammer.fill", DevRoom.tabs) { id in leave { store.openDev(tab: id) } }
    }
    private func fits(_ a: Agent, _ words: [String]) -> Bool { has([a.title, a.name, a.project, a.git?.branch ?? "", clean(a.line)].joined(separator: "\n"), words) }
    private func agents(_ words: [String]) -> [Hit] {
        store.agents.filter { fits($0, words) }.map { a in
            Hit(id: "agent \(a.id)", group: "Agents in the office", title: a.title, quiet: [a.project, a.git.map { "on \($0.branch)" } ?? "", a.statusText].filter { !$0.isEmpty }.joined(separator: ", "), text: around(clean(a.line), words), provider: a.provider) { leave { store.go(a.id) } }
        }
    }
    private func openFiles(_ words: [String]) -> [Hit] {
        Shelf.all.compactMap { f in
            let hit = line(words, in: f.box.text as NSString)
            return hit == nil && !has(f.path, words) ? nil : Hit(id: "file \(f.id)", group: "Open files", title: lastPart(f.path), quiet: "\(f.path) in \(lastPart(f.place.folder))", text: hit.map { around($0.text, words) } ?? "", symbol: "doc.text") { leave { Shelf.show(f, hit?.at, store) } }
        }
    }
    private func terminals(_ now: Found) -> [Hit] { now.terminals.map { x in Hit(id: "terminal \(x.id)", group: "Open terminals", title: x.title, quiet: lastPart(x.folder), text: x.text, symbol: "terminal") { leave { store.openTerminal(TerminalOrder(folder: x.folder, show: x.id)) } } } }
    private func chats(_ now: Found) -> [Hit] {
        // One that is here and was found by its name is already among the agents.
        now.items.filter { c in !c.text.isEmpty || store.agent(c.id).map { !fits($0, words) } ?? true }.map { c in
            Hit(id: "chat \(c.id)", group: "Chats", title: c.name, quiet: [store.agent(c.id) != nil ? "In the office" : c.removed ? "Removed" : "", c.project, c.label, when(c.updatedAt)].filter { !$0.isEmpty }.joined(separator: ", "), text: c.text.isEmpty ? "" : "\(c.who == "you" ? "You" : "Agent"): \(c.text)", provider: c.provider) { open(c) }
        }
    }
    private func open(_ c: Found.Chat) {
        if store.agent(c.id) != nil { return leave { store.openChat(c.id) } }
        guard bringing != c else { return }
        bringing = c; trouble = ""
        Task { do { try await store.api?.call("POST", "/history/\(API.part(c.id))/activate") } catch { if bringing == c { bringing = nil; trouble = error.localizedDescription } } }
    }

    private func row(_ h: Hit, _ on: Bool, _ words: [String]) -> some View {
        let t = store.theme!
        return Button(action: h.act) {
            HStack(alignment: .top, spacing: 12) {
                Group { if h.provider.isEmpty { Image(systemName: h.symbol).font(.system(size: 15)).foregroundStyle(Color(t.muted)).accessibilityHidden(true) } else { MarkView(provider: h.provider) } }.frame(width: 28, height: 24)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline, spacing: 12) { Text(h.title).lineLimit(1).layoutPriority(1); Spacer(minLength: 0); Text(h.quiet).font(reading(14)).foregroundStyle(Color(t.muted)).lineLimit(1).truncationMode(.middle) }
                    if !h.text.isEmpty { Text(marked(h.text, words)).font(reading(14)).foregroundStyle(Color(t.muted)).lineLimit(2).multilineTextAlignment(.leading) }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }.padding(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12)).background(Color(on || over == h.id ? t.panel2 : .clear)).overlay(alignment: .leading) { if on { Color(t.accent).frame(width: 4) } }.contentShape(Rectangle())
        }.buttonStyle(.plain).onHover { over = $0 ? h.id : over == h.id ? nil : over }.accessibilityAddTraits(on ? .isSelected : [])
    }
    // The words that were looked for stand out by weight, not only by colour.
    private func marked(_ text: String, _ words: [String]) -> AttributedString {
        var out = AttributedString(text)
        for w in words {
            var from = out.startIndex
            while let r = out[from...].range(of: w, options: .caseInsensitive) { out[r].font = reading(14, .bold); out[r].foregroundColor = Color(store.theme.ink); from = r.upperBound }
        }
        return out
    }
}
