import AppKit

// Small secrets. They change with the clock hour, so they stay put while one looks and are seldom there.
@MainActor enum Eggs {
    static let maker = "Built by ArsalaanK7", initials = "A.S.K"
    private static var hour: UInt64 { UInt64(Date().timeIntervalSince1970 / 3600) }
    // A number for this hour, a different one for each egg.
    private static func roll(_ egg: UInt64) -> UInt64 { var x = (hour &+ egg << 32) &* 0x9E3779B97F4A7C15; x ^= x >> 29; x &*= 0xBF58476D1CE4E5B9; return x ^ (x >> 32) }
    // The duck: about one hour in twelve, on one manager's desk only.
    static func duckDesk(_ desks: [String]) -> String? { desks.isEmpty || roll(1) % 12 != 0 ? nil : desks.sorted()[Int(roll(2) % UInt64(desks.count))] }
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
