// The rooms and furniture as one small picture at art size.
import AppKit

let SHARED = ["desk": "Front desk", "break": "Break room", "meeting": "Meeting room", "dev": "Developer room"]

@MainActor struct SceneArt {
    let theme: Theme, m: Geometry.Picture, isTower: Bool, phase: String

    // A project's room and the shared rooms belong to no provider, so they are neutral.
    static func colour(_ t: Theme, _ provider: String?, _ id: String) -> (main: NSColor, dark: NSColor) { t.provider(provider.map { known(t, $0) } ?? id) ?? (t.muted, t.panel) }
    private static func known(_ t: Theme, _ id: String) -> String { t.file.provider[id] != nil || SHARED[id] != nil ? id : "other" }
    private func colour(_ b: Geometry.Box) -> (main: NSColor, dark: NSColor) { Self.colour(theme, b.provider, b.id) }
    private func tileOf(_ b: Geometry.Box) -> String { b.id == "desk" ? "break" : b.provider.map { Self.known(theme, $0) } ?? (SHARED[b.id] != nil ? b.id : "other") }

    func draw() -> CGImage? {
        let t = theme, fine = Int(t.fine), high = m.h, head = m.o.head, tag = m.o.tag, wall = m.o.wall, thin = 1 / t.fine
        guard let c = CGContext(data: nil, width: m.w * fine, height: high * fine, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        c.interpolationQuality = .none
        c.scaleBy(x: t.fine, y: t.fine)
        // Everything below counts from the top left; Core Graphics counts from the bottom.
        func at(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: x, y: CGFloat(high) - y - h, width: w, height: h) }
        func box(_ x: Int, _ y: Int, _ w: Int, _ h: Int) -> CGRect { at(CGFloat(x), CGFloat(y), CGFloat(w), CGFloat(h)) }
        func size(_ name: String) -> (w: Int, h: Int) { let s = t.propSize(name) ?? .zero; return (Int(s.width), Int(s.height)) }
        func put(_ name: String, _ x: Int, _ y: Int) { if let p = t.prop(name) { let s = size(name); c.draw(p, in: box(x, y, s.w, s.h)) } }
        func tile(_ name: String, _ x: Int, _ y: Int, _ w: Int, _ h: Int) {
            guard let p = t.prop(name), w > 0, h > 0 else { return }
            let s = size(name)
            c.saveGState(); c.clip(to: box(x, y, w, h))
            for j in stride(from: y, to: y + h, by: s.h) { for i in stride(from: x, to: x + w, by: s.w) { c.draw(p, in: box(i, j, s.w, s.h)) } }
            c.restoreGState()
        }
        func fill(_ colour: NSColor, _ r: CGRect) { c.setFillColor(colour.cgColor); c.fill(r) }
        func frame(_ colour: NSColor, _ b: Geometry.Box) {
            let (x, y, w, h) = (CGFloat(b.x), CGFloat(b.y), CGFloat(b.w), CGFloat(b.h))
            for r in [at(x, y, w, thin), at(x, y + h - thin, w, thin), at(x, y, thin, h), at(x + w - thin, y, thin, h)] { fill(colour, r) }
        }
        let frames = m.props.filter { $0.name == "art" }, hill = Eggs.hillFrame(frames.count), inside = t.prop("art").map(Eggs.solid) ?? .zero
        func things() {
            for p in m.props where p.name != "window" { put(p.name, p.x, p.y) }
            if Eggs.piDay, let p = m.props.last(where: { $0.name == "board" }), let image = t.prop("board") {
                let s = size("board")
                Eggs.drawnPie(c, t.id, image, box(p.x, p.y, s.w, s.h), size: CGSize(width: s.w, height: s.h))
            }
            for (i, p) in frames.enumerated() { // our own pictures, inside the theme's frame
                let s = size("art"), whole = box(p.x, p.y, s.w, s.h)
                let r = CGRect(x: whole.minX + inside.minX * whole.width, y: whole.minY + inside.minY * whole.height, width: inside.width * whole.width, height: inside.height * whole.height).insetBy(dx: 2, dy: 2)
                if !r.isNull && !r.isEmpty { Eggs.painting(c, r, i + m.w / 7, hill: i == hill) }
            }
        }
        // The light of the hour lies over rooms and furniture. The sky and the windows are painted for the hour already, and signs
        // and workers are drawn after it, so what the user reads never changes.
        func light(_ r: CGRect) { if let l = t.file.phases?[phase]?.light, l.count == 4, l[3] > 0 { fill(NSColor(srgbRed: l[0] / 255, green: l[1] / 255, blue: l[2] / 255, alpha: l[3]), r) } }

        if isTower {
            let b = m.building, gh = size("ground").h, ground = m.ground
            let name = t.phased("skyTile", phase)
            if let sky = t.prop(name) {
                let s = size(name), k = up(m.w, s.w) // k: one sky, so that there is one moon
                if let row = sky.cropping(to: CGRect(x: 0, y: 0, width: sky.width, height: fine)) { c.draw(row, in: box(0, 0, s.w * k, ground)) } // the sky above the tile, from its top row
                let skyBox = box(0, ground - s.h * k, s.w * k, s.h * k)
                c.interpolationQuality = fine > 1 ? .high : .none // only the sky is ever enlarged
                c.draw(sky, in: skyBox)
                c.interpolationQuality = .none
                if phase == "night" { Eggs.moon(c, sky, t.id, skyBox, age: Eggs.moonAge(Date().timeIntervalSince1970)) } // the real phase, over the painted moon
            }
            tile("ground", 0, ground, m.w, gh)
            tile("earth", 0, ground + gh, m.w, high - ground - gh) // around the basement
            light(box(0, ground, m.w, high - ground))
            // Whole pieces of roof in the middle; only the ledge runs on to the edges, so no water tank is cut in half.
            let r = size("roof"), n = b.w / max(1, r.w), start = b.x + (b.w - n * r.w) / 2, end = start + n * r.w
            if n == 0 { tile("roof", b.x, b.y - r.h, b.w, r.h) } else if let roof = t.prop("roof") {
                for i in 0..<n { put("roof", start + i * r.w, b.y - r.h) }
                let ledge = Self.ledge(roof) / fine
                for (from, to) in [(b.x, start), (end, b.x + b.w)] where to > from {
                    guard let strip = roof.cropping(to: CGRect(x: 0, y: (r.h - max(1, ledge)) * fine, width: roof.width, height: max(1, ledge) * fine)) else { continue }
                    c.saveGState(); c.clip(to: box(from, b.y - max(1, ledge), to - from, max(1, ledge)))
                    for i in stride(from: from / r.w * r.w, to: to, by: r.w) { c.draw(strip, in: box(i, b.y - max(1, ledge), r.w, max(1, ledge))) }
                    c.restoreGState()
                }
            }
            fill(t.line, box(b.x, b.y, b.w, b.h))
            if let dev = m.boxes.first(where: { $0.id == "dev" }) { // the ground shows through the tower, over the basement
                tile("ground", b.x, ground, b.w, gh); tile("earth", b.x, ground + gh, b.w, dev.y - ground - gh)
            }
            for l in m.lifts { // one unbroken shaft (the sprite's top row, stretched), with doors only at its floors: top and bottom
                if let p = t.prop("lift"), let row = p.cropping(to: CGRect(x: 0, y: 0, width: p.width, height: fine)) { c.draw(row, in: box(l.x, l.y, l.w, l.h)) }
                put("lift", l.x, l.y + l.h - size("lift").h)
                put("lift", l.x, l.y)
            }
            for r in m.boxes {
                fill(colour(r).dark, box(r.x, r.floor - tag, r.w, r.y + r.h - r.floor + tag))
                tile("level." + tileOf(r), r.x, r.y + r.h - m.o.floor, r.w, m.o.floor)
            }
            // The theme's wall decor, each next to a different one, only where nothing stands or sits: nothing ever covers a porthole or a picture.
            var decos: [String] = []
            while t.propSize("deco.\(decos.count)") != nil { decos.append("deco.\(decos.count)") }
            let taken = m.props.map { box($0.x, $0.y, $0.w, $0.h) } + m.tables.map { box($0.x, $0.y, $0.w, $0.h) } + m.workers.map { box($0.x, $0.y, $0.w, $0.h) }
            var hung = 0
            if !decos.isEmpty { for r in m.boxes where r.id != "dev" {
                for x in stride(from: r.x + 5, to: r.x + r.w - 22, by: 30) {
                    let name = decos[hung % decos.count], s = size(name), y = r.y + r.h - m.o.floor + 5
                    if !taken.contains(where: { $0.intersects(box(x - 2, y - 2, s.w + 4, s.h + 4)) }) { put(name, x, y); hung += 1 }
                }
            } }
            things()
            light(box(b.x, b.y, b.w, b.h))
            for r in m.boxes {
                fill(colour(r).main, box(r.x, r.y, r.w, head)) // a solid bar, so that it stands out from the wall and the names below it
                fill(t.line, box(r.x, r.y, r.w, 1))
                fill(t.line, box(r.x, r.y + head - 1, r.w, 1))
                if !r.first { fill(t.line, box(r.x - 1, r.y, 1, r.h)) }
            }
        } else {
            tile("floorTile", 0, wall, m.w, high - wall)
            if wall > 0 { tile("wallTile", 0, 0, m.w, wall) }
            for b in m.boxes { if b.kind == .room { fill(colour(b).dark, box(b.x, b.y, b.w, b.h)) } else { tile("room." + tileOf(b), b.x, b.y, b.w, b.h) } }
            things()
            light(box(0, 0, m.w, high))
            for b in m.boxes where b.kind != .folder || !b.alone {
                let l = colour(b)
                fill(l.dark, box(b.x, b.y, b.w, b.kind == .folder ? tag + 1 : head))
                frame(b.kind == .folder ? l.main.blended(withFraction: 0.5, of: l.dark) ?? l.main : l.main, b) // the same hue as the room around it, only quieter
            }
        }
        // Every other window shows the view mirrored, so neighbours do not look out on the same sky.
        // shortcut: two views only (the painted one and its mirror image), upgrade: paint more window variants per theme in art/*.py
        for (i, p) in m.props.filter({ $0.name == "window" }).enumerated() {
            guard let img = t.prop(t.phased("window", phase)) else { continue }
            let s = size(t.phased("window", phase)), r = box(p.x, p.y, s.w, s.h)
            c.saveGState()
            if i % 2 == 1 { c.translateBy(x: r.midX, y: 0); c.scaleBy(x: -1, y: 1); c.translateBy(x: -r.midX, y: 0) }
            c.draw(img, in: r)
            c.restoreGState()
        }
        return c.makeImage()
    }
    private func up(_ a: Int, _ b: Int) -> Int { Geometry.up(a, max(1, b)) }
    // How many rows at the bottom of the roof are solid from side to side.
    private static func ledge(_ roof: CGImage) -> Int {
        guard let data = roof.dataProvider?.data, let p = CFDataGetBytePtr(data) else { return 1 }
        var n = 0
        while n < roof.height, (0..<roof.width).allSatisfy({ p[(roof.height - 1 - n) * roof.bytesPerRow + $0 * 4 + 3] != 0 }) { n += 1 }
        return n
    }
}
