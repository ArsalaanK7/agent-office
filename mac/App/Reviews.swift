// One agent looks at another one's changes: starting that, following its rounds, and what came out of it.
import SwiftUI

extension Store {
    private var reviews: [Review] { state?.reviews ?? [] }
    private func isFree(_ a: Agent) -> Bool { a.parentId == nil && a.git != nil && a.folder != nil && !reviews.contains { $0.isGoing && [$0.developerId, $0.reviewerId].contains(a.id) } }
    func canReview(_ a: Agent) -> Bool { isFree(a) && !a.gone && a.role != "Reviewer" }
    var toReview: [Agent] { agents.filter { isFree($0) && $0.role != "Reviewer" }.sorted { $0.project < $1.project } }
    var anyoneToReview: Bool { !toReview.isEmpty }
    // Who else could review it: the engine only takes one with nothing to do.
    func reviewers(of a: Agent) -> [Agent] { agents.filter { $0.id != a.id && isFree($0) && $0.folder == a.folder && $0.may.send && !$0.isBusy && !$0.asks } }
    // What the Agents page lists: what is going on, and results nobody has looked after yet.
    var openReviews: [Review] { reviews.filter { $0.isGoing || !putAway.contains($0.id) } }
    fileprivate func putAway(_ r: Review) { putAway = Array((putAway + [r.id]).suffix(200)); prefs["reviews", [String]()] = putAway }
    fileprivate func latestReview(_ a: Agent) -> Review? { reviews.last { $0.developerId == a.id || ($0.isGoing && $0.reviewerId == a.id) } }
    // The result can go to the one who made the changes.
    fileprivate func isSendable(_ r: Review) -> Bool { !r.isGoing && r.status != "clean" && r.steps.last?.kind == "review" && !putAway.contains(r.id) && agent(r.developerId) != nil }
    fileprivate func sendOn(_ r: Review) {
        guard let a = agent(r.developerId), let last = r.steps.last else { return }
        let text = "Please look at this review of your changes and fix what is right in it:\n\n\(clean(last.text))"
        Task { if await run(a.id, "message", ["text": text, "when": a.isBusy && !a.may.steer ? "done" : "now"], done: "The review is with \(a.title).") { putAway(r) } }
    }

    func reviewTitle(_ r: Review) -> String { agent(r.developerId)?.title ?? "Review" }
    // A reviewer made for this is named after the work already, so its model says more.
    fileprivate func reviewNames(_ r: Review) -> (dev: String, by: String) {
        let by = agent(r.reviewerId)
        return (agent(r.developerId)?.title ?? "The developer", by.map { $0.role == "Reviewer" ? $0.modelLabel.isEmpty ? $0.label : $0.modelLabel : $0.title } ?? "The reviewer")
    }
    func reviewSay(_ r: Review) -> String {
        let (dev, by) = reviewNames(r), why = { (else_: String) in r.why.isEmpty ? else_ : r.why }
        return switch r.status {
        case "reviewing": "\(by) is reviewing."
        case "fixing": "\(dev) is fixing what the review found."
        case "paused": why("It waits for an answer from you.")
        case "clean": "Nothing left to fix."
        case "stopped": why("It was stopped.")
        case "finished": why(r.rounds == 1 ? "The review is ready." : "All rounds are done.")
        default: r.status
        }
    }
    func reviewRounds(_ r: Review) -> String { r.isGoing ? "Round \(r.round) of \(r.rounds)" : plural(r.steps.filter { $0.kind == "review" }.count, "round") }
}

// ---- starting one
struct ReviewSheet: View {
    @Environment(Store.self) var store
    let agent: String?
    private struct Made: Decodable { let id: String }
    @State private var who: String?
    @State private var by: String?
    @State private var kind = "new"
    @State private var route: Route?
    @State private var skill = ""
    @State private var rounds = 1
    @State private var skills: [Skill] = []
    @State private var status = ""
    @State private var bad = false
    @State private var sending = false
    private let plain = PickItem(id: "", label: "Built-in review", quiet: "Its text is under Settings, Instructions")

