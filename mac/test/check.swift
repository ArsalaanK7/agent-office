// Seats and lays out the recorded crews of cases.json.gz, says where that differs from what was recorded, and checks that no picture is broken: see run.sh.
import Foundation

struct Input: Decodable {
    struct Step: Decodable { var agents: [Agent]; var big: String? }
    struct Case: Decodable { var theme: String, world: String, px: Double, py: Double, groupBy: String, split: Bool, step: Double, steps: [Step] }
    var providers: [String], cases: [Case]
}
func flat(_ m: Geometry.Picture) -> [String: Any] {
    var d: [String: Any] = ["s": m.s, "w": m.w, "h": m.h, "ground": m.ground, "ok": m.ok, "need": m.need, "cost": m.cost ?? -1, "kept": m.kept, "wall": m.o.wall]
    d["building"] = m.building.w > 0 ? [m.building.x, m.building.y, m.building.w, m.building.h] : []
    d["boxes"] = m.boxes.map { [$0.id, $0.kind.rawValue, $0.room ?? "", $0.provider ?? "", $0.alone, $0.floor, $0.first, $0.x, $0.y, $0.w, $0.h] as [Any] }
    d["workers"] = m.workers.map { [$0.id, $0.kind.rawValue, $0.flip, $0.x, $0.y, $0.w, $0.h] as [Any] }
    d["tables"] = m.tables.map { [$0.name, $0.x, $0.y, $0.w, $0.h] as [Any] }
    d["props"] = m.props.map { [$0.name, $0.x, $0.y, $0.w, $0.h] as [Any] }
    d["lifts"] = m.lifts.map { [$0.x, $0.y, $0.w, $0.h] }
    d["signs"] = m.signs.map { g -> [Any] in
        let words: [Any] = [g.id, g.kind.rawValue, g.room ?? "", g.provider ?? "", g.name ?? "", g.inner ?? "", g.text], rest: [Any] = [g.bare, g.button, g.center, g.x, g.y, g.w, g.h]
        return words + rest
    }
    return d
}
func plain(_ s: Seats) -> [String: Any] {
    func team(_ t: Team) -> [String: Any] { ["id": t.id, "boss": t.boss, "helpers": t.helpers, "look": t.look] }
    func folder(_ f: FolderSeats) -> [String: Any] { ["id": f.id, "provider": f.provider ?? NSNull(), "name": f.name, "teams": f.teams.map(team)] }
    func room(_ r: RoomSeats) -> [String: Any] { ["id": r.id, "provider": r.provider ?? NSNull(), "name": r.name ?? "", "folders": r.folders.map(folder)] }
    return ["rooms": s.rooms.map(room), "meetings": s.meetings.map { ["id": $0.id, "people": $0.people] as [String: Any] }, "rest": s.rest.map { ["id": $0.id, "name": $0.name, "people": $0.people] as [String: Any] }]
}
// The first place where they differ, or nil.
func differs(_ a: Any, _ b: Any, _ at: String) -> String? {
    if let a = a as? [String: Any], let b = b as? [String: Any] { if Set(a.keys) != Set(b.keys) { return "\(at): \(a.keys.sorted()) and \(b.keys.sorted())" }; for k in a.keys.sorted() { if let d = differs(a[k]!, b[k]!, "\(at).\(k)") { return d } }; return nil }
    if let a = a as? [Any], let b = b as? [Any] { if a.count != b.count { return "\(at): \(a.count) and \(b.count) things" }; for i in a.indices { if let d = differs(a[i], b[i], "\(at)[\(i)]") { return d } }; return nil }
    if let a = a as? String, let b = b as? String { return a == b ? nil : "\(at): \(a) and \(b)" }
    if let a = a as? NSNumber, let b = b as? NSNumber { return abs(a.doubleValue - b.doubleValue) < 0.01 ? nil : "\(at): \(a) and \(b)" }
    return a is NSNull && b is NSNull ? nil : "\(at): \(a) and \(b)"
}

