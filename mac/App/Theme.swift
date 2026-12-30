// A theme: its colours, fonts and pictures (SPEC sections 10 and 11). Pictures are cut to what is on screen and the big
// sheets are let go again, which is most of what keeps this app small.
import AppKit
import SwiftUI

struct Pose: Decodable { let x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat; struct Box: Decodable { let x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat }; var say: Box?; var plate: [CGFloat]?, towerPlate: [CGFloat]? }
struct ThemeFile: Decodable {
    struct Fonts: Decodable { let head: String, body: String; let bodySize: CGFloat }
    struct Pair: Decodable { let main: String, dark: String }
    struct Phase: Decodable { let light: [CGFloat] }
    struct Workers: Decodable { let cell: [CGFloat]; let frames: Int; let fps: Double; let looks: Int; let officeImage: String, towerImage: String; let rows: [String]; let officeRows: [String]?; let states: [String]; let boss: Pose, helper: Pose, rest: Pose, meet: Pose }
    struct Icons: Decodable { let image: String; let cell: [CGFloat]; let frames: Int; let fps: Double; let rows: [String]; let states: [String] }
    struct Meeting: Decodable { let seats: [[CGFloat]] }
    struct Office: Decodable { let wall: CGFloat; let wallProps: [String]; let breakProps: [String] }
    struct Tower: Decodable { let floor: CGFloat; let lift: CGFloat; let breakProps: [String] }
    let id: String, name: String
    let scale: CGFloat
    let fine: CGFloat?
    let css: [String: String]
    let fonts: Fonts
    let provider: [String: Pair]
    let phases: [String: Phase]?
    let workers: Workers
    let icons: Icons
    let meeting: Meeting
    let props: [String: [CGFloat]]
    let office: Office
    let tower: Tower
}
struct ThemeName: Decodable, Identifiable { let id: String, name: String }

