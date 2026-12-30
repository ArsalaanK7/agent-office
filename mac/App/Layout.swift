// Pure geometry for both worlds, in art pixels. mac/test/run.sh holds it against recorded pictures, so keep the order of every
// sum and comparison.
// crew = what Seating.arrange returns
// o = { w, h      visible area; w is never exceeded
//       head      height of a room's sign, tag of a one-line name, tag2 of a name with its folder under it, name of a manager's with what it does under it (office)
//       minRoom   narrowest space that still fits a readable name
//       box       { boss, helper, rest, meet, desk, plus } sizes { w, h }
//       size      { <prop>: [w, h] }
//       seats     the theme's places at a table: [[x from the table's left edge, faces left]]
//       all       true for a maximised room: no front desk or break room around it
//       last      the cuts of the picture on screen, so that small changes stay small
//       most      tower: how high it may get by scrolling
//       ...the theme's office or tower settings }
// Both return { w, h, ok: does it fit in what is allowed (the window, o.most), boxes, workers, tables, signs, props, cuts }.
import Foundation

enum Geometry {
    struct Size: Equatable { var w = 0, h = 0 }
    enum Kind: String { case boss, helper, rest, meet, desk, plus, prop }
    enum BoxKind: String { case room, folder, shared }
    enum SignKind: String { case room, folder, name, seat, table, plus }
    struct Options {
        var w = 0, h = 0, head = 0, tag = 0, tag2 = 0, name = 0, minRoom = 0, most = 0 // most: tower, how high it may get by scrolling
        var size: [String: Size] = [:]
        var seats: [(x: Int, flip: Bool)] = []
        var boss = Size(), helper = Size(), rest = Size(), meet = Size(), desk = Size(), plus = Size()
        var wall = 0, wallProps: [String] = [], breakProps: [String] = [] // office
        var floor = 0, lift = 0                                         // tower
        var all = false            // a maximised room: no front desk or break room around it
        var last: [String: Cuts]?  // the cuts of the picture on screen, so that small changes stay small
        var was: [String: Int]?    // tower: who was on which floor
    }
    // A worker or a piece of furniture on its way to its place. A prop is known by its name.
    struct Block { var id = ""; var kind = Kind.prop; var name = ""; var n = 0; var w: Int; var h: Int; var x = 0; var y = 0 }
    struct Box: Equatable { var id: String; var kind: BoxKind; var room: String?; var provider: String?; var alone = false; var x: Int; var y: Int; var w: Int; var h: Int; var floor = 0; var first = false }
    struct Person: Equatable { var id: String; var kind: Kind; var flip = false; var x: Int; var y: Int; var w: Int; var h: Int }
    struct Thing: Equatable { var name: String, x: Int, y: Int, w: Int, h: Int }
    struct Sign: Equatable {
        var id: String, kind: SignKind, room: String? = nil, provider: String? = nil, name: String? = nil, inner: String? = nil, text = "", more = 0
        var bare = false, button = true, center = false, n = 0, x: Int, y: Int, w: Int, h: Int
    }
    // A tree of cuts: a box with its id, or cut after `at` of its n lines with p before the cut and q after it.
    final class Cut {
        let cost: Double, id: String?, down: Bool, at: Int, n: Int, p: Cut?, q: Cut?
        init(_ cost: Double, id: String? = nil, down: Bool = false, at: Int = 0, n: Int = 0, p: Cut? = nil, q: Cut? = nil) { (self.cost, self.id, self.down, self.at, self.n, self.p, self.q) = (cost, id, down, at, n, p, q) }
        var leaves: [String] { id.map { [$0] } ?? (p?.leaves ?? []) + (q?.leaves ?? []) }
        // Every box of the tree turned into what f says, nil to take it out.
        func change(_ f: (Cut) -> Cut?) -> Cut? {
            if id != nil { return f(self) }
            let a = p?.change(f), b = q?.change(f)
            return a != nil && b != nil ? Cut(cost, down: down, at: at, n: n, p: a, q: b) : a ?? b
        }
    }
    struct Held { var id: String, provider: String? = nil, name: String? = nil }
    struct Cuts { var tree: Cut? = nil, rooms: [Held] = [] }
    final class Picture: @unchecked Sendable {
        var w: Int, h: Int, ground = 0, ok = false, empties = false, need = 0.0, cost: Double?, kept = false // empties: whether emptied rooms were kept in it. ground: where the street lies, in the tower
        var boxes: [Box] = [], workers: [Person] = [], tables: [Thing] = [], signs: [Sign] = [], props: [Thing] = [], lifts: [Thing] = []
        var cuts: [String: Cuts] = [:], floors: [String: Int]?, building = Thing(name: "", x: 0, y: 0, w: 0, h: 0)
        var stays: [String: Int] = [:] // tower: who is on which floor
        // From here on what `fit` adds.
        var s = 0.0, o = Options(), crew = Seats(), gone = Gone()
        init(w: Int, h: Int) { (self.w, self.h) = (w, h) }
    }
    struct Gone { var crews: [String] = [], teams: [String] = [], tables: [String] = [], sofas: [String] = [] }

    static let EDGE = 3, GAP = 3, PAD = 3, AIR = 4, LINES = 14
    static let STEP = (24.0, 14.0), HUGE = 1e7
    static let FLOOR = ["plant", "shelf", "beanbag", "lamp", "cactus"], WALL = ["window", "art", "board", "clock"], ONE: Set = ["sofa", "coffee", "game", "clock", "door", "snackbar", "cooler", "vending", "bench", "fountain", "aquarium", "pingpong"]

    // ---- arithmetic as JavaScript does it
    static func over(_ a: Int, _ b: Int) -> Int { let q = a / b; return a % b != 0 && (a < 0) != (b < 0) ? q - 1 : q } // Math.floor(a / b)
    static func up(_ a: Int, _ b: Int) -> Int { -over(-a, b) }
    static func round(_ x: Double) -> Int { let f = x.rounded(.down); return Int(x - f >= 0.5 ? f + 1 : f) }
    static func sum<T>(_ l: [T], _ f: (T) -> Int) -> Int { l.reduce(0) { $0 + f($1) } }
    static func tallest(_ l: [Block]) -> Int { max(0, l.map(\.h).max() ?? 0) }
    static func width(_ l: [Int], _ gap: Int) -> Int { l.reduce(0, +) + gap * (l.count - 1) }
    static func chunks<T>(_ l: [T], _ per: Int) -> [[T]] { let n = up(l.count, per); return (0..<max(0, n)).map { i in Array(l[round(Double(i * l.count) / Double(n))..<round(Double((i + 1) * l.count) / Double(n))]) } }

    // Rows of things with these widths, as ranges.
    static func pack(_ w: [Int], _ full: Int, _ gap: Int) -> [Range<Int>] {
        var rows: [Range<Int>] = [], from = 0, wide = 0
        for (i, own) in w.enumerated() {
            if i > 0 && wide + gap + own <= full { wide += gap + own } else { if i > 0 { rows.append(from..<i) }; from = i; wide = own }
        }
        if !w.isEmpty { rows.append(from..<w.count) }
        return rows
    }
    // At most n rows, about equally full. Nil when they do not fit in so few.
    static func evenPack(_ w: [Int], _ n: Int, _ full: Int, _ gap: Int) -> [Range<Int>]? {
        guard var low = w.max() else { return n >= 0 ? [] : nil }
        if low > full || pack(w, full, gap).count > n { return nil }
        var high = full
        while low < high { let mid = (low + high) >> 1; if pack(w, mid, gap).count <= n { high = mid } else { low = mid + 1 } }
        return pack(w, high, gap)
    }

