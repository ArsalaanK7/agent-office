// The developer: a person made of parts from web/developer.json, coloured by the user. web/world.js draws it by the same rules.
import AppKit
import SwiftUI

@MainActor enum Person {
    struct Art: Decodable {
        struct Part: Decodable { let rows: [[String]] }
        let size: [Int]; let frames: Int; let fps: Double; let order: [String]; let parts: [String: [String: Part]]; var shift: [String: [Int]]?
    }
    static let art: Art? = (try? Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("web/developer.json"))).flatMap { try? JSONDecoder().decode(Art.self, from: $0) }
    private static var kept: [Developer: [CGImage]] = [:]

    // `second` is used by the pattern, or by a detail the art draws in it.
    static func usesSecond(_ layer: String, _ c: Developer.Cloth) -> Bool { c.pattern != "plain" || art?.parts[layer]?[c.kind]?.rows.contains { $0.contains { $0.contains("d") || $0.contains("e") } } == true }

    static func frames(_ d: Developer) -> [CGImage] {
        if let f = kept[d] { return f }
        guard let art else { return [] }
        let made = (0..<art.frames).compactMap { draw(art, d, $0) }
        if kept.count > 40 { kept = [:] } // a colour picker goes through many
        kept[d] = made
        return made
    }
    // For the scene: whole screen pixels to a cell, so that it stays sharp, which makes it a little smaller than `height`.
    static func sprite(_ d: Developer, height: CGFloat, backing: CGFloat) -> Sprite? {
        let images = frames(d)
        guard let art, !images.isEmpty else { return nil }
        let k = height * backing / CGFloat(art.size[1]), cell = (floor(k) / k > 0.85 ? floor(k) : k) / backing, size = CGSize(width: CGFloat(art.size[0]) * cell, height: CGFloat(art.size[1]) * cell)
        return Sprite(frames: images, fps: art.fps, size: size, rect: CGRect(origin: .zero, size: size), flip: false, key: "developer \(d) \(cell)")
    }

    private typealias RGB = (Int, Int, Int)
    private static func rgb(_ hex: String) -> RGB { let n = Int(hex.dropFirst(), radix: 16) ?? 0; return (n >> 16 & 255, n >> 8 & 255, n & 255) }
    private static func shade(_ c: RGB) -> RGB { func f(_ v: Int) -> Int { Int((Double(v) * 0.76).rounded()) }; return (f(c.0), f(c.1), f(c.2)) }
    private static func light(_ c: RGB) -> RGB { func f(_ v: Int) -> Int { Int((Double(v) + Double(255 - v) * 0.22).rounded()) }; return (f(c.0), f(c.1), f(c.2)) }
    private static func patterned(_ pattern: String, _ x: Int, _ y: Int) -> Bool {
        switch pattern {
        case "stripes": y % 4 == 0
        case "checks": (x / 2 + y / 2) % 2 == 0
        case "dots": y % 3 == 0 && x % 4 == (y % 6 == 3 ? 2 : 0)
        default: false
        }
    }
    private static func draw(_ art: Art, _ d: Developer, _ frame: Int) -> CGImage? {
        let w = art.size[0], h = art.size[1], skin = rgb(d.skin)
        var pixels = [UInt8](repeating: 0, count: w * h * 4)
        for layer in art.order {
            let cloth: Developer.Cloth? = layer == "top" ? d.top : layer == "bottom" ? d.bottom : nil
            let kind: String = switch layer { case "hair", "hairBack": d.hair.kind; case "beard": d.beard; case "glasses": d.glasses.kind; case "top", "bottom": cloth!.kind; default: "all" }
            guard let frames = art.parts[layer]?[kind]?.rows, !frames.isEmpty else { continue }
            let moves = art.shift?[layer] ?? [], down = moves.indices.contains(frame) ? moves[frame] : 0
            let main = rgb(["hair", "hairBack", "beard"].contains(layer) ? d.hair.color : layer == "glasses" ? d.glasses.color : cloth?.color ?? (layer == "shoes" ? d.shoes : d.skin)), second = cloth.map { rgb($0.second) } ?? main
            for (y, row) in frames[min(frame, frames.count - 1)].enumerated() where y + down < h {
                for (x, ch) in row.utf8.prefix(w).enumerated() {
                    let base = cloth.map { patterned($0.pattern, x, y) } == true ? second : main
                    let c: RGB? = switch Character(UnicodeScalar(ch)) {
                    case "a": base
                    case "b": shade(base)
                    case "c": light(base)
                    case "d": second
                    case "e": shade(second)
                    case "s": skin
                    case "t": shade(skin)
                    case "u": light(skin)
                    case "o", "k": (27, 22, 38)
                    case "w": (255, 253, 244)
                    case "m": (163, 74, 62)
                    default: nil
                    }
                    guard let c else { continue }
                    let i = ((y + down) * w + x) * 4
                    (pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]) = (UInt8(c.0), UInt8(c.1), UInt8(c.2), 255)
                }
            }
        }
        guard let data = CGDataProvider(data: Data(pixels) as CFData) else { return nil }
        return CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: data, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}

