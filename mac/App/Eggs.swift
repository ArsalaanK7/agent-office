import AppKit

// Small secrets. They change with the clock hour, so they stay put while one looks and are seldom there.
@MainActor enum Eggs {
    static let maker = "Built by ArsalaanK7", initials = "A.S.K"
    private static var hour: UInt64 { UInt64(Date().timeIntervalSince1970 / 3600) }
    // A number for this hour, a different one for each egg.
    private static func roll(_ egg: UInt64) -> UInt64 { var x = (hour &+ egg << 32) &* 0x9E3779B97F4A7C15; x ^= x >> 29; x &*= 0xBF58476D1CE4E5B9; return x ^ (x >> 32) }
    // The duck: about one hour in twelve, on one manager's desk only. It stays ten minutes at most, and leaves with its manager.
    private static var perch: (hour: UInt64, id: String, until: Date)?
    static func duckDesk(_ desks: [String], now: Date = Date()) -> (id: String, until: Date)? {
        if perch?.hour != hour {
            guard !desks.isEmpty, roll(1) % 12 == 0 else { return nil }
            perch = (hour, desks.sorted()[Int(roll(2) % UInt64(desks.count))], now + 600)
        }
        guard let p = perch, now < p.until, desks.contains(p.id) else { return nil }
        return (p.id, p.until)
    }
    // The initials, about one hour in eight: on a mug on a manager's desk, or written on a whiteboard.
    static func initialled(_ desks: [String], _ boards: Int) -> (desk: String?, board: Int?) {
        let n = desks.count + boards
        guard n > 0, roll(3) % 8 == 0 else { return (nil, nil) }
        let i = Int(roll(4) % UInt64(n))
        return i < desks.count ? (desks.sorted()[i], nil) : (nil, i - desks.count)
    }

    // The front desk plays Minesweeper: about one hour in fifteen.
    static var sweeping: Bool { roll(5) % 15 == 0 }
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
    // Which frame has the green hill this hour: about one hour in four has one.
    static func hillFrame(_ frames: Int) -> Int? { frames == 0 || roll(6) % 4 != 0 ? nil : Int(roll(7) % UInt64(frames)) }
    // The pixel-art paintings above, then the artist's own pictures from PaintingArt, as colours per cell.
    private static let pictures: [[[UInt32]]] = paintings.map { rows in rows.map { row in row.map { paint[$0]! } } } + PaintingArt.all
    private static let hillColors: [[UInt32]] = hill.map { row in row.map { paint[$0]! } }
    static func painting(_ c: CGContext, _ r: CGRect, _ i: Int, hill isHill: Bool) {
        let rows = isHill ? hillColors : pictures[i % pictures.count], wide = rows.map(\.count).max()!
        for (y, cells) in rows.enumerated() {
            for x in 0..<wide {
                let v = cells[min(x, cells.count - 1)]
                c.setFillColor(red: CGFloat(v >> 16) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
                c.fill(CGRect(x: r.minX + CGFloat(x) * r.width / CGFloat(wide), y: r.maxY - CGFloat(y + 1) * r.height / CGFloat(rows.count), width: r.width / CGFloat(wide), height: r.height / CGFloat(rows.count)))
            }
        }
    }
    // The part of a picture that is not see-through, in fractions of it, from the bottom left.
    static func solid(_ image: CGImage) -> CGRect {
        let w = image.width, h = image.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        px.withUnsafeMutableBytes { CGContext(data: $0.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h)) }
        var (x0, y0, x1, y1) = (w, h, 0, 0)
        for y in 0..<h { for x in 0..<w where px[(y * w + x) * 4 + 3] > 0 { (x0, y0, x1, y1) = (min(x0, x), min(y0, y), max(x1, x + 1), max(y1, y + 1)) } }
        return x1 > x0 ? CGRect(x: CGFloat(x0) / CGFloat(w), y: CGFloat(h - y1) / CGFloat(h), width: CGFloat(x1 - x0) / CGFloat(w), height: CGFloat(y1 - y0) / CGFloat(h)) : .zero
    }
    // The front desk's PC shows an old green-hill desktop: about one hour in ten.
    static var desktop: Bool { roll(8) % 10 == 0 }
    static func wallpaper(_ r: CGRect) -> Piece {
        Piece(r, key: "desktop \(r.width)") { c, size in
            painting(c, CGRect(origin: .zero, size: size), 0, hill: true)
            c.setFillColor(red: 0.14, green: 0.36, blue: 0.86, alpha: 1); c.fill(CGRect(x: 0, y: 0, width: size.width, height: size.height / 7)) // the task bar
            c.setFillColor(red: 0.24, green: 0.62, blue: 0.2, alpha: 1); c.fill(CGRect(x: 0, y: 0, width: size.width / 4, height: size.height / 7)) // and its start button
        }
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
    static func mug(_ r: CGRect) -> Piece {
        Piece(r, key: "mug \(r.width)") { c, size in
            let cup = CGRect(x: 0, y: 0, width: size.width - 6, height: size.height)
            c.setStrokeColor(NSColor.white.cgColor); c.setLineWidth(3); c.stroke(CGRect(x: cup.maxX - 1, y: 4, width: 5, height: size.height - 9))
            c.setFillColor(NSColor.white.cgColor); c.fill(cup)
            let text = NSAttributedString(string: initials, attributes: [.font: NSFont.monospacedSystemFont(ofSize: 7, weight: .heavy), .foregroundColor: NSColor.black])
            c.textPosition = CGPoint(x: (cup.width - text.size().width) / 2, y: size.height / 2 - 3)
            CTLineDraw(CTLineCreateWithAttributedString(text), c)
        }
    }
    // Words drawn from their lower left corner.
    static func words(_ text: String, _ at: CGPoint, _ font: NSFont, _ colour: NSColor, back: NSColor? = nil) -> Piece {
        let size = (text as NSString).size(withAttributes: [.font: font])
        return Piece(CGRect(x: at.x, y: at.y - size.height - 4, width: size.width.rounded(.up) + 8, height: size.height.rounded(.up) + 4), back: back, key: "egg \(text) \(font.pointSize) \(colour.hash)") { c, _ in
            c.textPosition = CGPoint(x: 4, y: 2 - font.descender)
            CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: colour])), c)
        }
    }
}