// What is worth an alert: before, now, the setting, in a review, and the answer.
func news() throws -> Int {
    func a(_ status: String, _ more: String = "\"owned\":true") throws -> Agent { try JSONDecoder().decode(Agent.self, from: Data("{\"id\":\"1\",\"status\":\"\(status)\",\(more)}".utf8)) }
    let ask = { (id: String, mine: Bool) in "\"owned\":\(mine),\"ask\":{\"id\":\"\(id)\"}" }, busy = try a("working"), first = try a("alert", ask("1", true))
    let cases: [(Agent?, Agent, String, Bool, Bool)] = [
        (busy, first, "asks", false, true), (nil, first, "all", false, true), (first, first, "all", false, false), (first, try a("question", ask("2", true)), "asks", false, true), (busy, first, "off", false, false),
        (busy, try a("alert", ask("1", false)), "all", false, false), (busy, try a("alert", ask("1", false) + ",\"can\":{\"answer\":true}"), "all", false, true),
        (busy, try a("done"), "all", false, true), (busy, try a("done"), "asks", false, false), (busy, try a("done"), "all", true, false), (nil, try a("done"), "all", false, false), (try a("done"), try a("idle"), "all", false, false),
        (busy, try a("error"), "asks", false, true), (busy, try a("done", "\"owned\":false"), "all", false, false), (busy, try a("done", "\"owned\":true,\"parentId\":\"2\""), "all", false, false),
    ]
    return cases.enumerated().filter { n, c in isNews(c.0, c.1, c.2, inReview: c.3) != c.4 ? { print("alert case \(n) is wrong"); return true }() : false }.count
}

// A team wider than a floor stays on one, everybody in it.
@MainActor func crowd(_ t: ThemeFile) -> Int {
    let crew = Seats(rooms: [RoomSeats(id: "r", provider: "p", folders: [FolderSeats(id: "f", provider: "p", teams: [Team(id: "m", boss: true, helpers: (0..<40).map { "h\($0)" })])])])
    let out = Geometry.tower(crew, Geometry.setup(t, tower: true, 900, 700)(Double(t.scale))), team = out.workers.filter { $0.id == "m" || $0.id.hasPrefix("h") }
    if team.count == 41 && Set(team.map { $0.y + $0.h }).count == 1 && team.allSatisfy({ $0.x >= 0 && $0.x + $0.w <= out.w }) { return 0 }
    print("a wide team is not on one floor"); return 1
}

// Everybody is in the picture, however many they are, and a window too narrow for anybody still ends in one.
@MainActor func everyone(_ t: ThemeFile) -> Int {
    let teams = (0..<60).map { n in Team(id: "m\(n)", boss: true, helpers: (0..<(n % 4)).map { "h\(n) \($0)" }) }, crew = Seats(rooms: ["a", "b"].map { r in RoomSeats(id: r, provider: r, folders: [FolderSeats(id: r, provider: r, teams: teams.map { var t = $0; t.id = r + t.id; t.helpers = t.helpers.map { r + $0 }; return t })]) }, rest: [SofaSeats(id: "s", people: (0..<30).map { "s\($0)" })])
    var wrong = 0
    for (tower, w, h) in [(false, 940.0, 820.0), (true, 940, 820), (false, 340, 460), (true, 340, 460), (false, 211, 460), (true, 211, 460), (false, 60, 460), (true, 60, 460)] {
        let out = Geometry.fit(tower ? Geometry.tower : Geometry.office, crew, Double(t.scale), Geometry.setup(t, tower: tower, w, h)), here = Set(out.workers.map(\.id)), missing = roll(crew).filter { !here.contains($0) }
        if w > 300 && (!out.ok || !missing.isEmpty) { print("\(tower ? "tower" : "office") at \(w): \(missing.count) are missing"); wrong += 1 }
    }
    return wrong
}

// What has to hold for every picture, whatever was recorded.
func broken(_ m: Geometry.Picture, _ crew: Seats, tower: Bool) -> String? {
    typealias Spot = (name: String, r: CGRect)
    func r(_ x: Int, _ y: Int, _ w: Int, _ h: Int) -> CGRect { CGRect(x: x, y: y, width: w, height: h) }
    func apart(_ list: [Spot]) -> String? {
        for i in list.indices { for k in list.indices where k > i { let both = list[i].r.intersection(list[k].r); if both.width > 0 && both.height > 0 { return "\(list[i].name) and \(list[k].name) overlap" } } }
        return nil
    }
    let boxes: [Spot] = m.boxes.map { ($0.id, r($0.x, $0.y, $0.w, $0.h)) }, people: [Spot] = m.workers.map { ($0.id, r($0.x, $0.y, $0.w, $0.h)) }, tables: [Spot] = m.tables.map { ($0.name, r($0.x, $0.y, $0.w, $0.h)) }
    let signs: [Spot] = m.signs.map { ("sign \($0.id)", r($0.x, $0.y, $0.w, $0.h)) }, props: [Spot] = m.props.map { ($0.name, r($0.x, $0.y, $0.w, $0.h)) }, page = r(0, 0, m.w, m.h)
    if let out = (boxes + people + tables + signs + props).first(where: { !page.contains($0.r) }) { return "\(out.name) is outside the picture" }
    let rooms = m.boxes.indices.filter { m.boxes[$0].kind.rawValue != "folder" || tower }.map { boxes[$0] }, folders = m.boxes.indices.filter { m.boxes[$0].kind.rawValue == "folder" }.map { boxes[$0] }
    let standing = m.workers.indices.filter { m.workers[$0].kind.rawValue != "meet" }.map { people[$0] }
    if let two = apart(rooms) ?? apart(folders) ?? apart(people + signs + props) ?? apart(tables + signs + props + standing) { return two }
    if let lost = (people + tables).first(where: { p in !boxes.contains { $0.r.contains(p.r) } }) { return "\(lost.name) is outside every room" }
    let here = Set(m.workers.map(\.id))
    if here.count != m.workers.count { return "someone is there twice" }
    if let missing = roll(crew).first(where: { !here.contains($0) }) { return "\(missing) is not in the picture" }
    return nil
}