// The developer at `cell` points to a cell, moving unless the Mac asks for less motion.
struct PersonView: View {
    let look: Developer; var cell: CGFloat = 6
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let images = Person.frames(look), fps = Person.art?.fps ?? 2
        TimelineView(.periodic(from: .now, by: 1 / fps)) { t in
            if !images.isEmpty { Image(decorative: images[still ? 0 : Int(t.date.timeIntervalSinceReferenceDate * fps) % images.count], scale: 1).resizable().interpolation(.none).frame(width: 28 * cell, height: 46 * cell) }
        }
    }
}

// ---- the editor, a page of Settings

private struct Swatch { let name: String, hex: String; init(_ name: String, _ hex: String) { (self.name, self.hex) = (name, hex) } }
private let CLOTHES = [Swatch("Cream", "#f6f2e4"), Swatch("Charcoal", "#2e2b38"), Swatch("Navy", "#3d5a8c"), Swatch("Teal", "#2f7d73"), Swatch("Olive", "#6b7a3a"), Swatch("Mustard", "#e0a43a"), Swatch("Brick", "#a8463c"), Swatch("Plum", "#7a4b7d")]
private let HAIR = [Swatch("Black", "#1b1626"), Swatch("Dark brown", "#2b1b14"), Swatch("Brown", "#5a3822"), Swatch("Chestnut", "#8a4b2a"), Swatch("Ginger", "#c1622d"), Swatch("Blond", "#d9b56a"), Swatch("Grey", "#9a96a0"), Swatch("Blue", "#3d6fb4")]
private let SKIN = [Swatch("Porcelain", "#f7d7c4"), Swatch("Fair", "#f0c2a0"), Swatch("Light tan", "#e0ac69"), Swatch("Tan", "#c68642"), Swatch("Olive brown", "#a86f3d"), Swatch("Brown", "#8d5524"), Swatch("Deep brown", "#6b3f1f"), Swatch("Ebony", "#4a2c17")]

