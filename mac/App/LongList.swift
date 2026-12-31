// A long list of rows of any height, of which only those near the part that shows exist. A lazy stack guesses the heights, and what one reads then jumps when older rows come in above it.
import AppKit
import SwiftUI

// Where the user is in a list. Kept by whoever wants to come back to it.
@MainActor @Observable final class ListPlace {
    var end = true  // stays with the newest row
    var news = false // rows came in under the part that shows
    @ObservationIgnored fileprivate var at: (id: String, y: CGFloat)? // the first row that shows, and how far it is scrolled past
}
struct LongList<Row: View>: NSViewRepresentable {
    let ids: [String], label: String, place: ListPlace
    var most: CGFloat = 800 // how wide a row may be
    let nearTop: () -> Void
    @ViewBuilder let row: (String) -> Row
    func makeNSView(context: Context) -> LongListView { LongListView(place) }
    func updateNSView(_ v: LongListView, context: Context) {
        _ = place.end
        v.nearTop = nearTop
        if v.most != most { v.most = most; v.needsLayout = true }
        v.setAccessibilityLabel(label)
        v.show(ids) { AnyView(row($0)) }
    }
}
final class LongListView: NSScrollView {
    private typealias Host = NSHostingView<AnyView>
    private final class Page: NSView {
        var order: () -> [Any] = { [] }
        override var isFlipped: Bool { true }
        override var acceptsFirstResponder: Bool { true }
        override func mouseDown(with e: NSEvent) { window?.makeFirstResponder(self) }
        override func keyDown(with e: NSEvent) {
            guard let s = enclosingScrollView, let key = e.specialKey else { return super.keyDown(with: e) }
            let now = s.contentView.bounds, by: CGFloat
            switch key {
            case .upArrow: by = e.modifierFlags.contains(.command) ? -frame.height : -44
            case .downArrow: by = e.modifierFlags.contains(.command) ? frame.height : 44
            case .pageUp: by = 40 - now.height
            case .pageDown: by = now.height - 40
            case .home: by = -frame.height
            case .end: by = frame.height
            default: return super.keyDown(with: e)
            }
            s.contentView.scroll(to: NSPoint(x: 0, y: max(0, min(frame.height - now.height, now.minY + by))))
            s.reflectScrolledClipView(s.contentView)
        }
        override func accessibilityChildren() -> [Any]? { NSAccessibility.unignoredChildren(from: order()) }
    }
    private let page = Page(), place: ListPlace
    private var ids: [String] = [], tops: [CGFloat] = [], heights: [String: CGFloat] = [:], stale: Set<String> = [], hosts: [String: Host] = [:], width: CGFloat = 0, last: CGFloat = 0, busy = false
    private var make: (String) -> AnyView = { _ in AnyView(EmptyView()) }
    var nearTop: () -> Void = {}
    var most: CGFloat = 800

