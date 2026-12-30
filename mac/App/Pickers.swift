// Picking a model or a folder.
import SwiftUI

struct ModelPicker: View {
    @Environment(Store.self) var store
    var name = "Model"
    let route: Route?
    var empty = "Choose a model"
    var extra: PickItem? = nil   // a choice on top, such as "Ask me each time"
    var recent = true
    var only: String? = nil      // one provider
    let pick: (PickItem) -> Void
    var body: some View {
        SearchPicker(name: name, search: "Search models", current: store.state.flatMap { readRoute($0, route)?.item }, empty: empty, items: items, pick: pick) { close in
            let missing = store.state?.providers.filter { !$0.isReady }.map(\.label) ?? []
            if only == nil && !missing.isEmpty { Button("Not set up yet: \(missing.joined(separator: ", "))") { close(); store.sheet = .settings("providers") }.buttonStyle(.quiet) }
        }
    }
    private func items() -> [PickItem] {
        guard let s = store.state else { return [] }
        let using = only.map { id in store.provider(id)?.options.map { Route(provider: id, harness: $0.harness, account: $0.account) } ?? [] } ?? store.routes + (route.map { [$0] } ?? [])
        let all = modelEntries(s, store.order, only: only, using: using), top = recent ? s.recentModels.compactMap { r in all.first { $0.id == r.id } } : []
        return (extra.map { [$0] } ?? []) + top.map { var x = $0; x.group = "Recent"; return x } + all
    }
}

// No folder, a recent one, or one picked in Finder.
enum FolderPick: Equatable { case none, last, path(String), unset }
struct FolderPicker: View {
    @Environment(Store.self) var store
    let value: FolderPick
    var last = false             // offers "Last used"
    let pick: (FolderPick) -> Void
    @State private var note = ""
    @State private var asking = false
    private static let none = PickItem(id: " none", label: "No folder", quiet: "It works in an empty folder of its own"), used = PickItem(id: " last", label: "Last used", quiet: "The folder the newest agent works in")
    private static func entry(_ path: String) -> PickItem { PickItem(id: path, label: lastPart(path), quiet: ((path as NSString).deletingLastPathComponent as NSString).abbreviatingWithTildeInPath, group: "Recent") }
    var body: some View {
        let now: PickItem? = switch value { case .none: Self.none; case .last: Self.used; case .path(let p): Self.entry(p); case .unset: nil }
        VStack(alignment: .leading, spacing: 6) {
            SearchPicker(name: "Folder", search: "Search folders", current: now, empty: "Choose a folder", items: { (last ? [Self.used] : []) + [Self.none] + (store.state?.folders ?? []).map(Self.entry) }, pick: { x in note = ""; pick(x.id == Self.none.id ? .none : x.id == Self.used.id ? .last : .path(x.id)) }) { close in
                Button("Choose in Finder") { close(); choose() }.buttonStyle(.pixel)
            }
            Hint(note)
        }
    }
    private func choose() {
        guard !asking else { return }
        asking = true
        chooseFolder("Choose a folder for the new agent") { asking = false; if let path = $0 { pick(.path(path)) } }
    }
}
// The window's own folder panel: choosing there is itself the permission. nil when cancelled.
@MainActor func chooseFolder(_ message: String, _ done: @escaping (String?) -> Void) {
    let p = NSOpenPanel()
    (p.canChooseFiles, p.canChooseDirectories, p.canCreateDirectories, p.prompt, p.message) = (false, true, true, "Choose", message)
    p.begin { r in done(r == .OK ? p.url?.path : nil) }
}
