// The text of agents, laid out. Every run of paragraphs is one text of the system's, so that one can select across them, and only the part that shows is drawn.
import AppKit
import SwiftUI

struct Prose: View {
    @Environment(Store.self) var store
    let text: String
    var size: CGFloat = 16
    var place: Place? // where a path in the text is looked up; without one a file is only code
    init(_ text: String, size: CGFloat = 16, place: Place? = nil) { self.text = text; self.size = size; self.place = place }
    var body: some View {
        let t = store.theme!, size = self.size * Comfort.shared.text, laid = Laid.of(text, size, t, folder: place?.folder), store = store
        let open: OpenPath? = place.map { p in { store.openPath(p, $0, $1) } }
        VStack(alignment: .leading, spacing: (size * 0.7).rounded()) {
            ForEach(Array(laid.pieces.enumerated()), id: \.offset) { _, p in
                switch p {
                case .words(let r): Words(rich: r, open: open)
                case .quote(let r): Words(rich: r, open: open).padding(.leading, 14).overlay(alignment: .leading) { Color(t.muted).frame(width: 3) }
                case .code(let r): Sideways(rich: r, tall: 420, back: t.bg, open: open).accessibilityElement(children: .contain).accessibilityLabel("Code")
                case .table(let r): Sideways(rich: r, inset: .zero, fills: false, open: open).accessibilityElement(children: .contain).accessibilityLabel("Table")
                case .line: Color(t.panel2).frame(height: 2).accessibilityHidden(true)
                }
            }
        }
    }
}

// Reading and measuring a text once is enough, however often it scrolls by.
@MainActor private final class Laid {
    enum Piece { case words(Rich), quote(Rich), code(Rich), table(Rich), line }
    let pieces: [Piece]
    init(_ pieces: [Piece]) { self.pieces = pieces }
    private static let kept: NSCache<NSString, Laid> = { let c = NSCache<NSString, Laid>(); c.countLimit = 150; return c }()
    static func of(_ text: String, _ size: CGFloat, _ t: Theme, folder: String?) -> Laid {
        let key = "\(t.id) \(size) \(folder ?? "") \(text)" as NSString
        if let old = kept.object(forKey: key) { return old }
        let now = Laid(read(text, Ink(size: size, t: t, folder: folder)))
        kept.setObject(now, forKey: key)
        return now
    }
    private static func read(_ text: String, _ ink: Ink) -> [Piece] {
        var out: [Piece] = [], run = NSMutableAttributedString()
        func flush() { if run.length > 0 { run.deleteCharacters(in: NSRange(location: run.length - 1, length: 1)); out.append(.words(Rich(run))); run = NSMutableAttributedString() } }
        for b in blocks(text) {
            switch b {
            case .text(let s): run.append(ink.block(s))
            case .head(let s): run.append(ink.block(s, bold: true, before: ink.size * 0.3))
            case .list(let items):
                let marks = marks(items), wide = marks.map { ($0 as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: ink.size)]).width }.max() ?? 0
                for (i, m) in zip(items.indices, marks) { run.append(ink.item(items[i], m, wide: wide, last: i == items.count - 1)) }
            case .quote(let s): flush(); let q = Ink(size: ink.size, t: ink.t, folder: ink.folder, colour: ink.t.muted).block(s); q.deleteCharacters(in: NSRange(location: q.length - 1, length: 1)); out.append(.quote(Rich(q)))
            case .code(let s): flush(); out.append(.code(Rich.code(s, size: ink.size * 0.85, colour: ink.t.ink)))
            case .table(let head, let sides, let rows): flush(); out.append(.table(ink.table(head, sides, rows)))
            case .line: flush(); out.append(.line)
            }
        }
        flush()
        return out
    }
}

