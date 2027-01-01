// The controls every screen is made of, dressed by the theme.
import AppKit
import SwiftUI

extension Color { init(_ c: NSColor) { self.init(nsColor: c) } }
extension Theme {
    func head(_ size: CGFloat = 14) -> Font { Font(headFont(size * Comfort.shared.text)) }
    func body(_ size: CGFloat? = nil) -> Font { Font(bodyFont((size ?? rem) * Comfort.shared.text)) }
}
// How large the words are and how a chat is laid out, as picked in Settings, Appearance. What reads it draws again when it changes.
@Observable final class Comfort {
    static let shared = Comfort()
    static let sizes: [(id: String, label: String, by: CGFloat)] = [("small", "Small", 0.9), ("normal", "Normal", 1), ("large", "Large", 1.15), ("larger", "Larger", 1.3)]
    static let widths: [(id: String, label: String)] = [("normal", "Normal"), ("wide", "Wide"), ("full", "Full")]
    var size = "normal"
    var width = "normal"
    var steps = false
    var text: CGFloat { Self.sizes.first { $0.id == size }?.by ?? 1 }
    var chatWidth: CGFloat { width == "full" ? .infinity : width == "wide" ? 1200 : 800 }
}
// Sentences are always in the system's own face, sized like the pixel font next to it.
func reading(_ size: CGFloat = 16, _ weight: Font.Weight = .regular) -> Font { .system(size: size * Comfort.shared.text, weight: weight) }
func monoFont(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font { .system(size: size * Comfort.shared.text, weight: weight, design: .monospaced) }

// ---- text
// A text of an agent or a program, as it is, with its web addresses clickable.
func linked(_ s: String) -> AttributedString {
    var out = AttributedString(s)
    for (r, url) in webLinks(s) { if let at = Range<AttributedString.Index>(r, in: out) { out[at].link = url; out[at].underlineStyle = .single } }
    return out
}
struct Hint: View { @Environment(Store.self) var store; let text: String; init(_ t: String) { text = t }; var body: some View { if !text.isEmpty { Text(linked(text)).font(reading(15)).foregroundStyle(Color(store.theme.muted)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled) } } }
struct Heading: View { @Environment(Store.self) var store; let text: String; var size: CGFloat = 14; init(_ t: String, _ size: CGFloat = 14) { text = t; self.size = size }; var body: some View { Text(text).font(store.theme.head(size)).lineSpacing(5).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader) } }
// How something went, under the control it belongs to. Read out by VoiceOver when it changes.
struct Outcome: View {
    @Environment(Store.self) var store
    let text: String; var bad = false
    init(_ text: String, bad: Bool = false) { self.text = text; self.bad = bad }
    init(_ store: Store, _ id: String) { let n = store.notes[id]; text = n?.text ?? ""; bad = n?.bad ?? false }
    var body: some View {
        Group { if !text.isEmpty { Text(linked(text)).font(reading(15)).foregroundStyle(Color(bad ? store.theme.bad : store.theme.good)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled) } }
            .onChange(of: text) { _, now in if !now.isEmpty { AccessibilityNotification.Announcement(now).post() } }
    }
}
extension View {
    func field(_ title: String, hint: String = "") -> some View { VStack(alignment: .leading, spacing: 8) { Heading(title); Hint(hint); self }.frame(maxWidth: .infinity, alignment: .leading).id(title) } // the search in Settings scrolls to it
}
// Where an agent works: its folder and its branch, each in a box of its own.
struct Places: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View {
        HStack(spacing: 6) {
            if !agent.project.isEmpty { box("folder.fill", agent.project, "Folder").help(agent.folder ?? "") }
            if let git = agent.git { box("arrow.triangle.branch", git.branch, "Branch").help("Branch \(git.branch)") }
        }
    }
    private func box(_ symbol: String, _ text: String, _ what: String) -> some View {
        let t = store.theme!
        return HStack(spacing: 5) { Image(systemName: symbol).font(.system(size: 11, weight: .bold)).foregroundStyle(Color(t.muted)).accessibilityHidden(true); Text(text).font(reading(14, .semibold)).foregroundStyle(Color(t.ink)).lineLimit(1).truncationMode(.middle).textSelection(.enabled).accessibilityLabel("\(what) \(text)") }
            .padding(.horizontal, 8).padding(.vertical, 3).background(Color(t.panel2)).overlay(Rectangle().strokeBorder(Color(t.muted), lineWidth: 1))
    }
}

