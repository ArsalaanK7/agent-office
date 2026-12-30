// Who sits together: by provider or by project.
// Turns the list of agents into who sits together, by the places the server gave them. Every person, folder and table keeps
// its position in the order for as long as it is there, whatever order the data arrives in; newcomers go to the end.
// rooms = [{ id, provider, name, folders: [{ id, provider, name, teams: [{ id, boss: is the manager at its desk, helpers, hot, load, look }] }] }]
// A room is a provider with a box per folder or, with groupBy 'folder', a project (provider null) with a box per provider (name '')
// or, with split false, one box for all of them (provider null when they differ).
// meetings = [{ id, people, hot }], rest = [{ id, name, people }]; hot = who in the team needs the user, load = how many are busy
import Foundation

struct Team: Equatable { var id: String; var boss = false; var helpers: [String] = []; var hot: [String] = []; var load = 0; var look = 0; var more = 0 } // more: helpers left out because the room is too full
struct FolderSeats: Equatable { var id: String; var name = ""; var provider: String?; var teams: [Team] = [] }
struct RoomSeats: Equatable { var id: String; var name: String?; var provider: String?; var folders: [FolderSeats] = []; var more = 0 } // name: only a project's room has one
struct TableSeats: Equatable { var id: String; var people: [String] = []; var hot: [String] = [] }
struct SofaSeats: Equatable { var id: String; var name = ""; var people: [String] = []; var more = 0 }
struct Seats: Equatable { var rooms: [RoomSeats] = []; var meetings: [TableSeats] = []; var rest: [SofaSeats] = []; var tables = 0 } // tables: how many meetings were left out

extension Sequence {
    // JavaScript's sort keeps equals in their order, and Swift does not promise to.
    func ranked<T: Comparable>(_ by: (Element) -> T) -> [Element] { enumerated().map { ($0.offset, by($0.element), $0.element) }.sorted { $0.1 != $1.1 ? $0.1 < $1.1 : $0.0 < $1.0 }.map(\.2) }
}

// Every person, folder and table keeps its position for as long as it is there; newcomers go to the end.
@MainActor final class Seating {
    private var since: [String: Int] = [:]
    private var next = 0

    // Things by id, with their place in the order.
    private struct Kept<T> {
        var index: [String: Int] = [:], list: [(n: Int, it: T)] = []
        var inOrder: [T] { list.sorted { $0.n < $1.n }.map(\.it) }
        mutating func at(_ id: String, _ make: () -> (Int, T)) -> Int {
            if let i = index[id] { return i }
            let (n, it) = make()
            list.append((n, it)); index[id] = list.count - 1
            return list.count - 1
        }
    }
    private struct T { var team: Team; var helpers: [(n: Int, id: String)] = [] }
    private struct F { var folder: FolderSeats; var teams = Kept<T>() }
    private struct R { var room: RoomSeats; var folders = Kept<F>() }
    private struct P<X> { var it: X; var people: [(n: Int, id: String)] = [] }

