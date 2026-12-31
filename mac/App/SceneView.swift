// The office itself: drawn on layers. One small picture of the rooms blown up by the graphics chip, and a layer for each
// worker and sign, so that nothing as large as the window is ever kept in memory.
import AppKit
import SwiftUI

struct SceneView: NSViewRepresentable {
    @Environment(Store.self) var store
    func makeNSView(context: Context) -> SceneScroll { SceneScroll(store) }
    func updateNSView(_ v: SceneScroll, context: Context) {}
}

final class SceneScroll: NSScrollView {
    let canvas: SceneCanvas
    init(_ store: Store) {
        canvas = SceneCanvas(store)
        super.init(frame: .zero)
        (hasVerticalScroller, autohidesScrollers, borderType, drawsBackground) = (true, true, .noBorder, true)
        documentView = canvas
        contentView.postsBoundsChangedNotifications = true
        NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: contentView, queue: nil) { [weak canvas] _ in MainActor.assumeIsolated { canvas?.moved() } }
    }
    required init?(coder: NSCoder) { nil }
    override var scrollerStyle: NSScroller.Style { get { .overlay } set {} } // it lies over the scene and takes no room
    override func tile() { super.tile(); canvas.resized() }
}

// One layer for a piece of a sign.
private final class PieceLayer: CALayer {
    private var shown = ""
    override init() { super.init() }
    override init(layer: Any) { super.init(layer: layer) }
    required init?(coder: NSCoder) { nil }
    func show(_ p: Piece, _ backing: CGFloat, sharp: Bool) {
        frame = CGRect(x: (p.rect.minX * backing).rounded() / backing, y: (p.rect.minY * backing).rounded() / backing, width: (p.rect.width * backing).rounded() / backing, height: (p.rect.height * backing).rounded() / backing)
        backgroundColor = p.back?.cgColor
        borderColor = p.border?.cgColor
        borderWidth = p.border == nil ? 0 : 2
        if let prop = p.prop {
            shown = ""
            if contents as! CGImage? !== prop { contents = prop }
            magnificationFilter = sharp ? .nearest : .linear
            minificationFilter = .trilinear
        } else if let draw = p.draw {
            guard shown != "\(p.key) \(backing)" else { return }
            shown = "\(p.key) \(backing)"
            let size = CGSize(width: max(1, (p.rect.width * backing).rounded()), height: max(1, (p.rect.height * backing).rounded()))
            guard let c = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            c.scaleBy(x: backing, y: backing)
            c.setShouldSmoothFonts(false)
            draw(c, CGSize(width: size.width / backing, height: size.height / backing))
            contents = c.makeImage()
        } else { contents = nil; shown = "" }
    }
}
extension CALayer {
    // As many layers as there are pieces, each showing one.
    fileprivate func show(_ pieces: [Piece], _ backing: CGFloat, sharp: Bool) {
        while (sublayers?.count ?? 0) > pieces.count { sublayers?.last?.removeFromSuperlayer() }
        for (i, p) in pieces.enumerated() {
            if i >= sublayers?.count ?? 0 { addSublayer(PieceLayer()) }
            (sublayers![i] as! PieceLayer).show(p, backing, sharp: sharp)
        }
    }
}
// A worker at its desk, on a sofa or at a table, with what belongs to it.
private final class Figure {
    let layer = CALayer(), body = SpriteLayer(), over = CALayer()
    var sprite: Sprite?, bright: Sprite?, dull: Sprite?, asleep = false
    init() { layer.addSublayer(body); layer.addSublayer(over) }
    func show(lit: Bool, sharp: Bool) {
        guard var s = sprite else { return }
        if !asleep { dull = nil } else {
            if dull?.key != s.key + " dull" { dull = Sprite(frames: s.frames.map(Self.dulled), fps: s.fps, size: s.size, rect: s.rect, flip: s.flip, key: s.key + " dull") }
            s = dull!
        }
        if !lit { bright = nil } else if bright?.key != s.key + " lit" { bright = Sprite(frames: s.frames.map(Self.lit), fps: s.fps, size: s.size, rect: s.rect, flip: s.flip, key: s.key + " lit") }
        body.show(bright ?? s, sharp: sharp)
    }
    // Most of the colour and some of the light gone.
    private static func dulled(_ image: CGImage) -> CGImage {
        guard let c = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
        let r = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        c.interpolationQuality = .none
        c.draw(image, in: r)
        c.setBlendMode(.saturation); c.setFillColor(CGColor(gray: 0.5, alpha: 0.65)); c.fill(r)
        c.setBlendMode(.sourceAtop); c.setFillColor(CGColor(gray: 0, alpha: 0.3)); c.fill(r)
        c.setBlendMode(.destinationIn); c.draw(image, in: r) // the fills also covered what was see-through
        return c.makeImage() ?? image
    }
    // 1.15 times as bright, for whoever the mouse is on.
    private static func lit(_ image: CGImage) -> CGImage {
        guard let c = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
        let r = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        c.interpolationQuality = .none
        c.draw(image, in: r)
        c.setBlendMode(.plusLighter); c.setAlpha(0.15)
        c.draw(image, in: r)
        return c.makeImage() ?? image
    }
}

final class SceneCanvas: NSView, NSViewToolTipOwner {
    private struct Plan: Equatable { var theme: String, tower: Bool, size: CGSize, step: Double, big: String?, crew: Seats; func sameplace(_ o: Plan) -> Bool { theme == o.theme && tower == o.tower && step == o.step && big == o.big } }
    private struct Art: Equatable { var theme: String, phase: String, s: Double, w: Int, h: Int, wall: Int, boxes: [Geometry.Box], props: [Geometry.Thing], hill: Int? }
    private final class Job: @unchecked Sendable { var picture: Geometry.Picture?; let done = DispatchSemaphore(value: 0) }

