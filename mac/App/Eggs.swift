import AppKit

// Small secrets. They change with the clock hour, so they stay put while one looks and are seldom there.
@MainActor enum Eggs {
    static let maker = "Built by ArsalaanK7", initials = "A.S.K"
    private static var hour: UInt64 { UInt64(Date().timeIntervalSince1970 / 3600) }
    // A number for this hour, a different one for each egg.
    private static func roll(_ egg: UInt64) -> UInt64 { var x = (hour &+ egg << 32) &* 0x9E3779B97F4A7C15; x ^= x >> 29; x &*= 0xBF58476D1CE4E5B9; return x ^ (x >> 32) }
    // The duck: about one hour in twelve, on one manager's desk only.
    static func duckDesk(_ desks: [String]) -> String? { desks.isEmpty || roll(1) % 12 != 0 ? nil : desks.sorted()[Int(roll(2) % UInt64(desks.count))] }
    // The initials scratched into one room: about one hour in ten.
    static func scratched(_ rooms: [String]) -> String? { rooms.isEmpty || roll(3) % 10 != 0 ? nil : rooms.sorted()[Int(roll(4) % UInt64(rooms.count))] }
    static var signed: Bool { roll(5) % 10 == 0 }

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
    static func words(_ text: String, _ at: CGPoint, _ font: NSFont, _ colour: NSColor, back: NSColor? = nil) -> Piece {
        let size = (text as NSString).size(withAttributes: [.font: font])
        return Piece(CGRect(x: at.x, y: at.y - size.height - 4, width: size.width.rounded(.up) + 8, height: size.height.rounded(.up) + 4), back: back, key: "egg \(text) \(font.pointSize) \(colour.hash)") { c, _ in
            c.textPosition = CGPoint(x: 4, y: 2 - font.descender)
            CTLineDraw(CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: colour])), c)
        }
    }
}
