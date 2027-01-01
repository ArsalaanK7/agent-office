import AppKit

// Small secrets. They change with the clock hour, so they stay put while one looks and are seldom there.
@MainActor enum Eggs {
    static let initials = "A.S.K"
    private static var hour: UInt64 { UInt64(Date().timeIntervalSince1970 / 3600) }
    // A number for this hour, a different one for each egg.
    private static func roll(_ egg: UInt64) -> UInt64 { var x = (hour &+ egg << 32) &* 0x9E3779B97F4A7C15; x ^= x >> 29; x &*= 0xBF58476D1CE4E5B9; return x ^ (x >> 32) }
    // The duck: about one hour in thirty-six, on one manager's desk only. It stays ten minutes at most, and leaves with its manager.
    private static var perch: (hour: UInt64, id: String, until: Date)?
    static func duckDesk(_ desks: [String], now: Date = Date()) -> (id: String, until: Date)? {
        if perch?.hour != hour {
            guard !desks.isEmpty, roll(1) % 36 == 0 else { return nil }
            perch = (hour, desks.sorted()[Int(roll(2) % UInt64(desks.count))], now + 600)
        }
        guard let p = perch, now < p.until, desks.contains(p.id) else { return nil }
        return (p.id, p.until)
    }
    // The pizza box: about one hour in thirty-six, on a manager's desk that no duck is on, for ten minutes at most.
    private static var pizza: (hour: UInt64, id: String, until: Date)?
    static func pizzaDesk(_ desks: [String], avoid: [String], now: Date = Date()) -> (id: String, until: Date)? {
        if pizza?.hour != hour {
            let free = desks.filter { !avoid.contains($0) }.sorted()
            guard !free.isEmpty, roll(9) % 36 == 0 else { return nil }
            pizza = (hour, free[Int(roll(10) % UInt64(free.count))], now + 600)
        }
        guard let p = pizza, now < p.until, desks.contains(p.id) else { return nil }
        return (p.id, p.until)
    }
    // The front desk plays Minesweeper: about one hour in forty-five.
    static var sweeping: Bool { roll(5) % 45 == 0 }
    static func minesweeper(_ r: CGRect) -> Piece {
        // top row first; "#" not opened yet, "F" a flag, "." empty
        let rows = ["..1###F#", "..12####", "...1F###", "111122##", "##F#####"]
        return Piece(r, key: "mines \(r.width)") { c, size in
            let cell = size.width / 8, high = cell * CGFloat(rows.count)
            func fill(_ colour: NSColor, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) { c.setFillColor(colour.cgColor); c.fill(CGRect(x: x, y: y, width: w, height: h)) }
            fill(.lightGray, 0, 0, size.width, size.height)
            fill(NSColor(srgbRed: 0, green: 0, blue: 0.55, alpha: 1), 0, high, size.width, size.height - high) // the title bar
            for (i, row) in rows.enumerated() { for (j, mark) in row.enumerated() {
                let x = CGFloat(j) * cell, y = high - CGFloat(i + 1) * cell // drawn from the bottom
                let shut = mark == "#" || mark == "F"
                fill(.gray, x, y, cell, cell)
                fill(shut ? .white : .lightGray, x, y + 0.5, cell - 0.5, cell - 0.5)
                if shut { fill(.lightGray, x + 1, y + 1, cell - 2, cell - 2) }
                if mark == "F" { fill(.black, x + cell / 2, y + 1.5, 1, cell - 3); fill(.red, x + 2, y + cell / 2, cell / 2 - 2, cell / 2 - 1.5) }
                if mark == "1" || mark == "2" {
                    c.textPosition = CGPoint(x: x + 1.5, y: y + 1.5)
                    CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: String(mark), attributes: [.font: NSFont.monospacedSystemFont(ofSize: cell - 1, weight: .heavy), .foregroundColor: mark == "1" ? NSColor.blue : NSColor(srgbRed: 0, green: 0.45, blue: 0, alpha: 1)])), c)
                }
            } }
        }
    }
    // Blocky paintings of our own for the picture frames: sunset, night, a mushroom, a little house, a sailboat, a moon, flowers, a mountain lake.
    private static let paintings = [
        ["ppppppppppp", "pppooooopppp", "ppooyyyoopp", "ooooyyyoooo", "bbbbyyybbbb", "bbbbbbbbbbb", "dbbdddbbbdd"],
        ["nnnnnnnnnnn", "nnwwnnnnnwn", "nnwwnnnnnnn", "nnnnnnsnnnn", "nnnnnsssnnn", "nnsnsssssnn", "ggggggggggg"],
        ["ccccccccccc", "cccrrrrrccc", "ccrwrrrwrcc", "crrrrwrrrrc", "ccccwwwcccc", "ccccwkwcccc", "ggggggggggg"],
        ["ccccccccccc", "cccccrccwwc", "ccccrrrcccc", "cccrrrrrccc", "cccwkwwwccc", "cccwwwtwccc", "ggggggtgggg"],
        ["ccccccccccc", "ccccwcccccc", "cccccwwcccc", "ccccwwwwccc", "ccccccccccc", "ktttttttttk", "bbbbbbbbbbb"],
        ["nnnnnnnnnnn", "nnnnnwwnnnn", "nnnnwwnnnnn", "nnnnnnnnnnn", "wnnnnnnnnnn", "ggggggggggg", "ttttttttttt"],
        ["ccccccccccc", "ccrrrcccccc", "ccrrrcccccc", "cccgccccccc", "ccccgcccccc", "ggggggggggg", "ttttttttttt"],
        ["ccccccccccc", "cccccwwcccc", "ccssssscccc", "ssssssssscc", "bbbbbbbbbbb", "bbbbbbbbbbb", "ggggggggggg"],
    ]
    private static let hill = ["ccccccccccc", "cwwccccccc", "ccccccwwwcc", "cccccccccc", "cccgggccccc", "ggggggggccg", "lllggggglll", "llllllllll"]
    private static let paint: [Character: UInt32] = ["p": 0x7b4a8c, "o": 0xf08a3c, "y": 0xffe066, "b": 0x2f6db5, "d": 0x1f4a80, "n": 0x14183c, "w": 0xf4f4f4, "s": 0x6d7390, "g": 0x4ea83a, "l": 0x7cc84a, "c": 0x6fb7ee, "r": 0xd23b3b, "k": 0x2a1d14, "t": 0x8a5a2b]
    // Which frame has the green hill this hour: about one hour in twelve has one.
    static func hillFrame(_ frames: Int) -> Int? { frames == 0 || roll(6) % 12 != 0 ? nil : Int(roll(7) % UInt64(frames)) }
    // The pixel-art paintings above, then the artist's own pictures from PaintingArt, as colours per cell.
    private static let pictures: [[[UInt32]]] = paintings.map { rows in rows.map { row in row.map { paint[$0]! } } } + PaintingArt.all
    private static let hillColors: [[UInt32]] = hill.map { row in row.map { paint[$0]! } }
    static func painting(_ c: CGContext, _ r: CGRect, _ i: Int, hill isHill: Bool) {
        let rows = isHill ? hillColors : pictures[i % pictures.count], wide = rows.map(\.count).max()!
        // Cropped to fill, never stretched: a cell stays square whatever shape the frame is.
        let cell = max(r.width / CGFloat(wide), r.height / CGFloat(rows.count)), left = r.midX - cell * CGFloat(wide) / 2, top = r.midY + cell * CGFloat(rows.count) / 2
        c.saveGState(); defer { c.restoreGState() }
        c.clip(to: r)
        for (y, cells) in rows.enumerated() {
            for x in 0..<wide {
                let v = cells[min(x, cells.count - 1)]
                c.setFillColor(red: CGFloat(v >> 16) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
                c.fill(CGRect(x: left + CGFloat(x) * cell, y: top - CGFloat(y + 1) * cell, width: cell, height: cell))
            }
        }
    }
    // The part of a picture that is not see-through, in fractions of it, from the bottom left. Thin lines, like a
    // sign's hanging cord, are no part of it.
    static func solid(_ image: CGImage) -> CGRect {
        let w = image.width, h = image.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        px.withUnsafeMutableBytes { CGContext(data: $0.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h)) }
        var (x0, y0, x1, y1) = (w, h, 0, 0)
        for y in 0..<h {
            let row = (0..<w).filter { px[(y * w + $0) * 4 + 3] > 0 }
            if row.count > w / 4 { (x0, y0, x1, y1) = (min(x0, row[0]), min(y0, y), max(x1, row[row.count - 1] + 1), max(y1, y + 1)) }
        }
        return x1 > x0 ? CGRect(x: CGFloat(x0) / CGFloat(w), y: CGFloat(h - y1) / CGFloat(h), width: CGFloat(x1 - x0) / CGFloat(w), height: CGFloat(y1 - y0) / CGFloat(h)) : .zero
    }
    // The front desk's PC shows an old green-hill desktop: about one hour in thirty.
    static var desktop: Bool { roll(8) % 30 == 0 }
    static func wallpaper(_ r: CGRect) -> Piece {
        Piece(r, key: "desktop \(r.width)") { c, size in
            painting(c, CGRect(origin: .zero, size: size), 0, hill: true)
            c.setFillColor(red: 0.14, green: 0.36, blue: 0.86, alpha: 1); c.fill(CGRect(x: 0, y: 0, width: size.width, height: size.height / 7)) // the task bar
            c.setFillColor(red: 0.24, green: 0.62, blue: 0.2, alpha: 1); c.fill(CGRect(x: 0, y: 0, width: size.width / 4, height: size.height / 7)) // and its start button
        }
    }
    // Pixel art: one colour per character, "." for none, drawn from the top left.
    private static func pixels(_ rows: [String], _ r: CGRect, key: String, _ colour: [Character: NSColor]) -> Piece {
        Piece(r, key: key) { c, size in
            let w = size.width / CGFloat(rows[0].count), h = size.height / CGFloat(rows.count)
            c.setShouldAntialias(false) // dots of a fraction of a point would leave faint lines between them
            for (i, row) in rows.enumerated() { for (j, dot) in row.enumerated() { if let k = colour[dot] {
                c.setFillColor(k.cgColor)
                c.fill(CGRect(x: CGFloat(j) * w, y: size.height - CGFloat(i + 1) * h, width: w, height: h))
            } } }
        }
    }
    // The front desk's PC shows a blue screen for ten seconds, once for each agent that falls into error: about one hour in thirty.
    private static var failed = Set<String>(), crashUntil: Date?
    static func crash(_ errors: [String], now: Date = Date()) -> Date? {
        let fresh = Set(errors).subtracting(failed)
        failed = Set(errors)
        if !fresh.isEmpty, roll(11) % 30 == 0 { crashUntil = now + 10 }
        guard let until = crashUntil, now < until else { return nil }
        return until
    }
    static func bluescreen(_ r: CGRect) -> Piece {
        var p = pixels([".............", "..w.......w..", "..w.......w..", ".............", ".............", "...w.....w...", "....w...w....", ".....wwwww...", "............."], r, key: "bluescreen \(r.width)", ["w": .white])
        p.back = NSColor(srgbRed: 0, green: 0.33, blue: 0.8, alpha: 1)
        return p
    }
    // A heart over the cat when it is petted.
    static func heart(_ r: CGRect) -> Piece {
        pixels([".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."], r, key: "heart \(r.width)", ["r": .systemRed])
    }
    // The pizza box on a manager's desk: a pizza lying in a shallow box, 14 by 5 dots.
    static func pizza(_ r: CGRect) -> Piece {
        pixels(["....oooooo....", "..ooryyyryoo..", "bboyyyryyyyobb", "bbbboooooobbbb", "dddddddddddddd"], r, key: "pizza \(r.width)", ["o": .systemOrange, "y": .systemYellow, "r": .systemRed, "b": .systemBrown, "d": NSColor(srgbRed: 0.45, green: 0.3, blue: 0.16, alpha: 1)])
    }
    // Pi Day: 14 March, by the local date. A pie on a manager's desk, and a drawing of one on a whiteboard.
    static var piDay: Bool { let d = Calendar.current.dateComponents([.month, .day], from: Date()); return d.month == 3 && d.day == 14 }
    static func pie(_ r: CGRect) -> Piece {
        pixels(["..oooooo..", "oorrwrrroo", "orrwrrwrro", "orrrrrrrro", "oooooooooo", "..gggggg..", ".gggggggg."], r, key: "pie \(r.width)", ["o": .systemOrange, "r": .systemRed, "w": .white, "g": .systemGray])
    }
    // On Pi Day the whiteboard has a pie drawn on it instead of its notes. The white part of each theme's board, in its
    // picture's units from the top left. Library and line art have no such board.
    private static let surfaces = ["original": CGRect(x: 1, y: 6, width: 42, height: 18), "retro": CGRect(x: 2, y: 9, width: 30, height: 15), "handheld": CGRect(x: 2, y: 7, width: 27, height: 15), "neon": CGRect(x: 2, y: 7, width: 40, height: 22), "space": CGRect(x: 3, y: 6, width: 38, height: 19)]
    // `board` is where the whole board was drawn, counted from the bottom, and `size` its size in those units.
    static func drawnPie(_ c: CGContext, _ theme: String, _ image: CGImage, _ board: CGRect, size: CGSize) {
        guard let s = surfaces[theme], let blank = pixel(image, Int((s.minX + 0.5) * CGFloat(image.width) / size.width), Int((s.minY + 0.5) * CGFloat(image.height) / size.height)) else { return }
        c.setFillColor(blank); c.fill(CGRect(x: board.minX + s.minX, y: board.maxY - s.maxY, width: s.width, height: s.height))
        let rows = ["........s...s.......", ".......s...s........", "........s...s.......", "....................", "......kkkkkkkk......", "....kkcrccccrckk....", "..kkccccrccrcccckk..", ".kccrccccrrccccrcck.", "kcccccrccccccrccccck", "kkkkkkkkkkkkkkkkkkkk", ".kmmmmmmmmmmmmmmmmk.", "..kmmmmmmmmmmmmmmk..", "...kkkkkkkkkkkkkk..."]
        let colour: [Character: UInt32] = ["k": 0x5a3418, "c": 0xe0a040, "r": 0xc0392b, "m": 0xb8bcc8, "s": 0x9aa0b0]
        let x = board.minX + (s.midX - 10).rounded(), top = board.maxY - (s.midY - CGFloat(rows.count) / 2).rounded(.down)
        for (i, row) in rows.enumerated() { for (j, dot) in row.enumerated() { if let v = colour[dot] {
            c.setFillColor(red: CGFloat(v >> 16) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
            c.fill(CGRect(x: x + CGFloat(j), y: top - CGFloat(i + 1), width: 1, height: 1))
        } } }
    }
    // The toys the cat chases, one or the other: a ball of yarn that rolls, a mouse that runs the way it faces.
    private static let outline = NSColor(srgbRed: 0.16, green: 0.11, blue: 0.08, alpha: 1)
    static func toy(_ r: CGRect, mouse: Bool, turn: Bool, roll: CGFloat) -> Piece {
        var rows = mouse ? ["...........kk.....", "..........kppk....", "......kkkkkppk....", "....kkggggggkkk...", "...kgggggggggggk..", "p..kgggggggggwegk.", "p.kggggggggggggggp", "p.kgggllllllllkk..", ".ppkklllllllkk....", "...ppk....ppk....."]
            : yarn(roll)
        if mouse && turn { rows = rows.map { String($0.reversed()) } }
        return pixels(rows, r, key: "toy \(mouse) \(turn) \(roll) \(r.minX) \(r.width)", ["k": outline, "p": .systemPink, "g": .lightGray, "l": NSColor(white: 0.88, alpha: 1), "w": .white, "e": .black,
            "r": .systemRed, "d": NSColor(srgbRed: 0.6, green: 0.07, blue: 0.1, alpha: 1), "h": NSColor(srgbRed: 1, green: 0.55, blue: 0.5, alpha: 1)])
    }
    // A ball of yarn: two bundles of strands wound across each other, turned by `roll` radians as it goes.
    private static func yarn(_ roll: CGFloat) -> [String] {
        (0..<18).map { j in String((0..<18).map { i -> Character in
            let x = (CGFloat(i) - 8.5) / 9, y = (CGFloat(j) - 8.5) / 9, far = hypot(x, y)
            if far > 1 { return "." }
            if far > 0.87 { return "k" }
            let u = x * cos(roll) + y * sin(roll), v = y * cos(roll) - x * sin(roll)
            let strand = v > u * 0.4 ? hypot(u + 1.1, v - 0.3) : hypot(u - 0.2, v + 1.3)
            let at = (strand * 4.5).truncatingRemainder(dividingBy: 1)
            return at < 0.3 ? "d" : at > 0.75 ? "h" : "r"
        }) }
    }
    // New Year: 31 December and 1 January, by the local date.
    static var newYear: Bool { let d = Calendar.current.dateComponents([.month, .day], from: Date()); return (d.month == 12 && d.day == 31) || (d.month == 1 && d.day == 1) }
    // Five places in the sky burst in turn, four frames out of six, each starting at its own place in the cycle.
    static func fireworks(_ sky: CGRect, frame: Int) -> [Piece] {
        let colours: [NSColor] = [.systemRed, .systemYellow, .systemCyan, .systemPink, .systemGreen], wide = min(110, sky.height * 0.8, sky.width / 5)
        guard wide >= 16 else { return [] }
        return [(0.5, 0.3), (0.16, 0.45), (0.82, 0.55), (0.34, 0.7), (0.67, 0.15)].enumerated().compactMap { i, at in
            let phase = (frame + i * 2) % 6
            guard phase < 4 else { return nil }
            let r = CGRect(x: sky.minX + at.0 * (sky.width - wide), y: sky.minY + at.1 * (sky.height - wide), width: wide, height: wide)
            return Piece(r, key: "firework \(r.minX) \(r.minY) \(wide) \(phase) \(i)") { c, size in
                let dot = max(2, (wide / 28).rounded()), reach = (wide - dot) / 2 * CGFloat(phase + 1) / 4
                c.setFillColor(colours[i].cgColor)
                for ring in [1, 0.55] { for k in 0..<12 { let a = CGFloat(k) * .pi / 6; c.fill(CGRect(x: size.width / 2 + reach * ring * cos(a) - dot / 2, y: size.height / 2 + reach * ring * sin(a) - dot / 2, width: dot, height: dot)) } }
            }
        }
    }
    static var halloween: Bool { let d = Calendar.current.dateComponents([.month, .day], from: Date()); return d.month == 10 && d.day == 31 }
    static var friday13: Bool { let d = Calendar.current.dateComponents([.day, .weekday], from: Date()); return d.day == 13 && d.weekday == 6 }
    static var smallHours: Bool { let h = Calendar.current.component(.hour, from: Date()); return h >= 23 || h < 5 }
    // Round, with ribs that curve from the stem to the bottom, lit from the top left.
    static func pumpkin(_ r: CGRect) -> Piece {
        var rows = (0..<18).map { j in (0..<20).map { i -> Character in
            let x = (CGFloat(i) - 9.5) / 10, y = (CGFloat(j) - 10.5) / 7.5, far = hypot(x, y)
            if far > 1 { return "." }
            let round = max(0.15, (1 - y * y).squareRoot())
            if [-0.62, -0.22, 0.22, 0.62].contains(where: { abs(x - $0 * round) < 0.055 }) { return "d" }
            return hypot(x + 0.35, y + 0.4) < 0.32 ? "h" : far > 0.82 && x + y > 0 ? "d" : "o"
        } }
        for (j, i, k) in [(0, 11, "g"), (0, 12, "g"), (1, 10, "g"), (1, 11, "g"), (2, 9, "g"), (2, 10, "g"), (3, 9, "g"), (3, 10, "g")] as [(Int, Int, Character)] { rows[j][i] = k }
        return pixels(rows.map { String($0) }, r, key: "pumpkin \(r.width)", ["o": NSColor(srgbRed: 1, green: 0.58, blue: 0.1, alpha: 1), "d": NSColor(srgbRed: 0.9, green: 0.46, blue: 0.05, alpha: 1), "h": NSColor(srgbRed: 1, green: 0.7, blue: 0.28, alpha: 1), "g": NSColor(srgbRed: 0.3, green: 0.55, blue: 0.2, alpha: 1)])
    }
    // A cobweb in a top corner: spokes from the corner and sagging threads between them.
    static func cobweb(_ r: CGRect, right: Bool, colour: NSColor) -> Piece {
        Piece(r, key: "cobweb \(r.width) \(right) \(colour.hash)") { c, size in
            let corner = CGPoint(x: right ? size.width : 0, y: size.height)
            func at(_ spoke: Int, _ far: CGFloat) -> CGPoint {
                let a = CGFloat(spoke) * .pi / 8
                return CGPoint(x: corner.x + (right ? -1 : 1) * cos(a) * far * size.width, y: corner.y - sin(a) * far * size.height)
            }
            c.setStrokeColor(colour.cgColor); c.setLineWidth(1)
            for i in 0...4 { c.move(to: corner); c.addLine(to: at(i, 1)) }
            for far: CGFloat in [0.3, 0.55, 0.8] {
                c.move(to: at(0, far))
                for i in 1...4 { let a = at(i - 1, far), b = at(i, far); c.addQuadCurve(to: b, control: CGPoint(x: (a.x + b.x) / 2 * 0.86 + corner.x * 0.14, y: (a.y + b.y) / 2 * 0.86 + corner.y * 0.14)) }
            }
            c.strokePath()
        }
    }
    // What keeps everyone awake, in the theme's own style: an energy drink in the arcade, a green mug in the library, a mug elsewhere.
    // `foot`: its lower left corner. `unit`: one art unit in points.
    static func drink(_ theme: String, foot: CGPoint, unit: CGFloat) -> Piece {
        let mug = ["..s..s..", "...s..s.", "..s..s..", "oooooo..", "obbbbooo", "owwwwo.o", "owwwwooo", ".oooo..."]
        let (rows, dot, colours): ([String], CGFloat, [Character: String]) = switch theme {
        case "neon": (["..oooo..", ".osssso.", "ollllkho", "olllkkho", "ollkklho", "olkkkkho", "olllkkho", "ollkklho", "olkkllho", "olllllho", ".osssso.", "..oooo.."], 0.5, ["o": "#07050e", "s": "#d8d4ec", "l": "#7dff8a", "h": "#3fb866", "k": "#2a1f4a"])
        case "library": (mug, 0.75, ["o": "#241c1a", "s": "#d3bf96", "b": "#6b4530", "w": "#74b08c"]) // the green of its lamps
        case "retro": (mug, 0.625, ["o": "#2c3148", "s": "#a8b0c8", "b": "#b06a3c", "w": "#ffffff"])
        case "handheld": (mug, 0.625, ["o": "#08200f", "s": "#dcf0a4", "b": "#1f4f2a", "w": "#dcf0a4"])
        default: (["..s..s..", "...s..s.", "..s..s..", "wwwwww..", "wbbbbwww", "wwwwww.w", "wwwwwwww", ".wwww..."], 0.875, ["w": "#ffffff", "b": "#a2845e", "s": "#8e8e93"])
        }
        let w = CGFloat(rows[0].count) * dot * unit, h = CGFloat(rows.count) * dot * unit
        return pixels(rows, CGRect(x: foot.x, y: foot.y - h, width: w, height: h), key: "drink \(theme) \(w)", colours.mapValues { NSColor(hex: $0) })
    }
    // Leap day: 29 February, by the local date. Everyone wears a frog hat, and a sign says why.
    static var leapDay: Bool { let d = Calendar.current.dateComponents([.month, .day], from: Date()); return d.month == 2 && d.day == 29 }
    static let leapWords = "Leap day, 29 February: frog hats on!"
    static func frogHat(_ r: CGRect) -> Piece {
        pixels(["..ww....ww..", ".gwkg..gkwg.", ".gggggggggg.", "gggggggggggg", "gpggkkkkggpg", "gg........gg"], r, key: "frog \(r.width)", ["g": .systemGreen, "w": .white, "k": .black, "p": .systemPink])
    }
    // Where the top of the hat on each pose's head is (its middle), in the units of its cell: boss, helper, rest, meet.
    // The first two are higher or further in when seen from the front, in the office. shortcut: read off the sprites by eye, redo it when they are redrawn.
    static func head(_ theme: String, _ kind: String, office: Bool) -> (at: CGPoint, wide: CGFloat) {
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        let all: [CGPoint], wide: CGFloat
        switch theme {
        case "retro", "handheld": (all, wide) = ([p(7, 13), p(6, 18), p(16, 7), p(7, 13), p(12, 8), p(10, 13)], 13)
        case "lineart": (all, wide) = ([p(11, 6), p(9, 14), p(24, 6.5), p(11, 13), p(16.5, 8.5), p(13, 16.5)], 17)
        case "space": (all, wide) = ([p(8, 24), p(12.5, 30), p(24, 15), p(8, 24), p(21.5, 14), p(23, 20)], 13)
        case "library", "neon": (all, wide) = ([p(8, 24), p(12, 30), p(24, 15), p(8, 24), p(21.5, 13), p(23, 20)], 13)
        default: (all, wide) = ([p(8, 24), p(12, 32), p(24, 15), p(8, 24), p(21.5, 14), p(23, 21)], 13)
        }
        let i = kind == "helper" ? 1 : kind == "rest" ? 2 : kind == "meet" ? 3 : 0
        return (all[office && i < 2 ? i + 4 : i], wide)
    }
    // Five clicks on the coffee machine and it overflows.
    static func overflow(_ r: CGRect) -> Piece {
        pixels(["...s..s.....", "..s..s......", "...s..s.....", "...b...b....", "..bb...bb...", ".bbbbbbbbbb.", ".b.bb...b.b.", ".b......b.b.", "...bbbbbbb..", "bbbbbbbbbbbb"], r, key: "overflow \(r.width) \(r.height)", ["b": NSColor(srgbRed: 0.23, green: 0.11, blue: 0.04, alpha: 1), "s": .systemGray])
    }
    // Where each theme draws a manager's and a helper's screen, and the desk top beside it, in the units of its cell.
    static let desks: [String: (boss: (screen: CGRect, item: CGPoint), helper: (screen: CGRect, item: CGPoint))] = {
        func at(_ b: CGRect, _ bi: CGPoint, _ h: CGRect, _ hi: CGPoint) -> (boss: (screen: CGRect, item: CGPoint), helper: (screen: CGRect, item: CGPoint)) { ((b, bi), (h, hi)) }
        func r(_ x: Int, _ y: Int, _ w: Int, _ h: Int) -> CGRect { CGRect(x: x, y: y, width: w, height: h) }
        func p(_ x: Int, _ y: Int) -> CGPoint { CGPoint(x: x, y: y) }
        let small = at(r(19, 16, 9, 6), p(13, 25), r(15, 21, 8, 4), p(10, 26))
        return ["original": at(r(27, 25, 13, 9), p(19, 38), r(25, 35, 10, 7), p(18, 43)), "retro": small, "handheld": small,
                "library": at(r(30, 28, 15, 7), p(20, 39), r(25, 35, 11, 7), p(19, 43)), "neon": at(r(27, 24, 15, 10), p(20, 37), r(25, 34, 11, 7), p(20, 43)),
                "space": at(r(27, 24, 14, 10), p(19, 38), r(25, 33, 11, 7), p(18, 44)), "lineart": at(r(28, 18, 16, 11), p(21, 33), r(23, 27, 11, 8), p(15, 36))]
    }()
    // On an agent's screen: a paper plane while it opens a pull request, a smile once one is merged.
    static func screen(_ r: CGRect, merged: Bool) -> Piece {
        let rows = merged ? ["..yyyyy..", ".yyyyyyy.", "yykyyykyy", "yyyyyyyyy", "ykyyyyyky", ".yykkkyy.", "..yyyyy.."]
            : [".......ww", "....wwwww", ".wwwwgww.", "...wwgww.", "....gwww.", "....g.ww.", "........."]
        var p = pixels(rows, r, key: "screen \(merged) \(r.width) \(r.height)", ["y": .systemYellow, "k": .black, "w": .white, "g": .lightGray])
        p.back = NSColor(srgbRed: 0.07, green: 0.14, blue: 0.22, alpha: 1)
        return p
    }
    static func ufo(_ r: CGRect) -> Piece {
        pixels(["....ccc....", "...ccccc...", ".ggggggggg.", "gygygygygyg", ".ggggggggg."], r, key: "ufo \(r.width)", ["c": .systemCyan, "g": .lightGray, "y": .systemYellow])
    }
    // Our own little space fighter, flying right, its engine flickering.
    static func ship(_ r: CGRect, flame: Bool) -> Piece {
        let rows = ["....bbb.............", ".....bwwb...........", "..ffbwwwwwwccc......", flame ? "yffrwwwwwwwwwwwwwwr." : ".yfrwwwwwwwwwwwwwwr.", "..ffbbbbwwwwwwww....", ".....bwwb...........", "....bbb............."]
        return pixels(rows, r, key: "ship \(r.minX) \(flame)", ["w": .white, "b": .systemBlue, "c": .systemCyan, "r": .systemRed, "f": .systemOrange, "y": .systemYellow])
    }
    // Christmas: 25 December, by the local date.
    static var christmas: Bool { let d = Calendar.current.dateComponents([.month, .day], from: Date()); return d.month == 12 && d.day == 25 }
    // Santa in his sleigh, two reindeer ahead of it, flying right. Two frames of galloping.
    private static let sleighs = [[".....................................a..a.............a..a.", "...........ww.........................a.a..............a.a.", "..........rrr........................aaa..............aaa..", ".........rrrrr........................nnn..............nnn.", ".........wwwww........................nknn.............nknn", "....gg...sksss.......................nnnnn............nnnnr", "...gyyg..sssss.............c........nnn.....c........nnn...", "..SSyySSwwwwww.............cnnnnnnnnnnn.....cnnnnnnnnnnn...", ".SSSSSSSrwwwwrr.............nnnnnnnnnnn......nnnnnnnnnnn...", ".SSSSSSrrrwwrrrssllllllllllllnnccccccnn...ll..nnccccccnn...", ".SSSSSSrrrrrrr........y......nn.....nn.........nn...nn.....", "yRRRRRRRRRRRRRRRRRRRRRy.....n..n...n..n........n.n..n.n....", "yRRyyyyyyyyyyyyyyyRRRRy....................................", ".yRRRRRRRRRRRRRRRRRRRy.....................................", "...y.....y.......y.........................................", ".yyyyyyyyyyyyyyyyyyyyyy...................................."], [".....................................a..a.............a..a.", "...........ww.........................a.a..............a.a.", "..........rrr........................aaa..............aaa..", ".........rrrrr........................nnn..............nnn.", ".........wwwww........................nknn.............nknn", "....gg...sksss.......................nnnnn............nnnnr", "...gyyg..sssss.............c........nnn.....c........nnn...", "..SSyySSwwwwww.............cnnnnnnnnnnn.....cnnnnnnnnnnn...", ".SSSSSSSrwwwwrr.............nnnnnnnnnnn......nnnnnnnnnnn...", ".SSSSSSrrrwwrrrssllllllllllllnnccccccnn...ll..nnccccccnn...", ".SSSSSSrrrrrrr........y.......nn...nn.........nn.....nn....", "yRRRRRRRRRRRRRRRRRRRRRy.......n.n..n.n.......n..n...n..n...", "yRRyyyyyyyyyyyyyyyRRRRy....................................", ".yRRRRRRRRRRRRRRRRRRRy.....................................", "...y.....y.......y.........................................", ".yyyyyyyyyyyyyyyyyyyyyy...................................."]]
    static func santa(_ r: CGRect, frame: Int) -> Piece {
        pixels(sleighs[frame], r, key: "santa \(r.minX) \(frame)", ["w": .white, "r": .systemRed, "R": NSColor(srgbRed: 0.65, green: 0.05, blue: 0.08, alpha: 1), "s": NSColor(srgbRed: 1, green: 0.8, blue: 0.65, alpha: 1), "k": .black, "g": .systemGreen, "y": .systemYellow, "S": NSColor(srgbRed: 0.55, green: 0.39, blue: 0.2, alpha: 1), "n": .brown, "c": NSColor(srgbRed: 0.92, green: 0.84, blue: 0.7, alpha: 1), "a": NSColor(srgbRed: 0.35, green: 0.22, blue: 0.1, alpha: 1), "l": outline])
    }
    // The moon's age in days since a new moon (6 January 2000, 18:14 UTC) and the length of its cycle.
    static let synodic = 29.530588853
    static func moonAge(_ unix: Double) -> Double { let days = (unix - 947_182_440) / 86_400, a = days.truncatingRemainder(dividingBy: synodic); return a < 0 ? a + synodic : a }
    static func moonFull(_ unix: Double) -> Bool { abs(moonAge(unix) - 14.77) <= 1 }
    // Where the moon is painted in each theme's night sky, in tile pixels: its centre and radius. Space's is a small disc.
    static let moons: [String: (x: Int, y: Int, r: Int)] = ["original": (17, 124, 11), "retro": (17, 52, 9), "handheld": (17, 49, 8), "library": (17, 88, 10), "neon": (17, 88, 10), "lineart": (36, 286, 18), "space": (18, 116, 4)]
    // One pixel of a picture, from its top left.
    static func pixel(_ img: CGImage, _ x: Int, _ y: Int) -> CGColor? {
        var p = [UInt8](repeating: 0, count: 4)
        return p.withUnsafeMutableBytes { b -> CGColor? in
            guard let c = CGContext(data: b.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            c.draw(img, in: CGRect(x: -x, y: y + 1 - img.height, width: img.width, height: img.height))
            return CGColor(red: CGFloat(b[0]) / 255, green: CGFloat(b[1]) / 255, blue: CGFloat(b[2]) / 255, alpha: 1)
        }
    }
    // The real phase over the painted moon: the disc is painted again, its dark part in the sky's colour, so the lit side stays the artist's colour.
    static func moon(_ g: CGContext, _ sky: CGImage, _ id: String, _ box: CGRect, age: Double) {
        guard let m = moons[id], let dark = pixel(sky, m.x, m.y - m.r - 3), let lit = pixel(sky, m.x, m.y) else { return }
        let cell = box.width / CGFloat(sky.width), waxing = age < synodic / 2, cosine = cos(2 * .pi * age / synodic)
        for j in -m.r...m.r { for i in -m.r...m.r where i * i + j * j <= m.r * m.r {
            let edge = cosine * Double(m.r * m.r - j * j).squareRoot() // where the shadow's edge crosses this row
            let on = waxing ? Double(i) >= edge : Double(i) <= -edge
            g.setFillColor(on ? lit : dark)
            g.fill(CGRect(x: box.minX + CGFloat(m.x + i) * cell, y: box.maxY - CGFloat(m.y + j + 1) * cell, width: cell, height: cell))
        } }
    }
    // A face on the moon, after seven clicks on it when it is full.
    static func moonFace(_ r: CGRect) -> Piece {
        pixels([".......", ".k...k.", ".k...k.", ".......", "k.....k", ".kkkkk.", "......."], r, key: "moonface \(r.width)", ["k": .black])
    }
    static func duck(_ r: CGRect) -> Piece {
        let rows = ["....yyy...", "...yykyoo.", "...yyyy...", "y...yy....", "yyyyyyyy..", ".yyyyyyy..", "..yyyyy..."]
        return Piece(r, key: "duck \(r.width)") { c, size in
            let w = size.width / 10, h = size.height / CGFloat(rows.count)
            for (i, row) in rows.enumerated() { for (j, dot) in row.enumerated() where dot != "." {
                c.setFillColor((dot == "y" ? NSColor.systemYellow : dot == "o" ? .systemOrange : .black).cgColor)
                c.fill(CGRect(x: CGFloat(j) * w, y: size.height - CGFloat(i + 1) * h, width: w, height: h)) // drawn from the bottom
            } }
        }
    }
    // Words drawn from their lower left corner.
    static let brass = (ink: NSColor(srgbRed: 0.2, green: 0.13, blue: 0.02, alpha: 1), back: NSColor(srgbRed: 0.91, green: 0.72, blue: 0.29, alpha: 1), edge: NSColor(srgbRed: 0.55, green: 0.39, blue: 0.08, alpha: 1))
    // The plaque on the wall of the developer room: small and gold, near `x`, as high as it can hang. nil where nothing is free.
    static func plaque(in wall: CGRect, near x: CGFloat, clear of: [CGRect]) -> Piece? {
        var p = words(initials, .zero, .monospacedSystemFont(ofSize: 9, weight: .bold), brass.ink, back: brass.back)
        p.border = brass.edge
        let size = p.rect.size, xs = stride(from: wall.minX, through: wall.maxX - size.width, by: 4).sorted { abs($0 + size.width / 2 - x) < abs($1 + size.width / 2 - x) }
        for y in stride(from: wall.minY, through: wall.maxY - size.height, by: 4) {
            for x in xs {
                let r = CGRect(origin: CGPoint(x: x.rounded(), y: y.rounded()), size: size)
                if !of.contains(where: { $0.insetBy(dx: -4, dy: -4).intersects(r) }) { p.rect = r; return p }
            }
        }
        return nil
    }
    static func words(_ text: String, _ at: CGPoint, _ font: NSFont, _ colour: NSColor, back: NSColor? = nil) -> Piece {
        let size = (text as NSString).size(withAttributes: [.font: font])
        return Piece(CGRect(x: at.x, y: at.y - size.height - 4, width: size.width.rounded(.up) + 8, height: size.height.rounded(.up) + 4), back: back, key: "egg \(text) \(font.pointSize) \(colour.hash)") { c, _ in
            c.textPosition = CGPoint(x: 4, y: 2 - font.descender)
            CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: colour])), c)
        }
    }
}