    let store: Store
    private let stage = CALayer(), ground = CALayer(), before = CALayer(), sparks = CALayer(), santa = CALayer(), ufo = CALayer(), ship = CALayer(), laser = CALayer(), signs = CALayer(), people = CALayer(), tables = CALayer(), plates = CALayer(), steps = CALayer(), glow = CALayer(), ring = CALayer()
    private let jobs = OperationQueue()
    private var planned: Plan?, shown: Plan?, last: Geometry.Picture?, art: Art?
    private var stays: [String: Int]? // who is on which floor of the tower, kept while other views are shown
    private let developer = SpriteLayer(), cat = SpriteLayer()
    private var figures: [String: Figure] = [:], signLayers: [String: CALayer] = [:], rooms: [String: CGRect] = [:]
    private var spots: [String: Spot] = [:], order: [Spot] = [], rects: [CGRect] = []
    private var hovered: Spot?, pressed: Spot?, byKey = false
    private(set) var focused: String?
    private var selected: String?, wanted: String?, quacking = false, duckLeaves: Timer?, purring = false, blueLeaves: Timer?
    private var windows: [CGRect] = [], sparkClock: Timer?, sparkFrame = 0, santaClock: Timer?, santaWalk: Timer?, ufoWalk: Timer?, shipWalk: Timer?, laserWalk: Timer?, mergeLeaves: Timer?, typed: [UInt16] = [], keys: Any?, moonTaps = 0, faceUntil: Date?, catTaps: [Date] = []
    private var coffeeTaps: [Date] = [], spilling: Int?
    private var makerShown = false // the plaque that says who made this, for five seconds
    private var clock: Timer?, watching = false, paused = false

    init(_ store: Store) {
        self.store = store
        super.init(frame: .zero)
        wantsLayer = true
        layerContentsRedrawPolicy = .never
        focusRingType = .none
        jobs.maxConcurrentOperationCount = 1; jobs.qualityOfService = .userInitiated
        for l in [ground, before, sparks, ufo, santa, signs, people, tables, plates, steps, glow, ring, ship, laser] { stage.addSublayer(l) }
        ground.contentsGravity = .resize; before.contentsGravity = .resize
        ring.borderWidth = 3
        setAccessibilityRole(.group); setAccessibilityLabel("Agents at work")
        store.frameOf = { [weak self] id in self?.node(id).flatMap { r in self?.enclosingScrollView.map { r.offsetBy(dx: 0, dy: -$0.contentView.bounds.minY) } } }
        store.reveal = { [weak self] id in self?.reveal(id) }
    }
    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override var wantsUpdateLayer: Bool { true }
    override func makeBackingLayer() -> CALayer { let l = CALayer(); l.addSublayer(stage); return l }