@MainActor private struct Ink {
    let size: CGFloat, t: Theme, folder: String? // where paths are looked up, nil where a file is only code
    var colour: NSColor? = nil
    func line(_ text: String, bold: Bool = false) -> NSMutableAttributedString {
        let out = NSMutableAttributedString(), plain = NSFont.systemFont(ofSize: size, weight: bold ? .bold : .regular), colour = colour ?? t.ink
        for p in inline(text) {
            var a: [NSAttributedString.Key: Any] = [.font: plain, .foregroundColor: colour]
            switch p.kind {
            case .text: break
            case .code, .file:
                a[.font] = NSFont.monospacedSystemFont(ofSize: size * 0.88, weight: bold ? .semibold : .regular); a[.backgroundColor] = t.bg
                if p.kind == .file && folder != nil { a[.link] = officeLink("officefile", p.href, p.line); a[.toolTip] = p.href }
            case .bold: a[.font] = NSFont.systemFont(ofSize: size, weight: .semibold)
            case .slanted: a[.font] = NSFontManager.shared.convert(plain, toHaveTrait: .italicFontMask)
            case .gone: a[.strikethroughStyle] = NSUnderlineStyle.single.rawValue
            case .link: a[.link] = URL(string: p.href); a[.toolTip] = p.href
            case .picture:
                let web = p.href.hasPrefix("http:") || p.href.hasPrefix("https:"), path = p.href.hasPrefix("/") ? p.href : folder.map { "\($0)/\(p.href)" }
                a[.link] = web ? URL(string: p.href) : path.flatMap { officeLink("officepicture", $0) }; a[.toolTip] = p.href
                out.append(camera(colour, a))
            }
            out.append(NSAttributedString(string: p.text, attributes: a))
        }
        return out
    }
    // The sign in front of a picture's name, as large as the words.
    private func camera(_ colour: NSColor, _ a: [NSAttributedString.Key: Any]) -> NSAttributedString {
        let icon = NSTextAttachment(), look = NSImage.SymbolConfiguration(pointSize: size * 0.85, weight: .semibold).applying(.init(paletteColors: [colour]))
        icon.image = NSImage(systemSymbolName: "camera.fill", accessibilityDescription: "Image")?.withSymbolConfiguration(look)
        if let s = icon.image?.size { icon.bounds = CGRect(x: 0, y: (NSFont.systemFont(ofSize: size).capHeight - s.height) / 2, width: s.width, height: s.height) }
        let out = NSMutableAttributedString(attachment: icon)
        out.append(NSAttributedString(string: "\u{a0}")) // stays with the name
        out.addAttributes(a, range: NSRange(location: 0, length: out.length))
        return out
    }
    // A block ends with a line end. Only its last line has room under it.
    func block(_ text: String, bold: Bool = false, before: CGFloat = 0, after: CGFloat? = nil, style: ((NSMutableParagraphStyle, Int) -> Void)? = nil) -> NSMutableAttributedString {
        let out = NSMutableAttributedString(), lines = text.components(separatedBy: "\n")
        for (i, l) in lines.enumerated() {
            let one = line(l, bold: bold), p = NSMutableParagraphStyle()
            p.lineSpacing = (size * 0.3).rounded()
            if i == 0 { p.paragraphSpacingBefore = before }
            if i == lines.count - 1 { p.paragraphSpacing = (after ?? size * 0.7).rounded() }
            style?(p, i)
            one.append(NSAttributedString(string: "\n", attributes: [.font: NSFont.systemFont(ofSize: size)]))
            one.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: one.length))
            out.append(one)
        }
        return out
    }
    func item(_ i: Item, _ mark: String, wide: CGFloat, last: Bool) -> NSAttributedString {
        let at = CGFloat(min(i.deep, 8)) * size * 0.6 + size * 0.4, to = at + max(size * 1.1, wide + size * 0.5)
        return block("\(mark)\t\(i.text)", after: last ? nil : size * 0.3) { p, line in (p.firstLineHeadIndent, p.headIndent, p.tabStops) = (line == 0 ? at : to, to, [NSTextTab(textAlignment: .left, location: to)]) }
    }
    // As wide as its cells need. Where that is too much they share the room, and wrap, the way a browser does it.
    func table(_ head: [String], _ sides: [String], _ rows: [[String]]) -> Rich {
        let n = head.count, all = ([head] + rows).enumerated().map { r, row in (0..<n).map { line($0 < row.count ? row[$0] : "", bold: r == 0) } }
        let most = (0..<n).map { c in all.map { ceil($0[c].size().width) + 1 }.max()! }
        let least = (0..<n).map { c in min(most[c], 220, all.flatMap { row in row[c].string.split(separator: " ").map { ceil((String($0) as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: .bold)]).width) + 6 } }.max() ?? 20) }
        return Rich(old: true) { width in
            let room = width - CGFloat(n) * 21 - 1, sum = most.reduce(0, +), small = least.reduce(0, +), more = sum > small ? min(1, max(0, (room - small) / (sum - small))) : 1
            let grid = NSTextTable(), out = NSMutableAttributedString()
            (grid.numberOfColumns, grid.collapsesBorders, grid.hidesEmptyCells) = (n, true, false)
            let widths = (0..<n).map { least[$0] + (most[$0] - least[$0]) * more }
            for (r, row) in all.enumerated() {
                for (c, cell) in row.enumerated() {
                    let b = NSTextTableBlock(table: grid, startingRow: r, rowSpan: 1, startingColumn: c, columnSpan: 1), p = NSMutableParagraphStyle()
                    b.setContentWidth(widths[c], type: .absoluteValueType)
                    b.setWidth(1, type: .absoluteValueType, for: .border); b.setBorderColor(t.muted)
                    b.setWidth(10, type: .absoluteValueType, for: .padding)
                    for e in [NSRectEdge.minY, .maxY] { b.setWidth(5, type: .absoluteValueType, for: .padding, edge: e) }
                    if r == 0 { b.backgroundColor = t.bg }
                    (p.textBlocks, p.lineSpacing, p.alignment) = ([b], (size * 0.2).rounded(), c < sides.count && sides[c] == "right" ? .right : c < sides.count && sides[c] == "center" ? .center : .left)
                    let one = NSMutableAttributedString(attributedString: cell)
                    one.append(NSAttributedString(string: "\n", attributes: [.font: NSFont.systemFont(ofSize: size)]))
                    one.addAttribute(.paragraphStyle, value: p, range: NSRange(location: 0, length: one.length))
                    out.append(one)
                }
            }
            return (out, widths.reduce(0, +) + CGFloat(n) * 21 + 1)
        }
    }
}

