// Who sits together. Stand-in until the scene is ported: see makeSeating, only, teamsOf and roll in web/logic.js.
import Foundation

struct Team: Equatable { var id: String; var boss = false; var helpers: [String] = []; var hot: [String] = []; var load = 0; var look = 0 }
struct FolderSeats: Equatable { var id: String; var name = ""; var provider: String?; var teams: [Team] = [] }
struct RoomSeats: Equatable { var id: String; var name: String?; var provider: String?; var folders: [FolderSeats] = [] }
struct TableSeats: Equatable { var id: String; var people: [String] = []; var hot: [String] = [] }
struct SofaSeats: Equatable { var id: String; var name = ""; var people: [String] = [] }
struct Seats: Equatable { var rooms: [RoomSeats] = []; var meetings: [TableSeats] = []; var rest: [SofaSeats] = [] }

@MainActor final class Seating {
    func arrange(_ agents: [Agent], _ order: [String], groupBy: String, split: Bool) -> Seats { Seats() }
}
// Everyone in the order they are seated.
func roll(_ seats: Seats) -> [String] { [] }
