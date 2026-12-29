// What the user did on GitHub in a day or a week. The engine puts it into words by fixed rules, and only when asked.
import AppKit
import SwiftUI

// It outlives the page, so that looking at another one does not lose what was made.
@MainActor @Observable private final class SummaryDesk {
    struct Made: Decodable { @L var login: String; @L var host: String; @L var text: String; @L var notes: [String] }
    static let one = SummaryDesk()
    var days = "today"
    private(set) var made: Made?
    private(set) var at = 0.0
    private(set) var error = ""
    private(set) var busy = false
    func make(_ api: API?) {
        guard let api, !busy else { return }
        busy = true; error = ""; made = nil
        Task {
            do { made = try await api.get(Made.self, "/dev/summary" + API.query(["days": days])); at = Date().timeIntervalSince1970 * 1000 } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

struct SummaryTab: View {
    @Environment(Store.self) var store
    private let desk = SummaryDesk.one
    @State private var copied = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("What you did on GitHub, in all your repositories: pull requests, reviews and pushes. It is put together by fixed rules, without a model.").font(reading(16)).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 18) {
                    Choices(label: "Which days", options: [Choice(id: "today", label: "Today"), Choice(id: "yesterday", label: "Yesterday"), Choice(id: "week", label: "Last 7 days")], value: desk.days) { desk.days = $0 }.fixedSize()
                    Button("Make summary") { copied = false; desk.make(store.api) }.buttonStyle(.go).disabled(desk.busy).fixedSize()
                }
                if desk.busy { Hint("Asking GitHub. A full week can take a little while.") }
                Outcome(desk.error, bad: true)
                if let m = desk.made {
                    Prose(m.text).frame(maxWidth: .infinity, alignment: .leading).padding(16).background(Color(store.theme.bg))
                    HStack(spacing: 12) {
                        Button("Copy") { NSPasteboard.general.clearContents(); copied = NSPasteboard.general.setString(m.text, forType: .string) }.buttonStyle(.pixel)
                        Button("Send to an agent") { store.sheet = .hand(Hand(title: "Send the summary", text: m.text, say: "This is what I did on GitHub. Turn it into a short update for my team.", folder: "")) }.buttonStyle(.pixel)
                        Outcome(copied ? "Copied" : "")
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        Hint("About \(m.login) on \(m.host), the account gh uses. Made \(when(desk.at) == "Just now" ? "just now" : "at \(when(desk.at))").")
                        ForEach(m.notes, id: \.self) { Hint($0) }
                    }
                }
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
