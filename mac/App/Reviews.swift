import SwiftUI
// Stand-ins: see web/review.js.
struct ReviewSheet: View { let agent: String?; var body: some View { Text("Review") } }
struct RoundsSheet: View { let id: String; var body: some View { Text("Rounds") } }
// The result of a review, with the agent that was reviewed. Shows nothing when there is none.
struct ReviewCard: View { let agent: Agent; var body: some View { EmptyView() } }
extension Store {
    func canReview(_ a: Agent) -> Bool { false }
    var anyoneToReview: Bool { false }
    // What the Agents page lists: what is going on, and results nobody has looked after yet.
    var openReviews: [Review] { [] }
    func reviewSay(_ r: Review) -> String { "" }
    func reviewTitle(_ r: Review) -> String { "Review" }
    func reviewRounds(_ r: Review) -> String { "" }
}