private func look(_ hair: String, _ hairColor: String, _ beard: String, _ glasses: String, _ top: Developer.Cloth, _ bottom: Developer.Cloth, _ shoes: String, _ skin: String) -> Developer {
    Developer(skin: skin, hair: .init(kind: hair, color: hairColor), beard: beard, glasses: .init(kind: glasses, color: "#1b1626"), top: top, bottom: bottom, shoes: shoes)
}
// "Surprise me" picks one of these, each put together by hand.
private let SURPRISES = [
    look("curls", "#1b1626", "goatee", "round", .init(kind: "sweater", color: "#e0a43a", second: "#2e2b38", pattern: "stripes"), .init(kind: "slacks", color: "#2e2b38", second: "#f6f2e4", pattern: "plain"), "#a8463c", "#8d5524"),
    look("bob", "#c1622d", "none", "browline", .init(kind: "shirt", color: "#f6f2e4", second: "#3d5a8c", pattern: "stripes"), .init(kind: "skirt", color: "#3d5a8c", second: "#f6f2e4", pattern: "plain"), "#2e2b38", "#f0c2a0"),
    look("crop", "#5a3822", "full", "square", .init(kind: "shirt", color: "#a8463c", second: "#2e2b38", pattern: "checks"), .init(kind: "jeans", color: "#3d5a8c", second: "#e0a43a", pattern: "plain"), "#5a3822", "#e0ac69"),
    look("long", "#d9b56a", "none", "none", .init(kind: "sweater", color: "#7a4b7d", second: "#f6f2e4", pattern: "dots"), .init(kind: "jeans", color: "#2e2b38", second: "#9a96a0", pattern: "plain"), "#f6f2e4", "#f7d7c4"),
    look("bun", "#1b1626", "none", "round", .init(kind: "hoodie", color: "#a8463c", second: "#f6f2e4", pattern: "plain"), .init(kind: "skirt", color: "#2e2b38", second: "#a8463c", pattern: "checks"), "#f6f2e4", "#c68642"),
    look("buzz", "#2b1b14", "full", "none", .init(kind: "hoodie", color: "#6b7a3a", second: "#f6f2e4", pattern: "plain"), .init(kind: "slacks", color: "#5a3822", second: "#f6f2e4", pattern: "plain"), "#2e2b38", "#4a2c17"),
    look("waves", "#8a4b2a", "goatee", "browline", .init(kind: "sweater", color: "#2f7d73", second: "#f6f2e4", pattern: "plain"), .init(kind: "slacks", color: "#2e2b38", second: "#9a96a0", pattern: "stripes"), "#f6f2e4", "#a86f3d"),
]

struct DeveloperEditor: View {
    @Environment(Store.self) var store
    @State private var draft: Developer? // what was just chosen, until the engine's state has it
    private var saved: Developer { store.settings.developer ?? Developer() }
    private var now: Developer { draft ?? saved }

