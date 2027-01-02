// The panels on the wall of the developer room: what goes on in the folder the room was last in, and on GitHub. A click opens that tool.
import AppKit

@MainActor @Observable final class Wall {
    static let one = Wall()
    struct Now: Decodable, Equatable {
        struct Git: Decodable, Equatable { @L var changed: Int; @L var ahead: Int; @L var behind: Int }
        struct Checks: Decodable, Equatable { @L var failed: Int; @L var running: Int; @L var passed: Int; @L var busy: Bool }
        struct Reviews: Decodable, Equatable { @L var count: Int; @L var error: String; @L var busy: Bool }
        var git: Git?; var checks: Checks?; var reviews: Reviews?; @L var ports: [Int]
    }
    private(set) var now: Now?
    private(set) var lost = false
    @ObservationIgnored private var at = Date.distantPast
    @ObservationIgnored private var place: Place?
    @ObservationIgnored private var reading = false
    // Called whenever the room is in sight; asks the engine again when what is here is ten seconds old, or of another folder.
    func look(_ store: Store) {
        var here = store.lastPlace ?? Place()
        here.tab = ""
        if here != place { place = here; at = .distantPast; now?.git = nil; now?.checks = nil }
        guard let api = store.api, !reading, Date().timeIntervalSince(at) > (now?.reviews?.busy == true || now?.checks?.busy == true ? 2 : 9) else { return }
        reading = true; at = Date()
        Task {
            do { let got = try await api.get(Now.self, "/dev/wall" + API.query(here.json)); if here == place { if got != now { now = got }; lost = false } } catch { lost = true }
            reading = false
            if here != place { look(store) }
        }
    }
}