// ---- buttons
struct Pixel: ButtonStyle {
    enum Look { case plain, go, bad, quiet, bare, on, alert, awake } // on: a switch that is on, or the page one is on. alert: something needs the user. awake: this Mac is kept awake
    @Environment(Store.self) private var store
    @Environment(\.isEnabled) private var enabled
    var look = Look.plain, small = false, wide = false
    func makeBody(configuration c: Configuration) -> some View { Face(look: look, small: small, wide: wide, pressed: c.isPressed, enabled: enabled, theme: store.theme) { c.label } }
    private struct Face<Label: View>: View {
        let look: Look, small: Bool, wide: Bool, pressed: Bool, enabled: Bool, theme: Theme
        @ViewBuilder let label: Label
        @State private var over = false
        var body: some View {
            let back: NSColor? = switch look { case .go: theme.accent; case .bad: theme.bad; case .alert: theme.alert; case .awake: theme.awake; case .plain, .on: theme.key; default: nil }
            let ink: NSColor = switch look { case .go: theme.accentInk; case .bad: theme.panel; case .alert: theme.alertInk; case .awake: theme.inkOn(theme.awake); case .quiet: over ? theme.ink : theme.muted; default: theme.ink }
            label.font(theme.body(small ? min(theme.rem, 21) : nil)).underline(look == .quiet, color: Color(ink)).multilineTextAlignment(.center).foregroundStyle(Color(ink))
                .padding(.horizontal, look == .quiet ? 2 : look == .bare ? small ? 12 : 6 : small ? 12 : 18).padding(.vertical, 4)
                .frame(maxWidth: wide ? .infinity : nil, minHeight: small ? 36 : 42)
                .background { if let back { Color(over && enabled ? back.blended(withFraction: 0.14, of: theme.ink) ?? back : back) } else if look == .bare && over { Color(theme.panel2) } }
                .overlay(alignment: .bottom) { if look == .plain || look == .on { Color(look == .on ? theme.accent : theme.rim).frame(height: look == .on ? 4 : 2) } }
                .contentShape(Rectangle()).opacity(enabled ? 1 : 0.5).offset(y: pressed ? 2 : 0).onHover { over = $0 }
        }
    }
}
extension ButtonStyle where Self == Pixel {
    static var pixel: Pixel { Pixel() }
    static var go: Pixel { Pixel(look: .go) }
    static var quiet: Pixel { Pixel(look: .quiet) }
    static var bare: Pixel { Pixel(look: .bare) }
    static func pixel(_ look: Pixel.Look, small: Bool = false, wide: Bool = false) -> Pixel { Pixel(look: look, small: small, wide: wide) }
}
// Reads a page again, and is dimmed for as long as that takes, at least long enough to be seen.
struct LookAgain: View {
    let act: () async -> Void
    @State private var busy = false
    var body: some View {
        IconButton(symbol: "arrow.clockwise", label: busy ? "Looking" : "Look again") { busy = true; Task { async let seen: ()? = Task.sleep(for: .milliseconds(400)); await act(); _ = try? await seen; busy = false } }.disabled(busy).fixedSize()
    }
}
extension View {
    // Reads a page again when the user comes back from another app.
    func onReturn(_ act: @escaping () async -> Void) -> some View { onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in Task { await act() } } }
}
// A picture button. `label` is what it is called, and shows as its help.
struct IconButton: View { let symbol: String, label: String; let act: () -> Void; var body: some View { Button(action: act) { Image(systemName: symbol).font(.system(size: 17, weight: .semibold)).frame(width: 30) }.buttonStyle(.bare).help(label).accessibilityLabel(label) } }

