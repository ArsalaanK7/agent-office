// What the state means, without any view: words, and what the user can do to an agent.
import Foundation

func plural(_ n: Int, _ one: String, _ many: String? = nil) -> String { "\(n) \(n == 1 ? one : many ?? one + "s")" }
func lastPart(_ path: String) -> String { path.split(separator: "/").last.map(String.init) ?? path }
// 1234567 -> "1.2M"
func count(_ n: Double) -> String {
    let steps: [(Double, String)] = [(1e9, "B"), (1e6, "M"), (1e3, "K")]
    for (i, (size, mark)) in steps.enumerated() where n >= size * (i == steps.count - 1 ? 0.99995 : 0.99995) {
        let v = (n / size * 10).rounded() / 10
        return (v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v)) + mark
    }
    return String(Int(n.rounded()))
}

private let clock: DateFormatter = { let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("jmm"); return f }()
private let day: DateFormatter = { let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("EEEdMMM"); return f }()
private let full: DateFormatter = { let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("dMMMy"); return f }()
private let ahead: DateFormatter = { let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("EEEdMMMjmm"); return f }()
private let soon: DateFormatter = { let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("EEEjmm"); return f }()
func when(_ ms: Double, now: Date = Date()) -> String {
    let t = Date(timeIntervalSince1970: ms / 1000), c = Calendar.current, days = c.dateComponents([.day], from: c.startOfDay(for: t), to: c.startOfDay(for: now)).day ?? 0
    if now.timeIntervalSince(t) < 60 { return "Just now" }
    if days == 0 { return clock.string(from: t) }
    if days == 1 { return "Yesterday, \(clock.string(from: t))" }
    return (days < 200 ? day : full).string(from: t)
}
let EVERY: [(id: String, label: String)] = [("", "Never"), ("day", "Every day"), ("weekdays", "Weekdays"), ("week", "Every week")]
// A time still to come: "tomorrow, 09:00".
func comes(_ ms: Double) -> String {
    let t = Date(timeIntervalSince1970: ms / 1000), c = Calendar.current
    return c.isDateInToday(t) ? "today, \(clock.string(from: t))" : c.isDateInTomorrow(t) ? "tomorrow, \(clock.string(from: t))" : ahead.string(from: t)
}
func resets(_ ms: Double, now: Date = Date()) -> String {
    let t = Date(timeIntervalSince1970: ms / 1000), left = t.timeIntervalSince(now)
    return left <= 0 ? "" : "resets \((left < 6 * 86400 ? soon : day).string(from: t))"
}