    // Lines up workers with as much furniture as fits, up to `most` pieces, evenly spaced over `w`.
    static func furnish(_ blocks: [Block], _ names: [String], _ o: Options, _ look: Int, _ w: Int, _ high: Int, _ most: Int, _ seen: inout Set<String>, _ used: [String: Int] = [:]) -> [Block] {
        var extras: [Block] = [], free = w - sum(blocks) { $0.w + AIR } - AIR, i = 0
        let order = names.indices.map { names[(look + $0) % names.count] }.ranked { used[$0] ?? 0 } // the pieces the office has fewest of come first
        while i < names.count * 3 && extras.count < most {
            defer { i += 1 }
            // One of each. More of the same only where the floor would otherwise be bare.
            if i >= names.count && Double(free) / Double(blocks.count + extras.count + 1) < Double(o.boss.w) * 0.6 { break }
            let name = order[i % names.count]
            guard let s = o.size[name], s.h <= high, s.w + AIR <= free, name != extras.last?.name, !seen.contains(name) else { continue }
            if ONE.contains(name) { seen.insert(name) }
            extras.append(Block(name: name, w: s.w, h: s.h))
            free -= s.w + AIR
        }
        func side(_ n: Int) -> [Block] { extras.enumerated().filter { ($0.offset + (look >> 3)) % 2 == n }.map(\.element) }
        var row = side(0) + blocks + side(1), gap = w - sum(row) { $0.w }, x = 0
        for i in row.indices { let g = over(gap, row.count + 1 - i); gap -= g; x += g; row[i].x = x; x += row[i].w }
        return row
    }
    // Prop sizes from a theme. Windows come in one version per time of day, all the same size.
    static func sizesOf(_ props: [String: [CGFloat]]) -> [String: Size] {
        var size = props.mapValues { Size(w: Int($0[2]), h: Int($0[3])) }
        if size["window"] == nil { size["window"] = size["window.morning"] }
        return size
    }
    // What a window of px by py gives at each scale.
    static func setup(_ t: ThemeFile, tower: Bool, _ px: Double, _ py: Double) -> (Double) -> Options {
        func dims(_ p: Pose) -> Size { Size(w: Int(p.w), h: Int(p.h)) }
        let size = sizesOf(t.props), boss = dims(t.workers.boss)
        var o = Options()
        (o.size, o.seats) = (size, t.meeting.seats.map { (Int($0[0]), $0.count > 1 && $0[1] != 0) })
        (o.boss, o.helper, o.rest, o.meet, o.desk) = (boss, dims(t.workers.helper), dims(t.workers.rest), dims(t.workers.meet), Size(w: max(size["front"]?.w ?? 0, boss.w + 4), h: boss.h + 3))
        if tower { (o.floor, o.lift, o.breakProps) = (Int(t.tower.floor), Int(t.tower.lift), t.tower.breakProps) } else { (o.wall, o.wallProps, o.breakProps) = (Int(t.office.wall), t.office.wallProps, t.office.breakProps) }
        return { s in
            func up(_ px: Double) -> Int { Int((px / s).rounded(.up)) }
            var o = o
            (o.w, o.h) = (Int((px / s).rounded(.down)), Int((py / s).rounded(.down)))
            (o.head, o.tag, o.tag2, o.name, o.minRoom, o.plus) = (up(38), up(30), up(52), up(47), up(188), Size(w: up(48), h: up(38)))
            return o
        }
    }
    static let DEV = ["rack", "board", "shelf", "plant"], LOBBY = ["plant", "shelf", "cooler", "coffee", "vending", "aquarium", "lamp", "cactus"]
    // What a shared room always has, however small it is.
    static func musts(_ id: String, _ o: Options) -> [Block] {
        (["break": ["snackbar", "plant"], "dev": ["bench", "developer", "plant"]][id] ?? ["plant"]).map { Block(name: $0, w: o.size[$0]?.w ?? 0, h: o.size[$0]?.h ?? 0) }
    }
    // The person in the developer room stands four fifths as tall as a worker with its desk, which holds every set of web/developer.json.
    static func withDeveloper(_ o: Options) -> Options { var o = o; o.size["developer"] = Size(w: (o.boss.h * 3 + 4) / 5, h: (o.boss.h * 4 + 4) / 5); return o }
    static func seats(_ ids: [String], _ kind: Kind, _ box: Size) -> [Block] { ids.map { Block(id: $0, kind: kind, w: box.w, h: box.h) } }
    static func plus(_ t: Team, _ o: Options) -> [Block] { t.more > 0 ? [Block(id: t.id, kind: .plus, n: t.more, w: o.plus.w, h: o.plus.h)] : [] }

    struct Line { var blocks: [Block], h: Int, most = 99, top = 0 }
    // Stands lines of workers and furniture in a room, spread over its height. A tall room gets extra lines of furniture.
    static func lineUp(_ out: Picture, _ x: Int, _ top: Int, _ w: Int, _ h: Int, _ lines: [Line], _ names: [String], _ o: Options, _ look: Int) {
        var seen = Set(lines.flatMap(\.blocks).map(\.name).filter(ONE.contains)), rows: [(row: [Block], h: Int)] = []
        func put(_ blocks: [Block], _ high: Int, _ most: Int, _ top: Int = 0) -> Int {
            let used = (out.props.map(\.name) + rows.flatMap { $0.row.map(\.name) }).reduce(into: [String: Int]()) { $0[$1, default: 0] += 1 }
            let row = furnish(blocks, names, o, look + rows.count, w, high, most, &seen, used)
            if !row.isEmpty { rows.append((row, tallest(row) + top)) }
            return tallest(row) + top
        }
        var high = h - lines.reduce(0) { $0 + put($1.blocks, $1.h, $1.most, $1.top) }
        // Plants alone only make a line where nothing else fits.
        func more(_ list: [String]) -> Int {
            let air = 0.15 * Double(o.boss.h), h = list.map { o.size[$0]?.h ?? 0 }.filter { Double($0) + air <= Double(high) }.max() ?? 0
            return h == 0 ? 0 : put([], h, 99)
        }
        while true {
            var used = more(names.filter { $0 != "plant" })
            if used == 0 && rows.count == lines.count { used = more(["plant"]) }
            if used == 0 { break }
            high -= used
        }
        var y = top
        for (i, r) in rows.enumerated() {
            let g = over(high, rows.count + 1 - i)
            high -= g; y += g + r.h
            for var b in r.row { b.x += x; b.y = y - b.h; add(out, b, o) }
        }
    }
    static func add(_ out: Picture, _ b: Block, _ o: Options) {
        switch b.kind {
        case .prop: out.props.append(Thing(name: b.name, x: b.x, y: b.y, w: b.w, h: b.h))
        case .plus: out.signs.append(Sign(id: b.id, kind: .plus, n: b.n, x: b.x, y: b.y, w: b.w, h: b.h))
        case .rest:
            out.signs.append(Sign(id: b.id, kind: .seat, x: b.x, y: b.y, w: b.w, h: o.tag2))
            out.workers.append(Person(id: b.id, kind: .rest, x: b.x + over(b.w - o.rest.w, 2), y: b.y + b.h - o.rest.h, w: o.rest.w, h: o.rest.h))
        default: out.workers.append(Person(id: b.id, kind: b.kind, x: b.x, y: b.y, w: b.w, h: b.h))
        }
    }

    // ---- Tiles

    // What a box holds: `need` is about how much space it wants, cost(w, h) how badly a size suits it, and put(out, x, y, w, h) furnishes it.
    struct Item {
        var id: String, provider: String? = nil, name: String? = nil, corner = false, empty = false, need: Double
        var cost: (Int, Int) -> Double
        var put: (Picture, Rect) -> Bool
    }
    struct Rect { var x = 0, y = 0, w = 0, h = 0 }
    struct Tiled { var cost: Double, tree: Cut? = nil, rects: [String: Rect]? = nil, kept = false }