    // ---- when to look again
    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        NotificationCenter.default.removeObserver(self, name: NSWindow.didChangeOcclusionStateNotification, object: nil)
        clock?.invalidate(); clock = nil
        if let keys { NSEvent.removeMonitor(keys); self.keys = nil }
        guard let window else { return }
        NotificationCenter.default.addObserver(self, selector: #selector(seen), name: NSWindow.didChangeOcclusionStateNotification, object: window)
        clock = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.tick() } }
        clock?.tolerance = 20
        keys = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in self?.saw(e); return e }
        watch()
        seen()
    }
    override func viewDidChangeBackingProperties() { super.viewDidChangeBackingProperties(); if window != nil { render() } }
    func resized() { if window != nil, let size = enclosingScrollView?.contentView.bounds.size, size != planned?.size { render() } }
    func moved() { hover(); DispatchQueue.main.async { self.store.sceneMoved += 1 } }
    private func tick() {
        let hour = Calendar.current.component(.hour, from: Date()); if hour != store.hour { store.hour = hour }
        // A saucer past one of the night's windows: about once in half an hour.
        if !paused, store.phase == "night", let window = windows.randomElement(), Int.random(in: 0..<30) == 0 { saucer(window) }
    }
    // Up up down down left right left right B A, anywhere but in a text field. The keys still do what they do.
    private static let code: [UInt16] = [126, 126, 125, 125, 123, 124, 123, 124, 11, 0]
    private func saw(_ e: NSEvent) {
        guard e.window === window, !isHidden, store.world == "tower", !(e.window?.firstResponder is NSText) else { typed = []; return }
        typed = (typed + [e.keyCode]).suffix(Self.code.count)
        guard typed == Self.code, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
        typed = []
        let width = bounds.width, y = visibleRect.minY + visibleRect.height / 3
        flight(ship, &shipWalk, seconds: 4) { f, tick in Eggs.ship(CGRect(x: -80 + f * (width + 80), y: y, width: 80, height: 28), flame: tick % 2 == 0) }
    }
    private func saucer(_ w: CGRect) {
        guard !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
        let wide = min(22, w.width / 2), y = w.minY + w.height / 4
        flight(ufo, &ufoWalk, seconds: 5) { f, _ in Eggs.ufo(CGRect(x: w.minX + f * (w.width - wide), y: y + sin(f * 12) * 3, width: wide, height: wide / 2)) }
    }
    // Something flies for `seconds`, drawn every tenth of one, `f` going from 0 to 1. Only its own layer is redrawn.
    private func flight(_ layer: CALayer, _ walk: inout Timer?, seconds: Double, _ craft: @escaping @MainActor (CGFloat, Int) -> Piece) {
        let start = Date(), backing = window?.backingScaleFactor ?? 2
        var tick = 0
        walk?.invalidate()
        walk = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { t in MainActor.assumeIsolated {
            let f = CGFloat(Date().timeIntervalSince(start) / seconds)
            guard f < 1 else { t.invalidate(); layer.show([], backing, sharp: false); return }
            tick += 1
            layer.show([craft(f, tick)], backing, sharp: false)
        } }
    }
    @objc private func seen() { tick(); pause() }
    // Draws again whenever something that was read while drawing has changed.
    private func watch() {
        guard !watching else { return }
        watching = true
        withObservationTracking { render() } onChange: { [weak self] in DispatchQueue.main.async { self?.watching = false; if self?.window != nil { self?.watch() } } }
    }
    // Nothing moves while nobody can see it.
    private func pause() {
        let stop = window?.occlusionState.contains(.visible) != true || isHidden
        guard stop != paused else { return }
        paused = stop
        if stop { let t = stage.convertTime(CACurrentMediaTime(), from: nil); stage.speed = 0; stage.timeOffset = t } else {
            let t = stage.timeOffset
            (stage.speed, stage.timeOffset, stage.beginTime) = (1, 0, 0)
            stage.beginTime = stage.convertTime(CACurrentMediaTime(), from: nil) - t
        }
    }

    // ---- laying out. It takes a moment, so it is only done when someone came, went, moved, or the window changed.
    private func render() {
        let covered = store.chat != nil || store.dev != nil
        if covered != isHidden { isHidden = covered; pause() }
        guard store.state != nil, let theme = store.theme, let scroll = enclosingScrollView else { return }
        let seats = store.seats, one = store.big.flatMap { only(seats, $0) }, size = scroll.contentView.bounds.size
        if store.big != nil && one == nil { DispatchQueue.main.async { if let big = self.store.big, only(self.store.seats, big) == nil { self.store.big = nil } } }
        guard size.width > 40, size.height > 40 else { return }
        scroll.backgroundColor = theme.bg
        let crew = one ?? seats, tower = store.world == "tower"
        var quiet = crew // who is busy changes all the time and moves nobody
        for r in quiet.rooms.indices { for f in quiet.rooms[r].folders.indices { for t in quiet.rooms[r].folders[f].teams.indices { quiet.rooms[r].folders[f].teams[t].load = 0 } } }
        let plan = Plan(theme: theme.id, tower: tower, size: size, step: window?.backingScaleFactor ?? 2 >= 2 ? 0.5 : 1, big: one == nil ? nil : store.big, crew: quiet)
        if plan != planned {
            planned = plan
            let job = Job(), setup = Geometry.setup(theme.file, tower: tower, size.width, size.height), scale = Double(theme.file.scale), before = shown?.sameplace(plan) == true ? last : nil, was = one == nil ? stays : nil
            jobs.cancelAllOperations()
            jobs.addOperation {
                job.picture = Geometry.fit(tower ? Geometry.tower : Geometry.office, crew, scale, step: plan.step, all: plan.big != nil, last: before, was: was, setup)
                job.done.signal()
                DispatchQueue.main.async { if job.picture != nil, self.shown != self.planned { self.arrived(job, plan); self.watching = false; self.watch() } }
            }
            // An older one that ends while the newest is waited for here comes too late: by then `shown` is what was planned.
            // Mostly it is there at once. If not, the last picture stays until it is.
            if job.done.wait(timeout: .now() + 0.04) == .success { arrived(job, plan) }
        }
        show()
    }
    private func arrived(_ job: Job, _ plan: Plan) {
        guard let m = job.picture, let scroll = enclosingScrollView, plan.theme == store.theme.id, plan.tower == (store.world == "tower") else { return }
        job.picture = nil
        let clip = scroll.contentView, was = shown, high = frame.height, bottom = high - clip.bounds.minY - max(clip.bounds.height, was?.size.height ?? 0) // a window that just got lower still starts at the same top
        (last, shown) = (m, plan)
        if plan.big == nil && plan.tower { stays = m.stays }
        let wide = CGFloat(m.w) * m.s, tall = CGFloat(m.h) * m.s
        setFrameSize(CGSize(width: plan.size.width, height: max(tall, plan.size.height)))
        CATransaction.begin(); CATransaction.setDisableActions(true)
        stage.frame = CGRect(x: ((plan.size.width - wide) / 2).rounded(.down), y: 0, width: wide, height: tall)
        CATransaction.commit()
        // In the tower new floors go on top, so hold the view by its distance from the ground.
        var y = clip.bounds.minY
        if plan.big != was?.big || plan.tower != was?.tower { y = plan.tower ? .infinity : 0 } else if plan.tower { y = frame.height - max(0, bottom) - clip.bounds.height }
        y = max(0, min(y, frame.height - clip.bounds.height))
        if y != clip.bounds.minY { clip.scroll(to: CGPoint(x: 0, y: y)); scroll.reflectScrolledClipView(clip) }
        show()
        if plan.big != was?.big, window?.firstResponder === self, let back = order.first(where: { $0.key.hasPrefix("grow ") }) { focus(back.key) }
        if let id = wanted { wanted = nil; reveal(id, again: false) }
        store.theme.trim()
        moved()
    }

    // ---- drawing
    func spot(_ key: String) -> Spot { if let s = spots[key] { return s }; let s = Spot(key, self); spots[key] = s; return s }
    private func show() {
        // Until its own layout is there, a new theme or world waits.
        guard let m = last, let plan = shown, let t = store.theme, plan.theme == t.id, plan.tower == (store.world == "tower") else { return }
        let backing = window?.backingScaleFactor ?? 2, sharp = t.fine == 1, s = CGFloat(m.s), left = stage.frame.minX
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        paint(m, t)

        let maker = SceneSigns(store: store, m: m, big: plan.big, seats: store.seats)
        var here: [Spot] = [], twins: [String: Int] = [:], kept = Set<String>()
        rooms = [:]
        for g in m.signs {
            let name = "\(g.kind.rawValue) \(g.id)", n = (twins[name] ?? 0) + 1, key = "\(name) \(n)" // a room over several floors has a sign on each
            twins[name] = n; kept.insert(key)
            let l = signLayers[key] ?? { let l = CALayer(); signs.addSublayer(l); signLayers[key] = l; return l }()
            let (pieces, buttons) = maker.sign(g, self)
            l.show(pieces, backing, sharp: sharp)
            if g.kind == .room && n == 1 { rooms[g.id] = CGRect(x: CGFloat(g.x) * s + left, y: CGFloat(g.y) * s, width: CGFloat(g.w) * s, height: CGFloat(g.h) * s) }
            for b in buttons { b.rect.origin.x += left; here.append(b) }
        }
        for (key, l) in signLayers where !kept.contains(key) { l.removeFromSuperlayer(); signLayers[key] = nil }

        for b in m.boxes where b.id == "dev" {
            let x = spot("dev")
            (x.look, x.label, x.help) = (.room, "Developer room. Git, terminal and tools", "Developer room. Git, terminal and tools")
            x.rect = CGRect(x: CGFloat(b.x) * s + left, y: CGFloat(b.y) * s, width: CGFloat(b.w) * s, height: CGFloat(b.h) * s)
            x.act = { [store] in store.openDev() }
            here.append(x)
        }
        kept = []
        var atTable: [Piece] = [] // their signs, which the table must not hide
        for w in m.workers {
            guard let x = worker(w, m, t, s, backing, &atTable) else { continue }
            kept.insert(w.id); here.append(x)
        }
        for (id, f) in figures where !kept.contains(id) { f.layer.removeFromSuperlayer(); figures[id] = nil }
        if store.settings.developerShown ?? true, let p = m.props.first(where: { $0.name == "developer" }), let sprite = Person.sprite(store.settings.developer ?? Developer(), t, scale: s, backing: backing) {
            let box = CGRect(x: CGFloat(p.x) * s, y: CGFloat(p.y) * s, width: CGFloat(p.w) * s, height: CGFloat(p.h) * s)
            people.addSublayer(developer)
            developer.bounds = CGRect(origin: .zero, size: sprite.size)
            developer.position = CGPoint(x: ((box.midX - sprite.size.width / 2) * backing).rounded() / backing + sprite.size.width / 2, y: box.maxY - sprite.size.height / 2) // on whole pixels, feet on the floor line
            developer.show(sprite, sharp: sharp)
            let x = spot("developer") // after the room, so it is the one that is hit
            (x.look, x.label, x.help, x.rect, x.act) = (.button, "Developer", "Developer room. Git, terminal and tools", box.offsetBy(dx: left, dy: 0), { [store] in store.openDev() })
            here.append(x)
        } else { developer.removeFromSuperlayer() }
        // Beside the developer, paws on the floor line, never out of the room.
        if let p = m.props.first(where: { $0.name == "developer" }), let room = m.boxes.first(where: { $0.id == "dev" }), let sprite = Cat.sprite(store.settings.cat, fps: t.file.workers.fps, scale: s, witch: Eggs.halloween, unlucky: Eggs.friday13) {
            people.addSublayer(cat)
            cat.frame = CGRect(x: min((CGFloat(p.x) + CGFloat(p.w) / 2).rounded(.down) + 10, CGFloat(room.x + room.w) - 16) * s, y: CGFloat(p.y + p.h) * s - sprite.size.height, width: sprite.size.width, height: sprite.size.height)
            cat.show(sprite, sharp: true)
            let x = spot("cat") // a click pets it
            (x.look, x.label, x.help, x.rect, x.act) = (.button, "Cat", "Cat", cat.frame.offsetBy(dx: left, dy: 0), { [weak self] in self?.catTapped() })
            here.append(x)
        } else { cat.removeFromSuperlayer() }
        // The windows' fireworks, on New Year's days.
        windows = m.props.filter { $0.name == "window" }.map { CGRect(x: CGFloat($0.x) * s, y: CGFloat($0.y) * s, width: CGFloat($0.w) * s, height: CGFloat($0.h) * s) }
        spark(backing, sharp: sharp)
        santaTimer()
        // The painted moon at night, where SceneArt puts the real phase (Eggs.moon). The sky tile is drawn k times its art size.
        var moon: CGRect?
        if store.world == "tower", store.phase == "night", let mp = Eggs.moons[t.id], let sky = t.propSize(t.phased("skyTile", "night")) {
            let k = Geometry.up(m.w, max(1, Int(sky.width))), cell = CGFloat(k) / t.fine
            moon = CGRect(x: CGFloat(mp.x - mp.r) * cell * s, y: (CGFloat(m.ground) - sky.height * CGFloat(k) + CGFloat(mp.y - mp.r) * cell) * s, width: CGFloat(2 * mp.r) * cell * s, height: CGFloat(2 * mp.r) * cell * s)
        }
        if let moon, Eggs.moonFull(Date().timeIntervalSince1970) { // a button only when it is full
            let x = spot("moon")
            (x.look, x.label, x.help, x.rect, x.act) = (.button, "Moon", "Moon", moon.offsetBy(dx: left, dy: 0), { [weak self] in self?.moonTapped() })
            here.append(x)
        }
        // The tables come last: they stand in front of the people.
        tables.show(m.tables.map { Piece(CGRect(x: CGFloat($0.x) * s, y: CGFloat($0.y) * s, width: CGFloat($0.w) * s, height: CGFloat($0.h) * s), prop: t.prop("table")) }, backing, sharp: sharp)

        // The rare ones (see Eggs.swift). The duck goes after the workers, so a click on it is the duck's.
        var secrets: [Piece] = []
        duckLeaves?.invalidate()
        let bosses = m.workers.filter { $0.kind == .boss }.map(\.id), duckSeat = Eggs.duckDesk(bosses)
        if let duck = duckSeat, let w = m.workers.first(where: { $0.id == duck.id }) {
            duckLeaves = Timer.scheduledTimer(withTimeInterval: duck.until.timeIntervalSinceNow, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.show() } }
            let r = CGRect(x: CGFloat(w.x) * s, y: CGFloat(w.y + w.h) * s - 28, width: 30, height: 21)
            secrets.append(Eggs.duck(r))
            let x = spot("duck")
            (x.look, x.label, x.help, x.rect, x.act) = (.button, "Rubber duck", "Rubber duck", r.offsetBy(dx: left, dy: 0), { [weak self] in self?.quack() })
            here.append(x)
            if quacking {
                var balloon = Eggs.words(Self.quip, CGPoint(x: r.minX, y: r.minY - 2), t.bodyFont(t.rem), t.ink, back: t.panel)
                balloon.rect.origin.x = max(0, min(r.minX, CGFloat(m.w) * s - balloon.rect.width))
                secrets.append(balloon)
            }
        }
        if purring, cat.superlayer != nil { // over the cat, like the duck's balloon
            let h = Eggs.heart(CGRect(x: cat.frame.midX - 7, y: cat.frame.minY - 14, width: 14, height: 12))
            secrets += [h, Eggs.words("Meow", CGPoint(x: h.rect.minX, y: h.rect.minY - 2), t.bodyFont(t.rem), t.ink, back: t.panel)]
        }
        let boards = m.props.filter { $0.name == "board" }, ask = Eggs.initialled(bosses, boards.count)
        if let id = ask.desk, let w = m.workers.first(where: { $0.id == id }) { // the other end of the desk from the duck
            // On the desk top: beside the screen in the tower, at the right end of the counter in the office.
            let dot: CGFloat = 1.5, size = CGSize(width: 10 * dot, height: 7 * dot), at: CGPoint
            if store.world == "tower", let desk = Eggs.desks[t.id] {
                let body = t.pose("boss"), x = (desk.boss.item.x - body.x) * s
                at = CGPoint(x: CGFloat(w.x) * s + (w.flip ? CGFloat(w.w) * s - x - size.width : x), y: CGFloat(w.y) * s + (desk.boss.item.y - body.y) * s - size.height)
            } else {
                let front = t.propSize("front") ?? .zero
                at = CGPoint(x: (CGFloat(w.x) + CGFloat(w.w) / 2 + front.width / 2 - 8) * s - size.width, y: (CGFloat(w.y + w.h) - front.height + (t.id == "retro" ? 6 : t.id == "handheld" ? 3 : 4)) * s - size.height) // retro draws the desk top lower
            }
            secrets.append(Eggs.mug(CGRect(origin: at, size: size), cup: t.accent, moon: t.accentInk, edge: t.isLight ? t.ink : t.bg))
        }
        if let i = ask.board {
            let b = boards[i]
            secrets.append(Eggs.words(Eggs.initials, CGPoint(x: CGFloat(b.x) * s + 8, y: CGFloat(b.y + 20) * s), .monospacedSystemFont(ofSize: 9, weight: .bold), .black))
        }
        // On Pi Day a pie takes the desk that the pizza box would otherwise have, and the whiteboard gets the digits of pi.
        let pieDesk = Eggs.piDay ? bosses.sorted().first(where: { $0 != duckSeat?.id && $0 != ask.desk }) : nil
        if let id = pieDesk, let w = m.workers.first(where: { $0.id == id }) {
            secrets.append(Eggs.pie(CGRect(x: CGFloat(w.x) * s + 2, y: CGFloat(w.y + w.h) * s - 28, width: 30, height: 21)))
        }
        if let i = boards.indices.last, Eggs.piDay, ask.board != i {
            let b = boards[i]
            secrets.append(Eggs.words(Eggs.pi, CGPoint(x: CGFloat(b.x) * s + 8, y: CGFloat(b.y + 20) * s), .monospacedSystemFont(ofSize: 9, weight: .bold), .black))
        }
        if let pizza = Eggs.pizzaDesk(bosses, avoid: [duckSeat?.id, ask.desk, pieDesk].compactMap { $0 }), let w = m.workers.first(where: { $0.id == pizza.id }) {
            secrets.append(Eggs.pizza(CGRect(x: CGFloat(w.x) * s + 2, y: CGFloat(w.y + w.h) * s - 28, width: 30, height: 21)))
        }
        if Eggs.sweeping, let w = m.workers.first(where: { $0.kind == .desk }) { // beside her head
            secrets.append(Eggs.minesweeper(CGRect(x: CGFloat(w.x) * s + 48, y: CGFloat(w.y) * s - 4, width: 56, height: 41)))
        }
        // Its screen is at 27, 23 of the desk's 48 by 48 picture, which stands 4 in and 3 up. Other themes draw another desk.
        // An agent in error puts a blue screen there for a while instead of the desktop.
        let crash = Eggs.crash(store.agents.filter { $0.status == "error" }.map(\.id))
        blueLeaves?.invalidate(); blueLeaves = nil
        if t.id == "original", store.world == "tower", let w = m.workers.first(where: { $0.kind == .desk }) {
            let screen = CGRect(x: CGFloat(w.x) * s + 31 * s, y: CGFloat(w.y + w.h) * s - 28 * s, width: 13 * s, height: 9 * s)
            if let crash {
                blueLeaves = Timer.scheduledTimer(withTimeInterval: crash.timeIntervalSinceNow, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.show() } }
                secrets.append(Eggs.bluescreen(screen))
            } else if Eggs.desktop { secrets.append(Eggs.wallpaper(screen)) }
        }
        // Pumpkins on 31 October, coffee from two to four at night, beside the screen of everyone at a desk in the tower.
        _ = store.hour // so that the hour's turn draws them, and takes them away
        if store.world == "tower", let desk = Eggs.desks[t.id], Eggs.halloween || Eggs.smallHours {
            for w in m.workers where (w.kind == .boss && w.id != ask.desk) || w.kind == .helper { // the mug has that spot
                let body = t.pose(w.kind.rawValue), at = (w.kind == .boss ? desk.boss : desk.helper).item, side = (t.id == "retro" || t.id == "handheld" ? 5 : 7) * s
                let x = (at.x - CGFloat(body.x)) * s, r = CGRect(x: CGFloat(w.x) * s + (w.flip ? CGFloat(w.w) * s - x - side : x), y: CGFloat(w.y) * s + (at.y - CGFloat(body.y)) * s - side, width: side, height: side)
                secrets.append(Eggs.halloween ? Eggs.pumpkin(r) : Eggs.coffee(r))
            }
        }
        // Five quick clicks on a coffee machine (see coffeeTapped).
        for (i, p) in m.props.filter({ $0.name == "coffee" }).enumerated() {
            let r = CGRect(x: CGFloat(p.x) * s, y: CGFloat(p.y) * s, width: CGFloat(p.w) * s, height: CGFloat(p.h) * s)
            let x = spot("coffee \(i)")
            (x.look, x.label, x.help, x.rect, x.act) = (.button, "Coffee machine", "Coffee machine", r.offsetBy(dx: left, dy: 0), { [weak self] in self?.coffeeTapped(i) })
            here.append(x)
            if spilling == i { secrets.append(Eggs.overflow(r)) }
        }
        if Eggs.leapDay { // the developer's hat, and the sign that says why
            if developer.superlayer != nil { secrets.append(Eggs.frogHat(CGRect(x: developer.frame.midX - 6.5 * s, y: developer.frame.minY - 3 * s, width: 13 * s, height: 6.5 * s))) }
            var sign = Eggs.words(Eggs.leapWords, .zero, t.bodyFont(t.rem), t.ink, back: t.panel)
            sign.rect.origin = CGPoint(x: max(0, (CGFloat(m.w) * s - sign.rect.width) / 2), y: 4)
            secrets.append(sign)
        }
        if let moon, let until = faceUntil, Date() < until { secrets.append(Eggs.moonFace(moon)) }
        if plan.tower, let room = m.boxes.first(where: { $0.id == "dev" }), let sign = m.signs.first(where: { $0.kind == .room && $0.id == "dev" }) {
            func points(_ x: Int, _ y: Int, _ w: Int, _ h: Int) -> CGRect { CGRect(x: CGFloat(x) * s, y: CGFloat(y) * s, width: CGFloat(w) * s, height: CGFloat(h) * s) }
            let box = points(room.x, room.y, room.w, room.h), under = CGFloat(sign.y + sign.h) * s + (plan.tower ? 18 : 6), wall = CGRect(x: box.minX + 8, y: under, width: box.width - 16, height: (box.maxY - under) * 0.6) // not down on the floor
            let things = m.props.map { points($0.x, $0.y, $0.w, $0.h) }.filter(box.intersects) + (cat.superlayer == nil ? [] : [cat.frame])
            if let p = Eggs.plaque(in: wall, near: m.props.first { $0.name == "developer" }.map { points($0.x, $0.y, $0.w, $0.h).midX } ?? box.midX, clear: things) {
                secrets.append(p)
                let x = spot("plaque")
                (x.look, x.label, x.help, x.rect, x.act) = (.button, Eggs.maker, Eggs.maker, p.rect.offsetBy(dx: left, dy: 0), { [weak self] in self?.plaqueTapped() })
                here.append(x)
            }
        }
        if plan.tower && makerShown, let seen = enclosingScrollView?.contentView.bounds { // over everything, in the middle of what is in view
            var p = Eggs.words(Eggs.maker, .zero, .monospacedSystemFont(ofSize: 13, weight: .bold), Eggs.brass.ink, back: Eggs.brass.back)
            p.border = Eggs.brass.edge
            p.rect.origin = CGPoint(x: (seen.midX - left - p.rect.width / 2).rounded(), y: (seen.midY - p.rect.height / 2).rounded())
            secrets.append(p)
        }
        plates.show(atTable + secrets, backing, sharp: sharp)

        // What each manager is doing hangs over its head, in front of the cloud that says it thinks.
        let doing = m.signs.compactMap { maker.step($0, self) }
        steps.show(doing.flatMap(\.pieces), backing, sharp: sharp)
        for d in doing { d.spot.rect.origin.x += left; here.append(d.spot) }

        mergeLeaves?.invalidate(); mergeLeaves = nil
        if let next = store.agents.map({ $0.merged / 1000 + 600 - Date().timeIntervalSince1970 }).filter({ $0 > 0 }).min() {
            mergeLeaves = Timer.scheduledTimer(withTimeInterval: next + 1, repeats: false) { [weak self] _ in MainActor.assumeIsolated { self?.show() } }
        }
        order = here
        let keys = Set(here.map(\.key))
        spots = spots.filter { keys.contains($0.key) }
        if let f = focused, !keys.contains(f) { focused = nil }
        if rects != here.map(\.rect) {
            rects = here.map(\.rect)
            removeAllToolTips()
            for r in rects { addToolTip(r, owner: self, userData: nil) }
            window?.invalidateCursorRects(for: self)
            NSAccessibility.post(element: self, notification: .layoutChanged)
        }
        if selected != store.selected {
            let was = selected
            selected = store.selected
            if let id = selected, let r = node(id) { DispatchQueue.main.async { self.scrollToVisible(r) } }
            // Closed with the keyboard: go on from the worker it belonged to.
            if selected == nil, let was, spots["worker \(was)"] != nil { focused = "worker \(was)"; if NSApp.currentEvent?.type == .keyDown && !isHidden { byKey = true; window?.makeFirstResponder(self) } }
        }
        mark()
        hover()
    }
    private static let quip = "Quack! Have you tried explaining it?"
    private func quack() {
        guard !quacking else { return }
        quacking = true; show()
        NSAccessibility.post(element: self, notification: .announcementRequested, userInfo: [.announcement: Self.quip])
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in self?.quacking = false; self?.show() }
    }
    // Ten clicks on the cat within three seconds: a red dot dances on the floor for it to chase. Each click still pets it.
    private func plaqueTapped() {
        guard !makerShown else { return }
        makerShown = true; show()
        NSAccessibility.post(element: self, notification: .announcementRequested, userInfo: [.announcement: Eggs.maker])
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in self?.makerShown = false; self?.show() }
    }
    private func catTapped() {
        let now = Date()
        catTaps = (catTaps + [now]).filter { now.timeIntervalSince($0) < 3 }
        if catTaps.count == 10 { catTaps = []; laserDance() }
        purr()
    }
    private func coffeeTapped(_ machine: Int) {
        let now = Date()
        coffeeTaps = (coffeeTaps + [now]).filter { now.timeIntervalSince($0) < 3 }
        guard coffeeTaps.count >= 5, spilling == nil else { return }
        coffeeTaps = []; spilling = machine; show()
        NSAccessibility.post(element: self, notification: .announcementRequested, userInfo: [.announcement: "The coffee overflows"])
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in self?.spilling = nil; self?.show() }
    }
    private func laserDance() {
        guard !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, cat.superlayer != nil else { return }
        let x = cat.frame.midX, floor = cat.frame.maxY, reach = cat.frame.width * 3
        flight(laser, &laserWalk, seconds: 6) { f, _ in Eggs.laser(CGRect(x: x + sin(f * 6 * CGFloat.pi) * reach, y: floor - 4, width: 4, height: 4)) }
    }
    // Petting the cat: a heart and a purr for two seconds, as the duck quacks.
    private func purr() {
        guard !purring else { return }
        purring = true; show()
        NSAccessibility.post(element: self, notification: .announcementRequested, userInfo: [.announcement: "Meow"])
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.purring = false; self?.show() }
    }
    // Turns the fireworks over every half second, and stops when it is no longer the date. Reduce motion keeps one still burst.
    private func spark(_ backing: CGFloat, sharp: Bool) {
        let on = Eggs.newYear && !windows.isEmpty
        sparks.show(on ? Eggs.fireworks(windows, frame: sparkFrame) : [], backing, sharp: sharp)
        guard on, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { sparkClock?.invalidate(); sparkClock = nil; return }
        guard sparkClock == nil else { return }
        sparkClock = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.sparkFrame += 1; self?.spark(self?.window?.backingScaleFactor ?? 2, sharp: self?.store.theme.fine == 1) } }
    }
    // Seven clicks on the full moon give it a face for four seconds.
    private func moonTapped() {
        moonTaps += 1
        guard moonTaps == 7 else { return }
        moonTaps = 0; faceUntil = Date() + 4; show()
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in self?.show() }
    }
    // Santa flies once a minute on 25 December, and never with reduce motion on. The timer stops on other days.
    private func santaTimer() {
        guard Eggs.christmas, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { santaClock?.invalidate(); santaClock = nil; return }
        guard santaClock == nil else { return }
        santaClock = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] t in MainActor.assumeIsolated {
            guard Eggs.christmas, let self else { t.invalidate(); self?.santaClock = nil; return }
            self.fly()
        } }
        fly()
    }
    // A flight takes 14 seconds, left to right above the scene.
    private func fly() {
        let width = bounds.width
        flight(santa, &santaWalk, seconds: 14) { f, _ in Eggs.santa(CGRect(x: -50 + f * (width + 50), y: 10, width: 50, height: 16)) }
    }
    private func paint(_ m: Geometry.Picture, _ t: Theme) {
        let now = Art(theme: t.id, phase: store.phase, s: m.s, w: m.w, h: m.h, wall: m.o.wall, boxes: m.boxes, props: m.props, hill: Eggs.hillFrame(m.props.filter { $0.name == "art" }.count))
        for l in [ground, before] { l.frame = stage.bounds; l.magnificationFilter = t.fine > 1 ? .linear : .nearest; l.minificationFilter = l.magnificationFilter }
        guard now != art else { return }
        // When only the hour changed, the old picture fades out over the new one.
        if let art, art.phase != now.phase, art.theme == now.theme, art.s == now.s, art.w == now.w, art.h == now.h, art.boxes == now.boxes, art.props == now.props, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            before.contents = ground.contents
            before.opacity = 0
            let fade = CABasicAnimation(keyPath: "opacity")
            (fade.fromValue, fade.toValue, fade.duration, fade.timingFunction) = (1, 0, 4, CAMediaTimingFunction(name: .easeInEaseOut))
            CATransaction.begin() // of its own: the workers' animations never end
            CATransaction.setCompletionBlock { [weak before] in if before?.animation(forKey: "fade") == nil { before?.contents = nil } }
            before.add(fade, forKey: "fade")
            CATransaction.commit()
        } else { before.contents = nil }
        art = now
        ground.contents = SceneArt(theme: t, m: m, isTower: shown!.tower, phase: store.phase).draw()
    }
    private func worker(_ w: Geometry.Person, _ m: Geometry.Picture, _ t: Theme, _ s: CGFloat, _ backing: CGFloat, _ atTable: inout [Piece]) -> Spot? {
        let desk = w.kind == .desk, box = CGRect(x: CGFloat(w.x) * s, y: CGFloat(w.y) * s, width: CGFloat(w.w) * s, height: CGFloat(w.h) * s)
        var who = Who(provider: "desk", world: store.world), label = "Front desk. Start a new agent", over: [Piece] = [], on = false, act = { [store] in store.newAgent() }
        if !desk {
            guard let a = store.agent(w.id) else { return nil }
            who = store.who(a, kind: w.kind.rawValue, status: w.kind == .rest ? "idle" : a.status)
            who.flip = w.flip
            label = a.described + (store.isUnread(a) ? ", new reply" : "")
            on = store.selected == a.id
            act = { [store] in store.toggle(a.id) }
            // Employees and people at a table have no name plate of their own.
            if let limit = a.limit, w.kind == .helper || w.kind == .meet {
                let r = CGRect(x: box.width - 34, y: box.height - 30, width: 34, height: 30)
                over.append(Piece(r, back: t.fill, border: t.edge))
                if let f = SceneSigns(store: store, m: m, big: nil, seats: Seats()).flag(limit, r.insetBy(dx: 4, dy: 4)) { over.append(f) }
            }
            // Seen from the other side of the table a character is mirrored, but what its bubble says must not be.
            if w.kind == .meet, w.flip, let at = t.pose("meet").say, let p = t.prop("say.\(who.status)"), let size = t.propSize("say.\(who.status)") {
                over.insert(Piece(CGRect(x: box.width - (at.x + at.w) * s, y: (at.y - t.pose("meet").y) * s, width: size.width * s, height: size.height * s), prop: p), at: 0)
            }
            // What level of model it runs on. Helpers in the hard hat are only a picture of their manager's work.
            let pose = t.pose(w.kind.rawValue)
            if !a.level.isEmpty, !a.id.hasSuffix("/mcp"), let area = (store.world == "tower" ? pose.towerPlate : nil) ?? pose.plate, let p = Plate.make(t, provider: a.provider, level: a.level, area: area) {
                let r = CGRect(x: w.flip ? box.width - p.rect.maxX * s : p.rect.minX * s, y: p.rect.minY * s, width: p.rect.width * s, height: p.rect.height * s)
                if w.kind == .meet { atTable.append(Piece(r.offsetBy(dx: box.minX, dy: box.minY), prop: p.image)) } else { over.append(Piece(r, prop: p.image)) }
            }
            if store.world == "tower", w.kind == .boss || w.kind == .helper, let desk = Eggs.desks[t.id] {
                let merged = Date().timeIntervalSince1970 - a.merged / 1000 < 600
                if merged || a.step == "Opening a pull request" {
                    let q = (w.kind == .boss ? desk.boss : desk.helper).screen, x = (q.minX - pose.x) * s
                    over.append(Eggs.screen(CGRect(x: w.flip ? box.width - x - q.width * s : x, y: (q.minY - pose.y) * s, width: q.width * s, height: q.height * s), merged: merged))
                }
            }
            if a.pr == "changes" && a.parentId == nil { over.append(SceneSigns.changes(t.bad)) }
            if on { over.append(Piece(CGRect(x: 0, y: box.height, width: box.width, height: 5), back: t.accent)) }
        } else if let p = t.prop("front"), let size = t.propSize("front") { // the receptionist sits behind the counter
            over.append(Piece(CGRect(x: 0, y: box.height - size.height * s, width: size.width * s, height: size.height * s), prop: p))
        }
        let f = figures[w.id] ?? { let f = Figure(); figures[w.id] = f; return f }()
        people.addSublayer(f.layer) // in this order, also when it is there already
        let sprite = t.sprite(who, scale: s, backing: backing), x = spot("worker \(w.id)")
        f.layer.frame = box
        f.sprite = sprite
        f.asleep = who.status == "idle" && w.kind != .rest // duller outside the break room
        f.body.bounds = CGRect(origin: .zero, size: sprite.size)
        f.body.position = CGPoint(x: (desk ? 4 * s : 0) + sprite.size.width / 2, y: box.height - (desk ? 3 * s : 0) - sprite.size.height / 2)
        if Eggs.leapDay { // on top of everything of theirs, also the front desk's counter
            let pose = t.pose(w.kind.rawValue)
            let h = Eggs.head(t.id, w.kind.rawValue, office: store.world != "tower"), size = CGSize(width: h.wide * s, height: h.wide * s / 2)
            var x0 = (h.at.x - pose.x) * s + (desk ? 4 * s : 0)
            if w.flip { x0 = box.width - x0 }
            over.append(Eggs.frogHat(CGRect(x: x0 - size.width / 2, y: (h.at.y - pose.y) * s - (desk ? 3 * s : 0) - 2 * s, width: size.width, height: size.height)))
        }
        f.show(lit: hovered === x, sharp: t.fine == 1)
        f.over.show(over, backing, sharp: t.fine == 1)
        (x.look, x.label, x.help, x.on, x.act) = (.worker, label, label, on, act)
        // On a sofa the name above belongs to it too, so there is as much to click as at a desk.
        let above = w.kind == .rest ? CGFloat(m.o.tag2) * s : 0
        x.rect = CGRect(x: box.minX + stage.frame.minX, y: box.minY - above, width: box.width, height: box.height + above)
        return x
    }

    // ---- finding people. Someone who is not on screen because the room is too full is found at the manager's desk, or at the sign of the room.
    private func node(_ id: String) -> CGRect? {
        if let x = spots["worker \(id)"] { return x.rect }
        guard let a = store.agent(id) else { return nil }
        if let boss = a.parentId, let x = spots["worker \(boss)"] { return x.rect }
        return last.flatMap { rooms[SceneSigns(store: store, m: $0, big: nil, seats: store.seats).roomOf(a)] }
    }
    private func reveal(_ id: String, again: Bool = true) {
        if again && spots["worker \(id)"] == nil { wanted = id } // on its way in
        guard let r = node(id), let scroll = enclosingScrollView else { return }
        let clip = scroll.contentView
        clip.scroll(to: CGPoint(x: 0, y: max(0, min(r.midY - clip.bounds.height / 2, frame.height - clip.bounds.height))))
        scroll.reflectScrolledClipView(clip)
    }
    // One room alone with everyone in it, and back again.
    func maximise(_ id: String) { store.big = store.big == nil ? id : nil }

    // ---- the mouse
    private func hit(_ p: CGPoint) -> Spot? { order.last { $0.rect.contains(p) } }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect], owner: self))
    }
    override func mouseMoved(with event: NSEvent) { hover(event.locationInWindow) }
    override func mouseEntered(with event: NSEvent) { hover(event.locationInWindow) }
    override func mouseExited(with event: NSEvent) { hover(nil) }
    // The scene moved under a mouse that stood still.
    private func hover() { hover(window?.isKeyWindow == true ? window?.mouseLocationOutsideOfEventStream : nil) }
    private func hover(_ mouse: CGPoint?) {
        var now: Spot?
        if let mouse, !isHidden, let content = window?.contentView, content.hitTest(content.superview?.convert(mouse, from: nil) ?? mouse) === self { now = hit(convert(mouse, from: nil)) } // not through the pop-up over it
        guard now !== hovered || now != nil else { return }
        let was = hovered
        hovered = now
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        let t = store.theme!
        for x in [was, now] {
            guard let x else { continue }
            if x.look == .worker { figures[String(x.key.dropFirst(7))]?.show(lit: x === now, sharp: t.fine == 1) }
            if x.look == .table { for case let l as PieceLayer in signLayers["\(x.key) 1"]?.sublayers ?? [] where l.borderWidth > 0 { (l.borderColor, l.borderWidth) = ((x === now ? t.accent : t.edge).cgColor, x === now ? 3 : 2) } }
        }
        glow.isHidden = now == nil || now?.look == .worker || now?.look == .table
        if let now, !glow.isHidden {
            glow.frame = now.rect.offsetBy(dx: -stage.frame.minX, dy: 0)
            glow.backgroundColor = now.look == .room ? nil : CGColor(gray: 1, alpha: 0.16)
            (glow.borderColor, glow.borderWidth) = (t.accent.cgColor, now.look == .room ? 4 : 0)
        }
    }
    override func resetCursorRects() { for x in order { addCursorRect(x.rect, cursor: .pointingHand) } }
    override func mouseDown(with event: NSEvent) { pressed = hit(convert(event.locationInWindow, from: nil)); byKey = false; if let pressed { focused = pressed.key }; mark() }
    override func mouseUp(with event: NSEvent) {
        let x = hit(convert(event.locationInWindow, from: nil))
        if let x, x === pressed { x.act() }
        pressed = nil
    }
    func view(_ view: NSView, stringForToolTip tag: NSView.ToolTipTag, point: NSPoint, userData data: UnsafeMutableRawPointer?) -> String { hit(point)?.help ?? "" }

    // ---- the keyboard: Tab goes from one to the next and then out, the arrows to whatever is nearest that way.
    override var acceptsFirstResponder: Bool { !order.isEmpty && !isHidden }
    override var canBecomeKeyView: Bool { acceptsFirstResponder }
    override func becomeFirstResponder() -> Bool {
        if let e = NSApp.currentEvent, e.type == .keyDown {
            byKey = true
            if e.keyCode == 48 { focused = (e.modifierFlags.contains(.shift) ? order.last : order.first)?.key }
            focus(focused ?? order.first?.key)
        }
        return true
    }
    override func resignFirstResponder() -> Bool { byKey = false; mark(); return true }
    func focus(_ key: String?) {
        focused = key; byKey = true
        mark()
        guard let key, let x = spots[key] else { return }
        scrollToVisible(x.rect.insetBy(dx: 0, dy: -12))
        NSAccessibility.post(element: x, notification: .focusedUIElementChanged)
    }
    private func mark() {
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        let x = focused.flatMap { spots[$0] }
        ring.isHidden = x == nil || !byKey
        guard let x, !ring.isHidden else { return }
        ring.borderColor = store.theme.accent.cgColor
        ring.frame = x.rect.offsetBy(dx: -stage.frame.minX, dy: 0).insetBy(dx: x.look == .room || x.look == .button ? 0 : -3, dy: x.look == .room || x.look == .button ? 0 : -3)
    }
    override func keyDown(with event: NSEvent) {
        let at = order.firstIndex { $0.key == focused }
        switch event.keyCode {
        case 48: // Tab
            let back = event.modifierFlags.contains(.shift), next = at.map { $0 + (back ? -1 : 1) } ?? (back ? order.count - 1 : 0)
            if order.indices.contains(next) { focus(order[next].key) } else if back { window?.selectKeyView(preceding: self) } else { window?.selectKeyView(following: self) }
        case 123, 124, 125, 126:
            guard let at else { focus(order.first?.key); return }
            let from = CGPoint(x: order[at].rect.midX, y: order[at].rect.midY)
            func far(_ x: Spot) -> CGFloat? { // how far it is that way, and how much to the side counts twice
                let dx = x.rect.midX - from.x, dy = x.rect.midY - from.y, (along, aside) = event.keyCode == 123 ? (-dx, dy) : event.keyCode == 124 ? (dx, dy) : event.keyCode == 125 ? (dy, dx) : (-dy, dx)
                return along > 1 ? along + 2 * abs(aside) : nil
            }
            if let x = order.compactMap({ x in far(x).map { (x, $0) } }).min(by: { $0.1 < $1.1 })?.0 { focus(x.key) }
        case 36, 49, 76: if let at { order[at].act() } // Return and Space
        case 53: store.back()
        default: super.keyDown(with: event)
        }
    }

    // ---- VoiceOver
    override func isAccessibilityElement() -> Bool { true }
    override func accessibilityChildren() -> [Any]? { order }
    override var accessibilityFocusedUIElement: Any? { focused.flatMap { spots[$0] } ?? self }
    override func accessibilityHitTest(_ point: NSPoint) -> Any? { window.flatMap { hit(convert($0.convertPoint(fromScreen: point), from: nil)) } ?? self }
}