// A row of buttons of which one is on. `off` says why one cannot be picked.
struct Choice: Identifiable, Equatable { var id: String, label: String, off = "" }
struct Choices: View {
    @Environment(Store.self) var store
    let label: String, options: [Choice], value: String
    let pick: (String) -> Void
    var body: some View {
        HStack(spacing: 0) {
            ForEach(options) { o in
                Button(o.label) { pick(o.id) }.buttonStyle(.pixel(o.id == value ? .on : .bare, small: true)).disabled(!o.off.isEmpty).help(o.off).accessibilityAddTraits(o.id == value ? .isSelected : [])
            }
        }.background(Color(store.theme.bg)).overlay(Rectangle().strokeBorder(Color(store.theme.rim), lineWidth: 1)).accessibilityElement(children: .contain).accessibilityLabel(label)
    }
}
struct Check: View {
    @Environment(Store.self) var store
    let label: String; var hint = ""; let on: Bool; var disabled = false; let set: (Bool) -> Void
    var body: some View {
        Toggle(isOn: Binding(get: { on }, set: set)) { VStack(alignment: .leading, spacing: 2) { Text(label).font(reading(16)); Hint(hint) }.fixedSize(horizontal: false, vertical: true) }
            .toggleStyle(Box(theme: store.theme)).disabled(disabled)
    }
    private struct Box: ToggleStyle {
        let theme: Theme
        func makeBody(configuration c: Configuration) -> some View {
            Button { c.isOn.toggle() } label: {
                HStack(alignment: .center, spacing: 12) {
                    ZStack { Rectangle().fill(Color(theme.bg)).border(Color(theme.ink), width: 2); if c.isOn { Image(systemName: "checkmark").font(.system(size: 14, weight: .black)).foregroundStyle(Color(theme.ink)) } }.frame(width: 24, height: 24)
                    c.label
                }.frame(minHeight: 40).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityValue(c.isOn ? "On" : "Off").accessibilityAddTraits(.isToggle)
        }
    }
}
// A box with its label set into its border line.
struct Framed<Content: View>: View {
    @Environment(Store.self) var store
    let label: String
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 10) { content }.frame(maxWidth: .infinity, alignment: .leading).padding(EdgeInsets(top: 18, leading: 14, bottom: 14, trailing: 14))
            .overlay(Rectangle().stroke(Color(store.theme.muted), lineWidth: 4)).padding(.top, 8)
            .overlay(alignment: .topLeading) { Text(label).font(store.theme.head(14)).foregroundStyle(Color(store.theme.ink)).padding(.horizontal, 6).background(Color(store.theme.panel)).padding(.leading, 10) }
            .accessibilityElement(children: .contain).accessibilityLabel(label)
    }
}