    func arrange(_ agents: [Agent], _ order: [String], groupBy: String, split: Bool) -> Seats {
        let byId = Dictionary(agents.map { ($0.id, $0) }, uniquingKeysWith: { $1 })
        var here = Set<String>()
        func seat(_ key: String) -> Int {
            here.insert(key)
            if let n = since[key] { return n }
            since[key] = next; next += 1
            return next - 1
        }
        func root(_ a: Agent) -> Agent { var a = a; for _ in 0..<9 { guard let p = a.parentId, let up = byId[p] else { break }; a = up }; return a }
        func hash(_ s: String) -> Int { Int(s.unicodeScalars.reduce(UInt32(7)) { ($0 &* 31) &+ $1.value } % 9973) }
        var rooms = Kept<R>(), tables = Kept<P<TableSeats>>(), sofas = Kept<P<SofaSeats>>()
        for a in agents.sorted(by: { $0.startedAt != $1.startedAt ? $0.startedAt < $1.startedAt : $0.id < $1.id }) {
            let boss = root(a), mine = a.id == boss.id, place = boss.folder ?? ""
            if a.place == "meeting" {
                let id = a.table ?? "", i = tables.at(id) { (seat("table \(id)"), P(it: TableSeats(id: id))) }
                tables.list[i].it.people.append((seat("at table \(a.id)") - (mine ? 1_000_000_000 : 0), a.id)) // managers sit first
                if a.waits { tables.list[i].it.it.hot.append(a.id) }
            } else if mine && a.place == "break" {
                let i = sofas.at(place) { (seat("sofas \(place)"), P(it: SofaSeats(id: place, name: a.project))) }
                sofas.list[i].it.people.append((seat("rest \(a.id)"), a.id))
            } else {
                let provider = order.contains(boss.provider) ? boss.provider : "other", project = groupBy == "folder", key = project ? "folder:\(place)" : provider
                let r = rooms.at(key) { (seat("room \(key)"), R(room: RoomSeats(id: key, name: project ? (!place.isEmpty && !boss.project.isEmpty ? boss.project : "No folder") : nil, provider: project ? nil : provider))) }
                let box = "\(project && !split ? "all" : provider) \(place)" // everybody of a project together, or a box per provider
                let f = rooms.list[r].it.folders.at(box) { (seat("folder \(box)"), F(folder: FolderSeats(id: box, name: project ? "" : boss.project, provider: provider))) }
                if rooms.list[r].it.folders.list[f].it.folder.provider != provider { rooms.list[r].it.folders.list[f].it.folder.provider = nil }
                let t = rooms.list[r].it.folders.list[f].it.teams.at(boss.id) { (seat("team \(boss.id)"), T(team: Team(id: boss.id, look: hash(boss.id)))) }
                let n = mine ? 0 : seat("helper \(a.id)")
                func change(_ x: inout T) {
                    if mine { x.team.boss = true } else { x.helpers.append((n, a.id)) }
                    if a.waits { x.team.hot.append(a.id) }
                    if a.isBusy { x.team.load += 1 }
                }
                change(&rooms.list[r].it.folders.list[f].it.teams.list[t].it)
            }
        }
        since = since.filter { here.contains($0.key) }
        func ids(_ l: [(n: Int, id: String)]) -> [String] { l.sorted { $0.n < $1.n }.map(\.id) }
        func place(_ p: String?) -> Int { p.map { order.firstIndex(of: $0) ?? ($0 == "other" ? order.count : -1) } ?? 0 }
        return Seats(
            rooms: rooms.inOrder.ranked { place($0.room.provider) }.map { r in
                var room = r.room
                let folders = r.folders.inOrder
                room.folders = (room.provider != nil ? folders : folders.ranked { place($0.folder.provider) }).map { f in
                    var folder = f.folder
                    folder.teams = f.teams.inOrder.map { var t = $0.team; t.helpers = ids($0.helpers); return t }
                    return folder
                }
                return room
            },
            meetings: tables.inOrder.map { var t = $0.it; t.people = ids($0.people); return t },
            rest: sofas.inOrder.map { var s = $0.it; s.people = ids($0.people); return s })
    }
}

func teamsOf(_ seats: Seats) -> [Team] { seats.rooms.flatMap { $0.folders.flatMap(\.teams) } }
// Everyone in the order they are seated.
func roll(_ seats: Seats) -> [String] { teamsOf(seats).flatMap { ($0.boss ? [$0.id] : []) + $0.helpers } + seats.meetings.flatMap(\.people) + seats.rest.flatMap(\.people) }
// The same crew with only one room in it, for the maximised view. Nil when that room is empty now.
func only(_ seats: Seats, _ id: String) -> Seats? {
    if id == "break" { return seats.rest.isEmpty ? nil : Seats(rest: seats.rest) }
    if id == "meeting" { return seats.meetings.isEmpty ? nil : Seats(meetings: seats.meetings) }
    let rooms = seats.rooms.filter { $0.id == id }
    return rooms.isEmpty ? nil : Seats(rooms: rooms)
}