    // Fills w by h with boxes the way tiles do: cut in two along the grid, and each half again.
    static func tile(_ items: [Item], _ w: Int, _ h: Int, _ last: Cut?, _ most: Int = LINES) -> Tiled {
        let nx = max(1, min(most, round(Double(w + GAP) / STEP.0))), ny = max(1, min(most, round(Double(h + GAP) / STEP.1))), solid = items.filter { !$0.empty }, count = solid.count, byId = Dictionary(items.map { ($0.id, $0) }, uniquingKeysWith: { $1 })
        func line(_ i: Int, _ n: Int, _ full: Int) -> Int { round(Double(i * (full + GAP)) / Double(n)) }
        let wide = (0...nx).map { over($0 * (w + GAP), nx) - GAP }, tall = (0...ny).map { over($0 * (h + GAP), ny) - GAP }
        var sums = [0.0], memo = [[Cut?]](repeating: [], count: count * (count + 1)) // for every stretch of items, once it is asked for: size -> the best cut
        for it in solid { sums.append(sums.last! + it.need) }
        func one(_ it: Item, _ a: Int, _ b: Int) -> Cut { Cut(it.cost(wide[a], tall[b]), id: it.id) }
        func solve(_ i: Int, _ j: Int, _ a: Int, _ b: Int) -> Cut {
            let key = i * (count + 1) + j, size = a * (ny + 1) + b
            if memo[key].isEmpty { memo[key] = [Cut?](repeating: nil, count: (nx + 1) * (ny + 1)) } else if let best = memo[key][size] { return best }
            var best = Cut(.infinity)
            if j - i == 1 { best = one(solid[i], a, b) } else if Double(wide[a] * tall[b]) > 0.5 * (sums[j] - sums[i]) {
                let all = sums[j] - sums[i], share = { (k: Int) in (sums[k] - sums[i]) / all }
                var ks = Array(i + 1..<j)
                if ks.count > 6 { ks = Array(ks.ranked { abs(share($0) - 0.5) }.prefix(5)) }
                for k in ks { for down in [false, true] {
                    let n = down ? b : a, mid = round(Double(n) * share(k))
                    for d in [0, 1, -1, 2, -2, 3, -3] {
                        let at = mid + d
                        if at < 1 || at >= n { continue }
                        let p = down ? solve(i, k, a, at) : solve(i, k, at, b)
                        if p.cost >= min(best.cost, HUGE) { continue } // what does not fit is not worth a closer look
                        let q = down ? solve(k, j, a, b - at) : solve(k, j, a - at, b)
                        if p.cost + q.cost < best.cost { best = Cut(p.cost + q.cost, down: down, at: at, n: n, p: p, q: q) }
                    }
                } }
            }
            memo[key][size] = best
            return best
        }
        // The cuts on screen stay while they are nearly as good as the best ones. One gives way a little where a box has outgrown its place.
        func again(_ t: Cut, _ a: Int, _ b: Int) -> Cut {
            if let id = t.id { return one(byId[id]!, a, b) }
            var best = Cut(.infinity)
            guard let tp = t.p, let tq = t.q else { return best }
            let n = t.down ? b : a, was = round(Double(t.at * n) / Double(t.n))
            for d in [0, 1, -1] {
                let at = was + d
                if at < 1 || at >= n { continue }
                let p = t.down ? again(tp, a, at) : again(tp, at, b), q = p.cost >= HUGE ? p : t.down ? again(tq, a, b - at) : again(tq, a - at, b), cost = p.cost + q.cost
                if cost < best.cost { best = Cut(cost, down: t.down, at: at, n: n, p: p, q: q) }
                if best.cost < HUGE { break }
            }
            return best
        }
        // Those cuts with one more box in them, which takes the place of an empty one or part of the place of another, wherever that
        // costs least, so that the others stay where they are.
        func add(_ t: Cut?, _ it: Item) -> (cost: Double, next: Cut?) {
            let own = Cut(0, id: it.id), here = t?.leaves ?? []
            var best: (cost: Double, next: Cut?) = (HUGE, nil)
            func attempt(_ id: String, _ what: (Cut) -> Cut) {
                guard let next = t?.change({ $0.id == id ? what($0) : $0 }) else { return }
                let cost = again(next, nx, ny).cost
                if cost < best.cost { best = (cost, next) }
            }
            for id in here where byId[id]!.empty { attempt(id) { _ in own } }
            if best.next == nil { for id in here { for down in [false, true] { for at in [2, 3, 1] { attempt(id) { Cut(0, down: down, at: at, n: 4, p: $0, q: own) } } } } }
            return best
        }
        // Those cuts with the boxes that are here now, or nil. Who left gives its place to its neighbour. If one has outgrown its
        // place by far, that one moves.
        func follow(_ last: Cut) -> Cut? {
            var t = last.change { byId[$0.id!] != nil ? $0 : nil }
            for it in solid where t?.leaves.contains(it.id) != true { t = add(t, it).next; if t == nil { return nil } }
            guard let t else { return nil }
            if again(t, nx, ny).cost < HUGE { return t }
            var best: (cost: Double, next: Cut?) = (.infinity, nil)
            for it in solid { let now = add(t.change { $0.id == it.id ? nil : $0 }, it); if now.cost < best.cost { best = now } }
            return best.next
        }
        var tree = solve(0, count, nx, ny), kept = false
        if let last, let old = follow(last) { let now = again(old, nx, ny); if now.cost < tree.cost + 0.6 * Double(w) * Double(h) { tree = now; kept = true } }
        if tree.cost >= HUGE { return Tiled(cost: tree.cost) }
        // The item with `corner` ends up bottom left: a cut that holds it swaps its halves if need be. Sizes, so costs, stay the same.
        let corner = items.first { $0.corner }?.id ?? ""
        var rects: [String: Rect] = [:]
        func put(_ t: Cut, _ a0: Int, _ b0: Int, _ a1: Int, _ b1: Int) {
            guard let tp = t.p, let tq = t.q else {
                let x = line(a0, nx, w), y = line(b0, ny, h)
                rects[t.id!] = Rect(x: x, y: y, w: line(a1, nx, w) - GAP - x, h: line(b1, ny, h) - GAP - y)
                return
            }
            let first = tp.leaves.contains(corner), swap = (first || tq.leaves.contains(corner)) && first == t.down, from = t.down ? b0 : a0, to = t.down ? b1 : a1, mid = swap ? to - t.at : from + t.at
            let (pa, pz) = swap ? (mid, to) : (from, mid), (qa, qz) = swap ? (from, mid) : (mid, to)
            if t.down { put(tp, a0, pa, a1, pz); put(tq, a0, qa, a1, qz) } else { put(tp, pa, b0, pz, b1); put(tq, qa, b0, qz, b1) }
        }
        put(tree, 0, 0, nx, ny)
        return Tiled(cost: tree.cost, tree: tree, rects: rects, kept: kept)
    }
    // Bare floor and awkward shapes cost, and a box that is too small costs more than anything else.
    static func shape(_ w: Int, _ h: Int, _ used: Int, _ over: Int, _ weight: Double = 1) -> Double {
        if w < 1 || h < 1 || over > 0 { return HUGE * Double(1 + max(over, 0) + max(0, 1 - w) + max(0, 1 - h)) }
        let ratio = Double(h) / Double(w), bare = max(0, 1 - Double(used) / Double(w * h)), tall = max(0, ratio - 0.85), flat = max(0, 0.26 - ratio)
        return Double(w * h) * (weight * bare * bare + (0.6 + weight) * tall + 4 * max(0, ratio - 1.35) + flat)
    }

    // ---- Office

    struct Desks { var team: Team, lines: [Line], w: Int, h: Int }
    // One manager with its employees: beside it as far as they go, or all of them in lines below.
    static func team(_ t: Team, _ o: Options, _ full: Int, _ beside: Bool) -> Desks {
        let people = seats(t.helpers, .helper, o.helper), each = o.helper.w + AIR
        let first = (t.boss ? seats([t.id], .boss, o.boss) : []) + plus(t, o)
        func fits(_ w: Int) -> Int { max(0, over(w - AIR, each)) }
        let near = min(people.count, beside || first.isEmpty ? fits(full - sum(first) { $0.w + AIR }) : 0)
        let cols = max(1, min(fits(full), beside ? 99 : max(2, up(people.count, 2))))
        let lines = ([first + people[..<near]] + chunks(Array(people[near...]), cols)).filter { !$0.isEmpty }.enumerated().map { i, b in Line(blocks: b, h: tallest(b), most: i > 0 ? 1 : 3, top: i > 0 ? 1 : o.name) }
        return Desks(team: t, lines: lines, w: min(full, max(o.minRoom, lines.map { width($0.blocks.map(\.w), AIR) + 2 * AIR }.max() ?? 0)), h: sum(lines) { $0.h + $0.top })
    }
    struct Way { var teams: [Desks], rows: [Range<Int>], high: Int, wide: Double, like: Double }
    // Every way to put the desks of one folder in rows of width w.
    static func rowsOf(_ f: FolderSeats, _ o: Options, _ w: Int) -> [Way] {
        var ways: [Way] = []
        for beside in f.teams.contains(where: { !$0.helpers.isEmpty }) ? [true, false] : [true] {
            let teams = f.teams.map { team($0, o, w, beside) }, widths = teams.map(\.w)
            for n in 1..<teams.count + 1 {
                guard let rows = evenPack(widths, n, w, AIR), rows.count == n else { continue }
                ways.append(Way(teams: teams, rows: rows, high: sum(rows) { max(0, teams[$0].map(\.h).max() ?? 0) } + 2 * (n - 1), wide: Double(w) / Double(rows.map(\.count).max()!), like: Double(teams[0].w) / Double(teams[0].h)))
            }
        }
        return ways
    }
    // Of the ways that fit in h, the one whose spaces are closest to the shape of a desk, or how much too high the lowest is.
    static func desks(_ ways: [Way], _ h: Int) -> (way: Way?, over: Int) {
        let fits = ways.indices.filter { ways[$0].high <= h }
        guard var best = fits.first else { return (nil, min(Int(HUGE), ways.map(\.high).min() ?? Int(HUGE)) - h) }
        guard fits.count > 1 else { return (ways[best], 0) }
        func odd(_ d: Way) -> Double { abs(log(d.wide / (Double(h) / Double(d.rows.count)) / d.like)) }
        var least = odd(ways[best])
        for i in fits.dropFirst() { let n = odd(ways[i]); if n < least { (best, least) = (i, n) } }
        return (ways[best], 0)
    }
    static func deskArea(_ f: FolderSeats, _ o: Options) -> Int { sum(f.teams) { max(o.minRoom, o.boss.w + AIR) * (o.boss.h + o.name) + ($0.helpers.count - ($0.boss ? 0 : 1)) * (o.helper.w + AIR) * (o.helper.h + 2) } }