    var body: some View {
        let d = now
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 20) {
                VStack(spacing: 10) {
                    PersonView(look: d).frame(width: 190, height: 290).background(Color(store.theme.panel2)).accessibilityElement().accessibilityLabel("Preview of your developer")
                    Button("Surprise me") { draft = SURPRISES.filter { $0 != d }.randomElement() }.buttonStyle(.pixel)
                    Button("Start over") { draft = Developer() }.buttonStyle(.quiet)
                }
                ScrollView { choices(d).padding(.trailing, 14).frame(maxWidth: .infinity, alignment: .leading) }.frame(height: 500)
            }
            Outcome(store, "developer")
        }
        // Saved once the choice rests, so dragging in the colour picker does not ask at every step.
        .task(id: draft) {
            guard let d = draft else { return }
            do { try await Task.sleep(for: .milliseconds(400)) } catch { return }
            store.save("developer", ["developer": d.json])
            do { try await Task.sleep(for: .seconds(1)) } catch { return }
            draft = nil
        }
        .onDisappear { if let d = draft { store.save("developer", ["developer": d.json]) } }
    }

    private func set(_ change: (inout Developer) -> Void) { var d = now; change(&d); draft = d }
    private func choices(_ d: Developer) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            cloth("Top", "top", d.top, \.top, [("hoodie", "Hoodie"), ("shirt", "Button-up"), ("sweater", "Sweater")])
            cloth("Bottom", "bottom", d.bottom, \.bottom, [("jeans", "Jeans"), ("slacks", "Slacks"), ("skirt", "Skirt")])
            group("Hair") {
                Drop(label: "Hair", options: [("waves", "Short waves (2c)"), ("curls", "Short curls (3a)"), ("crop", "Crop"), ("buzz", "Buzz cut"), ("bob", "Bob"), ("long", "Long"), ("bun", "Bun"), ("none", "None")], value: d.hair.kind) { k in set { $0.hair.kind = k } }.frame(maxWidth: 260)
                colours("Hair colour", HAIR, d.hair.color) { c in set { $0.hair.color = c } }
            }
            group("Facial hair") { pick("Facial hair", [("none", "None"), ("goatee", "Short goatee"), ("full", "Full short beard")], d.beard) { k in set { $0.beard = k } } }
            group("Glasses") {
                pick("Glasses", [("none", "None"), ("round", "Round"), ("square", "Square"), ("browline", "Browline")], d.glasses.kind) { k in set { $0.glasses.kind = k } }
                if d.glasses.kind != "none" { colours("Glasses colour", CLOTHES, d.glasses.color) { c in set { $0.glasses.color = c } } }
            }
            group("Skin") { colours("Skin", SKIN, d.skin) { c in set { $0.skin = c } } }
            group("Shoes") { colours("Shoe colour", CLOTHES, d.shoes) { c in set { $0.shoes = c } } }
        }
    }
    private func group(_ title: String, @ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8) { Text(title).font(store.theme.body()).accessibilityAddTraits(.isHeader); content() }
    }
    private func pick(_ label: String, _ options: [(String, String)], _ value: String, _ set: @escaping (String) -> Void) -> some View {
        Choices(label: label, options: options.map { Choice(id: $0.0, label: $0.1) }, value: value, pick: set)
    }
    private func cloth(_ title: String, _ layer: String, _ c: Developer.Cloth, _ path: WritableKeyPath<Developer, Developer.Cloth>, _ kinds: [(String, String)]) -> some View {
        group(title) {
            pick(title, kinds, c.kind) { k in set { $0[keyPath: path].kind = k } }
            pick("\(title) pattern", [("plain", "Plain"), ("stripes", "Stripes"), ("checks", "Checks"), ("dots", "Dots")], c.pattern) { p in set { $0[keyPath: path].pattern = p } }
            colours("\(title) colour", CLOTHES, c.color) { v in set { $0[keyPath: path].color = v } }
            if Person.usesSecond(layer, c) {
                Hint("Second colour")
                colours("\(title) second colour", CLOTHES, c.second) { v in set { $0[keyPath: path].second = v } }
            }
        }
    }
    // Ready-made colours, and the system's picker for any other.
    private func colours(_ label: String, _ swatches: [Swatch], _ value: String, _ set: @escaping (String) -> Void) -> some View {
        HStack(spacing: 6) {
            ForEach(swatches, id: \.hex) { s in
                let on = s.hex == value.lowercased(), c = NSColor(hex: s.hex)
                Button { set(s.hex) } label: {
                    Color(c).frame(width: 30, height: 30).overlay(Rectangle().stroke(Color(on ? store.theme.accent : store.theme.muted), lineWidth: on ? 3 : 1))
                        .overlay { if on { Image(systemName: "checkmark").font(.system(size: 13, weight: .black)).foregroundStyle(c.light > 0.3 ? Color.black : Color.white) } }.contentShape(Rectangle())
                }.buttonStyle(.plain).help(s.name).accessibilityLabel(s.name).accessibilityAddTraits(on ? .isSelected : [])
            }
            ColorPicker("Other colour", selection: Binding(get: { Color(NSColor(hex: value)) }, set: { new in
                guard let c = NSColor(new).usingColorSpace(.sRGB) else { return }
                set(String(format: "#%02x%02x%02x", Int((c.redComponent * 255).rounded()), Int((c.greenComponent * 255).rounded()), Int((c.blueComponent * 255).rounded())))
            }), supportsOpacity: false).labelsHidden().help("Other colour").accessibilityLabel("\(label), other")
        }.accessibilityElement(children: .contain).accessibilityLabel(label)
    }
}
