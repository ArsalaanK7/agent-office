// The developer: a person made of the parts in web/developer.json, coloured by the user and drawn the way each theme draws
// its own people. web/person.js follows the same rules.
import AppKit
import SwiftUI

@MainActor enum Person {
    struct Art: Decodable {
        struct Style: Decodable { let set: String, ink: String, fine: Int, shift: [Int]; let ground: String?, palette: [String]?, skins: [String]?, shade: [String: String]?, gear: [String: String]? }
        struct Drawings: Decodable { let size: [Int]; let parts: [String: [String: [String]]] }
        let order: [String], still: [String]; let figures: [String: [String]]; let themes: [String: Style]; let sets: [String: Drawings]
    }
    static let art: Art? = (try? Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("web/developer.json"))).flatMap { try? JSONDecoder().decode(Art.self, from: $0) }
    private static var kept: [String: [CGImage]] = [:]

    // `second` is used by the pattern, or by a detail the art draws in it.
    static func usesSecond(_ layer: String, _ c: Developer.Cloth) -> Bool { c.pattern != "plain" || art?.sets["pixel"]?.parts[layer]?[c.kind]?.contains { $0.contains("d") } == true }

    private static func style(_ theme: String) -> (Art, Art.Style, Art.Drawings)? {
        guard let art, let t = art.themes[theme] ?? art.themes["original"], let s = art.sets[t.set] else { return nil }
        return (art, t, s)
    }
    // How large the person is in art units, the pixels the agents are made of. Its own are finer.
    static func size(_ theme: String) -> CGSize { style(theme).map { CGSize(width: Double($0.2.size[0]) / Double($0.1.fine), height: Double($0.2.size[1]) / Double($0.1.fine)) } ?? .zero }
    // `pixels`: screen pixels to an art unit, for Line Art, which is drawn in lines.
    static func frames(_ d: Developer, _ theme: String, pixels: CGFloat) -> [CGImage] {
        guard let (art, t, s) = style(theme) else { return [] }
        let key = "\(theme) \(t.ground == nil ? 1 : pixels) \(d)"
        if let f = kept[key] { return f }
        let id = art.themes[theme] == nil ? "original" : theme
        let made = t.shift.compactMap { t.ground == nil ? paint(art, t, s, d, id, $0) : trace(art, t, s, d, id, $0, pixels / CGFloat(t.fine)) }
        if kept.count > 40 { kept = [:] } // a colour picker goes through many
        kept[key] = made
        return made
    }
    static func sprite(_ d: Developer, _ theme: Theme, scale: CGFloat, backing: CGFloat) -> Sprite? {
        let images = frames(d, theme.id, pixels: scale * backing), units = size(theme.id), size = CGSize(width: units.width * scale, height: units.height * scale)
        return images.isEmpty ? nil : Sprite(frames: images, fps: theme.file.workers.fps, size: size, rect: CGRect(origin: .zero, size: size), flip: false, key: "developer \(theme.id) \(d) \(scale * backing)")
    }

    // ---- colours
    private typealias RGB = [Int]
    private static func rgb(_ hex: String) -> RGB { let n = Int(hex.dropFirst(), radix: 16) ?? 0; return [n >> 16 & 255, n >> 8 & 255, n & 255] }
    private static func hex(_ c: RGB) -> String { String(format: "#%02x%02x%02x", c[0], c[1], c[2]) }
    private static func luma(_ c: RGB) -> Double { Double(3 * c[0] + 4 * c[1] + 2 * c[2]) / 9 }
    private static func gap(_ a: RGB, _ b: [Double]) -> Double { (zip([3, 4, 2], zip(a, b)).reduce(0) { $0 + $1.0 * pow(Double($1.1.0) - $1.1.1, 2) } / 9).squareRoot() }
    private static func gap(_ a: RGB, _ b: RGB) -> Double { gap(a, b.map(Double.init)) }
    private static func times(_ c: RGB, _ k: Double...) -> RGB { c.indices.map { min(255, Int((Double(c[$0]) * k[k.count > 1 ? $0 : 0]).rounded())) } }
    private static func pale(_ c: RGB, _ t: Double) -> RGB { c.map { Int((Double($0) + Double(255 - $0) * t).rounded()) } }
    private static func near(_ c: RGB, _ list: [String]) -> RGB { // the hue counts more than the light
        list.map(rgb).min { a, b in far(a, c) < far(b, c) } ?? c
    }
    private static func far(_ p: RGB, _ c: RGB) -> Double { let up = (luma(p) - luma(c)) / 2; return gap(p, c.map { Double($0) + up }) }

    // What the letters of a layer are painted with: o outline, k eye, s skin, a the colour of the part, b the lines in it, d the second colour.
    // `gear` and `boots` are what a theme adds, in its own colours.
    private static func colours(_ t: Art.Style, _ d: Developer, _ layer: String) -> [Character: RGB] {
        if layer == "gear" || layer == "boots" { return Dictionary(uniqueKeysWithValues: (t.gear ?? [:]).map { (Character($0.key), rgb($0.value)) }).merging(["o": rgb(t.ink)]) { $1 } }
        let ink = rgb(t.ink), ground = t.ground.map(rgb), hairy = ["hairBack", "hair", "beard"].contains(layer) // a theme with a ground draws lines
        func tone(_ c: RGB) -> RGB {
            if let ground { return luma(c) < 50 ? ground : c.min()! > 200 ? ink : hairy ? c : times(c, max(1, 160 / luma(c))) }
            return luma(c) <= luma(ink) ? ink : t.palette.map { near(c, $0) } ?? c
        }
        func shade(_ c: RGB) -> RGB { t.shade?[hex(c)].map(rgb) ?? (luma(c) < 60 ? pale(c, 0.2) : times(c, 0.7)) }
        let skin = t.skins.map { near(rgb(d.skin), $0) } ?? rgb(d.skin)
        let eye = ground.map { gap(ink, skin) >= gap($0, skin) ? ink : $0 } ?? (gap(ink, skin) >= 50 ? ink : tone(pale(skin, 0.7)))
        func role(_ c: RGB) -> [Character: RGB] {
            let a = tone(c), b = ground.map { a == ink ? $0 : ink } ?? tone(shade(a))
            return ["a": a, "b": b != a ? b : tone(times(a, 0.5))]
        }
        let m: [Character: RGB] = ["o": ink, "k": eye, "s": skin]
        func with(_ c: [Character: RGB]) -> [Character: RGB] { m.merging(c) { $1 } }
        switch layer {
        case "glasses":
            let own = rgb(d.glasses.color), c = ground == nil ? tone(own) : own
            return with(["a": gap(c, skin) >= 60 ? c : eye])
        case "stand", "figure": // the duck and the robot, in colours of their own
            guard let own = art?.figures[d.who] else { return m }
            let main = role(rgb(own[0])), second = tone(rgb(own[1]))
            return with(main).merging(["k": ground ?? ink, "d": second == main["a"] ? main["b"]! : second]) { $1 }
        case "top", "bottom":
            func apart(_ c: [Character: RGB], _ other: RGB?) -> [Character: RGB] { t.palette != nil && c["a"] == other ? role(c["b"]!) : c } // few colours: two of the user's may come out as one
            let cloth = layer == "top" ? d.top : d.bottom, own = role(rgb(cloth.color)), main = layer == "bottom" ? apart(own, tone(rgb(d.top.color))) : own
            return with(main).merging(["d": apart(role(rgb(cloth.second)), main["a"])["a"]!]) { $1 }
        default: return with(role(rgb(layer == "shoes" ? d.shoes : d.hair.color)))
        }
    }

    // ---- drawing
    private static func layers(_ art: Art, _ s: Art.Drawings, _ d: Developer, _ theme: String, _ down: Int) -> [(layer: String, part: [String], down: Int)] {
        art.order.compactMap { layer in
            guard ["stand", "figure"].contains(layer) == (art.figures[d.who] != nil) else { return nil }
            let cloth = layer == "top" ? d.top : layer == "bottom" ? d.bottom : nil, pattern = cloth?.pattern ?? "plain"
            let kind = switch layer { case "stand", "figure": d.who; case "hair", "hairBack": d.hair.kind; case "beard": d.beard; case "glasses": d.glasses.kind; case "gear", "boots": theme; default: cloth?.kind ?? "all" }
            guard let kinds = s.parts[layer], let part = kinds["\(kind) \(pattern)"] ?? kinds[kind] else { return nil }
            return (layer, part, art.still.contains(layer) ? 0 : down)
        }
    }
    private static func paint(_ art: Art, _ t: Art.Style, _ s: Art.Drawings, _ d: Developer, _ theme: String, _ shift: Int) -> CGImage? {
        let w = s.size[0], h = s.size[1]
        var pixels = [UInt8](repeating: 0, count: w * h * 4)
        for (layer, part, down) in layers(art, s, d, theme, shift) {
            let colours = colours(t, d, layer)
            for (y, row) in part.enumerated() where y + down < h {
                for (x, ch) in row.enumerated() {
                    guard ch != ".", let c = colours[ch] else { continue }
                    let i = ((y + down) * w + x) * 4
                    for k in 0..<3 { pixels[i + k] = UInt8(c[k]) }
                    pixels[i + 3] = 255
                }
            }
        }
        guard let data = CGDataProvider(data: Data(pixels) as CFData) else { return nil }
        return CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: data, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
    // Line Art: the parts are drawings with letters in place of colours.
    private static func trace(_ art: Art, _ t: Art.Style, _ s: Art.Drawings, _ d: Developer, _ theme: String, _ shift: Int, _ scale: CGFloat) -> CGImage? {
        let w = s.size[0], h = s.size[1], body = layers(art, s, d, theme, shift).map { layer, part, down in
            "<g transform=\"translate(.5 \(Double(down) + 0.5))\">\(colours(t, d, layer).reduce(part[0]) { $0.replacingOccurrences(of: "{\($1.key)}", with: hex($1.value)) })</g>"
        }.joined()
        let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"\(w)\" height=\"\(h)\" viewBox=\"0 0 \(w) \(h)\" fill=\"none\" stroke=\"\(t.ink)\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\(body)</svg>"
        return NSImage(data: Data(svg.utf8)).flatMap { Theme.trace($0, CGRect(x: 0, y: 0, width: w, height: h), scale) }
    }
}

