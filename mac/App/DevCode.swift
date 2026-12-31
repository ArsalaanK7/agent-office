// The text view of the editor: line numbers, nothing changed behind the user's back, and colour by fixed rules on what shows.
import AppKit
import SwiftUI

// ---- colouring
// One pattern with four groups: comment, string, number, word.
struct Syntax {
    let re: NSRegularExpression
    static func of(_ path: String) -> Syntax? {
        let name = lastPart(path).lowercased(), ext = name.hasPrefix("dockerfile") || name == "makefile" || name.hasSuffix(".mk") ? "sh" : (name as NSString).pathExtension
        if let s = kept[ext] { return s }
        let slashes = #"//[^\n]*|/\*[\s\S]*?(?:\*/|\z)"#, hash = #"(?<![^\s;(\[{,])#[^\n]*"#, markup = #"<!--[\s\S]*?(?:-->|\z)"#
        let double = #""(?:[^"\\\n]|\\.)*""#, single = #"'(?:[^'\\\n]|\\.)*'"#, both = double + "|" + single, triple = #""{3}[\s\S]*?(?:"{3}|\z)"#, back = #"`(?:[^`\\]|\\[\s\S])*(?:`|\z)"#
        let number = #"\b(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b"#
        func words(_ w: String) -> String { #"(?<![\w$.])(?:"# + w.replacingOccurrences(of: " ", with: "|") + #")(?![\w$])"# }
        let c = "if else for while do switch case default break continue return class struct enum new this true false null void static const public private protected try catch throw finally "
        let made: (String, String, String, String)? = switch ext {
        case "js", "jsx", "ts", "tsx", "mjs", "cjs": (slashes, both + "|" + back, number, words(c + "let var function async await import export from extends super typeof instanceof of in yield delete undefined interface type implements readonly"))
        case "swift": (slashes, triple + "|" + double, number, words("if else for while switch case default break continue return class struct enum protocol extension func let var guard defer in is as try catch throw throws async await actor import init deinit self Self nil true false static private fileprivate public internal final override mutating some any where repeat"))
        case "go": (slashes, both + "|" + back, number, words("package import func var const type struct interface map chan go defer return if else for range switch case default break continue select nil true false"))
        case "rs": (slashes, double + #"|'(?:[^'\\\n]|\\[^\n])'"#, number, words("fn let mut pub struct enum impl trait use mod crate self Self match if else for while loop return break continue const static ref move async await dyn where as in true false unsafe type"))
        case "java", "kt", "c", "h", "cpp", "cc", "hpp", "cs": (slashes, triple + "|" + both, number, words(c + "int long char float double boolean bool unsigned signed auto import package namespace using interface extends implements final abstract virtual override template typename sizeof typedef fun val var when object is in"))
        case "php": (slashes + "|" + hash, both, number, words(c + "function echo foreach as namespace use extends implements interface fn array"))
        case "py": (hash, triple + #"|'{3}[\s\S]*?(?:'{3}|\z)|"# + both, number, words("def class if elif else for while try except finally raise return import from as with pass break continue lambda yield global nonlocal assert del in is not and or None True False async await self"))
        case "rb": (hash, both, number, words("def class module if elsif else unless end while until for do return yield begin rescue ensure require self nil true false and or not in then case when"))
        case "sh", "bash", "zsh", "command": (hash, double + #"|'[^']*'"#, number, words("if then else elif fi for while do done case esac function in return local export readonly FROM RUN COPY ADD CMD ENV ARG WORKDIR EXPOSE ENTRYPOINT USER VOLUME LABEL"))
        case "sql": (#"--[^\n]*|/\*[\s\S]*?(?:\*/|\z)"#, #"'(?:[^']|'')*'"#, number, "(?i:" + words("select from where insert into values update set delete create table alter drop index view join left right inner outer on group by order having limit offset union distinct as and or not null is in like between exists primary key foreign references default") + ")")
        case "json": (slashes, double, number, words("true false null"))
        case "yaml", "yml", "toml": (hash, both, number, words("true false null yes no on off") + #"|(?m:^\s*\[[^\]\n]*\])"#)
        case "html", "htm", "xml", "svg", "plist": (markup, both, "(?!)", #"</?[A-Za-z][\w:-]*|/?>"#)
        case "css", "scss": (#"/\*[\s\S]*?(?:\*/|\z)"#, both, #"#[\da-fA-F]{3,8}\b|(?<![\w-])\d+(?:\.\d+)?(?:px|em|rem|%|s|ms|vh|vw|fr|deg)?"#, #"@[\w-]+|(?<=[{;]|^)\s*[\w-]+(?=\s*:[^{]*[;}])"#)
        case "md", "markdown": (markup, #"```[\s\S]*?(?:```|\z)|`[^`\n]+`"#, "(?!)", #"(?m:^#{1,6} [^\n]*)"#)
        default: nil
        }
        guard let m = made, let re = try? NSRegularExpression(pattern: "(\(m.0))|(\(m.1))|(\(m.2))|(\(m.3))") else { return nil }
        let s = Syntax(re: re); kept[ext] = s
        return s
    }
    private static var kept: [String: Syntax] = [:]
}
// A theme's colour, moved toward the text colour until it reads on the background.
func readable(_ c: NSColor, on t: Theme) -> NSColor {
    var out = c
    for step in 1...10 where (max(out.light, t.bg.light) + 0.05) / (min(out.light, t.bg.light) + 0.05) < 4.5 { out = c.blended(withFraction: CGFloat(step) / 10, of: t.ink) ?? t.ink }
    return out
}

// ---- the view
final class CodeText: NSTextView {
    var save: () -> Void = {}
    var indent = "    "
    let own = UndoManager() // each file keeps its own steps back while another one shows
    @objc func saveDocument(_ sender: Any?) { save() }
    private var newline: String { let s = textStorage!.mutableString; let r = s.range(of: "\n"); return r.location != NSNotFound && r.location > 0 && s.character(at: r.location - 1) == 13 ? "\r\n" : "\n" }
    // A text box of SwiftUI does not always let go of the focus by itself, and what is typed would go there.
    override func mouseDown(with e: NSEvent) { if window?.firstResponder !== self { window?.makeFirstResponder(self) }; super.mouseDown(with: e) }
    override func insertTab(_ sender: Any?) { insertText(indent, replacementRange: selectedRange()) }
    override func insertNewline(_ sender: Any?) {
        let s = textStorage!.mutableString, at = selectedRange().location
        var from = s.lineRange(for: NSRange(location: at, length: 0)).location, lead = ""
        while from < at, s.character(at: from) == 32 || s.character(at: from) == 9 { lead += s.character(at: from) == 9 ? "\t" : " "; from += 1 }
        insertText(newline + lead, replacementRange: selectedRange())
    }
}

// A click under a short text, or beside it, puts the cursor at its end.
final class CodeScroll: NSScrollView {
    override func mouseDown(with e: NSEvent) { if let v = documentView as? NSTextView { window?.makeFirstResponder(v); v.setSelectedRange(NSRange(location: v.textStorage!.length, length: 0)) } }
}
// The scroll view of one open file. It lives as long as the file is open, so the cursor, the place and undo stay.
@MainActor final class CodeBox: NSObject, NSTextViewDelegate {
    let scroll = CodeScroll(), view: CodeText
    var changed: () -> Void = {}
    private let syntax: Syntax?
    private var theme: Theme?
    private let ruler: LineRuler
    var text: String {
        get { view.textStorage!.string }
        set {
            view.string = newValue; view.own.removeAllActions()
            view.indent = Self.indentOf(newValue, view.indent)
            dress(); ruler.count(); colour()
        }
    }
    // Where the cursor is, counted from 1.
    var line: Int { (view.textStorage!.mutableString.substring(to: view.selectedRange().location)).utf8.reduce(1) { $1 == 10 ? $0 + 1 : $0 } }
    func go(to line: Int) {
        let s = view.textStorage!.mutableString
        var at = 0
        for _ in 1..<line { let next = NSMaxRange(s.lineRange(for: NSRange(location: at, length: 0))); if next >= s.length { break }; at = next }
        view.setSelectedRange(NSRange(location: at, length: 0))
        view.scrollRangeToVisible(s.lineRange(for: NSRange(location: at, length: 0)))
        view.window?.makeFirstResponder(view)
    }
    var selected: String { (view.textStorage!.string as NSString).substring(with: view.selectedRange()) }
    init(path: String) {
        // TextKit 1: it lays out only what shows, and the line numbers can ask it where each line is.
        view = CodeText(usingTextLayoutManager: false)
        ruler = LineRuler(scrollView: scroll, orientation: .verticalRuler)
        syntax = Syntax.of(path)
        super.init()
        let huge = CGFloat.greatestFiniteMagnitude, name = lastPart(path).lowercased()
        view.indent = name == "makefile" || name.hasSuffix(".go") || name.hasSuffix(".mk") ? "\t" : "    "
        view.isRichText = false; view.allowsUndo = true; view.usesFindBar = true; view.isIncrementalSearchingEnabled = true
        view.isAutomaticQuoteSubstitutionEnabled = false; view.isAutomaticDashSubstitutionEnabled = false; view.isAutomaticTextReplacementEnabled = false; view.isAutomaticSpellingCorrectionEnabled = false
        view.isAutomaticLinkDetectionEnabled = false; view.isAutomaticDataDetectionEnabled = false; view.isAutomaticTextCompletionEnabled = false; view.isContinuousSpellCheckingEnabled = false; view.isGrammarCheckingEnabled = false; view.smartInsertDeleteEnabled = false
        view.layoutManager!.allowsNonContiguousLayout = true
        view.minSize = .zero; view.maxSize = NSSize(width: huge, height: huge); view.isVerticallyResizable = true; view.isHorizontallyResizable = true
        view.textContainer!.widthTracksTextView = false; view.textContainer!.size = NSSize(width: huge, height: huge); view.textContainerInset = NSSize(width: 4, height: 6)
        view.setAccessibilityLabel("Text of \(path)")
        view.delegate = self
        scroll.hasVerticalScroller = true; scroll.hasHorizontalScroller = true; scroll.borderType = .noBorder
        scroll.documentView = view
        ruler.clientView = view; ruler.clipsToBounds = true
        scroll.verticalRulerView = ruler; scroll.hasVerticalRuler = true; scroll.rulersVisible = true
        scroll.contentView.postsBoundsChangedNotifications = true; scroll.contentView.postsFrameChangedNotifications = true
        for n in [NSView.boundsDidChangeNotification, NSView.frameDidChangeNotification] { NotificationCenter.default.addObserver(self, selector: #selector(moved), name: n, object: scroll.contentView) }
    }
    func undoManager(for view: NSTextView) -> UndoManager? { self.view.own }
    func textDidChange(_ n: Notification) { ruler.count(); colour(); changed() }
    @objc private func moved(_ n: Notification) { ruler.needsDisplay = true; colour() }

    private var size: CGFloat = 13
    func wear(_ t: Theme) {
        let size = 13 * Comfort.shared.text
        guard theme !== t || size != self.size else { return }
        (theme, self.size) = (t, size)
        view.backgroundColor = t.bg; view.insertionPointColor = t.ink
        view.selectedTextAttributes = [.backgroundColor: t.accent.withAlphaComponent(0.35)]
        ruler.colours = (t.panel, t.muted)
        dress(); colour()
    }
    private func dress() {
        let font = NSFont.monospacedSystemFont(ofSize: size, weight: .regular), p = NSMutableParagraphStyle()
        p.tabStops = []; p.defaultTabInterval = font.maximumAdvancement.width * 4
        let a: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: theme?.ink ?? .textColor, .paragraphStyle: p]
        view.textStorage!.setAttributes(a, range: NSRange(location: 0, length: view.textStorage!.length))
        view.typingAttributes = a
    }
    // Only what shows is coloured, as temporary attributes, so the text and undo are never touched.
    func colour() {
        guard let syntax, let theme, let lm = view.layoutManager, let box = view.textContainer else { return }
        let length = view.textStorage!.length
        guard length > 0, length <= 1 << 20 else { return }
        let glyphs = lm.glyphRange(forBoundingRect: view.visibleRect, in: box), shown = lm.characterRange(forGlyphRange: glyphs, actualGlyphRange: nil)
        // shortcut: a comment or string that opens more than 10,000 letters above the top is not seen, scan from the start and keep the state when that matters.
        let from = view.textStorage!.mutableString.lineRange(for: NSRange(location: max(0, shown.location - 10_000), length: 0)).location
        lm.removeTemporaryAttribute(.foregroundColor, forCharacterRange: shown)
        let colours = [theme.muted, theme.good, theme.bad, theme.accent].map { readable($0, on: theme) }
        let part = view.textStorage!.mutableString.substring(with: NSRange(location: from, length: NSMaxRange(shown) - from)) // only this much is copied
        syntax.re.enumerateMatches(in: part, range: NSRange(location: 0, length: part.utf16.count)) { m, _, _ in
            guard let m else { return }
            let r = NSIntersectionRange(NSRange(location: from + m.range.location, length: m.range.length), shown)
            if r.length > 0, let group = (1...4).first(where: { m.range(at: $0).location != NSNotFound }) { lm.addTemporaryAttribute(.foregroundColor, value: colours[group - 1], forCharacterRange: r) }
        }
    }
    // The first indented line says how this file indents.
    private static func indentOf(_ text: String, _ usual: String) -> String {
        for line in text.utf8.prefix(20_000).split(separator: 10) {
            if line.first == 9 { return "\t" }
            let n = line.prefix { $0 == 32 }.count
            if n >= 2, n <= 8, n < line.count, line.dropFirst(n).first != UInt8(ascii: "*") { return String(repeating: " ", count: n) }
        }
        return usual
    }
}

private final class LineRuler: NSRulerView {
    var colours: (back: NSColor, ink: NSColor) = (.windowBackgroundColor, .secondaryLabelColor) { didSet { needsDisplay = true } }
    private var starts = [0] // where each line begins
    func count() {
        guard let s = (clientView as? NSTextView)?.textStorage?.mutableString else { return }
        var all = [UInt16](repeating: 0, count: s.length)
        s.getCharacters(&all, range: NSRange(location: 0, length: s.length))
        starts = [0]
        for (i, c) in all.enumerated() where c == 10 { starts.append(i + 1) }
        let wide = max(36, CGFloat(String(starts.count).count) * 8 + 14)
        if ruleThickness != wide { ruleThickness = wide }
        needsDisplay = true
    }
    override var isFlipped: Bool { true }
    override func draw(_ dirty: NSRect) { colours.back.setFill(); dirty.fill(); drawHashMarksAndLabels(in: dirty) }
    override func drawHashMarksAndLabels(in rect: NSRect) {
        guard let v = clientView as? NSTextView, let lm = v.layoutManager, let box = v.textContainer else { return }
        let shown = lm.characterRange(forGlyphRange: lm.glyphRange(forBoundingRect: v.visibleRect, in: box), actualGlyphRange: nil), length = v.textStorage!.length
        let a: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedDigitSystemFont(ofSize: 11, weight: .regular), .foregroundColor: colours.ink]
        var low = 0, high = starts.count - 1
        while low < high { let mid = (low + high + 1) / 2; if starts[mid] <= shown.location { low = mid } else { high = mid - 1 } }
        for n in low..<starts.count {
            let at = starts[n]
            if at > NSMaxRange(shown) { break }
            let line = at < length ? lm.lineFragmentRect(forGlyphAt: lm.glyphIndexForCharacter(at: at), effectiveRange: nil) : lm.extraLineFragmentRect
            let y = convert(NSPoint(x: 0, y: line.minY + v.textContainerOrigin.y), from: v).y
            let text = String(n + 1) as NSString, size = text.size(withAttributes: a)
            text.draw(at: NSPoint(x: ruleThickness - size.width - 6, y: y + (line.height - size.height) / 2), withAttributes: a)
        }
    }
}

struct CodeHost: NSViewRepresentable {
    let box: CodeBox
    let theme: Theme
    func makeNSView(context: Context) -> NSView { NSView() }
    func updateNSView(_ v: NSView, context: Context) {
        box.wear(theme)
        guard box.scroll.superview !== v else { return }
        v.subviews.forEach { $0.removeFromSuperview() }
        box.scroll.frame = v.bounds; box.scroll.autoresizingMask = [.width, .height]
        v.addSubview(box.scroll)
    }
}
