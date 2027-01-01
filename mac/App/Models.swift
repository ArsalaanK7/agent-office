// What the engine says, as it says it (SPEC sections 5 and 11). A field that is missing or null reads as empty.
import Foundation

protocol Blank { static var blank: Self { get } }
extension Bool: Blank { static let blank = false }
extension String: Blank { static let blank = "" }
extension Int: Blank { static let blank = 0 }
extension Double: Blank { static let blank = 0.0 }
extension Array: Blank { static var blank: [Element] { [] } }
extension Dictionary: Blank { static var blank: [Key: Value] { [:] } }

@propertyWrapper struct L<T: Decodable & Equatable & Blank>: Decodable, Equatable {
    var wrappedValue: T
    init(wrappedValue: T) { self.wrappedValue = wrappedValue }
    init(from decoder: Decoder) throws { wrappedValue = (try? decoder.singleValueContainer().decode(T.self)) ?? .blank }
}
extension KeyedDecodingContainer {
    func decode<T>(_ type: L<T>.Type, forKey key: Key) throws -> L<T> { L(wrappedValue: ((try? decodeIfPresent(T.self, forKey: key)) ?? nil) ?? .blank) }
}

struct Ask: Decodable, Equatable {
    struct Option: Decodable, Equatable, Identifiable { let id: String; @L var label: String; @L var description: String }
    let id: String
    @L var kind: String; @L var text: String; @L var detail: String; @L var options: [Option]; @L var allowText: Bool
}
struct Can: Decodable, Equatable {
    @L var steer = false; @L var queue = false; @L var send = false; @L var answer = false; @L var stop = false
    @L var open = false; @L var rename = false; @L var permission = false; @L var readOnly = false; @L var copy = false
}
struct GitInfo: Decodable, Equatable { @L var branch: String; @L var changed: Int; @L var ahead: Int; @L var behind: Int }
struct Used: Decodable, Equatable { var tokens: Double?; var context: Double?; var window: Double?; var compact: Double?; var requests: Double?; var cost: Double? }

struct Images: Decodable, Equatable { @L var count: Int } // what it shows in its chat since the user last wrote

struct PlanItem: Decodable, Equatable { @L var text: String; @L var status: String } // done, now or next

struct Agent: Decodable, Equatable, Identifiable {
    let id: String
    @L var provider: String; @L var label: String; @L var harness: String; @L var account: String; @L var via: String; @L var from: String
    @L var name: String; @L var role: String; var parentId: String?; var folder: String?; @L var project: String
    @L var status: String; @L var place: String; var table: String?
    @L var line: String; @L var said: String; @L var mcp: String; var limit: String?
    @L var step: String; @L var steps: [String]; @L var plan: [PlanItem] // what it is at right now, its latest steps, its own plan
    @L var waiting: [String] // sent to it, not read yet
    var ask: Ask?; var can: Can?; @L var why: String; var permission: String?; var effort: String?; @L var owned: Bool
    @L var model: String; @L var modelLabel: String; @L var level: String; @L var startedAt: Double; @L var updatedAt: Double
    var git: GitInfo?; @L var merged: Double; @L var pr: String; var review: String?; var used: Used?; var images: Images?
    // Only here: a task is on its way to it; it has left while the user was looking.
    @L var starting: Bool; @L var gone: Bool
    @L var pinned: String
}