    struct FolderBox { var id: String, need: Double, cost: (Int, Int) -> Double, put: (Picture, Rect, String) -> Bool }
    // A folder's own sign is left out when the room has only one folder: then its name stands on the room's sign.
    static func folderBox(_ f: FolderSeats, _ o: Options, _ alone: Bool) -> FolderBox {
        var known: [Int: Double] = [:], wide: [Int: [Way]] = [:]
        let head = alone ? 0 : o.tag, used = max(1, deskArea(f, o))
        func rows(_ w: Int) -> [Way] { if let r = wide[w] { return r }; let r = rowsOf(f, o, w); wide[w] = r; return r }
        func inner(_ w: Int, _ h: Int) -> (Int, Int) { (w - 2 * PAD, h - head - PAD - (alone ? 0 : 1)) }
        return FolderBox(id: f.id, need: 1.15 * Double(used) + Double(2 * PAD * o.minRoom) + Double(head * o.minRoom), cost: { w, h in
            let key = w * 4096 + h, (a, b) = inner(w, h)
            if let c = known[key] { return c }
            let c = shape(w, h, used + head * w, a < o.minRoom ? 50 + o.minRoom - a : b < o.helper.h ? 50 - b : desks(rows(a), b).over)
            known[key] = c
            return c
        }, put: { out, b, room in
            let (w, h) = inner(b.w, b.h), way = desks(rows(w), h).way
            out.boxes.append(Box(id: f.id, kind: .folder, room: room, provider: f.provider, alone: alone, x: b.x, y: b.y, w: b.w, h: b.h))
            if !alone { out.signs.append(Sign(id: f.id, kind: .folder, room: room, provider: f.provider, text: f.name, x: b.x + 1, y: b.y + 1, w: b.w - 2, h: o.tag)) }
            guard let way else { return false }
            var y = b.y + head + (alone ? 0 : 1), spare = h - way.high
            for (i, range) in way.rows.enumerated() {
                var row = Array(way.teams[range])
                let more = over(spare, way.rows.count - i), rh = max(0, row.map(\.h).max() ?? 0) + more
                spare -= more
                var extra = w - width(row.map(\.w), AIR), x = b.x + PAD
                for i in row.indices { let n = over(extra, row.count - i); row[i].w += n; extra -= n }
                for t in row {
                    let from = out.workers.count, center = t.lines[0].blocks.count < 2
                    lineUp(out, x, y, t.w, rh, t.lines, FLOOR, o, t.team.look)
                    // The name stands right above the manager and may run on over the employees beside it.
                    let first = out.workers[from], left = center ? x : max(x, min(first.x, x + t.w - max(o.minRoom, Int((Double(t.w) * 0.7).rounded(.down)))))
                    out.signs.append(Sign(id: t.team.id, kind: .name, center: center, x: left, y: first.y - o.name, w: x + t.w - left, h: o.name))
                    x += t.w + AIR
                }
                y += rh + 2
            }
            return true
        })
    }
    static func providerBox(_ r: RoomSeats, _ o: Options) -> Item {
        let alone = r.folders.count == 1, boxes = r.folders.map { folderBox($0, o, alone) }, side = alone ? 1 : PAD, last = o.last?[r.id]?.tree
        let items = boxes.map { Item(id: $0.id, need: $0.need, cost: $0.cost, put: { _, _ in true }) }
        var memo: [Int: Tiled] = [:]
        func fill(_ w: Int, _ h: Int) -> Tiled {
            let key = w * 4096 + h
            if let t = memo[key] { return t }
            let t = w - 2 * side < o.minRoom || h < o.head + o.boss.h ? Tiled(cost: HUGE * Double(100 + max(0, o.minRoom - w) + max(0, o.boss.h - h))) : tile(items, w - 2 * side, h - o.head - side, last)
            memo[key] = t
            return t
        }
        return Item(id: r.id, provider: r.provider, name: r.name, need: boxes.reduce(0) { $0 + $1.need } + Double(o.head * o.minRoom), cost: { w, h in
            let ratio = Double(h) / Double(w)
            return fill(w, h).cost + (ratio > 1.1 ? Double(w * h) * (ratio - 1.1) : 0)
        }, put: { out, b in
            let t = fill(b.w, b.h)
            out.boxes.append(Box(id: r.id, kind: .room, provider: r.provider, x: b.x, y: b.y, w: b.w, h: b.h))
            out.signs.append(Sign(id: r.id, kind: .room, room: r.id, provider: r.provider, name: r.name, inner: alone ? r.folders[0].provider : nil, text: alone ? r.folders[0].name : "", more: r.more, x: b.x, y: b.y, w: b.w, h: o.head))
            guard let rects = t.rects else { return false }
            out.cuts[r.id] = Cuts(tree: t.tree)
            return boxes.map { f in let c = rects[f.id]!; return f.put(out, Rect(x: c.x + b.x + side, y: c.y + b.y + o.head, w: c.w, h: c.h), r.id) }.allSatisfy { $0 }
        })
    }