extension SceneSigns {
    private struct Panel { var tab: String, title: String, lines: [(String, NSColor)], dot: NSColor?, git: Wall.Now.Git? = nil }
    private func panels() -> [Panel] {
        let t = theme, n = Wall.one.now, lost = Wall.one.lost, folder = store.lastPlace.map { lastPart($0.folder) } ?? "No folder yet", wait = lost ? "No answer" : "Looking"
        func some(_ n: Int, _ one: String, _ none: String) -> String { n > 0 ? "\(n) \(one)" : none }
        let git: (String, NSColor) = n == nil ? (wait, t.muted) : n?.git.map { $0.changed > 0 ? ("\($0.changed) changed", t.alert) : $0.behind > 0 || $0.ahead > 0 ? ("Committed", t.good) : ("Up to date", t.good) } ?? ("No git", t.muted)
        let checks: (String, NSColor) = n == nil ? (wait, t.muted) : n?.checks.map { $0.failed > 0 ? ("\($0.failed) failing", t.bad) : $0.running > 0 ? ("\($0.running) running", t.alert) : $0.passed > 0 ? ("All passing", t.good) : $0.busy ? ("Looking", t.muted) : ("None yet", t.muted) } ?? ("None yet", t.muted)
        let asked: (String, NSColor) = n?.reviews.map { $0.busy ? ("Looking", t.muted) : !$0.error.isEmpty ? ("No answer", t.bad) : ($0.count > 0 ? ("\($0.count) waiting", t.alert) : ("None waiting", t.muted)) } ?? (wait, t.muted)
        let ports = n?.ports ?? [], servers: (String, NSColor) = n == nil ? (wait, t.muted) : (some(ports.count, "running", "None running"), ports.isEmpty ? t.muted : t.good)
        return [Panel(tab: "git", title: "Git", lines: [(folder, t.ink), git], dot: git.1, git: n?.git), Panel(tab: "checks", title: "Checks", lines: [(folder, t.ink), checks], dot: checks.1),
                Panel(tab: "terminal", title: "Terminal", lines: [], dot: nil),
                Panel(tab: "prs", title: "Pull requests", lines: [asked, ("for your review", t.muted)], dot: asked.1), Panel(tab: "servers", title: "Servers", lines: [servers, (ports.prefix(3).map { ":\($0)" }.joined(separator: " "), t.muted)], dot: servers.1)]
    }
    // In one line with the developer among them, three and two; or all in one block, two next to each other and the terminal under them.
    func wall(_ scene: SceneCanvas) -> (pieces: [Piece], spots: [Spot]) {
        let s = CGFloat(m.s), spaces = m.props.filter { $0.name == "panels" }.map { CGRect(x: CGFloat($0.x) * s, y: CGFloat($0.y) * s, width: CGFloat($0.w) * s, height: CGFloat($0.h) * s) }
        guard let first = spaces.first else { return ([], []) }
        let all = panels(), gap: CGFloat = 6
        var pieces: [Piece] = [], spots: [Spot] = []
        func put(_ p: Panel, _ r: CGRect, _ lines: Int) { let (a, b) = panel(p, r.integral, lines, scene); pieces += a; spots.append(b) }
        if spaces.count > 1 {
            let high: CGFloat = 90, spare = first.height - high, top = first.minY + max(4, min(21, spare - 8))
            for (space, some) in zip(spaces, [all[..<3], all[3...]]) {
                // As wide as what they say: the terminal says nothing.
                let parts = some.map { ["git": CGFloat(1.18), "checks": 1.05, "terminal": 0.72, "prs": 1.12, "servers": 0.96][$0.tab]! }, one = (space.width - gap * CGFloat(some.count - 1)) / parts.reduce(0, +)
                var x = space.minX
                for (i, p) in some.enumerated() {
                    let r = CGRect(x: x, y: top, width: one * parts[i], height: high)
                    x = r.maxX + gap
                    put(p, r, 2)
                    if space.maxY - r.maxY >= 30 { pieces += desk(CGRect(x: r.minX + 8, y: space.maxY - 27, width: r.width - 16, height: 27), i) }
                }
            }
        } else {
            let half = (first.width - gap) / 2, x = first.minX, far = x + half + gap, y = first.minY + 4
            for (p, r, n) in [(all[0], CGRect(x: x, y: y, width: half, height: 68), 2), (all[1], CGRect(x: far, y: y, width: half, height: 68), 2), (all[3], CGRect(x: x, y: y + 73, width: half, height: 47), 1), (all[4], CGRect(x: far, y: y + 73, width: half, height: 47), 1), (all[2], CGRect(x: x, y: y + 125, width: first.width, height: 27), 0)] { put(p, r, n) }
        }
        return (pieces, spots)
    }
    private func panel(_ p: Panel, _ r: CGRect, _ lines: Int, _ scene: SceneCanvas) -> ([Piece], Spot) {
        let t = theme, big = r.height > 80, font = small(big ? 20 : 19), head: CGFloat = lines == 0 ? r.height - 4 : big ? 26 : 22, left = r.minX + 9, most = r.width - 18
        let x = scene.spot("wall \(p.tab)")
        var out = [Piece(r, back: t.bg, border: t.edge), Piece(CGRect(x: r.minX + 2, y: r.minY + 2, width: r.width - 4, height: head), back: t.panel2)]
        func add(_ piece: Piece?) { if let piece { out.append(piece) } }
        let title = most - (p.dot == nil ? 0 : 12), long = (p.title as NSString).size(withAttributes: [.font: font]).width > title
        add(words(long && p.tab == "prs" ? "PRs" : p.title, font, t.ink, left, r.minY + 2 + head / 2, title))
        if let dot = p.dot { add(Piece(CGRect(x: r.maxX - 17, y: r.minY + 2 + head / 2 - 4, width: 8, height: 8), back: dot)) }
        let high = (r.height - head - 4) / CGFloat(max(1, lines)), middle = { (i: Int) in r.minY + 2 + head + high * (CGFloat(i) + 0.5) }
        if p.tab == "terminal" {
            if lines > 0 { add(words(">_", t.bodyFont(t.rem * 1.7), t.good, left, (middle(0) + middle(1)) / 2, most)) } else { add(words(">_", font, t.good, r.maxX - 32, r.minY + 2 + head / 2, 30)) }
        }
        for (i, l) in p.lines.prefix(lines).enumerated() where !l.0.isEmpty {
            // Commits ahead and behind stand at the right, where there is room for them.
            let moves = i == 1 && p.git != nil ? [(p.git!.ahead, true), (p.git!.behind, false)].filter { $0.0 > 0 } : [], wide = moves.reduce(CGFloat(0)) { $0 + 18 + CGFloat("\($1.0)".count) * font.pointSize * 0.45 }
            let fits = (l.0 as NSString).size(withAttributes: [.font: font]).width + wide + 4 <= most
            add(words(l.0, font, l.1, left, middle(i), most - (fits ? wide : 0)))
            if fits {
                var at = r.maxX - 9 - wide
                for (n, up) in moves { add(arrow(at + 4, middle(i), up)); add(words("\(n)", font, t.muted, at + 15, middle(i), most)); at += 18 + CGFloat("\(n)".count) * font.pointSize * 0.45 }
            }
        }
        let moves = p.git.map { [$0.ahead > 0 ? "\($0.ahead) ahead" : "", $0.behind > 0 ? "\($0.behind) behind" : ""].filter { !$0.isEmpty }.joined(separator: ", ") } ?? "", tab = p.tab
        let says = ([p.title] + p.lines.map(\.0) + [moves, tab == "prs" ? Wall.one.now?.reviews?.error ?? "" : ""]).filter { !$0.isEmpty }.joined(separator: ", ")
        (x.look, x.rect, x.label, x.help, x.act) = (.button, r, says, says, { [store] in
            store.selected = nil
            if tab == "terminal" { return store.openCliHere() }
            var place = store.lastPlace ?? Place()
            place.tab = tab
            if tab == "prs" { PullDesk.of(place.folder).open = nil }
            store.dev = place
        })
        return (out, x)
    }
    // A theme with wide letters gets smaller ones, so that the same words fit.
    private func small(_ size: CGFloat) -> NSFont {
        let f = theme.bodyFont(min(size, theme.rem)), wide = ("for your review" as NSString).size(withAttributes: [.font: f]).width
        return wide > 112 ? theme.bodyFont(f.pointSize * 112 / wide) : f
    }
    private func arrow(_ x: CGFloat, _ middle: CGFloat, _ up: Bool) -> Piece {
        let ink = theme.muted
        return Piece(CGRect(x: x, y: (middle - 6).rounded(), width: 10, height: 12), key: "arrow \(up) \(ink.hash)") { c, _ in
            c.setFillColor(ink.cgColor)
            for r in [(4, 0, 2, 12), (2, up ? 8 : 2, 6, 2), (0, up ? 6 : 4, 10, 2)] { c.fill(CGRect(x: r.0, y: r.1, width: r.2, height: r.3)) }
        }
    }
    // A low console under a panel, with a few lights.
    private func desk(_ r: CGRect, _ n: Int) -> [Piece] {
        let t = theme, lights = [t.good, t.alert, t.accent, t.bad]
        var out = [Piece(r, back: t.panel, border: t.line), Piece(CGRect(x: r.minX + 2, y: r.minY + 2, width: r.width - 4, height: 5), back: t.muted)]
        for i in 0..<min(5, Int(r.width / 18)) { out.append(Piece(CGRect(x: r.minX + 10 + CGFloat(i) * 15, y: r.minY + 13, width: 8, height: 5), back: lights[(i + n) % 4])) }
        return out
    }
}