    init(_ place: ListPlace) {
        self.place = place
        super.init(frame: .zero)
        (drawsBackground, hasVerticalScroller, autohidesScrollers, borderType, documentView) = (false, true, true, .noBorder, page)
        page.order = { [unowned self] in ids.compactMap { hosts[$0] } }
        setAccessibilityRole(.scrollArea)
        contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(self, selector: #selector(moved), name: NSView.boundsDidChangeNotification, object: contentView)
    }
    required init?(coder: NSCoder) { nil }

    func show(_ now: [String], _ make: @escaping (String) -> AnyView) {
        self.make = make
        let here = Set(now)
        // The row one reads may have become part of another: then the next one that is still there holds the place.
        if let a = place.at, !here.contains(a.id), let i = ids.firstIndex(of: a.id), let j = ids.indices[i...].first(where: { here.contains(ids[$0]) }), tops.count == ids.count { place.at = (ids[j], tops[i] + a.y - tops[j]) }
        ids = now
        for (id, h) in hosts { if here.contains(id) { h.rootView = wrap(id) } else { h.removeFromSuperview(); hosts[id] = nil } }
        needsLayout = true
    }
    private func wrap(_ id: String) -> AnyView {
        AnyView(make(id).frame(width: width, alignment: .leading).fixedSize(horizontal: false, vertical: true).onGeometryChange(for: CGFloat.self) { ceil($0.size.height) } action: { [weak self] h in
            guard let self, hosts[id] != nil, heights[id] != h else { return } // something in it was opened or closed
            heights[id] = h
            needsLayout = true
        })
    }
    override func layout() { super.layout(); arrange() }
    @objc private func moved() {
        guard !busy, tops.count == ids.count, !ids.isEmpty else { return }
        let y = contentView.bounds.minY, gap = page.frame.height - y - contentView.bounds.height
        // A trackpad starts with steps of a few points: any step up lets go of the end, or each one is taken back.
        let end = gap < 1 || (gap < 60 && y >= last)
        last = y
        if end != place.end { place.end = end }
        if end && place.news { place.news = false }
        hold(y)
        arrange()
    }
    // Rows whose id starts with a space say something about the list, and are never what one reads.
    private func hold(_ y: CGFloat) { if let i = ids.indices.first(where: { tops[$0] + (heights[ids[$0]] ?? 0) > y && !ids[$0].hasPrefix(" ") }) { place.at = (ids[i], y - tops[i]) } }
    private func arrange() {
        let whole = contentView.bounds.width, w = min(most, whole - 48), high = contentView.bounds.height
        guard !busy, w > 0, high > 0 else { return }
        busy = true
        defer { busy = false }
        if w != width { width = w; stale = Set(ids); for (id, h) in hosts { h.rootView = wrap(id) } } // the old heights are still good guesses
        let guess = heights.isEmpty ? 80 : heights.values.reduce(0, +) / CGFloat(heights.count)
        var y: CGFloat = 0, all: CGFloat = 0, near = 0..<0
        // Until every row that shows has been measured: each new height moves the others.
        for _ in 0..<12 {
            all = 0; tops = ids.map { id in defer { all += heights[id] ?? guess }; return all }
            y = max(0, min(all - high, place.end ? .infinity : place.at.flatMap { a in ids.firstIndex(of: a.id).map { tops[$0] + a.y } } ?? contentView.bounds.minY))
            let from = tops.firstIndex { $0 > y - 500 }.map { max(0, $0 - 1) } ?? max(0, ids.count - 1), to = tops.firstIndex { $0 > y + high + 500 } ?? ids.count
            near = from..<max(from, to)
            var moved = false
            for id in ids[near] where hosts[id] == nil || heights[id] == nil || stale.contains(id) {
                let h = hosts[id] ?? add(id), was = heights[id]
                stale.remove(id)
                heights[id] = ceil(h.intrinsicContentSize.height)
                if heights[id] != was { moved = true }
            }
            if !moved { break }
        }
        for (id, h) in hosts where !ids[near].contains(id) { h.removeFromSuperview(); hosts[id] = nil }
        page.frame = NSRect(x: 0, y: 0, width: whole, height: max(all, high))
        for i in near { hosts[ids[i]]?.frame = NSRect(x: ((whole - w) / 2).rounded(), y: tops[i], width: w, height: heights[ids[i]] ?? 0) }
        if abs(contentView.bounds.minY - y) > 0.5 { contentView.scroll(to: NSPoint(x: 0, y: y)); reflectScrolledClipView(contentView) }
        last = contentView.bounds.minY
        if !place.end { hold(y) }
        if y < 600 { DispatchQueue.main.async { [weak self] in self?.nearTop() } }
    }
    private func add(_ id: String) -> Host {
        let h = Host(rootView: wrap(id))
        h.sizingOptions = .intrinsicContentSize
        page.addSubview(h)
        hosts[id] = h
        return h
    }
}
// As high as what is in it, up to `most`; past that it scrolls.
struct Capped<Content: View>: View {
    let most: CGFloat
    @ViewBuilder let content: Content
    @State private var height: CGFloat = 0
    var body: some View { ScrollView { content.frame(maxWidth: .infinity, alignment: .leading).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 } }.scrollBounceBehavior(.basedOnSize).frame(height: min(height, most)) }
}