    // A table in the meeting room: people on both sides, facing each other, in the seats the theme gives. The table itself stands
    // in front of them. A larger group gets more tables in a row. Or, with nobody at it, the plant that stands beside the tables.
    struct Table {
        struct Group { var people: [(id: String, x: Int, flip: Bool)], left: Int, w: Int }
        var id = ""; var plant: Block?; var w: Int; var h: Int; var own = 0; var groups: [Group] = []
        func put(_ out: Picture, _ o: Options, _ x0: Int, _ y0: Int, _ wide: Int) {
            if let plant { out.props.append(Thing(name: plant.name, x: x0, y: y0, w: plant.w, h: plant.h)); return }
            let base = y0 + h, size = o.size["table"]!
            var x = x0 + over(wide - own, 2)
            out.signs.append(Sign(id: id, kind: .table, x: x0, y: y0, w: wide, h: o.tag2))
            for g in groups {
                for p in g.people { out.workers.append(Person(id: p.id, kind: .meet, flip: p.flip, x: x + p.x - g.left, y: base - o.meet.h, w: o.meet.w, h: o.meet.h)) }
                out.tables.append(Thing(name: "\(id) \(out.tables.count)", x: x - g.left, y: base - size.h, w: size.w, h: size.h))
                x += g.w + AIR
            }
        }
    }
    static func meeting(_ m: TableSeats, _ o: Options) -> Table {
        let size = o.size["table"] ?? Size(), groups = chunks(m.people, o.seats.count).map { ids in
            let people = ids.enumerated().map { (id: $1, x: o.seats[$0].x, flip: o.seats[$0].flip) }, left = min(0, people.map(\.x).min() ?? 0)
            return Table.Group(people: people, left: left, w: max(size.w, people.map { $0.x + o.meet.w }.max() ?? 0) - left)
        }
        let own = width(groups.map(\.w), AIR)
        return Table(id: m.id, w: max(o.minRoom, own), h: max(o.meet.h, size.h) + o.tag2, own: own, groups: groups)
    }
    static func meetingBox(_ meetings: [TableSeats], _ more: Int, _ o: Options) -> Item {
        let plant = musts("meeting", o)[0], tables = meetings.map { meeting($0, o) } + [Table(plant: plant, w: plant.w, h: plant.h)], used = sum(tables) { $0.w * $0.h } + o.head * o.minRoom, widths = tables.map(\.w)
        func layout(_ w: Int, _ h: Int) -> (rows: [Range<Int>]?, high: Int, over: Int) {
            for n in 1...tables.count {
                guard let rows = evenPack(widths, n, w - 2 * PAD, 2 * AIR) else { continue }
                let high = sum(rows) { tables[$0].map(\.h).max() ?? 0 } + (rows.count - 1) * AIR
                return (rows, high, high + o.head + PAD - h)
            }
            return (nil, 0, 50 + (tables.map(\.h).max() ?? 0))
        }
        return Item(id: "meeting", need: 1.2 * Double(used), cost: { shape($0, $1, used, layout($0, $1).over, 0.7) }, put: { out, b in
            let l = layout(b.w, b.h)
            out.boxes.append(Box(id: "meeting", kind: .shared, x: b.x, y: b.y, w: b.w, h: b.h))
            out.signs.append(Sign(id: "meeting", kind: .room, more: more, x: b.x, y: b.y, w: b.w, h: o.head))
            guard let rows = l.rows, l.over <= 0 else { return false }
            var y = b.y + o.head, spare = b.h - o.head - PAD - l.high
            let before = out.props.count
            lineUp(out, b.x + PAD, y, b.w - 2 * PAD, spare, [], ["board", "shelf", "plant", "cactus", "lamp"], o, 0) // furniture behind the tables, if there is a lot of floor
            if out.props.count > before { y += spare; spare = 0 }
            for (i, range) in rows.enumerated() {
                let row = tables[range], g = over(spare, rows.count + 1 - i), people = row.filter { $0.plant == nil }, high = row.map(\.h).max() ?? 0
                let wide = people.isEmpty ? 0 : over(b.w - 2 * PAD - 2 * AIR * (row.count - 1) - sum(Array(row)) { $0.plant == nil ? 0 : $0.w }, people.count), fits = people.allSatisfy { $0.w <= wide }
                spare -= g; y += g
                var x = b.x + PAD
                for t in row { let own = fits && t.plant == nil ? wide : t.w; t.put(out, o, x, y + high - t.h, own); x += own + 2 * AIR }
                y += high + AIR
            }
            return true
        })
    }
    // Shared space. What it must have and the sofas stand in as many lines as they need, other furniture in what is left.
    static func sharedBox(_ id: String, _ blocks: [Block], _ names: [String], _ more: Int, _ o: Options, _ weight: Double) -> Item {
        let front = id == "desk", must = musts(id, o), all = front ? blocks : must.dropLast() + blocks + [must.last!], widths = all.map(\.w)
        var known: [Int: [Range<Int>]?] = [:]
        func room(_ w: Int, _ h: Int) -> (Int, Int) { (w - 2 * PAD, h - o.head - PAD) }
        func lines(_ w: Int) -> [Range<Int>]? { if let l = known[w] { return l }; let full = w - 2 * AIR, l = evenPack(widths, pack(widths, full, AIR).count, full, AIR); known[w] = .some(l); return l }
        func high(_ l: Range<Int>) -> Int { max(0, all[l].map(\.h).max() ?? 0) }
        func over(_ bw: Int, _ bh: Int) -> Int {
            let (w, h) = room(bw, bh)
            if !front { return lines(w).map { sum($0, high) - h } ?? widths.max()! + 2 * AIR - w }
            let desk = blocks[0], plant = must[0] // the plant goes beside the desk or above it
            return max(o.minRoom - w, desk.w - w, desk.h - h, min(desk.w + plant.w + 3 * AIR - w, desk.h + plant.h - h))
        }
        let wish = max(0, names.map { o.size[$0]?.h ?? 0 }.max() ?? 0), tall = blocks.isEmpty ? max(wish, tallest(all)) : tallest(all) // as tall as the furniture it may get
        let used = max((max(o.minRoom, width(must.map(\.w), AIR) + 2 * AIR) + 2 * PAD) * (o.head + PAD + tall), sum(all) { ($0.w + AIR) * $0.h } + o.minRoom * o.head)
        return Item(id: id, corner: front, need: Double(used) * 1.1, cost: { shape($0, $1, used, max(over($0, $1), front ? 0 : o.minRoom - $0 + 2 * PAD), weight) }, put: { out, b in
            out.boxes.append(Box(id: id, kind: .shared, x: b.x, y: b.y, w: b.w, h: b.h))
            out.signs.append(Sign(id: id, kind: .room, more: more, x: b.x, y: b.y, w: b.w, h: o.head))
            if over(b.w, b.h) > 0 { return false }
            let (w, h) = room(b.w, b.h), x = b.x + PAD, y = b.y + o.head
            if front { // the desk stays in the corner; furniture stands above it and, from top to bottom, beside it
                var desk = blocks[0]
                let plant = must[0], floor = y + h, aside = desk.w + AIR, beside = aside + plant.w + 2 * AIR <= w
                desk.x = x; desk.y = floor - desk.h
                add(out, desk, o)
                if beside { lineUp(out, x + aside, y, w - aside, h, [Line(blocks: must, h: h)], names, o, 1) }
                lineUp(out, x, y, beside ? aside : w, h - desk.h, beside ? [] : [Line(blocks: must, h: plant.h)], ["plant", "shelf", "lamp", "cactus"], o, 0) // no beanbags at the front desk
            } else {
                let rows = lines(w)!, spare = h - sum(rows, high)
                lineUp(out, x, y, w, h, rows.enumerated().map { i, l in Line(blocks: roomy(Array(all[l]), w, o), h: max(high(l), i > 0 ? 0 : min(wish, high(l) + spare))) }, names, o, 0)
            }
            return true
        })
    }
    // Sofas side by side get wider names when there is room for them.
    static func roomy(_ line: [Block], _ w: Int, _ o: Options) -> [Block] {
        let rest = line.filter { $0.kind == .rest }
        guard let sofa = rest.first else { return line }
        let free = w - AIR - sum(line) { $0.kind == .rest ? 0 : $0.w + AIR }, own = max(sofa.w, min(o.minRoom, over(free, rest.count) - AIR))
        return line.map { var b = $0; if b.kind == .rest { b.w = own }; return b }
    }
    static func sofas(_ rest: [SofaSeats], _ o: Options) -> [Block] { seats(rest.flatMap(\.people), .rest, Size(w: max(o.rest.w, min(o.minRoom, o.rest.w + 14)), h: o.tag2 + o.rest.h)) }
    static func moreOf(_ rest: [SofaSeats]) -> Int { sum(rest) { $0.more } }

    // A room that emptied stays as bare floor, so that the others do not move. It goes when a new room takes its place, when there
    // is no space for it any more, or when the picture is cut anew.
    static func held(_ items: [Item], _ o: Options) -> [Item] {
        let here = Set(items.map(\.id))
        return items + (o.all ? [] : o.last?["top"]?.rooms ?? []).filter { !here.contains($0.id) }.map { emptyBox($0, o) }
    }
    static func emptyBox(_ r: Held, _ o: Options) -> Item {
        var box = sharedBox(r.id, [], ["plant", "shelf"], 0, o, 0.35)
        let put = box.put
        (box.provider, box.name, box.empty) = (r.provider, r.name, true)
        box.put = { out, b in
            let ok = put(out, b), i = out.signs.count - 1
            out.boxes[out.boxes.count - 1].provider = r.provider
            (out.signs[i].provider, out.signs[i].name, out.signs[i].button) = (r.provider, r.name, false)
            return ok
        }
        return box
    }

    static func office(_ crew: Seats, _ o: Options) -> Picture {
        var out = arrange(crew, o), o = o
        if out.ok || o.last == nil { return out }
        if out.empties {
            o.last?["top"]?.rooms = []
            out = arrange(crew, o)
            if out.ok { return out }
        }
        o.last = nil
        return arrange(crew, o)
    }
    private static func arrange(_ crew: Seats, _ given: Options) -> Picture {
        let o = withDeveloper(given)
        var own = crew.rooms.map { providerBox($0, o) }, extra: [String] = []
        if !crew.meetings.isEmpty { own.append(meetingBox(crew.meetings, crew.tables, o)) }
        if !o.all { own += [sharedBox("dev", [], DEV, 0, o, 0.6), sharedBox("desk", seats(["desk"], .desk, o.desk), LOBBY, 0, o, 0.8)] }
        for name in o.breakProps + ["shelf"] where !extra.contains(name) { extra.append(name) }
        if !o.all || !crew.rest.isEmpty { own.append(sharedBox("break", sofas(crew.rest, o), extra, moreOf(crew.rest), o, 0.35)) }
        let items = held(own, o), w = o.w - 2 * EDGE, h = o.h - o.wall - 2 * EDGE, need = own.reduce(0) { $0 + $1.need }
        let out = Picture(w: o.w, h: o.h)
        out.need = need / Double(w * h); out.empties = items.count > own.count
        // Wall props are drawn as tall as the wall.
        if o.wall > 0 { var seen = Set<String>(); out.props = furnish([], o.wallProps + ["window"], o, 0, o.w, o.wall, 99, &seen).map { Thing(name: $0.name, x: $0.x, y: 0, w: $0.w, h: $0.h) } }
        if h < 1 || need > 1.05 * Double(w) * Double(h) { return out }
        let t = tile(items, w, h, o.last?["top"]?.tree, 20)
        guard let rects = t.rects else { return out }
        let here = items.filter { rects[$0.id] != nil } // not an empty one that a new room took the place of
        out.cuts["top"] = Cuts(tree: t.tree, rooms: here.map { Held(id: $0.id, provider: $0.provider, name: $0.name) })
        out.ok = here.map { it in let r = rects[it.id]!; return it.put(out, Rect(x: r.x + EDGE, y: r.y + o.wall + EDGE, w: r.w, h: r.h)) }.allSatisfy { $0 }
        out.cost = t.cost / Double(w * h); out.kept = t.kept
        return out
    }

    // ---- Tower