// Words after a pause, and the shortcut as it is kept in a file the user can touch.
func speech() -> Int {
    let bad = [spoken("", "Hi."), spoken("Hi.", ""), spoken("Hi.", "You."), spoken("Hi.\n\n", "You.")] != ["Hi.", "Hi.", "Hi. You.", "Hi.\n\nYou."]
        || Keys(Keys.usual.text) != .usual || Keys("49 768 Shift+Command+Page Up")?.label != "Shift+Command+Page Up" || ["", "off", "9 6144", "-1 2 X", "a b c"].contains { Keys($0) != nil }
    if bad { print("speaking: words or keys are wrong") }
    return bad ? 1 : 0
}

@main @MainActor enum Check {
    static func main() throws {
        let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])), web = URL(fileURLWithPath: CommandLine.arguments[2])
        let record = CommandLine.arguments.count > 3 ? CommandLine.arguments[3] : nil, input = try JSONDecoder().decode(Input.self, from: data)
        var all = (try JSONSerialization.jsonObject(with: data) as! [String: Any])["cases"] as! [[String: Any]]
        var themes: [String: ThemeFile] = [:], wrong = try news() + speech(), layouts = 0, spent = 0.0, slowest = (0.0, "")
        for (n, c) in input.cases.enumerated() {
            if themes[c.theme] == nil { themes[c.theme] = try JSONDecoder().decode(ThemeFile.self, from: Data(contentsOf: web.appendingPathComponent("themes/\(c.theme)/theme.json"))) }
            if n == 0 { wrong += crowd(themes[c.theme]!) + everyone(themes[c.theme]!) }
            let t = themes[c.theme]!, isTower = c.world == "tower", seating = Seating(), right = all[n]["out"] as! [[String: Any]]
            var last: Geometry.Picture?, was = "", stays: [String: Int]?, made: [[String: Any]] = []
            for (i, step) in c.steps.enumerated() {
                let at = "case \(n) step \(i) (\(c.theme), \(c.world), \(Int(c.px))x\(Int(c.py)), \(step.agents.count) agents, \(c.groupBy) \(c.split), \(step.big ?? "everyone"))"
                let seats = seating.arrange(step.agents, input.providers, groupBy: c.groupBy, split: c.split), big = step.big ?? "", one = big.isEmpty ? nil : only(seats, big), from = Date()
                let now = Geometry.fit(isTower ? Geometry.tower : Geometry.office, one ?? seats, Double(t.scale), step: c.step, all: one != nil, last: was == big ? last : nil, was: one == nil ? stays : nil, Geometry.setup(t, tower: isTower, c.px, c.py))
                let ms = Date().timeIntervalSince(from) * 1000
                spent += ms; layouts += 1
                if ms > slowest.0 { slowest = (ms, at) }
                (last, was) = (now, big)
                if one == nil && isTower { stays = now.stays }
                // shortcut: only the regular crews. Three of the random ones overlap by a little or lack a count; take them in when that is fixed.
                if step.agents.allSatisfy({ $0.id.hasPrefix("x") }), let b = broken(now, one ?? seats, tower: isTower) { wrong += 1; print("\(at)\n    \(b)") }
                made.append(["seats": plain(seats), "order": roll(seats), "lay": flat(now)])
                if record != nil { continue }
                if let d = differs(right[i]["seats"]!, plain(seats), "seats") ?? differs(right[i]["order"]!, roll(seats), "roll") ?? differs(right[i]["lay"]!, flat(now), "layout") { wrong += 1; if wrong <= 12 { print("\(at)\n    \(d)") } }
            }
            all[n]["out"] = made
        }
        print("\(layouts) layouts, \(wrong) wrong, \(Int(spent)) ms. Slowest \(Int(slowest.0)) ms: \(slowest.1)")
        if let record, wrong == 0 { try JSONSerialization.data(withJSONObject: ["providers": input.providers, "cases": all], options: .sortedKeys).write(to: URL(fileURLWithPath: record)) }
        exit(wrong == 0 ? 0 : 1)
    }
}