struct ToolApp: Decodable, Equatable { @L var installed: Bool; @L var label: String; @L var why: String; @L var note: String }
struct AutoMode: Decodable, Equatable { @L var available: Bool; @L var note: String }
struct Harness: Decodable, Equatable, Identifiable {
    let id: String
    @L var label: String; @L var cli: String; @L var installed: Bool; @L var version: String; @L var canStart: Bool; @L var connected: Bool
    @L var needsConnect: Bool; @L var why: String; var app: ToolApp?; var auto: AutoMode?; @L var readOnly: Bool
}
struct Model: Decodable, Equatable, Identifiable { let id: String; @L var label: String; @L var local: Bool; @L var off: Bool; var size: Double? }
struct Way: Decodable, Equatable, Identifiable {
    @L var harness: String; @L var account: String; @L var label: String; @L var ready: Bool; @L var why: String; @L var models: [Model]
    var id: String { "\(harness)|\(account)" }
}
struct Route: Codable, Equatable {
    var provider = "", harness = "", account = "", model = ""
    init(provider: String = "", harness: String = "", account: String = "", model: String = "") { (self.provider, self.harness, self.account, self.model) = (provider, harness, account, model) }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func text(_ k: CodingKeys) -> String { ((try? c.decodeIfPresent(String.self, forKey: k)) ?? nil) ?? "" }
        self.init(provider: text(.provider), harness: text(.harness), account: text(.account), model: text(.model))
    }
    var id: String { harness.isEmpty ? "" : "\(provider)|\(harness)|\(account)|\(model)" }
    var wayId: String { "\(harness)|\(account)" }
    var json: [String: Any] { ["provider": provider, "harness": harness, "account": account, "model": model] }
}
struct Provider: Decodable, Equatable, Identifiable {
    let id: String
    @L var label: String; var route: Route?; @L var options: [Way]
    var isReady: Bool { options.contains { $0.ready } }
}
struct Limit: Decodable, Equatable, Identifiable { @L var label: String; @L var used: Double; @L var resets: Double; var id: String { label } }
struct Plan: Decodable, Equatable, Identifiable { let id: String; @L var provider: String; @L var label: String; @L var plan: String; @L var at: Double; @L var limits: [Limit]; var spent: Double?; @L var today: Double; @L var warnings: [Warning] }
struct Warning: Decodable, Equatable, Identifiable { let id: String; @L var level: String; @L var text: String }
struct ReviewStep: Decodable, Equatable { @L var kind: String; @L var text: String; @L var at: Double }
struct Review: Decodable, Equatable, Identifiable {
    let id: String
    @L var developerId: String; @L var reviewerId: String; @L var skill: String; @L var rounds: Int; @L var round: Int; @L var status: String; @L var why: String; @L var steps: [ReviewStep]; @L var readOnly: Bool
    var isGoing: Bool { ["reviewing", "fixing", "paused"].contains(status) }
}
struct Shortcut: Codable, Equatable, Identifiable { var kind: String, name: String, what: String; var id: String { "\(kind) \(name) \(what)" }; var json: [String: Any] { ["kind": kind, "name": name, "what": what] } }
struct Delegate: Decodable, Equatable { @L var local = false; @L var cheaper = false; @L var elsewhere = false }
struct ReviewChoice: Decodable, Equatable { @L var skill = ""; @L var rounds = 1 }
// What belongs to one project: its test command, its Jenkins job, and where it runs.
struct Cluster: Codable, Equatable {
    var kind: String; var context: String?; var namespace: String?; var environment: String?; var group: String?; var subscription: String?
    var json: [String: Any] { ["kind": kind].merging([("context", context), ("namespace", namespace), ("environment", environment), ("group", group), ("subscription", subscription)].compactMap { k, v in v.map { (k, $0) } }) { a, _ in a } }
}
struct Project: Decodable, Equatable { @L var test = ""; @L var jenkins = ""; var cluster: Cluster? }
extension Project: Blank { static var blank: Project { Project() } }
// The person in the developer room (SPEC section 11). The engine always sends all of it.
struct Developer: Codable, Hashable {
    struct Part: Codable, Hashable { var kind: String, color: String }
    struct Cloth: Codable, Hashable { var kind: String, color: String, second: String }
    var who = "person" // or duck, robot
    var skin = "#c68642", hair = Part(kind: "waves", color: "#2b1b14"), beard = "none", glasses = Part(kind: "none", color: "#1b1626")
    var top = Cloth(kind: "hoodie", color: "#2f7d73", second: "#f6f2e4")
    var bottom = Cloth(kind: "jeans", color: "#3d5a8c", second: "#e0a43a"), shoes = "#f6f2e4"
    var json: Any { (try? JSONSerialization.jsonObject(with: JSONEncoder().encode(self))) ?? [String: Any]() }
}
struct OfficeSettings: Decodable, Equatable {
    @L var provider = ""; @L var folder = ""; @L var theme = ""; @L var world = ""; @L var time = ""; @L var setupDone = false
    @L var openWith: [String: String] = [:]; @L var openIn: [String: String] = [:]; @L var terminal = ""; @L var filesIn = ""; @L var shortcuts: [Shortcut] = []
    @L var sleepMinutes = 1; @L var breakMinutes = 15; @L var restMinutes = 60; @L var permission: [String: String] = [:]; var delegate: Delegate?
    var review: ReviewChoice?; @L var modelsOff: [String] = []
    @L var groupBy = ""; var splitRooms: Bool?; var told: String?; var handoff: String?; var reviewer: String?; var reviewAgain: String?; @L var compactWindow = 0; @L var awake = ""; var awakeScreen: Bool?
    @L var projects: [String: Project] = [:]; var errand: Route?; @L var alerts = ""; @L var macAlerts = false; var developerShown: Bool?
    var developer: Developer?
    @L var cat = "" // empty: ginger
    @L var usage: [String: [String: Int]] = [:] // plan -> day, dayStop, cycle, cycleStop
}
struct Offer: Decodable, Equatable, Identifiable { let id: String; @L var label: String; @L var models: [String] }
struct Delegation: Decodable, Equatable { @L var told = ""; @L var handoff = ""; @L var reviewer = ""; @L var reviewAgain = ""; @L var note = ""; @L var offer: [Offer] = [] }
struct McpServer: Decodable, Equatable, Identifiable { let name: String; @L var what: String; var id: String { name } }
struct Later: Decodable, Equatable, Identifiable { let id: String; @L var task: String; @L var name: String; var folder: String?; @L var at: Double; @L var every: String; @L var error: String; @L var starting: Bool } // a task that starts by the clock
struct Awake: Decodable, Equatable { @L var on = false; @L var by = ""; @L var why = ""; @L var amphetamine = false } // amphetamine: whether it is installed
struct Skill: Decodable, Equatable, Identifiable { let id: String; @L var name: String; @L var description: String; @L var harnesses: [String] }

struct Editor: Decodable, Equatable, Identifiable { let id: String; @L var name: String }

struct OfficeState: Decodable, Equatable {
    var agents: [Agent]
    var harnesses: [Harness]
    var providers: [Provider]
    @L var plans: [Plan]; @L var reviews: [Review]; @L var folders: [String]; @L var recentModels: [Route]
    var settings: OfficeSettings
    var delegation: Delegation?; var cheapest: Route? // the model small jobs go to unless settings.errand says another
    @L var mcp: [McpServer]; @L var editors: [Editor]; @L var notice: String; @L var later: [Later]; var awake: Awake?
}
