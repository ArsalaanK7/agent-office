// Does everything layout.mjs did, in Swift, and says where the two differ: see run.sh.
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
        let words: [Any] = [g.id, g.kind.rawValue, g.room ?? "", g.provider ?? "", g.name ?? "", g.inner ?? "", g.text], rest: [Any] = [g.more, g.bare, g.button, g.center, g.n, g.x, g.y, g.w, g.h]
        return words + rest
    }
    return d
}
func plain(_ s: Seats) -> [String: Any] {
    func team(_ t: Team) -> [String: Any] { ["id": t.id, "boss": t.boss, "helpers": t.helpers, "hot": t.hot, "load": t.load, "look": t.look] }
    func folder(_ f: FolderSeats) -> [String: Any] { ["id": f.id, "provider": f.provider ?? NSNull(), "name": f.name, "teams": f.teams.map(team)] }
    func room(_ r: RoomSeats) -> [String: Any] { ["id": r.id, "provider": r.provider ?? NSNull(), "name": r.name ?? "", "folders": r.folders.map(folder)] }
    return ["rooms": s.rooms.map(room), "meetings": s.meetings.map { ["id": $0.id, "people": $0.people, "hot": $0.hot] as [String: Any] }, "rest": s.rest.map { ["id": $0.id, "name": $0.name, "people": $0.people] as [String: Any] }]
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

@main @MainActor enum Check {
    static func main() throws {
        let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])), web = URL(fileURLWithPath: CommandLine.arguments[2])
        let input = try JSONDecoder().decode(Input.self, from: data), all = (try JSONSerialization.jsonObject(with: data) as! [String: Any])["cases"] as! [[String: Any]]
        var themes: [String: ThemeFile] = [:], wrong = try news(), layouts = 0, spent = 0.0, slowest = (0.0, 0.0, "")
        for (n, c) in input.cases.enumerated() {
            if themes[c.theme] == nil { themes[c.theme] = try JSONDecoder().decode(ThemeFile.self, from: Data(contentsOf: web.appendingPathComponent("themes/\(c.theme)/theme.json"))) }
            let t = themes[c.theme]!, isTower = c.world == "tower", seating = Seating(), right = all[n]["out"] as! [[String: Any]]
            var last: Geometry.Picture?, was = "", stays: [String: Int]?
            for (i, step) in c.steps.enumerated() {
                let at = "case \(n) step \(i) (\(c.theme), \(c.world), \(Int(c.px))x\(Int(c.py)), \(step.agents.count) agents, \(c.groupBy) \(c.split), \(step.big ?? "everyone"))"
                let seats = seating.arrange(step.agents, input.providers, groupBy: c.groupBy, split: c.split), big = step.big ?? "", one = big.isEmpty ? nil : only(seats, big), from = Date()
                let now = Geometry.fit(isTower ? Geometry.tower : Geometry.office, one ?? seats, Double(t.scale), step: c.step, all: one != nil, last: was == big ? last : nil, was: one == nil ? stays : nil, Geometry.setup(t, tower: isTower, c.px, c.py))
                let ms = Date().timeIntervalSince(from) * 1000
                spent += ms; layouts += 1
                if ms > slowest.0 { slowest = (ms, right[i]["ms"] as! Double, at) }
                (last, was) = (now, big)
                if one == nil && isTower { stays = now.stays }
                if let d = differs(right[i]["seats"]!, plain(seats), "seats") ?? differs(right[i]["order"]!, roll(seats), "roll") ?? differs(right[i]["lay"]!, flat(now), "layout") { wrong += 1; if wrong <= 12 { print("\(at)\n    \(d)") } }
            }
        }
        print("\(layouts) layouts, \(wrong) differ, \(Int(spent)) ms in Swift. Slowest \(Int(slowest.0)) ms (\(Int(slowest.1)) in JavaScript): \(slowest.2)")
        exit(wrong == 0 ? 0 : 1)
    }
}