    private func item(_ a: Agent) -> PickItem { PickItem(id: a.id, label: a.title, quiet: a.label + (a.git.map { ", on \($0.branch)" } ?? ""), group: a.project) }
    private func entry(_ s: Skill) -> PickItem { PickItem(id: s.id, label: s.name, quiet: s.description, group: isReview(s) ? "Review skills" : "Other skills") }
    private func isReview(_ s: Skill) -> Bool { s.name.range(of: "review", options: .caseInsensitive) != nil }
    var body: some View {
        let a = store.agent(who), able = a.map(store.reviewers) ?? [], here = store.toReview, new = kind == "new", harness = new ? route?.harness : store.agent(by)?.harness, chosen = skills.first { $0.id == skill }
        VStack(alignment: .leading, spacing: 0) {
            SheetHead(title: "Start a review")
            Capped(most: 560) {
                VStack(alignment: .leading, spacing: 24) {
                    SearchPicker(name: "Who is reviewed", search: "Search agents", current: a.map(item), empty: here.isEmpty ? "No agent works in a git folder right now" : "Pick an agent", items: { here.map(item) }) { pick($0.id) }.disabled(here.isEmpty).field("Whose changes")
                    VStack(alignment: .leading, spacing: 8) {
                        Choices(label: "Who reviews", options: [Choice(id: "new", label: "A new agent"), Choice(id: "here", label: "Someone who is here", off: a == nil ? "Pick who is reviewed first." : able.isEmpty ? "Nobody else in \(a!.project) is free." : "")], value: kind) { kind = $0; if $0 == "here" && by == nil { by = able.first?.id } }
                        if let a, able.isEmpty { Hint("Nobody else in \(a.project) is free right now, so a new agent reviews.") }
                        if new { ModelPicker(name: "Model for the review", route: route) { route = $0.route } } else { SearchPicker(name: "Who reviews", search: "Search agents", current: store.agent(by).map(item), empty: "Pick an agent", items: { able.map(item) }) { by = $0.id } }
                        if let harness, !(new ? store.harness(harness)?.readOnly ?? false : store.agent(by)?.may.readOnly ?? false) { Hint("It is only asked to change nothing. Its tool cannot be stopped from doing it.") }
                    }.field("Who reviews")
                    VStack(alignment: .leading, spacing: 8) {
                        SearchPicker(name: "How to review", search: "Search skills", current: chosen.map(entry) ?? plain, empty: "", items: { [plain] + skills.sorted { (isReview($0) ? 0 : 1, $0.name) < (isReview($1) ? 0 : 1, $1.name) }.map(entry) }) { skill = $0.id }
                        if let chosen, let harness, !chosen.harnesses.contains(harness) { Hint("\(store.harness(harness)?.label ?? "It") does not have this skill, so its text goes into the review prompt.") }
                    }.field("How")
                    VStack(alignment: .leading, spacing: 8) {
                        Choices(label: "Rounds", options: (1...5).map { Choice(id: "\($0)", label: "\($0)") }, value: "\(rounds)") { rounds = Int($0)! }
                        Hint("In each round the reviewer looks at the changes. If it finds something and rounds are left, the other one fixes it.")
                    }.field("Rounds")
                }.padding(EdgeInsets(top: 8, leading: 20, bottom: 20, trailing: 20))
            }
            VStack(alignment: .leading, spacing: 10) {
                Text(rounds == 1 ? "One agent turn. Nothing is sent on by itself: you read the review first." : "Up to \(mostTurns(rounds)) agent turns. It ends early when a review finds nothing.").font(reading(16)).fixedSize(horizontal: false, vertical: true)
                Outcome(status, bad: bad)
                HStack(spacing: 12) {
                    Button("Start review") { start() }.buttonStyle(.go).keyboardShortcut(.defaultAction).disabled(sending)
                    Button("Cancel") { store.sheet = nil }.buttonStyle(.pixel).keyboardShortcut(.cancelAction)
                }
            }.padding(EdgeInsets(top: 14, leading: 20, bottom: 20, trailing: 20)).frame(maxWidth: .infinity, alignment: .leading).overlay(alignment: .top) { Color(store.theme.panel2).frame(height: 2) }
        }.frame(width: 620)
            .onAppear {
                who = here.contains { $0.id == agent } ? agent : here.count == 1 ? here[0].id : nil
                skill = store.settings.review?.skill ?? "" // the engine remembers the last one
                let last = Self.last(store), all = store.state.map { modelEntries($0, store.order, using: [last] + store.routes) } ?? []
                route = [last, store.route(of: store.agent(who)?.provider ?? store.settings.provider)].compactMap { $0 }.lazy.compactMap { r in all.first { $0.id == r.id }?.route }.first
            }
            .task(id: store.agent(who)?.folder) { // which skills there are depends on the project
                skills = await store.skills(in: store.agent(who)?.folder)
                if !skill.isEmpty && !skills.contains(where: { $0.id == skill }) { skill = "" }
            }
    }
    private static func last(_ store: Store) -> Route { let r = store.prefs["reviewRoute", [String: String]()]; return Route(provider: r["provider"] ?? "", harness: r["harness"] ?? "", account: r["account"] ?? "", model: r["model"] ?? "") }
    private func pick(_ id: String) { who = id; by = nil; if store.agent(id).map({ store.reviewers(of: $0).isEmpty }) ?? true { kind = "new" } }
    private func tell(_ text: String, bad: Bool = false) { status = text; self.bad = bad }
    private func start() {
        guard !sending, let api = store.api else { return }
        guard let who, store.agent(who) != nil else { return tell("Pick who is reviewed first.", bad: true) }
        var body: [String: Any] = ["developerId": who, "rounds": rounds]
        if kind == "new" { guard let route else { return tell("Pick who reviews first.", bad: true) }; body["new"] = route.json } else { guard let by else { return tell("Pick who reviews first.", bad: true) }; body["reviewerId"] = by }
        if !skill.isEmpty { body["skill"] = skill }
        sending = true
        tell("Starting")
        Task {
            do {
                let made = try await api.post(Made.self, "/reviews", body)
                if kind == "new", let route { store.prefs["reviewRoute", [String: String]()] = route.json as? [String: String] ?? [:] }
                store.sheet = nil
                store.reviewWhenHere(made.id)
            } catch { tell(error.localizedDescription, bad: true) }
            sending = false
        }
    }
}