// ---- texts and how large they are
@MainActor final class Rich {
    typealias Fit = (text: NSAttributedString, size: CGSize)
    let old: Bool // tables need the older kind of text view
    private let make: (CGFloat) -> (NSAttributedString, CGFloat) // the text for a width, and the width it is laid out in
    private var fits: [CGFloat: Fit] = [:]
    init(old: Bool = false, _ make: @escaping (CGFloat) -> (NSAttributedString, CGFloat)) { self.old = old; self.make = make }
    convenience init(_ text: NSAttributedString) { let text = text.copy() as! NSAttributedString; self.init { (text, $0) } }
    convenience init(lines: NSAttributedString) { self.init { _ in (lines, 1e6) } } // never wraps
    private static let codes: NSCache<NSString, Rich> = { let c = NSCache<NSString, Rich>(); c.countLimit = 60; return c }()
    static func code(_ text: String, size: CGFloat, colour: NSColor) -> Rich {
        let key = "\(size) \(colour) \(text)" as NSString
        if let old = codes.object(forKey: key) { return old }
        let all = NSMutableAttributedString(string: text, attributes: mono(size, colour))
        linkify(all)
        let now = Rich(lines: all)
        codes.setObject(now, forKey: key)
        return now
    }
    static func mono(_ size: CGFloat, _ colour: NSColor) -> [NSAttributedString.Key: Any] {
        let font = NSFont.monospacedSystemFont(ofSize: size, weight: .regular), p = NSMutableParagraphStyle()
        p.minimumLineHeight = tall(size); p.maximumLineHeight = tall(size); p.tabStops = []; p.defaultTabInterval = font.maximumAdvancement.width * 4
        return [.font: font, .foregroundColor: colour, .paragraphStyle: p]
    }
    var text: NSAttributedString { make(700).0 } // where it is the same at every width
    static func tall(_ size: CGFloat) -> CGFloat { (size * 1.5).rounded() }

