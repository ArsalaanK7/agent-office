// The pet cat of the developer room: frames, the colours of each coat and the order of the frames, from web/cat.json.
import AppKit

@MainActor enum Cat {
    struct Art: Decodable { let colours: [String: String]; let coats: [String: [String: String]]; let seq: [Int]; let frames: [[String]] }
    static let art: Art? = (try? Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("web/cat.json"))).flatMap { try? JSONDecoder().decode(Art.self, from: $0) }
    private static var kept: [String: [CGImage]] = [:]
    static func sprite(_ coat: String, fps: Double, scale: CGFloat) -> Sprite? {
        guard let art else { return nil }
        let id = art.coats[coat] == nil ? "ginger" : coat
        let frames = kept[id] ?? art.frames.compactMap { paint($0, art.colours.merging(art.coats[id] ?? [:]) { _, b in b }) }
        guard frames.count == art.frames.count else { return nil }
        kept[id] = frames
        let size = CGSize(width: 16 * scale, height: 13 * scale)
        return Sprite(frames: art.seq.map { frames[$0] }, fps: fps, size: size, rect: CGRect(origin: .zero, size: size), flip: false, key: "cat \(id) \(fps)")
    }
    private static func paint(_ rows: [String], _ colours: [String: String]) -> CGImage? {
        guard let c = CGContext(data: nil, width: 16, height: 13, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        for (y, row) in rows.enumerated() {
            for (x, k) in row.enumerated() {
                guard let hex = colours[String(k)], let n = Int(hex.dropFirst(), radix: 16) else { continue }
                c.setFillColor(red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
                c.fill(CGRect(x: x, y: 12 - y, width: 1, height: 1))
            }
        }
        return c.makeImage()
    }
}
