// Talks to the engine on this Mac, the way the page in a browser would.
import Foundation

struct Trouble: LocalizedError { let text: String; var status = 0; var errorDescription: String? { text } }

final class API {
    private(set) var base: URL
    private let token: String
    init(link: URL) {
        token = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "token" }?.value ?? ""
        base = URL(string: "http://127.0.0.1:\(link.port ?? 4488)")!
    }
    // One part of an address: an agent's id holds ":" and "/".
    static func part(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_."))) ?? s }
    static func query(_ items: [String: String]) -> String { items.isEmpty ? "" : "?" + items.map { "\($0)=\(part($1))" }.sorted().joined(separator: "&") }

    func request(_ method: String, _ path: String, _ body: [String: Any]? = nil) -> URLRequest {
        var r = URLRequest(url: URL(string: "/api" + path, relativeTo: base)!)
        r.httpMethod = method
        r.httpShouldHandleCookies = false
        r.setValue("agent_office=\(token)", forHTTPHeaderField: "Cookie")
        r.setValue(base.absoluteString, forHTTPHeaderField: "Origin")
        if let body {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        // The folder window stays open as long as the user likes.
        r.timeoutInterval = path == "/pick-folder" ? 600 : 90
        return r
    }
    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.urlCache = nil
        return URLSession(configuration: c)
    }()
    private struct Failure: Decodable { let error: String? }

    @discardableResult func call(_ method: String, _ path: String, _ body: [String: Any]? = nil) async throws -> Data {
        let data: Data, response: URLResponse
        do { (data, response) = try await Self.session.data(for: request(method, path, body ?? (method == "POST" ? [:] : nil))) } catch {
            throw Trouble(text: "Agent Office is not answering. Quit it and open it again.")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else { throw Trouble(text: (try? JSONDecoder().decode(Failure.self, from: data))?.error ?? "That did not work (error \(status)). Try again.", status: status) }
        return data
    }
    func get<T: Decodable>(_ type: T.Type, _ path: String) async throws -> T { try decode(type, await call("GET", path)) }
    @discardableResult func post<T: Decodable>(_ type: T.Type, _ path: String, _ body: [String: Any] = [:]) async throws -> T { try decode(type, await call("POST", path, body)) }
    private func decode<T: Decodable>(_ type: T.Type, _ data: Data) throws -> T {
        do { return try JSONDecoder().decode(type, from: data) } catch { throw Trouble(text: "The engine's answer was not understood. Quit Agent Office and open it again.") }
    }

    // Server-sent events: one JSON text for each. Ends when the line drops; the caller connects again.
    func events(_ path: String, _ got: @escaping @MainActor (_ event: String, _ data: String) -> Void) async throws {
        var r = request("GET", path)
        r.timeoutInterval = 60 // the engine says something every 25 seconds
        let (bytes, response) = try await Self.session.bytes(for: r)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw Trouble(text: "Agent Office was restarted. Quit it and open it again.") }
        var event = ""
        for try await line in bytes.lines {
            if line.hasPrefix("event: ") { event = String(line.dropFirst(7)) } else if line.hasPrefix("data: ") { await got(event, String(line.dropFirst(6))) }
        }
    }
}