// ---- the rounds so far
struct RoundsSheet: View {
    @Environment(Store.self) var store
    let id: String
    @State private var failed = ""
    @State private var stopping = false
    var body: some View {
        if let r = store.review(id) {
            let t = store.theme!, (dev, by) = store.reviewNames(r), waiting = [r.reviewerId, r.developerId].compactMap { store.agent($0) }.first { $0.asks }, sendable = store.isSendable(r)
            VStack(alignment: .leading, spacing: 0) {
                SheetHead(title: "Review of \(dev)")
                Text("\(r.rounds > 1 || r.isGoing ? "Round \(r.round) of \(r.rounds). " : "")\(store.reviewSay(r))").font(reading(16)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled).padding(EdgeInsets(top: 0, leading: 20, bottom: 12, trailing: 20))
                Capped(most: 520) {
                    VStack(alignment: .leading, spacing: 24) {
                        if r.steps.isEmpty { Hint("The first review is not finished yet.") }
                        ForEach(Array(r.steps.enumerated()), id: \.offset) { i, s in
                            let mine = s.kind == "review", n = r.steps[...i].filter { $0.kind == "review" }.count
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .firstTextBaseline, spacing: 12) { Text(mine ? "Round \(n), \(by) reviewed" : "Then \(dev) fixed").font(reading(15, .semibold)); if s.at > 0 { Text(when(s.at)).font(reading(13)).foregroundStyle(Color(t.muted)) } }
                                Prose(clean(s.text), size: 15, place: store.place(of: store.agent(r.developerId)))
                            }.frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }.padding(.horizontal, 20).padding(.bottom, 20)
                }
                if sendable || waiting != nil || r.isGoing || !failed.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Outcome(failed, bad: true)
                        HStack(spacing: 12) {
                            if sendable { Button("Send to \(dev)") { store.sheet = nil; store.sendOn(r) }.buttonStyle(.go) }
                            if let waiting { Button("Answer \(waiting.title)") { store.sheet = nil; store.go(waiting.id) }.buttonStyle(.go) }
                            if r.isGoing { Button("Stop the review") { stop() }.buttonStyle(.pixel).disabled(stopping) }
                        }
                    }.padding(EdgeInsets(top: 14, leading: 20, bottom: 20, trailing: 20)).frame(maxWidth: .infinity, alignment: .leading).overlay(alignment: .top) { Color(t.panel2).frame(height: 2) }
                }
            }.frame(width: 620)
        } else { Color.clear.frame(width: 620, height: 80).onAppear { store.sheet = nil } }
    }
    private func stop() {
        stopping = true
        Task { do { try await store.api?.call("POST", "/reviews/\(API.part(id))/stop"); failed = "" } catch { failed = error.localizedDescription }; stopping = false }
    }
}

// ---- the result, with the agent that was reviewed. Shows nothing when there is none.
struct ReviewCard: View {
    @Environment(Store.self) var store
    let agent: Agent
    var body: some View {
        if let r = store.latestReview(agent), r.isGoing || !store.putAway.contains(r.id) {
            let ready = store.isSendable(r)
            Framed(label: r.isGoing ? "Review, round \(r.round) of \(r.rounds)" : "Review") {
                if ready { Capped(most: 190) { Prose(clean(r.steps.last!.text), size: 15, place: store.place(of: store.agent(r.developerId))) } } else { Text(linked(store.reviewSay(r))).font(reading(16)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled) }
                ViewThatFits(in: .horizontal) { HStack(spacing: 12) { buttons(r, ready) }; VStack(alignment: .leading, spacing: 10) { buttons(r, ready) } }
            }
        }
    }
    @ViewBuilder private func buttons(_ r: Review, _ ready: Bool) -> some View {
        if ready { Button("Send to \(agent.title)") { store.sendOn(r) }.buttonStyle(.go) }
        if r.isGoing || r.steps.count > 1 || !ready { Button(r.steps.isEmpty ? "Show it" : "Show the rounds") { store.sheet = .rounds(r.id) }.buttonStyle(.pixel) }
        if !r.isGoing { Button("Put away") { store.putAway(r) }.buttonStyle(.quiet) }
    }
}