    func fit(_ width: CGFloat) -> Fit {
        if let f = fits[width] { return f }
        let (text, w) = make(width), f = (text, old ? Self.older(text, w) : Self.newer(text, w))
        if fits.count > 6 { fits = [:] } // a window that is being resized
        fits[width] = f
        return f
    }
    private static let storage = NSTextContentStorage(), manager: NSTextLayoutManager = {
        let m = NSTextLayoutManager(), c = NSTextContainer()
        c.lineFragmentPadding = 0; m.textContainer = c; storage.addTextLayoutManager(m)
        return m
    }()
    private static func newer(_ text: NSAttributedString, _ width: CGFloat) -> CGSize {
        manager.textContainer!.size = CGSize(width: width, height: 0)
        storage.textStorage!.setAttributedString(text)
        defer { storage.textStorage!.setAttributedString(NSAttributedString()) }
        manager.ensureLayout(for: manager.documentRange)
        let r = manager.usageBoundsForTextContainer
        return CGSize(width: ceil(r.maxX), height: ceil(r.maxY))
    }
    private static func older(_ text: NSAttributedString, _ width: CGFloat) -> CGSize {
        let s = NSTextStorage(attributedString: text), m = NSLayoutManager(), c = NSTextContainer(size: CGSize(width: width, height: 1e6))
        c.lineFragmentPadding = 0; m.addTextContainer(c); s.addLayoutManager(m)
        m.ensureLayout(for: c)
        return CGSize(width: width, height: ceil(m.usedRect(for: c).maxY - m.extraLineFragmentRect.height))
    }
}

// A file or a picture in a text is a link of our own, which nothing outside this app ever opens.
typealias OpenPath = (String, Int) -> Void
private func officeLink(_ scheme: String, _ path: String, _ line: Int = 0) -> URL? {
    var c = URLComponents()
    (c.scheme, c.queryItems) = (scheme, [URLQueryItem(name: "path", value: path), URLQueryItem(name: "line", value: String(line))])
    return c.url
}
// Always Preview: the file is an agent's, and another app could run what is in it.
@MainActor func openPicture(_ path: String) {
    let file = URL(fileURLWithPath: path).resolvingSymlinksInPath()
    guard (try? file.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true, let preview = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Preview") else {
        let box = NSAlert()
        (box.messageText, box.informativeText) = ("This image cannot be opened.", "Its file is gone: \(path)")
        box.runModal()
        return
    }
    NSWorkspace.shared.open([file], withApplicationAt: preview, configuration: NSWorkspace.OpenConfiguration())
}
// Makes the web addresses in a text of a program clickable.
func linkify(_ s: NSMutableAttributedString) { for (r, url) in webLinks(s.string) { s.addAttribute(.link, value: url, range: r) } }
let linkLook: [NSAttributedString.Key: Any] = [.underlineStyle: NSUnderlineStyle.single.rawValue, .cursor: NSCursor.pointingHand]

