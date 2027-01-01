// The whole conversation of one agent, with everything one can do to it, over the scene.
import SwiftUI

// What was read of one chat, and where the user was in it.
@MainActor @Observable final class ChatLog {
    private static var kept: [ChatLog] = [] // the last few, so that going back and forth is quick
    static func of(_ id: String) -> ChatLog {
        let log = kept.first { $0.id == id } ?? ChatLog(id)
        kept.removeAll { $0 === log }
        kept.append(log)
        if kept.count > 4 { kept.removeFirst() }
        return log
    }
    let id: String
    let place = ListPlace()
    private(set) var page: LogPage?
    private(set) var list: [Turn] = []
    private(set) var heads: Set<String> = [] // turns that say who speaks: not the same one twice in a row
    private(set) var error = ""
    private(set) var olderError = ""
    private(set) var older = false
    var opened: Set<String> = []
    @ObservationIgnored private var wanted = ""
    @ObservationIgnored private var done = ""
    @ObservationIgnored private var reading = false
    init(_ id: String) { self.id = id }

    private func ask(_ api: API, _ before: String? = nil) async throws -> LogPage { try await api.get(LogPage.self, "/agents/\(API.part(id))/log\(before.map { "?before=\(API.part($0))" } ?? "")") }
    private func take(_ now: LogPage) {
        page = now
        list = turns(now.items)
        var last = ""
        heads = Set(list.filter { t in defer { if t.who != "tool" { last = t.who } }; return t.who != "tool" && t.who != last }.map(\.id))
    }
    // `key` says what the engine knew when this was asked. Asked again while it reads, it reads once more.
    func read(_ api: API?, _ key: String) {
        wanted = key
        guard let api, !reading else { return }
        reading = true
        Task {
            while done != wanted {
                let key = wanted
                do {
                    let now = join(page, try await ask(api))
                    if page != nil, !place.end, now.items.last != page?.items.last { place.news = true }
                    if now.items != page?.items || now.before != page?.before { take(now) }
                    error = ""
                } catch { self.error = error.localizedDescription }
                done = key
            }
            reading = false
        }
    }
    func readOlder(_ api: API?) {
        guard let api, !older, olderError.isEmpty, let before = page?.before else { return }
        older = true
        Task {
            do { let p = try await ask(api, before); if let now = page, now.before == before { take(LogPage(items: p.items + now.items, before: p.before)) } } catch {
                olderError = error.localizedDescription
                Task { try? await Task.sleep(for: .seconds(5)); olderError = "" }
            }
            older = false
        }
    }
}

