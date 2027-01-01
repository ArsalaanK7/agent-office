// The sign with a model's level.
import AppKit

@MainActor enum Plate {
    private static let font: [Character: [String]] = {
        let data = try? Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("web/plate.json"))
        let rows = data.flatMap { try? JSONDecoder().decode([String: [String]].self, from: $0) } ?? [:]
        return Dictionary(uniqueKeysWithValues: rows.compactMap { k, v in k.first.map { ($0, v) } })
    }()
    private static var kept: [String: CGImage] = [:]

    // The picture and where it goes in the pose's box, in art units. The whole word is squeezed when it does not fit.
    static func make(_ t: Theme, provider: String, level: String, area a: [CGFloat], small: Bool = false) -> (image: CGImage, rect: CGRect)? {
        func wide(_ n: Int) -> CGFloat { CGFloat(4 * n + 3) }
        guard a.count == 4 else { return nil }
        let word = level.uppercased().filter { font[$0] != nil }
        let natural = wide(word.count), w = min(natural, a[2]), squeezed = natural > a[2]
        let m = min(a[3], 9), h = m.truncatingRemainder(dividingBy: 2) == 0 ? m - 1 : m // an odd height puts the letters exactly in the middle
        guard !word.isEmpty, w <= a[2] else { return nil }
        let rect = CGRect(x: a[0] + ((a[2] - w) / 2).rounded(.down), y: a[1] + ((a[3] - h) / 2).rounded(.down), width: w, height: h)
        let key = "\(t.id) \(provider) \(word) \(h) \(w) \(t.fine) \(small) \(squeezed)"
        if let image = kept[key] { return (image, rect) }
        let f = Int(t.fine), pw = Int(w) * f, ph = Int(h) * f, up = small || squeezed ? 10 : 1
        guard let c = CGContext(data: nil, width: pw * up, height: ph * up, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        c.translateBy(x: 0, y: CGFloat(ph * up)); c.scaleBy(x: CGFloat(up), y: -CGFloat(up)) // count from the top, like the page
        func fill(_ colour: NSColor, _ x: Int, _ y: Int, _ w: Int, _ h: Int) { c.setFillColor(colour.cgColor); c.fill(CGRect(x: x, y: y, width: w, height: h)) }
        let main = (t.provider(provider) ?? t.provider("other"))?.main ?? t.muted
        fill(t.line, 0, 0, pw, ph)
        fill(main, 1, 1, pw - 2, ph - 2)
        let ink = t.inkOn(main), top = (Int(h) - 5) / 2
        if squeezed {
            c.translateBy(x: CGFloat(pw) / 2, y: 0); c.scaleBy(x: (w - 2) / (natural - 2), y: 1); c.translateBy(x: -natural * CGFloat(f) / 2, y: 0)
        }
        if small { // the plate keeps its size, the word gets more room around it
            c.translateBy(x: CGFloat(pw) / 2, y: CGFloat(ph) / 2); c.scaleBy(x: 0.9, y: 0.8); c.translateBy(x: -CGFloat(pw) / 2, y: -CGFloat(ph) / 2)
        }
        for (i, ch) in word.enumerated() {
            let rows = font[ch]!.map(Array.init)
            func on(_ x: Int, _ y: Int) -> Bool { rows.indices.contains(y) && rows[y].indices.contains(x) && rows[y][x] == "#" }
            for y in 0..<5 { for x in 0..<3 where on(x, y) {
                let px = (2 + 4 * i + x) * f, py = (top + y) * f
                if f == 1 { fill(ink, px, py, 1, 1); continue }
                // To the right, down, and slanted only where no corner leads there.
                var to = [(0, 0)]
                if on(x + 1, y) { to.append((1, 0)) }
                if on(x, y + 1) { to.append((0, 1)) }
                for d in [1, -1] where on(x + d, y + 1) && !on(x + d, y) && !on(x, y + 1) { to.append((d, 1)) }
                for d in to { for k in 0...f { fill(ink, px + d.0 * k, py + d.1 * k, 2, 2) } }
            } }
        }
        guard let image = c.makeImage() else { return nil }
        kept[key] = image
        return (image, rect)
    }
}
