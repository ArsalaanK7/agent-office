// A change side by side: what was there on the left, what is there now on the right, both sides of a block kept level.
import AppKit
import SwiftUI

struct SideRow: Equatable { var old: DiffLine?, now: DiffLine?, mark: Character = " " }
// A run of removed lines and the run of added lines after it are one block, the shorter side padded.
func sideRows(_ lines: [DiffLine]) -> [SideRow] {
    var out: [SideRow] = [], i = 0
    while i < lines.count {
        let l = lines[i]
        if l.kind == .same || l.kind == .gap { out.append(SideRow(old: l, now: l)); i += 1; continue }
        var dels: [DiffLine] = [], adds: [DiffLine] = []
        while i < lines.count, lines[i].kind == .del { dels.append(lines[i]); i += 1 }
        while i < lines.count, lines[i].kind == .add { adds.append(lines[i]); i += 1 }
        let mark: Character = dels.isEmpty ? "+" : adds.isEmpty ? "-" : "~"
        for n in 0..<max(dels.count, adds.count) { out.append(SideRow(old: n < dels.count ? dels[n] : nil, now: n < adds.count ? adds[n] : nil, mark: mark)) }
    }
    return out
}
// What differs inside a changed pair, in UTF-16 units: all but the common start and end.
func differs(_ a: String, _ b: String) -> (NSRange, NSRange) {
    let x = Array(a.utf16), y = Array(b.utf16), n = min(x.count, y.count)
    var from = 0, end = 0
    while from < n, x[from] == y[from] { from += 1 }
    while end < n - from, x[x.count - 1 - end] == y[y.count - 1 - end] { end += 1 }
    // Never half of a letter that takes two units.
    if from > 0, UTF16.isLeadSurrogate(x[from - 1]) { from -= 1 }
    if end > 0, UTF16.isTrailSurrogate(x[x.count - end]) { end -= 1 }
    return (NSRange(location: from, length: x.count - from - end), NSRange(location: from, length: y.count - from - end))
}

@MainActor final class SidesText {
    let lines: [DiffLine], theme: String
    let left: NSAttributedString, middle: NSAttributedString, right: NSAttributedString, height: CGFloat, bands: [(y: CGFloat, height: CGFloat, colour: NSColor)]
    init(_ lines: [DiffLine], _ t: Theme) {
        (self.lines, theme) = (lines, t.id)
        let rows = sideRows(lines), tall = Rich.tall(12), thin: CGFloat = 9
        let l = NSMutableAttributedString(), m = NSMutableAttributedString(), r = NSMutableAttributedString()
        let ink = Rich.mono(12, t.ink), quiet = Rich.mono(12, t.muted), colour: [Character: NSColor] = ["+": t.good, "-": t.bad, "~": t.accent]
        let small = NSMutableParagraphStyle(); small.minimumLineHeight = thin; small.maximumLineHeight = thin
        var bands: [(y: CGFloat, height: CGFloat, colour: NSColor)] = [], y: CGFloat = 0, last: Character = " "
        // One line has to stay one line. shortcut: a line past 4000 letters is cut, raise it when someone needs to read one.
        func plain(_ d: DiffLine?) -> String {
            guard let d, d.kind != .gap else { return "" }
            let s = d.text.utf8.count > 4000 ? d.text.prefix(4000) + " …" : d.text
            return String(String.UnicodeScalarView(s.unicodeScalars.map { $0 != "\t" && CharacterSet.newlines.contains($0) ? " " : $0 }))
        }
        func number(_ n: Int) -> String { let s = n > 0 ? String(n) : ""; return String(repeating: " ", count: max(0, 5 - s.count)) + s }
        for (i, row) in rows.enumerated() {
            let gap = row.old?.kind == .gap, end = i == rows.count - 1 ? "" : "\n"
            if gap && i == 0 { continue }
            var a = ink, mid = quiet, c = ink
            if gap { a[.paragraphStyle] = small; mid = a; c = a; bands.append((y + thin / 2 - 1, 2, t.panel2)) }
            let old = plain(row.old), now = plain(row.now), from = (l.length, r.length)
            // An empty last line would have no height of its own.
            l.append(NSAttributedString(string: (end.isEmpty && old.isEmpty ? " " : old) + end, attributes: a))
            r.append(NSAttributedString(string: (end.isEmpty && now.isEmpty ? " " : now) + end, attributes: c))
            if gap { m.append(NSAttributedString(string: " " + end, attributes: mid)) } else {
                m.append(NSAttributedString(string: "\(number(row.old?.old ?? 0)) ", attributes: quiet))
                m.append(NSAttributedString(string: String(row.mark), attributes: colour[row.mark].map { Rich.mono(12, $0) } ?? quiet))
                m.append(NSAttributedString(string: " \(number(row.now?.now ?? 0))" + end, attributes: quiet))
            }
            if row.mark == "~", row.old != nil, row.now != nil {
                let (p, q) = differs(old, now)
                l.addAttribute(.backgroundColor, value: t.accent.withAlphaComponent(0.35), range: NSRange(location: from.0 + p.location, length: p.length))
                r.addAttribute(.backgroundColor, value: t.accent.withAlphaComponent(0.35), range: NSRange(location: from.1 + q.location, length: q.length))
            }
            let h = gap ? thin : tall
            if let k = colour[row.mark] { if last == row.mark { bands[bands.count - 1].height += h } else { bands.append((y, h, k.withAlphaComponent(0.16))) } }
            last = row.mark
            y += h
        }
        (left, middle, right, height, self.bands) = (l, m, r, y, bands)
    }
}