    // A few things on the wall and the floor where nobody sits.
    static func decorate(_ w: Int, _ free: Int, _ look: Int, _ must: Bool, _ o: Options) -> [Block] {
        func pick(_ list: [String], _ n: Int) -> Block? {
            let all = list.map { Block(name: $0, w: o.size[$0]?.w ?? 0, h: o.size[$0]?.h ?? 0) }.filter { $0.w > 0 && $0.h <= o.floor }
            return all.isEmpty ? nil : all[(look + n) % all.count]
        }
        // By threes, something on the wall, something on the floor and something on the wall, as often as the space asks for it.
        let sets = max(1, min(4, Int((Double(free) / (2 * Double(o.boss.w))).rounded(.down)))) // free space gets decor sets, denser than before
        func some(_ n: Int) -> [Block?] { [pick(WALL, 2 * n), (look + n) % 3 != 0 ? pick(["plant"], 0) : pick(["shelf", "plant"], look >> 2), pick(WALL, 2 * n + 1)] }
        let lounge = must && Double(free) > 3.5 * Double(o.boss.w) ? [pick(["sofa"], 0), pick(["art", "clock"], 0), pick(["fountain"], 0)].compactMap { $0 } : [] // a wide front desk is a lobby
        let extras: [Block] = (must ? musts("desk", o) : []) + lounge + (0..<sets).flatMap(some).compactMap { $0 }
        var fits: [Block] = []
        for p in extras where sum(fits + [p], { $0.w + (must ? 2 : 3) * AIR }) <= free && !fits.contains(where: { $0.name == p.name && (must || ONE.contains(p.name)) }) { fits.append(p) }
        if sets == 1 { fits = fits.ranked { WALL.contains($0.name) ? 0 : 1 } } // what stands on the floor goes to the far end
        var space = free - sum(fits) { $0.w }, x = w - free
        for i in fits.indices { let g = over(space, fits.count - i + 1); space -= g; x += g; fits[i].x = x; x += fits[i].w }
        return fits
    }

    private struct Part { var id: String, blocks: [Block], w: Int, look = 0 }
    private struct Cell { var id: String, kind = BoxKind.shared, room: String? = nil, name: String? = nil, provider: String? = nil, text = "", w: Int, blocks: [Block] = [], names: [String]? = nil, teams: [Part]? = nil, look = 1, meeting: Table? = nil, plant = false; var place: String { room ?? id } }

