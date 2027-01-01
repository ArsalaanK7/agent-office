// Reads the text of agents: a little Markdown, diffs, and the pages of a chat. No views, so mac/test/prose.sh checks it by itself.
import Foundation

private struct Find {
    let re: NSRegularExpression
    init(_ pattern: String) { re = try! NSRegularExpression(pattern: pattern) }
    func callAsFunction(_ s: String) -> [String?]? { re.firstMatch(in: s, range: NSRange(location: 0, length: s.utf16.count)).map { groups($0, s as NSString) } }
}
private func groups(_ m: NSTextCheckingResult, _ s: NSString) -> [String?] { (0..<m.numberOfRanges).map { m.range(at: $0).location == NSNotFound ? nil : s.substring(with: m.range(at: $0)) } }
// By bytes: to Swift "\r\n" is one letter.
private func split(_ s: String) -> [Substring] { s.utf8.split(separator: 10, omittingEmptySubsequences: false).map { Substring($0) } }

struct Item: Equatable { var deep: Int, mark: String, text: String }
enum Block: Equatable { case text(String), head(String), quote(String), code(String), line, list([Item]), table(head: [String], sides: [String], rows: [[String]]) }

private let fence = Find(#"^\s*(```+|~~~+)\s*([\w+#.-]*)"#), heading = Find(#"^#{1,6}\s+(.*)"#), listed = Find(#"^(\s*)([-*+]|\d+[.)])\s+(.*)"#), goesOn = Find(#"^\s*([-*+]|\d+[.)])\s|^\s{2,}\S"#)
private let rule = Find(#"^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$"#), across = Find(#"^\s{0,3}([-*_])(\s*\1){2,}\s*$"#), quoted = Find(#"^>\s?(.*)"#)
private func cells(_ line: String) -> [String] {
    line.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: #"^\||(?<!\\)\|$"#, with: "", options: .regularExpression).replacingOccurrences(of: #"(?<!\\)\|"#, with: "\n", options: .regularExpression)
        .components(separatedBy: "\n").map { $0.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "\\|", with: "|") }
}
// Anything it does not know stays plain text.
func blocks(_ text: String) -> [Block] {
    enum Open { case text, quote, list, none }
    let lines = split(text.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")).map(String.init)
    var out: [Block] = [], open = Open.none, i = 0 // open: the last block, while a line can still be added to it
    while i < lines.count {
        defer { i += 1 }
        let line = lines[i], next = i + 1 < lines.count ? lines[i + 1] : ""
        if let f = fence(line) {
            var code: [String] = []
            i += 1
            while i < lines.count, !lines[i].trimmingCharacters(in: .whitespaces).hasPrefix(f[1]!) { code.append(lines[i]); i += 1 }
            out.append(.code(code.joined(separator: "\n"))); open = .none
        } else if line.allSatisfy(\.isWhitespace) {
            if open != .list || goesOn(next) == nil { open = .none } // a list goes on after a blank line
        } else if line.contains("|"), rule(next) != nil { // a table: its head, a line of dashes, its rows
            var rows: [[String]] = []
            i += 1
            while i + 1 < lines.count, lines[i + 1].contains("|") { rows.append(cells(lines[i + 1])); i += 1 }
            out.append(.table(head: cells(line), sides: cells(next).map { $0.hasSuffix(":") ? $0.hasPrefix(":") ? "center" : "right" : "" }, rows: rows)); open = .none
        } else if across(line) != nil { out.append(.line); open = .none
        } else if let h = heading(line) { out.append(.head(h[1]!)); open = .none
        } else if let m = listed(line) {
            let item = Item(deep: m[1]!.count, mark: m[2]!, text: m[3]!), numbered = item.mark.first!.isNumber
            if open == .list, case .list(var items)? = out.last, items[0].mark.first!.isNumber == numbered || item.deep > items[0].deep { items.append(item); out[out.count - 1] = .list(items) } else { out.append(.list([item])) }
            open = .list
        } else if open == .list, line.first!.isWhitespace, case .list(var items)? = out.last {
            items[items.count - 1].text += "\n" + line.trimmingCharacters(in: .whitespaces)
            out[out.count - 1] = .list(items)
        } else if let q = quoted(line) {
            if open == .quote, case .quote(let t)? = out.last { out[out.count - 1] = .quote(t + "\n" + q[1]!) } else { out.append(.quote(q[1]!)) }
            open = .quote
        } else {
            if open == .text, case .text(let t)? = out.last { out[out.count - 1] = .text(t + "\n" + line) } else { out.append(.text(line)) }
            open = .text
        }
    }
    return out
}
// What stands in front of each item: a dot, or its number. A list starts at the number it was given and counts on by itself.
func marks(_ items: [Item]) -> [String] {
    var levels: [(deep: Int, n: Int?)] = []
    return items.map { i in
        let given = Int(i.mark.dropLast())
        while let l = levels.last, l.deep > i.deep { levels.removeLast() }
        if let l = levels.last, l.deep == i.deep, (l.n == nil) == (given == nil) { levels[levels.count - 1].n = l.n.map { $0 + 1 } } else { if levels.last?.deep == i.deep { levels.removeLast() }; levels.append((i.deep, given)) }
        return levels.last!.n.map { "\($0)." } ?? "•"
    }
}

// A web address: with http(s), or plainly one without it.
private let rest = #"[^\s<>()"'`]*[^\s<>()"'`.,;:!?]"#
private let address = #"https?:\/\/"# + rest + #"|(?<![\w.@/:-])(?:(?:localhost|127\.0\.0\.1|\[::1\]):\d{1,5}(?!\w)|www\.[\w-]+(?:\.[\w-]+)+(?::\d+)?)(?:[/?#](?:"# + rest + #")?)?"#
private let whole = Find("^(?:" + address + ")$"), anywhere = try! NSRegularExpression(pattern: address)
private func href(_ a: String) -> String { a.hasPrefix("http:") || a.hasPrefix("https:") ? a : (a.hasPrefix("www.") ? "https://" : "http://") + a }
// Only the web addresses of a text that is shown as it is.
func webLinks(_ s: String) -> [(NSRange, URL)] {
    let n = s as NSString
    return anywhere.matches(in: s, range: NSRange(location: 0, length: n.length)).compactMap { m in URL(string: href(n.substring(with: m.range))).map { (m.range, $0) } }
}

// `code`, **bold**, *slanted*, ~~struck out~~, links, files and pictures inside a line. A link only ever leads to a web page.
struct Part: Equatable { enum Kind { case text, code, bold, slanted, gone, link, file, picture }; var kind: Kind, text: String, href = "", line = 0 } // href: of a file, its path; of a picture, its path or web address
private let atLine = try! NSRegularExpression(pattern: #"(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?\d+)?)$"#)
private let notPath = Find(#"^(?i)(#|//|[a-z][a-z0-9+.-]*:)"#), pathLike = Find(#"(?i)/|\.\w*[a-z]\w*$"#), ending = Find(#"(?i)\.\w*[a-z]\w*$"#)
// "src/a.ts:12", "a.ts#L12-L20", "file:///a.ts". Nil where it is no path.
private func file(_ target: String) -> Part? {
    let n = target as NSString, at = atLine.firstMatch(in: target, range: NSRange(location: 0, length: n.length))
    var path = at.map { n.substring(to: $0.range.location) } ?? target
    if path.hasPrefix("file://") { path.removeFirst(7) }
    guard notPath(path) == nil, pathLike(path) != nil else { return nil }
    return Part(kind: .file, text: target, href: path, line: at.flatMap { m in Int(n.substring(with: m.range(at: m.range(at: 1).location == NSNotFound ? 2 : 1))) } ?? 0)
}
private func code(_ text: String) -> Part {
    if whole(text) != nil { return Part(kind: .link, text: text, href: href(text)) }
    if !text.contains(where: \.isWhitespace), let f = file(text), f.href.contains("/"), ending(f.href) != nil { return f }
    return Part(kind: .code, text: text)
}
private func marked(_ all: String, _ label: String, _ target: String) -> Part {
    if whole(target) != nil { return Part(kind: .link, text: label, href: href(target)) }
    guard var f = file(target) else { return Part(kind: .text, text: all) }
    f.href = f.href.removingPercentEncoding ?? f.href
    f.text = label.count > 2 && label.hasPrefix("`") && label.hasSuffix("`") ? String(label.dropFirst().dropLast()) : label
    return f
}
// ![name](path) as server/pictures.js reads it. One that cannot be opened leaves only its name.
private let title = Find(#"\s+"[^"]*"$"#), drawn = Find(#"(?i)\.(png|jpe?g|gif|webp|svg|heic)$"#)
private func picture(_ label: String, _ target: String) -> Part {
    let name = label.isEmpty ? "Image" : label
    var path = target.trimmingCharacters(in: .whitespaces)
    if let t = title(path)?[0] { path.removeLast(t.count) }
    if path.hasPrefix("<"), path.hasSuffix(">") { path = String(path.dropFirst().dropLast()) }
    if whole(path) != nil { return Part(kind: .picture, text: name, href: href(path)) }
    if path.hasPrefix("file://") { path.removeFirst(7) }
    path = path.removingPercentEncoding ?? path
    guard notPath(path) == nil, drawn(path) != nil else { return Part(kind: .slanted, text: name) }
    return Part(kind: .picture, text: name, href: (path as NSString).expandingTildeInPath)
}
private let inside = Find(#"`([^`\n]+)`|\*\*((?:[^*\n]|\*(?!\*))+)\*\*|\[([^\]\n]+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)|("# + address + #")|(?<![\w*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])|(?<!\w)_([^\s_](?:[^_\n]*[^\s_])?)_(?!\w)|~~([^~\n]+)~~|!\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))+)\)"#)
func inline(_ text: String) -> [Part] {
    let s = text as NSString
    var out: [Part] = [], from = 0
    for m in inside.re.matches(in: text, range: NSRange(location: 0, length: s.length)) {
        if m.range.location > from { out.append(Part(kind: .text, text: s.substring(with: NSRange(location: from, length: m.range.location - from)))) }
        let g = groups(m, s)
        if let c = g[1] { out.append(code(c)) }
        else if let b = g[2] { out.append(Part(kind: .bold, text: b)) }
        else if let label = g[3] { out.append(marked(g[0]!, label, g[4]!)) }
        else if let a = g[5] { out.append(Part(kind: .link, text: a, href: href(a))) }
        else if let t = g[6] ?? g[7] { out.append(Part(kind: .slanted, text: t)) }
        else if let t = g[8] { out.append(Part(kind: .gone, text: t)) }
        else { out.append(picture(g[9]!, g[10]!)) }
        from = m.range.upperBound
    }
    if from < s.length { out.append(Part(kind: .text, text: s.substring(from: from))) }
    return out
}

// A git diff, by file. The lines are parts of the one long text, so they cost almost nothing by themselves.
struct DiffLine: Equatable { enum Kind { case add, del, same, gap }; var kind: Kind, old = 0, now = 0, text: Substring }
private let hunk = Find(#"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)"#)
func diffs(_ text: String) -> [String: [DiffLine]] {
    var files: [String: [DiffLine]] = [:], lines: [DiffLine]?, to = "", path = "", a = 0, b = 0, inside = 0, kept = 0
    func name(_ s: Substring) -> String {
        let t = s.hasSuffix("\t") ? s.dropLast() : s, plain = t.hasPrefix("\"") ? unquote(t) : String(t)
        return plain.hasPrefix("a/") || plain.hasPrefix("b/") ? String(plain.dropFirst(2)) : plain
    }
    func close() { if let l = lines { files[to] = l }; lines = nil }
    var all = split(text)
    if all.last == "" { all.removeLast() }
    for line in all {
        if inside > 0 || kept > 0 { // the header says how many lines follow, so a line such as "--- x" is never taken for a new file
            let c = line.utf8.first, rest = Substring(line.utf8.dropFirst())
            if c == UInt8(ascii: "+") { lines?.append(DiffLine(kind: .add, now: b, text: rest)); b += 1; kept -= 1 }
            else if c == UInt8(ascii: "-") { lines?.append(DiffLine(kind: .del, old: a, text: rest)); a += 1; inside -= 1 }
            else if c != UInt8(ascii: "\\") { lines?.append(DiffLine(kind: .same, old: a, now: b, text: rest)); a += 1; b += 1; inside -= 1; kept -= 1 }
        } else if line.hasPrefix("diff --git ") { close()
        } else if line.hasPrefix("--- ") { path = name(line.dropFirst(4))
        } else if line.hasPrefix("+++ ") { close(); let n = name(line.dropFirst(4)); to = n == "/dev/null" ? path : n; lines = []
        } else if lines != nil, line.hasPrefix("@@ "), let h = hunk(String(line)) {
            (a, b, inside, kept) = (Int(h[1]!) ?? 0, Int(h[3]!) ?? 0, h[2].flatMap { Int($0) } ?? 1, h[4].flatMap { Int($0) } ?? 1)
            lines!.append(DiffLine(kind: .gap, text: Substring(h[5]!.trimmingCharacters(in: .whitespaces))))
        }
    }
    close()
    return files
}
// git writes unusual names as "caf\303\251.txt"
private func unquote(_ s: Substring) -> String {
    let u = Array(s.utf8.dropFirst().dropLast())
    var bytes: [UInt8] = [], i = 0
    while i < u.count {
        defer { i += 1 }
        guard u[i] == UInt8(ascii: "\\"), i + 1 < u.count else { bytes.append(u[i]); continue }
        i += 1
        if (48...55).contains(u[i]), i + 2 < u.count { bytes.append(UInt8(truncatingIfNeeded: Int(String(decoding: u[i...(i + 2)], as: UTF8.self), radix: 8) ?? 63)); i += 2 } else { bytes.append([UInt8(ascii: "n"): 10, UInt8(ascii: "t"): 9][u[i]] ?? u[i]) }
    }
    return String(decoding: bytes, as: UTF8.self)
}

// ---- a chat
struct Picture: Decodable, Equatable { var name: String, path: String } // a file on this Mac
struct Said: Decodable, Equatable { let id: String; var who: String; var at: Double?; var text: String; var detail: String?; var pictures: [Picture]? }
struct LogPage: Decodable { var items: [Said]; var before: String? }
struct Turn: Equatable, Identifiable { let id: String; var who: String; var at: Double?; var items: [Said] }
// Puts a freshly read last page behind what was read before, without a gap or anything twice.
func join(_ old: LogPage?, _ page: LogPage) -> LogPage {
    guard let old, let first = page.items.first, let at = old.items.firstIndex(where: { $0.id == first.id }) else { return page }
    return LogPage(items: old.items[..<at] + page.items, before: old.before)
}
// Tool steps that follow each other become one line that opens.
func turns(_ items: [Said]) -> [Turn] {
    var out: [Turn] = []
    for i in items { if i.who == "tool", out.last?.who == "tool" { out[out.count - 1].items.append(i) } else { out.append(Turn(id: i.id, who: i.who, at: i.at, items: [i])) } }
    return out
}
// One review per round, and a fix between two rounds.
func mostTurns(_ rounds: Int) -> Int { 2 * rounds - 1 }