struct SidesView: View {
    let lines: [DiffLine], path: String
    @Environment(Store.self) var store
    @MainActor private final class Kept { var text: SidesText? }
    @State private var kept = Kept()
    private var text: SidesText {
        if let k = kept.text, k.theme == store.theme.id, k.lines == lines { return k }
        let now = SidesText(lines, store.theme)
        kept.text = now
        return now
    }
    var body: some View {
        let x = text, edge = Color(store.theme.panel2)
        HStack(alignment: .top, spacing: 0) {
            SideColumn(text: x.left, height: x.height).accessibilityElement(children: .contain).accessibilityLabel("Before, \(path)")
            edge.frame(width: 2)
            SideColumn(text: x.middle, height: x.height, fills: false).fixedSize().allowsHitTesting(false).accessibilityElement(children: .contain).accessibilityLabel("Line numbers. Plus is added, minus is removed, a wave is changed")
            edge.frame(width: 2)
            SideColumn(text: x.right, height: x.height).accessibilityElement(children: .contain).accessibilityLabel("After, \(path)")
        }.background(SideBands(text: x)).padding(.vertical, 4)
    }
}
// Like Sideways, but with TextKit 1: the newer one lays thousands of lines out again and again while the page scrolls.
private struct SideColumn: NSViewRepresentable {
    let text: NSAttributedString, height: CGFloat
    var fills = true
    func makeNSView(context: Context) -> ColumnScroll { ColumnScroll() }
    func updateNSView(_ v: ColumnScroll, context: Context) { v.show(text) }
    func sizeThatFits(_ p: ProposedViewSize, nsView: ColumnScroll, context: Context) -> CGSize? {
        nsView.show(text)
        return CGSize(width: fills ? min(max(p.width ?? 700, 1), 4000) : nsView.wide, height: height)
    }
}
private final class ColumnScroll: NSScrollView {
    let words = WordsView.make(true)
    private(set) var wide: CGFloat = 0
    private var shown: NSAttributedString?
    init() {
        super.init(frame: .zero)
        (hasHorizontalScroller, autohidesScrollers, scrollerStyle, borderType, drawsBackground, verticalScrollElasticity) = (true, true, .overlay, .noBorder, false, .none)
        words.textContainerInset = NSSize(width: 4, height: 0)
        words.textContainer!.widthTracksTextView = false; words.textContainer!.size = NSSize(width: 1e6, height: 1e7)
        documentView = words
    }
    required init?(coder: NSCoder) { nil }
    func show(_ text: NSAttributedString) {
        guard shown !== text else { return }
        shown = text
        words.show(text)
        words.layoutManager!.ensureLayout(for: words.textContainer!)
        wide = ceil(words.layoutManager!.usedRect(for: words.textContainer!).width) + 8
        needsLayout = true
    }
    override func layout() {
        super.layout()
        words.frame = NSRect(x: 0, y: 0, width: max(bounds.width, wide), height: bounds.height)
    }
    // Up and down belongs to the page around it.
    override func scrollWheel(with e: NSEvent) { if abs(e.scrollingDeltaY) > abs(e.scrollingDeltaX) { nextResponder?.scrollWheel(with: e) } else { super.scrollWheel(with: e) } }
}
// Plain layers of one colour, as in DevGit.swift: a drawing this high would take a picture of its own size.
private struct SideBands: NSViewRepresentable {
    let text: SidesText
    func makeNSView(context: Context) -> SideBandsView { SideBandsView() }
    func updateNSView(_ v: SideBandsView, context: Context) { if v.text !== text { v.text = text; v.needsLayout = true } }
}
private final class SideBandsView: NSView {
    var text: SidesText?
    override init(frame: NSRect) { super.init(frame: frame); layer = CALayer(); wantsLayer = true }
    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override func layout() {
        super.layout()
        guard let text, let layer else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        layer.isGeometryFlipped = true
        layer.sublayers = text.bands.map { b in
            let l = CALayer()
            l.backgroundColor = b.colour.cgColor
            l.frame = CGRect(x: 0, y: b.y, width: bounds.width, height: b.height)
            return l
        }
        CATransaction.commit()
    }
}