    static let DIRT = 24 // the ground between the front desk's floor and the basement
    // Floors from the bottom up, each a row of cells. The lowest is the basement, under the street: the developer room.
    // A folder is one cell with its teams in a line: the manager at the left,
    // its employees to its right. Folders of one provider share a floor as long as they fit.
    static func tower(_ crew: Seats, _ given: Options) -> Picture {
        let o = withDeveloper(given)
        let desk = o.desk, rest = o.rest, side = o.lift + 3, full = o.w - 2 * EDGE - side, tall = max(o.floor, o.boss.h, o.helper.h, rest.h + o.tag2 - o.tag, o.meet.h + o.tag2 - o.tag, desk.h) // names in two lines reach down into the room
        let pitch = tall + o.head + o.tag, under = o.all ? 0 : 1, low = under * (tallest(musts("dev", o)) + o.head), street = under > 0 ? 1 : o.size["ground"]!.h, dirt = under * DIRT, roof = EDGE + o.size["roof"]!.h // low: the least height of the basement; street: what shows below it
        func least(_ id: String) -> Int { sum(musts(id, o)) { $0.w + AIR } + AIR }
        func rests(_ floors: [[Cell]]) -> Int { floors.filter { $0[0].id == "break" }.count }
        let breakNames = o.breakProps + ["window"], upstairs = breakNames.filter { $0 != "snackbar" }, plant = musts("meeting", o)[0]

        func teamCells(_ t: Team, _ inner: Int) -> [Part] { // a team too long for a floor goes on upstairs
            let first = (t.boss ? seats([t.id], .boss, o.boss) : []) + plus(t, o)
            func per(_ w: Int) -> Int { max(0, over(w - AIR, o.helper.w + AIR)) }
            let near = min(t.helpers.count, max(first.isEmpty ? 1 : 0, per(inner - sum(first) { $0.w + AIR })))
            let parts = [first + seats(Array(t.helpers[..<near]), .helper, o.helper)] + chunks(Array(t.helpers[near...]), max(1, per(inner))).map { seats($0, .helper, o.helper) }
            return parts.map { part(t, $0, inner) }
        }
        func part(_ t: Team, _ blocks: [Block], _ inner: Int) -> Part { Part(id: t.id, blocks: blocks, w: min(inner, max(o.minRoom, sum(blocks) { $0.w + AIR } + AIR)), look: t.look) }
        func folderCell(_ r: RoomSeats, _ f: FolderSeats, look: Int) -> Cell { Cell(id: f.id, kind: .folder, room: r.id, name: r.name, provider: f.provider, text: f.name, w: 0, teams: [], look: look) }
        func keyOf(_ room: String, _ b: Block) -> String { "\(room) \(b.kind == .plus ? "+" : "")\(b.id)" }
        // Where there was a tower already, everybody stays on their floor. Newcomers, and whoever no longer fits theirs, take free space or a new floor.
        func restack(_ inner: Int, _ was: [String: Int]) -> (cells: [[Cell]], moved: Int) {
            struct One { var r: Int, f: Int, t: Int, b: Block, was: Int?, provider: Bool }
            var people: [One] = []
            for (i, r) in crew.rooms.enumerated() { for (j, f) in r.folders.enumerated() { for (k, t) in f.teams.enumerated() {
                for b in teamCells(t, 1 << 30).flatMap(\.blocks) { people.append(One(r: i, f: j, t: k, b: b, was: was[keyOf(r.id, b)], provider: r.provider != nil)) }
            } } }
            func team(_ p: One) -> Team { crew.rooms[p.r].folders[p.f].teams[p.t] }
            func sameFolder(_ a: One, _ b: One) -> Bool { a.r == b.r && a.f == b.f }
            func sameTeam(_ a: One, _ b: One) -> Bool { sameFolder(a, b) && a.t == b.t }
            func fits(_ list: [One]) -> Bool {
                if list.count == 1 { return true }
                var folders = 0, wide = 0
                for (n, p) in list.enumerated() {
                    if !list[..<n].contains(where: { sameFolder($0, p) }) { folders += 1 }
                    if !list[..<n].contains(where: { sameTeam($0, p) }) { wide += part(team(p), list.filter { sameTeam($0, p) }.map(\.b), inner).w }
                }
                return folders + wide <= inner
            }
            var old: [Int: [One]] = [:], late: [One] = [], moved = 0
            for p in people {
                guard let n = p.was else { late.append(p); continue }
                let floor = old[n] ?? []
                if floor.isEmpty || fits(floor + [p]) { old[n] = floor + [p] } else { old[n] = floor; late.append(p); moved += 1 }
            }
            var floors = old.keys.sorted().map { old[$0]! }
            for p in late {
                func near(_ same: (One) -> Bool) -> Int? { floors.firstIndex { $0.contains(where: same) && fits($0 + [p]) } }
                var at = near { sameTeam($0, p) } ?? near { sameFolder($0, p) } ?? near { $0.r == p.r }
                // A new project moves in next to the one before it. A provider has its floors to itself.
                if at == nil && !p.provider && !floors.contains(where: { $0.contains { $0.r == p.r } }) { at = near { $0.r < p.r && !$0.provider } }
                if let at { floors[at].append(p) } else { floors.insert([p], at: (floors.lastIndex { $0.contains { $0.r <= p.r } } ?? -1) + 1) }
            }
            let cells: [[Cell]] = floors.map { list in
                crew.rooms.enumerated().flatMap { i, r in r.folders.enumerated().compactMap { j, f -> Cell? in
                    let teams: [Part] = f.teams.enumerated().compactMap { k, t in
                        let mine = people.filter { p in p.r == i && p.f == j && p.t == k && list.contains { sameTeam($0, p) && keyOf(r.id, $0.b) == keyOf(r.id, p.b) } } // in the crew's order
                        return mine.isEmpty ? nil : part(t, mine.map(\.b), inner)
                    }
                    if teams.isEmpty { return nil }
                    var c = folderCell(r, f, look: teams[0].look)
                    c.teams = teams; c.w = sum(teams) { $0.w }
                    return c
                } }
            }
            return (cells, moved)
        }
        func wide(_ c: [Cell]) -> Int { width(c.map(\.w), 1) }
        func build(_ inner: Int) -> (cells: [[Cell]], stays: [String: Int], moved: Int) {
            var floors: [[Cell]] = []
            let couch = sofas(crew.rest, o)
            func perSofa(_ w: Int) -> Int { max(0, over(w - AIR, (couch.first?.w ?? rest.w) + AIR)) }
            // The front desk at street level and the break room over it, each a full floor. Sofas that do not fit go on upstairs.
            let must = musts("break", o), here = min(couch.count, perSofa(inner - least("break") + AIR))
            if under > 0 { floors = [[Cell(id: "dev", w: inner, blocks: musts("dev", o), names: DEV)], [Cell(id: "desk", w: inner, blocks: seats(["desk"], .desk, desk))]] }
            if !o.all || !couch.isEmpty { floors.append([Cell(id: "break", w: inner, blocks: [must[0]] + couch[..<here] + [must[1]], names: breakNames)]) }
            for some in chunks(Array(couch[here...]), max(1, perSofa(inner))) { floors.append([Cell(id: "break", w: inner, blocks: some, names: upstairs)]) }
            let shared = crew.meetings.map { m in let t = meeting(m, o); return Cell(id: "meeting", w: min(inner, max(t.w + 2 * AIR, o.minRoom)), meeting: t) }
            var meets = pack(shared.map(\.w), inner, 1).map { Array(shared[$0]) }
            if !crew.meetings.isEmpty { // its plant stands beside a table or, where no floor has room for it, on one of its own
                let green = plant.w + 2 * AIR
                if let i = meets.firstIndex(where: { $0.last!.meeting != nil && wide($0) + green <= inner }) { let n = meets[i].count - 1; meets[i][n].w += green; meets[i][n].plant = true } else { meets.append([Cell(id: "meeting", w: inner, blocks: [plant], names: ["plant", "shelf"])]) }
            }
            floors += meets
            let fixed = floors.count
            func stays(_ all: [[Cell]], _ moved: Int) -> (cells: [[Cell]], stays: [String: Int], moved: Int) {
                var at: [String: Int] = [:]
                for (n, cells) in all[fixed...].enumerated() { for c in cells { for t in c.teams ?? [] { for b in t.blocks { at[keyOf(c.room ?? "", b)] = n } } } }
                return (all, at, moved)
            }
            if let was = o.was { let own = restack(inner, was); return stays(floors + own.cells, own.moved) }
            var isOpen = false, left = 0
            func open() { floors.append([]); isOpen = true; left = inner }
            for r in crew.rooms {
                // A provider has its floors to itself. There can be many projects, so a small one moves in next to the last.
                if r.provider != nil || left < sum(teamsIn(r).flatMap { teamCells($0, inner) }, { $0.w }) + r.folders.count { isOpen = false }
                for f in r.folders {
                    let parts = f.teams.flatMap { teamCells($0, inner) }, all = sum(parts) { $0.w }
                    var at: Int? // its cell on this floor
                    if !isOpen || (left < all + 1 && (all <= inner || left < parts[0].w + 1)) { open() }
                    for p in parts {
                        if left < p.w + (at != nil ? 0 : 1) && left < inner { open(); at = nil }
                        let n = floors.count - 1
                        if at == nil { floors[n].append(folderCell(r, f, look: p.look)); at = floors[n].count - 1; left -= 1 }
                        floors[n][at!].teams!.append(p); floors[n][at!].w += p.w; left -= p.w
                    }
                }
            }
            return stays(floors, 0)
        }
        // Only as wide as the crew needs: some sky stays beside the tower. Wider only when that saves floors that do not fit.
        let slim = min(full, max(2 * o.minRoom + 1, Int((Double(full) * (o.all ? 1 : 0.86)).rounded(.down))))
        func high(_ n: Int) -> Int { street + dirt + low + (n - under) * pitch }
        var inner = slim, built = build(inner), floors = built.cells
        // One that scrolls is always full width, so that it does not change back and forth.
        if built.moved > 0 || high(floors.count) + roof > o.h || rests(floors) > 1 || crew.rooms.contains(where: { r in floors.filter { $0[0].room == r.id }.count > 1 }) { let more = build(full); if more.cells.count < floors.count || more.moved < built.moved || o.most > 0 { inner = full; built = more; floors = more.cells } }

        let fits = high(floors.count) <= o.h, ok = fits || high(floors.count) + roof <= o.most, cellar = under * max(low, min(o.floor + o.head, fits ? o.h - street - dirt - (floors.count - under) * pitch : Int.max)), h = max(o.h, high(floors.count) + (fits ? 0 : cellar - low + roof)), w = inner + side, left = over(o.w - w, 2), ground = h - street - cellar - dirt // the basement is as high as a floor when there is height left, or the tower scrolls anyway
        let out = Picture(w: o.w, h: h)
        out.ground = ground; out.ok = ok; out.cost = !o.all && rests(floors) > 1 ? 1 : nil; out.need = Double(high(floors.count)) / Double(o.h)
        var named: [String: Int] = [:], count: [String: Int] = [:] // room -> its lowest floor, which has the button to maximise it
        for row in floors { for id in Set(row.map(\.place)) { count[id, default: 0] += 1 } }
        out.floors = count
        out.stays = built.stays
        for (n, var cells) in floors.enumerated() {
            let below = n < under, base = below ? ground + dirt + cellar : ground - (n - under) * pitch, top = below ? ground + dirt : base - pitch, y = below ? top + o.head : base - tall
            if !below { out.lifts.append(Thing(name: "lift", x: left + 1, y: base - o.floor, w: o.lift, h: o.floor + (n == under ? ground + dirt + cellar - base : 0))) } // the front desk's shaft runs down through the dirt to the basement
            var extra = inner - wide(cells), x = left + side - 1
            for i in cells.indices {
                let grow = over(extra, cells.count - i)
                extra -= grow; cells[i].w += grow
                let c = cells[i], room = c.place, folder = c.kind == .folder, last = i == cells.count - 1 || cells[i + 1].place != room, start = i == 0 || cells[i - 1].room != room // start: its first box on this floor
                if named[room] == nil { named[room] = n }
                let first = last && named[room] == n
                out.boxes.append(Box(id: c.id, kind: c.kind, room: c.room, provider: c.provider, x: x, y: top, w: c.w, h: base - top, floor: y, first: i == 0))
                let more = !first ? 0 : crew.rooms.first { $0.id == room }?.more ?? (c.id == "break" ? moreOf(crew.rest) : c.id == "meeting" ? crew.tables : 0)
                out.signs.append(Sign(id: folder && (start || first) ? room : c.id, kind: folder && !start && !first ? .folder : .room, room: c.room, provider: c.provider, name: c.name, inner: c.provider, text: c.text, more: more, bare: folder && !start, button: first, x: x, y: top, w: c.w, h: o.head))
                if let table = c.meeting {
                    let green = c.plant ? plant.w + 2 * AIR : 0
                    table.put(out, o, x, base - table.h, c.w - green)
                    if green > 0 { out.props.append(Thing(name: plant.name, x: x + c.w - green + AIR, y: base - plant.h, w: plant.w, h: plant.h)) }
                } else if let names = c.names {
                    var seen = Set(c.blocks.map(\.name).filter(ONE.contains))
                    for var b in furnish(roomy(c.blocks, c.w, o), names, o, 0, c.w, below ? base - y : o.floor, 6, &seen) { b.x += x; b.y = !WALL.contains(b.name) ? base - b.h : below ? y : base - o.floor; add(out, b, o) }
                } else {
                    let parts = c.teams ?? [Part(id: "", blocks: c.blocks, w: min(c.w, desk.w + 2 * AIR))]
                    var at = x
                    for (k, t) in parts.enumerated() {
                        var bx = at + AIR
                        for var b in t.blocks { b.x = bx; b.y = base - b.h; add(out, b, o); bx += b.w + AIR }
                        if !t.id.isEmpty { out.signs.append(Sign(id: t.id, kind: .name, x: at + 1, y: y - o.tag, w: t.w - 1 + (k == parts.count - 1 ? c.w - (at - x) - t.w : 0), h: o.tag)) }
                        at += t.w
                    }
                    let end = (c.teams != nil ? at - parts.last!.w : x) + sum(parts.last!.blocks) { $0.w + AIR } + AIR
                    for p in decorate(c.w, x + c.w - end, c.look, c.id == "desk", o) { out.props.append(Thing(name: p.name, x: x + p.x, y: WALL.contains(p.name) ? base - o.floor : base - p.h, w: p.w, h: p.h)) }
                }
                x += c.w + 1
            }
        }
        out.building = Thing(name: "", x: left, y: ground - (floors.count - under) * pitch, w: w, h: (floors.count - under) * pitch + dirt + cellar)
        return out
    }

    // ---- Too full

