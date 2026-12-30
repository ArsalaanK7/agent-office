// The pet cat of the developer room: frames, the colours of each coat and the order of the frames, from web/cat.json.
import AppKit

@MainActor enum Cat {
    struct Art: Decodable { let colours: [String: String]; let coats: [String: [String: String]]; let seq: [Int]; let frames: [[String]] }
    static let art: Art? = (try? Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("web/cat.json"))).flatMap { try? JSONDecoder().decode(Art.self, from: $0) }
    private static var kept: [String: [CGImage]] = [:]
    // Friday the 13th: black, with red eyes, whatever the coat.
    private static let black = ["o": "#34303c", "a": "#24212b", "b": "#34303c", "w": "#46414f", "k": "#0b090e", "e": "#ff2020"]
    static func sprite(_ coat: String, fps: Double, scale: CGFloat, witch: Bool = false, unlucky: Bool = false) -> Sprite? {
        guard let art else { return nil }
        let worn = art.coats[coat] == nil ? "ginger" : coat, id = "\(unlucky ? "black" : worn) \(witch)"
        let colours = art.colours.merging(unlucky ? black : art.coats[worn] ?? [:]) { _, b in b }.merging(["H": "#5b2a86", "h": "#ffb000"]) { a, _ in a }
        let frames = kept[id] ?? art.frames.compactMap { paint(witch ? hatted($0) : $0, colours) }
        guard frames.count == art.frames.count else { return nil }
        kept[id] = frames
        let size = CGSize(width: 16 * scale, height: CGFloat(frames[0].height) * scale)
        return Sprite(frames: art.seq.map { frames[$0] }, fps: fps, size: size, rect: CGRect(origin: .zero, size: size), flip: false, key: "cat \(id) \(fps)")
    }
    // A witch's hat, its brim on the ears, wherever this frame has its head. Four rows more, so that it fits.
    private static let hat = ["....H...", "...HH...", "...HHH..", "..hhhh..", "HHHHHHHH"]
    private static func hatted(_ rows: [String]) -> [String] {
        var out = (Array(repeating: String(repeating: ".", count: 16), count: 4) + rows).map(Array.init)
        guard let ears = out.indices.first(where: { out[$0][0..<7].contains { $0 != "." } }) else { return out.map { String($0) } }
        for (i, row) in hat.enumerated() { for (x, k) in row.enumerated() where k != "." { out[ears - 4 + i][x] = k } }
        return out.map { String($0) }
    }
    private static func paint(_ rows: [String], _ colours: [String: String]) -> CGImage? {
        guard let c = CGContext(data: nil, width: 16, height: rows.count, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        for (y, row) in rows.enumerated() {
            for (x, k) in row.enumerated() {
                guard let hex = colours[String(k)], let n = Int(hex.dropFirst(), radix: 16) else { continue }
                c.setFillColor(red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
                c.fill(CGRect(x: x, y: rows.count - 1 - y, width: 1, height: 1))
            }
        }
        return c.makeImage()
    }
}