let STATUS = ["working": "Working", "thinking": "Thinking", "question": "Has a question", "input": "Waiting for your input", "alert": "Needs your OK", "done": "Done", "idle": "Resting", "error": "Hit an error"]
extension Agent {
    var asks: Bool { ["question", "input", "alert"].contains(status) }
    var waits: Bool { asks || status == "error" }
    var isBusy: Bool { status == "working" || status == "thinking" }
    var may: Can { can ?? Can() }
    // What to call someone: the name of the chat, or for an employee its job.
    var title: String { [parentId != nil ? role : name, name, label].first { !$0.isEmpty } ?? "" }
    var statusText: String { ["usage": "Out of usage", "context": "Context is full"][limit ?? ""] ?? STATUS[status] ?? status }
    var described: String { [title, label, project, (step.isEmpty ? statusText.lowercased() : step) + (mcp.isEmpty ? "" : ", using \(mcp) (MCP)"), pr == "changes" ? "changes requested on its pull request" : ""].filter { !$0.isEmpty }.joined(separator: ", ") }
    // "Reviewer, Gemini 3 Pro via Copilot CLI", with the maker's name only where the model is not known
    var runs: String {
        let who = modelLabel.isEmpty ? from : modelLabel
        return [role != "Manager" && parentId == nil ? role : "", who.isEmpty ? "Via \(via)" : "\(who) via \(via)"].filter { !$0.isEmpty }.joined(separator: ", ")
    }
    var contextUsed: Int? { guard let c = used?.context, let w = used?.window, c > 0, w > 0 else { return nil }; return min(100, Int((c / w * 100).rounded())) }
}
// "1.2M tokens, 3 premium requests" from whatever a tool can tell about one chat.
func usedText(_ u: Used?, context: Bool = true) -> String {
    guard let u, let tokens = u.tokens, tokens > 0 else { return "" }
    var out = ["\(count(tokens)) tokens"]
    if context, let c = u.context, c > 0 { out.append(u.window ?? 0 > 0 ? "context \(min(100, Int((c / u.window! * 100).rounded())))% full" : "\(count(c)) in context") }
    if let r = u.requests, r > 0 { out.append("\(Int(r)) premium \(r == 1 ? "request" : "requests")") }
    if let c = u.cost, c > 0 { out.append(String(format: "$%.2f", c)) }
    return out.joined(separator: ", ")
}
func contextLines(_ u: Used?) -> [String] {
    guard let u, let c = u.context, c > 0 else { return ["This tool does not say how full the chat is."] }
    var out = ["\(count(c)) tokens in the chat now"]
    if let w = u.window, w > 0 { out.append("\(count(max(0, w - c))) left of \(count(w))") } else { out.append("Its tool does not say how many fit.") }
    if let at = u.compact, at > 0 { out.append("Auto-compacts at about \(count(at))\(at > c ? ", \(count(at - c)) from now" : ", soon")") }
    else if u.window ?? 0 > 0 { out.append("Its tool does not say when it auto-compacts.") }
    return out
}
// What a review says without the fixed last line that the engine reads.
func clean(_ text: String) -> String {
    text.replacingOccurrences(of: #"(?m)\n*^\s*REVIEW: (CLEAN|CHANGES)\s*$"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespacesAndNewlines)
}

// Whether the user should hear about an agent now: it waits for them and did not before, or it has finished. `wants`: the setting.
// Chats in other windows only count when they can be answered from here; whoever types there sees them end.
func isNews(_ was: Agent?, _ now: Agent, _ wants: String, inReview: Bool = false) -> Bool {
    if wants == "off" { return false }
    if now.asks { return (now.owned || now.may.answer) && !(was?.asks == true && was?.ask?.id == now.ask?.id) }
    guard now.owned, now.parentId == nil, let was, was.isBusy || was.asks else { return false }
    return now.status == "error" || (wants == "all" && !now.isBusy && !inReview) // a review goes on by itself after each turn
}

// ---- what the user can do. Nothing that would fail gets a button; `why` says what is missing.
struct TalkButton: Equatable { enum As { case plain, about, pass }; let text: String, when: String, to: String; var how = As.plain }
struct Acts: Equatable { enum Kind { case answer, message, task, none }; var kind: Kind; var label = ""; var buttons: [TalkButton] = []; var can = false; var why = "" }
func actions(_ a: Agent, _ parent: Agent?) -> Acts {
    if a.starting { return Acts(kind: .none) } // a task is on its way to it
    let can = a.may
    var own: [TalkButton] = []
    if a.isBusy || a.asks {
        if can.steer { own.append(TalkButton(text: "Send now", when: "now", to: a.id)) }
        if can.queue { own.append(TalkButton(text: "Send when done", when: "done", to: a.id)) }
    }
    if own.isEmpty && can.send { own.append(TalkButton(text: "Send", when: "now", to: a.id)) }
    // An employee can always be asked about through its manager, also when it takes no messages itself.
    var through: [TalkButton] = []
    if let parent {
        let boss = parent.may, when = parent.isBusy || parent.asks ? (boss.steer ? "now" : boss.queue ? "done" : "") : boss.send ? "now" : ""
        if !when.isEmpty {
            through.append(TalkButton(text: "Ask its manager", when: when, to: parent.id, how: .about))
            if own.isEmpty { through.append(TalkButton(text: "Pass on to it", when: when, to: parent.id, how: .pass)) }
        }
    }
    let buttons = own + through, label = a.isBusy || parent != nil ? "Message" : "Next message"
    // While it waits, there is always a way to say something else than an answer.
    if a.asks && a.ask != nil {
        if can.answer { return Acts(kind: .answer, buttons: buttons) }
        return Acts(kind: buttons.isEmpty ? .none : .message, label: label, buttons: buttons, why: a.why.isEmpty ? "Answer this one in its own chat." : a.why)
    }
    // A manager with nothing to do gets a task. If it cannot take one, a new agent can do it instead.
    if parent == nil && !a.isBusy && !a.asks { return Acts(kind: .task, can: can.send, why: can.send ? "" : a.why.isEmpty ? "It cannot take messages from here." : a.why) }
    if !buttons.isEmpty { return Acts(kind: .message, label: label, buttons: buttons, why: a.asks ? (a.why.isEmpty ? "It waits for something its tool did not pass on. Open its chat to see it." : a.why) : "") }
    return Acts(kind: .none, why: [a.why, parent?.why ?? "", "It cannot take messages from here."].first { !$0.isEmpty }!)
}

// ---- models
struct PickItem: Identifiable, Equatable { var id: String, label: String, quiet = "", group = ""; var route: Route? = nil }
// A model's file is the least memory it takes; a long chat takes more.
private func onMac(_ m: Model, _ way: String) -> String { m.size.map { String(format: "On this Mac, needs %.1f GB+ of RAM", $0 / 1e9) } ?? "On this Mac, via \(way)" }
// Everything the model picker can offer: one entry per model and way to run it, only what works on this Mac now.
func modelEntries(_ state: OfficeState, _ order: [String], only: String? = nil, using: [Route] = []) -> [PickItem] {
    var out: [PickItem] = []
    for id in order where only == nil || only == id {
        guard let p = state.providers.first(where: { $0.id == id }) else { continue }
        for o in p.options where o.ready {
            func entry(_ model: String, _ label: String, _ local: Model? = nil) {
                let r = Route(provider: p.id, harness: o.harness, account: o.account, model: model)
                out.append(PickItem(id: r.id, label: label, quiet: local.map { onMac($0, o.label) } ?? "via \(o.label)", group: p.label, route: r))
            }
            // What the tool picks by itself could be a model that is switched off.
            let plain = Route(provider: p.id, harness: o.harness, account: o.account)
            if o.models.isEmpty || (!o.models.contains { $0.off || $0.id == "auto" } && using.contains { $0.id == plain.id }) { entry("", "\(o.label) auto") }
            for m in o.models where !m.off { entry(m.id, m.id == "auto" ? "\(o.label) auto" : m.label, m.local ? m : nil) }
        }
    }
    return out
}
// What a saved choice is called, and why it does not work if it does not.
func readRoute(_ state: OfficeState, _ r: Route?) -> (item: PickItem, why: String)? {
    guard let r, !r.harness.isEmpty else { return nil }
    let o = state.providers.first { $0.id == r.provider }?.options.first { $0.id == r.wayId }, m = o?.models.first { $0.id == r.model }, way = o?.label ?? r.harness
    let label = r.model.isEmpty || r.model == "auto" ? "\(way) auto" : m?.label ?? r.model
    return (PickItem(id: r.id, label: label, quiet: m.flatMap { $0.local ? onMac($0, way) : nil } ?? "via \(way)", route: r), o?.ready == true ? "" : o.map { $0.why }.flatMap { $0.isEmpty ? nil : $0 } ?? "It is not set up on this Mac any more.")
}

let PHASES: [(id: String, label: String)] = [("dawn", "Dawn"), ("morning", "Morning"), ("afternoon", "Afternoon"), ("dusk", "Dusk"), ("evening", "Evening"), ("night", "Night"), ("latenight", "Late night")]
func phaseAt(_ hour: Int) -> String { hour >= 21 || hour < 1 ? "night" : hour < 5 ? "latenight" : hour < 7 ? "dawn" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : hour < 19 ? "dusk" : "evening" }

// Skills for "/pony": names that start with it first, with or without the plugin's name in front.
func matching(_ items: [Skill], _ typed: String) -> [Skill] {
    let t = typed.lowercased()
    func rank(_ s: Skill) -> Int {
        let n = s.name.lowercased(), short = n.split(separator: ":").last.map(String.init) ?? n
        return short == t ? 0 : short.hasPrefix(t) ? 1 : n.hasPrefix(t) ? 2 : n.contains(t) ? 3 : 9
    }
    return items.map { (rank($0), $0) }.filter { $0.0 < 9 }.sorted { ($0.0, $0.1.name) < ($1.0, $1.1.name) }.prefix(8).map(\.1)
}

// ---- speaking
// What was said before a pause, or typed before it, and what came after.
func spoken(_ before: String, _ now: String) -> String { before.isEmpty || now.isEmpty || before.last!.isWhitespace ? before + now : before + " " + now }
// Keys that work in any app, kept as "9 6144 Control+Option+V": the key, Carbon's sum of the modifiers, and how it is shown.
struct Keys: Equatable {
    var code: Int, mods: Int, label: String
    static let usual = Keys(code: 9, mods: 6144, label: "Control+Option+V")
    var text: String { "\(code) \(mods) \(label)" }
    init(code: Int, mods: Int, label: String) { (self.code, self.mods, self.label) = (code, mods, label) }
    init?(_ text: String) {
        let p = text.split(separator: " ", maxSplits: 2)
        guard p.count == 3, let code = UInt32(p[0]), let mods = UInt32(p[1]) else { return nil }
        self.init(code: Int(code), mods: Int(mods), label: String(p[2]))
    }
}