    static func teamsIn(_ r: RoomSeats) -> [Team] { r.folders.flatMap(\.teams) }
    // The crew without some of its people. gone = rooms that show managers only, and which teams, tables and sofas are left out.
    // `more` says how many are missing in each room, on a manager's desk or on the room's sign.
    static func without(_ crew: Seats, _ gone: Gone) -> Seats {
        let rooms: [RoomSeats] = crew.rooms.compactMap { r in
            var r = r, more = 0
            r.folders = r.folders.compactMap { f in
                var f = f
                f.teams = f.teams.compactMap { t in
                    if gone.teams.contains(t.id) { more += 1; return nil }
                    var t = t
                    let all = t.helpers.count
                    if gone.crews.contains(r.id) { t.helpers = t.helpers.filter { t.hot.contains($0) } }
                    let less = all - t.helpers.count
                    if t.boss || !t.helpers.isEmpty { t.more = t.boss ? less : 0; return t }
                    more += less // employees whose manager sits in another room have no desk to put a "+1" on
                    return nil
                }
                return f.teams.isEmpty ? nil : f
            }
            r.more = more
            return r.folders.isEmpty ? nil : r
        }
        let rest: [SofaSeats] = crew.rest.map { f in var f = f; let all = f.people.count; f.people = f.people.filter { !gone.sofas.contains($0) }; f.more = all - f.people.count; return f }
        return Seats(rooms: rooms, meetings: crew.meetings.filter { !gone.tables.contains($0.id) }, rest: rest, tables: gone.tables.count)
    }
    // Leaves a few more out, by fixed rules: the room that wants the most space shows managers only, and if it did already, a few
    // managers fewer. Who needs the user always stays, then who has the most people at work. Nil when nobody else can go.
    static func squeeze(_ crew: Seats, _ gone: Gone, _ o: Options, _ floors: [String: Int]?) -> Gone? {
        let now = without(crew, gone)
        func size(_ id: String, _ need: Double) -> Double { floors.map { Double($0[id] ?? 0) } ?? need }
        func gives(_ id: String) -> Bool { floors.map { $0[id] ?? 0 > 1 } ?? true }
        func some(_ list: [String], _ part: Double) -> [String] { Array(list.prefix(max(1, Int((Double(list.count) * part).rounded(.up))))) }
        let sofas = now.rest.flatMap(\.people)
        var ways: [(need: Double, gone: Gone)] = []
        for r in now.rooms where gives(r.id) {
            let teams = teamsIn(r), need = size(r.id, Double(sum(r.folders) { deskArea($0, o) }))
            if teams.contains(where: { t in t.helpers.contains { !t.hot.contains($0) } }) && teams.contains(where: { $0.boss || !$0.hot.isEmpty }) { ways.append((need, Gone(crews: [r.id]))); continue }
            let idle = teams.enumerated().filter { $0.element.hot.isEmpty }.sorted { $0.element.load != $1.element.load ? $0.element.load < $1.element.load : $0.offset > $1.offset }.map(\.element.id)
            if teams.count > 1 && !idle.isEmpty { ways.append((need, Gone(teams: some(idle, 0.15)))) }
        }
        if sofas.count > 1 && gives("break") { ways.append((size("break", 2.5 * Double(sofas.count) * Double(o.rest.w + AIR) * Double(o.rest.h + o.tag2)), Gone(sofas: some(sofas, 0.2)))) } // 2.5: who works matters more than who rests
        let spare = now.meetings.filter { $0.hot.isEmpty }.reversed().map(\.id)
        if now.meetings.count > 1 && !spare.isEmpty && gives("meeting") { ways.append((size("meeting", Double(sum(now.meetings) { let t = meeting($0, o); return t.w * t.h })), Gone(tables: some(spare, 0.2)))) }
        guard let most = ways.ranked({ -$0.need }).first?.gone else { return nil }
        return Gone(crews: gone.crews + most.crews, teams: gone.teams + most.teams, tables: gone.tables + most.tables, sofas: gone.sofas + most.sofas)
    }

    // Lays a world out as large as everyone fits, or a step smaller when that gives clearly better shaped rooms. If even the
    // smallest scale is too large, the scene scrolls a little: a tower up to three windows high, an office floor up to one and a
    // half. Then first the wall goes, then people are left out by the rules above, and only then the scene grows further.
    // The tower stays at three quarters of the usual scale or more, unless that would leave somebody out. A maximised room shrinks further and scrolls only at the end.
    // setup(scale) gives the options. The scale and height in use are kept until a larger scale or a lower floor fits with room to spare.
    static func fit(_ world: (Seats, Options) -> Picture, _ crew: Seats, _ base: Double, step: Double = 1, all: Bool = false, last: Picture? = nil, was: [String: Int]? = nil, _ setup: (Double) -> Options) -> Picture {
        let usual = setup(base), desk = Double(usual.boss.w), high = min(Double(round(base * 1.5)), (240 / desk).rounded(.down)), least = min(base, ((usual.lift > 0 ? 80 : 90) / desk / step).rounded(.up) * step) // a manager's desk is 90 to 240 pixels wide, or 80 in the tower, where floors on floors need the height
        func lay(_ s: Double, _ who: Seats, _ more: (inout Options) -> Void = { _ in }) -> Picture {
            var o = setup(s)
            o.all = all; o.was = was; o.last = last?.s == s ? last?.cuts : nil
            more(&o)
            let p = world(who, o)
            p.s = s; p.o = o; p.o.last = nil; p.crew = who
            return p
        }
        func wide(_ o: Options) -> Bool { o.w >= 4 * (EDGE + PAD) + o.lift + max(o.minRoom, crew.meetings.isEmpty ? 0 : o.size["table"]?.w ?? 0, o.lift > 0 && !all ? sum(musts("dev", withDeveloper(o))) { $0.w + AIR } : 0, o.boss.w, o.helper.w, o.rest.w, o.meet.w, o.desk.w, o.plus.w) } // the basement is one room
        let tower = usual.lift > 0 && !all
        var low = tower ? max(least, min(high, (base * 0.75 / step).rounded(.up) * step)) : least
        while low > least && !wide(setup(low)) { low -= step }
        let scrolled = !all && last.map { $0.h > setup($0.s).h } ?? false
        func spare(_ s: Double, _ h: Int) -> Bool { lay(s, crew, { $0.h = Int((Double(h) * 0.9).rounded(.down)) }).ok }
        var best: Picture?, top = 0.0, score = Double.infinity, s = high
        while s >= low && (best == nil || s >= top * 0.6) {
            defer { s -= step }
            let o = setup(s)
            if !wide(o) || (last != nil && (s > last!.s || scrolled) && !spare(s, o.h)) { continue }
            let now = lay(s, crew)
            if !now.ok { continue }
            if best == nil { top = s }
            let points = (now.cost ?? 0) + 1 - s / top - (now.kept ? 0.5 : 0)
            if points < score { best = now; score = points }
            if now.cost == nil { break } // a tower looks the same at every scale, unless a smaller one gets the break room onto one floor
        }
        if let best, all || tower || (best.cost ?? 0) <= 0.4 { return best }
        // Before anybody is left out, or sits in a badly shaped room, the scene gets higher than the window, and the tower also smaller again, down to `least`.
        let end = tower ? least : low, h = setup(end).h, half = Int((Double(h) * 1.5).rounded(.down))
        func room(_ o: inout Options) { if tower { o.most = 3 * h } else if !all { o.h = half } }
        var ways: [(s: Double, more: Int)] = []
        if tower { ways = stride(from: low, through: least, by: -step).map { ($0, 3 * setup($0).h) } }
        else if !all { ways = [(low, Int((Double(h) * 1.25).rounded(.down))), (low, half)] }
        for (s, more) in ways {
            if tower, let last, s > last.s, !lay(s, crew, { $0.most = Int((Double(more) * 0.9).rounded(.down)) }).ok { continue }
            if !tower, let last, last.s == s, last.h > more, !spare(s, more) { continue }
            let now = lay(s, crew) { if tower { $0.most = more } else { $0.h = more } }
            let points = (now.cost ?? 0) - (now.kept ? 0.5 : 0)
            if !now.ok { continue }
            if best == nil || points < score - 0.2 { best = now; score = points }
            if score <= 0.35 { break } // else a little higher may give much better shaped rooms
        }
        if let best { return best }
        if tower, was?.isEmpty == false { return fit(world, crew, base, step: step, all: all, last: last, setup) } // better that people change floors than that anybody is left out
        func bare(_ gone: Gone) -> Picture { let p = lay(end, without(crew, gone)) { room(&$0); $0.wall = 0 }; p.gone = gone; return p }
        var out = bare(Gone())
        if !all {
            func less(_ from: Picture) -> Picture? { squeeze(crew, from.gone, from.o, from.floors).map(bare) }
            while !out.ok, let now = less(out) { out = now }
            // A few people fewer when that turns a row of narrow rooms into better ones.
            var now: Picture? = out, n = 0
            while n < 4, let was = now, was.ok, was.cost ?? 0 > 0.5 { now = less(was); if let c = now?.cost, c < (out.cost ?? 0) - 0.2 { out = now! }; n += 1 }
            // Whoever fits in what is left comes back, the busiest first.
            let load = Dictionary(crew.rooms.flatMap(teamsIn).map { ($0.id, $0.load) }, uniquingKeysWith: { $1 }), g = out.gone
            let back: [(WritableKeyPath<Gone, [String]>, String)] = g.teams.reversed().ranked { -(load[$0] ?? 0) }.map { (\.teams, $0) } + g.tables.reversed().map { (\.tables, $0) } + g.crews.map { (\.crews, $0) } + g.sofas.reversed().map { (\.sofas, $0) }
            var misses = 0
            for (kind, id) in back {
                if !out.ok || misses >= 5 { break }
                var gone = out.gone
                gone[keyPath: kind].removeAll { $0 == id }
                let now = bare(gone)
                if now.ok && now.cost ?? 0 <= max(0.35, out.cost ?? 0) { out = now } else { misses += 1 }
            }
        }
        var grown = tower ? out.o.most : out.o.h
        while !out.ok { out = lay(end, out.crew) { if tower { $0.most = grown } else { $0.h = grown } }; grown = Int((Double(grown) * 1.12).rounded(.up)) }
        return out
    }
}