struct ChatView: View {
    @Environment(Store.self) var store
    let id: String
    @State private var last: Agent?
    var body: some View {
        if let a = (store.agent(id) ?? last).map(store.current) {
            let t = store.theme!, log = ChatLog.of(id)
            GeometryReader { g in
                VStack(spacing: 0) {
                    head(a)
                    Color(t.panel2).frame(height: 2)
                    Log(log: log, name: a.label, busy: a.isBusy ? a.statusText : "").overlay(alignment: .bottom) {
                        if !log.place.end { Button(log.place.news ? "New messages below" : "Jump to latest") { log.place.news = false; log.place.end = true }.buttonStyle(.pixel(log.place.news ? .go : .plain, small: true)).padding(.bottom, 12) }
                    }
                    Color(t.panel2).frame(height: 2)
                    Capped(most: g.size.height * 0.6) { VStack(alignment: .leading, spacing: 12) { ReviewCard(agent: a); TalkBox(agent: a, chat: true); HStack(spacing: 24) { PermissionSwitch(agent: a).fixedSize(); EffortSwitch(agent: a).fixedSize() } }.frame(maxWidth: Comfort.shared.chatWidth).frame(maxWidth: .infinity).padding(EdgeInsets(top: 12, leading: 24, bottom: 14, trailing: 24)) }
                }
            }
            .onChange(of: a, initial: true) { _, now in
                if !now.gone { last = now; log.read(store.api, "\(now.updatedAt) \(store.said)") }
            }
            // The user has just said something: show it, at the end.
            .onChange(of: store.said) { _, n in log.place.end = true; log.place.news = false; log.read(store.api, "\(a.updatedAt) \(n)") }
            .accessibilityElement(children: .contain).accessibilityLabel("Chat")
        }
    }
    // In one row while that leaves the name some room, else the buttons stand over it.
    private func head(_ a: Agent) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 14) { BackButton { store.chat = nil }; about(a).frame(minWidth: 300); tools(a) }
            VStack(alignment: .leading, spacing: 8) { HStack(spacing: 14) { BackButton { store.chat = nil }; Spacer(minLength: 0); tools(a) }; about(a) }
        }.padding(.horizontal, 20).padding(.vertical, 8)
    }
    private func tools(_ a: Agent) -> some View {
        HStack(spacing: 14) {
            StatusChip(agent: a).fixedSize()
            IconButton(symbol: "textformat.size", label: "Text size and chat width") { store.sheet = .settings("look") }
            Opener(agent: a).fixedSize()
        }
    }
    private func about(_ a: Agent) -> some View {
        HStack(spacing: 14) {
            SpriteView(who: store.who(a), height: 44)
            VStack(alignment: .leading, spacing: 4) {
                NamePlate(agent: a, lines: 1)
                HStack(spacing: 8) {
                    let place = Hint([a.project, a.git.map { "on \($0.branch)" } ?? "", usedText(a.used)].filter { !$0.isEmpty }.joined(separator: ", ")).help(a.folder ?? "")
                    MarkView(provider: a.provider, harness: a.harness)
                    ViewThatFits(in: .horizontal) { HStack(spacing: 10) { Hint(a.runs); place }; VStack(alignment: .leading, spacing: 2) { Hint(a.runs); place } }.lineLimit(1)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
struct BackButton: View {
    let act: () -> Void
    var body: some View { Button(action: act) { HStack(spacing: 8) { Image(systemName: "chevron.left").font(.system(size: 14, weight: .black)); Text("Back").fixedSize() } }.buttonStyle(.pixel).help("Back to the office (Escape)") }
}

private struct Log: View {
    @Environment(Store.self) var store
    let log: ChatLog, name: String, busy: String
    var body: some View {
        let turns = Dictionary(log.list.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), t = store.theme!, store = store, heads = log.heads
        let failed = log.error.isEmpty ? log.olderError : log.error
        let top = !failed.isEmpty ? failed : log.page == nil ? "Loading" : log.list.isEmpty ? "Nothing has been said yet." : log.older ? "Loading what was said before" : log.page?.before == nil ? "This is where the chat begins." : ""
        LongList(ids: [" top"] + log.list.map(\.id) + (busy.isEmpty ? [] : [" busy"]), label: "Conversation", place: log.place, most: Comfort.shared.chatWidth, nearTop: { log.readOlder(store.api) }) { id in
            Group {
                if let turn = turns[id] { TurnRow(turn: turn, name: name, head: heads.contains(id), log: log) }
                else if id == " busy" { HStack(spacing: 12) { Dots(colour: t.muted).accessibilityHidden(true); Text(busy) }.font(reading(15)).foregroundStyle(Color(t.muted)).padding(.bottom, 6) }
                else { Text(top).font(reading(15)).foregroundStyle(Color(failed.isEmpty ? t.muted : t.bad)).frame(maxWidth: .infinity).padding(.top, 14) }
            }.padding(.bottom, 20)
                .environment(store).foregroundStyle(Color(t.ink)).tint(Color(t.accent))
        }
    }
}
// Three dots that come one by one, moved by the system: drawing them again and again here would keep 40 MB for the graphics chip in use.
private struct Dots: NSViewRepresentable {
    let colour: NSColor
    func makeNSView(context: Context) -> NSView {
        let v = NSView()
        v.wantsLayer = true
        for i in 0..<3 {
            let dot = CALayer()
            dot.frame = CGRect(x: i * 10, y: 0, width: 6, height: 6); dot.cornerRadius = 3
            v.layer?.addSublayer(dot)
            guard !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { continue }
            let come = CAKeyframeAnimation(keyPath: "opacity")
            (come.values, come.calculationMode, come.duration, come.repeatCount, come.isRemovedOnCompletion) = ((0..<4).map { $0 > i ? 1 : 0 }, .discrete, 1.2, .infinity, false)
            dot.add(come, forKey: "come")
        }
        return v
    }
    func updateNSView(_ v: NSView, context: Context) { v.layer?.sublayers?.forEach { $0.backgroundColor = colour.cgColor } }
    func sizeThatFits(_ p: ProposedViewSize, nsView: NSView, context: Context) -> CGSize? { CGSize(width: 26, height: 6) }
}
private struct TurnRow: View {
    @Environment(Store.self) var store
    let turn: Turn, name: String, head: Bool, log: ChatLog
    var body: some View {
        let t = store.theme!, you = turn.who == "you"
        if turn.who == "tool" { steps } else {
            VStack(alignment: .leading, spacing: 6) {
                if head { HStack(alignment: .firstTextBaseline, spacing: 12) { Text(you ? "You" : name).font(reading(14, .semibold)); if let at = turn.at, at > 0 { Text(when(at)).font(reading(13)).foregroundStyle(Color(t.muted)) } } }
                Prose(turn.items[0].text, place: store.place(of: store.agent(store.chat)))
                let pictures = turn.items[0].pictures ?? []
                ForEach(Array(pictures.enumerated()), id: \.offset) { _, p in PictureView(picture: p, named: pictures.count > 1).id(p.path) }
            }.padding(.horizontal, you ? 16 : 0).padding(.vertical, you ? 12 : 0).background(Color(you ? t.panel2 : t.panel)).overlay(alignment: .leading) { if you { Color(t.accent).frame(width: 4) } }
                .padding(.leading, you ? 96 : 0).frame(maxWidth: .infinity, alignment: you ? .trailing : .leading)
        }
    }
    private func toggle(_ keys: [String], _ on: Bool) { if on { log.opened.insert(keys[0]) } else { log.opened.subtract(keys) } }
    private var steps: some View {
        // Older steps can join in front of these, so any of them keeps it open.
        let t = store.theme!, keys = turn.items.map { "all \($0.id)" }, flipped = !log.opened.isDisjoint(with: keys), open = flipped != Comfort.shared.steps
        return VStack(alignment: .leading, spacing: 0) {
            Line(open: open, act: { toggle(keys, !flipped) }) {
                HStack(alignment: .firstTextBaseline, spacing: 10) { Text(plural(turn.items.count, "step")).fontWeight(.semibold).fixedSize(); Text(turn.items.last!.text.components(separatedBy: "\n")[0]).lineLimit(1).truncationMode(.tail) }
            }
            if open {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(turn.items, id: \.id) { i in
                        let on = log.opened.contains(i.id), detail = i.detail ?? ""
                        Line(open: on, act: detail.isEmpty ? nil : { toggle([i.id], !on) }) { Text(i.text).multilineTextAlignment(.leading) }
                        if on && !detail.isEmpty { Sideways(rich: Rich.code(detail, size: 12 * Comfort.shared.text, colour: t.ink), tall: 280, back: t.bg).padding(.bottom, 8).accessibilityElement(children: .contain).accessibilityLabel("Details") }
                    }
                }.padding(.leading, 20).overlay(alignment: .leading) { Color(t.panel2).frame(width: 2) }.padding(.leading, 3)
            }
        }.font(reading(14)).foregroundStyle(Color(t.muted))
    }
}
// A picture from an agent, under its words. A click opens it in Preview, at its full size.
private struct PictureView: View {
    private static let kept: NSCache<NSString, NSImage> = { let c = NSCache<NSString, NSImage>(); c.countLimit = 12; return c }() // so that a row that comes back has its height at once
    @Environment(Store.self) var store
    let picture: Picture, named: Bool
    @State private var read: NSImage?
    @State private var failed = false
    var body: some View {
        let name = picture.name.isEmpty ? "Image" : picture.name, soft = Color(store.theme.muted)
        VStack(alignment: .leading, spacing: 4) {
            if let image = read ?? Self.kept.object(forKey: picture.path as NSString), image.size.width > 0, image.size.height > 0 {
                Button(action: open) { Image(nsImage: image).resizable().scaledToFit().border(Color(store.theme.panel2), width: 2) }.buttonStyle(.plain)
                    .frame(maxWidth: min(image.size.width, 640 * image.size.width / image.size.height)).help("Open in Preview").accessibilityLabel("\(name). Open in Preview")
                if named { Text(name).font(reading(13)).foregroundStyle(soft) }
            } else { Text(failed ? "\(name) cannot be shown. Its file is gone or is no image: \(picture.path)" : "Loading \(name)").font(reading(14)).foregroundStyle(soft).textSelection(.enabled) }
        }.padding(.top, 6).task {
            let path = picture.path
            let data = await Task.detached { () -> Data? in
                let file = URL(fileURLWithPath: path).resolvingSymlinksInPath()
                guard let v = try? file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]), v.isRegularFile == true, v.fileSize ?? 0 < 50 << 20 else { return nil }
                return try? Data(contentsOf: file)
            }.value
            if let image = data.flatMap(NSImage.init(data:)) { Self.kept.setObject(image, forKey: path as NSString); read = image } else { failed = true }
        }
    }
    // Always Preview: the file is an agent's, and another app could run what is in it.
    private func open() {
        guard let preview = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Preview") else { return }
        NSWorkspace.shared.open([URL(fileURLWithPath: picture.path)], withApplicationAt: preview, configuration: NSWorkspace.OpenConfiguration())
    }
}
// A line that opens what is under it. Without `act` there is nothing under it.
private struct Line<Label: View>: View {
    @Environment(Store.self) var store
    let open: Bool, act: (() -> Void)?
    @ViewBuilder let label: Label
    @State private var over = false
    var body: some View {
        Button { act?() } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Image(systemName: "arrowtriangle.right.fill").font(.system(size: 9)).rotationEffect(.degrees(open ? 90 : 0)).opacity(act == nil ? 0 : 1)
                label
            }.foregroundStyle(Color(over && act != nil ? store.theme.ink : store.theme.muted)).padding(.vertical, 7).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(act == nil).onHover { over = $0 }.accessibilityValue(act == nil ? "" : open ? "Open" : "Closed")
    }
}
