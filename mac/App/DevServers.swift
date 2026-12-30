// What listens on this Mac, on which port, and whose it is.
import AppKit
import SwiftUI

private struct Listener: Decodable, Equatable, Identifiable {
    @L var port: Int; @L var name: String; @L var project: String; @L var folder: String; @L var from: String; @L var command: String; @L var open: Bool
    @L var pid: Int; @L var startedAt: Double; @L var yours: Bool; @L var stop: String; @L var why: String
    var id: String { "\(pid) \(port)" }
}
private struct Listeners: Decodable { @L var items: [Listener] }

struct ServersTab: View {
    @Environment(Store.self) var store
    let place: Place
    @State private var items: [Listener]?
    @State private var error = ""
    @State private var others = false
    @State private var asking = ""
    @State private var stubborn: Set<String> = []
    @State private var notes: [String: String] = [:]

    var body: some View {
        let all = items ?? [], here = all.filter { !place.folder.isEmpty && $0.folder == place.folder }
        let yours = all.filter { x in x.yours && !here.contains(x) }, rest = all.filter { x in !x.yours && !here.contains(x) }
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack(alignment: .firstTextBaseline, spacing: 18) {
                    Text(items == nil ? (error.isEmpty ? "Looking" : "") : "Programs on this Mac that wait for connections").font(reading(16))
                    Spacer(minLength: 0)
                    if !all.isEmpty { Button("Ask an agent") { ask(here + yours + (others || here.isEmpty && yours.isEmpty ? rest : [])) }.buttonStyle(.quiet).help("Ask about all the programs shown here") }
                    Button("Look again") { Task { await read() } }.buttonStyle(.quiet)
                }
                Outcome(error, bad: true)
                if items != nil {
                    section("This project") { if here.isEmpty { Hint("Nothing from this project is listening.") } else { ForEach(here) { row($0) } } }
                    if !yours.isEmpty { section("Your other projects") { ForEach(yours) { row($0) } } }
                    if !rest.isEmpty { Fold("Other programs (\(rest.count))", open: $others) { VStack(alignment: .leading, spacing: 8) { ForEach(rest) { row($0) } } } }
                }
            }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
        }
        .task(id: place.folder) {
            repeat { await read() } while (try? await Task.sleep(for: .seconds(5))) != nil
        }
    }
    private func section<C: View>(_ title: String, @ViewBuilder _ c: () -> C) -> some View { VStack(alignment: .leading, spacing: 8) { Heading(title); c() } }
    private func read() async {
        guard let api = store.api else { return }
        do {
            let now = try await api.get(Listeners.self, "/dev/ports" + API.query(place.json)).items
            if now != items { items = now }
            error = ""
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
    // Opens the usual sheet; an agent gets it only when the user presses Send there.
    private func ask(_ list: [Listener]) {
        let text = list.map { x in ["Port \(x.port): \(x.name)", "process \(x.pid)", x.folder.isEmpty ? "" : "folder \(x.folder)", x.from.isEmpty ? "" : "started in \(x.from)", x.open ? "other computers can reach it" : "", "command: \(x.command)"].filter { !$0.isEmpty }.joined(separator: "\n  ") }.joined(separator: "\n\n")
        let one = list.count == 1 ? list.first : nil
        store.sheet = .hand(Hand(title: one.map { "Ask about port \($0.port)" } ?? "Ask about these programs", text: text, say: "What \(one == nil ? "are these programs" : "is this program") doing, and do I still need \(one == nil ? "them" : "it")? Only look: do not stop or change anything.", folder: one.map(\.folder).flatMap { $0.isEmpty ? nil : $0 } ?? place.folder))
    }
    private func stop(_ x: Listener, force: Bool = false) {
        asking = ""; notes[x.id] = nil
        struct Answer: Decodable { @L var still: Bool }
        Task {
            do {
                var body: [String: Any] = place.json
                body.merge(["pid": x.pid, "port": x.port, "startedAt": x.startedAt]) { _, b in b }
                if force { body["force"] = true }
                if try await store.api?.post(Answer.self, "/dev/stopport", body).still == true { stubborn.insert(x.id) } else { stubborn.remove(x.id) }
            } catch { notes[x.id] = error.localizedDescription }
            await read()
        }
    }
    private func row(_ x: Listener) -> some View {
        let t = store.theme!
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 16) {
                Text(String(x.port)).font(.system(size: 22, weight: .bold, design: .monospaced)).frame(width: 80, alignment: .leading).accessibilityLabel("Port \(x.port)").textSelection(.enabled)
                VStack(alignment: .leading, spacing: 3) {
                    Text(x.name).font(reading(16, .semibold))
                    Text([x.project, x.from.isEmpty ? "" : "started in \(x.from)", x.startedAt > 0 ? when(x.startedAt) == "Just now" ? "just started" : "running since \(when(x.startedAt))" : ""].filter { !$0.isEmpty }.joined(separator: ", ")).font(reading(14)).foregroundStyle(Color(t.muted))
                    if x.open { Label("Other computers can reach it", systemImage: "network").font(reading(14)) }
                    Text(linked(x.command)).font(.system(size: 12, design: .monospaced)).foregroundStyle(Color(t.muted)).lineLimit(1).truncationMode(.middle).help(x.command)
                    Hint(x.stop.isEmpty ? x.why : "")
                }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
                Button("Open") { if let url = URL(string: "http://localhost:\(x.port)") { NSWorkspace.shared.open(url) } }.buttonStyle(.pixel(.plain, small: true)).accessibilityLabel("Open port \(x.port) in the browser")
                Button("Ask") { ask([x]) }.buttonStyle(.pixel(.plain, small: true)).help("Ask an agent about it").accessibilityLabel("Ask an agent about \(x.name) on port \(x.port)")
                if !x.stop.isEmpty && asking != x.id { Button("Stop") { asking = x.id }.buttonStyle(.pixel(.plain, small: true)).accessibilityLabel("Stop \(x.name) on port \(x.port)") }
            }
            if asking == x.id {
                HStack(spacing: 10) {
                    Text("Stop \(x.name) on port \(String(x.port))?").font(reading(15))
                    Button("Yes, stop it") { stop(x) }.buttonStyle(.pixel(.bad, small: true))
                    Button("Keep it") { asking = "" }.buttonStyle(.pixel(.plain, small: true))
                }
            }
            if stubborn.contains(x.id) {
                HStack(spacing: 10) {
                    Text("It is still running. If you end it by force, unsaved work in it is lost.").font(reading(15)).fixedSize(horizontal: false, vertical: true)
                    Button("End it by force") { stop(x, force: true) }.buttonStyle(.pixel(.bad, small: true))
                }
            }
            Outcome(notes[x.id] ?? "", bad: true)
        }.padding(12).background(Color(t.bg))
    }
}
