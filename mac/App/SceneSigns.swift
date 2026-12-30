// What stands on the signs and where: laid out as small pieces.
import AppKit

// A plain plate, with an edge if `border` is set, a prop, or something drawn. `key` changes whenever the drawing does. Rects are in points from the top left of the scene.
struct Piece {
    var rect: CGRect, back: NSColor?, border: NSColor?, prop: CGImage?, key = "", draw: ((CGContext, CGSize) -> Void)?
    init(_ rect: CGRect, back: NSColor? = nil, border: NSColor? = nil, prop: CGImage? = nil, key: String = "", draw: ((CGContext, CGSize) -> Void)? = nil) { (self.rect, self.back, self.border, self.prop, self.key, self.draw) = (rect, back, border, prop, key, draw) }
}
// Something to press: a worker, a table, a button on a sign. It is also what VoiceOver sees.
final class Spot: NSAccessibilityElement {
    enum Look { case worker, room, button, table, plus }
    let key: String
    var look = Look.worker, rect = CGRect.zero, label = "", help = "", on = false
    var act: () -> Void = {}
    weak var scene: SceneCanvas?
    init(_ key: String, _ scene: SceneCanvas) { self.key = key; self.scene = scene; super.init() }
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityLabel() -> String? { label }
    override func accessibilityHelp() -> String? { help == label ? nil : help }
    override func isAccessibilitySelected() -> Bool { on }
    override func accessibilityParent() -> Any? { scene }
    override func accessibilityWindow() -> Any? { scene?.window }
    override func accessibilityTopLevelUIElement() -> Any? { scene?.window }
    override func accessibilityFrame() -> NSRect { MainActor.assumeIsolated { scene.flatMap { s in s.window?.convertToScreen(s.convert(rect, to: nil)) } ?? .zero } }
    override func isAccessibilityFocused() -> Bool { MainActor.assumeIsolated { scene?.focused == key && scene?.window?.firstResponder === scene } }
    override func setAccessibilityFocused(_ on: Bool) { MainActor.assumeIsolated { if on, let scene { scene.window?.makeFirstResponder(scene); scene.focus(key) } } }
    override func accessibilityPerformPress() -> Bool { MainActor.assumeIsolated { act(); return true } }
}

@MainActor struct SceneSigns {
    let store: Store, m: Geometry.Picture, big: String?, seats: Seats
    var theme: Theme { store.theme }

    private func roomName(_ id: String) -> String { SHARED[id] ?? store.provider(id)?.label ?? "Other" }
    func roomOf(_ a: Agent) -> String { a.place != "desk" ? a.place : seats.rooms.first { $0.folders.contains { $0.teams.contains { $0.id == a.id || $0.helpers.contains(a.id) } } }?.id ?? a.place }

