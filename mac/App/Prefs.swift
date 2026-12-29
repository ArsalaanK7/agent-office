// What only this window remembers: which tab was open, drafts, who has read what. One small file in the app's own folder.
import Foundation

@MainActor final class Prefs {
    static let dir: URL = ProcessInfo.processInfo.environment["AGENT_OFFICE_HOME"].map { URL(fileURLWithPath: $0) } ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".agent-office")
    private let file = Prefs.dir.appendingPathComponent("window.json")
    private var all: [String: Any]
    private var saving = false
    init() { all = (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:] }
    subscript<T>(_ key: String, _ empty: T) -> T {
        get { all[key] as? T ?? empty }
        set {
            all[key] = newValue
            guard !saving else { return }
            saving = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.save() }
        }
    }
    func save() {
        saving = false
        guard let data = try? JSONSerialization.data(withJSONObject: all) else { return }
        try? data.write(to: file, options: .atomic)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    }
}