extension NSColor {
    convenience init(hex: String) {
        var s = hex.replacingOccurrences(of: "#", with: "")
        if s.count < 6 { s = s.map { "\($0)\($0)" }.joined() }
        let n = UInt32(s.prefix(6), radix: 16) ?? 0
        self.init(srgbRed: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
    }
    var light: CGFloat {
        let c = usingColorSpace(.sRGB) ?? self
        func f(_ v: CGFloat) -> CGFloat { v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        return 0.2126 * f(c.redComponent) + 0.7152 * f(c.greenComponent) + 0.0722 * f(c.blueComponent)
    }
}

// One worker, ready to show: its frames, the size of the space it stands in at this scale, and where in it the picture goes (from the top left).
struct Sprite { let frames: [CGImage]; let fps: Double; let size: CGSize; let rect: CGRect; let flip: Bool; let key: String }
struct Who: Equatable { var provider: String; var kind = "boss"; var look = 0; var status = "working"; var world = "office"; var flip = false; var icon = false; var mcp = false }

@MainActor final class Theme {
    static let folder = Bundle.main.resourceURL!.appendingPathComponent("web/themes")
    static let list: [ThemeName] = (try? JSONDecoder().decode([ThemeName].self, from: Data(contentsOf: folder.appendingPathComponent("index.json")))) ?? []
    private static var kept: [String: Theme] = [:]
    static func load(_ id: String) -> Theme? {
        if let t = kept[id] { return t }
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("\(id)/theme.json")), let file = try? JSONDecoder().decode(ThemeFile.self, from: data) else { return nil }
        let t = Theme(file)
        kept[id] = t
        return t
    }
    // Only the theme in use keeps its pictures.
    static func forget(but id: String) { kept = kept.filter { $0.key == id } }

    let file: ThemeFile
    var id: String { file.id }
    let fine: CGFloat
    let bg, panel, panel2, ink, muted, line, accent, accentInk, good, bad: NSColor
    // The plates on the scene: the title's fill, the one under it, and an edge that shows on every floor and wall.
    let fill, fill2, edge: NSColor
    private var pictures: [String: CGImage] = [:]
    private var sprites: [String: [CGImage]] = [:]
    private lazy var propSheet: CGImage? = Self.image(Self.folder.appendingPathComponent("\(id)/props.png"))

    init(_ file: ThemeFile) {
        self.file = file
        fine = file.fine ?? 1
        func c(_ k: String) -> NSColor { NSColor(hex: file.css["--" + k] ?? "#888888") }
        (bg, panel, panel2, ink, muted) = (c("bg"), c("panel"), c("panel2"), c("ink"), c("muted"))
        (line, accent, accentInk, good, bad) = (c("line"), c("accent"), c("accentInk"), c("good"), c("bad"))
        (fill, fill2, edge) = bg.light > 0.4 ? (panel, panel2, line) : (bg, panel, panel.blended(withFraction: 0.7, of: ink)!)
    }
    var isLight: Bool { bg.light > 0.4 }
    private func contrast(_ a: NSColor, _ b: NSColor) -> CGFloat { let (x, y) = (max(a.light, b.light), min(a.light, b.light)); return (x + 0.05) / (y + 0.05) }
    // The theme colour that reads best on `back`: signs sit on provider colours, which differ per theme.
    func inkOn(_ back: NSColor) -> NSColor { [ink, bg, panel, accentInk].max { contrast($0, back) < contrast($1, back) }! }
    func provider(_ id: String) -> (main: NSColor, dark: NSColor)? { file.provider[id].map { (NSColor(hex: $0.main), NSColor(hex: $0.dark)) } }

    // ---- fonts. Three faces: head for headings and signs, body for names and buttons, and the system's own for sentences.
    private static func family(_ css: String) -> String { css.split(separator: ",").first.map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " '\"")) } ?? "" }
    private func font(_ css: String, _ size: CGFloat) -> NSFont { NSFont(name: Fonts.name(Self.family(css)), size: size) ?? .monospacedSystemFont(ofSize: css.hasPrefix("ui-") ? size : size * 0.82, weight: .regular) }
    var rem: CGFloat { (file.fonts.bodySize * 1.09).rounded() }
    // Heading fonts differ a lot in size; this makes them all as large as Press Start 2P (font-size-adjust in web/style.css).
    func headFont(_ size: CGFloat) -> NSFont { let f = font(file.fonts.head, size); return font(file.fonts.head, f.xHeight > 0 ? size * 0.62 * size / f.xHeight : size) }
    func bodyFont(_ size: CGFloat? = nil) -> NSFont { font(file.fonts.body, size ?? rem) }
    var families: [String] { [file.fonts.head, file.fonts.body].map(Self.family).filter { !$0.hasPrefix("ui-") && $0 != "monospace" } }

    // ---- pictures
    static func image(_ url: URL) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: false] as CFDictionary)
    }
    // A copy of one part of a picture, so that the whole sheet does not stay in memory.
    private static func cut(_ image: CGImage, _ r: CGRect) -> CGImage? {
        guard let part = image.cropping(to: r), let c = CGContext(data: nil, width: Int(r.width), height: Int(r.height), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        c.interpolationQuality = .none
        c.draw(part, in: CGRect(origin: .zero, size: r.size))
        return c.makeImage()
    }
    // One prop. Its size in art units is propSize; a finely drawn theme has more pixels than that.
    func prop(_ name: String) -> CGImage? {
        if let p = pictures[name] { return p }
        guard let r = file.props[name], let sheet = propSheet else { return nil }
        let p = autoreleasepool { Self.cut(sheet, CGRect(x: r[0] * fine, y: r[1] * fine, width: r[2] * fine, height: r[3] * fine)) }
        pictures[name] = p
        return p
    }
    func propSize(_ name: String) -> CGSize? { file.props[name].map { CGSize(width: $0[2], height: $0[3]) } }
    func phased(_ name: String, _ phase: String) -> String { file.props["\(name).\(phase)"] != nil ? "\(name).\(phase)" : name }
    // Copilot is no maker of models, so where nobody knows whose model it runs, its own face stands there.
    func markName(_ provider: String, _ harness: String = "") -> String { provider == "other" && harness == "copilot" ? badgeName(harness) : file.props["mark.\(provider)"] != nil ? "mark.\(provider)" : "mark.other" }
    func badgeName(_ harness: String) -> String { file.props["badge.\(harness)"] != nil ? "badge.\(harness)" : "badge.other" }

    func pose(_ kind: String) -> Pose { switch kind { case "helper": file.workers.helper; case "rest": file.workers.rest; case "meet": file.workers.meet; default: file.workers.boss } }

    // The same rules as `paint` in web/theme.js. `backing`: screen pixels to a point.
    func sprite(_ who: Who, scale: CGFloat, backing: CGFloat = 2) -> Sprite {
        let w = file.workers, body = pose(who.kind), size = CGSize(width: body.w * scale, height: body.h * scale)
        let cell = who.icon ? file.icons.cell : w.cell, states = who.icon ? file.icons.states : w.states, n = who.icon ? file.icons.frames : w.frames
        // People on a sofa or at a table look the same in both worlds, so they are only in the tower's sheet.
        let view = who.kind == "rest" || who.kind == "meet" ? "tower" : who.world, rows = who.icon ? file.icons.rows : (view == "office" ? w.officeRows : nil) ?? w.rows
        func at(_ p: String) -> Int? {
            if who.icon { return rows.firstIndex(of: p) }
            return (who.mcp ? rows.firstIndex(of: "\(p).\(who.kind).mcp") : nil) ?? rows.firstIndex(of: "\(p).\(who.kind).\(who.look % w.looks)") ?? rows.firstIndex(of: "\(p).\(who.kind)")
        }
        let row = at(who.provider) ?? at("other") ?? 0, state = states.firstIndex(of: who.status) ?? 0
        let k = who.icon ? max(1, floor(min(size.width / cell[0], size.height / cell[1], scale * (who.kind == "helper" ? 1 : 1.5)) * backing) / backing) : scale
        let lift = who.kind == "meet" ? (propSize("table")?.height ?? 0) * scale : 0
        let rect = who.icon ? CGRect(x: floor((size.width - cell[0] * k) / 2), y: size.height - cell[1] * k - lift, width: cell[0] * k, height: cell[1] * k) : CGRect(origin: .zero, size: size)
        let owner = String(rows[row].prefix { $0 != "." }), pattern = view == "tower" ? w.towerImage : w.officeImage
        let single = pattern.contains("#"), name = who.icon ? file.icons.image : pattern.replacingOccurrences(of: "*", with: owner).replacingOccurrences(of: "#", with: rows[row])
        let line = who.icon ? row : single ? 0 : rows[..<row].filter { $0.hasPrefix(owner + ".") }.count
        // An icon is the whole cell, a person only the part of it that shows.
        let part = who.icon ? CGRect(x: 0, y: 0, width: cell[0], height: cell[1]) : CGRect(x: body.x, y: body.y, width: body.w, height: body.h)
        let key = "\(id) \(name) \(line) \(state) \(part) \(name.hasSuffix(".svg") ? "\(scale * backing)" : "")"
        if sprites[key] == nil {
            let boxes = (0..<n).map { CGRect(x: CGFloat(state * n + $0) * cell[0] + part.minX, y: CGFloat(line) * cell[1] + part.minY, width: part.width, height: part.height) }
            sprites[key] = autoreleasepool { cells(name, boxes, across: cell[0] * CGFloat(n * states.count), pixels: scale * backing) } // a sheet is large: let go of it before the next one
        }
        return Sprite(frames: sprites[key]!, fps: who.icon ? file.icons.fps : w.fps, size: size, rect: rect, flip: who.flip && !who.icon, key: key)
    }
    private func cells(_ name: String, _ boxes: [CGRect], across: CGFloat, pixels: CGFloat) -> [CGImage] {
        let url = Self.folder.appendingPathComponent("\(id)/\(name)")
        if !name.hasSuffix(".svg") {
            guard let sheet = Self.image(url) else { return [] }
            let f = CGFloat(sheet.width) / across // a finely drawn sheet has more pixels than art units
            return boxes.compactMap { Self.cut(sheet, CGRect(x: $0.minX * f, y: $0.minY * f, width: $0.width * f, height: $0.height * f)) }
        }
        guard let drawing = NSImage(contentsOf: url) else { return [] }
        let f = drawing.size.width / across
        return boxes.compactMap { Self.trace(drawing, CGRect(x: $0.minX * f, y: $0.minY * f, width: $0.width * f, height: $0.height * f), pixels / f) }
    }
    // One part of a drawing, `scale` pixels to its unit.
    static func trace(_ drawing: NSImage, _ part: CGRect, _ scale: CGFloat) -> CGImage? {
        guard let c = CGContext(data: nil, width: Int((part.width * scale).rounded()), height: Int((part.height * scale).rounded()), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState() }
        NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
        c.scaleBy(x: scale, y: scale)
        // AppKit counts from the bottom, the sheet from the top.
        c.translateBy(x: -part.minX, y: -(drawing.size.height - part.maxY))
        c.clip(to: CGRect(x: part.minX, y: drawing.size.height - part.maxY, width: part.width, height: part.height))
        drawing.draw(in: CGRect(origin: .zero, size: drawing.size))
        return c.makeImage()
    }
    // Called now and then with nobody new on screen: poses that are not shown now are cut again when they are needed.
    func trim() { if sprites.values.joined().reduce(0, { $0 + $1.bytesPerRow * $1.height }) > 24_000_000 { sprites.removeAll() } }
}