    // ---- text
    private struct Letters { var line: CTLine, wide: CGFloat, font: NSFont, text: String }
    private func letters(_ text: String, _ font: NSFont, _ colour: NSColor) -> Letters {
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: colour]))
        return Letters(line: line, wide: CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)), font: font, text: text)
    }
    // `middle`: where the middle of the line goes. Cut off with dots where it is wider than `most`.
    private func text(_ l: Letters, _ x: CGFloat, _ middle: CGFloat, _ most: CGFloat, _ colour: NSColor, under: Bool = false) -> Piece? {
        guard most >= 1, !l.text.isEmpty else { return nil }
        let wide = min(l.wide, most), high = (l.font.ascender - l.font.descender).rounded(.up) + 8, base = (high + l.font.ascender + l.font.descender) / 2
        let key = "\(l.text) \(l.font.fontName) \(l.font.pointSize) \(colour.hash) \(Int(wide.rounded(.up))) \(under)"
        return Piece(CGRect(x: x, y: middle - high / 2, width: wide.rounded(.up) + 1, height: high), key: key) { c, size in
            // Drawn from the bottom, as Core Graphics does.
            let line = l.wide <= most + 0.6 ? l.line : CTLineCreateTruncatedLine(l.line, Double(most), .end, CTLineCreateWithAttributedString(NSAttributedString(string: "…", attributes: [.font: l.font, .foregroundColor: colour]))) ?? l.line
            c.textPosition = CGPoint(x: 0, y: size.height - base)
            CTLineDraw(line, c)
            if under { c.setFillColor(colour.cgColor); c.fill(CGRect(x: 0, y: size.height - base - 6, width: l.wide, height: 2)) }
        }
    }
    // A new reply: an envelope in the line of the name, 13 by 9 pixels at twice their size.
    static func mail(_ x: CGFloat, _ bottom: CGFloat, _ colour: NSColor) -> Piece {
        Piece(CGRect(x: x, y: bottom - 18, width: 26, height: 18), key: "mail \(colour.hash)") { c, _ in
            c.setFillColor(colour.cgColor)
            let rows: [[(Int, Int)]] = [[(0, 1), (2, 11), (12, 13)], [(0, 2), (3, 10), (11, 13)], [(0, 3), (4, 9), (10, 13)], [(0, 4), (5, 8), (9, 13)], [(0, 5), (8, 13)], [(0, 13)], [(0, 13)], [(0, 13)], [(0, 13)]]
            for (y, row) in rows.enumerated() { for (a, b) in row { c.fill(CGRect(x: a * 2, y: 16 - y * 2, width: (b - a) * 2, height: 2)) } }
        }
    }
    // Four corners pointing out to maximise, and pointing in to go back.
    private func corners(_ x: CGFloat, _ y: CGFloat, _ colour: NSColor, back: Bool) -> Piece {
        Piece(CGRect(x: x, y: y, width: 18, height: 18), key: "corners \(back) \(colour.hash)") { c, _ in
            c.setFillColor(colour.cgColor)
            let at = back ? [(4, 0), (4, 0), (0, 4), (0, 4), (11, 14), (11, 14), (14, 11), (14, 11)] : [(0, 0), (0, 0), (11, 0), (15, 0), (0, 15), (0, 11), (11, 15), (15, 11)]
            for (i, p) in at.enumerated() { let (w, h) = i % 2 == 0 ? (7, 3) : (3, 7); c.fill(CGRect(x: p.0, y: 18 - p.1 - h, width: w, height: h)) }
        }
    }
    // Changes are asked for on its pull request: a plus over a minus, as in a diff.
    static func changes(_ colour: NSColor) -> Piece {
        Piece(CGRect(x: 0, y: 0, width: 22, height: 22), key: "changes \(colour.hash)") { c, _ in
            c.setFillColor(colour.cgColor); c.fill(CGRect(x: 0, y: 0, width: 22, height: 22))
            c.setFillColor(NSColor.white.cgColor)
            for r in [(5, 13, 12, 3), (9, 9, 4, 11), (5, 4, 12, 3)] { c.fill(CGRect(x: r.0, y: r.1, width: r.2, height: r.3)) }
        }
    }
    func flag(_ limit: String, _ box: CGRect) -> Piece? {
        guard let p = theme.prop("flag.\(limit)"), let s = theme.propSize("flag.\(limit)") else { return nil }
        let k = min(box.width / s.width, box.height / s.height), w = s.width * k, h = s.height * k
        return Piece(CGRect(x: box.midX - w / 2, y: box.midY - h / 2, width: w, height: h), prop: p)
    }

    // ---- signs
    func sign(_ g: Geometry.Sign, _ scene: SceneCanvas) -> (pieces: [Piece], spots: [Spot]) {
        let t = theme, s = CGFloat(m.s), box = CGRect(x: CGFloat(g.x) * s, y: CGFloat(g.y) * s, width: CGFloat(g.w) * s, height: CGFloat(g.h) * s)
        let a = store.agent(g.id), small = NSFont.systemFont(ofSize: 15)
        var pieces: [Piece] = []
        func add(_ p: Piece?) { if let p { pieces.append(p) } }
        func spot(_ key: String, _ look: Spot.Look, _ rect: CGRect, _ label: String, help: String? = nil, _ act: @escaping () -> Void) -> Spot {
            let x = scene.spot(key)
            (x.look, x.rect, x.label, x.help, x.act) = (look, rect, label, help ?? label, act)
            return x
        }

        if g.kind == .plus {
            guard let a else { return ([], []) }
            add(Piece(box, back: t.fill, border: t.edge))
            let l = letters("+\(g.n)", t.bodyFont(), t.ink)
            add(text(l, box.midX - l.wide / 2, box.midY, box.width, t.ink))
            let who = "\(plural(g.n, "more employee")) with \(a.title)", room = roomOf(a)
            return (pieces, [spot("plus \(g.id)", .plus, box, "\(who). Show everyone", help: who) { [weak scene] in scene?.maximise(room) }])
        }

        // In a project's room the boxes inside are providers.
        let inside = !g.text.isEmpty ? g.text : g.kind == .folder ? roomName(g.provider ?? "") : g.name != nil && g.inner != nil ? roomName(g.inner!) : ""
        let review = g.kind == .table ? store.review(g.id) : nil, who = review.flatMap { store.agent($0.developerId) } ?? a

        if g.kind == .room || g.kind == .folder {
            let room = g.kind == .room, own = SceneArt.colour(t, g.provider, g.id), ink = t.inkOn(store.world == "tower" ? own.main : own.dark), id = g.room ?? g.id, middle = box.midY
            let maker = !g.text.isEmpty ? nil : g.kind == .folder ? g.provider : g.name != nil ? g.inner : nil
            let head = room && !g.bare ? (g.name ?? roomName(g.id)).uppercased() : "", words = room && (g.more > 0 || (g.name != nil && g.inner != nil)) && box.width < 300 && !g.bare ? "" : inside
            var spots: [Spot] = [], right = room ? box.maxX : box.maxX - 8
            if room {
                let crowd = id != "desk" && id != "dev" && g.button && (big != nil || !seats.rooms.isEmpty || id != "break" || !seats.rest.isEmpty)
                let act = { [weak scene] in scene?.maximise(id) ?? () }
                func button(_ words: String, _ label: String, _ key: String, under: Bool, _ press: @escaping () -> Void) {
                    let l = letters(words, t.bodyFont(), ink), w = l.wide + 20
                    add(text(l, right - w + 10, middle, l.wide + 1, ink, under: under))
                    spots.insert(spot(key, .button, CGRect(x: right - w, y: box.minY, width: w, height: box.height), label, press), at: 0)
                    right -= w + 12
                }
                if crowd && (id != "break" || !seats.rest.isEmpty) {
                    add(corners(right - 29, (middle - 9).rounded(), ink, back: big != nil))
                    spots.append(spot("grow \(id)", .button, CGRect(x: right - 40, y: box.minY, width: 40, height: box.height), big != nil ? "Back to everyone" : "Show only \(g.name ?? roomName(id)), with everyone in it", act))
                    right -= 52
                }
                if g.more > 0 || (big != nil && crowd) {
                    button(big != nil ? "Show everyone" : box.width < 400 ? "+\(g.more)" : "and \(g.more) more", big != nil ? "Show everyone" : "\(g.more) more are not shown. Show this room alone", "and \(id)", under: true, act)
                }
                if id == "break" && g.button { button(box.width >= 340 ? "+ Bring back" : "+", "Bring back an agent that left", "back", under: false) { store.show("history") } }
                if id == "meeting" && g.button && box.width >= 340 && store.anyoneToReview { button("+ Review", "Start a review", "begin", under: false) { store.sheet = .review(nil) } }
            }
            var x = box.minX + 8
            if let maker { add(mark(maker, x, middle)); x += (theme.propSize(theme.markName(maker))?.width ?? 0) * 2 + 12 }
            let b = head.isEmpty ? nil : letters(head, t.headFont(14), ink), l = words.isEmpty ? nil : letters(words, t.bodyFont(), ink)
            // What does not fit is taken from the second text first.
            var wb = b?.wide ?? 0, wl = l?.wide ?? 0
            let over = x + wb + (b != nil && l != nil ? 12 : 0) + wl - right
            if over > 0 { let cut = b == nil ? over : min(wl, over * 99 * wl / (99 * wl + wb)); wl -= cut; wb -= over - cut }
            if let b { add(text(b, x, middle, wb, ink)); x += wb + 12 }
            if let l { add(text(l, x, middle, wl, ink)) }
            return (pieces, spots)
        }

        // Names stand on a small plate, so they read well on any floor.
        guard let title = g.kind == .table ? (review != nil ? who.map(\.title) ?? "Review" : a.map(\.title) ?? "Meeting") : a?.title else { return ([], []) }
        let team = g.kind == .name ? teamsOf(seats).first { $0.id == g.id } : nil
        let note: String = switch g.kind {
        case .table: review.map { "Round \($0.round)/\($0.rounds), \(["paused": "your turn"][$0.status] ?? $0.status)" } ?? (a.map(\.step).flatMap { $0.isEmpty ? nil : $0 } ?? "Working together")
        case .seat: a?.project ?? ""
        default: team?.boss == false && box.width > 340 ? ["meeting": "in the meeting room", "break": "in the break room"][a?.place ?? ""] ?? "" : ""
        }
        // Who ran out has it on the name plate, or the manager has it for an employee who is not on screen.
        let hidden = (team?.helpers ?? []).filter { id in !m.workers.contains { $0.id == id } }.compactMap(store.agent)
        let out = g.kind == .table ? nil : ([a?.place != "meeting" ? a : nil].compactMap { $0 } + hidden).compactMap(\.limit).first
        // Someone in a meeting has the envelope on the sign of the table.
        let mail = out == nil && who.map { store.isUnread($0) && (g.kind == .table) == ($0.place == "meeting") } == true
        // A room of one provider already says whose model it is.
        let mixed = g.kind == .table || (g.kind == .name && seats.rooms.contains { r in r.provider == nil && (r.folders.count > 1 || r.folders.first?.provider == nil) && r.folders.contains { $0.teams.contains { $0.id == g.id } } })
        let maker = mixed ? who?.provider : nil, icon = maker.map { (theme.propSize(theme.markName($0)) ?? .zero).applying(CGAffineTransform(scaleX: 2, y: 2)) }
        let font = t.bodyFont(g.kind == .name ? nameSize(a) : t.rem), l = letters(title, font, t.ink), n = letters(note, small, t.ink)
        let lead: CGFloat = out != nil || mail ? 34 : 0, high = 1.1 * font.pointSize + (g.kind == .name ? 4 : 3), noteHigh: CGFloat = 18 + (g.kind == .name ? 10 : 3)
        let side = icon.map { $0.width + 6 } ?? 0
        var wide = lead + min(l.wide, 260) + 14, tail = note.isEmpty ? 0 : n.wide + (g.kind == .name ? 7 : 14) // a long title is cut off with dots
        func plate(_ x: CGFloat, _ y: CGFloat, _ wide: CGFloat, _ high: CGFloat, _ fill: NSColor) { add(Piece(CGRect(x: x, y: y, width: wide, height: high), back: fill, border: t.edge)) }
        // The name and what stands before it, `mid` the middle of the plate.
        func name(_ x: CGFloat, _ mid: CGFloat, _ wide: CGFloat) {
            let middle = mid - (g.kind == .name ? 1 : 0.5), base = middle + (font.ascender + font.descender) / 2
            if let out { add(flag(out, CGRect(x: x + 7, y: base + 4 - 22, width: 26, height: 22))) } else if mail { add(Self.mail(x + 7, (base + 2).rounded(), t.accent)) }
            add(text(l, x + 7 + lead, middle, wide - 14 - lead, t.ink))
        }
        if g.kind == .name {
            let over = side + wide + tail - box.width
            if over > 0 { let cut = tail == 0 ? 0 : over * 2 * tail / (2 * tail + wide); tail -= cut; wide -= over - cut }
            var x = g.center ? max(box.minX, box.midX - (side + wide + tail) / 2) : box.minX
            let tag = CGFloat(m.o.tag) * CGFloat(m.s), mid = doing(g) != nil ? box.minY + tag / 2 : box.maxY - tag / 2 // right above the worker, or above what it does
            plate(x, mid - high / 2, side + wide + (tail > 7 ? tail : 0), high, t.fill)
            if let maker { add(mark(maker, x + 6, mid)); x += side }
            name(x, mid, wide)
            if tail > 7 { add(text(n, x + wide, mid, tail - 7, t.ink)) }
            return (pieces, [])
        }
        // A sofa or a table: the name with a line of small print under it, one block in the middle, at the bottom.
        wide = min(wide, box.width - side); tail = min(tail, box.width)
        let noteTop = box.maxY - (note.isEmpty ? 0 : noteHigh), top = note.isEmpty ? box.maxY - high : noteTop + 2 - high // the two share an edge
        let block = max(side + wide, tail > 14 ? tail : 0), left = box.midX - (side + wide) / 2
        plate(box.midX - block / 2, top, block, high, t.fill)
        if let maker { add(mark(maker, left + 6, top + high / 2)) }
        name(left + side, top + high / 2, wide)
        if tail > 14 { plate(box.midX - block / 2, noteTop, block, noteHigh, t.fill2); add(text(n, box.midX - tail / 2 + 7, noteTop + noteHigh / 2, tail - 14, t.ink)) }
        guard g.kind == .table else { return (pieces, []) }
        let id = g.id
        return (pieces, [spot("table \(id)", .table, box, "\(title), \(note)\(mail ? ", new reply" : "")", help: review != nil ? "Show this review" : "Show the manager") { if store.review(id) != nil { store.sheet = .rounds(id) } else { store.toggle(id) } }])
    }
    // The manager this name belongs to, when it is at its desk and says what it does.
    private func doing(_ g: Geometry.Sign) -> Agent? { g.kind == .name && m.workers.contains { $0.id == g.id && $0.kind != .rest && $0.kind != .meet } ? store.agent(g.id).flatMap { $0.step.isEmpty ? nil : $0 } : nil }
    // A helper's desk in the tower has smaller print than its manager's.
    private func small(_ a: Agent?) -> Bool { a?.parentId != nil && store.world == "tower" }
    private func nameSize(_ a: Agent?) -> CGFloat { a?.parentId != nil ? (0.8 * theme.rem).rounded() : min(22, 1.05 * theme.rem) } // a helper's title is smaller in every room, so it fits its desk
    // What a manager at its desk is doing, in small print right under its name.
    func step(_ g: Geometry.Sign, _ scene: SceneCanvas) -> (pieces: [Piece], spot: Spot)? {
        guard let a = doing(g) else { return nil }
        let s = CGFloat(m.s), l = letters(a.step, NSFont.systemFont(ofSize: small(a) ? 12 : 15), theme.ink), most = CGFloat(g.w) * s, wide = min(l.wide + 14, most)
        let left = CGFloat(g.x) * s, under = (CGFloat(g.y) + CGFloat(m.o.tag) / 2) * s + (1.1 * nameSize(a) + 4) / 2 - 2 // on the edge of the name plate
        let box = CGRect(x: g.center ? left + (most - wide) / 2 : left, y: under, width: wide, height: 19)
        guard let words = text(l, box.minX + 7, box.midY, wide - 14, theme.ink) else { return nil }
        let x = scene.spot("step \(a.id)"), label = "\(a.title): \(a.step). Show its plan and steps"
        (x.look, x.rect, x.label, x.help, x.act) = (.button, box, label, label, { [store] in store.toggle(a.id) })
        return ([Piece(box, back: theme.fill2, border: theme.edge), words], x)
    }
    private func mark(_ provider: String, _ x: CGFloat, _ middle: CGFloat) -> Piece? {
        let name = theme.markName(provider)
        guard let p = theme.prop(name), let s = theme.propSize(name) else { return nil }
        return Piece(CGRect(x: x, y: middle - s.height, width: s.width * 2, height: s.height * 2), prop: p)
    }
}