// ---- typing
// What belongs in an empty box. The system's own prompt cannot be given a colour that reads well.
private struct Faded: ViewModifier { @Environment(Store.self) var store; let text: String, on: Bool; func body(content: Content) -> some View { content.overlay(alignment: .leading) { if on { Text(text).foregroundStyle(Color(store.theme.muted)).lineLimit(1).allowsHitTesting(false).accessibilityHidden(true) } } } }
extension View { func faded(_ text: String, _ on: Bool) -> some View { modifier(Faded(text: text, on: on)) } }
struct Boxed: ViewModifier {
    @Environment(Store.self) var store
    var focused: Bool
    func body(content: Content) -> some View { content.background(Color(store.theme.bg)).overlay(Rectangle().stroke(Color(focused ? store.theme.ink : store.theme.muted), lineWidth: focused ? 3 : 2)) }
}
struct LineField: View {
    @Environment(Store.self) var store
    let label: String; var placeholder = ""; @Binding var text: String; var submit: () -> Void = {}
    @FocusState private var focus: Bool
    var body: some View { TextField("", text: $text).faded(placeholder, text.isEmpty).textFieldStyle(.plain).font(reading(16)).padding(.horizontal, 10).frame(minHeight: 38).focused($focus).onSubmit(submit).modifier(Boxed(focused: focus)).accessibilityLabel(label) }
}
// A drop-down of the system, in the theme's colours.
struct Drop: View {
    @Environment(Store.self) var store
    let label: String; let options: [(id: String, label: String)]; let value: String; let pick: (String) -> Void
    var body: some View {
        Menu { ForEach(options, id: \.id) { o in Button { pick(o.id) } label: { if o.id == value { Label(o.label, systemImage: "checkmark") } else { Text(o.label) } } } } label: {
            HStack { Text(options.first { $0.id == value }?.label ?? "").font(store.theme.body(min(store.theme.rem, 22))).lineLimit(1); Spacer(minLength: 8); Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold)) }
                .foregroundStyle(Color(store.theme.ink)).padding(.horizontal, 12).frame(minHeight: 38).contentShape(Rectangle())
        }.menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).modifier(Boxed(focused: false)).accessibilityLabel(label).accessibilityValue(options.first { $0.id == value }?.label ?? "")
    }
}
// One button that opens a small panel: a search box over a grouped list, worked by mouse or keyboard alone.
struct SearchPicker<Foot: View>: View {
    @Environment(Store.self) var store
    let name: String, search: String; let current: PickItem?; let empty: String; let items: () -> [PickItem]; let pick: (PickItem) -> Void
    @ViewBuilder var foot: (_ close: @escaping () -> Void) -> Foot
    @State private var open = false
    var body: some View {
        Button { open = true } label: {
            HStack { VStack(alignment: .leading, spacing: 1) { Text(current?.label ?? empty).font(store.theme.body()); if let q = current?.quiet, !q.isEmpty { Hint(q) } }.multilineTextAlignment(.leading); Spacer(minLength: 8); Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold)) }
                .foregroundStyle(Color(current == nil ? store.theme.muted : store.theme.ink)).padding(.horizontal, 14).padding(.vertical, 6).frame(minHeight: 50).contentShape(Rectangle())
        }.buttonStyle(.plain).modifier(Boxed(focused: open)).accessibilityLabel("\(name): \(current.map { "\($0.label), \($0.quiet)" } ?? empty)")
            .popover(isPresented: $open, arrowEdge: .bottom) { PickList(search: search, items: items(), current: current?.id, pick: { open = false; pick($0) }, foot: { foot { open = false } }).environment(store) }
    }
}
extension SearchPicker where Foot == EmptyView {
    init(name: String, search: String, current: PickItem?, empty: String, items: @escaping () -> [PickItem], pick: @escaping (PickItem) -> Void) { self.init(name: name, search: search, current: current, empty: empty, items: items, pick: pick, foot: { _ in EmptyView() }) }
}
struct PickList<Foot: View>: View {
    @Environment(Store.self) var store
    let search: String; let items: [PickItem]; let current: String?; let pick: (PickItem) -> Void
    @ViewBuilder let foot: () -> Foot
    @State private var words = ""
    @State private var at = 0
    @FocusState private var focus: Bool
    private var shown: [PickItem] { let w = words.lowercased().split(separator: " "); return w.isEmpty ? items : items.filter { x in w.allSatisfy { "\(x.label) \(x.quiet) \(x.group)".lowercased().contains($0) } } }
    var body: some View {
        let shown = shown, theme = store.theme!
        VStack(alignment: .leading, spacing: 8) {
            TextField("", text: $words).faded(search, words.isEmpty).textFieldStyle(.plain).font(reading(16)).padding(.horizontal, 10).frame(minHeight: 36).focused($focus).modifier(Boxed(focused: focus))
                .onSubmit { if shown.indices.contains(at) { pick(shown[at]) } }
                .onKeyPress(.downArrow) { at = min(at + 1, shown.count - 1); return .handled }.onKeyPress(.upArrow) { at = max(at - 1, 0); return .handled }
            ScrollViewReader { reader in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(shown.enumerated()), id: \.offset) { i, x in
                            if !x.group.isEmpty && (i == 0 || shown[i - 1].group != x.group) { Text(x.group).font(theme.head(12)).foregroundStyle(Color(theme.muted)).padding(EdgeInsets(top: 12, leading: 8, bottom: 4, trailing: 8)) }
                            Button { pick(x) } label: { HStack(alignment: .firstTextBaseline) { Text(x.label).font(theme.body()); Spacer(minLength: 10); Hint(x.quiet).multilineTextAlignment(.trailing).lineLimit(2) }.padding(.horizontal, 10).padding(.vertical, 6).frame(minHeight: 36).background(Color(i == at ? theme.panel2 : theme.panel)).overlay(alignment: .leading) { if x.id == current { Color(theme.accent).frame(width: 4) } }.contentShape(Rectangle()) }
                                .buttonStyle(.plain).onHover { if $0 { at = i } }.id(i).accessibilityAddTraits(x.id == current ? .isSelected : [])
                        }
                        if shown.isEmpty { Hint("Nothing matches.").padding(10) }
                    }
                }.onChange(of: at) { _, now in reader.scrollTo(now) }
            }
            foot()
        }.padding(12).frame(width: 460, height: min(460, 120 + CGFloat(max(items.count, 2)) * 46)).background(Color(theme.panel)).foregroundStyle(Color(theme.ink))
            .onAppear { focus = true; at = shown.firstIndex { $0.id == current } ?? 0 }.onChange(of: words) { _, _ in at = 0 }
    }
}