// The pixel fonts come from Google Fonts, as they always did, once: then they are kept in the app's own folder.
@MainActor enum Fonts {
    private static var names: [String: String] = [:] // family -> the name the system knows it by
    static func name(_ family: String) -> String { names[family] ?? family }
    static func ready(_ family: String) -> Bool { names[family] != nil || NSFont(name: family, size: 12) != nil }
    private static func register(_ family: String, _ url: URL) -> Bool {
        guard let all = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor], let first = all.first, let name = CTFontDescriptorCopyAttribute(first, kCTFontNameAttribute) as? String else { return false }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        names[family] = name
        return true
    }
    // -> whether something new can be used now
    static func fetch(_ families: [String], into dir: URL) async -> Bool {
        var changed = false
        for family in Set(families) where !ready(family) {
            let file = dir.appendingPathComponent("fonts/\(family).ttf")
            if register(family, file) { changed = true; continue }
            guard let css = URL(string: "https://fonts.googleapis.com/css2?family=\(family.replacingOccurrences(of: " ", with: "+"))"),
                  let (sheet, _) = try? await URLSession.shared.data(from: css), let text = String(data: sheet, encoding: .utf8),
                  let r = text.range(of: #"https://fonts\.gstatic\.com/[^)\s]+\.ttf"#, options: .regularExpression), let url = URL(string: String(text[r])),
                  let (font, _) = try? await URLSession.shared.data(from: url) else { continue }
            try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            guard (try? font.write(to: file, options: .atomic)) != nil else { continue }
            if register(family, file) { changed = true }
        }
        return changed
    }
}