final class WordsView: NSTextView {
    var openPath: OpenPath?
    override func clicked(onLink link: Any, at: Int) {
        guard let url = link as? URL else { return }
        if let scheme = url.scheme, ["officefile", "officepicture"].contains(scheme), let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems, let path = q.first?.value {
            if scheme == "officepicture" { openPicture(path) } else { openPath?(path, Int(q.last?.value ?? "") ?? 0) }
        }
        else if ["http", "https"].contains(url.scheme) { super.clicked(onLink: link, at: at) }
    }
    static func make(_ old: Bool) -> WordsView {
        let v = WordsView(usingTextLayoutManager: !old)
        (v.isEditable, v.isSelectable, v.drawsBackground, v.textContainerInset, v.isVerticallyResizable, v.isHorizontallyResizable) = (false, true, false, .zero, false, false)
        v.textContainer!.lineFragmentPadding = 0
        v.linkTextAttributes = linkLook
        return v
    }
    // Tab goes from control to control, not from paragraph to paragraph.
    override var canBecomeKeyView: Bool { false }
    private var shown: NSAttributedString?
    func show(_ text: NSAttributedString) { if shown !== text { shown = text; textStorage!.setAttributedString(text) } }
    // Lines above the part that shows would only be guessed, and what stands under them would be off.
    override func setFrameSize(_ s: NSSize) { super.setFrameSize(s); if let m = textLayoutManager { m.ensureLayout(for: m.documentRange) } }
}
// Text that wraps, as wide as it needs to be.
struct Words: NSViewRepresentable {
    let rich: Rich
    var open: OpenPath? = nil
    func makeNSView(context: Context) -> WordsView { .make(rich.old) }
    func updateNSView(_ v: WordsView, context: Context) { v.openPath = open; v.show(rich.text) }
    func sizeThatFits(_ p: ProposedViewSize, nsView: WordsView, context: Context) -> CGSize? {
        let w = min(max(p.width ?? 700, 1), 4000), s = rich.fit(w).size
        return CGSize(width: s.width > w * 0.9 ? w : s.width + 1, height: s.height)
    }
}
// Text that scrolls sideways where it does not fit, and past `tall` also up and down.
struct Sideways: NSViewRepresentable {
    let rich: Rich
    var tall = CGFloat.infinity, back: NSColor? = nil, inset = NSSize(width: 14, height: 12), fills = true
    var open: OpenPath? = nil
    func makeNSView(context: Context) -> SideScroll { SideScroll(rich.old) }
    func updateNSView(_ v: SideScroll, context: Context) {
        v.words.openPath = open
        v.words.textContainerInset = inset
        v.drawsBackground = back != nil
        if let back { v.backgroundColor = back }
        if v.rich !== rich { v.rich = rich; v.fitted = 0; v.needsLayout = true }
    }
    func sizeThatFits(_ p: ProposedViewSize, nsView: SideScroll, context: Context) -> CGSize? {
        let w = min(max(p.width ?? 700, 1), 4000), s = rich.fit(max(1, w - inset.width * 2)).size
        return CGSize(width: fills ? w : min(w, s.width + inset.width * 2), height: min(tall, s.height + inset.height * 2))
    }
}
final class SideScroll: NSScrollView {
    let words: WordsView
    var rich: Rich?, fitted: CGFloat = 0
    init(_ old: Bool) {
        words = .make(old)
        super.init(frame: .zero)
        (hasHorizontalScroller, hasVerticalScroller, autohidesScrollers, scrollerStyle, borderType, horizontalScrollElasticity, verticalScrollElasticity) = (true, true, true, .overlay, .noBorder, .none, .none)
        words.textContainer!.widthTracksTextView = false
        documentView = words
    }
    required init?(coder: NSCoder) { nil }
    override func layout() {
        super.layout()
        guard let rich, bounds.width > 0, bounds.width != fitted else { return }
        fitted = bounds.width
        let i = words.textContainerInset, f = rich.fit(max(1, bounds.width - i.width * 2))
        words.textContainer!.size = NSSize(width: rich.old ? f.size.width : 1e6, height: 1e6)
        words.show(f.text)
        words.frame = NSRect(x: 0, y: 0, width: max(bounds.width, f.size.width + i.width * 2), height: max(bounds.height, f.size.height + i.height * 2))
    }
    // Up and down belongs to the page around it, unless there is more to see in here.
    override func scrollWheel(with e: NSEvent) {
        let up = e.scrollingDeltaY > 0, y = contentView.bounds.minY, rest = words.frame.height - contentView.bounds.height
        if abs(e.scrollingDeltaY) > abs(e.scrollingDeltaX), rest < 1 || (up ? y <= 0 : y >= rest) { nextResponder?.scrollWheel(with: e) } else { super.scrollWheel(with: e) }
    }
}