// ---- pictures
// A prop, a provider's mark, a tool's badge or a flag. `scale`: points to an art unit.
struct PropView: View {
    @Environment(Store.self) var store
    let name: String; var scale: CGFloat = 2
    var body: some View { if let img = store.theme.prop(name), let s = store.theme.propSize(name) { Image(decorative: img, scale: 1).resizable().interpolation(store.theme.fine > 1 ? .high : .none).frame(width: s.width * scale, height: s.height * scale) } }
}
struct MarkView: View { @Environment(Store.self) var store; let provider: String; var harness = ""; var scale: CGFloat = 2; var body: some View { PropView(name: store.theme.markName(provider, harness), scale: scale).accessibilityHidden(true) } }
struct BadgeView: View { @Environment(Store.self) var store; let harness: String; var scale: CGFloat = 2; var body: some View { PropView(name: store.theme.badgeName(harness), scale: scale).accessibilityHidden(true) } }
// One worker, moving. `height`: about how tall it should be; it is shown in whole steps of the art size.
struct SpriteView: View {
    @Environment(Store.self) var store
    let who: Who; var height: CGFloat = 88
    var body: some View {
        let scale = max(1, (height / store.theme.pose(who.kind).h).rounded()), s = store.theme.sprite(who, scale: scale, backing: NSScreen.main?.backingScaleFactor ?? 2)
        SpriteLayerView(sprite: s, sharp: store.theme.fine == 1).frame(width: s.size.width, height: s.size.height).accessibilityHidden(true)
    }
}
private struct SpriteLayerView: NSViewRepresentable {
    let sprite: Sprite, sharp: Bool
    func makeNSView(context: Context) -> SpriteNSView { SpriteNSView() }
    func updateNSView(_ v: SpriteNSView, context: Context) { v.layerHost.show(sprite, sharp: sharp) }
}
private final class SpriteNSView: NSView {
    let layerHost = SpriteLayer()
    override init(frame: NSRect) { super.init(frame: frame); wantsLayer = true; layer?.masksToBounds = true; layer?.addSublayer(layerHost) }
    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override func layout() { super.layout(); CATransaction.begin(); CATransaction.setDisableActions(true); layerHost.frame = bounds; CATransaction.commit() }
}
// Plays the frames of a sprite. The scene uses it too, one for each worker.
final class SpriteLayer: CALayer {
    private let picture = CALayer()
    private var shown = ""
    override init() { super.init(); addSublayer(picture) } // under a flipped view layers already count from the top
    override init(layer: Any) { super.init(layer: layer) }
    required init?(coder: NSCoder) { nil }
    func show(_ s: Sprite, sharp: Bool) {
        CATransaction.begin(); CATransaction.setDisableActions(true); defer { CATransaction.commit() }
        picture.frame = s.rect
        transform = s.flip ? CATransform3DMakeScale(-1, 1, 1) : CATransform3DIdentity
        guard s.key != shown || picture.animation(forKey: "act") == nil else { return }
        shown = s.key
        picture.magnificationFilter = sharp ? .nearest : .linear
        picture.minificationFilter = sharp ? .nearest : .trilinear
        picture.contentsGravity = .resize
        picture.contents = s.frames.first
        picture.removeAnimation(forKey: "act")
        // Frame 0 already shows what matters, so with less motion it simply stays.
        guard s.frames.count > 1, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
        let act = CAKeyframeAnimation(keyPath: "contents")
        act.values = s.frames; act.calculationMode = .discrete; act.duration = Double(s.frames.count) / s.fps; act.repeatCount = .infinity; act.isRemovedOnCompletion = false
        act.timeOffset = picture.convertTime(CACurrentMediaTime(), from: nil).truncatingRemainder(dividingBy: act.duration) // everyone in step, also when a picture is swapped or the scene stood still for a while
        picture.add(act, forKey: "act")
    }
}