// The developer as the theme in use draws them, as large as fits with whole points to an art unit; moving unless the Mac asks for less motion.
struct PersonView: View {
    let look: Developer; let theme: Theme; let space: CGSize
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.displayScale) private var backing
    var body: some View {
        let size = Person.size(theme.id), cell = floor(min(space.width / max(1, size.width), space.height / max(1, size.height))), images = Person.frames(look, theme.id, pixels: cell * backing), fps = theme.file.workers.fps
        TimelineView(.periodic(from: .now, by: 1 / fps)) { t in
            if !images.isEmpty { Image(decorative: images[still ? 0 : Int(t.date.timeIntervalSinceReferenceDate * fps) % images.count], scale: 1).resizable().interpolation(.none).frame(width: size.width * cell, height: size.height * cell) }
        }.frame(width: space.width, height: space.height)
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
            Check(label: "Show the developer in the room", on: store.settings.developerShown ?? true) { store.save("developer", ["developerShown": $0]) }
            HStack(alignment: .top, spacing: 20) {
                VStack(spacing: 10) {
                    PersonView(look: d, theme: store.theme, space: CGSize(width: 190, height: 290)).background(Color(store.theme.panel2)).accessibilityElement().accessibilityLabel("Preview of your developer")
                    if d.who == "person" {
                        Button("Surprise me") { draft = SURPRISES.filter { $0 != d }.randomElement() }.buttonStyle(.pixel)
                        Button("Start over") { draft = Developer() }.buttonStyle(.quiet)
                    }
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
            group("Who is in the room") { pick("Who is in the room", [("person", "Person"), ("duck", "Rubber duck"), ("robot", "Robot")], d.who) { k in set { $0.who = k } } }
            if d.who == "person" { person(d) }
        }
    }
    private func person(_ d: Developer) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            group("Skin tone") { colours("Skin tone", SKIN, d.skin) { c in set { $0.skin = c } } }
            cloth("Top", "top", d.top, \.top, [("hoodie", "Hoodie"), ("shirt", "Button-up"), ("sweater", "Sweater")])
            cloth("Bottom", "bottom", d.bottom, \.bottom, [("jeans", "Jeans"), ("slacks", "Slacks"), ("skirt", "Skirt")])
            group("Hair") {
                Drop(label: "Hair", options: [("waves", "Short waves"), ("curls", "Short curls"), ("crop", "Crop"), ("buzz", "Buzz cut"), ("bob", "Bob"), ("long", "Long"), ("bun", "Bun"), ("none", "None")], value: d.hair.kind) { k in set { $0.hair.kind = k } }.frame(maxWidth: 260)
                colours("Hair colour", HAIR, d.hair.color) { c in set { $0.hair.color = c } }
            }
            group("Facial hair") { pick("Facial hair", [("none", "None"), ("goatee", "Short goatee"), ("full", "Full short beard")], d.beard) { k in set { $0.beard = k } } }
            group("Glasses") {
                pick("Glasses", [("none", "None"), ("round", "Round"), ("square", "Square"), ("browline", "Browline")], d.glasses.kind) { k in set { $0.glasses.kind = k } }
                if d.glasses.kind != "none" { colours("Glasses colour", CLOTHES, d.glasses.color) { c in set { $0.glasses.color = c } } }
            }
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
