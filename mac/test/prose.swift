// How the text of agents is read.
import Foundation

@main enum Check {
    static var bad = 0
    static func same<T: Equatable>(_ got: T, _ want: T, _ what: String) { if got != want { bad += 1; print("WRONG: \(what)\n  got  \(got)\n  want \(want)") } }
    static func kinds(_ t: String) -> [String] { blocks(t).map { switch $0 { case .text: "text"; case .head: "head"; case .quote: "quote"; case .code: "code"; case .line: "line"; case .list: "list"; case .table: "table" } } }
    static func parts(_ t: String) -> [[String]] { inline(t).map { ["\($0.kind)", $0.text] } }
    static func styled(_ t: String) -> [[String]] { parts(t).filter { $0[0] != "text" } }
    static func items(_ a: Int, _ b: Int) -> [Said] { (a..<b).map { Said(id: String($0), who: "you", text: "") } }

    static func main() {
        same(kinds("Hello\nthere\n\n## Plan\n1. one\n   more\n2. two\n\n- a\n  - b\n\n```js\nconst a = \"<b>\";\n\n# no heading\n```\nend"), ["text", "head", "list", "list", "code", "text"], "kinds")
        same(blocks("1. one\n   more\n2. two"), [.list([Item(deep: 0, mark: "1.", text: "one\nmore"), Item(deep: 0, mark: "2.", text: "two")])], "an item goes on in the next line")
        same(blocks("```\nnever closed"), [.code("never closed")], "code that is never closed")
        same(kinds("| a | b |\n|---|---|\n| 1 | 2 |"), ["table"], "a table")
        same(kinds("<script>alert(1)</script>"), ["text"], "HTML is text")
        same(blocks(""), [], "nothing")
        same(blocks("one\r\ntwo\r\n\r\n> a\r\n> b"), [.text("one\ntwo"), .quote("a\nb")], "line ends of Windows")

        func numbers(_ t: String) -> [String] { if case .list(let i)? = blocks(t).first { marks(i) } else { [] } }
        same(numbers("3) three"), ["3."], "a list starts where it says")
        same(numbers("1. a\n1. b\n   - x\n   - y\n1. c\n   1. d\n   2. e\n1. f"), ["1.", "2.", "•", "•", "3.", "1.", "2.", "4."], "numbers of nested lists")

        same(parts("see `a*b` and **this**, [docs](https://x.dev/a) or https://y.dev/b."), [["text", "see "], ["code", "a*b"], ["text", " and "], ["bold", "this"], ["text", ", "], ["link", "docs"], ["text", " or "], ["link", "https://y.dev/b"], ["text", "."]], "parts of a line")
        same(styled("[x](javascript:alert(1)) [y](data:text/html,a/b.c) [z](mailto:a@b.co) [w](#top)"), [], "links only lead to web pages")
        same(inline("on localhost:3000/x, www.example.com. redis://localhost:6379").filter { $0.kind == .link }.map(\.href), ["http://localhost:3000/x", "https://www.example.com"], "addresses without a scheme")
        func files(_ t: String) -> [String] { inline(t).filter { $0.kind == .file }.map { "\($0.text)|\($0.href)|\($0.line)" } }
        same(files("[foo.ts:12](src/foo.ts#L12) [`foo.ts`](src/foo.ts:12:3) [y](file:///abs/my%20file.ts#L2-L9) [z](app/(group)/page.tsx) [r](README.md) `src/a.ts:7`"), ["foo.ts:12|src/foo.ts|12", "foo.ts|src/foo.ts|12", "y|/abs/my file.ts|2", "z|app/(group)/page.tsx|0", "r|README.md|0", "src/a.ts:7|src/a.ts|7"], "files")
        same(files("`a/b` `npm run x/y.js` `@types/node` `foo.ts` `v1.2/3.5` `s3://b/c.txt`"), [], "code stays code")
        same(styled("*so* and _so_, ~~not~~, **very *much* so**"), [["slanted", "so"], ["slanted", "so"], ["gone", "not"], ["bold", "very *much* so"]], "slanted and struck out")
        same(parts("![New header](/tmp/a b.png) ![](x.png) ![web](https://x.dev/a.png) ![no](/etc/passwd)"), [["picture", "New header"], ["text", " "], ["picture", "Image"], ["text", " "], ["picture", "web"], ["text", " "], ["slanted", "no"]], "a picture leaves its name in the text")
        same(inline("![a](shots/a.PNG) ![c](file:///tmp/my%20c.webp) ![d](</tmp/d (1).svg>) ![e](/tmp/e e.png \"Title\") ![f](https://x.dev/a.png) ![g](data:image/png,a.png)").filter { $0.kind == .picture }.map(\.href), ["shots/a.PNG", "/tmp/my c.webp", "/tmp/d (1).svg", "/tmp/e e.png", "https://x.dev/a.png"], "where a picture is")
        for t in ["my_file_name.js", "2 * 3 * 4", "a*b*c", "* "] { same(styled(t), [], t) }

        same(blocks("All of it:\n| Model | Chats |\n|:---|---:|\n| `Haiku` | 5 |\n| a \\| b |\nDone"), [.text("All of it:"), .table(head: ["Model", "Chats"], sides: ["", "right"], rows: [["`Haiku`", "5"], ["a | b"]]), .text("Done")], "sides, short rows and escaped bars")
        same(kinds("a | b\nplain"), ["text"], "a bar alone makes no table")
        same(kinds("one\n\n---\n\ntwo"), ["text", "line", "text"], "a rule")

        let d = diffs(["diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts", "@@ -1,3 +1,3 @@ top", " one", "--- two", "+++ three", " four", "\\ No newline at end of file",
            "diff --git a/new b/new", "new file mode 100644", "--- /dev/null", "+++ b/new", "@@ -0,0 +1 @@", "+x", "diff --git a/old b/old", "--- a/old", "+++ /dev/null", "@@ -1 +0,0 @@", "-y",
            "diff --git \"a/caf\\303\\251\" \"b/caf\\303\\251\"", "--- \"a/caf\\303\\251\"", "+++ \"b/caf\\303\\251\"", "@@ -1 +1 @@", "-a", "+b", "diff --git a/p.png b/p.png", "Binary files a/p.png and b/p.png differ", ""].joined(separator: "\n"))
        same(d.keys.sorted(), ["a.ts", "café", "new", "old"], "files of a diff")
        same(d["a.ts"], [DiffLine(kind: .gap, text: "top"), DiffLine(kind: .same, old: 1, now: 1, text: "one"), DiffLine(kind: .del, old: 2, text: "-- two"), DiffLine(kind: .add, now: 2, text: "++ three"), DiffLine(kind: .same, old: 3, now: 3, text: "four")], "lines of a diff")

        same(join(nil, LogPage(items: items(5, 8), before: "5")).before, "5", "a first page")
        let next = join(LogPage(items: items(0, 8), before: nil), LogPage(items: items(5, 10), before: "5"))
        same(next.items, items(0, 10), "pages join"); same(next.before, nil, "and keep their start")
        same(join(LogPage(items: items(0, 3), before: nil), LogPage(items: items(60, 70), before: "60")).before, "60", "too much happened: start from the new page")
        same(turns(["you", "tool", "tool", "agent", "tool"].enumerated().map { Said(id: String($0), who: $1, text: "") }).map(\.items.count), [1, 2, 1, 1], "tool steps fold together")
        same([1, 2, 3, 5].map(mostTurns), [1, 3, 5, 9], "what a review can cost")
        print(bad == 0 ? "All good." : "\(bad) wrong.")
        exit(bad == 0 ? 0 : 1)
    }
}
